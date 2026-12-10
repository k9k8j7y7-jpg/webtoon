"""제품 정보 웹 보완 (Gemini 검색 그라운딩, 0패킷).

브리프 [웹에서 보완](story/router.enrich_product)과 마케팅 리포트 입력 보강이 함께 쓴다.
"""

import logging

logger = logging.getLogger(__name__)

ENRICH_FAIL_MESSAGE = "지금은 보완하지 못했어요 — 입력한 내용으로 진행해요"


def enrich_product_info(name: str, info: str) -> dict:
    """{features, ingredients, usage, sources[]} — 실패 시 빈 값 + error."""
    try:
        from google.genai import types
        from app.adapters.gemini import get_client, AI_TOKENS_SHORT, parse_ai_json

        client = get_client()
        prompt = (
            f"제품명: {name}\n"
            f"사용자 입력: {info}\n\n"
            f"위 제품에 대해 검색해서 아래 항목을 각 2~3줄로 요약해줘. JSON으로 반환:\n"
            '{"features": "핵심 특징 2~3줄", "ingredients": "주요 성분 2~3줄", '
            '"usage": "활용법·사용 팁 2~3줄", "sources": ["출처 URL 2~3개"]}\n'
            "검색 결과가 없으면 사용자 입력 정보만으로 요약해줘. ONLY JSON."
        )

        resp = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=[prompt],
            config=types.GenerateContentConfig(
                temperature=0.3,
                max_output_tokens=AI_TOKENS_SHORT,
                tools=[types.Tool(google_search=types.GoogleSearch())],
            ),
        )
        result = parse_ai_json(resp.text)
        logger.info("enrich-product: name=%s → keys=%s", name, list(result.keys()))
        return result

    except Exception as e:
        logger.warning("enrich-product failed: %s", e)
        return {
            "features": "",
            "ingredients": "",
            "usage": "",
            "sources": [],
            "error": ENRICH_FAIL_MESSAGE,
        }
