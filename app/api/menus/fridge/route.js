import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";

import { calculateIngredientPriceWithKamis, normalizeIngredientName } from "../../../../lib/priceCalculator";
import { getKamisIngredientPrices } from "../../../../lib/kamis";

export async function POST(request) {
  try {
    const { pantry, servings } = await request.json();

    if (
      !Array.isArray(pantry) ||
      pantry.length === 0 ||
      !pantry.every(
        (item) => typeof item === "string" && item.trim().length > 0
      ) ||
      !Number.isInteger(Number(servings)) ||
      Number(servings) < 1
    ) {
      return NextResponse.json(
        {
          error: "냉장고 재료 또는 인원수가 올바르지 않습니다.",
        },
        { status: 400 }
      );
    }


if (!process.env.GEMINI_API_KEY) {
  return NextResponse.json(
    { error: "Gemini API 키가 설정되지 않았습니다." },
    { status: 500 }
  );
}

const ownedNames = [...new Set(pantry.map((item) => item.trim()))];
const requestedServings = Number(servings);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

const response = await ai.models.generateContent({
  model: "gemini-3.5-flash-lite",
  contents: `
냉장고에 있는 재료: ${ownedNames.join(", ")}
요리 인원수: ${requestedServings}명

냉장고 재료를 최대한 활용하는 요리 3개를 한국어로 추천하세요.
추가 재료가 필요하다면 포함해도 됩니다.

반드시 JSON 배열만 반환하세요.
[
  {
    "name": "음식명",
    "minutes": 15,
    "tags": ["간단한 요리"],
    "ingredients": [
      {
        "name": "두부",
        "quantity": 150,
        "unit": "g"
      }
    ],
    "steps": ["첫 번째 과정", "두 번째 과정"]
  }
]

조건:
1. 정확히 3개 메뉴를 추천하세요.
2. 재료 수량은 전체 인원 기준으로 작성하세요.
3. 가능한 한 보유 재료를 많이 활용하세요.
4. 재료 이름은 일반적인 한국어 명칭을 사용하세요.
5. 가격은 생성하지 마세요.

6. 채소, 곡물, 육류 등 무게로 측정할 수 있는 재료는 가능한 한 g 단위로 작성하세요. 예: 양파 150g, 감자 200g, 토마토 100g.
달걀은 개, 식용유·간장·참기름은 ml, 두부·다진 마늘·돼지고기(부위 포함)는 g 단위를 사용하세요.

`,
  config: {
    responseMimeType: "application/json",
    httpOptions: {
      timeout: 15000,
      retryOptions: { attempts: 1 },
    },
  },
});

const menus = JSON.parse(response.text ?? "null");

if (
  !Array.isArray(menus) ||
  menus.length !== 3 ||
  !menus.every(
    (menu) =>
      typeof menu.name === "string" &&
      Number.isFinite(menu.minutes) &&
      Array.isArray(menu.tags) &&
      Array.isArray(menu.steps) &&
      Array.isArray(menu.ingredients) &&
      menu.ingredients.every(
        (item) =>
          typeof item.name === "string" &&
          Number.isFinite(item.quantity) &&
          item.quantity > 0 &&
          typeof item.unit === "string"
      )
  )
) {
  return NextResponse.json(
    { error: "AI 냉장고 추천 결과의 형식이 올바르지 않습니다." },
    { status: 502 }
  );
}


const ownedSet = new Set(ownedNames.map(normalizeIngredientName));

let kamisItems = [];

try {
  kamisItems = await getKamisIngredientPrices();
} catch (error) {
  console.error("KAMIS 가격 조회 오류:", error);
}

const pricedMenus = menus.map((menu) => {
  const ingredients = menu.ingredients.map((ingredient) => {
    const owned = ownedSet.has(normalizeIngredientName(ingredient.name));


const calculated = calculateIngredientPriceWithKamis(
  ingredient.name,
  ingredient.quantity,
  ingredient.unit,
  owned,
  kamisItems
);


    return calculated ?? {
      name: ingredient.name,
      amount: `${ingredient.quantity}${ingredient.unit}`,
      owned,
      cost: null,
      purchase: owned ? "구매 불필요" : "가격 확인 필요",
      price: owned ? 0 : null,
    };
  });

  const unknownCost = ingredients.some((item) => item.cost === null);
  const unknownTotal = ingredients.some((item) => item.price === null);

  return {
    name: menu.name,
    minutes: menu.minutes,
    tags: menu.tags,
    steps: menu.steps,
    servings: requestedServings,
    ingredients,
    owned: ingredients.filter((item) => item.owned),
    shopping: ingredients.filter((item) => !item.owned),
    cost: unknownCost
      ? null
      : ingredients.reduce((sum, item) => sum + item.cost, 0),
    total: unknownTotal
      ? null
      : ingredients.reduce((sum, item) => sum + item.price, 0),
  };
});

pricedMenus.sort((a, b) =>
  b.owned.length - a.owned.length ||
  (a.total ?? Infinity) - (b.total ?? Infinity)
);

return NextResponse.json(pricedMenus);

  } catch (error) {
    console.error("냉장고 API 오류:", error);

    return NextResponse.json(
      { error: "냉장고 재료 요청을 처리하지 못했습니다." },
      { status: 500 }
    );
  }
}
