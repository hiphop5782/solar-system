import { TV_BROWSER } from './tv-remote.js?v=376';
import * as THREE from 'three';
import { LITE as TV_LITE, liteNoise, LITE_NOISE_GLSL } from './tv-lite.js?v=376';
import { mergeRigidGroup, batchStaticMeshes } from './perf-governor.js?v=376';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
// 서울 가로등·차량 경로(3.5MB)는 도시에 들어갈 때만 받음 (첫 화면 로딩 단축, 클로드)
let seoulTrafficDataP = null;
const loadSeoulTrafficData = () => (seoulTrafficDataP ||= import('./data/seoul-traffic.js?v=376'));
import { createSeoulBackdrop } from './seoul-terrain.js?v=376';
import { applyLandmarkOverlay, pruneLandmarkOverlays, withOverlayCode } from './landmark-overlays.js?v=376';
import { createLandmarkHighlight } from './landmark-highlight.js?v=376';
import { createLandmarkLodManager } from './landmark-lod.js?v=376';
import { buildGangnamStreetShowcase, clearGangnamHeroPocket } from './gangnam-street.js?v=376';
import { buildHanBridgeSupports } from './seoul-bridge-dedupe.js?v=376';
import { retoneCityGround } from './seoul-ground-tone.js?v=376';
import { addRoadDetail } from './seoul-road-detail.js?v=376';
import { planFlight, FLIGHT_MAX_DIST } from './spot-flight.js?v=376';
import { fadeTo } from './city-spot-fade.js?v=376';
import { withSeoulRoads, withHanBridges } from './seoul-roads.js?v=376';
import { SEOUL_CHUNK_RECTS } from './data/seoul-chunk-rects.js?v=376';
import { addChunkInfill } from './seoul-infill.js?v=376';
import { tidyStreets } from './road-tidy.js?v=376';
import { settleBuildings } from './city-blocks.js?v=376';
import { generateDioramaTrafficData } from './city-traffic-extra.js?v=376';
import { getBotanicalMaterials, getBotanicalTreeTemplates, upgradeGlbTrees } from './tree-upgrade.js?v=376';
import { createCityWeatherSystem } from './city-weather.js?v=376';
import {
  WAVE_REAL_SIZE_M,
  WAVE_CITY_FAST_SPOTS,
  WAVE_OVERSEAS_IDS,
  WAVE_OCEAN_IDS,
  WAVE_WHEEL_IDS,
  WAVE_TIGHT_CABLE_IDS,
  WAVE_STYLE_MAP,
  WAVE_CAMERA_PRESETS
} from './data/wave-cities.js?v=376';

const METERS_PER_UNIT = 1;
const PLAZA_CLEAR_RADIUS = 130;

const LANDMARK_REAL_SIZE_M = {
  'seoul-tower': 1360,
  'tokyo-tower': 2120,
  'jp-tokyo-asakusa': 2800,
  'jp-tokyo-shibuya': 2120,
  'jp-yokohama-minato': 2500,
  'jp-kyoto-kiyomizu': 2400,
  'jp-osaka-castle': 2500,
  'jp-hiroshima-peace': 2500,
  'jp-sapporo-odori': 2200,
  'jp-tokyo-shinjuku': 2500,
  'jp-himeji-castle': 2400,
  'jp-nara-todaiji': 2500,
  'paris-eiffel': 2120,
  'ny-liberty': 2120,
  'giza-pyramid': 2120,
  'rome-colosseum': 2120,
  'agra-tajmahal': 2120,
  'sydney-opera': 2120,
  'london-bigben': 2120,
  'rio-christ': 2120,
  'dubai-burj': 2600,
  'sg-marina-bay': 2700,
  'hk-victoria-harbour': 3000,
  'tw-taipei-101': 2600,
  'es-sagrada-familia': 2300,
  'us-golden-gate': 3600,
  'kr-busan-haeundae': 3400,
  'kr-incheon-songdo': 2120,
  'kr-suwon-hwaseong': 2120,
  'kr-gyeongju-historic': 2120,
  'kr-gyeongju-bulguksa': 1717,
  'kr-andong-hahoe': 2130,
  'kr-hapcheon-haeinsa': 1735,
  'kr-buyeo-gungnamji': 2867,
  'kr-jeju-seongsan': 2120,
  'kr-daejeon-expo': 2120,
  'kr-jeonju-hanok': 2120,
  'kr-daegu-83tower': 2120,
  'kr-gangneung-gyeongpo': 2120,
  'kr-gwangju-acc': 2120,
  'kr-ulsan-taehwagang': 2120,
  'kr-sejong-lake': 2788,
  'kr-pohang-yeongildae': 2120,
  'kr-busan-nampodong': 3251,
  'kr-yeosu-expo': 3227,
  'kr-chuncheon-lake': 2946,
  'kr-andong-wolyeong': 2410,
  ...WAVE_REAL_SIZE_M
};

const SEOUL_STREAM_CHUNKS = [
  // Core Downtown & Namsan (cx, cz in Blender (x, -y) coords, loadR in meters)
  { id: 'namsan-west-baekbeom', cx: -1260, cz: 0, loadR: 2900 },
  { id: 'namsan-seoul-station', cx: -1260, cz: 0, loadR: 2900 },
  { id: 'namsan-east-jangchung', cx: 750, cz: 0, loadR: 2900 },
  { id: 'city-sungnyemun-seosomun', cx: -1260, cz: -980, loadR: 2900 },
  { id: 'city-seoul-cityhall', cx: -1260, cz: -1580, loadR: 2900 },
  { id: 'city-gwanghwamun', cx: -1260, cz: -2400, loadR: 2900 },
  { id: 'city-anguk-bukchon', cx: -420, cz: -2760, loadR: 2900 },
  { id: 'city-chungmuro-myeongdong', cx: 110, cz: -1330, loadR: 2900 },
  { id: 'city-euljiro-jongno', cx: 110, cz: -2290, loadR: 2900 },
  { id: 'city-dongdaemun', cx: 1560, cz: -1580, loadR: 2900 },
  // Phase 1 Expansion: Yongsan · Han River · Yeouido
  { id: 'city-yongsan-war-memorial', cx: -1260, cz: 1390, loadR: 2900 },
  { id: 'city-itaewon-haebangchon', cx: 110, cz: 1390, loadR: 2900 },
  { id: 'city-museum-ichon', cx: -1040, cz: 3050, loadR: 3000 },
  { id: 'city-hannam-banpo-north', cx: 330, cz: 3050, loadR: 3000 },
  { id: 'city-hyochang-mapo', cx: -2740, cz: 1390, loadR: 2900 },
  { id: 'city-yongsan-nodeul-hangang', cx: -2740, cz: 3050, loadR: 3000 },
  { id: 'city-yeouido-63-mapo', cx: -4325, cz: 2850, loadR: 3100 },
  { id: 'city-yeouido-west-assembly', cx: -5975, cz: 2850, loadR: 3100 },
  // Phase 2 Expansion: Gyeongbokgung·Cheongwadae·Hongdae·Seongsu·Banpo·Gangnam·COEX·Jamsil Lotte Tower
  { id: 'city-gyeongbokgung-bukchon', cx: -1040, cz: -3520, loadR: 3100 },
  { id: 'city-sinchon-mapo', cx: -2990, cz: -560, loadR: 3300 },
  { id: 'city-hongdae-yeonnam', cx: -5200, cz: -560, loadR: 3300 },
  { id: 'city-wangsimni-oksu', cx: 1560, cz: 710, loadR: 3100 },
  { id: 'city-seongsu-forest', cx: 3730, cz: 710, loadR: 3500 },
  { id: 'city-banpo-sevit', cx: 1000, cz: 5100, loadR: 3300 },
  { id: 'city-sinsa-apgujeong', cx: 2730, cz: 3050, loadR: 3600 },
  { id: 'city-gangnam-yeoksam', cx: 3400, cz: 5100, loadR: 3400 },
  { id: 'city-coex-samsung', cx: 6100, cz: 3750, loadR: 4000 },
  { id: 'city-jamsil-lotte', cx: 9550, cz: 3650, loadR: 4300 },
  // Phase 3 Completion: Changdeokgung·Hyehwa·SangamDMC·Seonyudo·Yeongdeungpo·SeochoArts·Gwangjin
  { id: 'city-changdeokgung-hyehwa', cx: 1030, cz: -3300, loadR: 3200 },
  { id: 'city-sangam-dmc', cx: -7900, cz: -450, loadR: 4200 },
  { id: 'city-mapo-hapjeong-west', cx: -7900, cz: 2850, loadR: 3700 },
  { id: 'city-yeongdeungpo-guro', cx: -5240, cz: 4900, loadR: 3500 },
  { id: 'city-seocho-arts', cx: 2200, cz: 7200, loadR: 4200 },
  { id: 'city-gwangjin-walkerhill', cx: 7100, cz: 100, loadR: 3800 },
  // Sprint 1 Outer Expansion (Claude + Gemini): Gangseo·Magok·Gimpo, Songpa·Olympic·Gangdong, Eunpyeong·Hanok·Bukhansan
  { id: 'city-gangseo-magok', cx: -11850, cz: -200, loadR: 4500 },
  { id: 'city-gangseo-gimpo', cx: -15900, cz: -200, loadR: 4500 },
  { id: 'city-songpa-olympic', cx: 13650, cz: 3650, loadR: 4200 },
  { id: 'city-gangdong-cheonho', cx: 12400, cz: -400, loadR: 4600 },
  { id: 'city-eunpyeong-west', cx: -7900, cz: -4600, loadR: 4000 },
  { id: 'city-eunpyeong-hanok', cx: -4110, cz: -4200, loadR: 4200 },
  { id: 'city-eunpyeong-bukhansan', cx: -4360, cz: -8700, loadR: 4200 },
  // Sprint 2 Full Outer Seoul Coverage: SW (Mokdong·Gocheok·Guro·Gasan·Dongjak·Gwanak) + NE (Seongbuk·Cheongnyangni·Jungnang·Mia·Nowon)
  { id: 'city-mokdong-gocheok', cx: -11385, cz: 5012, loadR: 4600 },
  { id: 'city-guro-gasan', cx: -8245, cz: 6740, loadR: 4500 },
  { id: 'city-dongjak-boramae', cx: -5218, cz: 7315, loadR: 4000 },
  { id: 'city-dongjak-sadang', cx: -1878, cz: 6410, loadR: 4200 },
  { id: 'city-gwanak-snu', cx: -3560, cz: 10500, loadR: 4600 },
  { id: 'city-seongbuk-jeongneung', cx: 190, cz: -6380, loadR: 4200 },
  { id: 'city-cheongnyangni-koreauniv', cx: 4550, cz: -3670, loadR: 4300 },
  { id: 'city-jungnang-sangbong', cx: 7870, cz: -3870, loadR: 4000 },
  { id: 'city-mia-suyu', cx: 3850, cz: -8200, loadR: 4200 },
  { id: 'city-nowon-taereung', cx: 7170, cz: -8900, loadR: 4600 },
  // Sprint 3 Final Seoul Closure: Bukhansan·Dobong·Suraksan (North) + Gaepo·Yangjae·Suseo·Munjeong (SE)
  { id: 'city-gangnam-gaepo-yangjae', cx: 6565, cz: 7822, loadR: 4200 },
  { id: 'city-songpa-suseo-munjeong', cx: 11350, cz: 7722, loadR: 4600 },
  { id: 'city-bukhansan-dobong', cx: 190, cz: -11100, loadR: 4600 },
  { id: 'city-dobong-sanggye', cx: 3830, cz: -12515, loadR: 4200 },
  { id: 'city-nowon-suraksan', cx: 7380, cz: -13325, loadR: 4200 }
];

const LANDMARK_EXTRA_CHUNKS = {
  'kr-busan-haeundae': ['kr-busan-gwangalli', 'kr-busan-dalmaji']
};

const CITY_FAST_SPOTS = {
  'seoul-tower': [
    { id: 'summit', label: '🗼 남산 정상', ox: 255, oy: 365, oz: 310, dx: 0, dy: 285, dz: 135, tx: 0, ty: 335, tz: 0 }, // 탑 꼭대기까지 보이게 (클로드)
    { id: 'cable-low', label: '🚡 하부승강장', ox: -245, oy: 130, oz: -480, dx: -275, dy: 105, dz: -510, tx: -362, ty: 45, tz: -608 },
    { id: 'baekbeom', label: '🏛️ 백범·도서관', ox: -690, oy: 170, oz: -100, dx: -720, dy: 145, dz: -130, tx: -845, ty: 70, tz: -225 },
    { id: 'seoul-st', label: '🚉 서울역·7017', ox: -1270, oy: 115, oz: -390, dx: -1300, dy: 90, dz: -425, tx: -1490, ty: 15, tz: -545 },
    { id: 'sungnyemun', label: '🏯 남대문(숭례문)', ox: -1196, oy: 34, oz: -898, tx: -1134, ty: 12, tz: -968 },
    { id: 'cityhall', label: '🏛️ 시청역·서울광장', ox: -903, oy: 78, oz: -1548, dx: -903, dy: 70, dz: -1556, tx: -876, ty: 20, tz: -1692 },
    { id: 'yi-sunsin', label: '⚔️ 이순신 장군 동상', ox: -996, oy: 15, oz: -2145, tx: -983, ty: 13, tz: -2181.5 },
    { id: 'sejong', label: '👑 세종대왕·광화문광장', ox: -997, oy: 10, oz: -2368, tx: -986.5, ty: 7.5, tz: -2396 },
    { id: 'gwanghwamun', label: '🏯 광화문·월대', ox: -956, oy: 52, oz: -2565, tx: -1006, ty: 3, tz: -2720 },
    { id: 'dongnimmun', label: '🇰🇷 독립문·서대문형무소', ox: -2485, oy: 40, oz: -2310, tx: -2545, ty: 19, tz: -2380 },
    { id: 'chungmuro', label: '🏮 충무로·한옥마을', ox: 645, oy: 85, oz: -790, tx: 530, ty: 24, tz: -910 },
    { id: 'myeongdong', label: '⛪ 명동성당', ox: -142, oy: 72, oz: -1425, tx: -80, ty: 46, tz: -1347 },
    { id: 'ddp', label: '🛸 DDP·동대문패션', ox: 1735, oy: 65, oz: -1615, tx: 1915, ty: 4, tz: -1745 },
    { id: 'dongdaemun', label: '🏯 동대문(흥인지문)', ox: 2005, oy: 48, oz: -2135, tx: 1895, ty: -2, tz: -2215 },
    { id: 'war-memorial', label: '🎖️ 용산·전쟁기념관', ox: -790, oy: 122, oz: 1405, tx: -1013, ty: -4, tz: 1730 },
    { id: 'museum-kr', label: '🏛️ 국립중앙박물관', ox: -663, oy: 78, oz: 2740, tx: -663, ty: 14, tz: 3029 },
    { id: 'nodeul', label: '🌉 한강·노들섬', ox: -2320, oy: 65, oz: 3320, tx: -2630, ty: -4, tz: 3720 },
    { id: 'yeouido-63', label: '🏙️ 여의도·63빌딩', ox: -3860, oy: 135, oz: 3160, tx: -4237, ty: 52, tz: 3490 },
    { id: 'yeouido-parc1', label: '🏬 여의도·더현대·파크원', ox: -4800, oy: 205, oz: 2340, tx: -5350, ty: 88, tz: 2770 },
    { id: 'assembly', label: '🏛️ 국회의사당·서강대교', ox: -6200, oy: 80, oz: 1860, tx: -6523, ty: 10, tz: 2155 },
    { id: 'gyeongbokgung', label: '🏯 경복궁·경회루', ox: -845, oy: 75, oz: -2920, tx: -1025, ty: 10, tz: -3070 },
    { id: 'cheongwadae', label: '🏛️ 청와대·북촌', ox: -1010, oy: 120, oz: -3780, tx: -1185, ty: 45, tz: -3944 },
    { id: 'hongdae', label: '🎸 홍대·연남·경의선숲', ox: -5440, oy: 150, oz: -500, tx: -5625, ty: 6, tz: -705 },
    { id: 'seongsu', label: '🌲 성수·서울숲', ox: 3920, oy: 130, oz: 540, tx: 4180, ty: 40, tz: 780 },
    { id: 'ttukseom-jabeolle', label: '🚢 뚝섬 자벌레·한강유람선', ox: 6560, oy: 75, oz: 2680, tx: 6810, ty: -14, tz: 2320 },
    { id: 'banpo-sevit', label: '🌈 반포 세빛섬·무지개분수', ox: 420, oy: 55, oz: 4340, tx: 650, ty: -12, tz: 4110 },
    { id: 'gangnam', label: '🏙️ 강남역·테헤란로', ox: 3120, oy: 225, oz: 5736, tx: 3475, ty: 30, tz: 5919 },
    { id: 'gangnam-street', label: '🏎️ 강남역 스트리트 · 유리역사', streetLevel: true, ox: 3489, oy: 4.0, oz: 5908, tx: 3504, ty: 5.2, tz: 5892 },
    { id: 'coex', label: '🌐 삼성·COEX·잠실운동장', ox: 5960, oy: 170, oz: 4120, tx: 6290, ty: 55, tz: 4405 },
    { id: 'lotte-tower', label: '🗼 잠실 롯데월드타워(555m)', ox: 9320, oy: 340, oz: 5250, tx: 10085, ty: 215, tz: 4305 },
    { id: 'changdeok', label: '🏯 창덕궁·종묘·낙산', ox: 80, oy: 85, oz: -2920, tx: 245, ty: 15, tz: -3140 },
    { id: 'sangam-dmc', label: '⚽ 상암 월드컵·DMC', ox: -7680, oy: 145, oz: -1620, tx: -8030, ty: 25, tz: -1907 },
    { id: 'times-square', label: '🛍️ 영등포 타임스퀘어', ox: -7250, oy: 115, oz: 3520, tx: -7515, ty: 25, tz: 3793 },
    { id: 'seocho-arts', label: '🎭 서초 예술의전당', ox: 1830, oy: 190, oz: 7850, tx: 2115, ty: 30, tz: 8053 },
    { id: 'gwangjin-konkuk', label: '🎡 건대·어린이대공원', ox: 7036, oy: 196, oz: 957, tx: 7270, ty: 35, tz: 1210 },
    { id: 'magok-botanic', label: '🌿 마곡 서울식물원', ox: -13240, oy: 125, oz: -1680, tx: -13525, ty: 2, tz: -1973 },
    { id: 'gimpo-airport', label: '✈️ 김포공항·방화대교', ox: -16350, oy: 145, oz: -420, tx: -16720, ty: 22, tz: -820 },
    { id: 'olympic-park', label: '🏅 올림픽공원·KSPO돔', ox: 12010, oy: 95, oz: 3790, tx: 12265, ty: 2, tz: 3560 },
    { id: 'gangdong-cheonho', label: '🌉 천호·올림픽대교', ox: 9420, oy: 120, oz: 2320, tx: 9981, ty: 20, tz: 1645 },
    { id: 'bridge-worldcup', label: '🌉 월드컵·성산대교', ox: -9380, oy: 115, oz: -220, tx: -8980, ty: 15, tz: -660 },
    { id: 'bridge-sogang', label: '🌉 서강·한강철교', ox: -5920, oy: 95, oz: 1750, tx: -5450, ty: 12, tz: 1280 },
    { id: 'eunpyeong-hanok', label: '🏯 은평한옥마을·진관사', ox: -4640, oy: 118, oz: -9800, tx: -4407, ty: 38, tz: -10033 },
    { id: 'gocheok-dome', label: '⚾ 고척스카이돔·목동', ox: -10340, oy: 95, oz: 6220, tx: -10690, ty: 15, tz: 5897 },
    { id: 'sindorim-dcube', label: '🏢 신도림·구로디지털', ox: -8210, oy: 120, oz: 5060, tx: -8555, ty: 35, tz: 4717 },
    { id: 'boramae-park', label: '🌳 동작 보라매공원', ox: -5820, oy: 90, oz: 6760, tx: -6154, ty: 5, tz: 6431 },
    { id: 'hyeonchungwon', label: '🕯️ 국립서울현충원', ox: -980, oy: 85, oz: 5980, tx: -1291, ty: 10, tz: 5663 },
    { id: 'snu-campus', label: '🎓 서울대·관악캠퍼스', ox: -3220, oy: 135, oz: 9740, tx: -3460, ty: 45, tz: 9520 },
    { id: 'gwanaksan-peak', label: '⛰️ 관악산 연주대', ox: -2010, oy: 598, oz: 11915, tx: -2140, ty: 547, tz: 11790 },
    { id: 'cheongnyangni', label: '🏙️ 청량리역·SKY-L65', ox: 4790, oy: 195, oz: -2940, tx: 5169, ty: 85, tz: -3276 },
    { id: 'korea-univ', label: '🏛️ 안암 고려대·경희대', ox: 3610, oy: 115, oz: -3950, tx: 3898, ty: 35, tz: -4267 },
    { id: 'jungnang-sangbong', label: '🌆 중랑 상봉·용마산', ox: 8220, oy: 130, oz: -4680, tx: 8558, ty: 45, tz: -5035 },
    { id: 'dream-forest', label: '🦌 북서울꿈의숲·미아', ox: 4180, oy: 155, oz: -7430, tx: 4520, ty: 72, tz: -7760 },
    { id: 'nowon-taereung', label: '🏞️ 노원·태릉', ox: 6090, oy: 125, oz: -11220, tx: 6449, ty: 28, tz: -11581 },
    { id: 'gaepo-yangjae', label: '🌳 개포·양재', ox: 5963, oy: 150, oz: 7938, tx: 6203, ty: 35, tz: 7700 },
    { id: 'suseo-munjeong', label: '🚄 수서 SRT·문정', ox: 9640, oy: 110, oz: 7420, tx: 9988, ty: 12, tz: 7088 },
    { id: 'bukhansan-baegun', label: '⛰️ 북한산·산성 성문', ox: -507, oy: 948, oz: -11258, tx: -1080, ty: 640, tz: -11880 },
    { id: 'seoul-arena', label: '🏟️ 도봉·창동 서울아레나', ox: 3910, oy: 105, oz: -11010, tx: 4249, ty: 32, tz: -11358 },
    { id: 'suraksan-peak', label: '🏔️ 노원·수락산', ox: 8735, oy: 979, oz: -14989, tx: 8250, ty: 540, tz: -16250 }
  ],
  'kr-busan-haeundae': [
    { id: 'centum-cinema', label: '🎬 센텀시티·영화의전당', ox: -2500, oy: 190, oz: -1000, tx: -3163, ty: 60, tz: -1356,
      glow: { pick: [[-3163, -1356]] } },
    { id: 'gwangan-bridge', label: '🌉 광안대교·광안리·센텀', ox: -2290, oy: 118, oz: 2010, tx: -2985, ty: 72, tz: 1755,
      glow: { paths: [{ p: [[-3448, 2331], [-2572, 1221]], w: 30, cap: 170 }] } },
    { id: 'marine-city', label: '🏙️ 마린시티·동백섬', ox: -220, oy: 215, oz: 480, tx: -680, ty: 95, tz: -170,
      glow: { pick: [[-680, -170], [-560, -240]] } },
    { id: 'dongbaek-nurimaru', label: '🏛️ 동백섬·누리마루 APEC', ox: 640, oy: 125, oz: 960, tx: 361, ty: 38, tz: 678,
      glow: { pick: [[361, 678]] } },
    { id: 'haeundae-beach', label: '🏖️ 해운대 해수욕장·백사장', ox: 1450, oy: 205, oz: 160, tx: 1080, ty: 35, tz: -390,
      glow: { paths: [{ p: [[620, -220], [1080, -390], [1600, -480]], w: 22, cap: 22 }] } },
    { id: 'haeundae-lct', label: '🏙️ 해운대·LCT(411m)·달맞이', ox: 1980, oy: 310, oz: -260, tx: 2680, ty: 155, tz: -765,
      glow: { pick: [[2680, -765], [2540, -700]] } }
  ],
  'kr-incheon-songdo': [
    { id: 'songdo-center', label: '🏙️ 포스코타워(305m)·송도 스카이라인', ox: 60, oy: 215, oz: 420, tx: -409, ty: 125, tz: -82,
      glow: { pick: [[-409, -82]] } },
    { id: 'songdo-canal', label: '🛸 센트럴파크 수로·트라이보울·보트하우스', ox: 275, oy: 170, oz: 461, tx: -90, ty: 14, tz: 165,
      glow: { paths: [{ p: [[-450, 200], [-220, 161], [102, 161]], w: 18, cap: 22 }] } }
  ],
  'kr-suwon-hwaseong': [
    { id: 'hwaseong-main', label: '🏰 화성행궁·팔달산 성곽길', ox: 220, oy: 85, oz: 240, tx: -6, ty: 14, tz: -1 },
    { id: 'hwaseong-janganmun', label: '🏯 장안문(북문)·성곽길', ox: -230, oy: 95, oz: -180, tx: -6, ty: 20, tz: -411 },
    { id: 'hwaseong-hwahongmun', label: '🌊 화홍문·방화수류정 수문', ox: 590, oy: 95, oz: -190, tx: 345, ty: 18, tz: -411 }
  ],
  'kr-gyeongju-historic': [
    { id: 'cheomseongdae', label: '⛩️ 첨성대·월성·계림', ox: 175, oy: 68, oz: 210, tx: -18, ty: 19, tz: 5 },
    { id: 'daereungwon', label: '⛰️ 대릉원 신라 왕릉 고분군', ox: -395, oy: 98, oz: 115, tx: -223, ty: 24, tz: -146 },
    { id: 'woljeonggyo', label: '🌉 경주 월정교·남천 누각', ox: 150, oy: 82, oz: 690, tx: -135, ty: 19, tz: 472 }
  ],
  'kr-gyeongju-bulguksa': [
    { id: 'bulguksa-main', label: '🏯 불국사 경내(청운교·다보탑·석가탑·극락전)', ox: 34, oy: 50, oz: 82, tx: -9, ty: 21, tz: -12 },
    { id: 'bulguksa-iljumun', label: '🌲 일주문·천왕문·반야연지', ox: 56, oy: 37, oz: 346, tx: 25, ty: 6, tz: 252 }
  ],
  'kr-andong-hahoe': [
    { id: 'hahoe-village', label: '🏘️ 하회마을·삼신당·양반고택', ox: -215, oy: 118, oz: 210, tx: -10, ty: 14, tz: -15 },
    { id: 'hahoe-buyongdae', label: '⛰️ 부용대·만송정 솔숲·나룻배', ox: -145, oy: 82, oz: -520, tx: -85, ty: 14, tz: -165 }
  ],
  'kr-hapcheon-haeinsa': [
    { id: 'haeinsa-main', label: '🏯 해인사 대적광전·장경판전(팔만대장경)', ox: -58, oy: 134, oz: 48, tx: 16, ty: 100, tz: -24 },
    { id: 'haeinsa-gates', label: '🪨 일주문·봉황문·해탈문·종각', ox: -185, oy: 108, oz: 155, tx: -75, ty: 88, tz: 52 }
  ],
  'kr-buyeo-gungnamji': [
    { id: 'buyeo-jeongnimsa', label: '🪨 정림사지 오층석탑 (국보 9호)', ox: 138, oy: 42, oz: 224, tx: 190, ty: 19, tz: 160 },
    { id: 'buyeo-gungnamji', label: '🪷 궁남지·포룡정 연못 정원', ox: 26, oy: 48, oz: 1335, tx: 90, ty: 10, tz: 1240 },
    { id: 'buyeo-nakhwaam', label: '⛰️ 낙화암·백화정·백마강 돛배', ox: -190, oy: 98, oz: -1350, tx: 75, ty: 38, tz: -1220 }
  ],
  'kr-jeju-seongsan': [
    { id: 'seongsan-crater', label: '🌋 성산일출봉 분화구·전망대·해안 절벽', ox: -540, oy: 210, oz: 460, tx: 0, ty: 65, tz: 0 },
    { id: 'seongsan-village', label: '🏘️ 성산포 해안 마을·성산항', ox: -780, oy: 145, oz: -420, tx: -480, ty: 32, tz: -420 }
  ],
  'kr-daejeon-expo': [
    { id: 'hanbit-expo', label: '🚀 엑스포다리·한빛탑', ox: 140, oy: 95, oz: 640, tx: 6, ty: 30, tz: 215 },
    { id: 'daejeon-expo-tower', label: '🏙️ 신세계 엑스포타워(193m)', ox: -190, oy: 150, oz: 400, tx: -455, ty: 88, tz: 40 },
    { id: 'daejeon-hanbat', label: '🌳 한밭수목원', ox: -90, oy: 120, oz: 455, tx: -262, ty: 6, tz: 690 }
  ],
  'kr-jeonju-hanok': [
    { id: 'jeonju-hanok', label: '🏮 전주 한옥마을·경기전·태조로', ox: 180, oy: 105, oz: 240, tx: -135, ty: 15, tz: -9 },
    { id: 'pungnammun', label: '🏯 풍남문(보물) 성곽', ox: -320, oy: 85, oz: 220, tx: -529, ty: 12, tz: -38 }
  ],
  'kr-daegu-83tower': [
    { id: 'daegu-83', label: '🗼 83타워(202m)·이월드·두류공원', ox: 260, oy: 195, oz: 310, tx: 0, ty: 95, tz: 0 }
  ],
  'kr-gangneung-gyeongpo': [
    { id: 'gyeongpo-lake', label: '🏖️ 경포호·동해바다', ox: -160, oy: 135, oz: 420, tx: 220, ty: 12, tz: 0 },
    { id: 'gyeongpodae', label: '🏯 경포대 누각(관동팔경)', ox: -220, oy: 75, oz: 480, tx: -415, ty: 12, tz: 286 },
    { id: 'gyeongpo-beach', label: '🌊 경포해변·송림 해안선', ox: 790, oy: 152, oz: -236, tx: 494, ty: 12, tz: 10 }
  ],
  'kr-gwangju-acc': [
    { id: 'gwangju-acc', label: '🎭 국립아시아문화전당·5·18 민주광장', ox: 260, oy: 125, oz: 310, tx: -30, ty: 12, tz: 0 }
  ],
  'kr-ulsan-taehwagang': [
    { id: 'taehwagang', label: '🎋 십리대숲·은하수다리', ox: -280, oy: 115, oz: 320, tx: -45, ty: 12, tz: -15 },
    { id: 'ulsan-bamboo', label: '🌿 태화강 국가정원 대숲 파노라마', ox: -620, oy: 140, oz: -160, tx: -280, ty: 12, tz: -180 },
    { id: 'taehwaru', label: '🏯 태화루·스카이워크', ox: 374, oy: 67, oz: -659, tx: 460, ty: 16, tz: -770 }
  ],
  'kr-sejong-lake': [
    { id: 'sejong-ieung', label: '⭕ 이응다리(금강보행교)·금강 수변', ox: 180, oy: 280, oz: 1380, tx: 777, ty: 22, tz: 920 },
    { id: 'sejong-stage', label: '🏞️ 세종호수공원·수상무대', ox: -160, oy: 175, oz: -180, tx: -418, ty: 16, tz: -637 }
  ],
  'kr-pohang-yeongildae': [
    { id: 'pohang-pavilion', label: '🏯 영일대 해상누각·영일만 해변', ox: -360, oy: 95, oz: 280, tx: -42, ty: 10, tz: -122 },
    { id: 'pohang-spacewalk', label: '🎡 환호공원 스페이스워크', ox: 380, oy: 135, oz: -220, tx: 625, ty: 38, tz: -513 }
  ],
  'kr-busan-nampodong': [
    { id: 'yeongdo-bridge', label: '🌉 영도대교·자갈치', ox: -980, oy: 120, oz: 1520, tx: -693, ty: 16, tz: 1256 },
    { id: 'busan-tower', label: '🗼 용두산 부산타워', ox: -1390, oy: 230, oz: 780, tx: -1116, ty: 115, tz: 525 },
    { id: 'busan-ktx', label: '🚄 부산역(KTX)·북항', ox: -110, oy: 135, oz: -790, tx: -400, ty: 24, tz: -1101 },
    { id: 'busan-opera', label: '🎭 북항 오페라하우스·워터프론트', ox: 360, oy: 135, oz: -110, tx: 83, ty: 23, tz: -428 },
    { id: 'bukhang-bridge', label: '🌉 부산항대교·다이아몬드 주탑', ox: 900, oy: 150, oz: -30, tx: 1857, ty: 70, tz: 35 }
  ],
  'kr-yeosu-expo': [
    { id: 'yeosu-dolsan', label: '🐢 이순신광장·돌산대교', ox: -1000, oy: 130, oz: 150, tx: -1192, ty: 10, tz: 434 },
    { id: 'yeosu-cablecar', label: '🚡 해상케이블카·거북선대교', ox: -580, oy: 165, oz: 1280, tx: -95, ty: 38, tz: 840 },
    { id: 'yeosu-bigo', label: '⭕ 여수 빅오·오동도', ox: 420, oy: 150, oz: -980, tx: 43, ty: 25, tz: -600 },
    { id: 'yeosu-skytower', label: '🏭 여수 엑스포 스카이타워·바다', ox: -280, oy: 145, oz: -1140, tx: -95, ty: 45, tz: -810 }
  ],
  'kr-chuncheon-lake': [
    { id: 'soyang-skywalk', label: '🌊 소양강 스카이워크·처녀상', ox: 640, oy: 115, oz: -780, tx: 325, ty: 18, tz: -429 },
    { id: 'soyang-river', label: '🌅 소양2교·봉의산 호반 전망', ox: 260, oy: 155, oz: 280, tx: 100, ty: 22, tz: -140 },
    { id: 'chuncheon-bridge', label: '⭕ 춘천대교·의암호 원형아치', ox: -510, oy: 135, oz: -180, tx: -910, ty: 32, tz: 248 }
  ],
  'kr-andong-wolyeong': [
    { id: 'wolyeonggyo', label: '🏮 월영교·월영정', ox: -320, oy: 95, oz: 420, tx: -59, ty: 14, tz: 98 },
    { id: 'andong-dam', label: '🏞️ 안동댐·민속촌', ox: 140, oy: 160, oz: 120, tx: 640, ty: 26, tz: -320 }
  ],
  'paris-eiffel': [
    { id: 'eiffel-main', label: '🗼 에펠탑·샹드마르스·트로카데로', ox: 290, oy: 225, oz: 335, tx: 0, ty: 148, tz: 0,
      glow: { pick: [[0, 0]], paths: [{ p: [[-260, -260], [0, 0], [320, 320]], w: 16, cap: 26 }] } },
    { id: 'paris-arc', label: '🏛️ 에투알 개선문·샹젤리제', ox: 220, oy: 135, oz: -1480, tx: 37, ty: 26, tz: -1714,
      glow: { pick: [[37, -1714]] } },
    { id: 'paris-invalides', label: '✨ 앵발리드 황금 돔·그랑팔레', ox: 1580, oy: 175, oz: 480, tx: 1311, ty: 45, tz: 200,
      glow: { pick: [[1311, 200], [1318, -857]] } },
    { id: 'paris-louvre', label: '🔺 루브르 유리 피라미드·콩코르드', ox: 3120, oy: 145, oz: -45, tx: 2860, ty: 20, tz: -289,
      glow: { pick: [[2860, -289], [1955, -802]] } },
    { id: 'paris-seine-bridges', label: '🌇 센강 교량·파리 광역 스카이라인', ox: 360, oy: 240, oz: -440, tx: 600, ty: 45, tz: -400 }
  ],
  'london-bigben': [
    { id: 'bigben-westminster', label: '🕰️ 빅벤·웨스트민스터 궁전·다리', ox: -195, oy: 135, oz: 220, tx: 0, ty: 45, tz: 0,
      glow: { pick: [[0, 0], [-65, 25]] } },
    { id: 'london-eye', label: '🎡 런던아이 대관람차(135m)', ox: 90, oy: 155, oz: -95, tx: 354, ty: 68, tz: -289,
      glow: { pick: [[354, -289]] } },
    { id: 'london-shard', label: '💎 더 샤드(309.6m)·세인트폴 대성당', ox: 2940, oy: 245, oz: -115, tx: 2641, ty: 150, tz: -423,
      glow: { pick: [[2641, -423], [1815, -1458]] } },
    { id: 'london-towerbridge', label: '🌉 타워 브리지(65m)·런던탑', ox: 3720, oy: 150, oz: -245, tx: 3410, ty: 32, tz: -534,
      glow: { pick: [[3410, -534], [3375, -824]] } },
    { id: 'london-buckingham', label: '👑 버킹엄 궁전·로열 파크', ox: -940, oy: 130, oz: 180, tx: -1199, ty: 16, tz: -78,
      glow: { pick: [[-1199, -78]] } },
    { id: 'southbank-skyline', label: '🌆 사우스뱅크·런던 광역 야경뷰', ox: 560, oy: 235, oz: -540, tx: 900, ty: 55, tz: -350 }
  ],
  'tokyo-tower': [
    { id: 'tokyo-tower-main', label: '🗼 도쿄 타워(333m)·시바공원', ox: 240, oy: 210, oz: 280, tx: 0, ty: 135, tz: 0,
      glow: { pick: [[0, 0]] } },
    { id: 'zojoji-minato', label: '⛩️ 조조지 산게다쓰몬(1622)·미나토', ox: 475, oy: 78, oz: 235, tx: 315, ty: 20, tz: 145,
      glow: { pick: [[315, 145], [385, 175]], paths: [{ p: [[315, 145], [385, 175]], w: 12, cap: 24 }] } }
  ],
  'jp-tokyo-asakusa': [
    { id: 'asakusa-skytree', label: '🗼 도쿄 스카이트리(634m)', ox: 140, oy: 310, oz: 520, tx: 651, ty: 240, tz: 216,
      glow: { pick: [[651, 216]] } },
    // glow: 가미나리몬·호조몬 외곽선 + 나카미세도리 빛 띠 / 본당·오층탑 외곽선 (클로드)
    { id: 'asakusa-kaminarimon', label: '🏮 센소지 가미나리몬·나카미세도리', ox: -660, oy: 42, oz: 175, tx: -640, ty: 10, tz: 60,
      glow: { pick: [[-643, 97], [-620, -215]], paths: [{ p: [[-643, 92], [-621, -207]], w: 9, cap: 30 }] } },
    { id: 'asakusa-hondo', label: '⛩️ 센소지 본당·오층탑(53.3m)', ox: -475, oy: 72, oz: -115, tx: -640, ty: 24, tz: -255,
      glow: { pick: [[-620, -274], [-676, -236], [-620, -215]] } },
    // 목표를 실제 아즈마바시 동쪽 끝·아사히 맥주 타워/플람 도르 쪽으로 (예전엔 동쪽 430m 주택가를 비춤). glow: 다리 빛 띠 + 아사히 건물 두 채 외곽선 (클로드)
    { id: 'asakusa-sumida', label: '🍺 스미다강·아즈마바시·아사히 홀', ox: -480, oy: 70, oz: 120, tx: -280, ty: 30, tz: 225,
      glow: { pick: [[-274, 221], [-225, 246]], paths: [{ p: [[-475, 146], [-360, 216]], w: 24, cap: 22 }] } }
  ],
  'jp-tokyo-shibuya': [
    { id: 'shibuya-scramble', label: '🚦 시부야 스크램블 교차로', ox: 30, oy: 44, oz: 56, tx: -11, ty: 14, tz: -8,
      glow: { paths: [{ p: [[-23, -14], [9, 14]], w: 5, cap: 14 }, { p: [[11, -13], [-19, 14]], w: 4, cap: 14 }] } },
    { id: 'shibuya-hachiko', label: '🐕 충견 하치코 동상', streetLevel: true, ox: 8.5, oy: 13.2, oz: 57, tx: -2, ty: 11.6, tz: 51.6 },
    { id: 'shibuya-109', label: '🛍️ SHIBUYA 109', streetLevel: true, ox: -80, oy: 25, oz: -7, tx: -141, ty: 32, tz: -7 },
    { id: 'shibuya-sky', label: '🏙️ 시부야 스카이(229.7m)', ox: -40, oy: 300, oz: 260, tx: 139, ty: 200, tz: 120 },
    { id: 'shibuya-miyashita', label: '🌿 미야시타 파크', ox: 190, oy: 105, oz: -70, tx: 110, ty: 22, tz: -230 }
  ],
  'jp-yokohama-minato': [
    { id: 'yokohama-landmark', label: '🏙️ 요코하마 랜드마크타워(296.3m)', ox: -120, oy: 215, oz: 280, tx: -551, ty: 120, tz: -9,
      glow: { pick: [[-551, -9]] } },
    { id: 'yokohama-cosmo', label: '🎡 코스모클록 21·인터컨티넨탈', ox: 225, oy: 98, oz: 155, tx: -40, ty: 58, tz: -185,
      glow: { pick: [[-40, -185], [-67, -70]] } },
    { id: 'yokohama-akarenga', label: '🧱 1911 아카렌가 붉은벽돌창고', ox: 190, oy: 85, oz: 425, tx: 520, ty: 16, tz: 245,
      glow: { pick: [[466, 214], [528, 262]] } }
  ],
  'jp-kyoto-kiyomizu': [
    { id: 'kyoto-kiyomizu-stage', label: '🏯 기요미즈데라 본당 무대(1633)', ox: 512, oy: 98, oz: 330, tx: 590, ty: 88, tz: 228 },
    { id: 'kyoto-niomon', label: '⛩️ 인왕문·삼중탑', ox: 392, oy: 90, oz: 122, tx: 456, ty: 84, tz: 170 },
    { id: 'kyoto-sannenzaka', label: '🪜 산넨자카 돌계단', ox: 223.4, oy: 48.7, oz: 33.6, tx: 207.5, ty: 48.6, tz: 60 },
    { id: 'kyoto-yasaka', label: '🗼 야사카탑(호칸지 오층탑)', ox: -22, oy: 50, oz: -150, tx: 66, ty: 52, tz: -194 },
    { id: 'kyoto-yasaka-shrine', label: '🏮 야사카 신사', ox: -148, oy: 40, oz: -742, tx: -50, ty: 20, tz: -758 },
    { id: 'kyoto-sanmon', label: '🚪 지온인 산몬(24m)', ox: 224, oy: 52, oz: -862, tx: 300, ty: 40, tz: -888 }
  ],
  'jp-osaka-castle': [
    { id: 'osaka-tenshukaku', label: '🏯 오사카성 천수각(54.8m)', ox: -86, oy: 72, oz: 104, tx: 0, ty: 56, tz: -4 },
    { id: 'osaka-otemon', label: '🚪 오테몬(大手門)', ox: -318, oy: 50, oz: 284, tx: -244, ty: 28, tz: 236 },
    { id: 'osaka-sakuramon', label: '🪨 사쿠라몬·타코이시 거석', ox: -48, oy: 50, oz: 272, tx: -10, ty: 34, tz: 220 },
    { id: 'osaka-gokuraku', label: '🌉 고쿠라쿠바시(극락교)', ox: 126, oy: 34, oz: -258, tx: 48, ty: 28, tz: -140 },
    { id: 'osaka-hokoku', label: '⛩️ 호코쿠 신사', ox: 116, oy: 48, oz: 280, tx: 80, ty: 27, tz: 328 },
    { id: 'osaka-hall', label: '🎤 오사카성 홀', ox: 258, oy: 62, oz: -372, tx: 378, ty: 10, tz: -262 }
  ],
  'jp-hiroshima-peace': [
    { id: 'hiroshima-genbaku', label: '🕊️ 원폭돔(1915)·모토야스강', ox: -135, oy: 54, oz: -35, tx: -11, ty: 16, tz: -115,
      glow: { pick: [[-11, -115]] } },
    { id: 'hiroshima-peace-axis', label: '🏛️ 단게 겐조 평화축선(1955)', ox: -195, oy: 66, oz: 425, tx: -48, ty: 18, tz: -20,
      glow: { pick: [[-98, 182], [-87, 144], [-140, 295]], paths: [{ p: [[-140, 295], [-87, 144], [-11, -115]], w: 14, cap: 24 }] } },
    { id: 'hiroshima-castle', label: '🏯 히로시마성(구로시타미)·삼각주', ox: 430, oy: 62, oz: -833, tx: 498, ty: 24, tz: -911,
      glow: { pick: [[498, -911]] } }
  ],
  'jp-sapporo-odori': [
    { id: 'sapporo-akarenga', label: '🧱 1888 구 홋카이도청 아카렌가', ox: -242, oy: 58, oz: -115, tx: -242, ty: 18, tz: -274,
      glow: { pick: [[-242, -274]] } },
    { id: 'sapporo-clock-tower', label: '🕰️ 1878 삿포로 시계탑·격자 도심', ox: 160, oy: 38, oz: -35, tx: 211, ty: 14, tz: -117,
      glow: { pick: [[211, -117]] } },
    { id: 'sapporo-tv-odori', label: '🗼 1957 삿포로 TV탑·오도리공원', ox: 165, oy: 84, oz: 95, tx: 440, ty: 52, tz: 41,
      glow: { pick: [[440, 41]], paths: [{ p: [[0, 41], [440, 41]], w: 18, cap: 22 }] } }
  ],
  'sydney-opera': [
    { id: 'opera-house', label: '🎭 오페라하우스·베넬롱포인트', ox: 250, oy: 115, oz: -240, tx: 0, ty: 32, tz: 0,
      glow: { pick: [[0, 0]] } },
    { id: 'harbour-bridge', label: '🌉 시드니 하버브리지 강철 아치', ox: -95, oy: 175, oz: -165, tx: -415, ty: 65, tz: -495,
      glow: { paths: [{ p: [[-560, -640], [-415, -495], [-260, -340]], w: 22, cap: 26 }] } }
  ],
  'ny-liberty': [
    { id: 'liberty-statue', label: '🗽 자유의 여신상·포트 우드', ox: 145, oy: 92, oz: 165, tx: 0, ty: 44, tz: 0,
      glow: { pick: [[0, 0]] } },
    { id: 'liberty-harbor', label: '⛵ 뉴욕항·엘리스섬 해상 조망', ox: 170, oy: 110, oz: -260, tx: 420, ty: 12, tz: -1170 },
    { id: 'manhattan-skyline', label: '🌆 로어 맨해튼·원 월드 트레이드 센터', ox: 1750, oy: 150, oz: -650, tx: 2700, ty: 150, tz: -2350,
      glow: { pick: [[2700, -2350], [2580, -2200]] } }
  ],
  'rome-colosseum': [
    { id: 'colosseum-arena', label: '🏛️ 콜로세움', ox: 230, oy: 125, oz: 220, tx: 0, ty: 24, tz: 0 },
    { id: 'roman-forum', label: '🏺 로마 포럼·콘스탄티누스 개선문', ox: -360, oy: 120, oz: -195, tx: -175, ty: 24, tz: -85 }
  ],
  'agra-tajmahal': [
    { id: 'tajmahal-dome', label: '🕌 타지마할·차르바그 정원', ox: 165, oy: 115, oz: 290, tx: 0, ty: 35, tz: 0 }
  ],
  'giza-pyramid': [
    { id: 'giza-khufu', label: '🔺 쿠푸 대피라미드', ox: 255, oy: 190, oz: 290, tx: 0, ty: 78, tz: 0 },
    { id: 'giza-sphinx', label: '🦁 대스핑크스', ox: 535, oy: 105, oz: 635, tx: 324, ty: 32, tz: 440 },
    { id: 'giza-khafre', label: '🔺 카프레 피라미드·3대 피라미드 전경', ox: 430, oy: 270, oz: 740, tx: -270, ty: 75, tz: 340 },
    { id: 'giza-menkaure', label: '🔺 멘카우레 피라미드', ox: -410, oy: 145, oz: 960, tx: -619, ty: 47, tz: 746 }
  ],
  'rio-christ': [
    { id: 'christ-summit', label: '✝️ 구세주 예수상·코르코바두', ox: 72, oy: 734, oz: -46, tx: 4, ty: 711, tz: 2 },
    { id: 'rio-sugarloaf', label: '🚡 슈거로프산·케이블카', ox: 4560, oy: 340, oz: 520, tx: 5260, ty: 225, tz: -200 },
    { id: 'rio-maracana', label: '🏟️ 마라카낭 경기장', ox: -1790, oy: 235, oz: -4175, tx: -2030, ty: 10, tz: -4440 }
  ],
  'dubai-burj': [
    { id: 'burj-khalifa', label: '🇦🇪 부르즈 칼리파(828m)·분수 호수', ox: 730, oy: 475, oz: 940, tx: 0, ty: 385, tz: 0, glow: { pick: [[0, 0]] } }
  ],
  'sg-marina-bay': [
    { id: 'marina-bay-sands', label: '🇸🇬 마리나 베이 샌즈·베이 전경', ox: -380, oy: 220, oz: 320, tx: 0, ty: 135, tz: 45, glow: { pick: [[0, 45]] } },
    { id: 'sg-artscience', label: '🪷 아트사이언스 뮤지엄 연꽃 지붕', ox: -390, oy: 110, oz: -40, tx: -167, ty: 25, tz: -278, glow: { pick: [[-167, -278]] } },
    { id: 'sg-gardens', label: '🌳 가든스 바이 더 베이 슈퍼트리', ox: 590, oy: 120, oz: 460, tx: 367, ty: 38, tz: 245, glow: { pick: [[367, 245]] } }
  ],
  'hk-victoria-harbour': [
    { id: 'hk-ifc', label: '🏙️ 투 IFC(415.8m)·센트럴 부두', ox: -220, oy: 290, oz: 60, tx: -590, ty: 210, tz: 312, glow: { pick: [[-590, 312]] } },
    { id: 'hk-boc', label: '🔺 중국은행 타워(367.4m)·애드미럴티', ox: -40, oy: 260, oz: 580, tx: -257, ty: 190, tz: 968, glow: { pick: [[-257, 968]] } },
    { id: 'hk-tst-waterfront', label: '🕰️ 침사추이 1915 시계탑·스타페리', ox: 380, oy: 115, oz: -320, tx: 567, ty: 35, tz: -623, glow: { pick: [[567, -623]] } },
    { id: 'hk-victoria-view', label: '🌃 빅토리아 하버 심포니 오브 라이츠', ox: 640, oy: 240, oz: -520, tx: 180, ty: 95, tz: 180 }
  ],
  'tw-taipei-101': [
    { id: 'taipei-101-main', label: '🇹🇼 타이베이 101(508.2m)·신이 지구', ox: 310, oy: 280, oz: 380, tx: 0, ty: 210, tz: 0, glow: { pick: [[0, 0]] } }
  ],
  'es-sagrada-familia': [
    { id: 'sagrada-spires', label: '⛪ 사그라다 파밀리아(172.5m)', ox: 195, oy: 135, oz: 225, tx: 0, ty: 75, tz: 0, glow: { pick: [[0, 0]] } }
  ],
  'us-golden-gate': [
    { id: 'golden-gate-span', label: '🌉 금문교 현수교 중앙 경간', ox: 560, oy: 185, oz: 340, tx: 0, ty: 110, tz: 0,
      glow: { pick: [[125, 580], [-125, -580]], paths: [{ p: [[125, 580], [-125, -580]], w: 28, cap: 34 }] } },
    { id: 'golden-gate-south', label: '🗼 남쪽 주탑(227.4m)·포트포인트', ox: 380, oy: 175, oz: 760, tx: 125, ty: 135, tz: 580, glow: { pick: [[125, 580]] } },
    { id: 'marin-headlands', label: '⛰️ 마린 헤드랜드·태평양 해협', ox: -680, oy: 260, oz: 260, tx: -125, ty: 95, tz: -420, glow: { pick: [[-125, -580]] } }
  ],
  'jp-tokyo-shinjuku': [
    { id: 'shinjuku-tmg', label: '🏛️ 도쿄도청사(243.4m)·니시신주쿠', ox: -150, oy: 185, oz: 230, tx: -389, ty: 125, tz: 0, glow: { pick: [[-389, 0]] } },
    { id: 'shinjuku-cocoon', label: '🥚 모드학원 코쿤타워(204m)', ox: 320, oy: 170, oz: -40, tx: 90, ty: 110, tz: -223, glow: { pick: [[90, -223]] } },
    { id: 'shinjuku-parktower', label: '🏙️ 신주쿠 파크 타워(235m)', ox: -220, oy: 195, oz: 670, tx: -470, ty: 120, tz: 445, glow: { pick: [[-470, 445]] } }
  ],
  'jp-himeji-castle': [
    { id: 'himeji-tenshu', label: '🏯 히메지성 대천수·소천수', ox: 145, oy: 95, oz: 175, tx: 0, ty: 45, tz: 0, glow: { pick: [[0, 0]] } },
    { id: 'himeji-otemon', label: '⛩️ 오테몬(大手門)·해자 성벽길', ox: -290, oy: 75, oz: 195, tx: -120, ty: 20, tz: 30,
      glow: { pick: [[-120, 30]], paths: [{ p: [[-120, 30], [0, 0]], w: 14, cap: 24 }] } }
  ],
  'jp-nara-todaiji': [
    { id: 'nara-daibutsuden', label: '🏯 도다이지 대불전(57m 목조건축)', ox: 135, oy: 85, oz: 165, tx: 0, ty: 38, tz: 0, glow: { pick: [[0, 0]] } },
    { id: 'nara-nandaimon', label: '⛩️ 도다이지 난다이몬(1199)', ox: 155, oy: 65, oz: 475, tx: 0, ty: 25, tz: 340,
      glow: { pick: [[0, 340]], paths: [{ p: [[0, 340], [0, 0]], w: 16, cap: 24 }] } },
    { id: 'nara-kofukuji', label: '🛕 고후쿠지 오층탑(50.1m)', ox: -760, oy: 85, oz: 980, tx: -980, ty: 35, tz: 820, glow: { pick: [[-980, 820]] } },
    { id: 'nara-park', label: '🦌 나라 공원·와카쿠사야마 능선', ox: -480, oy: 185, oz: -360, tx: -120, ty: 35, tz: 140 }
  ],
  ...WAVE_CITY_FAST_SPOTS
};

const OVERSEAS_DIORAMA_IDS = new Set([
  'paris-eiffel',
  'london-bigben',
  'tokyo-tower',
  'sydney-opera',
  'ny-liberty',
  'rome-colosseum',
  'agra-tajmahal',
  'giza-pyramid',
  'rio-christ',
  'dubai-burj',
  'sg-marina-bay',
  'hk-victoria-harbour',
  'tw-taipei-101',
  'es-sagrada-familia',
  'us-golden-gate',
  ...WAVE_OVERSEAS_IDS
]);

function createFacadeTexture(lit = false) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = lit ? '#1e293b' : '#cbd5e1';
  ctx.fillRect(0, 0, 512, 512);

  const cols = 8;
  const rows = 16;
  const cellW = 512 / cols;
  const cellH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    // Concrete/spandrel floor band
    ctx.fillStyle = lit ? '#0f172a' : '#94a3b8';
    ctx.fillRect(0, r * cellH, 512, 5);
    for (let col = 0; col < cols; col++) {
      const x = col * cellW + 7;
      const y = r * cellH + 7;
      const w = cellW - 14;
      const h = cellH - 12;
      const warm = lit && ((r * 7 + col * 13) % 5 !== 0);
      ctx.fillStyle = warm ? '#fde68a' : lit ? '#0b1324' : '#475569';
      ctx.fillRect(x, y, w, h);
      // Window mullion & subtle reflection highlight
      ctx.fillStyle = lit ? '#334155' : '#cbd5e1';
      ctx.fillRect(x + w * 0.48, y, 2, h);
      if (!lit) {
        ctx.fillStyle = 'rgba(186, 230, 253, 0.28)';
        ctx.fillRect(x + 2, y + 2, w * 0.42, h * 0.45);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  return tex;
}

export function createCityDioramaController({ scene, camera, controls, ambientLight, renderer }) {
  let root = null;
  let skyMesh = null;
  let sunLight = null;
  let fillLight = null;
  let hemiLight = null;
  let nightSpot = null;
  let seoulMonumentLight1 = null;
  let seoulMonumentLight2 = null;
  let seoulGateLightSouth = null;
  let seoulGateLightEast = null;
  let groundMesh = null;
  let horizonLandMat = null;
  let horizonOceanMat = null;
  let horizonBasicMat = null;
  let horizonCurrentDesert = false;
  let waterMesh = null;
  let landmarkGroup = null;
  let landmarkLod = null;
  let buildingsGroup = null;
  let roadsGroup = null;
  let propsGroup = null;
  let parksGroup = null;
  let buildingColliders = [];
  let active = false;
  let currentTimeMode = 'day';
  let nightBlend = 0;
  let nightBlendStart = 0;
  let nightBlendTarget = 0;
  let nightBlendElapsed = 0;
  let nightBlendDuration = 0;
  let nightBlendWallClock = false;
  let nightBlendLastMs = 0;
  let osmNightTexOn = false;
  const _tmpColA = new THREE.Color();
  const _tmpColB = new THREE.Color();
  const _tmpColC = new THREE.Color();
  const _tmpVecA = new THREE.Vector3();
  let activeSpotId = null;
  let droneSpeedScale = 1;
  let animTime = 0;
  let lastMoveSyncTime = -10;
  let glbLoadRatio = 0;
  let fpActive = false;
  let fpTargetId = 'walk';
  let fpWalkHeld = false;
  const fpWalkPos = new THREE.Vector3();
  let fpFeetY = 0;
  let fpSavedOrbit = null;
  let fpPrevAnchorPos = null;
  let fpPrevAnchorYaw = null;
  let fpAnchorBlendPos = null;
  let fpAnchorBlendT = 1;
  const FP_LOOK_DIST = 0.08;
  const fpTmpVecA = new THREE.Vector3();
  const fpTmpVecB = new THREE.Vector3();
  const fpTmpVecC = new THREE.Vector3();
  const fpTmpBox = new THREE.Box3();
  const fpAssetMetaCache = new WeakMap();
  let londonWheel = null;
  let cosmoWheel = null;
  let torchFlame = null;
  let towerBeacon = null;
  let polarIcebreaker = null;
  let polarIcebreakerBase = null;
  let cappadociaBalloons = [];
  let cappadociaBurnerMats = [];
  let cableCars = [];
  let cableWaypoints = null;
  const cableSideOffset = new THREE.Vector3();
  let seoulTraffic = null;
  let extraTraffics = [];
  let seoulRefModel = null;
  let gangnamStreetShowcase = null;
  let seoulBackdrop = null;
  let seoulStreamSeq = 0;
  let seoulInFlight = 0;
  let lastStreamCheckTime = -10;
  let seoulPrefetchTarget = null;
  const seoulStreamMap = new Map();
  const nightWindowMapCache = new Map();
  const buildingPbrMapCache = new Map();
  const glbSharedTexCache = new Map();
  let mountainTreeAssets = null;
  let spotHighlight = null;
  let landmarkHighlight = null; // 명소 외형 외곽선 강조 (클로드, landmark-highlight.js)
  let uyuniMirrorMesh = null;
  let uyuniMirrorMat = null;
  let uyuniMirrorRT = null;
  let uyuniMirrorCam = null;
  let uyuniMirrorY = 0.45;
  const uyuniMirrorMatrix = new THREE.Matrix4();
  const uyuniClipPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)];
  const _uyuniSizeVec = new THREE.Vector2();
  let cityEnvTex = null;
  let cityEnvNightTex = null;
  const _hlProj = new THREE.Vector3();
  const envShaderUniforms = {
    uCityTime: { value: 0 },
    uCityNight: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.36, 0.85, 0.30).normalize() },
    uDioramaCenter: { value: new THREE.Vector2(0, 0) },
    uDioramaHalf: { value: new THREE.Vector2(1200, 1200) },
    uDioramaEdgeY: { value: -0.35 },
    uCircularMask: { value: 0.0 },
    uHorizonHillAmp: { value: 185.0 },
    uHorizonInnerR: { value: 920.0 },
    uIsOceanHorizon: { value: 0.0 },
    uIsDesert: { value: 0.0 },
    uIsUyuni: { value: 0.0 },
    uIsAntarctica: { value: 0.0 },
    uIsCappadocia: { value: 0.0 },
    uDioramaSquare: { value: 0.0 },
    uTerrainMin: { value: new THREE.Vector2(-1e5, -1e5) },
    uTerrainMax: { value: new THREE.Vector2(1e5, 1e5) },
    uHasTerrainClip: { value: 0.0 },
    uCityCloud: { value: 0.0 },
    uCityRain: { value: 0.0 },
    uCitySnow: { value: 0.0 },
    uCityFog: { value: 0.0 },
    uCityLightning: { value: 0.0 },
    uWxIsDesert: { value: 0.0 }
  };
  let currentCityLandmark = null;
  const cityWeather = createCityWeatherSystem({
    scene,
    envUniforms: envShaderUniforms,
    onVisualChange: () => {
      if (active) applyNightBlendNow(nightBlend);
    }
  });

  const _CITY_NOISE_GLSL = /* glsl */ `
    uniform float uDioramaSquare;
    uniform float uIsOceanHorizon;
    uniform vec2 uTerrainMin;
    uniform vec2 uTerrainMax;
    uniform float uHasTerrainClip;
    bool _outsideTerrainClip(vec2 xz, float inset) {
      if (uHasTerrainClip < 0.5) return false;
      return xz.x < uTerrainMin.x + inset || xz.x > uTerrainMax.x - inset || xz.y < uTerrainMin.y + inset || xz.y > uTerrainMax.y - inset;
    }
    float _cHash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    ${TV_LITE ? `
    ${LITE_NOISE_GLSL}
    float _cNoise2(vec2 p) { return liteNoise2(p); }
    float _cFbm2(vec2 p) { return liteFbm2(p); }
    ` : `
    float _cNoise2(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(_cHash2(i), _cHash2(i + vec2(1.0, 0.0)), u.x),
        mix(_cHash2(i + vec2(0.0, 1.0)), _cHash2(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }
    float _cFbm2(vec2 p) {
      return _cNoise2(p) * 0.55 + _cNoise2(p * 2.13 + 7.3) * 0.30 + _cNoise2(p * 4.41 + 19.7) * 0.15;
    }
    `}
    float _dioramaRad(vec2 xz, vec2 ctr, vec2 halfExt) {
      vec2 rel = (xz - ctr) / max(halfExt, vec2(1.0));
      float _ar = max(halfExt.x, halfExt.y) / max(1.0, min(halfExt.x, halfExt.y));
      float _l2 = length(rel);
      float _l4 = pow(pow(abs(rel.x), 4.0) + pow(abs(rel.y), 4.0) + 1e-6, 0.25);
      float _sqScale = mix(0.0, 0.015, uIsOceanHorizon);
      float _base = mix(_l2, _l4, max(smoothstep(1.25, 1.85, _ar), uDioramaSquare)) * (1.0 - _sqScale * uDioramaSquare);
      float _nAmp = mix(0.10, 0.055, uIsOceanHorizon);
      float w = (_cFbm2(xz * 0.0014 + 3.7) - 0.5) * _nAmp + (_cNoise2(xz * 0.0038) - 0.5) * 0.02;
      return _base + w;
    }
    vec2 _cWaterGrad(vec2 wpN, float tN) {
      // 비주기적 다중 옥타브 FBM 유한차분 → 해안선·원거리 해수면의 사선 줄무늬(moiré) 완전 제거
      vec2 p1 = vec2(wpN.x * 0.14 + wpN.y * 0.09, wpN.y * 0.14 - wpN.x * 0.09) + vec2(tN * 0.34, -tN * 0.21);
      vec2 p2 = vec2(wpN.x * 0.43 - wpN.y * 0.28, wpN.y * 0.41 + wpN.x * 0.27) + vec2(-tN * 0.52, tN * 0.39);
      ${TV_LITE ? 'return -(liteGrad2(p1) * 0.65 + liteGrad2(p2) * 0.56) * 0.093;' : `
      float eps = 0.06;
      float w0 = _cFbm2(p1) * 0.65 + _cNoise2(p2) * 0.35;
      float wx = _cFbm2(p1 + vec2(eps, 0.0)) * 0.65 + _cNoise2(p2 + vec2(eps * 1.6, 0.0)) * 0.35;
      float wz = _cFbm2(p1 + vec2(0.0, eps)) * 0.65 + _cNoise2(p2 + vec2(0.0, eps * 1.6)) * 0.35;
      return vec2((w0 - wx) * 1.55, (w0 - wz) * 1.55);`}
    }
  `;

  function _attachWorldPosVertex(shader, swayMode = false, passNormal = false, edgeTaper = false) {
    if (TV_LITE) shader.uniforms.uLiteNoise = liteNoise;
    shader.uniforms.uCityTime = envShaderUniforms.uCityTime;
    shader.uniforms.uCityNight = envShaderUniforms.uCityNight;
    shader.uniforms.uSunDir = envShaderUniforms.uSunDir;
    shader.uniforms.uDioramaCenter = envShaderUniforms.uDioramaCenter;
    shader.uniforms.uDioramaHalf = envShaderUniforms.uDioramaHalf;
    shader.uniforms.uDioramaEdgeY = envShaderUniforms.uDioramaEdgeY;
    shader.uniforms.uCircularMask = envShaderUniforms.uCircularMask;
    shader.uniforms.uHorizonHillAmp = envShaderUniforms.uHorizonHillAmp;
    shader.uniforms.uHorizonInnerR = envShaderUniforms.uHorizonInnerR;
    shader.uniforms.uIsOceanHorizon = envShaderUniforms.uIsOceanHorizon;
    shader.uniforms.uIsDesert = envShaderUniforms.uIsDesert;
    shader.uniforms.uIsUyuni = envShaderUniforms.uIsUyuni;
    shader.uniforms.uIsAntarctica = envShaderUniforms.uIsAntarctica;
    shader.uniforms.uIsCappadocia = envShaderUniforms.uIsCappadocia;
    shader.uniforms.uDioramaSquare = envShaderUniforms.uDioramaSquare;
    shader.uniforms.uTerrainMin = envShaderUniforms.uTerrainMin;
    shader.uniforms.uTerrainMax = envShaderUniforms.uTerrainMax;
    shader.uniforms.uHasTerrainClip = envShaderUniforms.uHasTerrainClip;
    shader.vertexShader = `
      uniform float uCityTime;
      uniform vec2 uDioramaCenter;
      uniform vec2 uDioramaHalf;
      uniform float uDioramaEdgeY;
      uniform float uCircularMask;
      uniform float uHorizonHillAmp;
      uniform float uHorizonInnerR;
      uniform float uIsDesert;
      uniform float uIsUyuni;
      varying vec3 vCityWorldPos;
      ${passNormal ? 'varying vec3 vCityWorldNorm;' : ''}
      ${_CITY_NOISE_GLSL}
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec4 _cWp0 = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        _cWp0 = instanceMatrix * _cWp0;
      #endif
      _cWp0 = modelMatrix * _cWp0;
      ${swayMode ? `
        #ifdef USE_INSTANCING
          float _swayMask = smoothstep(2.0, 7.2, position.y);
          float _swayPh = _cWp0.x * 0.19 + _cWp0.z * 0.25;
          transformed.x += sin(uCityTime * 1.35 + _swayPh) * 0.14 * _swayMask;
          transformed.z += cos(uCityTime * 1.08 + _swayPh * 1.3) * 0.11 * _swayMask;
        #endif
      ` : ''}
      ${passNormal ? `
        vec3 _wn0 = mat3(modelMatrix) * objectNormal;
        vCityWorldNorm = length(_wn0) > 1e-4 ? normalize(_wn0) : vec3(0.0, 1.0, 0.0);
      ` : ''}
    `).replace('#include <project_vertex>', edgeTaper === 'horizon' ? `
      vec4 _hWp = modelMatrix * vec4(transformed, 1.0);
      if (uIsUyuni > 0.5) {
        float _uhDist = length(_hWp.xz - uDioramaCenter);
        float _uhRamp = smoothstep(7800.0, 11800.0, _uhDist);
        float _uhElev = (_cFbm2(_hWp.xz * 0.00036) * 0.65 + _cFbm2(_hWp.xz * 0.0011 + 5.1) * 0.35) * uHorizonHillAmp * _uhRamp;
        float _uhPeakRamp = smoothstep(9200.0, 19500.0, _uhDist);
        float _uhRidgeN = pow(1.0 - abs(_cFbm2(_hWp.xz * 0.00022 + 2.3) * 2.0 - 1.0), 1.25);
        float _uhPeak = _uhRidgeN * 380.0 * _uhPeakRamp;
        _hWp.y += _uhElev + _uhPeak - (1.0 - smoothstep(8200.0, 9200.0, _uhDist)) * 18.0;
      } else {
        float _hr = _dioramaRad(_hWp.xz, uDioramaCenter, uDioramaHalf);
        float _hRamp = smoothstep(1.04, 1.95, _hr);
        float _hElev = (_cFbm2(_hWp.xz * 0.00046) * 0.68 + _cFbm2(_hWp.xz * 0.0014 + 5.1) * 0.32) * uHorizonHillAmp * _hRamp;
        float _hPeakRamp = smoothstep(1.28, 4.6, _hr);
        float _hRidgeN = pow(1.0 - abs(_cFbm2(_hWp.xz * 0.00024 + 2.3) * 2.0 - 1.0), 1.35);
        float _hMtnPeak = _hRidgeN * mix(480.0, 42.0, uIsDesert) * _hPeakRamp * step(10.0, uHorizonHillAmp);
        _hWp.y += _hElev + _hMtnPeak;
        // 산골 도시(해인사·부여 등)는 가장자리 산이 골짜기보다 높아 지평선 바닥이 마을을 덮음 → 디오라마 안쪽에선 밑으로 내림 (클로드)
        if (uCircularMask > 0.5 && uIsOceanHorizon < 0.5) {
          _hWp.y -= (1.0 - smoothstep(uHorizonInnerR * 0.62, uHorizonInnerR * 0.8, length(_hWp.xz - uDioramaCenter))) * 900.0;
        }
      }
      vCityWorldPos = _hWp.xyz;
      vec4 mvPosition = viewMatrix * _hWp;
      gl_Position = projectionMatrix * mvPosition;
    ` : edgeTaper ? `
      vec4 _dWp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        _dWp = instanceMatrix * _dWp;
      #endif
      _dWp = modelMatrix * _dWp;
      if (uCircularMask > 0.5) {
        float _dR = _dioramaRad(_dWp.xz, uDioramaCenter, uDioramaHalf);
        float _tTap = smoothstep(mix(0.73, 0.85, uIsOceanHorizon), mix(0.95, 0.945, uIsOceanHorizon), _dR);
        float _tapTargetY = mix(uDioramaEdgeY, min(_dWp.y, uDioramaEdgeY - 3.5), uIsOceanHorizon);
        _dWp.y = mix(_dWp.y, _tapTargetY, _tTap);
      }
      vCityWorldPos = _dWp.xyz;
      vec4 mvPosition = viewMatrix * _dWp;
      gl_Position = projectionMatrix * mvPosition;
    ` : `
      vCityWorldPos = _cWp0.xyz;
      vec4 mvPosition = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
      #endif
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;
    `);
  }

  function patchTerrainShader(mat, matName = '', opts = {}) {
    if (!mat || mat.userData?.terrainPatched) return;
    const isHorizon = !!opts.isHorizon;
    const isUyuniMat = matName === 'UyuniTerrainMat';
    const isPolarMat = matName === 'PolarSnowTerrainMat';
    const isCapMat = matName === 'CappadociaTerrainMat';
    const isDesert = matName === 'DesertTerrainMat' || !!opts.isDesert;
    mat.userData = { ...(mat.userData || {}), terrainPatched: true };
    mat.roughness = Math.max(mat.roughness || 0.9, (isUyuniMat || isPolarMat) ? 0.84 : 0.95);
    mat.metalness = 0.0;
    mat.customProgramCacheKey = () => `city-terrain-${isHorizon ? 'hor' : 'dio'}-${isUyuniMat ? 'uy' : isPolarMat ? 'aq' : isCapMat ? 'cap' : isDesert ? 'des' : 'grn'}-v14`;
    mat.onBeforeCompile = (shader) => {
      _attachWorldPosVertex(shader, false, true, isHorizon ? 'horizon' : true);
      shader.fragmentShader = `
        uniform float uCityNight;
        uniform vec2 uDioramaCenter;
        uniform vec2 uDioramaHalf;
        uniform float uDioramaEdgeY;
        uniform float uCircularMask;
        uniform float uHorizonHillAmp;
        uniform float uHorizonInnerR;
        uniform float uIsDesert;
        uniform float uIsUyuni;
        uniform float uIsAntarctica;
        uniform float uIsCappadocia;
        varying vec3 vCityWorldPos;
        varying vec3 vCityWorldNorm;
        ${_CITY_NOISE_GLSL}
      ` + shader.fragmentShader
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          ${!isHorizon ? `
            float _dRadTer = 0.0;
            float _hSeaT = vCityWorldPos.y - uDioramaEdgeY;
            if (uCircularMask > 0.5) {
              _dRadTer = _dioramaRad(vCityWorldPos.xz, uDioramaCenter, uDioramaHalf);
              if (uIsOceanHorizon > 0.5 && _hSeaT < -0.25 && _dRadTer > 0.90) discard;
              if (_dRadTer > 0.96) discard;
            }
          ` : ''}
          vec2 _tw = vCityWorldPos.xz;
          vec2 _twW = _tw + vec2(_cNoise2(_tw * 0.015), _cNoise2(_tw * 0.015 + 19.3)) * 22.0;
          float _tMacro = _cFbm2(_twW * 0.016);
          float _tMed = _cFbm2(_twW * 0.088);
          float _tDap = _cFbm2(_tw * 0.075 + 4.3);
          float _tDist = length(vCityWorldPos - cameraPosition);
          float _tNear = 1.0 - smoothstep(180.0, 1250.0, _tDist);
          float _tMicro = _cNoise2(_tw * 0.52) * _tNear;
          float _tFine = _cNoise2(_tw * 1.45 + 7.1) * _tNear;
          float _desertVal = ${isDesert ? '1.0' : 'uIsDesert'};
          float _isWater = smoothstep(0.03, 0.12, diffuseColor.b - diffuseColor.r);
          float _isCyanBed = smoothstep(0.008, 0.048, diffuseColor.b - diffuseColor.r) * smoothstep(-0.015, 0.025, diffuseColor.b - diffuseColor.g * 0.88);
          float _waterElevMask = ${isHorizon ? '1.0' : 'mix(1.0, 1.0 - smoothstep(0.4, 2.0, _hSeaT), uIsOceanHorizon)'};
          float _isWaterMask = max(_isWater, _isCyanBed) * _waterElevMask;
          float _isGreen = smoothstep(0.0, 0.06, diffuseColor.g - max(diffuseColor.r, diffuseColor.b) * 0.85) * (1.0 - _isWaterMask);
          vec3 _moss = vec3(0.48, 0.58, 0.42);
          vec3 _meadow = vec3(0.82, 0.80, 0.59);
          vec3 _mulch = vec3(0.38, 0.34, 0.27);
          vec3 _turfVar = mix(_moss, _meadow, _tMacro * 0.55 + _tMed * 0.45);
          _turfVar = mix(_turfVar, _mulch, smoothstep(0.56, 0.86, _tFine) * 0.40);
          _turfVar *= mix(0.68, 1.24, _tDap * 0.65 + _tMed * 0.35);
          float _earthVar = mix(0.86, 1.12, _tMacro * 0.45 + _tMed * 0.35 + _tMicro * 0.20);
          float _gLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          vec3 _naturalBase = mix(diffuseColor.rgb, vec3(_gLum * 0.82, _gLum * 0.94, _gLum * 0.56), _isGreen * 0.44);
          float _isNeutralGrey = smoothstep(0.085, 0.012, abs(diffuseColor.r - diffuseColor.g) + abs(diffuseColor.g - diffuseColor.b)) * smoothstep(0.12, 0.26, diffuseColor.g) * (1.0 - _isGreen);
          float _tileLine = max(step(0.955, fract(_tw.x * 0.22)), step(0.955, fract(_tw.y * 0.22)));
          vec3 _paveStone = mix(vec3(0.22, 0.21, 0.19), vec3(0.32, 0.31, 0.28), _tMed * 0.65 + _tMicro * 0.35) * mix(1.0, 0.78, _tileLine * 0.55);
          vec3 _greenTerrain = _naturalBase * mix(vec3(_earthVar), _turfVar * (0.82 + _tMicro * 0.28), _isGreen);
          _greenTerrain = mix(_greenTerrain, _paveStone * (0.88 + _tFine * 0.22), _isNeutralGrey * (1.0 - _isWaterMask) * 0.76);
          // 연못·호수 수면 가장자리 잠긴 바닥 버텍스 컬러가 형광 시안으로 비치지 않도록 깊은 침전 이토색 보정
          _greenTerrain = mix(_greenTerrain, vec3(0.012, 0.038, 0.058), _isWaterMask * 0.94);

          float _slope = smoothstep(0.93, 0.48, abs(normalize(vCityWorldNorm).y)) * (1.0 - _isWaterMask);
          float _strata = _cNoise2(vec2(_twW.x * 0.05 + _twW.y * 0.04, vCityWorldPos.y * 0.38));
          float _crevice = smoothstep(0.60, 0.88, _cNoise2(_tw * 0.35 + vCityWorldPos.y * 0.4));
          vec3 _rockCol = mix(vec3(0.22, 0.20, 0.18), vec3(0.36, 0.33, 0.28), _strata * 0.7 + _tMed * 0.3) * mix(1.0, 0.68, _crevice * 0.45);
          _greenTerrain = mix(_greenTerrain, _rockCol, _slope * 0.62);

          float _dune = sin(_twW.x * 0.065 + _twW.y * 0.032 + _tMed * 3.8) * 0.5 + 0.5;
          float _ripple = sin(_tw.x * 0.42 - _tw.y * 0.26 + _tFine * 2.5) * 0.5 + 0.5;
          vec3 _sandTone = mix(vec3(0.49, 0.39, 0.26), vec3(0.67, 0.55, 0.39), _tMacro * 0.42 + _dune * 0.38 + _ripple * 0.20 * _tNear);
          _sandTone = mix(_sandTone, vec3(0.40, 0.34, 0.26), _slope * 0.45);
          vec3 _desertTerrain = _isGreen > 0.35 ? _sandTone : mix(diffuseColor.rgb, _sandTone, 0.68);
          ${isUyuniMat ? `
            // 우유니 소금평원/화산 산호초 섬: 순백 소금 결정·화산 바위 원색 보존
            vec3 _uyuniSaltCol = vec3(0.89, 0.91, 0.93) * (0.93 + 0.08 * _tMicro + 0.05 * _tFine);
            vec3 _uyuniRockCol = diffuseColor.rgb * (0.86 + 0.24 * _tMed + 0.14 * _tMicro);
            float _isCoralRock = smoothstep(0.015, 0.065, diffuseColor.r - diffuseColor.b);
            diffuseColor.rgb = mix(_uyuniSaltCol, _uyuniRockCol, _isCoralRock);
            diffuseColor.rgb *= mix(0.89, 1.0, smoothstep(-0.04, 0.28, _hSeaT));
          ` : isPolarMat ? `
            // 남극 킹조지섬: 만년설·사스트루기 설원 + 해식 현무암 절벽
            float _sastrugi = _cFbm2(vec2(_tw.x * 0.09 + _tw.y * 0.04, _tw.y * 0.22));
            vec3 _polarSnow = mix(vec3(0.76, 0.86, 0.96), vec3(0.92, 0.95, 0.99), _sastrugi * 0.55 + _tMacro * 0.45);
            _polarSnow *= (0.94 + 0.07 * _tMicro);
            vec3 _polarBasalt = mix(vec3(0.15, 0.16, 0.19), vec3(0.28, 0.29, 0.32), _strata * 0.65 + _tMed * 0.35);
            float _isExposedRock = clamp(smoothstep(0.62, 0.34, _gLum) + smoothstep(0.32, 0.68, _slope) * 0.85, 0.0, 1.0);
            diffuseColor.rgb = mix(_polarSnow, _polarBasalt, _isExposedRock);
            diffuseColor.rgb *= mix(0.58, 1.0, smoothstep(-0.1, 1.8, _hSeaT));
          ` : isCapMat ? `
            // 카파도키아 괴레메 계곡: 리니어 0.18~0.35 층상 응회암
            float _capStrata = sin(vCityWorldPos.y * 0.22 + _tMacro * 2.8) * 0.5 + 0.5;
            float _capBand2 = _cFbm2(vec2(_twW.x * 0.014, vCityWorldPos.y * 0.15));
            vec3 _capCream = vec3(0.35, 0.27, 0.19);
            vec3 _capHoney = vec3(0.28, 0.17, 0.10);
            vec3 _capRose = vec3(0.27, 0.13, 0.10);
            vec3 _capTuff = mix(_capCream, _capHoney, _capStrata * 0.72 + _tMed * 0.28);
            _capTuff = mix(_capTuff, _capRose, smoothstep(0.38, 0.78, _capBand2) * 0.78);
            _capTuff *= (0.84 + _tMicro * 0.20 + _tFine * 0.12);
            vec3 _capValleyDust = mix(_capTuff * 0.90, vec3(0.18, 0.14, 0.09), smoothstep(0.40, 0.72, diffuseColor.g - diffuseColor.b + 0.22) * 0.48);
            diffuseColor.rgb = mix(_capValleyDust, mix(_capTuff * 0.72, vec3(0.14, 0.09, 0.07), _crevice * 0.55), _slope * 0.82);
          ` : `
            diffuseColor.rgb = mix(_greenTerrain, _desertTerrain, _desertVal * (1.0 - _isWaterMask));
          `}

          ${!isHorizon ? `
            float _wetShore = (1.0 - smoothstep(0.15, 2.2, _hSeaT)) * (1.0 - _isWaterMask) * (1.0 - _desertVal) * ${(isUyuniMat || isPolarMat || isCapMat) ? '0.0' : '1.0'};
            diffuseColor.rgb *= mix(1.0, 0.62, _wetShore * 0.55);
            if (uIsOceanHorizon > 0.5) {
              vec3 _seabedCol = vec3(0.004, 0.015, 0.030);
              if (_hSeaT < 0.08) {
                diffuseColor.rgb = mix(_seabedCol, diffuseColor.rgb, smoothstep(-0.6, 0.08, _hSeaT) * 0.55);
              }
              if (uCircularMask > 0.5 && _dRadTer > 0.86) {
                vec3 _edgeCoast = mix(_seabedCol, mix(vec3(0.09, 0.20, 0.11) * _turfVar, vec3(0.75, 0.84, 0.92), uIsAntarctica), smoothstep(0.2, 2.8, _hSeaT));
                diffuseColor.rgb = mix(diffuseColor.rgb, _edgeCoast, smoothstep(0.86, 0.945, _dRadTer));
              }
            } else if (uCircularMask > 0.5 && _dRadTer > 0.74 && ${isUyuniMat ? 'false' : 'true'}) {
              vec3 _edgeBase = mix(vec3(0.095, 0.175, 0.090) * _turfVar, mix(vec3(0.56, 0.46, 0.31), vec3(0.28, 0.18, 0.12), uIsCappadocia), _desertVal);
              diffuseColor.rgb = mix(diffuseColor.rgb, _edgeBase, smoothstep(0.74, 0.92, _dRadTer));
            }
          ` : `
            if (uIsUyuni > 0.5 && length(vCityWorldPos.xz - uDioramaCenter) < 8800.0) discard;
            if (uCircularMask > 0.5 && uIsOceanHorizon < 0.5 && uIsUyuni < 0.5 && _dioramaRad(vCityWorldPos.xz, uDioramaCenter, uDioramaHalf) < mix(0.922, 0.885, uIsCappadocia)) discard;
            float _hDistC = length(_tw - uDioramaCenter);
            float _hSuburbMask = (1.0 - smoothstep(uHorizonInnerR * 0.92, uHorizonInnerR * 2.35, _hDistC)) * (1.0 - _desertVal) * (1.0 - uIsUyuni);
            float _hHillShade = smoothstep(22.0, 290.0, vCityWorldPos.y);
            float _hPatch = _cHash2(floor(_tw * 0.0028));
            float _hPlot = _cHash2(floor(_tw * 0.018));
            float _hWood = smoothstep(0.38, 0.75, _cFbm2(_tw * 0.0014 + 3.1));
            vec3 _hField = mix(vec3(0.13, 0.21, 0.11), vec3(0.19, 0.22, 0.13), _hPatch);
            _hField = mix(_hField, vec3(0.075, 0.155, 0.075), _hWood * 0.65);
            vec3 _hSuburbCol = mix(vec3(0.14, 0.20, 0.12), vec3(0.20, 0.23, 0.15), _hPlot);
            _hField = mix(_hField, _hSuburbCol, _hSuburbMask * 0.22);
            vec3 _ridgeTarget = mix(_hField * mix(0.82, 1.12, _tMacro), vec3(0.07, 0.16, 0.08) * _turfVar, _hHillShade * 0.55);
            diffuseColor.rgb = mix(diffuseColor.rgb, _ridgeTarget, _isGreen * (1.0 - _desertVal) * (1.0 - uIsUyuni) * (0.58 + 0.34 * _hHillShade));
            if (uIsUyuni > 0.5) {
              float _uhSnow = smoothstep(170.0, 380.0, vCityWorldPos.y);
              vec3 _uhAndes = mix(vec3(0.30, 0.27, 0.34), vec3(0.49, 0.44, 0.47), _tMacro * 0.6 + _tMed * 0.4);
              _uhAndes = mix(_uhAndes, vec3(0.90, 0.92, 0.96), _uhSnow * 0.85);
              diffuseColor.rgb = mix(vec3(0.72, 0.77, 0.82), _uhAndes, smoothstep(10.0, 72.0, vCityWorldPos.y));
            } else if (uIsCappadocia > 0.5) {
              float _hcStrata = sin(vCityWorldPos.y * 0.14 + _tMacro * 2.5) * 0.5 + 0.5;
              vec3 _hcMesa = mix(vec3(0.26, 0.16, 0.11), vec3(0.35, 0.24, 0.17), _hcStrata * 0.62 + _tMed * 0.38);
              diffuseColor.rgb = mix(diffuseColor.rgb, _hcMesa, 0.90);
            } else if (_desertVal > 0.5) {
              float _hDuneCrest = sin(_tw.x * 0.012 + _tw.y * 0.007 + _tMacro * 4.5) * 0.5 + 0.5;
              float _hDuneSub = _cFbm2(_tw * 0.0035 + 8.1);
              vec3 _hSand = mix(vec3(0.50, 0.40, 0.28), vec3(0.70, 0.58, 0.42), _hDuneCrest * 0.58 + _hDuneSub * 0.42);
              diffuseColor.rgb = mix(diffuseColor.rgb, _hSand, 0.78);
            }
          `}
          // 야간 전 세계 도시 지형·지평선 녹색 부자연스러운 밝기 억제 (차분한 심야 슬레이트 톤)
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.20, 0.23, 0.29), smoothstep(0.32, 0.90, uCityNight));
        `)
        .replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          ${isHorizon ? `
            vec2 _hp = vCityWorldPos.xz;
            float _hEps = 35.0;
            ${TV_LITE ? `
            vec2 _hg = (liteGrad2(_hp * 0.00046) * 0.0003128 + liteGrad2(_hp * 0.0014 + 5.1) * 0.000448) * _hEps;
            float _h0 = 0.0, _hx = _hg.x, _hz = _hg.y;
            ` : `
            float _h0 = (_cFbm2(_hp * 0.00046) * 0.68 + _cFbm2(_hp * 0.0014 + 5.1) * 0.32);
            float _hx = (_cFbm2((_hp + vec2(_hEps, 0.0)) * 0.00046) * 0.68 + _cFbm2((_hp + vec2(_hEps, 0.0)) * 0.0014 + 5.1) * 0.32);
            float _hz = (_cFbm2((_hp + vec2(0.0, _hEps)) * 0.00046) * 0.68 + _cFbm2((_hp + vec2(0.0, _hEps)) * 0.0014 + 5.1) * 0.32);
            `}
            float _hDistF = length(_hp - uDioramaCenter);
            float _hGain = smoothstep(uHorizonInnerR, uHorizonInnerR * 2.4, _hDistF) * (uHorizonHillAmp / _hEps);
            vec3 _hN = normalize(vec3((_h0 - _hx) * _hGain, 1.0, (_h0 - _hz) * _hGain));
            normal = normalize((viewMatrix * vec4(_hN, 0.0)).xyz);
          ` : `
            float _nNear = 1.0 - smoothstep(140.0, 1100.0, length(vCityWorldPos - cameraPosition));
            if (_nNear > 0.02) {
              vec2 _np = vCityWorldPos.xz * 0.42;
              ${TV_LITE ? `
              vec2 _ng = -(liteGrad2(_np * 0.35) * 0.0539 + liteGrad2(_np) * 0.126);
              float _nA = 0.0, _nX = -_ng.x, _nZ = -_ng.y;
              ` : `
              float _nA = _cFbm2(_np * 0.35) * 0.55 + _cNoise2(_np) * 0.45;
              float _nX = _cFbm2((_np + vec2(0.28, 0.0)) * 0.35) * 0.55 + _cNoise2(_np + vec2(0.28, 0.0)) * 0.45;
              float _nZ = _cFbm2((_np + vec2(0.0, 0.28)) * 0.35) * 0.55 + _cNoise2(_np + vec2(0.0, 0.28)) * 0.45;
              `}
              vec3 _terBump = vec3((_nA - _nX) * 1.05, 0.0, (_nA - _nZ) * 1.05) * _nNear;
              normal = normalize(normal + (viewMatrix * vec4(_terBump, 0.0)).xyz);
            }
          `}
        `)
        .replace('#include <roughnessmap_fragment>', `
          #include <roughnessmap_fragment>
          float _rVar = _cNoise2(vCityWorldPos.xz * 0.24);
          roughnessFactor = clamp(roughnessFactor + (_rVar - 0.5) * 0.12, 0.80, 0.99);
          ${!isHorizon ? `
            roughnessFactor = mix(roughnessFactor, 0.28, (1.0 - smoothstep(0.05, 1.5, vCityWorldPos.y - uDioramaEdgeY)) * 0.45);
          ` : ''}
        `);
    };
    mat.needsUpdate = true;
  }

  function patchFoliageShader(mat) {
    if (!mat || mat.userData?.foliagePatched) return;
    mat.userData = { ...(mat.userData || {}), foliagePatched: true };
    mat.customProgramCacheKey = () => 'city-foliage-v7';
    mat.onBeforeCompile = (shader) => {
      _attachWorldPosVertex(shader, true, true);
      shader.fragmentShader = `
        uniform float uCityNight;
        uniform vec2 uDioramaCenter;
        uniform vec2 uDioramaHalf;
        uniform float uCircularMask;
        uniform float uIsAntarctica;
        varying vec3 vCityWorldPos;
        varying vec3 vCityWorldNorm;
        ${_CITY_NOISE_GLSL}
      ` + shader.fragmentShader
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          if (uCircularMask > 0.5) {
            if (_outsideTerrainClip(vCityWorldPos.xz, 4.0)) discard;
            if (_dioramaRad(vCityWorldPos.xz, uDioramaCenter, uDioramaHalf) > mix(uDioramaHalf.x > 1550.0 ? 0.87 : 0.83, 0.86, uIsOceanHorizon)) discard;
          }
          float _trH = _cHash2(floor(vCityWorldPos.xz / 12.0));
          float _lf1 = _cFbm2(vCityWorldPos.xz * 0.65 + vec2(vCityWorldPos.y * 0.48, -vCityWorldPos.y * 0.35));
          float _lf2 = _cNoise2(vCityWorldPos.xz * 2.15 + vCityWorldPos.y * 1.45);
          float _distF = length(vCityWorldPos - cameraPosition);
          float _microF = 1.0 - smoothstep(140.0, 700.0, _distF);
          float _canopyTop = smoothstep(-0.35, 0.82, vCityWorldNorm.y);
          // 자연 소나무·참나무·올리브 수종별 톤 변주 + 선명한 만화형 연두색 억제 + 야간 채도·명도 억제
          vec3 _spTint = mix(vec3(0.46, 0.56, 0.40), vec3(0.70, 0.63, 0.44), _trH);
          diffuseColor.rgb *= _spTint * mix(0.46, 0.94, _canopyTop * 0.62 + _lf1 * 0.28 + _lf2 * 0.14 * _microF);
          diffuseColor.rgb += vec3(0.018, 0.030, 0.008) * smoothstep(0.55, 0.90, _lf1) * _canopyTop * (1.0 - uCityNight * 0.85);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.20, 0.23, 0.28), smoothstep(0.32, 0.90, uCityNight));
        `)
        .replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          float _dF = 1.0 - smoothstep(120.0, 620.0, length(vCityWorldPos - cameraPosition));
          float _bA = _cNoise2(vCityWorldPos.xz * 1.8 + vCityWorldPos.y * 1.1);
          float _bB = _cNoise2(vCityWorldPos.xz * 1.8 + vec2(0.35, 0.0) + vCityWorldPos.y * 1.1);
          float _bC = _cNoise2(vCityWorldPos.xz * 1.8 + vec2(0.0, 0.35) + vCityWorldPos.y * 1.1);
          vec3 _leafBumpW = vec3((_bA - _bB) * 1.35, 0.0, (_bA - _bC) * 1.35) * _dF;
          normal = normalize(normal + (viewMatrix * vec4(_leafBumpW, 0.0)).xyz);
        `);
    };
    mat.needsUpdate = true;
  }

  function patchWaterShader(mat, opts = {}) {
    if (!mat || mat.userData?.waterPatched) return;
    const isHorizon = !!opts.isHorizon;
    mat.userData = { ...(mat.userData || {}), waterPatched: true };
    mat.transparent = false;
    mat.opacity = 1.0;
    mat.depthWrite = true;
    mat.roughness = 0.16;
    mat.metalness = 0.05;
    mat.envMapIntensity = 0.14;
    mat.emissive?.setHex(0x000000);
    mat.emissiveIntensity = 0;
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = isHorizon ? 1 : -1;
    mat.polygonOffsetUnits = isHorizon ? 2 : -2;
    mat.customProgramCacheKey = () => (isHorizon ? 'city-water-hor-v11' : 'city-water-v11');
    mat.onBeforeCompile = (shader) => {
      _attachWorldPosVertex(shader, false);
      shader.fragmentShader = `
        uniform float uCityTime;
        uniform float uCityNight;
        uniform vec3 uSunDir;
        uniform vec2 uDioramaCenter;
        uniform vec2 uDioramaHalf;
        uniform float uCircularMask;
        uniform float uIsAntarctica;
        varying vec3 vCityWorldPos;
        ${_CITY_NOISE_GLSL}
      ` + shader.fragmentShader
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          float _wRimFade = 0.0;
          ${!isHorizon ? `
            if (uCircularMask > 0.5) {
              if (_outsideTerrainClip(vCityWorldPos.xz, 2.0)) discard;
              float _dRadW = _dioramaRad(vCityWorldPos.xz, uDioramaCenter, uDioramaHalf);
              if (uIsOceanHorizon < 0.5) {
                float _wCut = mix(0.905, 0.945, uDioramaSquare);
                if (_dRadW > _wCut) discard;
                _wRimFade = smoothstep(mix(0.74, 0.82, uDioramaSquare), _wCut - 0.01, _dRadW);
              }
            }
          ` : ''}
          vec2 _wp = vCityWorldPos.xz;
          float _wt = uCityTime * 0.52;
          vec2 _wRot = vec2(_wp.x * 0.022 + _wp.y * 0.014, _wp.y * 0.022 - _wp.x * 0.014);
          float _str1 = _cFbm2(_wRot + vec2(-_wt * 0.11, _wt * 0.05));
          float _str2 = _cNoise2(_wRot * 3.1 + vec2(_wt * 0.21, -_wt * 0.14));
          vec3 _shallowTeal = mix(vec3(0.016, 0.072, 0.095), vec3(0.028, 0.16, 0.22), uIsOceanHorizon);
          vec3 _deepAzure = mix(vec3(0.008, 0.036, 0.075), vec3(0.009, 0.068, 0.185), uIsOceanHorizon);
          vec3 _waterBase = mix(_deepAzure, _shallowTeal, _str1 * 0.58);
          float _foam = smoothstep(0.75, 0.93, _str1 * 0.55 + _str2 * 0.45) * (0.20 + 0.80 * uIsOceanHorizon);
          _waterBase += mix(vec3(0.04, 0.09, 0.11), vec3(0.010, 0.022, 0.040), uCityNight) * _foam;
          // 물 체적 산란 알베도는 어둡게 유지하고(직사광 2.8x 과증폭 방지), 하늘 반사는 emissive 프레넬 항으로 물리 분리
          diffuseColor.rgb = _waterBase * mix(0.22, 0.12, uCityNight);
          if (_wRimFade > 0.001) {
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.095, 0.175, 0.090) * mix(1.0, 0.22, smoothstep(0.32, 0.90, uCityNight)), _wRimFade);
          }
        `)
        .replace('#include <roughnessmap_fragment>', `
          #include <roughnessmap_fragment>
          float _wDistR = length(vCityWorldPos - cameraPosition);
          roughnessFactor = mix(0.10, 0.26, smoothstep(220.0, 1500.0, _wDistR));
        `)
        .replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          float _wCamD = length(vCityWorldPos - cameraPosition);
          float _wDist = 1.0 - smoothstep(100.0, 680.0, _wCamD);
          float _wBroad = 1.0 - smoothstep(250.0, 2100.0, _wCamD);
          vec2 _wg = _cWaterGrad(vCityWorldPos.xz, uCityTime * 0.56);
          vec2 _wgSwell = _cWaterGrad(vCityWorldPos.xz * 0.36 + 17.5, uCityTime * 0.35);
          vec3 _waveW = vec3(_wg.x, 0.0, _wg.y) * (0.05 + 0.65 * _wDist) + vec3(_wgSwell.x, 0.0, _wgSwell.y) * (0.32 * _wBroad * uIsOceanHorizon);
          // 수면 기준 법선을 실제 수평 (0,1,0)에 고정해 연못 가장자리 경사 버텍스 노멀로 인한 과도한 백색 반사 제거
          normal = normalize((viewMatrix * vec4(vec3(_waveW.x, 1.0, _waveW.z), 0.0)).xyz);
        `)
        .replace('#include <lights_fragment_end>', `
          #include <lights_fragment_end>
          // Three.js 기본 GGX/IBL 청백색 수면 글레어 억제 → 자체 물리 Fresnel 반사·태양 글린트 주도
          reflectedLight.directSpecular *= mix(0.40, 0.12, uCityNight);
          reflectedLight.indirectSpecular *= mix(0.28, 0.10, uCityNight);
        `)
        .replace('#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          vec3 _vCamW = normalize(cameraPosition - vCityWorldPos);
          float _wDistE = 1.0 - smoothstep(140.0, 1200.0, length(vCityWorldPos - cameraPosition));
          vec2 _wgE = _cWaterGrad(vCityWorldPos.xz, uCityTime * 0.56) * (0.18 + 0.82 * _wDistE);
          vec3 _nW = normalize(vec3(_wgE.x * 1.15, 1.0, _wgE.y * 1.15));
          float _ndvE = max(0.05, dot(_vCamW, _nW));
          float _fresnelE = 0.02 + 0.98 * pow(1.0 - _ndvE, 4.4);
          vec3 _skyDayPond = mix(vec3(0.06, 0.12, 0.17), vec3(0.015, 0.05, 0.10), _ndvE);
          vec3 _skyDayOcean = mix(vec3(0.18, 0.34, 0.52), vec3(0.03, 0.10, 0.24), _ndvE * 0.72);
          vec3 _skyDayRefl = mix(_skyDayPond, _skyDayOcean, uIsOceanHorizon);
          vec3 _skyDuskRefl = mix(vec3(0.24, 0.16, 0.26), vec3(0.03, 0.06, 0.14), _ndvE * 0.8);
          vec3 _skyNightRefl = mix(vec3(0.010, 0.022, 0.055), vec3(0.004, 0.010, 0.028), _ndvE);
          vec3 _skyRefl = mix(mix(_skyDayRefl, _skyDuskRefl, smoothstep(0.1, 0.5, uCityNight)), _skyNightRefl, smoothstep(0.45, 0.95, uCityNight));
          float _reflAmt = clamp(_fresnelE * mix(0.42, 0.76 * (1.0 - 0.32 * smoothstep(0.4, 0.9, uCityNight)), uIsOceanHorizon), 0.05, 0.80);
          totalEmissiveRadiance += _skyRefl * _reflAmt;
          vec3 _reflSun = reflect(-_vCamW, _nW);
          float _glint = pow(max(0.0, dot(_reflSun, normalize(uSunDir))), 110.0);
          totalEmissiveRadiance += mix(vec3(1.55, 1.38, 1.10), vec3(0.42, 0.58, 0.90), smoothstep(0.35, 0.95, uCityNight)) * _glint;
          float _nVis = smoothstep(0.28, 0.88, uCityNight);
          if (_nVis > 0.01) {
            float _softRip = _cFbm2(vec2(vCityWorldPos.x * 0.025 + _nW.x * 0.9, vCityWorldPos.z * 0.025 + _nW.y * 0.9 + uCityTime * 0.04));
            float _cityShimmer = smoothstep(0.58, 0.92, _softRip);
            vec3 _warmAmb = mix(vec3(0.85, 0.55, 0.22), vec3(0.35, 0.52, 0.78), _cNoise2(vCityWorldPos.xz * 0.008));
            totalEmissiveRadiance += _warmAmb * _cityShimmer * 0.065 * _nVis * (0.20 + 0.80 * (1.0 - max(0.1, _vCamW.y)));
            if (uIsAntarctica > 0.5) {
              float _auW = _cFbm2(vec2(vCityWorldPos.x * 0.0022 + uCityTime * 0.04, vCityWorldPos.z * 0.0014 - uCityTime * 0.03));
              vec3 _auWaterCol = mix(vec3(0.06, 0.82, 0.44), vec3(0.45, 0.18, 0.72), _cNoise2(vCityWorldPos.xz * 0.003 + 2.1));
              totalEmissiveRadiance += _auWaterCol * smoothstep(0.38, 0.84, _auW) * 0.34 * _nVis * (1.0 - max(0.08, _vCamW.y) * 0.65);
            }
          }
        `);
    };
    mat.needsUpdate = true;
  }

  const _dioramaClipDepthMats = new Map();
  function getDioramaClipDepthMaterial(cutR = 0.75) {
    const key = String(cutR);
    if (_dioramaClipDepthMats.has(key)) return _dioramaClipDepthMats.get(key);
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    dm.customProgramCacheKey = () => `city-diorama-depth-${key}-v3`;
    dm.onBeforeCompile = (shader) => {
      _attachWorldPosVertex(shader, false);
      shader.fragmentShader = `
        uniform vec2 uDioramaCenter;
        uniform vec2 uDioramaHalf;
        uniform float uCircularMask;
        uniform float uIsAntarctica;
        varying vec3 vCityWorldPos;
        ${_CITY_NOISE_GLSL}
      ` + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
        #include <clipping_planes_fragment>
        if (uCircularMask > 0.5) {
          if (_outsideTerrainClip(vCityWorldPos.xz, 6.0)) discard;
          if (_dioramaRad(vCityWorldPos.xz, uDioramaCenter, uDioramaHalf) > ${cutR.toFixed(3)}) discard;
        }
      `);
    };
    _dioramaClipDepthMats.set(key, dm);
    return dm;
  }

  function patchDioramaClip(mat, matName = '') {
    if (!mat || mat.userData?.dioramaClipPatched) return;
    const isVeh = /^(Car|TourBus|Vehicle)/i.test(matName) || matName === 'GraniteLight' || matName === 'PlazaLawn';
    const isArchWall = matName === 'DarkSteel' || matName === 'SilverSteel' || matName === 'FortressStone' || matName.startsWith('Gate');
    const isHeroFacade = !TV_LITE && (
      matName === 'SagradaSandstone' || matName === 'MarbleWhite' || matName === 'JpMeijiRedBrick'
      || matName === 'JpShikkuiPlaster' || matName === 'JpGranitePlinth' || matName === 'JpIshigakiStone'
      || matName === 'CappadociaTownStone' || matName === 'UyuniSaltPure'
    );
    const isMonumentBay = isHeroFacade && (
      matName === 'SagradaSandstone' || matName === 'MarbleWhite' || matName === 'JpMeijiRedBrick'
      || matName === 'JpShikkuiPlaster' || matName === 'CappadociaTownStone'
    );
    const isHeroTuff = !TV_LITE && matName === 'CappadociaTuffRock';
    const isSejongClad = !TV_LITE && matName === 'SejongStationRed';
    const useHeroNorm = isHeroFacade || isHeroTuff || isSejongClad;
    const cutR = isVeh ? '0.74' : matName === 'FortressStone' || matName.startsWith('Gate') ? '0.94' : isArchWall ? '0.90' : '0.88';
    const clipInset = (matName === 'FortressStone' || matName.startsWith('Gate')) ? '1.5' : '4.0';
    mat.userData = { ...(mat.userData || {}), dioramaClipPatched: true };
    mat.customProgramCacheKey = () => `city-clip-${matName}-v6`;
    mat.onBeforeCompile = (shader) => {
      _attachWorldPosVertex(shader, false, useHeroNorm);
      shader.fragmentShader = `
        uniform vec2 uDioramaCenter;
        uniform vec2 uDioramaHalf;
        uniform float uCircularMask;
        uniform float uIsAntarctica;
        uniform float uCityNight;
        varying vec3 vCityWorldPos;
        ${useHeroNorm ? 'varying vec3 vCityWorldNorm;' : ''}
        ${_CITY_NOISE_GLSL}
      ` + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        if (uCircularMask > 0.5) {
          if (_outsideTerrainClip(vCityWorldPos.xz, ${clipInset})) discard;
          if (_dioramaRad(vCityWorldPos.xz, uDioramaCenter, uDioramaHalf) > ${cutR}) discard;
        }
        ${isHeroFacade ? `
          float _hfWall = 1.0 - abs(vCityWorldNorm.y);
          float _hfUseZ = step(0.55, abs(vCityWorldNorm.x));
          float _hfU = mix(vCityWorldPos.x, vCityWorldPos.z, _hfUseZ);
          float _hfV = vCityWorldPos.y;
          vec2 _hfP = _hfWall > 0.45 ? vec2(_hfU, _hfV) : vCityWorldPos.xz;
          float _hfGrain = _cNoise2(_hfP * 0.65);
          float _hfRow = floor(_hfP.y * 0.85);
          float _hfCol = fract(_hfP.x * 0.42 + mod(_hfRow, 2.0) * 0.5);
          float _hfHSeam = smoothstep(0.08, 0.0, abs(fract(_hfP.y * 0.85) - 0.5));
          float _hfVSeam = smoothstep(0.06, 0.0, abs(_hfCol - 0.5));
          float _hfJoint = max(_hfHSeam, _hfVSeam * 0.65) * 0.12;
          float _hfBlockVar = (_cHash2(vec2(floor(_hfP.x * 0.42 + mod(_hfRow, 2.0) * 0.5), _hfRow)) - 0.5) * 0.08;
          diffuseColor.rgb *= (0.93 + _hfGrain * 0.13 + _hfBlockVar - _hfJoint);
          ${isMonumentBay ? `
            float _hfBayMask = 0.0;
            if (_hfWall > 0.55 && _hfV > 2.2) {
              float _bx = abs(fract(_hfU / 5.4) - 0.5);
              float _by = fract(_hfV / 5.2);
              float _bayRect = step(_bx, 0.18) * step(0.18, _by) * step(_by, 0.82);
              float _pil = smoothstep(0.07, 0.0, abs(_bx - 0.44));
              _hfBayMask = _bayRect * smoothstep(2.2, 4.0, _hfV);
              diffuseColor.rgb *= mix(1.0, 0.62, _hfBayMask * 0.75);
              diffuseColor.rgb *= (1.0 - _pil * 0.09);
            }
          ` : ''}
        ` : isHeroTuff ? `
          float _tfStrat = sin(vCityWorldPos.y * 0.68 + _cNoise2(vCityWorldPos.xz * 0.16) * 2.6);
          float _tfGrit = _cNoise2(vCityWorldPos.xz * 0.85 + vCityWorldPos.y * 0.35);
          diffuseColor.rgb *= (0.90 + _tfStrat * 0.09 + (_tfGrit - 0.5) * 0.12);
        ` : isSejongClad ? `
          float _sjWall = 1.0 - abs(vCityWorldNorm.y);
          float _sjUseZ = step(0.55, abs(vCityWorldNorm.x));
          float _sjU = mix(vCityWorldPos.x, vCityWorldPos.z, _sjUseZ);
          float _sjRib = smoothstep(0.10, 0.0, abs(fract(_sjU * 1.4) - 0.5)) * 0.08 * _sjWall;
          float _sjSeam = smoothstep(0.06, 0.0, abs(fract(vCityWorldPos.y * 0.75) - 0.5)) * 0.12 * _sjWall;
          diffuseColor.rgb *= (0.97 - _sjRib - _sjSeam);
        ` : ''}
      `).replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        ${isMonumentBay ? `
          if (_hfBayMask > 0.05 && uCityNight > 0.15) {
            float _hfWinLit = step(0.32, _cHash2(vec2(floor(_hfU / 5.4), floor(_hfV / 5.2))));
            float _hfNt = smoothstep(0.18, 0.75, uCityNight);
            totalEmissiveRadiance += vec3(0.95, 0.68, 0.34) * _hfBayMask * _hfWinLit * _hfNt * 0.34;
          }
        ` : ''}
      `);
    };
    mat.needsUpdate = true;
  }

  function patchRoadEdgeShader(mat, matName = '') {
    if (!mat || mat.userData?.roadEdgePatched) return;
    const isParking = matName === 'ParkingAsphalt' || matName === 'RoadMarking';
    const isBridge = matName === 'BridgeDeck';
    const isTrail = matName === 'TrailPath' || matName === 'TrailDirt';
    const isAsphalt = matName === 'RoadAsphalt' || matName === 'ParkingAsphalt' || matName === 'BridgeDeck';
    if (isAsphalt) {
      mat.roughness = 0.76;
      mat.metalness = 0.10;
      mat.envMapIntensity = 1.25;
    }
    const fadeStart = isParking ? 'mix(0.68, 0.80, uDioramaSquare)' : 'mix(0.73, 0.87, uDioramaSquare)';
    const fadeEnd = isParking ? 'mix(0.80, 0.90, uDioramaSquare)' : 'mix(0.835, 0.94, uDioramaSquare)';
    const cutLim = isParking ? 'mix(0.81, 0.91, uDioramaSquare)' : isBridge ? '0.955' : 'mix(mix(0.84, 0.875, uIsOceanHorizon), 0.945, uDioramaSquare)';
    const roadInset = isBridge ? '6.0' : isParking ? '6.0' : '2.5';
    mat.userData = { ...(mat.userData || {}), roadEdgePatched: true };
    mat.customProgramCacheKey = () => `city-road-edge-${matName}-v11`;
    mat.onBeforeCompile = (shader) => {
      _attachWorldPosVertex(shader, false, false, true);
      shader.fragmentShader = `
        uniform vec2 uDioramaCenter;
        uniform vec2 uDioramaHalf;
        uniform float uCircularMask;
        uniform float uDioramaEdgeY;
        uniform float uCityNight;
        uniform float uIsUyuni;
        varying vec3 vCityWorldPos;
        ${_CITY_NOISE_GLSL}
      ` + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        ${isAsphalt ? `
          float _rdDist = length(vCityWorldPos - cameraPosition);
          float _rdNear = 1.0 - smoothstep(900.0, 2600.0, _rdDist);
          float _rdGrain = _cNoise2(vCityWorldPos.xz * 3.1);
          float _rdMacro = _cFbm2(vCityWorldPos.xz * 0.055 + 4.1);
          float _rdPuddle = smoothstep(0.54, 0.77, _rdMacro) * _rdNear;
          float _rdWet = mix(0.32, 1.0, smoothstep(0.18, 0.80, uCityNight));
          float _rdWetMask = _rdPuddle * _rdWet;
          diffuseColor.rgb *= (0.90 + _rdGrain * 0.18) * mix(1.0, 0.44, _rdWetMask);
        ` : isTrail ? `
          float _trGrit = _cNoise2(vCityWorldPos.xz * 0.85);
          vec3 _trDry = vec3(0.56, 0.50, 0.42) * (0.86 + _trGrit * 0.22);
          float _trRut = 0.86 + 0.14 * _cNoise2(vCityWorldPos.xz * 1.35 + _cFbm2(vCityWorldPos.xz * 0.32) * 2.0);
          vec3 _trUyuni = vec3(0.88, 0.89, 0.91) * _trRut;
          diffuseColor.rgb = mix(diffuseColor.rgb * _trDry, _trUyuni, uIsUyuni);
        ` : ''}
        if (uCircularMask > 0.5) {
          if (_outsideTerrainClip(vCityWorldPos.xz, ${roadInset})) discard;
          float _dRr = _dioramaRad(vCityWorldPos.xz, uDioramaCenter, uDioramaHalf);
          float _effCut = ${isBridge ? '(uIsOceanHorizon > 0.5 ? 0.955 : 0.89)' : cutLim};
          if (_dRr > _effCut) discard;
          if (_dRr > ${fadeStart}) {
            float _fadeR = smoothstep(${fadeStart}, ${fadeEnd}, _dRr);
            float _hSeaR = vCityWorldPos.y - uDioramaEdgeY;
            vec3 _edgeColR = mix(vec3(0.095, 0.175, 0.090), vec3(0.06, 0.11, 0.14), uIsOceanHorizon * (1.0 - smoothstep(1.5, 5.0, _hSeaR)));
            _edgeColR = mix(_edgeColR, vec3(0.85, 0.87, 0.90), uIsUyuni);
            diffuseColor.rgb = mix(diffuseColor.rgb, _edgeColR, _fadeR * ${isBridge ? '(1.0 - uIsOceanHorizon)' : '1.0'});
          }
        }
      `).replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        ${isAsphalt ? `
          float _rdRoughDry = mix(0.76, 0.58, _rdGrain * _rdNear);
          roughnessFactor = mix(_rdRoughDry, 0.06, _rdWetMask);
        ` : ''}
      `).replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        ${isAsphalt ? `
          float _rdNightVis = smoothstep(0.22, 0.82, uCityNight) * _rdWetMask;
          if (_rdNightVis > 0.005) {
            float _rdLightBand = _cFbm2(vec2(vCityWorldPos.x * 0.045, vCityWorldPos.z * 0.018) + 9.2);
            float _rdCyanBand = _cFbm2(vec2(vCityWorldPos.x * 0.025 + 14.0, vCityWorldPos.z * 0.06));
            vec3 _rdGlow = mix(vec3(0.95, 0.62, 0.22), vec3(0.22, 0.72, 0.98), smoothstep(0.45, 0.75, _rdCyanBand));
            totalEmissiveRadiance += _rdGlow * smoothstep(0.48, 0.82, _rdLightBand) * 0.16 * _rdNightVis;
          }
        ` : ''}
      `);
    };
    mat.needsUpdate = true;
  }

  function patchBuildingShader(mat, matName) {
    if (!mat || mat.userData?.bldgPatched) return;
    const isRoof = matName === 'CityBuildingRoof' || matName === 'RooftopEquipment';
    const isRetail = matName === 'CityBuildingRetailGround';
    const isGlass = [
      'CityBuildingCyan', 'CityBuildingObsidian', 'CityBuildingEmerald',
      'CityBuildingSilverGrid', 'CityBuildingSkyGlass', 'CityBuildingGoldCurtain', 'ObsGlass'
    ].includes(matName);
    mat.userData = { ...(mat.userData || {}), bldgPatched: true };
    mat.customProgramCacheKey = () => (isRoof ? 'city-roof-v6' : isRetail ? 'city-retail-v6' : isGlass ? 'city-bldg-glass-v6' : 'city-bldg-v6');
    mat.onBeforeCompile = (shader) => {
      _attachWorldPosVertex(shader, false, true);
      shader.fragmentShader = `
        uniform float uCityNight;
        uniform vec2 uDioramaCenter;
        uniform vec2 uDioramaHalf;
        uniform float uCircularMask;
        uniform float uIsAntarctica;
        varying vec3 vCityWorldPos;
        varying vec3 vCityWorldNorm;
        ${_CITY_NOISE_GLSL}
      ` + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 _bCell = floor(vCityWorldPos.xz / 15.0);
        float _bH1 = _cHash2(_bCell);
        float _bH2 = _cHash2(_bCell + 17.3);
        if (uCircularMask > 0.5) {
          if (_outsideTerrainClip(vCityWorldPos.xz, 6.0)) discard;
          float _dRb = _dioramaRad(vCityWorldPos.xz, uDioramaCenter, uDioramaHalf);
          float _bLim = uIsOceanHorizon > 0.5 ? 0.82 : (uDioramaHalf.x > 1550.0 ? 0.87 : mix(0.80, 0.91, uDioramaSquare));
          if (_dRb > _bLim + (_cNoise2(vCityWorldPos.xz * 0.008) - 0.5) * 0.03) discard;
        }
        float _bDist = length(vCityWorldPos - cameraPosition);
        float _bWall = 1.0 - abs(vCityWorldNorm.y);
        float _useZ = step(0.5, abs(vCityWorldNorm.x));
        float _uCoord = mix(vCityWorldPos.x, vCityWorldPos.z, _useZ);
        float _vCoord = vCityWorldPos.y;
        float _bayW = ${isRetail ? '5.5' : isGlass ? '4.2' : '3.8'};
        float _flrH = ${isRetail ? '4.8' : '3.4'};
        float _bWinMask = 0.0;
        ${isRoof ? `
          // 우레탄 방수(청록)·슬레이트·콘크리트·아스팔트 옥상 자갈 질감 및 패러핏 난간 명암
          vec3 _roofVar = _bH1 < 0.20 ? vec3(0.16, 0.25, 0.22)
                        : _bH1 < 0.62 ? vec3(0.24, 0.27, 0.32)
                        : _bH1 < 0.84 ? vec3(0.32, 0.30, 0.28)
                        : vec3(0.18, 0.20, 0.24);
          float _rGrain = _cNoise2(vCityWorldPos.xz * 0.65);
          float _rTar = smoothstep(0.65, 0.88, _cFbm2(vCityWorldPos.xz * 0.18));
          float _rEdgeX = min(fract(vCityWorldPos.x * 0.08), 1.0 - fract(vCityWorldPos.x * 0.08));
          diffuseColor.rgb = mix(diffuseColor.rgb, _roofVar, 0.48) * (0.86 + _rGrain * 0.22) * mix(1.0, 0.82, _rTar * 0.55);
          diffuseColor.rgb *= mix(0.84, 1.02, smoothstep(0.0, 0.09, _rEdgeX));
        ` : `
          // 건축물별 미묘한 석재/콘크리트 톤 다양성 + 보행로 접지 AO + 창문 베이 오목 음영
          vec3 _toneShift = mix(vec3(0.91, 0.93, 0.97), vec3(1.06, 1.01, 0.94), _bH1);
          _toneShift *= mix(0.92, 1.05, _bH2);
          float _baseAo = mix(0.78, 1.04, smoothstep(0.0, 10.5, max(0.0, vCityWorldPos.y)));
          float _floorBand = ${matName === 'CityBuildingHaussmann' ? '1.0' : 'mix(0.89, 1.0, smoothstep(0.0, 0.18, fract(max(0.0, vCityWorldPos.y) / 3.4)))'};
          float _bayFx = fract(_uCoord / _bayW);
          float _bayFy = fract(_vCoord / _flrH);
          _bWinMask = ${matName === 'CityBuildingHaussmann' ? '0.0' : `smoothstep(0.14, 0.22, _bayFx) * (1.0 - smoothstep(0.78, 0.86, _bayFx))
                    * smoothstep(0.20, 0.28, _bayFy) * (1.0 - smoothstep(0.80, 0.88, _bayFy))
                    * (1.0 - smoothstep(550.0, 1450.0, _bDist)) * smoothstep(0.3, 0.7, _bWall)`};
          diffuseColor.rgb *= _toneShift * _baseAo * _floorBand;
          vec3 _dayGlassTint = mix(vec3(0.09, 0.15, 0.22), vec3(0.16, 0.26, 0.36), _bH2);
          diffuseColor.rgb = mix(diffuseColor.rgb, _dayGlassTint, _bWinMask * ${isGlass ? '0.32' : '0.42'} * (1.0 - uCityNight * 0.45));
          ${isGlass ? `
            vec3 _skyTint = mix(vec3(0.14, 0.28, 0.42), vec3(0.03, 0.06, 0.12), uCityNight);
            diffuseColor.rgb = mix(diffuseColor.rgb, _skyTint, 0.14 * (1.0 - _bH2 * 0.5));
          ` : ''}
        `}
      `).replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        ${isRoof ? `
          roughnessFactor = clamp(roughnessFactor + (_cNoise2(vCityWorldPos.xz * 0.42) - 0.5) * 0.22, 0.48, 0.98);
        ` : `
          roughnessFactor = mix(roughnessFactor, ${isGlass ? '0.07' : '0.14'}, _bWinMask);
        `}
      `).replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        ${isRoof ? `
          float _rbNear = 1.0 - smoothstep(180.0, 900.0, _bDist);
          if (_rbNear > 0.02) {
            float _rN0 = _cNoise2(vCityWorldPos.xz * 0.55);
            float _rNX = _cNoise2(vCityWorldPos.xz * 0.55 + vec2(0.25, 0.0));
            float _rNZ = _cNoise2(vCityWorldPos.xz * 0.55 + vec2(0.0, 0.25));
            normal = normalize(normal + (viewMatrix * vec4((_rN0 - _rNX) * 0.42, 0.0, (_rN0 - _rNZ) * 0.42, 0.0)).xyz * _rbNear);
          }
        ` : `
          if (_bWall > 0.35 && _bDist < 1200.0) {
            float _flGroove = (1.0 - smoothstep(0.0, 0.14, fract(max(0.0, vCityWorldPos.y) / _flrH))) * 0.24;
            normal = normalize(normal + (viewMatrix * vec4(0.0, _flGroove, 0.0, 0.0)).xyz * (1.0 - smoothstep(400.0, 1200.0, _bDist)));
          }
        `}
      `).replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        ${(isGlass || isRetail) ? `
          float _bNear = (1.0 - smoothstep(650.0, 1850.0, _bDist)) * smoothstep(0.25, 0.65, _bWall);
          if (_bNear > 0.01) {
            vec3 _vDir = normalize(vCityWorldPos - cameraPosition);
            float _pDepth = 1.6 / max(0.32, abs(dot(_vDir, vCityWorldNorm)));
            float _uShift = _uCoord + mix(_vDir.x, _vDir.z, _useZ) * _pDepth;
            float _vShift = _vCoord + _vDir.y * _pDepth;
            vec2 _roomId = vec2(floor(_uCoord / _bayW), floor(_vCoord / _flrH));
            float _rmSeed = _cHash2(_roomId + vec2(3.1, 7.7));
            float _litProb = ${isRetail ? '0.78' : 'mix(0.22, 0.55, smoothstep(0.20, 0.85, uCityNight))'};
            if (_rmSeed < _litProb) {
              float _fx = fract(_uShift / _bayW);
              float _fy = fract(_vShift / _flrH);
              float _winEdge = smoothstep(0.08, 0.16, fract(_uCoord / _bayW)) * (1.0 - smoothstep(0.84, 0.92, fract(_uCoord / _bayW)))
                             * smoothstep(0.12, 0.20, fract(_vCoord / _flrH)) * (1.0 - smoothstep(0.82, 0.90, fract(_vCoord / _flrH)));
              float _ceilLamp = smoothstep(0.52, 0.94, _fy) * (1.0 - smoothstep(0.16, 0.44, abs(_fx - 0.5)));
              vec3 _warmRoom = mix(vec3(1.0, 0.78, 0.44), vec3(0.66, 0.86, 1.0), step(0.68, fract(_rmSeed * 9.3)));
              float _roomBoost = ${isRetail ? '0.45 + 0.45 * smoothstep(0.15, 0.8, uCityNight)' : '0.18 + 0.34 * smoothstep(0.15, 0.8, uCityNight)'};
              totalEmissiveRadiance += _warmRoom * (_ceilLamp * 0.65 + 0.22) * _winEdge * _bNear * _roomBoost;
            }
          }
        ` : ''}
      `);
    };
    mat.needsUpdate = true;
  }

  function mergeNonIndexedParts(parts) {
    let totalVerts = 0;
    const baked = parts.map(({ geom, colorHex, offset = [0, 0, 0], scale = [1, 1, 1] }) => {
      const g = geom.index ? geom.toNonIndexed() : geom.clone();
      g.scale(scale[0], scale[1], scale[2]);
      g.translate(offset[0], offset[1], offset[2]);
      g.computeVertexNormals();
      const count = g.getAttribute('position').count;
      const cols = new Float32Array(count * 3);
      const col = new THREE.Color(colorHex);
      const pos = g.getAttribute('position');
      for (let i = 0; i < count; i++) {
        const hTint = 0.84 + THREE.MathUtils.clamp((pos.getY(i) - 1.5) / 7.5, 0, 1) * 0.24;
        cols[i * 3] = col.r * hTint;
        cols[i * 3 + 1] = col.g * hTint;
        cols[i * 3 + 2] = col.b * hTint;
      }
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      totalVerts += count;
      return g;
    });
    const outPos = new Float32Array(totalVerts * 3);
    const outNorm = new Float32Array(totalVerts * 3);
    const outCol = new Float32Array(totalVerts * 3);
    let ptr = 0;
    for (const g of baked) {
      const p = g.getAttribute('position').array;
      const n = g.getAttribute('normal').array;
      const c = g.getAttribute('color').array;
      outPos.set(p, ptr);
      outNorm.set(n, ptr);
      outCol.set(c, ptr);
      ptr += p.length;
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
    out.setAttribute('color', new THREE.BufferAttribute(outCol, 3));
    out.computeBoundingSphere();
    return out;
  }

  function _buildJitteredBlob(rx, ry, rz, detail, colorHex, offset, seed = 0, shadeBottom = true) {
    // Polyhedron geometries in Three.js are unindexed by default; weld shared vertices first so normals smooth organically!
    const raw = new THREE.IcosahedronGeometry(1, detail);
    raw.deleteAttribute('normal');
    raw.deleteAttribute('uv');
    const geom = mergeVertices(raw, 1e-3);
    raw.dispose();
    const pos = geom.getAttribute('position');
    const col = new Float32Array(pos.count * 3);
    const base = new THREE.Color(colorHex);
    const tmpC = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ang = Math.atan2(z, x);
      const wobble = 1.0 + 0.16 * Math.sin(ang * 3.0 + seed * 1.7 + y * 2.2) + 0.09 * Math.cos(ang * 5.0 - seed * 2.3);
      const ySculpt = y < 0 ? y * 0.64 : y * (0.94 + 0.10 * Math.sin(ang * 2.0 + seed));
      pos.setXYZ(
        i,
        x * rx * wobble + offset[0],
        ySculpt * ry * (0.92 + 0.09 * Math.cos(ang * 4.0 + seed)) + offset[1],
        z * rz * wobble + offset[2]
      );
      const shade = shadeBottom ? THREE.MathUtils.clamp(0.74 + (y + 1.0) * 0.24, 0.70, 1.18) : 1.0;
      tmpC.copy(base).multiplyScalar(shade);
      col[i * 3] = tmpC.r;
      col[i * 3 + 1] = tmpC.g;
      col[i * 3 + 2] = tmpC.b;
    }
    geom.computeVertexNormals();
    geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geom;
  }

  function _mergeColoredGeoms(baked) {
    let totalVerts = 0;
    let totalIndices = 0;
    for (const g of baked) {
      const vc = g.getAttribute('position').count;
      totalVerts += vc;
      totalIndices += g.index ? g.index.count : vc;
    }
    const outPos = new Float32Array(totalVerts * 3);
    const outNorm = new Float32Array(totalVerts * 3);
    const outCol = new Float32Array(totalVerts * 3);
    const outIdx = new Uint32Array(totalIndices);
    let vPtr = 0;
    let iPtr = 0;
    let baseV = 0;
    for (const g of baked) {
      const p = g.getAttribute('position').array;
      const n = g.getAttribute('normal').array;
      const c = g.getAttribute('color').array;
      const vc = g.getAttribute('position').count;
      outPos.set(p, vPtr);
      outNorm.set(n, vPtr);
      outCol.set(c, vPtr);
      if (g.index) {
        const gi = g.index.array;
        for (let k = 0; k < gi.length; k++) outIdx[iPtr + k] = gi[k] + baseV;
        iPtr += gi.length;
      } else {
        for (let k = 0; k < vc; k++) outIdx[iPtr + k] = k + baseV;
        iPtr += vc;
      }
      vPtr += p.length;
      baseV += vc;
      g.dispose();
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
    merged.setAttribute('color', new THREE.BufferAttribute(outCol, 3));
    merged.setIndex(new THREE.BufferAttribute(outIdx, 1));
    merged.computeBoundingSphere();
    return merged;
  }

  function getMountainTreeAssets() {
    if (mountainTreeAssets) return mountainTreeAssets;
    const tpls = getBotanicalTreeTemplates();
    const { forestMat } = getBotanicalMaterials(envShaderUniforms);
    mountainTreeAssets = {
      pineGeom: tpls.mountainPine,
      oakGeom: tpls.mountainOak,
      firGeom: tpls.mountainFir,
      mat: forestMat
    };
    return mountainTreeAssets;
  }

  function populateMountainForest(chunkModel, maxTrees = 3000) {
    if (!chunkModel) return;
    const terrains = [];
    const exclusions = [];
    chunkModel.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      const nm = o.name || '';
      if (/(Roads?|Trails?|Bldgs|Building|Roofs?|Rooftop|Parking|Rails?|HanRiverWater|River|Water|Bridge|PalaceHalls|Landmarks|Gates|Arena|CityWall|Station|BulguksaHeritage|HahoeHeritage|HaeinsaHeritage|BuyeoHeritage)/i.test(nm)) {
        exclusions.push(o);
      } else if (/Terrain|NamsanHillBase/.test(nm)) {
        terrains.push(o);
      }
    });
    if (terrains.length === 0) return;

    const CELL = 4.2;
    const blocked = new Set();
    const markCell = (x, z, pad = 1) => {
      const gx = Math.round(x / CELL);
      const gz = Math.round(z / CELL);
      for (let dx = -pad; dx <= pad; dx++) {
        for (let dz = -pad; dz <= pad; dz++) {
          blocked.add((gx + dx + 8192) * 16384 + (gz + dz + 8192));
        }
      }
    };
    const isBlocked = (x, z) => {
      const gx = Math.round(x / CELL);
      const gz = Math.round(z / CELL);
      return blocked.has((gx + 8192) * 16384 + (gz + 8192));
    };

    chunkModel.updateMatrixWorld(true);
    const modelInv = chunkModel.matrixWorld.clone().invert();
    const relMat = new THREE.Matrix4();
    const pv0 = new THREE.Vector3();
    const pv1 = new THREE.Vector3();
    const pv2 = new THREE.Vector3();

    for (const ex of exclusions) {
      const pa = ex.geometry.getAttribute('position');
      if (!pa) continue;
      relMat.copy(modelInv).multiply(ex.matrixWorld);
      const rm = relMat.elements;
      const r0 = rm[0], r2 = rm[2], r4 = rm[4], r6 = rm[6], r8 = rm[8], r10 = rm[10], r12 = rm[12], r14 = rm[14];
      const pArr = pa.array;
      const pStride = pa.itemSize || 3;
      const idx = ex.geometry.getIndex();
      const idxArr = idx ? idx.array : null;
      const triCount = idxArr ? Math.floor(idxArr.length / 3) : Math.floor(pa.count / 3);
      for (let t = 0; t < triCount; t++) {
        const i0 = (idxArr ? idxArr[t * 3] : t * 3) * pStride;
        const i1 = (idxArr ? idxArr[t * 3 + 1] : t * 3 + 1) * pStride;
        const i2 = (idxArr ? idxArr[t * 3 + 2] : t * 3 + 2) * pStride;
        const x0 = r0 * pArr[i0] + r4 * pArr[i0 + 1] + r8 * pArr[i0 + 2] + r12;
        const z0 = r2 * pArr[i0] + r6 * pArr[i0 + 1] + r10 * pArr[i0 + 2] + r14;
        const x1 = r0 * pArr[i1] + r4 * pArr[i1 + 1] + r8 * pArr[i1 + 2] + r12;
        const z1 = r2 * pArr[i1] + r6 * pArr[i1 + 1] + r10 * pArr[i1 + 2] + r14;
        const x2 = r0 * pArr[i2] + r4 * pArr[i2 + 1] + r8 * pArr[i2 + 2] + r12;
        const z2 = r2 * pArr[i2] + r6 * pArr[i2 + 1] + r10 * pArr[i2 + 2] + r14;
        markCell((x0 + x1 + x2) / 3, (z0 + z1 + z2) / 3, 1);
        const maxSpan = Math.max(
          Math.hypot(x1 - x0, z1 - z0),
          Math.hypot(x2 - x1, z2 - z1),
          Math.hypot(x0 - x2, z0 - z2)
        );
        if (maxSpan > 6.0) {
          const subN = Math.min(5, Math.max(2, Math.ceil(maxSpan / (CELL * 2))));
          for (let ii = 0; ii <= subN; ii++) {
            for (let jj = 0; jj <= subN - ii; jj++) {
              const a = ii / subN;
              const b = jj / subN;
              const c = 1 - a - b;
              markCell(x0 * a + x1 * b + x2 * c, z0 * a + z1 * b + z2 * c, 1);
            }
          }
        }
        const edges = [[x0, z0, x1, z1], [x1, z1, x2, z2], [x2, z2, x0, z0]];
        for (const [ax, az, bx, bz] of edges) {
          const elen = Math.hypot(bx - ax, bz - az);
          const steps = Math.min(24, Math.max(2, Math.ceil(elen / 3.2)));
          for (let s = 0; s <= steps; s++) {
            const f = s / steps;
            markCell(ax + (bx - ax) * f, az + (bz - az) * f, 1);
          }
        }
      }
    }

    const hash2 = (x, z, seed = 0) => {
      const v = Math.sin(x * 12.9898 + z * 78.233 + seed * 37.719) * 43758.5453;
      return v - Math.floor(v);
    };

    const pines = [];
    const oaks = [];
    const firs = [];
    const v0 = new THREE.Vector3();
    const v1 = new THREE.Vector3();
    const v2 = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const norm = new THREE.Vector3();

    // Pass 1: Collect ALL eligible forest triangles across the ENTIRE terrain
    const forestTris = [];
    let totalWeightedArea = 0;
    const isKr = currentLandmarkId.startsWith('kr-') || currentLandmarkId.startsWith('jp-');
    const isSeoul = currentLandmarkId === 'seoul-tower';
    for (const ter of terrains) {
      const pa = ter.geometry.getAttribute('position');
      if (!pa) continue;
      relMat.copy(modelInv).multiply(ter.matrixWorld);
      const ca = ter.geometry.getAttribute('color');
      const idx = ter.geometry.getIndex();
      const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pa.count / 3);
      for (let t = 0; t < triCount; t++) {
        const i0 = idx ? idx.getX(t * 3) : t * 3;
        const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        v0.fromBufferAttribute(pa, i0).applyMatrix4(relMat);
        v1.fromBufferAttribute(pa, i1).applyMatrix4(relMat);
        v2.fromBufferAttribute(pa, i2).applyMatrix4(relMat);
        const avgY = (v0.y + v1.y + v2.y) / 3;
        if (avgY < -22) continue;

        let isForestTri = false;
        if (ca) {
          const avgR = (ca.getX(i0) + ca.getX(i1) + ca.getX(i2)) / 3;
          const avgG = (ca.getY(i0) + ca.getY(i1) + ca.getY(i2)) / 3;
          const avgB = (ca.getZ(i0) + ca.getZ(i1) + ca.getZ(i2)) / 3;
          isForestTri = (avgG > avgR * 1.02 && avgG > avgB * 1.03 && avgG > 0.15) || avgY > 44;
        } else {
          isForestTri = avgY > 46;
        }
        if (!isForestTri) continue;

        e1.subVectors(v1, v0);
        e2.subVectors(v2, v0);
        norm.crossVectors(e1, e2);
        const area2 = norm.length();
        if (area2 < 2.0) continue;
        const ny = Math.abs(norm.y) / area2;
        if (ny < 0.30) continue; // skip sheer vertical cliff faces

        const cx = (v0.x + v1.x + v2.x) / 3;
        const cz = (v0.z + v1.z + v2.z) / 3;
        const distC = Math.hypot(cx, cz);
        if (isSeoul && distC < 115 && avgY > 180) continue;
        // 산비탈·구릉지(경사/고지대)를 평지 초원보다 우선 밀집 식재하여 히가시야마·지방 산악 수관 밀도 강화
        const slopeHillBoost = (!isSeoul && (ny < 0.94 || avgY > 28)) ? 3.8 : (!isSeoul ? 0.42 : 1.0);
        const wDist = (isKr ? (distC < 650 ? 1.15 : (distC < 1100 ? 0.85 : 0.60)) : 1.0) * slopeHillBoost;
        const wArea = (area2 * 0.5) * wDist;
        if (!isBlocked(cx, cz)) totalWeightedArea += wArea;
        const hillPrio = (!isSeoul && (ny < 0.94 || avgY > 28)) ? 0.0 : 0.34;
        forestTris.push({
          x0: v0.x, y0: v0.y, z0: v0.z,
          x1: v1.x, y1: v1.y, z1: v1.z,
          x2: v2.x, y2: v2.y, z2: v2.z,
          cx, cz, wArea,
          isSlope: ny < 0.94 || avgY > 28,
          sortKey: hillPrio + hash2(cx, cz, 5) * 0.56 + Math.min(1.0, distC / 1100.0) * 0.18
        });
      }
    }

    // Distribute trees uniformly across ALL forest triangles without freezing load frames
    forestTris.sort((a, b) => a.sortKey - b.sortKey);
    const targetMax = isKr ? Math.min(5400, Math.round(maxTrees * 1.45)) : (isSeoul ? Math.min(3000, maxTrees) : Math.min(2800, maxTrees));
    const desiredSqM = isKr ? 26.0 : (isSeoul ? 44.0 : 50.0);
    const densityPerSqM = Math.min(1.0 / desiredSqM, (targetMax * 1.12) / Math.max(1.0, totalWeightedArea));

    for (const tri of forestTris) {
      if (pines.length + oaks.length + firs.length >= targetMax) break;
      const exactCount = tri.wArea * densityPerSqM;
      const count = Math.floor(exactCount) + (hash2(tri.cx, tri.cz, 1) < (exactCount % 1) ? 1 : 0);
      for (let k = 0; k < count; k++) {
        if (pines.length + oaks.length + firs.length >= targetMax) break;
        let u = hash2(tri.cx, tri.cz, k * 3 + 2);
        let v = hash2(tri.cx, tri.cz, k * 3 + 3);
        if (u + v > 1) {
          u = 1 - u;
          v = 1 - v;
        }
        const w = 1 - u - v;
        const px = tri.x0 * w + tri.x1 * u + tri.x2 * v;
        const py = tri.y0 * w + tri.y1 * u + tri.y2 * v;
        const pz = tri.z0 * w + tri.z1 * u + tri.z2 * v;
        if (py < (envShaderUniforms.uIsOceanHorizon.value > 0.5 ? 3.2 : -22)) continue;
        if (envShaderUniforms.uIsOceanHorizon.value > 0.5 && Math.min(tri.y0, tri.y1, tri.y2) < 1.6) continue;
        if (isSeoul && Math.hypot(px, pz) < 115 && py > 180) continue;
        if (isBlocked(px, pz)) continue;
        if (envShaderUniforms.uCircularMask.value > 0.5) {
          const wx = px * (chunkModel.scale?.x || 1) + (chunkModel.position?.x || 0);
          const wz = pz * (chunkModel.scale?.z || 1) + (chunkModel.position?.z || 0);
          const dRx = (wx - envShaderUniforms.uDioramaCenter.value.x) / Math.max(1, envShaderUniforms.uDioramaHalf.value.x);
          const dRz = (wz - envShaderUniforms.uDioramaCenter.value.y) / Math.max(1, envShaderUniforms.uDioramaHalf.value.y);
          const dR = (envShaderUniforms.uDioramaSquare.value > 0.5 ? Math.pow(dRx ** 4 + dRz ** 4, 0.25) * 0.88 : Math.hypot(dRx, dRz)) + (hash2(wx, wz, 29) - 0.5) * 0.14;
          const dLim = envShaderUniforms.uIsOceanHorizon.value > 0.5 ? 0.68 : 0.79;
          if (dR > dLim) continue;
        }
        if (currentLandmarkId === 'kr-hapcheon-haeinsa' && px > -48 && px < 32 && pz > -38 && pz < 38) continue;

        const hSel = hash2(px, pz, 9);
        const sc = (tri.isSlope ? 1.24 : 1.02) + hash2(px, pz, 11) * (tri.isSlope ? 1.25 : 0.95);
        const yaw = hash2(px, pz, 13) * Math.PI * 2;
        const item = { px, py: py - 0.5, pz, sc, yaw, tint: hash2(px, pz, 17) };
        if (hSel < 0.44) pines.push(item);
        else if (hSel < 0.84) oaks.push(item);
        else firs.push(item);
      }
    }

    const { pineGeom, oakGeom, firGeom, mat } = getMountainTreeAssets();
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const buildInst = (items, geom, isOak, name) => {
      if (items.length === 0) return;
      const inst = new THREE.InstancedMesh(geom, mat, items.length);
      inst.name = name;
      inst.userData.sharedTreeAsset = true;
      inst.castShadow = false;
      inst.receiveShadow = true;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        dummy.position.set(it.px, it.py, it.pz);
        dummy.rotation.set((it.tint - 0.5) * 0.11, it.yaw, (it.tint - 0.5) * 0.09);
        dummy.scale.set(it.sc * (0.9 + it.tint * 0.24), it.sc * (0.92 + (1 - it.tint) * 0.28), it.sc * (0.9 + it.tint * 0.24));
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        if (isOak && it.tint > 0.88) {
          col.setRGB(0.76, 0.62, 0.38); // Muted autumn oak/ginkgo highlight
        } else if (isOak && it.tint < 0.10) {
          col.setRGB(0.70, 0.48, 0.32); // Muted autumn maple russet accent
        } else {
          col.setRGB(0.84 + it.tint * 0.28, 0.90 + (1 - it.tint) * 0.24, 0.80 + it.tint * 0.20);
        }
        inst.setColorAt(i, col);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      chunkModel.add(inst);
    };
    buildInst(pines, pineGeom, false, 'SeoulMountainPines');
    buildInst(oaks, oakGeom, true, 'SeoulMountainOaks');
    buildInst(firs, firGeom, false, 'SeoulMountainFirs');
  }

  function getBuildingPbrMaps(matName, templateMap) {
    const flipY = templateMap ? !!templateMap.flipY : false;
    const key = `${matName}:pbr1:${flipY ? 1 : 0}`;
    if (buildingPbrMapCache.has(key)) return buildingPbrMapCache.get(key);

    const w = 512;
    const h = 512;
    const mkCanvas = () => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d');
      ctx.scale(0.5, 0.5);
      return [c, ctx];
    };
    const [rc, rctx] = mkCanvas();
    const [bc, bctx] = mkCanvas();

    if (matName === 'CityBuildingRoof') {
      const [mc, mctx] = mkCanvas();
      mctx.fillStyle = '#474c54';
      mctx.fillRect(0, 0, w, h);
      rctx.fillStyle = '#dcdcdc';
      rctx.fillRect(0, 0, w, h);
      bctx.fillStyle = '#888888';
      bctx.fillRect(0, 0, w, h);
      // Concrete aggregate gravel & expansion joints
      for (let i = 0; i < 64; i++) {
        const y = i * 8;
        mctx.fillStyle = i % 8 === 0 ? '#363b42' : '#50565f';
        mctx.fillRect(0, y, w, i % 8 === 0 ? 2 : 1);
        bctx.fillStyle = i % 8 === 0 ? '#585858' : '#969696';
        bctx.fillRect(0, y, w, 1);
      }
      for (let x = 0; x < w; x += 64) {
        mctx.fillStyle = '#383d44';
        mctx.fillRect(x, 0, 2, h);
        bctx.fillStyle = '#606060';
        bctx.fillRect(x, 0, 2, h);
      }
      // Subtle rooftop penthouse/helipad membrane panel border
      mctx.strokeStyle = '#6b7280';
      mctx.lineWidth = 6;
      mctx.strokeRect(18, 18, w - 36, h - 36);
      const wrapTex = (canvas, srgb) => {
        const t = new THREE.CanvasTexture(canvas);
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.userData.sharedTex = true;
        t.needsUpdate = true;
        return t;
      };
      const maps = { map: wrapTex(mc, true), roughnessMap: wrapTex(rc, false), bumpMap: wrapTex(bc, false), bumpScale: 0.22 };
      buildingPbrMapCache.set(key, maps);
      return maps;
    }

    if (matName === 'CityBuildingHanokRoof') {
      rctx.fillStyle = '#9a9a9a';
      rctx.fillRect(0, 0, w, h);
      bctx.fillStyle = '#646464';
      bctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 16) {
        bctx.fillStyle = '#dcdcdc';
        bctx.fillRect(x + 4, 0, 8, h);
      }
      for (let y = 0; y < h; y += 24) {
        bctx.fillStyle = '#323232';
        bctx.fillRect(0, y, w, 3);
      }
    } else if (matName === 'CityBuildingRetailGround') {
      rctx.fillStyle = '#c8c8c8';
      rctx.fillRect(0, 0, w, h);
      bctx.fillStyle = '#d4d4d4';
      bctx.fillRect(0, 0, w, h);
      const cw = w / 4;
      for (let col = 0; col < 4; col++) {
        rctx.fillStyle = '#202020';
        rctx.fillRect(col * cw + 8, 24, cw - 16, 316);
        bctx.fillStyle = '#3c3c3c';
        bctx.fillRect(col * cw + 8, 24, cw - 16, 316);
        rctx.fillStyle = '#484848';
        rctx.fillRect(col * cw + 6, 355, cw - 12, 90);
        bctx.fillStyle = '#f0f0f0';
        bctx.fillRect(col * cw + 6, 355, cw - 12, 90);
      }
    } else {
      const isGlassCurtain = ['CityBuildingCyan', 'CityBuildingObsidian', 'CityBuildingEmerald', 'CityBuildingSilverGrid', 'CityBuildingSkyGlass', 'CityBuildingGoldCurtain'].includes(matName);
      const isApt = matName === 'CityBuildingApt';
      const isBrick = matName === 'CityBuildingBrick';
      const isHanok = matName === 'CityBuildingHanok';
      const isConcMod = matName === 'CityBuildingConcreteMod';
      const cols = isGlassCurtain ? (matName === 'CityBuildingSkyGlass' ? 10 : 8) : isApt || isHanok || isConcMod ? 4 : isBrick || matName === 'CityBuildingSandstone' || matName === 'CityBuildingTerracotta' || matName === 'CityBuildingStucco' ? 6 : 8;
      const rows = isHanok ? 2 : isBrick || isConcMod ? 4 : (matName === 'CityBuildingStone' || matName === 'CityBuildingStucco') ? 6 : 8;
      const cw = w / cols;
      const ch = h / rows;

      rctx.fillStyle = isGlassCurtain ? '#a8a8a8' : '#e2e2e2';
      rctx.fillRect(0, 0, w, h);
      bctx.fillStyle = '#d8d8d8';
      bctx.fillRect(0, 0, w, h);

      for (let r = 0; r < rows; r++) {
        // Horizontal spandrel groove / stone course
        bctx.fillStyle = '#9a9a9a';
        bctx.fillRect(0, r * ch, w, 4);
        for (let col = 0; col < cols; col++) {
          const padX = isApt ? 14 : isBrick ? 18 : isHanok ? 26 : isConcMod ? 16 : isGlassCurtain ? 3 : 7;
          const padY = isApt ? 18 : isBrick ? 26 : isHanok ? 44 : 12;
          const x0 = col * cw + padX;
          const y0 = r * ch + padY;
          const ww = Math.max(4, cw - padX * 2);
          const wh = Math.max(4, ch - padY * 1.4);
          rctx.fillStyle = isGlassCurtain ? '#181818' : isHanok ? '#d2d2d2' : '#2a2a2a';
          rctx.fillRect(x0, y0, ww, wh);
          bctx.fillStyle = '#383838';
          bctx.fillRect(x0, y0, ww, wh);
          if (cw >= 48) {
            bctx.fillStyle = '#c4c4c4';
            bctx.fillRect(col * cw + cw * 0.5 - 1, y0, 2, wh);
            rctx.fillStyle = '#909090';
            rctx.fillRect(col * cw + cw * 0.5 - 1, y0, 2, wh);
          }
        }
      }
    }

    const wrapPbr = (canvas) => {
      const t = new THREE.CanvasTexture(canvas);
      t.colorSpace = THREE.NoColorSpace;
      t.wrapS = templateMap ? templateMap.wrapS : THREE.RepeatWrapping;
      t.wrapT = templateMap ? templateMap.wrapT : THREE.RepeatWrapping;
      t.flipY = flipY;
      t.userData.sharedTex = true;
      t.needsUpdate = true;
      return t;
    };
    const maps = { roughnessMap: wrapPbr(rc), bumpMap: wrapPbr(bc), bumpScale: 0.30 };
    buildingPbrMapCache.set(key, maps);
    return maps;
  }

  function enhanceCityBuildingMaterials(model, glbId = '') {
    if (!model) return;
    getBotanicalMaterials(envShaderUniforms);
    const allowSharedTex = glbId !== 'seoul-tower';
    model.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (allowSharedTex && m.map && m.map.name && m.map.name.startsWith('CityBuilding')) {
          const tKey = `${m.map.name}:${m.map.colorSpace}:${m.map.wrapS}:${m.map.wrapT}:${m.map.flipY ? 1 : 0}`;
          const cached = glbSharedTexCache.get(tKey);
          if (cached) {
            const dup = m.map;
            m.map = cached;
            if (dup !== cached && !dup.userData?.sharedTex) {
              dup.image?.close?.();
              dup.dispose();
            }
          } else {
            m.map.userData = { ...(m.map.userData || {}), sharedTex: true };
            glbSharedTexCache.set(tKey, m.map);
          }
        }
        const mn = m.name || '';
        if (mn === 'HanRiverWater' || mn === 'NeonPlazaWater' || /PondWater|Water$/i.test(mn)) {
          patchWaterShader(m);
          continue;
        }
        if (/Terrain|PlazaLawn|SeoulPlazaLawn|BusanSurroundLand/i.test(mn) || /Terrain|BusanSurroundLand/i.test(obj.name || '')) {
          patchTerrainShader(m, mn);
          continue;
        }
        if (/TreeCanop|Foliage|PineLeaf|OakLeaf/i.test(mn)) {
          if (obj.geometry && !obj.userData?.smoothedNormals) {
            obj.geometry.computeVertexNormals();
            obj.userData = { ...(obj.userData || {}), smoothedNormals: true };
          }
          patchFoliageShader(m);
          continue;
        }
        if (mn === 'RoadAsphalt' || mn === 'RoadMarking' || mn === 'TrailPath' || mn === 'TrailDirt' || mn === 'ParkingAsphalt' || mn === 'BridgeDeck' || mn === 'RailBallast' || mn === 'RailSleeper' || mn === 'RailSteel' || mn === 'PlatformConcrete' || mn === 'PlatformYellowLine' || mn === 'CatenarySteel' || mn === 'RoadCurbDetail' || mn === 'RoadLineDetail' || mn === 'RoadCenterLineDetail' || mn === 'RoadSidewalkDetail' || mn === 'RoadDeckConcrete' || mn === 'RoadSidewalk' || mn === 'RoadCurb') {
          m.polygonOffset = mn !== 'RoadSidewalk' && mn !== 'RoadCurb';
          m.polygonOffsetFactor = mn === 'RoadMarking' || mn === 'RoadLineDetail' || mn === 'RoadCenterLineDetail' ? -4 : -2;
          m.polygonOffsetUnits = mn === 'RoadMarking' || mn === 'RoadLineDetail' || mn === 'RoadCenterLineDetail' ? -8 : -4;
          patchRoadEdgeShader(m, mn);
          continue;
        }
        if (mn === 'RooftopEquipment' || mn === 'DarkSteel') {
          patchBuildingShader(m, mn);
          continue;
        }
        if (mn === 'FortressStone' || mn === 'PlazaPave' || mn === 'GraniteWarm' || mn === 'Granite') {
          const stoneMaps = getBuildingPbrMaps('CityBuildingStone', m.map);
          if (stoneMaps.map && !m.map) m.map = stoneMaps.map;
          if (stoneMaps.roughnessMap) m.roughnessMap = stoneMaps.roughnessMap;
          if (stoneMaps.bumpMap) { m.bumpMap = stoneMaps.bumpMap; m.bumpScale = 0.28; }
          m.color.setHex((mn === 'PlazaPave' || mn === 'Granite') ? 0x767168 : 0x80796e);
          m.roughness = 0.90;
          m.needsUpdate = true;
        }
        if (mn === 'TreeTrunk' || mn === 'ParkTreeTrunk') {
          patchFoliageShader(m);
          continue;
        }
        if (m.userData?.botanicalPatched || /^(UrbanBotanicalTreeMat|SeoulMountainForestMat)$/.test(mn)) continue;
        if (m.userData?.curtainWall) continue;
        if (!mn.startsWith('CityBuilding')) {
          patchDioramaClip(m, mn);
          continue;
        }
        if (m.userData?.pbrEnhanced || m.userData?.preserveEmissiveMap) {
          patchBuildingShader(m, mn);
          m.userData = { ...(m.userData || {}), pbrEnhanced: true };
          continue;
        }
        const isGlassTower = [
          'CityBuildingCyan', 'CityBuildingObsidian', 'CityBuildingEmerald',
          'CityBuildingSilverGrid', 'CityBuildingSkyGlass', 'CityBuildingGoldCurtain', 'ObsGlass'
        ].includes(mn);
        const isRetailGround = mn === 'CityBuildingRetailGround';
        const maps = getBuildingPbrMaps(mn, m.map);
        if (maps.map && !m.map) m.map = maps.map;
        if (maps.roughnessMap) {
          m.roughnessMap = maps.roughnessMap;
          if (mn === 'CityBuildingRoof') m.roughness = 0.92;
          else if (isGlassTower) {
            m.roughness = 0.20;
            m.metalness = Math.max(m.metalness || 0.45, 0.68);
          } else if (isRetailGround) {
            m.roughness = 0.34;
          } else m.roughness = Math.max(m.roughness || 0.5, 0.76);
        }
        m.envMapIntensity = isGlassTower ? 1.38 : isRetailGround ? 0.95 : 0.62;
        if (maps.bumpMap) {
          m.bumpMap = maps.bumpMap;
          m.bumpScale = maps.bumpScale || 0.28;
        }
        patchBuildingShader(m, mn);
        m.userData = { ...(m.userData || {}), pbrEnhanced: true };
        m.needsUpdate = true;
      }
    });
  }

  function createNightWindowEmissiveMap(matName, templateMap) {
    const flipY = templateMap ? !!templateMap.flipY : false;
    const cacheKey = `${matName}:v5:${flipY ? 1 : 0}`;
    if (nightWindowMapCache.has(cacheKey)) return nightWindowMapCache.get(cacheKey);

    const w = 512;
    const h = 512;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.scale(0.5, 0.5);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    if (matName === 'CityBuildingRetailGround') {
      // Soft warm 1st-floor shop windows & gentle signage
      const cols = 4;
      const cellW = w / cols;
      for (let col = 0; col < cols; col++) {
        const g = ctx.createLinearGradient(0, 170, 0, 480);
        g.addColorStop(0, '#d9be8b');
        g.addColorStop(1, '#b88332');
        ctx.fillStyle = g;
        ctx.fillRect(col * cellW + 12, 180, cellW - 24, 290);
        ctx.fillStyle = '#000000';
        for (let mx = col * cellW + 38; mx < (col + 1) * cellW - 12; mx += 38) {
          ctx.fillRect(mx, 180, 4, 290);
        }
        ctx.fillStyle = col % 2 === 0 ? '#8db7cf' : '#c7ad6f';
        ctx.fillRect(col * cellW + 18, 76, cellW - 36, 68);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = templateMap ? templateMap.wrapS : THREE.RepeatWrapping;
      tex.wrapT = templateMap ? templateMap.wrapT : THREE.RepeatWrapping;
      tex.flipY = flipY;
      tex.userData.sharedTex = true;
      tex.needsUpdate = true;
      nightWindowMapCache.set(cacheKey, tex);
      return tex;
    }

    if (matName === 'CityBuildingHanok') {
      const cols = 4;
      const rows = 2;
      const cw = w / cols;
      const ch = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let col = 0; col < cols; col++) {
          if ((r + col) % 2 === 0) {
            ctx.fillStyle = '#cca06a';
            ctx.fillRect(col * cw + 30, r * ch + 48, cw - 60, ch - 96);
          }
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = templateMap ? templateMap.wrapS : THREE.RepeatWrapping;
      tex.wrapT = templateMap ? templateMap.wrapT : THREE.RepeatWrapping;
      tex.flipY = flipY;
      tex.userData.sharedTex = true;
      tex.needsUpdate = true;
      nightWindowMapCache.set(cacheKey, tex);
      return tex;
    }

    const isApt = matName === 'CityBuildingApt';
    const isBrick = matName === 'CityBuildingBrick';
    const isStone = matName === 'CityBuildingStone' || matName === 'CityBuildingStucco';
    const isSandstone = matName === 'CityBuildingSandstone' || matName === 'CityBuildingTerracotta';
    const isConcMod = matName === 'CityBuildingConcreteMod';
    const isSky = matName === 'CityBuildingSkyGlass';
    const isInd = matName === 'CityBuildingIndustrial';
    const cols = isApt || isConcMod ? 8 : isBrick ? 8 : isSandstone || isStone ? 8 : isSky ? 12 : isInd ? 8 : 10;
    const rows = isBrick || isConcMod || isInd ? 6 : isStone ? 8 : 10;
    const cellW = w / cols;
    const cellH = h / rows;

    let seed = 11;
    for (let i = 0; i < matName.length; i++) seed = (seed * 31 + matName.charCodeAt(i)) % 997;

    const isOffice = !isApt && !isBrick;
    for (let row = 0; row < rows; row++) {
      const floorLitRatio = isOffice ? ((row + seed) % 3 === 0 ? 0.36 : 0.24) : 0.22;
      for (let col = 0; col < cols; col++) {
        const hash = Math.abs(Math.sin((row + 1) * 19.31 + (col + 1) * 47.17 + seed * 13.7)) % 1.0;
        if (hash > floorLitRatio) continue;

        const toneHash = Math.abs(Math.cos((row + 3) * 31.7 + (col + 2) * 17.3 + seed)) % 1.0;
        const dimScale = 0.55 + 0.45 * ((toneHash * 7.3) % 1.0);
        let topCol = '#c4ab7a';
        let botCol = '#9b7130';
        if (isApt || isBrick) {
          topCol = toneHash < 0.5 ? '#c7a268' : '#b88d5c';
          botCol = toneHash < 0.5 ? '#8f5d24' : '#96572d';
        } else {
          if (toneHash < 0.42) {
            topCol = '#9ab0c4';
            botCol = '#6f859a';
          } else if (toneHash < 0.72) {
            topCol = '#c7ad7a';
            botCol = '#987336';
          } else {
            topCol = '#84aac2';
            botCol = '#4c7b99';
          }
        }

        const padX = isApt ? 12 : isBrick ? 14 : isStone ? 8 : 5;
        const padTop = isApt ? 8 : isBrick ? 18 : 11;
        const padBot = isApt ? 14 : isBrick ? 18 : 8;
        const x0 = col * cellW + padX;
        const y0 = row * cellH + padTop;
        const winW = Math.max(4, cellW - padX * 2);
        const winH = Math.max(5, cellH - padTop - padBot);

        ctx.globalAlpha = dimScale;
        const grad = ctx.createLinearGradient(0, y0, 0, y0 + winH);
        grad.addColorStop(0, topCol);
        grad.addColorStop(1, botCol);
        ctx.fillStyle = grad;
        ctx.fillRect(x0, y0, winW, winH);
        ctx.globalAlpha = 1.0;
        if (cellW >= 40) {
          ctx.fillStyle = '#000000';
          ctx.fillRect(col * cellW + cellW * 0.5 - 1.2, y0, 2.4, winH);
        }
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = templateMap ? templateMap.wrapS : THREE.RepeatWrapping;
    tex.wrapT = templateMap ? templateMap.wrapT : THREE.RepeatWrapping;
    tex.flipY = flipY;
    tex.userData.sharedTex = true;
    tex.needsUpdate = true;
    nightWindowMapCache.set(cacheKey, tex);
    return tex;
  }

  function createRadialGlowTexture(innerRgba, midRgba) {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0, innerRgba);
    g.addColorStop(0.38, midRgba);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function mergeGeometriesSimple(geos) {
    let totalVerts = 0;
    let totalIdx = 0;
    for (const g of geos) {
      totalVerts += g.attributes.position.count;
      totalIdx += g.index ? g.index.count : g.attributes.position.count;
    }
    const pos = new Float32Array(totalVerts * 3);
    const norm = new Float32Array(totalVerts * 3);
    const idx = new Uint32Array(totalIdx);
    let vOff = 0;
    let iOff = 0;
    for (const g of geos) {
      const p = g.attributes.position;
      const n = g.attributes.normal;
      pos.set(p.array, vOff * 3);
      if (n) norm.set(n.array, vOff * 3);
      if (g.index) {
        const gi = g.index.array;
        for (let k = 0; k < gi.length; k++) idx[iOff + k] = gi[k] + vOff;
        iOff += gi.length;
      } else {
        for (let k = 0; k < p.count; k++) idx[iOff + k] = k + vOff;
        iOff += p.count;
      }
      vOff += p.count;
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    return out;
  }

  function buildSeoulStreetlightsAndTraffic(refModel, {
    SEOUL_STREETLIGHTS = [],
    SEOUL_TRAFFIC_ROUTES = [],
    SEOUL_TRAIN_ROUTES = [],
    SEOUL_BOAT_ROUTES = [],
    enableBanpoFountain = true
  }) {
    const group = new THREE.Group();
    group.name = 'SeoulStreetlightsAndTraffic';
    group.scale.copy(refModel.scale);
    group.position.copy(refModel.position);

    const dummy = new THREE.Object3D();
    dummy.rotation.order = 'YXZ'; // 방향(yaw)을 먼저, 그 다음 오르막 기울기(pitch)

    // 1. Real Streetlights along avenues & hillside roads (InstancedMesh)
    const lampCount = SEOUL_STREETLIGHTS.length;
    const poleGeo = new THREE.CylinderGeometry(0.10, 0.14, 7.2, 6);
    poleGeo.translate(0, 3.6, 0);
    const armGeo = new THREE.BoxGeometry(1.75, 0.14, 0.16);
    armGeo.translate(0.82, 7.08, 0);
    const poleAndArmGeo = mergeGeometriesSimple([poleGeo, armGeo]);

    const headGeo = new THREE.BoxGeometry(0.95, 0.28, 0.48);
    headGeo.translate(1.52, 7.02, 0);

    const bulbHaloGeo = new THREE.PlaneGeometry(4.2, 4.2);
    bulbHaloGeo.rotateX(-Math.PI / 2);
    bulbHaloGeo.translate(1.52, 6.85, 0);

    const poolGeo = new THREE.PlaneGeometry(10.5, 10.5);
    poolGeo.rotateX(-Math.PI / 2);
    poolGeo.translate(1.6, 0.45, 0);

    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.72 });
    const headMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1 });
    const bulbHaloTex = createRadialGlowTexture('rgba(255, 226, 175, 0.42)', 'rgba(235, 168, 76, 0.14)');
    const bulbHaloMat = new THREE.MeshBasicMaterial({
      map: bulbHaloTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    const poolTex = createRadialGlowTexture('rgba(242, 198, 122, 0.22)', 'rgba(218, 148, 52, 0.06)');
    const poolMat = new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });

    const poleInst = new THREE.InstancedMesh(poleAndArmGeo, poleMat, Math.max(1, lampCount));
    const headInst = new THREE.InstancedMesh(headGeo, headMat, Math.max(1, lampCount));
    const bulbHaloInst = new THREE.InstancedMesh(bulbHaloGeo, bulbHaloMat, Math.max(1, lampCount));
    const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, Math.max(1, lampCount));
    poleInst.frustumCulled = false;
    headInst.frustumCulled = false;
    bulbHaloInst.frustumCulled = false;
    poolInst.frustumCulled = false;

    for (let i = 0; i < lampCount; i++) {
      const [lx, ly, lz, yaw] = SEOUL_STREETLIGHTS[i];
      dummy.position.set(lx, ly, lz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleInst.setMatrixAt(i, dummy.matrix);
      headInst.setMatrixAt(i, dummy.matrix);
      bulbHaloInst.setMatrixAt(i, dummy.matrix);
      poolInst.setMatrixAt(i, dummy.matrix);
    }
    poleInst.instanceMatrix.needsUpdate = true;
    headInst.instanceMatrix.needsUpdate = true;
    bulbHaloInst.instanceMatrix.needsUpdate = true;
    poolInst.instanceMatrix.needsUpdate = true;
    if (lampCount > 0) group.add(poleInst, headInst, bulbHaloInst, poolInst);

    // 2. Animated Seoul Vehicles (Cars, Taxis & Blue/Green Buses) with Headlights & Taillights
    const parsedRoutes = SEOUL_TRAFFIC_ROUTES.map((pts) => {
      const cum = [0];
      for (let i = 0; i < pts.length - 1; i++) {
        const dx = pts[i + 1][0] - pts[i][0];
        const dy = pts[i + 1][1] - pts[i][1];
        const dz = pts[i + 1][2] - pts[i][2];
        cum.push(cum[i] + Math.hypot(dx, dy, dz));
      }
      const totalLen = Math.max(1, cum[cum.length - 1]);
      const first = pts[0];
      const last = pts[pts.length - 1];
      const closed = Math.hypot(last[0] - first[0], last[1] - first[1], last[2] - first[2]) < 2;
      return { pts, cum, totalLen, closed };
    });

    const vehicles = [];
    const carColors = [0xf1f5f9, 0x94a3b8, 0x1e293b, 0xf97316, 0x1d4ed8, 0x991b1b];
    const busColors = [0x2563eb, 0x16a34a];
    for (let rIdx = 0; rIdx < parsedRoutes.length; rIdx++) {
      const route = parsedRoutes[rIdx];
      const isExpressway = route.totalLen > 2400;
      // 광화문광장 옆 세종대로: 예전엔 버스가 길에 박혀 서 있던 자리 → 달리는 버스를 더 자주
      const isSejongro = enableBanpoFountain && route.pts.some((p) => p[0] > -1080 && p[0] < -860 && p[2] < -2100 && p[2] > -2680);
      const countOnRoute = isSejongro
        ? Math.max(6, Math.min(90, Math.round(route.totalLen / 85)))
        : Math.max(3, Math.min(isExpressway ? 85 : 14, Math.round(route.totalLen / 165)));
      for (let k = 0; k < countOnRoute; k++) {
        const isBus = (k === 0 && rIdx < 12) || (rIdx % 3 === 0 && k % 4 === 2) || (isSejongro && k % 3 === 1);
        vehicles.push({
          route,
          isBus,
          colorHex: isBus ? busColors[(rIdx + k) % busColors.length] : carColors[(rIdx * 5 + k * 3) % carColors.length],
          offset: (k / countOnRoute) * route.totalLen,
          // 같은 차로를 달리는 차끼리는 속도가 같아야 앞차를 뚫고 지나가지 않음
          speed: isExpressway ? 18.5 + (rIdx % 4) * 1.6 : 10.5 + (rIdx % 4) * 1.4
        });
      }
    }

    const sedans = vehicles.filter((v) => !v.isBus);
    const buses = vehicles.filter((v) => v.isBus);
    const totalVeh = vehicles.length;

    const sedanBodyGeo = new THREE.BoxGeometry(1.86, 0.72, 4.3);
    sedanBodyGeo.translate(0, 0.56, 0);
    const sedanCabGeo = new THREE.BoxGeometry(1.56, 0.52, 2.2);
    sedanCabGeo.translate(0, 1.08, -0.15);
    const busBodyGeo = new THREE.BoxGeometry(2.46, 2.75, 9.2);
    busBodyGeo.translate(0, 1.56, 0);

    const busWinGeo = new THREE.BoxGeometry(2.5, 0.92, 8.7); // 옆 창문 띠와 앞유리
    busWinGeo.translate(0, 2.0, 0.27);

    const hlLeft = new THREE.BoxGeometry(0.44, 0.28, 0.26);
    hlLeft.translate(-0.62, 0.62, 0);
    const hlRight = new THREE.BoxGeometry(0.44, 0.28, 0.26);
    hlRight.translate(0.62, 0.62, 0);
    const headlightPairGeo = mergeGeometriesSimple([hlLeft, hlRight]);

    const tlLeft = new THREE.BoxGeometry(0.48, 0.26, 0.26);
    tlLeft.translate(-0.64, 0.70, 0);
    const tlRight = new THREE.BoxGeometry(0.48, 0.26, 0.26);
    tlRight.translate(0.64, 0.70, 0);
    const taillightPairGeo = mergeGeometriesSimple([tlLeft, tlRight]);

    const beamGeo = new THREE.PlaneGeometry(5.6, 12.5);
    beamGeo.rotateX(-Math.PI / 2);
    beamGeo.translate(0, 0.45, 6.0);

    const tailGlowGeo = new THREE.PlaneGeometry(4.6, 4.6);
    tailGlowGeo.rotateX(-Math.PI / 2);
    tailGlowGeo.translate(0, 0.48, -1.6);

    const vehPaintMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, metalness: 0.45 });
    const vehGlassMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.15, metalness: 0.85 });
    const busPaintMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.36, metalness: 0.25 });
    const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
    const taillightMat = new THREE.MeshBasicMaterial({ color: 0xff2d2d });
    const beamTex = createRadialGlowTexture('rgba(255, 245, 215, 0.38)', 'rgba(248, 220, 165, 0.12)');
    const beamMat = new THREE.MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    const tailGlowTex = createRadialGlowTexture('rgba(248, 72, 72, 0.36)', 'rgba(220, 56, 56, 0.12)');
    const tailGlowMat = new THREE.MeshBasicMaterial({
      map: tailGlowTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });

    const sedanMesh = new THREE.InstancedMesh(sedanBodyGeo, vehPaintMat, Math.max(1, sedans.length));
    const sedanCabMesh = new THREE.InstancedMesh(sedanCabGeo, vehGlassMat, Math.max(1, sedans.length));
    const busMesh = new THREE.InstancedMesh(busBodyGeo, busPaintMat, Math.max(1, buses.length));
    const busWinMesh = new THREE.InstancedMesh(busWinGeo, vehGlassMat, Math.max(1, buses.length));
    const hlMesh = new THREE.InstancedMesh(headlightPairGeo, headlightMat, Math.max(1, totalVeh));
    const tlMesh = new THREE.InstancedMesh(taillightPairGeo, taillightMat, Math.max(1, totalVeh));
    const beamMesh = new THREE.InstancedMesh(beamGeo, beamMat, Math.max(1, totalVeh));
    const tailGlowMesh = new THREE.InstancedMesh(tailGlowGeo, tailGlowMat, Math.max(1, totalVeh));

    [sedanMesh, sedanCabMesh, busMesh, busWinMesh, hlMesh, tlMesh, beamMesh, tailGlowMesh].forEach((im) => {
      im.frustumCulled = false;
    });

    const tmpCol = new THREE.Color();
    sedans.forEach((v, i) => sedanMesh.setColorAt(i, tmpCol.setHex(v.colorHex)));
    buses.forEach((v, i) => busMesh.setColorAt(i, tmpCol.setHex(v.colorHex)));
    if (sedans.length > 0 && sedanMesh.instanceColor) sedanMesh.instanceColor.needsUpdate = true;
    if (buses.length > 0 && busMesh.instanceColor) busMesh.instanceColor.needsUpdate = true;

    if (sedans.length > 0) group.add(sedanMesh, sedanCabMesh);
    if (buses.length > 0) group.add(busMesh, busWinMesh);
    if (totalVeh > 0) group.add(hlMesh, tlMesh, beamMesh, tailGlowMesh);

    // 3. Articulated Multi-Car Seoul Trains (KTX-1, KTX-Sancheon, ITX, Metro Line 1, Gyeongui, Mugunghwa, AREX)
    const CAR_SPACING = 18.4;
    const TRAIN_LIVERY = {
      ktx1: { body: 0xeef2f7, stripe: 0x1d4ed8 },
      ktx_sc: { body: 0xf1f5f9, stripe: 0x0284c7 },
      itx: { body: 0xe2e8f0, stripe: 0xdc2626 },
      metro1: { body: 0xdbeafe, stripe: 0x0369a1 },
      metro2: { body: 0xe2e8f0, stripe: 0x16a34a },
      metro3: { body: 0xf1f5f9, stripe: 0xea580c },
      metro4: { body: 0xe2e8f0, stripe: 0x0284c7 },
      metro7: { body: 0xe2e8f0, stripe: 0x4d7c0f },
      gyeongui: { body: 0xe2e8f0, stripe: 0x0d9488 },
      mugunghwa: { body: 0xf1f5f9, stripe: 0xb91c1c },
      arex: { body: 0xf8fafc, stripe: 0xea580c }
    };

    const parsedTrains = (SEOUL_TRAIN_ROUTES || []).map((tr) => {
      const cum = [0];
      for (let i = 0; i < tr.pts.length - 1; i++) {
        const dx = tr.pts[i + 1][0] - tr.pts[i][0];
        const dy = tr.pts[i + 1][1] - tr.pts[i][1];
        const dz = tr.pts[i + 1][2] - tr.pts[i][2];
        cum.push(cum[i] + Math.hypot(dx, dy, dz));
      }
      const totalLen = Math.max(80, cum[cum.length - 1]);
      const cars = Math.max(3, tr.cars || 5);
      const trainSpan = (cars - 1) * CAR_SPACING;
      const travelLen = Math.max(20, totalLen - trainSpan);
      return {
        route: { pts: tr.pts, cum, totalLen },
        livery: TRAIN_LIVERY[tr.livery] || TRAIN_LIVERY.ktx1,
        speed: tr.speed || 26,
        cars,
        travelLen,
        initOffset: THREE.MathUtils.clamp(tr.initDist || 0, 0, travelLen)
      };
    });

    const totalTrainCars = parsedTrains.reduce((acc, tr) => acc + tr.cars, 0);
    const totalTrains = parsedTrains.length;

    const trainBodyGeo = new THREE.BoxGeometry(3.04, 3.05, 17.4);
    trainBodyGeo.translate(0, 1.88, 0);
    const trainStripeGeo = new THREE.BoxGeometry(3.12, 0.72, 17.0);
    trainStripeGeo.translate(0, 1.45, 0);
    const trainWinGeo = new THREE.BoxGeometry(3.10, 0.88, 16.0);
    trainWinGeo.translate(0, 2.52, 0);
    const trainRoofGeo = new THREE.BoxGeometry(2.68, 0.42, 16.8);
    trainRoofGeo.translate(0, 3.58, 0);
    const trainBogieGeo = new THREE.BoxGeometry(2.75, 0.45, 15.8);
    trainBogieGeo.translate(0, 0.28, 0);

    const trainHlLeft = new THREE.BoxGeometry(0.55, 0.34, 0.35);
    trainHlLeft.translate(-0.78, 1.42, 0);
    const trainHlRight = new THREE.BoxGeometry(0.55, 0.34, 0.35);
    trainHlRight.translate(0.78, 1.42, 0);
    const trainHlGeo = mergeGeometriesSimple([trainHlLeft, trainHlRight]);

    const trainBeamGeo = new THREE.PlaneGeometry(9.0, 26.0);
    trainBeamGeo.rotateX(-Math.PI / 2);
    trainBeamGeo.translate(0, 0.65, 13.0);

    const trainBodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.30, metalness: 0.48 });
    const trainStripeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.34, metalness: 0.28 });
    const trainWinMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.16,
      metalness: 0.80,
      emissive: new THREE.Color(0xfef08a),
      emissiveIntensity: 0.08
    });
    const trainRoofMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.45 });
    const trainBogieMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.35 });
    const trainHlMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
    const trainTlMat = new THREE.MeshBasicMaterial({ color: 0xff2d2d });
    const trainBeamMat = new THREE.MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });

    const trBodyInst = new THREE.InstancedMesh(trainBodyGeo, trainBodyMat, Math.max(1, totalTrainCars));
    const trStripeInst = new THREE.InstancedMesh(trainStripeGeo, trainStripeMat, Math.max(1, totalTrainCars));
    const trWinInst = new THREE.InstancedMesh(trainWinGeo, trainWinMat, Math.max(1, totalTrainCars));
    const trRoofInst = new THREE.InstancedMesh(trainRoofGeo, trainRoofMat, Math.max(1, totalTrainCars));
    const trBogieInst = new THREE.InstancedMesh(trainBogieGeo, trainBogieMat, Math.max(1, totalTrainCars));
    const trHlInst = new THREE.InstancedMesh(trainHlGeo, trainHlMat, Math.max(1, totalTrains));
    const trTlInst = new THREE.InstancedMesh(trainHlGeo, trainTlMat, Math.max(1, totalTrains));
    const trBeamInst = new THREE.InstancedMesh(trainBeamGeo, trainBeamMat, Math.max(1, totalTrains));

    [trBodyInst, trStripeInst, trWinInst, trRoofInst, trBogieInst, trHlInst, trTlInst, trBeamInst].forEach((im) => {
      im.frustumCulled = false;
    });

    let cInitIdx = 0;
    for (const tr of parsedTrains) {
      for (let k = 0; k < tr.cars; k++) {
        trBodyInst.setColorAt(cInitIdx, tmpCol.setHex(tr.livery.body));
        trStripeInst.setColorAt(cInitIdx, tmpCol.setHex(tr.livery.stripe));
        cInitIdx++;
      }
    }
    if (trBodyInst.instanceColor) trBodyInst.instanceColor.needsUpdate = true;
    if (trStripeInst.instanceColor) trStripeInst.instanceColor.needsUpdate = true;

    if (totalTrainCars > 0) {
      group.add(trBodyInst, trStripeInst, trWinInst, trRoofInst, trBogieInst, trHlInst, trTlInst, trBeamInst);
    }

    // 4. Animated Han River Vessels (이랜드크루즈 Excursion Ships & 한강버스 Catamarans)
    const parsedBoatRoutes = (SEOUL_BOAT_ROUTES || []).map((br) => {
      const cum = [0];
      for (let i = 0; i < br.pts.length - 1; i++) {
        const dx = br.pts[i + 1][0] - br.pts[i][0];
        const dy = br.pts[i + 1][1] - br.pts[i][1];
        const dz = br.pts[i + 1][2] - br.pts[i][2];
        cum.push(cum[i] + Math.hypot(dx, dy, dz));
      }
      const totalLen = Math.max(200, cum[cum.length - 1]);
      return { pts: br.pts, cum, totalLen, kind: br.kind || 'waterbus', speed: br.speed || 15, ships: br.ships || 2 };
    });

    const cruises = [];
    const waterbuses = [];
    parsedBoatRoutes.forEach((br, rIdx) => {
      for (let k = 0; k < br.ships; k++) {
        const spec = {
          route: br,
          speed: br.speed * (0.94 + ((rIdx + k) % 3) * 0.05),
          initOffset: (k / br.ships) * br.totalLen + (rIdx * 0.17) * br.totalLen,
          phase: rIdx * 2.1 + k * 1.47
        };
        if (br.kind === 'cruise') cruises.push(spec);
        else waterbuses.push(spec);
      }
    });

    // Build Eland Cruise geometry (52m multi-deck dinner cruise)
    const cHullBox = new THREE.BoxGeometry(11.6, 3.0, 42.0);
    cHullBox.translate(0, 1.25, -4.0);
    const cBowCone = new THREE.CylinderGeometry(0.25, 6.9, 13.0, 4);
    cBowCone.rotateY(Math.PI / 4);
    cBowCone.rotateX(Math.PI / 2);
    cBowCone.scale(1.18, 0.31, 1.0);
    cBowCone.translate(0, 1.25, 22.8);
    const cHullGeo = mergeGeometriesSimple([cHullBox, cBowCone]);

    const cDeckMain = new THREE.BoxGeometry(10.6, 2.75, 35.0);
    cDeckMain.translate(0, 4.05, -2.5);
    const cDeckTop = new THREE.BoxGeometry(8.2, 2.05, 19.0);
    cDeckTop.translate(0, 6.35, 3.5);
    const cFunnel = new THREE.BoxGeometry(2.6, 2.4, 4.2);
    cFunnel.translate(0, 6.5, -13.5);
    const cDeckGeo = mergeGeometriesSimple([cDeckMain, cDeckTop, cFunnel]);

    const cWinLower = new THREE.BoxGeometry(10.9, 1.35, 32.0);
    cWinLower.translate(0, 4.15, -2.2);
    const cWinBridge = new THREE.BoxGeometry(8.5, 1.05, 11.5);
    cWinBridge.translate(0, 6.5, 6.2);
    const cWinGeo = mergeGeometriesSimple([cWinLower, cWinBridge]);

    // Build Hangang WaterBus catamaran geometry (26m aerodynamic express catamaran)
    const wbPontoonsL = new THREE.BoxGeometry(2.1, 1.65, 25.0);
    wbPontoonsL.translate(-2.75, 0.65, 0);
    const wbPontoonsR = new THREE.BoxGeometry(2.1, 1.65, 25.0);
    wbPontoonsR.translate(2.75, 0.65, 0);
    const wbBridgeDeck = new THREE.BoxGeometry(7.8, 1.15, 21.5);
    wbBridgeDeck.translate(0, 1.65, -0.5);
    const wbHullGeo = mergeGeometriesSimple([wbPontoonsL, wbPontoonsR, wbBridgeDeck]);

    const wbRoofGeo = new THREE.BoxGeometry(7.3, 0.65, 18.8);
    wbRoofGeo.translate(0, 3.85, -1.0);
    const wbWinGeo = new THREE.BoxGeometry(7.6, 1.3, 17.5);
    wbWinGeo.translate(0, 2.95, 0.4);

    // Subtle wake planes trailing astern
    const wakeTex = createRadialGlowTexture('rgba(241, 245, 249, 0.72)', 'rgba(186, 230, 253, 0.25)');
    const cWakeGeo = new THREE.PlaneGeometry(17.5, 58.0);
    cWakeGeo.rotateX(-Math.PI / 2);
    cWakeGeo.translate(0, 0.16, -24.0);
    const wbWakeGeo = new THREE.PlaneGeometry(11.5, 36.0);
    wbWakeGeo.rotateX(-Math.PI / 2);
    wbWakeGeo.translate(0, 0.15, -15.5);

    const boatNavBowl = new THREE.BoxGeometry(1.1, 0.5, 0.9);
    boatNavBowl.translate(0, 0, 0);

    const cHullMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.42 });
    const cDeckMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28, metalness: 0.18 });
    const cWinMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      roughness: 0.15,
      metalness: 0.6,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 0.14
    });
    const wbHullMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.36, metalness: 0.30 });
    const wbRoofMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.34,
      metalness: 0.35,
      emissive: new THREE.Color(0x0f172a),
      emissiveIntensity: 0
    });
    const wbWinMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.16,
      metalness: 0.58,
      emissive: new THREE.Color(0xfde68a),
      emissiveIntensity: 0.06
    });
    const wakeMat = new THREE.MeshBasicMaterial({
      map: wakeTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const boatNavMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });

    const cHullInst = new THREE.InstancedMesh(cHullGeo, cHullMat, Math.max(1, cruises.length));
    const cDeckInst = new THREE.InstancedMesh(cDeckGeo, cDeckMat, Math.max(1, cruises.length));
    const cWinInst = new THREE.InstancedMesh(cWinGeo, cWinMat, Math.max(1, cruises.length));
    const cWakeInst = new THREE.InstancedMesh(cWakeGeo, wakeMat, Math.max(1, cruises.length));
    const wbHullInst = new THREE.InstancedMesh(wbHullGeo, wbHullMat, Math.max(1, waterbuses.length));
    const wbRoofInst = new THREE.InstancedMesh(wbRoofGeo, wbRoofMat, Math.max(1, waterbuses.length));
    const wbWinInst = new THREE.InstancedMesh(wbWinGeo, wbWinMat, Math.max(1, waterbuses.length));
    const wbWakeInst = new THREE.InstancedMesh(wbWakeGeo, wakeMat, Math.max(1, waterbuses.length));
    const boatNavInst = new THREE.InstancedMesh(boatNavBowl, boatNavMat, Math.max(1, cruises.length + waterbuses.length));

    [cHullInst, cDeckInst, cWinInst, cWakeInst, wbHullInst, wbRoofInst, wbWinInst, wbWakeInst, boatNavInst].forEach((im) => {
      im.frustumCulled = false;
    });
    if (cruises.length > 0) group.add(cHullInst, cDeckInst, cWinInst, cWakeInst);
    if (waterbuses.length > 0) group.add(wbHullInst, wbRoofInst, wbWinInst, wbWakeInst);
    if (cruises.length + waterbuses.length > 0) group.add(boatNavInst);

    // 3. Animated Banpo Bridge Moonlight Rainbow Fountain (twin 900m rainbow water-arc curtains)
    const bp0x = 519.065;
    const bp0z = 3499.277;
    const bp1x = 823.066;
    const bp1z = 4354.180;
    const bdx = bp1x - bp0x;
    const bdz = bp1z - bp0z;
    const bLen = Math.hypot(bdx, bdz) || 1;
    const bnx = -bdz / bLen;
    const bnz = bdx / bLen;
    const NOZZLES = 96;
    const DROPS_PER_NOZ = 38;
    const FOUNTAIN_COUNT = NOZZLES * 2 * DROPS_PER_NOZ;
    const fPos = new Float32Array(FOUNTAIN_COUNT * 3);
    const fCol = new Float32Array(FOUNTAIN_COUNT * 3);
    const fMeta = new Float32Array(FOUNTAIN_COUNT * 5); // baseX, baseZ, side, frac, phase
    let fPtr = 0;
    for (let ni = 0; ni < NOZZLES; ni++) {
      const frac = 0.04 + (ni / (NOZZLES - 1)) * 0.92;
      const cx = bp0x + bdx * frac;
      const cz = bp0z + bdz * frac;
      for (const side of [-1, 1]) {
        for (let di = 0; di < DROPS_PER_NOZ; di++) {
          fMeta[fPtr * 5 + 0] = cx;
          fMeta[fPtr * 5 + 1] = cz;
          fMeta[fPtr * 5 + 2] = side;
          fMeta[fPtr * 5 + 3] = frac;
          fMeta[fPtr * 5 + 4] = (di / DROPS_PER_NOZ) + ((ni * 0.37) % 1.0);
          fPtr++;
        }
      }
    }
    const fountainGeo = new THREE.BufferGeometry();
    const fPosAttr = new THREE.BufferAttribute(fPos, 3);
    const fColAttr = new THREE.BufferAttribute(fCol, 3);
    fPosAttr.setUsage(THREE.DynamicDrawUsage);
    fColAttr.setUsage(THREE.DynamicDrawUsage);
    fountainGeo.setAttribute('position', fPosAttr);
    fountainGeo.setAttribute('color', fColAttr);
    const fountainTex = createRadialGlowTexture('rgba(255, 255, 255, 0.96)', 'rgba(255, 255, 255, 0.15)');
    const fountainMat = new THREE.PointsMaterial({
      size: 6.2,
      map: fountainTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true
    });
    const fountainPoints = new THREE.Points(fountainGeo, fountainMat);
    fountainPoints.frustumCulled = false;
    if (enableBanpoFountain) group.add(fountainPoints);
    let fountainNight = false;

    function writeHslToBuf(arr, idx, h, s, l) {
      const hue = ((h % 1) + 1) % 1;
      const c = (1 - Math.abs(2 * l - 1)) * s;
      const x = c * (1 - Math.abs(((hue * 6) % 2) - 1));
      const m = l - c * 0.5;
      let r = 0, g = 0, b = 0;
      const seg = Math.floor(hue * 6);
      if (seg === 0) { r = c; g = x; }
      else if (seg === 1) { r = x; g = c; }
      else if (seg === 2) { g = c; b = x; }
      else if (seg === 3) { g = x; b = c; }
      else if (seg === 4) { r = x; b = c; }
      else { r = c; b = x; }
      arr[idx] = r + m;
      arr[idx + 1] = g + m;
      arr[idx + 2] = b + m;
    }

    landmarkGroup.add(group);

    function sampleRouteAt(route, dist) {
      const { pts, cum, totalLen } = route;
      const d = ((dist % totalLen) + totalLen) % totalLen;
      // 지금 달리는 구간을 반씩 좁혀 찾음 (긴 노선에서 처음부터 훑지 않게)
      let seg = 0;
      let hi = cum.length - 2;
      while (seg < hi) {
        const mid = (seg + hi) >> 1;
        if (d <= cum[mid + 1]) hi = mid;
        else seg = mid + 1;
      }
      const span = Math.max(0.01, cum[seg + 1] - cum[seg]);
      const f = THREE.MathUtils.clamp((d - cum[seg]) / span, 0, 1);
      const a = pts[seg];
      const b = pts[seg + 1];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const dz = b[2] - a[2];
      const horizontal = Math.hypot(dx, dz);
      return {
        x: a[0] + dx * f,
        y: a[1] + dy * f,
        z: a[2] + dz * f,
        yaw: Math.atan2(dx, dz),
        pitch: -Math.atan2(dy, horizontal),
        dist: d
      };
    }

    // 가벼운 모드: 화면에 보이는 가까운 차만 채워 그림. 안 보이는 차는 0.3초에 한 번만 자리를 확인함
    const VEH_FAR = 1500;
    const vehEye = new THREE.Vector3();
    const vehLook = new THREE.Vector3();
    let vehFrame = 0;
    const vehPaint = TV_LITE ? vehicles.map((v) => new THREE.Color(v.colorHex)) : null;
    function vehHidden(v, i, t) {
      const k = group.scale.x || 1;
      if (v.away && (i + vehFrame) % 9) return true;
      const pose = sampleRouteAt(v.route, v.offset + t * v.speed);
      const dx = pose.x * k + group.position.x - vehEye.x;
      const dy = pose.y * k + group.position.y - vehEye.y;
      const dz = pose.z * k + group.position.z - vehEye.z;
      const d = Math.hypot(dx, dy, dz);
      v.pose = pose;
      v.away = d > VEH_FAR || (d > 40 && dx * vehLook.x + dy * vehLook.y + dz * vehLook.z < d * 0.55);
      return v.away;
    }

    function updateVehicles(t) {
      if (totalVeh > 0) {
        let sIdx = 0;
        let bIdx = 0;
        let shown = 0;
        if (TV_LITE) {
          vehFrame++;
          vehEye.copy(camera.position);
          camera.getWorldDirection(vehLook);
        }
        for (let n = 0; n < vehicles.length; n++) {
          const v = vehicles[n];
          if (TV_LITE && vehHidden(v, n, t)) continue;
          const i = shown++;
          const pose = TV_LITE ? v.pose : sampleRouteAt(v.route, v.offset + t * v.speed);
          const fadeDist = Math.min(pose.dist, v.route.totalLen - pose.dist);
          let fade = v.route.closed ? 1 : THREE.MathUtils.clamp(fadeDist / 25, 0, 1);
          fade = fade * fade * (3 - 2 * fade);
          const cosPitch = Math.cos(pose.pitch);
          const fx = Math.sin(pose.yaw) * cosPitch;
          const fy = -Math.sin(pose.pitch);
          const fz = Math.cos(pose.yaw) * cosPitch;

          dummy.position.set(pose.x, pose.y, pose.z);
          dummy.rotation.set(pose.pitch, pose.yaw, 0);
          dummy.scale.set(fade, fade, fade);
          dummy.updateMatrix();
          if (TV_LITE) v.isBus ? busMesh.setColorAt(bIdx, vehPaint[n]) : sedanMesh.setColorAt(sIdx, vehPaint[n]);
          if (v.isBus) {
            busWinMesh.setMatrixAt(bIdx, dummy.matrix);
            busMesh.setMatrixAt(bIdx++, dummy.matrix);
          } else {
            sedanMesh.setMatrixAt(sIdx, dummy.matrix);
            sedanCabMesh.setMatrixAt(sIdx, dummy.matrix);
            sIdx++;
          }

          const halfLen = v.isBus ? 4.74 : 2.26;
          const lightY = v.isBus ? 0.35 : 0.0;
          dummy.position.set(pose.x + fx * halfLen, pose.y + fy * halfLen + lightY, pose.z + fz * halfLen);
          dummy.updateMatrix();
          hlMesh.setMatrixAt(i, dummy.matrix);

          dummy.position.set(pose.x - fx * halfLen, pose.y - fy * halfLen + lightY, pose.z - fz * halfLen);
          dummy.updateMatrix();
          tlMesh.setMatrixAt(i, dummy.matrix);
          tailGlowMesh.setMatrixAt(i, dummy.matrix);

          dummy.position.set(
            pose.x + fx * (halfLen - 0.3),
            pose.y + fy * (halfLen - 0.3),
            pose.z + fz * (halfLen - 0.3)
          );
          dummy.updateMatrix();
          beamMesh.setMatrixAt(i, dummy.matrix);
        }
        if (TV_LITE) {
          for (const [im, n] of [[sedanMesh, sIdx], [sedanCabMesh, sIdx], [busMesh, bIdx], [busWinMesh, bIdx], [hlMesh, shown], [tlMesh, shown], [beamMesh, shown], [tailGlowMesh, shown]]) {
            im.count = n;
            im.visible = n > 0;
            im.instanceMatrix.clearUpdateRanges();
            im.instanceMatrix.addUpdateRange(0, n * 16);
            if (im.instanceColor) {
              im.instanceColor.clearUpdateRanges();
              im.instanceColor.addUpdateRange(0, n * 3);
              im.instanceColor.needsUpdate = true;
            }
          }
        }
        if (sedans.length > 0) {
          sedanMesh.instanceMatrix.needsUpdate = true;
          sedanCabMesh.instanceMatrix.needsUpdate = true;
        }
        if (buses.length > 0) busMesh.instanceMatrix.needsUpdate = busWinMesh.instanceMatrix.needsUpdate = true;
        hlMesh.instanceMatrix.needsUpdate = true;
        tlMesh.instanceMatrix.needsUpdate = true;
        beamMesh.instanceMatrix.needsUpdate = true;
        tailGlowMesh.instanceMatrix.needsUpdate = true;
      }

      // Update Articulated Multi-Car Trains (ping-pong with smooth station dwell at ends)
      if (totalTrainCars > 0) {
        let carOutIdx = 0;
        const DWELL_SEC = 2.5;
        for (let ti = 0; ti < parsedTrains.length; ti++) {
          const tr = parsedTrains[ti];
          const legTime = tr.travelLen / tr.speed;
          const halfPeriod = legTime + DWELL_SEC;
          const fullPeriod = halfPeriod * 2.0;
          const initPhase = (tr.initOffset / tr.speed) % fullPeriod;
          const cycle = (((t + initPhase) % fullPeriod) + fullPeriod) % fullPeriod;
          const reverse = cycle >= halfPeriod;
          const localT = reverse ? cycle - halfPeriod : cycle;
          const rawMove = localT <= legTime ? localT * tr.speed : tr.travelLen;
          const baseDist = reverse ? (tr.travelLen - rawMove) : rawMove;

          let firstPose = null;
          let lastPose = null;
          for (let k = 0; k < tr.cars; k++) {
            const cDist = baseDist + k * CAR_SPACING;
            const pose = sampleRouteAt(tr.route, cDist);
            if (k === 0) firstPose = pose;
            if (k === tr.cars - 1) lastPose = pose;
            dummy.position.set(pose.x, pose.y, pose.z);
            dummy.rotation.set(0, pose.yaw, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            trBodyInst.setMatrixAt(carOutIdx, dummy.matrix);
            trStripeInst.setMatrixAt(carOutIdx, dummy.matrix);
            trWinInst.setMatrixAt(carOutIdx, dummy.matrix);
            trRoofInst.setMatrixAt(carOutIdx, dummy.matrix);
            trBogieInst.setMatrixAt(carOutIdx, dummy.matrix);
            carOutIdx++;
          }

          // Lead end gets headlights + forward beam; opposite end gets red taillights
          const leadPose = reverse ? firstPose : lastPose;
          const tailPose = reverse ? lastPose : firstPose;
          const leadYaw = reverse ? leadPose.yaw + Math.PI : leadPose.yaw;
          const tailYaw = reverse ? tailPose.yaw + Math.PI : tailPose.yaw;
          const lfx = Math.sin(leadYaw);
          const lfz = Math.cos(leadYaw);
          const tfx = Math.sin(tailYaw);
          const tfz = Math.cos(tailYaw);

          dummy.position.set(leadPose.x + lfx * 8.75, leadPose.y, leadPose.z + lfz * 8.75);
          dummy.rotation.set(0, leadYaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          trHlInst.setMatrixAt(ti, dummy.matrix);
          trBeamInst.setMatrixAt(ti, dummy.matrix);

          dummy.position.set(tailPose.x - tfx * 8.75, tailPose.y, tailPose.z - tfz * 8.75);
          dummy.rotation.set(0, tailYaw, 0);
          dummy.updateMatrix();
          trTlInst.setMatrixAt(ti, dummy.matrix);
        }
        trBodyInst.instanceMatrix.needsUpdate = true;
        trStripeInst.instanceMatrix.needsUpdate = true;
        trWinInst.instanceMatrix.needsUpdate = true;
        trRoofInst.instanceMatrix.needsUpdate = true;
        trBogieInst.instanceMatrix.needsUpdate = true;
        trHlInst.instanceMatrix.needsUpdate = true;
        trTlInst.instanceMatrix.needsUpdate = true;
        trBeamInst.instanceMatrix.needsUpdate = true;
      }

      // Animate Han River Cruises & Water Buses with buoyancy heave & bow-first turnaround
      let navPtr = 0;
      const BOAT_DWELL = 4.0;
      const stepBoatList = (list, hullI, deckI, winI, wakeI, mastZ, mastY) => {
        for (let bi = 0; bi < list.length; bi++) {
          const b = list[bi];
          const route = b.route;
          const legT = route.totalLen / b.speed;
          const halfP = legT + BOAT_DWELL;
          const fullP = halfP * 2.0;
          const ph = b.initOffset / b.speed;
          const cyc = (((t + ph) % fullP) + fullP) % fullP;
          const rev = cyc >= halfP;
          const loc = rev ? cyc - halfP : cyc;
          const rawD = loc <= legT ? loc * b.speed : route.totalLen;
          const dist = rev ? (route.totalLen - rawD) : rawD;
          const pose = sampleRouteAt(route, dist);
          const heading = rev ? pose.yaw + Math.PI : pose.yaw;
          const heave = Math.sin(t * 1.5 + b.phase) * 0.14;
          const roll = Math.sin(t * 1.05 + b.phase) * 0.025;

          dummy.position.set(pose.x, pose.y + heave, pose.z);
          dummy.rotation.set(0, heading, roll);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          hullI.setMatrixAt(bi, dummy.matrix);
          deckI.setMatrixAt(bi, dummy.matrix);
          winI.setMatrixAt(bi, dummy.matrix);

          dummy.position.set(pose.x, pose.y + 0.05, pose.z);
          dummy.rotation.set(0, heading, 0);
          dummy.scale.set(1, 1, loc <= legT ? 1.0 : 0.15);
          dummy.updateMatrix();
          wakeI.setMatrixAt(bi, dummy.matrix);

          const fx = Math.sin(heading);
          const fz = Math.cos(heading);
          dummy.position.set(pose.x + fx * mastZ, pose.y + mastY + heave, pose.z + fz * mastZ);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          boatNavInst.setMatrixAt(navPtr++, dummy.matrix);
        }
        if (list.length > 0) {
          hullI.instanceMatrix.needsUpdate = true;
          deckI.instanceMatrix.needsUpdate = true;
          winI.instanceMatrix.needsUpdate = true;
          wakeI.instanceMatrix.needsUpdate = true;
        }
      };
      if (cruises.length > 0) stepBoatList(cruises, cHullInst, cDeckInst, cWinInst, cWakeInst, 24.5, 6.2);
      if (waterbuses.length > 0) stepBoatList(waterbuses, wbHullInst, wbRoofInst, wbWinInst, wbWakeInst, 11.2, 4.1);
      if (navPtr > 0) boatNavInst.instanceMatrix.needsUpdate = true;

      // Animate Banpo Bridge Moonlight Rainbow Fountain arcs & chromatic wave illumination
      if (enableBanpoFountain) {
        const fRate = 0.68;
        for (let i = 0; i < FOUNTAIN_COUNT; i++) {
          const ax = fMeta[i * 5 + 0];
          const az = fMeta[i * 5 + 1];
          const side = fMeta[i * 5 + 2];
          const frac = fMeta[i * 5 + 3];
          const tau = (fMeta[i * 5 + 4] + t * fRate) % 1.0;
          const dance = 1.0 + 0.30 * Math.sin(frac * 18.0 + t * 2.1);
          const out = 15.0 + 24.0 * tau * dance;
          const yArc = -14.35 + 4.2 * dance * tau - 15.8 * tau * tau;
          fPos[i * 3 + 0] = ax + bnx * side * out;
          fPos[i * 3 + 1] = Math.max(-25.85, yArc);
          fPos[i * 3 + 2] = az + bnz * side * out;
          if (fountainNight) {
            const hue = frac * 2.6 - t * 0.16 + tau * 0.14 + (side < 0 ? 0.22 : 0.0);
            const lum = 0.48 + 0.26 * Math.sin(tau * Math.PI);
            writeHslToBuf(fCol, i * 3, hue, 0.98, lum);
          } else {
            const hue = frac * 2.0 - t * 0.1 + tau * 0.1;
            writeHslToBuf(fCol, i * 3, hue, 0.35, 0.72 + 0.12 * Math.sin(tau * Math.PI));
          }
        }
        fPosAttr.needsUpdate = true;
        fColAttr.needsUpdate = true;
      }
    }

    const applyNightBlend = (blend) => {
      const b = THREE.MathUtils.clamp(blend, 0, 1);
      const wxGlow = Math.max(
        (envShaderUniforms.uCityRain?.value || 0) * 0.68,
        (envShaderUniforms.uCityFog?.value || 0) * 0.56,
        (envShaderUniforms.uCitySnow?.value || 0) * 0.34,
        (envShaderUniforms.uCityCloud?.value || 0) * 0.22
      );
      const lightT = Math.min(1, Math.max(THREE.MathUtils.smoothstep(b, 0.30, 0.86), wxGlow));
      const isNight = b >= 0.45;
      fountainNight = isNight;
      fountainMat.size = THREE.MathUtils.lerp(5.2, 8.5, lightT);
      fountainMat.opacity = THREE.MathUtils.lerp(0.45, 0.60, lightT);
      headMat.color.copy(_tmpColA.setHex(0xcbd5e1)).lerp(_tmpColB.setHex(0xf5deb3), lightT);
      bulbHaloInst.visible = lightT > 0.01;
      poolInst.visible = lightT > 0.01;
      bulbHaloMat.opacity = lightT;
      poolMat.opacity = lightT;
      headlightMat.color.copy(_tmpColA.setHex(0x94a3b8)).lerp(_tmpColB.setHex(0xfaf0d7), lightT);
      taillightMat.color.copy(_tmpColA.setHex(0x7f1d1d)).lerp(_tmpColB.setHex(0xd93838), lightT);
      beamMesh.visible = lightT > 0.01;
      tailGlowMesh.visible = lightT > 0.01;
      beamMat.opacity = lightT;
      tailGlowMat.opacity = lightT;
      trainWinMat.emissiveIntensity = THREE.MathUtils.lerp(0.06, 0.64, lightT);
      trainWinMat.color.copy(_tmpColA.setHex(0x0f172a)).lerp(_tmpColB.setHex(0xe6d28a), lightT);
      trainHlMat.color.copy(_tmpColA.setHex(0xcbd5e1)).lerp(_tmpColB.setHex(0xfaf0d7), lightT);
      trainTlMat.color.copy(_tmpColA.setHex(0x7f1d1d)).lerp(_tmpColB.setHex(0xd93838), lightT);
      trBeamInst.visible = lightT > 0.01;
      trainBeamMat.opacity = lightT;
      cWinMat.emissiveIntensity = THREE.MathUtils.lerp(0.12, 0.78, lightT);
      wbWinMat.emissiveIntensity = THREE.MathUtils.lerp(0.12, 0.72, lightT);
      wbRoofMat.emissiveIntensity = THREE.MathUtils.lerp(0.10, 0.42, lightT);
      wakeMat.opacity = THREE.MathUtils.lerp(0.62, 0.30, lightT);
    };

    const applyNightMode = (isNight) => applyNightBlend(isNight ? 1 : 0);

    const pickSpreadByRoute = (arr, keyFn, maxItems) => {
      const candidates = [];
      const seenRoute = new Set();
      const sorted = arr
        .map((item, idx) => ({ item, idx, len: item.route?.totalLen || 0 }))
        .sort((a, b) => b.len - a.len);
      for (const entry of sorted) {
        const rk = keyFn ? keyFn(entry.item, entry.idx) : entry.item.route;
        if (seenRoute.has(rk)) continue;
        seenRoute.add(rk);
        candidates.push(entry.idx);
        if (candidates.length >= maxItems) break;
      }
      if (candidates.length === 0 && arr.length > 0) candidates.push(0);
      return candidates;
    };

    const getRideInventory = () => {
      const sedanIndices = [];
      const busIndices = [];
      const seenSedRoute = new Set();
      const seenBusRoute = new Set();
      const vehByLen = vehicles
        .map((v, idx) => ({ v, idx, len: v.route?.totalLen || 0 }))
        .sort((a, b) => b.len - a.len);
      for (const entry of vehByLen) {
        if (entry.v.isBus) {
          if (busIndices.length < 3 && !seenBusRoute.has(entry.v.route)) {
            seenBusRoute.add(entry.v.route);
            busIndices.push(entry.idx);
          }
        } else if (sedanIndices.length < 3 && !seenSedRoute.has(entry.v.route)) {
          seenSedRoute.add(entry.v.route);
          sedanIndices.push(entry.idx);
        }
      }
      const trainIndices = pickSpreadByRoute(parsedTrains, (tr) => tr.route, 5);
      const cruiseIndices = pickSpreadByRoute(cruises, (c) => c.route, 2);
      const waterbusIndices = pickSpreadByRoute(waterbuses, (w) => w.route, 2);
      return {
        sedans: sedanIndices,
        buses: busIndices,
        trains: trainIndices.map((idx) => ({ idx, speed: parsedTrains[idx]?.speed || 26 })),
        cruises: cruiseIndices,
        waterbuses: waterbusIndices
      };
    };

    const getRoadSamplePoints = () => {
      const out = [];
      const k = group.scale.x || 1;
      const gx = group.position.x;
      const gy = group.position.y;
      const gz = group.position.z;
      const sorted = [...parsedRoutes].sort((a, b) => b.totalLen - a.totalLen).slice(0, 12);
      for (const route of sorted) {
        for (const frac of [0.22, 0.5, 0.78]) {
          const p = sampleRouteAt(route, route.totalLen * frac);
          out.push({ x: p.x * k + gx, y: p.y * k + gy, z: p.z * k + gz, yaw: p.yaw });
        }
      }
      return out;
    };

    const sampleRidePose = (kind, idx, t) => {
      const k = group.scale.x || 1;
      const gx = group.position.x;
      const gy = group.position.y;
      const gz = group.position.z;
      if (kind === 'sedan' || kind === 'bus') {
        const v = vehicles[idx];
        if (!v) return null;
        const pose = sampleRouteAt(v.route, v.offset + t * v.speed);
        const cosPitch = Math.cos(pose.pitch);
        const fx = Math.sin(pose.yaw) * cosPitch;
        const fy = -Math.sin(pose.pitch);
        const fz = Math.cos(pose.yaw) * cosPitch;
        const fwdLocal = v.isBus ? 4.76 : 1.05;
        const eyeLocalY = v.isBus ? 2.58 : 1.38;
        return {
          x: (pose.x + fx * fwdLocal) * k + gx,
          y: (pose.y + fy * fwdLocal + eyeLocalY) * k + gy,
          z: (pose.z + fz * fwdLocal) * k + gz,
          yaw: pose.yaw,
          jumpAllowed: false
        };
      }
      if (kind === 'train') {
        const tr = parsedTrains[idx];
        if (!tr) return null;
        const DWELL_SEC = 2.5;
        const legTime = tr.travelLen / tr.speed;
        const halfPeriod = legTime + DWELL_SEC;
        const fullPeriod = halfPeriod * 2.0;
        const initPhase = (tr.initOffset / tr.speed) % fullPeriod;
        const cycle = (((t + initPhase) % fullPeriod) + fullPeriod) % fullPeriod;
        const reverse = cycle >= halfPeriod;
        const localT = reverse ? cycle - halfPeriod : cycle;
        const rawMove = localT <= legTime ? localT * tr.speed : tr.travelLen;
        const baseDist = reverse ? (tr.travelLen - rawMove) : rawMove;
        const leadCarIdx = reverse ? 0 : tr.cars - 1;
        const leadPose = sampleRouteAt(tr.route, baseDist + leadCarIdx * CAR_SPACING);
        const leadYaw = reverse ? leadPose.yaw + Math.PI : leadPose.yaw;
        const fx = Math.sin(leadYaw);
        const fz = Math.cos(leadYaw);
        return {
          x: (leadPose.x + fx * 8.95) * k + gx,
          y: (leadPose.y + 2.58) * k + gy,
          z: (leadPose.z + fz * 8.95) * k + gz,
          yaw: leadYaw,
          jumpAllowed: true
        };
      }
      if (kind === 'cruise' || kind === 'waterbus') {
        const list = kind === 'cruise' ? cruises : waterbuses;
        const b = list[idx];
        if (!b) return null;
        const BOAT_DWELL = 4.0;
        const route = b.route;
        const legT = route.totalLen / b.speed;
        const halfP = legT + BOAT_DWELL;
        const fullP = halfP * 2.0;
        const ph = b.initOffset / b.speed;
        const cyc = (((t + ph) % fullP) + fullP) % fullP;
        const rev = cyc >= halfP;
        const loc = rev ? cyc - halfP : cyc;
        const rawD = loc <= legT ? loc * b.speed : route.totalLen;
        const dist = rev ? (route.totalLen - rawD) : rawD;
        const pose = sampleRouteAt(route, dist);
        const heading = rev ? pose.yaw + Math.PI : pose.yaw;
        const heave = Math.sin(t * 1.5 + b.phase) * 0.14;
        const fx = Math.sin(heading);
        const fz = Math.cos(heading);
        const fwdLocal = kind === 'cruise' ? 25.6 : 10.2;
        const eyeLocalY = (kind === 'cruise' ? 5.2 : 2.86) + heave;
        return {
          x: (pose.x + fx * fwdLocal) * k + gx,
          y: (pose.y + eyeLocalY) * k + gy,
          z: (pose.z + fz * fwdLocal) * k + gz,
          yaw: heading,
          startPitch: kind === 'cruise' ? Math.PI * 0.502 : Math.PI * 0.495,
          jumpAllowed: true
        };
      }
      return null;
    };

    updateVehicles(0);
    return { group, updateVehicles, applyNightMode, applyNightBlend, getRideInventory, getRoadSamplePoints, sampleRidePose };
  }

  function sampleCablePath(t, outVec) {
    if (!cableWaypoints || cableWaypoints.length < 2) return;
    const lastIdx = cableWaypoints.length - 1;
    const totalLen = cableWaypoints[lastIdx].cumLen || 1;
    const targetDist = THREE.MathUtils.clamp(t, 0, 1) * totalLen;
    for (let i = 0; i < lastIdx; i++) {
      const a = cableWaypoints[i];
      const b = cableWaypoints[i + 1];
      if (targetDist <= b.cumLen || i === lastIdx - 1) {
        const segLen = Math.max(0.001, b.cumLen - a.cumLen);
        const f = THREE.MathUtils.clamp((targetDist - a.cumLen) / segLen, 0, 1);
        outVec.lerpVectors(a.pos, b.pos, f);
        return;
      }
    }
  }
  let activeAbort = null;
  let loadSeq = 0;
  let glbLoadedSeq = 0;

  // Camera exploration state (1 Three.js unit = 1 meter)
  let currentLandmarkId = '';
  let currentLandmarkMeters = 120;
  const keysHeld = new Set();
  const tempForward = new THREE.Vector3();
  const tempRight = new THREE.Vector3();
  const tempMove = new THREE.Vector3();

  // 3D obstacle collision cache & spatial height-grid helpers (buildings + terrain)
  let obstacleCache = null;
  let obstacleCacheChildKey = -1;
  let activeGlide = null;
  const meshEntryCache = new WeakMap();
  const meshGridCache = new WeakMap();
  const obstacleTmpVec = new THREE.Vector3();
  const instTmpMat = new THREE.Matrix4();
  const instTmpMat2 = new THREE.Matrix4();
  const instTmpBox = new THREE.Box3();

  function invalidateObstacleCache() {
    obstacleCache = null;
    obstacleCacheChildKey = -1;
  }

  function ensureObstacleCache() {
    const key =
      (landmarkGroup ? landmarkGroup.children.length : 0) * 1009 +
      (buildingsGroup ? buildingsGroup.children.length : 0);
    if (obstacleCache && obstacleCacheChildKey === key) return obstacleCache;
    const entries = [];
    const walkObj = (obj) => {
      if (!obj || (!obj.visible && !obj.userData?.lodCollidable)) return;
      const nm = obj.name || '';
      if (
        nm === 'SeoulStreetlightsAndTraffic' ||
        (obj.userData && (obj.userData.sharedTreeAsset || obj.userData.noCollision || obj.userData.isBackdrop)) ||
        /^(CableCar|TorchFlame|Beacon|Waterway|LondonEyeWheel)/i.test(nm)
      ) {
        return;
      }
      if (obj.isMesh && obj.geometry) {
        let entry = meshEntryCache.get(obj);
        if (!entry) {
          const box = new THREE.Box3().setFromObject(obj);
          if (!box.isEmpty()) {
            const isBuilding = !/Terrain|Ground|Water|Road|Roads|Trail|Trails|Parking|Park|Plaza/i.test(nm);
            entry = { mesh: obj, box, isBuilding };
            meshEntryCache.set(obj, entry);
          }
        }
        if (entry) entries.push(entry);
      }
      const ch = obj.children;
      for (let i = 0; i < ch.length; i++) walkObj(ch[i]);
    };
    if (landmarkGroup) {
      landmarkGroup.updateMatrixWorld(true);
      walkObj(landmarkGroup);
    }
    if (buildingsGroup && buildingsGroup.children.length > 0) {
      buildingsGroup.updateMatrixWorld(true);
      walkObj(buildingsGroup);
    }
    obstacleCache = entries;
    obstacleCacheChildKey = key;
    return obstacleCache;
  }

  function getOrBuildMeshHeightGrid(entry) {
    const { mesh, box } = entry;
    let grid = meshGridCache.get(mesh);
    if (grid) return grid;

    const spanX = Math.max(1, box.max.x - box.min.x);
    const spanZ = Math.max(1, box.max.z - box.min.z);
    const cell = THREE.MathUtils.clamp(Math.max(spanX, spanZ) / 220, 2.0, 10.0);
    const cols = Math.max(1, Math.ceil(spanX / cell));
    const rows = Math.max(1, Math.ceil(spanZ / cell));
    const data = new Float32Array(cols * rows);
    data.fill(-1e6);

    const minX = box.min.x;
    const minZ = box.min.z;
    const invCell = 1 / cell;

    if (mesh.isInstancedMesh) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const gBox = mesh.geometry.boundingBox;
      if (gBox) {
        mesh.updateMatrixWorld(true);
        for (let idx = 0; idx < mesh.count; idx++) {
          mesh.getMatrixAt(idx, instTmpMat2);
          instTmpMat.multiplyMatrices(mesh.matrixWorld, instTmpMat2);
          instTmpBox.copy(gBox).applyMatrix4(instTmpMat);
          const ix0 = Math.max(0, Math.floor((instTmpBox.min.x - minX) * invCell));
          const ix1 = Math.min(cols - 1, Math.floor((instTmpBox.max.x - minX) * invCell));
          const iz0 = Math.max(0, Math.floor((instTmpBox.min.z - minZ) * invCell));
          const iz1 = Math.min(rows - 1, Math.floor((instTmpBox.max.z - minZ) * invCell));
          const topY = instTmpBox.max.y;
          for (let iz = iz0; iz <= iz1; iz++) {
            const rowOff = iz * cols;
            for (let ix = ix0; ix <= ix1; ix++) {
              if (topY > data[rowOff + ix]) data[rowOff + ix] = topY;
            }
          }
        }
      }
    } else {
      const posAttr = mesh.geometry.getAttribute('position');
      if (posAttr) {
        mesh.updateMatrixWorld(true);
        const arr = posAttr.array;
        const stride = posAttr.itemSize || 3;
        const indexAttr = mesh.geometry.index;
        const m = mesh.matrixWorld.elements;
        const m0 = m[0], m1 = m[1], m2 = m[2];
        const m4 = m[4], m5 = m[5], m6 = m[6];
        const m8 = m[8], m9 = m[9], m10 = m[10];
        const m12 = m[12], m13 = m[13], m14 = m[14];
        const idxArr = indexAttr ? indexAttr.array : null;
        const triCount = idxArr ? Math.floor(idxArr.length / 3) : Math.floor(posAttr.count / 3);
        for (let t = 0; t < triCount; t++) {
          const i0 = (idxArr ? idxArr[t * 3] : t * 3) * stride;
          const i1 = (idxArr ? idxArr[t * 3 + 1] : t * 3 + 1) * stride;
          const i2 = (idxArr ? idxArr[t * 3 + 2] : t * 3 + 2) * stride;
          const lx0 = arr[i0], ly0 = arr[i0 + 1], lz0 = arr[i0 + 2];
          const lx1 = arr[i1], ly1 = arr[i1 + 1], lz1 = arr[i1 + 2];
          const lx2 = arr[i2], ly2 = arr[i2 + 1], lz2 = arr[i2 + 2];

          const ax = m0 * lx0 + m4 * ly0 + m8 * lz0 + m12;
          const ay = m1 * lx0 + m5 * ly0 + m9 * lz0 + m13;
          const az = m2 * lx0 + m6 * ly0 + m10 * lz0 + m14;

          const bx = m0 * lx1 + m4 * ly1 + m8 * lz1 + m12;
          const by = m1 * lx1 + m5 * ly1 + m9 * lz1 + m13;
          const bz = m2 * lx1 + m6 * ly1 + m10 * lz1 + m14;

          const cx = m0 * lx2 + m4 * ly2 + m8 * lz2 + m12;
          const cy = m1 * lx2 + m5 * ly2 + m9 * lz2 + m13;
          const cz = m2 * lx2 + m6 * ly2 + m10 * lz2 + m14;

          const tMinX = Math.min(ax, bx, cx), tMaxX = Math.max(ax, bx, cx);
          const tMinZ = Math.min(az, bz, cz), tMaxZ = Math.max(az, bz, cz);
          const tMaxY = Math.max(ay, by, cy), tMinY = Math.min(ay, by, cy);

          const ix0 = Math.max(0, Math.floor((tMinX - minX) * invCell));
          const ix1 = Math.min(cols - 1, Math.floor((tMaxX - minX) * invCell));
          const iz0 = Math.max(0, Math.floor((tMinZ - minZ) * invCell));
          const iz1 = Math.min(rows - 1, Math.floor((tMaxZ - minZ) * invCell));

          const wide = (ix1 - ix0 > 2 || iz1 - iz0 > 2) && tMaxY - tMinY > 1.5;
          if (!wide) {
            for (let iz = iz0; iz <= iz1; iz++) {
              const rowOff = iz * cols;
              for (let ix = ix0; ix <= ix1; ix++) {
                if (tMaxY > data[rowOff + ix]) data[rowOff + ix] = tMaxY;
              }
            }
          } else {
            const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
            if (Math.abs(det) < 1e-6) continue;
            const invDet = 1 / det;
            for (let iz = iz0; iz <= iz1; iz++) {
              const pz = minZ + (iz + 0.5) * cell;
              const rowOff = iz * cols;
              for (let ix = ix0; ix <= ix1; ix++) {
                const px = minX + (ix + 0.5) * cell;
                const w0 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) * invDet;
                const w1 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) * invDet;
                const w2 = 1 - w0 - w1;
                if (w0 >= -0.06 && w1 >= -0.06 && w2 >= -0.06) {
                  const py = Math.min(tMaxY, Math.max(tMinY, w0 * ay + w1 * by + w2 * cy));
                  if (py > data[rowOff + ix]) data[rowOff + ix] = py;
                }
              }
            }
          }
        }
      }
    }

    grid = { minX, minZ, invCell, cols, rows, data };
    meshGridCache.set(mesh, grid);
    return grid;
  }

  function getSurfaceHeightAt(x, z, probeRadius = 0, buildingsOnly = false) {
    const cache = ensureObstacleCache();
    if (!cache || cache.length === 0) return -50;
    const pad = Math.max(0, probeRadius);
    const offsets =
      pad > 0.5
        ? [
            [0, 0],
            [pad, 0],
            [-pad, 0],
            [0, pad],
            [0, -pad]
          ]
        : [[0, 0]];
    const candidates = [];
    for (let i = 0; i < cache.length; i++) {
      const e = cache[i];
      if (buildingsOnly && !e.isBuilding) continue;
      const b = e.box;
      if (x >= b.min.x - pad && x <= b.max.x + pad && z >= b.min.z - pad && z <= b.max.z + pad) {
        candidates.push(e);
      }
    }
    if (candidates.length === 0) return -50;

    let maxY = -Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const e = candidates[i];
      const grid = getOrBuildMeshHeightGrid(e);
      const { minX, minZ, invCell, cols, rows, data } = grid;
      for (let o = 0; o < offsets.length; o++) {
        const px = x + offsets[o][0];
        const pz = z + offsets[o][1];
        const ix = Math.floor((px - minX) * invCell);
        const iz = Math.floor((pz - minZ) * invCell);
        if (ix >= 0 && ix < cols && iz >= 0 && iz < rows) {
          const val = data[iz * cols + ix];
          if (val > -1e5 && val > maxY) maxY = val;
        }
      }
    }
    return maxY > -Infinity ? maxY : -50;
  }

  function getWalkableGroundInfo(x, z, probeRadius = 0.6) {
    const cache = ensureObstacleCache();
    if (!cache || cache.length === 0) return { groundY: -50, bldgY: -50, isWater: false };
    const pad = Math.max(0, probeRadius);
    const offsets = pad > 0.4 ? [[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]] : [[0, 0]];
    let groundY = -Infinity;
    let groundIsWater = false;
    let bldgY = -Infinity;
    let bldgIsBridge = false;
    for (let i = 0; i < cache.length; i++) {
      const e = cache[i];
      const b = e.box;
      if (x < b.min.x - pad || x > b.max.x + pad || z < b.min.z - pad || z > b.max.z + pad) continue;
      const grid = getOrBuildMeshHeightGrid(e);
      const { minX, minZ, invCell, cols, rows, data } = grid;
      const nm = e.mesh?.name || '';
      const meshWater = /Water|River|Sea|Ocean|Canal|Lagoon|Harbor/i.test(nm) && !/Road|Bridge|Trail|Park|Plaza|Sidewalk/i.test(nm);
      const isWalkDeck = /Terrain|Ground|Water|Road|Roads|Sidewalk|Trail|Trails|Parking|Park|Plaza|Rail|Bridge|Apron/i.test(nm) && !/Line|Mark|Canop|Trunk|Tree|Pole|Lamp/i.test(nm);
      const isWallObst = e.isBuilding && !isWalkDeck && !/TreeCanop|TreeTrunk|RoadLine|CenterLine|ParkingLine|StopLine|Mark|CappadociaBalloon|CableCar/i.test(nm);
      for (let o = 0; o < offsets.length; o++) {
        const ix = Math.floor((x + offsets[o][0] - minX) * invCell);
        const iz = Math.floor((z + offsets[o][1] - minZ) * invCell);
        if (ix >= 0 && ix < cols && iz >= 0 && iz < rows) {
          const val = data[iz * cols + ix];
          if (val <= -1e5) continue;
          if (isWallObst) {
            if (val > bldgY) {
              bldgY = val;
              bldgIsBridge = false;
            }
          } else if (isWalkDeck || !e.isBuilding) {
            if (val > groundY) {
              groundY = val;
              groundIsWater = meshWater;
            }
          }
        }
      }
    }
    const gY = groundY > -Infinity ? groundY : -50;
    const blY = bldgY > -Infinity ? bldgY : -50;
    const bridgeDeck = bldgIsBridge && blY > gY + 0.35 && blY <= gY + 28;
    return {
      groundY: gY,
      bldgY: blY,
      isWater: groundIsWater && !bridgeDeck
    };
  }

  function isWalkSpotClear(x, z, checkSlope = true) {
    const info = getWalkableGroundInfo(x, z, 1.1);
    if (info.groundY <= -45 || info.isWater || info.bldgY > info.groundY + 1.4) return null;
    if (checkSlope) {
      let minY = info.groundY;
      let maxY = info.groundY;
      const probes = [[2.2, 0], [-2.2, 0], [0, 2.2], [0, -2.2]];
      for (let i = 0; i < probes.length; i++) {
        const nb = getWalkableGroundInfo(x + probes[i][0], z + probes[i][1], 0.7);
        if (nb.groundY <= -45 || nb.isWater || nb.bldgY > nb.groundY + 1.4) return null;
        if (nb.groundY < minY) minY = nb.groundY;
        if (nb.groundY > maxY) maxY = nb.groundY;
      }
      if (maxY - minY > 1.45) return null;
    }
    return info.groundY;
  }

  function collectTrafficSystems() {
    const out = [];
    if (seoulTraffic) out.push(seoulTraffic);
    for (const tf of extraTraffics) out.push(tf);
    return out;
  }

  function findSafeWalkSpawn(focusX, focusZ) {
    const samples = [];
    for (const tf of collectTrafficSystems()) {
      for (const s of (tf.getRoadSamplePoints?.() || [])) samples.push(s);
    }
    if (samples.length > 0) {
      samples.sort((a, b) => Math.hypot(a.x - focusX, a.z - focusZ) - Math.hypot(b.x - focusX, b.z - focusZ));
    }

    const pickRoadSample = (maxDist) => {
      for (const s of samples) {
        if (Math.hypot(s.x - focusX, s.z - focusZ) > maxDist) break;
        const rightX = Math.cos(s.yaw);
        const rightZ = -Math.sin(s.yaw);
        for (const side of [2.6, -2.6, 0]) {
          const cx = s.x + rightX * side;
          const cz = s.z + rightZ * side;
          const gy = isWalkSpotClear(cx, cz, true);
          if (gy != null) return { x: cx, y: gy, z: cz, yaw: s.yaw };
        }
      }
      return null;
    };

    const preferStreetRoad = (!activeSpotId || camera.position.y > 140) && samples.length > 0;
    if (preferStreetRoad) {
      const roadHit = pickRoadSample(750);
      if (roadHit) return roadHit;
    }

    const directY = isWalkSpotClear(focusX, focusZ, true);
    if (directY != null) return { x: focusX, y: directY, z: focusZ, yaw: null };

    if (!preferStreetRoad && samples.length > 0) {
      const roadHit = pickRoadSample(950);
      if (roadHit) return roadHit;
    }

    const rings = [10, 20, 34, 52, 76, 108, 150, 210, 290, 390];
    for (const checkSlope of [true, false]) {
      for (const r of rings) {
        for (let a = 0; a < 12; a++) {
          const ang = (a / 12) * Math.PI * 2;
          const cx = focusX + Math.cos(ang) * r;
          const cz = focusZ + Math.sin(ang) * r;
          const gy = isWalkSpotClear(cx, cz, checkSlope);
          if (gy != null) return { x: cx, y: gy, z: cz, yaw: null };
        }
      }
    }

    if (samples.length > 0) {
      const s = samples[0];
      const gy = getSurfaceHeightAt(s.x, s.z, 0.5, false);
      return { x: s.x, y: gy > -45 ? gy : s.y, z: s.z, yaw: s.yaw };
    }
    const fallbackY = getSurfaceHeightAt(focusX, focusZ, 0.8, false);
    return { x: focusX, y: fallbackY > -45 ? fallbackY : 0, z: focusZ, yaw: null };
  }

  function getLocalGeometryBounds(obj) {
    let cached = fpAssetMetaCache.get(obj);
    if (cached) return cached;
    fpTmpBox.makeEmpty();
    if (obj.geometry) {
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      if (obj.geometry.boundingBox) fpTmpBox.copy(obj.geometry.boundingBox);
    } else {
      const prevRx = obj.rotation.x;
      const prevRy = obj.rotation.y;
      const prevRz = obj.rotation.z;
      obj.rotation.set(0, 0, 0);
      obj.updateMatrixWorld(true);
      const invMat = obj.matrixWorld.clone().invert();
      obj.traverse((ch) => {
        if (!ch.isMesh || !ch.geometry) return;
        if (!ch.geometry.boundingBox) ch.geometry.computeBoundingBox();
        if (!ch.geometry.boundingBox) return;
        const cBox = ch.geometry.boundingBox.clone();
        cBox.applyMatrix4(ch.matrixWorld).applyMatrix4(invMat);
        fpTmpBox.union(cBox);
      });
      obj.rotation.set(prevRx, prevRy, prevRz);
      obj.updateMatrixWorld(true);
    }
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    fpTmpBox.getSize(size);
    fpTmpBox.getCenter(center);
    cached = { min: fpTmpBox.min.clone(), max: fpTmpBox.max.clone(), size, center };
    fpAssetMetaCache.set(obj, cached);
    return cached;
  }

  function getFirstPersonTargets() {
    const raw = [{ id: 'walk', kind: 'walk', mode: 'walk' }];
    if (cableCars.length > 0 && cableWaypoints) {
      const half = Math.ceil(cableCars.length / 2);
      raw.push({ id: 'cablecar-0', kind: 'cablecar', mode: 'cablecar', index: 0 });
      if (cableCars.length > 1 && half < cableCars.length) {
        raw.push({ id: 'cablecar-1', kind: 'cablecar', mode: 'cablecar', index: half });
      }
    }
    if (cappadociaBalloons.length > 0) {
      const n = cappadociaBalloons.length;
      const picks = [...new Set([0, Math.floor(n / 3), Math.floor((2 * n) / 3)].filter((i) => i < n))];
      picks.forEach((bi, k) => {
        raw.push({ id: `balloon-${k}`, kind: 'balloon', mode: 'balloon', index: bi });
      });
    }
    if (polarIcebreaker) {
      raw.push({ id: 'icebreaker-0', kind: 'icebreaker', mode: 'icebreaker', index: 0 });
    }
    if (londonWheel || cosmoWheel) {
      raw.push({ id: 'wheel-0', kind: 'wheel', mode: 'wheel', index: 0 });
    }

    const vehMode = currentLandmarkId === 'bo-uyuni-salar'
      ? 'jeep'
      : currentLandmarkId === 'aq-king-sejong'
        ? 'rover'
        : 'sedan';
    const systems = collectTrafficSystems();
    systems.forEach((tf, tfIdx) => {
      const inv = tf.getRideInventory?.();
      if (!inv) return;
      inv.trains.forEach((trInfo, k) => {
        const mode = trInfo.speed <= 18.5 && currentLandmarkId !== 'seoul-tower' ? 'tram' : 'train';
        raw.push({ id: `train-${tfIdx}-${k}`, kind: 'train', mode, tfIdx, index: trInfo.idx });
      });
      inv.buses.forEach((bi, k) => {
        raw.push({ id: `bus-${tfIdx}-${k}`, kind: 'bus', mode: 'bus', tfIdx, index: bi });
      });
      inv.cruises.forEach((ci, k) => {
        raw.push({ id: `cruise-${tfIdx}-${k}`, kind: 'cruise', mode: 'cruise', tfIdx, index: ci });
      });
      inv.waterbuses.forEach((wi, k) => {
        raw.push({ id: `waterbus-${tfIdx}-${k}`, kind: 'waterbus', mode: 'waterbus', tfIdx, index: wi });
      });
      inv.sedans.forEach((si, k) => {
        raw.push({ id: `sedan-${tfIdx}-${k}`, kind: 'sedan', mode: vehMode, tfIdx, index: si });
      });
    });

    const modeCounts = new Map();
    for (const t of raw) modeCounts.set(t.mode, (modeCounts.get(t.mode) || 0) + 1);
    const modeCursor = new Map();
    return raw.map((t) => {
      const modeIndex = modeCursor.get(t.mode) || 0;
      modeCursor.set(t.mode, modeIndex + 1);
      return { ...t, modeIndex, countInMode: modeCounts.get(t.mode) || 1 };
    });
  }

  function sampleFirstPersonTargetPose(target) {
    if (!target) return null;
    if (target.kind === 'walk') {
      return { x: fpWalkPos.x, y: fpFeetY + 1.85, z: fpWalkPos.z, yaw: null, jumpAllowed: false };
    }
    if (target.kind === 'cablecar') {
      const car = cableCars[target.index];
      if (!car || !car.parent || !cableWaypoints) return null;
      const half = Math.ceil(cableCars.length / 2);
      const isReturn = target.index >= half;
      const laneIdx = isReturn ? target.index - half : target.index;
      const laneCount = isReturn ? cableCars.length - half : half;
      const basePhase = (animTime / 45.0) % 1.0;
      const edgeT = (currentLandmarkId === 'kr-yeosu-expo' || WAVE_TIGHT_CABLE_IDS.has(currentLandmarkId)) ? 0.003 : 0.02;
      const spanT = 1.0 - 2.0 * edgeT;
      const u = (basePhase + laneIdx / Math.max(1, laneCount)) % 1.0;
      const curT = isReturn ? (1.0 - edgeT) - u * spanT : edgeT + u * spanT;
      const stepDelta = isReturn ? -0.008 : 0.008;
      sampleCablePath(THREE.MathUtils.clamp(curT - stepDelta, 0, 1), fpTmpVecA);
      sampleCablePath(THREE.MathUtils.clamp(curT + stepDelta, 0, 1), fpTmpVecB);
      car.parent.localToWorld(fpTmpVecA);
      car.parent.localToWorld(fpTmpVecB);
      const dx = fpTmpVecB.x - fpTmpVecA.x;
      const dz = fpTmpVecB.z - fpTmpVecA.z;
      const hLen = Math.hypot(dx, dz) || 1;
      const fx = dx / hLen;
      const fz = dz / hLen;
      car.updateMatrixWorld(true);
      fpTmpBox.setFromObject(car);
      car.getWorldPosition(fpTmpVecC);
      const yOff = (fpTmpBox.min.y - fpTmpVecC.y) + (fpTmpBox.max.y - fpTmpBox.min.y) * 0.36;
      const frontR = Math.max(fpTmpBox.max.x - fpTmpBox.min.x, fpTmpBox.max.z - fpTmpBox.min.z) * 0.58;
      return {
        x: fpTmpVecC.x + fx * frontR,
        y: fpTmpVecC.y + yOff,
        z: fpTmpVecC.z + fz * frontR,
        yaw: Math.atan2(fx, fz),
        jumpAllowed: true
      };
    }
    if (target.kind === 'balloon') {
      const b = cappadociaBalloons[target.index];
      if (!b || !b.obj) return null;
      const meta = getLocalGeometryBounds(b.obj);
      b.obj.updateMatrixWorld(true);
      fpTmpVecA.set(meta.size.x * 0.115, meta.min.y + meta.size.y * 0.155, 0);
      b.obj.localToWorld(fpTmpVecA);
      b.obj.getWorldPosition(fpTmpVecB);
      const dx = fpTmpVecA.x - fpTmpVecB.x;
      const dz = fpTmpVecA.z - fpTmpVecB.z;
      const yaw = Math.hypot(dx, dz) > 0.01 ? Math.atan2(dx, dz) : 0;
      return { x: fpTmpVecA.x, y: fpTmpVecA.y, z: fpTmpVecA.z, yaw, startPitch: Math.PI * 0.535, jumpAllowed: false };
    }
    if (target.kind === 'icebreaker' && polarIcebreaker) {
      const meta = getLocalGeometryBounds(polarIcebreaker);
      polarIcebreaker.updateMatrixWorld(true);
      fpTmpVecA.set(meta.min.x + meta.size.x * 0.655, meta.min.y + meta.size.y * 0.788, 0);
      polarIcebreaker.localToWorld(fpTmpVecA);
      fpTmpVecB.set(meta.min.x + meta.size.x * 0.85, meta.min.y + meta.size.y * 0.788, 0);
      polarIcebreaker.localToWorld(fpTmpVecB);
      const dx = fpTmpVecB.x - fpTmpVecA.x;
      const dz = fpTmpVecB.z - fpTmpVecA.z;
      return {
        x: fpTmpVecA.x,
        y: fpTmpVecA.y,
        z: fpTmpVecA.z,
        yaw: Math.hypot(dx, dz) > 0.01 ? Math.atan2(dx, dz) : 0,
        startPitch: Math.PI * 0.545,
        jumpAllowed: false
      };
    }
    if (target.kind === 'wheel' && (londonWheel || cosmoWheel)) {
      const wheel = londonWheel || cosmoWheel;
      const meta = getLocalGeometryBounds(wheel);
      wheel.updateMatrixWorld(true);
      const rad = Math.max(meta.size.x, meta.size.y, meta.size.z) * 0.44;
      if (londonWheel) {
        fpTmpVecA.set(meta.center.x, meta.center.y + rad, meta.max.z + Math.max(meta.size.z * 0.14, 0.35));
      } else {
        fpTmpVecA.set(meta.max.x + Math.max(meta.size.x * 0.14, 0.35), meta.center.y + rad, meta.center.z);
      }
      wheel.localToWorld(fpTmpVecA);
      return { x: fpTmpVecA.x, y: fpTmpVecA.y, z: fpTmpVecA.z, yaw: null, jumpAllowed: false };
    }
    const sys = collectTrafficSystems()[target.tfIdx];
    return sys?.sampleRidePose?.(target.kind, target.index, animTime) || null;
  }

  function applyFirstPersonLookDirection(eyePos, yaw, pitchAngle = Math.PI * 0.485) {
    const sinPhi = Math.sin(pitchAngle);
    const cosPhi = Math.cos(pitchAngle);
    const lookX = Math.sin(yaw) * sinPhi;
    const lookY = cosPhi;
    const lookZ = Math.cos(yaw) * sinPhi;
    controls.target.copy(eyePos);
    camera.position.set(
      eyePos.x - lookX * FP_LOOK_DIST,
      eyePos.y - lookY * FP_LOOK_DIST,
      eyePos.z - lookZ * FP_LOOK_DIST
    );
  }

  function exitFirstPersonInternal(restoreView = false) {
    if (!fpActive) return;
    fpActive = false;
    fpWalkHeld = false;
    fpPrevAnchorPos = null;
    fpPrevAnchorYaw = null;
    fpAnchorBlendPos = null;
    fpAnchorBlendT = 1;
    if (fpSavedOrbit) {
      controls.minDistance = fpSavedOrbit.minDistance;
      controls.maxDistance = fpSavedOrbit.maxDistance;
      controls.minPolarAngle = fpSavedOrbit.minPolarAngle;
      controls.maxPolarAngle = fpSavedOrbit.maxPolarAngle;
      controls.rotateSpeed = fpSavedOrbit.rotateSpeed;
      controls.zoomSpeed = fpSavedOrbit.zoomSpeed;
      controls.enablePan = fpSavedOrbit.enablePan;
      if (Math.abs(camera.fov - fpSavedOrbit.fov) > 0.1) {
        camera.fov = fpSavedOrbit.fov;
        camera.updateProjectionMatrix();
      }
      fpSavedOrbit = null;
    }
    if (restoreView) {
      camera.getWorldDirection(fpTmpVecA);
      fpTmpVecA.y = 0;
      if (fpTmpVecA.lengthSq() < 1e-5) fpTmpVecA.set(0, 0, -1);
      fpTmpVecA.normalize();
      const basePos = controls.target.clone();
      const safeGround = getSurfaceHeightAt(basePos.x, basePos.z, 1.0, false);
      const tgtY = Math.max(basePos.y, safeGround > -40 ? safeGround + 1.5 : 0);
      controls.target.set(basePos.x + fpTmpVecA.x * 16, tgtY, basePos.z + fpTmpVecA.z * 16);
      camera.position.set(basePos.x - fpTmpVecA.x * 26, tgtY + 24, basePos.z - fpTmpVecA.z * 26);
      const prevDamp = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = prevDamp;
      syncCameraVisuals();
    }
    window.dispatchEvent(new CustomEvent('solar:firstperson-change', { detail: { active: false, targetId: null } }));
  }

  function setFirstPersonMode(arg = 'walk', opts = {}) {
    if (!active) return false;
    if (!arg || arg === 'off') {
      exitFirstPersonInternal(opts.restoreView !== false);
      return false;
    }
    activeGlide = null;
    const targets = getFirstPersonTargets();
    const resolved =
      targets.find((t) => t.id === arg) ||
      targets.find((t) => t.mode === arg) ||
      targets[0];
    if (!fpSavedOrbit) {
      fpSavedOrbit = {
        minDistance: controls.minDistance,
        maxDistance: controls.maxDistance,
        minPolarAngle: controls.minPolarAngle,
        maxPolarAngle: controls.maxPolarAngle,
        rotateSpeed: controls.rotateSpeed,
        zoomSpeed: controls.zoomSpeed,
        enablePan: controls.enablePan,
        fov: camera.fov
      };
    }

    const oldTgtX = controls.target.x;
    const oldTgtY = controls.target.y;
    const oldTgtZ = controls.target.z;
    const camYawWas = Math.atan2(controls.target.x - camera.position.x, controls.target.z - camera.position.z);

    fpActive = true;
    fpTargetId = resolved.id;
    fpWalkHeld = false;
    fpPrevAnchorPos = null;
    fpPrevAnchorYaw = null;
    fpAnchorBlendPos = null;
    fpAnchorBlendT = 1;

    controls.enabled = true;
    controls.enablePan = false;
    controls.minDistance = FP_LOOK_DIST;
    controls.maxDistance = FP_LOOK_DIST;
    controls.minPolarAngle = Math.PI * 0.14;
    controls.maxPolarAngle = Math.PI * 0.86;
    controls.rotateSpeed = -0.52;
    if (Math.abs(camera.fov - 60) > 0.2) {
      camera.fov = 60;
      camera.updateProjectionMatrix();
    }

    if (resolved.kind === 'walk') {
      const spawn = findSafeWalkSpawn(oldTgtX, oldTgtZ);
      fpWalkPos.set(spawn.x, spawn.y, spawn.z);
      fpFeetY = spawn.y;
      const dxT = oldTgtX - spawn.x;
      const dzT = oldTgtZ - spawn.z;
      const distT = Math.hypot(dxT, dzT);
      const lookYaw = distT > 12 && distT < 650
        ? Math.atan2(dxT, dzT)
        : (spawn.yaw != null ? spawn.yaw : camYawWas);
      const upTilt = distT > 12 && oldTgtY > spawn.y + 8
        ? Math.max(Math.PI * 0.34, Math.PI * 0.5 - Math.atan2(Math.min(oldTgtY - (spawn.y + 1.85), distT * 0.45), distT))
        : Math.PI * 0.485;
      fpTmpVecC.set(spawn.x, spawn.y + 1.85, spawn.z);
      applyFirstPersonLookDirection(fpTmpVecC, lookYaw, upTilt);
    } else {
      const pose = sampleFirstPersonTargetPose(resolved);
      if (pose) {
        fpTmpVecC.set(pose.x, pose.y, pose.z);
        const startYaw = pose.yaw != null ? pose.yaw : Math.atan2(-pose.x, -pose.z);
        applyFirstPersonLookDirection(fpTmpVecC, startYaw, pose.startPitch ?? Math.PI * 0.49);
        fpPrevAnchorPos = fpTmpVecC.clone();
        fpPrevAnchorYaw = pose.yaw;
      } else {
        fpTargetId = 'walk';
        const spawn = findSafeWalkSpawn(oldTgtX, oldTgtZ);
        fpWalkPos.set(spawn.x, spawn.y, spawn.z);
        fpFeetY = spawn.y;
        fpTmpVecC.set(spawn.x, spawn.y + 1.85, spawn.z);
        applyFirstPersonLookDirection(fpTmpVecC, camYawWas, Math.PI * 0.49);
      }
    }

    const prevDamp = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = prevDamp;
    syncCameraVisuals();
    window.dispatchEvent(new CustomEvent('solar:firstperson-change', { detail: { active: true, targetId: fpTargetId } }));
    window.dispatchEvent(new Event('solar:state-flush'));
    return fpTargetId;
  }

  function cycleFirstPersonTarget(delta = 1, sameModeOnly = true) {
    if (!active) return null;
    const targets = getFirstPersonTargets();
    if (targets.length === 0) return null;
    const cur = targets.find((t) => t.id === fpTargetId) || targets[0];
    const pool = sameModeOnly ? targets.filter((t) => t.mode === cur.mode) : targets;
    const idx = pool.findIndex((t) => t.id === cur.id);
    const next = pool[(Math.max(0, idx) + delta + pool.length) % pool.length];
    return next ? setFirstPersonMode(next.id) : null;
  }

  function resetFirstPersonLook() {
    if (!active || !fpActive) return;
    const targets = getFirstPersonTargets();
    const cur = targets.find((t) => t.id === fpTargetId);
    if (!cur) return;
    const pose = sampleFirstPersonTargetPose(cur);
    if (!pose) return;
    fpTmpVecC.set(pose.x, pose.y, pose.z);
    const yaw = pose.yaw != null
      ? pose.yaw
      : Math.atan2(controls.target.x - camera.position.x, controls.target.z - camera.position.z);
    applyFirstPersonLookDirection(fpTmpVecC, yaw, pose.startPitch ?? Math.PI * 0.49);
    const prevDamp = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = prevDamp;
    syncCameraVisuals();
  }

  function refreshFirstPersonTargets() {
    if (!active) return;
    window.dispatchEvent(new CustomEvent('solar:firstperson-targets', { detail: { targets: getFirstPersonTargets() } }));
  }

  function stepFirstPersonUpdate(dt) {
    const targets = getFirstPersonTargets();
    const cur = targets.find((t) => t.id === fpTargetId) || targets[0];
    if (!cur) return;

    if (cur.kind === 'walk') {
      const fwd =
        (fpWalkHeld || keysHeld.has('KeyW') || keysHeld.has('ArrowUp') ? 1 : 0) -
        (keysHeld.has('KeyS') || keysHeld.has('ArrowDown') ? 1 : 0);
      const strafe =
        (keysHeld.has('KeyD') || keysHeld.has('ArrowRight') ? 1 : 0) -
        (keysHeld.has('KeyA') || keysHeld.has('ArrowLeft') ? 1 : 0);
      const turbo = keysHeld.has('ShiftLeft') || keysHeld.has('ShiftRight');

      if (fwd !== 0 || strafe !== 0) {
        const wSpeed = 11.5 * droneSpeedScale * (turbo ? 2.4 : 1.0);
        camera.getWorldDirection(tempForward);
        tempForward.y = 0;
        if (tempForward.lengthSq() < 1e-6) tempForward.set(0, 0, -1);
        tempForward.normalize();
        tempRight.crossVectors(tempForward, fpTmpVecA.set(0, 1, 0)).normalize();
        tempMove.set(0, 0, 0).addScaledVector(tempForward, fwd).addScaledVector(tempRight, strafe).normalize().multiplyScalar(wSpeed * dt);

        const canStepTo = (tx, tz) => {
          const info = getWalkableGroundInfo(tx, tz, 0.95);
          if (info.isWater && info.bldgY <= info.groundY + 0.35) return false;
          if (info.bldgY > fpFeetY + 1.55) return false;
          if (info.groundY > fpFeetY + 3.6) return false;
          return true;
        };

        if (!canStepTo(fpWalkPos.x + tempMove.x, fpWalkPos.z + tempMove.z)) {
          const okX = tempMove.x !== 0 && canStepTo(fpWalkPos.x + tempMove.x, fpWalkPos.z);
          const okZ = tempMove.z !== 0 && canStepTo(fpWalkPos.x, fpWalkPos.z + tempMove.z);
          if (okX && !okZ) tempMove.z = 0;
          else if (okZ && !okX) tempMove.x = 0;
          else if (!okX && !okZ) tempMove.set(0, 0, 0);
        }
        if (Math.hypot(fpWalkPos.x + tempMove.x, fpWalkPos.z + tempMove.z) <= 35000) {
          fpWalkPos.x += tempMove.x;
          fpWalkPos.z += tempMove.z;
        }
      }

      const gInfo = getWalkableGroundInfo(fpWalkPos.x, fpWalkPos.z, 0.65);
      const targetFeet = gInfo.bldgY > gInfo.groundY + 0.35 && gInfo.bldgY <= fpFeetY + 1.65
        ? gInfo.bldgY
        : (gInfo.groundY > -45 ? gInfo.groundY : fpFeetY);
      fpFeetY += (targetFeet - fpFeetY) * Math.min(1, 14 * dt);

      fpTmpVecA.subVectors(camera.position, controls.target);
      if (fpTmpVecA.lengthSq() < 1e-8) fpTmpVecA.set(0, 0, FP_LOOK_DIST);
      fpTmpVecA.setLength(FP_LOOK_DIST);
      controls.target.set(fpWalkPos.x, fpFeetY + 1.85, fpWalkPos.z);
      camera.position.copy(controls.target).add(fpTmpVecA);
    } else {
      const pose = sampleFirstPersonTargetPose(cur);
      if (pose) {
        fpTmpVecB.set(pose.x, pose.y, pose.z);
        fpTmpVecA.subVectors(camera.position, controls.target);
        if (fpTmpVecA.lengthSq() < 1e-8) fpTmpVecA.set(0, 0, FP_LOOK_DIST);
        fpTmpVecA.setLength(FP_LOOK_DIST);

        if (fpPrevAnchorPos) {
          const jumpDist = fpTmpVecB.distanceTo(fpPrevAnchorPos);
          if (pose.jumpAllowed && jumpDist > 12) {
            fpAnchorBlendPos = fpPrevAnchorPos.clone();
            fpAnchorBlendT = 0;
          }
        }
        if (fpPrevAnchorYaw != null && pose.yaw != null) {
          const dYaw = Math.atan2(Math.sin(pose.yaw - fpPrevAnchorYaw), Math.cos(pose.yaw - fpPrevAnchorYaw));
          if (Math.abs(dYaw) < 1.25) {
            const c = Math.cos(dYaw);
            const s = Math.sin(dYaw);
            const nx = fpTmpVecA.x * c + fpTmpVecA.z * s;
            const nz = -fpTmpVecA.x * s + fpTmpVecA.z * c;
            fpTmpVecA.x = nx;
            fpTmpVecA.z = nz;
          } else if (pose.jumpAllowed) {
            const sinP = Math.sin(Math.PI * 0.49);
            const cosP = Math.cos(Math.PI * 0.49);
            fpTmpVecA.set(-Math.sin(pose.yaw) * sinP, -cosP, -Math.cos(pose.yaw) * sinP).multiplyScalar(FP_LOOK_DIST);
          }
        }
        if (fpAnchorBlendPos && fpAnchorBlendT < 1) {
          fpAnchorBlendT = Math.min(1, fpAnchorBlendT + dt / 0.55);
          const s = fpAnchorBlendT * fpAnchorBlendT * (3 - 2 * fpAnchorBlendT);
          controls.target.lerpVectors(fpAnchorBlendPos, fpTmpVecB, s);
          if (fpAnchorBlendT >= 1) fpAnchorBlendPos = null;
        } else {
          controls.target.copy(fpTmpVecB);
        }
        camera.position.copy(controls.target).add(fpTmpVecA);
        fpPrevAnchorPos = fpTmpVecB.clone();
        fpPrevAnchorYaw = pose.yaw;
      }
    }

    controls.update();
    syncCameraVisuals();
    if (animTime - lastMoveSyncTime > 0.25) {
      lastMoveSyncTime = animTime;
      window.dispatchEvent(new Event('solar:state-flush'));
    }
  }

  function sampleFlightClearance(fromVec, toVec, steps = 36, clearance = 22) {
    const count = Math.max(8, steps);
    const lift = new Float32Array(count + 1);
    const baseYArr = new Float32Array(count + 1);
    for (let i = 0; i <= count; i++) {
      const k = i / count;
      const edgeFade = Math.min(1, Math.min(k, 1 - k) / 0.14);
      const pad = 1.5 + 10.5 * edgeFade;
      const px = THREE.MathUtils.lerp(fromVec.x, toVec.x, k);
      const pz = THREE.MathUtils.lerp(fromVec.z, toVec.z, k);
      const baseY = THREE.MathUtils.lerp(fromVec.y, toVec.y, k);
      baseYArr[i] = baseY;
      const surfY = getSurfaceHeightAt(px, pz, pad);
      const margin = 3.5 + (clearance - 3.5) * edgeFade;
      lift[i] = Math.max(0, surfY + margin - baseY);
    }
    const widened = new Float32Array(count + 1);
    for (let i = 0; i <= count; i++) {
      let maxL = lift[i];
      for (let j = -2; j <= 2; j++) {
        const idx = THREE.MathUtils.clamp(i + j, 0, count);
        maxL = Math.max(maxL, lift[idx] * (1.0 - Math.abs(j) * 0.12));
      }
      widened[i] = maxL;
    }
    const smoothed = new Float32Array(count + 1);
    smoothed.set(widened);
    for (let pass = 0; pass < 3; pass++) {
      const next = new Float32Array(count + 1);
      next[0] = lift[0];
      next[count] = lift[count];
      for (let i = 1; i < count; i++) {
        next[i] = Math.max(lift[i], smoothed[i - 1] * 0.25 + smoothed[i] * 0.5 + smoothed[i + 1] * 0.25);
      }
      smoothed.set(next);
    }
    const minSafeY = new Float32Array(count + 1);
    for (let i = 0; i <= count; i++) {
      minSafeY[i] = baseYArr[i] + smoothed[i];
    }
    return minSafeY;
  }

  function sampleClearanceY(profile, k) {
    if (!profile || profile.length < 2) return -Infinity;
    const maxIdx = profile.length - 1;
    const fk = THREE.MathUtils.clamp(k, 0, 1) * maxIdx;
    const i0 = Math.floor(fk);
    const i1 = Math.min(maxIdx, i0 + 1);
    return THREE.MathUtils.lerp(profile[i0], profile[i1], fk - i0);
  }

  const gltfLoader = new GLTFLoader();
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('./src/assets/draco/');
  dracoLoader.setWorkerLimit(2);
  gltfLoader.setDRACOLoader(dracoLoader);

  let dayFacadeTex = null;
  let nightFacadeTex = null;
  let buildingDayMat = null;
  let buildingAltMat = null;
  let buildingGlassMat = null;
  let roofMat = null;
  let roadAsphaltMat = null;
  let parkMat = null;
  let lampBulbMat = null;
  let lampPoleMat = null;
  let treeTrunkMat = null;
  let treeLeafMat = null;

  function ensureFacadeAssets() {
    if (dayFacadeTex) return;
    dayFacadeTex = createFacadeTexture(false);
    dayFacadeTex.userData.sharedTex = true;
    nightFacadeTex = createFacadeTexture(true);
    nightFacadeTex.userData.sharedTex = true;

    buildingDayMat = new THREE.MeshStandardMaterial({
      map: dayFacadeTex,
      color: 0xe2e8f0,
      roughness: 0.72,
      metalness: 0.14
    });
    buildingAltMat = new THREE.MeshStandardMaterial({
      map: dayFacadeTex,
      color: 0xb0c4de,
      roughness: 0.65,
      metalness: 0.22
    });
    buildingGlassMat = new THREE.MeshStandardMaterial({
      map: dayFacadeTex,
      color: 0x7dd3fc,
      roughness: 0.25,
      metalness: 0.45
    });
    roofMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.9,
      metalness: 0.08
    });
    roadAsphaltMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.92,
      side: THREE.DoubleSide
    });
    parkMat = new THREE.MeshStandardMaterial({
      color: 0x15803d,
      roughness: 0.92,
      side: THREE.DoubleSide
    });
    lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 });
    treeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
    treeLeafMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.85 });

    for (const m of [
      buildingDayMat, buildingAltMat, buildingGlassMat, roofMat,
      roadAsphaltMat, parkMat, lampBulbMat, lampPoleMat, treeTrunkMat, treeLeafMat
    ]) {
      m.userData.sharedMat = true;
    }
  }

  function ensureInit() {
    if (root) return;
    ensureFacadeAssets();
    dracoLoader.preload();
    root = new THREE.Group();
    root.visible = false;
    scene.add(root);

    const skyGeo = new THREE.SphereGeometry(22000, 36, 22);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uCityTime: envShaderUniforms.uCityTime,
        uCityNight: envShaderUniforms.uCityNight,
        uSunDir: envShaderUniforms.uSunDir,
        uIsUyuni: envShaderUniforms.uIsUyuni,
        uIsAntarctica: envShaderUniforms.uIsAntarctica,
        ...(TV_LITE ? { uLiteNoise: liteNoise } : {})
      },
      vertexShader: 'varying vec3 vSkyDir; void main(){ vSkyDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform float uCityTime;
        uniform float uCityNight;
        uniform vec3 uSunDir;
        uniform float uIsUyuni;
        uniform float uIsAntarctica;
        varying vec3 vSkyDir;
        ${_CITY_NOISE_GLSL}
        void main() {
          vec3 d = normalize(vSkyDir);
          float h = max(0.0, d.y);
          float mu = max(0.0, dot(d, normalize(uSunDir)));

          // 낮: 레일리 산란 코발트 천정 + 맑은 지평선 박무 + 부드러운 권적운 구름층
          vec3 dayZenith = vec3(0.075, 0.26, 0.62);
          vec3 dayHorizon = vec3(0.66, 0.82, 0.94);
          vec3 dayCol = mix(dayHorizon, dayZenith, pow(h, 0.48));
          dayCol += vec3(1.15, 0.92, 0.62) * pow(mu, 18.0) * 0.32;
          dayCol += vec3(2.4, 2.1, 1.65) * smoothstep(0.9965, 0.9996, mu);

          // 황혼/블루아워: 따뜻한 노을 띠 + 보랏빛 상층부
          vec3 duskZenith = vec3(0.11, 0.14, 0.30);
          vec3 duskHor = vec3(0.78, 0.42, 0.30);
          vec3 duskCol = mix(duskHor, duskZenith, pow(h, 0.42)) + vec3(1.3, 0.52, 0.20) * pow(mu, 8.0) * 0.45;

          // 밤: 깊은 남색 천정 + 은은한 도시 야경 지평선 광해 + 별빛
          vec3 nightZenith = vec3(0.012, 0.022, 0.068);
          vec3 nightHor = vec3(0.075, 0.115, 0.21);
          vec3 nightCol = mix(nightHor, nightZenith, pow(h, 0.40));

          float tDusk = smoothstep(0.12, 0.44, uCityNight) * (1.0 - smoothstep(0.44, 0.86, uCityNight));
          float tNight = smoothstep(0.48, 0.96, uCityNight);
          vec3 sky = mix(dayCol, duskCol, tDusk);
          sky = mix(sky, nightCol, tNight);

          // 고도 4도~50도 선명한 입체 적운 실루엣 (밝은 햇빛 윗면 + 부드러운 아랫면 음영 + 역광 은테)
          if (h > 0.03) {
            vec2 cUv = (d.xz / (h + 0.16)) * 0.62 + vec2(uCityTime * 0.0020, uCityTime * 0.0009);
            float cldBase = _cFbm2(cUv) * 0.64 + _cNoise2(cUv * 2.4 + 4.1) * 0.36;
            float cldDetail = _cNoise2(cUv * 6.0 - vec2(uCityTime * 0.003, 0.0));
            float cldDens = cldBase * 0.82 + cldDetail * 0.18;
            float cldMask = smoothstep(0.43, 0.58, cldDens) * smoothstep(0.025, 0.13, h) * (1.0 - smoothstep(0.58, 0.94, h));
            float belly = smoothstep(0.42, 0.72, cldBase);
            vec3 cldDay = mix(vec3(0.44, 0.53, 0.66), vec3(1.0, 0.99, 0.98), pow(belly, 0.82));
            vec3 cldDusk = mix(vec3(0.52, 0.34, 0.42), vec3(1.06, 0.68, 0.46), belly);
            vec3 cldLit = mix(cldDay, cldDusk, tDusk);
            cldLit = mix(cldLit, vec3(0.08, 0.12, 0.22), tNight);
            sky = mix(sky, cldLit + vec3(0.42, 0.34, 0.20) * pow(mu, 10.0) * (1.0 - tNight) * belly, cldMask * 0.92);
          }

          // 밤 하늘 별빛 반짝임 (큐브 투영 점광원으로 천정 왜곡·대각선 줄무늬 방지)
          if (tNight > 0.58 && h > 0.10) {
            vec3 _ad = abs(d);
            vec2 _su = (_ad.y >= _ad.x && _ad.y >= _ad.z) ? (d.xz / _ad.y) : (_ad.x >= _ad.z ? d.zy / _ad.x : d.xy / _ad.z);
            vec2 _sg = _su * 165.0;
            vec2 _sid = floor(_sg);
            vec2 _sf = fract(_sg) - 0.5;
            float stCell = _cHash2(_sid);
            if (stCell > mix(0.986, 0.958, uIsUyuni)) {
              vec2 _sj = vec2(_cHash2(_sid + 13.7), _cHash2(_sid + 29.3)) - 0.5;
              float _sd = length(_sf - _sj * 0.55);
              float _pt = smoothstep(0.18, 0.02, _sd);
              float tw = 0.60 + 0.40 * sin(uCityTime * 2.4 + stCell * 900.0);
              sky += vec3(0.85, 0.92, 1.0) * smoothstep(0.58, 0.95, tNight) * _pt * tw * smoothstep(0.06, 0.32, h) * mix(0.72, 1.45, uIsUyuni);
            }
            if (uIsUyuni > 0.5) {
              float mwBand = exp(-pow((d.x * 0.72 - d.z * 0.65 - 0.12) * 3.4, 2.0));
              float mwCore = smoothstep(0.35, 0.88, _cFbm2(d.xz * 2.8 + vec2(0.8, -0.4))) * mwBand;
              sky += mix(vec3(0.06, 0.09, 0.19), vec3(0.16, 0.13, 0.22), mwCore) * mwCore * smoothstep(0.58, 0.95, tNight) * smoothstep(0.04, 0.34, h);
            }
          }
          // 남극 세종과학기지: 남반구 밤/황혼 오로라 커튼 (Aurora Australis)
          if (uIsAntarctica > 0.5 && uCityNight > 0.25 && h > 0.04) {
            float auFade = smoothstep(0.25, 0.78, uCityNight) * smoothstep(0.04, 0.20, h) * (1.0 - smoothstep(0.48, 0.88, h));
            float az = atan(d.z, d.x);
            float wave = sin(az * 3.0 + uCityTime * 0.22) * 0.12 + cos(az * 5.0 - uCityTime * 0.16) * 0.08;
            float bandDist = abs(h - (0.28 + wave));
            float curtain = exp(-bandDist * bandDist * 42.0);
            float rays = smoothstep(0.22, 0.82, _cFbm2(vec2(az * 7.5 + uCityTime * 0.06, h * 3.2 - uCityTime * 0.08)));
            float shiftC = smoothstep(0.26, 0.44, h);
            vec3 auCol = mix(vec3(0.08, 0.96, 0.54), vec3(0.62, 0.20, 0.86), shiftC * 0.78);
            sky += auCol * (curtain * (0.45 + 1.15 * rays)) * auFade * 0.82;
          }
          gl_FragColor = vec4(sky, 1.0);
        }
      `
    });
    skyMesh = new THREE.Mesh(skyGeo, skyMat);
    if (TV_LITE) skyMesh.renderOrder = 5; // 건물·땅에 가려진 하늘은 계산하지 않게 맨 뒤에 그림
    root.add(skyMesh);

    sunLight = new THREE.DirectionalLight(0xfffbeb, 1.95);
    sunLight.position.set(320, 480, 260);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 20;
    sunLight.shadow.camera.far = 5200;
    sunLight.shadow.camera.left = -2400;
    sunLight.shadow.camera.right = 2400;
    sunLight.shadow.camera.top = 2400;
    sunLight.shadow.camera.bottom = -2400;
    sunLight.shadow.bias = -0.00045;
    root.add(sunLight);
    root.add(sunLight.target);

    fillLight = new THREE.DirectionalLight(0x93c5fd, 0.52);
    fillLight.position.set(-240, 180, -220);
    root.add(fillLight);

    hemiLight = new THREE.HemisphereLight(0x9ecbff, 0x3b3e37, 0.56);
    root.add(hemiLight);

    nightSpot = new THREE.PointLight(0xfbbf24, 0, 600, 1.2);
    nightSpot.position.set(0, 120, 0);
    root.add(nightSpot);

    seoulMonumentLight1 = new THREE.PointLight(0xffe4b5, 0, 140, 1.1);
    seoulMonumentLight1.position.set(-996, 36, -2192);
    root.add(seoulMonumentLight1);

    seoulMonumentLight2 = new THREE.PointLight(0xfde68a, 0, 160, 1.1);
    seoulMonumentLight2.position.set(-1000, 42, -2410);
    root.add(seoulMonumentLight2);

    seoulGateLightSouth = new THREE.PointLight(0xfef3c7, 0, 140, 1.1);
    seoulGateLightSouth.position.set(-1149, 36, -935);
    root.add(seoulGateLightSouth);

    seoulGateLightEast = new THREE.PointLight(0xfef3c7, 0, 150, 1.1);
    seoulGateLightEast.position.set(1916, 36, -2210);
    root.add(seoulGateLightEast);

    {
      // Multi-ring radial horizon skirt so distant hills/ocean stretch organically without square borders
      const rings = 72;
      const segs = 96;
      const maxR = 28000;
      const positions = [];
      const normals = [];
      const indices = [];
      for (let r = 0; r <= rings; r++) {
        const t = r / rings;
        const rad = r === 0 ? 0 : Math.pow(t, 2.70) * maxR;
        for (let s = 0; s <= segs; s++) {
          const ang = (s / segs) * Math.PI * 2;
          positions.push(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
          normals.push(0, 1, 0);
        }
      }
      const stride = segs + 1;
      for (let r = 0; r < rings; r++) {
        for (let s = 0; s < segs; s++) {
          const a = r * stride + s;
          const b = a + stride;
          const c = a + 1;
          const d = b + 1;
          indices.push(a, c, b, b, c, d);
        }
      }
      const hGeo = new THREE.BufferGeometry();
      hGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      hGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      hGeo.setIndex(indices);

      horizonLandMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setRGB(0.12, 0.28, 0.13, THREE.LinearSRGBColorSpace),
        roughness: 0.95,
        metalness: 0.0
      });
      horizonLandMat.userData.sharedMat = true;
      patchTerrainShader(horizonLandMat, 'KoreaTerrainMat', { isHorizon: true });

      horizonOceanMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setRGB(0.03, 0.16, 0.30, THREE.LinearSRGBColorSpace),
        roughness: 0.16,
        metalness: 0.32
      });
      horizonOceanMat.userData.sharedMat = true;
      patchWaterShader(horizonOceanMat, { isHorizon: true });

      horizonBasicMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.92 });
      horizonBasicMat.userData.sharedMat = true;
      groundMesh = new THREE.Mesh(hGeo, horizonBasicMat);
      groundMesh.position.y = -0.35;
      groundMesh.receiveShadow = true;
      groundMesh.frustumCulled = false;
      root.add(groundMesh);
    }

    waterMesh = new THREE.Mesh(
      new THREE.RingGeometry(80, 1500, 48),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.2, metalness: 0.35 })
    );
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = 0.02;
    waterMesh.visible = false;
    root.add(waterMesh);

    parksGroup = new THREE.Group();
    parksGroup.position.y = 0.08;
    root.add(parksGroup);

    roadsGroup = new THREE.Group();
    roadsGroup.position.y = 0.12;
    root.add(roadsGroup);

    buildingsGroup = new THREE.Group();
    root.add(buildingsGroup);

    propsGroup = new THREE.Group();
    root.add(propsGroup);

    landmarkGroup = new THREE.Group();
    root.add(landmarkGroup);

    // 서울 분지 바탕 지형 (청크 밖 산·한강·시가지)
    seoulBackdrop = createSeoulBackdrop();
    root.add(seoulBackdrop.group);

    landmarkLod = createLandmarkLodManager({ renderer, TV_LITE: TV_LITE || TV_BROWSER });
    root.add(landmarkLod.splatGroup);

    ensureSpotHighlight();

    controls.addEventListener('start', () => {
      activeGlide = null;
    });
  }

  function ensureCityEnvMap() {
    if ((cityEnvTex && cityEnvNightTex) || !renderer) return;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    const buildEnv = (isNight) => {
      const envScene = new THREE.Scene();
      const domeGeo = new THREE.SphereGeometry(50, 32, 20);
      const domeMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: 'varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: isNight
          ? `
            varying vec3 vPos;
            void main() {
              vec3 d = normalize(vPos);
              float h = d.y;
              vec3 skyTop = vec3(0.03, 0.06, 0.16);
              vec3 skyHor = vec3(0.18, 0.24, 0.42);
              vec3 cityGlow = vec3(0.65, 0.42, 0.18) * pow(max(0.0, 1.0 - abs(h) * 3.0), 2.0);
              vec3 ground = vec3(0.04, 0.05, 0.08);
              vec3 col = h >= 0.0 ? mix(skyHor, skyTop, pow(h, 0.5)) + cityGlow : mix(skyHor * 0.4, ground, pow(-h, 0.45));
              gl_FragColor = vec4(col, 1.0);
            }
          `
          : `
            varying vec3 vPos;
            void main() {
              vec3 d = normalize(vPos);
              float h = d.y;
              vec3 skyTop = vec3(0.16, 0.42, 0.80);
              vec3 skyHor = vec3(0.76, 0.86, 0.96);
              vec3 sunGlow = vec3(2.2, 1.85, 1.35) * pow(max(0.0, dot(normalize(vec3(0.55, 0.55, 0.45)), d)), 10.0);
              vec3 ground = vec3(0.16, 0.18, 0.20);
              vec3 col = h >= 0.0 ? mix(skyHor, skyTop, pow(h, 0.52)) + sunGlow : mix(skyHor * 0.5, ground, pow(-h, 0.45));
              gl_FragColor = vec4(col, 1.0);
            }
          `
      });
      const dome = new THREE.Mesh(domeGeo, domeMat);
      envScene.add(dome);
      const panelGeo = new THREE.PlaneGeometry(18, 7);
      const warmPanelMat = new THREE.MeshBasicMaterial({
        color: isNight ? new THREE.Color(2.2, 1.45, 0.72) : new THREE.Color(1.9, 1.85, 1.65),
        side: THREE.DoubleSide
      });
      const coolPanelMat = new THREE.MeshBasicMaterial({
        color: isNight ? new THREE.Color(0.5, 1.25, 2.2) : new THREE.Color(0.85, 1.45, 2.2),
        side: THREE.DoubleSide
      });
      const warmP = new THREE.Mesh(panelGeo, warmPanelMat);
      warmP.position.set(16, 4, 14);
      warmP.lookAt(0, 0, 0);
      const coolP = new THREE.Mesh(panelGeo, coolPanelMat);
      coolP.position.set(-18, 5, -14);
      coolP.lookAt(0, 0, 0);
      envScene.add(warmP, coolP);
      const rt = pmrem.fromScene(envScene, 0.035);
      domeGeo.dispose();
      domeMat.dispose();
      panelGeo.dispose();
      warmPanelMat.dispose();
      coolPanelMat.dispose();
      return rt.texture;
    };

    if (!cityEnvTex) cityEnvTex = buildEnv(false);
    if (!cityEnvNightTex) cityEnvNightTex = buildEnv(true);
    pmrem.dispose();
  }

  function ensureSpotHighlight() {
    if (spotHighlight || !root) return;
    landmarkHighlight = createLandmarkHighlight(root);
    const grp = new THREE.Group();
    grp.name = 'LandmarkTourSpotHighlight';
    grp.visible = false;
    grp.userData.noCollision = true;

    const discTex = createRadialGlowTexture('rgba(253, 224, 71, 0.42)', 'rgba(245, 158, 11, 0.12)');
    discTex.userData.sharedTex = true;
    const discGeo = new THREE.PlaneGeometry(2.6, 2.6);
    discGeo.rotateX(-Math.PI / 2);
    const discMat = new THREE.MeshBasicMaterial({
      map: discTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide
    });
    const discMesh = new THREE.Mesh(discGeo, discMat);
    discMesh.renderOrder = 22;

    const innerRingGeo = new THREE.RingGeometry(0.86, 1.0, 48);
    innerRingGeo.rotateX(-Math.PI / 2);
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide
    });
    const innerRingMesh = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRingMesh.renderOrder = 23;

    const pulseRingGeo = new THREE.RingGeometry(0.90, 1.0, 48);
    pulseRingGeo.rotateX(-Math.PI / 2);
    const pulseRingMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide
    });
    const pulseRingMesh = new THREE.Mesh(pulseRingGeo, pulseRingMat);
    pulseRingMesh.renderOrder = 23;

    const zoneGroup = new THREE.Group();
    zoneGroup.add(discMesh, innerRingMesh, pulseRingMesh);

    const beamGeo = new THREE.CylinderGeometry(0.055, 0.014, 1.0, 12);
    beamGeo.translate(0, 0.5, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true
    });
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.renderOrder = 21;

    const headGeo = new THREE.ConeGeometry(0.68, 1.15, 4);
    headGeo.rotateY(Math.PI / 4);
    headGeo.rotateX(Math.PI);
    headGeo.translate(0, 0.575, 0);
    const shaftGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.85, 4);
    shaftGeo.rotateY(Math.PI / 4);
    shaftGeo.translate(0, 1.575, 0);
    const arrowGeo = mergeGeometriesSimple([headGeo, shaftGeo]);

    const arrowMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true
    });
    const arrowOutlineMat = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true
    });

    const arrowMesh = new THREE.Mesh(arrowGeo, arrowMat);
    arrowMesh.renderOrder = 25;
    const arrowOutline = new THREE.Mesh(arrowGeo, arrowOutlineMat);
    arrowOutline.scale.set(1.16, 1.08, 1.16);
    arrowOutline.position.y = -0.05;
    arrowOutline.renderOrder = 24;

    const arrowPivot = new THREE.Group();
    arrowPivot.add(arrowOutline, arrowMesh);

    for (const m of [discMat, innerRingMat, pulseRingMat, beamMat, arrowMat, arrowOutlineMat]) {
      m.userData.sharedMat = true;
    }

    grp.add(zoneGroup, beamMesh, arrowPivot);
    root.add(grp);

    spotHighlight = {
      group: grp,
      zoneGroup,
      discMat,
      innerRingMat,
      pulseRingMesh,
      pulseRingMat,
      beamMesh,
      beamMat,
      arrowPivot,
      arrowMat,
      arrowOutlineMat,
      phase: 0
    };
  }

  // 도시 여행(landmark-tour)이 매 프레임 부름. 바로가기 버튼으로 갔을 때는 update() 가 직접 부름 (클로드)
  let tourHlAt = -10;
  let fastSpotGlow = null;
  function spotGlowFor(id) {
    if (!id) return null;
    const sp = (CITY_FAST_SPOTS[currentLandmarkId] || []).find((s) => s.id === id.replace(/-encore$/, ''));
    const glow = sp?.glow || null;
    if (!glow || currentLandmarkId !== 'seoul-tower' || !seoulRefModel) return glow;
    landmarkGroup.updateMatrixWorld(true);
    const mw = seoulRefModel.matrixWorld;
    const tv = new THREE.Vector3();
    return {
      pick: glow.pick?.map(([x, z, y]) => {
        tv.set(x, y ?? 0, z).applyMatrix4(mw);
        return y != null ? [tv.x, tv.z, tv.y] : [tv.x, tv.z];
      }),
      paths: glow.paths?.map((path) => ({
        ...path,
        p: path.p.map(([x, z]) => {
          tv.set(x, 0, z).applyMatrix4(mw);
          return [tv.x, tv.z];
        })
      }))
    };
  }
  function updateTourHighlight(targetVec, alpha, dt = 0) {
    tourHlAt = animTime;
    fastSpotGlow = null;
    drawTourHighlight(targetVec, alpha, dt, spotGlowFor(activeSpotId));
  }
  function drawTourHighlight(targetVec, alpha, dt = 0, glow = null) {
    ensureSpotHighlight();
    if (!spotHighlight) return;
    const a = THREE.MathUtils.clamp(alpha || 0, 0, 1);
    // 명소 외형에 외곽선을 두를 수 있으면 그걸로 강조하고 동그라미·화살표는 숨김 (못 찾는 곳만 동그라미·화살표)
    if (landmarkHighlight?.update(active ? targetVec : null, a, dt, nightBlend, glow)) {
      spotHighlight.group.visible = false;
      return;
    }
    if (!active || !targetVec || a <= 0.005) {
      spotHighlight.group.visible = false;
      return;
    }

    spotHighlight.group.visible = true;
    spotHighlight.phase += Math.max(0, dt || 0);
    const t = spotHighlight.phase;

    const tx = targetVec.x;
    const ty = targetVec.y;
    const tz = targetVec.z;
    const camDist = Math.max(12, camera.position.distanceTo(targetVec));
    const unit = THREE.MathUtils.clamp(camDist * 0.038, 1.5, 28.0);
    const ringR = THREE.MathUtils.clamp(camDist * 0.105, 6.0, 38.0);

    // Zone disc & expanding pulse ring around target focal plane
    spotHighlight.zoneGroup.position.set(tx, ty, tz);
    spotHighlight.zoneGroup.scale.setScalar(ringR);
    spotHighlight.discMat.opacity = 0.22 * a;
    spotHighlight.innerRingMat.opacity = 0.56 * a;

    const pulseCycle = (t * 0.55) % 1.0;
    const pulseScale = 0.95 + pulseCycle * 0.95;
    spotHighlight.pulseRingMesh.scale.setScalar(pulseScale);
    spotHighlight.pulseRingMat.opacity = Math.sin(Math.PI * Math.min(1, pulseCycle * 1.15)) * (1.0 - pulseCycle) * 0.65 * a;

    // Anchor floating chevron cleanly above roof/statue top while staying inside viewport top edge
    const rawTop = getSurfaceHeightAt(tx, tz, 4);
    const roofTop = rawTop > -40 ? Math.max(ty, rawTop) : ty;
    const minTipY = ty + unit * 0.45;
    let tipY = roofTop + unit * 0.75;

    camera.updateMatrixWorld();
    const topCheckOffset = unit * 2.25;
    let wasClamped = false;
    _hlProj.set(tx, tipY + topCheckOffset, tz).project(camera);
    if (_hlProj.y > 0.56 && tipY > minTipY) {
      let lo = minTipY;
      let hi = tipY;
      for (let i = 0; i < 7; i++) {
        const mid = (lo + hi) * 0.5;
        if (_hlProj.set(tx, mid + topCheckOffset, tz).project(camera).y > 0.56) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      tipY = lo;
      wasClamped = rawTop > -40 && tipY < rawTop + unit * 0.25;
    }

    const bob = Math.sin(t * 3.1) * unit * 0.16;
    const finalTipY = tipY + bob;
    spotHighlight.arrowPivot.position.set(tx, finalTipY, tz);
    spotHighlight.arrowPivot.scale.setScalar(unit);
    spotHighlight.arrowPivot.rotation.y = t * 1.15;

    // Slight brightening at night while avoiding eye-searing neon glare
    spotHighlight.arrowMat.depthTest = !wasClamped;
    spotHighlight.arrowOutlineMat.depthTest = !wasClamped;
    spotHighlight.beamMat.depthTest = !wasClamped;
    spotHighlight.arrowMat.color.setHex(nightBlend > 0.45 ? 0xfde047 : 0xfbbf24);
    spotHighlight.arrowMat.opacity = 0.92 * a;
    spotHighlight.arrowOutlineMat.opacity = 0.78 * a;

    const beamH = Math.max(0.4, finalTipY - ty);
    spotHighlight.beamMesh.position.set(tx, ty, tz);
    spotHighlight.beamMesh.scale.set(unit, beamH, unit);
    spotHighlight.beamMat.opacity = 0.30 * a;
  }

  function disposeMaterialAndTextures(mat) {
    if (!mat || mat.userData?.sharedMat) return;
    for (const slot of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'bumpMap', 'emissiveMap', 'aoMap', 'alphaMap', 'lightMap', 'specularMap']) {
      const tex = mat[slot];
      if (tex && !tex.userData?.sharedTex && !tex.isCubeTexture) {
        tex.image?.close?.();
        tex.dispose();
      }
      mat[slot] = null;
    }
    mat.dispose();
  }

  function disposeObjTree(obj) {
    if (!obj) return;
    obj.traverse((ch) => {
      meshEntryCache.delete(ch);
      meshGridCache.delete(ch);
      if (ch.userData && ch.userData.sharedTreeAsset) {
        if (ch.isInstancedMesh) ch.dispose();
        return;
      }
      if (ch.geometry) ch.geometry.dispose();
      if (ch.isInstancedMesh) ch.dispose();
      if (ch.material) {
        if (Array.isArray(ch.material)) {
          for (let i = 0; i < ch.material.length; i++) disposeMaterialAndTextures(ch.material[i]);
        } else {
          disposeMaterialAndTextures(ch.material);
        }
      }
    });
  }

  function clearGroup(grp) {
    if (!grp) return;
    if (grp === landmarkGroup || grp === buildingsGroup) invalidateObstacleCache();
    while (grp.children.length > 0) {
      const ch = grp.children[0];
      grp.remove(ch);
      disposeObjTree(ch);
    }
    if (grp === landmarkGroup) {
      seoulStreamMap.clear();
      seoulInFlight = 0;
      gangnamStreetShowcase = null;
      landmarkLod?.clear();
      pruneLandmarkOverlays();
    }
  }

  function buildLandmarkModel(id) {
    clearGroup(landmarkGroup);
    londonWheel = null;
    cosmoWheel = null;
    torchFlame = null;
    towerBeacon = null;

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.75 });
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.6 });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0x92400e,
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.7
    });

    if (id === 'paris-eiffel') {
      const legGeo = new THREE.CylinderGeometry(0.14, 0.32, 3.2, 6);
      for (const [lx, lz, rx, rz] of [
        [-0.95, -0.95, 0.24, -0.24],
        [0.95, -0.95, 0.24, 0.24],
        [-0.95, 0.95, -0.24, -0.24],
        [0.95, 0.95, -0.24, 0.24]
      ]) {
        const leg = new THREE.Mesh(legGeo, goldMat);
        leg.position.set(lx, 1.5, lz);
        leg.rotation.set(rx, 0, rz);
        landmarkGroup.add(leg);
      }
      const deck1 = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.22, 1.7), goldMat);
      deck1.position.y = 2.8;
      const mid = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.65, 3.0, 4), goldMat);
      mid.rotation.y = Math.PI / 4;
      mid.position.y = 4.3;
      const deck2 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.2, 0.75), goldMat);
      deck2.position.y = 5.75;
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.26, 3.2, 6), goldMat);
      spire.position.y = 7.35;
      landmarkGroup.add(deck1, mid, deck2, spire);
      return;
    }

    if (id === 'seoul-tower' || id === 'tokyo-tower') {
      const isTokyo = id === 'tokyo-tower';
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 1.4, 0.8, 8),
        new THREE.MeshStandardMaterial({ color: isTokyo ? 0xdc2626 : 0x475569, roughness: 0.7 })
      );
      base.position.y = 0.4;
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(isTokyo ? 0.16 : 0.26, isTokyo ? 0.85 : 0.34, 5.4, 12),
        new THREE.MeshStandardMaterial({ color: isTokyo ? 0xef4444 : 0xf1f5f9, roughness: 0.4 })
      );
      shaft.position.y = 3.3;
      const obs = new THREE.Mesh(
        new THREE.CylinderGeometry(0.85, 0.65, 0.75, 16),
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0ea5e9,
          emissiveIntensity: 0.65,
          roughness: 0.2
        })
      );
      obs.position.y = 6.1;
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.08, 2.2, 8), stoneMat);
      ant.position.y = 7.5;
      towerBeacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e })
      );
      towerBeacon.position.y = 8.65;
      landmarkGroup.add(base, shaft, obs, ant, towerBeacon);
      return;
    }

    if (id === 'ny-liberty') {
      const island = new THREE.Mesh(
        new THREE.CylinderGeometry(2.1, 2.4, 0.35, 10),
        new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.9 })
      );
      island.position.y = 0.17;
      const ped = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 2.4, 1.6),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.8 })
      );
      ped.position.y = 1.4;
      const copperMat = new THREE.MeshStandardMaterial({ color: 0x5eead4, roughness: 0.55 });
      const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.62, 2.6, 10), copperMat);
      robe.position.y = 3.9;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 12), copperMat);
      head.position.y = 5.4;
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.4, 8), copperMat);
      arm.position.set(0.45, 5.4, 0);
      arm.rotation.z = -0.3;
      torchFlame = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, 0.42, 8),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      torchFlame.position.set(0.68, 6.22, 0);
      landmarkGroup.add(island, ped, robe, head, arm, torchFlame);
      return;
    }

    if (id === 'giza-pyramid') {
      const sandMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.92 });
      const pyrMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.85 });
      for (const [px, pz, r, h] of [
        [0, 0, 2.7, 3.2],
        [-3.6, -2.5, 2.1, 2.5],
        [3.4, 2.2, 1.3, 1.5]
      ]) {
        const p = new THREE.Mesh(new THREE.ConeGeometry(r, h, 4), pyrMat);
        p.rotation.y = Math.PI / 4;
        p.position.set(px, h / 2, pz);
        landmarkGroup.add(p);
      }
      // Sphinx
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 1.8), sandMat);
      body.position.set(2.4, 0.28, -2.2);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 10), sandMat);
      head.position.set(2.4, 0.72, -1.5);
      landmarkGroup.add(body, head);
      return;
    }

    if (id === 'rome-colosseum') {
      const travMat = new THREE.MeshStandardMaterial({ color: 0xe7d3b0, roughness: 0.85 });
      const outer = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.5, 1.7, 28, 1, true), travMat);
      outer.material.side = THREE.DoubleSide;
      outer.position.y = 0.85;
      const inner = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 1.2, 24, 1, true), travMat);
      inner.material.side = THREE.DoubleSide;
      inner.position.y = 0.6;
      const arena = new THREE.Mesh(
        new THREE.CircleGeometry(1.7, 24),
        new THREE.MeshStandardMaterial({ color: 0xd6b88d, roughness: 0.9 })
      );
      arena.rotation.x = -Math.PI / 2;
      arena.position.y = 0.05;
      landmarkGroup.add(outer, inner, arena);
      return;
    }

    if (id === 'agra-tajmahal') {
      const marble = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.45, 3.8), marble);
      plinth.position.y = 0.22;
      const main = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.6, 2.1), marble);
      main.position.y = 1.25;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.85, 18, 14), marble);
      dome.scale.set(1, 1.25, 1);
      dome.position.y = 2.35;
      const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.65, 6), goldMat);
      finial.position.y = 3.55;
      landmarkGroup.add(plinth, main, dome, finial);
      for (const [mx, mz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) {
        const min = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 2.4, 10), marble);
        min.position.set(mx, 1.4, mz);
        landmarkGroup.add(min);
      }
      const pool = new THREE.Mesh(
        new THREE.PlaneGeometry(0.9, 3.6),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15 })
      );
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(0, 0.03, 3.8);
      landmarkGroup.add(pool);
      return;
    }

    if (id === 'sydney-opera') {
      const shellMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, side: THREE.DoubleSide });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.35, 2.6), stoneMat);
      deck.position.y = 0.18;
      landmarkGroup.add(deck);
      for (const [sx, sz, sScale, rot] of [
        [-1.1, 0, 1.1, 0.35],
        [-0.35, 0.15, 1.35, 0.3],
        [0.45, -0.1, 1.2, -0.3],
        [1.15, 0.1, 0.95, -0.35]
      ]) {
        const shell = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 12, 0, Math.PI * 0.75, 0, Math.PI * 0.6), shellMat);
        shell.scale.set(0.75 * sScale, 1.35 * sScale, 0.9 * sScale);
        shell.position.set(sx, 0.35, sz);
        shell.rotation.z = rot;
        landmarkGroup.add(shell);
      }
      return;
    }

    if (id === 'rio-christ') {
      const mtn = new THREE.Mesh(
        new THREE.ConeGeometry(2.6, 3.2, 12),
        new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.9 })
      );
      mtn.position.y = 1.6;
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.9, 8), stoneMat);
      ped.position.y = 3.5;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 1.8, 10), stoneMat);
      body.position.y = 4.85;
      const arms = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.22, 0.24), stoneMat);
      arms.position.y = 5.4;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), stoneMat);
      head.position.y = 5.9;
      landmarkGroup.add(mtn, ped, body, arms, head);
      return;
    }

    if (id === 'london-bigben') {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(0.9, 4.4, 0.9), new THREE.MeshStandardMaterial({ color: 0xd6b88d, roughness: 0.7 }));
      tower.position.set(-1.5, 2.2, 0);
      const clock = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.95, 16), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
      clock.rotation.x = Math.PI / 2;
      clock.position.set(-1.5, 3.9, 0);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.5, 4), darkMetalMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.set(-1.5, 5.15, 0);
      landmarkGroup.add(tower, clock, roof);

      // London Eye
      londonWheel = new THREE.Group();
      londonWheel.position.set(2.0, 2.8, 0);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.08, 8, 32), stoneMat);
      londonWheel.add(rim);
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 4.2, 4), darkMetalMat);
        spoke.rotation.z = ang;
        londonWheel.add(spoke);
        const pod = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.4 }));
        pod.position.set(Math.cos(ang) * 2.1, Math.sin(ang) * 2.1, 0);
        londonWheel.add(pod);
      }
      landmarkGroup.add(londonWheel);
      return;
    }

    // Generic plaza monument
    const mon = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.65, 3.2, 8), goldMat);
    mon.position.y = 1.6;
    landmarkGroup.add(mon);
  }

  function buildFallbackCityBlocks(groundType) {
    clearGroup(buildingsGroup);
    clearGroup(roadsGroup);
    clearGroup(parksGroup);
    clearGroup(propsGroup);
    buildingColliders = [];
    if (groundType === 'desert' || groundType === 'mountain') return;

    const ringCount = groundType === 'harbor' ? 14 : 28;
    const mats = [buildingDayMat, buildingAltMat, buildingGlassMat];
    for (let i = 0; i < ringCount; i++) {
      const ang = (i / ringCount) * Math.PI * 2 + (i % 3) * 0.14;
      const dist = 145 + ((i * 58) % 280);
      const w = 16 + (i % 4) * 7.5;
      const d = 16 + ((i + 2) % 4) * 6.5;
      const h = 18 + ((i * 23) % 72);
      const wallMat = mats[i % mats.length];
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]
      );
      const bx = Math.cos(ang) * dist;
      const bz = Math.sin(ang) * dist;
      mesh.position.set(bx, h / 2, bz);
      mesh.rotation.y = ang;
      buildingsGroup.add(mesh);
      const r = Math.max(w, d) * 0.55;
      buildingColliders.push({ minX: bx - r, maxX: bx + r, minZ: bz - r, maxZ: bz + r });
    }
  }

  function addTreeAt(x, z, scale = 1) {
    const tpls = getBotanicalTreeTemplates();
    const { heroMat } = getBotanicalMaterials(envShaderUniforms);
    const geom = (Math.abs(Math.sin(x * 12.9 + z * 78.2)) > 0.45) ? tpls.urbanZelkova : tpls.urbanPine;
    const mesh = new THREE.Mesh(geom, heroMat);
    mesh.position.set(x, -0.08 * scale, z);
    mesh.rotation.y = (x * 0.7 + z * 1.1) % (Math.PI * 2);
    mesh.scale.setScalar(scale * 0.85);
    mesh.userData.sharedTreeAsset = true;
    propsGroup.add(mesh);
  }

  function addLampAt(x, z) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 4.6, 6), lampPoleMat);
    pole.position.set(x, 2.3, z);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 6, 6), lampBulbMat);
    bulb.position.set(x, 4.7, z);
    propsGroup.add(pole, bulb);
  }

  function buildRoadRibbon(pts, width) {
    if (pts.length < 2) return null;
    const positions = [];
    const indices = [];
    const hw = width / 2;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const dx = next[0] - prev[0];
      const dz = next[1] - prev[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * hw;
      const nz = (dx / len) * hw;
      positions.push(p[0] + nx, 0, p[1] + nz, p[0] - nx, 0, p[1] - nz);
      if (i > 0) {
        const base = (i - 1) * 2;
        indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, roadAsphaltMat);
  }

  async function fetchAndBuildOsmCity(lat, lon) {
    if (activeAbort) activeAbort.abort();
    activeAbort = new AbortController();
    const timer = setTimeout(() => activeAbort.abort(), 6000);

    try {
      const q = `[out:json][timeout:5];(way["building"](around:420,${lat},${lon});way["highway"~"primary|secondary|tertiary|residential"](around:420,${lat},${lon});way["leisure"="park"](around:420,${lat},${lon}););out geom;`;
      const res = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        body: q,
        signal: activeAbort.signal
      });
      clearTimeout(timer);
      if (!res.ok) return;
      const data = await res.json();
      if (!active || !data?.elements?.length) return;

      const cosLat = Math.cos(THREE.MathUtils.degToRad(lat));
      const toLocalXZ = (pLat, pLon) => [
        ((pLon - lon) * 111320 * cosLat) / METERS_PER_UNIT,
        (-(pLat - lat) * 111320) / METERS_PER_UNIT
      ];

      let addedBuildings = 0;
      const newBuildings = [];
      const newColliders = [];
      const newRoads = [];
      const newParks = [];
      const lampPositions = [];
      const treePositions = [];
      const wallMats = [buildingDayMat, buildingAltMat, buildingGlassMat];

      const clearR = currentLandmarkId === 'seoul-tower' ? 680 : PLAZA_CLEAR_RADIUS;
      for (const el of data.elements) {
        if (el.type !== 'way' || !el.geometry || el.geometry.length < 2) continue;

        if (el.tags?.building && el.geometry.length >= 3 && addedBuildings < 260) {
          const pts = el.geometry.map((g) => toLocalXZ(g.lat, g.lon));
          let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
          for (const [x, z] of pts) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (z < minZ) minZ = z;
            if (z > maxZ) maxZ = z;
          }
          const cx = (minX + maxX) / 2;
          const cz = (minZ + maxZ) / 2;
          if (currentLandmarkId === 'seoul-tower' && cx >= -1900 && cx <= 680 && cz >= -1900 && cz <= 700) continue;
          if (Math.hypot(cx, cz) < clearR) continue;

          const shape = new THREE.Shape();
          pts.forEach(([x, z], idx) => {
            if (idx === 0) shape.moveTo(x, -z);
            else shape.lineTo(x, -z);
          });
          const levels = Number(el.tags['building:levels']) || (2 + (addedBuildings % 6));
          const height = THREE.MathUtils.clamp((levels * 3.4) / METERS_PER_UNIT, 6, 120);
          const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
          geo.rotateX(-Math.PI / 2);
          const wallMat = wallMats[addedBuildings % wallMats.length];
          const mesh = new THREE.Mesh(geo, [roofMat, wallMat]);
          newBuildings.push(mesh);
          newColliders.push({ minX, maxX, minZ, maxZ });
          addedBuildings++;
        } else if (el.tags?.highway) {
          const pts = el.geometry.map((g) => toLocalXZ(g.lat, g.lon));
          const hw = el.tags.highway === 'primary' ? 7.5 : el.tags.highway === 'secondary' ? 5.5 : 3.5;
          const ribbon = buildRoadRibbon(pts, hw);
          if (ribbon) newRoads.push(ribbon);
          if (lampPositions.length < 55 && pts.length >= 2) {
            const mid = pts[Math.floor(pts.length / 2)];
            if (Math.hypot(mid[0], mid[1]) > PLAZA_CLEAR_RADIUS + 8) {
              lampPositions.push([mid[0] + hw * 0.65, mid[1]]);
              if (treePositions.length < 70) {
                treePositions.push([mid[0] - hw * 0.75, mid[1]]);
              }
            }
          }
        } else if (el.tags?.leisure === 'park' && el.geometry.length >= 3 && newParks.length < 24) {
          const pts = el.geometry.map((g) => toLocalXZ(g.lat, g.lon));
          const shape = new THREE.Shape();
          pts.forEach(([x, z], idx) => {
            if (idx === 0) shape.moveTo(x, -z);
            else shape.lineTo(x, -z);
          });
          const geo = new THREE.ShapeGeometry(shape);
          geo.rotateX(-Math.PI / 2);
          newParks.push(new THREE.Mesh(geo, parkMat));
          if (treePositions.length < 90) {
            const p0 = pts[0];
            if (Math.hypot(p0[0], p0[1]) > PLAZA_CLEAR_RADIUS + 6) {
              treePositions.push(p0);
            }
          }
        }
      }

      if (!active) return;
      if (newBuildings.length > 0) {
        clearGroup(buildingsGroup);
        newBuildings.forEach((m) => {
          m.castShadow = true;
          m.receiveShadow = true;
          buildingsGroup.add(m);
        });
        buildingColliders = newColliders;
      }
      if (newRoads.length > 0) {
        clearGroup(roadsGroup);
        newRoads.forEach((r) => roadsGroup.add(r));
      }
      if (newParks.length > 0) {
        clearGroup(parksGroup);
        newParks.forEach((p) => parksGroup.add(p));
      }
      clearGroup(propsGroup);
      lampPositions.forEach(([lx, lz]) => addLampAt(lx, lz));
      treePositions.forEach(([tx, tz], idx) => addTreeAt(tx, tz, 0.85 + (idx % 3) * 0.2));
    } catch {
      clearTimeout(timer);
    }
  }

  const SIMPLE_GLOW_SPECS = {
    TowerShaftGlow: [0x000000, 0xc0447d, 0, 0.65],
    LobbyGlass: [null, null, 0.14, 0.54],
    MintGlass: [null, null, 0.14, 0.54],
    FerryCabinGlass: [null, null, 0.14, 0.54],
    ArenaGlass: [null, null, 0.14, 0.54],
    OperaGatRoof: [0x000000, 0x1e293b, 0, 0.20],
    Parc1Red: [0x000000, 0xb91c1c, 0, 0.42],
    AssemblyDomeTurq: [0x000000, 0x0d9488, 0, 0.42],
    BridgeSteelArch: [0x000000, 0x0d9488, 0, 0.42],
    Granite: [0x000000, 0x3b2f21, 0, 0.22],
    GraniteLight: [0x000000, 0x3b2f21, 0, 0.22],
    GraniteWarm: [0x000000, 0x3b2f21, 0, 0.22],
    GateStone: [0x000000, 0x3b2f21, 0, 0.22],
    GateFortress: [0x000000, 0x3b2f21, 0, 0.22],
    GateDancheongRed: [0x000000, 0x45120e, 0, 0.22],
    GateDancheongGrn: [0x000000, 0x0f4032, 0, 0.24],
    GateGold: [0x000000, 0xd97706, 0.08, 0.45],
    RoyalGold: [0x000000, 0xd97706, 0.08, 0.45],
    DDPAluminum: [0x000000, 0x475569, 0, 0.22],
    CathedralBrick: [0x000000, 0x2e1712, 0, 0.18],
    YiBronze: [null, null, 0.08, 0.42],
    YiPatinaBronze: [null, null, 0.08, 0.42],
    HanjiWhite: [0x000000, 0xd99b4e, 0, 0.26],
    BridgeCedarWood: [0x000000, 0x78350f, 0, 0.26],
    BridgeLampGlow: [0x000000, 0xd9a24c, 0, 0.82],
    BridgeRedArch: [0x000000, 0xb91c1c, 0, 0.38],
    BridgeCyanSteel: [0x000000, 0x0891b2, 0, 0.40],
    BridgeWhitePylon: [0x000000, 0x64748b, 0, 0.24],
    BridgeSilverSteel: [0x000000, 0x334155, 0, 0.18],
    BridgeDarkSteel: [0x000000, 0x334155, 0, 0.18],
    BridgeGoldCap: [0x000000, 0xd97706, 0.12, 0.44],
    RainbowCyanGlow: [0x22d3ee, 0x22d3ee, 0.30, 0.78],
    RainbowPinkGlow: [0xf472b6, 0xf472b6, 0.28, 0.76],
    SeoulMountainForestMat: [0x000000, 0x0a140d, 0, 0.05],
    DesertTerrainMat: [0x000000, 0x000000, 0, 0],
    EiffelGlow: [0xd69b3a, 0xd69b3a, 0.14, 0.68],
    ClockFace: [0xd69b3a, 0xd69b3a, 0.14, 0.68],
    ColosseumGlow: [0x000000, 0xf59e0b, 0.0, 1.25],
    TorchFlame: [0xe06d24, 0xe06d24, 1.10, 1.18],
    EiffelIron: [0x000000, 0xa35a12, 0, 0.18],
    Travertine: [0x000000, 0x8f5b1a, 0, 0.10],
    Soapstone: [0x000000, 0xb57b24, 0, 0.18],
    Limestone: [0x000000, 0xb57b24, 0, 0.18],
    OperaShell: [0x000000, 0x94b8db, 0, 0.24],
    WhiteMarble: [0x000000, 0x9fb0c4, 0, 0.24],
    TowerRed: [0x000000, 0xb92b2b, 0, 0.45],
    UyuniTerrainMat: [0x000000, 0x000000, 0, 0],
    UyuniSaltPure: [0x000000, 0x000000, 0, 0],
    UyuniCactus: [0x000000, 0x000000, 0, 0],
    UyuniFlagGreen: [0x000000, 0x000000, 0, 0],
    PolarSnowTerrainMat: [0x000000, 0x000000, 0, 0],
    IcebergBlueMat: [0x000000, 0x0e2a45, 0, 0.14],
    SejongStationRed: [0x000000, 0x451408, 0, 0.10],
    SejongGreenhouseGlow: [0x000000, 0x4ade80, 0, 0.72],
    CappadociaTerrainMat: [0x000000, 0x000000, 0, 0],
    CappadociaTuffRock: [0x000000, 0x000000, 0, 0],
    CappadociaTownStone: [0x000000, 0x000000, 0, 0],
    BalloonBurnerGlow: [0xf97316, 0xffedd5, 0.95, 2.20],
    BalloonSilkWarm: [0x2a1408, 0xfb923c, 0.12, 0.72],
    BalloonTurquoise: [0x000000, 0x0e7490, 0, 0.24],
    BalloonSaffron: [0x000000, 0xd97706, 0, 0.28],
    BalloonRose: [0x000000, 0x9f1239, 0, 0.24],
    BalloonEmerald: [0x000000, 0x047857, 0, 0.24],
    SagradaSandstone: [0x000000, 0x9c6e3b, 0, 0.14],
    MarbleWhite: [0x000000, 0x94a3b8, 0, 0.12],
    JpMeijiRedBrick: [0x000000, 0x7c2d12, 0, 0.12],
    JpCopperPatina: [0x000000, 0x155e75, 0, 0.14],
    JpGlassCurtain: [0x000000, 0x3b6e94, 0, 0.24],
    JpSkytreeWhite: [0x000000, 0xb8c4d4, 0, 0.16],
    JpShuVermilion: [0x000000, 0x991b1b, 0, 0.16],
    VehicleHeadlight: [0x78552b, 0xfff2c2, 0.12, 1.35],
    TowerWhite: [0x000000, 0xc7ad6f, 0, 0.40],
    DeckGlass: [0x000000, 0x2b8ec2, 0, 0.40],
    EyePod: [0x000000, 0x2b8ec2, 0, 0.65],
    TradDancheong: [0x000000, 0x92400e, 0, 0.14],
    TradPagodaGranite: [0x000000, 0xd6c49a, 0, 0.09],
    TradBulgukGranite: [0x000000, 0xd6c49a, 0, 0.09],
    TradBronzeGilt: [0x000000, 0xc97b1e, 0.05, 0.24],
    JpGranitePlinth: [0x000000, 0x3b2f21, 0, 0.14],
    JpIshigakiStone: [0x000000, 0x3b2f21, 0, 0.16],
    JpShikkuiPlaster: [0x000000, 0xd6c49a, 0, 0.20],
    JpGoldLeaf: [0x000000, 0xd97706, 0.08, 0.42],
    JpSkytreeIkiCyan: [0x1a5e78, 0x38d8ff, 0.08, 1.35],
    JpSkytreeMiyabiPurple: [0x4c1d95, 0xa855f7, 0.08, 1.25],
    JpWarmAmberGlow: [0x92400e, 0xfbbf24, 0.08, 1.15],
    JpRedChochinGlow: [0x7f1d1d, 0xef4444, 0.08, 1.15],
    JpShibuyaNeon: [0x555555, 0xffffff, 0.14, 0.95]
  };

  function _applyEmissiveBlend(m, dayHex, nightHex, dayI, nightI, lightT) {
    if (dayHex !== null && nightHex !== null) {
      if (dayHex === 0x000000) {
        m.emissive.setHex(lightT > 0.002 ? nightHex : 0x000000);
      } else {
        m.emissive.copy(_tmpColA.setHex(dayHex)).lerp(_tmpColB.setHex(nightHex), lightT);
      }
    }
    m.emissiveIntensity = dayHex === 0x000000
      ? nightI * lightT
      : THREE.MathUtils.lerp(dayI, nightI, lightT);
  }

  function _applyWindowFadeWithMap(m, blend, thresh, dayHex, dayI, nightHex, nightI, mapGetter) {
    const useNightMap = blend >= thresh;
    const prevState = m.userData?._nightMapState;
    if (prevState !== useNightMap) {
      m.emissiveMap = useNightMap ? mapGetter(m) : null;
      m.userData = { ...(m.userData || {}), _nightMapState: useNightMap };
      m.needsUpdate = true;
    }
    if (!useNightMap) {
      const kDay = Math.max(0, 1 - blend / Math.max(0.01, thresh));
      m.emissive.setHex(dayHex);
      m.emissiveIntensity = dayI * kDay;
    } else {
      const kNight = THREE.MathUtils.smoothstep(blend, thresh, 0.90);
      m.emissive.setHex(nightHex);
      m.emissiveIntensity = nightI * kNight;
    }
  }

  function applyTimeBlendToLandmark(blend) {
    if (!landmarkGroup) return;
    const b = THREE.MathUtils.clamp(blend, 0, 1);
    const lightT = THREE.MathUtils.smoothstep(b, 0.28, 0.88);
    landmarkGroup.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        const mn = m.name || '';
        const spec = SIMPLE_GLOW_SPECS[mn];
        if (spec) {
          if ((mn === 'JpSkytreeIkiCyan' || mn === 'JpSkytreeMiyabiPurple') && currentLandmarkId !== 'jp-tokyo-asakusa') {
            _applyEmissiveBlend(m, 0x000000, 0x244663, 0.0, 0.26, lightT);
          } else {
            _applyEmissiveBlend(m, spec[0], spec[1], spec[2], spec[3], lightT);
          }
          continue;
        }
        if (mn === 'NeonBridgeCyan' && currentLandmarkId === 'seoul-tower' && /Gangnam/i.test(`${obj.name} ${obj.parent ? obj.parent.name : ''}`)) {
          m.color.setHex(0x2d4354);
          m.emissive.setHex(0x1e405c);
          m.emissiveIntensity = THREE.MathUtils.lerp(0.0, 0.16, lightT);
        } else if (mn.startsWith('Neon') || mn === 'BeaconRed' || mn === 'FerryNeonCyan') {
          m.emissiveIntensity = THREE.MathUtils.lerp(0.25, 0.85, lightT);
        } else if (mn === 'ObsGlass' || mn === 'JpGlassCurtain') {
          m.roughness = 0.08;
          m.metalness = 0.85;
          _applyWindowFadeWithMap(m, b, 0.28, 0x000000, 0.0, 0x5eb8e8, 0.72, (mat) => createNightWindowEmissiveMap('CityBuildingCyan', mat.map || nightFacadeTex));
        } else if (mn === 'Seoul63Gold') {
          _applyWindowFadeWithMap(m, b, 0.28, 0x92400e, 0.14, 0xc98a2c, 0.56, (mat) => createNightWindowEmissiveMap('CityBuildingCopper', mat.map));
        } else if (mn === 'TradHanjiLattice') {
          _applyWindowFadeWithMap(m, b, 0.25, 0xfbbf24, 0.05, 0xd99b4e, 0.52, (mat) => mat.map || null);
        } else if (mn === 'BotanicETFE') {
          m.transparent = true;
          m.opacity = THREE.MathUtils.lerp(0.46, 0.62, lightT);
          m.depthWrite = false;
          _applyEmissiveBlend(m, 0x0f766e, 0x10b981, 0.14, 0.36, lightT);
        } else if (mn === 'HanRiverWater' || m.userData?.waterPatched) {
          m.roughness = 0.16;
          m.metalness = 0.05;
          m.envMapIntensity = 0.14;
          m.transparent = false;
          m.opacity = 1.0;
          m.depthWrite = true;
          m.emissive.setHex(0x000000);
          m.emissiveIntensity = 0;
          m.polygonOffset = true;
          m.polygonOffsetFactor = -1;
          m.polygonOffsetUnits = -2;
        } else if (mn === 'NeonPlazaWater' || /PondWater|Water$/i.test(mn)) {
          m.roughness = 0.16;
          m.metalness = 0.05;
          m.envMapIntensity = 0.14;
          m.transparent = true;
          m.opacity = THREE.MathUtils.lerp(0.92, 0.96, lightT);
          _applyEmissiveBlend(m, 0x000000, 0x061b2e, 0.0, 0.20, lightT);
          m.polygonOffset = true;
          m.polygonOffsetFactor = -1;
          m.polygonOffsetUnits = -2;
        } else if (m.userData?.preserveEmissiveMap) {
          m.emissiveIntensity = THREE.MathUtils.lerp(0.0, 1.15, lightT);
        } else if (mn.startsWith('CityBuilding') && mn !== 'CityBuildingRoof' && mn !== 'CityBuildingHanokRoof') {
          const maxI = (mn === 'CityBuildingObsidian' || mn === 'CityBuildingGoldCurtain') ? 0.46
            : mn === 'CityBuildingRetailGround' ? 0.50
              : mn === 'CityBuildingSkyGlass' ? 0.44
                : (mn === 'CityBuildingHanok' || mn === 'CityBuildingIndustrial') ? 0.38
                  : 0.42;
          _applyWindowFadeWithMap(m, b, 0.25, 0x000000, 0, 0xffffff, maxI, (mat) => createNightWindowEmissiveMap(mn, mat.map));
        }
      }
    });
    if (seoulTraffic) {
      if (seoulTraffic.applyNightBlend) seoulTraffic.applyNightBlend(b);
      else seoulTraffic.applyNightMode(b >= 0.5);
    }
    for (const tf of extraTraffics) {
      if (tf.applyNightBlend) tf.applyNightBlend(b);
      else tf.applyNightMode(b >= 0.5);
    }
  }

  function applyTimeLightingToLandmark(modeOrBlend) {
    const b = typeof modeOrBlend === 'number'
      ? modeOrBlend
      : (modeOrBlend === 'night' ? 1 : 0);
    applyTimeBlendToLandmark(b);
  }

  function sampleSunOffset(t, out) {
    if (t < 0.44) {
      const p = THREE.MathUtils.smoothstep(t, 0, 0.44);
      out.set(
        THREE.MathUtils.lerp(320, 440, p),
        THREE.MathUtils.lerp(780, 290, p),
        THREE.MathUtils.lerp(260, -30, p)
      );
    } else {
      const p = THREE.MathUtils.smoothstep(t, 0.44, 1.0);
      out.set(
        THREE.MathUtils.lerp(440, 220, p),
        THREE.MathUtils.lerp(290, 540, p),
        THREE.MathUtils.lerp(-30, -240, p)
      );
    }
  }

  function applyNightBlendNow(t) {
    const b = THREE.MathUtils.clamp(t, 0, 1);
    nightBlend = b;
    envShaderUniforms.uCityNight.value = b;
    if (!root) return;
    seoulBackdrop.setTime(b);

    // 3-stop atmospheric progression: Crisp Day (0.0) -> Rose-Amber Twilight (0.38) -> Cobalt Blue Hour (0.68) -> Night (1.0)
    if (b < 0.38) {
      const p = b / 0.38;
      _tmpColC.copy(_tmpColA.setHex(0xa8d4f0)).lerp(_tmpColB.setHex(0xa47f86), p);
      sunLight.color.copy(_tmpColA.setHex(0xfff6e3)).lerp(_tmpColB.setHex(0xffcb90), p);
      sunLight.intensity = THREE.MathUtils.lerp(1.95, 1.12, p);
      ambientLight.color.copy(_tmpColA.setHex(0xdde8f5)).lerp(_tmpColB.setHex(0x989eb8), p);
      ambientLight.intensity = THREE.MathUtils.lerp(0.54, 0.48, p);
      fillLight.intensity = THREE.MathUtils.lerp(0.50, 0.44, p);
      if (hemiLight) {
        hemiLight.color.copy(_tmpColA.setHex(0x9ed0ff)).lerp(_tmpColB.setHex(0x888bb4), p);
        hemiLight.groundColor.copy(_tmpColA.setHex(0x3a3e38)).lerp(_tmpColB.setHex(0x282730), p);
        hemiLight.intensity = THREE.MathUtils.lerp(0.56, 0.42, p);
      }
    } else if (b < 0.68) {
      const p = (b - 0.38) / 0.30;
      _tmpColC.copy(_tmpColA.setHex(0xa47f86)).lerp(_tmpColB.setHex(0x1f3666), p);
      sunLight.color.copy(_tmpColA.setHex(0xffcb90)).lerp(_tmpColB.setHex(0x9ab8ee), p);
      sunLight.intensity = THREE.MathUtils.lerp(1.12, 0.72, p);
      ambientLight.color.copy(_tmpColA.setHex(0x989eb8)).lerp(_tmpColB.setHex(0x52678b), p);
      ambientLight.intensity = THREE.MathUtils.lerp(0.48, 0.46, p);
      fillLight.intensity = THREE.MathUtils.lerp(0.44, 0.38, p);
      if (hemiLight) {
        hemiLight.color.copy(_tmpColA.setHex(0x888bb4)).lerp(_tmpColB.setHex(0x344a75), p);
        hemiLight.groundColor.copy(_tmpColA.setHex(0x282730)).lerp(_tmpColB.setHex(0x151c29), p);
        hemiLight.intensity = THREE.MathUtils.lerp(0.42, 0.36, p);
      }
    } else {
      const p = (b - 0.68) / 0.32;
      _tmpColC.copy(_tmpColA.setHex(0x1f3666)).lerp(_tmpColB.setHex(0x12203e), p);
      sunLight.color.copy(_tmpColA.setHex(0x9ab8ee)).lerp(_tmpColB.setHex(0x7ca2db), p);
      sunLight.intensity = THREE.MathUtils.lerp(0.72, 0.42, p);
      ambientLight.color.copy(_tmpColA.setHex(0x52678b)).lerp(_tmpColB.setHex(0x364866), p);
      ambientLight.intensity = THREE.MathUtils.lerp(0.46, 0.36, p);
      fillLight.intensity = THREE.MathUtils.lerp(0.38, 0.24, p);
      if (hemiLight) {
        hemiLight.color.copy(_tmpColA.setHex(0x344a75)).lerp(_tmpColB.setHex(0x203258), p);
        hemiLight.groundColor.copy(_tmpColA.setHex(0x151c29)).lerp(_tmpColB.setHex(0x0c111b), p);
        hemiLight.intensity = THREE.MathUtils.lerp(0.36, 0.32, p);
      }
    }
    if (cityEnvTex) {
      scene.environment = (b >= 0.45 && cityEnvNightTex) ? cityEnvNightTex : cityEnvTex;
      const envPeak = 1.0 - Math.min(1.0, Math.abs(b - 0.42) * 1.8);
      scene.environmentIntensity = THREE.MathUtils.lerp(b < 0.45 ? 0.72 : 0.62, 1.05, envPeak);
    }

    sampleSunOffset(b, _tmpVecA);
    envShaderUniforms.uSunDir.value.copy(_tmpVecA).normalize();
    sunLight.position.set(
      _tmpVecA.x + sunLight.target.position.x,
      _tmpVecA.y,
      _tmpVecA.z + sunLight.target.position.z
    );
    sunLight.castShadow = true;

    const lightT = THREE.MathUtils.smoothstep(b, 0.28, 0.88);
    nightSpot.intensity = 1.2 * lightT;
    const isSeoul = currentLandmarkId === 'seoul-tower';
    if (seoulMonumentLight1) seoulMonumentLight1.intensity = (isSeoul ? 3.8 : 0) * lightT;
    if (seoulMonumentLight2) seoulMonumentLight2.intensity = (isSeoul ? 3.8 : 0) * lightT;
    if (seoulGateLightSouth) seoulGateLightSouth.intensity = (isSeoul ? 4.2 : 0) * lightT;
    if (seoulGateLightEast) seoulGateLightEast.intensity = (isSeoul ? 4.2 : 0) * lightT;

    const useNightOsm = b >= 0.30;
    if (useNightOsm !== osmNightTexOn) {
      osmNightTexOn = useNightOsm;
      const facadeTex = useNightOsm ? nightFacadeTex : dayFacadeTex;
      buildingDayMat.map = facadeTex;
      buildingAltMat.map = facadeTex;
      buildingGlassMat.map = facadeTex;
      if (useNightOsm) {
        buildingDayMat.emissive.setHex(0xffffff);
        buildingAltMat.emissive.setHex(0xffffff);
        buildingGlassMat.emissive.setHex(0xffffff);
        buildingDayMat.emissiveMap = createNightWindowEmissiveMap('CityBuildingStone', nightFacadeTex);
        buildingAltMat.emissiveMap = createNightWindowEmissiveMap('CityBuildingCyan', nightFacadeTex);
        buildingGlassMat.emissiveMap = createNightWindowEmissiveMap('CityBuildingObsidian', nightFacadeTex);
      } else {
        buildingDayMat.emissive.setHex(0x000000);
        buildingAltMat.emissive.setHex(0x000000);
        buildingGlassMat.emissive.setHex(0x000000);
        buildingDayMat.emissiveMap = null;
        buildingAltMat.emissiveMap = null;
        buildingGlassMat.emissiveMap = null;
      }
      buildingDayMat.needsUpdate = true;
      buildingAltMat.needsUpdate = true;
      buildingGlassMat.needsUpdate = true;
    }
    const osmK = useNightOsm ? THREE.MathUtils.smoothstep(b, 0.30, 0.90) : 0;
    buildingDayMat.emissiveIntensity = 0.42 * osmK;
    buildingAltMat.emissiveIntensity = 0.46 * osmK;
    buildingGlassMat.emissiveIntensity = 0.48 * osmK;
    lampBulbMat.color.copy(_tmpColA.setHex(0x94a3b8)).lerp(_tmpColB.setHex(0xd9b36c), lightT);

    const fogDensity = THREE.MathUtils.lerp(
      isSeoul ? 0.000085 : currentLandmarkId === 'rio-christ' ? 0.00008 : currentLandmarkId === 'bo-uyuni-salar' ? 0.000038 : 0.000145,
      isSeoul ? 0.000090 : currentLandmarkId === 'rio-christ' ? 0.00008 : currentLandmarkId === 'bo-uyuni-salar' ? 0.000044 : 0.000150,
      b
    );
    if (!scene.fog || !scene.fog.isFogExp2) {
      scene.fog = new THREE.FogExp2(0x7dd3fc, fogDensity);
    }
    scene.fog.color.copy(_tmpColC);
    scene.fog.density = fogDensity;

    applyTimeBlendToLandmark(b);
    cityWeather.applyEnvironment({ blend: b, scene, isSeoul, sunLight, fillLight, hemiLight, ambientLight });
  }

  function setNightBlend(targetBlend, transitionSec = 0) {
    const clamped = THREE.MathUtils.clamp(Number(targetBlend) || 0, 0, 1);
    currentTimeMode = clamped >= 0.5 ? 'night' : 'day';
    nightBlendStart = nightBlend;
    nightBlendTarget = clamped;
    nightBlendElapsed = 0;
    nightBlendDuration = transitionSec > 0.02 ? transitionSec : 0;
    nightBlendWallClock = nightBlendDuration > 0 && nightBlendDuration <= 3.2;
    nightBlendLastMs = typeof performance !== 'undefined' ? performance.now() : 0;
    if (nightBlendDuration === 0 || !root) {
      applyNightBlendNow(clamped);
    }
  }

  function setTimeOfDay(mode, transitionSec = 0) {
    const resolved = mode === 'night' ? 'night' : 'day';
    setNightBlend(resolved === 'night' ? 1 : 0, transitionSec);
  }

  function updateDioramaPerimeterAndHorizon(id) {
    const isOcean = isOceanDiorama(id);
    const isDiorama = id.startsWith('kr-') || id.startsWith('jp-') || OVERSEAS_DIORAMA_IDS.has(id);
    if (!isDiorama || id === 'seoul-tower') {
      envShaderUniforms.uCircularMask.value = 0.0;
      envShaderUniforms.uHasTerrainClip.value = 0.0;
      return;
    }
    const terrainBox = new THREE.Box3();
    const worldBox = new THREE.Box3();
    let primaryWaterY = null;
    let fallbackWaterY = null;
    const edgeLandYs = [];
    const tmpV = new THREE.Vector3();
    landmarkGroup.updateMatrixWorld(true);
    landmarkGroup.traverse((o) => {
      if (!o.isMesh || !o.geometry || o.userData?.sharedTreeAsset) return;
      const nm = o.name || '';
      const hasWaterMat = (Array.isArray(o.material) ? o.material : [o.material]).some((m) => /Water/i.test(m?.name || '') && !/Pool|Fountain|Roof|Aqua/i.test(m?.name || ''));
      if ((/Water/i.test(nm) && !/Pool|Fountain|Roof/i.test(nm)) || hasWaterMat) {
        const wb = new THREE.Box3().setFromObject(o);
        if (wb.min.y < 35.0) {
          if (/_Water(?:Mesh)?\b/i.test(nm)) {
            primaryWaterY = primaryWaterY === null ? wb.max.y : Math.min(primaryWaterY, wb.max.y);
          } else {
            fallbackWaterY = fallbackWaterY === null ? wb.max.y : Math.max(fallbackWaterY, wb.max.y);
          }
        }
      }
      if (/Terrain|BusanSurroundLand/i.test(nm)) {
        terrainBox.union(new THREE.Box3().setFromObject(o));
      }
      if (!/Tree|Vehicle|Person|People|Car|Boat|Train|CableCar/i.test(nm)) {
        worldBox.union(new THREE.Box3().setFromObject(o));
      }
    });
    const waterMaxY = primaryWaterY !== null ? primaryWaterY : fallbackWaterY;
    // 둘레를 따로 덧씌운 도시는 땅(GLB) 상자보다 넓으므로 전체 상자를 씀
    const hasCustomSurround = id === 'london-bigben' || id === 'paris-eiffel' || id === 'kr-busan-nampodong' || id === 'ny-liberty';
    const refBox = !hasCustomSurround && !terrainBox.isEmpty() ? terrainBox : worldBox;
    if (refBox.isEmpty()) return;
    let cx = (refBox.min.x + refBox.max.x) * 0.5;
    let cz = (refBox.min.z + refBox.max.z) * 0.5;
    let hx = Math.max(80, (refBox.max.x - refBox.min.x) * 0.5);
    let hz = Math.max(80, (refBox.max.z - refBox.min.z) * 0.5);
    // 덧씌우기가 정한 마스크(월드 중심·반폭)가 있으면 그걸 씀 (클로드: 부산 원도심)
    const maskOv = landmarkGroup.children.find((c) => c.userData?.dioramaMask)?.userData.dioramaMask;
    if (maskOv) [cx, cz, hx, hz] = maskOv;
    if (!hasCustomSurround && !maskOv && !terrainBox.isEmpty()) {
      envShaderUniforms.uTerrainMin.value.set(terrainBox.min.x, terrainBox.min.z);
      envShaderUniforms.uTerrainMax.value.set(terrainBox.max.x, terrainBox.max.z);
      envShaderUniforms.uHasTerrainClip.value = 1.0;
    } else {
      envShaderUniforms.uHasTerrainClip.value = 0.0;
    }
    landmarkGroup.traverse((o) => {
      if (!o.isMesh || !o.geometry || !/Terrain/i.test(o.name || '')) return;
      const pa = o.geometry.getAttribute('position');
      if (!pa) return;
      const step = Math.max(1, Math.floor(pa.count / 900));
      for (let i = 0; i < pa.count; i += step) {
        tmpV.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld);
        const rx = Math.abs(tmpV.x - cx) / hx;
        const rz = Math.abs(tmpV.z - cz) / hz;
        if (Math.max(rx, rz) > 0.84) edgeLandYs.push(tmpV.y);
      }
    });
    edgeLandYs.sort((a, b) => a - b);
    const shoreLandYs = isOcean && waterMaxY !== null ? edgeLandYs.filter((y) => y > waterMaxY - 0.35) : edgeLandYs;
    const edgeSrc = shoreLandYs.length > 0 ? shoreLandYs : edgeLandYs;
    const lowEdgeY = edgeSrc.length > 0 ? edgeSrc[Math.floor(edgeSrc.length * 0.20)] : worldBox.min.y;
    const edgeBaseY = isOcean
      ? (waterMaxY !== null ? waterMaxY : worldBox.min.y)
      : (waterMaxY !== null ? Math.min(lowEdgeY, waterMaxY + 0.3) : lowEdgeY);

    envShaderUniforms.uDioramaCenter.value.set(cx, cz);
    envShaderUniforms.uDioramaHalf.value.set(hx, hz);
    // 명소가 둥근 가장자리 밖(모서리)에 걸리면 네모에 가깝게 잘라 보이게 함 (클로드: 세종 이응다리·부여 궁남지 등)
    envShaderUniforms.uDioramaSquare.value = (CITY_FAST_SPOTS[id] || []).some((sp) => Math.hypot((sp.tx - cx) / hx, (sp.tz - cz) / hz) > 0.78) ? 1.0 : 0.0;
    envShaderUniforms.uDioramaEdgeY.value = edgeBaseY;
    envShaderUniforms.uCircularMask.value = 1.0;
    const isUyuni = id === 'bo-uyuni-salar';
    envShaderUniforms.uIsUyuni.value = isUyuni ? 1.0 : 0.0;
    const isAntarctica = id === 'aq-king-sejong';
    envShaderUniforms.uIsAntarctica.value = isAntarctica ? 1.0 : 0.0;
    const isCappadocia = id === 'tr-cappadocia-goreme';
    envShaderUniforms.uIsCappadocia.value = isCappadocia ? 1.0 : 0.0;
    const isDesertCity = id === 'giza-pyramid' || id === 'dubai-burj' || isCappadocia;
    envShaderUniforms.uIsDesert.value = isDesertCity ? 1.0 : 0.0;
    envShaderUniforms.uHorizonInnerR.value = isUyuni ? 8400.0 : Math.min(hx, hz) * 0.82;
    envShaderUniforms.uHorizonHillAmp.value = isOcean ? 0.0 : isUyuni ? 460.0 : isCappadocia ? 235.0 : (id === 'giza-pyramid' ? 62.0 : id === 'dubai-burj' ? 42.0 : 185.0);

    if (groundMesh) {
      groundMesh.position.set(cx, isOcean ? edgeBaseY : edgeBaseY - 0.08, cz);
      envShaderUniforms.uIsOceanHorizon.value = isOcean ? 1.0 : 0.0;
      if (isOcean) {
        groundMesh.material = horizonOceanMat;
      } else {
        const isUrbanPlain = id === 'jp-tokyo-shibuya' || id === 'jp-osaka-castle'; // 사방이 시가지라 초원 대신 도시 바닥색
        const isKyoto = id === 'jp-kyoto-kiyomizu'; // 분지: 시가지와 늦가을 산 사이의 색
        groundMesh.material = horizonLandMat;
        horizonLandMat.color.setRGB(
          isUyuni ? 0.44 : isDesertCity ? 0.62 : isUrbanPlain ? 0.235 : isKyoto ? 0.15 : 0.095,
          isUyuni ? 0.40 : isDesertCity ? 0.49 : isUrbanPlain ? 0.2 : isKyoto ? 0.158 : 0.175,
          isUyuni ? 0.39 : isDesertCity ? 0.31 : isUrbanPlain ? 0.195 : isKyoto ? 0.115 : 0.090,
          THREE.LinearSRGBColorSpace
        );
      }
    }
  }

  function isOceanDiorama(id) {
    return WAVE_OCEAN_IDS.has(id) || id === 'kr-busan-haeundae' || id === 'kr-busan-nampodong' || id === 'kr-yeosu-expo' || id === 'kr-jeju-seongsan' || id === 'kr-gangneung-gyeongpo' || id === 'kr-pohang-yeongildae' || id === 'kr-incheon-songdo' || id === 'jp-yokohama-minato' || id === 'sydney-opera' || id === 'ny-liberty' || id === 'sg-marina-bay' || id === 'hk-victoria-harbour' || id === 'us-golden-gate' || id === 'rio-christ';
  }

  const NON_ROAD_DETAIL_IDS = new Set(['rio-christ', 'giza-pyramid', 'bo-uyuni-salar', 'aq-king-sejong', 'tr-cappadocia-goreme', 'kr-gyeongju-bulguksa', 'kr-hapcheon-haeinsa', 'kr-andong-hahoe']);
  const EXTRA_SPOT_EXCLUSIONS = {
    'jp-osaka-castle': [[110, -80, 1100]],
    'jp-kyoto-kiyomizu': [[160, -275, 960]],
    'kr-daejeon-expo': [[-515, 22, 165], [3, 480, 60], [3, 165, 42], [0, -120, 60], [-260, 420, 80], [-130, 420, 80], [130, 420, 80], [260, 420, 80], [390, 420, 80]],
    'jp-hiroshima-peace': [[-95, 110, 260], [-11, -115, 90], [498, -911, 220]],
    'jp-tokyo-shibuya': [[60, 20, 470]],
    'jp-tokyo-asakusa': [[-620, -240, 175], [-643, 97, 85], [651, 216, 130]],
    'jp-sapporo-odori': [[-242, -274, 150], [211, -117, 70], [440, 41, 130]],
    'jp-himeji-castle': [[0, 0, 150], [-120, 30, 75]],
    'jp-nara-todaiji': [[0, 0, 110], [0, 340, 60], [-980, 820, 55]],
    'giza-pyramid': [[-220, 340, 560]],
    'dubai-burj': [[0, 0, 125]],
    'agra-tajmahal': [[0, 80, 340]],
    'sg-marina-bay': [[0, 45, 145], [-167, -278, 70], [367, 245, 145]],
    'es-sagrada-familia': [[0, 0, 110]],
    'us-golden-gate': [[-125, -580, 75], [125, 580, 75]],
    'paris-eiffel': [[0, 0, 280], [-300, -300, 150]],
    'london-bigben': [[0, 0, 140], [354, -289, 130]],
    'rome-colosseum': [[0, 0, 220], [-250, -130, 180]]
  };

  function disposeUyuniMirror() {
    if (uyuniMirrorMesh && uyuniMirrorMesh.parent) uyuniMirrorMesh.parent.remove(uyuniMirrorMesh);
    uyuniMirrorMesh?.geometry?.dispose?.();
    uyuniMirrorMat?.dispose?.();
    uyuniMirrorRT?.dispose?.();
    uyuniMirrorMesh = null;
    uyuniMirrorMat = null;
    uyuniMirrorRT = null;
    uyuniMirrorCam = null;
  }

  function ensureUyuniMirror(model) {
    disposeUyuniMirror();
    if (!model) return;
    uyuniMirrorY = (model.position.y || 0) + 0.02 * (model.scale.y || 1);
    const geo = new THREE.CircleGeometry(9800, 128);
    geo.rotateX(-Math.PI / 2);
    uyuniMirrorMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      uniforms: {
        tMirror: { value: null },
        uMirrorMatrix: { value: uyuniMirrorMatrix },
        uCityTime: envShaderUniforms.uCityTime,
        uCityNight: envShaderUniforms.uCityNight,
        uSunDir: envShaderUniforms.uSunDir,
        uCityCloud: envShaderUniforms.uCityCloud,
        uCityRain: envShaderUniforms.uCityRain,
        uCitySnow: envShaderUniforms.uCitySnow,
        uDioramaCenter: envShaderUniforms.uDioramaCenter,
        uMirrorFogCol: { value: new THREE.Color(0x9dc7e8) },
        uMirrorFogDens: { value: 0.000065 },
        ...(TV_LITE ? { uLiteNoise: liteNoise } : {})
      },
      vertexShader: `
        uniform mat4 uMirrorMatrix;
        varying vec3 vWorldPos;
        varying vec4 vMirrorCoord;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vMirrorCoord = uMirrorMatrix * wp;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D tMirror;
        uniform float uCityTime;
        uniform float uCityNight;
        uniform vec3 uSunDir;
        uniform float uCityCloud;
        uniform float uCityRain;
        uniform float uCitySnow;
        uniform vec2 uDioramaCenter;
        uniform vec3 uMirrorFogCol;
        uniform float uMirrorFogDens;
        varying vec3 vWorldPos;
        varying vec4 vMirrorCoord;
        ${_CITY_NOISE_GLSL}
        float _saltPolyEdge(vec2 p) {
          vec2 n = floor(p);
          vec2 f = fract(p);
          float d1 = 8.0, d2 = 8.0;
          for (int j = -1; j <= 1; j++) {
            for (int i = -1; i <= 1; i++) {
              vec2 g = vec2(float(i), float(j));
              vec2 o = vec2(_cHash2(n + g), _cHash2(n + g + vec2(37.2, 17.9)));
              vec2 r = g + (0.18 + 0.64 * o) - f;
              float d = dot(r, r);
              if (d < d1) { d2 = d1; d1 = d; }
              else if (d < d2) { d2 = d; }
            }
          }
          return sqrt(d2) - sqrt(d1);
        }
        void main() {
          vec2 _wp = vWorldPos.xz;
          float _dist = length(vWorldPos - cameraPosition);
          float _near = 1.0 - smoothstep(140.0, 820.0, _dist);
          vec2 _polyUv = _wp * 0.068 + vec2(_cNoise2(_wp * 0.032) * 0.24, _cNoise2(_wp * 0.032 + 11.4) * 0.24);
          float _e1 = _saltPolyEdge(_polyUv);
          float _e2 = _saltPolyEdge(_wp * 0.185 + 4.3);
          float _r1 = (1.0 - smoothstep(0.012, 0.075, _e1)) * _near;
          float _r2 = (1.0 - smoothstep(0.010, 0.048, _e2)) * _near * 0.36;
          float saltCrust = clamp(max(_r1, _r2), 0.0, 1.0);

          float _nWob = (_cNoise2(_wp * 0.045) - 0.5) * 0.16;
          float _dPB = length((_wp - vec2(-100.0, 14.0)) / vec2(44.0, 48.0)) + _nWob;
          float _dDK = length((_wp - vec2(109.0, -28.0)) / vec2(26.0, 22.0)) + _nWob;
          float _dCO = length((_wp - vec2(620.0, 180.0)) / vec2(80.0, 64.0)) + _nWob;
          float _ojo1 = 1.0 - smoothstep(0.72, 1.08, length((_wp - vec2(554.0, 152.0)) / vec2(15.5, 11.0)) + _nWob * 0.5);
          float _ojo2 = 1.0 - smoothstep(0.72, 1.08, length((_wp - vec2(566.0, 206.0)) / vec2(14.5, 10.5)) + _nWob * 0.5);
          float _dryApron = max(1.0 - smoothstep(0.78, 1.15, _dPB), 1.0 - smoothstep(0.76, 1.16, _dDK));
          _dryApron = max(_dryApron, (1.0 - smoothstep(0.78, 1.15, _dCO)) * (1.0 - max(_ojo1, _ojo2)));

          vec2 _rip = _cWaterGrad(_wp * 0.34, uCityTime * 0.22) * ((0.0009 + uCityRain * 0.0040) * _near * (1.0 - max(saltCrust, _dryApron) * 0.88));
          vec2 _uv = clamp((vMirrorCoord.xy / max(0.0001, vMirrorCoord.w)) + _rip, vec2(0.0015), vec2(0.9985));
          vec3 reflCol = texture2D(tMirror, _uv).rgb;

          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float ndv = max(0.04, viewDir.y);
          float fresnel = mix(0.62, 0.98, pow(1.0 - ndv, 2.3)) * (1.0 - uCitySnow * 0.65);

          float tDusk = smoothstep(0.12, 0.44, uCityNight) * (1.0 - smoothstep(0.44, 0.86, uCityNight));
          float tNight = smoothstep(0.48, 0.96, uCityNight);
          vec3 brineCol = mix(vec3(0.42, 0.56, 0.68), vec3(0.24, 0.16, 0.22), tDusk);
          brineCol = mix(brineCol, vec3(0.012, 0.022, 0.046), tNight);

          vec3 mirrorPool = mix(brineCol, reflCol, fresnel);
          vec3 reflSun = reflect(-viewDir, vec3(_rip.x * 16.0, 1.0, _rip.y * 16.0));
          float glint = pow(max(0.0, dot(normalize(reflSun), normalize(uSunDir))), 150.0) * (1.0 - tNight * 0.8);
          mirrorPool += vec3(0.95, 0.88, 0.72) * glint * (1.0 - uCityCloud * 0.65);

          float saltTex = 0.93 + 0.09 * _cNoise2(_wp * 0.95) * _near;
          vec3 saltDay = vec3(0.87, 0.90, 0.93) * saltTex;
          vec3 saltDusk = vec3(0.54, 0.40, 0.40) * saltTex;
          vec3 saltNight = vec3(0.14, 0.17, 0.22) * saltTex;
          vec3 saltCol = mix(mix(saltDay, saltDusk, tDusk * 0.65), saltNight, tNight);
          saltCol = mix(saltCol, vec3(0.80, 0.84, 0.88), uCitySnow * (1.0 - tNight * 0.7) * 0.45);
          float _campWarm = exp(-length(_wp - vec2(-95.0, 26.0)) * 0.022) + exp(-length(_wp - vec2(105.0, -23.0)) * 0.04);
          saltCol += vec3(0.14, 0.11, 0.06) * clamp(_campWarm, 0.0, 0.6) * tNight;

          float crustBlend = clamp(saltCrust * mix(0.54, 0.82, uCitySnow), 0.0, 1.0);
          vec3 col = mix(mirrorPool, saltCol, crustBlend);
          col = mix(col, saltCol * mix(0.98, 0.82, saltCrust * 0.35), _dryApron * 0.96);
          float outerR = length(_wp - uDioramaCenter);
          float fogAmt = 1.0 - exp(-pow(_dist * (uMirrorFogDens * 0.72), 2.0));
          col = mix(col, uMirrorFogCol, clamp(fogAmt * (1.0 - fresnel * 0.62 * (1.0 - _dryApron)), 0.0, 0.72));
          float alphaEdge = 1.0 - smoothstep(8600.0, 9750.0, outerR);
          gl_FragColor = vec4(col, alphaEdge);
        }
      `
    });
    uyuniMirrorMesh = new THREE.Mesh(geo, uyuniMirrorMat);
    uyuniMirrorMesh.name = 'UyuniSkyMirrorPlane';
    uyuniMirrorMesh.position.set(0, uyuniMirrorY, 0);
    uyuniMirrorMesh.renderOrder = -1;
    landmarkGroup.add(uyuniMirrorMesh);
  }

  function applyNonSeoulDioramaDetails(id, model, primaryId = id) {
    if (!model) return;
    if (id === 'bo-uyuni-salar') ensureUyuniMirror(model);
    else disposeUyuniMirror();
    const isLite = TV_BROWSER;
    const style = WAVE_STYLE_MAP[id] || (
      /^(paris-eiffel|london-bigben|rome-colosseum|es-sagrada-familia)$/.test(id)
        ? 'europe'
        : (id === 'tokyo-tower' || id.startsWith('jp-'))
          ? 'japan'
          : 'korea'
    );
    retoneCityGround(model, {
      diorama: true,
      skipTerrainVertexColor: id === 'giza-pyramid' || id === 'bo-uyuni-salar' || id === 'aq-king-sejong' || id === 'tr-cappadocia-goreme',
      style
    });
    applyLandmarkOverlay(id, model);
    landmarkLod?.scanContainer(model);
    upgradeGlbTrees(model, id, { envUniforms: envShaderUniforms, lite: isLite, isDiorama: true });
    if (!['bo-uyuni-salar', 'aq-king-sejong', 'tr-cappadocia-goreme'].includes(id)) {
      tidyStreets(model, id); // 산책로 띠·도로 위 나무·멈춘 차 정리 (road-tidy.js)
      settleBuildings(model); // 차도를 침범한 건물을 길 밖으로 물림 (city-blocks.js). 서울은 도로망을 구울 때 이미 고쳤음
    }
    cityWeather.requestScan();
    // 외곽 확장 그룹(파리 센강/도로, 런던 템스강/도로 등)에도 실사 물·노면·지붕 셰이더 적용
    model.traverse((o) => {
      if (o.userData?.overlay && o !== model) enhanceCityBuildingMaterials(o, id);
    });
    if (!NON_ROAD_DETAIL_IDS.has(id)) {
      let waterY = -999;
      model.traverse((o) => {
        if (!o.isMesh) return;
        const m = Array.isArray(o.material) ? o.material[0] : o.material;
        if (m && (/Water$/i.test(m.name || '') || /_Water\b/.test(o.name || ''))) {
          const b = new THREE.Box3().setFromObject(o);
          if (!b.isEmpty()) waterY = Math.max(waterY, b.max.y);
        }
      });
      addRoadDetail(model, {
        lite: isLite,
        delayMs: 220,
        waterY,
        alleyOnly: id === 'kr-andong-hahoe' || id === 'kr-jeonju-hanok',
        onAdded: (d) => enhanceCityBuildingMaterials(d, id)
      });
    }
    const scX = model.scale.x || 1;
    const ox = model.position.x || 0;
    const oz = model.position.z || 0;
    const spots = [];
    for (const sp of CITY_FAST_SPOTS[primaryId] || []) {
      spots.push([(sp.tx - ox) / scX, (sp.tz - oz) / scX, sp.streetLevel ? 90 : 120]);
    }
    for (const ex of EXTRA_SPOT_EXCLUSIONS[id] || []) {
      spots.push([(ex[0] - ox) / scX, (ex[1] - oz) / scX, ex[2]]);
    }
    const hx = Math.max(200, envShaderUniforms.uDioramaHalf.value.x || 1050);
    const hz = Math.max(200, envShaderUniforms.uDioramaHalf.value.y || 1050);
    const clipR = Math.min(hx, hz) * 0.72 / scX;
    const ovMask = model.userData?.dioramaMask;
    const trafficClipR = ovMask ? (Math.min(ovMask[2], ovMask[3]) * 0.74 / scX) : clipR;
    addChunkInfill(id, model, {
      lite: isLite,
      spots,
      style,
      clipR: id === primaryId ? clipR : 0,
      delayMs: 260,
      onAdded: (grp) => {
        grp.traverse((o) => {
          if (o.isMesh && isDioramaId(primaryId)) o.customDepthMaterial = getDioramaClipDepthMaterial(0.75);
        });
      }
    });
    const seqSnap = loadSeq;
    setTimeout(() => {
      if (!active || seqSnap !== loadSeq || !model.parent) return;
      const tData = generateDioramaTrafficData(id, model, {
        clipR: trafficClipR * 0.95,
        style,
        lite: false // 배·자동차는 가벼운 모드에서도 그대로 (안 보이는 차는 updateVehicles 가 건너뜀)
      });
      if (
        tData.streetlights.length ||
        tData.trafficRoutes.length ||
        tData.trainRoutes.length ||
        tData.boatRoutes.length
      ) {
        const tf = buildSeoulStreetlightsAndTraffic(model, {
          SEOUL_STREETLIGHTS: tData.streetlights,
          SEOUL_TRAFFIC_ROUTES: tData.trafficRoutes,
          SEOUL_TRAIN_ROUTES: tData.trainRoutes,
          SEOUL_BOAT_ROUTES: tData.boatRoutes,
          enableBanpoFountain: false
        });
        extraTraffics.push(tf);
        if (tf.applyNightBlend) tf.applyNightBlend(nightBlend);
        refreshFirstPersonTargets();
      }
    }, 340);
  }

  function isDioramaId(id) {
    return id !== 'seoul-tower' && (id.startsWith('kr-') || id.startsWith('jp-') || OVERSEAS_DIORAMA_IDS.has(id));
  }

  function tryLoadGlbLandmark(id, seq) {
    glbLoadRatio = 0;
    if (id === 'seoul-tower') loadSeoulTrafficData(); // 타워 GLB와 나란히 받기
    gltfLoader.load(
      `./src/assets/models/${id}.glb?v=376`,
      (id === 'seoul-tower' ? (f) => withSeoulRoads(id, f) : (f) => withOverlayCode(id, f))((gltf) => {
        if (!active || seq !== loadSeq) {
          disposeObjTree(gltf.scene);
          return;
        }
        clearGroup(landmarkGroup);
        londonWheel = null;
        cosmoWheel = null;
        torchFlame = null;
        towerBeacon = null;
        polarIcebreaker = null;
        polarIcebreakerBase = null;
        cappadociaBalloons = [];
        cappadociaBurnerMats = [];
        cableCars = [];
        cableWaypoints = null;
        seoulTraffic = null;
        extraTraffics = [];
        seoulRefModel = null;
        seoulInFlight = 0;
        seoulStreamMap.clear();
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const targetM = LANDMARK_REAL_SIZE_M[id] || 110;
        const scale = targetM / maxDim;
        landmarkGroup.scale.setScalar(1);
        model.scale.setScalar(scale);
        box.setFromObject(model);
        const center = new THREE.Vector3();
        box.getCenter(center);
        model.position.set(-center.x, -box.min.y, -center.z);
        const isDiorama = id !== 'seoul-tower' && (id.startsWith('kr-') || id.startsWith('jp-') || OVERSEAS_DIORAMA_IDS.has(id));
        model.traverse((obj) => {
          if (!obj.isMesh) return;
          const isGround = /Terrain|Water|Roads|Trails|Parking|ParkingLines/i.test(obj.name || '');
          obj.castShadow = !isGround;
          obj.receiveShadow = true;
          if (isDiorama && !isGround) {
            const isHero = /Halls|Landmarks|Bridge/i.test(obj.name || '');
            obj.customDepthMaterial = getDioramaClipDepthMaterial(isHero ? 0.91 : 0.75);
          }
        });
        enhanceCityBuildingMaterials(model, id);
        landmarkGroup.add(model);
        landmarkGroup.updateMatrixWorld(true);
        invalidateObstacleCache();
        updateDioramaPerimeterAndHorizon(id);
        if (isDiorama) {
          applyNonSeoulDioramaDetails(id, model, id);
          updateDioramaPerimeterAndHorizon(id);
        }
        glbLoadedSeq = seq;
        glbLoadRatio = 1;
        if (id === 'seoul-tower') {
          envShaderUniforms.uCircularMask.value = 0.0;
          seoulRefModel = model;
          landmarkLod?.scanContainer(model);
          seoulBackdrop.attach(model);
          seoulBackdrop.addChunk(id, model);
          upgradeGlbTrees(model, 'seoul-tower', { envUniforms: envShaderUniforms, lite: TV_BROWSER });
          tidyStreets(model); // 산책로 띠·도로 위 나무·멈춘 차 정리 (road-tidy.js)
          loadSeoulTrafficData().then((data) => {
            if (!active || seq !== loadSeq || seoulRefModel !== model) return;
            seoulTraffic = buildSeoulStreetlightsAndTraffic(model, data);
            applyTimeLightingToLandmark(nightBlend);
            refreshFirstPersonTargets();
          }).catch((err) => console.warn('[city] seoul traffic', err));
          setTimeout(() => {
            if (!active || seq !== loadSeq) return;
            batchStaticMeshes(model); // 건물 조각 합치기 (케이블카 연결이 끝난 뒤, perf-governor.js)
            landmarkLod?.scanContainer(model);
            updateSeoulChunkStreaming(true);
            populateMountainForest(model, 2800);
          }, 120);
          gltfLoader.load('./src/assets/models/seoul-hanriver-bridges.glb?v=376', withHanBridges((bGltf) => {
            if (!active || seq !== loadSeq) {
              disposeObjTree(bGltf.scene);
              return;
            }
            const bModel = bGltf.scene;
            bModel.scale.copy(model.scale);
            bModel.position.copy(model.position);
            bModel.traverse((obj) => {
              if (obj.isMesh) {
                const isGround = /Terrain|Water|Roads|Trails|Parking|ParkingLines/i.test(obj.name || '');
                obj.castShadow = !isGround;
                obj.receiveShadow = true;
              }
            });
            enhanceCityBuildingMaterials(bModel, 'seoul-hanriver-bridges');
            landmarkGroup.add(bModel);
            buildHanBridgeSupports(landmarkGroup, { lite: TV_BROWSER }); // 클로드: 3D 모델에 없는 한강 다리에 교각·거더
            invalidateObstacleCache();
            applyTimeLightingToLandmark(nightBlend);
          }));
          gltfLoader.load('./src/assets/models/seoul-waterways.glb?v=376', (wGltf) => {
            if (!active || seq !== loadSeq) {
              disposeObjTree(wGltf.scene);
              return;
            }
            const wModel = wGltf.scene;
            wModel.scale.copy(model.scale);
            wModel.position.copy(model.position);
            wModel.position.y += 0.08;
            wModel.traverse((obj) => {
              if (obj.isMesh) {
                if (/Tributary/i.test(obj.name || '') && obj.geometry) {
                  const g = obj.geometry;
                  const pa = g.getAttribute('position');
                  const ix = g.getIndex();
                  if (pa) {
                    const keep = [];
                    const nT = ix ? Math.floor(ix.count / 3) : Math.floor(pa.count / 3);
                    const g12 = (v) => Math.abs(v - Math.round(v / 12) * 12) < 0.05;
                    for (let t = 0; t < nT; t++) {
                      const a = ix ? ix.getX(t * 3) : t * 3;
                      const b = ix ? ix.getX(t * 3 + 1) : t * 3 + 1;
                      const c = ix ? ix.getX(t * 3 + 2) : t * 3 + 2;
                      const ax = pa.getX(a), ay = pa.getY(a), az = pa.getZ(a);
                      const bx = pa.getX(b), by = pa.getY(b), bz = pa.getZ(b);
                      const cx = pa.getX(c), cy = pa.getY(c), cz = pa.getZ(c);
                      // 1) 서울 DEM 범위(-21000..21000, z:-19500..15000) 밖 돌출 물길 제거
                      if (ax < -20850 || bx < -20850 || cx < -20850 || ax > 20850 || bx > 20850 || cx > 20850 ||
                          az < -19350 || bz < -19350 || cz < -19350 || az > 14850 || bz > 14850 || cz > 14850) continue;
                      // 2) 창덕궁 돈화문로 복개천(도로·건물 하부) 및 성균관·창덕궁 북측 덮개/12m 격자 스파이크 삼각형 제거
                      const mx = (ax + bx + cx) / 3, mz = (az + bz + cz) / 3;
                      if (mx >= 70 && mx <= 235 && mz >= -3450 && mz <= -2920) continue;
                      if (mx >= 180 && mx <= 760 && mz >= -3850 && mz <= -3150) continue;
                      const all12 = g12(ax) && g12(az) && g12(bx) && g12(bz) && g12(cx) && g12(cz);
                      if (all12 && Math.max(ay, by, cy) - Math.min(ay, by, cy) > 2.5) continue;
                      keep.push(a, b, c);
                    }
                    if (keep.length < nT * 3) g.setIndex(keep);
                  }
                }
                obj.castShadow = false;
                obj.receiveShadow = true;
              }
            });
            enhanceCityBuildingMaterials(wModel, 'seoul-waterways');
            landmarkGroup.add(wModel);
            invalidateObstacleCache();
            applyTimeLightingToLandmark(nightBlend);
          });
        } else if (id.startsWith('kr-') || id.startsWith('jp-') || OVERSEAS_DIORAMA_IDS.has(id)) {
          if (id === 'london-bigben' || WAVE_WHEEL_IDS.has(id)) {
            londonWheel = model.getObjectByName('LondonEyeWheel') || null;
          } else if (id === 'jp-yokohama-minato') {
            cosmoWheel = model.getObjectByName('CosmoClockWheel') || null;
          } else if (id === 'ny-liberty') {
            torchFlame = model.getObjectByName('TorchFlame') || null;
          } else if (id === 'paris-eiffel') {
            towerBeacon = model.getObjectByName('Beacon') || null;
          } else if (id === 'aq-king-sejong') {
            polarIcebreaker = model.getObjectByName('AraonIcebreaker') || null;
            if (polarIcebreaker) {
              polarIcebreakerBase = {
                y: polarIcebreaker.position.y,
                rx: polarIcebreaker.rotation.x,
                rz: polarIcebreaker.rotation.z
              };
            }
          } else if (id === 'tr-cappadocia-goreme') {
            const bSeen = new Set();
            model.traverse((obj) => {
              const nm = obj.name || '';
              if (/^CappadociaBalloon_\d+$/i.test(nm) && !bSeen.has(obj)) {
                bSeen.add(obj);
                cappadociaBalloons.push({
                  obj,
                  baseX: obj.position.x,
                  baseY: obj.position.y,
                  baseZ: obj.position.z,
                  baseYaw: obj.rotation.y,
                  phase: bSeen.size * 1.17,
                  speed: 0.24 + (bSeen.size % 5) * 0.045,
                  ampY: 4.5 + (bSeen.size % 4) * 2.1,
                  ampDrift: 9.0 + (bSeen.size % 3) * 4.5
                });
              }
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const m of mats) {
                if (m && m.name === 'BalloonBurnerGlow' && !cappadociaBurnerMats.includes(m)) {
                  cappadociaBurnerMats.push(m);
                }
              }
            });
          }
          if (id !== 'giza-pyramid' && id !== 'bo-uyuni-salar' && id !== 'aq-king-sejong' && id !== 'tr-cappadocia-goreme') {
            setTimeout(() => {
              if (!active || seq !== loadSeq) return;
              if (id !== 'kr-jeju-seongsan') {
                populateMountainForest(model, id.startsWith('kr-') || id.startsWith('jp-') ? 3400 : 1800);
              }
            }, 25);
          }
        }
        applyTimeLightingToLandmark(nightBlend);

        // Load non-Seoul fixed extra chunks if any
        const extraChunks = LANDMARK_EXTRA_CHUNKS[id];
        if (extraChunks && extraChunks.length > 0) {
          extraChunks.forEach((chunkId) => {
            gltfLoader.load(`./src/assets/models/${chunkId}.glb?v=376`, (cGltf) => {
              if (!active || seq !== loadSeq) {
                disposeObjTree(cGltf.scene);
                return;
              }
              const cModel = cGltf.scene;
              cModel.scale.copy(model.scale);
              cModel.position.copy(model.position);
              cModel.traverse((obj) => {
                if (!obj.isMesh) return;
                const isGround = /Terrain|Water|Roads|Trails|Parking|ParkingLines/i.test(obj.name || '');
                obj.castShadow = !isGround;
                obj.receiveShadow = true;
                if (!isGround) {
                  const isHero = /Halls|Landmarks|Bridge/i.test(obj.name || '');
                  obj.customDepthMaterial = getDioramaClipDepthMaterial(isHero ? 0.91 : 0.75);
                }
              });
              enhanceCityBuildingMaterials(cModel, chunkId);
              landmarkGroup.add(cModel);
              updateDioramaPerimeterAndHorizon(id);
              applyNonSeoulDioramaDetails(chunkId, cModel, id);
              populateMountainForest(cModel, 1400);
              applyTimeLightingToLandmark(nightBlend);
            });
          });
        }

        const cars = [];
        for (let i = 0; i < 16; i++) {
          const c = model.getObjectByName(`CableCar_${i}`);
          if (!c) break;
          cars.push(c);
        }
        const wps = [];
        for (let i = 0; i < 32; i++) {
          const wp = model.getObjectByName(`CableCarWP_${i}`);
          if (!wp) break;
          const pos = wp.position.clone();
          const cumLen = i === 0 ? 0 : wps[i - 1].cumLen + pos.distanceTo(wps[i - 1].pos);
          wps.push({ pos, cumLen });
        }
        if (cars.length > 0 && wps.length >= 2) {
          cableCars = cars;
          cars.forEach((car) => mergeRigidGroup(car)); // 케이블카 한 대 = 재질별 한 덩어리 (그리기 횟수 줄임, perf-governor.js)
          cableWaypoints = wps;
          const dir = new THREE.Vector3().subVectors(wps[wps.length - 1].pos, wps[0].pos);
          dir.y = 0;
          if (dir.lengthSq() > 0.001) {
            dir.normalize();
            cableSideOffset.set(-dir.z, 0, dir.x).multiplyScalar(1.4);
          } else {
            cableSideOffset.set(1.4, 0, 0);
          }
        }
        refreshFirstPersonTargets();
      }),
      (xhr) => {
        if (!active || seq !== loadSeq) return;
        if (xhr && xhr.lengthComputable && xhr.total > 0) {
          glbLoadRatio = Math.min(0.95, xhr.loaded / xhr.total);
        } else if (xhr && xhr.loaded > 0) {
          glbLoadRatio = Math.min(0.85, 1 - Math.exp(-xhr.loaded / 3500000));
        }
      },
      () => {
        // Keep procedural fallback if custom .glb is not yet placed in src/assets/models/
        if (active && seq === loadSeq) {
          glbLoadedSeq = seq;
          glbLoadRatio = 1;
        }
      }
    );
  }

  function applyOverviewCamera() {
    controls.enabled = true;
    camera.rotation.order = 'XYZ';
    const isRealNamsan = currentLandmarkId === 'seoul-tower';
    const isKoreaArena = currentLandmarkId.startsWith('kr-') || currentLandmarkId.startsWith('jp-');
    const isOverseasArena = OVERSEAS_DIORAMA_IDS.has(currentLandmarkId);
    const isBulguksa = currentLandmarkId === 'kr-gyeongju-bulguksa';
    const isTradFine = isBulguksa || currentLandmarkId === 'kr-andong-hahoe' || currentLandmarkId === 'kr-hapcheon-haeinsa' || currentLandmarkId === 'kr-buyeo-gungnamji';
    if (currentLandmarkId === 'kr-andong-hahoe') {
      controls.target.set(-10, 14, -15);
      camera.position.set(-215, 118, 210);
    } else if (currentLandmarkId === 'kr-hapcheon-haeinsa') {
      controls.target.set(16, 100, -24);
      camera.position.set(-58, 134, 48);
    } else if (currentLandmarkId === 'kr-buyeo-gungnamji') {
      controls.target.set(190, 19, 160);
      camera.position.set(138, 42, 224);
    } else if (currentLandmarkId === 'ny-liberty') {
      // 리버티 여신상 전경 + 북동쪽(x>2000, z<-1800) 로어 맨해튼/원WTC 스카이라인이 배후에 서도록 남서측에서 조망
      controls.target.set(125, 48, -110);
      camera.position.set(-185, 86, 215);
    } else if (currentLandmarkId === 'jp-kyoto-kiyomizu') {
      // 앞에 기요미즈데라 무대, 뒤로 야사카탑과 시내가 이어지는 구도
      controls.target.set(560, 84, 215);
      camera.position.set(452, 122, 372);
    } else if (currentLandmarkId === 'sg-marina-bay') {
      // 가든스 바이 더 베이 슈퍼트리·3동 아치형 MBS·아트사이언스·싱가포르 CBD 스카이라인이 모두 하단 UI 카드 위로 드러나는 구도
      controls.target.set(60, 52, 70);
      camera.position.set(820, 265, 590);
    } else if (currentLandmarkId === 'dubai-burj') {
      // 828m 부르즈 칼리파 첨탑 최정상과 하단 두바이 분수 호수·노즐 물줄기가 모두 UI 위로 드러나는 전경
      controls.target.set(20, 285, 55);
      camera.position.set(790, 330, 920);
    } else if (currentLandmarkId === 'tw-taipei-101') {
      // 508m 타이베이 101 첨탑 전고와 신이 금융지구가 안정적으로 들어오는 조망
      controls.target.set(0, 215, 0);
      camera.position.set(520, 265, 590);
    } else if (currentLandmarkId === 'hk-victoria-harbour') {
      // 침사추이 해변에서 빅토리아 하버 너머 센트럴 투 IFC·중국은행·빅토리아 피크를 바라보는 정통 야경 구도
      controls.target.set(-300, 125, 380);
      camera.position.set(550, 205, -540);
    } else if (currentLandmarkId === 'us-golden-gate') {
      // 금문교 남북 주탑(±580m)이 좌측 메뉴를 피해 모두 프레임 안에 들어오는 정측면 3/4 해협 조망
      controls.target.set(0, 72, 0);
      camera.position.set(1080, 245, 220);
    } else if (currentLandmarkId === 'giza-pyramid') {
      // 쿠푸·카프레·멘카우레 3대 피라미드와 대스핑크스가 한 화면 대각선 구도로 들어오는 사막 파노라마
      controls.target.set(-110, 62, 320);
      camera.position.set(780, 260, 910);
    } else if (currentLandmarkId === 'rio-christ') {
      // 코르코바두 산정 구세주 예수상 정면을 아래에서 올려다보며 양팔과 산맥을 함께 조망
      controls.target.set(4, 716, 2);
      camera.position.set(92, 742, -66);
    } else if (currentLandmarkId === 'tokyo-tower') {
      // 333m 도쿄 타워 첨탑 상공 여백과 시바공원·조조지를 함께 조망
      controls.target.set(0, 152, 0);
      camera.position.set(355, 200, 410);
    } else if (currentLandmarkId === 'jp-tokyo-asakusa') {
      // 센소지·스미다강·아사히 빌딩 너머 634m 도쿄 스카이트리까지 한눈에 잡히는 구도
      controls.target.set(-30, 58, -15);
      camera.position.set(-1040, 258, -365);
    } else if (currentLandmarkId === 'jp-himeji-castle') {
      // 히메지성 대천수각·소천수각·히메야마 숲과 내해자를 근접 강조
      controls.target.set(-15, 34, 8);
      camera.position.set(195, 98, 225);
    } else if (currentLandmarkId === 'jp-sapporo-odori') {
      // 삿포로 TV탑과 오도리 공원 녹지·시계탑·구 홋카이도청 적벽돌 청사 방향 조망
      controls.target.set(60, 42, -55);
      camera.position.set(590, 145, 260);
    } else if (currentLandmarkId === 'rome-colosseum') {
      controls.target.set(-38, 22, -14);
      camera.position.set(175, 108, 255);
    } else if (currentLandmarkId === 'sydney-opera') {
      // 오페라하우스 쉘 전면과 시드니 하버브리지 스카이라인을 함께 담는 항구 조망
      controls.target.set(-18, 24, -18);
      camera.position.set(225, 86, 175);
    } else if (currentLandmarkId === 'kr-busan-haeundae') {
      // 마린시티 초고층·동백섬·해운대 백사장과 LCT를 대각선 해안 구도로 조망
      controls.target.set(-120, 78, -20);
      camera.position.set(780, 235, 760);
    } else if (currentLandmarkId === 'kr-busan-nampodong') {
      // 영도대교·자갈치·용두산 부산타워와 북항 친수공원·부산항대교가 함께 들어오는 원도심 파노라마
      controls.target.set(-530, 56, 280);
      camera.position.set(520, 280, 1180);
    } else if (currentLandmarkId === 'kr-incheon-songdo') {
      // 센트럴파크 수로·트라이보울 너머 305m 포스코타워 송도 도심을 담는 구도
      controls.target.set(-180, 62, 60);
      camera.position.set(240, 175, 520);
    } else if (currentLandmarkId === 'kr-suwon-hwaseong') {
      // 화성행궁·수원천·팔달산 화성 성곽과 장안문 방면을 근접 조망
      controls.target.set(-25, 24, -40);
      camera.position.set(275, 148, 310);
    } else if (currentLandmarkId === 'kr-gyeongju-bulguksa') {
      // 불국사 대웅전·청운교백운교·다보탑·석가탑과 토함산 솔숲
      controls.target.set(-8, 28, -8);
      camera.position.set(82, 64, 96);
    } else if (currentLandmarkId === 'kr-andong-hahoe') {
      // 하회마을 기와·초가·삼신당과 낙동강·만송정 솔숲·부용대
      controls.target.set(-25, 14, -45);
      camera.position.set(-245, 124, 235);
    } else if (currentLandmarkId === 'kr-hapcheon-haeinsa') {
      // 가야산 해인사 대적광전·장경판전과 사찰 일대
      controls.target.set(12, 102, -32);
      camera.position.set(-88, 142, 86);
    } else if (currentLandmarkId === 'kr-buyeo-gungnamji') {
      // 정림사지 오층석탑 중심의 사비 백제 유적 근접 구도
      controls.target.set(178, 18, 155);
      camera.position.set(105, 58, 285);
    } else if (currentLandmarkId === 'kr-jeju-seongsan') {
      // 성산일출봉 분화구 내부 초지와 현무암 해안 절벽·성산포를 조망
      controls.target.set(-10, 68, 0);
      camera.position.set(-460, 270, 380);
    } else if (currentLandmarkId === 'kr-daejeon-expo') {
      // 갑천 엑스포다리 쌍둥이 아치와 한빛탑(93m)·과학공원
      controls.target.set(-60, 30, 130);
      camera.position.set(330, 150, 620);
    } else if (currentLandmarkId === 'kr-jeonju-hanok') {
      // 전주 한옥마을 기와 물결과 경기전·전동성당·전주천
      controls.target.set(-115, 18, -10);
      camera.position.set(260, 145, 310);
    } else if (currentLandmarkId === 'kr-daegu-83tower') {
      // 두류산 83타워(202m)와 이월드·대구 스카이라인
      controls.target.set(0, 112, 0);
      camera.position.set(265, 195, 315);
    } else if (currentLandmarkId === 'kr-gangneung-gyeongpo') {
      // 경포대 누각·경포호·해송림과 동해안 경포해변 조망
      controls.target.set(-140, 18, 120);
      camera.position.set(-540, 125, 440);
    } else if (currentLandmarkId === 'kr-gwangju-acc') {
      // 국립아시아문화전당 빛의숲과 5·18 민주광장 시계탑
      controls.target.set(-42, 18, -8);
      camera.position.set(295, 140, 330);
    } else if (currentLandmarkId === 'kr-ulsan-taehwagang') {
      // 태화강 국가정원 십리대숲과 은하수다리 파노라마
      controls.target.set(-150, 18, -95);
      camera.position.set(-440, 148, 365);
    } else if (currentLandmarkId === 'kr-sejong-lake') {
      // 금강 이응다리(원형 보행교 전체)와 금강 수변 파노라마
      controls.target.set(660, 20, 440);
      camera.position.set(1620, 390, 1220);
    } else if (currentLandmarkId === 'kr-pohang-yeongildae') {
      // 영일대 해상누각과 영일만 해안·환호공원 스페이스워크
      controls.target.set(95, 22, -210);
      camera.position.set(-430, 128, 370);
    } else if (currentLandmarkId === 'kr-yeosu-expo') {
      // 여수 엑스포 빅오·스카이타워와 오동도·여수항 전경
      controls.target.set(-190, 34, -460);
      camera.position.set(470, 185, -165);
    } else if (currentLandmarkId === 'kr-chuncheon-lake') {
      // 춘천대교 원형 아치와 소양강 스카이워크·의암호 호반 조망
      controls.target.set(-340, 26, -120);
      camera.position.set(380, 165, 290);
    } else if (currentLandmarkId === 'kr-andong-wolyeong') {
      // 낙동강을 건너는 월영교 목책교·월영정 전체 구도
      controls.target.set(-20, 16, 75);
      camera.position.set(-295, 96, 395);
    } else if (WAVE_CAMERA_PRESETS[currentLandmarkId]) {
      const wp = WAVE_CAMERA_PRESETS[currentLandmarkId];
      controls.target.set(wp.tx, wp.ty, wp.tz);
      camera.position.set(wp.ox, wp.oy, wp.oz);
    } else {
      const d = isRealNamsan ? 480 : isBulguksa ? 76 : isKoreaArena ? 680 : isOverseasArena ? 460 : currentLandmarkMeters;
      const tx = isBulguksa ? -4 : 0;
      const tz = isBulguksa ? -8 : 0;
      const ty = isRealNamsan ? 190 : isBulguksa ? 28 : isKoreaArena ? 55 : isOverseasArena ? 68 : d * 0.28;
      const camY = isRealNamsan ? 330 : isBulguksa ? 62 : isKoreaArena ? 240 : isOverseasArena ? 195 : d * 0.52;
      controls.target.set(tx, ty, tz);
      camera.position.set(tx + (isBulguksa ? 52 : d * 0.85), camY, tz + (isBulguksa ? 68 : d * 1.05));
    }
    controls.minDistance = isTradFine ? 2 : isRealNamsan || isKoreaArena || isOverseasArena ? 4 : 8;
    controls.maxDistance = Math.max(480, currentLandmarkMeters * 3.2);
    controls.maxPolarAngle = isRealNamsan || isKoreaArena || isOverseasArena ? Math.PI * 0.58 : Math.PI * 0.48;
    controls.rotateSpeed = 0.75;
    controls.zoomSpeed = 1.0;
    controls.update();
  }

  function onKeyDown(e) {
    if (!active || document.body.classList.contains('landmark-show')) return;
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (
      ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)
    ) {
      e.preventDefault();
    }
    keysHeld.add(e.code);
  }

  function onKeyUp(e) {
    const had = keysHeld.delete(e.code);
    if (had && active) {
      window.dispatchEvent(new Event('solar:state-change'));
    }
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => keysHeld.clear());

  function updateSeoulChunkStreaming(force = false, optTargetX = null, optTargetZ = null) {
    if (!active || currentLandmarkId !== 'seoul-tower' || !seoulRefModel) return;
    if (!force && animTime - lastStreamCheckTime < 0.35) return;
    lastStreamCheckTime = animTime;

    const tx = controls.target.x;
    const tz = controls.target.z;
    const scX = seoulRefModel.scale.x || 1;
    const offX = seoulRefModel.position.x || 0;
    const offZ = seoulRefModel.position.z || 0;
    const seq = loadSeq;

    const pfx = optTargetX ?? (seoulPrefetchTarget && animTime < seoulPrefetchTarget.until ? seoulPrefetchTarget.x : null);
    const pfz = optTargetZ ?? (seoulPrefetchTarget && animTime < seoulPrefetchTarget.until ? seoulPrefetchTarget.z : null);
    // 1. Prioritize nearby chunks within bounded circular range (max 3 concurrent loads)
    const MAX_SEOUL_CHUNKS = 8;
    const camAltBoost = Math.min(550, Math.max(0, camera.position.y - 140) * 1.1);
    const needed = [];
    for (const chunk of SEOUL_STREAM_CHUNKS) {
      const wx = chunk.cx * scX + offX;
      const wz = chunk.cz * scX + offZ;
      let dist = Math.min(Math.hypot(wx - tx, wz - tz), Math.hypot(wx - camera.position.x, wz - camera.position.z));
      if (pfx != null && pfz != null) {
        dist = Math.min(dist, Math.hypot(wx - pfx, wz - pfz));
      }
      // 큰 구역은 중심이 멀어도 모서리가 바로 옆일 수 있음: 안 불러오면 그 구역 도로가 뚝 끊겨 보임 (클로드)
      const cr = SEOUL_CHUNK_RECTS[chunk.id];
      if (cr) {
        const edge = (px, pz) => {
          const lx = (px - offX) / scX, lz = (pz - offZ) / scX;
          return Math.hypot(Math.max(cr[0] - lx, 0, lx - cr[2]), Math.max(cr[1] - lz, 0, lz - cr[3]));
        };
        let e = Math.min(edge(tx, tz), edge(camera.position.x, camera.position.z));
        if (pfx != null && pfz != null) e = Math.min(e, edge(pfx, pfz));
        if (e < 700) dist = Math.min(dist, 1000 + e);
      }
      const effLoadR = chunk.loadR * 0.72 + camAltBoost;
      const entry = seoulStreamMap.get(chunk.id);
      if (entry && entry.status === 'loaded') {
        if (dist <= effLoadR + 700) entry.lastUsed = animTime;
        entry.dist = dist;
      } else if (!entry && dist <= effLoadR) {
        needed.push({ chunk, dist });
      }
    }
    needed.sort((a, b) => a.dist - b.dist);
    for (const item of needed) {
      if (seoulInFlight >= 3) break;
      const { chunk } = item;
      seoulInFlight++;
      seoulStreamMap.set(chunk.id, { status: 'loading', dist: item.dist, lastUsed: animTime });
      gltfLoader.load(
        `./src/assets/models/${chunk.id}.glb?v=376`,
        withSeoulRoads(chunk.id, (cGltf) => {
          seoulInFlight = Math.max(0, seoulInFlight - 1);
          if (!active || seq !== loadSeq || !seoulRefModel) {
            disposeObjTree(cGltf.scene);
            return;
          }
          const cModel = cGltf.scene;
          cModel.scale.copy(seoulRefModel.scale);
          cModel.position.copy(seoulRefModel.position);
          const _dropObjs = [];
          cModel.traverse((obj) => {
            if (obj.isMesh) {
              // 창덕궁 북측 비탈길에 경사 지형과 엇갈려 뾰족 돌출된 사각 연못 판 제거
              if (chunk.id === 'city-changdeokgung-hyehwa' && obj.material?.name === 'NeonPlazaWater') {
                obj.visible = false;
                _dropObjs.push(obj);
                return;
              }
              const isGround = /Terrain|Water|Roads|Trails|Parking|ParkingLines/i.test(obj.name || '');
              obj.castShadow = !isGround;
              obj.receiveShadow = true;
            }
          });
          for (const _o of _dropObjs) {
            _o.parent?.remove(_o);
            _o.geometry?.dispose?.();
          }
          if (chunk.id === 'city-gangnam-yeoksam') {
            const groundMeshes = [];
            cModel.traverse((o) => {
              if (o.isMesh && /Road|Terrain/i.test(o.name || '')) groundMeshes.push(o);
            });
            cModel.updateMatrixWorld(true);
            const rc = new THREE.Raycaster();
            const rOrig = new THREE.Vector3();
            const rDir = new THREE.Vector3(0, -1, 0);
            const scY = cModel.scale.y || 1;
            const offY = cModel.position.y || 0;
            const sampleLocalRoadY = (lx, lz) => {
              rOrig.set(lx, 300, lz).applyMatrix4(cModel.matrixWorld);
              rc.set(rOrig, rDir);
              const hits = rc.intersectObjects(groundMeshes, false);
              if (hits.length > 0) return (hits[0].point.y - offY) / scY;
              return -7.4;
            };
            clearGangnamHeroPocket(cModel);
            gangnamStreetShowcase = buildGangnamStreetShowcase(cModel, sampleLocalRoadY);
          }
          enhanceCityBuildingMaterials(cModel, chunk.id);
          landmarkGroup.add(cModel);
          invalidateObstacleCache();
          seoulBackdrop.addChunk(chunk.id, cModel);
          upgradeGlbTrees(cModel, chunk.id, { envUniforms: envShaderUniforms, lite: TV_BROWSER });
          tidyStreets(cModel); // 산책로 띠·도로 위 나무·멈춘 차 정리 (road-tidy.js)
          batchStaticMeshes(cModel); // 건물 조각 합치기 (그리기 횟수 줄임, perf-governor.js)
          landmarkLod?.scanContainer(cModel);
          setTimeout(() => {
            if (!active || seq !== loadSeq) return;
            populateMountainForest(cModel, 1200);
          }, 40);
          seoulStreamMap.set(chunk.id, {
            status: 'loaded',
            group: cModel,
            lastUsed: animTime,
            dist: item.dist
          });
          applyTimeLightingToLandmark(nightBlend);
          if (chunk.id === 'city-gangnam-yeoksam' && activeSpotId === 'gangnam-street' && gangnamStreetShowcase && !activeGlide) {
            const cOut = new THREE.Vector3();
            const tOut = new THREE.Vector3();
            if (gangnamStreetShowcase.getHeroCameraPose(cOut, tOut)) {
              const prevDamp = controls.enableDamping;
              controls.enableDamping = false;
              camera.position.copy(cOut);
              controls.target.copy(tOut);
              controls.update();
              controls.enableDamping = prevDamp;
            }
          }
          updateSeoulChunkStreaming(true);
        }),
        undefined,
        () => {
          seoulInFlight = Math.max(0, seoulInFlight - 1);
          seoulStreamMap.delete(chunk.id);
        }
      );
    }

    // 2. Evict distant chunks (> MAX_SEOUL_CHUNKS closest chunks kept, backdrop covers far skyline)
    const loadedEntries = [...seoulStreamMap.entries()].filter(([, v]) => v.status === 'loaded');
    if (loadedEntries.length > MAX_SEOUL_CHUNKS) {
      loadedEntries.sort((a, b) => (b[1].dist - a[1].dist) || (a[1].lastUsed - b[1].lastUsed));
      const toEvict = loadedEntries.length - MAX_SEOUL_CHUNKS;
      let evictedAny = false;
      for (let i = 0; i < toEvict; i++) {
        const [cid, entry] = loadedEntries[i];
        if (entry.dist < 1800) continue;
        // 아직 불러오기 범위 안(최근 2초 안에 쓰임)이면 지우지 않음: 지우면 바로 다시 불러와 지웠다 받았다를 끝없이 반복함 (클로드)
        if (animTime - entry.lastUsed < 2) continue;
        if (cid === 'city-gangnam-yeoksam') gangnamStreetShowcase = null;
        landmarkLod?.unregisterRoot(entry.group);
        landmarkGroup.remove(entry.group);
        disposeObjTree(entry.group);
        seoulStreamMap.delete(cid);
        seoulBackdrop.removeChunk(cid);
        evictedAny = true;
      }
      if (evictedAny) invalidateObstacleCache();
    }
  }

  // 랜드마크 하나 보다가 도시 전체 모습(처음 들어왔을 때 자리)으로 날아서 돌아감
  function glideToOverview() {
    if (!active) return;
    exitFirstPersonInternal(false);
    const p0 = camera.position.clone();
    const t0 = controls.target.clone();
    applyOverviewCamera();
    const pose = { id: null, ox: camera.position.x, oy: camera.position.y, oz: camera.position.z, tx: controls.target.x, ty: controls.target.y, tz: controls.target.z };
    camera.position.copy(p0);
    controls.target.copy(t0);
    controls.update();
    glideToSpot(pose);
  }

  function resolveSpotPose(spot) {
    if (!spot) return spot;
    if (spot._worldCoords) return spot;
    const cleanId = spot.id?.replace(/-encore$/, '');
    if (cleanId === 'gangnam-street' && gangnamStreetShowcase) {
      const cOut = new THREE.Vector3();
      const tOut = new THREE.Vector3();
      if (gangnamStreetShowcase.getHeroCameraPose(cOut, tOut)) {
        return { ...spot, ox: cOut.x, oy: cOut.y, oz: cOut.z, tx: tOut.x, ty: tOut.y, tz: tOut.z, _worldCoords: true };
      }
    }
    if (currentLandmarkId === 'seoul-tower' && seoulRefModel) {
      landmarkGroup.updateMatrixWorld(true);
      const mw = seoulRefModel.matrixWorld;
      const oVec = new THREE.Vector3(spot.ox, spot.oy, spot.oz).applyMatrix4(mw);
      const tVec = new THREE.Vector3(spot.tx, spot.ty, spot.tz).applyMatrix4(mw);
      return { ...spot, ox: oVec.x, oy: oVec.y, oz: oVec.z, tx: tVec.x, ty: tVec.y, tz: tVec.z, _worldCoords: true };
    }
    return spot;
  }

  function prefetchSpot(spot) {
    if (!active || !spot || currentLandmarkId !== 'seoul-tower') return;
    const p = resolveSpotPose(spot);
    seoulPrefetchTarget = { x: p.tx, z: p.tz, until: animTime + 35 };
    updateSeoulChunkStreaming(true, p.tx, p.tz);
  }

  function isSpotReady(spot) {
    if (!active || glbLoadedSeq !== loadSeq) return false;
    if (currentLandmarkId !== 'seoul-tower' || !seoulRefModel || !spot) return true;
    const p = resolveSpotPose(spot);
    const cleanId = spot.id?.replace(/-encore$/, '');
    if (cleanId === 'gangnam-street' && !gangnamStreetShowcase) return false;
    const scX = seoulRefModel.scale.x || 1;
    const offX = seoulRefModel.position.x || 0;
    const offZ = seoulRefModel.position.z || 0;
    let closestChunk = null;
    let closestDist = Infinity;
    for (const chunk of SEOUL_STREAM_CHUNKS) {
      const wx = chunk.cx * scX + offX;
      const wz = chunk.cz * scX + offZ;
      const d = Math.hypot(wx - p.tx, wz - p.tz);
      if (d < closestDist) {
        closestDist = d;
        closestChunk = chunk;
      }
    }
    if (closestChunk && closestDist <= closestChunk.loadR * 0.7) {
      const st = seoulStreamMap.get(closestChunk.id);
      if (!st || st.status !== 'loaded') return false;
    }
    return true;
  }

  function syncCityCameraFrustum() {
    if (!active) return;
    const dist = camera.position.distanceTo(controls.target);
    const desiredNear = fpActive
      ? 0.22
      : currentLandmarkId === 'seoul-tower'
        ? THREE.MathUtils.clamp(Math.max(dist * 0.008, (camera.position.y - 350) * 0.015), 0.22, 18.0)
        : currentLandmarkId === 'rio-christ' ? THREE.MathUtils.clamp(dist * 0.012, 0.4, 14.0) : 0.4;
    if (Math.abs(camera.near - desiredNear) / Math.max(0.05, camera.near) > 0.1) {
      camera.near = desiredNear;
      camera.updateProjectionMatrix();
    }
  }

  function syncCameraVisuals() {
    if (!active) return;
    syncCityCameraFrustum();
    if (currentLandmarkId === 'seoul-tower' || currentLandmarkId.startsWith('kr-') || currentLandmarkId.startsWith('jp-') || OVERSEAS_DIORAMA_IDS.has(currentLandmarkId)) {
      if (currentLandmarkId === 'seoul-tower') updateSeoulChunkStreaming(true);
      if (skyMesh) skyMesh.position.set(controls.target.x, 0, controls.target.z);
      if (groundMesh && currentLandmarkId === 'seoul-tower') groundMesh.position.set(controls.target.x, -48.0, controls.target.z);
      if (sunLight) {
        const sx = Math.round(controls.target.x / 12) * 12;
        const sz = Math.round(controls.target.z / 12) * 12;
        sunLight.target.position.set(sx, 0, sz);
        sampleSunOffset(nightBlend, _tmpVecA);
        sunLight.position.set(_tmpVecA.x + sx, _tmpVecA.y, _tmpVecA.z + sz);
        // 가까이 볼수록 그림자 범위를 좁혀 선명하게 (멀면 원래 ±2400) (클로드)
        const sc = sunLight.shadow.camera;
        const half = THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * 3.6, 220, 2400);
        if (Math.abs(sc.right - half) > 2) {
          sc.left = -half;
          sc.right = half;
          sc.top = half;
          sc.bottom = -half;
        }
        sunLight.shadow.camera.updateProjectionMatrix();
      }
    }
  }

  function teleportToSpot(spot) {
    if (!active || !spot) return;
    exitFirstPersonInternal(false);
    activeGlide = null;
    activeSpotId = spot.id || null;
    prefetchSpot(spot);
    const p = resolveSpotPose(spot);
    startFastSpotGlow(p);
    const prevDamp = controls.enableDamping;
    controls.enableDamping = false;
    controls.target.set(p.tx, p.ty, p.tz);
    camera.position.set(p.ox, p.oy, p.oz);
    controls.update();
    controls.enableDamping = prevDamp;
    syncCameraVisuals();
    window.dispatchEvent(new Event('solar:state-flush'));
  }

  function startFastSpotGlow(p) {
    if (animTime - tourHlAt < 0.5) return; // 도시 여행 중이면 여행이 알아서 강조
    fastSpotGlow = { t: 0, tgt: new THREE.Vector3(p.tx, p.ty, p.tz), glow: p.glow || null };
  }

  function glideToSpot(spot, customDurationSec = null) {
    if (!active || !spot) return;
    exitFirstPersonInternal(false);
    activeSpotId = spot.id || null;
    prefetchSpot(spot);
    const p = resolveSpotPose(spot);
    startFastSpotGlow(p);
    const toPos = new THREE.Vector3(p.ox, p.oy, p.oz);
    const toTarget = new THREE.Vector3(p.tx, p.ty, p.tz);
    const dist = Math.max(camera.position.distanceTo(toPos), controls.target.distanceTo(toTarget));
    if (dist < 4) {
      teleportToSpot(p);
      return;
    }
    // 너무 먼 곳은 날지 않고 화면을 어둡게 했다가 바꿈 (클로드)
    if (dist > FLIGHT_MAX_DIST) {
      fadeTo(() => teleportToSpot(p));
      return;
    }
    const flight = planFlight({
      fromPos: camera.position.clone(),
      fromTarget: controls.target.clone(),
      toPos,
      toTarget,
      heightAt: flightHeightAt,
      clearance: p.streetLevel ? 6 : currentLandmarkMeters <= 160 ? 12 : 24,
      maxLook: controls.maxDistance,
      duration: customDurationSec || 0,
      velocity: activeGlide?.velocity || null
    });
    if (flight.rough) {
      fadeTo(() => teleportToSpot(p));
      return;
    }
    activeGlide = { ...flight, elapsed: 0, velocity: null };
  }

  // 비행 높이용: 불러온 건물·땅 + (서울) 아직 안 불러온 산은 바탕 지형 높이
  function flightHeightAt(x, z, pad) {
    const h = getSurfaceHeightAt(x, z, pad);
    const g = currentLandmarkId === 'seoul-tower' ? seoulBackdrop.heightAt?.(x, z) ?? -50 : -50;
    return Math.max(h, g);
  }

  function enter(landmark) {
    ensureInit();
    ensureCityEnvMap();
    if (cityEnvTex) scene.environment = cityEnvTex;
    active = true;
    exitFirstPersonInternal(false);
    activeGlide = null;
    disposeUyuniMirror();
    invalidateObstacleCache();
    activeSpotId = null;
    fastSpotGlow = null;
    root.visible = true;
    currentLandmarkId = landmark.id;
    seoulTraffic = null;
    extraTraffics = [];
    seoulRefModel = null;
    gangnamStreetShowcase = null;
    seoulPrefetchTarget = null;
    if (landmark.id !== 'seoul-tower') seoulBackdrop.dispose();
    else seoulBackdrop.hide();
    currentLandmarkMeters = LANDMARK_REAL_SIZE_M[landmark.id] || 110;
    const seq = ++loadSeq;

    const gType = landmark.ground || 'city';
    const isOceanArena = isOceanDiorama(landmark.id);
    waterMesh.visible = false;
    envShaderUniforms.uCircularMask.value = 0.0;
    envShaderUniforms.uIsUyuni.value = landmark.id === 'bo-uyuni-salar' ? 1.0 : 0.0;
    envShaderUniforms.uIsAntarctica.value = landmark.id === 'aq-king-sejong' ? 1.0 : 0.0;
    envShaderUniforms.uIsCappadocia.value = landmark.id === 'tr-cappadocia-goreme' ? 1.0 : 0.0;
    envShaderUniforms.uIsOceanHorizon.value = isOceanArena ? 1.0 : 0.0;
    envShaderUniforms.uIsDesert.value = (landmark.id === 'giza-pyramid' || landmark.id === 'dubai-burj' || landmark.id === 'tr-cappadocia-goreme') ? 1.0 : 0.0;
    if (groundMesh) {
      groundMesh.material = landmark.id === 'seoul-tower'
        ? horizonBasicMat
        : isOceanArena
          ? horizonOceanMat
          : (landmark.id.startsWith('kr-') || landmark.id.startsWith('jp-') || OVERSEAS_DIORAMA_IDS.has(landmark.id))
            ? horizonLandMat
            : horizonBasicMat;
      if (groundMesh.material === horizonBasicMat) {
        horizonBasicMat.color.setHex(
          isOceanArena ? 0x0c4a6e : gType === 'desert' ? 0xd97706 : gType === 'garden' ? 0x15803d : gType === 'mountain' ? 0x166534 : 0x334155
        );
      }
      groundMesh.position.set(0, landmark.id === 'seoul-tower' ? -48.0 : -0.35, 0);
    }
    sunLight.target.position.set(landmark.id === 'seoul-tower' ? 0 : 0, 0, landmark.id === 'seoul-tower' ? -800 : 0);
    sunLight.shadow.camera.updateProjectionMatrix();
    buildLandmarkModel(landmark.id);
    landmarkGroup.scale.setScalar(currentLandmarkMeters / 10);
    tryLoadGlbLandmark(landmark.id, seq);
    if (landmark.id === 'seoul-tower' || landmark.id.startsWith('kr-') || landmark.id.startsWith('jp-') || OVERSEAS_DIORAMA_IDS.has(landmark.id)) {
      clearGroup(buildingsGroup);
      clearGroup(roadsGroup);
      clearGroup(parksGroup);
      clearGroup(propsGroup);
      buildingColliders = [];
    } else {
      buildFallbackCityBlocks(gType);
      fetchAndBuildOsmCity(landmark.lat, landmark.lon);
      glbLoadedSeq = seq;
    }
    setNightBlend(nightBlendTarget, 0);

    applyOverviewCamera();
    syncCityCameraFrustum();
  }

  function exit() {
    if (!active) return;
    exitFirstPersonInternal(false);
    active = false;
    activeGlide = null;
    disposeUyuniMirror();
    loadSeq++;
    invalidateObstacleCache();
    seoulTraffic = null;
    extraTraffics = [];
    seoulRefModel = null;
    gangnamStreetShowcase = null;
    seoulPrefetchTarget = null;
    londonWheel = null;
    cosmoWheel = null;
    torchFlame = null;
    towerBeacon = null;
    polarIcebreaker = null;
    polarIcebreakerBase = null;
    cappadociaBalloons = [];
    cappadociaBurnerMats = [];
    cableCars = [];
    cableWaypoints = null;
    clearGroup(landmarkGroup);
    clearGroup(buildingsGroup);
    clearGroup(roadsGroup);
    clearGroup(parksGroup);
    clearGroup(propsGroup);
    buildingColliders = [];
    seoulBackdrop?.dispose();
    if (buildingDayMat) {
      buildingDayMat.emissive.setHex(0x000000);
      buildingAltMat.emissive.setHex(0x000000);
      buildingGlassMat.emissive.setHex(0x000000);
      buildingDayMat.emissiveMap = null;
      buildingAltMat.emissiveMap = null;
      buildingGlassMat.emissiveMap = null;
      osmNightTexOn = false;
    }
    for (const tex of nightWindowMapCache.values()) tex.dispose();
    nightWindowMapCache.clear();
    for (const maps of buildingPbrMapCache.values()) {
      maps.map?.dispose();
      maps.roughnessMap?.dispose();
      maps.bumpMap?.dispose();
    }
    buildingPbrMapCache.clear();
    for (const tex of glbSharedTexCache.values()) {
      tex.image?.close?.();
      tex.dispose();
    }
    glbSharedTexCache.clear();
    keysHeld.clear();
    if (spotHighlight) spotHighlight.group.visible = false;
    scene.environment = null;
    scene.environmentIntensity = 1.0;
    if (cityEnvTex) {
      cityEnvTex.dispose();
      cityEnvTex = null;
    }
    scene.fog = null;
    if (activeAbort) activeAbort.abort();
    if (root) root.visible = false;
    controls.enabled = true;
    camera.rotation.order = 'XYZ';
    if (camera.near !== 0.05) {
      camera.near = 0.05;
      camera.updateProjectionMatrix();
    }
    controls.maxPolarAngle = Math.PI;
    controls.rotateSpeed = 0.85;
  }

  function update(dt) {
    if (!active) return;
    syncCityCameraFrustum();
    animTime += dt;
    envShaderUniforms.uCityTime.value = animTime;
    if (nightBlendDuration > 0 && Math.abs(nightBlendTarget - nightBlend) > 0.0005) {
      let fadeStep = dt;
      if (nightBlendWallClock && typeof performance !== 'undefined') {
        const nowMs = performance.now();
        fadeStep = Math.max(dt, Math.min(0.5, (nowMs - nightBlendLastMs) / 1000));
        nightBlendLastMs = nowMs;
      }
      nightBlendElapsed += fadeStep;
      const p = Math.min(1, nightBlendElapsed / nightBlendDuration);
      const s = 0.5 - 0.5 * Math.cos(Math.PI * p);
      applyNightBlendNow(nightBlendStart + (nightBlendTarget - nightBlendStart) * s);
      if (p >= 1) nightBlendDuration = 0;
    }
    if (londonWheel) {
      londonWheel.rotation.z -= dt * 0.14;
    }
    if (cosmoWheel) {
      cosmoWheel.rotation.x += dt * 0.14;
    }
    if (torchFlame) {
      torchFlame.scale.setScalar(1 + Math.sin(animTime * 9) * 0.14);
    }
    if (towerBeacon) {
      towerBeacon.scale.setScalar(0.85 + Math.sin(animTime * 4) * 0.3);
    }
    if (polarIcebreaker && polarIcebreakerBase) {
      polarIcebreaker.position.y = polarIcebreakerBase.y + Math.sin(animTime * 0.72) * 0.24;
      polarIcebreaker.rotation.z = polarIcebreakerBase.rz + Math.sin(animTime * 0.58) * 0.018;
      polarIcebreaker.rotation.x = polarIcebreakerBase.rx + Math.cos(animTime * 0.44) * 0.011;
    }
    if (cappadociaBalloons.length > 0) {
      for (const b of cappadociaBalloons) {
        const tB = animTime * b.speed + b.phase;
        b.obj.position.y = b.baseY + Math.sin(tB) * b.ampY;
        b.obj.position.x = b.baseX + Math.sin(tB * 0.42 + b.phase) * b.ampDrift;
        b.obj.position.z = b.baseZ + Math.cos(tB * 0.36 + b.phase) * b.ampDrift;
        b.obj.rotation.y = b.baseYaw + Math.sin(tB * 0.28) * 0.35;
      }
      if (cappadociaBurnerMats.length > 0) {
        const burnPulse = 0.85 + Math.max(0, Math.sin(animTime * 2.3)) * 1.45;
        for (const bm of cappadociaBurnerMats) bm.emissiveIntensity = burnPulse * (0.65 + nightBlend * 1.35);
      }
    }
    if (cableCars.length > 0 && cableWaypoints) {
      const half = Math.ceil(cableCars.length / 2);
      const basePhase = (animTime / 45.0) % 1.0;
      const edgeT = (currentLandmarkId === 'kr-yeosu-expo' || WAVE_TIGHT_CABLE_IDS.has(currentLandmarkId)) ? 0.003 : 0.02;
      const spanT = 1.0 - 2.0 * edgeT;
      for (let i = 0; i < cableCars.length; i++) {
        const isReturn = i >= half;
        const laneIdx = isReturn ? i - half : i;
        const laneCount = isReturn ? cableCars.length - half : half;
        const u = (basePhase + laneIdx / Math.max(1, laneCount)) % 1.0;
        const t = isReturn ? (1.0 - edgeT) - u * spanT : edgeT + u * spanT;
        sampleCablePath(t, cableCars[i].position);
        cableCars[i].position.addScaledVector(cableSideOffset, isReturn ? -1 : 1);
      }
    }
    if (seoulTraffic) {
      seoulTraffic.updateVehicles(animTime);
    }
    for (const tf of extraTraffics) {
      tf.updateVehicles(animTime);
    }
    gangnamStreetShowcase?.update(dt, animTime, camera, nightBlend);
    // 바로가기로 간 명소: 도착하면 건물 외곽선·길 빛 띠를 세 번 깜빡여 어디인지 보여 줌 (클로드)
    if (fastSpotGlow && animTime - tourHlAt > 0.5) {
      const g = fastSpotGlow;
      if (!activeGlide) g.t += dt;
      const a = activeGlide ? 0 : Math.min(1, g.t * 2.5);
      drawTourHighlight(g.t > 0 ? g.tgt : null, a, dt, g.glow);
      if (g.t > 6.5) {
        drawTourHighlight(null, 0, 0);
        fastSpotGlow = null;
      }
    }
    if (currentLandmarkId === 'seoul-tower' || currentLandmarkId.startsWith('kr-') || currentLandmarkId.startsWith('jp-') || OVERSEAS_DIORAMA_IDS.has(currentLandmarkId)) {
      if (currentLandmarkId === 'seoul-tower') {
        seoulBackdrop.tick(dt);
        updateSeoulChunkStreaming(false);
      }
      // Dynamically center sky dome & shadow frustum on camera target across Korea!
      if (skyMesh) skyMesh.position.set(controls.target.x, 0, controls.target.z);
      if (groundMesh && currentLandmarkId === 'seoul-tower') groundMesh.position.set(controls.target.x, -48.0, controls.target.z);
      if (sunLight && Math.hypot(controls.target.x - sunLight.target.position.x, controls.target.z - sunLight.target.position.z) > 180) {
        sunLight.target.position.set(controls.target.x, 0, controls.target.z);
        sampleSunOffset(nightBlend, _tmpVecA);
        sunLight.position.set(_tmpVecA.x + controls.target.x, _tmpVecA.y, _tmpVecA.z + controls.target.z);
        sunLight.shadow.camera.updateProjectionMatrix();
      }
    }

    if (landmarkLod) {
      sampleSunOffset(nightBlend, _tmpVecA);
      if (_tmpVecA.y < 0.05) _tmpVecA.set(0.45, 0.72, 0.52);
      landmarkLod.update(
        camera,
        Math.min(0.1, dt),
        nightBlend,
        _tmpVecA,
        scene.fog?.color,
        scene.fog?.density
      );
    }

    if (fpActive) {
      stepFirstPersonUpdate(dt);
      return;
    }
    const fwd =
      (keysHeld.has('KeyW') || keysHeld.has('ArrowUp') ? 1 : 0) -
      (keysHeld.has('KeyS') || keysHeld.has('ArrowDown') ? 1 : 0);
    const strafe =
      (keysHeld.has('KeyD') || keysHeld.has('ArrowRight') ? 1 : 0) -
      (keysHeld.has('KeyA') || keysHeld.has('ArrowLeft') ? 1 : 0);
    const vert =
      (keysHeld.has('Space') || keysHeld.has('KeyE') ? 1 : 0) -
      (keysHeld.has('KeyC') || keysHeld.has('KeyQ') || keysHeld.has('ControlLeft') ? 1 : 0);
    const turbo = keysHeld.has('ShiftLeft') || keysHeld.has('ShiftRight');

    if (fwd !== 0 || strafe !== 0 || vert !== 0) {
      activeGlide = null;
      const oSpeed = 65.0 * droneSpeedScale * (turbo ? 2.5 : 1.0);
      const ovSpeed = 42.0 * droneSpeedScale * (turbo ? 2.2 : 1.0);
      camera.getWorldDirection(tempForward);
      tempForward.y = 0;
      if (tempForward.lengthSq() < 1e-6) tempForward.set(0, 0, -1);
      tempForward.normalize();
      tempRight.crossVectors(tempForward, new THREE.Vector3(0, 1, 0)).normalize();

      tempMove.set(0, 0, 0);
      if (fwd !== 0 || strafe !== 0) {
        tempMove.addScaledVector(tempForward, fwd).addScaledVector(tempRight, strafe).normalize().multiplyScalar(oSpeed * dt);
        const wallPad = currentLandmarkMeters <= 160 ? 2.8 : 5.5;
        const bldgDestY = getSurfaceHeightAt(camera.position.x + tempMove.x, camera.position.z + tempMove.z, wallPad, true);
        if (bldgDestY > camera.position.y - 1.5) {
          // Try wall-sliding smoothly along X or Z axis against taller building structures
          const canX = tempMove.x !== 0 && getSurfaceHeightAt(camera.position.x + tempMove.x, camera.position.z, wallPad, true) <= camera.position.y - 1.5;
          const canZ = tempMove.z !== 0 && getSurfaceHeightAt(camera.position.x, camera.position.z + tempMove.z, wallPad, true) <= camera.position.y - 1.5;
          if (canX && !canZ) tempMove.z = 0;
          else if (canZ && !canX) tempMove.x = 0;
          else if (!canX && !canZ) tempMove.set(0, 0, 0);
        }
      }
      const prevCamX = camera.position.x;
      const prevCamZ = camera.position.z;
      const prevTgtX = controls.target.x;
      const prevTgtZ = controls.target.z;
      const ntx = prevTgtX + tempMove.x;
      const ntz = prevTgtZ + tempMove.z;
      const bodyMargin = currentLandmarkMeters <= 160 ? 2.2 : 3.5;
      if (Math.hypot(ntx, ntz) <= 35000 && (tempMove.x !== 0 || tempMove.z !== 0)) {
        const nextCamX = prevCamX + tempMove.x;
        const nextCamZ = prevCamZ + tempMove.z;
        const surfAfter = getSurfaceHeightAt(nextCamX, nextCamZ, 1.5);
        if (surfAfter > camera.position.y + 18) {
          // Avoid snapping vertically up sheer walls; allow creeping onto low hills
          tempMove.set(0, 0, 0);
        } else {
          controls.target.x = ntx;
          controls.target.z = ntz;
          camera.position.x = nextCamX;
          camera.position.z = nextCamZ;
          if (surfAfter > -40 && camera.position.y < surfAfter + bodyMargin) {
            const liftUp = surfAfter + bodyMargin - camera.position.y;
            camera.position.y += liftUp;
            controls.target.y += liftUp;
          }
        }
      }
      if (vert !== 0) {
        const surfCur = getSurfaceHeightAt(camera.position.x, camera.position.z, 1.2);
        const minCamY = surfCur > -40 ? Math.max(-10, surfCur + bodyMargin) : -10;
        const dy = vert * ovSpeed * dt;
        const nextCamY = THREE.MathUtils.clamp(camera.position.y + dy, minCamY, 1100);
        const appliedDy = nextCamY - camera.position.y;
        camera.position.y = nextCamY;
        controls.target.y += appliedDy;
      }
      controls.update();
      if (animTime - lastMoveSyncTime > 0.16) {
        lastMoveSyncTime = animTime;
        window.dispatchEvent(new Event('solar:state-flush'));
      }
    } else if (activeGlide) {
      activeGlide.elapsed += Math.min(dt, 0.08);
      const step = Math.min(dt, 0.08);
      obstacleTmpVec.copy(camera.position);
      const yawWas = Math.atan2(controls.target.x - camera.position.x, controls.target.z - camera.position.z);
      const done = activeGlide.sample(activeGlide.elapsed, camera.position, controls.target, step);
      if (step > 1e-4) {
        const dy = Math.atan2(controls.target.x - camera.position.x, controls.target.z - camera.position.z) - yawWas;
        activeGlide.velocity = {
          x: (camera.position.x - obstacleTmpVec.x) / step,
          y: (camera.position.y - obstacleTmpVec.y) / step,
          z: (camera.position.z - obstacleTmpVec.z) / step,
          yaw: Math.atan2(Math.sin(dy), Math.cos(dy)) / step
        };
      }
      const prevDamp = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = prevDamp;
      syncCameraVisuals();
      if (done) {
        activeGlide = null;
        window.dispatchEvent(new Event('solar:state-flush'));
      }
    }
  }

  function renderPrePass(renderer) {
    if (!active || currentLandmarkId !== 'bo-uyuni-salar' || !uyuniMirrorMesh || !uyuniMirrorMesh.visible || !renderer) return;
    if (camera.position.y <= uyuniMirrorY + 0.05) return;
    renderer.getSize(_uyuniSizeVec);
    const pr = Math.min(1.5, renderer.getPixelRatio() || 1);
    const w = Math.max(256, Math.min(1280, Math.floor(_uyuniSizeVec.x * pr * 0.65)));
    const h = Math.max(256, Math.min(1280, Math.floor(_uyuniSizeVec.y * pr * 0.65)));
    if (!uyuniMirrorRT || uyuniMirrorRT.width !== w || uyuniMirrorRT.height !== h) {
      uyuniMirrorRT?.dispose();
      uyuniMirrorRT = new THREE.WebGLRenderTarget(w, h, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        type: THREE.HalfFloatType,
        depthBuffer: true
      });
      if (uyuniMirrorMat) uyuniMirrorMat.uniforms.tMirror.value = uyuniMirrorRT.texture;
    }
    if (!uyuniMirrorCam) uyuniMirrorCam = camera.clone();
    uyuniMirrorCam.fov = camera.fov;
    uyuniMirrorCam.aspect = camera.aspect;
    uyuniMirrorCam.near = camera.near;
    uyuniMirrorCam.far = camera.far;
    uyuniMirrorCam.updateProjectionMatrix();
    uyuniMirrorCam.position.set(camera.position.x, 2 * uyuniMirrorY - camera.position.y, camera.position.z);
    uyuniMirrorCam.up.set(0, 1, 0);
    uyuniMirrorCam.lookAt(controls.target.x, 2 * uyuniMirrorY - controls.target.y, controls.target.z);
    uyuniMirrorCam.updateMatrixWorld(true);

    uyuniMirrorMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    uyuniMirrorMatrix.multiply(uyuniMirrorCam.projectionMatrix);
    uyuniMirrorMatrix.multiply(uyuniMirrorCam.matrixWorldInverse);
    if (uyuniMirrorMat) {
      uyuniMirrorMat.uniforms.uMirrorMatrix.value.copy(uyuniMirrorMatrix);
      if (scene.fog) {
        uyuniMirrorMat.uniforms.uMirrorFogCol.value.copy(scene.fog.color);
        uyuniMirrorMat.uniforms.uMirrorFogDens.value = scene.fog.density || 0.00006;
      }
    }

    uyuniClipPlanes[0].setComponents(0, 1, 0, -uyuniMirrorY + 0.02);
    uyuniMirrorMesh.visible = false;
    const prevTarget = renderer.getRenderTarget();
    const prevClip = renderer.clippingPlanes;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.clippingPlanes = uyuniClipPlanes;
    renderer.setRenderTarget(uyuniMirrorRT);
    renderer.clear();
    renderer.render(scene, uyuniMirrorCam);
    renderer.setRenderTarget(prevTarget);
    renderer.clippingPlanes = prevClip;
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    uyuniMirrorMesh.visible = true;
  }

  return {
    enter,
    exit,
    renderPrePass,
    setTimeOfDay,
    setNightBlend,
    update,
    teleportToSpot,
    glideToSpot,
    glideToOverview,
    getSurfaceHeightAt,
    sampleFlightClearance,
    sampleClearanceY,
    syncCameraVisuals,
    updateTourHighlight,
    resolveSpotPose,
    prefetchSpot,
    isSpotReady,
    getActiveSpotId: () => activeSpotId,
    setActiveSpotId: (id) => {
      activeSpotId = id || null;
    },
    getFastSpots: () => CITY_FAST_SPOTS[currentLandmarkId] || [],
    getSpotListForId: (id) => CITY_FAST_SPOTS[id] || [],
    isLoaded: () => active && glbLoadedSeq === loadSeq,
    getLoadProgress: () => glbLoadRatio,
    setDroneSpeedScale: (s) => {
      droneSpeedScale = [1, 3, 8].includes(s) ? s : 1;
    },
    getDroneSpeedScale: () => droneSpeedScale,
    isActive: () => active,
    getTimeOfDay: () => currentTimeMode,
    getNightBlend: () => nightBlend,
    enterCityWeather: (landmark) => {
      currentCityLandmark = landmark || null;
      cityWeather.enterLandmark(landmark, { root: root || scene, skyMesh });
    },
    exitCityWeather: () => {
      currentCityLandmark = null;
      cityWeather.exit();
    },
    syncCityWeather: (dt) => {
      if (!active) {
        cityWeather.setVisible(false);
        return;
      }
      cityWeather.setVisible(true);
      cityWeather.update(dt, {
        camera,
        controls,
        nightBlend,
        root: root || scene,
        skyMesh,
        isDesert: /^(giza|dubai)/i.test(currentCityLandmark?.id || '')
      });
    },
    setWeatherOverride: (mode) => cityWeather.setOverride(mode),
    getWeatherOverride: () => cityWeather.getOverride(),
    getWeatherState: (locale = 'ko') => cityWeather.getLocalizedState(locale),
    refreshLiveWeather: () => cityWeather.refreshLiveWeather(),
    getFirstPersonTargets,
    setFirstPersonMode,
    cycleFirstPersonTarget,
    resetFirstPersonLook,
    setFirstPersonWalkInput: (down) => {
      fpWalkHeld = !!down;
    },
    isFirstPerson: () => fpActive,
    getFirstPersonState: () => {
      const targets = getFirstPersonTargets();
      const target = targets.find((t) => t.id === fpTargetId) || targets[0] || null;
      return { active: fpActive, targetId: fpTargetId, target, targets };
    },
    setLandmarkLodEnabled: (flag) => (landmarkLod ? landmarkLod.setEnabled(flag) : false),
    getLandmarkLodState: () => (
      landmarkLod
        ? landmarkLod.getStatus()
        : { enabled: false, splatsAllowed: false, heroCount: 0, culledCount: 0, meshCount: 0, splatCount: 0, activeSplats: 0, activeHero: null, entries: [] }
    )
  };
}
