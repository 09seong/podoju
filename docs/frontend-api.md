# 포도주 메뉴 탐색 API

## 연결 위치

현재 메뉴 조회는 HTTP 없이 로컬 예시 데이터로 동작한다. `app/page.js`의 제출 처리에서 `lib/recommend.js`의 `menuRequest(mode, form)`이 화면 입력을 아래 요청 객체로 정규화한다. 같은 파일의 비동기 함수 `requestMenus(mode, request, options)`에 실제 API 호출을 연결하면 된다. 이 함수에서 모드에 따라 POST 주소를 선택하고 요청 객체를 JSON으로 보낸 뒤 메뉴 배열을 반환한다. 아래 주소는 모두 **제안값**이다.

비교 목록과 상세는 같은 메뉴 객체를 공유한다. 목록에서 받은 재료, 금액, 조리 순서를 그대로 사용하므로 상세 조회 요청은 필요하지 않다. 인원과 요청 조건은 화면 상태에 유지된다.

## 필드와 단위

| 필드 | 화면에서 사용하는 의미 |
| --- | --- |
| servings | 양의 정수 인원수. 모든 수량과 금액은 이 인원 전체 기준 |
| food / pantry / exclude | 음식 이름 문자열 / 보유 재료명 배열 / 제외 재료명 배열 |
| budget / diet / time | 전체 장보기 예산(원) / 식단 문자열(빈 문자열이면 제한 없음) / 조리 가능 시간(분) |
| name / tags / minutes / steps | 메뉴명 / 식단 태그 배열 / 조리 시간(분) / 순서대로 표시할 조리 설명 문자열 배열 |
| cost / total | 모든 재료의 사용 원가 합계(원) / 추가로 사야 할 포장 구매액 합계(원) |
| ingredients / owned / shopping | 전체 재료 / 보유 재료 / 추가 구매 재료. 세 배열의 항목 구조는 동일 |
| 재료의 name / amount / owned | 이름 / 해당 인원에 필요한 양과 단위를 합친 표시 문자열 / 충분히 보유했는지 여부 |
| 재료의 cost / purchase / price | 사용 분량의 원가(원) / 포장 크기와 구매 개수를 포함한 표시 문자열 / 구매 개수 전체의 가격(원) |

보유 재료는 필요한 양이 충분하다고 가정한다. 보유 재료의 사용 원가는 유지되고 구매 개수와 가격은 0이 된다. 장보기 체크는 합계를 변경하지 않는다.

검색은 공백을 무시한 이름 일치로 첫 메뉴를 연다. AI 추천은 예산·시간 상한과 식단·제외 재료 조건을 모두 적용해 최대 3개를 반환한다. 냉장고 추천은 보유 재료가 하나 이상 겹치는 메뉴를 활용 재료 수 내림차순, 장보기 금액 오름차순으로 반환한다.

결과 없음은 빈 배열 `[]`이다. 실패는 예외로 전달한다. 실제 연결 시 HTTP 오류 응답도 예외로 변환해야 입력을 보존하는 재시도 화면이 열린다. 예시 구현은 로딩 표시를 위해 약 0.5초 대기하며, 화면의 ‘다음 요청에서 오류 한 번 보기’는 로컬 옵션 `simulateError`만 설정한다. 이 옵션은 HTTP 요청 본문에서 제외한다.

## 음식 검색

제안 주소 `POST /api/menus/search`

요청 예시

```json
{"food":"제육볶음","servings":2}
```

응답 예시

```json
[
  {
    "name": "제육볶음",
    "minutes": 20,
    "tags": ["고단백"],
    "ingredients": [
      {"name":"돼지고기","amount":"300g","owned":false,"cost":3600,"purchase":"500g × 1팩","price":6000},
      {"name":"양파","amount":"100g","owned":false,"cost":400,"purchase":"200g × 1개","price":800},
      {"name":"고추장","amount":"30g","owned":false,"cost":420,"purchase":"100g × 1통","price":1400}
    ],
    "steps": ["돼지고기와 양파를 한입 크기로 썰어요.","고기에 고추장과 물을 조금 넣고 버무려요.","달군 팬에 양파와 고기를 넣고 속까지 익혀요."],
    "servings": 2,
    "owned": [],
    "shopping": [
      {"name":"돼지고기","amount":"300g","owned":false,"cost":3600,"purchase":"500g × 1팩","price":6000},
      {"name":"양파","amount":"100g","owned":false,"cost":400,"purchase":"200g × 1개","price":800},
      {"name":"고추장","amount":"30g","owned":false,"cost":420,"purchase":"100g × 1통","price":1400}
    ],
    "cost": 4420,
    "total": 8200
  }
]
```

## 조건별 AI 추천

제안 주소 `POST /api/menus/ai`

요청 예시

```json
{"servings":2,"budget":10000,"diet":"고단백","time":20,"exclude":[]}
```

응답 예시

