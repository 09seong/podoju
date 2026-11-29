import catalog from './sample.json';

export const splitItems = text => text.split(/[,·，\n]+/).map(item => item.trim()).filter(Boolean);

// 예시 가격표 기반 응답. 보유 재료는 필요한 분량이 충분하다고 가정한다.
function priceMenu(menu, servings, pantry) {
  const ingredients = Object.entries(menu.ingredients).map(([name, perPerson]) => {
    const [size, unit, pack, price] = catalog.prices[name];
    const quantity = perPerson * servings;
    const owned = pantry.includes(name);
    const count = owned ? 0 : Math.ceil(quantity / size);
    return { name, amount: quantity + unit, owned, cost: Math.round(price * quantity / size),
      purchase: size + unit + ' × ' + count + pack, price: count * price };
  });
  return { ...menu, servings, ingredients, owned: ingredients.filter(i=>i.owned),
    shopping: ingredients.filter(i=>!i.owned), cost: ingredients.reduce((s,i)=>s+i.cost,0),
    total: ingredients.reduce((s,i)=>s+i.price,0) };
}

export function menuRequest(mode, form) {
  const servings = Number(form.servings);
  if (mode === 'search') return { food: form.food.trim(), servings };
  if (mode === 'fridge') return { pantry: splitItems(form.pantry), servings };
  return { servings, budget: Number(form.budget), diet: form.diet,
    time: Number(form.time), exclude: splitItems(form.exclude) };
}


export async function requestMenus(mode, request, { simulateError = false } = {}) {
  if (simulateError) {
    throw new Error('예시 요청 오류');
  }


if (mode === 'ai' || mode === 'search' || mode === 'fridge') {
  const url =
    mode === 'ai'
      ? '/api/menus/ai'
      : mode === 'search'
        ? '/api/menus/search'
        : '/api/menus/fridge';

  const response = await fetch(url, {

      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(request),
    });

    if (!response.ok) {
      throw new Error(`AI 추천 요청 실패 (${response.status})`);
    }

    const menus = await response.json();

    if (!Array.isArray(menus)) {
      throw new Error('AI 추천 응답 형식이 올바르지 않습니다.');
    }

    return menus;
  }

  // 음식 검색과 냉장고 추천은 기존 예시 기능 유지
  await new Promise(resolve => setTimeout(resolve, 500));

  const menus = catalog.menus.map(
    menu => priceMenu(menu, request.servings, request.pantry || [])
  );

  if (mode === 'search') {
    return menus.filter(
      m => m.name.replaceAll(' ', '') === request.food.replaceAll(' ', '')
    );
  }

  if (mode === 'fridge') {
    return menus
      .filter(m => m.owned.length)
      .sort((a, b) => b.owned.length - a.owned.length || a.total - b.total);
  }

  return [];
}

