"""내 마케팅 — 마케팅 리포트 API (지시서-마케팅리포트 1-3).

POST   /marketing/reports                      입력 보강(주소·사진·웹·후기 캡처) → draft 저장, filled 반환
POST   /marketing/reports/{id}/run             분석 job (첫 리포트 0, 이후 1패킷 · 성공 시에만 차감) → 202
GET    /marketing/reports                      목록
GET    /marketing/reports/{id}                 상세
GET    /marketing/reports/{id}/status          상태(DB 기준 — 재시작에도 유지)
DELETE /marketing/reports/{id}                 soft 삭제 + 입력·결과 즉시 비움(purge_report)
POST   /marketing/reports/{id}/strategies/{i}/start  제시 → 새 작품 + 브리프 프리필
POST   /marketing/reports/{id}/review-toons/{i}/start  후기 카드 → 후기 4컷(무료·일 5회) → 새 인스타툰
"""

import json
import logging
from datetime import datetime

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.auth.deps import get_current_user
from app.database import get_db
from app.marketing.flags import marketing_allowed, require_marketing
from app.marketing.models import MarketingReport
from app.marketing import service as svc
from app.users.models import User

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/marketing", tags=["marketing"])

_KINDS = ("product", "store", "service", "event")
_CHANNEL_CHIPS = ("인스타", "당근", "플레이스", "카톡", "스마트스토어", "쿠팡")
_MAX_IMAGE_BYTES = 8 * 1024 * 1024
_ALLOWED_MIMES = {"image/jpeg", "image/png", "image/webp"}
_TRACK_PURPOSE = {"onecut": "onecut_ad", "instatoon": "instatoon_ad",
                  "series": "brand_series", "detail": "detail_page"}
_PURPOSE_TRACK = {v: k for k, v in _TRACK_PURPOSE.items()}
_MOOD_MAP = {"emotion": "emotional", "realistic": "photo_real", "premium": "premium",
             "webtoon": "webtoon", "humor": "humor"}


# ── 접근 (기능 플래그 — app/marketing/flags.py 단일 진입점) ──

def _allowed(user: User) -> bool:
    return marketing_allowed(user)


def _require_feature(user: User):
    require_marketing(user)


def _get_report(db: Session, report_id: int, user: User) -> MarketingReport:
    _require_feature(user)
    rep = db.query(MarketingReport).filter(
        MarketingReport.id == report_id,
        MarketingReport.user_id == user.id,
        MarketingReport.deleted_at.is_(None),
    ).first()
    if not rep:
        raise HTTPException(status_code=404, detail="리포트를 찾을 수 없어요")
    return rep


async def _read_image(f: UploadFile) -> tuple[bytes, str]:
    raw = await f.read()
    if len(raw) > _MAX_IMAGE_BYTES:
        raise HTTPException(status_code=400, detail="이미지는 8MB 이하만 가능해요")
    from app.image_util import validate_and_process
    try:
        data, mime = validate_and_process(raw, original_content_type=f.content_type or "",
                                          original_filename=f.filename or "")
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    if mime not in _ALLOWED_MIMES:
        raise HTTPException(status_code=400, detail="jpg, png, webp만 지원해요")
    return data, mime


# ── 1. 입력 보강 → draft ──

