// 실제 천구 적도 좌표 (J2000 기준: 적경 ra [시간 0~24], 적위 dec [도 -90~+90])
// 지구에서 밤하늘을 바라볼 때 실제 위치와 모양이 그대로 나타납니다.

export const CONSTELLATIONS = [
  {
    id: 'big-dipper',
    name: '북두칠성',
    emoji: '🥄',
    hemisphere: 'north',
    color: '#93c5fd',
    desc: '국자 모양으로 생긴 7개의 밝은 별이에요. 국자 끝의 두 별을 이으면 북극성을 찾을 수 있어요!',
    stars: [
      { name: '두베', ra: 11.062, dec: 61.75, mag: 1.8 },
      { name: '메락', ra: 11.031, dec: 56.38, mag: 2.3 },
      { name: '페크다', ra: 11.897, dec: 53.69, mag: 2.4 },
      { name: '메그레즈', ra: 12.257, dec: 57.03, mag: 3.3 },
      { name: '알리오트', ra: 12.900, dec: 55.96, mag: 1.8 },
      { name: '미자르', ra: 13.399, dec: 54.93, mag: 2.2 },
      { name: '알카이드', ra: 13.792, dec: 49.31, mag: 1.9 }
    ],
    lines: [
      [0, 1], [1, 2], [2, 3], [3, 0], // 국자 그릇
      [3, 4], [4, 5], [5, 6]          // 국자 손잡이
    ],
    labelStarIndex: 3
  },
  {
    id: 'ursa-minor',
    name: '북극성 (작은곰자리)',
    emoji: '⭐',
    hemisphere: 'north',
    color: '#fde68a',
    desc: '지구의 북쪽 하늘 꼭대기에서 움직이지 않고 길을 알려주는 고마운 별이에요!',
    stars: [
      { name: '북극성(폴라리스)', ra: 2.530, dec: 89.26, mag: 2.0 },
      { name: '델타', ra: 17.537, dec: 86.59, mag: 4.3 },
      { name: '엡실론', ra: 16.766, dec: 82.04, mag: 4.2 },
      { name: '제타', ra: 15.734, dec: 77.79, mag: 4.3 },
      { name: '코카브', ra: 14.845, dec: 74.16, mag: 2.1 },
      { name: '페르카드', ra: 15.345, dec: 71.83, mag: 3.0 },
      { name: '에타', ra: 16.292, dec: 75.75, mag: 4.9 }
    ],
    lines: [
      [0, 1], [1, 2], [2, 3],
      [3, 4], [4, 5], [5, 6], [6, 3]
    ],
    labelStarIndex: 0
  },
  {
    id: 'cassiopeia',
    name: '카시오페이아자리',
    emoji: '👑',
    hemisphere: 'north',
    color: '#f9a8d4',
    desc: '하늘에 알파벳 W 모양으로 반짝이는 왕비님 별자리예요.',
    stars: [
      { name: '카프', ra: 0.153, dec: 59.15, mag: 2.3 },
      { name: '쉐다르', ra: 0.675, dec: 56.54, mag: 2.2 },
      { name: '감마', ra: 0.945, dec: 60.72, mag: 2.2 },
      { name: '루크바', ra: 1.430, dec: 60.24, mag: 2.7 },
      { name: '세긴', ra: 1.907, dec: 63.67, mag: 3.4 }
    ],
    lines: [
      [0, 1], [1, 2], [2, 3], [3, 4]
    ],
    labelStarIndex: 2
  },
  {
    id: 'orion',
    name: '오리온자리',
    emoji: '🏹',
    hemisphere: 'equator',
    color: '#7dd3fc',
    desc: '겨울 밤하늘에서 가장 찾기 쉬운 사냥꾼 별자리! 허리띠에 별 3개가 나란히 있어요.',
    stars: [
      { name: '베텔게우스', ra: 5.919, dec: 7.41, mag: 0.5 },
      { name: '벨라트릭스', ra: 5.419, dec: 6.35, mag: 1.6 },
      { name: '알니탁', ra: 5.679, dec: -1.94, mag: 1.8 },
      { name: '알닐람', ra: 5.603, dec: -1.20, mag: 1.7 },
      { name: '민타카', ra: 5.533, dec: -0.30, mag: 2.2 },
      { name: '사이프', ra: 5.796, dec: -9.67, mag: 2.1 },
      { name: '리겔', ra: 5.242, dec: -8.20, mag: 0.1 }
    ],
    lines: [
      [0, 1], [0, 2], [1, 4],
      [2, 3], [3, 4],
      [2, 5], [4, 6], [5, 6]
    ],
    labelStarIndex: 3
  },
  {
    id: 'crux',
    name: '남십자성',
    emoji: '✝️',
    hemisphere: 'south',
    color: '#6ee7b7',
    desc: '남반구(호주 등)에서만 볼 수 있는 십자가 모양의 보석 같은 별자리예요!',
    stars: [
      { name: '아크룩스', ra: 12.443, dec: -63.10, mag: 0.8 },
      { name: '가크룩스', ra: 12.519, dec: -57.11, mag: 1.6 },
      { name: '미모사', ra: 12.795, dec: -59.69, mag: 1.3 },
      { name: '이마이', ra: 12.252, dec: -58.75, mag: 2.8 }
    ],
    lines: [
      [0, 1], // 세로축
      [2, 3]  // 가로축
    ],
    labelStarIndex: 1
  },
  {
    id: 'cygnus',
    name: '백조자리',
    emoji: '🦢',
    hemisphere: 'north',
    color: '#c4b5fd',
    desc: '은하수 위를 커다란 날개를 펼치고 날아가는 백조 모양 별자리예요.',
    stars: [
      { name: '데네브', ra: 20.691, dec: 45.28, mag: 1.3 },
      { name: '사드르', ra: 20.370, dec: 40.26, mag: 2.2 },
      { name: '알비레오', ra: 19.512, dec: 27.96, mag: 3.1 },
      { name: '기에나', ra: 20.770, dec: 33.97, mag: 2.5 },
      { name: '델타', ra: 19.750, dec: 45.13, mag: 2.9 }
    ],
    lines: [
      [0, 1], [1, 2],
      [3, 1], [1, 4]
    ],
    labelStarIndex: 1
  },
  {
    id: 'scorpius',
    name: '전갈자리',
    emoji: '🦂',
    hemisphere: 'south',
    color: '#fca5a5',
    desc: '여름 밤 남쪽 하늘에 S자 꼬리를 구부린 전갈 모양으로 빛나요. 심장엔 붉은 별 안타레스가 있어요!',
    stars: [
      { name: '그라피아스', ra: 16.091, dec: -19.81, mag: 2.6 },
      { name: '주바', ra: 16.005, dec: -22.62, mag: 2.3 },
      { name: '안타레스', ra: 16.490, dec: -26.43, mag: 1.0 },
      { name: '타우', ra: 16.598, dec: -28.22, mag: 2.8 },
      { name: '엡실론', ra: 16.836, dec: -34.29, mag: 2.3 },
      { name: '사르가스', ra: 17.622, dec: -43.00, mag: 1.9 },
      { name: '샤울라', ra: 17.560, dec: -37.10, mag: 1.6 }
    ],
    lines: [
      [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]
    ],
    labelStarIndex: 2
  }
];
