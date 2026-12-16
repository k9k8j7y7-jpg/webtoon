"""(224) AI 안전 필터 — Gemini 안전 설정, 차단 응답 판정, 사용자 안내 문구.

- Gemini: with_safety(client)를 거친 클라이언트는 모든 generate_content에 SAFETY_SETTINGS가 붙고,
  안전 사유로 막힌 응답은 SafetyBlockedError로 바뀐다(어댑터 밖에서 get_client()로 부르는 곳 포함).
- OpenAI·Anthropic: 각 사 기본 필터 그대로. 차단 여부만 is_openai_block / stop_reason=refusal로 구분한다.
"""

from fastapi import HTTPException
from google.genai import types

SAFETY_BLOCKED_DETAIL = (
    "안전 정책에 걸려 생성이 막혔어요. 내용을 바꿔 다시 시도해 주세요 · 패킷은 빠지지 않았어요"
)
GENERIC_FAIL_DETAIL = "만들지 못했어요. 잠시 후 다시 시도해 주세요"
SAFETY_ERROR_CODE = "safety_blocked"

SAFETY_SETTINGS = [
    types.SafetySetting(category=c, threshold=types.HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE)
    for c in (
        types.HarmCategory.HARM_CATEGORY_HARASSMENT,
        types.HarmCategory.HARM_CATEGORY_HATE_SPEECH,
        types.HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
        types.HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
    )
]

# 요청 자체가 막힌 사유 / 결과물이 막힌 사유 — 그 밖(OTHER·NO_IMAGE·MAX_TOKENS 등)은 일반 실패로 둔다
_PROMPT_BLOCKS = {"SAFETY", "BLOCKLIST", "PROHIBITED_CONTENT", "IMAGE_SAFETY", "MODEL_ARMOR", "JAILBREAK"}
_FINISH_BLOCKS = {"SAFETY", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "IMAGE_SAFETY", "IMAGE_PROHIBITED_CONTENT"}
_OPENAI_BLOCK_CODES = {"moderation_blocked", "content_policy_violation"}


class SafetyBlockedError(HTTPException):
    """안전 정책 차단. HTTPException이라 동기 API에서는 그대로 400 + 전용 안내가 된다."""

    def __init__(self, provider: str, reason: str, retryable: bool = True):
        super().__init__(status_code=400, detail=SAFETY_BLOCKED_DETAIL)
        self.provider = provider
        self.reason = reason
        self.retryable = retryable  # False = 요청 자체가 막힘(같은 내용으로 다시 보내지 않는다)

    def __str__(self) -> str:  # 로그용 — 사용자 문구는 detail
        return f"safety_blocked provider={self.provider} reason={self.reason}"


def _name(value) -> str:
    return str(getattr(value, "name", None) or value or "").upper()


def raise_if_gemini_blocked(response) -> None:
    reason = _name(getattr(getattr(response, "prompt_feedback", None), "block_reason", None))
    if reason in _PROMPT_BLOCKS:
        raise SafetyBlockedError("gemini", f"prompt:{reason}", retryable=False)
    for cand in getattr(response, "candidates", None) or []:
        finish = _name(getattr(cand, "finish_reason", None))
        if finish in _FINISH_BLOCKS:
            raise SafetyBlockedError("gemini", f"finish:{finish}")


def is_openai_block(exc: Exception) -> bool:
    return getattr(exc, "code", None) in _OPENAI_BLOCK_CODES


def with_safety(client):
    """Gemini 클라이언트의 generate_content에 안전 설정과 차단 판정을 건다."""
    original = client.models.generate_content

    def generate_content(*, model, contents, config=None):
        if config is None:
            config = types.GenerateContentConfig()
        elif isinstance(config, dict):
            config = types.GenerateContentConfig(**config)
        if not config.safety_settings:
            config = config.model_copy(update={"safety_settings": SAFETY_SETTINGS})
        response = original(model=model, contents=contents, config=config)
        raise_if_gemini_blocked(response)
        return response

    client.models.generate_content = generate_content
    return client


def user_facing_error(exc: Exception) -> str:
    """작업(job) 실패를 화면에 보여 줄 문장으로. 외부 API·DB 오류 원문은 내보내지 않는다(원문은 서버 로그)."""
    if isinstance(exc, HTTPException):
        detail = exc.detail
        if isinstance(detail, dict):
            detail = detail.get("message")
        return detail if isinstance(detail, str) and detail else GENERIC_FAIL_DETAIL
    # 우리 코드가 한글 문장으로 직접 올린 안내(ValueError·RuntimeError)만 그대로 — 원문이 섞인 'JSON parse failed: …' 등은 제외
    msg = str(exc).strip()
    if type(exc) in (ValueError, RuntimeError) and "가" <= msg[:1] <= "힣":
        return msg[:200]
    return GENERIC_FAIL_DETAIL


def error_code(exc: Exception) -> str | None:
    return SAFETY_ERROR_CODE if isinstance(exc, SafetyBlockedError) else None
