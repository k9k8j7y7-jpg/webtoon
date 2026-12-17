"""모션 실패 안내 — 안전 정책 차단 / 일반 실패 구분, 응답에서 원문 제거.

영상 API(Interactions)는 차단 응답 형식이 문서에 없어 오류 코드·문구로 판정한다.
못 알아본 실패는 일반 안내로 둔다(원문은 서버 로그에만).
"""

import re

from app.adapters.safety import SAFETY_ERROR_CODE, SafetyBlockedError

# 모션은 패킷을 먼저 빼고 실패 시 돌려주므로 공통 문구("빠지지 않았어요") 대신 따로 둔다
MOTION_BLOCKED_DETAIL = "안전 정책에 걸려 영상을 만들지 못했어요. 다른 컷으로 시도해 주세요 · 패킷은 돌려드렸어요"
MOTION_FAILED_DETAIL = "영상을 만들지 못했어요. 잠시 후 다시 시도해 주세요 · 패킷은 돌려드렸어요"

_BLOCK_RE = re.compile(
    r"safety|prohibited|blocklist|jailbreak|responsible ai|content[ _-]?(policy|filter)"
    r"|(usage|content) policies|violat\w*[^.]{0,60}polic|moderation",
    re.IGNORECASE,
)
# 인증·권한·한도·서버 장애는 문구에 blocked·policy가 섞여도 안전 차단이 아니다
_NOT_BLOCK_STATUS = {401, 403, 404, 408, 429}


def block_reason(status_code: int, text: str) -> str | None:
    """영상 API 오류가 안전 정책 차단이면 걸린 낱말을, 아니면 None."""
    if status_code in _NOT_BLOCK_STATUS or status_code >= 500:
        return None
    m = _BLOCK_RE.search(text or "")
    return m.group(0).lower() if m else None


def failure_detail(exc: Exception) -> str:
    return MOTION_BLOCKED_DETAIL if isinstance(exc, SafetyBlockedError) else MOTION_FAILED_DETAIL


def public_motion(motion: dict | None) -> dict | None:
    """작가 화면용 spec.motion — 검사 메모(원문)를 빼고, 옛 오류 원문은 일반 안내로 바꾼다."""
    if not motion:
        return motion
    out = {**motion, "candidates": [
        {**c, "checks": {k: v for k, v in (c.get("checks") or {}).items() if k != "note"}}
        for c in motion.get("candidates") or []
    ]}
    if out.get("error") and out["error"] != MOTION_BLOCKED_DETAIL:
        out["error"] = MOTION_FAILED_DETAIL
    return out


def viewer_motion(motion: dict | None) -> dict | None:
    """공개 뷰어용 — 고른 영상 하나만."""
    sel = (motion or {}).get("selected")
    chosen = [{"id": c["id"], "path": c.get("path")} for c in (motion or {}).get("candidates") or [] if c["id"] == sel]
    return {"status": motion.get("status"), "selected": sel, "candidates": chosen} if sel and chosen else None


__all__ = ["SAFETY_ERROR_CODE", "block_reason", "failure_detail", "public_motion", "viewer_motion"]
