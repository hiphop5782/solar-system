# 🚀 신기한 우주 여행 (3D 태양계) — 프로젝트 인수인계 문서

6세 아이가 태양계와 우주를 쉽고 재미있게 이해할 수 있도록 만든 **인터랙티브 3D 웹 애플리케이션**입니다.
메인 PC에서 이어서 작업할 때 이 문서와 [docs/conversation_history.md](docs/conversation_history.md)를 참고하면 전체 맥락을 그대로 이어갈 수 있습니다.

---

## 1. 기술 스택 및 배포 구조
- **프론트엔드**: 순수 HTML / CSS / JavaScript (ES Modules, 빌드 도구 없음)
- **3D 엔진**: Three.js (`0.170.0`, `importmap`으로 CDN 로드 — `OrbitControls`, `CSS2DRenderer`)
- **호스팅 / 도메인**: GitHub Pages + 커스텀 도메인 `https://solar.sysout.co.kr` (`CNAME`)
- **자동 배포**: [.github/workflows/deploy.yml](.github/workflows/deploy.yml)
  - `deploy` 브랜치에 push되면 `index.html`, `styles.css`, `CNAME`, `src/`만 `_site/`로 모아 GitHub Pages에 자동 배포합니다.
  - **작업 규칙**: `main`에서 개발/커밋 후 `deploy` 브랜치로 병합하여 push합니다.
  - **캐시 주의**: GitHub Pages + Cloudflare 앞단 캐시(최대 10분) 때문에 코드 수정 시 `index.html`과 `src/main.js`·`src/events.js`의 import 쿼리 문자열(`?v=17` 등)을 함께 올려주는 것이 좋습니다.

---

## 2. 파일 구성
- [index.html](index.html) — 상단 HUD, 우측 설명 카드, 지구 하늘 별자리 패널, 우주 체험 배너, 하단 행성 도크
- [styles.css](styles.css) — `Jua` + `Noto Sans KR` 폰트, 유리 질감 UI, 반응형 레이아웃 (`--hud-bottom` 동적 계산)
- [src/main.js](src/main.js) — 3D 씬, 태양 점광원(`PointLight`) 실시간 그림자, 소행성대, 실제 천구 좌표 별자리, 지구 하늘 보기, 전체화면(`requestFullscreen`) 처리
- [src/textures.js](src/textures.js) — 외부 이미지 없이 캔버스로 생성하는 태양·행성·구름·토성 고리(카시니 간극) 절차적 텍스처
- [src/data/planets.js](src/data/planets.js) — 태양, 8개 행성, 주요 위성 13개 데이터 (`kidRadius`/`kidDistance` 탐험 비율 + `realRadius`/`realDistance` 실제 비율, `eccentricity`, `inclinationDeg`, `ascendingNodeDeg`, `perihelionDeg`, 6세 눈높이 설명)
- [src/data/constellations.js](src/data/constellations.js) — J2000 적경·적위 좌표 기반 7개 별자리(북두칠성, 북극성, 카시오페이아, 오리온자리, 남십자성, 백조자리, 전갈자리)
- [src/data/countries.js](src/data/countries.js) — 나라별 위도·경도 데이터 (`한국`, `미국`, `영국`, `호주`, `북극권`, `적도`)
- [src/events.js](src/events.js) — 7가지 `✨ 우주 체험` 시뮬레이션 컨트롤러
- [src/planet-look.js](src/planet-look.js) — 태양계 화면의 행성 겉모습(v204, 클로드). 행성·위성 무늬를 GPU 셰이더로 시작할 때 한 번 구워 씀(3D 노이즈라 이음매·극 찌그러짐 없음, 외부 사진 없음). 지구·달만 three.js 예제 사진(지구본 모드와 같은 것) + 밤 도시 불빛. 대기 테두리 빛, 끓는 태양 표면과 구 모양 코로나, 토성 고리(C·B·A 고리, 카시니·엥케 간극)와 고리↔행성 그림자는 계산으로 그림. 그림자 맵은 일식에 필요한 지구·달만 씀(위성 그림자가 큰 검은 구멍처럼 보이던 문제). TV(`lite`)는 큰 행성만 1024 크기로 굽고 작은 위성은 예전 그림
- [src/space-tour.js](src/space-tour.js) — 🌌 우주 순회 모드(v204, 클로드). 메뉴 '📺 우주 순회 모드', TV 메뉴 첫 줄, 주소 `/?tour=space`(바로가기 `/space`). 전체 → 태양·행성을 하나씩 천천히 돌아보며 이름·설명, 두 행성마다 우주 체험 하나(일식은 땅에서 본 뒤 우주에서, 혜성·탐사선·보이저는 카메라가 따라감). `REAL_EVENTS`(실제 일식·월식 날짜)와 `SHOWERS`(해마다 유성우)에서 10일 안에 일어나는 게 있으면 그 체험을 먼저 보여 주고, 왼쪽 위에 60일 안의 '실제 우주 소식'을 띄움. 이벤트 쪽은 events.js `getFocus()`(움직이는 것 위치)만 씀
- [src/landmark-tour.js](src/landmark-tour.js) — 🏛️ 명소 순회 모드(v205, 제미니). 메뉴 '📺 명소 순회 모드', 지구본 '명소 보기'/'기능 버튼', 도시 모드 하단 바, TV 메뉴, 주소 `/?tour=landmark&group=all|trad|kr|world&id=<명소id>`(바로가기 `/landmarks`). 4개 테마(전체·전통 유산·한국 도시·세계 9대 명소)별로 GLB 로드 완료까지 부드러운 암전 전환 후 명소 내 다중 포인트 드론 궤도 비행 + 마지막 스폿 자동 야경 전환 + 자막 카드 + ◀/⏸/▶/🌙/Esc/Space/방향키 지원.

