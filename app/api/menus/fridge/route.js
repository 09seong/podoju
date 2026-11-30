
import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";

import {
  calculateIngredientPriceWithAPIs,
} from "../../../../lib/priceCalculator";

import {
  getKamisIngredientPrices,
} from "../../../../lib/kamis";

function normalizeName(name) {
  const cleaned = String(name ?? "")
    .replace(/\s+/g, "")
    .trim();

  const aliases = {
    계란: "달걀",
    달걀: "달걀",
    양조간장: "간장",
    부침두부: "두부",
    백설탕: "설탕",
    케찹: "케첩",
  };

  return aliases[cleaned] ?? cleaned;
}

export async function POST(request) {
  try {
    const { pantry, servings } = await request.json();

    const requestedServings = Number(servings);

    // 1. 사용자 입력 확인
    if (
      !Array.isArray(pantry) ||
      pantry.length === 0 ||
      !pantry.every(
        (item) =>
          typeof item === "string" &&
          item.trim().length > 0
      ) ||
      !Number.isInteger(requestedServings) ||
      requestedServings < 1
    ) {
      return NextResponse.json(
        {
          error: "냉장고 재료 또는 인원수가 올바르지 않습니다.",
        },
        { status: 400 }
      );
    }

    // 2. Gemini API 키 확인
    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        {
          error: "Gemini API 키가 설정되지 않았습니다.",
        },
        { status: 500 }
      );
    }

    const ownedNames = [
      ...new Set(pantry.map((item) => item.trim())),
    ];

    const ownedSet = new Set(
      ownedNames.map(normalizeName)
    );

    // 3. Gemini AI 메뉴 추천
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
마크다운이나 설명 문장은 포함하지 마세요.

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
    "steps": [
      "첫 번째 과정",
      "두 번째 과정"
    ]
  }
]

조건:
1. 정확히 3개 메뉴를 추천하세요.
2. 재료 수량은 전체 인원 기준으로 작성하세요.
3. 가능한 한 보유 재료를 많이 활용하세요.
4. 재료 이름은 일반적인 한국어 명칭을 사용하세요.
5. 가격은 생성하지 마세요.
6. 채소, 곡물, 육류 등은 가능한 한 g 단위로 작성하세요.
7. 달걀은 개 단위를 사용하세요.
8. 식용유, 간장, 참기름은 ml 단위를 사용하세요.
9. 두부, 다진 마늘, 돼지고기는 g 단위를 사용하세요.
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

    // 4. Gemini 응답 검증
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
        {
          error: "AI 냉장고 추천 결과의 형식이 올바르지 않습니다.",
        },
        { status: 502 }
      );
    }

    // 5. KAMIS 가격 데이터 조회
    let kamisItems = [];

    try {
      kamisItems = await getKamisIngredientPrices();
    } catch (error) {
      console.error("KAMIS 가격 조회 오류:", error);
    }

    // 6. 메뉴별 가격 계산
    const pricedMenus = await Promise.all(
      menus.map(async (menu) => {
        const ingredients = await Promise.all(
          menu.ingredients.map(async (ingredient) => {
            const owned = ownedSet.has(
              normalizeName(ingredient.name)
            );

            try {
              const calculated =
                await calculateIngredientPriceWithAPIs(
                  ingredient.name,
                  ingredient.quantity,
                  ingredient.unit,
                  owned,
                  kamisItems
                );

              if (calculated) {
                return {
                  ...calculated,
                  owned,
                  price: owned ? 0 : calculated.price,
                  purchase: owned
                    ? "구매 불필요"
                    : calculated.purchase,
                };
              }
            } catch (error) {
              console.error(
                `${ingredient.name} 가격 조회 오류:`,
                error
              );
            }

            return {
              name: ingredient.name,
              amount: `${ingredient.quantity}${ingredient.unit}`,
              owned,
              cost: null,
              purchase: owned
                ? "구매 불필요"
                : "가격 확인 필요",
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

        const shopping = ingredients.filter(
          (item) => !item.owned
        );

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

        // 장보기 금액은 보유 재료 제외
        const totalPurchasePrice =
          shopping.length === 0
            ? 0
            : knownPrices.length > 0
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
          servings: requestedServings,

          ingredients,
          owned: ingredients.filter(
            (item) => item.owned
          ),
          shopping,

          cost: totalCost,
          total: totalPurchasePrice,

          unknownPriceCount:
            shopping.length - knownPrices.length,
        };
      })
    );

    // 보유 재료를 많이 활용하는 순서로 정렬
    pricedMenus.sort(
      (a, b) =>
        b.owned.length - a.owned.length ||
        (a.total ?? Infinity) -
          (b.total ?? Infinity)
    );

    return NextResponse.json(pricedMenus);
  } catch (error) {
    console.error("냉장고 API 오류:", error);

    return NextResponse.json(
      {
        error: "냉장고 재료 요청을 처리하지 못했습니다.",
      },
      { status: 500 }
    );
  }
}
