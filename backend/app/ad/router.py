"""참고 광고 분석 API — POST /ad/ref-brief.

Claude Sonnet 비전으로 참고 광고 캡처 1장을 분석,
브리프 칸에 프리필할 JSON을 반환한다. 무료, 하루 5회/사용자.
"""

import json as _json
import logging
from datetime import date, timezone, timedelta

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import get_db
from app.adapters.safety import SafetyBlockedError
from app.auth.deps import get_current_user
from app.users.models import User
from app.projects.models import Episode
from app.costs.recorder import set_api_purpose, set_api_user, set_api_episode

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/ad", tags=["ad"])

DAILY_LIMIT = 5              # 참고 광고 읽기(ref_brief)
REVIEW_TOON_DAILY_LIMIT = 3  # (216) 손님 후기 인스타툰 — 전체 공개에 맞춰 5→3
_KST = timezone(timedelta(hours=9))
_MAX_IMAGE_BYTES = 8 * 1024 * 1024  # 8 MB
_ALLOWED_MIMES = {"image/jpeg", "image/png", "image/webp"}


def _today_kst() -> date:
    from datetime import datetime
    return datetime.now(_KST).date()


def _remaining_today(db: Session, user_id: int, purpose: str = "ref_brief") -> int:
    """오늘(KST) 남은 무료 횟수 (purpose별 api_calls ok 건수 기준)."""
    row = db.execute(
        text(
            "SELECT COUNT(*) FROM api_calls "
            "WHERE user_id = :uid "
            "  AND purpose = :purpose "
            "  AND status = 'ok' "
            "  AND created_at >= :start "
            "  AND created_at < :end"
        ),
        {
            "uid": user_id,
            "purpose": purpose,
            "start": f"{_today_kst()} 00:00:00",
            "end": f"{_today_kst() + timedelta(days=1)} 00:00:00",
        },
    ).scalar()
    limit = REVIEW_TOON_DAILY_LIMIT if purpose == REVIEW_TOON_PURPOSE else DAILY_LIMIT
    return max(0, limit - (row or 0))


def _get_episode(db: Session, episode_id: int, user_id: int) -> Episode:
    from app.projects.access import load_episode_for_user  # (178) 공통 가드
    return load_episode_for_user(db, episode_id, user_id)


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
    except SafetyBlockedError:
        raise  # (224) 안전 차단은 전용 안내 그대로
    except Exception as e:
        logger.error("ref_brief failed for ep %d: %s", episode_id, e)
        raise HTTPException(
            status_code=422,
            detail="참고 광고를 읽지 못했어요. 다른 캡처로 해 보세요",
        )

    # (161) 응답 원문 로그 — 부연 잘림 등 사후 조사용 (2000자 절단)
    try:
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


# ── 손님 후기로 시작하기 (지시서-마케팅리포트 3) ──

REVIEW_TOON_PURPOSE = "review_toon"
REVIEW_TOON_LIMIT_MSG = f"오늘은 {REVIEW_TOON_DAILY_LIMIT}번까지 만들 수 있어요. 내일 다시 해 보세요"


async def generate_review_toon(user_id: int, *, review_text: str = "", image: tuple[bytes, str] | None = None,
                               product_name: str = "") -> tuple[dict, str]:
    """후기 1개(텍스트 또는 캡처) → 정리된 4컷 dict와 저장용 후기 원문(마스킹).

    구조 불량·훅/헤드 15자 초과면 1회 재시도(재시도는 purpose=review_toon_retry — 일 3회 횟수에 안 셈).
    길이 초과는 두 번째에 수용. 호출 측에서 일 3회 가드를 먼저 확인할 것. 실패 시 예외.
    """
    from app.adapters.anthropic_vision import call_claude_json
    from app.marketing.service import mask_personal
    from app.prompts import review_toon as rt

    masked = mask_personal(" ".join((review_text or "").split()))[: rt.MAX_REVIEW_CHARS]
    user_prompt = rt.build_user_prompt(masked, product_name.strip()[:100], from_image=image is not None)
    last = None
    for attempt in range(2):
        raw = await call_claude_json(
            rt.SYSTEM_PROMPT, user_prompt,
            purpose=REVIEW_TOON_PURPOSE if attempt == 0 else REVIEW_TOON_PURPOSE + "_retry", user_id=user_id,
            images=[image] if image else None, max_tokens=1500, timeout=60,
        )
        problem = rt.validate_shape(raw)
        if problem is None:
            t = rt.normalize(raw)
            long_ = rt.length_problem(t)
            if long_ and attempt == 0:
                logger.warning("review_toon attempt 1 too long: %s → retry", long_)
                last = t
                continue
            src = masked or mask_personal(t.get("review_text") or "")
            if image is not None and not src:
                raise ValueError("캡처에서 후기를 읽지 못했어요")
            return t, src
        logger.warning("review_toon attempt %d bad shape: %s", attempt + 1, problem)
        if isinstance(last, dict):  # 첫 결과(길이만 초과)가 있으면 그걸 씀
            src = masked or mask_personal(last.get("review_text") or "")
            if src:
                return last, src
        last = ValueError(f"review_toon shape: {problem}")
    raise last if isinstance(last, Exception) else ValueError("review_toon failed")


