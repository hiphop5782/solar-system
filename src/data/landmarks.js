import { WAVE_LANDMARKS } from './wave-cities.js?v=377';

export const BODY_LANDMARKS = {
  sun: {
    intro: '스스로 빛과 열을 내는 태양이에요! 손가락이나 마우스로 돌리며 핀을 눌러보세요.',
    landmarks: [
      {
        name: '거대한 흑점',
        emoji: '🔥',
        lat: 15,
        lon: 30,
        desc: '주변보다 온도가 조금 낮아서 어둡게 보이는 곳이에요. 지구보다 훨씬 큰 흑점도 있답니다!'
      },
      {
        name: '불타는 홍염',
        emoji: '☀️',
        lat: -10,
        lon: -70,
        desc: '태양 표면에서 거대한 불꽃 고리가 우주 공간으로 솟구쳐 오르는 현상이에요!'
      },
      {
        name: '눈부신 코로나',
        emoji: '✨',
        lat: 55,
        lon: 140,
        desc: '태양을 둘러싼 아주 뜨거운 바깥 대기예요. 개기일식 때 하얀 빛으로 볼 수 있어요!'
      }
    ]
  },
  mercury: {
    intro: '태양에 가장 가까운 작은 행성 수성이에요! 운석 구덩이(크레이터)가 가득해요.',
    landmarks: [
      {
        name: '칼로리스 분지',
        emoji: '🕳️',
        lat: 30.5,
        lon: -170,
        desc: '아주 옛날 거대한 소행성이 부딪혀 생긴 거대한 그릇 모양 땅이에요!'
      },
      {
        name: '낮 430°C · 밤 -180°C',
        emoji: '🌡️',
        lat: 0,
        lon: 20,
        desc: '공기가 거의 없어서 낮엔 펄펄 끓고, 밤엔 꽁꽁 얼어붙을 만큼 온도 차이가 커요!'
      },
      {
        name: '극지방 얼음',
        emoji: '🧊',
        lat: 84,
        lon: 0,
        desc: '햇빛이 전혀 닿지 않는 북극·남극 크레이터 바닥에는 신기하게도 얼음이 숨어 있어요!'
      }
    ]
  },
  venus: {
    intro: '노랗고 두꺼운 구름으로 덮여 있는 태양계에서 가장 뜨거운 행성 금성이에요!',
    landmarks: [
      {
        name: '맥스웰 산',
        emoji: '🌋',
        lat: 65.2,
        lon: 3.3,
        desc: '금성에서 가장 높은 산으로, 지구 에베레스트 산보다도 높아요!'
      },
      {
        name: '두꺼운 이산화탄소 구름',
        emoji: '☁️',
        lat: 5,
        lon: 90,
        desc: '두꺼운 구름이 열을 꽉 가두는 온실 효과 때문에 460°C나 될 정도로 뜨거워요!'
      },
      {
        name: '거꾸로 도는 자전',
        emoji: '🔄',
        lat: -20,
        lon: -100,
        desc: '금성은 다른 행성들과 반대 방향으로 아주 천천히 돌아서 해가 서쪽에서 떠요!'
      }
    ]
  },
  moon: {
    intro: '지구 주위를 도는 반짝이는 달이에요! 실제 달 사진 위로 아폴로 착륙지와 크레이터를 찾아보세요.',
    landmarks: [
      {
        name: '고요의 바다 (아폴로 11호)',
        emoji: '🚀',
        lat: 0.7,
        lon: 23.5,
        desc: '1969년 인류가 처음으로 달에 발을 내디딘 곳이에요! 바다가 아니라 어두운 현무암 평원이에요.'
      },
      {
        name: '티코 크레이터',
        emoji: '💥',
        lat: -43.3,
        lon: -11.2,
        desc: '운석이 부딪혀 생긴 크레이터로, 사방으로 뻗은 하얀 빛줄기가 망원경으로도 잘 보여요!'
      },
      {
        name: '코페르니쿠스 크레이터',
        emoji: '🔭',
        lat: 9.6,
        lon: -20,
        desc: '지름이 93km나 되는 아주 크고 웅장한 운석 구덩이예요!'
      },
      {
        name: '달의 남극',
        emoji: '🧊',
        lat: -85,
        lon: 0,
        desc: '얼음이 숨어 있어 미래 우주비행사들이 달 기지를 세우려는 곳이에요!'
      }
    ]
  },
  mars: {
    intro: '붉은 모래와 바위로 덮인 화성이에요! 탐사로봇들이 지금도 화성을 탐험하고 있어요.',
    landmarks: [
      {
        name: '올림푸스 산',
        emoji: '🌋',
        lat: 18.6,
        lon: -133.8,
        desc: '태양계에서 가장 높은 화산이에요! 높이가 에베레스트 산의 거의 3배나 돼요.'
      },
      {
        name: '마리네리스 대협곡',
        emoji: '🏜️',
        lat: -13.9,
        lon: -59.2,
        desc: '길이가 4,000km가 넘는 거대한 계곡으로, 태양계에서 가장 큰 협곡이에요!'
      },
      {
        name: '예제로 크레이터 (로버)',
        emoji: '🤖',
        lat: 18.4,
        lon: 77.5,
        desc: '옛날에 호수가 있었던 곳으로, 탐사로봇 퍼서비어런스가 생명의 흔적을 찾고 있어요!'
      },
      {
        name: '하얀 북극 극관',
        emoji: '❄️',
        lat: 85,
        lon: 0,
        desc: '물 얼음과 드라이아이스가 모자처럼 덮여 있는 화성의 추운 북극이에요!'
      }
    ]
  },
  jupiter: {
    intro: '태양계에서 가장 큰 왕 행성 목성이에요! 알록달록한 가스 줄무늬가 멋져요.',
    landmarks: [
      {
        name: '대적점 (거대한 태풍)',
        emoji: '🌀',
        lat: -22,
        lon: 40,
        desc: '지구보다도 큰 거대한 붉은 태풍이 수백 년 넘게 계속 빙글빙글 돌고 있어요!'
      },
      {
        name: '화려한 구름 띠',
        emoji: '🌪️',
        lat: 5,
        lon: -40,
        desc: '목성이 10시간 만에 한 바퀴나 빠르게 돌아서 구름이 가로 줄무늬로 펼쳐져요!'
      },
      {
        name: '북극 오로라 폭풍',
        emoji: '⚡',
        lat: 80,
        lon: 120,
        desc: '목성의 강력한 자기장 덕분에 북극 하늘에 거대하고 푸른 오로라가 빛나요!'
      }
    ]
  },
  saturn: {
    intro: '반짝이는 얼음 고리를 두른 토성이에요! 물에 뜰 만큼 가벼운 가스 행성이랍니다.',
    landmarks: [
      {
        name: '카시니 간극 & 얼음 고리',
        emoji: '💍',
        lat: 0,
        lon: 20,
        desc: '수많은 얼음과 바위 조각들이 토성 주위를 돌며 만든 아름다운 고리예요!'
      },
      {
        name: '북극 육각형 소용돌이',
        emoji: '⬡',
        lat: 78,
        lon: 0,
        desc: '토성의 북극 위에는 신기하게도 커다란 6각형 모양의 구름 소용돌이가 있어요!'
      },
      {
        name: '초강력 제트기류',
        emoji: '💨',
        lat: -15,
        lon: -80,
        desc: '적도 부근에서는 시속 1,800km가 넘는 엄청나게 빠른 바람이 불어요!'
      }
    ]
  },
  uranus: {
    intro: '에메랄드빛 하늘색을 띤 천왕성이에요! 옆으로 누워서 데굴데굴 굴러가듯 돌아요.',
    landmarks: [
      {
        name: '98° 누운 자전축',
        emoji: '🤸',
        lat: 75,
        lon: 0,
        desc: '자전축이 거의 옆으로 누워 있어서 북극과 남극이 돌아가며 42년씩 낮과 밤이 돼요!'
      },
      {
        name: '메탄의 청록빛',
        emoji: '💎',
        lat: 0,
        lon: 60,
        desc: '대기 속 메탄 가스가 붉은 빛을 흡수해서 신비로운 에메랄드 하늘색으로 보여요!'
      },
      {
        name: '세로 고리',
        emoji: '💍',
        lat: -25,
        lon: -90,
        desc: '토성보다 어둡고 얇지만, 천왕성도 13개의 가느다란 고리를 가지고 있어요!'
      }
    ]
  },
  neptune: {
    intro: '태양계 가장 바깥쪽에서 도는 짙은 파란색 얼음 거인 해왕성이에요!',
    landmarks: [
      {
        name: '대흑점 폭풍',
        emoji: '🌀',
        lat: -20,
        lon: -30,
        desc: '해왕성의 파란 대기 속에 생기는 지구 크기만 한 거대한 폭풍 소용돌이예요!'
      },
      {
        name: '태양계 최고속 바람',
        emoji: '💨',
        lat: 10,
        lon: 100,
        desc: '시속 2,100km가 넘는 음속보다 빠른 강풍이 행성 전체를 휘감고 불어요!'
      },
      {
        name: '가장 먼 얼음 거인',
        emoji: '🧊',
        lat: -55,
        lon: 40,
        desc: '태양에서 너무 멀어서 한 바퀴 공전하는 데 무려 165년이나 걸려요!'
      }
    ]
  }
};

