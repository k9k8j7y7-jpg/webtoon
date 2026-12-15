"""회원 탈퇴(214) — 지시서-탈퇴-보완2.md 커밋 ①.

결정: users 행은 지우지 않고 익명화(FK RESTRICT + 원장 보존). provider_uid는 솔트 해시로 보관해
같은 소셜로 재가입하면 새 행 + 환영 패킷 미지급(auth/router.py). 소셜 unlink API는 부르지 않음(백로그).
원장(packet_*·orders·credit_*·api_calls·generation_logs)과 문의(inquiries, 분쟁 3년)는 손대지 않는다.

트랜잭션: DB 변경(공개 내리기 → 작품 soft-delete → 리포트 파기 → 푸시·알림·구독·차단 → 익명화)은 한 번에 commit.
파일 삭제는 commit 뒤(그 전에 지우면 commit 실패 시 계정은 살아 있는데 파일만 사라짐). 실패는 로그만.
"""

import hashlib
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import HTTPException
from sqlalchemy import or_, text
from sqlalchemy.orm import Session

from app.config import get_settings
from app.users.models import User

logger = logging.getLogger(__name__)

WITHDRAW_REASONS = ("not_using", "expensive", "missing_feature", "other_service", "other")

MSG_PROTECTED = "운영 계정은 탈퇴할 수 없어요"
MSG_BUSY = "작업이 끝난 뒤 다시 시도해 주세요"
MSG_UNAVAILABLE = "잠시 후 다시 시도해 주세요"
MSG_ALREADY = "이미 탈퇴한 계정이에요"

MARKETING_BUSY_MINUTES = 10  # deploy.sh 가드와 같은 기준


def protected_user_ids() -> set[int]:
    raw = get_settings().PROTECTED_USER_IDS or ""
    return {int(x) for x in raw.replace(" ", "").split(",") if x.isdigit()}


def provider_uid_hash(provider: str, provider_uid: str) -> str | None:
    """sha256(provider:provider_uid:WITHDRAW_SALT). 솔트가 없으면 None."""
    salt = get_settings().WITHDRAW_SALT or ""
    if not salt:
        return None
    return hashlib.sha256(f"{provider}:{provider_uid}:{salt}".encode("utf-8")).hexdigest()


def is_rejoin(db: Session, provider: str, provider_uid: str) -> bool:
    """같은 소셜 계정의 탈퇴 행이 있는지(가입 훅용). 솔트가 없으면 탈퇴 자체가 불가했으므로 False."""
    h = provider_uid_hash(provider, provider_uid)
    if not h:
        return False
    return db.query(User.id).filter(User.provider_uid_hash == h, User.deleted_at.isnot(None)).first() is not None


# ── 판정 ────────────────────────────────────────────────────

def _is_protected(db: Session, user: User) -> bool:
    if user.id in protected_user_ids() or bool(user.is_admin):
        return True
    from app.projects.models import Project, SYSTEM_PROJECT_IDS
    return db.query(Project.id).filter(
        Project.user_id == user.id, Project.id.in_(list(SYSTEM_PROJECT_IDS))
    ).first() is not None


def _has_active_job(db: Session, user_id: int) -> bool:
    """인메모리 job(소유자 기준, /internal/active-jobs와 같은 busy 규칙) + 마케팅 리포트 queued/running(10분 내)."""
    from app import jobs as jobs_mod
    now = datetime.now(timezone.utc)
    for j in list(jobs_mod._jobs.values()):
        if j.owner_id != user_id or j.status not in jobs_mod.ACTIVE_STATUSES:
            continue
        try:
            upd = (now - datetime.fromisoformat(j.updated_at or j.created_at)).total_seconds()
            age = (now - datetime.fromisoformat(j.created_at)).total_seconds()
        except (TypeError, ValueError):
            return True
        if upd <= 600 or age <= 1800:
            return True
    n = db.execute(
        text("SELECT COUNT(*) FROM marketing_reports WHERE user_id = :uid AND status IN ('queued','running') "
             "AND updated_at > NOW() - INTERVAL :m MINUTE"),
        {"uid": user_id, "m": MARKETING_BUSY_MINUTES},
    ).scalar()
    return bool(n)