---

## 3. 구현된 주요 기능 및 설계 결정
1. **두 가지 비율 모드**
   - `🌟 탐험 비율` (기본): 모든 행성과 고리가 한눈에 잘 보이도록 모은 비율
   - `🔭 실제 비율`: 태양(지구 109배)과 행성 크기·공전 거리(AU) 실제 비율
2. **실제 3D 타원 궤도 & 케플러 법칙**
   - 원 궤도가 아닌 실제 이심률(`eccentricity`), 궤도 경사(`inclinationDeg`), 승교점(`ascendingNodeDeg`), 근일점(`perihelionDeg`)을 반영하고, 태양에 가까울수록 빠르게 도는 케플러 제2법칙을 적용했습니다.
3. **행성별 위성 & 라벨 규칙**
   - 화성(2), 목성(4), 토성(3), 천왕성(2), 해왕성(1), 지구(달) 위성을 모두 3D로 공전시킵니다.
   - 전체 지도에서 시야를 가리지 않도록 **모든 위성(`달` 포함)은 지도 위 라벨(`showLabelOnMap: false`)을 숨기고**, 하단 도크 및 행성 설명 카드 내부 버튼(`🌙 이 행성의 달 친구들`)으로 탐색하도록 구성했습니다.
4. **기본 속도 체계**
   - 처음 접속 시 정신없지 않도록 **`기본(1배속)`**(`speedMultiplier = 0.1`)으로 시작하며 `2배속`, `5배속`, `10배속`, `50배속`으로 조절할 수 있습니다.
5. **`🔭 지구 하늘` (별자리 & 나라별 하늘)**
   - 지구 자전축 기울기(23.44°)를 반영한 천구 위에 실제 별자리를 배치했습니다.
   - 나라 선택(`한국`, `미국`, `영국`, `호주`, `북극권`, `적도`) 시 해당 위도에 맞는 대표 별자리 방향을 비춰줍니다.
6. **`✨ 우주 체험 ▾` (7가지 시뮬레이션, 자유 카메라 & 지구 시점 지원)**
   - `🌑 개기일식 체험`: 지구 시점 시 달이 태양을 100% 가려 코로나만 보이는 실제 일식 연출
   - `🌕 개기월식 (블러드문)`: 지구 그림자 속 붉은 달 연출
   - `🌅 해가 뜨고 지는 이유`: 실제 비율(`real`) + 지평선 나침반(`동쪽`·`남쪽`·`서쪽`·`북쪽`) + 나라별 위도·경도(낮/밤 시차 및 북반구·남반구 차이) 체험
   - `☄️ 혜성과 별똥별`: 태양 반대쪽으로 뻗는 혜성 꼬리 + 유성우
   - `🪐 행성 일렬 정렬`: 8개 행성 직렬 통과(느린 공전)
   - `🚀 달 탐사선 발사` / `🛰️ 화성 탐사선 발사`: 공전 중 발사 창 대기 → 미래 랑데부 지점(노란 원)을 향한 곡선 전이 궤도 비행 (카메라 앵글 고정 없음)
   - `🛸 보이저 1호 태양계 탈출`: 1977 그랜드 투어(목성·토성 스윙바이 후 35° 상승해 성간 우주 탈출)