def _require_marketing(user: User):
    from app.marketing.flags import require_marketing
    require_marketing(user)


@router.get("/review-toon/remaining")
def review_toon_remaining(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _require_marketing(current_user)
    return {"remaining_today": _remaining_today(db, current_user.id, REVIEW_TOON_PURPOSE)}


@router.post("/review-toon")
async def review_toon(
    review_text: str = Form(""),
    review_image: UploadFile | None = File(None),
    episode_id: int | None = Form(None),
    product_name: str = Form(""),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """손님 후기 1개 → 인스타툰 4컷 프리필. 무료, 하루 3회(216).

    episode_id가 있으면 그 작품(인스타툰) idea_brief에 origin=review·review_toon·scene_outline·고정 note 저장.
    """
    _require_marketing(current_user)
    if _remaining_today(db, current_user.id, REVIEW_TOON_PURPOSE) <= 0:
        raise HTTPException(status_code=429, detail=REVIEW_TOON_LIMIT_MSG)

    has_image = review_image is not None and bool(review_image.filename or "")
    review_text = (review_text or "").strip()
    if not has_image and len(review_text) < 10:
        raise HTTPException(status_code=400, detail="후기를 한 문장 이상 붙여 넣어 주세요")

    episode = None
    if episode_id is not None:
        episode = _get_episode(db, episode_id, current_user.id)
        if (episode.gate_status or {}).get("purpose") != "instatoon_ad":
            raise HTTPException(status_code=400, detail="인스타툰에서만 쓸 수 있어요")

    image = None
    if has_image:
        raw = await review_image.read()
        if len(raw) > _MAX_IMAGE_BYTES:
            raise HTTPException(status_code=400, detail="이미지는 8MB 이하만 가능해요")
        from app.image_util import validate_and_process
        try:
            processed, mime = validate_and_process(raw, original_content_type=review_image.content_type or "",
                                                   original_filename=review_image.filename or "")
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))
        if mime not in _ALLOWED_MIMES:
            raise HTTPException(status_code=400, detail="jpg, png, webp만 지원해요")
        image = (processed, mime)

    set_api_user(current_user.id)
    if episode_id is not None:
        set_api_episode(episode_id)
    try:
        t, src = await generate_review_toon(current_user.id, review_text=review_text, image=image,
                                            product_name=product_name)
    except SafetyBlockedError:
        raise  # (224) 안전 차단은 전용 안내 그대로
    except Exception as e:
        logger.error("review_toon failed user=%d: %s", current_user.id, e)
        raise HTTPException(status_code=422, detail="후기를 웹툰으로 바꾸지 못했어요. 다시 해 보세요")

    try:
        logger.info("review_toon raw user=%d: %s", current_user.id, _json.dumps(t, ensure_ascii=False)[:2000])
    except Exception:
        pass

    from app.prompts import review_toon as rt
    prefill = rt.build_prefill(t, src, source="image" if image else "text")
    if episode is not None:
        db.refresh(episode)
        gs = _json.loads(_json.dumps(episode.gate_status or {}))
        ib = dict(gs.get("idea_brief") or {})
        ib["origin"] = "review"
        ib["scene_outline"] = prefill["scene_outline"]
        ib["review_toon"] = prefill["review_toon"]
        cp = dict(ib.get("copy") or {}) if isinstance(ib.get("copy"), dict) else {}
        cp["extra_lines"] = rt.merge_note_line(cp.get("extra_lines"))
        ib["copy"] = cp
        gs["idea_brief"] = ib
        gs.setdefault("target_cuts", 4)
        episode.gate_status = gs
        db.commit()

    db.commit()  # REPEATABLE READ 스냅샷 끊기 — 방금 기록된 api_calls까지 세도록
    return {
        **t,
        "review_text": src,
        "prefill": {k: prefill[k] for k in ("ad_purpose", "key_message", "mood")},
        "ref_structure": prefill["review_toon"]["ref_structure"],
        "saved": episode is not None,
        "remaining_today": _remaining_today(db, current_user.id, REVIEW_TOON_PURPOSE),
    }
