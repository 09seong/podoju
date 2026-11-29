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
  const pork = key.replace(/[()（）]/g, "").match(/^(?:돼지고기|돼지|돈육)?(앞다리살|앞다리|전지|뒷다리살|뒷다리|후지|목살|삼겹살)(?:제육용|불고기용|볶음용|구이용)?$/);
  if (pork) {
    if (["전지", "앞다리"].includes(pork[1])) return "앞다리살";
    if (["후지", "뒷다리"].includes(pork[1])) return "뒷다리살";
    return pork[1];
  }
  if (/^(돼지고기|돈육)(제육용|불고기용|볶음용)?$/.test(key.replace(/[()（）]/g, ""))) return "돼지고기";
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
  const key = normalizeIngredientName(name);
  const unitKey = String(unit).trim().toLowerCase();
  if (!Number.isFinite(quantity) || quantity <= 0) return null;
  const grams = unitKey === "kg" ? quantity * 1000 : quantity;
  function kamisPrice(reference) {
    if (!["kg", "g"].includes(unitKey)) return null;
    const item = kamisItems.find(row => normalizeIngredientName(row.name) === reference && row.unit === "g");
    const result = item && convertKamisToIngredient(item, grams, "g", owned);
    return result ? { ...result, name, amount: `${quantity}${unit}` } : null;
  }
  const exact = kamisPrice(key);
  if (local && exact) return { ...local, cost: exact.cost, costSource: "KAMIS" };
  if (local) return local;

  const pork = ["앞다리살", "뒷다리살", "돼지고기"].includes(key);
  if (pork) {
    const quote = exact ?? kamisPrice("돼지고기");
    if (quote) {
      const basis = exact && key !== "돼지고기" ? `KAMIS ${key} 단가` : "KAMIS 돼지고기 대표 단가로 추정";
      return { ...quote, price: owned ? 0 : quote.cost, priceNote: basis,
        purchase: owned ? "구매 불필요" : `필요량 ${quantity}${unit} 기준` };
    }
  }
  if (exact) return exact;

  const garlic = /^(다진마늘|마늘다진것|마늘\(다진것\)|편마늘|채썬마늘)$/.test(key);
  const reference = pork ? "목살" : garlic ? "깐마늘" : null;
  if (!reference) return null;
  const proxy = calculateIngredientPrice(reference, quantity, unit, owned);
  if (!proxy) return null;
  return { ...proxy, name, priceNote: pork ? "목살 조사 단가로 추정" : "깐마늘을 직접 손질하는 기준" };
}
