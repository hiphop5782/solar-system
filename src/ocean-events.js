import * as THREE from 'three';
import { urchinGeo, cleanerWrasseGeo } from './ocean-models.js?v=374';

// 바닷속 특별한 순간(한 번씩 벌어지는 사건). 바다마다 SITE_EVENTS 에 적힌 사건이 가끔 일어남.
//  - lava: 하와이 바닥 틈에서 용암이 '베개 모양'으로 밀려 나와 식으며 굳음. 실제 분출은 물을 흐리고 생물에게 위험해서
//          저절로 일어나지 않고 버튼을 눌렀을 때만 잠깐 보여 주며, 끝나면 흔적 없이 사라짐
//  - bubblenet: 혹등고래 무리가 멸치 떼 아래를 빙글빙글 돌며 거품 커튼을 치고, 한꺼번에 입을 벌리고 솟구침
// ocean.js 가 createEventStage(...) 로 무대를 만들고 매 프레임 update 를 부름.

//  - cleaning: 산호 바위 '청소 정거장'에 큰 손님이 와서 멈추면 청소놀래기들이 몸을 쪼아 청소함 (바위와 놀래기는 늘 있음)
//  - mantacyclone: 쥐가오리 여러 마리가 플랑크톤 기둥 둘레를 꼬리 물고 천천히 돌며 먹음
//  - spawning: 산호가 분홍 알 덩어리를 한꺼번에 뿜어 올림
//  - hatchlings: 막 깨어난 아기 바다거북들이 수면 바로 아래로 먼바다를 향해 헤엄쳐 감
//  - jellybloom: 보름달물해파리 떼가 해류를 타고 흘러감
//  - haenyeo: 제주 해녀가 태왁을 띄워 두고 자맥질해 바닥에서 전복을 따 올라와 숨비소리를 냄
//  - otterlunch: 해달이 바닥에서 성게와 돌을 주워 와 물 위에 누워 배 위 돌에 콩콩 깨 먹음
//  - penguinrush: 젠투펭귄 무리가 한꺼번에 뛰어들어 거품 줄기를 끌며 둘레를 빠르게 돎
//  - hammerschool: 귀상어 여러 무리가 머리 위를 천천히 맴돌다 깊은 곳으로 흩어짐
//  - dolphinpod: 돌고래 무리가 다이버 둘레를 한 바퀴 돌며 번갈아 물 위로 뛰어올랐다 풍덩 들어감
//  - leopardsharks · manateecalf: 켈프 숲 모래 위로 모여드는 레오파드상어 무리, 아마존매너티 엄마와 아기
//  - tilapiamouth: 나일틸라피아 엄마 둘레를 아기 떼가 따라다니다가 가끔 엄마 입속으로 쏙 숨음
//  - humpcalf: 게라마 겨울 바다에서 혹등고래 엄마와 아기가 천천히 지나가고, 아기는 자주 숨 쉬러 올라감
//  - botopod · otterfamily · hippowalk: 같은 방식으로 아마존 분홍돌고래, 한강 수달 가족, 나일 하마 가족이 둘레를 지나감
export const SITE_EVENTS = {
  hawaii: ['lava', 'bubblenet', 'cleaning'],
  dokdo: ['baitball', 'squidparade'],
  kelp: ['baitball', 'otterlunch', 'leopardsharks'],
  maldives: ['baitball', 'cleaning', 'mantacyclone'],
  reef: ['cleaning', 'spawning', 'hatchlings'],
  redsea: ['cleaning', 'dolphinpod'],
  jeju: ['haenyeo', 'jellybloom', 'dolphinpod'],
  kerama: ['humpcalf', 'hatchlings', 'dolphinpod'],
  hangang: ['otterfamily'],
  nile: ['hippowalk', 'tilapiamouth'],
  amazon: ['botopod', 'manateecalf'],
  galapagos: ['hammerschool', 'baitball', 'cleaning'],
  antarctica: ['penguinrush', 'bubblenet']
};

// 청소 정거장에 오는 손님
export const CLEANING_CLIENT = {
  reef: { id: 'grouper', name: '커다란 바리(그루퍼)가', scale: 0.9, hover: 1.6 },
  maldives: { id: 'manta', name: '쥐가오리가', scale: 0.75, hover: 2.6 },
  hawaii: { id: 'manta', name: '쥐가오리가', scale: 0.7, hover: 2.6 },
  redsea: { id: 'napoleon', name: '나폴레옹피시가', scale: 1.1, hover: 1.5 },
  galapagos: { id: 'hammerhead', name: '귀상어가', scale: 0.8, hover: 2.4 }
};

// 베이트볼 사냥: 바다마다 사냥꾼이 다름
// who 는 조사(이/가)까지 붙인 사냥꾼 이름
const BAIT = {
  dokdo: { hunters: 'dolphin', birds: 'gannet', who: '참돌고래 무리와 바닷새가' },
  kelp: { hunters: 'sealion', birds: 'pelican', who: '바다사자와 갈색펠리컨이' },
  maldives: { hunters: 'reefshark', extra: 'trevally', who: '리프상어와 전갱이 떼가' },
  galapagos: { hunters: 'sealion', extra: null, birds: 'booby', penguins: true, who: '바다사자와 펭귄, 푸른발얼가니새가' }
};

// 사건에 나오는 생물 (그 바다 도감에 없어도 제 모델을 미리 불러오려고)
export function eventCreatures(siteId) {
  const cast = {
    bubblenet: ['humpback', siteId === 'antarctica' ? 'krill' : 'sardine'],
    baitball: ['sardine', BAIT[siteId]?.hunters, BAIT[siteId]?.extra, BAIT[siteId]?.penguins && 'penguin'],
    cleaning: [CLEANING_CLIENT[siteId]?.id],
    mantacyclone: ['manta'], hatchlings: ['turtle'], jellybloom: ['moonjelly'], haenyeo: ['haenyeo'], otterlunch: ['otter'],
    penguinrush: ['gentoo'], hammerschool: ['hammerhead'], dolphinpod: ['dolphin'], humpcalf: ['humpback'], leopardsharks: ['leopardshark'],
    squidparade: ['squid'], otterfamily: ['riverotter'], hippowalk: ['hippo'], tilapiamouth: ['tilapia'], botopod: ['boto'], manateecalf: ['manatee']
  };
  return (SITE_EVENTS[siteId] || []).flatMap((e) => cast[e] || []).filter(Boolean);
}

export const EVENT_INFO = {
  cleaning: {
    emoji: '🧽',
    button: '🧽 청소 정거장',
    auto: true,
    fixed: true,
    title: '🧽 청소 정거장에 손님이 와요',
    desc: (site) => `산호 바위에 사는 작은 청소놀래기들의 "세차장"이에요. ${CLEANING_CLIENT[site]?.name || '큰 물고기가'} 찾아와서 가만히 멈춰요. 지켜봐요!`,
    end: '🧽 청소 끝!',
    endDesc: '깨끗해진 손님은 떠나고, 청소놀래기는 배를 채웠어요. 이렇게 서로 돕고 사는 사이를 "공생"이라고 해요.',
    dist: 0,
    keep: 6.5, lens: 36,
    dy: 0.8
  },
  mantacyclone: {
    emoji: '🌀',
    button: '🌀 쥐가오리 회오리',
    auto: true,
    title: '🌀 쥐가오리들이 회오리를 만들어요!',
    desc: '플랑크톤이 몰린 곳에서 쥐가오리 여러 마리가 꼬리를 물고 천천히 돌아요. 물이 소용돌이치면 플랑크톤이 한가운데로 모여서, 입만 벌리고 지나가도 배가 불러요.',
    end: '🌀 쥐가오리들이 흩어졌어요',
    endDesc: '몰디브 하니파루 만에서는 플랑크톤이 많아지는 계절마다 이런 쥐가오리 회오리가 생겨서, 세계 곳곳의 다이버들이 보러 와요.',
    dist: 19,
    keep: 12,
    dy: 0
  },
  spawning: {
    emoji: '🌸',
    button: '🌸 산호 산란',
    auto: true,
    flat: true,
    title: '🌸 산호가 알을 낳아요!',
    desc: '일 년에 딱 며칠, 보름달이 뜨고 며칠 뒤에 산호들이 한꺼번에 분홍빛 알 덩어리를 뿜어 올려요. 물 위로 떠올라 다른 산호의 알과 만나 새 산호가 돼요. (진짜로는 밤에 일어나요!)',
    end: '🌸 수면에 분홍 띠가 생겼어요',
    endDesc: '수면에 모인 알 덩어리는 며칠 동안 떠다니다가 아기 산호가 되어 바닥에 내려앉아요. 그레이트배리어리프에서는 주로 11~12월에 볼 수 있어요.',
    dist: 12,
    keep: 8,
    dy: 3
  },
  hatchlings: {
    emoji: '🐢',
    button: '🐢 아기 거북',
    auto: true,
    title: '🐢 아기 바다거북들이 바다로 나왔어요!',
    desc: '모래사장에서 막 깨어난 아기 거북들이에요. 처음 며칠은 쉬지 않고 헤엄쳐서 먼바다로 나가요. 어른이 될 때까지 살아남는 건 1,000마리 중 1마리쯤이래요.',
    end: '🐢 아기 거북들이 먼바다로 떠났어요',
    endDesc: '수십 년 뒤 어른이 되면, 태어난 해변을 기억했다가 알을 낳으러 돌아와요.',
    dist: 9,
    keep: 5,
    dy: -0.6
  },
  jellybloom: {
    emoji: '🪼',
    button: '🪼 해파리 떼',
    auto: true,
    title: '🪼 해파리 떼가 몰려와요!',
    desc: '바닷물이 따뜻해지는 여름이면 보름달물해파리가 한꺼번에 불어나 떼로 떠다녀요. 헤엄치는 힘이 약해서 해류를 타고 둥둥 흘러가요. 쏘이지 않게 조금 떨어져서 봐요!',
    end: '🪼 해파리 떼가 흘러갔어요',
    endDesc: '해파리가 너무 많아지면 어부들의 그물을 막기도 해요. 쥐치와 바다거북이 해파리를 먹어 주는 고마운 친구예요.',
    dist: 13,
    keep: 7,
    dy: 0
  },
  lava: {
    emoji: '🌋',
    button: '🌋 용암 분출',
    auto: false,
    title: '🌋 잠깐! 용암 분출을 보여 줄게요',
    desc: '하와이 섬 아래에는 뜨거운 마그마가 있어요. 바닥 틈으로 새어 나온 용암은 바닷물에 닿자마자 겉이 식어 베개처럼 둥글게 굳어요. 진짜 분출은 물을 흐리고 뜨겁게 만들어 물고기에게 위험해서, 여기서는 잠깐만 보여 줄게요.',
    end: '🌋 용암 분출 장면 끝',
    endDesc: '물속에서 굳은 둥근 용암을 "베개 용암"이라고 해요. 이렇게 조금씩 쌓여서 하와이 섬이 지금도 자라요. 실제 분출 때는 물고기들이 멀리 피해요.',
    dist: 15,
    keep: 9
  },
  bubblenet: {
    emoji: '🐋',
    button: '🐋 고래 사냥',
    auto: true,
    title: '🐋 혹등고래가 사냥을 시작해요!',
    desc: (site) => `${site === 'antarctica' ? '크릴' : '멸치'} 떼가 공처럼 뭉쳤어요. 혹등고래들이 그 아래를 천천히 돌며 거품을 뿜어 "거품 그물"을 쳐요. 잘 봐요!`,
    end: '🐋 거품 그물 사냥 끝!',
    endDesc: '거품 커튼에 갇힌 먹이 떼를 고래들이 아래에서 한입에 삼켰어요. 혹등고래는 이렇게 친구들과 힘을 모아 사냥해요.',
    dist: 24,
    keep: 19
  },
  baitball: {
    emoji: '🐟',
    button: '🐟 물고기 떼 사냥',
    auto: true,
    title: '🐟 물고기 떼가 공처럼 뭉쳤어요!',
    desc: (site) => `작은 물고기들이 잡아먹히지 않으려고 둥글게 뭉쳐 빙글빙글 돌아요. 이걸 "베이트볼"이라고 해요. ${BAIT[site]?.who || '사냥꾼들이'} 몰려와요!`,
    end: '🐟 물고기 떼가 흩어졌어요',
    endDesc: '사냥꾼들이 배불리 먹고 떠났어요. 살아남은 물고기들은 다시 흩어져 제 갈 길을 가요. 뭉치면 한 마리 한 마리가 덜 잡아먹혀요.',
    dist: 16,
    keep: 11
  },
  haenyeo: {
    emoji: '🤿',
    button: '🤿 해녀 물질',
    auto: true,
    flat: true,
    title: '🤿 제주 해녀가 물질을 해요!',
    desc: '산소통 없이 숨을 참고 바닷속에 들어가 전복·소라·성게를 따는 일을 "물질"이라고 해요. 물 위의 주황 공은 "태왁"이에요. 붙잡고 쉬는 부표이고, 아래 매단 그물에 잡은 것을 담아요.',
    end: '🤿 해녀가 다음 자리로 헤엄쳐 가요',
    endDesc: '제주 해녀 문화는 2016년 유네스코 인류무형문화유산이 되었어요. 너무 작은 전복은 잡지 않고, 정해진 때에만 따서 바다를 함께 지켜요.',
    dist: 10,
    keep: 4.6, lens: 44, deep: true
  },
  otterlunch: {
    emoji: '🦦',
    button: '🦦 해달 점심',
    auto: true,
    flat: true,
    title: '🦦 해달이 점심을 먹으러 가요!',
    desc: '물 위에 둥둥 누워 있던 해달이 몸을 뒤집어 바닥까지 잠수해요. 무엇을 가지고 올라오는지 잘 봐요!',
    end: '🦦 해달이 배불리 먹었어요',
    endDesc: '성게는 다시마를 갉아 먹어요. 해달이 성게를 먹어 주어서 다시마 숲이 사라지지 않아요. 그래서 해달을 "다시마 숲의 지킴이"라고 불러요.',
    dist: 7,
    keep: 3.6,
    dy: -1 // 수면 바로 아래까지 올라가 옆에서 봄 (배 위의 돌과 성게가 보이게)
  },
  penguinrush: {
    emoji: '🐧',
    button: '🐧 펭귄 다이빙',
    auto: true,
    title: '🐧 젠투펭귄 무리가 뛰어들어요!',
    desc: '얼음 위에 모여 있던 젠투펭귄들이 한꺼번에 바다로 풍덩! 물속에서는 뒤뚱거리던 모습과 딴판으로 빠르게 날아다녀요.',
    end: '🐧 펭귄들이 물 위로 올라갔어요',
    endDesc: '펭귄은 크릴과 작은 물고기를 잡아먹어요. 바다표범 같은 천적이 노리고 있을지 몰라서 여럿이 한꺼번에 뛰어든대요.',
    dist: 14,
    keep: 12
  },
  hammerschool: {
    emoji: '🦈',
    button: '🦈 귀상어 떼',
    auto: true,
    title: '🦈 귀상어 떼가 나타났어요!',
    desc: '갈라파고스 다윈섬·울프섬 바다에서는 낮이면 귀상어 수십~수백 마리가 떼 지어 천천히 맴돌아요. 무서워 보여도 사람을 먼저 공격하는 일은 거의 없어요.',
    end: '🦈 귀상어 떼가 깊은 곳으로 사라졌어요',
    endDesc: '귀상어는 낮에는 떼로 모여 지내다가, 밤이 되면 흩어져 혼자 사냥하러 가요.',
    dist: 12,
    keep: 6,
    dy: 0
  },
  dolphinpod: {
    emoji: '🐬',
    button: '🐬 돌고래 무리',
    auto: true,
    title: '🐬 돌고래 무리가 놀러 왔어요!',
    desc: '돌고래 여러 마리가 줄지어 다이버 둘레를 빙 돌아요. 서로 휘파람 소리와 딸깍딸깍 소리로 이야기하며 함께 다녀요.',
    end: '🐬 돌고래들이 먼바다로 떠났어요',
    endDesc: '돌고래는 가족과 친구끼리 무리를 지어 살아요. 저마다 이름처럼 쓰는 자기만의 휘파람 소리가 있어서 서로 부를 수 있대요.',
    dist: 12,
    keep: 6,
    dy: 0
  },
  botopod: {
    emoji: '🩷',
    button: '🩷 분홍돌고래 무리',
    auto: true,
    title: '🩷 아마존강돌고래 무리가 왔어요!',
    desc: '엄마와 아기 분홍돌고래들이 함께 다녀요. 흙탕물이라 앞이 잘 안 보여도 딸깍딸깍 소리를 내서 돌아오는 메아리로 길과 먹이를 찾아요.',
    end: '🩷 분홍돌고래들이 물에 잠긴 숲으로 들어갔어요',
    endDesc: '비가 많이 오는 철이 되면 아마존강이 숲까지 넘쳐흘러요. 보토는 그때 나무 사이를 헤엄치며 물고기를 잡아요.',
    dist: 10,
    keep: 5,
    dy: 0
  },
  otterfamily: {
    emoji: '🦦',
    button: '🦦 수달 가족',
    auto: true,
    title: '🦦 수달 가족이 헤엄쳐 와요!',
    desc: '엄마 수달 뒤로 아기 수달 두 마리가 졸졸 따라와요. 물 위에 둥둥 떠서 가다가 가끔 쏙 잠수해서 물고기를 찾아요.',
    end: '🦦 수달 가족이 강가 굴로 돌아갔어요',
    endDesc: '수달은 천연기념물이자 멸종위기 야생생물이에요. 한강 물이 깨끗해지면서 수달 가족이 사는 모습이 다시 보이기 시작했어요.',
    dist: 8,
    keep: 4,
    dy: -1.6 // 수면에 뜬 수달을 아래에서 올려다봄
  },
  leopardsharks: {
    emoji: '🦈',
    button: '🦈 레오파드상어 무리',
    auto: true,
    title: '🦈 레오파드상어 무리가 모였어요!',
    desc: '여름이 되면 레오파드상어 수십, 수백 마리가 따뜻하고 얕은 바닷가로 모여요. 등에 표범 같은 점무늬가 있어서 이런 이름이 붙었어요.',
    end: '🦈 상어들이 깊은 바다로 돌아갔어요',
    endDesc: '이렇게 모이는 상어는 대부분 아기를 밴 엄마 상어예요. 따뜻한 물에 있으면 배 속 아기가 더 빨리 자라서 그렇다고 과학자들은 생각해요.',
    dist: 6,
    keep: 4,
    dy: 0.8 // 다이버 조금 아래를 지나가는 상어를 내려다봄
  },
  manateecalf: {
    emoji: '🌿',
    button: '🌿 매너티 엄마·아기',
    auto: true,
    title: '🌿 매너티 엄마와 아기가 지나가요!',
    desc: '아마존매너티는 바다가 아니라 강에서만 사는 단 하나뿐인 매너티예요. 엄마 곁에 꼭 붙은 아기가 천천히 헤엄쳐 가요.',
    end: '🌿 매너티 가족이 물풀 숲으로 들어갔어요',
    endDesc: '매너티는 하루 중 많은 시간을 물풀을 뜯어 먹으며 보내요. 몸집은 크지만 아주 느긋하고 순한 동물이에요.',
    dist: 5.5,
    keep: 3.5,
    dy: 0
  },
  tilapiamouth: {
    emoji: '🐠',
    button: '🐠 틸라피아 엄마',
    auto: true,
    title: '🐠 틸라피아 엄마가 아기들을 지켜요!',
    desc: '나일틸라피아 엄마 둘레를 작은 아기들이 졸졸 따라다녀요. 잘 보고 있다가 아기들이 어디로 숨는지 찾아봐요!',
    end: '🐠 엄마와 아기들이 물풀 속으로 갔어요',
    endDesc: '엄마 틸라피아는 아기들이 혼자 살 수 있을 만큼 클 때까지 이렇게 입으로 지켜 줘요. 알을 입에 품고 있는 동안에는 엄마가 거의 아무것도 먹지 않는대요.',
    dist: 2.8,
    keep: 1.6,
    dy: 0
  },
  humpcalf: {
    emoji: '🐋',
    button: '🐋 엄마·아기 고래',
    auto: true,
    title: '🐋 혹등고래 엄마와 아기가 지나가요!',
    desc: '겨울이 되면 혹등고래가 먹이가 많은 차가운 북쪽 바다에서 따뜻한 오키나와 바다까지 내려와 아기를 낳아요. 아기는 엄마 머리 바로 위에 꼭 붙어서 헤엄쳐요.',
    end: '🐋 엄마와 아기 고래가 먼바다로 떠났어요',
    endDesc: '봄이 오면 아기가 충분히 자라서 엄마와 함께 수천 km 떨어진 북쪽 바다로 먼 여행을 떠나요.',
    dist: 16,
    keep: 11,
    dy: 0
  },
  squidparade: {
    emoji: '🦑',
    button: '🦑 오징어 떼',
    auto: true,
    title: '🦑 오징어 떼가 줄지어 지나가요!',
    desc: '울릉도·독도 바다는 오징어로 유명해요. 오징어들이 물을 뿜어 쏜살같이 나아가며 다이버 둘레를 빙 돌아요.',
    end: '🦑 오징어 떼가 깊은 곳으로 내려갔어요',
    endDesc: '오징어는 다리가 10개예요. 그중 길고 끝이 넓적한 두 개는 먹이를 휙 낚아채는 사냥용 다리예요.',
    dist: 6,
    keep: 3,
    dy: 0
  },
  hippowalk: {
    emoji: '🦛',
    button: '🦛 하마 가족',
    auto: true,
    title: '🦛 하마 가족이 강바닥을 걸어가요!',
    desc: '하마는 몸이 무거워서 물에 뜨지 않아요. 그래서 강바닥을 통통 튀듯 걸어 다녀요. 아기 하마는 엄마 곁에 꼭 붙어 있어요.',
    end: '🦛 하마 가족이 물가로 올라갔어요',
    endDesc: '하마는 낮에는 물속에서 쉬고, 밤이 되면 물 밖으로 나가 풀을 뜯어요. 하룻밤에 풀을 40kg 가까이 먹는대요.',
    dist: 10,
    keep: 5,
    dy: 1.2
  }
};