export const OCEAN_FLOOR_LANDMARKS = [
  {
    name: '마리아나 해구 (가장 깊은 곳)',
    emoji: '🕳️',
    lat: 11.3,
    lon: 142.2,
    radiusDeg: 14,
    desc: '지구에서 가장 깊은 바닷속 골짜기예요! 깊이가 약 11km로 에베레스트 산을 통째로 넣어도 잠겨버려요.'
  },
  {
    name: '대서양 중앙 해령',
    emoji: '⛰️',
    lat: 15.0,
    lon: -45.0,
    radiusDeg: 22,
    desc: '대서양 한가운데를 남북으로 길게 가로지르는 거대한 바닷속 산맥이에요! 마그마가 솟아올라 새 땅이 만들어져요.'
  },
  {
    name: '서해·동중국해 대륙붕',
    emoji: '🏖️',
    lat: 33.0,
    lon: 123.5,
    radiusDeg: 15,
    desc: '우리나라 서해와 남해는 수심이 얕고 완만한 대륙붕이라, 물이 빠지면 거대한 모래·진흙 평원이 드러나요!'
  },
  {
    name: '일본 해구',
    emoji: '🌊',
    lat: 38.0,
    lon: 144.0,
    radiusDeg: 14,
    desc: '태평양의 땅(판)이 일본 아래로 쑥 들어가면서 만들어진 아주 깊은 V자 모양 해저 골짜기예요!'
  },
  {
    name: '푸에르토리코 해구',
    emoji: '🕳️',
    lat: 19.7,
    lon: -66.5,
    radiusDeg: 14,
    desc: '대서양에서 가장 깊은 바닷속 골짜기로, 깊이가 8,300m가 넘어요!'
  }
];

export const TROPICAL_CYCLONES = [
  {
    id: 'typhoon',
    name: '태풍 (타이푼)',
    shortName: '태풍',
    emoji: '🌪️',
    region: '북서태평양 (한국·일본·필리핀)',
    spinLabel: '반시계 방향 ↺ (북반구)',
    spinDir: 1,
    color: '#38bdf8',
    focusLat: 23,
    focusLon: 131,
    path: [
      [11, 143],
      [17, 134],
      [24, 127],
      [31, 126],
      [37, 131]
    ],
    desc: '🌪️ 태풍 (Typhoon) — 북서태평양의 따뜻한 바다(26.5℃ 이상)에서 수증기가 솟아올라 만들어져요! 북반구에서는 지구 자전(전향력) 때문에 바람이 반시계 방향(↺)으로 돌고, 한반도·일본 부근에서 편서풍을 만나 오른쪽으로 휘어져요.'
  },
  {
    id: 'hurricane',
    name: '허리케인',
    shortName: '허리케인',
    emoji: '🌀',
    region: '북대서양·카리브해 (미국·멕시코)',
    spinLabel: '반시계 방향 ↺ (북반구)',
    spinDir: 1,
    color: '#a78bfa',
    focusLat: 23,
    focusLon: -71,
    path: [
      [13, -52],
      [18, -64],
      [23, -75],
      [28, -80],
      [34, -74]
    ],
    desc: '🌀 허리케인 (Hurricane) — 북대서양과 카리브해에서 발생해 미국·멕시코 쪽으로 불어오는 열대 저기압이에요. 태풍과 원리는 완전히 같고 지역에 따라 이름만 달라요! 북반구라 역시 반시계 방향(↺)으로 회전해요.'
  },
  {
    id: 'cyclone',
    name: '사이클론',
    shortName: '사이클론',
    emoji: '🌊',
    region: '인도양 (인도·방글라데시)',
    spinLabel: '반시계 방향 ↺ (북인도양)',
    spinDir: 1,
    color: '#34d399',
    focusLat: 15,
    focusLon: 87,
    path: [
      [8, 89],
      [13, 86],
      [18, 85],
      [22, 89]
    ],
    desc: '🌊 사이클론 (Cyclone) — 인도양과 남태평양에서 생기는 열대 저기압이에요. 뱅골만 같은 적도 위(북인도양)에서는 반시계 방향(↺)으로 돌지만, 적도 아래 남인도양에서는 시계 방향(↻)으로 돌아요!'
  },
  {
    id: 'willy',
    name: '윌리윌리',
    shortName: '윌리윌리',
    emoji: '🦘',
    region: '호주 주변 남반구 해상',
    spinLabel: '시계 방향 ↻ (남반구)',
    spinDir: -1,
    color: '#fbbf24',
    focusLat: -18,
    focusLon: 120,
    path: [
      [-11, 129],
      [-15, 123],
      [-19, 118],
      [-24, 114]
    ],
    desc: '🦘 윌리윌리 (Willy-Willy) — 호주 주변 바다의 열대 저기압을 부르던 이름이에요(오늘날 호주 기상학에서는 공식적으로 "사이클론"이라 불러요). 남반구이기 때문에 전향력이 반대로 작용해 시계 방향(↻)으로 소용돌이쳐요!'
  }
];

