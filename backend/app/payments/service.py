"""결제 주문 공통 로직."""

import logging

from sqlalchemy import text
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

# (199) 대기(pending) 주문 유효 시간. 지나면 cancelled(ENUM에 expired 없음 — 스키마 변경 없이 재사용)
PENDING_ORDER_TTL_MINUTES = 30


def expire_pending_orders(db: Session, minutes: int = PENDING_ORDER_TTL_MINUTES) -> int:
    """created_at이 minutes분보다 오래된 pending 주문을 cancelled로. commit은 호출부. 바뀐 행 수 반환.

    시간 비교는 DB NOW() 기준(created_at DEFAULT와 같은 시계).
    """
    result = db.execute(
        text(
            "UPDATE orders SET status = 'cancelled' "
            "WHERE status = 'pending' AND created_at < NOW() - INTERVAL :m MINUTE"
        ),
        {"m": int(minutes)},
    )
    n = result.rowcount or 0
    if n:
        logger.info("pending orders expired: count=%d ttl_min=%d", n, minutes)
    return n


def is_order_stale(db: Session, order_pk: int, minutes: int = PENDING_ORDER_TTL_MINUTES) -> bool:
    row = db.execute(
        text("SELECT created_at < NOW() - INTERVAL :m MINUTE FROM orders WHERE id = :id"),
        {"m": int(minutes), "id": order_pk},
    ).fetchone()
    return bool(row and row[0])