const rand = (a, b) => a + Math.random() * (b - a);
const smooth = (x, a, b) => THREE.MathUtils.smoothstep(x, a, b);

// ---------- 거품·연기 알갱이 ----------
const PARTICLE_VERT = `
  uniform float uPx; attribute float aSize; attribute float aAlpha; varying float vA;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vA = aAlpha;
    gl_PointSize = clamp(aSize * uPx / max(0.05, -mv.z), 0.0, 160.0);
    gl_Position = projectionMatrix * mv;
  }`;
const BUBBLE_FRAG = `
  varying float vA;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float r = length(q) * 2.0;
    float rim = smoothstep(1.0, 0.82, r) * smoothstep(0.45, 0.92, r);
    float shine = smoothstep(0.32, 0.0, length(q - vec2(-0.16, -0.18)));
    float a = (rim * 0.75 + shine * 0.9 + 0.08 * step(r, 0.95)) * vA;
    gl_FragColor = vec4(mix(vec3(0.82, 0.96, 1.0), vec3(1.0), shine), a);
  }`;
const SOFT_FRAG = `
  uniform vec3 uColor; varying float vA;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = smoothstep(1.0, 0.0, r);
    gl_FragColor = vec4(uColor, a * a * vA);
  }`;

function createParticles(max, soft = false, color = '#ffffff') {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(max * 3);
  const size = new Float32Array(max);
  const alpha = new Float32Array(max);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uPx: { value: 400 }, uColor: { value: new THREE.Color(color) } },
    vertexShader: PARTICLE_VERT,
    fragmentShader: soft ? SOFT_FRAG : BUBBLE_FRAG
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 9;
  const list = Array.from({ length: max }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0, grow: 0, age: 0, life: 1, ph: 0, a: 1, top: 0, froth: 0 }));
  let cursor = 0;
  return {
    points,
    live: () => list.reduce((n, p) => n + (p.on ? 1 : 0), 0),
    spawn(x, y, z, o = {}) {
      for (let k = 0; k < max; k++) {
        const p = list[(cursor + k) % max];
        if (p.on) continue;
        cursor = (cursor + k + 1) % max;
        Object.assign(p, { on: true, x, y, z, vx: o.vx || 0, vy: o.vy ?? 0.8, vz: o.vz || 0, s: o.s ?? 0.06, grow: o.grow || 0, age: 0, life: o.life ?? 8, ph: Math.random() * 6.28, a: o.a ?? 1, top: o.top ?? -0.05, froth: o.froth || 0 });
        return p;
      }
      return null;
    },
    update(dt, t, wobble = 0.15) {
      list.forEach((p, i) => {
        if (p.on) {
          p.age += dt;
          p.x += (p.vx + Math.sin(t * 5 + p.ph) * wobble) * dt;
          p.z += (p.vz + Math.cos(t * 4.3 + p.ph) * wobble) * dt;
          p.y += p.vy * dt;
          p.s += p.grow * dt;
          if (p.y > p.top) {
            // 수면에 닿은 거품은 잠깐 하얀 거품으로 남았다 사라짐
            p.y = p.top;
            p.vy = 0;
            if (p.froth > 0) {
              p.life = Math.min(p.life, p.age + p.froth);
              p.froth = 0;
              p.vx *= 0.3;
              p.vz *= 0.3;
            } else if (p.froth === 0 && p.life > p.age + 0.2) p.life = p.age + 0.2;
          }
          if (p.age > p.life) p.on = false;
        }
        const fade = p.on ? Math.min(1, p.age * 4) * Math.min(1, (p.life - p.age) * 1.5) * p.a : 0;
        pos[i * 3] = p.x;
        pos[i * 3 + 1] = p.y;
        pos[i * 3 + 2] = p.z;
        size[i] = p.on ? p.s : 0;
        alpha[i] = fade;
      });
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
      geo.attributes.aAlpha.needsUpdate = true;
    }
  };
}

// 용암 겉껍질: 검게 식은 껍질 사이로 붉은 금이 갈라진 무늬 (emissiveMap)
function crustTexture() {
  const n = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const g = cv.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, n, n);
  const pts = Array.from({ length: 34 }, () => [Math.random() * n, Math.random() * n]);
  const img = g.getImageData(0, 0, n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let d1 = 1e9;
      let d2 = 1e9;
      for (const [px, py] of pts) {
        for (const [ox, oy] of [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]]) {
          const d = (x - px - ox) ** 2 + (y - py - oy) ** 2;
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) d2 = d;
        }
      }
      const edge = Math.sqrt(d2) - Math.sqrt(d1); // 갈라진 금 = 두 칸의 경계
      const v = Math.max(0, 1 - edge / 5) ** 1.5;
      const i = (y * n + x) * 4;
      img.data[i] = 255 * Math.min(1, v * 1.2 + 0.05);
      img.data[i + 1] = 255 * v * 0.55;
      img.data[i + 2] = 255 * v * 0.15;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// 울퉁불퉁한 공 (베개 용암 한 덩이)
