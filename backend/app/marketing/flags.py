"""내 마케팅 기능 플래그 — 판정 단일 진입점 (지시서-마케팅리포트 커밋 4).

허용 = 설정 `FEATURE_MARKETING_USERS` — "all"이면 로그인 회원 전체(216 공개 범위 C, 코드 기본값),
쉼표 구분 user id면 관리자(is_admin) + 그 회원만. 운영 .env에 키를 두면 그 값이 우선(좁힐 때 도도 nano).
쓰는 곳: /me features.marketing, /marketing/* 전부, /ad/review-toon*.
미허용 = 404(기능 존재 자체를 숨김).
"""

from fastapi import HTTPException

from app.config import get_settings

DEFAULT_MARKETING_USERS = "all"


def _raw() -> str:
    raw = getattr(get_settings(), "FEATURE_MARKETING_USERS", DEFAULT_MARKETING_USERS)
    return str(raw if raw is not None else DEFAULT_MARKETING_USERS).strip()


def marketing_open_to_all() -> bool:
    return _raw().lower() == "all"


def marketing_user_ids() -> set[int]:
    raw = getattr(get_settings(), "FEATURE_MARKETING_USERS", DEFAULT_MARKETING_USERS)
    ids: set[int] = set()
    for x in str(raw if raw is not None else DEFAULT_MARKETING_USERS).split(","):
        x = x.strip()
        if x.isdigit():
            ids.add(int(x))
    return ids


def marketing_allowed(user) -> bool:
    if user is None:
        return False
    if getattr(user, "is_admin", False) or marketing_open_to_all():
        return True
    try:
        return int(user.id) in marketing_user_ids()
    except (TypeError, ValueError):
        return False


def require_marketing(user) -> None:
    if not marketing_allowed(user):
        raise HTTPException(status_code=404, detail="Not Found")
