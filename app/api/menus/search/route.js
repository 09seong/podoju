
import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";

import {
  calculateIngredientPriceWithAPIs,
  normalizeIngredientName,
} from "../../../../lib/priceCalculator";

import {
  getKamisIngredientPrices,
} from "../../../../lib/kamis";

export async function POST(request) {
  try {
    const { food, servings, pantry = [] } = await request.json();

    const requestedServings = Number(servings);

    // 1. 사용자 입력값 검사
    if (
      typeof food !== "string" ||
      !food.trim() ||
      !Number.isInteger(requestedServings) ||
      requestedServings < 1
    ) {
      return NextResponse.json(
        {
          error: "음식 이름 또는 인원수가 올바르지 않습니다.",
        },
        { status: 400 }
      );
    }

    if (!Array.isArray(pantry) || !pantry.every(name => typeof name === "string" && name.trim())) {
      return NextResponse.json({ error: "보유 재료는 이름 목록으로 입력해 주세요." }, { status: 400 });
    }
    const pantryNames = new Set(pantry.map(normalizeIngredientName));

    // 2. Gemini API 키 확인
    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        {
          error: "Gemini API 키가 설정되지 않았습니다.",
        },
        { status: 500 }
      );
    }

    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
    });

    // 3. Gemini AI로 레시피 생성
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: `
사용자가 요청한 음식은 "${food.trim()}"입니다.
${requestedServings}인분 기준으로 해당 음식의 레시피 1개를 작성하세요.

반드시 아래 형식의 JSON 배열만 반환하세요.
마크다운이나 설명 문장은 포함하지 마세요.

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
    "steps": [
      "첫 번째 조리 과정",
      "두 번째 조리 과정"
    ]
  }
]

조건:
1. 사용자가 요청한 음식의 레시피만 생성하세요.
2. 정확히 1개의 메뉴를 반환하세요.
3. 재료 수량은 전체 인원수 기준으로 작성하세요.
4. 재료 이름과 수량을 구체적으로 작성하세요.
5. 식재료 가격은 생성하지 마세요.
6. 채소, 곡물, 육류 등 무게로 측정할 수 있는 재료는
   가능한 한 g 단위로 작성하세요.
7. 달걀은 개 단위를 사용하세요.
8. 식용유, 간장, 참기름은 ml 단위를 사용하세요.
9. 두부, 다진 마늘, 돼지고기는 g 단위를 사용하세요.
10. 재료 이름은 일반적인 한국어 명칭을 사용하세요.
`,
      config: {
        responseMimeType: "application/json",
        httpOptions: {
          timeout: 15000,
          retryOptions: {
            attempts: 1,
          },
        },
      },
    });

    // 4. AI 결과 검증
    const menus = JSON.parse(response.text ?? "null");

    if (
      !Array.isArray(menus) ||
      menus.length !== 1 ||
      !menus[0] ||
      typeof menus[0].name !== "string" ||
      !Number.isFinite(menus[0].minutes) ||
      !Array.isArray(menus[0].tags) ||
      !Array.isArray(menus[0].ingredients) ||
      !Array.isArray(menus[0].steps) ||
      !menus[0].ingredients.every(
        (item) =>
          typeof item.name === "string" &&
          Number.isFinite(item.quantity) &&
          item.quantity > 0 &&
          typeof item.unit === "string"
      )
    ) {
      return NextResponse.json(
        {
          error: "AI 레시피 응답 형식이 올바르지 않습니다.",
        },
        { status: 502 }
      );
    }

    const menu = menus[0];

    // 5. KAMIS 가격 데이터 조회
    let kamisItems = [];

    try {
      kamisItems = await getKamisIngredientPrices();
    } catch (error) {
      console.error("KAMIS 가격 조회 오류:", error);
    }

    // 6. 통합 가격 계산
    // KAMIS → 한국소비자원 API → CSV 기반 데이터
    const ingredients = await Promise.all(
      menu.ingredients.map(async (ingredient) => {
        const owned = pantryNames.has(normalizeIngredientName(ingredient.name));
        try {
          const result = await calculateIngredientPriceWithAPIs(
            ingredient.name, ingredient.quantity, ingredient.unit, owned, kamisItems
          );
          if (result) return result;
        } catch (error) {
          console.error(`${ingredient.name} 가격 조회 오류:`, error);
        }
        return {
          name: ingredient.name,
          amount: `${ingredient.quantity}${ingredient.unit}`,
          owned, cost: null,
          purchase: owned ? "구매 불필요" : "가격 확인 필요",
          price: owned ? 0 : null,
        };
      })
    );

    // 7. 확인된 가격만 합산
    const knownCosts = ingredients
      .map((item) => item.cost)
      .filter(
        (value) =>
          typeof value === "number" &&
          Number.isFinite(value)
      );

    const shopping = ingredients.filter(item => !item.owned);
    const knownPrices = shopping
      .map((item) => item.price)
      .filter(
        (value) =>
          typeof value === "number" &&
          Number.isFinite(value)
      );

    const totalCost =
      knownCosts.length > 0
        ? knownCosts.reduce(
            (sum, value) => sum + value,
            0
          )
        : null;

    const totalPurchasePrice =
      shopping.length === 0 || knownPrices.length > 0
        ? knownPrices.reduce(
            (sum, value) => sum + value,
            0
          )
        : null;

    const unknownPriceCount =
      shopping.length - knownPrices.length;

    // 8. 프론트엔드에 결과 반환
    return NextResponse.json([
      {
        name: menu.name,
        minutes: menu.minutes,
        tags: menu.tags,
        steps: menu.steps,
        servings: requestedServings,

        ingredients,
        owned: ingredients.filter(item => item.owned),
        shopping,

        cost: totalCost,
        total: totalPurchasePrice,

        unknownPriceCount,
      },
    ]);
  } catch (error) {
    console.error("음식 검색 API 오류:", error);

    return NextResponse.json(
      {
        error: "음식 검색 요청을 처리하지 못했습니다.",
      },
      { status: 500 }
    );
  }
}