```json
[
  {
    "name": "제육볶음",
    "minutes": 20,
    "tags": ["고단백"],
    "ingredients": [
      {"name":"돼지고기","amount":"300g","owned":false,"cost":3600,"purchase":"500g × 1팩","price":6000},
      {"name":"양파","amount":"100g","owned":false,"cost":400,"purchase":"200g × 1개","price":800},
      {"name":"고추장","amount":"30g","owned":false,"cost":420,"purchase":"100g × 1통","price":1400}
    ],
    "steps": ["돼지고기와 양파를 한입 크기로 썰어요.","고기에 고추장과 물을 조금 넣고 버무려요.","달군 팬에 양파와 고기를 넣고 속까지 익혀요."],
    "servings": 2,
    "owned": [],
    "shopping": [
      {"name":"돼지고기","amount":"300g","owned":false,"cost":3600,"purchase":"500g × 1팩","price":6000},
      {"name":"양파","amount":"100g","owned":false,"cost":400,"purchase":"200g × 1개","price":800},
      {"name":"고추장","amount":"30g","owned":false,"cost":420,"purchase":"100g × 1통","price":1400}
    ],
    "cost": 4420,
    "total": 8200
  },
  {
    "name": "두부 계란찜",
    "minutes": 15,
    "tags": ["고단백","저탄수","저칼로리"],
    "ingredients": [
      {"name":"두부","amount":"200g","owned":false,"cost":1000,"purchase":"300g × 1모","price":1500},
      {"name":"계란","amount":"2개","owned":false,"cost":1000,"purchase":"6개 × 1팩","price":3000},
      {"name":"양파","amount":"50g","owned":false,"cost":200,"purchase":"200g × 1개","price":800},
      {"name":"간장","amount":"10ml","owned":false,"cost":120,"purchase":"100ml × 1병","price":1200}
    ],
    "steps": ["두부를 으깨고 양파를 잘게 다져요.","계란을 풀고 준비한 재료, 간장, 물을 조금 섞어요.","내열 그릇에 담아 찜기에서 속까지 익혀요."],
    "servings": 2,
    "owned": [],
    "shopping": [
      {"name":"두부","amount":"200g","owned":false,"cost":1000,"purchase":"300g × 1모","price":1500},
      {"name":"계란","amount":"2개","owned":false,"cost":1000,"purchase":"6개 × 1팩","price":3000},
      {"name":"양파","amount":"50g","owned":false,"cost":200,"purchase":"200g × 1개","price":800},
      {"name":"간장","amount":"10ml","owned":false,"cost":120,"purchase":"100ml × 1병","price":1200}
    ],
    "cost": 2320,
    "total": 6500
  },
  {
    "name": "닭가슴살 숙주볶음",
    "minutes": 18,
    "tags": ["고단백","저탄수","저칼로리"],
    "ingredients": [
      {"name":"닭가슴살","amount":"300g","owned":false,"cost":3375,"purchase":"400g × 1팩","price":4500},
      {"name":"숙주","amount":"160g","owned":false,"cost":960,"purchase":"200g × 1봉","price":1200},
      {"name":"간장","amount":"16ml","owned":false,"cost":192,"purchase":"100ml × 1병","price":1200}
    ],
    "steps": ["닭가슴살을 얇게 썰고 숙주를 씻어요.","팬에 물을 조금 두르고 닭고기를 속까지 익혀요.","숙주와 간장을 넣고 센 불에 짧게 볶아요."],
    "servings": 2,
    "owned": [],
    "shopping": [
      {"name":"닭가슴살","amount":"300g","owned":false,"cost":3375,"purchase":"400g × 1팩","price":4500},
      {"name":"숙주","amount":"160g","owned":false,"cost":960,"purchase":"200g × 1봉","price":1200},
      {"name":"간장","amount":"16ml","owned":false,"cost":192,"purchase":"100ml × 1병","price":1200}
    ],
    "cost": 4527,
    "total": 6900
  }
]
```

## 냉장고 재료 활용

제안 주소 `POST /api/menus/fridge`

요청 예시

```json
{"pantry":["두부","계란","양파"],"servings":2}
```

응답 예시

