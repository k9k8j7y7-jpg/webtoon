"""참고 광고 분석 API — POST /ad/ref-brief.

Claude Sonnet 비전으로 참고 광고 캡처 1장을 분석,
브리프 칸에 프리필할 JSON을 반환한다. 무료, 하루 5회/사용자.
"""

import json as _json
import logging
from datetime import date, timezone, timedelta

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import get_db
from app.auth.deps import get_current_user
from app.users.models import User
from app.projects.models import Project, Episode
from app.costs.recorder import set_api_purpose, set_api_user, set_api_episode

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/ad", tags=["ad"])

DAILY_LIMIT = 5
_KST = timezone(timedelta(hours=9))
_MAX_IMAGE_BYTES = 8 * 1024 * 1024  # 8 MB
_ALLOWED_MIMES = {"image/jpeg", "image/png", "image/webp"}


def _today_kst() -> date:
    from datetime import datetime
    return datetime.now(_KST).date()


def _remaining_today(db: Session, user_id: int) -> int:
    """오늘(KST) 남은 ref_brief 횟수."""
    row = db.execute(
        text(
            "SELECT COUNT(*) FROM api_calls "
            "WHERE user_id = :uid "
            "  AND purpose = 'ref_brief' "
            "  AND status = 'ok' "
            "  AND created_at >= :start "
            "  AND created_at < :end"
        ),
        {
            "uid": user_id,
            "start": f"{_today_kst()} 00:00:00",
            "end": f"{_today_kst() + timedelta(days=1)} 00:00:00",
        },
    ).scalar()
    return max(0, DAILY_LIMIT - (row or 0))


def _get_episode(db: Session, episode_id: int, user_id: int) -> Episode:
    episode = (
        db.query(Episode)
        .join(Project, Project.id == Episode.project_id)
        .filter(
            Episode.id == episode_id,
            Project.user_id == user_id,
            Project.deleted_at.is_(None),
            Episode.deleted_at.is_(None),
        )
        .first()
    )
    if not episode:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Episode not found")
    return episode


@router.post("/ref-brief")
async def analyze_ref_brief(
    image: UploadFile = File(...),
    track: str = Form("onecut"),
    episode_id: int = Form(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """참고 광고 캡처 → 브리프 JSON 반환. 무료, 하루 5회."""

    # ── 일 5회 제한 ──
    remaining = _remaining_today(db, current_user.id)
    if remaining <= 0:
        raise HTTPException(
            status_code=429,
            detail="오늘은 5번까지 읽을 수 있어요. 내일 다시 해 보세요",
        )

    # ── 에피소드 확인 ──
    episode = _get_episode(db, episode_id, current_user.id)

    # ── 이미지 검증 ──
    raw = await image.read()
    if len(raw) > _MAX_IMAGE_BYTES:
        raise HTTPException(status_code=400, detail="이미지는 8MB 이하만 가능해요")

    from app.image_util import validate_and_process
    try:
        processed, mime = validate_and_process(
            raw,
            original_content_type=image.content_type or "",
            original_filename=image.filename or "",
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    if mime not in _ALLOWED_MIMES:
        raise HTTPException(status_code=400, detail="jpg, png, webp만 지원해요")

    # ── 참고 광고 슬롯에 저장 (최대 2장, 초과 시 저장만 건너뜀) ──
    from app.storage import upload_image

    gate_status = _json.loads(_json.dumps(episode.gate_status or {}))
    ref_ads = gate_status.get("reference_ads", [])
    attached = False
    if len(ref_ads) < 2:
        ext = "jpg" if "jpeg" in mime else ("png" if "png" in mime else "webp")
        url = upload_image(
            image_bytes=processed,
            path_prefix=f"episodes/{episode_id}/reference_ads",
            filename=f"ref_brief_{len(ref_ads)}.{ext}",
            mime_type=mime,
        )
        ref_entry = {"url": url, "analysis": {}, "follow_layout": True, "from_ref_brief": True}
        ref_ads.append(ref_entry)
        gate_status["reference_ads"] = ref_ads
        episode.gate_status = gate_status
        db.commit()
        attached = True

    # ── Claude 분석 ──
    set_api_purpose("ref_brief")
    set_api_user(current_user.id)
    set_api_episode(episode_id)

    from app.adapters.anthropic_vision import analyze_reference_ad
    from app.prompts.ref_brief import SYSTEM_PROMPT, USER_PROMPT

    try:
        result = await analyze_reference_ad(
            processed, mime,
            system_prompt=SYSTEM_PROMPT,
            user_prompt=USER_PROMPT,
        )
    except Exception as e:
        logger.error("ref_brief failed for ep %d: %s", episode_id, e)
        raise HTTPException(
            status_code=422,
            detail="참고 광고를 읽지 못했어요. 다른 캡처로 해 보세요",
        )

    # (161) 응답 원문 로그 — 부연 잘림 등 사후 조사용 (2000자 절단)
    try:
        import json as _json
        logger.info("ref_brief raw ep=%d: %s", episode_id,
                    _json.dumps(result, ensure_ascii=False)[:2000])
    except Exception:
        pass

    # ── extra_lines 하위호환 (이전 프롬프트에 없던 필드) ──
    if "extra_lines" not in result:
        result["extra_lines"] = []
    if "brand_colors" not in result:
        result["brand_colors"] = None

    # ── 남은 횟수 재계산 (방금 성공 1회 반영) ──
    remaining_after = _remaining_today(db, current_user.id)

    return {
        **result,
        "attached": attached,
        "remaining_today": remaining_after,
    }