@router.post("/reports")
async def create_report(
    name: str = Form(...),
    kind: str = Form("product"),
    description: str = Form(""),
    url: str = Form(""),
    channels: str = Form(""),          # 쉼표 구분 또는 JSON 배열
    reviews_text: str = Form(""),
    reviews_json: str = Form(""),       # 205 행 방식 [{star, text}] — 있으면 reviews_text보다 우선
    web_fill: bool = Form(False),
    photo: UploadFile | None = File(None),
    review_images: list[UploadFile] | None = File(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_feature(current_user)
    name = name.strip()[:100]
    if not name:
        raise HTTPException(status_code=400, detail="이름을 적어 주세요")
    if kind not in _KINDS:
        raise HTTPException(status_code=400, detail="종류를 골라 주세요")
    review_images = [f for f in (review_images or []) if f is not None and (f.filename or "")]
    if len(review_images) > 3:
        raise HTTPException(status_code=400, detail="후기 캡처는 3장까지예요")
    try:
        chans = json.loads(channels) if channels.strip().startswith("[") else channels.split(",")
    except ValueError:
        chans = channels.split(",")
    chans = [c.strip() for c in chans if isinstance(c, str) and c.strip() in _CHANNEL_CHIPS]

    description = description.strip()[:3000]
    filled = {"description": description, "features": "", "price_tier": "", "channels": chans}
    sources: list[str] = []
    notes: list[str] = []

    # 주소 → 본문 → 요약
    url = url.strip()
    if url:
        from app.marketing.url_fetch import UrlFetchError, fetch_page_text
        import asyncio
        try:
            page = await asyncio.to_thread(fetch_page_text, url)
            from app.adapters.anthropic_vision import call_claude_json
            from app.prompts.marketing_report import URL_FILL_SYSTEM
            got = await call_claude_json(
                URL_FILL_SYSTEM,
                f"## 이름\n{name}\n\n## 페이지 본문 (일부)\n{page['text']}\n\n위 본문으로 JSON을 작성해 줘.",
                purpose=svc.INPUT_PURPOSE, user_id=current_user.id, max_tokens=1200, timeout=60)
            _merge_fill(filled, got)
            sources.append("주소")
        except UrlFetchError as e:
            notes.append(f"주소: {e}")
        except Exception as e:
            logger.warning("marketing url fill failed: %s", e)
            notes.append("주소: 본문을 정리하지 못했어요")

    # 사진 → 설명
    photo_url = None
    if photo is not None and (photo.filename or ""):
        data, mime = await _read_image(photo)
        try:
            from app.storage import upload_image
            ext = "png" if "png" in mime else ("webp" if "webp" in mime else "jpg")
            photo_url = upload_image(image_bytes=data, path_prefix=f"marketing/{current_user.id}",
                                     filename=f"photo_{int(datetime.utcnow().timestamp())}.{ext}", mime_type=mime)
        except Exception:
            logger.warning("marketing photo upload failed", exc_info=True)
        try:
            from app.adapters.anthropic_vision import call_claude_json
            from app.prompts.marketing_report import PHOTO_FILL_SYSTEM
            got = await call_claude_json(PHOTO_FILL_SYSTEM, f"이름: {name}\n이 사진으로 JSON을 작성해 줘.",
                                         images=[(data, mime)], purpose=svc.INPUT_PURPOSE,
                                         user_id=current_user.id, max_tokens=600, timeout=60)
            _merge_fill(filled, got)
            sources.append("사진")
        except Exception as e:
            logger.warning("marketing photo fill failed: %s", e)
            notes.append("사진: 읽지 못했어요")

    # 웹에서 보완 (기존 브리프 [웹에서 보완] 경로)
    if web_fill:
        import asyncio
        from app.prompts.product_enrich import enrich_product_info
        got = await asyncio.to_thread(enrich_product_info, name, filled["description"] or description)
        if not got.get("error"):
            extra = "\n".join(x for x in (got.get("features"), got.get("usage")) if x)
            if extra:
                filled["features"] = (filled["features"] + "\n" + extra).strip()
            sources.append("웹")
            filled["web_sources"] = got.get("sources") or []
        else:
            notes.append("웹: " + got["error"])

    # 후기: 텍스트 + 캡처
    rows = None
    if reviews_json.strip():
        try:
            rows = json.loads(reviews_json)
        except ValueError:
            raise HTTPException(status_code=400, detail="후기 목록 형식이 올바르지 않아요")
        if not isinstance(rows, list):
            raise HTTPException(status_code=400, detail="후기 목록 형식이 올바르지 않아요")
    reviews = svc.parse_review_rows(rows, keep=(name,)) if rows is not None else svc.parse_reviews_text(reviews_text, keep=(name,))
    review_src = ["텍스트"] if reviews else []
    for f in review_images:
        data, mime = await _read_image(f)
        try:
            from app.adapters.anthropic_vision import call_claude_json
            from app.prompts.marketing_report import REVIEW_IMAGE_SYSTEM
            got = await call_claude_json(REVIEW_IMAGE_SYSTEM, "이 캡처의 후기 본문을 JSON으로 옮겨 줘.",
                                         images=[(data, mime)], purpose=svc.INPUT_PURPOSE,
                                         user_id=current_user.id, max_tokens=2500, timeout=60)
            reviews.extend(svc.clean_review_list(got.get("reviews"), keep=(name,)))
            if "캡처" not in review_src:
                review_src.append("캡처")
        except Exception as e:
            logger.warning("marketing review image failed: %s", e)
            notes.append("후기 캡처: 읽지 못한 장이 있어요")
    reviews = reviews[: svc.MAX_REVIEWS]

    filled["reviews"] = reviews
    rep = MarketingReport(
        user_id=current_user.id, name=name, kind=kind, status="draft",
        input_json={
            "name": name, "kind": kind, "description": description, "url": url or None,
            "photo_url": photo_url, "channels": chans, "reviews": reviews,
            "review_source": review_src, "sources": sources, "notes": notes, "filled": filled,
        },
    )
    db.add(rep)
    db.commit()
    db.refresh(rep)
    return {"report_id": rep.id, "filled": filled, "sources": sources, "notes": notes}


def _merge_fill(filled: dict, got: dict):
    if not isinstance(got, dict):
        return
    if got.get("description") and not filled.get("description"):
        filled["description"] = str(got["description"]).strip()
    elif got.get("description"):
        filled["description"] = (filled["description"] + "\n" + str(got["description"]).strip()).strip()
    if got.get("features"):
        filled["features"] = (filled.get("features", "") + "\n" + str(got["features"]).strip()).strip()
    if got.get("price_tier") in ("저가", "중가", "프리미엄") and not filled.get("price_tier"):
        filled["price_tier"] = got["price_tier"]
    for c in got.get("channels") or []:
        c = {"스마트스토어": "스마트스토어", "쿠팡": "쿠팡", "인스타": "인스타", "당근": "당근",
             "플레이스": "플레이스", "카톡": "카톡"}.get(str(c).strip())
        if c and c not in filled["channels"]:
            filled["channels"].append(c)
    filled["description"] = filled["description"][:3000]
    filled["features"] = filled.get("features", "")[:1500]


# ── 2. 분석 실행 ──

class RunBody(BaseModel):
    description: str | None = None
    features: str | None = None
    price_tier: str | None = None
    channels: list[str] | None = None
    reviews: list[dict] | None = None     # 화면에서 확인·삭제한 후기 목록


@router.post("/reports/{report_id}/run", status_code=202)
async def run_report(
    report_id: int,
    background_tasks: BackgroundTasks,
    body: RunBody | None = None,
    simulate_fail: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rep = _get_report(db, report_id, current_user)
    if rep.status in ("queued", "running"):
        raise HTTPException(status_code=409, detail="이미 분석 중이에요")
    if simulate_fail and not current_user.is_admin:
        raise HTTPException(status_code=403, detail="관리자만 쓸 수 있어요")

    inp = json.loads(json.dumps(rep.input_json or {}))
    filled = inp.get("filled") or {}
    if body is not None:
        if body.description is not None:
            filled["description"] = body.description.strip()[:3000]
        if body.features is not None:
            filled["features"] = body.features.strip()[:1500]
        if body.price_tier is not None:
            filled["price_tier"] = body.price_tier if body.price_tier in ("저가", "중가", "프리미엄") else ""
        if body.channels is not None:
            filled["channels"] = [c for c in body.channels if c in _CHANNEL_CHIPS]
        if body.reviews is not None:
            inp["reviews"] = svc.clean_review_list(body.reviews, keep=(rep.name or inp.get("name") or "",))
            filled["reviews"] = inp["reviews"]
    inp["filled"] = filled
    if not (filled.get("description") or inp.get("description") or "").strip():
        raise HTTPException(status_code=400, detail="설명을 한 줄 이상 적어 주세요")

    packets = svc.packets_for_run(db, current_user.id)
    if packets > 0:
        from app.packets.service import require_packets
        require_packets(current_user.id, packets, db)

    rep.input_json = inp
    rep.status = "queued"
    rep.error = None
    db.commit()

    from app.jobs import create_job, run_job_in_background
    job = create_job(total=1, owner_id=current_user.id)
    run_job_in_background(background_tasks, job.job_id,
                          svc.run_report_job(rep.id, current_user.id, packets, simulate_fail))
    return {"report_id": rep.id, "job_id": job.job_id, "packets": packets, "status": "queued"}


# ── 3. 조회·삭제 ──

def _list_item(db, rep: MarketingReport) -> dict:
    links = svc.linked_episodes(db, rep.user_id, rep.id)
    done_idx = {l["strategy_index"] for l in links if l["strategy_index"] is not None}
    return {
        "id": rep.id, "name": rep.name, "kind": rep.kind, "status": rep.status,
        "created_at": rep.created_at.isoformat() if rep.created_at else None,
        "progress": {"made": len(done_idx), "total": 3},
    }


@router.get("/reports")
def list_reports(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _require_feature(current_user)
    reps = (db.query(MarketingReport)
            .filter(MarketingReport.user_id == current_user.id, MarketingReport.deleted_at.is_(None))
            .order_by(MarketingReport.created_at.desc()).limit(100).all())
    return {"reports": [_list_item(db, r) for r in reps],
            "next_run_packets": svc.packets_for_run(db, current_user.id)}


@router.get("/reports/{report_id}")
def get_report(report_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    rep = _get_report(db, report_id, current_user)
    inp = rep.input_json or {}
    links = svc.linked_episodes(db, current_user.id, rep.id)
    # (211) 제시 카드별 만든 작품 — 응답에만 붙임(report_json 저장값은 그대로)
    report = rep.report_json
    if isinstance(report, dict) and isinstance(report.get("strategies"), list):
        report = dict(report)
        report["strategies"] = [
            {**s, "episodes": [
                {"id": l["episode_id"], "project_id": l["project_id"], "title": l["title"],
                 "track": _PURPOSE_TRACK.get(l["purpose"] or "", ""), "purpose": l["purpose"],
                 "step": l["current_gate"], "status": "completed" if l["completed"] else "in_progress",
                 "thumb": l["thumbnail_url"]}
                for l in links if l["strategy_index"] == i]} if isinstance(s, dict) else s
            for i, s in enumerate(report["strategies"])
        ]
    return {
        "id": rep.id, "name": rep.name, "kind": rep.kind, "status": rep.status, "error": rep.error,
        "input": {k: inp.get(k) for k in ("description", "url", "photo_url", "channels", "reviews",
                                          "review_source", "sources", "notes", "filled")},
        "report": report,
        "packets_charged": rep.packets_charged,
        "created_at": rep.created_at.isoformat() if rep.created_at else None,
        "links": links,
        "next_run_packets": svc.packets_for_run(db, current_user.id),
    }


@router.get("/reports/{report_id}/status")
def report_status(report_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    rep = _get_report(db, report_id, current_user)
    return {"id": rep.id, "status": rep.status, "error": rep.error,
            "updated_at": rep.updated_at.isoformat() if rep.updated_at else None}


@router.delete("/reports/{report_id}")
def delete_report(report_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    rep = _get_report(db, report_id, current_user)
    # 후기·설명·사진·URL 본문·분석 결과·제시 카드 즉시 비움 (208, 개인정보)
    svc.purge_report(rep)
    db.commit()
    return {"deleted": True}


# ── 4. 제시 → 새 작품 ──

def _ad_purpose(kind: str, stage: str, stype: str) -> str:
    if stype == "혜택형":
        return "event_promo"
    if stype in ("정보형", "비교형"):
        return "info_delivery"
    if stype == "유머형":
        return "sns_content"
    return "brand_promo" if kind == "store" else "product_ad"


@router.post("/reports/{report_id}/strategies/{index}/start")
def start_strategy(report_id: int, index: int, db: Session = Depends(get_db),
                   current_user: User = Depends(get_current_user)):
    rep = _get_report(db, report_id, current_user)
    if rep.status != "done" or not rep.report_json:
        raise HTTPException(status_code=400, detail="분석이 끝난 리포트만 만들 수 있어요")
    strategies = (rep.report_json or {}).get("strategies") or []
    if not (0 <= index < len(strategies)):
        raise HTTPException(status_code=404, detail="제시를 찾을 수 없어요")
    s = strategies[index]
    track = s.get("track") if s.get("track") in _TRACK_PURPOSE else "instatoon"
    purpose = _TRACK_PURPOSE[track]

    from app.projects.models import Episode, Project, ProjectMemory
    from app.myworks.router import _auto_title, _find_or_create_default_project
    from app.workflow.gate import create_initial_gate_status

    inp = rep.input_json or {}
    filled = inp.get("filled") or {}
    product_info = "\n".join(x for x in (filled.get("description"), filled.get("features")) if x).strip()

    gs = create_initial_gate_status(is_ad=True, purpose=purpose)
    if purpose == "instatoon_ad":
        gs["target_cuts"] = 6
    elif purpose == "brand_series":
        gs["target_cuts"] = 6
        gs["aspect_ratio"] = "9:16"
    ib = dict(gs.get("idea_brief") or {})
    ib.update({
        "ad_purpose": _ad_purpose(rep.kind, s.get("stage", ""), s.get("type", "")),
        "key_message": s.get("message", ""),
        "mood": _MOOD_MAP.get(s.get("mood"), "ai_pick"),
        "target_audience": s.get("target", ""),
        "product_name": rep.name,
        "product_info": product_info[:2000],
        "origin": "marketing",
        "prefilled_from": f"marketing {rep.id}:{index}",
        "marketing": {
            "report_id": rep.id,
            "strategy_index": index,
            "report_name": rep.name,
            "channel": s.get("channel", ""),
            "tip": s.get("tip", ""),
            "stage": s.get("stage", ""),
            "type": s.get("type", ""),
            # 참고 광고와 같은 카피 구조 (AdBriefForm extras.ref_structure로 전달)
            "ref_structure": {
                "message": s.get("message", ""),
                "copy_candidates": [{"head": s.get("headline", ""), "sub": s.get("sub", "")}],
            },
        },
    })
    gs["idea_brief"] = ib

    if purpose == "brand_series":
        proj = Project(user_id=current_user.id, title=rep.name[:50] or "연재툰", kind="series")
        db.add(proj)
        db.flush()
        db.add(ProjectMemory(project_id=proj.id, rules={}))
        ep = Episode(project_id=proj.id, episode_no=1, title="1화", gate_status=gs)
    else:
        proj = _find_or_create_default_project(db, current_user)
        ep = Episode(project_id=proj.id, episode_no=0, title=_auto_title(purpose), gate_status=gs)
    db.add(ep)
    db.commit()
    db.refresh(ep)
    logger.info("marketing start: user=%d report=%d idx=%d purpose=%s ep=%d",
                current_user.id, rep.id, index, purpose, ep.id)
    return {"episode_id": ep.id, "project_id": proj.id, "track": track, "type": purpose}


# ── 5. 후기 카드 → 손님 후기 인스타툰 (커밋 3) ──

def _find_full_review(reviews: list, quote: str) -> str:
    """후기 카드 인용 한 줄 → 그 줄이 들어 있는 후기 전체. 못 찾으면 인용 그대로."""
    q = " ".join((quote or "").split())
    if not q:
        return ""
    for r in reviews or []:
        t = " ".join(str((r or {}).get("text") or "").split())
        if t and (q in t or t in q):
            return t
    # 앞 15자로 느슨하게
    head = q[:15]
    for r in reviews or []:
        t = " ".join(str((r or {}).get("text") or "").split())
        if head and head in t:
            return t
    return q


@router.post("/reports/{report_id}/review-toons/{index}/start")
async def start_review_toon(report_id: int, index: int, db: Session = Depends(get_db),
                            current_user: User = Depends(get_current_user)):
    """리포트 후기 카드 → 후기 4컷 생성(무료·일 5회) → 새 인스타툰 작품 + 브리프 프리필."""
    rep = _get_report(db, report_id, current_user)
    if rep.status != "done" or not rep.report_json:
        raise HTTPException(status_code=400, detail="분석이 끝난 리포트만 만들 수 있어요")
    cands = (rep.report_json or {}).get("review_toon_candidates") or []
    if not (0 <= index < len(cands)):
        raise HTTPException(status_code=404, detail="후기를 찾을 수 없어요")

    from app.ad.router import (REVIEW_TOON_LIMIT_MSG, REVIEW_TOON_PURPOSE, _remaining_today,
                               generate_review_toon)
    if _remaining_today(db, current_user.id, REVIEW_TOON_PURPOSE) <= 0:
        raise HTTPException(status_code=429, detail=REVIEW_TOON_LIMIT_MSG)

    inp = rep.input_json or {}
    review = _find_full_review(inp.get("reviews") or [], cands[index].get("review_quote", ""))
    if len(review) < 5:
        raise HTTPException(status_code=400, detail="후기 원문이 없어 만들 수 없어요")
    try:
        t, src = await generate_review_toon(current_user.id, review_text=review, product_name=rep.name)
    except Exception as e:
        logger.error("review_toon(report %d) failed: %s", rep.id, e)
        raise HTTPException(status_code=422, detail="후기를 웹툰으로 바꾸지 못했어요. 다시 해 보세요")

    from app.myworks.router import _auto_title, _find_or_create_default_project
    from app.projects.models import Episode
    from app.prompts import review_toon as rt
    from app.workflow.gate import create_initial_gate_status

    filled = inp.get("filled") or {}
    product_info = "\n".join(x for x in (filled.get("description"), filled.get("features")) if x).strip()
    gs = create_initial_gate_status(is_ad=True, purpose="instatoon_ad")
    gs["target_cuts"] = 4
    ib = dict(gs.get("idea_brief") or {})
    ib.update(rt.build_prefill(t, src, source="report", kind=rep.kind, report_id=rep.id))
    ib.update({
        "product_name": rep.name,
        "product_info": product_info[:2000],
        "prefilled_from": f"review {rep.id}:{index}",
        "copy": {"extra_lines": rt.merge_note_line([])},
    })
    gs["idea_brief"] = ib
    proj = _find_or_create_default_project(db, current_user)
    ep = Episode(project_id=proj.id, episode_no=0, title=_auto_title("instatoon_ad"), gate_status=gs)
    db.add(ep)
    db.commit()
    db.refresh(ep)
    logger.info("review_toon start: user=%d report=%d idx=%d ep=%d", current_user.id, rep.id, index, ep.id)
    return {"episode_id": ep.id, "project_id": proj.id, "track": "instatoon", "type": "instatoon_ad"}
