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
      { id: 'giantclam', x: 12, z: -8, r: 0, h: 0 },
      { id: 'emperorangel', x: -16, z: -28, r: 3, h: 1.8, speed: 0.6 },
      { id: 'grouper', x: -2, z: -48, r: 4, h: 1.5, speed: 0.3 },
      { id: 'barracuda', x: 18, z: -30, r: 10, h: 5, speed: 1.2 },
      { id: 'puffer', x: 22, z: -12, r: 3, h: 1.2, speed: 0.3 },
      { id: 'boxfish', x: -20, z: -14, r: 2.5, h: 1, speed: 0.4 },
      { id: 'moray', x: -18, z: -32, r: 0, h: 0 },
      { id: 'stingray', x: 6, z: -4, r: 3, h: 0.15, speed: 0.4 },
      { id: 'cuttlefish', x: -10, z: -20, r: 2.5, h: 1.2, speed: 0.3 },
      { id: 'nudibranch', x: 3, z: -26, r: 0, h: 0.5 },
      { id: 'seacucumber', x: 14, z: 0, r: 0, h: 0 },
      { id: 'anthias', x: 12, z: -24, r: 3, h: 4, speed: 0.5 },
      { id: 'hammerhead', x: 0, z: -60, r: 26, h: 8, speed: 1.4 }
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
      { id: 'seahorse', x: -12, z: -10, r: 0, h: 0.9 },
      { id: 'stripedbeak', x: 2, z: -24, r: 6, h: 2, speed: 0.8 },
      { id: 'filefish', x: -6, z: -18, r: 4, h: 2.5, speed: 0.5 },
      { id: 'rockfish', x: 12, z: -20, r: 2, h: 2, speed: 0.2 },
      { id: 'abalone', x: 6, z: -4, r: 0, h: 0 },
      { id: 'seasquirt', x: 14, z: -14, r: 0, h: 0 },
      { id: 'nudibranch', x: -4, z: -4, r: 0, h: 0.3 },
      { id: 'cuttlefish', x: -10, z: -28, r: 3, h: 1.5, speed: 0.3 },
      { id: 'crab', x: -14, z: -16, r: 0, h: 0 },
      { id: 'moray', x: 16, z: -26, r: 0, h: 0 }
    ]
  },
  {
    id: 'kerama',
    name: '일본 오키나와 게라마 제도',
    shortName: '오키나와 게라마',
    emoji: '🐢',
    lat: 26.2,
    lon: 127.3,
    depth: 16,
    temp: 23,
    visibility: 40,
    terrain: 'kerama',
    water: { top: '#c9fdff', mid: '#22c3e6', low: '#0a86b8', fog: 0.013 },
    sand: ['#fdf8ea', '#ece2c8'],
    intro: '물빛이 너무 파래서 "게라마 블루"라고 부르는 오키나와 바다예요. 겨울이면 혹등고래가 아기를 낳으러 찾아오고, 바다거북도 자주 만날 수 있어요!',
    creatures: [
      { id: 'turtle', x: 2, z: -14, r: 12, h: 2.5, speed: 0.6 },
      { id: 'humpback', x: 0, z: -48, r: 34, y: -6, speed: 1.4 },
      { id: 'clownfish', x: -9, z: -12, r: 0, h: 0.6 },
      { id: 'giantclam', x: 10, z: -10, r: 0, h: 0 },
      { id: 'anthias', x: 9, z: -22, r: 3, h: 3.5, speed: 0.5 },
      { id: 'damsel', x: -10, z: -24, r: 5, h: 3, speed: 0.9 },
      { id: 'butterfly', x: -12, z: -6, r: 4, h: 1.4, speed: 0.9 },
      { id: 'bluetang', x: 12, z: -30, r: 5, h: 1.8, speed: 1.2 },
      { id: 'parrotfish', x: -6, z: -34, r: 8, h: 1.4, speed: 1.1 },
      { id: 'emperorangel', x: 14, z: -16, r: 3, h: 1.6, speed: 0.6 },
      { id: 'triggerfish', x: -14, z: -18, r: 4, h: 1.2, speed: 0.6 },
      { id: 'boxfish', x: 6, z: -6, r: 2.5, h: 1, speed: 0.4 },
      { id: 'puffer', x: -4, z: -26, r: 3, h: 1.2, speed: 0.3 },
      { id: 'gardeneel', x: 0, z: -8, r: 0, h: 0 },
      { id: 'moray', x: 12, z: -36, r: 0, h: 0 },
      { id: 'cuttlefish', x: -8, z: -18, r: 2.5, h: 1.2, speed: 0.3 },
      { id: 'nudibranch', x: 4, z: -20, r: 0, h: 0.3 },
      { id: 'stingray', x: -2, z: -4, r: 3, h: 0.15, speed: 0.4 }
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
      { id: 'leopardshark', x: 2, z: -22, r: 14, h: 1.2, speed: 1 },
      { id: 'sheephead', x: -8, z: -16, r: 6, h: 2, speed: 0.7 },
      { id: 'seabass', x: 10, z: -30, r: 8, h: 2.5, speed: 0.4 },
      { id: 'batray', x: -4, z: -34, r: 10, h: 0.8, speed: 0.6 },
      { id: 'lobster', x: 12, z: -6, r: 0, h: 0 },
      { id: 'crab', x: -12, z: -24, r: 0, h: 0 },
      { id: 'nudibranch', x: 4, z: -4, r: 0, h: 0.3 },
      { id: 'rockfish', x: -14, z: -10, r: 2, h: 2.5, speed: 0.2 }
    ]
  },
  {
    id: 'maldives',
    name: '몰디브 산호섬 라군',
    shortName: '몰디브 라군',
    emoji: '🏝️',
    lat: 4.17,
    lon: 73.51,
    depth: 14,
    temp: 29,
    visibility: 35,
    terrain: 'lagoon',
    water: { top: '#c8fbff', mid: '#33cfe0', low: '#0a7fa3', fog: 0.015 },
    sand: ['#fbf4e2', '#e9dcc0'],
    intro: '하얀 모래 위로 물빛이 에메랄드처럼 빛나는 산호섬 바다예요. 버스보다 큰 고래상어가 천천히 지나간대요!',
    creatures: [
      { id: 'whaleshark', x: 0, z: -24, r: 22, y: -4.5, speed: 1.1 },
      { id: 'manta', x: 8, z: -36, r: 14, y: -6, speed: 1.2 },
      { id: 'turtle', x: -10, z: -12, r: 10, h: 2.5, speed: 0.6 },
      { id: 'reefshark', x: -6, z: -40, r: 18, h: 1.5, speed: 1.4 },
      { id: 'bluetang', x: 12, z: -14, r: 5, h: 1.8, speed: 1.2 },
      { id: 'clownfish', x: -4, z: -22, r: 0, h: 0.6 },
      { id: 'butterfly', x: 16, z: -28, r: 4, h: 1.4, speed: 0.9 },
      { id: 'gardeneel', x: 6, z: -6, r: 0, h: 0 },
      { id: 'eagleray', x: -12, z: -30, r: 16, y: -5, speed: 1.4 },
      { id: 'anthias', x: -8, z: -26, r: 3, h: 3.5, speed: 0.5 },
      { id: 'trevally', x: 14, z: -40, r: 12, h: 4, speed: 1.6 },
      { id: 'puffer', x: -16, z: -18, r: 3, h: 1, speed: 0.3 },
      { id: 'moray', x: 10, z: -26, r: 0, h: 0 },
      { id: 'emperorangel', x: 2, z: -16, r: 3, h: 1.5, speed: 0.6 },
      { id: 'triggerfish', x: -20, z: -30, r: 4, h: 1.2, speed: 0.6 },
      { id: 'stingray', x: 2, z: -4, r: 3, h: 0.15, speed: 0.4 },
      { id: 'nudibranch', x: -6, z: -10, r: 0, h: 0.3 },
      { id: 'hammerhead', x: 4, z: -62, r: 22, h: 7, speed: 1.4 }
    ]
  },
  {
    id: 'redsea',
    name: '이집트 홍해 라스모하메드',
    shortName: '홍해 산호 절벽',
    emoji: '🐫',
    lat: 27.73,
    lon: 34.25,
    depth: 18,
    temp: 25,
    visibility: 30,
    terrain: 'wall',
    water: { top: '#bdf3ff', mid: '#1fa6d6', low: '#0a4f8c', fog: 0.017 },
    sand: ['#efe2c2', '#d3c29a'],
    intro: '사막 옆에 숨은 산호 왕국이에요! 왼쪽은 산호가 빽빽한 절벽, 오른쪽은 끝없이 파란 바다예요. 절벽을 따라 헤엄쳐 봐요.',
    creatures: [
      { id: 'lionfish', x: -12, z: -12, r: 0.6, h: 1.2, speed: 0.1 },
      { id: 'napoleon', x: -6, z: -26, r: 9, h: 3, speed: 0.6 },
      { id: 'clownfish', x: -15, z: -34, r: 0, h: 0.6 },
      { id: 'giantclam', x: -13, z: -20, r: 0, h: 0 },
      { id: 'reefshark', x: 4, z: -30, r: 20, h: 3, speed: 1.5 },
      { id: 'dolphin', x: 8, z: -18, r: 24, y: -3, speed: 4 },
      { id: 'parrotfish', x: -9, z: -6, r: 6, h: 1.5, speed: 1 },
      { id: 'turtle', x: 2, z: -44, r: 12, h: 4, speed: 0.7 },
      { id: 'anthias', x: -12, z: -26, r: 3, h: 4, speed: 0.5 },
      { id: 'triggerfish', x: -8, z: -40, r: 4, h: 2, speed: 0.6 },
      { id: 'emperorangel', x: -14, z: -8, r: 3, h: 2, speed: 0.6 },
      { id: 'puffer', x: -4, z: -16, r: 3, h: 1.5, speed: 0.3 },
      { id: 'moray', x: -16, z: -44, r: 0, h: 0 },
      { id: 'gardeneel', x: 10, z: -10, r: 0, h: 0 },
      { id: 'barracuda', x: 10, z: -36, r: 10, h: 6, speed: 1.2 },
      { id: 'hammerhead', x: 16, z: -50, r: 22, h: 6, speed: 1.4 },
      { id: 'cuttlefish', x: 2, z: -6, r: 2.5, h: 1, speed: 0.3 },
      { id: 'nudibranch', x: -10, z: -16, r: 0, h: 0.3 }
    ]
  },
  {
    id: 'hawaii',
    name: '하와이 빅아일랜드 코나',
    shortName: '하와이 용암 바다',
    emoji: '🌺',
    lat: 19.64,
    lon: -156.0,
    depth: 12,
    temp: 25,
    visibility: 28,
    terrain: 'lava',
    water: { top: '#c4f5ff', mid: '#27b3d6', low: '#0b5f8e', fog: 0.02 },
    sand: ['#6b6760', '#45433f'],
    intro: '화산에서 흘러내린 검은 용암이 바닷속에 굳어 골짜기를 만들었어요. 바다거북 "호누"와 돌고래가 사는 바다예요!',
    creatures: [
      { id: 'turtle', x: -4, z: -14, r: 9, h: 2, speed: 0.6 },
      { id: 'moorishidol', x: 8, z: -18, r: 4, h: 1.6, speed: 0.8 },
      { id: 'butterfly', x: -12, z: -24, r: 5, h: 1.3, speed: 1 },
      { id: 'parrotfish', x: 6, z: -32, r: 8, h: 1.4, speed: 1.1 },
      { id: 'octopus', x: -8, z: -6, r: 0, h: 0 },
      { id: 'urchin', x: 10, z: -6, r: 0, h: 0 },
      { id: 'manta', x: 0, z: -34, r: 16, y: -4, speed: 1.2 },
      { id: 'dolphin', x: 4, z: -20, r: 26, y: -2.5, speed: 4.5 },
      { id: 'humpback', x: 10, z: -40, r: 34, y: -6, speed: 1.6 },
      { id: 'triggerfish', x: 12, z: -10, r: 4, h: 1.2, speed: 0.6 },
      { id: 'eagleray', x: -14, z: -32, r: 14, y: -5, speed: 1.3 },
      { id: 'moray', x: -14, z: -14, r: 0, h: 0 },
      { id: 'boxfish', x: 4, z: -8, r: 2.5, h: 1, speed: 0.4 },
      { id: 'puffer', x: -2, z: -26, r: 3, h: 1.2, speed: 0.3 },
      { id: 'lobster', x: 16, z: -24, r: 0, h: 0 },
      { id: 'seacucumber', x: -4, z: -2, r: 0, h: 0 },
      { id: 'trevally', x: -6, z: -44, r: 12, h: 4, speed: 1.6 }
    ]
  },
  {
    id: 'galapagos',
    name: '갈라파고스 제도',
    shortName: '갈라파고스 화산섬',
    emoji: '🦎',
    lat: -0.6,
    lon: -90.4,
    depth: 16,
    temp: 22,
    visibility: 18,
    terrain: 'galapagos',
    water: { top: '#c8f3ea', mid: '#2aa6b0', low: '#0d5a6a', fog: 0.026 },
    sand: ['#7a7468', '#4f4a42'],
    intro: '적도에 있지만 차가운 해류가 올라와서 펭귄과 열대 물고기가 함께 사는 신기한 바다예요! 다윈이 진화를 떠올린 곳이기도 해요. 바다에서 헤엄치는 이구아나를 찾아봐요.',
    creatures: [
      { id: 'marineiguana', x: -8, z: -10, r: 6, h: 0.6, speed: 0.5 },
      { id: 'penguin', x: 6, z: -14, r: 12, y: -1.2, speed: 2.4 },
      { id: 'galapagossealion', x: -2, z: -20, r: 14, y: -3, speed: 2.2 },
      { id: 'hammerhead', x: 4, z: -50, r: 20, h: 7, speed: 1.4 },
      { id: 'whaleshark', x: -10, z: -46, r: 28, y: -6, speed: 1.1 },
      { id: 'turtle', x: 10, z: -24, r: 10, h: 3, speed: 0.7 },
      { id: 'eagleray', x: -14, z: -30, r: 14, y: -5, speed: 1.3 },
      { id: 'moray', x: 12, z: -10, r: 0, h: 0 },
      { id: 'barracuda', x: -6, z: -36, r: 10, h: 5, speed: 1.2 },
      { id: 'sunfish', x: 14, z: -42, r: 16, y: -7, speed: 0.6 },
      { id: 'puffer', x: -16, z: -16, r: 3, h: 1.2, speed: 0.3 },
      { id: 'octopus', x: 2, z: -6, r: 0, h: 0 },
      { id: 'sardine', x: 8, z: -32, r: 9, h: 5, speed: 1.4 }
    ]
  },
  {
    id: 'dokdo',
    name: '독도 바다',
    shortName: '독도 바다',
    emoji: '🌊',
    lat: 37.24,
    lon: 131.87,
    depth: 18,
    temp: 18,
    visibility: 15,
    terrain: 'dokdo',
    water: { top: '#c6f0ee', mid: '#2a9fb0', low: '#0e5468', fog: 0.03 },
    sand: ['#a9a497', '#6e6a60'],
    intro: '우리 땅 독도의 바닷속이에요! 화산 바위 위로 감태 숲이 흔들리고, 따뜻한 물과 차가운 물이 만나 물고기가 아주 많아요.',
    creatures: [
      { id: 'kobudai', x: -6, z: -20, r: 8, h: 2, speed: 0.6 },
      { id: 'damsel', x: 6, z: -14, r: 6, h: 3.5, speed: 1 },
      { id: 'octopus', x: 10, z: -8, r: 0, h: 0 },
      { id: 'urchin', x: -9, z: -6, r: 0, h: 0 },
      { id: 'sardine', x: 0, z: -28, r: 9, h: 5, speed: 2.2 },
      { id: 'moonjelly', x: -2, z: -10, r: 4, y: -5, speed: 0.25 },
      { id: 'stripedbeak', x: 4, z: -24, r: 6, h: 2, speed: 0.8 },
      { id: 'filefish', x: -4, z: -14, r: 4, h: 2.5, speed: 0.5 },
      { id: 'rockfish', x: -12, z: -18, r: 2, h: 2.5, speed: 0.2 },
      { id: 'squid', x: 8, z: -34, r: 8, h: 6, speed: 0.8 },
      { id: 'mackerel', x: -6, z: -40, r: 10, h: 7, speed: 2 },
      { id: 'abalone', x: -14, z: -8, r: 0, h: 0 },
      { id: 'seasquirt', x: 12, z: -18, r: 0, h: 0 },
      { id: 'crab', x: 2, z: -4, r: 0, h: 0 },
      { id: 'nudibranch', x: 6, z: -12, r: 0, h: 0.3 },
      { id: 'sunfish', x: 12, z: -46, r: 12, y: -3, speed: 0.5 }
    ]
  },
  {
    id: 'antarctica',
    name: '남극 바다',
    shortName: '남극 바다',
    emoji: '🐧',
    lat: -64.9,
    lon: -62.9,
    depth: 20,
    temp: -1,
    visibility: 40,
    terrain: 'antarctica',
    water: { top: '#e4fbff', mid: '#45b2d6', low: '#125878', fog: 0.017 },
    sand: ['#b9b6a6', '#85857c'],
    intro: '얼음이 둥둥 떠다니는 남극 바다예요! 바닷물은 소금 때문에 영하 1도에도 얼지 않아요. 물이 맑아서 아주 멀리까지 보여요. 펭귄과 물범을 찾아봐요.',
    creatures: [
      { id: 'gentoo', x: 1, z: -13, r: 10, y: -2.6, speed: 2.2 },
      { id: 'weddellseal', x: -6, z: -26, r: 11, h: 9, speed: 1 },
      { id: 'krill', x: 5, z: -18, r: 5, y: -6, speed: 0.5 },
      { id: 'orca', x: 4, z: -44, r: 22, y: -12, speed: 2.1 },
      { id: 'humpback', x: -4, z: -46, r: 34, y: -12, speed: 1.6 },
      { id: 'icefish', x: 4, z: -5, r: 2.5, h: 0.3, speed: 0.2 },
      { id: 'seaspider', x: -4, z: -4, r: 0, h: 0 },
      { id: 'combjelly', x: -4, z: -9, r: 4, y: -5, speed: 0.2 }
    ]
  },
  {
    id: 'hangang',
    name: '한강 (서울)',
    shortName: '한강',
    emoji: '🌉',
    lat: 37.52,
    lon: 126.99,
    depth: 8.5,
    temp: 21,
    visibility: 12,
    terrain: 'hangang',
    river: { half: 24 },
    water: { top: '#e6f7e0', mid: '#6fb9a2', low: '#2c6a58', fog: 0.034 },
    sand: ['#d0c09a', '#a08f6c'],
    intro: '서울을 가로지르는 한강 속이에요! 진짜 한강은 물이 뿌옇지만, 친구들이 잘 보이게 맑게 그렸어요. 커다란 다리 기둥 사이로 잉어와 수달을 찾아봐요.',
    creatures: [
      { id: 'carp', x: -4, z: -8, r: 5, h: 1.2, speed: 0.6 },
      { id: 'mandarinfish', x: 6, z: -15, r: 3, h: 0.9, speed: 0.3 },
      { id: 'catfish', x: -8, z: -19, r: 4, h: 0.35, speed: 0.35 },
      { id: 'palechub', x: 2, z: -11, r: 6, y: -2.8, speed: 1 },
      { id: 'softshell', x: 8, z: -6, r: 4.5, h: 1.2, speed: 0.4 },
      { id: 'riverotter', x: -2, z: -21, r: 8, y: -2.4, speed: 1.6 },
      { id: 'mittencrab', x: 3, z: -2.5, r: 0, h: 0 }
    ]
  },
  {
    id: 'nile',
    name: '나일강 (우간다)',
    shortName: '나일강',
    emoji: '🦛',
    lat: 2.28,
    lon: 31.68,
    depth: 8,
    temp: 26,
    visibility: 14,
    terrain: 'nile',
    river: { half: 28 },
    water: { top: '#f4f3c4', mid: '#8db472', low: '#4a6c3c', fog: 0.032 },
    sand: ['#d8bd86', '#a98a58'],
    intro: '아프리카를 지나 이집트까지 흐르는 아주 긴 강, 나일강이에요! 하마와 악어가 많이 사는 우간다의 머치슨 폭포 아래예요. 강바닥을 걷는 하마를 찾아봐요.',
    creatures: [
      { id: 'hippo', x: -6, z: -14, r: 6, h: 0, speed: 0.75 },
      { id: 'crocodile', x: 5, z: -24, r: 15, y: -0.75, speed: 0.9 },
      { id: 'nileperch', x: 2, z: -32, r: 8, h: 2.2, speed: 0.7 },
      { id: 'tilapia', x: 6, z: -10, r: 5, h: 2, speed: 0.7 },
      { id: 'elephantfish', x: -5, z: -4, r: 2.5, h: 0.8, speed: 0.3 },
      { id: 'nilesoftshell', x: 11, z: -14, r: 5, h: 1.6, speed: 0.5 }
    ]
  },
  {
    id: 'amazon',
    name: '아마존강 (브라질)',
    shortName: '아마존강',
    emoji: '🌴',
    lat: -3.08,
    lon: -60.3,
    depth: 9,
    temp: 28,
    visibility: 13,
    terrain: 'amazon',
    river: { half: 38 },
    water: { top: '#ffeebb', mid: '#c2a257', low: '#64491f', fog: 0.032 },
    sand: ['#d9c39a', '#a58a5c'],
    intro: '비가 많이 오는 철이면 숲이 통째로 물에 잠기는 아마존강이에요! 나뭇잎이 우러나 물이 홍차 색이에요. 나무 사이를 헤엄치는 분홍돌고래를 찾아봐요.',
    creatures: [
      { id: 'boto', x: 0, z: -20, r: 11, y: -3.6, speed: 1.7 },
      { id: 'manatee', x: -7, z: -12, r: 6, h: 2, speed: 0.5 },
      { id: 'piranha', x: 8, z: -15, r: 5, h: 3, speed: 0.7 },
      { id: 'arapaima', x: 3, z: -34, r: 11, h: 3.5, speed: 0.8 },
      { id: 'cardinaltetra', x: -3, z: -2, r: 3, h: 2.2, speed: 0.5 },
      { id: 'motoro', x: 4, z: -4, r: 3, h: 0.12, speed: 0.3 },
      { id: 'electriceel', x: -9, z: -24, r: 4, h: 0.7, speed: 0.35 }
    ]
  }
];

