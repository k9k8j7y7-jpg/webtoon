// 광고 브리프 칩 라벨 — AdBriefForm(입력)·ViewerPage(작품 페이지 카드) 공용 단일 소스
export const AD_PURPOSES = [
  { key: 'product_ad', label: '상품 광고', desc: '제품 판매·인지도' },
  { key: 'brand_promo', label: '브랜드 홍보', desc: '브랜드 이미지' },
  { key: 'sns_content', label: 'SNS 콘텐츠', desc: '팔로워 참여·공유' },
  { key: 'event_promo', label: '이벤트 홍보', desc: '할인·시즌·오프닝' },
  { key: 'info_delivery', label: '정보 전달', desc: '사용법·후기·비교' },
  { key: 'meme_parody', label: '밈·패러디', desc: '유머·트렌드·바이럴' },
];

export const AD_MOODS = [
  { key: 'premium', label: '프리미엄', desc: '고급스럽고 깔끔한' },
  { key: 'webtoon', label: '웹툰·캐릭터', desc: '친근하고 캐릭터 중심' },
  { key: 'humor', label: '유머·병맛', desc: '웃기고 파격적인' },
  { key: 'emotional', label: '감성·무드', desc: '따뜻하고 분위기 있는' },
  { key: 'photo_real', label: '실사 광고', desc: '실제 사진 같은' },
  { key: 'ai_pick', label: 'AI 추천', desc: '자동으로 골라요' },
];

export const COPY_FONTS = [
  { key: 'handwritten', label: '손글씨' },
  { key: 'bold_gothic', label: '굵은 고딕' },
  { key: 'clean_gothic', label: '깔끔한 고딕' },
];

export const COPY_POSITIONS = [
  { key: 'auto', label: '자동' },
  { key: 'top', label: '상단' },
  { key: 'bottom', label: '하단' },
];

export const DEVICE_KR = {
  zoom_inset: '확대 단면', icon_badges: '아이콘 배지', before_after: '전·후',
  steps: '단계', size_compare: '크기 비교', process: '작용 과정',
};

// 그림 스타일 프리셋 한글 매핑 — Gate3Assets·DetailPrepare·AdBriefForm 공용
export const STYLE_LABEL_KO = {
  korean_webtoon: '한국 웹툰체', romance: '순정/로맨스체', sd_gag: 'SD/개그체',
  kakao_webtoon: '카카오웹툰풍', action_shonen: '소년만화', semi_realistic: '반실사',
  anime: '애니메이션풍', watercolor: '수채화', pixel_art: '픽셀아트',
  fantasy_rpg: '판타지 RPG', cyberpunk: '네온 사이버펑크', storybook: '그림책풍',
  emotional_romance: '감성로맨스', marvel: '마블풍', western_fantasy: '서양판타지',
  bw_manga: '흑백 만화',
  // (160) 예전 기획안에 남은 추천 키 — 스타일 목록엔 없지만 표시는 한글로
  watercolor_fairy: '수채 동화풍', noir_shadow: '누아르', retro_90s: '90년대 레트로', sd_chibi: 'SD 캐릭터',
  pop_art: '팝아트', flat_vector: '플랫 일러스트', classic_fairytale: '클래식 동화풍', dreamy_pastel: '몽환 파스텔',
  urban_sketch: '어반 스케치', vintage_poster: '빈티지 포스터',
};
export const styleKo = (key) => STYLE_LABEL_KO[key] || key?.replace(/_/g, ' ') || '';

// 키 → 한글 라벨. 모르는 키는 null(내부 키 노출 금지)
export function labelOf(list, key) {
  if (!key) return null;
  return list.find(x => x.key === key)?.label || null;
}