def _packets(db: Session, user_id: int) -> dict:
    bal = db.execute(text("SELECT balance FROM packet_balances WHERE user_id = :uid"), {"uid": user_id}).scalar()
    purchased = db.execute(
        text("SELECT COALESCE(SUM(delta), 0) FROM packet_transactions WHERE user_id = :uid AND reason = 'purchase'"),
        {"uid": user_id},
    ).scalar()
    bal = int(bal or 0)
    purchased = int(purchased or 0)
    # 무료·유료 어느 쪽을 먼저 썼는지 원장에 없음 → 남은 유료분은 상한(min)으로 보수적 표시
    return {"balance": bal, "has_paid": purchased > 0 and bal > 0, "paid_max": min(bal, purchased)}


def withdraw_preview(db: Session, user: User) -> dict:
    from app.marketing.models import MarketingReport
    from app.projects.models import Episode, Project

    live_eps = (
        db.query(Episode)
        .join(Project, Project.id == Episode.project_id)
        .filter(Project.user_id == user.id, Project.deleted_at.is_(None), Episode.deleted_at.is_(None))
    )
    works = live_eps.count()
    public_works = live_eps.filter(Episode.is_public == True).count()  # noqa: E712
    reports = db.query(MarketingReport.id).filter(
        MarketingReport.user_id == user.id, MarketingReport.deleted_at.is_(None)
    ).count()
    protected = _is_protected(db, user)
    busy = _has_active_job(db, user.id)
    blocked = MSG_PROTECTED if protected else (MSG_BUSY if busy else None)
    return {
        "works": works,
        "public_works": public_works,
        "reports": reports,
        "packets": _packets(db, user.id),
        "active_job": busy,
        "protected": protected,
        "can_withdraw": blocked is None,
        "blocked_reason": blocked,
        "reasons": list(WITHDRAW_REASONS),
    }


# ── 작품 글 비우기(215 결정 4) ──────────────────────────────

PURGED_TITLE = "(삭제됨)"
HASH_KEEP_DAYS = 365  # 탈퇴 해시 보관 기간(방침 3) — 지나면 nightly에서 NULL


def purge_user_works(db: Session, user_id: int) -> int:
    """탈퇴 사용자의 작품 글(브리프·대본·카피·설명·프롬프트)을 비운다. 행·원장·비용·파일 경로 열은 유지.
    episodes.gate_status는 purpose(통계용)와 purged_at만 남김 — purged_at이 없으면 nightly가 다시 비움.
    commit은 호출 측. 반환: 비운 에피소드 수."""
    from app.characters.models import Character, CharacterOutfit
    from app.locations.models import Location
    from app.products.models import Product
    from app.projects.models import Episode, Project, ProjectMemory, Series
    from app.storyboard.models import Cut

    project_ids = [r[0] for r in db.query(Project.id).filter(Project.user_id == user_id).all()]
    if not project_ids:
        return 0
    stamp = datetime.utcnow().isoformat(timespec="seconds")
    episodes = db.query(Episode).filter(Episode.project_id.in_(project_ids)).all()
    ep_ids = [e.id for e in episodes]
    n = 0
    for e in episodes:
        gs = e.gate_status if isinstance(e.gate_status, dict) else {}
        if gs.get("purged_at") and set(gs.keys()) <= {"purpose", "purged_at"}:
            continue
        e.gate_status = {"purpose": gs.get("purpose"), "purged_at": stamp}
        e.title = None
        e.logline = None
        e.synopsis = None
        e.script = None
        n += 1

    db.query(Project).filter(Project.id.in_(project_ids)).update(
        {Project.title: PURGED_TITLE, Project.series_defaults: None}, synchronize_session=False)
    db.query(Series).filter(Series.project_id.in_(project_ids)).update(
        {Series.title: PURGED_TITLE, Series.bible: None, Series.outline: None}, synchronize_session=False)
    for pm in db.query(ProjectMemory).filter(ProjectMemory.project_id.in_(project_ids)).all():
        pm.rules = {}

    char_q = db.query(Character).filter(or_(Character.user_id == user_id, Character.project_id.in_(project_ids),
                                            *( [Character.episode_id.in_(ep_ids)] if ep_ids else [] )))
    char_ids = [c.id for c in char_q.with_entities(Character.id).all()]
    if char_ids:
        db.query(Character).filter(Character.id.in_(char_ids)).update({
            Character.name: None, Character.gender: None, Character.age_group: None,
            Character.hair_style: None, Character.hair_color: None, Character.body_type: None,
            Character.mood: None, Character.detail_notes: None, Character.style: None,
            Character.appearance_en: None, Character.reference_photos: None, Character.description: None,
        }, synchronize_session=False)
        db.query(CharacterOutfit).filter(CharacterOutfit.character_id.in_(char_ids)).update(
            {CharacterOutfit.label: None, CharacterOutfit.description: None}, synchronize_session=False)
    if ep_ids:
        db.query(Location).filter(Location.episode_id.in_(ep_ids)).update({
            Location.name: None, Location.description: None, Location.mood_notes: None,
            Location.location_spec_en: None, Location.reference_photo_url: None, Location.converted_photo_url: None,
        }, synchronize_session=False)
        db.query(Product).filter(Product.episode_id.in_(ep_ids)).update({
            Product.name: PURGED_TITLE, Product.name_ko: None, Product.features: None, Product.description: None,
            Product.label_text: None, Product.shape: None, Product.size_hint: None,
        }, synchronize_session=False)
        for c in db.query(Cut).filter(Cut.episode_id.in_(ep_ids)).all():
            c.spec = {}
    return n


