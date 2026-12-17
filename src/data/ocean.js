// 다이버 바닷속 탐험 데이터 — 1 Three.js 단위 = 실제 1m, 수면 y = 0
// 모두 햇빛이 드는 얕은 바다(스쿠버 다이빙 깊이)입니다.

// 생물 배치(site.creatures):
//   x, z: 기준 위치, r: 0 이면 그 자리 근처에 머묾 / r > 0 이면 반지름 r 로 빙 돌며 헤엄침
//   h: 바닥에서 떠 있는 높이(m), y: 정해진 높이(h 대신, 예: 수면 근처)
//   speed: 헤엄 속도(m/s), follow: true 면 다이버 주위를 돎
export const DIVE_SITES = [
  {
    id: 'reef',
    name: '그레이트배리어리프',
    shortName: '열대 산호초',
    emoji: '🪸',
    lat: -18.3,
    lon: 147.7,
    depth: 16,
    temp: 26,
    visibility: 30,
    terrain: 'reef',
    water: { top: '#b8f6ff', mid: '#2cc3d8', low: '#0b6f94', fog: 0.019 },
    sand: ['#f4e7c4', '#d9c79c'],
    intro: '세계에서 가장 큰 산호초예요! 우주에서도 보일 만큼 넓어요. 천천히 헤엄치며 알록달록한 친구들을 찾아봐요.',
    creatures: [
      { id: 'clownfish', x: -6, z: -14, r: 0, h: 0.6 },
      { id: 'bluetang', x: 10, z: -20, r: 7, h: 2.5, speed: 1.4 },
      { id: 'butterfly', x: -14, z: -4, r: 5, h: 1.6, speed: 1 },
      { id: 'parrotfish', x: 4, z: -32, r: 9, h: 1.4, speed: 1.1 },
      { id: 'turtle', x: 0, z: -18, r: 16, h: 4, speed: 0.7 },
      { id: 'manta', x: -4, z: -30, r: 20, y: -5, speed: 1.3 },
      { id: 'reefshark', x: 6, z: -42, r: 24, h: 2.5, speed: 1.5 },
      { id: 'giantclam', x: 12, z: -8, r: 0, h: 0 }
    ]
  },
  {
    id: 'jeju',
    name: '제주 서귀포 문섬',
    shortName: '제주 연산호 바다',
    emoji: '🍊',
    lat: 33.23,
    lon: 126.57,
    depth: 20,
    temp: 19,
    visibility: 18,
    terrain: 'jeju',
    water: { top: '#c2f3fa', mid: '#2aa8c2', low: '#0d5f7d', fog: 0.026 },
    sand: ['#b9b09a', '#7d776a'],
    intro: '우리나라 제주 바다예요! 따뜻한 해류 덕분에 꽃처럼 생긴 연산호가 숲을 이뤄요. 바위 사이를 살펴봐요.',
    creatures: [
      { id: 'damsel', x: 4, z: -16, r: 6, h: 3.5, speed: 1 },
      { id: 'kobudai', x: -8, z: -22, r: 8, h: 2, speed: 0.6 },
      { id: 'octopus', x: 9, z: -9, r: 0, h: 0 },
      { id: 'moonjelly', x: -3, z: -8, r: 4, y: -6, speed: 0.25 },
      { id: 'dolphin', x: 0, z: -14, r: 26, y: -3, speed: 4.5 },
      { id: 'seahorse', x: -12, z: -10, r: 0, h: 0.9 }
    ]
  },
  {
    id: 'kelp',
    name: '캘리포니아 몬터레이 다시마 숲',
    shortName: '다시마 숲',
    emoji: '🌿',
    lat: 36.6,
    lon: -121.9,
    depth: 15,
    temp: 13,
    visibility: 15,
    terrain: 'kelp',
    water: { top: '#c4f2dc', mid: '#2f9c93', low: '#0d5257', fog: 0.034 },
    sand: ['#a89c7e', '#6b6352'],
    intro: '키가 건물 5층만큼 자라는 다시마가 숲을 이뤘어요! 햇살이 잎 사이로 내려와요. 숲속을 누비며 친구들을 찾아봐요.',
    creatures: [
      { id: 'garibaldi', x: 6, z: -12, r: 2.5, h: 1.2, speed: 0.6 },
      { id: 'sardine', x: -6, z: -20, r: 8, h: 6, speed: 2.2 },
      { id: 'sealion', x: 0, z: 0, r: 7, h: 4, speed: 3, follow: true },
      { id: 'otter', x: 3, z: -10, r: 2, y: -0.15, speed: 0.25 },
      { id: 'urchin', x: -9, z: -7, r: 0, h: 0 },
      { id: 'leopardshark', x: 2, z: -22, r: 14, h: 1.2, speed: 1 }
    ]
  }
];

