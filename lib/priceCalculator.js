import prices from "../data/prices.json";
import { convertKamisToIngredient } from "./kamis";

const aliases = {
  계란: "달걀", 부침두부: "두부", 양조간장: "간장", 통깨: "참깨", 볶음참깨: "참깨",
  백설탕: "설탕", 배추김치: "김치", 백미: "쌀", 햇반: "즉석밥",
  목살구이용: "목살", 돼지고기목살: "목살", 돼지목살: "목살", 돼지고기삼겹살: "삼겹살",
  마늘: "깐마늘", 파스타면: "스파게티면", 케찹: "케첩",
};

export function normalizeIngredientName(name) {
  const key = String(name ?? "").replace(/\s+/g, "");
  return Object.hasOwn(aliases, key) ? aliases[key] : key;
}

const units = {
  kg: ["g", 1000], g: ["g", 1], l: ["ml", 1000], ml: ["ml", 1],
  개: ["개", 1], 알: ["개", 1], 구: ["개", 1],
};

export function calculateIngredientPrice(name, quantity, unit, owned = false, priceData = prices) {
  const key = normalizeIngredientName(name);
  const unitKey = String(unit).trim().toLowerCase();
  if (!Object.hasOwn(priceData, key) || !Object.hasOwn(units, unitKey)) return null;

  const item = priceData[key];
  const [baseUnit, multiplier] = units[unitKey];
  if (item.unit !== baseUnit || !Number.isFinite(quantity) || quantity <= 0 ||
      !(item.package_quantity > 0) || !Number.isFinite(item.package_price) || item.package_price < 0) return null;

  const amount = quantity * multiplier;
  const count = Math.ceil(amount / item.package_quantity);
  const byWeight = item.basis === "weight";
  // 중량 범위 상품은 최소 중량으로 구매 수량을 잡고, 사용 원가는 KAMIS에 맡긴다.
  const cost = item.max_quantity ? null : Math.round(amount / item.package_quantity * item.package_price);
  const purchase = byWeight
    ? `${item.product} · 필요량 ${amount}${baseUnit} 기준`
    : `${item.product} × ${count}${item.max_quantity ? " (최소 중량 기준)" : ""}`;
  return {
    name, amount: `${quantity}${unit}`, owned, cost,
    purchase: owned ? "구매 불필요" : purchase,
    price: owned ? 0 : byWeight ? cost : count * item.package_price,
    source: "한국소비자원 참가격", surveyDate: item.date,
  };
}

export function calculateIngredientPriceWithKamis(name, quantity, unit, owned = false, kamisItems = []) {
  const local = calculateIngredientPrice(name, quantity, unit, owned);
  if (local && local.cost !== null) return local;
  const match = kamisItems.find(item => item.name === name && item.unit === unit);
  const kamis = match && convertKamisToIngredient(match, quantity, unit, owned);
  if (local && kamis) return { ...local, cost: kamis.cost, costSource: "KAMIS" };
  return local ?? kamis ?? null;
}