function lumpGeometry() {
  const geo = new THREE.IcosahedronGeometry(1, 4);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + Math.sin(v.x * 4.1 + v.y * 2.3) * 0.06 + Math.sin(v.z * 5.3 - v.x * 1.7) * 0.05 + Math.sin(v.y * 7.1 + v.z * 3.1) * 0.03;
    v.multiplyScalar(k);
    if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.25; // 바닥에 닿는 쪽은 납작
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * @param ctx { root, floorY(x,z), surfaceY, light(PointLight), makeCreature(id) → {group, animate}, sound(name, worldPos, extra), say(title, text) }
 */
export function createEventStage(ctx) {
  const group = new THREE.Group();
  ctx.root.add(group);
  const bubbles = createParticles(1100);
  const murk = createParticles(90, true, '#c9d6d8');
  group.add(bubbles.points, murk.points);
  const crust = crustTexture();
  const lump = lumpGeometry();
  let ev = null;
  const v = new THREE.Vector3();
  // 지형을 뚫지 않게: 몸 둘레(r)까지 바닥 높이를 재서 가장 높은 곳 + clear 아래로는 못 내려감
  function floorUnder(x, z, r) {
    let f = ctx.floorY(x, z);
    if (r > 0) for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r], [r * 0.7, r * 0.7], [-r * 0.7, r * 0.7], [r * 0.7, -r * 0.7], [-r * 0.7, -r * 0.7]]) f = Math.max(f, ctx.floorY(x + dx, z + dz));
    return f;
  }
  // 사건 생물에 표시해 두면 매 프레임 update 끝에서 바닥 위로 올려 줌
  // margin: 몸의 점과 바닥 사이 여유. 고래는 커서 점 사이로 바닥 돌기가 끼지 않게 넉넉히
  function solid(o, r, clear = 0.6, margin = 0.35) {
    o.userData.keepUp = { r, clear, margin, pts: null };
    return o;
  }
  // 몸에서 고른 점들(메시와 꼭짓점 번호). 고래처럼 큰 몸은 가운데만 재면 꼬리·지느러미가 바위에 박혀서, 몸 곳곳을 직접 잼.
  // 지느러미·꼬리가 움직이니 매 프레임 지금 자세로 다시 계산함
  const BODY_PTS = 56;
  const inv = new THREE.Matrix4();
  const rel = new THREE.Matrix4();
  function bodyPoints(o, extra = 0) {
    o.updateMatrixWorld(true);
    inv.copy(o.matrixWorld).invert();
    const all = [];
    o.traverse((m) => {
      if (!m.isMesh || m.isInstancedMesh || !m.geometry?.attributes.position) return;
      const p = m.geometry.attributes.position;
      rel.multiplyMatrices(inv, m.matrixWorld);
      const step = Math.max(1, Math.floor(p.count / 150));
      for (let i = 0; i < p.count; i += step) {
        v.fromBufferAttribute(p, i).applyMatrix4(rel);
        all.push({ m, i, x: v.x, y: v.y, z: v.z });
      }
    });
    if (all.length <= BODY_PTS) return all;
    // 몸을 가장 긴 축으로 14토막 내고, 토막마다 위·아래·양옆 끝점(몸의 겉모양을 감싸는 점)을 고름 — 어느 쪽으로 기울어도 맞음
    const span = (key) => Math.max(...all.map((q) => q[key])) - Math.min(...all.map((q) => q[key]));
    const axis = ['x', 'y', 'z'].reduce((a, b) => (span(b) > span(a) ? b : a));
    const others = ['x', 'y', 'z'].filter((q) => q !== axis);
    const lo = Math.min(...all.map((q) => q[axis]));
    const len = span(axis) || 1;
    const slices = Array.from({ length: 14 }, () => []);
    for (const q of all) slices[Math.min(13, Math.floor(((q[axis] - lo) / len) * 14))].push(q);
    const out = new Set();
    for (const sl of slices) {
      if (!sl.length) continue;
      for (const key of others) {
        out.add(sl.reduce((a, b) => (b[key] < a[key] ? b : a)));
        out.add(sl.reduce((a, b) => (b[key] > a[key] ? b : a)));
      }
    }
    // 큰 몸(고래)은 겉모양 점에 더해 몸 전체에서 고르게 더 뽑음(가파른 절벽은 가까운 점 사이에서도 높이가 크게 달라서)
    for (let i = 0; i < extra; i++) out.add(all[Math.floor((i / extra) * all.length)]);
    return [...out];
  }
  // 올려 준 높이(k.up)는 서서히 바뀜: 바위 하나하나에 몸이 튀지 않게. 다음 프레임 계산 전에 releaseLift 로 되돌림
  function releaseLift() {
    for (const o of group.children) {
      const k = o.userData.keepUp;
      if (k?.up) o.position.y -= k.up;
    }
  }
  function keepAboveFloor(dt) {
    for (const o of group.children) {
      const k = o.userData.keepUp;
      if (!k) continue;
      if (!o.visible) {
        k.up = undefined;
        continue;
      }
      const raw = o.position.y;
      liftBody(o, k);
      const need = o.position.y - raw;
      k.up = k.up === undefined ? need : THREE.MathUtils.damp(k.up, need, need > k.up ? 7 : 1.2, dt);
      o.position.y = raw + k.up;
    }
  }
  function liftBody(o, k) {
    // 1) 몸 둘레 바닥 + 여유
    const min = floorUnder(o.position.x, o.position.z, k.r) + k.clear;
    if (o.position.y < min) o.position.y = min;
    // 2) 몸의 점들이 지형 아래로 들어갔으면 그만큼 올림(물고기 떼처럼 인스턴스인 것은 1만)
    if (!k.pts) k.pts = bodyPoints(o, k.r >= 3 ? 110 : 0);
    if (!k.pts.length) return;
    o.updateMatrixWorld(true);
    let lift = 0;
    for (const { m, i } of k.pts) {
      v.fromBufferAttribute(m.geometry.attributes.position, i).applyMatrix4(m.matrixWorld);
      lift = Math.max(lift, ctx.floorY(v.x, v.z) + k.margin - v.y);
    }
    if (lift > 0) o.position.y += lift;
  }
  // 사건이 끝나 장면에서 뺀 것은 GPU 메모리(지오메트리·재질·질감)까지 비움.
  // 그냥 빼기만 하면 전시 모드로 몇 시간 틀어 두는 동안 사건마다 쌓여 TV 같은 기기가 멈춤
  function drop(o) {
    if (!o) return;
    group.remove(o);
    const seen = new Set();
    o.traverse((n) => {
      if (n.geometry && !seen.has(n.geometry)) {
        seen.add(n.geometry);
        n.geometry.dispose();
      }
      if (n.isInstancedMesh) n.dispose();
      for (const m of Array.isArray(n.material) ? n.material : n.material ? [n.material] : []) {
        if (seen.has(m)) continue;
        seen.add(m);
        for (const key of ['map', 'alphaMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) m[key]?.dispose();
        m.dispose();
      }
    });
  }

  // ---------- 🌋 용암 분출 ----------
  function startLava(center) {
    const c = center.clone();
    c.y = ctx.floorY(c.x, c.z);
    // 틈: 바닥에 붙은 빛나는 금
    const glowMat = new THREE.MeshBasicMaterial({ color: '#ff7a2a', map: crust, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const crack = new THREE.Mesh(new THREE.CircleGeometry(2.4, 40), glowMat);
    crack.rotation.x = -Math.PI / 2;
    crack.position.set(c.x, c.y + 0.06, c.z);
    crack.scale.set(1, 0.45, 1);
    crack.rotation.z = Math.random() * Math.PI;
    group.add(crack);
    const flow = Math.random() * Math.PI * 2; // 용암이 밀려 나가는 쪽
    ctx.sound('lavaRumble', c, { dur: 32 });
    return {
      kind: 'lava',
      t: 0,
      focus: c.clone().setY(c.y + 1.2),
      crack,
      glowMat,
      head: { x: c.x, z: c.z, dir: flow },
      pillows: [],
      next: 3.2,
      done: false
    };
  }

  function addPillow(e) {
    const h = e.head;
    const n = e.pillows.length;
    // 처음 몇 개는 틈 위에 쌓이고, 그다음은 한쪽으로 줄지어 흘러 나감
    if (n > 2) {
      h.dir += rand(-0.7, 0.7);
      const step = rand(0.9, 1.3);
      h.x += Math.cos(h.dir) * step;
      h.z += Math.sin(h.dir) * step;
    }
    const s = rand(0.7, 1.15) * (n < 3 ? 1.15 : 1);
    const mat = new THREE.MeshStandardMaterial({ color: '#2a2422', roughness: 0.82, metalness: 0.05, emissive: '#ff6a1c', emissiveMap: crust, emissiveIntensity: 4 });
    mat.emissiveMap.repeat.set(1.5, 1.5);
    const m = new THREE.Mesh(lump, mat);
    const stack = n < 3 ? n * 0.35 : 0;
    m.position.set(h.x, ctx.floorY(h.x, h.z) + s * 0.25 + stack, h.z);
    m.rotation.set(rand(-0.2, 0.2), -h.dir, rand(-0.2, 0.2));
    m.userData.target = new THREE.Vector3(s * 1.35, s * 0.8, s);
    m.scale.setScalar(0.01);
    group.add(m);
    e.pillows.push({ m, mat, age: 0 });
    ctx.sound('lavaPop', m.position);
    // 새 덩이가 터져 나올 때 거품이 확 솟음
    for (let i = 0; i < 26; i++) bubbles.spawn(h.x + rand(-0.4, 0.4), m.position.y + 0.3, h.z + rand(-0.4, 0.4), { vy: rand(0.8, 1.8), s: rand(0.04, 0.16), grow: 0.01, life: 14, froth: 1.5 });
  }

  function updateLava(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const hot = T < 30 ? smooth(T, 0, 2.5) : 1 - smooth(T, 30, 40);
    e.glowMat.opacity = hot * (0.75 + 0.25 * Math.sin(t * 7) * Math.sin(t * 2.3));
    // 땅이 울리는 동안 틈에서 작은 거품이 계속
    if (T < 31 && Math.random() < dt * 30 * hot) {
      const p = e.pillows.length ? e.pillows[e.pillows.length - 1].m.position : e.focus;
      bubbles.spawn(p.x + rand(-0.8, 0.8), p.y + 0.2, p.z + rand(-0.8, 0.8), { vy: rand(0.6, 1.4), s: rand(0.03, 0.1), life: 14, froth: 1 });
    }
    // 뜨거운 물이 뿌옇게 피어오름
    if (T < 32 && Math.random() < dt * 4 * hot) {
      const p = e.pillows.length ? e.pillows[Math.floor(Math.random() * e.pillows.length)].m.position : e.focus;
      murk.spawn(p.x + rand(-0.6, 0.6), p.y + 0.4, p.z + rand(-0.6, 0.6), { vy: rand(0.25, 0.5), s: rand(0.6, 1.2), grow: 0.35, life: rand(7, 11), a: 0.35, top: -1 });
    }
    e.next -= dt;
    if (T > 3 && T < 28 && e.next < 0 && e.pillows.length < 16) {
      addPillow(e);
      e.next = rand(1.2, 2.2);
    }
    for (const p of e.pillows) {
      p.age += dt;
      const g = smooth(p.age, 0, 2.6);
      p.m.scale.copy(p.m.userData.target).multiplyScalar(0.05 + 0.95 * (1 - (1 - g) ** 2));
      // 물에 닿자마자 겉이 식기 시작: 금 사이 붉은빛이 점점 사그라짐
      p.mat.emissiveIntensity = 4.2 * Math.exp(-p.age / 5) + 0.25 * Math.exp(-p.age / 20);
    }
    const last = e.pillows.length ? e.pillows[e.pillows.length - 1].m.position : e.focus;
    ctx.light.position.set(last.x, last.y + 1.4, last.z);
    ctx.light.intensity = 26 * hot * (0.8 + 0.2 * Math.sin(t * 9) * Math.sin(t * 3.7));
    e.focus.lerp(v.set(last.x, last.y + 0.8, last.z), 1 - Math.exp(-dt));
    // 다 식으면 모래 속으로 가라앉듯 사라짐 (잠깐 보여 주는 장면이라 흔적을 남기지 않음)
    if (T > 38) {
      const k = smooth(T, 38, 44);
      for (const p of e.pillows) p.m.position.y -= dt * 0.25 * k * p.m.userData.target.y;
      for (const p of e.pillows) p.m.scale.multiplyScalar(1 - k * 0.04);
    }
    if (T > 44) {
      ctx.light.intensity = 0;
      for (const o of [e.crack, ...e.pillows.map((p) => p.m)]) {
        group.remove(o);
        if (o !== e.crack) o.material.dispose();
      }
      e.crack.geometry.dispose();
      e.glowMat.dispose();
      return false;
    }
    return true;
  }

  // ---------- 🐋 거품 그물 사냥 ----------
  function startNet(center, viewer) {
    const c = center.clone();
    const floor = ctx.floorY(c.x, c.z);
    c.y = Math.min(-2.6, Math.max(floor + 6, -4));
    const ball = ctx.makeCreature(ctx.siteId === 'antarctica' ? 'krill' : 'sardine');
    ball.group.position.copy(c);
    ball.group.scale.setScalar(0.01);
    group.add(solid(ball.group, 2.2, 1));
    const whales = [0, 1, 2].map((i) => {
      const w = ctx.makeCreature('humpback');
      w.group.rotation.order = 'YXZ';
      w.group.scale.setScalar(i === 0 ? 0.75 : 0.65);
      w.group.visible = false;
      group.add(solid(w.group, 5, 2.2, 1.1));
      return { ...w, i, ph: (i * Math.PI * 2) / 3, prev: new THREE.Vector3(), emit: 0 };
    });
    const deep = Math.max(floor + 4.5, c.y - 9);
    // 사냥이 끝나면 다이버 반대쪽으로 흩어짐
    const away = viewer ? Math.atan2(c.z - viewer.z, c.x - viewer.x) : Math.random() * Math.PI * 2;
    return { kind: 'bubblenet', t: 0, focus: c.clone(), center: c, ball, whales, deep, away, said: 0, songT: 2, done: false };
  }

  function placeWhale(w, x, y, z, e, dt, up) {
    const g = w.group;
    // 고래는 길이 약 10m: 몸 둘레 5m까지 재고, 몸을 세우면(솟구칠 때) 꼬리가 내려가는 만큼 더 띄움
    const low = floorUnder(x, z, 5) + 2.2 + Math.abs(Math.sin(g.rotation.x)) * 3.5;
    w.low = w.low === undefined ? low : THREE.MathUtils.damp(w.low, low, 1.5, dt); // 바닥이 울퉁불퉁해도 몸이 떨리지 않게 천천히 맞춤
    y = Math.max(y, w.low);
    const dx = x - g.position.x;
    const dy = y - g.position.y;
    const dz = z - g.position.z;
    g.position.set(x, y, z);
    const horiz = Math.hypot(dx, dz);
    if (horiz < 1.5 && horiz + Math.abs(dy) > 1e-4) {
      // (처음 나타나며 자리를 옮긴 프레임은 헤엄친 방향이 아니라서 뺌)
      const yawGoal = Math.atan2(-dx, -dz);
      const pitchGoal = Math.atan2(dy, Math.max(horiz, 0.02));
      if (horiz > 1e-3) turnTo(g, yawGoal, 0.9, dt);
      nodTo(g, up ?? THREE.MathUtils.clamp(pitchGoal, -1.2, 1.2), 0.9, dt);
    }
  }

  function updateNet(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const c = e.center;
    // 멸치 떼: 모였다가(0~5초) 거품 그물에 갇혀 점점 뭉치고 위로 몰림, 고래가 삼키면 사라짐
    const form = smooth(T, 0, 4);
    const squeeze = smooth(T, 6, 24);
    const eaten = smooth(T, 28.2, 29.6);
    e.ball.group.scale.setScalar(Math.max(0.001, 1.8 * form * (1 - 0.45 * squeeze) * (1 - eaten)));
    e.ball.group.position.set(c.x, c.y + squeeze * 1.0, c.z);
    e.beat = (e.beat ?? t) + dt * (1 + squeeze * 1.5);
    e.ball.animate(e.beat);
    e.ball.group.visible = eaten < 1;

    for (const w of e.whales) {
      const a = w.ph + T * 0.38;
      if (T >= 27.6 && w.la === undefined) w.la = a; // 솟구칠 때 자리 고정
      let x, y, z;
      if (T < 6) {
        // 멀리서 다가옴
        const k = smooth(T, 0, 6);
        const r = THREE.MathUtils.lerp(17, 10, k); // 다이버 쪽으로 지나가지 않게 가까운 곳에서 떠오름
        x = c.x + Math.cos(a) * r;
        z = c.z + Math.sin(a) * r;
        y = e.deep;
      } else if (T < 24) {
        // 빙글빙글 돌며 올라오는 나선, 등에서 거품을 뿜음
        const k = (T - 6) / 18;
        const r = THREE.MathUtils.lerp(10, 6.5, k);
        x = c.x + Math.cos(a) * r;
        z = c.z + Math.sin(a) * r;
        y = THREE.MathUtils.lerp(e.deep, Math.max(e.deep, c.y - 5), k);
        w.emit += dt * 34;
        while (w.emit > 1) {
          w.emit -= 1;
          w.group.getWorldPosition(v);
          bubbles.spawn(v.x + rand(-0.5, 0.5), v.y + 1.2, v.z + rand(-0.5, 0.5), { vy: rand(0.7, 1.3), s: rand(0.05, 0.2), grow: 0.012, life: 22, froth: 3 });
        }
      } else if (T < 27.6) {
        // 아래로 내려가 그물 한가운데 밑으로
        const k = smooth(T, 24, 27.6);
        const r = THREE.MathUtils.lerp(6.5, 2.4, k);
        x = c.x + Math.cos(a) * r;
        z = c.z + Math.sin(a) * r;
        y = THREE.MathUtils.lerp(Math.max(e.deep, c.y - 5), e.deep, k);
      } else if (T < 31.5) {
        // 입을 벌리고 한꺼번에 솟구침 (수면 위까지)
        const k = smooth(T, 27.6 + w.i * 0.15, 30.4 + w.i * 0.15);
        x = c.x + Math.cos(w.la) * 2.4;
        z = c.z + Math.sin(w.la) * 2.4;
        y = THREE.MathUtils.lerp(e.deep, 1.2, k);
      } else {
        // 다시 가라앉아 흩어져 감
        const k = smooth(T, 31.5, 44);
        const r = THREE.MathUtils.lerp(2.4, 34, k);
        const goal = e.away + (w.i - 1) * 0.7;
        const ang = w.la + Math.atan2(Math.sin(goal - w.la), Math.cos(goal - w.la)) * smooth(k, 0, 0.15);
        x = c.x + Math.cos(ang) * r;
        z = c.z + Math.sin(ang) * r;
        y = THREE.MathUtils.lerp(1.2, e.deep, Math.min(1, k * 2.2));
      }
      w.group.visible = true;
      placeWhale(w, x, y, z, e, dt, T >= 27 && T < 31.5 ? 1.25 : undefined); // 솟구칠 땐 몸을 세움
      w.group.rotation.z = THREE.MathUtils.damp(w.group.rotation.z, T >= 6 && T < 24 ? -0.35 : 0, 1.5, dt); // 돌 때 몸을 기울임
      w.animate(t + w.i * 3);
    }
    // 고래 노래 (사냥 신호)
    e.songT -= dt;
    if (T < 27 && e.songT < 0) {
      e.songT = rand(5, 8);
      ctx.sound('whaleSong', e.whales[Math.floor(Math.random() * 3)].group.position);
    }
    if (T > 6 && !e.said) {
      e.said = 1;
      ctx.sound('netBubbles', c, { dur: 18 });
      ctx.say('🫧 거품 그물을 치고 있어요', '고래들이 등에서 거품을 뿜으며 빙글빙글 돌아요. 거품 커튼이 원통처럼 멸치 떼를 가둬요!');
    }
    if (T > 27 && e.said === 1) {
      e.said = 2;
      ctx.sound('whaleCall', c);
      ctx.say('🐋 지금이에요!', '고래들이 아래에서 입을 크게 벌리고 한꺼번에 솟구쳐요!');
    }
    if (T > 29.2 && e.said === 2) {
      e.said = 3;
      ctx.sound('splash', v.set(c.x, -0.5, c.z));
      // 솟구친 자리에서 거품이 한꺼번에 터짐
      for (let i = 0; i < 260; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * 4;
        bubbles.spawn(c.x + Math.cos(a) * r, rand(c.y - 3, -0.5), c.z + Math.sin(a) * r, { vy: rand(0.6, 2.2), vx: Math.cos(a) * rand(0, 1), vz: Math.sin(a) * rand(0, 1), s: rand(0.04, 0.22), life: 10, froth: 3 });
      }
    }
    // 카메라가 볼 곳: 멸치 떼 → 솟구칠 때는 그 위
    const look = T < 27 ? c.y : THREE.MathUtils.lerp(c.y, -1, smooth(T, 27, 30));
    e.focus.set(c.x, look, c.z);
    if (T > 50) {
      for (const w of e.whales) drop(w.group);
      drop(e.ball.group);
      return false;
    }
    return true;
  }

  // ---------- 🐟 베이트볼 사냥 ----------
  // 사냥꾼(돌고래·바다사자·상어·새)이 물고기 떼를 빙 돌며 몰다가 한가운데로 돌진. 물고기는 사냥꾼을 피해 구멍이 뚫림
  function seabird(kind) {
    const g = new THREE.Group();
    // 바다마다 다른 새: 바닷새(가넷), 갈색펠리컨, 푸른발얼가니새(부비)
    const COL = {
      gannet: { body: '#f4f2ec', wing: '#f4f2ec', dark: '#1c1c1e', beak: '#b9b7a8', head: '#f0e2a8' },
      pelican: { body: '#8a7f72', wing: '#8a7f72', dark: '#3d3833', beak: '#d8a04a', head: '#efe6c8' },
      booby: { body: '#f1ede4', wing: '#6b5440', dark: '#3e3024', beak: '#7f8fa0', head: '#b8a488' }
    }[kind] || {};
    const white = new THREE.MeshStandardMaterial({ color: COL.body, roughness: 0.6 });
    const wingM = new THREE.MeshStandardMaterial({ color: COL.wing, roughness: 0.6 });
    const dark = new THREE.MeshStandardMaterial({ color: COL.dark, roughness: 0.6 });
    const beakM = new THREE.MeshStandardMaterial({ color: COL.beak, roughness: 0.5 });
    const headM = new THREE.MeshStandardMaterial({ color: COL.head, roughness: 0.6 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), white);
    body.scale.set(0.13, 0.12, 0.42);
    const head = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), headM);
    head.scale.set(0.08, 0.08, 0.1);
    head.position.set(0, 0.03, -0.42);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.035, kind === 'pelican' ? 0.42 : 0.2, 8), beakM);
    beak.rotation.x = -Math.PI / 2;
    beak.position.set(0, 0.01, kind === 'pelican' ? -0.7 : -0.6);
    g.add(body, head, beak);
    // 물에 뛰어들 때처럼 날개를 뒤로 바짝 접음
    for (const sd of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.6), wingM);
      w.position.set(sd * 0.11, 0.05, 0.12);
      w.rotation.y = sd * 0.12;
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.021, 0.22), dark);
      tip.position.set(sd * 0.14, 0.05, 0.5);
      g.add(w, tip);
    }
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 6), dark);
    tail.rotation.x = Math.PI / 2;
    tail.position.z = 0.48;
    g.add(tail);
    if (kind === 'booby') {
      // 이름처럼 새파란 발
      const feet = new THREE.MeshStandardMaterial({ color: '#3fb6e0', roughness: 0.4 });
      for (const sd of [-1, 1]) {
        const f = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.012, 0.09), feet);
        f.position.set(sd * 0.05, -0.08, 0.45);
        g.add(f);
      }
    }
    g.rotation.order = 'YXZ';
    return g;
  }

  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  // 몸을 goal 쪽으로 돌림: 서서히 돌기 시작해서 서서히 멈추고 max(라디안/초)보다 빨리 돌지 않음
  function turnTo(o, goal, max, dt) {
    const u = o.userData;
    if (u.turn === undefined) {
      u.turn = 0;
      o.rotation.y = goal; // 처음 나타날 땐 바로 그쪽을 봄
      return;
    }
    u.turn = THREE.MathUtils.damp(u.turn, THREE.MathUtils.clamp(wrap(goal - o.rotation.y) * 3, -max, max), 6, dt);
    o.rotation.y += u.turn * dt;
  }
  // 속도를 want 로 바꾸되 앞을 보고 헤엄치며 크게 돌아감 (뒤로 가거나 제자리에서 휙 돌지 않게)
  function swimVel(o, vel, want, ease, max, dt) {
    const k = 1 - Math.exp(-ease * dt);
    const w = Math.hypot(want.x, want.z);
    let left = 0;
    if (w > 0.03) {
      turnTo(o, Math.atan2(-want.x, -want.z), max, dt);
      left = wrap(Math.atan2(-want.x, -want.z) - o.rotation.y);
    } else if (o.userData.turn) {
      o.userData.turn = THREE.MathUtils.damp(o.userData.turn, 0, 6, dt); // 멈출 때도 돌던 몸이 서서히 멈춤
      o.rotation.y += o.userData.turn * dt;
    }
    const s = THREE.MathUtils.lerp(Math.hypot(vel.x, vel.z), w * (0.25 + 0.75 * Math.max(0, Math.cos(left))), k);
    vel.set(-Math.sin(o.rotation.y) * s, vel.y + (want.y - vel.y) * k, -Math.cos(o.rotation.y) * s);
    o.rotation.x += (THREE.MathUtils.clamp(Math.atan2(vel.y, Math.max(s, 0.25)), -0.9, 0.9) - o.rotation.x) * (1 - Math.exp(-3 * dt));
  }

  function orient(o, vx, vy, vz, dt, rate = 4, tilt = 1.5) {
    const horiz = Math.hypot(vx, vz);
    if (horiz + Math.abs(vy) < 1e-4) return;
    if (horiz > 0.03) turnTo(o, Math.atan2(-vx, -vz), 0.2 + rate * 0.22, dt); // 거의 멈췄을 땐 보던 쪽을 그대로 봄
    // 고개도 서서히 들고 서서히 숙임 (휙 꺾이지 않게)
    const goal = THREE.MathUtils.clamp(Math.atan2(vy, Math.max(horiz, 0.1)), -tilt, tilt);
    if (o.userData.nod === undefined) o.rotation.x = goal;
    nodTo(o, goal, 0.3 + rate * 0.35, dt);
  }
  function nodTo(o, goal, max, dt) {
    const u = o.userData;
    u.nod = THREE.MathUtils.damp(u.nod || 0, THREE.MathUtils.clamp((goal - o.rotation.x) * 3, -max, max), 8, dt);
    o.rotation.x += u.nod * dt;
  }

  function startBait(center, viewer, siteId) {
    const cfg = BAIT[siteId] || BAIT.dokdo;
    const c = center.clone();
    const floor = ctx.floorY(c.x, c.z);
    c.y = THREE.MathUtils.clamp(floor + 5, -7, -4);
    const school = ctx.makeCreature('sardine');
    group.add(solid(school.group, 2.2, 1));
    const ims = school.group.children.filter((o) => o.isInstancedMesh);
    const N = ims[0].count;
    const R = 3.0;
    const fish = Array.from({ length: N }, () => {
      const u = Math.random() * 2 - 1;
      return {
        th: Math.random() * Math.PI * 2,
        el: Math.asin(u) * 0.9,
        r: R * (0.45 + 0.55 * Math.cbrt(Math.random())),
        w: rand(0.55, 0.85) * (Math.random() < 0.08 ? -1 : 1) * 0, // 아래에서 한 방향으로 정리
        off: new THREE.Vector3(),
        start: new THREE.Vector3(rand(-9, 9), rand(-3, 3), rand(-9, 9)),
        alive: true,
        s: rand(0.85, 1.2)
      };
    });
    fish.forEach((f) => (f.w = rand(0.55, 0.85)));
    // 사냥꾼
    const hunters = [];
    const addHunter = (obj, speed, anim) => {
      obj.rotation.order = 'YXZ';
      const a = Math.random() * Math.PI * 2;
      obj.position.set(c.x + Math.cos(a) * 18, c.y - 2, c.z + Math.sin(a) * 18);
      group.add(solid(obj, 1.4, 1.2));
      hunters.push({ obj, anim, speed, vel: new THREE.Vector3(), mode: 'circle', alpha: a, timer: rand(3, 6), dashTo: new THREE.Vector3(), dir: Math.random() < 0.5 ? 1 : -1 });
    };
    if (cfg.hunters === 'dolphin') {
      for (let k = 0; k < 2; k++) {
        const pod = ctx.makeCreature('dolphin');
        for (const m of [...pod.group.children]) {
          m.position.set(0, 0, 0);
          addHunter(m, 7, null);
        }
      }
    } else if (cfg.hunters === 'sealion') {
      for (let k = 0; k < 3; k++) {
        const m = ctx.makeCreature('sealion');
        addHunter(m.group, 5.5, m);
      }
      // 갈라파고스: 펭귄도 같이 사냥
      if (cfg.penguins) {
        for (let k = 0; k < 4; k++) {
          const m = ctx.makeCreature('penguin');
          addHunter(m.group, 6.5, m);
        }
      }
    } else {
      for (let k = 0; k < 3; k++) {
        const m = ctx.makeCreature('reefshark');
        addHunter(m.group, 5, null);
      }
    }
    let extra = null;
    if (cfg.extra) {
      extra = ctx.makeCreature(cfg.extra);
      extra.group.rotation.order = 'YXZ';
      extra.group.position.set(c.x + 16, c.y - 1, c.z);
      group.add(solid(extra.group, 2, 0.8));
    }
    const away = viewer ? Math.atan2(c.z - viewer.z, c.x - viewer.x) : 0;
    return {
      kind: 'baitball',
      t: 0,
      focus: c.clone(),
      center: c,
      base: c.y,
      school,
      ims,
      fish,
      R,
      hunters,
      extra,
      extraA: 0,
      birds: [],
      birdKind: cfg.birds,
      birdT: 12,
      said: 0,
      callT: 3,
      cfg,
      away,
      d: new THREE.Object3D()
    };
  }

  function updateBait(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const c = e.center;
    // 사냥에 몰려 물고기 떼가 점점 수면 쪽으로 올라감
    c.y = THREE.MathUtils.lerp(e.base, -2.6, smooth(T, 6, 34));
    const form = smooth(T, 0, 4);
    const scatter = smooth(T, 36, 44);
    const hunting = T > 5 && T < 36;
    // --- 사냥꾼 ---
    for (const h of e.hunters) {
      const p = h.obj.position;
      const want = v;
      if (T > 36) {
        // 다이버 반대쪽으로 떠나감
        want.set(c.x + Math.cos(e.away + h.alpha * 0.2) * 40, c.y - 3, c.z + Math.sin(e.away + h.alpha * 0.2) * 40);
      } else if (h.mode === 'circle' || !hunting) {
        h.alpha += h.dir * dt * (h.speed / (e.R + 4)) * 0.8;
        want.set(c.x + Math.cos(h.alpha) * (e.R + 4), c.y + Math.sin(h.alpha * 1.7) * 1.2, c.z + Math.sin(h.alpha) * (e.R + 4));
        h.timer -= dt;
        if (hunting && h.timer < 0) {
          // 한가운데로 돌진: 지금 자리에서 떼를 꿰뚫고 반대편까지
          h.mode = 'dash';
          h.dash = 0;
          h.dashTo.copy(c).sub(p).setY(0).normalize().multiplyScalar(e.R + 5).add(c);
          h.dashTo.y = c.y + rand(-1, 1);
          ctx.sound(e.cfg.hunters === 'sealion' ? 'sealion' : e.cfg.hunters === 'dolphin' ? 'dolphin' : 'whoosh', p);
        }
      } else {
        want.copy(h.dashTo);
        h.dash += dt;
        if (p.distanceTo(h.dashTo) < 2.5 || h.dash > 5) {
          h.mode = 'circle';
          h.alpha = Math.atan2(p.z - c.z, p.x - c.x);
          h.timer = rand(2.5, 5);
        }
      }
      const sp = h.mode === 'dash' && T <= 36 ? h.speed * 1.5 : h.speed * 0.6;
      want.sub(p);
      const dl = want.length();
      if (dl > 0.01) want.multiplyScalar(Math.min(sp, dl * 2) / dl);
      swimVel(h.obj, h.vel, want, 2.5, 1.05, dt);
      p.addScaledVector(h.vel, dt);
      p.y = Math.max(p.y, ctx.floorY(p.x, p.z) + 1);
      p.y = Math.min(p.y, -0.6);
      h.anim?.animate(t);
      h.obj.rotation.z = THREE.MathUtils.damp(h.obj.rotation.z, h.mode === 'circle' ? -h.dir * 0.4 : 0, 2.5, dt);
    }
    // 전갱이 떼(몰디브): 큰 무리로 떼 둘레를 돌다 한 번씩 훑고 지나감
    if (e.extra) {
      e.extraA += dt * 0.5;
      e.sweep = THREE.MathUtils.damp(e.sweep || 0, hunting ? 1 : 0, 1, dt);
      const rr = e.R + 6 - 4 * Math.max(0, Math.sin(T * 0.4)) * e.sweep;
      const tx = c.x + Math.cos(e.extraA) * rr;
      const tz = c.z + Math.sin(e.extraA) * rr;
      const ep = e.extra.group.position;
      const vx = tx - ep.x;
      const vz = tz - ep.z;
      ep.set(tx, c.y - 1, tz);
      orient(e.extra.group, vx, 0, vz, dt, 3);
      e.extra.animate(t);
    }
    // --- 바닷새: 하늘에서 거품 꼬리를 그리며 물속으로 꽂힘 ---
    if (e.birdKind && hunting && T > 10) {
      e.birdT -= dt;
      if (e.birdT < 0) {
        e.birdT = rand(1.2, 2.6);
        const b = seabird(e.birdKind);
        const a = Math.random() * Math.PI * 2;
        const rr = rand(0, e.R * 0.8);
        const tx = c.x + Math.cos(a) * rr;
        const tz = c.z + Math.sin(a) * rr;
        b.position.set(tx + rand(-1.5, 1.5), 3.5, tz + rand(-1.5, 1.5));
        group.add(b);
        e.birds.push({ b, vel: new THREE.Vector3(tx - b.position.x, -11, tz - b.position.z), age: 0, splashed: false, depth: rand(c.y + e.R * 0.3, -1.5) });
        if (e.said === 1) {
          e.said = 2;
          ctx.say(e.birdKind === 'pelican' ? '🐦 갈색펠리컨이 다이빙해요!' : e.birdKind === 'booby' ? '🐦 푸른발얼가니새가 다이빙해요!' : '🐦 바닷새가 다이빙해요!', '하늘에서 총알처럼 물속으로 뛰어들어 물고기를 낚아채요. 하얀 거품 꼬리가 보여요?');
        }
      }
    }
    for (let i = e.birds.length - 1; i >= 0; i--) {
      const bd = e.birds[i];
      bd.age += dt;
      const p = bd.b.position;
      if (p.y < 0 && !bd.splashed) {
        bd.splashed = true;
        ctx.sound('birdDive', p);
        for (let k = 0; k < 40; k++) bubbles.spawn(p.x + rand(-0.4, 0.4), rand(-0.9, -0.1), p.z + rand(-0.4, 0.4), { vy: rand(0.3, 1.2), s: rand(0.04, 0.16), life: 5, froth: 1.5 });
      }
      if (p.y < 0) {
        // 물속에서는 확 느려지고, 끝까지 가면 다시 떠오름
        bd.vel.multiplyScalar(Math.exp(-2.2 * dt));
        if (p.y < bd.depth || bd.vel.length() < 1.2) bd.vel.y = Math.max(bd.vel.y, 0) + dt * 3;
        if (Math.random() < dt * 40) bubbles.spawn(p.x + rand(-0.08, 0.08), p.y + 0.2, p.z + rand(-0.08, 0.08), { vy: rand(0.4, 1), s: rand(0.02, 0.07), life: 6, froth: 0.8 });
      }
      p.addScaledVector(bd.vel, dt);
      orient(bd.b, bd.vel.x, bd.vel.y, bd.vel.z, dt, 8);
      if (bd.age > 1 && p.y > -0.1) {
        drop(bd.b);
        e.birds.splice(i, 1);
      }
    }
    // --- 물고기 떼 ---
    const d = e.d;
    const huntersPos = e.hunters.map((h) => h.obj.position);
    for (const bd of e.birds) if (bd.b.position.y < 0) huntersPos.push(bd.b.position);
    if (e.extra) huntersPos.push(e.extra.group.position);
    const squeeze = 1 - 0.3 * smooth(T, 5, 30);
    e.fish.forEach((f, i) => {
      if (!f.alive) {
        d.scale.setScalar(0);
        d.updateMatrix();
        for (const im of e.ims) im.setMatrixAt(i, d.matrix);
        return;
      }
      f.th += f.w * dt * (1 + 0.6 * smooth(T, 5, 30));
      const r = f.r * squeeze;
      const x = c.x + Math.cos(f.th) * Math.cos(f.el) * r;
      const y = c.y + Math.sin(f.el) * r * 0.8;
      const z = c.z + Math.sin(f.th) * Math.cos(f.el) * r;
      // 사냥꾼이 가까우면 피함 → 떼에 구멍이 뚫림
      let px = 0;
      let py = 0;
      let pz = 0;
      for (const hp of huntersPos) {
        const dx = x + f.off.x - hp.x;
        const dy = y + f.off.y - hp.y;
        const dz = z + f.off.z - hp.z;
        const dd = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dd < 2.4 && dd > 1e-3) {
          const k = ((2.4 - dd) / dd) * 1.4;
          px += dx * k;
          py += dy * k;
          pz += dz * k;
        }

      }
      // 돌진하는 사냥꾼 입 근처에 있던 물고기는 미처 못 피하고 잡아먹힘
      if (hunting) {
        for (const hp of huntersPos) {
          const ex = x - hp.x;
          const ey = y - hp.y;
          const ez = z - hp.z;
          if (ex * ex + ey * ey + ez * ez < 0.8 && Math.random() < dt * 1.3) f.alive = false;
        }
      }
      f.off.x += (px - f.off.x) * (1 - Math.exp(-6 * dt));
      f.off.y += (py - f.off.y) * (1 - Math.exp(-6 * dt));
      f.off.z += (pz - f.off.z) * (1 - Math.exp(-6 * dt));
      // 처음엔 흩어진 곳에서 모이고, 끝나면 다시 흩어짐
      const sx = (1 - form) * f.start.x + scatter * f.start.x * 2.5;
      const sy = (1 - form) * f.start.y + scatter * f.start.y;
      const sz = (1 - form) * f.start.z + scatter * f.start.z * 2.5;
      d.position.set(x + f.off.x + sx, y + f.off.y + sy, z + f.off.z + sz);
      // 둘레를 따라 헤엄치는 방향
      const yawF = Math.atan2(Math.sin(f.th), -Math.cos(f.th)) + (scatter > 0 ? 0 : 0);
      d.rotation.set(0, yawF + Math.PI, 0);
      d.scale.setScalar(f.s * 1.6 * (1 - smooth(scatter, 0.6, 1)));
      d.updateMatrix();
      for (const im of e.ims) im.setMatrixAt(i, d.matrix);
    });
    for (const im of e.ims) im.instanceMatrix.needsUpdate = true;
    e.school.group.position.set(0, 0, 0);
    // 이야기
    if (T > 8 && !e.said) {
      e.said = 1;
      ctx.say('🌀 사냥꾼들이 떼를 몰아요', `${e.cfg.who} 빙글빙글 돌며 물고기 떼를 수면 쪽으로 몰아요. 한 번씩 한가운데로 돌진하면 떼에 구멍이 뻥 뚫려요!`);
    }
    e.callT -= dt;
    if (hunting && e.callT < 0) {
      e.callT = rand(2.5, 5);
      ctx.sound('schoolRush', c);
    }
    e.focus.set(c.x, c.y, c.z);
    if (T > 46) {
      drop(e.school.group);
      for (const h of e.hunters) drop(h.obj);
      if (e.extra) drop(e.extra.group);
      for (const bd of e.birds) drop(bd.b);
      return false;
    }
    return true;
  }

  // ---------- 🧽 청소 정거장 (바위와 청소놀래기는 늘 있고, 손님이 오는 게 사건) ----------
  let wrasse = null; // 놀래기 여덟 마리가 같은 모양을 나눠 씀
  const station = ctx.station ? buildStation(ctx.station) : null;
  function cleanerFish() {
    const g = new THREE.Group();
    wrasse ||= [cleanerWrasseGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide })];
    g.add(new THREE.Mesh(...wrasse));
    g.rotation.order = 'YXZ';
    g.scale.setScalar(1.8); // 실제(약 10cm)보다 크게 그려야 보임
    return g;
  }
  function buildStation({ pos }) {
    const st = { pos: pos.clone(), cleaners: [], mats: [] };
    // 산호가 빼곡히 덮은 바위 하나: 장식 모양은 ocean.js 가 바다 재질(물결 무늬·물빛)을 입혀 만들어 줌
    const put = (kind, color, x, y, z, sx, sy = sx, sz = sx, lean = 0) => {
      const m = ctx.decor(kind, color);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.rotation.set(Math.sin(x * 9) * lean, x * 7 + z * 5, Math.cos(z * 9) * lean);
      group.add(m);
      st.mats.push(m.material);
    };
    put('rock', '#a8977a', pos.x, pos.y + 0.2, pos.z, 1.7, 1.6, 1.55);
    put('rock', '#9a8a6c', pos.x + 1.3, pos.y + 0.1, pos.z + 0.5, 0.7, 0.7, 0.8);
    put('rock', '#b3a284', pos.x - 1.2, pos.y + 0.1, pos.z - 0.6, 0.8, 0.6, 0.7);
    const deco = [['brain', '#d4b36a'], ['staghorn', '#8aa8f0'], ['clump', '#e88aa0'], ['finger', '#c084fc'], ['cabbage', '#7cc8a0'], ['clump', '#f2a25a'], ['staghorn', '#f0c890'], ['brain', '#a8c078'], ['finger', '#f08a70'], ['cabbage', '#d8b07a'], ['clump', '#9a86e0'], ['fan', '#d0457a'], ['clump', '#e8c65a']];
    deco.forEach(([kind, col], i) => {
      const a = i * 2.4;
      const rr = 0.35 + 0.95 * Math.sqrt(i / deco.length);
      const y = pos.y + 0.3 + 0.95 * Math.sqrt(Math.max(0, 1 - (rr / 1.5) ** 2));
      const k = { brain: 0.32, staghorn: 0.75, clump: 0.5, finger: 0.5, cabbage: 0.45, fan: 0.6 }[kind];
      put(kind, col, pos.x + Math.cos(a) * rr, y - 0.06, pos.z + Math.sin(a) * rr, k * (0.85 + (i % 3) * 0.15), undefined, undefined, 0.35);
    });
    st.top = pos.y + 1.6;
    for (let i = 0; i < 8; i++) {
      const f = cleanerFish();
      f.position.set(pos.x + rand(-1, 1), st.top + rand(0, 0.5), pos.z + rand(-1, 1));
      group.add(f);
      st.cleaners.push({ f, goal: f.position.clone(), timer: rand(0, 1), ph: rand(0, 6.28), vel: new THREE.Vector3(), local: new THREE.Vector3(), onClient: false });
    }
    return st;
  }
  // 놀래기 한 프레임: 손님이 있으면 손님 몸 여기저기로, 없으면 바위 위에서 위아래로 춤추듯
  function updateStation(dt, t, client) {
    if (!station) return;
    for (const c of station.cleaners) {
      c.timer -= dt;
      if (c.timer < 0) {
        c.timer = client ? rand(1.6, 3.2) : rand(2.5, 5);
        c.onClient = !!client && Math.random() < 0.85;
        if (c.onClient) {
          const L = client.len;
          c.local.set(rand(-0.5, 0.5) * L * 0.5, rand(-0.25, 0.3) * L * 0.25, rand(-0.5, 0.45) * L);
        } else c.goal.set(station.pos.x + rand(-1.1, 1.1), station.top + rand(-0.1, 0.7), station.pos.z + rand(-1.1, 1.1));
      }
      if (c.onClient && client) {
        c.goal.copy(c.local).applyMatrix4(client.obj.matrixWorld);
        // 몸에 닿을 듯 가까이 붙어서 콕콕 쪼기
        c.goal.x += Math.sin(t * 7 + c.ph) * 0.05;
      }
      const p = c.f.position;
      v.copy(c.goal).sub(p);
      const dl = v.length();
      const sp = c.onClient ? (dl > 2.5 ? 2.4 : 0.9) : 0.45;
      if (dl > 0.001) v.multiplyScalar(dl < 0.08 ? 0 : Math.min(sp, dl * 1.5) / dl);
      swimVel(c.f, c.vel, v, 5, 1.2, dt);
      p.addScaledVector(c.vel, dt);
      c.f.rotation.z = Math.sin(t * 7 + c.ph) * 0.12;
    }
  }
  function startClean(viewer) {
    const cfg = CLEANING_CLIENT[ctx.siteId] || CLEANING_CLIENT.reef;
    const m = ctx.makeCreature(cfg.id);
    m.group.rotation.order = 'YXZ';
    m.group.scale.setScalar(cfg.scale);
    const hover = new THREE.Vector3(station.pos.x, station.top + cfg.hover, station.pos.z);
    // 다이버 옆쪽에서 들어와서 다이버 반대쪽으로 떠남
    const side = viewer ? Math.atan2(hover.z - viewer.z, hover.x - viewer.x) + Math.PI / 2 : rand(0, 6.28);
    const from = new THREE.Vector3(hover.x + Math.cos(side) * 24, hover.y + 2, hover.z + Math.sin(side) * 24);
    m.group.position.copy(from);
    group.add(solid(m.group, 1.6, 0.4));
    const len = cfg.id === 'manta' ? 2.6 : 1.8;
    const box = new THREE.Box3().setFromObject(m.group);
    return { kind: 'cleaning', t: 0, focus: hover.clone(), hover, from, side, client: { obj: m.group, m, len: Math.max(len, box.getSize(v).length() * 0.5) }, vel: new THREE.Vector3(), said: 0, cfg };
  }
  function updateClean(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const o = e.client.obj;
    const p = o.position;
    let goal;
    if (T < 12) goal = e.hover;
    else if (T < 36) goal = e.hover;
    else goal = v.set(e.hover.x - Math.cos(e.side) * 40, e.hover.y + 1, e.hover.z - Math.sin(e.side) * 40);
    const want = new THREE.Vector3().copy(goal).sub(p);
    const d = want.length();
    const sp = T < 36 ? Math.min(1.6, d * 0.45) : 1.8 * smooth(T, 36, 40) + 0.2;
    if (d > 0.001) want.multiplyScalar(sp / d);
    const still = smooth(T, 9, 13) * (1 - smooth(T, 35, 38));
    if (still < 0.5) swimVel(o, e.vel, want, 1.2, 0.6, dt);
    else e.vel.lerp(want, 1 - Math.exp(-1.2 * dt));
    p.addScaledVector(e.vel, dt);
    // 멈춰 있는 동안은 몸을 살짝 비스듬히 하고 입·아가미를 벌린 채 가만히 (지느러미만 천천히)
    o.rotation.x += (-0.12 * still - o.rotation.x * still) * dt * 2;
    o.rotation.z = Math.sin(t * 0.6) * 0.05 + still * 0.06;
    p.y += Math.sin(t * 0.8) * 0.002 * still;
    e.beat = (e.beat ?? t) + dt * (1 - still * 0.75); // 시각에 바로 곱하면 멈추고 떠날 때 밀린 시간만큼 휙휙 펄럭임 → 흐른 만큼만 더함
    e.client.m.animate(e.beat);
    o.updateMatrixWorld();
    updateStation(dt, t, T > 9 && T < 37 ? e.client : null);
    if (T > 13 && !e.said) {
      e.said = 1;
      ctx.say('🧽 청소놀래기가 몸을 콕콕 쪼아요', '작은 청소놀래기들이 몸에 붙은 기생충과 죽은 피부를 쪼아 먹어요. 큰 물고기는 잡아먹지 않고 가만히 몸을 맡겨요. 입 안까지 들어가게 해 줄 때도 있어요!');
    }
    e.focus.lerp(T < 7 ? v.copy(e.hover).setY(e.hover.y - 1.1) : T < 36 ? e.hover : p, 1 - Math.exp(-dt));
    if (T > 50) {
      drop(o);
      return false;
    }
    return true;
  }

  // ---------- 🌀 쥐가오리 회오리 ----------
  function startCyclone(center, viewer) {
    const c = center.clone();
    const floor = ctx.floorY(c.x, c.z);
    c.y = THREE.MathUtils.clamp(floor + 6, -9, -4.5);
    const mantas = [];
    for (let i = 0; i < 6; i++) {
      const m = ctx.makeCreature('manta');
      m.group.rotation.order = 'YXZ';
      m.group.scale.setScalar(rand(0.5, 0.62));
      m.group.visible = false;
      group.add(solid(m.group, 1.8, 1.2));
      mantas.push({ m, i, ph: (i / 6) * Math.PI * 2, prev: new THREE.Vector3(), vel: new THREE.Vector3() });
    }
    const away = viewer ? Math.atan2(c.z - viewer.z, c.x - viewer.x) : 0;
    return { kind: 'mantacyclone', t: 0, focus: c.clone(), center: c, mantas, away, plankT: 0, said: 0 };
  }
  function updateCyclone(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const c = e.center;
    const gather = smooth(T, 0, 8);
    const leave = smooth(T, 40, 50);
    // 플랑크톤 기둥
    e.plankT -= dt;
    if (T < 42 && e.plankT < 0) {
      e.plankT = 0.03;
      const a = rand(0, 6.28);
      const r = rand(0, 3.2);
      murk.spawn(c.x + Math.cos(a) * r, c.y + rand(-3, 3), c.z + Math.sin(a) * r, { vx: -Math.sin(a) * 0.6, vz: Math.cos(a) * 0.6, vy: rand(-0.05, 0.1), s: rand(0.12, 0.3), life: 6, a: 0.35 });
    }
    for (const w of e.mantas) {
      const o = w.m.group;
      const ang = w.ph + T * 0.17; // 여유롭게: 한 바퀴에 37초
      const r = THREE.MathUtils.lerp(16, 5.4, gather) + Math.sin(T * 0.25 + w.i) * 0.5 + leave * 30;
      const lift = Math.sin(ang + w.i) * 1.6;
      const ax = leave > 0 ? e.away * leave + ang * (1 - leave) : ang;
      v.set(c.x + Math.cos(ax) * r, c.y + lift, c.z + Math.sin(ax) * r);
      if (!o.visible) {
        o.position.copy(v);
        w.prev.copy(v);
        o.visible = true;
      }
      o.position.copy(v);
      w.vel.subVectors(v, w.prev).divideScalar(Math.max(dt, 1e-4));
      w.prev.copy(v);
      orient(o, w.vel.x, w.vel.y, w.vel.z, dt, 5);
      o.rotation.z = -0.22;
      w.m.trail = -0.75; // 꼬리는 도는 길을 따라 부드럽게 휨
      w.m.animate(t + w.i);
    }
    if (T > 10 && !e.said) {
      e.said = 1;
      ctx.say('🌀 꼬리에 꼬리를 물고 빙글빙글', '앞의 쥐가오리가 만든 물살을 뒤따라가며 천천히 돌아요. 입을 크게 벌린 채로 플랑크톤을 걸러 먹고 있어요.');
    }
    if (T > 54) {
      for (const w of e.mantas) drop(w.m.group);
      return false;
    }
    return true;
  }

  // ---------- 🌸 산호 산란 ----------
  const spawnPts = createParticles(2600, true, '#ff9bb8');
  group.add(spawnPts.points);
  function startSpawning(center) {
    const c = center.clone();
    c.y = ctx.floorY(c.x, c.z);
    return { kind: 'spawning', t: 0, focus: new THREE.Vector3(c.x, c.y + 2.5, c.z), center: c, emit: 0, said: 0 };
  }
  function updateSpawning(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const c = e.center;
    const rate = smooth(T, 2, 6) * (1 - smooth(T, 26, 32)) * 150;
    e.emit += rate * dt;
    while (e.emit >= 1) {
      e.emit -= 1;
      const a = rand(0, 6.28);
      const r = Math.sqrt(Math.random()) * 7;
      const x = c.x + Math.cos(a) * r;
      const z = c.z + Math.sin(a) * r;
      spawnPts.spawn(x, ctx.floorY(x, z) + rand(0.3, 1), z, { vy: rand(0.3, 0.55), s: rand(0.1, 0.16), life: rand(24, 34), froth: rand(8, 14), top: -0.15, a: 1 });
    }
    e.focus.y = c.y + 2.5 + smooth(T, 8, 30) * 3;
    if (T > 14 && !e.said) {
      e.said = 1;
      ctx.say('🌸 알 덩어리가 눈처럼 떠올라요', '작은 분홍 구슬 하나에 알과 정자가 함께 들어 있어요. 위로 떠오르면서 터지고, 다른 산호의 것과 만나야 아기 산호가 돼요.');
    }
    return T < 52;
  }

  // ---------- 🐢 아기 거북 ----------
  function startHatch(center, viewer) {
    const c = center.clone();
    // 다이버 옆쪽 먼 곳(해변 쪽)에서 나와 다이버 앞을 지나 먼바다로
    const dir = viewer ? Math.atan2(c.z - viewer.z, c.x - viewer.x) + Math.PI / 2 : 0;
    const babies = [];
    for (let i = 0; i < 12; i++) {
      const m = ctx.makeCreature('turtle');
      m.group.rotation.order = 'YXZ';
      m.group.scale.setScalar(0.11 + Math.random() * 0.02);
      const lane = rand(-3.5, 3.5);
      const start = -16 - i * rand(1.2, 2.2);
      m.group.position.set(c.x + Math.cos(dir) * start - Math.sin(dir) * lane, rand(-0.5, -1.4), c.z + Math.sin(dir) * start + Math.cos(dir) * lane);
      group.add(solid(m.group, 0.3, 0.3));
      babies.push({ m, sp: rand(1.1, 1.5), lane, ph: rand(0, 6), y0: m.group.position.y });
    }
    return { kind: 'hatchlings', t: 0, focus: new THREE.Vector3(c.x, -0.9, c.z), center: c, dir, babies, said: 0 };
  }
  function updateHatch(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const dx = Math.cos(e.dir);
    const dz = Math.sin(e.dir);
    let mid = 0;
    for (const b of e.babies) {
      const o = b.m.group;
      o.position.x += dx * b.sp * dt;
      o.position.z += dz * b.sp * dt;
      o.position.y = b.y0 + Math.sin(t * 2.2 + b.ph) * 0.12;
      orient(o, dx, Math.cos(t * 2.2 + b.ph) * 0.1, dz, dt, 6);
      o.rotation.z = Math.sin(t * 7 + b.ph) * 0.12;
      b.m.animate(t * 3.2 + b.ph); // 앞발을 바쁘게 퍼덕퍼덕
      mid += (o.position.x - e.center.x) * dx + (o.position.z - e.center.z) * dz;
    }
    mid /= e.babies.length;
    // 무리 가운데를 따라가며 봄
    e.focus.set(e.center.x + dx * mid, -0.9, e.center.z + dz * mid);
    if (T > 15 && !e.said) {
      e.said = 1;
      ctx.say('🐢 수면 바로 아래로 헤엄쳐요', '아기 거북은 숨 쉬러 자주 올라와야 해서 수면 가까이 다녀요. 달빛과 파도 방향을 보고 먼바다 쪽을 알아낸대요.');
    }
    if (T > 44) {
      for (const b of e.babies) drop(b.m.group);
      return false;
    }
    return true;
  }

  // ---------- 🪼 해파리 떼 ----------
  function startJelly(center, viewer) {
    const c = center.clone();
    const floor = ctx.floorY(c.x, c.z);
    c.y = THREE.MathUtils.clamp(floor + 4, -6, -2.5);
    const dir = viewer ? Math.atan2(c.z - viewer.z, c.x - viewer.x) + Math.PI / 2 : 0;
    const packs = [];
    for (let i = 0; i < 4; i++) {
      const m = ctx.makeCreature('moonjelly');
      m.group.position.set(c.x - Math.cos(dir) * (14 + i * 3) + rand(-3, 3), c.y + rand(-1.5, 1.5), c.z - Math.sin(dir) * (14 + i * 3) + rand(-3, 3));
      m.group.scale.setScalar(rand(0.9, 1.2));
      group.add(solid(m.group, 1.2, 0.8));
      packs.push({ m, ph: rand(0, 6) });
    }
    return { kind: 'jellybloom', t: 0, focus: c.clone(), center: c, dir, packs, said: 0 };
  }
  function updateJelly(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const dx = Math.cos(e.dir) * 0.75;
    const dz = Math.sin(e.dir) * 0.75;
    let cx = 0;
    let cz = 0;
    for (const p of e.packs) {
      const o = p.m.group;
      o.position.x += dx * dt;
      o.position.z += dz * dt;
      o.position.y += Math.sin(t * 0.4 + p.ph) * 0.003;
      p.m.animate(t + p.ph);
      cx += o.position.x;
      cz += o.position.z;
    }
    e.focus.set(cx / e.packs.length, e.center.y, cz / e.packs.length);
    if (T > 16 && !e.said) {
      e.said = 1;
      ctx.say('🪼 우산을 오므렸다 폈다', '해파리는 우산을 오므려 물을 밀어내며 조금씩 나아가요. 그래도 대부분은 바닷물이 흐르는 대로 실려 가요.');
    }
    if (T > 50) {
      for (const p of e.packs) drop(p.m.group);
      return false;
    }
    return true;
  }


  // ---------- 공통: 구간별로 정해 둔 길을 따라 움직이기 ----------
  // segs: [{ d: 초, to: Vector3 }...] → T 초일 때 위치(부드럽게 이어 감)와 지금 구간 번호
  function along(start, segs, T, out) {
    let from = start;
    let t0 = 0;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (T < t0 + s.d) {
        const k = s.d > 0 ? THREE.MathUtils.smootherstep((T - t0) / s.d, 0, 1) : 1;
        out.lerpVectors(from, s.to, k);
        return i;
      }
      from = s.to;
      t0 += s.d;
    }
    out.copy(from);
    return segs.length;
  }
  const segEnd = (segs, n) => segs.slice(0, n).reduce((a, s) => a + s.d, 0);

  // ---------- 🤿 제주 해녀 물질 ----------
  // 검은 고무 잠수복, 물안경, 오리발. 엎드려 헤엄치는 자세로 만들고 머리가 -z 쪽
  function makeHaenyeo() {
    // Blender 로 만든 모델(잠수복·왕눈 물안경·납벨트·오리발·빗창)이 받아져 있으면 그것을, 아니면 아래 간단한 모델
    const m = ctx.makeCreature('haenyeo');
    const P = m.parts;
    if (P?.armL && P.armR && P.legL && P.legR) {
      m.group.rotation.order = 'YXZ';
      const grip = new THREE.Group();
      grip.position.set(0, -0.05, -0.58); // 왼손 손바닥 (어깨 관절 기준)
      P.armL.add(grip);
      return {
        g: m.group,
        arms: [{ pivot: P.armL, sd: -1 }, { pivot: P.armR, sd: 1 }],
        legs: [{ pivot: P.legL, sd: -1 }, { pivot: P.legR, sd: 1 }],
        grip
      };
    }
    drop(m.group);
    const g = new THREE.Group();
    g.rotation.order = 'YXZ';
    const suit = new THREE.MeshStandardMaterial({ color: '#17191e', roughness: 0.5, metalness: 0.05 });
    const skin = new THREE.MeshStandardMaterial({ color: '#c79474', roughness: 0.75 });
    const glass = new THREE.MeshStandardMaterial({ color: '#8fd0e6', roughness: 0.08, metalness: 0.7, emissive: '#1d5566', emissiveIntensity: 0.5 });
    const rim = new THREE.MeshStandardMaterial({ color: '#2f3640', roughness: 0.4 });
    const finM = new THREE.MeshStandardMaterial({ color: '#ff8a1f', roughness: 0.5, side: THREE.DoubleSide });
    const steel = new THREE.MeshStandardMaterial({ color: '#b8c0c8', roughness: 0.3, metalness: 0.9 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.5, 6, 14), suit);
    torso.rotation.x = Math.PI / 2;
    torso.scale.set(1, 1, 0.78);
    const hips = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), suit);
    hips.scale.set(1.05, 0.8, 1);
    hips.position.z = 0.33;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 12), suit); // 고무 두건
    head.position.set(0, 0.02, -0.56);
    head.scale.set(1, 1, 1.12);
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), skin);
    face.position.set(0, -0.06, -0.63);
    face.scale.set(1, 0.7, 0.8);
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.06, 0.04), glass); // 물안경(눈)
    mask.position.set(0, -0.015, -0.665);
    mask.rotation.x = 0.5;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.075, 0.03), rim);
    frame.position.set(0, -0.012, -0.655);
    frame.rotation.x = 0.5;
    g.add(torso, hips, head, face, frame, mask);
    // 팔: 어깨 관절에서 앞으로 뻗은 모양 (rotation.x 를 음수로 돌리면 몸 옆으로 내려옴)
    const arms = [-1, 1].map((sd) => {
      const pivot = new THREE.Group();
      pivot.position.set(sd * 0.19, 0, -0.33);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.46, 4, 8), suit);
      arm.rotation.x = Math.PI / 2;
      arm.position.z = -0.28;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), skin);
      hand.position.z = -0.56;
      hand.scale.set(0.8, 0.5, 1.2);
      pivot.add(arm, hand);
      g.add(pivot);
      return { pivot, hand, sd };
    });
    // 빗창: 오른손에 쥔 납작한 쇠막대 (바위에 붙은 전복을 떼어 냄)
    const tool = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.012, 0.32), steel);
    tool.position.set(0, -0.01, -0.7);
    arms[1].pivot.add(tool);
    // 잡은 것을 잠깐 쥐고 있는 자리(왼손)
    const grip = new THREE.Group();
    grip.position.set(0, -0.04, -0.6);
    arms[0].pivot.add(grip);
    // 다리 + 오리발: 엉덩이 관절에서 위아래로 차는 발차기
    const legs = [-1, 1].map((sd) => {
      const pivot = new THREE.Group();
      pivot.position.set(sd * 0.08, 0, 0.38);
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.66, 4, 8), suit);
      leg.rotation.x = Math.PI / 2;
      leg.position.z = 0.39;
      const fin = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.42), finM);
      fin.rotation.x = -Math.PI / 2;
      fin.position.set(0, -0.02, 0.93);
      pivot.add(leg, fin);
      g.add(pivot);
      return { pivot, sd };
    });
    ctx.dress?.(g);
    return { g, arms, legs, grip };
  }
  // 태왁(주황 부표) + 아래 매단 그물 망사리
  function makeTewak() {
    const g = new THREE.Group();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 12), new THREE.MeshStandardMaterial({ color: '#ff7a1a', roughness: 0.45 }));
    ball.scale.set(1, 0.8, 1);
    const net = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.62, 12, 5, true), new THREE.MeshStandardMaterial({ color: '#e3cf9f', roughness: 0.9, wireframe: true }));
    net.rotation.x = Math.PI;
    net.position.y = -0.5;
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 4), new THREE.MeshStandardMaterial({ color: '#d8c79a' }));
    rope.position.y = -0.18;
    // 망사리 속에 담긴 전복·소라 (따 올 때마다 하나씩 보임)
    const shellM = new THREE.MeshStandardMaterial({ color: '#7a6b4c', roughness: 0.8 });
    const inside = [0, 1, 2].map((i) => {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 6), shellM);
      s.scale.set(1, 0.55, 0.8);
      s.position.set((i - 1) * 0.05, -0.68 + i * 0.05, (i % 2) * 0.04);
      s.visible = i === 0;
      g.add(s);
      return s;
    });
    g.add(ball, rope, net);
    ctx.dress?.(g);
    return { g, inside };
  }
  function makeAbalone() {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#6f6a4a', roughness: 0.7 }));
    m.scale.set(0.075, 0.035, 0.055);
    ctx.dress?.(m);
    return m;
  }
  function startHaenyeo(center, viewer) {
    const c = center.clone();
    const floor = ctx.floorY(c.x, c.z);
    const side = viewer ? Math.atan2(c.z - viewer.z, c.x - viewer.x) + Math.PI / 2 : rand(0, 6.28);
    const dx = Math.cos(side);
    const dz = Math.sin(side);
    const S = new THREE.Vector3(c.x, -0.32, c.z);
    const B = new THREE.Vector3(c.x + dx * 0.4, floor + 0.55, c.z + dz * 0.4);
    const P0 = new THREE.Vector3(S.x - dx * 8, S.y, S.z - dz * 8);
    const P4 = new THREE.Vector3(S.x + dx * 11, S.y, S.z + dz * 11);
    const depth = S.y - B.y;
    const down = THREE.MathUtils.clamp(depth / 1.5, 3.5, 10);
    const segs = [
      { d: 5, to: S.clone() }, // 0 물 위로 헤엄쳐 옴
      { d: 1.6, to: new THREE.Vector3(S.x + dx * 0.4, -1.1, S.z + dz * 0.4) }, // 1 거꾸로 곤두박질(자맥질)
      { d: down, to: B.clone().setY(B.y + 0.4) }, // 2 바닥까지 내려감
      { d: 8, to: B.clone() }, // 3 바위에서 전복 따기
      { d: down * 0.85, to: S.clone() }, // 4 올라옴
      { d: 4.5, to: S.clone() }, // 5 숨비소리, 망사리에 담기
      { d: 11, to: P4 } // 6 다음 자리로
    ];
    const h = makeHaenyeo();
    h.g.position.copy(P0);
    group.add(solid(h.g, 0.6, 0.25));
    const tw = makeTewak();
    tw.g.position.set(P0.x + dx * 0.9, -0.05, P0.z + dz * 0.9);
    group.add(tw.g);
    const shell = makeAbalone();
    shell.position.set(B.x - dx * 0.25, floor + 0.04, B.z - dz * 0.25);
    group.add(shell);
    return { kind: 'haenyeo', t: 0, focus: S.clone().setY(-2), S, B, P0, segs, h, tw, shell, side, dx, dz, prev: P0.clone(), vel: new THREE.Vector3(), bub: 0, said: 0, sumbi: 0, caught: 0, stored: 0 };
  }
  const _hp = new THREE.Vector3();
  function updateHaenyeo(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const o = e.h.g;
    const seg = along(e.P0, e.segs, T, _hp);
    o.position.copy(_hp);
    e.vel.subVectors(_hp, e.prev).divideScalar(Math.max(dt, 1e-4));
    e.prev.copy(_hp);
    const sp = e.vel.length();
    if (seg === 3) {
      // 바위 앞에서 고개를 살짝 숙이고 거의 멈춤
      o.rotation.x += (-0.55 - o.rotation.x) * (1 - Math.exp(-3 * dt));
    } else if (seg === 5) {
      o.rotation.x += (0.15 - o.rotation.x) * (1 - Math.exp(-3 * dt));
    } else if (seg === 1) {
      // 자맥질: 상체를 숙이고 다리를 하늘로 세우며 거꾸로 들어감
      nodTo(o, -1.45, 2, dt);
    } else if (sp > 0.05) orient(o, e.vel.x, e.vel.y, e.vel.z, dt, 3);
    o.rotation.z = Math.sin(t * 1.3) * 0.05;
    // 팔: 내려갈 땐 앞으로 쭉, 물 위에선 옆으로 젓기, 바닥에선 오른팔로 빗창질
    const surf = seg === 0 || seg === 5 || seg === 6;
    for (const a of e.h.arms) {
      let goal;
      if (seg === 3) goal = a.sd > 0 ? -0.5 + Math.sin(T * 5) * 0.25 : -0.9;
      else if (surf) goal = -1.6 + Math.sin(t * 2.2 + (a.sd > 0 ? Math.PI : 0)) * 0.9;
      else if (seg === 2) goal = -2.7;
      else goal = -2.6;
      a.pivot.rotation.x += (goal - a.pivot.rotation.x) * (1 - Math.exp(-6 * dt));
      a.pivot.rotation.z = a.sd * (surf ? 0.35 : 0.08);
    }
    const kick = seg === 3 ? 0.12 : surf ? 0.22 : 0.4;
    const kf = seg === 3 ? 2.5 : 4.2;
    for (const l of e.h.legs) l.pivot.rotation.x = Math.sin(t * kf + (l.sd > 0 ? Math.PI : 0)) * kick;
    // 태왁: 처음엔 해녀가 밀고 오고, 물질하는 동안엔 그 자리에 둥실, 끝나면 다시 끌고 감
    const tp = e.tw.g.position;
    if (seg === 0 || seg === 6) tp.lerp(v.set(o.position.x + e.dx * 0.9, -0.05, o.position.z + e.dz * 0.9), 1 - Math.exp(-3 * dt));
    tp.y = -0.05 + Math.sin(t * 1.4) * 0.04;
    e.tw.g.rotation.z = Math.sin(t * 1.1) * 0.08;
    // 전복: 바닥 일이 반쯤 지나면 손에 쥐고, 물 위에서 망사리로
    const workAt = segEnd(e.segs, 3);
    if (!e.caught && T > workAt + 5) {
      e.caught = 1;
      group.remove(e.shell);
      e.h.grip.add(e.shell);
      e.shell.position.set(0, 0, 0);
      e.shell.scale.set(0.075, 0.035, 0.055);
      ctx.sound('stoneTap', e.B, {});
    }
    if (e.caught && !e.stored && seg >= 5) {
      e.stored = 1;
      e.shell.visible = false;
      e.tw.inside[1].visible = true;
    }
    // 숨: 내려가고 일하는 동안 조금씩, 올라오면서 많이 내쉼
    e.bub -= dt;
    if (seg >= 1 && seg <= 4 && e.bub < 0) {
      e.bub = seg === 4 ? 0.12 : 0.6;
      o.updateMatrixWorld();
      v.set(0, 0, -0.65).applyMatrix4(o.matrixWorld);
      for (let i = 0; i < (seg === 4 ? 2 : 3); i++) bubbles.spawn(v.x + rand(-0.04, 0.04), v.y, v.z + rand(-0.04, 0.04), { vy: rand(0.7, 1.1), s: rand(0.03, 0.07), life: 14, froth: 0.8, top: -0.06 });
    }
    if (seg === 1 && !e.splash) {
      e.splash = 1;
      ctx.sound('splash', e.S, {});
    }
    if (seg === 5 && !e.sumbi) {
      e.sumbi = 1;
      ctx.sound('sumbi', e.S, {});
      ctx.say('🌬️ 호오이~ 숨비소리', '물 위로 올라온 해녀가 참았던 숨을 한꺼번에 내쉬면 휘파람 같은 소리가 나요. 이 소리를 "숨비소리"라고 해요. 잡은 전복은 태왁 아래 그물 "망사리"에 담아요.');
    }
    if (seg === 3 && !e.said) {
      e.said = 1;
      ctx.say('🐚 빗창으로 전복을 떼어 내요', '바위에 딱 붙은 전복은 "빗창"이라는 납작한 쇠붙이로 조심조심 떼어 내요. 해녀는 산소통 없이 한 번에 1~2분쯤 숨을 참고 일해요.');
    }
    // 보는 곳: 해녀를 따라가되 조금 느긋하게
    e.focus.lerp(o.position, 1 - Math.exp(-1.5 * dt));
    if (T > segEnd(e.segs, 7) + 1) {
      drop(o);
      drop(e.tw.g);
      if (!e.caught) drop(e.shell);
      return false;
    }
    return true;
  }

  // ---------- 🦦 해달 점심 ----------
  function startOtter(center, viewer) {
    const c = center.clone();
    const floor = ctx.floorY(c.x, c.z);
    const side = viewer ? Math.atan2(c.z - viewer.z, c.x - viewer.x) + Math.PI / 2 : rand(0, 6.28);
    const dx = Math.cos(side);
    const dz = Math.sin(side);
    const S = new THREE.Vector3(c.x - dx * 1.5, -0.18, c.z - dz * 1.5);
    const U = new THREE.Vector3(c.x + dx * 1.2, floor + 0.09, c.z + dz * 1.2);
    const depth = S.y - U.y;
    const down = THREE.MathUtils.clamp(depth / 1.7, 3, 8);
    const segs = [
      { d: 3.5, to: S.clone() }, // 0 등 대고 둥실
      { d: 1.5, to: new THREE.Vector3(S.x + dx * 0.4, -1, S.z + dz * 0.4) }, // 1 몸을 뒤집어 곤두박질
      { d: down, to: U.clone().setY(U.y + 0.45) }, // 2 바닥으로
      { d: 3.2, to: U.clone().setY(U.y + 0.3) }, // 3 성게와 돌을 집음
      { d: down * 0.9, to: S.clone() }, // 4 올라옴
      { d: 2, to: S.clone() }, // 5 다시 등을 대고 누움
      { d: 17, to: new THREE.Vector3(S.x + dx * 2.5, S.y, S.z + dz * 2.5) } // 6 배 위에서 콩콩 깨 먹으며 천천히 흘러감
    ];
    const m = ctx.makeCreature('otter');
    m.group.rotation.order = 'YXZ';
    m.group.position.copy(S);
    group.add(solid(m.group, 0.4, 0.3));
    const urchin = new THREE.Mesh(urchinGeo('#3b1a6b', 60), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
    urchin.position.copy(U);
    urchin.scale.setScalar(1.3);
    const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 1), new THREE.MeshStandardMaterial({ color: '#7b7d80', roughness: 0.95 }));
    stone.scale.set(1.2, 0.6, 1);
    stone.position.set(U.x - dx * 0.35, U.y - 0.04, U.z - dz * 0.35);
    ctx.dress?.(urchin);
    ctx.dress?.(stone);
    group.add(urchin, stone);
    return { kind: 'otterlunch', t: 0, focus: S.clone(), S, segs, m, urchin, stone, prev: S.clone(), vel: new THREE.Vector3(), roll: 0, held: 0, tap: 0, said: 0, said2: 0, bites: 0, yaw: side };
  }
  const _op = new THREE.Vector3();
  function updateOtter(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const o = e.m.group;
    const seg = along(e.S, e.segs, T, _op);
    o.position.copy(_op);
    e.vel.subVectors(_op, e.prev).divideScalar(Math.max(dt, 1e-4));
    e.prev.copy(_op);
    // 뒤집기: 물속에선 배를 아래로(roll = π), 물 위에선 배를 하늘로(0)
    const wantRoll = seg >= 1 && seg <= 4 ? Math.PI : 0;
    e.roll += (wantRoll - e.roll) * (1 - Math.exp(-3.5 * dt));
    if (seg >= 1 && seg <= 4 && e.vel.length() > 0.05) orient(o, e.vel.x, -e.vel.y, e.vel.z, dt, 3); // 뒤집힌 몸이라 위아래 기울기를 반대로
    else {
      o.rotation.x += (0 - o.rotation.x) * (1 - Math.exp(-2 * dt));
      o.rotation.y += Math.sin(t * 0.3) * 0.002;
    }
    o.rotation.z = e.roll;
    e.beat = (e.beat ?? t) + dt * (seg >= 1 && seg <= 4 ? 2.5 : 1);
    e.m.animate(e.beat);
    // 집은 성게·돌은 가슴(몸의 +y 쪽, 머리 가까이)에
    if (!e.held && seg >= 3 && T > segEnd(e.segs, 3) + 1.4) e.held = 1;
    if (e.held) {
      o.updateMatrixWorld();
      const lying = seg >= 5;
      const tapPh = lying ? Math.max(0, Math.sin(T * 4.4)) : 0;
      e.stone.position.copy(v.set(0, 0.17, -0.2).applyMatrix4(o.matrixWorld));
      e.urchin.position.copy(v.set(0, 0.22 + tapPh * 0.16, -0.36).applyMatrix4(o.matrixWorld));
      if (lying) {
        e.tap -= dt;
        if (e.tap < 0 && T < segEnd(e.segs, 6) - 3) {
          e.tap = 1.43; // 두드리는 박자(4.4 rad/s 의 한 바퀴)
          ctx.sound('stoneTap', o.position, {});
          e.bites++;
          for (let i = 0; i < 4; i++) murk.spawn(e.urchin.position.x, e.urchin.position.y, e.urchin.position.z, { vx: rand(-0.2, 0.2), vz: rand(-0.2, 0.2), vy: rand(-0.1, 0.05), s: rand(0.05, 0.09), life: 2.5, a: 0.5 });
        }
        // 깨질수록 조금씩 작아짐 (먹고 있음)
        e.urchin.scale.setScalar(THREE.MathUtils.lerp(1.3, 0.35, Math.min(1, e.bites / 10)));
      }
    }
    if (seg === 1 && !e.splash) {
      e.splash = 1;
      ctx.sound('splash', e.S, {});
    }
    if (seg === 3 && !e.said) {
      e.said = 1;
      ctx.say('🦦 성게를 찾았어요!', '해달은 앞발로 바닥을 더듬어 성게와 조개를 찾아요. 잘 보면 납작한 돌멩이도 하나 챙겨요!');
    }
    if (seg === 6 && !e.said2 && T > segEnd(e.segs, 6) + 2) {
      e.said2 = 1;
      ctx.say('🪨 배 위에서 돌로 콩콩!', '해달은 등을 대고 누워 배 위에 돌을 올리고, 딱딱한 성게를 돌에 두드려 깨 먹어요. 마음에 드는 돌은 겨드랑이 주머니에 넣어 두고 계속 써요.');
    }
    e.focus.lerp(o.position, 1 - Math.exp(-1.5 * dt));
    if (T > segEnd(e.segs, 7) + 1) {
      drop(o);
      drop(e.urchin);
      drop(e.stone);
      return false;
    }
    return true;
  }

  // ---------- 🐧 젠투펭귄 다이빙 ----------
  function startPenguins(center, viewer) {
    const c = center.clone();
    const floor = ctx.floorY(c.x, c.z);
    const D = THREE.MathUtils.clamp(floor + 2.5, -9, -4);
    const base = viewer ? Math.atan2(viewer.z - c.z, viewer.x - c.x) + Math.PI * 0.75 : rand(0, 6.28);
    const pods = [];
    for (let i = 0; i < 3; i++) {
      const m = ctx.makeCreature('gentoo');
      m.group.rotation.order = 'YXZ';
      m.group.visible = false;
      group.add(solid(m.group, 1.2, 0.5));
      pods.push({ m, delay: i * 1.3 + rand(0, 0.4), a0: base + (i - 1) * 0.5, r: rand(6.5, 8.5), dir: 1, ph: rand(0, 6), prev: new THREE.Vector3(), vel: new THREE.Vector3(), bub: 0, out: 0, wd: rand(0.9, 1.15) });
    }
    return { kind: 'penguinrush', t: 0, focus: new THREE.Vector3(c.x, D, c.z), center: c, D, pods, said: 0, whoosh: 0 };
  }
  function updatePenguins(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const c = e.center;
    let n = 0;
    _hp.set(0, 0, 0);
    for (const p of e.pods) {
      const s = T - p.delay;
      const o = p.m.group;
      if (s < 0 || p.out) continue;
      const W = 0.4 * p.wd; // 한 바퀴 16초쯤 = 초속 3m 안팎
      const ang = p.a0 + W * s;
      const dive = smooth(s, 0, 2.6) * (1 - smooth(s, 15, 19));
      const r = p.r + Math.sin(s * 0.7 + p.ph) * 1.2;
      v.set(c.x + Math.cos(ang) * r, 0.25 - (0.25 - e.D) * dive + Math.sin(s * 1.6 + p.ph) * 0.7 * dive, c.z + Math.sin(ang) * r);
      if (!o.visible) {
        o.visible = true;
        o.position.copy(v);
        p.prev.copy(v);
        ctx.sound('splash', v, {});
        for (let i = 0; i < 25; i++) bubbles.spawn(v.x + rand(-0.6, 0.6), v.y - rand(0, 0.8), v.z + rand(-0.6, 0.6), { vy: rand(0.4, 1.2), s: rand(0.04, 0.12), life: 5, froth: 1.2, top: -0.06 });
      }
      o.position.copy(v);
      p.vel.subVectors(v, p.prev).divideScalar(Math.max(dt, 1e-4));
      p.prev.copy(v);
      orient(o, p.vel.x, p.vel.y, p.vel.z, dt, 6);
      o.rotation.z = Math.sin(t * 2 + p.ph) * 0.15 - 0.25; // 도는 쪽으로 살짝 기울임
      p.m.animate(t * 1.6 + p.ph);
      // 깃털 사이 공기가 거품 줄기로 뒤로 새어 나옴
      p.bub -= dt;
      if (p.bub < 0 && dive > 0.2) {
        p.bub = 0.1;
        o.updateMatrixWorld();
        for (const q of [[0, 0, 0.5], [1.1, -0.35, 1.4], [-1.2, 0.3, 1.7]]) {
          v.set(q[0], q[1], q[2]).applyMatrix4(o.matrixWorld);
          bubbles.spawn(v.x, v.y, v.z, { vy: rand(0.5, 0.9), s: rand(0.025, 0.05), life: 3.5, froth: 0.4, top: -0.06 });
        }
      }
      // 마지막엔 물 밖으로 튀어 오르듯 사라짐
      if (s > 18.5 && o.position.y > -0.1) {
        p.out = 1;
        o.visible = false;
        ctx.sound('splash', o.position, {});
      }
      _hp.add(o.position);
      n++;
    }
    if (n) e.focus.lerp(_hp.divideScalar(n).lerp(v.set(c.x, e.D, c.z), 0.55), 1 - Math.exp(-1.6 * dt)); // 도는 둘레 전체가 화면에 담기게
    if (T > 6 && !e.whoosh) {
      e.whoosh = 1;
      ctx.sound('whoosh', e.focus, {});
    }
    if (T > 7 && !e.said) {
      e.said = 1;
      ctx.say('💨 펭귄 가운데 가장 빠른 수영 선수', '젠투펭귄은 물속에서 시속 30km 넘게 헤엄칠 수 있어요. 날개를 노처럼 저어 물속을 날듯이 다니고, 깃털 사이에 품었던 공기가 거품 줄기가 되어 뒤로 새어 나와요.');
    }
    if (T > 30 || (T > 20 && e.pods.every((p) => p.out))) {
      for (const p of e.pods) drop(p.m.group);
      return false;
    }
    return true;
  }

  // ---------- 🦈 귀상어 떼 ----------
  function startHammers(center, viewer) {
    const c = center.clone();
    const floor = ctx.floorY(c.x, c.z);
    c.y = THREE.MathUtils.clamp(floor + 6.5, -13, -5);
    const away = viewer ? Math.atan2(c.z - viewer.z, c.x - viewer.x) : 0;
    const packs = [];
    for (let i = 0; i < 5; i++) {
      const m = ctx.makeCreature('hammerhead');
      m.group.rotation.order = 'YXZ';
      m.group.visible = false;
      group.add(solid(m.group, 2, 1.2));
      packs.push({ m, i, ph: (i / 5) * Math.PI * 2 + rand(-0.3, 0.3), r: rand(5.5, 8.5), dy: rand(-1.8, 2), prev: new THREE.Vector3(), vel: new THREE.Vector3() });
    }
    return { kind: 'hammerschool', t: 0, focus: c.clone(), center: c, packs, away, said: 0 };
  }
  function updateHammers(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const c = e.center;
    const gather = smooth(T, 0, 10);
    const leave = smooth(T, 38, 50);
    for (const p of e.packs) {
      const o = p.m.group;
      const ang = p.ph - T * 0.085; // 느긋하게 한 바퀴 70초쯤
      const r = THREE.MathUtils.lerp(24, p.r, gather) + Math.sin(T * 0.2 + p.i) * 0.8 + leave * 34;
      const ax = leave > 0 ? ang * (1 - leave) + (e.away + (p.i - 2) * 0.15) * leave : ang;
      v.set(c.x + Math.cos(ax) * r, c.y + p.dy + Math.sin(T * 0.3 + p.i) * 0.5 - leave * 5, c.z + Math.sin(ax) * r);
      if (!o.visible) {
        o.visible = true;
        o.position.copy(v);
        p.prev.copy(v);
      }
      o.position.copy(v);
      p.vel.subVectors(v, p.prev).divideScalar(Math.max(dt, 1e-4));
      p.prev.copy(v);
      orient(o, p.vel.x, p.vel.y, p.vel.z, dt, 2.5);
      p.m.animate(t + p.i * 1.7);
    }
    if (T > 12 && !e.said) {
      e.said = 1;
      ctx.say('🔨 망치 머리의 비밀', '넓적한 머리 양 끝에 눈이 있어서 둘레를 넓게 볼 수 있어요. 머리 아래쪽에는 먹이가 내는 아주 약한 전기를 느끼는 감각 기관이 촘촘해서, 모래 속에 숨은 가오리도 찾아내요.');
    }
    if (T > 54) {
      for (const p of e.packs) drop(p.m.group);
      return false;
    }
    return true;
  }

  // ---------- 🐬 무리 지어 둘레를 도는 친구들 (돌고래·보토·수달 가족·하마 가족) ----------
  // lane: 'mid' 물 가운데(숨 쉴 때 수면 위로 hop), 'surface' 수면에 떠서 가끔 잠수, 'floor' 강바닥을 걷다가 가끔 숨 쉬러 올라감
  const POD = {
    dolphinpod: { id: 'dolphin', scales: [1, 1, 1, 1, 1, 1, 1], R: 8, v: 3.2, lane: 'mid', top: 0.3, hopK: 1.1, sound: 'dolphin', splash: true, end: 36,
      say: ['🐬 왜 물 위로 뛰어오를까요?', '돌고래는 물고기가 아니라 우리처럼 허파로 숨 쉬는 동물이에요. 머리 꼭대기 숨구멍을 물 밖으로 내밀어 숨을 쉬고, 뛰어오르면 물의 저항이 줄어서 힘을 아끼며 빨리 갈 수 있어요.'] },
    botopod: { id: 'boto', scales: [1, 1], R: 7, v: 1.9, lane: 'mid', top: -0.15, hopK: 0.8, sound: 'dolphin', splash: false, end: 40,
      say: ['🩷 왜 분홍색일까요?', '아기 보토는 회색으로 태어나서 자랄수록 분홍빛이 돌아요. 살갗 바로 밑 핏줄이 비쳐 보이고, 다투다 생긴 상처가 아물면서 더 분홍색이 된대요.'] },
    otterfamily: { id: 'riverotter', scales: [1, 0.62, 0.58], R: 5, v: 1.5, lane: 'surface', top: -0.28, hopK: 0.9, sound: null, splash: true, end: 34,
      say: ['🦦 수달은 물속에서 왜 안 추울까요?', '수달 털은 아주 촘촘해서 털 사이에 공기를 품어요. 이 공기층이 담요처럼 몸을 감싸서 차가운 물이 살갗까지 닿지 않아요.'] },
    // 아기는 엄마보다 살짝 앞, 다이버 쪽으로 붙어 조금 위에서 헤엄침 (offs: [뒤처짐, 안쪽, 위])
    humpcalf: { id: 'humpback', scales: [0.75, 0.3], R: 15, v: 1.25, lane: 'mid', top: -1.1, hopK: 0.32, sound: 'whaleSong', talk: [10, 18], splash: false, end: 48,
      offs: [[0, 0, 0], [-0.08, -3, 2]], hopOnly: [1],
      say: ['🍼 아기 고래는 무얼 먹을까요?', '아기 혹등고래는 엄마 젖을 먹어요. 하루에 수백 리터나 마시면서 쑥쑥 자라요. 아기는 숨을 오래 못 참아서 엄마보다 훨씬 자주 물 위로 올라가 숨을 쉬어요.'] },
    leopardsharks: { id: 'leopardshark', scales: [1, 0.9, 1.05, 0.85, 0.95, 0.8], R: 4.5, v: 1.1, lane: 'mid', cy: -5, bob: 0.3, top: -0.55, hopK: 0, sound: null, splash: false, end: 40,
      say: ['🦈 상어인데 무섭지 않아요?', '레오파드상어는 사람을 해치지 않는 순한 상어예요. 이빨이 작아서 모래 속에 숨은 조개, 게, 새우를 찾아 먹어요.'] },
    manateecalf: { id: 'manatee', scales: [1, 0.5], R: 4, v: 0.5, lane: 'mid', top: -0.6, hopK: 0.28, syncHop: true, // 엄마와 아기가 함께 숨 쉬러 올라감
      sound: null, splash: false, end: 44,
      offs: [[0, 0, 0], [-0.06, -1.2, 0.5]],
      say: ['🍼 아기 매너티는 어디서 젖을 먹을까요?', '엄마 매너티의 젖은 앞지느러미 바로 뒤, 겨드랑이에 있어요. 그래서 아기는 엄마 옆구리에 꼭 붙어서 젖을 먹어요.'] },
    // 엄마(한 마리)와 아기 떼. 몇 초마다 아기 떼가 엄마 입으로 모여 쏙 사라졌다가 다시 나옴
    tilapiamouth: { ids: ['tilapiamom', 'tilapiababy'], scales: [1.25, 1.25], R: 1.2, v: 0.32, lane: 'mid', top: -1.5, hopK: 0, sound: null, splash: false, end: 40,
      offs: [[0, 0, 0], [0, 0, 0.05]], huddle: 11, sayAt: 18, bob: 0.08,
      say: ['😮 아기들이 엄마 입속으로 쏙!', '틸라피아 엄마는 알을 입속에 넣어 지키고, 아기가 깨어난 뒤에도 위험하면 아기들을 입속으로 불러들여요. 엄마 입이 아기들의 안전한 집이에요.'] },
    squidparade: { id: 'squid', scales: [1.1, 1], R: 4.5, v: 1.1, lane: 'mid', top: -1.5, hopK: 0, sound: null, splash: false, end: 38,
      say: ['🦑 오징어는 색이 바뀌어요', '오징어 살갗에는 작은 색 주머니가 아주 많아요. 이걸 늘였다 줄였다 해서 눈 깜짝할 사이에 몸 색을 바꾸고, 놀라거나 신나는 기분도 색으로 나타내요.'] },
    hippowalk: { id: 'hippo', scales: [1, 0.92, 0.5], R: 6.5, v: 0.75, lane: 'floor', top: -0.55, hopK: 0.45, sound: null, splash: false, end: 46,
      say: ['🫧 하마가 숨 쉬러 올라가요', '하마는 몇 분마다 바닥을 박차고 올라가 콧구멍만 물 밖으로 내밀고 숨을 쉬어요. 잠든 채로도 저절로 올라갔다 내려온대요.'] }
  };
  const _box = new THREE.Box3();
  const _mouth = new THREE.Vector3();
  function startPod(kind, center, viewer) {
    const cfg = POD[kind];
    const c = center.clone();
    const floor = ctx.floorY(c.x, c.z);
    c.y = cfg.cy !== undefined ? Math.max(cfg.cy, floor + 1.5) : THREE.MathUtils.clamp(floor + 3.5, -9, -2.4);
    const a0 = viewer ? Math.atan2(viewer.z - c.z, viewer.x - c.x) + Math.PI * 0.75 : 0;
    const pod = [];
    cfg.scales.forEach((k, i) => {
      const m = ctx.makeCreature(cfg.ids?.[i] ?? cfg.id);
      m.group.rotation.order = 'YXZ';
      m.group.scale.multiplyScalar(k);
      // 발바닥(모델 맨 아래)이 바닥에 닿게 얼마나 띄울지
      _box.setFromObject(m.group);
      const lift = Number.isFinite(_box.min.y) ? m.group.position.y - _box.min.y : 0.5;
      m.group.visible = false;
      group.add(solid(m.group, Math.max(0.5, 1.2 * k), 0.8));
      // 줄지어 따라오되 바깥·안쪽으로 조금씩 벌어짐 (아기는 엄마 바로 옆)
      const baby = k < 0.7;
      const off = cfg.offs?.[i];
      const lag = off ? off[0] : i * (cfg.lane === 'mid' ? 0.11 : 0.16) + rand(-0.03, 0.03);
      const dr = off ? off[1] : baby ? rand(-0.8, 0.8) : rand(-1.6, 1.6);
      const dy = off ? off[2] : rand(-0.8, 0.8);
      pod.push({ m, i, k, lift, lag, dr, dy, hops: !cfg.hopOnly || cfg.hopOnly.includes(i), ph: rand(0, 6.28), up: false, prev: new THREE.Vector3(), vel: new THREE.Vector3() });
    });
    return { kind, cfg, t: 0, focus: c.clone(), center: c, pod, ang: a0, said: 0, talk: 1 };
  }
  function updatePod(e, dt, t) {
    const cfg = e.cfg;
    e.t += dt;
    const T = e.t;
    const c = e.center;
    const come = smooth(T, 0, 7);
    const leave = smooth(T, cfg.end - 10, cfg.end - 2);
    const R = THREE.MathUtils.lerp(cfg.lane === 'floor' || cfg.R < 5 ? 14 : 26, cfg.R, come) + leave * (cfg.lane === 'floor' ? 18 : 30);
    e.ang += (dt * cfg.v) / R;
    let n = 0;
    _hp.set(0, 0, 0);
    for (const p of e.pod) {
      const o = p.m.group;
      const a = e.ang - p.lag;
      const r = R + p.dr;
      const x = c.x + Math.cos(a) * r;
      const z = c.z + Math.sin(a) * r;
      // 몇 초마다 한 마리씩: 돌고래는 뛰어오르고, 수달은 잠수하고, 하마는 숨 쉬러 올라감
      const hop = cfg.hopK && p.hops ? smooth(Math.sin(T * cfg.hopK + (cfg.syncHop ? 0 : p.ph + p.i * 0.9)), cfg.lane === 'mid' ? 0 : 0.55, 1) * (1 - leave) : 0;
      const ground = ctx.floorY(x, z);
      let y;
      if (cfg.lane === 'mid') y = THREE.MathUtils.lerp(c.y + p.dy + Math.sin(T * 0.7 + p.i) * (cfg.bob ?? 0.4), cfg.top, hop) - leave * 3;
      else if (cfg.lane === 'surface') y = THREE.MathUtils.lerp(cfg.top + Math.sin(T * 2 + p.i) * 0.03, Math.max(ground + 0.8, -2.6), hop);
      else y = THREE.MathUtils.lerp(ground + p.lift + Math.abs(Math.sin(T * 2.2 + p.i)) * 0.12, cfg.top - 0.6 * p.k, hop);
      v.set(x, y, z);
      // 틸라피아: 아기 떼가 엄마 입 앞으로 모여 작아지며 쏙 들어갔다가 다시 퍼져 나옴
      if (cfg.huddle && p.i > 0) {
        const ph = (T % cfg.huddle) / cfg.huddle;
        const h = smooth(ph, 0.6, 0.7) * (1 - smooth(ph, 0.86, 0.96)) * (1 - leave) * smooth(T, 5, 6);
        const mom = e.pod[0];
        _mouth.copy(mom.vel);
        if (_mouth.lengthSq() > 1e-6) _mouth.normalize().multiplyScalar(0.32 * mom.k);
        _mouth.add(mom.m.group.position);
        v.lerp(_mouth, h);
        p.base ??= o.scale.clone();
        o.scale.copy(p.base).multiplyScalar(Math.max(0.001, 1 - h));
      }
      if (!o.visible) {
        o.visible = true;
        o.position.copy(v);
        p.prev.copy(v);
      }
      o.position.copy(v);
      p.vel.subVectors(v, p.prev).divideScalar(Math.max(dt, 1e-4));
      p.prev.copy(v);
      // 하마는 고개를 크게 숙였다 들지 않게 위아래 기울기를 줄임
      orient(o, p.vel.x, cfg.lane === 'floor' ? p.vel.y * 0.25 : p.vel.y, p.vel.z, dt, 3, cfg.lane === 'mid' && cfg.top < 0 ? 0.7 : 1.2);
      p.m.animate(t * (cfg.lane === 'floor' ? 1 : 1.4) + p.i * 1.3);
      const up = o.position.y > (cfg.lane === 'mid' ? Math.min(0, cfg.top - 0.25) : -0.5); // 숨 쉬러 올라오면 수면에 거품
      if (up !== p.up) {
        p.up = up;
        bubbles.spawn(o.position.x, -0.1, o.position.z, { vy: rand(0.3, 0.6), s: rand(0.03, 0.06), life: 2, froth: 0.6, top: -0.06 });
        if (cfg.splash && come > 0.9 && (cfg.lane === 'mid' ? !up : up)) ctx.sound('splash', o.position, {});
      }
      _hp.add(o.position);
      n++;
    }
    if (n) {
      _hp.divideScalar(n);
      v.set(e.center.x, _hp.y, e.center.z);
      e.focus.lerp(_hp.lerp(v, 0.3), 1 - Math.exp(-1.8 * dt));
    }
    if (cfg.sound) {
      e.talk -= dt;
      if (e.talk < 0) {
        e.talk = cfg.talk ? rand(...cfg.talk) : rand(1.5, 3.5);
        ctx.sound(cfg.sound, e.focus, {});
      }
    }
    if (T > (cfg.sayAt ?? 11) && !e.said) {
      e.said = 1;
      ctx.say(...cfg.say);
    }
    if (T > cfg.end) {
      for (const p of e.pod) drop(p.m.group);
      return false;
    }
    return true;
  }

  return {
    get current() {
      return ev;
    },
    start(kind, center, viewer) {
      if (ev) return ev;
      const starts = {
        lava: () => startLava(center),
        baitball: () => startBait(center, viewer, ctx.siteId),
        bubblenet: () => startNet(center, viewer),
        cleaning: () => (station ? startClean(viewer) : null),
        mantacyclone: () => startCyclone(center, viewer),
        spawning: () => startSpawning(center),
        hatchlings: () => startHatch(center, viewer),
        jellybloom: () => startJelly(center, viewer),
        haenyeo: () => startHaenyeo(center, viewer),
        otterlunch: () => startOtter(center, viewer),
        penguinrush: () => startPenguins(center, viewer),
        hammerschool: () => startHammers(center, viewer),
        dolphinpod: () => startPod('dolphinpod', center, viewer),
        botopod: () => startPod('botopod', center, viewer),
        otterfamily: () => startPod('otterfamily', center, viewer),
        hippowalk: () => startPod('hippowalk', center, viewer),
        squidparade: () => startPod('squidparade', center, viewer),
        humpcalf: () => startPod('humpcalf', center, viewer),
        leopardsharks: () => startPod('leopardsharks', center, viewer),
        manateecalf: () => startPod('manateecalf', center, viewer),
        tilapiamouth: () => startPod('tilapiamouth', center, viewer)
      };
      ev = starts[kind]?.() || null;
      return ev;
    },
    update(dt, t, px) {
      bubbles.points.material.uniforms.uPx.value = px;
      murk.points.material.uniforms.uPx.value = px;
      spawnPts.points.material.uniforms.uPx.value = px;
      bubbles.update(dt, t, 0.18);
      murk.update(dt, t, 0.1);
      spawnPts.update(dt, t, 0.06);
      if (ev?.kind !== 'cleaning') updateStation(dt, t, null);
      if (!ev) return null;
      const updates = { lava: updateLava, baitball: updateBait, bubblenet: updateNet, cleaning: updateClean, mantacyclone: updateCyclone, spawning: updateSpawning, hatchlings: updateHatch, jellybloom: updateJelly, haenyeo: updateHaenyeo, otterlunch: updateOtter, penguinrush: updatePenguins, hammerschool: updateHammers, dolphinpod: updatePod, botopod: updatePod, otterfamily: updatePod, hippowalk: updatePod, squidparade: updatePod, humpcalf: updatePod, leopardsharks: updatePod, manateecalf: updatePod, tilapiamouth: updatePod };
      releaseLift();
      const going = updates[ev.kind](ev, dt, t);
      keepAboveFloor(dt);
      if (!going) {
        const done = ev;
        ev = null;
        return { ended: done };
      }
      return null;
    },
    station,
    dispose() {
      crust.dispose();
      lump.dispose();
    }
  };
}
