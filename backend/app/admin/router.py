import logging
import uuid
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import func, text
from sqlalchemy.orm import Session

from app.database import get_db
from app.admin.deps import require_admin
from app.users.models import User
from app.projects.models import Episode, Project
from app.storyboard.models import GenerationLog
from app.packets.service import grant_packets
from app.notices.models import Notice
from app.payments.service import PENDING_ORDER_TTL_MINUTES, expire_pending_orders

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/admin", tags=["admin"])


# ── 1단계: 운영 대시보드 ─────────────────────────────────────

@router.get("/stats")
def get_admin_stats(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """운영 대시보드 통계."""
    today_start = datetime.combine(date.today(), datetime.min.time())

    total_users = db.query(func.count(User.id)).scalar()

    today_signups = db.query(func.count(User.id)).filter(
        User.created_at >= today_start
    ).scalar()

    today_generations = db.query(func.count(GenerationLog.id)).filter(
        GenerationLog.created_at >= today_start
    ).scalar()

    row = db.execute(
        text("SELECT COALESCE(SUM(amount), 0) FROM orders WHERE status = 'paid'")
    ).scalar()
    total_revenue = int(row)

    today_views = db.query(func.coalesce(func.sum(Episode.view_count), 0)).filter(
        Episode.is_public == True
    ).scalar()

    return {
        "total_users": total_users,
        "today_signups": today_signups,
        "today_generations": today_generations,
        "total_revenue": total_revenue,
        "today_gallery_views": today_views,
    }


# ── 2단계: 갤러리 노출 관리 ──────────────────────────────────

@router.get("/episodes")
def list_all_episodes(
    project_id: int | None = Query(None),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """관리자용 전체 에피소드 목록 (프로젝트 필터 가능)."""
    # owner 조회를 위해 User 조인
    eps_with_user = (
        db.query(Episode, Project, User)
        .join(Project, Episode.project_id == Project.id)
        .join(User, Project.user_id == User.id)
        .filter(Episode.deleted_at == None)
    )
    if project_id is not None:
        eps_with_user = eps_with_user.filter(Episode.project_id == project_id)
    eps_with_user = eps_with_user.order_by(Episode.id.desc()).all()

    return [
        {
            "id": ep.id,
            "title": ep.title or proj.title,
            "project_id": proj.id,
            "project_title": proj.title,
            "project_kind": proj.kind,
            "gate_status": ep.gate_status,
            "purpose": (ep.gate_status or {}).get("purpose", "story"),
            "is_ad": bool((ep.gate_status or {}).get("is_ad")),
            "featured": bool(ep.featured),
            "is_public": bool(ep.is_public),
            "showcase_category": ep.showcase_category,
            "share_token": ep.share_token,
            "view_count": ep.view_count,
            "like_count": ep.like_count,
            "is_example": bool(ep.is_example),
            "brief_public": bool(ep.brief_public),
            "admin_locked": bool(ep.admin_locked),
            "owner_is_admin": bool(user.is_admin),
            "owner_nickname": user.nickname or user.display_name or f"u{user.id}",
        }
        for ep, proj, user in eps_with_user
    ]


@router.get("/projects")
def list_projects_for_filter(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """프로젝트 필터 드롭다운용 목록."""
    projects = (
        db.query(Project)
        .filter(Project.deleted_at == None)
        .order_by(Project.id.desc())
        .all()
    )
    return [{"id": p.id, "title": p.title} for p in projects]


class TitleUpdateRequest(BaseModel):
    title: str


class FeaturedToggleRequest(BaseModel):
    featured: bool
    showcase_category: str | None = None


@router.post("/episodes/{episode_id}/title")
def update_episode_title(
    episode_id: int,
    req: TitleUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """관리자용 에피소드 제목 변경."""
    title = req.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="제목을 입력하세요")
    if len(title) > 100:
        raise HTTPException(status_code=400, detail="제목은 100자 이내로 입력하세요")

    episode = db.query(Episode).filter(
        Episode.id == episode_id, Episode.deleted_at == None
    ).first()
    if not episode:
        raise HTTPException(status_code=404, detail="Episode not found")

    episode.title = title
    db.commit()
    return {"id": episode.id, "title": episode.title}


@router.post("/episodes/{episode_id}/featured")
def toggle_featured(
    episode_id: int,
    req: FeaturedToggleRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """랜딩 추천(featured) 토글 + 카테고리 설정.
    추천은 공개가 전제 — 켜면 is_public도 켠다(published_at 비었으면 채움 → 이후 최초 공개 알림 없음).
    끌 때는 featured만 내리고 작가 공개(is_public)는 유지."""
    episode = db.query(Episode).filter(
        Episode.id == episode_id, Episode.deleted_at == None
    ).first()
    if not episode:
        raise HTTPException(status_code=404, detail="Episode not found")

    if req.featured and episode.admin_locked:  # (220) 추천이 잠금을 우회해 다시 공개하지 않게
        raise HTTPException(status_code=409, detail="관리자 비공개 작품이에요. 먼저 잠금을 해제하세요")

    valid_categories = {"short", "series", "ad"}
    if req.featured and req.showcase_category and req.showcase_category not in valid_categories:
        raise HTTPException(status_code=400, detail=f"Invalid category: {req.showcase_category}")

    episode.featured = req.featured
    episode.showcase = req.featured  # 레거시 미러 (step30 롤백 대비)

    if req.featured:
        default_cat = "ad" if (episode.gate_status or {}).get("is_ad") else "short"
        episode.showcase_category = req.showcase_category or episode.showcase_category or default_cat
        episode.is_public = True
        if not episode.published_at:
            episode.published_at = datetime.utcnow()
        if not episode.share_token:
            episode.share_token = str(uuid.uuid4())
    # 해제 시 카테고리·share_token 유지 (재노출 편의)

    db.commit()
    db.refresh(episode)

    return {
        "id": episode.id,
        "featured": bool(episode.featured),
        "is_public": bool(episode.is_public),
        "showcase_category": episode.showcase_category,
        "share_token": episode.share_token,
    }


# ── (220) 관리자 비공개 ──────────────────────────────────────

UNPUBLISH_REASONS = {"copyright": "저작권", "inappropriate": "부적절", "false_ad": "허위광고", "other": "기타"}


class AdminUnpublishRequest(BaseModel):
    reason: str


def _episode_with_owner(db: Session, episode_id: int) -> tuple[Episode, User]:
    row = (
        db.query(Episode, User)
        .join(Project, Project.id == Episode.project_id)
        .join(User, User.id == Project.user_id)
        .filter(Episode.id == episode_id, Episode.deleted_at == None, Project.deleted_at == None)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Episode not found")
    return row[0], row[1]


@router.post("/episodes/{episode_id}/unpublish")
def admin_unpublish(
    episode_id: int,
    req: AdminUnpublishRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """운영 정책 비공개: 공개·추천·갤러리에서 내리고 공유 링크 무효 + 재공개 잠금 + 작가 인앱 알림.
    운영자 작품(랜딩·예시)은 링크가 끊기면 안 되므로 대상에서 제외한다."""
    if req.reason not in UNPUBLISH_REASONS:
        raise HTTPException(status_code=400, detail="사유를 선택해 주세요")
    episode, owner = _episode_with_owner(db, episode_id)
    if owner.is_admin:
        raise HTTPException(status_code=409, detail="운영자 작품은 작품 화면에서 비공개로 바꿔 주세요")
    if episode.admin_locked:
        raise HTTPException(status_code=409, detail="이미 비공개 처리된 작품이에요")
    if not episode.is_public:
        raise HTTPException(status_code=409, detail="공개된 작품이 아니에요")

    from app.comments.models import EpisodeReport
    from app.social.service import notify

    label = UNPUBLISH_REASONS[req.reason]
    episode.is_public = False
    episode.featured = False
    episode.showcase = False  # 레거시 미러
    episode.is_example = False
    episode.share_token = None
    episode.admin_locked = True
    reports = db.query(EpisodeReport).filter(
        EpisodeReport.episode_id == episode.id, EpisodeReport.status == "open"
    ).update({EpisodeReport.status: "resolved"}, synchronize_session=False)
    notify(
        db, owner.id, type="admin_unpublish",
        title=f"운영 정책에 따라 비공개 처리됐어요({label})",
        body=f"'{episode.title or '제목 없는 작품'}' · 다시 공개하려면 문의해 주세요",
        link="/inquiries/new",
    )
    db.commit()
    logger.info("admin_unpublish ep=%s by=%s reason=%s reports=%s", episode_id, admin.id, req.reason, reports)
    return {
        "id": episode_id, "is_public": False, "featured": False, "is_example": False,
        "share_token": None, "admin_locked": True, "reports_resolved": reports,
    }


@router.post("/episodes/{episode_id}/unlock")
def admin_unlock(
    episode_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """관리자 비공개 잠금 해제 — 비공개 상태는 유지, 작가가 직접 다시 공개할 수 있게 된다(새 공유 링크)."""
    episode, _owner = _episode_with_owner(db, episode_id)
    episode.admin_locked = False
    db.commit()
    logger.info("admin_unlock ep=%s by=%s", episode_id, admin.id)
    return {"id": episode_id, "admin_locked": False}


# ── 예시 작품 토글 ──────────────────────────────────────────

class ExampleToggleRequest(BaseModel):
    is_example: bool


@router.post("/episodes/{episode_id}/example")
def toggle_example(
    episode_id: int,
    req: ExampleToggleRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """관리자 예시 작품 토글. is_example만 변경 — 공개 상태·share_token은 건드리지 않음."""
    episode = db.query(Episode).filter(
        Episode.id == episode_id, Episode.deleted_at == None
    ).first()
    if not episode:
        raise HTTPException(status_code=404, detail="Episode not found")

    if req.is_example and not episode.is_public:
        raise HTTPException(
            status_code=409,
            detail="먼저 공개된 작품만 예시로 지정할 수 있어요",
        )

    episode.is_example = req.is_example
    if req.is_example:
        # 예시 ON → 브리프 강제 공개 (공개 상태·share_token·published_at 불변)
        episode.brief_public = True
    # 예시 OFF → brief_public 원래 값 유지 (작가가 직접 설정한 값 존중)

    db.commit()
    db.refresh(episode)
    return {
        "id": episode.id,
        "is_example": bool(episode.is_example),
        "brief_public": bool(episode.brief_public),
        "is_public": bool(episode.is_public),
        "share_token": episode.share_token,
    }


# ── 3단계: 패킷 운영 ────────────────────────────────────────

@router.get("/users")
def list_users(
    search: str | None = Query(None),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """회원 목록 (닉네임/이메일 검색 가능, 패킷 잔량 포함)."""
    q = db.query(User).order_by(User.id.desc())
    if search:
        like = f"%{search}%"
        q = q.filter(
            (User.display_name.like(like)) | (User.email.like(like))
        )
    users = q.all()

    # 패킷 잔량 일괄 조회
    balances = {}
    if users:
        uids = [u.id for u in users]
        rows = db.execute(
            text("SELECT user_id, balance FROM packet_balances WHERE user_id IN :uids"),
            {"uids": tuple(uids)},
        ).fetchall()
        balances = {r[0]: r[1] for r in rows}

    return [
        {
            "id": u.id,
            "display_name": u.display_name,
            "email": u.email,
            "provider": u.provider,
            "created_at": u.created_at.isoformat() if u.created_at else None,
            "balance": balances.get(u.id, 0),
            "deleted_at": u.deleted_at.isoformat() if u.deleted_at else None,  # (214) 탈퇴 표시용
        }
        for u in users
    ]


class PacketGrantRequest(BaseModel):
    user_id: int
    amount: int
    memo: str = ""


@router.post("/packets/grant")
def admin_grant_packets(
    req: PacketGrantRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """관리자 패킷 지급/차감. amount > 0 지급, < 0 차감."""
    if req.amount == 0:
        raise HTTPException(status_code=400, detail="수량은 0이 아니어야 합니다")

    target = db.query(User).filter(User.id == req.user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="회원을 찾을 수 없습니다")

    if req.amount > 0:
        new_balance = grant_packets(req.user_id, req.amount, db)
    else:
        # 차감: charge_packets는 402를 던질 수 있음 — 관리자 차감은 음수 허용
        from app.packets.service import _ensure_balance
        _ensure_balance(req.user_id, db)
        row = db.execute(
            text("SELECT balance FROM packet_balances WHERE user_id = :uid FOR UPDATE"),
            {"uid": req.user_id},
        ).fetchone()
        new_balance = row[0] + req.amount  # amount is negative
        if new_balance < 0:
            new_balance = 0
        db.execute(
            text("UPDATE packet_balances SET balance = :bal WHERE user_id = :uid"),
            {"bal": new_balance, "uid": req.user_id},
        )
        db.execute(
            text(
                "INSERT INTO packet_transactions (user_id, delta, reason, ref_log_id, balance_after) "
                "VALUES (:uid, :delta, 'admin_grant', NULL, :bal)"
            ),
            {"uid": req.user_id, "delta": req.amount, "bal": new_balance},
        )

    db.commit()
    return {
        "user_id": req.user_id,
        "delta": req.amount,
        "balance": new_balance,
    }


@router.get("/orders")
def list_orders(
    status_filter: str | None = Query(None),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """주문 목록 (상태 필터 가능)."""
    sql = (
        "SELECT o.id, o.order_id, o.user_id, u.display_name, o.product_code, "
        "o.amount, o.packet_delta, o.status, o.paid_at, o.created_at "
        "FROM orders o JOIN users u ON o.user_id = u.id "
    )
    params = {}

    if status_filter and status_filter in ("pending", "paid", "failed", "cancelled"):
        sql += "WHERE o.status = :status "
        params["status"] = status_filter

    sql += "ORDER BY o.created_at DESC LIMIT 200"

    rows = db.execute(text(sql), params).fetchall()

    # pending 건수
    pending_count = db.execute(
        text("SELECT COUNT(*) FROM orders WHERE status = 'pending'")
    ).scalar()

    return {
        "pending_count": pending_count,
        "orders": [
            {
                "id": r[0],
                "order_id": r[1],
                "user_id": r[2],
                "user_name": r[3],
                "product_code": r[4],
                "amount": r[5],
                "packet_delta": r[6],
                "status": r[7],
                "paid_at": r[8].isoformat() if r[8] else None,
                "created_at": r[9].isoformat() if r[9] else None,
            }
            for r in rows
        ],
    }


@router.post("/orders/expire-pending")
def expire_pending_orders_endpoint(
    minutes: int = Query(PENDING_ORDER_TTL_MINUTES, ge=0, le=60 * 24 * 30),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """(199) minutes분(기본 30) 지난 pending 주문을 cancelled로. 봇 야간 정리와 같은 함수.
    minutes는 검증용 인자(0이면 지금 이전 전부)."""
    n = expire_pending_orders(db, minutes)
    db.commit()
    return {"expired_count": n, "minutes": minutes}


# ── 4단계: 공지 관리 ─────────────────────────────────────────

def _notice_to_dict(n: Notice) -> dict:
    return {
        "id": n.id,
        "title": n.title,
        "body": n.body,
        "notice_type": n.notice_type,
        "is_active": bool(n.is_active),
        "starts_at": n.starts_at.isoformat() if n.starts_at else None,
        "ends_at": n.ends_at.isoformat() if n.ends_at else None,
        "created_at": n.created_at.isoformat() if n.created_at else None,
    }


@router.get("/notices")
def list_notices(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """공지 전체 목록 (최신순)."""
    notices = db.query(Notice).order_by(Notice.id.desc()).all()
    return [_notice_to_dict(n) for n in notices]


class NoticeCreateRequest(BaseModel):
    title: str
    body: str = ""
    notice_type: str = "info"
    is_active: bool = True
    starts_at: str | None = None
    ends_at: str | None = None


@router.post("/notices")
def create_notice(
    req: NoticeCreateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """공지 등록. 활성화 시 기존 활성 공지 자동 비활성."""
    valid_types = {"info", "warning", "maintenance", "update"}
    if req.notice_type not in valid_types:
        raise HTTPException(status_code=400, detail=f"Invalid type: {req.notice_type}")

    # 활성 공지 1건 원칙: 새 공지 활성화 시 기존 활성 공지 전부 비활성
    if req.is_active:
        db.query(Notice).filter(Notice.is_active == True).update(
            {Notice.is_active: False}
        )

    notice = Notice(
        title=req.title,
        body=req.body,
        notice_type=req.notice_type,
        is_active=req.is_active,
        starts_at=datetime.fromisoformat(req.starts_at) if req.starts_at else datetime.utcnow(),
        ends_at=datetime.fromisoformat(req.ends_at) if req.ends_at else None,
    )
    db.add(notice)
    db.commit()
    db.refresh(notice)
    return _notice_to_dict(notice)


class NoticeUpdateRequest(BaseModel):
    title: str | None = None
    body: str | None = None
    notice_type: str | None = None
    is_active: bool | None = None
    starts_at: str | None = None
    ends_at: str | None = None


@router.post("/notices/{notice_id}")
def update_notice(
    notice_id: int,
    req: NoticeUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """공지 수정. 활성화 시 기존 활성 공지 자동 비활성."""
    notice = db.query(Notice).filter(Notice.id == notice_id).first()
    if not notice:
        raise HTTPException(status_code=404, detail="Notice not found")

    valid_types = {"info", "warning", "maintenance", "update"}

    # 활성화 토글: 기존 활성 공지 비활성
    if req.is_active is True and not notice.is_active:
        db.query(Notice).filter(
            Notice.is_active == True, Notice.id != notice_id
        ).update({Notice.is_active: False})

    if req.title is not None:
        notice.title = req.title
    if req.body is not None:
        notice.body = req.body
    if req.notice_type is not None and req.notice_type in valid_types:
        notice.notice_type = req.notice_type
    if req.is_active is not None:
        notice.is_active = req.is_active
    if req.starts_at is not None:
        notice.starts_at = datetime.fromisoformat(req.starts_at)
    if req.ends_at is not None:
        notice.ends_at = datetime.fromisoformat(req.ends_at) if req.ends_at else None

    db.commit()
    db.refresh(notice)
    return _notice_to_dict(notice)


# ── 5단계: 상품·가격 관리 ────────────────────────────────────

@router.get("/products")
def list_admin_products(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """관리자용 상품 전체 목록 (비노출 포함)."""
    rows = db.execute(
        text("SELECT id, code, name, packets, price, is_visible, sort_order FROM packet_products ORDER BY sort_order")
    ).fetchall()
    return [
        {
            "id": r[0], "code": r[1], "name": r[2], "packets": r[3],
            "price": r[4], "is_visible": bool(r[5]), "sort_order": r[6],
        }
        for r in rows
    ]


class ProductUpdateRequest(BaseModel):
    name: str | None = None
    packets: int | None = None
    price: int | None = None
    is_visible: bool | None = None
    sort_order: int | None = None


@router.post("/products/{product_id}")
def update_product(
    product_id: int,
    req: ProductUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """상품 수정 + 변경 로그."""
    row = db.execute(
        text("SELECT id, code, name, packets, price, is_visible, sort_order FROM packet_products WHERE id = :pid"),
        {"pid": product_id},
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Product not found")

    old = {"name": row[2], "packets": row[3], "price": row[4], "is_visible": bool(row[5]), "sort_order": row[6]}
    updates = {}
    log_entries = []

    for field in ("name", "packets", "price", "is_visible", "sort_order"):
        new_val = getattr(req, field)
        if new_val is not None and new_val != old[field]:
            updates[field] = new_val
            log_entries.append((field, str(old[field]), str(new_val)))

    if not updates:
        return {"message": "변경 사항 없음"}

    set_clause = ", ".join(f"{k} = :{k}" for k in updates)
    updates["pid"] = product_id
    db.execute(text(f"UPDATE packet_products SET {set_clause} WHERE id = :pid"), updates)

    for field_name, old_val, new_val in log_entries:
        db.execute(
            text(
                "INSERT INTO product_price_logs (product_id, field_name, old_value, new_value, changed_by) "
                "VALUES (:pid, :field, :old, :new, :uid)"
            ),
            {"pid": product_id, "field": field_name, "old": old_val, "new": new_val, "uid": admin.id},
        )

    db.commit()

    updated = db.execute(
        text("SELECT id, code, name, packets, price, is_visible, sort_order FROM packet_products WHERE id = :pid"),
        {"pid": product_id},
    ).fetchone()
    return {
        "id": updated[0], "code": updated[1], "name": updated[2], "packets": updated[3],
        "price": updated[4], "is_visible": bool(updated[5]), "sort_order": updated[6],
    }
