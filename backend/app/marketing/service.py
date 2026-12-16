"""마케팅 리포트 — 입력 정리·리뷰 마스킹·분석 job."""

import json
import logging
import re
from datetime import datetime

from sqlalchemy import text

from app.adapters.safety import user_facing_error

logger = logging.getLogger(__name__)

REPORT_PURPOSE = "marketing_report"
HEADLINE_RETRY_PURPOSE = "marketing_headline_retry"
HEADLINE_MAX_CHARS = 20  # 공백 포함
INPUT_PURPOSE = "marketing_input"
REPORT_MAX_TOKENS = 6000
REPORT_TIMEOUT = 150.0
MAX_REVIEWS = 40
MAX_REVIEW_CHARS = 600

# ── 리뷰 정리·마스킹 ──

_STAR_RE = re.compile(r"^\s*★\s*([1-5])\s*\|\s*")
_STAR_WORD_RE = re.compile(r"^\s*별점\s*([1-5])\s*점\s*[|:,.\-]?\s*")
MAX_REVIEW_ROWS = 20
_NAME_NIM_RE = re.compile(r"[가-힣]{2,4}\s?님")
_MASKED_ID_RE = re.compile(r"\b[A-Za-z0-9_.]{1,20}\*{2,}[A-Za-z0-9_.*]*")
_HANDLE_RE = re.compile(r"@[A-Za-z0-9_.]{2,30}")
_ALNUM_ID_RE = re.compile(r"\b(?=[A-Za-z0-9_]*[A-Za-z])(?=[A-Za-z0-9_]*\d)[A-Za-z][A-Za-z0-9_]{4,19}\b")
# "님" 앞이 이름이 아닌 흔한 말 — 마스킹 제외
_NIM_KEEP = {"사장님", "원장님", "선생님", "고객님", "손님", "점장님", "실장님", "기사님", "언니님", "형님", "부모님", "회원님", "작가님"}


def mask_personal(s: str) -> str:
    """이름(한글 2~4자+님)·아이디(영문+숫자, 마스킹된 id, @핸들) 가리기."""
    if not s:
        return s
    s = _NAME_NIM_RE.sub(lambda m: m.group(0) if m.group(0).replace(" ", "") in _NIM_KEEP else "○○님", s)
    s = _HANDLE_RE.sub("(아이디)", s)
    s = _MASKED_ID_RE.sub("(아이디)", s)
    s = _ALNUM_ID_RE.sub("(아이디)", s)
    return s


def _norm_review_text(t: str) -> str:
    """줄 안 공백만 접고 줄바꿈은 보존(205: 한 행 = 후기 하나, 줄바꿈 그대로). 빈 줄 제거."""
    lines = [" ".join(ln.split()) for ln in str(t or "").splitlines()]
    return "\n".join(ln for ln in lines if ln)


def _strip_star_prefix(t: str) -> tuple[int | None, str]:
    """호환: 글 앞의 `★5|`·`별점 5점` → (별점, 나머지 글)."""
    for rx in (_STAR_RE, _STAR_WORD_RE):
        m = rx.match(t or "")
        if m:
            return int(m.group(1)), t[m.end():]
    return None, t or ""


def parse_review_rows(rows) -> list[dict]:
    """205: 행 방식 입력 [{star, text}] → 행 하나 = 후기 하나. 빈 행 무시, 글 앞 별점 접두는 떼서 별점으로(행 별점이 우선)."""
    out = []
    for r in rows or []:
        if isinstance(r, str):
            r = {"text": r}
        if not isinstance(r, dict):
            continue
        pstar, body = _strip_star_prefix(str(r.get("text") or "").strip())
        t = _norm_review_text(body)
        if not t:
            continue
        star = r.get("star")
        star = star if isinstance(star, int) and 1 <= star <= 5 else pstar
        out.append({"star": star, "text": mask_personal(t)[:MAX_REVIEW_CHARS]})
        if len(out) >= MAX_REVIEW_ROWS:
            break
    return out


def parse_reviews_text(raw: str) -> list[dict]:
    """한 줄 한 후기. `★5|` 접두 → star. 빈 줄 무시, 마스킹, 개수·길이 제한."""
    out = []
    for ln in (raw or "").splitlines():
        ln = ln.strip()
        if not ln:
            continue
        star, ln = _strip_star_prefix(ln)
        t = " ".join(ln.split())
        if t:
            out.append({"star": star, "text": mask_personal(t)[:MAX_REVIEW_CHARS]})
        if len(out) >= MAX_REVIEWS:
            break
    return out


def clean_review_list(items) -> list[dict]:
    out = []
    for r in items or []:
        if isinstance(r, str):
            r = {"text": r}
        if not isinstance(r, dict):
            continue
        t = _norm_review_text(r.get("text"))
        if not t:
            continue
        star = r.get("star")
        star = star if isinstance(star, int) and 1 <= star <= 5 else None
        out.append({"star": star, "text": mask_personal(t)[:MAX_REVIEW_CHARS]})
        if len(out) >= MAX_REVIEWS:
            break
    return out


# ── 과금 판정 ──

