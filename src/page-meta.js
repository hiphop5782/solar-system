// 🏷️ 보고 있는 화면(우주·도시·바닷속)에 맞춰 브라우저 탭 제목과 공유 미리보기 정보를 바꿈 (클로드)
// 카카오톡·페이스북 같은 링크 미리보기는 페이지 스크립트를 안 돌리므로, '링크 복사'는 화면별 미리보기 전용 주소(s/*.html)를 줌.
// 그 주소는 미리보기 태그만 담고 곧바로 본 페이지(같은 주소 뒷부분)로 넘겨 줌.
export const PAGE_META = {
  space: {
    title: '신기한 우주 여행 — 3D 태양계',
    desc: '태양과 행성, 일식·혜성·탐사선까지 3D로 탐험하는 우리 태양계 여행'
  },
  city: {
    title: '신기한 도시 여행 — 3D 도시와 랜드마크',
    desc: '한국·세계 3D 도시를 드론으로 날아다니며 랜드마크를 하나씩 구경하는 도시 여행'
  },
  ocean: {
    title: '신기한 바다 여행 — 3D 바닷속',
    desc: '산호초·다시마 숲·남극 바다까지, 바다 친구들을 만나는 3D 다이빙 여행'
  }
};

let current = '';

function setMeta(attr, key, value) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', value);
}

// mode: 'space' | 'city' | 'ocean', place: 지금 보는 곳 이름(있으면 제목 앞에 붙임)
export function setPageMode(mode, place = '') {
  const m = PAGE_META[mode] || PAGE_META.space;
  const title = place ? `${place} · ${m.title}` : m.title;
  const key = `${mode}|${title}`;
  if (key === current) return;
  current = key;
  document.title = title;
  setMeta('property', 'og:title', title);
  setMeta('property', 'og:description', m.desc);
  setMeta('property', 'og:image', `${location.origin}/og/${mode}.jpg`);
}

// 복사용 공유 주소: 화면별 미리보기 페이지로 (주소 뒷부분 ?… 은 그대로)
export function toPreviewShareUrl(url, mode) {
  try {
    const u = new URL(url, location.href);
    const base = new URL('./', location.href); // 사이트 뿌리 (index.html 이 있는 곳)
    return `${base.href}s/${PAGE_META[mode] ? mode : 'space'}.html${u.search}${u.hash}`;
  } catch {
    return url;
  }
}
