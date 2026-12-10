"""광고 기획안 생성 — 브리프(목적·전달 내용·분위기) → 기획안(카피 3·장면 3·추천 스타일).

0패킷. gemini-2.5-flash 텍스트. 단일 진입점 generate_ad_brief().
"""

import logging
from app.adapters.gemini import generate_text, parse_ai_json, AI_TOKENS_MEDIUM
from app.styles.models import STYLE_PRESETS

logger = logging.getLogger(__name__)

# ── 광고 목적 6종 ──
AD_PURPOSES = {
    "product_ad":    "상품 광고 — 제품 판매·인지도",
    "brand_promo":   "브랜드 홍보 — 브랜드 이미지·인지도",
    "sns_content":   "SNS 콘텐츠 — 팔로워 참여·공유",
    "event_promo":   "이벤트 홍보 — 할인·시즌·오프닝",
    "info_delivery": "정보 전달 — 사용법·후기·비교",
    "meme_parody":   "밈·패러디 — 유머·트렌드·바이럴",
}

# ── 분위기 6종 ──
AD_MOODS = {
    "premium":    "프리미엄 — 고급스럽고 깔끔한",
    "webtoon":    "웹툰·캐릭터 — 친근하고 캐릭터 중심",
    "humor":      "유머·병맛 — 웃기고 파격적인",
    "emotional":  "감성·무드 — 따뜻하고 분위기 있는",
    "photo_real": "실사 광고 — 실제 사진 같은",
    "ai_pick":    "AI 추천 — 전달 내용에 맞게 자동",
}

# ── 카피 다시 쓰기 방향 ──
COPY_DIRECTION_PROMPTS = {
    "shorter":   "더 짧고 임팩트 있게 줄여라. 5자 이내가 이상적.",
    "impact":    "강렬하고 시선을 끄는 카피로. 감탄사·반전·과장 활용.",
    "emotional": "감성적이고 공감되는 카피로. 따뜻하거나 서정적 톤.",
    "humor":     "유머러스하고 위트 있는 카피로. 밈·말장난·예상 뒤집기.",
    "trust":     "신뢰감 있는 카피로. 숫자·전문성·보증 느낌.",
}

# (160) 분위기 → 스타일 기본값 (프론트 Gate3 MOOD_STYLE_MAP과 같은 값)
MOOD_STYLE_FALLBACK = {
    "premium": "emotional_romance", "webtoon": "korean_webtoon", "humor": "korean_webtoon",
    "emotional": "emotional_romance", "photo_real": "semi_realistic", "realistic": "semi_realistic",
    "ai_pick": "korean_webtoon",
}

