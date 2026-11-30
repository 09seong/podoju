
import prices from "../data/prices.json";
import { convertKamisToIngredient } from "./kamis";
import { getConsumerIngredientPrice } from "./consumerPrice";

// 식재료 이름 표준화
const INGREDIENT_ALIASES = {
  계란: "달걀",
  달걀: "달걀",

  부침두부: "두부",

  양조간장: "간장",
  백설탕: "설탕",
  케찹: "케첩",

  통깨: "참깨",
  볶음참깨: "참깨",

  백미: "쌀",
  햇반: "즉석밥",
  파스타면: "스파게티면",

  마늘: "깐마늘",
  깐마늘: "깐마늘",

  다진마늘: "깐마늘",
  편마늘: "깐마늘",
  채썬마늘: "깐마늘",

  돼지목살: "목살",
  돼지고기목살: "목살",
  목살구이용: "목살",

  돼지고기삼겹살: "삼겹살",
  돼지삼겹살: "삼겹살",

  돼지고기앞다리살: "앞다리살",
  돼지앞다리살: "앞다리살",
  전지: "앞다리살",

  돼지고기뒷다리살: "뒷다리살",
  돼지뒷다리살: "뒷다리살",
  후지: "뒷다리살",
};

export function normalizeIngredientName(name) {
  const cleaned = String(name ?? "")
    .replace(/\s+/g, "")
    .replace(/[()（）]/g, "")
    .trim();

  if (INGREDIENT_ALIASES[cleaned]) {
    return INGREDIENT_ALIASES[cleaned];
  }

  // 돼지고기 부위 자동 인식
  const porkMatch = cleaned.match(
    /^(?:돼지고기|돼지|돈육)?(앞다리살|앞다리|전지|뒷다리살|뒷다리|후지|목살|삼겹살)(?:제육용|불고기용|볶음용|구이용)?$/
  );

  if (porkMatch) {
    const part = porkMatch[1];

    if (["앞다리", "전지"].includes(part)) {
      return "앞다리살";
    }

    if (["뒷다리", "후지"].includes(part)) {
      return "뒷다리살";
    }

    return part;
  }

  // 부위가 명시되지 않은 돼지고기는 별도 유지
  if (
    /^(돼지고기|돈육)(제육용|불고기용|볶음용)?$/.test(
      cleaned
    )
  ) {
    return "돼지고기";
  }

  return cleaned;
}

// 단위 변환
function normalizeQuantity(quantity, unit) {
  const amount = Number(quantity);
  const inputUnit = String(unit ?? "")
    .trim()
    .toLowerCase();

  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  if (inputUnit === "kg") {
    return { quantity: amount * 1000, unit: "g" };
  }

  if (inputUnit === "l") {
    return { quantity: amount * 1000, unit: "ml" };
  }

  if (["개", "알"].includes(inputUnit)) {
    return { quantity: amount, unit: "개" };
  }

  return { quantity: amount, unit: inputUnit };
}

// 가격이 유효한 숫자인지 확인
function isValidPrice(value) {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0;
}

// 팀원 CSV 기반 가격 데이터 계산
export function calculateIngredientPrice(
  name,
  quantity,
  unit,
  owned = false,
  priceData = prices
) {
  const normalizedName = normalizeIngredientName(name);
  const normalized = normalizeQuantity(quantity, unit);

  if (!normalized) {
    return null;
  }

  const item = priceData[normalizedName];

  if (
    !item ||
    item.unit !== normalized.unit ||
    !Number.isFinite(item.package_quantity) ||
    item.package_quantity <= 0 ||
    !isValidPrice(item.package_price)
  ) {
    return null;
  }

  const amount = normalized.quantity;

  // 필요한 포장 개수
  const packageCount = Math.ceil(
    amount / item.package_quantity
  );

  // 필요한 양만큼의 예상 사용 원가
  // 중량 범위 상품은 원가를 정확히 산정하기 어려움
  const cost = item.max_quantity
    ? null
    : Math.round(
        (amount / item.package_quantity) *
          item.package_price
      );

  // 중량 단가 상품은 필요한 무게 기준으로 계산
  const isWeightPrice = item.basis === "weight";

  const purchasePrice = isWeightPrice
    ? cost
    : packageCount * item.package_price;

  let purchaseText;

  if (owned) {
    purchaseText = "구매 불필요";
  } else if (isWeightPrice) {
    purchaseText =
      `${item.product} · 필요량 ${amount}${normalized.unit}`;
  } else {
    purchaseText =
      `${item.product} × ${packageCount}개`;

    if (item.max_quantity) {
      purchaseText += " (최소 중량 기준)";
    }
  }

  return {
    name,
    amount: `${quantity}${unit}`,
    owned,
    cost,
    purchase: purchaseText,
    price: owned ? 0 : purchasePrice,
    source: "한국소비자원 참가격 CSV 기반 데이터",
    surveyDate: item.date ?? null,
    product_name: item.product,
  };
}

