import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";

import { calculateIngredientPriceWithKamis } from "../../../../lib/priceCalculator";
import { getKamisIngredientPrices } from "../../../../lib/kamis";


export async function POST(request) {
  try {
    const { food, servings } = await request.json();

    if (
      typeof food !== "string" ||
      !food.trim() ||
      !Number.isInteger(Number(servings)) ||
      Number(servings) < 1
    ) {
      return NextResponse.json(
        {
          error: "음식 이름 또는 인원수가 올바르지 않습니다.",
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

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

const response = await ai.models.generateContent({
  model: "gemini-3.5-flash-lite",
  contents: `
사용자가 요청한 음식은 "${food.trim()}"입니다.
${Number(servings)}인분 기준으로 해당 음식의 레시피 1개를 작성하세요.

반드시 아래 형식의 JSON 배열만 반환하세요.
[
  {
    "name": "음식 이름",
    "minutes": 20,
    "tags": ["한식"],
    "ingredients": [
      {
        "name": "두부",
        "quantity": 150,
        "unit": "g"
      }
    ],
    "steps": ["첫 번째 조리 과정", "두 번째 조리 과정"]
  }
]

조건:
1. 사용자가 요청한 음식의 레시피만 생성하세요.
2. 정확히 1개의 메뉴를 반환하세요.
3. 재료 수량은 전체 인원수 기준으로 작성하세요.
4. 재료 이름과 수량은 구체적으로 작성하세요.
5. 식재료 가격은 생성하지 마세요.
6. 무게로 측정할 수 있는 재료는 가능한 한 g 단위로 작성하세요. 예: 양파 150g, 감자 200g, 토마토 100g.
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
  menus.length !== 1 ||
  !menus[0] ||
  typeof menus[0].name !== "string" ||
  !Number.isFinite(menus[0].minutes) ||
  !Array.isArray(menus[0].ingredients) ||
  !Array.isArray(menus[0].steps)
) {
  return NextResponse.json(
    { error: "AI 레시피 응답 형식이 올바르지 않습니다." },
    { status: 502 }
  );
}

const menu = menus[0];

let kamisItems = [];

try {
  kamisItems = await getKamisIngredientPrices();
} catch (error) {
  console.error("KAMIS 가격 조회 오류:", error);
}

const ingredients = menu.ingredients.map((ingredient) => {

const result = calculateIngredientPriceWithKamis(
  ingredient.name,
  ingredient.quantity,
  ingredient.unit,
  false,
  kamisItems
);


  return result ?? {
    name: ingredient.name,
    amount: `${ingredient.quantity}${ingredient.unit}`,
    owned: false,
    cost: null,
    purchase: "가격 확인 필요",
    price: null,
  };
});

const hasUnknownPrice = ingredients.some((item) => item.price === null);
const hasUnknownCost = ingredients.some((item) => item.cost === null);

return NextResponse.json([
  {
    name: menu.name,
    minutes: menu.minutes,
    tags: menu.tags ?? [],
    steps: menu.steps,
    servings: Number(servings),
    ingredients,
    owned: [],
    shopping: ingredients,
    cost: hasUnknownCost
      ? null
      : ingredients.reduce((sum, item) => sum + item.cost, 0),
    total: hasUnknownPrice
      ? null
      : ingredients.reduce((sum, item) => sum + item.price, 0),
  },
]);

  } catch (error) {
    console.error("음식 검색 API 오류:", error);

    return NextResponse.json(
      { error: "음식 검색 요청을 처리하지 못했습니다." },
      { status: 500 }
    );
  }
}
