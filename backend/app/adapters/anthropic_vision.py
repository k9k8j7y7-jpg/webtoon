"""Anthropic Claude 비전 어댑터 — 참고 광고 분석 전용.

REF_BRIEF_MODEL env(기본 claude-sonnet-4-6).
analyze_reference_ad(image_bytes, mime) → dict (브리프 JSON).
"""

import base64
import json
import logging
import time

from app.config import get_settings

logger = logging.getLogger(__name__)

settings = get_settings()

_ANTHROPIC_API_KEY: str = getattr(settings, "ANTHROPIC_API_KEY", "")
_REF_BRIEF_MODEL: str = getattr(settings, "REF_BRIEF_MODEL", "claude-sonnet-4-6")
_MAX_TOKENS = 1500
_TIMEOUT = 40.0

_client = None


def _get_client():
    global _client
    if _client is None:
        import anthropic
        _client = anthropic.Anthropic(api_key=_ANTHROPIC_API_KEY)
    return _client


async def analyze_reference_ad(
    image_bytes: bytes,
    mime: str,
    *,
    system_prompt: str,
    user_prompt: str,
) -> dict:
    """참고 광고 이미지 → 브리프 JSON. 파싱 실패 시 1회 재시도."""
    client = _get_client()
    b64 = base64.standard_b64encode(image_bytes).decode("ascii")

    last_error = None
    for attempt in range(1, 3):  # 최대 2회 (1회 + 1회 재시도)
        t0 = time.time()
        try:
            response = client.messages.create(
                model=_REF_BRIEF_MODEL,
                max_tokens=_MAX_TOKENS,
                system=system_prompt,
                messages=[
                    {
                        "role": "user",
                        "content": [
                            {
                                "type": "image",
                                "source": {
                                    "type": "base64",
                                    "media_type": mime,
                                    "data": b64,
                                },
                            },
                            {"type": "text", "text": user_prompt},
                        ],
                    }
                ],
            )
            duration_ms = int((time.time() - t0) * 1000)

            # Record cost
            try:
                from app.costs.recorder import record_api_call
                record_api_call(
                    provider="anthropic",
                    model=_REF_BRIEF_MODEL,
                    kind="vision",
                    purpose="ref_brief",
                    units={
                        "tokens_in": response.usage.input_tokens,
                        "tokens_out": response.usage.output_tokens,
                    },
                    duration_ms=duration_ms,
                )
            except Exception:
                pass

            raw_text = response.content[0].text.strip()
            parsed = _parse_json(raw_text)
            if parsed is not None:
                if attempt > 1:
                    logger.warning("analyze_reference_ad succeeded on retry")
                return parsed

            # JSON 파싱 실패 — 재시도
            last_error = ValueError(f"JSON parse failed: {raw_text[:200]}")
            if attempt == 1:
                logger.warning("ref_brief JSON parse failed, retrying...")
                continue
        except Exception as e:
            duration_ms = int((time.time() - t0) * 1000)
            try:
                from app.costs.recorder import record_api_call
                record_api_call(
                    provider="anthropic",
                    model=_REF_BRIEF_MODEL,
                    kind="vision",
                    purpose="ref_brief",
                    duration_ms=duration_ms,
                    status="error",
                    error_code=type(e).__name__,
                )
            except Exception:
                pass
            last_error = e
            if attempt == 1:
                logger.warning("ref_brief API call failed: %s — retrying", e)
                continue

    raise last_error


def _parse_json(text: str) -> dict | None:
    """JSON 파싱. markdown fence 제거."""
    cleaned = text.strip()
    if "```json" in cleaned:
        cleaned = cleaned.split("```json", 1)[1].split("```", 1)[0].strip()
    elif "```" in cleaned:
        cleaned = cleaned.split("```", 1)[1].split("```", 1)[0].strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        return None