SYSTEM_INSTRUCTION = """너는 SNS 광고 크리에이티브 디렉터야.
광고 브리프를 받아서 웹툰/일러스트 광고 기획안을 만든다.

반드시 아래 JSON 형식으로만 응답해. 다른 텍스트 없이.

{
  "key_message": "핵심 메시지 한 줄 (20자 이내)",
  "target_summary": "타깃 요약 한 줄 (브리프에 타깃이 있으면 그 표현과 기호 ~ · - / & 를 그대로 유지)",
  "copy_candidates": [
    {"head": "헤드카피 (12자 이내)", "sub": "서브카피 (25자 이내)"},
    {"head": "...", "sub": "..."},
    {"head": "...", "sub": "..."}
  ],
  "scene_ideas": [
    {"scene": "장면 아이디어 한 줄", "shot": "full"},
    {"scene": "...", "shot": "bust"},
    {"scene": "...", "shot": "close_up"}
  ],
  "recommended_style": "korean_webtoon",
  "visual_points": [
    {"feature": "제품 특징 한 줄", "device": "zoom_inset", "labels": ["한글8자이내"], "mechanism": "물리적 작용 한 줄 영문", "elements": ["그릴 요소1", "그릴 요소2", "그릴 요소3"]},
    {"feature": "...", "device": "icon_badges", "labels": ["라벨1", "라벨2", "라벨3"], "mechanism": "...", "elements": ["...", "...", "..."]},
    {"feature": "...", "device": "before_after", "labels": ["사용 전", "사용 후"], "mechanism": "...", "elements": ["..."]},
    {"feature": "...", "device": "steps", "labels": ["① 도포", "② 마사지", "③ 헹굼"], "mechanism": "...", "elements": ["..."]},
    {"feature": "...", "device": "size_compare", "labels": ["1000g 대용량"], "compare": "300g", "mechanism": "...", "elements": ["..."]},
    {"feature": "...", "device": "process", "labels": ["① 침투", "② 작용", "③ 결과"], "mechanism": "...", "elements": ["..."]}
  ]
}

규칙:
- copy_candidates는 반드시 3개. head는 12자 이내 한국어.
- scene_ideas는 반드시 3개. shot은 long|full|bust|close_up 중 택1.
- recommended_style: 아래 목록의 키 중 하나만 (목록 밖 키 금지)
  __STYLE_KEYS__
  - 분위기가 실사 광고면 semi_realistic, 유머·병맛이면 sd_gag 허용, 그 외는 전달 내용에 맞게.
- 제품 정보가 있으면 장면에 제품이 자연스럽게 등장하게.
- 노골적 광고 문구 금지 ("지금 구매!", "최고!" 등).
- visual_points: 제품 특징·활용법·차별점에서 최대 5개 추출. 장치 중복 허용.
  - device 6종: zoom_inset(확대 단면), icon_badges(아이콘 배지 3), before_after(전·후 반반), steps(단계 미니 패널 3~4), size_compare(크기 비교), process(작용 과정 3~4패널)
  - labels: 한글, 8자 이내, 장치당 1~4개. before_after는 ["사용 전", "사용 후"] 고정. steps·process는 3~4개(①②③④ 포함). icon_badges는 3개.
  - **중요**: 제품 특징에 ①②③④, 1.2.3.4., Step 1~4 등 단계가 명시되어 있으면 device=steps 또는 process로 하되 그 순서·개수(최대 4)·문구를 labels에 그대로 사용. 요약·병합 금지.
  - compare: size_compare일 때만, 비교 대상 (예 "300g"). 나머지는 생략.
  - feature: 이 장치로 보여줄 제품 특징 한 줄 설명.
  - mechanism: 이 특징의 물리적 작용 원리 한 줄 (영문, 예 "green tea catechins dissolve sebum buildup on the scalp"). 그림의 세부 묘사에 쓰인다.
  - elements: 이 장치에서 그릴 시각 요소 3~5개 (한글, 예 ["녹차잎", "두피 단면", "기포"]). 일러스트레이터가 무엇을 그려야 하는지 구체적으로.
"""

SYSTEM_INSTRUCTION = SYSTEM_INSTRUCTION.replace("__STYLE_KEYS__", " | ".join(STYLE_PRESETS))

REWRITE_COPY_INSTRUCTION = """기존 카피를 아래 방향으로 다시 써라.
기존 head와 sub를 참고하되, 방향에 맞게 완전히 새로 작성.
JSON으로만 응답: {"head": "새 헤드카피", "sub": "새 서브카피"}
"""


# (191) 타깃 원문의 기호 — AI 요약이 하나라도 빠뜨리면 원문을 그대로 쓴다
TARGET_KEEP_CHARS = "~·-/&"


def keep_target_wording(target_audience: str, summary: str) -> str:
    """AI target_summary가 원문 타깃의 기호(~·-/&)나 숫자를 빠뜨렸으면 원문으로 대체."""
    src = (target_audience or "").strip()
    if not src:
        return summary or ""
    out = summary or ""
    for ch in TARGET_KEEP_CHARS:
        if src.count(ch) > out.count(ch):
            return src
    if not out.strip():
        return src
    return out


