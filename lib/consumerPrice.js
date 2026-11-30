
const CONSUMER_API_URL =
  "https://apis.data.go.kr/B551919/ProductPriceInfoService";

// 기존 배포 설정과 팀원 환경에서 사용하는 변수명을 모두 지원한다.
function consumerApiKey() {
  return process.env.CONSUMER_PRICE_API_KEY || process.env.KCA_SERVICE_KEY;
}

export async function fetchConsumerProducts() {
  const apiKey = consumerApiKey();

  if (!apiKey) {
    console.error("한국소비자원 API 인증키가 없습니다.");
    return null;
  }

  const url = new URL(
    `${CONSUMER_API_URL}/getProductInfoSvc.do`
  );

  url.searchParams.set("ServiceKey", apiKey);

  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      console.error(
        "한국소비자원 API HTTP 오류:",
        response.status
      );
      return null;
    }

    return await response.text();
  } catch (error) {
    console.error(
      "한국소비자원 API 조회 실패:",
      error.message
    );
    return null;
  }
}

export async function fetchConsumerPrices(
  goodInspectDay,
  goodId = null
) {
  const apiKey = consumerApiKey();

  if (!apiKey) {
    console.error("한국소비자원 API 인증키가 없습니다.");
    return null;
  }

  const url = new URL(
    `${CONSUMER_API_URL}/getProductPriceInfoSvc`
  );

  url.searchParams.set("serviceKey", apiKey);
  url.searchParams.set("goodInspectDay", goodInspectDay);

  if (goodId) {
    url.searchParams.set("goodId", String(goodId));
  }

  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      console.error(
        "한국소비자원 가격 API HTTP 오류:",
        response.status
      );
      return null;
    }

    return await response.text();
  } catch (error) {
    console.error(
      "한국소비자원 가격 API 조회 실패:",
      error.message
    );
    return null;
  }
}

export async function searchConsumerProducts(keyword) {
  if (typeof keyword !== "string" || !keyword.trim()) {
    return [];
  }

  const xml = await fetchConsumerProducts();

  if (!xml || !/<resultCode>00<\/resultCode>/i.test(xml)) {
    return [];
  }

  const items = [
    ...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi),
  ];

  const getValue = (itemXml, tag) => {
    const match = itemXml.match(
      new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i")
    );

    return match ? match[1].trim() : null;
  };

  const products = items.map((match) => ({
    goodId: getValue(match[1], "goodId"),
    goodName: getValue(match[1], "goodName"),
  }));

  const cleanedKeyword = keyword.trim();

  return products.filter(
    (product) =>
      product.goodId &&
      product.goodName &&
      product.goodName.includes(cleanedKeyword)
  );
}

export async function getConsumerProductPrices(
  keyword,
  inspectDay = "20261120"
) {
  const products = await searchConsumerProducts(keyword);

  if (products.length === 0) {
    return [];
  }

  const results = [];

  for (const product of products) {
    const xml = await fetchConsumerPrices(
      inspectDay,
      product.goodId
    );

    if (!xml || !/<resultCode>00<\/resultCode>/i.test(xml)) {
      continue;
    }

    const records = [
      ...xml.matchAll(
        /<iros\.openapi\.service\.vo\.goodPriceVO>([\s\S]*?)<\/iros\.openapi\.service\.vo\.goodPriceVO>/gi
      ),
    ];

    const prices = records
      .map((match) => {
        const record = match[1];

        const id = record.match(
          /<goodId>([^<]*)<\/goodId>/i
        )?.[1];

        const rawPrice = record.match(
          /<goodPrice>([^<]*)<\/goodPrice>/i
        )?.[1];

        if (id !== product.goodId || !rawPrice) {
          return null;
        }

        const price = Number(rawPrice.replace(/,/g, ""));

        return Number.isFinite(price) && price > 0
          ? price
          : null;
      })
      .filter((price) => price !== null);

    if (prices.length === 0) {
      continue;
    }

    const averagePrice = Math.round(
      prices.reduce((sum, price) => sum + price, 0) /
        prices.length
    );

    results.push({
      goodId: product.goodId,
      goodName: product.goodName,
      averagePrice,
      sampleCount: prices.length,
      inspectDay,
      source: "한국소비자원 생필품 가격 API",
    });
  }

  return results;
}

export function parseConsumerPackage(goodName) {
  if (typeof goodName !== "string") {
    return null;
  }

  const match = goodName.match(
    /(\d+(?:\.\d+)?)\s*(kg|ml|g|l)(?=\s*[)\]\/,]|$)/i
  );

  if (!match) {
    return null;
  }

  const quantity = Number(match[1]);
  const unit = match[2].toLowerCase();

  if (!Number.isFinite(quantity) || quantity <= 0) {
    return null;
  }

  if (unit === "kg") {
    return { quantity: quantity * 1000, unit: "g" };
  }

  if (unit === "l") {
    return { quantity: quantity * 1000, unit: "ml" };
  }

  return { quantity, unit };
}

export async function getConsumerIngredientPrice(
  ingredientName,
  amount,
  unit
) {
  const quantity = Number(amount);
  const inputUnit = String(unit).toLowerCase();

  if (!Number.isFinite(quantity) || quantity <= 0) {
    return null;
  }

  const normalizedAmount =
    inputUnit === "kg" || inputUnit === "l"
      ? quantity * 1000
      : quantity;

  const normalizedUnit =
    inputUnit === "kg"
      ? "g"
      : inputUnit === "l"
        ? "ml"
        : inputUnit;

  const products = await getConsumerProductPrices(
    ingredientName
  );

  const candidates = products
    .map((product) => {
      const pack = parseConsumerPackage(product.goodName);

      if (!pack || pack.unit !== normalizedUnit) {
        return null;
      }

      const unitPrice =
        product.averagePrice / pack.quantity;

      return {
        name: ingredientName,
        product_name: product.goodName,
        amount: `${quantity}${unit}`,
        cost: Math.round(unitPrice * normalizedAmount),
        price: product.averagePrice,
        package_quantity: pack.quantity,
        package_unit: pack.unit,
        source: product.source,
        price_date: product.inspectDay,
        price_type: "한국소비자원 조사 평균가격",
      };
    })
    .filter(Boolean);

  if (candidates.length === 0) {
    return null;
  }

  candidates.sort(
    (a, b) =>
      a.price / a.package_quantity -
      b.price / b.package_quantity
  );

  return candidates[0];
}