7. **전체화면 모드 (`⛶ 전체화면`)**: 크로스 브라우저 Fullscreen API 적용 (광고는 아이 몰입도 유지를 위해 넣지 않기로 결정).

8. **`🤿 바닷속 탐험`** (지구본 → `🤿 바닷속 탐험` → 장소 선택)
   - 스쿠버 다이버 1인칭으로 햇빛이 드는 얕은 바다(15~20m)를 헤엄칩니다. 1 단위 = 실제 1m, 수면은 `y = 0` 입니다.
   - 장소 7곳: 그레이트배리어리프 산호초, 제주 서귀포 문섬 연산호, 캘리포니아 다시마 숲, 몰디브 라군, 홍해 산호 절벽, 하와이 용암 바다, 독도 바다. 생물 54종(장소마다 13~20마리)과 도감이 있습니다. 잠수 중 `🗺️ 다른 바다 보기`로 바로 다른 바다로 갑니다.
   - 📺 바다 순회 모드(옛 이름 전시 모드, `btn-ocean-tv`, 주소 `tv=1`): 메뉴를 숨기고 자동헤엄을 켠 채 (v180) 그 바다 도감의 친구를 가까운 순서로 모두 만나면 다음 바다로 넘어갑니다. 저장된 도감과 별개인 `tourMet`으로 세고, 45초 안에 두 번 못 만난 친구는 건너뜀. 화면 아래 `#ocean-tour`에 만난 친구가 켜지고, 마우스를 움직이면 커서가 3초 보임(`ocean-cursor`)(화면이 어두워졌다가 바다 이름이 크게 뜸). 특별한 순간이 진행 중이면 끝날 때까지 기다립니다. 자막·정보 카드가 커지고, 가능하면 화면 꺼짐을 막습니다(Wake Lock). 직접 움직이거나 👀 메뉴를 누르면 끝납니다.
   - 바다 공유 주소(v180): `id` 바다, `v` 자리·방향, `wx` 날씨, `tv=1` 순회 모드, `mt` 순회 중 만난 친구(도감 순서 2진수 → 36진수), `as=1` 자동헤엄, `fl` 따라가는 친구, `ui=0` 메뉴 숨김. 바다 고르는 지구본 화면은 `m=i&dm=<바다 id|1>`. 핀 클릭은 `stopPropagation`이라 `enterOceanDive`가 직접 주소를 갱신함. 헤엄치는 동안 4초마다 주소창도 갱신.
   - 🌤️ 시간대·날씨(`btn-ocean-weather`, 주소 `wx=s|r`): 맑은 낮 / 노을 / 비. 물빛 색조·밝기, 햇빛·햇살 기둥, 수면 창의 하늘색, 비 물결과 빗소리가 `WEATHER` 표에 따라 천천히 바뀝니다. 전시 모드는 바다마다 날씨를 무작위로 고릅니다.
   - 🌊 수면 위: 수면에서 위로(E)를 계속 누르면 고개를 물 밖으로 내밉니다(`HEAD_UP`). 하늘(해·구름), 물결 반사와 햇빛 반짝임, 비 오면 빗줄기가 보이고 소리도 먹먹함이 걷힙니다. 놓으면 천천히 다시 잠깁니다. 자동헤엄은 물속에만 있습니다.
   - 🪪 정보 카드([src/data/ocean-facts.js](src/data/ocean-facts.js)): 친구를 처음 발견하거나, 이미 만난 친구를 따라가거나 누르면 화면 오른쪽에 카드가 나옵니다. 학명, 다이버(1.75m)와 나란히 그린 크기 비교, 사는 깊이·먹이·수명, "알고 있었나요?" 한 줄이 들어가고, IUCN 준위협 이상이면 등급 배지를 붙입니다. 따라가는 동안은 계속 떠 있고, 아니면 14초 뒤 사라집니다. 폰에서는 왼쪽 위 정보창 아래에 짧게(크기 그림·표 없이) 나옵니다. 새 생물을 넣으면 `SEA_FACTS`에도 꼭 추가하세요.
   - 특별한 순간([src/ocean-events.js](src/ocean-events.js)): 바다마다 `SITE_EVENTS`에 적힌 장면을 아래쪽 버튼(`EVENT_INFO[].button`)으로 봅니다. 지금은 하와이만 있습니다. 🐋 고래 사냥(혹등고래 3마리가 멸치 떼 아래를 돌며 거품 그물을 치고 한꺼번에 솟구침)은 `auto: true`라 들어간 지 40초 뒤, 그 뒤 1분 30초~2분 30초마다 저절로도 일어납니다. 🌋 용암 분출은 실제로는 물을 흐리고 생물에게 위험해서 `auto: false` — 버튼을 눌렀을 때만 잠깐 보여 주고, 끝나면 굳은 용암까지 가라앉아 사라집니다. 🐟 물고기 떼 사냥(베이트볼)은 독도·다시마 숲·몰디브에서 `auto: true`로 일어납니다. 정어리 떼가 공처럼 뭉쳐 돌고, 사냥꾼(`BAIT`: 독도 참돌고래+바닷새, 다시마 숲 바다사자+갈색펠리컨, 몰디브 리프상어+전갱이 떼)이 빙 돌며 몰다가 돌진하면 떼에 구멍이 뚫리고 몇 마리씩 잡아먹힙니다. 바닷새는 하늘에서 거품 꼬리를 그리며 꽂힙니다. 자동헤엄 중이면 카메라가 장면을 보며 알맞은 거리를 지킵니다. 용암 불빛(PointLight)은 셰이더를 다시 만들지 않게 처음부터 밝기 0으로 넣어 둡니다.
   - 추가 장면(v164): 🧽 청소 정거장(그레이트배리어리프·몰디브·하와이·홍해 — `CLEANING_CLIENT`의 손님이 와서 멈추면 청소놀래기가 몸을 쪼음. 바위와 놀래기는 늘 있고 `pickStationSpot()`이 자리를 고름, 처음 가까이 가면 정보 카드), 🌀 쥐가오리 회오리(몰디브), 🌸 산호 산란·🐢 아기 거북(그레이트배리어리프), 🪼 해파리 떼(제주). 모두 `auto: true`. `EVENT_INFO[].dy`는 자동헤엄이 장면 중심보다 몇 m 위에서 볼지, `flat`은 평평한 바닥을, `fixed`는 정해진 자리(정거장)를 뜻합니다.
   - 갈라파고스(v165): 8번째 바다 `galapagos` 지형(검은 화산 바위 비탈). 새 생물 바다이구아나(`marineiguana`, 바닥을 기며 꼬리로 헤엄)·갈라파고스펭귄(`penguin`)은 `tools/ocean-creatures/build_creatures.py`로 만든 GLB(`GLB_VERSION` 5), 갈라파고스바다사자(`galapagossealion`)는 바다사자 모델을 다시 씀. 장면: 물고기 떼 사냥(바다사자+펭귄+푸른발얼가니새 `booby`), 청소 정거장(손님 귀상어).
   - 오른쪽 위(v166–167): ⛶ 전체화면 + 🙈/👀 메뉴 토글 한 개(`.ocean-keep`, 메뉴를 숨겨도 남음). 📺 TV 리모컨(v167–168, `src/tv-remote.js`): TV 브라우저 UA·`remote=1`·TV 전용 키(뒤로 LG 461/삼성 10009, 컬러키 403–406)로 켜짐(`body.tv-remote`). 모든 화면 공통: 방향키=보이는 버튼 사이 이동(`isShown`·`moveRemote`), OK=누르기(눌린 버튼이 사라지면 그 근처 버튼으로), 더 갈 버튼이 없으면 화면(태양계·지구본)을 그쪽으로 돌림, 뒤로=열린 메뉴→이전으로→태양계로→카드 닫기(main.js `installRemote`). 바닷속은 ocean.js 가 따로: 메뉴가 보이면 방향키=버튼 사이 이동(`.remote-focus`), OK=누르기, 뒤로·빨강=메뉴 숨김/보임, 초록=전시 모드, 노랑=날씨, 파랑=자동헤엄. 메뉴가 숨었으면 방향키=헤엄, 전시 모드 중엔 아무 키나 메뉴만 띄움. 뒤로 키를 브라우저가 가로채는 TV를 위해 바다에 있는 동안 `history.pushState` 한 칸을 쌓고 `popstate`로 받음.
   - 📺 TV 메뉴(v169): 리모컨에선 이게 기본. TV 로 열면(또는 아무 키나 누르면) 큰 버튼 메뉴(`.tv-menu`, ▲▼·OK·뒤로)가 뜸 — 바다 자동 구경(전시 모드)/바다 골라서 구경(자동헤엄)/여기서 자동 헤엄·날씨·소리·바다에서 나가기/지구본·태양계 보기/화면 버튼 직접 고르기/닫기. 항목은 main.js `tvMainMenu()`가 화면에 맞춰 만듦. '직접 고르기'(`remote.free`)일 때만 위의 방향키 버튼 고르기가 쓰이고, 뒤로를 누르면 TV 메뉴로 돌아감. 직접 고르기에서도 바다 도감 아이콘·지구본 핀은 너무 촘촘해서 뺌. TV 브라우저는 방향키·Enter 의 `e.code` 가 비어 있어서 그걸로도 TV 를 알아봄(`looksLikeTv`).
   - 메모리(v170): 바다 사건이 저절로 끝날 때 그 생물·새·물고기 떼를 `drop()`(ocean-events.js)으로 장면에서 빼면서 지오메트리·재질·질감까지 비움 — 예전엔 빼기만 하거나(사냥·회오리·아기 거북·해파리·청소 손님) 숨기기만 해서(고래 거품 그물) 전시 모드로 오래 틀면 사건마다 쌓여 TV가 멈췄음. 새 사건 코드도 끝날 때 꼭 `drop()`을 쓸 것. TV 브라우저(`TV_BROWSER`, 또는 주소 `lite=1`)는 해상도 1배·안티에일리어싱·그림자 끔.
   - 지형 충돌(v171): 사건 생물은 `solid(obj, r, clear, margin)`으로 표시해 두면 사건 update 뒤 `keepAboveFloor()`가 (1) 몸 둘레 r까지 잰 가장 높은 바닥 + clear 아래로 못 내려가게 하고, (2) 몸 겉모양 점들(긴 축 14토막의 위·아래·양옆 끝점, 큰 몸은 고르게 더)을 지금 자세로 계산해 지형 아래로 들어간 만큼 들어 올림. 고래는 `placeWhale`에서도 몸 둘레 5m + 몸을 세운 만큼 띄움. 사건 자리는 `highestFloor(x, z, EVENT_REACH[kind])`로 둘레가 탁 트인 깊은 물을 고름. 새 사건 생물도 `group.add(solid(...))`로 넣을 것.
   - 정보 카드(v172): 추적(watch)이 풀리면(`endWatch`, 자동헤엄 끔, 못 만난 친구로 바꿈) 떠 있는 카드를 `closeWatchedCard()`로 닫음(v176: 다른 친구 카드로 바뀌어 있어도 닫고, 따라가며 카드를 보여 주는 중 다른 친구를 새로 발견하면 카드는 그대로 두고 소식만 알림). 카드는 CSS transition(나타남 0.5s, 사라짐 0.8s)으로 페이드·슬라이드, 다른 친구 카드로 바뀔 땐 먼저 사라진 뒤(`FACT_FADE_MS`) 새 내용으로 나타남(`factToken`으로 겹친 요청 취소).
   - 살아있는 행동(v179, `src/ocean-behavior.js`): 물고기 떼(`buildSchool`의 `school.threats`)는 포식자·큰 동물·다이버가 가까우면 한 마리씩 비켜나 갈라졌다가 다시 모임. 가끔 임무(`c.mission`)가 생김: `greet`(돌고래·바다사자·펭귄이 다이버 둘레를 돎), `hunt`(포식자가 떼를 꿰뚫고 지나감), `graze`(거북·바다이구아나가 `grazeSpots`의 풀을 뜯음), 끝나면 `home`으로 평소 길에 돌아감. 가든일·흰동가리·가시복은 `model.shy`(0~1)로 숨거나 부풂. 특별한 사건 중에는 새 임무를 시작하지 않고, 자동헤엄 중이면 `spotlight`가 카메라를 돌려 줌. 거리·빠르기·글은 파일 위쪽 표에서 고침.
   - 질감과 움직임(v188): `src/ocean-textures.js`가 바위·모래·산호·비늘·살결 무늬를 코드로 만들고(256², TV 128²), `patchOceanMaterial`의 `fx.detail`(ground·rock·coral·skin)이 입힘. GLB 재질 이름이 `<종>_skin`이면 `dressSkin()`이 비늘/살결 노멀맵을 붙임. 산호 모양은 ocean-decor.js, 비탈에서는 `scatter`의 `hug`로 벽 쪽에서 자람. 헤엄은 `swimMotion()`(ocean.js)이 실제 빠르기·회전에 맞춰 `c.model.motion`의 beat(박자)·effort(세기)·bend(몸 휨)를 바꾸고, 물고기 떼는 `school.speed`·`school.curve`로 함께 휨. 사건 속 생물은 motion이 없어 일정한 박자로 헤엄침. TV(`LITE`)에서는 지형·산호·연산호 수와 면을 줄임.
   - 남극·강(v203): 장소 4곳 추가 — `antarctica`, `hangang`, `nile`(우간다 머치슨 폭포), `amazon`. 강은 `site.river.half`(물길 반폭)와 `riverMid(z)`·`riverBed()`로 둑을 만들고 다이버를 물길 안에 둠. 빙산·얼음판·다리 기둥·나무는 `obstacles`{x,z,r,y0}에 넣으면 `keepOut()`이 다이버와 동물을 비켜 가게 함(동물은 제 속도로 미끄러지듯 돌아감). 새 동물 GLB 22개는 `tools/ocean-creatures/build_world2.py`로 만들고, `loadSiteModels()`가 그 장소에 갈 때만 받음(`WORLD2`).
   - 여유로운 바다(v203): 전체 속도 `CALM = 0.7`, 숨 쉬러 오르내리기 `breatheClimb`, 언덕은 `hill`로 미리 보고 넘음. 쥐가오리 꼬리는 `wingFlap`이 몸을 따라 천천히 끌리게 함. 생태 장면: 문어 위장(`shy`), 곰치 입속 청소새우, 해초를 감은 해마, 거북 숨쉬기와 거품(`blowBubble`), 가까이 가면 한 번 들려주는 `NEAR_SAY`. 물고기 입·아가미·가슴지느러미·눈은 `markFace`의 `aFace` + 셰이더 `OCEAN_FACE`.
   - 지구본에서 바다 고르기(v173): 🤿 바닷속 탐험 메뉴를 열면 나라 핀 대신 `divePinsGroup`(main.js, DIVE_SITES마다 점+`.dive-pin` 라벨)이 보이고, 핀을 누르면 `enterOceanDive`. 아래 목록 버튼은 바로 들어가지 않고 `selectDiveSite` → `flyGlobeTo`로 지구본을 그 바다로 부드럽게 돌리고 핀을 반짝이게 함(TV 리모컨 `remote.on`일 땐 핀을 못 고르니 목록이 바로 들어감). 바닷속 '🗺️ 다른 바다 보기' 목록 끝의 '🌍 지구본에서 고르기'는 ocean.js `onGlobePick` 콜백 → 지구본으로 나와서 다이빙 메뉴를 엶.
   - 바다 식물(v174): ocean-decor.js에 seagrassGeo(잘피·거북말)·wakameGeo(미역)·sargassumGeo(모자반)·ulvaGeo(파래)·halimedaGeo(동전 해조)·padinaGeo(공작꼬리말)·caulerpaGeo(바다포도). ocean.js `buildPlants(t)`가 바다마다 실제로 자라는 것만 깖: 열대(reef·lagoon·wall)는 풀밭+할리메다·파디나·바다포도, 제주·독도는 미역·모자반·파래(+제주 잘피), 하와이는 파래(리무)·파디나, 갈라파고스는 이구아나 먹이 파래(초록·빨강), 다시마 숲 바닥은 파래·모자반.
   - 물속 소리([src/ocean-audio.js](src/ocean-audio.js)): 소리 파일 없이 Web Audio 로 합성합니다. 먹먹한 배경음(깊을수록 낮고 조용), 수면 가까이 파도 소리, 레귤레이터 호흡(날숨 거품과 같은 때), 딱총새우 타닥 소리(산호초일수록 많음), 헤엄치는 소리, 돌고래·혹등고래·바다사자·비늘돔 소리. 첫 클릭·키 입력 때 켜지고, 오른쪽 위 🔊 버튼으로 끄고 켭니다(localStorage `solar-ocean-sound`).
   - 54종 모두 Blender로 만든 GLB(`src/assets/models/ocean/<id>.glb`)를 씁니다. 물고기 30종은 [tools/ocean-creatures/build_fish.py](tools/ocean-creatures/build_fish.py), 거북·가오리·문어·해파리·포유류·갑각류·바닥 생물 24종은 [tools/ocean-creatures/build_creatures.py](tools/ocean-creatures/build_creatures.py)로 만들고 실행법은 각 파일 맨 위에 있습니다. 뒤쪽 24종은 지느러미발·팔·껍데기처럼 움직이는 부위가 이름 붙은 노드(원점이 관절)로 나뉘어 있어 `glbRig(id)`로 꺼내 움직입니다(`RIGGED`). GLB를 받기 전에는 절차적 모델로 보였다가, 받으면 바꿔 끼웁니다(`GLB_CREATURES`, `GLB_VERSION` in ocean-models.js). 물고기는 지느러미가 지느러미살이 있는 얇은 반투명 막(상어·개복치는 불투명)이고, 몸에는 비늘 법선 지도·아가미 뚜껑·옆줄이 있습니다. 질감은 WebP, 메시는 Draco 압축이라 54종이 약 5MB이고, 앱은 `DRACOLoader`로 풉니다.
   - [src/data/ocean.js](src/data/ocean.js): 장소·물빛·생물 배치·설명 / [src/ocean-models.js](src/ocean-models.js): 생물 모델과 공용 셰이더(물결 빛·해초 흔들림·물고기 몸 흔들기) / [src/ocean-decor.js](src/ocean-decor.js): 산호·해초·다시마·바위 모양 / [src/ocean.js](src/ocean.js): 지형·빛·조종·HUD.
   - 조종: W·S(수평으로만 앞뒤), A·D·◀▶(좌우 회전), E·Q(올라가기·내려가기, Space·C도 됨), Shift(빠르게), 드래그(둘러보기). `🏊 자동으로 헤엄치기`는 길목(waypoint)을 골라 좌우·위아래를 둘러보며 돌아다니다 생물을 발견하면 카메라로 따라가 보여 줍니다. 도감 목록에서 생물을 누르면 그 생물을 계속 따라갑니다(다시 누르면 그만). `🧭 친구 찾기`는 그쪽으로 고개를 돌려 줍니다. `🙈 메뉴 숨기기`, 12초 동안 입력이 없을 때, 자동헤엄을 켤 때 메뉴가 숨겨지고 오른쪽 위 `👀 메뉴` 버튼으로만 다시 보입니다(화면 클릭·키보드로는 안 나옴). 잠수 중에는 제목이 빠지고 지역 표시가 왼쪽 위 끝에 붙습니다(좁은 화면은 아이콘 줄 바로 아래).
   - 생물 움직임은 종마다 다릅니다(`MOVE` in ocean.js: wander·dart·patrol(8자)·cruise·breathe(수면에서 숨쉬기)·bottom·drift·crawl, 나머지는 원). 높이는 모델 크기를 재서 몸 아래 바닥 7곳 중 가장 높은 곳보다 위로 두어 땅에 묻히지 않게 합니다(정원장어·곰치는 일부러 묻힘). `🔄 도감 초기화`로 만난 기록을 지웁니다.
   - 잠수 중에는 `animate()`가 `controls.update()`를 건너뜁니다(카메라를 `ocean.js`가 직접 움직임). 나갈 때 장면 전체를 메모리에서 해제합니다. 공유 링크는 `m=o&id=<장소>&v=x_y_z_yaw_pitch` 입니다.
   - 깜깜한 심해(잠수정)는 사용자가 원하는 느낌이 아니라서 뺐습니다. 지형은 실제 측량 자료가 아니라 장소 특징을 흉내 낸 것입니다.