def nightly_withdraw_cleanup(db: Session) -> dict:
    """(215) 봇 단계: ① 해시 보관 1년 지난 탈퇴 행 provider_uid_hash NULL ② 작품 글 비우기 누락분 보정.
    commit은 여기서. 반환 {"hash_cleared": n, "purged_users": n, "purged_eps": n}."""
    from app.projects.models import Episode, Project
    cutoff = datetime.utcnow() - timedelta(days=HASH_KEEP_DAYS)
    hash_cleared = db.query(User).filter(
        User.deleted_at.isnot(None), User.deleted_at < cutoff, User.provider_uid_hash.isnot(None)
    ).update({User.provider_uid_hash: None}, synchronize_session=False)

    purged_users = purged_eps = 0
    withdrawn = [r[0] for r in db.query(User.id).filter(User.deleted_at.isnot(None)).all()]
    for uid in withdrawn:
        pending = db.query(Episode.id).join(Project, Project.id == Episode.project_id).filter(
            Project.user_id == uid,
            text("JSON_VALUE(episodes.gate_status, '$.purged_at') IS NULL"),
        ).first()
        if pending:
            purged_eps += purge_user_works(db, uid)
            purged_users += 1
    db.commit()
    return {"hash_cleared": int(hash_cleared or 0), "purged_users": purged_users, "purged_eps": purged_eps}


# ── 탈퇴 ────────────────────────────────────────────────────

