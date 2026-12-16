"""Anthropic Claude 비전 어댑터 — 참고 광고 분석 전용.

REF_BRIEF_MODEL env(기본 claude-sonnet-4-6).
analyze_reference_ad(image_bytes, mime) → dict (브리프 JSON).
"""

import base64
import json
import logging
import time

from app.adapters.safety import SafetyBlockedError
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

            if response.stop_reason == "refusal":  # (224) Anthropic 기본 필터 거절
                raise SafetyBlockedError("anthropic", "refusal")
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


def _call_claude_json_sync(system_prompt, content, *, model, max_tokens, timeout,
                           purpose, kind, user_id):
    """동기 1회 호출 → (parsed|None, raw_text, usage). 원가 기록 포함."""
    client = _get_client()
    t0 = time.time()
    try:
        response = client.messages.create(
            model=model,
            max_tokens=max_tokens,
            system=system_prompt,
            messages=[{"role": "user", "content": content}],
            timeout=timeout,
        )
    except Exception as e:
        try:
            from app.costs.recorder import record_api_call
            record_api_call(provider="anthropic", model=model, kind=kind, purpose=purpose,
                            user_id=user_id, duration_ms=int((time.time() - t0) * 1000),
                            status="error", error_code=type(e).__name__)
        except Exception:
            pass
        raise
    duration_ms = int((time.time() - t0) * 1000)
    try:
        from app.costs.recorder import record_api_call
        record_api_call(
            provider="anthropic", model=model, kind=kind, purpose=purpose, user_id=user_id,
            units={"tokens_in": response.usage.input_tokens,
                   "tokens_out": response.usage.output_tokens},
            duration_ms=duration_ms,
        )
    except Exception:
        pass
    if response.stop_reason == "refusal":  # (224) Anthropic 기본 필터 거절
        raise SafetyBlockedError("anthropic", "refusal")
    raw_text = response.content[0].text.strip() if response.content else ""
    return _parse_json(raw_text), raw_text, response


async def call_claude_json(
    system_prompt: str,
    user_text: str,
    *,
    purpose: str,
    user_id: int | None = None,
    images: list[tuple[bytes, str]] | None = None,
    max_tokens: int = 4096,
    timeout: float = 120.0,
) -> dict:
    """범용 Claude JSON 호출(텍스트·이미지). 스레드에서 실행(이벤트 루프 안 막음).

    파싱 실패·API 오류 시 1회 재시도. 반환 dict에 `_meta`(토큰·stop_reason) 포함.
    """
    import asyncio
    content = []
    for img_bytes, mime in images or []:
        content.append({"type": "image", "source": {
            "type": "base64", "media_type": mime,
            "data": base64.standard_b64encode(img_bytes).decode("ascii")}})
    content.append({"type": "text", "text": user_text})
    kind = "vision" if images else "text"

    last_error = None
    for attempt in range(1, 3):
        try:
            parsed, raw, resp = await asyncio.to_thread(
                _call_claude_json_sync, system_prompt, content,
                model=_REF_BRIEF_MODEL, max_tokens=max_tokens, timeout=timeout,
                purpose=purpose, kind=kind, user_id=user_id)
        except Exception as e:
            last_error = e
            logger.warning("claude %s attempt %d failed: %s", purpose, attempt, e)
            continue
        if isinstance(parsed, dict):
            parsed["_meta"] = {"tokens_in": resp.usage.input_tokens,
                               "tokens_out": resp.usage.output_tokens,
                               "stop_reason": resp.stop_reason}
            return parsed
        last_error = ValueError(f"JSON parse failed (stop={resp.stop_reason}): {raw[:200]}")
        logger.warning("claude %s attempt %d: %s", purpose, attempt, last_error)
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
