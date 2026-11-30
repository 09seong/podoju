
import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";

import {
  calculateIngredientPriceWithAPIs,
} from "../../../../lib/priceCalculator";

import {
  getKamisIngredientPrices,
} from "../../../../lib/kamis";

import { getFallbackMenus } from "../../../../lib/fallbackRecommend";

export async function POST(request) {
  let fallbackConditions = null;

  try {
    const { servings, budget, diet, time, exclude } =
      await request.json();

    fallbackConditions = {
      servings,
      budget,
      diet,
      time,
      exclude,
    };

    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        { error: "Gemini API 키가 설정되지 않았습니다." },
        { status: 500 }
      );
    }

    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
    });

    const prompt = `
다음 조건에 맞는 요리 3개를 한국어로 추천해줘.

인원: ${servings}명
예산: ${budget}원
식단: ${diet || "제한 없음"}
조리 시간: ${time}분 이내
제외 재료: ${(exclude || []).join(", ") || "없음"}

각 요리의 이름, 조리 시간, 필요한 재료,
조리 순서를 알려줘.
`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: `
${prompt}

반드시 JSON 배열만 반환해.
마크다운이나 설명 문장은 포함하지 마.

다음 구조를 따라야 해:
[
  {
    "name": "음식명",
    "minutes": 15,
    "tags": ["고단백"],
    "ingredients": [
      {
        "name": "재료명",
        "quantity": 100,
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
1. 메뉴는 정확히 3개 추천해.
2. 재료 수량은 입력한 전체 인원 기준으로 작성해.
3. 가격은 생성하지 마.
4. 제외 재료를 사용하지 마.
5. 조리 시간 제한을 지켜.
6. 채소, 곡물, 육류 등 무게로 측정할 수 있는 재료는 가능한 한 g 단위로 작성해. 예: 양파 150g, 대파 30g, 쌀 200g. 개·큰스푼·작은스푼 단위는 무게 환산이 어려운 경우에만 사용해.
달걀은 개, 식용유·간장·참기름은 ml, 두부·다진 마늘·돼지고기(부위 포함)는 g 단위를 사용하세요.
7. 가능한 한 양파, 감자, 당근, 애호박, 시금치, 상추, 토마토 등 일반적인 농산물 재료를 적극 활용해. 단, 사용자의 식단 조건과 제외 재료 조건을 반드시 우선해.

`,
      config: {
        responseMimeType: "application/json",
        httpOptions: {
          timeout: 15000,
          retryOptions: {
            attempts: 3,
            initialDelay: 2,
            maxDelay: 5,
            expBase: 2,
            jitter: 0.5,
            httpStatusCodes: [429, 500, 502, 503, 504],
          },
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
          Array.isArray(menu.ingredients) &&
          menu.ingredients.every(
            (item) =>
              typeof item.name === "string" &&
              Number.isFinite(item.quantity) &&
              item.quantity > 0 &&
              typeof item.unit === "string"
          ) &&
          Array.isArray(menu.steps)
      )
    ) {
      return NextResponse.json(
        {
          error: "AI 추천 결과의 데이터 형식이 올바르지 않습니다.",
          code: "INVALID_AI_RESPONSE",
        },
        { status: 502 }
      );
    }

    // KAMIS 가격 데이터 조회
    let kamisItems = [];

    try {
      kamisItems = await getKamisIngredientPrices();
    } catch (error) {
      console.error("KAMIS 가격 조회 오류:", error);
    }

    // 메뉴별 식재료 가격 계산
    const pricedMenus = await Promise.all(
      menus.map(async (menu) => {
        const ingredients = await Promise.all(
          menu.ingredients.map(async (ingredient) => {
            try {
              const calculated =
                await calculateIngredientPriceWithAPIs(
                  ingredient.name,
                  ingredient.quantity,
                  ingredient.unit,
                  false,
                  kamisItems
                );

              return calculated ?? {
                name: ingredient.name,
                amount: `${ingredient.quantity}${ingredient.unit}`,
                owned: false,
                cost: null,
                purchase: "가격 확인 필요",
                price: null,
              };
            } catch (error) {
              console.error(
                `${ingredient.name} 가격 조회 오류:`,
                error
              );

              return {
                name: ingredient.name,
                amount: `${ingredient.quantity}${ingredient.unit}`,
                owned: false,
                cost: null,
                purchase: "가격 확인 필요",
                price: null,
              };
            }
          })
        );

        // 가격이 확인된 재료만 추출
        const knownCosts = ingredients
          .map((item) => item.cost)
          .filter(
            (value) =>
              typeof value === "number" &&
              Number.isFinite(value)
          );

        const knownPrices = ingredients
          .map((item) => item.price)
          .filter(
            (value) =>
              typeof value === "number" &&
              Number.isFinite(value)
          );

        // 가격을 확인하지 못한 재료 수
        const unknownPriceCount =
          ingredients.length - knownPrices.length;

        // 확인된 재료의 사용 원가 합계
        const totalCost =
          knownCosts.length > 0
            ? knownCosts.reduce(
                (sum, value) => sum + value,
                0
              )
            : null;

        // 확인된 재료의 장보기 구매가격 합계
        const totalPurchasePrice =
          knownPrices.length > 0
            ? knownPrices.reduce(
                (sum, value) => sum + value,
                0
              )
            : null;

        return {
          name: menu.name,
          minutes: menu.minutes,
          tags: menu.tags,
          steps: menu.steps,
          servings,
          ingredients,
          owned: [],
          shopping: ingredients.filter(
            (item) => !item.owned
          ),

          cost: totalCost,
          total: totalPurchasePrice,

          unknownPriceCount,
        };
      })
    );

    return NextResponse.json(pricedMenus);
  } catch (error) {
    console.error("Gemini API 오류:", error);

    const code = error?.status;

    // Gemini 서버가 혼잡할 경우 대체 메뉴 제공
    if (code === 503 || code === 504) {
      if (fallbackConditions) {
        const fallbackMenus = getFallbackMenus(
          fallbackConditions
        );

        if (fallbackMenus.length > 0) {
          return NextResponse.json(fallbackMenus, {
            headers: {
              "X-Menu-Source": "fallback",
            },
          });
        }
      }

      return NextResponse.json(
        {
          error:
            "AI 서버가 혼잡하며, 입력한 조건에 맞는 대체 메뉴도 없습니다.",
          code: "AI_TEMPORARILY_UNAVAILABLE",
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      {
        error: "메뉴 추천 처리 중 오류가 발생했습니다.",
        code: "MENU_RECOMMENDATION_ERROR",
      },
      { status: 500 }
    );
  }
}
