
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
  const kamisItem = kamisItems.find(
    (item) => item.name === name && item.unit === unit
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