async def generate_ad_brief(
    ad_purpose: str,
    key_message: str,
    mood: str,
    target_audience: str = "",
    cta: str = "",
    product_name: str = "",
    product_features: str = "",
    reference_analysis: str = "",
    extras: dict | None = None,
) -> dict:
    """광고 브리프 → 기획안 (카피 3·장면 3·추천 스타일). 0패킷."""
    purpose_label = AD_PURPOSES.get(ad_purpose, ad_purpose)
    mood_label = AD_MOODS.get(mood, mood)

    prompt_parts = [
        f"광고 목적: {purpose_label}",
        f"전달 내용: {key_message}",
        f"분위기: {mood_label}",
    ]
    if target_audience:
        prompt_parts.append(f"타깃: {target_audience}")
    if cta:
        prompt_parts.append(f"CTA 문구: {cta}")
    if product_name:
        prompt_parts.append(f"제품명: {product_name}")
    if product_features:
        prompt_parts.append(f"제품 특징: {product_features}")
    if reference_analysis:
        prompt_parts.append(f"참고 광고 분석: {reference_analysis}")
    if extras:
        if extras.get("ref_structure"):
            rs = extras["ref_structure"]
            lines = ["참고 구조 (참고 광고에서 추출한 구조를 참고하되 문구는 새로 쓴다):"]
            if rs.get("message"):
                lines.append(f"  장면 묘사: {rs['message']}")
            if rs.get("copy_candidates"):
                cands = [f"'{c.get('head','')} / {c.get('sub','')}'" for c in rs["copy_candidates"] if c.get("head")]
                if cands:
                    lines.append(f"  카피 구조 참고: {', '.join(cands)}")
            if rs.get("copy_design"):
                cd = rs["copy_design"]
                lines.append(f"  카피 디자인: 글씨체 {cd.get('font','auto')}, 위치 {cd.get('position','auto')}")
            if rs.get("aspect"):
                lines.append(f"  비율: {rs['aspect']}")
            prompt_parts.append("\n".join(lines))
        if extras.get("brand_colors"):
            prompt_parts.append(f"브랜드 색: {extras['brand_colors']}")
        if extras.get("avoid"):
            prompt_parts.append(f"넣지 말 것: {extras['avoid']}")

    prompt = "\n".join(prompt_parts)
    prompt += "\n\n위 브리프로 웹툰/일러스트 광고 기획안을 JSON으로 만들어줘."

    raw = await generate_text(
        prompt=prompt,
        system_instruction=SYSTEM_INSTRUCTION,
        temperature=0.85,
        max_output_tokens=AI_TOKENS_MEDIUM,
    )
    result = parse_ai_json(raw)
    # (160) 목록 밖 스타일 키 → 분위기 기본값 (Gate3 저장 400·영문 노출 방지)
    if result.get("recommended_style") not in STYLE_PRESETS:
        logger.warning("ad_brief: unknown style %r → mood fallback", result.get("recommended_style"))
        result["recommended_style"] = MOOD_STYLE_FALLBACK.get(mood, "korean_webtoon")
    logger.info("ad_brief generated: purpose=%s mood=%s copies=%d scenes=%d style=%s",
                ad_purpose, mood, len(result.get("copy_candidates", [])),
                len(result.get("scene_ideas", [])), result.get("recommended_style"))
    return result


async def rewrite_copy(
    existing_head: str,
    existing_sub: str,
    direction: str,
    key_message: str = "",
) -> dict:
    """카피 다시 쓰기. direction은 COPY_DIRECTION_PROMPTS 키 또는 직접 입력."""
    direction_text = COPY_DIRECTION_PROMPTS.get(direction, direction)

    prompt = (
        f"기존 헤드카피: {existing_head}\n"
        f"기존 서브카피: {existing_sub}\n"
    )
    if key_message:
        prompt += f"핵심 메시지: {key_message}\n"
    prompt += f"\n방향: {direction_text}"

    raw = await generate_text(
        prompt=prompt,
        system_instruction=REWRITE_COPY_INSTRUCTION,
        temperature=0.8,
        max_output_tokens=1024,
    )
    return parse_ai_json(raw)