def withdraw_user(db: Session, user_id: int, reason: str | None) -> dict:
    from app.comments.models import UserBlock
    from app.marketing.models import MarketingReport
    from app.marketing.service import purge_report
    from app.projects.models import Episode, Project
    from app.characters.models import Character
    from app.push.models import PushSubscription
    from app.social.models import AuthorSubscription, Notification

    user = db.query(User).filter(User.id == user_id).with_for_update().first()
    if user is None:
        raise HTTPException(status_code=404, detail="회원을 찾을 수 없어요")
    if user.deleted_at is not None:
        raise HTTPException(status_code=400, detail=MSG_ALREADY)

    # 1. 거부 조건
    if _is_protected(db, user):
        raise HTTPException(status_code=400, detail=MSG_PROTECTED)
    if _has_active_job(db, user.id):
        raise HTTPException(status_code=400, detail=MSG_BUSY)
    uid_hash = provider_uid_hash(user.provider, user.provider_uid)
    if not uid_hash:
        logger.error("withdraw refused: WITHDRAW_SALT not set (user=%s)", user.id)
        raise HTTPException(status_code=503, detail=MSG_UNAVAILABLE)
    reason = reason if reason in WITHDRAW_REASONS else None

    now = datetime.utcnow()
    projects = db.query(Project).filter(Project.user_id == user.id).all()
    project_ids = [p.id for p in projects]
    episodes = db.query(Episode).filter(Episode.project_id.in_(project_ids)).all() if project_ids else []
    char_filter = [Character.user_id == user.id]
    if project_ids:
        char_filter.append(Character.project_id.in_(project_ids))
    if episodes:
        char_filter.append(Character.episode_id.in_([ep.id for ep in episodes]))
    char_ids = [c.id for c in db.query(Character.id).filter(or_(*char_filter)).all()]

    # 2. 공개 내리기 + 3. 작품 soft-delete (characters·locations·products는 project/episode 따라감)
    for ep in episodes:
        ep.is_public = False
        ep.showcase = False
        ep.featured = False
        ep.is_example = False
        ep.brief_public = False
        ep.share_token = None
        if ep.deleted_at is None:
            ep.deleted_at = now
    for p in projects:
        p.visibility = "private"
        if p.deleted_at is None:
            p.deleted_at = now

    # 5. 마케팅 리포트 파기(이미 파기된 행은 건너뜀)
    reports = db.query(MarketingReport).filter(MarketingReport.user_id == user.id).all()
    purged = 0
    for rep in reports:
        if isinstance(rep.input_json, dict) and set(rep.input_json.keys()) == {"purged_at"}:
            continue
        purge_report(rep)
        purged += 1

    # 6. 푸시 구독·본인 알림·구독(양방향)·차단(양방향)
    db.query(PushSubscription).filter(PushSubscription.user_id == user.id).delete(synchronize_session=False)
    db.query(Notification).filter(Notification.user_id == user.id).delete(synchronize_session=False)
    db.query(AuthorSubscription).filter(
        or_(AuthorSubscription.follower_id == user.id, AuthorSubscription.author_id == user.id)
    ).delete(synchronize_session=False)
    db.query(UserBlock).filter(
        or_(UserBlock.author_id == user.id, UserBlock.blocked_user_id == user.id)
    ).delete(synchronize_session=False)

    # 7. 댓글은 그대로(표시는 social/service.author_payload에서 "탈퇴한 사용자")

    # 8. 익명화 — 해시 먼저, 그다음 provider_uid 교체
    provider = user.provider
    user.provider_uid_hash = uid_hash
    user.provider_uid = f"deleted:{user.id}"
    user.nickname = None
    user.email = None
    user.display_name = None
    user.avatar_path = None
    user.bio = None
    user.deleted_at = now
    user.withdraw_reason = reason
    # (215) 작품 글도 즉시 비움 — 같은 트랜잭션. 누락분은 nightly_withdraw_cleanup이 보정
    db.flush()
    purged_eps = purge_user_works(db, user.id)
    db.commit()

    # 4. 파일 삭제(commit 뒤) — 저장소 허용 접두사 안만. inquiries 첨부는 유지
    from app.storage import LOCAL_STORAGE_DIR, delete_tree
    targets = [f"episodes/{ep.id}" for ep in episodes]
    targets += [f"characters/{cid}" for cid in char_ids]
    targets += [f"marketing/{user.id}", f"avatars/{user.id}"]
    og_dir = Path(LOCAL_STORAGE_DIR) / "og_cache"
    if og_dir.is_dir():
        for ep in episodes:
            targets += [f"og_cache/{f.name}" for f in og_dir.glob(f"ep{ep.id}_*")]
    files = 0
    for t in targets:
        try:
            files += delete_tree(t)
        except Exception:
            logger.warning("withdraw file delete failed user=%s path=%s", user.id, t, exc_info=True)

    # 9. 로그(닉네임·이메일 금지)
    logger.info("withdraw ok user=%s provider=%s reason=%s files=%d reports=%d eps=%d purged_eps=%d",
                user.id, provider, reason, files, purged, len(episodes), purged_eps)
    return {"ok": True}
