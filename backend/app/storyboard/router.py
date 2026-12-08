"""게이트 4 — 콘티 엔드포인트. API-Spec 6장."""

import copy
import json
import logging
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.database import get_db
from app.auth.deps import get_current_user
from app.users.models import User
from app.projects.models import Project, Episode, Series
from app.storyboard.models import Cut
from app.characters.models import Character, EpisodeCharacter
from app.storyboard.service import (
    create_cuts_from_script, recommend_cut_count, readjust_storyboard,
    auto_add_mentioned_characters, episode_character_names,
)
from app.costs.recorder import set_api_purpose, set_api_user, set_api_episode
from app.workflow.gate import approve_gate, get_gate_number, get_page_format
from app.composition.service import compose_cut
from app.adapters.gemini import generate_text, parse_ai_json, AI_TOKENS_MEDIUM

logger = logging.getLogger(__name__)

router = APIRouter(tags=["gate4-storyboard"])


class ApproveRequest(BaseModel):
    auto_advance: bool = False


class StoryboardRequest(BaseModel):
    target_cut_count: int | None = None


@router.get("/projects/{project_id}/episodes/{episode_id}/storyboard/recommend")
async def get_recommendation(
    project_id: int,
    episode_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """대본 분석 → 권장 컷 수 범위 반환."""
    episode = _get_episode_for_user(db, project_id, episode_id, current_user.id)
    script_data = (episode.script or {}).get("script")
    if not script_data:
        raise HTTPException(status_code=400, detail="Script data not found")
    return recommend_cut_count(script_data)


@router.post("/projects/{project_id}/episodes/{episode_id}/storyboard")
async def create_storyboard(
    project_id: int,
    episode_id: int,
    body: StoryboardRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """대본 → 컷 명세 생성. 게이트 4. target_cut_count로 컷 수 조정 가능."""
    episode = _get_episode_for_user(db, project_id, episode_id, current_user.id)

    # Cost recording context
    from app.workflow.gate import get_purpose as _gp_cost
    set_api_purpose(_gp_cost(episode.gate_status))
    set_api_user(current_user.id)
    set_api_episode(episode_id)

    gate = get_gate_number(episode.gate_status)
    if gate != 4:
        raise HTTPException(status_code=400, detail=f"Current gate is {gate}, storyboard requires gate 4")

    script_data = (episode.script or {}).get("script")
    if not script_data:
        raise HTTPException(status_code=400, detail="Script data not found")

    target = body.target_cut_count if body else None

    # 목표 컷 수가 있으면 하한·상한 검증 (광고 purpose는 target_cuts 기준 완화)
    from app.workflow.gate import get_purpose
    _purpose = get_purpose(episode.gate_status)
    if target:
        rec = recommend_cut_count(script_data)
        ad_min = 1 if _purpose == "onecut_ad" else (4 if _purpose in ("brand_series", "instatoon_ad") else rec["absolute_min"])
        if target < ad_min:
            raise HTTPException(
                status_code=400,
                detail=f"이 대본은 최소 {ad_min}컷이 필요합니다.",
            )
        if target > rec["recommended_max"]:
            raise HTTPException(
                status_code=400,
                detail=f"최대 {rec['recommended_max']}컷까지 가능합니다.",
            )

    # 장소 누락 체크 → 자동 생성 (텍스트 전용, 0패킷)
    from app.locations.models import Location as LocModel
    script_location_ids = set()
    for scene in script_data.get("scenes", []):
        for cut_data in scene.get("cuts", []):
            loc_id = cut_data.get("location_id")
            if loc_id:
                script_location_ids.add(loc_id)
    if script_location_ids:
        existing_refs = {
            l.ref_key for l in
            db.query(LocModel.ref_key).filter(
                LocModel.episode_id == episode_id,
                LocModel.ref_key.in_(script_location_ids),
            ).all()
        }
        missing = script_location_ids - existing_refs
        if missing:
            # 대본의 locations 정보에서 누락 장소를 자동 생성 (텍스트 전용, 0패킷)
            script_locations = {
                loc.get("ref_key"): loc
                for loc in script_data.get("locations", [])
                if loc.get("ref_key")
            }
            for ref_key in sorted(missing):
                loc_info = script_locations.get(ref_key, {})
                new_loc = LocModel(
                    episode_id=episode_id,
                    ref_key=ref_key,
                    name=loc_info.get("name", ref_key),
                    description=loc_info.get("description", ""),
                    mood_notes=loc_info.get("mood_notes", ""),
                    status="draft",
                )
                db.add(new_loc)
            db.flush()
            logger.info("auto-created %d missing locations for ep%s: %s",
                        len(missing), episode_id, ", ".join(sorted(missing)))

    # 캐릭터 누락 체크: 대본이 참조하는 character_id 중 에피소드 캐릭터에 없는 것
    from app.characters.models import Character as CharModel, EpisodeCharacter as ECModel
    script_char_ids = set()
    for scene in script_data.get("scenes", []):
        for cut_data in scene.get("cuts", []):
            for ch in cut_data.get("characters", []):
                cid = ch.get("character_id")
                if cid:
                    script_char_ids.add(cid)
    if script_char_ids:
        existing_char_refs = {
            c.ref_key for c in
            db.query(CharModel.ref_key)
            .join(ECModel, ECModel.character_id == CharModel.id)
            .filter(ECModel.episode_id == episode_id, CharModel.ref_key.in_(script_char_ids))
            .all()
        }
        missing_chars = script_char_ids - existing_char_refs
        if missing_chars:
            raise HTTPException(
                status_code=400,
                detail=f"캐릭터를 먼저 연결해 주세요: {', '.join(sorted(missing_chars))}",
            )

    # 기존 컷 삭제 (재생성 시)
    db.query(Cut).filter(Cut.episode_id == episode_id).delete()
    db.flush()

    # 페이지 형식 (콘티 재분할 시 형식별 가이드 주입)
    page_format = get_page_format(episode.gate_status)

    # 제품명 수집 (콘티 생성 시 컷별 제품 등장 판단용 — 영문+한글)
    from app.products.models import Product as ProductModel
    _prods = db.query(ProductModel).filter(ProductModel.episode_id == episode_id).all()
    product_names = []
    for p in _prods:
        if p.name:
            product_names.append(p.name)
        if p.name_ko:
            product_names.append(p.name_ko)

    # 목표 컷 수가 있고, 현재와 다르면 AI 재분할
    # onecut_ad·instatoon_ad는 readjust 건너뜀 (대본 컷 수 그대로 사용, 자르기 금지)
    from app.workflow.gate import get_purpose
    _purpose = get_purpose(episode.gate_status)
    _no_readjust = _purpose in ("onecut_ad", "instatoon_ad")
    # 한 컷 설명 장치 (idea_brief에서 가져옴)
    _onecut_dev = None
    if _purpose == "onecut_ad":
        from app.workflow.gate import get_idea_brief as _get_ib
        _onecut_dev = (_get_ib(episode.gate_status) or {}).get("onecut_device")
    if target and not _no_readjust:
        readjusted = await readjust_storyboard(script_data, target, page_format=page_format)
        adjusted_script = {"scenes": readjusted.get("scenes", [])}
        cuts = create_cuts_from_script(episode_id, adjusted_script, db, product_names=product_names, purpose=_purpose, onecut_device=_onecut_dev)
    else:
        cuts = create_cuts_from_script(episode_id, script_data, db, product_names=product_names, purpose=_purpose, onecut_device=_onecut_dev)

    # 재생성 후 게이트4 상태가 invalidated이면 draft로 변경
    # create_cuts_from_script가 db.commit()을 호출하므로 episode를 refresh해야 함
    db.refresh(episode)
    # deep copy로 SQLAlchemy JSON 변경 감지 보장
    gate_status = json.loads(json.dumps(episode.gate_status))
    g4 = gate_status.get("gates", {}).get("4_storyboard", {})
    if g4.get("status") == "invalidated":
        gate_status["gates"]["4_storyboard"]["status"] = "draft"
        gate_status["gates"]["4_storyboard"]["approved_at"] = None
        episode.gate_status = gate_status
        flag_modified(episode, "gate_status")
        db.commit()

    return {"cuts": cuts, "total": len(cuts)}


@router.get("/projects/{project_id}/episodes/{episode_id}/cuts")
async def list_cuts(
    project_id: int,
    episode_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_episode_for_user(db, project_id, episode_id, current_user.id)
    cuts = (
        db.query(Cut)
        .filter(Cut.episode_id == episode_id)
        .order_by(Cut.cut_number)
        .all()
    )
    return [
        {
            "cut_id": c.cut_id,
            "cut_number": c.cut_number,
            "scene_id": c.scene_id,
            "status": c.status,
            "image_url": c.image_url,
            "composed_image_url": c.composed_image_url,
            "shot": (c.spec or {}).get("shot"),
            "characters": [
                {"character_id": ch.get("character_id"), "emotion": ch.get("emotion"), "pose": ch.get("pose"),
                 "auto_added": bool(ch.get("auto_added"))}
                for ch in (c.spec or {}).get("characters", [])
            ],
            "location_id": (c.spec or {}).get("location_id"),
            "action": (c.spec or {}).get("action"),
            "dialogue": (c.spec or {}).get("dialogue", []),
            "sfx_items": (c.spec or {}).get("sfx_items", []),
            "effect_items": (c.spec or {}).get("effect_items", []),
            "product_items": (c.spec or {}).get("product_items", []),
            "pngbubble_items": (c.spec or {}).get("pngbubble_items", []),
            "has_product": (c.spec or {}).get("has_product", False),
            "emphasis": (c.spec or {}).get("emphasis"),
            # 상세페이지 섹션 (kind=detail_section일 때만 값 있음)
            "kind": (c.spec or {}).get("kind"),
            "section": (c.spec or {}).get("section"),
            "detail_check": ((c.spec or {}).get("generation") or {}).get("detail_check"),
            # (177) 카피 글자 박스 — 부분 수정 겹침 판정. 옛 이미지는 null → 휴리스틱
            "copy_text_boxes": ((c.spec or {}).get("generation") or {}).get("copy_text_boxes"),
            "prompt_override": bool((c.spec or {}).get("prompt_override")),
            "drama_level": (c.spec or {}).get("drama_level"),
            "motion": (c.spec or {}).get("motion"),
            "device": (c.spec or {}).get("device"),
            "labels": (c.spec or {}).get("labels"),
            "mechanism": (c.spec or {}).get("mechanism"),
            "elements": (c.spec or {}).get("elements"),
        }
        for c in cuts
    ]


@router.put("/cuts/{cut_id}")
async def update_cut(
    cut_id: str,
    body: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """컷 수정 (앵글·대사·emphasis). 아직 이미지 전이라 무효화 없음."""
    cut = db.query(Cut).filter(Cut.cut_id == cut_id).first()
    if not cut:
        raise HTTPException(status_code=404, detail="Cut not found")

    # deepcopy — auto_add_mentioned_characters가 characters 리스트를 제자리 append
    spec = copy.deepcopy(cut.spec)
    old_char_ids ={c.get("character_id") for c in spec.get("characters", []) if c.get("character_id")}
    for key in ["shot", "action", "emphasis", "transition", "prompt_override", "location_id"]:
        if key in body:
            spec[key] = body[key]
    if "dialogue" in body:
        spec["dialogue"] = body["dialogue"]
    removed = set()
    if "characters" in body:
        spec["characters"] = body["characters"]
        # 사용자가 이번 수정에서 직접 뺀 캐릭터는 자동 보강으로 되살리지 않는다
        removed = old_char_ids - {c.get("character_id") for c in spec["characters"] if c.get("character_id")}
    if "has_product" in body:
        spec["has_product"] = bool(body["has_product"])

    added = auto_add_mentioned_characters(spec, episode_character_names(cut.episode_id, db), skip=removed)

    cut.spec = spec
    db.commit()
    return {"cut_id": cut_id, "updated": True, "auto_added": added}


@router.put("/cuts/{cut_id}/device")
async def update_cut_device(
    cut_id: str,
    body: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """설명 컷 장치·라벨 변경 (explain 컷 전용)."""
    from app.prompts.explain import VALID_DEVICES

    cut = db.query(Cut).filter(Cut.cut_id == cut_id).first()
    if not cut:
        raise HTTPException(status_code=404, detail="Cut not found")

    # onecut_ad: device 없는 컷도 변경 가능 (장치 추가/해제)
    from app.workflow.gate import get_purpose as _gp_dev
    episode = db.query(Episode).filter(Episode.id == cut.episode_id).first()
    _purpose_dev = _gp_dev(episode.gate_status) if episode else "story"
    spec = copy.deepcopy(cut.spec)
    if spec.get("kind") != "explain" and _purpose_dev != "onecut_ad":
        raise HTTPException(status_code=400, detail="Only explain cuts can change device")

    device = body.get("device")
    labels = body.get("labels")
    if device and device not in VALID_DEVICES:
        raise HTTPException(status_code=400, detail=f"Invalid device: {device}")

    if device:
        spec["device"] = device
        spec["kind"] = "explain"
        spec["shot"] = "bust"
    elif device is None and _purpose_dev == "onecut_ad":
        # 장치 해제
        for k in ("kind", "device", "labels", "compare", "mechanism", "elements"):
            spec[k] = None
    if labels is not None:
        spec["labels"] = [str(l)[:8] for l in labels[:4]]
    if "compare" in body:
        spec["compare"] = body["compare"]
    if "mechanism" in body:
        spec["mechanism"] = body["mechanism"]
    if "elements" in body:
        spec["elements"] = body["elements"]

    cut.spec = spec
    db.commit()
    return {"cut_id": cut_id, "device": spec.get("device"), "labels": spec.get("labels")}


@router.post("/projects/{project_id}/episodes/{episode_id}/storyboard/approve")
async def approve_storyboard(
    project_id: int,
    episode_id: int,
    body: ApproveRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """게이트 4 승인. ⚠️ 과금 시작 지점 — auto_advance여도 강제 정지."""
    episode = _get_episode_for_user(db, project_id, episode_id, current_user.id)

    gate = get_gate_number(episode.gate_status)
    if gate != 4:
        raise HTTPException(status_code=400, detail=f"Current gate is {gate}, not gate 4")

    # 비용 사전 고지
    cuts_count = db.query(Cut).filter(Cut.episode_id == episode_id).count()
    estimated_credits = cuts_count * 2  # 컷당 2크레딧 추정

    new_status = approve_gate(episode.gate_status, 4)
    # auto_advance는 저장하되 게이트 4는 이미 명시 호출이므로 문제없음
    if body and body.auto_advance:
        new_status["auto_advance"] = True
    episode.gate_status = new_status
    db.commit()
    db.refresh(episode)

    return {
        "approved": True,
        "current_gate": new_status["current_gate"],
        "estimated_cost": {"cuts": cuts_count, "credits": estimated_credits},
        "gate_status": new_status,
    }


VALID_EFFECT_IDS = {
    "focus_thin", "focus_burst", "scribble_burst",
    "speed_diagonal", "speed_horizontal", "line_fall",
    "spark_surprise", "drip_feeling", "sparkle", "heart",
}


def _validate_effect_items(items: list[dict]) -> None:
    """effect_items 배열 검증. 위반 시 HTTPException(400)."""
    for i, item in enumerate(items):
        eid = item.get("effect_id")
        if eid not in VALID_EFFECT_IDS:
            raise HTTPException(
                status_code=400,
                detail=f"effect_items[{i}]: invalid effect_id '{eid}'. "
                       f"Must be one of: {', '.join(sorted(VALID_EFFECT_IDS))}",
            )
        for field in ("x", "y", "opacity"):
            val = item.get(field)
            if val is not None and not (0 <= float(val) <= 1):
                raise HTTPException(
                    status_code=400,
                    detail=f"effect_items[{i}].{field}: {val} out of range 0~1",
                )
        w_val = item.get("width")
        if w_val is not None and not (0 < float(w_val) <= 2):
            raise HTTPException(
                status_code=400,
                detail=f"effect_items[{i}].width: {w_val} out of range (0,2]",
            )
        rotation = item.get("rotation")
        if rotation is not None and not (0 <= float(rotation) <= 360):
            raise HTTPException(
                status_code=400,
                detail=f"effect_items[{i}].rotation: {rotation} out of range 0~360",
            )
        flip_h = item.get("flip_h")
        if flip_h is not None and not isinstance(flip_h, bool):
            raise HTTPException(
                status_code=400,
                detail=f"effect_items[{i}].flip_h: must be boolean",
            )


def _validate_product_items(items: list[dict]) -> None:
    """product_items 배열 검증. 위반 시 HTTPException(400)."""
    for i, item in enumerate(items):
        pid = item.get("product_id")
        if pid is None or not isinstance(pid, int):
            raise HTTPException(
                status_code=400,
                detail=f"product_items[{i}]: product_id must be an integer",
            )
        for field in ("x", "y", "opacity"):
            val = item.get(field)
            if val is not None and not (0 <= float(val) <= 1):
                raise HTTPException(
                    status_code=400,
                    detail=f"product_items[{i}].{field}: {val} out of range 0~1",
                )
        w_val = item.get("width")
        if w_val is not None and not (0 < float(w_val) <= 2):
            raise HTTPException(
                status_code=400,
                detail=f"product_items[{i}].width: {w_val} out of range (0,2]",
            )
        rotation = item.get("rotation")
        if rotation is not None and not (0 <= float(rotation) <= 360):
            raise HTTPException(
                status_code=400,
                detail=f"product_items[{i}].rotation: {rotation} out of range 0~360",
            )


VALID_PNGBUBBLE_IDS = {
    "bubble_burst", "bubble_shout", "bubble_think",
    "bubble_burst_wide", "bubble_burst_tall",
}


def _validate_pngbubble_items(items: list[dict]) -> None:
    """pngbubble_items 배열 검증. 위반 시 HTTPException(400)."""
    for i, item in enumerate(items):
        bid = item.get("bubble_id")
        if bid not in VALID_PNGBUBBLE_IDS:
            raise HTTPException(
                status_code=400,
                detail=f"pngbubble_items[{i}]: invalid bubble_id '{bid}'. "
                       f"Must be one of: {', '.join(sorted(VALID_PNGBUBBLE_IDS))}",
            )
        for field in ("x", "y", "opacity"):
            val = item.get(field)
            if val is not None and not (0 <= float(val) <= 1):
                raise HTTPException(
                    status_code=400,
                    detail=f"pngbubble_items[{i}].{field}: {val} out of range 0~1",
                )
        w_val = item.get("width")
        if w_val is not None and not (0 < float(w_val) <= 2):
            raise HTTPException(
                status_code=400,
                detail=f"pngbubble_items[{i}].width: {w_val} out of range (0,2]",
            )
        rotation = item.get("rotation")
        if rotation is not None and not (0 <= float(rotation) <= 360):
            raise HTTPException(
                status_code=400,
                detail=f"pngbubble_items[{i}].rotation: {rotation} out of range 0~360",
            )
        flip_h = item.get("flip_h")
        if flip_h is not None and not isinstance(flip_h, bool):
            raise HTTPException(
                status_code=400,
                detail=f"pngbubble_items[{i}].flip_h: must be boolean",
            )
        text = item.get("text")
        if text is not None and len(str(text)) > 200:
            raise HTTPException(
                status_code=400,
                detail=f"pngbubble_items[{i}].text: exceeds 200 characters",
            )
        font_size = item.get("font_size")
        if font_size is not None and float(font_size) != 0 and not (8 <= float(font_size) <= 200):
            raise HTTPException(
                status_code=400,
                detail=f"pngbubble_items[{i}].font_size: {font_size} out of range (0 or 8~200)",
            )


class DialogueUpdateRequest(BaseModel):
    dialogue: list[dict]
    sfx_items: list[dict] | None = None  # 효과음 요소 (선택, 없으면 기존 유지)
    effect_items: list[dict] | None = None  # 배경효과 요소 (선택, 없으면 기존 유지)
    product_items: list[dict] | None = None  # 제품 배치 요소 (선택, 없으면 기존 유지)
    pngbubble_items: list[dict] | None = None  # 특수 말풍선 PNG (선택, 없으면 기존 유지)


@router.put("/cuts/{cut_id}/dialogue")
async def update_cut_dialogue(
    cut_id: str,
    body: DialogueUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """대사·효과음 수정 → 재조판 (이미지 재생성 없음, 과금 없음)."""
    cut = db.query(Cut).filter(Cut.cut_id == cut_id).first()
    if not cut:
        raise HTTPException(status_code=404, detail="Cut not found")

    spec = dict(cut.spec)
    spec["dialogue"] = body.dialogue
    if body.sfx_items is not None:
        spec["sfx_items"] = body.sfx_items
    if body.effect_items is not None:
        _validate_effect_items(body.effect_items)
        spec["effect_items"] = body.effect_items
    if body.product_items is not None:
        _validate_product_items(body.product_items)
        spec["product_items"] = body.product_items
    if body.pngbubble_items is not None:
        _validate_pngbubble_items(body.pngbubble_items)
        spec["pngbubble_items"] = body.pngbubble_items
    cut.spec = spec

    # 원본 이미지 위에 재조판 (말풍선만, 효과음은 프론트엔드 SVG로 렌더링)
    if cut.image_url:
        from datetime import datetime, timezone
        from app.composition.service import RENDERER_VERSION
        composed_url = compose_cut(cut.image_url, body.dialogue, cut.episode_id, cut.cut_id, cut_spec=cut.spec)
        cut.composed_image_url = composed_url
        cut.composed_renderer_version = RENDERER_VERSION
        cut.composed_at = datetime.now(timezone.utc)

    db.commit()
    return {
        "cut_id": cut_id,
        "composed_image_url": cut.composed_image_url,
        "dialogue": body.dialogue,
        "sfx_items": spec.get("sfx_items", []),
        "effect_items": spec.get("effect_items", []),
        "product_items": spec.get("product_items", []),
        "pngbubble_items": spec.get("pngbubble_items", []),
    }


# ── 지문 AI 재작성 (1-7) ──

REWRITE_ACTION_INSTRUCTION = """\
당신은 웹툰 콘티 지문 작가입니다. 주어진 컷의 지문을 사용자 요청에 맞게 다시 작성합니다.

## 규칙
- 등장 인물은 이름 + 핵심 외형을 **한국어 괄호 짧은 표기**로 명시합니다.
  예: 남편(검은 안경), 아내(갈색 긴 머리), 도도(갈색 포메라니안)
  ※ appearance_en 영어 문자열을 지문에 그대로 넣지 마세요 — 영어 외형 명세는 이미지 프롬프트 단계에서 별도 주입됩니다.
- 대명사형 이름('나', '나 (주인공)' 등)은 사용하지 않습니다. 바이블 인물명(아내, 남편 등 역할이 드러나는 명칭)을 사용하세요.
- 화자 정보가 제공되면: 1인칭 시점의 '나'는 화자 캐릭터를 가리키므로, 지문에서는 그 캐릭터의 이름으로 치환합니다.
- 인원 수, 위치, 시선, 행동을 명시합니다.
- 인물 위치는 가구 기준으로 명시합니다 (예: '소파에 앉아', '테이블 옆에 서서'). 위치 불명 서술 금지.
- 카메라 시점 묘사로 작성합니다 (화자 시점 문장 아님).
- 사용자 요청을 최우선 반영하되, 기존 지문의 유효한 부분은 유지합니다.
- 한국어 2~3문장으로 작성합니다.

## 출력 형식 (JSON만, 마크다운 코드블록 없이)
{
  "action": "새 지문",
  "suggested_characters": ["ref_key1", "ref_key2"]
}
- suggested_characters: 새 지문에 등장해야 할 캐릭터의 ref_key 전원 목록
"""


class RewriteActionRequest(BaseModel):
    request: str = Field(..., min_length=1, max_length=500)


@router.post("/cuts/{cut_id}/rewrite-action")
async def rewrite_action(
    cut_id: str,
    body: RewriteActionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """컷 지문을 AI로 재작성한다. 저장하지 않음 — 프론트가 결과를 편집칸에 채움."""
    cut = db.query(Cut).filter(Cut.cut_id == cut_id).first()
    if not cut:
        raise HTTPException(status_code=404, detail="Cut not found")

    spec = cut.spec or {}

    # 에피소드 정보
    episode = db.query(Episode).filter(Episode.id == cut.episode_id).first()

    # 시리즈 화자 정보 (연작 회차인 경우)
    narrator_block = ""
    if episode and episode.series_id:
        series = db.query(Series).filter(Series.id == episode.series_id).first()
        if series and series.bible:
            narrator = series.bible.get("narrator")
            if narrator and narrator.get("ref_key"):
                perspective = narrator.get("perspective", "third_person")
                narrator_name = narrator.get("name", narrator["ref_key"])
                if perspective == "first_person":
                    narrator_block = f"\n## 화자 정보\n이 작품은 1인칭 시점입니다. '나'는 {narrator_name}(ref_key={narrator['ref_key']})을 가리킵니다.\n지문에서 '나' 대신 '{narrator_name}'으로 표기하세요.\n"
                else:
                    narrator_block = "\n## 화자 정보\n이 작품은 3인칭(전지적) 시점입니다.\n"

    # 에피소드 연결 캐릭터 전원 (미등장 포함)
    characters = (
        db.query(Character)
        .join(EpisodeCharacter, EpisodeCharacter.character_id == Character.id)
        .filter(EpisodeCharacter.episode_id == cut.episode_id)
        .all()
    )
    char_lines = []
    for c in characters:
        # 한국어 핵심 외형 짧게 조합
        traits = []
        if c.hair_color:
            traits.append(c.hair_color)
        if c.hair_style:
            traits.append(c.hair_style)
        if c.detail_notes:
            # detail_notes에서 첫 특징만
            short = c.detail_notes.split(",")[0].split("，")[0].strip()
            if short and len(short) <= 20:
                traits.append(short)
        appearance_ko = ", ".join(traits) if traits else (c.description or "")[:30]
        char_lines.append(f"- {c.name} (ref_key={c.ref_key}): ({appearance_ko})")
    char_block = "\n".join(char_lines) if char_lines else "(캐릭터 없음)"

    # 대사 정보
    dialogue = spec.get("dialogue", [])
    dialogue_lines = []
    for d in dialogue:
        speaker = d.get("speaker", "")
        text = d.get("text", "")
        dtype = d.get("type", "dialogue")
        dialogue_lines.append(f"- [{dtype}] {speaker}: {text}")
    dialogue_block = "\n".join(dialogue_lines) if dialogue_lines else "(대사 없음)"

    prompt = f"""## 현재 컷 정보
샷 타입: {spec.get('shot_type', spec.get('shot', 'full'))}
현재 지문: {spec.get('action', '(없음)')}
{narrator_block}
## 대사
{dialogue_block}

## 에피소드 캐릭터 (전원)
{char_block}

## 사용자 요청
{body.request}
"""

    raw = await generate_text(
        prompt=prompt,
        system_instruction=REWRITE_ACTION_INSTRUCTION,
        temperature=0.7,
        max_output_tokens=AI_TOKENS_MEDIUM,
    )

    try:
        result = parse_ai_json(raw, context="rewrite-action")
    except ValueError:
        raise HTTPException(status_code=502, detail="AI 응답 파싱 실패")

    return {
        "action": result.get("action", ""),
        "suggested_characters": result.get("suggested_characters", []),
    }


@router.get("/projects/{project_id}/episodes/{episode_id}/cuts/{cut_id}/prompt-preview")
async def get_prompt_preview(
    project_id: int,
    episode_id: int,
    cut_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """컷의 최종 이미지 프롬프트를 미리보기로 반환 (이미지 생성 없음)."""
    _get_episode_for_user(db, project_id, episode_id, current_user.id)
    cut = db.query(Cut).filter(Cut.cut_id == cut_id, Cut.episode_id == episode_id).first()
    if not cut:
        raise HTTPException(status_code=404, detail="Cut not found")

    spec = cut.spec or {}

    # 캐릭터 설명 로드
    char_ids = [c.get("character_id") for c in spec.get("characters", []) if c.get("character_id")]
    char_descs = {}
    ref_labels = []
    for char_id in char_ids:
        character = (
            db.query(Character)
            .join(EpisodeCharacter, EpisodeCharacter.character_id == Character.id)
            .filter(EpisodeCharacter.episode_id == episode_id, Character.ref_key == char_id)
            .first()
        )
        if character:
            char_descs[char_id] = {
                "name": character.name,
                "appearance_en": character.appearance_en or "",
            }
            from app.characters.models import CharacterImage
            front = db.query(CharacterImage).filter(
                CharacterImage.character_id == character.id, CharacterImage.type == "front"
            ).first()
            if front:
                ref_labels.append(f"[이미지] {char_id} ({character.name}) — 정면 시트")
            expr = db.query(CharacterImage).filter(
                CharacterImage.character_id == character.id, CharacterImage.type == "expressions"
            ).first()
            if expr:
                ref_labels.append(f"[이미지] {char_id} ({character.name}) — 표정 격자")

    # 장소 설명
    from app.locations.models import Location, LocationImage
    location_id = spec.get("location_id")
    loc_desc = ""
    loc_is_photo = False
    loc_image_attached = False
    shot_type = spec.get("shot", "full")
    _TEXT_ONLY_SHOTS = {"bust", "close_up"}
    if location_id:
        location = db.query(Location).filter(
            Location.episode_id == episode_id, Location.ref_key == location_id
        ).first()
        if location:
            # location_spec_en 우선, 없으면 한글 폴백 (generate_cut_image과 동일)
            if location.location_spec_en:
                loc_desc = location.location_spec_en
            else:
                loc_desc = f"{location.name}. {location.description or ''}"
            has_loc_image = False
            loc_image_label = None
            if location.converted_photo_url:
                loc_image_label = f"[이미지] 장소 '{location_id}' — 변환본"
                has_loc_image = True
            else:
                loc_img = db.query(LocationImage).filter(LocationImage.location_id == location.id).first()
                if loc_img:
                    loc_image_label = f"[이미지] 장소 '{location_id}' — AI 생성"
                    has_loc_image = True
            # generate_cut_image과 동일: 샷 타입 + 이미지 존재 + 슬롯 여유
            loc_image_attached = (
                has_loc_image
                and shot_type not in _TEXT_ONLY_SHOTS
                and len(ref_labels) < 5  # MAX_REF_IMAGES (장소 추가 전 판정)
            )
            if loc_image_attached and loc_image_label:
                ref_labels.append(loc_image_label)

    # 제품 (설명 컷 + 제품 미등록이면 생략)
    _is_explain_cut = spec.get("kind") == "explain"
    product_desc = ""
    _preview_has_product = spec.get("has_product", False)
    if _is_explain_cut and _preview_has_product:
        from app.products.models import Product as ProductModel
        _has_real = db.query(ProductModel).filter(
            ProductModel.episode_id == episode_id, ProductModel.photo_url.isnot(None)
        ).first() is not None
        if not _has_real:
            _preview_has_product = False
    if _preview_has_product:
        from app.products.models import Product as ProductModel
        from app.prompts.product import build_product_clause
        products = db.query(ProductModel).filter(
            ProductModel.episode_id == episode_id, ProductModel.photo_url.isnot(None)
        ).all()
        for prod in products:
            product_desc = build_product_clause(prod)
            ref_labels.append(f"[이미지] 제품 '{prod.name}' — 참조 사진")

    # 설명 컷 clause
    _explain_clause = ""
    _explain_labels = None
    if _is_explain_cut:
        _explain_labels = spec.get("labels") or []
        from app.prompts.explain import build_explain_clause
        _explain_clause = build_explain_clause(
            spec.get("device", "zoom_inset"),
            _explain_labels,
            compare=spec.get("compare", ""),
            elements=spec.get("elements") or [],
            mechanism=spec.get("mechanism", ""),
        )

    # 스타일
    from app.styles.models import Style, STYLE_PRESETS
    style = db.query(Style).filter(Style.episode_id == episode_id).first()
    style_prompt = style.prompt_snippet if style else STYLE_PRESETS["korean_webtoon"]["prompt"]

    # 프로젝트 규칙
    from app.projects.models import ProjectMemory
    episode = db.query(Episode).filter(Episode.id == episode_id).first()
    project_memory = db.query(ProjectMemory).filter(ProjectMemory.project_id == project_id).first()
    project_rules = project_memory.rules if project_memory else None

    # 비율
    from app.workflow.gate import get_aspect_ratio
    ep_aspect_ratio = get_aspect_ratio(episode.gate_status) if episode else "9:16"

    # 프롬프트 조립
    from app.prompts.service import build_cut_prompt
    prompt = build_cut_prompt(
        cut_spec=spec,
        character_descs=char_descs,
        location_desc=loc_desc,
        style_prompt=style_prompt,
        project_rules=project_rules,
        loc_is_photo=loc_is_photo,
        loc_image_attached=loc_image_attached,
        aspect_ratio=ep_aspect_ratio,
        product_desc=product_desc,
        explain_clause=_explain_clause,
        explain_labels=_explain_labels if _is_explain_cut else None,
    )

    return {
        "prompt": prompt,
        "has_override": bool(spec.get("prompt_override")),
        "reference_images": ref_labels,
        "aspect_ratio": ep_aspect_ratio,
    }


def _get_episode_for_user(db, project_id, episode_id, user_id):
    project = db.query(Project).filter(Project.id == project_id, Project.user_id == user_id, Project.deleted_at.is_(None)).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    episode = db.query(Episode).filter(Episode.id == episode_id, Episode.project_id == project_id, Episode.deleted_at.is_(None)).first()
    if not episode:
        raise HTTPException(status_code=404, detail="Episode not found")
    return episode