9. **`🏙️ 서울·대한민국·세계 3D 도시 시뮬레이션`** (`src/city.js` & `tools/seoul/`)
   - N서울타워(`37.55117, 126.98823`, 기준 표고 `37.0m`, 한강 수면 `-26.0m`)를 원점으로 1 unit = 1m 실측 스케일로 구축한 3D 도시 메타버스입니다.
   - **서울 전역 56개 스트리밍 청크**: 남산·도심·용산·여의도·홍대·성수·반포·강남·COEX(아셈타워·스타필드·K-POP 광장)·잠실·상암·서초(예술의전당 음악분수)·광진·강서 마곡(서울식물원 온실)·송파·은평·관악·동북권·창동 서울아레나 등 25개 자치구 전역(`city-*.glb`, `namsan-*.glb`, `seoul-tower.glb`) + **한강 31개 교량 및 8개 한강 선착장 전용 GLB** + **이랜드크루즈·한강버스 5개 수상 항로 애니메이션(12척)** + **반포대교 동적 무지개분수** + **산악 GPU 인스턴싱 실사 수목** + **이순신/세종대왕 동상 GLB**가 구현되어 있습니다.
   - **대한민국 전국 18개 거점 도시**(`kr-*.glb`): 부산 해운대·남포동 원도심, 여수 엑스포·오동도, 춘천 소양강·의암호, 안동 월영교·안동댐, 인천 송도, 수원 화성, 경주 대릉원·첨성대, 제주 성산일출봉, 대전 엑스포, 전주 한옥마을, 대구 83타워, 강릉 경포호, 광주 ACC, 울산 태화강 십리대숲, 세종 이응다리·호수공원, 포항 영일대·스페이스워크가 SRTM 30m 지형·193×193 Marching Squares 수면·Draco 압축 GLB로 구축되었습니다.
   - **해외 9대 랜드마크 OSM·SRTM 3D 디오라마**(`paris-eiffel`, `london-bigben`+`런던아이`, `tokyo-tower`, `sydney-opera`+`하버브리지`, `ny-liberty`, `rome-colosseum`, `agra-tajmahal`, `giza-pyramid` 3대 피라미드+대스핑크스, `rio-christ` 코르코바두산): 기존 오프라인 랜드마크 조형물을 2.1km×2.1km 실측 OSM·SRTM30m 지형/수면/도심 디오라마 위에 실측 결합해 런타임 Overpass 지연 없이 즉시 로드됩니다. 한국형 19종 PBR 건축 재질 및 3단계 야간 발광맵·구역별 필터 탭·TV 리모컨 메뉴(`src/tv-remote.js`)를 지원합니다.
   - **Claude × Gemini 협업 키트**: 새 구역 또는 랜드마크 정밀화 작업 시 [tools/seoul/SEOUL_COLLAB.md](tools/seoul/SEOUL_COLLAB.md), [tools/seoul/seoul_coords.json](tools/seoul/seoul_coords.json), [tools/seoul/seoul_arch_lib.py](tools/seoul/seoul_arch_lib.py), [tools/seoul/build_kr_stage2.py](tools/seoul/build_kr_stage2.py) 를 기준으로 사용하세요. (`.github/workflows/deploy.yml`은 `index.html`, `styles.css`, `favicon.svg`, `CNAME`, `src/`만 배포하므로 `tools/`는 라이브 배포 용량에 포함되지 않습니다.)

