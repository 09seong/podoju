
const KAMIS_URL = "https://www.kamis.or.kr/service/price/xml.do";

/**
 * KAMIS에서 식재료 소매가격 정보를 조회합니다.
 * 인증키가 없거나 요청이 실패하면 null을 반환합니다.
 */
export async function fetchKamisPrices(categoryCode = "200") {
  const apiKey = process.env.KAMIS_API_KEY;
  const apiId = process.env.KAMIS_API_ID;

  // 아직 인증키가 발급되지 않은 경우
  if (!apiKey || !apiId) {
    console.log("KAMIS 인증 정보가 없어 조회를 건너뜁니다.");
    return null;
  }

  const params = new URLSearchParams({
    action: "dailyPriceByCategoryList",
    p_cert_key: apiKey,
    p_cert_id: apiId,
    p_returntype: "json",
    p_product_cls_code: "01",
    p_item_category_code: categoryCode,
    p_country_code: "1101",
    p_regday: getKamisQueryDate(),
    p_convert_kg_yn: "N",

  });

  try {
    const response = await fetch(`${KAMIS_URL}?${params}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      console.error("KAMIS HTTP 오류:", response.status);
      return null;
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error("KAMIS 조회 실패:", error.message);
    return null;
  }
}

export function normalizeKamisPrices(data) {

const responseData = data?.data;

if (
  !responseData ||
  Array.isArray(responseData) ||
  responseData.error_code !== "000"
) {
  return [];
}

const items = responseData.item;

if (!items) {
  return [];
}


  const list = Array.isArray(items) ? items : [items];

  return list
    .map((item) => {
      const priceText = String(item.dpr1 ?? "")
        .replaceAll(",", "")
        .trim();

      const price = Number(priceText);

      if (
        !item.item_name ||
        !item.unit ||
        !priceText ||
        !Number.isFinite(price) ||
        price <= 0
      ) {
        return null;
      }

      return {
        name: item.item_name,
        variety: item.kind_name,
        unit: item.unit,
        price,
        source: "KAMIS",
      };
    })
    .filter(Boolean);
}

export function convertKamisUnit(item) {
  const unitText = String(item.unit ?? "")
    .replace(/\s/g, "")
    .toLowerCase();

  const match = unitText.match(/^(\d+(?:\.\d+)?)(kg|g)$/);

  if (!match) {
    return null;
  }

  const amount = Number(match[1]);
  const unit = match[2];

  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  const quantityInGrams =
    unit === "kg" ? amount * 1000 : amount;

  return {
    name: item.name,
    variety: item.variety,
    unit: "g",
    reference_quantity: quantityInGrams,
    reference_price: item.price,
    source: item.source,
    price_type: "KAMIS 조사 기준 추정가격",
  };
}

export function calculateKamisUsageCost(item, quantity, unit) {
  if (!item || unit !== item.unit) {
    return null;
  }

  if (
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    !Number.isFinite(item.reference_quantity) ||
    item.reference_quantity <= 0 ||
    !Number.isFinite(item.reference_price) ||
    item.reference_price <= 0
  ) {
    return null;
  }

  const cost = Math.round(
    (quantity / item.reference_quantity) *
      item.reference_price
  );

  return {
    name: item.name,
    amount: `${quantity}${unit}`,
    cost,
    price_type: "KAMIS 조사 기준 추정 사용 원가",
    source: item.source,
  };
}

export function convertKamisToIngredient(item, quantity, unit, owned = false) {
  const result = calculateKamisUsageCost(item, quantity, unit);

  if (!result) {
    return null;
  }

  return {
    name: result.name,
    amount: result.amount,
    owned,
    cost: result.cost,
    purchase: owned ? "구매 불필요" : "구매 가격 확인 필요",
    price: owned ? 0 : null,
    source: result.source,
    price_type: result.price_type,
  };
}

export async function getKamisIngredientPrices() {
  const categories = ["100", "200", "300", "400", "500", "600"];

  const responses = await Promise.all(
    categories.map((category) => fetchKamisPrices(category))
  );

  const allItems = responses.flatMap((response) => {
    if (!response) {
      return [];
    }

    return normalizeKamisPrices(response)
      .map(convertKamisUnit)
      .filter(Boolean);
  });

  // 같은 이름의 식재료가 여러 번 등장할 수 있으므로
  // 중복 데이터를 임의로 선택하지 않고 일단 모두 반환
  
  // 중복된 이름의 식재료는 가격을 임의로 선택하지 않음
  return filterUnambiguousKamisPrices(allItems);

}

export function filterUnambiguousKamisPrices(items) {
  const groups = new Map();

  // 같은 이름의 식재료끼리 묶기
  for (const item of items) {
    if (
      !item.name ||
      item.unit !== "g" ||
      !Number.isFinite(item.reference_quantity) ||
      item.reference_quantity <= 0 ||
      !Number.isFinite(item.reference_price) ||
      item.reference_price <= 0
    ) {
      continue;
    }

    const names = [item.name];
    if (item.name === "돼지고기" && item.variety) {
      names.push(item.name + " " + item.variety);
    }
    if (item.name === "파" && item.variety === "대파") names.push("대파");
    for (const name of names) {
      const group = groups.get(name) ?? [];
      group.push(item);
      groups.set(name, group);
    }
  }

  const results = [];

  for (const [name, group] of groups) {
    // 각 조사 가격을 1g당 가격으로 환산
    const unitPrices = group
      .map(
        (item) =>
          item.reference_price / item.reference_quantity
      )
      .sort((a, b) => a - b);

    const middle = Math.floor(unitPrices.length / 2);

    // 가격 중앙값 계산
    const median =
      unitPrices.length % 2 === 1
        ? unitPrices[middle]
        : (unitPrices[middle - 1] + unitPrices[middle]) / 2;

    results.push({
      name,
      unit: "g",
      reference_quantity: 1000,
      reference_price: median * 1000,
      source: "KAMIS",
      price_type:
        group.length > 1
          ? "KAMIS 복수 조사값 중앙값 기준 추정가격"
          : "KAMIS 조사 기준 추정가격",
    });
  }

  return results;
}

function getKamisQueryDate() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const get = (type) =>
    Number(parts.find((part) => part.type === type).value);

  const date = new Date(
    Date.UTC(
      get("year"),
      get("month") - 1,
      get("day") - 1
    )
  );

  // 주말이면 최근 평일을 선택
  while (date.getUTCDay() === 0 || date.getUTCDay() === 6) {
    date.setUTCDate(date.getUTCDate() - 1);
  }

  return date.toISOString().slice(0, 10);
}
