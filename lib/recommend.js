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

export async function requestMenus(mode, form) {
  const pantry = mode === 'fridge' ? splitItems(form.pantry) : [];
  const menus = catalog.menus.map(menu => priceMenu(menu, Number(form.servings), pantry));
  if (mode === 'search') return menus.filter(m => m.name.replaceAll(' ','') === form.food.trim().replaceAll(' ',''));
  if (mode === 'fridge') return menus.filter(m=>m.owned.length).sort((a,b)=>b.owned.length-a.owned.length || a.total-b.total);
  const excluded = splitItems(form.exclude);
  return menus.filter(m=>m.total <= Number(form.budget) && m.minutes <= Number(form.time)
    && (!form.diet || m.tags.includes(form.diet)) && !m.ingredients.some(i=>excluded.includes(i.name))).slice(0,3);
}