def packets_for_run(db, user_id: int) -> int:
    """사용자 첫 리포트(완료된 것 0개)면 0, 이후 1. 삭제한 리포트도 센다."""
    n = db.execute(
        text("SELECT COUNT(*) FROM marketing_reports WHERE user_id = :u AND status = 'done'"),
        {"u": user_id},
    ).scalar() or 0
    return 0 if n == 0 else 1


# ── 분석 job ──

async def run_report_job(report_id: int, user_id: int, packets: int, simulate_fail: bool = False) -> dict:
    """Sonnet 호출 → 정리 → 저장 → (성공 시에만) 차감 → 알림. 자체 세션."""
    from app.database import SessionLocal
    from app.marketing.models import MarketingReport
    from app.adapters.anthropic_vision import call_claude_json
    from app.prompts.marketing_report import SYSTEM_PROMPT, build_user_prompt, normalize_report

    db = SessionLocal()
    try:
        rep = db.query(MarketingReport).filter(MarketingReport.id == report_id).first()
        if not rep:
            return {"report_id": report_id, "status": "missing"}
        rep.status = "running"
        rep.error = None
        db.commit()
        inp = dict(rep.input_json or {})
        name, kind = rep.name, rep.kind
    finally:
        db.close()

    started = datetime.utcnow()
    try:
        if simulate_fail:
            raise RuntimeError("simulated failure (admin test)")
        raw = await call_claude_json(
            SYSTEM_PROMPT, build_user_prompt({**inp, "name": name, "kind": kind}),
            purpose=REPORT_PURPOSE, user_id=user_id,
            max_tokens=REPORT_MAX_TOKENS, timeout=REPORT_TIMEOUT,
        )
        meta = raw.get("_meta") or {}
        filled = inp.get("filled") or {}
        source_text = "\n".join([str(filled.get("description") or inp.get("description") or ""),
                                 str(filled.get("features") or "")]
                                + [str(r.get("text", "")) for r in (inp.get("reviews") or [])])
        report = normalize_report(raw, review_count=len(inp.get("reviews") or []), kind=kind,
                                  source_text=source_text)
        report["_meta"] = {**meta, "model": "claude-sonnet-4-6"}
        await _fix_long_headlines(report, name=name, user_id=user_id)
    except Exception as e:
        logger.error("marketing report %d failed: %s", report_id, e, exc_info=True)
        _finish_failed(report_id, user_id, user_facing_error(e)[:280])
        return {"report_id": report_id, "status": "failed"}

    db = SessionLocal()
    try:
        from app.packets.service import charge_packets
        rep = db.query(MarketingReport).filter(MarketingReport.id == report_id).first()
        if rep is None or rep.deleted_at is not None:
            # 분석 중 삭제됨(208): 결과를 다시 써넣지 않고 차감·알림 없음
            if rep is not None:
                rep.status = "failed"
                rep.error = "분석 중 삭제됨"
                db.commit()
            logger.info("marketing report %d deleted during run — result discarded", report_id)
            return {"report_id": report_id, "status": "deleted"}
        rep.report_json = report
        rep.status = "done"
        rep.error = None
        rep.cost_krw = db.execute(
            text("SELECT COALESCE(SUM(cost_krw), 0) FROM api_calls WHERE user_id = :u "
                 "AND purpose IN (:p, :p2) AND created_at >= :t"),
            {"u": user_id, "p": REPORT_PURPOSE, "p2": HEADLINE_RETRY_PURPOSE,
             "t": started.strftime("%Y-%m-%d %H:%M:%S")},
        ).scalar()
        if packets > 0:
            try:
                charge_packets(user_id, packets, "generation", None, db)
            except Exception:
                db.rollback()
                _finish_failed(report_id, user_id, "패킷이 부족해 리포트를 저장하지 못했어요")
                return {"report_id": report_id, "status": "failed"}
            rep.packets_charged = packets
            rep.packet_tx_id = db.execute(text("SELECT LAST_INSERT_ID()")).scalar()
        _notify(db, user_id, report_id, ok=True, name=name)
        db.commit()
    finally:
        db.close()
    _push(user_id, report_id, ok=True)
    logger.info("marketing report %d done user=%d packets=%d", report_id, user_id, packets)
    return {"report_id": report_id, "status": "done"}


async def _fix_long_headlines(report: dict, *, name: str, user_id: int) -> None:
    """206: 제목이 하나라도 20자(공백 포함) 넘으면 제목 3개만 다시 쓰는 작은 호출 1회. 실패해도 리포트는 그대로."""
    strats = report.get("strategies") or []
    if not any(len((s.get("headline") or "").strip()) > HEADLINE_MAX_CHARS for s in strats):
        return
    from app.adapters.anthropic_vision import call_claude_json
    from app.prompts.marketing_report import HEADLINE_RETRY_SYSTEM, build_headline_retry_prompt
    from app.prompts.ad_banned_words import scrub
    before = [(s.get("headline") or "").strip() for s in strats]
    try:
        got = await call_claude_json(HEADLINE_RETRY_SYSTEM, build_headline_retry_prompt(name, strats),
                                     purpose=HEADLINE_RETRY_PURPOSE, user_id=user_id, max_tokens=400, timeout=40)
    except Exception as e:
        logger.warning("headline retry failed: %s", e)
        return
    new = got.get("headlines") if isinstance(got, dict) else None
    if not isinstance(new, list):
        return
    for s, h in zip(strats, new):
        h, _ = scrub(str(h or "").strip())
        if h and len(h) <= HEADLINE_MAX_CHARS:
            s["headline"] = h
    report.setdefault("_meta", {})["headline_retry"] = {
        "before": before, "after": [(s.get("headline") or "").strip() for s in strats]}


