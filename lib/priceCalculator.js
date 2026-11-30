
const INGREDIENT_ALIASES = {
  계란: "달걀",
  달걀: "달걀",
  양파: "양파",
  토마토: "토마토",
  감자: "감자",
  대파: "대파",
};

function normalizeIngredientName(name) {
  const cleaned = String(name ?? "")
    .replace(/\s+/g, "")
    .trim();

  return INGREDIENT_ALIASES[cleaned] ?? cleaned;
}

import prices from "../data/prices.json";
import { convertKamisToIngredient } from "./kamis";
import { getConsumerIngredientPrice } from "./consumerPrice";
export function calculateIngredientPrice(
  name,
  quantity,
  unit,
  owned = false,
  priceData = prices
) {
  const item = priceData[name];


  if (
    !item ||
    !Number.isFinite(item.package_quantity) ||
    item.package_quantity <= 0 ||
    !Number.isFinite(item.package_price) ||
    item.package_price < 0 ||
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    item.unit !== unit
  ) {
    return null;
  }

  const packageCount = owned
    ? 0
    : Math.ceil(quantity / item.package_quantity);

  const cost = Math.round(
    (quantity / item.package_quantity) * item.package_price
  );

  const price = packageCount * item.package_price;

  return {
    name,
    amount: `${quantity}${unit}`,
    owned,
    cost,
    purchase: owned
      ? "구매 불필요"
      : `${item.package_quantity}${unit} × ${packageCount}팩`,
    price,
  };
}

export function calculateIngredientPriceWithKamis(
  name,
  quantity,
  unit,
  owned = false,
  kamisItems = []
) {
  // 기존 포장 가격 데이터가 있으면 사용
  const localResult = calculateIngredientPrice(
    name,
    quantity,
    unit,
    owned
  );

  if (localResult) {
    return localResult;
  }

  // KAMIS 가격 데이터에서 식재료 찾기

  // Gemini와 KAMIS의 재료 이름을 표준화하여 비교
  const normalizedName = normalizeIngredientName(name);

  const kamisItem = kamisItems.find(
    (item) =>
      normalizeIngredientName(item.name) === normalizedName &&
      item.unit === unit
  );

  if (kamisItem) {
    return convertKamisToIngredient(
      kamisItem,
      quantity,
      unit,
      owned
    );
  }

  return null;
}

export async function calculateIngredientPriceWithAPIs(
  name,
  quantity,
  unit,
  owned = false,
  kamisItems = []
) {
  // 1. 기존 가격 계산기(KAMIS 포함) 우선 사용
  const existingResult = calculateIngredientPriceWithKamis(
    name,
    quantity,
    unit,
    owned,
    kamisItems
  );

  if (existingResult) {
    return existingResult;
  }

  // 2. KAMIS에 없으면 한국소비자원 API 조회
  const consumerResult = await getConsumerIngredientPrice(
    name,
    quantity,
    unit
  );

  if (!consumerResult) {
    return null;
  }

  // 3. 필요한 포장 구매 수량 계산
  const packageCount = owned
    ? 0
    : Math.ceil(
        consumerResult.cost > 0
          ? consumerResult.cost /
              (consumerResult.price /
                consumerResult.package_quantity) /
              consumerResult.package_quantity
          : 0
      );

  // 실제 필요한 수량을 기준으로 포장 수 계산
  const inputUnit = String(unit).toLowerCase();

  const normalizedQuantity =
    inputUnit === "kg" || inputUnit === "l"
      ? Number(quantity) * 1000
      : Number(quantity);

  const requiredPackages = owned
    ? 0
    : Math.ceil(
        normalizedQuantity /
          consumerResult.package_quantity
      );

  return {
    ...consumerResult,
    owned,
    purchase: owned
      ? "구매 불필요"
      : `${consumerResult.package_quantity}${consumerResult.package_unit} × ${requiredPackages}개`,
    price: owned
      ? 0
      : consumerResult.price * requiredPackages,
  };
}