10. **서울 바탕 지형** (도시 모드 `seoul-tower`, 클로드 담당)
   - 실제 고도(30m)와 OSM 물·숲·큰길로 서울 분지 42×34km(북한산~관악산, 김포공항~하남)를 한 장으로 깔아, 청크(GLB) 밖에도 산·한강·시가지가 이어지게 합니다.
   - [src/seoul-terrain.js](src/seoul-terrain.js): 90m 꼭짓점 격자 + 30m 높이 텍스처로 산결 그늘, 다층 프랙탈 화강암 암봉·능선 질감, 땅 덮개 텍스처로 숲·공원·물·큰길, 한강 본류·지천 물결 애니메이션(`tick(dt)`), 밤엔 시가지 불빛. 재질은 청크 땅과 같은 `MeshStandardMaterial`(셰이더 덧씌움)이라 해·주변광·안개·톤매핑을 청크와 똑같이 받고, 강물은 청크 `HanRiverWater` 값과 같습니다.
   - 자료: [src/assets/terrain/](src/assets/terrain/) (`seoul-height.png` R·G=(해발+50)×10, `seoul-cover.png` R=숲·공원 G=물 B=큰길). 다시 만들기: [tools/seoul-terrain/](tools/seoul-terrain/) 의 `fetch_sources.py` → `build_backdrop.py`.
   - 좌표는 청크 스크립트와 같습니다(남산 기준 LAT0/LON0, 높이 = 해발 − 37m, 한강 수면 해발 11m).
   - **청크와 맞물리는 규칙:** 청크가 올라오면 그 안에서 이름에 `Terrain` 이 들어간 메시(`tools/seoul/SEOUL_COLLAB.md` 의 지형 이름 규칙과 같음)의 직사각형 자리는 바탕 지형이 아래로 숨습니다. 새 청크 땅 메시도 이 이름 규칙을 지켜 주세요.
   - **이음새:** 청크 땅 메시의 가장자리 150m 꼭짓점에서 (`world → backdrop-local` 변환 기준 높이 차, 꼭짓점 색 `COLOR_0`)을 읽어, 청크 밖 450m 폭 안의 바탕 지형 높이와 땅색을 청크 쪽에 맞춰 서서히 이어 붙입니다. 청크 땅에 꼭짓점 색이 없으면 높이만 맞춥니다.
   - 서울 모드 안개는 북한산까지 보이게 옅게(낮 0.0001, 밤 0.00011) 바꿨고, 청크 불러오기는 보는 곳과 카메라 자리 중 가까운 쪽 기준입니다.
   - 고도: AWS Terrain Tiles(SRTM 등) / 물·숲·길: © OpenStreetMap contributors (ODbL).

---

## 4. 메인 PC에서 이어서 작업하기
```powershell
git clone https://github.com/hiphop5782/solar-system.git
cd solar-system
# 로컬 테스트 서버 실행
python -m http.server 8765
```
새 AI 대화에서 *"PROJECT_CONTEXT.md 읽고 이어서 작업하자"*고 요청하면 됩니다.