```json
[
  {
    "name": "두부 계란찜",
    "minutes": 15,
    "tags": ["고단백","저탄수","저칼로리"],
    "ingredients": [
      {"name":"두부","amount":"200g","owned":true,"cost":1000,"purchase":"300g × 0모","price":0},
      {"name":"계란","amount":"2개","owned":true,"cost":1000,"purchase":"6개 × 0팩","price":0},
      {"name":"양파","amount":"50g","owned":true,"cost":200,"purchase":"200g × 0개","price":0},
      {"name":"간장","amount":"10ml","owned":false,"cost":120,"purchase":"100ml × 1병","price":1200}
    ],
    "steps": ["두부를 으깨고 양파를 잘게 다져요.","계란을 풀고 준비한 재료, 간장, 물을 조금 섞어요.","내열 그릇에 담아 찜기에서 속까지 익혀요."],
    "servings": 2,
    "owned": [
      {"name":"두부","amount":"200g","owned":true,"cost":1000,"purchase":"300g × 0모","price":0},
      {"name":"계란","amount":"2개","owned":true,"cost":1000,"purchase":"6개 × 0팩","price":0},
      {"name":"양파","amount":"50g","owned":true,"cost":200,"purchase":"200g × 0개","price":0}
    ],
    "shopping": [
      {"name":"간장","amount":"10ml","owned":false,"cost":120,"purchase":"100ml × 1병","price":1200}
    ],
    "cost": 2320,
    "total": 1200
  },
  {
    "name": "고추장 돼지고기와 닭가슴살을 곁들인 두부 숙주 계란볶음",
    "minutes": 30,
    "tags": ["고단백"],
    "ingredients": [
      {"name":"돼지고기","amount":"120g","owned":false,"cost":1440,"purchase":"500g × 1팩","price":6000},
      {"name":"닭가슴살","amount":"100g","owned":false,"cost":1125,"purchase":"400g × 1팩","price":4500},
      {"name":"두부","amount":"100g","owned":true,"cost":500,"purchase":"300g × 0모","price":0},
      {"name":"숙주","amount":"80g","owned":false,"cost":480,"purchase":"200g × 1봉","price":1200},
      {"name":"계란","amount":"2개","owned":true,"cost":1000,"purchase":"6개 × 0팩","price":0},
      {"name":"양파","amount":"60g","owned":true,"cost":240,"purchase":"200g × 0개","price":0},
      {"name":"고추장","amount":"16g","owned":false,"cost":224,"purchase":"100g × 1통","price":1400},
      {"name":"간장","amount":"6ml","owned":false,"cost":72,"purchase":"100ml × 1병","price":1200}
    ],
    "steps": ["두부와 양파, 두 가지 고기를 한입 크기로 썰어요.","팬에 고기를 먼저 익히고 양파와 두부를 넣어요.","숙주, 고추장, 간장을 넣고 볶다가 계란을 풀어 넣고 완전히 익혀요."],
    "servings": 2,
    "owned": [
      {"name":"두부","amount":"100g","owned":true,"cost":500,"purchase":"300g × 0모","price":0},
      {"name":"계란","amount":"2개","owned":true,"cost":1000,"purchase":"6개 × 0팩","price":0},
      {"name":"양파","amount":"60g","owned":true,"cost":240,"purchase":"200g × 0개","price":0}
    ],
    "shopping": [
      {"name":"돼지고기","amount":"120g","owned":false,"cost":1440,"purchase":"500g × 1팩","price":6000},
      {"name":"닭가슴살","amount":"100g","owned":false,"cost":1125,"purchase":"400g × 1팩","price":4500},
      {"name":"숙주","amount":"80g","owned":false,"cost":480,"purchase":"200g × 1봉","price":1200},
      {"name":"고추장","amount":"16g","owned":false,"cost":224,"purchase":"100g × 1통","price":1400},
      {"name":"간장","amount":"6ml","owned":false,"cost":72,"purchase":"100ml × 1병","price":1200}
    ],
    "cost": 5081,
    "total": 14300
  },
  {
    "name": "제육볶음",
    "minutes": 20,
    "tags": ["고단백"],
    "ingredients": [
      {"name":"돼지고기","amount":"300g","owned":false,"cost":3600,"purchase":"500g × 1팩","price":6000},
      {"name":"양파","amount":"100g","owned":true,"cost":400,"purchase":"200g × 0개","price":0},
      {"name":"고추장","amount":"30g","owned":false,"cost":420,"purchase":"100g × 1통","price":1400}
    ],
    "steps": ["돼지고기와 양파를 한입 크기로 썰어요.","고기에 고추장과 물을 조금 넣고 버무려요.","달군 팬에 양파와 고기를 넣고 속까지 익혀요."],
    "servings": 2,
    "owned": [
      {"name":"양파","amount":"100g","owned":true,"cost":400,"purchase":"200g × 0개","price":0}
    ],
    "shopping": [
      {"name":"돼지고기","amount":"300g","owned":false,"cost":3600,"purchase":"500g × 1팩","price":6000},
      {"name":"고추장","amount":"30g","owned":false,"cost":420,"purchase":"100g × 1통","price":1400}
    ],
    "cost": 4420,
    "total": 7400
  }
]
```

## 결제 인계

메뉴 API와 별도다. `app/premium.js`가 토스 결제창을 열고 `app/payment/result/page.js`가 리다이렉트 결과를 처리한다. 기존 `app/api/payment/confirm/route.js`의 승인 결과를 사용한다. 결제 결과 미리보기는 개발 서버에서만 제공하며 승인 요청을 보내지 않는다. 실제 구독 권한 저장과 팀 백엔드 연동, 테스트 상점의 승인 검증은 후속 작업이다.
