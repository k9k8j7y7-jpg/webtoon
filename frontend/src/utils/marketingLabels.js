// 내 마케팅 — 화면 말 (분석 용어 금지: 퍼널·페르소나·share 등은 내부 데이터)
export const KIND_OPTIONS = [
  { key: 'product', label: '제품' },
  { key: 'store', label: '가게' },
  { key: 'service', label: '서비스' },
  { key: 'event', label: '행사' },
];
export const KIND_LABEL = Object.fromEntries(KIND_OPTIONS.map(k => [k.key, k.label]));

export const CHANNEL_CHIPS = ['인스타', '당근', '플레이스', '카톡', '스마트스토어', '쿠팡'];

export const STAGE_LABEL = {
  awareness: '처음 보는 사람 눈길 끌기',
  interest: '관심 있는 사람 설득하기',
  consideration: '관심 있는 사람 설득하기',
  purchase: '살까 말까 하는 사람 결심시키기',
};

export const TRACK_LABEL = {
  onecut: '한 컷',
  instatoon: '인스타툰',
  series: '연재툰',
  detail: '상세페이지',
};

export const PRICE_TIERS = ['저가', '중가', '프리미엄'];

// "★5| 후기" 한 줄 한 후기 → [{star, text}]
export function parseReviewLines(raw) {
  return (raw || '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .map(l => {
      const m = /^★\s*([1-5])\s*\|\s*/.exec(l);
      return m ? { star: Number(m[1]), text: l.slice(m[0].length) } : { star: null, text: l };
    })
    .filter(r => r.text);
}
