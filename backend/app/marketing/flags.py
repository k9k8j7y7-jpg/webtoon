"""내 마케팅 기능 플래그 — 판정 단일 진입점 (지시서-마케팅리포트 커밋 4).

허용 = 관리자(is_admin) + 설정 `FEATURE_MARKETING_USERS`(쉼표 구분 user id).
코드 기본값 "1,6" = testuser1(1)·u6(6). 운영 .env에 키를 두면 그 값이 우선(도도 nano 불필요).
쓰는 곳: /me features.marketing, /marketing/* 전부, /ad/review-toon*.
미허용 = 404(기능 존재 자체를 숨김).
"""

from fastapi import HTTPException

from app.config import get_settings

DEFAULT_MARKETING_USERS = "1,6"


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
    if getattr(user, "is_admin", False):
        return True
    try:
        return int(user.id) in marketing_user_ids()
    except (TypeError, ValueError):
        return False


def require_marketing(user) -> None:
    if not marketing_allowed(user):
        raise HTTPException(status_code=404, detail="Not Found")