// 기존 KAMIS 가격 계산 함수
// 다른 코드와의 호환성을 위해 유지
export function calculateIngredientPriceWithKamis(
  name,
  quantity,
  unit,
  owned = false,
  kamisItems = []
) {
  const normalizedName = normalizeIngredientName(name);
  const normalized = normalizeQuantity(quantity, unit);

  if (!normalized) {
    return null;
  }

  const kamisItem = kamisItems.find(
    (item) =>
      normalizeIngredientName(item.name) ===
        normalizedName &&
      item.unit === normalized.unit
  );

  if (kamisItem) {
    const result = convertKamisToIngredient(
      kamisItem,
      normalized.quantity,
      normalized.unit,
      owned
    );

    if (result) {
      return {
        ...result,
        name,
        amount: `${quantity}${unit}`,
      };
    }
  }

  return calculateIngredientPrice(
    name,
    quantity,
    unit,
    owned
  );
}

// KAMIS 가격 결과 찾기
function findKamisPrice(
  normalizedName,
  normalized,
  owned,
  kamisItems
) {
  const kamisItem = kamisItems.find(
    (item) =>
      normalizeIngredientName(item.name) ===
        normalizedName &&
      item.unit === normalized.unit
  );

  if (!kamisItem) {
    return null;
  }

  return convertKamisToIngredient(
    kamisItem,
    normalized.quantity,
    normalized.unit,
    owned
  );
}

// 통합 가격 계산기
export async function calculateIngredientPriceWithAPIs(
  name,
  quantity,
  unit,
  owned = false,
  kamisItems = []
) {
  const normalizedName = normalizeIngredientName(name);
  const normalized = normalizeQuantity(quantity, unit);

  if (!normalized) {
    return null;
  }

  // 1순위: KAMIS API
  const kamisResult = findKamisPrice(
    normalizedName,
    normalized,
    owned,
    kamisItems
  );

  // 사용 원가와 구매가격이 모두 확인되면 반환
  if (
    kamisResult &&
    isValidPrice(kamisResult.cost) &&
    isValidPrice(kamisResult.price)
  ) {
    return {
      ...kamisResult,
      name,
      amount: `${quantity}${unit}`,
    };
  }

  // 2순위: 한국소비자원 API
  let consumerResult = null;

  try {
    // 원래 재료명으로 상품 검색
    consumerResult = await getConsumerIngredientPrice(
      name,
      quantity,
      unit
    );
  } catch (error) {
    console.error(
      "한국소비자원 API 가격 조회 오류:",
      error
    );
  }

  if (consumerResult) {
    const requiredPackages = Math.ceil(
      normalized.quantity /
        consumerResult.package_quantity
    );

    const consumerPurchasePrice =
      consumerResult.price * requiredPackages;

    const useKamisCost =
      isValidPrice(kamisResult?.cost);

    return {
      ...consumerResult,
      name,
      amount: `${quantity}${unit}`,
      owned,

      cost: useKamisCost
        ? kamisResult.cost
        : consumerResult.cost,

      purchase: owned
        ? "구매 불필요"
        : `${consumerResult.product_name} × ${requiredPackages}개`,

      price: owned ? 0 : consumerPurchasePrice,

      costSource: useKamisCost
        ? "KAMIS"
        : consumerResult.source,
    };
  }

  // 3순위: 팀원 CSV 기반 가격 데이터
  const csvResult = calculateIngredientPrice(
    name,
    quantity,
    unit,
    owned
  );

  // 돼지고기 부위가 없을 때
  // 임의로 삼겹살 가격을 적용하지 않음
  if (csvResult) {
    const useKamisCost =
      isValidPrice(kamisResult?.cost);

    const result = {
      ...csvResult,
      name,
      amount: `${quantity}${unit}`,

      cost: useKamisCost
        ? kamisResult.cost
        : csvResult.cost,

      costSource: useKamisCost
        ? "KAMIS"
        : csvResult.source,
    };

    // 다진 마늘은 깐마늘을 직접 다지는 기준
    const cleanedName = String(name)
      .replace(/\s+/g, "");

    if (
      normalizedName === "깐마늘" &&
      cleanedName !== "깐마늘"
    ) {
      result.priceNote =
        "깐마늘을 직접 손질하는 기준";
    }

    return result;
  }

  // 부위가 명시되지 않은 돼지고기는
  // 삼겹살로 단정하지 않고 KAMIS 가격만 활용
  if (kamisResult) {
    return {
      ...kamisResult,
      name,
      amount: `${quantity}${unit}`,
    };
  }

  return null;
}