// see: 이 거리(m) 안에서 화면에 보이면 도감에 기록
export const SEA_CREATURES = {
  gentoo: { name: '젠투펭귄', emoji: '🐧', see: 12, desc: '눈 위에 하얀 머리띠를 두른 펭귄이에요. 펭귄 가운데 헤엄이 가장 빨라서 자동차처럼 쌩 지나가요!' },
  weddellseal: { name: '웨델물범', emoji: '🦭', see: 16, desc: '통통한 몸에 점무늬가 있는 남극 물범이에요. 이빨로 얼음을 갉아 숨구멍을 만들고, 그 구멍으로 숨을 쉬어요.' },
  orca: { name: '범고래', emoji: '🐋', see: 26, desc: '검고 하얀 무늬가 멋진 바다의 으뜸 사냥꾼이에요. 이름은 고래지만 돌고래 가운데 가장 커요! 가족끼리 평생 함께 다녀요.' },
  krill: { name: '남극크릴', emoji: '🦐', see: 14, desc: '새우를 닮은 손가락만 한 동물이에요. 펭귄, 물범, 고래가 모두 크릴을 먹고 살아서 남극에서 아주 소중한 친구예요.' },
  icefish: { name: '남극빙어', emoji: '🐟', see: 7, desc: '피가 투명한 신기한 물고기예요! 몸속에 얼지 않게 해 주는 물질이 있어서 차가운 바다에서도 끄떡없어요.' },
  seaspider: { name: '남극바다거미', emoji: '🕷️', see: 5, desc: '이름은 거미지만 땅에 사는 거미와는 다른 바다 동물이에요. 몸이 아주 작아서 배 속 기관이 긴 다리 안까지 들어가 있어요.' },
  combjelly: { name: '빗해파리', emoji: '🌈', see: 9, desc: '몸에 난 여덟 줄의 빗살을 움직여 헤엄쳐요. 빗살에 빛이 부딪히면 무지개색으로 반짝여요. 쏘지 않아요!' },
  carp: { name: '잉어', emoji: '🐟', see: 9, desc: '입가에 수염이 두 쌍 달린 강물고기예요. 바닥의 진흙을 입으로 빨아들였다 뱉으며 먹이를 찾아요.' },
  mandarinfish: { name: '쏘가리', emoji: '🐆', see: 7, desc: '표범 같은 점무늬가 멋진 우리나라 민물고기예요. 돌 틈에 숨어 있다가 작은 물고기를 덥석 잡아먹어요.' },
  catfish: { name: '메기', emoji: '🐱', see: 7, desc: '고양이처럼 긴 수염이 있어요. 비늘 없는 미끈한 몸으로 바닥을 느릿느릿 다니며 수염으로 먹이를 찾아요.' },
  palechub: { name: '피라미', emoji: '🐠', see: 8, desc: '우리나라 강과 냇물에서 가장 흔히 만나는 물고기예요. 여름이면 수컷 몸이 청록색과 주황색으로 예쁘게 물들어요.' },
  softshell: { name: '자라', emoji: '🐢', see: 6, desc: '등딱지가 가죽처럼 말랑말랑한 거북이에요. 빨대 같은 긴 코만 물 밖으로 쏙 내밀고 숨을 쉬어요.' },
  riverotter: { name: '수달', emoji: '🦦', see: 11, desc: '물갈퀴 달린 발로 헤엄치는 강의 사냥꾼이에요. 한동안 한강에서 사라졌다가 다시 돌아온 반가운 친구예요!' },
  mittencrab: { name: '참게', emoji: '🦀', see: 5, desc: '집게발에 털장갑을 낀 것 같은 게예요. 강에서 자라다가 가을이 되면 알을 낳으러 바다로 내려가요.' },
  hippo: { name: '하마', emoji: '🦛', see: 13, desc: '땅에 사는 동물 가운데 코끼리 다음으로 무거운 축에 들어요. 몸이 무거워 물에 뜨지 않아서 강바닥을 걸어 다녀요!' },
  crocodile: { name: '나일악어', emoji: '🐊', see: 15, desc: '꼬리를 천천히 흔들며 수면 바로 아래를 미끄러지듯 다녀요. 눈과 콧구멍이 위에 있어서 몸을 숨긴 채 바깥을 볼 수 있어요.' },
  nileperch: { name: '나일농어', emoji: '🐟', see: 12, desc: '사람보다 더 크게 자라기도 하는 커다란 민물고기예요. 눈이 금빛으로 빛나요.' },
  tilapia: { name: '나일틸라피아', emoji: '🐠', see: 9, desc: '엄마가 알과 아기를 입속에 넣어 지켜 줘요. 위험하면 아기들이 엄마 입으로 쏙 들어가요!' },
  elephantfish: { name: '코끼리고기', emoji: '🐘', see: 6, desc: '코끼리 코처럼 긴 주둥이로 진흙 속 벌레를 찾아요. 몸에서 약한 전기를 내보내 어두운 물속에서도 길을 찾아요.' },
  nilesoftshell: { name: '나일자라', emoji: '🐢', see: 8, desc: '등딱지가 1미터 가까이 자라는 큰 자라예요. 납작한 몸으로 모래 속에 숨어 긴 목만 내밀기도 해요.' },
  boto: { name: '아마존강돌고래', emoji: '🩷', see: 14, desc: '강에 사는 분홍색 돌고래예요! 목을 옆으로 돌릴 수 있어서 물에 잠긴 나무 사이를 요리조리 잘 빠져나가요.' },
  manatee: { name: '아마존매너티', emoji: '🌿', see: 11, desc: '물풀을 뜯어 먹는 순한 동물이에요. 배에 분홍빛 무늬가 있어요. 코끼리와 먼 친척이랍니다!' },
  piranha: { name: '붉은배피라냐', emoji: '🐟', see: 8, desc: '뾰족한 이빨로 유명하지만 사실은 겁이 많아요. 무서운 동물을 피하려고 여럿이 모여 다녀요.' },
  arapaima: { name: '피라루쿠', emoji: '🐉', see: 14, desc: '비늘이 있는 민물고기 가운데 세계에서 손꼽히게 커요. 물고기인데도 수면으로 올라와 공기를 꿀꺽 마셔요!' },
  cardinaltetra: { name: '카디널테트라', emoji: '✨', see: 6, desc: '파란 줄과 빨간 줄이 반짝이는 아주 작은 물고기예요. 어두운 물에서도 반짝이는 줄을 보고 친구를 찾아요.' },
  motoro: { name: '오셀레이트강가오리', emoji: '🪙', see: 7, desc: '바다가 아니라 강에 사는 가오리예요. 등에 동전 같은 주황색 점무늬가 가득해요.' },
  electriceel: { name: '전기뱀장어', emoji: '⚡', see: 8, desc: '집에서 쓰는 전기보다 센 전기를 만들어 먹이를 잡아요. 이름은 뱀장어지만 메기나 잉어에 더 가까운 물고기예요.' },
  marineiguana: {
    name: '바다이구아나',
    emoji: '🦎',
    see: 9,
    desc: '세상에서 하나뿐인 바다에서 헤엄치는 도마뱀이에요! 다리를 몸에 붙이고 꼬리를 흔들며 헤엄쳐 바위의 해조류를 뜯어 먹어요.'
  },
  penguin: {
    name: '갈라파고스펭귄',
    emoji: '🐧',
    see: 9,
    desc: '적도에 사는 단 하나의 펭귄이에요. 날개를 파닥이며 물속을 날 듯이 쌩쌩 헤엄쳐 작은 물고기를 잡아요.'
  },
  galapagossealion: {
    name: '갈라파고스바다사자',
    emoji: '🦭',
    see: 14,
    desc: '갈라파고스에만 사는 바다사자예요. 호기심이 많아서 다이버에게 다가와 빙글빙글 돌며 장난을 쳐요!'
  },
  // 청소 정거장에 사는 꼬마 물고기 (도감에는 없고 정보 카드에만 나옴)
  cleanerwrasse: {
    name: '청소놀래기',
    emoji: '🧽',
    see: 6,
    desc: '큰 물고기 몸에 붙은 기생충과 죽은 피부를 쪼아 먹는 "바닷속 청소부"예요.'
  },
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
    desc: '따뜻한 바다의 바닷가 가까이에 가족끼리 모여 사는 돌고래예요. 우리나라 제주 바다에도 살아요. 똑똑해서 휘파람 소리로 서로 이름을 부른대요!'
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
  whaleshark: {
    name: '고래상어',
    emoji: '🐋',
    see: 32,
    desc: '세상에서 가장 큰 물고기예요! 버스보다 길지만 이빨은 거의 안 쓰고 커다란 입으로 플랑크톤만 걸러 먹는 순한 상어예요.'
  },
  lionfish: {
    name: '쏠배감펭(라이언피시)',
    emoji: '🦁',
    see: 8,
    desc: '사자 갈기 같은 지느러미를 활짝 펼치고 떠 있어요. 가시에 독이 있으니 눈으로만 봐요!'
  },
  napoleon: {
    name: '나폴레옹피시',
    emoji: '👑',
    see: 16,
    desc: '어른 키만큼 자라는 커다란 놀래기예요. 이마가 볼록하고 호기심이 많아서 다이버에게 먼저 다가와요!'
  },
  moorishidol: {
    name: '깃대돔',
    emoji: '🎏',
    see: 10,
    desc: '하양·검정·노랑 줄무늬에, 머리 위로 깃발처럼 긴 지느러미가 휘날리는 물고기예요.'
  },
  emperorangel: {
    name: '황제엔젤피시',
    emoji: '👑',
    see: 11,
    desc: '파란 몸에 노란 줄무늬가 왕의 옷처럼 화려해요. 어릴 땐 무늬가 완전히 달라서 다른 물고기처럼 보여요!'
  },
  triggerfish: {
    name: '트리거피시',
    emoji: '🎨',
    see: 10,
    desc: '등지느러미 가시를 방아쇠처럼 세워 바위 틈에 몸을 고정해요. 하와이에선 "후무후무누쿠누쿠아푸아아"라는 긴 이름으로 불려요!'
  },
  grouper: {
    name: '자이언트그루퍼(대왕바리)',
    emoji: '🐡',
    see: 18,
    desc: '사람보다 크게 자라는 바리 종류예요. 입을 크게 벌려 물과 함께 먹이를 순식간에 빨아들여요.'
  },
  seabass: {
    name: '자이언트 블랙시배스',
    emoji: '🐟',
    see: 18,
    desc: '다시마 숲에 사는 거대한 농어예요. 100년 가까이 살 수 있고 덩치가 냉장고만 해요!'
  },
  barracuda: {
    name: '꼬치고기(바라쿠다) 떼',
    emoji: '🗡️',
    see: 20,
    desc: '은빛 창처럼 길쭉한 물고기 떼가 소용돌이치듯 함께 헤엄쳐요. 이빨이 날카롭지만 사람은 건드리지 않아요.'
  },
  trevally: {
    name: '전갱이(트레발리) 떼',
    emoji: '🐟',
    see: 20,
    desc: '은빛으로 번쩍이는 빠른 물고기 떼예요. 사냥할 땐 무리 지어 작은 물고기를 몰아요.'
  },
  anthias: {
    name: '안티아스 떼',
    emoji: '🧡',
    see: 12,
    desc: '산호 위에 주황빛 꽃가루처럼 흩날리는 작은 물고기들이에요. 무리의 대장 암컷이 사라지면 수컷으로 바뀌기도 해요!'
  },
  mackerel: {
    name: '고등어 떼',
    emoji: '🐟',
    see: 18,
    desc: '등에 푸른 물결무늬가 있는 고등어예요. 쉬지 않고 헤엄치며 큰 무리를 지어 다녀요.'
  },
  rockfish: {
    name: '볼락',
    emoji: '👀',
    see: 9,
    desc: '눈이 커서 "눈볼대"라고도 해요. 바위 근처에서 머리를 위로 들고 둥둥 떠 있어요.'
  },
  stripedbeak: {
    name: '돌돔',
    emoji: '🦓',
    see: 11,
    desc: '몸에 굵은 검은 줄무늬 7개가 있어요. 새부리 같은 단단한 이빨로 성게와 소라도 깨 먹어요!'
  },
  filefish: {
    name: '쥐치',
    emoji: '🐟',
    see: 9,
    desc: '몸이 납작하고 까칠까칠한 물고기예요. 해파리를 먹어서 바다를 지켜 주는 고마운 친구예요.'
  },
  sheephead: {
    name: '캘리포니아 쉽스헤드',
    emoji: '🐏',
    see: 14,
    desc: '머리와 꼬리는 검고 몸통은 빨개요. 암컷으로 태어나 자라면서 수컷으로 바뀌어요!'
  },
  boxfish: {
    name: '노랑거북복',
    emoji: '📦',
    see: 8,
    desc: '몸이 네모난 상자처럼 단단한 껍질로 덮여 있어요. 노란 몸에 검은 점이 귀여운 물고기예요.'
  },
  puffer: {
    name: '가시복',
    emoji: '🐡',
    see: 9,
    desc: '위험하면 물을 꿀꺽 삼켜 공처럼 부풀고 가시를 세워요. 지켜보면 몸이 커지는 걸 볼 수 있어요!'
  },
  hammerhead: {
    name: '귀상어(망치상어)',
    emoji: '🔨',
    see: 24,
    desc: '머리가 망치처럼 양옆으로 넓어요. 양 끝에 달린 눈으로 주위를 넓게 둘러보며 무리 지어 다녀요.'
  },
  sunfish: {
    name: '개복치',
    emoji: '🌞',
    see: 16,
    desc: '꼬리가 잘린 듯 둥근 커다란 물고기예요. 햇볕을 쬐러 수면 근처에 옆으로 눕기도 해요.'
  },
  humpback: {
    name: '혹등고래',
    emoji: '🐋',
    see: 45,
    desc: '버스 세 대만큼 긴 고래예요! 겨울이면 하와이 따뜻한 바다로 와서 노래를 부르고 아기를 낳아요.'
  },
  stingray: {
    name: '푸른점가오리',
    emoji: '🔵',
    see: 8,
    desc: '모래 바닥에 사는 작은 가오리예요. 갈색 몸에 파란 물방울무늬가 반짝여요. 꼬리 가시는 조심!'
  },
  eagleray: {
    name: '점박이매가오리',
    emoji: '🦅',
    see: 22,
    desc: '날개를 펄럭이며 새처럼 날아다니는 가오리예요. 검은 등에 하얀 점이 별처럼 박혀 있어요.'
  },
  batray: {
    name: '박쥐가오리',
    emoji: '🦇',
    see: 16,
    desc: '박쥐 날개처럼 생긴 가오리예요. 모래를 파헤쳐 조개를 찾아 먹어요.'
  },
  moray: {
    name: '곰치',
    emoji: '🐍',
    see: 8,
    desc: '바위 구멍에서 머리만 내밀고 입을 뻐끔거려요. 무서워 보이지만 숨 쉬려고 입을 여는 거예요.'
  },
  gardeneel: {
    name: '정원장어',
    emoji: '🌱',
    see: 9,
    desc: '모래 구멍에서 몸을 쏙 내밀고 흔들흔들 플랑크톤을 먹어요. 놀라면 구멍 속으로 숨어 버려요!'
  },
  cuttlefish: {
    name: '갑오징어',
    emoji: '🦑',
    see: 8,
    desc: '몸 색깔과 무늬를 순식간에 바꿔요. 몸 가장자리 지느러미를 물결처럼 흔들며 헤엄쳐요.'
  },
  squid: {
    name: '오징어 떼',
    emoji: '🦑',
    see: 12,
    desc: '울릉도·독도는 오징어로 유명해요! 투명한 몸으로 무리 지어 다니고 위험하면 먹물을 뿜어요.'
  },
  nudibranch: {
    name: '갯민숭달팽이',
    emoji: '🐌',
    see: 4,
    desc: '껍데기 없는 바다 달팽이예요. 화려한 색은 "나 맛없어!"라는 경고예요. 등에 꽃 같은 아가미가 있어요.'
  },
  crab: {
    name: '게',
    emoji: '🦀',
    see: 6,
    desc: '옆으로 걸어 다니는 게예요. 집게발로 먹이를 잘게 찢어 먹어요.'
  },
  lobster: {
    name: '닭새우(스파이니 랍스터)',
    emoji: '🦞',
    see: 7,
    desc: '바위 틈에 숨어 긴 더듬이만 내밀고 있어요. 더듬이를 비벼 "끼익" 소리를 내요!'
  },
  seacucumber: {
    name: '해삼',
    emoji: '🥒',
    see: 5,
    desc: '바닥의 모래를 먹고 깨끗한 모래를 내보내요. 바다 청소부 역할을 해요.'
  },
  abalone: {
    name: '전복',
    emoji: '🐚',
    see: 5,
    desc: '바위에 꽉 붙어 미역과 다시마를 먹고 살아요. 껍데기 안쪽은 무지갯빛으로 반짝여요.'
  },
  seasquirt: {
    name: '멍게',
    emoji: '🔴',
    see: 5,
    desc: '울퉁불퉁한 빨간 몸으로 바위에 붙어 살아요. 구멍 두 개로 물을 빨아들이고 내뿜어요.'
  },
  leopardshark: {
    name: '표범상어',
    emoji: '🐆',
    see: 16,
    desc: '표범 같은 점무늬가 있는 순한 상어예요. 바닥 가까이 천천히 헤엄치며 조개와 게를 찾아 먹어요.'
  }
};
