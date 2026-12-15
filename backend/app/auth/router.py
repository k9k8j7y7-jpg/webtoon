import hmac
import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.auth.jwt import create_access_token
from app.auth.oauth import EXCHANGE_HANDLERS
from app.users.models import User
from app.packets.service import grant_packets
from app.social.service import notify, normalize_nickname, validate_nickname

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["auth"])


def _nickname_taken(db: Session, nick: str) -> bool:
    return db.query(User.id).filter(User.nickname == nick).first() is not None


def default_nickname(db: Session, candidate: str | None, user_id: int) -> str:
    """(186) 가입 시 기본 작가명.

    소셜 표시 이름/별명이 규칙(2~20자 한글·영문·숫자·_)에 맞으면 그대로(중복이면 뒤에 숫자),
    없거나 규칙 밖이거나 마스킹(*) 값이면 '새작가{id}'. 마스킹 아이디(sin0****)는 절대 쓰지 않는다.
    """
    nick = normalize_nickname(candidate or "")
    if nick and "*" not in nick and validate_nickname(nick) is None:
        if not _nickname_taken(db, nick):
            return nick
        for i in range(2, 100):
            suffix = str(i)
            cand = nick[: 20 - len(suffix)] + suffix
            if not _nickname_taken(db, cand):
                return cand
    fallback = f"새작가{user_id}"
    if not _nickname_taken(db, fallback):
        return fallback
    return f"새작가{user_id}_{uuid.uuid4().hex[:4]}"


class OAuthCallbackRequest(BaseModel):
    code: str
    # 네이버 CSRF 방지(188): state = 인가 응답 URL 값, expected_state = 로그인 화면이 저장한 난수
    state: str | None = None
    expected_state: str | None = None
    # (217) 로그인 화면 "만 14세 이상 + 약관·방침 동의" 체크 — 가입 로그에 기록(검증 차단은 아님)
    consent: bool = False


class AuthResponse(BaseModel):
    access_token: str
    user: dict


@router.post("/{provider}/callback")
async def oauth_callback(
    provider: str,
    body: OAuthCallbackRequest,
    db: Session = Depends(get_db),
):
    if provider not in EXCHANGE_HANDLERS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported provider: {provider}",
        )

    if provider == "naver":
        if (
            not body.state
            or not body.expected_state
            or len(body.state) < 16
            or not hmac.compare_digest(body.state, body.expected_state)
        ):
            logger.warning("naver state mismatch (present=%s/%s)", bool(body.state), bool(body.expected_state))
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="로그인 요청이 만료됐거나 올바르지 않습니다. 다시 로그인해주세요.",
            )

    handler = EXCHANGE_HANDLERS[provider]
    try:
        oauth_info = await handler(body.code, body.state) if provider == "naver" else await handler(body.code)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"OAuth exchange failed: {str(e)}",
        )

    user, welcome = find_or_create_user(db, oauth_info, consent=body.consent)
    access_token = create_access_token(user.id)

    return {
        "access_token": access_token,
        "user": {
            "id": user.id,
            "display_name": user.display_name,
            "email": user.email,
            "provider": user.provider,
        },
        "welcome_packets": welcome,
    }


WELCOME_PACKETS = 3


def find_or_create_user(db: Session, oauth_info, consent: bool = False) -> tuple[User, int]:
    """소셜 계정으로 회원 찾기/만들기. 반환 (user, 지급한 환영 패킷 수).
    탈퇴 행은 provider_uid가 'deleted:{id}'라 여기서 안 잡힘 → 새 행.
    (214) 같은 소셜의 탈퇴 행(provider_uid_hash 일치)이 있으면 재가입 — 환영 패킷 0."""
    user = (
        db.query(User)
        .filter(User.provider == oauth_info.provider, User.provider_uid == oauth_info.provider_uid)
        .first()
    )
    if user is not None:
        # Update profile on login
        if oauth_info.email:
            user.email = oauth_info.email
        if oauth_info.display_name:
            user.display_name = oauth_info.display_name
        db.commit()
        db.refresh(user)
        return user, 0

    rejoin = False
    try:
        from app.users.withdraw import is_rejoin
        rejoin = is_rejoin(db, oauth_info.provider, oauth_info.provider_uid)
    except Exception:
        logger.exception("재가입 판정 실패: provider=%s", oauth_info.provider)

    user = User(
        provider=oauth_info.provider,
        provider_uid=oauth_info.provider_uid,
        email=oauth_info.email,
        display_name=oauth_info.display_name,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    # (186) 기본 작가명 — 실패해도 가입은 계속(nickname NULL이면 프론트가 "새 작가" 표시)
    try:
        user.nickname = default_nickname(db, oauth_info.nickname, user.id)
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("기본 작가명 설정 실패: user_id=%s", user.id)

    if rejoin:
        logger.info("signup ok user=%s provider=%s welcome=+0 rejoin=1 consent=%d", user.id, user.provider, int(consent))
        return user, 0

    # 환영 패킷 3개 지급 + 알림
    try:
        grant_packets(user.id, WELCOME_PACKETS, db, reason="welcome")
        notify(
            db, user.id,
            type="welcome",
            title="환영 패킷 3개를 드렸어요",
            body="한 컷 광고를 하나 만들어 보세요",
            link="/my",
        )
        db.commit()
        logger.info("signup ok user=%s provider=%s welcome=+3 consent=%d", user.id, user.provider, int(consent))
    except Exception:
        logger.exception("환영 패킷 지급 실패: user_id=%s", user.id)
        return user, 0
    return user, WELCOME_PACKETS