def purge_report(rep) -> None:
    """삭제·탈퇴 파기(208): 입력(설명·특징·사진·URL·추출 본문·후기)과 결과(분석·제시 카드)를 즉시 비움.
    제품 사진 파일도 저장소에서 삭제(앱이 올린 marketing/{user_id}/ 경로만).
    행은 soft-delete로 남기고 통계용 열(cost_krw·packets_charged·packet_tx_id·created_at·status·kind)만 보존."""
    now = datetime.utcnow()
    from sqlalchemy import null
    photo_url = (rep.input_json or {}).get("photo_url") if isinstance(rep.input_json, dict) else None
    if photo_url:
        try:
            from app.storage import delete_uploaded_file
            delete_uploaded_file(photo_url, allowed_prefix=f"marketing/{rep.user_id}/")
        except Exception:
            logger.warning("marketing report %s photo delete failed", rep.id, exc_info=True)
    rep.input_json = {"purged_at": now.isoformat(timespec="seconds")}
    rep.report_json = null()  # SQL NULL (JSON null 아님)
    rep.name = "(삭제됨)"     # NOT NULL 열 — 가게·제품 이름도 비움
    rep.error = None
    if rep.deleted_at is None:
        rep.deleted_at = now


def _finish_failed(report_id: int, user_id: int, err: str):
    from app.database import SessionLocal
    from app.marketing.models import MarketingReport
    db = SessionLocal()
    try:
        rep = db.query(MarketingReport).filter(MarketingReport.id == report_id).first()
        if rep:
            rep.status = "failed"
            rep.error = err[:300]
            _notify(db, user_id, report_id, ok=False, name=rep.name)
            db.commit()
    except Exception:
        logger.warning("marketing failed-mark error", exc_info=True)
    finally:
        db.close()
    _push(user_id, report_id, ok=False)


def _titles(ok: bool, name: str = "") -> tuple[str, str]:
    if ok:
        return "마케팅 리포트가 준비됐어요", f"{name} · 손님이 좋아하는 것과 만들 거리 3개를 정리했어요"
    return "마케팅 리포트를 만들지 못했어요", "패킷은 차감되지 않았어요 · 다시 분석해 주세요"


def _notify(db, user_id: int, report_id: int, ok: bool, name: str = ""):
    try:
        from app.social.service import notify
        title, body = _titles(ok, name)
        notify(db, user_id, "marketing_report", title, body, link=f"/marketing/{report_id}")
    except Exception:
        logger.warning("marketing notify failed", exc_info=True)


def _push(user_id: int, report_id: int, ok: bool):
    try:
        from app.push.service import send_push
        title, body = _titles(ok)
        send_push([user_id], "marketing_report", title, body, f"/marketing/{report_id}", None)
    except Exception:
        logger.warning("marketing push failed", exc_info=True)


def linked_episodes(db, user_id: int, report_id: int) -> list[dict]:
    """리포트 전략에서 만든 작품(삭제 제외) — strategy_index별."""
    rows = db.execute(
        text(
            "SELECT e.id, e.project_id, e.title, "
            "  JSON_VALUE(e.gate_status, '$.idea_brief.marketing.strategy_index') AS si, "
            "  JSON_VALUE(e.gate_status, '$.gates.\"5_review\".status') AS g5, "
            "  JSON_VALUE(e.gate_status, '$.purpose') AS purpose, "
            "  JSON_VALUE(e.gate_status, '$.current_gate') AS cg "
            "FROM episodes e JOIN projects p ON p.id = e.project_id "
            "WHERE p.user_id = :u AND e.deleted_at IS NULL AND p.deleted_at IS NULL "
            "  AND JSON_VALUE(e.gate_status, '$.idea_brief.marketing.report_id') = :r "
            "ORDER BY e.id"
        ),
        {"u": user_id, "r": str(report_id)},
    ).fetchall()
    from app.social.service import first_cut_image
    return [{"episode_id": r[0], "project_id": r[1], "title": r[2],
             "strategy_index": int(r[3]) if r[3] is not None else None,
             "completed": r[4] == "approved",
             "thumbnail_url": first_cut_image(db, r[0]),
             # (211) 칩 표시용 — 단계 이름은 프론트 StepHeader getSteps(purpose)가 단일 소스
             "purpose": r[5], "current_gate": int(r[6]) if r[6] is not None else 1}
            for r in rows]


def dumps(o) -> str:
    return json.dumps(o, ensure_ascii=False)