export const OCEAN_CURRENTS = [
  {
    id: 'kuroshio',
    type: 'warm',
    emoji: '🔥',
    name: '쿠로시오 해류 (동한 난류)',
    shortName: '쿠로시오 난류',
    color: '#fb7185',
    focusLat: 31,
    focusLon: 132,
    path: [
      [14, 128],
      [22, 124],
      [30, 129],
      [35, 134],
      [39, 145]
    ],
    desc: '🔥 쿠로시오 해류(난류) — 필리핀 동쪽 적도 부근의 따뜻한 바닷물이 우리나라 남해·동해(동한 난류)와 일본 남쪽을 따라 북상하는 거대한 난류예요! 겨울에도 우리나라 남해안이 비교적 따뜻한 이유 중 하나랍니다.'
  },
  {
    id: 'liman-nk',
    type: 'cold',
    emoji: '❄️',
    name: '북한(리만) 한류',
    shortName: '북한 한류',
    color: '#38bdf8',
    focusLat: 40,
    focusLon: 133,
    path: [
      [49, 141],
      [43, 135],
      [39, 130],
      [36, 130]
    ],
    desc: '❄️ 북한(리만) 한류 — 차가운 북쪽 바다에서 연해주와 함경도 앞바다를 따라 남쪽으로 내려오는 한류예요! 동해에서 따뜻한 동한 난류와 만나 플랑크톤과 물고기가 모이는 황금 어장(조경수역)을 만들어요.'
  },
  {
    id: 'oyashio',
    type: 'cold',
    emoji: '❄️',
    name: '오야시오(쿠릴) 한류',
    shortName: '오야시오 한류',
    color: '#38bdf8',
    focusLat: 44,
    focusLon: 152,
    path: [
      [54, 162],
      [48, 155],
      [42, 148],
      [38, 144]
    ],
    desc: '❄️ 오야시오 한류 — 베링해와 캄차카 반도에서 내려오는 차갑고 영양분이 풍부한 해류예요. 일본 동쪽에서 쿠로시오 난류와 만나 짙은 안개와 큰 어장을 만들어요.'
  },
  {
    id: 'gulf-stream',
    type: 'warm',
    emoji: '🔥',
    name: '멕시코 만류 (걸프 스트림)',
    shortName: '멕시코 만류',
    color: '#fb7185',
    focusLat: 40,
    focusLon: -55,
    path: [
      [24, -82],
      [31, -77],
      [39, -66],
      [48, -40],
      [56, -15]
    ],
    desc: '🔥 멕시코 만류(난류) — 대서양에서 가장 강한 난류예요! 따뜻한 열대 바닷물을 서유럽까지 실어 날라서, 영국이나 노르웨이처럼 북쪽에 있는 나라도 겨울에 바다가 잘 얼지 않고 포근해요.'
  },
  {
    id: 'labrador',
    type: 'cold',
    emoji: '❄️',
    name: '라브라도 한류',
    shortName: '라브라도 한류',
    color: '#38bdf8',
    focusLat: 52,
    focusLon: -54,
    path: [
      [63, -58],
      [56, -56],
      [48, -51],
      [42, -52]
    ],
    desc: '❄️ 라브라도 한류 — 북극해와 그린란드 쪽에서 차가운 물과 빙산을 싣고 남쪽으로 내려오는 한류예요. 따뜻한 멕시코 만류와 부딪히는 뉴펀들랜드 앞바다는 안개가 짙기로 유명해요.'
  },
  {
    id: 'california',
    type: 'cold',
    emoji: '❄️',
    name: '캘리포니아 한류',
    shortName: '캘리포니아 한류',
    color: '#38bdf8',
    focusLat: 34,
    focusLon: -123,
    path: [
      [46, -128],
      [38, -126],
      [30, -120],
      [22, -113]
    ],
    desc: '❄️ 캘리포니아 한류 — 북태평양 고위도에서 미국 서해안을 따라 남쪽으로 내려오는 한류예요. 바닷물이 차가워 여름에도 샌프란시스코 앞바다에 시원한 안개가 자주 껴요.'
  },
  {
    id: 'humboldt',
    type: 'cold',
    emoji: '❄️',
    name: '페루(훔볼트) 한류',
    shortName: '페루 한류',
    color: '#38bdf8',
    focusLat: -20,
    focusLon: -76,
    path: [
      [-42, -76],
      [-30, -74],
      [-18, -73],
      [-6, -82]
    ],
    desc: '❄️ 페루(훔볼트) 한류 — 남극 부근의 차가운 바닷물이 칠레·페루 해안을 따라 적도 쪽으로 올라가는 한류예요! 깊은 바다의 영양분이 솟아올라 세계 최대의 멸치 어장이 펼쳐져요.'
  },
  {
    id: 'east-australia',
    type: 'warm',
    emoji: '🔥',
    name: '동오스트레일리아 해류',
    shortName: '동오스트레일리아 난류',
    color: '#fb7185',
    focusLat: -25,
    focusLon: 154,
    path: [
      [-12, 154],
      [-20, 154],
      [-28, 154],
      [-36, 151]
    ],
    desc: '🔥 동오스트레일리아 해류(난류) — 남태평양 적도 부근의 따뜻한 물이 호주 동쪽 그레이트 배리어 리프(산호초)를 따라 남쪽으로 흐르는 난류예요!'
  },
  {
    id: 'south-equatorial',
    type: 'warm',
    emoji: '🔥',
    name: '태평양 적도 해류',
    shortName: '적도 난류',
    color: '#fb7185',
    focusLat: 2,
    focusLon: -155,
    path: [
      [2, -110],
      [2, -145],
      [2, -175],
      [4, 152]
    ],
    desc: '🔥 태평양 적도 해류(난류) — 무역풍을 타고 적도 부근을 동쪽에서 서쪽으로 가로지르는 거대한 따뜻한 바닷물 흐름이에요.'
  }
];