// see: 이 거리(m) 안에서 화면에 보이면 도감에 기록
export const SEA_CREATURES = {
  clownfish: {
    name: '흰동가리',
    emoji: '🐠',
    see: 9,
    desc: '말미잘 촉수 사이에 숨어 살아요. 몸에 끈적한 막이 있어서 말미잘 독에 쏘이지 않아요!'
  },
  bluetang: {
    name: '블루탱',
    emoji: '🐟',
    see: 14,
    desc: '새파란 몸에 노란 꼬리가 멋진 물고기예요. 꼬리 옆에 칼처럼 날카로운 가시가 숨어 있어요!'
  },
  butterfly: {
    name: '나비고기',
    emoji: '🦋',
    see: 11,
    desc: '나비처럼 납작하고 노란 물고기예요. 꼬리 쪽 검은 점이 눈처럼 보여서 적을 헷갈리게 해요.'
  },
  parrotfish: {
    name: '비늘돔(앵무고기)',
    emoji: '🦜',
    see: 13,
    desc: '앵무새 부리 같은 이빨로 산호를 갉아 먹어요. 소화하고 내보낸 산호 가루가 하얀 모래가 돼요!'
  },
  turtle: {
    name: '푸른바다거북',
    emoji: '🐢',
    see: 18,
    desc: '앞발을 날개처럼 저으며 헤엄쳐요. 물고기와 달리 가끔 물 위로 올라와 숨을 쉬어요!'
  },
  manta: {
    name: '쥐가오리(만타)',
    emoji: '🪁',
    see: 24,
    desc: '양쪽 지느러미 끝까지 5m가 넘는 커다란 가오리예요. 입을 크게 벌려 아주 작은 플랑크톤을 먹어요.'
  },
  reefshark: {
    name: '흰지느러미상어',
    emoji: '🦈',
    see: 20,
    desc: '지느러미 끝이 하얀 산호초 상어예요. 낮에는 얌전히 쉬고 밤에 먹이를 찾아요. 사람을 피해 다녀요!'
  },
  giantclam: {
    name: '대왕조개',
    emoji: '🐚',
    see: 8,
    desc: '세상에서 가장 큰 조개예요. 껍데기 안쪽의 파란 살 속에 사는 작은 조류가 햇빛으로 양분을 만들어 줘요!'
  },
  damsel: {
    name: '자리돔 떼',
    emoji: '🐟',
    see: 13,
    desc: '제주 바다에 아주 많이 사는 작은 물고기예요. 제주에서는 자리물회로도 유명해요!'
  },
  kobudai: {
    name: '혹돔',
    emoji: '🐡',
    see: 14,
    desc: '이마에 커다란 혹이 볼록 튀어나온 물고기예요. 혹은 수컷이 자라면서 점점 커져요!'
  },
  octopus: {
    name: '문어',
    emoji: '🐙',
    see: 8,
    desc: '바위 틈에 숨어 살아요. 몸 색깔을 순식간에 바꿔 바위인 척 숨을 수 있어요!'
  },
  moonjelly: {
    name: '보름달물해파리',
    emoji: '🪼',
    see: 10,
    desc: '몸이 투명하고 네잎클로버 무늬가 보여요. 뇌도 심장도 없이 우산을 오므렸다 폈다 하며 떠다녀요.'
  },
  dolphin: {
    name: '남방큰돌고래',
    emoji: '🐬',
    see: 26,
    desc: '제주 바다에 사는 돌고래 가족이에요. 똑똑해서 휘파람 소리로 서로 이름을 부른대요!'
  },
  seahorse: {
    name: '해마',
    emoji: '🦄',
    see: 6,
    desc: '말처럼 생긴 물고기예요. 꼬리로 해초를 붙잡고 서 있어요. 아기는 아빠 배 주머니에서 태어나요!'
  },
  garibaldi: {
    name: '가리발디',
    emoji: '🧡',
    see: 11,
    desc: '주황색이 눈부신 물고기예요. 자기 집 바위를 아주 용감하게 지켜서 다이버에게도 덤벼요!'
  },
  sardine: {
    name: '정어리 떼',
    emoji: '🐟',
    see: 16,
    desc: '수천 마리가 한 몸처럼 움직여요. 반짝이는 은빛 몸으로 적의 눈을 어지럽혀요.'
  },
  sealion: {
    name: '바다사자',
    emoji: '🦭',
    see: 14,
    desc: '장난꾸러기 바다사자예요! 다이버 주위를 빙글빙글 돌며 놀자고 해요. 앞발로 헤엄쳐요.'
  },
  otter: {
    name: '해달',
    emoji: '🦦',
    see: 16,
    desc: '물 위에 누워 둥둥 떠 있어요. 배 위에 돌을 올려놓고 성게와 조개를 깨 먹어요! 위를 올려다봐요.'
  },
  urchin: {
    name: '보라성게',
    emoji: '🟣',
    see: 6,
    desc: '뾰족한 가시로 몸을 지켜요. 너무 많아지면 다시마를 다 먹어 버려서 해달이 꼭 필요해요!'
  },
  leopardshark: {
    name: '표범상어',
    emoji: '🐆',
    see: 16,
    desc: '표범 같은 점무늬가 있는 순한 상어예요. 바닥 가까이 천천히 헤엄치며 조개와 게를 찾아 먹어요.'
  }
};
