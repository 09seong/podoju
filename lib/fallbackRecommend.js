
import fallbackMenus from "../data/fallbackMenus.json";
import { calculateIngredientPrice } from "./priceCalculator";

export function getFallbackMenus({ servings, budget, diet, time, exclude = [] }) {
  const requestedServings = Number(servings);
  const requestedBudget = Number(budget);
  const requestedTime = Number(time);

  if (
    !Number.isInteger(requestedServings) ||
    requestedServings < 1 ||
    !Number.isFinite(requestedBudget) ||
    requestedBudget < 0 ||
    !Number.isFinite(requestedTime) ||
    requestedTime <= 0 ||
    !Array.isArray(exclude)
  ) {
    return [];
  }

  // 현재 예시 데이터에는 식단 적합성 검증 정보가 부족함
  if (diet && diet !== "제한 없음") {
    return [];
  }

  return fallbackMenus
    .filter((menu) =>
      Number.isInteger(menu.baseServings) && menu.baseServings > 0
    )
    .filter((menu) => menu.minutes <= requestedTime)
    .filter((menu) =>
      menu.ingredients.every(
        (ingredient) => !exclude.includes(ingredient.name)
      )
    )
    .map((menu) => {
      
const ingredients = menu.ingredients.map((ingredient) => {
  const scaledQuantity =
    (ingredient.quantity * requestedServings) / menu.baseServings;

  const quantity =
    ingredient.unit === "개"
      ? Math.ceil(scaledQuantity)
      : Math.round(scaledQuantity * 10) / 10;

  const result = calculateIngredientPrice(
    ingredient.name,
    quantity,
    ingredient.unit
  );


        return result ?? {
          name: ingredient.name,
          amount: `${quantity}${ingredient.unit}`,
          owned: false,
          cost: null,
          purchase: "가격 확인 필요",
          price: null,
        };
      });

      const unknownPrice = ingredients.some(
        (ingredient) => ingredient.price === null
      );

      const total = unknownPrice
        ? null
        : ingredients.reduce((sum, ingredient) => sum + ingredient.price, 0);

      return {
        ...menu,
        servings: requestedServings,
        ingredients,
        owned: [],
        shopping: ingredients,
        cost: ingredients.some((item) => item.cost === null)
          ? null
          : ingredients.reduce((sum, item) => sum + item.cost, 0),
        total,
      };
        })
    .filter((menu) => menu.total !== null && menu.total <= requestedBudget);
}