export const WEATHER_CITIES = [
  { id: 'seoul', name: '서울', country: '대한민국', lat: 37.57, lon: 126.98 },
  { id: 'jeju', name: '제주', country: '대한민국', lat: 33.5, lon: 126.53 },
  { id: 'tokyo', name: '도쿄', country: '일본', lat: 35.68, lon: 139.69 },
  { id: 'sapporo', name: '삿포로', country: '일본', lat: 43.06, lon: 141.35 },
  { id: 'beijing', name: '베이징', country: '중국', lat: 39.9, lon: 116.41 },
  { id: 'hongkong', name: '홍콩', country: '중국', lat: 22.32, lon: 114.17 },
  { id: 'taipei', name: '타이베이', country: '대만', lat: 25.03, lon: 121.57 },
  { id: 'ulaanbaatar', name: '울란바토르', country: '몽골', lat: 47.92, lon: 106.92 },
  { id: 'vladivostok', name: '블라디보스토크', country: '러시아', lat: 43.12, lon: 131.89 },
  { id: 'hanoi', name: '하노이', country: '베트남', lat: 21.03, lon: 105.85 },
  { id: 'bangkok', name: '방콕', country: '태국', lat: 13.76, lon: 100.5 },
  { id: 'manila', name: '마닐라', country: '필리핀', lat: 14.6, lon: 120.98 },
  { id: 'singapore', name: '싱가포르', country: '싱가포르', lat: 1.35, lon: 103.82 },
  { id: 'jakarta', name: '자카르타', country: '인도네시아', lat: -6.21, lon: 106.85 },
  { id: 'newdelhi', name: '뉴델리', country: '인도', lat: 28.61, lon: 77.21 },
  { id: 'mumbai', name: '뭄바이', country: '인도', lat: 19.08, lon: 72.88 },
  { id: 'kathmandu', name: '카트만두', country: '네팔', lat: 27.72, lon: 85.32 },
  { id: 'tashkent', name: '타슈켄트', country: '우즈베키스탄', lat: 41.3, lon: 69.24 },
  { id: 'dubai', name: '두바이', country: '아랍에미리트', lat: 25.2, lon: 55.27 },
  { id: 'riyadh', name: '리야드', country: '사우디아라비아', lat: 24.71, lon: 46.68 },
  { id: 'istanbul', name: '이스탄불', country: '튀르키예', lat: 41.01, lon: 28.98 },
  { id: 'moscow', name: '모스크바', country: '러시아', lat: 55.76, lon: 37.62 },
  { id: 'kyiv', name: '키이우', country: '우크라이나', lat: 50.45, lon: 30.52 },
  { id: 'athens', name: '아테네', country: '그리스', lat: 37.98, lon: 23.73 },
  { id: 'rome', name: '로마', country: '이탈리아', lat: 41.9, lon: 12.5 },
  { id: 'berlin', name: '베를린', country: '독일', lat: 52.52, lon: 13.4 },
  { id: 'paris', name: '파리', country: '프랑스', lat: 48.86, lon: 2.35 },
  { id: 'madrid', name: '마드리드', country: '스페인', lat: 40.42, lon: -3.7 },
  { id: 'london', name: '런던', country: '영국', lat: 51.51, lon: -0.13 },
  { id: 'stockholm', name: '스톡홀름', country: '스웨덴', lat: 59.33, lon: 18.07 },
  { id: 'tromso', name: '트롬쇠', country: '노르웨이', lat: 69.65, lon: 18.96 },
  { id: 'reykjavik', name: '레이캬비크', country: '아이슬란드', lat: 64.15, lon: -21.94 },
  { id: 'cairo', name: '카이로', country: '이집트', lat: 30.04, lon: 31.24 },
  { id: 'casablanca', name: '카사블랑카', country: '모로코', lat: 33.57, lon: -7.59 },
  { id: 'lagos', name: '라고스', country: '나이지리아', lat: 6.52, lon: 3.38 },
  { id: 'addisababa', name: '아디스아바바', country: '에티오피아', lat: 9.03, lon: 38.74 },
  { id: 'nairobi', name: '나이로비', country: '케냐', lat: -1.29, lon: 36.82 },
  { id: 'antananarivo', name: '안타나나리보', country: '마다가스카르', lat: -18.88, lon: 47.51 },
  { id: 'capetown', name: '케이프타운', country: '남아공', lat: -33.92, lon: 18.42 },
  { id: 'anchorage', name: '앵커리지', country: '미국', lat: 61.22, lon: -149.9 },
  { id: 'vancouver', name: '밴쿠버', country: '캐나다', lat: 49.28, lon: -123.12 },
  { id: 'toronto', name: '토론토', country: '캐나다', lat: 43.65, lon: -79.38 },
  { id: 'newyork', name: '뉴욕', country: '미국', lat: 40.71, lon: -74.01 },
  { id: 'miami', name: '마이애미', country: '미국', lat: 25.76, lon: -80.19 },
  { id: 'la', name: '로스앤젤레스', country: '미국', lat: 34.05, lon: -118.24 },
  { id: 'honolulu', name: '호놀룰루', country: '미국', lat: 21.31, lon: -157.86 },
  { id: 'mexico', name: '멕시코시티', country: '멕시코', lat: 19.43, lon: -99.13 },
  { id: 'bogota', name: '보고타', country: '콜롬비아', lat: 4.71, lon: -74.07 },
  { id: 'lima', name: '리마', country: '페루', lat: -12.05, lon: -77.04 },
  { id: 'rio', name: '리우데자네이루', country: '브라질', lat: -22.91, lon: -43.17 },
  { id: 'santiago', name: '산티아고', country: '칠레', lat: -33.45, lon: -70.67 },
  { id: 'buenosaires', name: '부에노스아이레스', country: '아르헨티나', lat: -34.6, lon: -58.38 },
  { id: 'ushuaia', name: '우수아이아', country: '아르헨티나', lat: -54.8, lon: -68.3 },
  { id: 'perth', name: '퍼스', country: '호주', lat: -31.95, lon: 115.86 },
  { id: 'sydney', name: '시드니', country: '호주', lat: -33.87, lon: 151.21 },
  { id: 'auckland', name: '오클랜드', country: '뉴질랜드', lat: -36.85, lon: 174.76 },
  { id: 'suva', name: '수바', country: '피지', lat: -18.14, lon: 178.44 },
  { id: 'mcmurdo', name: '남극 맥머도', country: '남극', lat: -77.85, lon: 166.67 }
];

