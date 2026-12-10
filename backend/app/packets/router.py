"""패킷 엔드포인트 — 잔량 + 사용 내역."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import text

from app.database import get_db
from app.auth.deps import get_current_user
from app.users.models import User

router = APIRouter(tags=["packets"])


@router.get("/me/packets")
def get_my_packets(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """패킷 잔량 조회."""
    row = db.execute(
        text("SELECT balance FROM packet_balances WHERE user_id = :uid"),
        {"uid": current_user.id},
    ).fetchone()
    return {"balance": row[0] if row else 0}


@router.get("/me/packets/history")
def get_my_packet_history(
    limit: int = Query(default=50, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """패킷 사용 내역 (최신순)."""
    rows = db.execute(
        text(
            "SELECT pt.id, pt.delta, pt.reason, pt.ref_log_id, pt.balance_after, pt.created_at, gl.source, mr.id "
            "FROM packet_transactions pt "
            "LEFT JOIN generation_logs gl ON gl.id = pt.ref_log_id "
            "LEFT JOIN marketing_reports mr ON mr.packet_tx_id = pt.id "
            "WHERE pt.user_id = :uid "
            "ORDER BY pt.created_at DESC "
            "LIMIT :lim OFFSET :off"
        ),
        {"uid": current_user.id, "lim": limit, "off": offset},
    ).fetchall()

    # 총 건수
    total_row = db.execute(
        text("SELECT COUNT(*) FROM packet_transactions WHERE user_id = :uid"),
        {"uid": current_user.id},
    ).fetchone()

    # 잔량
    bal_row = db.execute(
        text("SELECT balance FROM packet_balances WHERE user_id = :uid"),
        {"uid": current_user.id},
    ).fetchone()

    reason_labels = {
        "purchase": "결제 충전",
        "generation": "이미지 생성",
        "refund": "생성 실패 환불",
        "admin_grant": "관리자 지급",
        "welcome": "가입 환영",
    }

    return {
        "balance": bal_row[0] if bal_row else 0,
        "total": total_row[0],
        "transactions": [
            {
                "id": r[0],
                "delta": r[1],
                "reason": r[2],
                # (166) 원장 reason은 enum이라 부분 수정은 생성 로그 source로 구분
                # (step44) 마케팅 리포트는 생성 로그 없이 marketing_reports.packet_tx_id로 연결
                "reason_label": ("부분 수정" if (r[2] == "generation" and r[6] == "inpaint")
                                 else "마케팅 리포트" if (r[2] == "generation" and r[7] is not None)
                                 else reason_labels.get(r[2], r[2])),
                "ref_log_id": r[3],
                "balance_after": r[4],
                "created_at": r[5].isoformat() if r[5] else None,
            }
            for r in rows
        ],
    }