export const TOURIST_LANDMARKS = [
  {
    id: 'seoul-tower',
    countryId: 'kr',
    city: '서울',
    country: '대한민국',
    name: 'N서울타워 (남산)',
    emoji: '🗼',
    lat: 37.5512,
    lon: 126.9882,
    ground: 'city',
    desc: '🗼 N서울타워 — 서울 중심 남산 정상(해발 243m)에 우뚝 솟은 대한민국 대표 전망 타워예요! 밤이 되면 계절과 미세먼지에 따라 색이 변하는 조명이 켜진답니다.'
  },
  {
    id: 'paris-eiffel',
    countryId: 'fr',
    city: '파리',
    country: '프랑스',
    name: '에펠탑',
    emoji: '🗼',
    lat: 48.8584,
    lon: 2.2945,
    ground: 'city',
    desc: '🗼 에펠탑 — 1889년 파리 만국박람회를 기념해 세워진 높이 330m의 철제 탑이에요! 밤마다 황금빛으로 빛나며 파리 시내와 센강을 내려다볼 수 있어요.'
  },
  {
    id: 'ny-liberty',
    countryId: 'us',
    city: '뉴욕',
    country: '미국',
    name: '자유의 여신상',
    emoji: '🗽',
    lat: 40.6892,
    lon: -74.0445,
    ground: 'harbor',
    desc: '🗽 자유의 여신상 — 프랑스가 미국의 독립 100주년을 축하하며 선물한 거대한 청동 조각상이에요! 오른손에 횃불을 들고 뉴욕 항구를 지키고 있어요.'
  },
  {
    id: 'giza-pyramid',
    countryId: 'eg',
    city: '카이로',
    country: '이집트',
    name: '기자 대피라미드',
    emoji: '🔺',
    lat: 29.9792,
    lon: 31.1342,
    ground: 'desert',
    desc: '🔺 기자 대피라미드 — 약 4,500년 전 고대 이집트 파라오의 무덤으로 지어진 세계 7대 불가사의 중 유일하게 남아 있는 건축물이에요!'
  },
  {
    id: 'rome-colosseum',
    countryId: 'it',
    city: '로마',
    country: '이탈리아',
    name: '콜로세움',
    emoji: '🏛️',
    lat: 41.8902,
    lon: 12.4922,
    ground: 'city',
    desc: '🏛️ 콜로세움 — 약 2,000년 전 고대 로마 시대에 지어진 거대한 원형 경기장이에요! 약 5만 명의 관중이 들어갈 수 있었답니다.'
  },
  {
    id: 'agra-tajmahal',
    countryId: 'in',
    city: '아그라',
    country: '인도',
    name: '타지마할',
    emoji: '🕌',
    lat: 27.1751,
    lon: 78.0421,
    ground: 'garden',
    desc: '🕌 타지마할 — 무굴 제국의 황제가 사랑하는 왕비를 기리기 위해 하얀 대리석으로 지은 아름다운 궁전이에요!'
  },
  {
    id: 'sydney-opera',
    countryId: 'au',
    city: '시드니',
    country: '호주',
    name: '시드니 오페라하우스',
    emoji: '🎭',
    lat: -33.8568,
    lon: 151.2153,
    ground: 'harbor',
    desc: '🎭 시드니 오페라하우스 — 바다 위에 떠 있는 하얀 돛과 조개껍데기 모양의 지붕이 특징인 호주 대표 예술 극장이에요!'
  },
  {
    id: 'rio-christ',
    countryId: 'br',
    city: '리우데자네이루',
    country: '브라질',
    name: '구세주 예수상',
    emoji: '✝️',
    lat: -22.9519,
    lon: -43.2105,
    ground: 'mountain',
    desc: '✝️ 구세주 예수상 — 브라질 리우데자네이루의 코르코바두 산 꼭대기에서 두 팔을 벌리고 도시 전체를 내려다보는 거대한 석상이에요!'
  },
  {
    id: 'london-bigben',
    countryId: 'gb',
    city: '런던',
    country: '영국',
    name: '빅벤 · 런던아이 · 타워브리지',
    emoji: '🎡',
    lat: 51.5007,
    lon: -0.1246,
    ground: 'harbor',
    desc: '🎡 런던 광역 템스강 — 빅벤·웨스트민스터·런던아이부터 더 샤드(309.6m)·세인트폴 대성당·타워 브리지·버킹엄 궁전까지 런던 도심을 한눈에 둘러보세요!'
  },
  {
    id: 'dubai-burj',
    countryId: 'ae',
    city: '두바이',
    country: '아랍에미리트',
    name: '부르즈 칼리파(828m) · 다운타운',
    emoji: '🇦🇪',
    lat: 25.1972,
    lon: 55.2744,
    ground: 'city',
    desc: '🇦🇪 두바이 다운타운 — 세계 최고층 828m 부르즈 칼리파의 Y자 나선형 셋백 타워와 두바이 분수 호수·미래형 마천루 스카이라인을 3D로 감상하세요!'
  },
  {
    id: 'sg-marina-bay',
    countryId: 'sg',
    city: '싱가포르',
    country: '싱가포르',
    name: '마리나 베이 샌즈 · 가든스 바이 더 베이',
    emoji: '🇸🇬',
    lat: 1.2838,
    lon: 103.8607,
    ground: 'harbor',
    desc: '🇸🇬 싱가포르 마리나 베이 — 세 호텔 동을 잇는 340m 스카이파크 선상 데크와 연꽃 모양 아트사이언스 뮤지엄, 가든스 바이 더 베이 슈퍼트리가 어우러집니다!'
  },
  {
    id: 'hk-victoria-harbour',
    countryId: 'cn',
    city: '홍콩',
    country: '중국(홍콩)',
    name: '빅토리아 하버 · IFC · 중국은행',
    emoji: '🇭🇰',
    lat: 22.288,
    lon: 114.164,
    ground: 'harbor',
    desc: '🇭🇰 홍콩 빅토리아 하버 — 415.8m 투 IFC·I.M. 페이 설계 중국은행 타워·센트럴 플라자·침사추이 시계탑이 해협 양안을 화려하게 비춥니다!'
  },
  {
    id: 'tw-taipei-101',
    countryId: 'tw',
    city: '타이베이',
    country: '대만',
    name: '타이베이 101(508.2m) · 신이구',
    emoji: '🇹🇼',
    lat: 25.0339,
    lon: 121.5645,
    ground: 'city',
    desc: '🇹🇼 타이베이 신이구 — 대나무 마디와 여의보탑을 형상화한 8단 비취빛 유리 마천루 타이베이 101(508.2m)과 첨단 금융 도심을 만나보세요!'
  },
  {
    id: 'es-sagrada-familia',
    countryId: 'es',
    city: '바르셀로나',
    country: '스페인',
    name: '사그라다 파밀리아 · 에이샴플라',
    emoji: '⛪',
    lat: 41.4036,
    lon: 2.1744,
    ground: 'city',
    desc: '⛪ 바르셀로나 — 안토니 가우디의 걸작 사그라다 파밀리아 172.5m 중앙 예수 탑·첨탑 군락과 팔각형 모따기 격자 도시 에이샴플라를 고증 구현했어요!'
  },
  {
    id: 'us-golden-gate',
    countryId: 'us',
    city: '샌프란시스코',
    country: '미국',
    name: '금문교(Golden Gate Bridge)',
    emoji: '🌉',
    lat: 37.8199,
    lon: -122.4783,
    ground: 'harbor',
    desc: '🌉 샌프란시스코 금문교 — 인터내셔널 오렌지빛 아르데코 주탑(227.4m)과 태평양 해협·마린 헤드랜드 절벽을 잇는 전설의 현수교예요!'
  },
  {
    id: 'tokyo-tower',
    countryId: 'jp',
    city: '도쿄 미나토',
    country: '일본',
    name: '도쿄 타워 · 조조지(1622)',
    emoji: '🗼',
    lat: 35.6586,
    lon: 139.7454,
    ground: 'city',
    desc: '🗼 도쿄 타워 & 조조지 — 333m 철탑 뒤로 1622년 건립된 도쿄 최고(最古) 목조 이층문 조조지 산게다쓰몬(三解脱門)과 미나토구 도심이 펼쳐져요!'
  },
  {
    id: 'jp-tokyo-asakusa',
    countryId: 'jp',
    city: '도쿄 아사쿠사',
    country: '일본',
    name: '아사쿠사 센소지 · 스카이트리(634m)',
    emoji: '🏮',
    lat: 35.712,
    lon: 139.8035,
    ground: 'city',
    desc: '🏮 도쿄 아사쿠사 — 가미나리몬·나카미세도리·호조몬·53.3m 오층탑과 스미다강 건너 634m 도쿄 스카이트리가 한눈에 이어지는 전통·현대 대조 구역이에요!'
  },
  {
    id: 'jp-tokyo-shibuya',
    countryId: 'jp',
    city: '도쿄 시부야',
    country: '일본',
    name: '시부야 스크램블 · 하치코 · 스카이',
    emoji: '🚦',
    lat: 35.6595,
    lon: 139.7006,
    ground: 'city',
    desc: '🚦 도쿄 시부야 — 신호가 켜지면 사방에서 한꺼번에 건너는 스크램블 교차로와 하치코 동상, 은빛 원통 109, 229.7m 시부야 스카이를 실제 지도대로 옮겼어요!'
  },
  {
    id: 'jp-yokohama-minato',
    countryId: 'jp',
    city: '요코하마',
    country: '일본',
    name: '미나토미라이 · 아카렌가(1911)',
    emoji: '🎡',
    lat: 35.4545,
    lon: 139.6375,
    ground: 'harbor',
    desc: '🎡 요코하마 미나토미라이 — 296.3m 랜드마크타워, 회전하는 112.5m 코스모클록 21 대관람차, 1911년 메이지 시대 붉은벽돌 아카렌가 창고를 감상하세요!'
  },
  {
    id: 'jp-kyoto-kiyomizu',
    countryId: 'jp',
    city: '교토',
    country: '일본',
    name: '기요미즈데라 · 야사카탑 · 지온인',
    emoji: '🏯',
    lat: 34.9968,
    lon: 135.7785,
    ground: 'garden',
    desc: '🏯 교토 히가시야마 — 단풍 든 산비탈의 기요미즈데라 무대에서 산넨자카 돌계단과 야사카탑을 지나 야사카 신사, 지온인까지 실제 골목 그대로 걸어요!'
  },
  {
    id: 'jp-osaka-castle',
    countryId: 'jp',
    city: '오사카',
    country: '일본',
    name: '오사카성 천수각 · 오테몬 · 돌담 해자',
    emoji: '🏯',
    lat: 34.6873,
    lon: 135.5259,
    ground: 'city',
    desc: '🏯 오사카성 — 높은 돌담과 두 겹 해자 한가운데 54.8m 천수각이 서 있어요. 오테몬과 사쿠라몬을 지나 극락교까지 성 전체를 실제 지도대로 둘러봐요!'
  },
  {
    id: 'jp-hiroshima-peace',
    countryId: 'jp',
    city: '히로시마',
    country: '일본',
    name: '원폭돔(1915) · 평화기념축선',
    emoji: '🕊️',
    lat: 34.3945,
    lon: 132.4536,
    ground: 'city',
    desc: '🕊️ 히로시마 — 1915년 얀 레첼 설계 원폭돔과 단게 겐조의 1955년 평화축선(위령비·불꽃·자료관 필로티), 오타강 삼각주와 히로시마성을 고증 구현했어요!'
  },
  {
    id: 'jp-sapporo-odori',
    countryId: 'jp',
    city: '삿포로',
    country: '일본',
    name: '오도리공원 · 아카렌가(1888) · 시계탑',
    emoji: '🕰️',
    lat: 43.0615,
    lon: 141.351,
    ground: 'city',
    desc: '🕰️ 삿포로 — 바둑판 개척 도심 속 1888년 네오바로크 구 홋카이도청 아카렌가 청사와 1878년 목조 시계탑, 147.2m TV탑이 오도리공원을 따라 펼쳐져요!'
  },
  {
    id: 'jp-tokyo-shinjuku',
    countryId: 'jp',
    city: '도쿄 신주쿠',
    country: '일본',
    name: '도쿄도청(243m) · 코쿤 · 니시신주쿠',
    emoji: '🏙️',
    lat: 35.6896,
    lon: 139.696,
    ground: 'city',
    desc: '🏙️ 도쿄 니시신주쿠 — 단게 겐조 설계 243.4m 쌍둥이 도쿄도청사와 204m 코쿤 타워, 235m 파크 타워가 솟은 일본 최대 초고층 업무 지구예요!'
  },
  {
    id: 'jp-himeji-castle',
    countryId: 'jp',
    city: '히메지',
    country: '일본',
    name: '히메지성 백로성(1609 · 세계유산)',
    emoji: '🏯',
    lat: 34.8394,
    lon: 134.6939,
    ground: 'garden',
    desc: '🏯 히메지성(白鷺城) — 1609년 건립된 순백 회벽 시쿠이 연립식 천수각(대전수·소천수)과 해자·오테몬 성곽이 실제 히메야마 지형 위에 서 있어요!'
  },
  {
    id: 'jp-nara-todaiji',
    countryId: 'jp',
    city: '나라',
    country: '일본',
    name: '도다이지 대불전 · 난다이몬 · 고후쿠지',
    emoji: '🦌',
    lat: 34.689,
    lon: 135.8398,
    ground: 'garden',
    desc: '🦌 천년 고도 나라 — 1709년 재건된 57m 목조 도다이지 대불전과 1199년 난다이몬·50.1m 고후쿠지 오층탑·와카쿠사야마 초원 능선을 재현했어요!'
  },
  {
    id: 'kr-busan-haeundae',
    countryId: 'kr',
    city: '부산',
    country: '대한민국',
    name: '해운대 · 마린시티 · 광안대교',
    emoji: '🌊',
    lat: 35.156,
    lon: 129.15,
    ground: 'harbor',
    desc: '🌊 부산 해운대 & 마린시티 — 에메랄드빛 바다와 초고층 마린시티 빌딩 숲, 동백섬 누리마루, 밤에 무지개 조명이 빛나는 광안대교가 한눈에 펼쳐져요!'
  },
  {
    id: 'kr-incheon-songdo',
    countryId: 'kr',
    city: '인천',
    country: '대한민국',
    name: '송도 센트럴파크 · 포스코타워',
    emoji: '🏙️',
    lat: 37.3925,
    lon: 126.64,
    ground: 'harbor',
    desc: '🏙️ 인천 송도국제도시 — 해수 수로가 흐르는 센트럴파크, 305m 포스코타워-송도와 미래형 트라이보울 야경을 감상할 수 있어요!'
  },
  {
    id: 'kr-suwon-hwaseong',
    countryId: 'kr',
    city: '수원',
    country: '대한민국',
    name: '수원 화성 · 화성행궁',
    emoji: '🏰',
    lat: 37.284,
    lon: 127.0155,
    ground: 'city',
    desc: '🏰 수원 화성 — 조선 정조 임금이 지은 유네스코 세계문화유산 성곽과 화성행궁이에요!'
  },
  {
    id: 'kr-gyeongju-historic',
    countryId: 'kr',
    city: '경주',
    country: '대한민국',
    name: '첨성대 · 대릉원 · 월정교',
    emoji: '⛩️',
    lat: 35.8347,
    lon: 129.219,
    ground: 'garden',
    desc: '⛩️ 신라 천년고도 경주 — 동양에서 가장 오래된 천문대 첨성대, 웅장한 대릉원 왕릉 고분군, 물 위를 비추는 월정교를 둘러보세요!'
  },
  {
    id: 'kr-gyeongju-bulguksa',
    countryId: 'kr',
    city: '불국사(경주)',
    country: '대한민국',
    name: '경주 불국사 · 다보탑 · 석가탑',
    emoji: '🏯',
    lat: 35.7899,
    lon: 129.3321,
    ground: 'garden',
    desc: '🏯 경주 불국사 — 토함산 기슭에 신라 사람들이 지은 절이에요. 돌계단 청운교·백운교를 오르면 다보탑과 석가탑이 나란히 서 있어요!'
  },
  {
    id: 'kr-andong-hahoe',
    countryId: 'kr',
    city: '안동',
    country: '대한민국',
    name: '안동 하회마을 · 부용대 · 만송정',
    emoji: '🏘️',
    lat: 36.539,
    lon: 128.518,
    ground: 'garden',
    desc: '🏘️ 안동 하회마을 — 낙동강이 태극 모양으로 휘감아 흐르는 전통 마을이에요. 초가와 기와집 사이에 600살 느티나무가 있고, 강 건너엔 부용대 절벽이 서 있어요!'
  },
  {
    id: 'kr-hapcheon-haeinsa',
    countryId: 'kr',
    city: '합천',
    country: '대한민국',
    name: '합천 해인사 · 장경판전',
    emoji: '📜',
    lat: 35.8013,
    lon: 128.0981,
    ground: 'garden',
    desc: '📜 합천 해인사 — 가야산 깊은 산속의 절이에요. 나무판 8만여 장에 불경을 새긴 팔만대장경을 장경판전에 보관하고 있어요!'
  },
  {
    id: 'kr-buyeo-gungnamji',
    countryId: 'kr',
    city: '부여',
    country: '대한민국',
    name: '부여 궁남지 · 정림사지 · 낙화암',
    emoji: '🪷',
    lat: 36.2795,
    lon: 126.911,
    ground: 'garden',
    desc: '🪷 부여 백제 고도 — 궁남지 연못과 포룡정, 백제 정림사지 오층석탑(국보 9호), 그리고 백마강 황포돛배 위로 우뚝 솟은 부소산 낙화암·백화정·고란사 절경을 한눈에 담아냈어요!'
  },
  {
    id: 'kr-jeju-seongsan',
    countryId: 'kr',
    city: '제주',
    country: '대한민국',
    name: '성산일출봉 · 제주 바다',
    emoji: '🌋',
    lat: 33.4585,
    lon: 126.9425,
    ground: 'harbor',
    desc: '🌋 제주 성산일출봉 — 바닷속 화산이 터져 솟아오른 봉우리예요. 꼭대기에 커다란 분화구가 있고, 해 뜨는 모습이 아름다워요!'
  },
  {
    id: 'kr-daejeon-expo',
    countryId: 'kr',
    city: '대전',
    country: '대한민국',
    name: '엑스포다리 · 한빛탑 · 엑스포타워',
    emoji: '🚀',
    lat: 36.3755,
    lon: 127.388,
    ground: 'city',
    desc: '🚀 대전 엑스포 과학공원 — 갑천을 건너는 엑스포다리와 한빛탑, 193m 신세계 엑스포타워와 한밭수목원이 이어지는 과학 도시예요!'
  },
  {
    id: 'kr-jeonju-hanok',
    countryId: 'kr',
    city: '전주',
    country: '대한민국',
    name: '전주 한옥마을 · 풍남문 · 경기전',
    emoji: '🏮',
    lat: 35.8152,
    lon: 127.1528,
    ground: 'city',
    desc: '🏮 전주 한옥마을 — 700여 채의 고즈넉한 기와 한옥 지붕과 경기전 어진박물관, 풍남문 성곽이 어우러진 전통 문화 도시예요!'
  },
  {
    id: 'kr-daegu-83tower',
    countryId: 'kr',
    city: '대구',
    country: '대한민국',
    name: '대구 83타워 · 두류공원',
    emoji: '🗼',
    lat: 35.8533,
    lon: 128.5665,
    ground: 'city',
    desc: '🗼 대구 83타워 — 두류공원 두류산 정상에 우뚝 선 202m 팔각 전망 타워에서 대구 시내와 야경을 내려다볼 수 있어요!'
  },
  {
    id: 'kr-gangneung-gyeongpo',
    countryId: 'kr',
    city: '강릉',
    country: '대한민국',
    name: '강릉 경포해변 · 경포호 · 경포대',
    emoji: '🏖️',
    lat: 37.7955,
    lon: 128.908,
    ground: 'harbor',
    desc: '🏖️ 강릉 경포대 — 맑은 경포호와 관동팔경 경포대 누각, 푸른 동해 바다가 나란히 펼쳐진 아름다운 해안 도시예요!'
  },
  {
    id: 'kr-gwangju-acc',
    countryId: 'kr',
    city: '광주',
    country: '대한민국',
    name: '국립아시아문화전당 · 5·18 광장',
    emoji: '🎭',
    lat: 35.1468,
    lon: 126.9203,
    ground: 'city',
    desc: '🎭 광주 국립아시아문화전당 — 빛의 숲 유리 파빌리온과 5·18 민주광장 분수대·시계탑이 어우러진 예향 문화 중심지예요!'
  },
  {
    id: 'kr-ulsan-taehwagang',
    countryId: 'kr',
    city: '울산',
    country: '대한민국',
    name: '울산 태화강 · 십리대숲 · 태화루',
    emoji: '🎋',
    lat: 35.5465,
    lon: 129.3025,
    ground: 'city',
    desc: '🎋 울산 태화강 국가정원 — 도심을 굽이치는 태화강과 울창한 십리대숲, 절벽 위 태화루 누각과 은하수다리가 어우러진 생태 정원 도시예요!'
  },
  {
    id: 'kr-sejong-lake',
    countryId: 'kr',
    city: '세종',
    country: '대한민국',
    name: '세종 호수공원 · 이응다리(금강보행교)',
    emoji: '⭕',
    lat: 36.4885,
    lon: 127.2775,
    ground: 'city',
    desc: '⭕ 행정중심복합도시 세종 — 세종호수공원 옆에 둘레 1,446m인 동그란 2층 보행교 이응다리가 있어요!'
  },
  {
    id: 'kr-pohang-yeongildae',
    countryId: 'kr',
    city: '포항',
    country: '대한민국',
    name: '포항 영일대 · 스페이스워크',
    emoji: '🎡',
    lat: 36.0605,
    lon: 129.3835,
    ground: 'harbor',
    desc: '🎡 포항 영일만 — 바다 위에 우뚝 선 영일대 해상누각과 환호공원 하늘을 수놓는 은빛 스페이스워크 곡선 트랙을 만나보세요!'
  },
  {
    id: 'kr-busan-nampodong',
    countryId: 'kr',
    city: '부산 원도심',
    country: '대한민국',
    name: '용두산 부산타워 · 북항대교 · 부산역',
    emoji: '🗼',
    lat: 35.1045,
    lon: 129.0415,
    ground: 'harbor',
    desc: '🗼 부산 원도심 — 용두산공원 부산타워와 자갈치·영도대교, 부산 KTX역과 북항 오페라하우스·거대한 다이아몬드 북항대교까지 한눈에 펼쳐져요!'
  },
  {
    id: 'kr-yeosu-expo',
    countryId: 'kr',
    city: '여수',
    country: '대한민국',
    name: '여수 해상케이블카 · 빅오 · 돌산대교',
    emoji: '🚡',
    lat: 34.7425,
    lon: 127.746,
    ground: 'harbor',
    desc: '🚡 여수 밤바다 — 거북선대교 위를 가로지르는 여수 해상케이블카와 빅오(Big-O) 해상무대, 하멜등대·돌산대교·이순신광장을 생생하게 탐험해 보세요!'
  },
  {
    id: 'kr-chuncheon-lake',
    countryId: 'kr',
    city: '춘천',
    country: '대한민국',
    name: '소양강 스카이워크 · 춘천대교 · 의암호',
    emoji: '🌉',
    lat: 37.8905,
    lon: 127.723,
    ground: 'city',
    desc: '🌉 호반의 도시 춘천 — 푸른 소양강과 의암호 위로 뻗은 유리 바닥 스카이워크와 둥근 원형 아치 춘천대교, 소양2교가 어우러져 있어요!'
  },
  {
    id: 'kr-andong-wolyeong',
    countryId: 'kr',
    city: '안동',
    country: '대한민국',
    name: '안동 월영교 · 월영정 · 안동댐',
    emoji: '🏮',
    lat: 36.5775,
    lon: 128.761,
    ground: 'garden',
    desc: '🏮 한국 정신문화의 수도 안동 — 낙동강 물줄기를 건너는 387m 국내 최장 목책교 월영교와 중앙 정자 월영정, 안동댐·민속촌의 고즈넉한 풍경이 펼쳐져요!'
  },
  ...WAVE_LANDMARKS
];
