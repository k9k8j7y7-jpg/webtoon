"""Image Generation Engine — 게이트 5: 컷별 이미지 생성.

PRD 4.2~4.4: 캐릭터·장소 레퍼런스 주입 → 일관성 유지.
핵심 가설 검증의 심장.
"""

import logging
from pathlib import Path
from sqlalchemy.orm import Session

from app.storyboard.models import Cut, CutAssetRef, GenerationLog
from app.characters.models import Character, CharacterImage, EpisodeCharacter
from app.locations.models import Location, LocationImage
from app.styles.models import Style, STYLE_PRESETS
from app.projects.models import Episode, ProjectMemory
from app.adapters.gemini_image import get_image_adapter
from app.adapters.openai_image import get_openai_image_adapter
from app.prompts.service import build_cut_prompt
from app.prompts.safety_rules import rules_in_prompt
from app.adapters.safety import error_code, user_facing_error
from app.storage import upload_image, LOCAL_STORAGE_DIR
from app.jobs import get_job, update_job
from app.packets.service import charge_packets
from app.workflow.gate import get_aspect_ratio, is_aspect_ratio_locked, lock_aspect_ratio, get_page_format, get_purpose, get_idea_brief
from app.workflow.page_formats import PAGE_FORMATS

logger = logging.getLogger(__name__)

# 배치 크기: 안정성 확인 후 조정 가능 (5 → 10 등)
BATCH_SIZE = 5

# 참조 이미지 최대 장수 (Gemini 안전 한도)
MAX_REF_IMAGES = 5

# 표정 격자 6패널 ↔ 컷 emotion 매핑
_SMILE_EMOTIONS = frozenset({
    "happy", "joyful", "cheerful", "delighted", "content", "amused", "relieved",
    "excited", "playful", "smile", "gentle_smile", "slight_smile", "mischievous",
    "loving", "fond", "affectionate", "tender", "caring", "kind", "friendly",
    "supportive", "touched", "energetic", "hopeful", "relieved_happy", "happy_tired",
    "serene", "peaceful", "cute", "loved",
})
_ANGRY_EMOTIONS = frozenset({
    "angry", "annoyed", "irritable", "frustrated", "exasperated",
})
_SAD_EMOTIONS = frozenset({
    "sad", "devastated", "despair", "empty", "pensive", "pain",
})
_SURPRISED_EMOTIONS = frozenset({
    "surprised", "shocked", "amazed", "astonished", "startled", "realizing",
})
_WORRIED_EMOTIONS = frozenset({
    "worried", "anxious", "nervous", "hesitant", "panicked", "distressed",
    "desperate", "overwhelmed", "confused", "desperate_resolve",
})

def _map_emotion_to_panel(emotion: str) -> str:
    """컷 emotion 값을 6패널 격자 이름으로 매핑. 미매핑 시 neutral + 로그."""
    e = emotion.lower().strip() if emotion else "neutral"
    if e in _SMILE_EMOTIONS:
        return "smile"
    if e in _ANGRY_EMOTIONS:
        return "angry"
    if e in _SAD_EMOTIONS:
        return "sad"
    if e in _SURPRISED_EMOTIONS:
        return "surprised"
    if e in _WORRIED_EMOTIONS:
        return "worried"
    if e != "neutral":
        logger.warning("Emotion '%s' unmapped → neutral", e)
    return "neutral"


def _load_image_bytes(url: str) -> bytes | None:
    """저장된 이미지를 바이트로 로드한다."""
    if url.startswith("/storage/"):
        local_path = Path(LOCAL_STORAGE_DIR) / url.replace("/storage/", "")
        if local_path.exists():
            return local_path.read_bytes()
    elif url.startswith("https://"):
        import httpx
        resp = httpx.get(url, timeout=30.0)
        if resp.status_code == 200:
            return resp.content
    return None


def _downscale_image(image_bytes: bytes, max_long_side: int = 768) -> bytes:
    """이미지를 메모리 내에서 긴 변 기준 축소. 원본보다 작으면 그대로 반환."""
    from io import BytesIO
    from PIL import Image

    img = Image.open(BytesIO(image_bytes))
    w, h = img.size
    long_side = max(w, h)
    if long_side <= max_long_side:
        return image_bytes
    ratio = max_long_side / long_side
    new_w, new_h = int(w * ratio), int(h * ratio)
    img = img.resize((new_w, new_h), Image.LANCZOS)
    buf = BytesIO()
    fmt = "JPEG" if img.mode == "RGB" else "PNG"
    img.save(buf, format=fmt, quality=85)
    return buf.getvalue()


# 레이아웃 참고 이미지 라벨 — 참고 광고(follow_layout)·(181) 지금 구도 유지 공용 경로
REF_AD_LABEL = (
    "Advertisement reference — match mood/colors/composition ONLY, "
    "do NOT reproduce any text, logo, or real person from this image"
)
LAYOUT_KEEP_LABEL = (
    "Layout reference (the current version of this same panel) — Keep the overall composition, camera "
    "and character placement from this reference; change only the pose, hands and details as instructed; "
    "do NOT copy any text from this image"
)


def apply_hand_pose(spec: dict, hand_pose: dict | None) -> dict:
    """(장면 고치기 손 칩) 이번 호출 프롬프트용 spec 복사본 — 캐릭터 포즈에 칩 문장 우선 적용. 저장 spec은 안 건드림.

    hide: 포즈의 손 동작을 칩 문장으로 대체(원래 포즈는 몸 방향·표정만 참고). natural: 포즈 뒤에 추가.
    hand_pose 없으면 spec 그대로(같은 객체) 반환 → 기존과 동일.
    """
    if not hand_pose or not (hand_pose.get("text") or "").strip() or hand_pose.get("mode") not in ("hide", "natural"):
        return spec
    import copy as _copy
    text = hand_pose["text"].strip()
    out = _copy.deepcopy(spec)
    for ch in out.get("characters", []):
        old = (ch.get("pose") or "").strip()
        if hand_pose["mode"] == "hide":
            ch["pose"] = (f"{text} (원래 포즈 '{old}'의 손·팔 동작은 버리고 몸 방향·표정만 유지)" if old else text)
        else:
            ch["pose"] = f"{old}, {text}" if old else text
    return out


def insert_change_notes(prompt: str, change_notes: str | None) -> str:
    """(장면 고치기) 변경 지시 블록을 프롬프트 첫 줄 바로 아래에. 없으면 원문 그대로(바이트 동일)."""
    notes = (change_notes or "").strip()
    if not notes:
        return prompt
    block = "MUST-APPLY CHANGES (apply these even if a reference image shows otherwise): " + notes
    head, sep, rest = prompt.partition("\n")
    return f"{head}\n{block}\n{rest}" if sep else f"{head}\n{block}"


_LAYOUT_TRACK_LABEL = {"reference_ad": "ref_ad", "layout_keep": "layout_keep"}


def _attach_layout_image(ref_images: list, ref_labels: list, ref_tracking: list,
                         url: str, label: str, kind: str, cut_id: str) -> bool:
    """레이아웃 참고 이미지 1장 첨부(768px). 슬롯 없거나 이미지 없으면 False."""
    if len(ref_images) >= MAX_REF_IMAGES:
        if kind == "layout_keep":
            logger.warning("Cut %s layout_keep: no ref slot (%d) — skipped", cut_id, MAX_REF_IMAGES)
        return False
    img_bytes = _load_image_bytes(url)
    if not img_bytes:
        return False
    ref_images.append(_downscale_image(img_bytes, max_long_side=768))
    ref_labels.append(label)
    ref_tracking.append({"type": kind, "label": _LAYOUT_TRACK_LABEL.get(kind, kind)})
    if kind == "reference_ad":
        logger.info("Cut %s ref_ad: attached (follow_layout ON)", cut_id)
    else:
        logger.info("Cut %s layout_keep: attached current image %s", cut_id, url)
    return True


def _episode_has_photo_real_char(episode_id: int, db: Session) -> bool:
    """에피소드에 is_photo_real=True 캐릭터가 하나라도 있는지 판정."""
    return db.query(Character).join(
        EpisodeCharacter, EpisodeCharacter.character_id == Character.id
    ).filter(
        EpisodeCharacter.episode_id == episode_id,
        Character.is_photo_real == True,
    ).first() is not None


def _get_character_references(
    episode_id: int,
    character_ids: list[str],
    db: Session,
    cut_spec: dict | None = None,
    reserved_slots: int = 1,
) -> tuple[list[bytes], list[str], dict[str, str]]:
    """캐릭터 레퍼런스 이미지 + 라벨 + 설명 로드.

    front 이미지는 항상 포함. expressions 시트는 우선순위에 따라 포함.
    cut_spec이 있으면 컷의 emotion으로 패널 매핑 라벨을 생성한다.
    reserved_slots: 장소+제품 등 뒤에 올 참조를 위해 예약할 슬롯 수.
    """
    # 1차: front 수집
    front_images: list[tuple[str, bytes, str]] = []  # (char_id, bytes, name)
    # 2차: expressions 수집 (나중에 한도 내에서 추가)
    expr_images: list[tuple[str, bytes, str, str]] = []  # (char_id, bytes, name, panel)
    char_descs = {}

    # 컷 캐릭터별 emotion 추출
    cut_emotions: dict[str, str] = {}
    if cut_spec:
        for ch in cut_spec.get("characters", []):
            cid = ch.get("character_id")
            if cid:
                cut_emotions[cid] = ch.get("emotion", "neutral")

    for char_id in character_ids:
        character = (
            db.query(Character)
            .join(EpisodeCharacter, EpisodeCharacter.character_id == Character.id)
            .filter(EpisodeCharacter.episode_id == episode_id, Character.ref_key == char_id)
            .first()
        )
        if not character:
            continue

        char_descs[char_id] = {
            "name": character.name,
            "appearance_en": character.appearance_en or "",
            "is_photo_real": getattr(character, "is_photo_real", False),
        }

        if getattr(character, "is_photo_real", False) and character.reference_photos:
            # 실사 캐릭터: reference_photos (정면 먼저, 최대 3장)
            for i, photo_url in enumerate(character.reference_photos[:3]):
                img_bytes = _load_image_bytes(photo_url)
                if img_bytes:
                    front_images.append((char_id, img_bytes, character.name or char_id))
                    # 추가 사진은 front_images에 넣되 라벨로 구분
                    if i > 0:
                        # front_images는 (char_id, bytes, name) 튜플 — 라벨은 아래에서 분기
                        pass
        else:
            # 웹툰 캐릭터: front 이미지
            front_img = (
                db.query(CharacterImage)
                .filter(CharacterImage.character_id == character.id, CharacterImage.type == "front")
                .first()
            )
            if front_img:
                img_bytes = _load_image_bytes(front_img.image_url)
                if img_bytes:
                    front_images.append((char_id, img_bytes, character.name or char_id))

            # expressions 격자 시트
            expr_img = (
                db.query(CharacterImage)
                .filter(CharacterImage.character_id == character.id, CharacterImage.type == "expressions")
                .first()
            )
            if expr_img:
                img_bytes = _load_image_bytes(expr_img.image_url)
                if img_bytes:
                    panel = _map_emotion_to_panel(cut_emotions.get(char_id, "neutral"))
                    expr_images.append((char_id, img_bytes, character.name or char_id, panel))

    # 우선순위: front 전부 → expressions 순으로 MAX_REF_IMAGES 이내
    ref_images: list[bytes] = []
    ref_labels: list[str] = []

    for char_id, img_bytes, name in front_images:
        ref_images.append(img_bytes)
        # 실제 첨부 순번(1부터) — 실사 캐릭터는 사진이 여러 장이라 "Image N = 캐릭터" 매핑에 필요
        if isinstance(char_descs.get(char_id), dict):
            char_descs[char_id].setdefault("ref_images", []).append(len(ref_images))
        is_pr = char_descs.get(char_id, {}).get("is_photo_real", False) if isinstance(char_descs.get(char_id), dict) else False
        if is_pr:
            ref_labels.append(
                f"Character '{char_id}' ({name}) - REAL PERSON photograph. "
                f"Preserve exact face, body shape, age, skin tone, hairstyle and outfit"
            )
        else:
            ref_labels.append(f"Character '{char_id}' ({name}) - front reference sheet")

    # 장소+제품 등 뒤에 올 참조를 위한 슬롯 예약
    remaining = MAX_REF_IMAGES - len(ref_images) - reserved_slots

    for char_id, img_bytes, name, panel in expr_images:
        if remaining <= 0:
            logger.warning(
                "Ref image limit (%d): skipping expressions sheet for '%s'",
                MAX_REF_IMAGES, char_id,
            )
            break
        ref_images.append(img_bytes)
        ref_labels.append(
            f"Character '{char_id}' ({name}) - expression sheet, 2x3 grid: "
            f"smile, angry, sad, surprised, worried, neutral (top-left to bottom-right). "
            f"This cut's emotion maps to '{panel}' panel; draw ONE figure matching that expression, never the grid"
        )
        remaining -= 1

    return ref_images, ref_labels, char_descs


def _get_location_reference(episode_id: int, location_id: str, db: Session) -> tuple[bytes | None, str, bool]:
    """장소 레퍼런스 이미지 + 설명 + 사진 여부 로드.

    Returns:
        (image_bytes, description, is_photo)
        is_photo=True → 사용자 업로드 실사진 (프롬프트 강화 필요)
    """
    location = (
        db.query(Location)
        .filter(Location.episode_id == episode_id, Location.ref_key == location_id)
        .first()
    )
    if not location:
        return None, "", False

    # location_spec_en 우선, 없으면 한글 폴백 (기존 에피소드 호환)
    if location.location_spec_en:
        loc_desc = location.location_spec_en
        logger.info("Location '%s': spec=en", location.ref_key)
    else:
        loc_desc = f"{location.name}. {location.description or ''}"
        logger.info("Location '%s': spec=ko (fallback)", location.ref_key)

    # 변환본(일러스트화된 사진) 최우선
    if location.converted_photo_url:
        img_bytes = _load_image_bytes(location.converted_photo_url)
        if img_bytes:
            import logging
            logging.getLogger(__name__).warning(
                "Location '%s' ref: CONVERTED photo (%s, %d bytes)",
                location.ref_key, location.converted_photo_url, len(img_bytes),
            )
            return img_bytes, loc_desc, False  # 변환본은 이미 일러스트 → is_photo=False

    # 원본 사진은 컷 참조로 사용하지 않음 (보관·재변환 전용)
    # → AI 생성 레퍼런스로 폴백
    loc_img = db.query(LocationImage).filter(LocationImage.location_id == location.id).first()
    if loc_img:
        img_bytes = _load_image_bytes(loc_img.image_url)
        return img_bytes, loc_desc, False

    return None, loc_desc, False


async def generate_cut_image(
    cut: Cut,
    episode_id: int,
    project_id: int,
    user_id: int,
    db: Session,
    source: str | None = None,
    user_note: str | None = None,
    layout_ref_url: str | None = None,
    change_notes: str | None = None,
    hand_pose: dict | None = None,
) -> dict:
    """단일 컷의 이미지를 생성한다. 레퍼런스 주입 포함.

    layout_ref_url: (181) 장면 고치기 "지금 구도 유지" — 현재 컷 이미지를 이번 호출에만 레이아웃 참고로 첨부.
    None 이면 기존 경로와 동일.
    change_notes: 장면 고치기 칩 문장 + "이렇게 바꿔줘" 입력 → 프롬프트 첫 줄 아래 MUST-APPLY 블록. None 이면 동일.
    """
    # 에피소드 용도 확인 (onecut_ad는 GPT 고정 + 카피 렌더)
    _ep_for_purpose = db.query(Episode).filter(Episode.id == episode_id).first()
    _ep_purpose = get_purpose(_ep_for_purpose.gate_status) if _ep_for_purpose else "story"

    # 상세페이지: 섹션 = 컷 → 전용 경로 (템플릿 없는 원문 통째 프롬프트·GPT 고정·문장/효능 문구 검사)
    if _ep_purpose == "detail_page" and (cut.spec or {}).get("kind") == "detail_section":
        from app.detail.service import generate_detail_section
        return await generate_detail_section(
            cut, _ep_for_purpose, project_id, user_id, db, source=source, user_note=user_note,
        )

    # 실사 캐릭터 포함 에피소드 → GPT 어댑터
    # 제품 컷(has_product)도 GPT 기본 — Gemini는 라벨 뭉개짐 (scratch photoreal 10-28)
    # 광고 3종(onecut_ad·instatoon_ad·brand_series)은 모든 컷 GPT 기본 (story는 Gemini 유지)
    _is_ad_purpose = _ep_purpose in ("onecut_ad", "instatoon_ad", "brand_series")
    use_gpt = _episode_has_photo_real_char(episode_id, db)
    cut_has_product_flag = (cut.spec or {}).get("has_product", False)
    if cut_has_product_flag and not use_gpt:
        use_gpt = True
        logger.info("Cut %s: product cut → GPT adapter", cut.cut_id)
    if _is_ad_purpose and not use_gpt:
        use_gpt = True
        logger.info("Cut %s: %s → GPT adapter (ad purpose)", cut.cut_id, _ep_purpose)
    adapter = get_openai_image_adapter() if use_gpt else get_image_adapter()
    spec = cut.spec
    _is_explain_cut = spec.get("kind") == "explain"

    # 1. 캐릭터 레퍼런스 로드
    char_ids = [c.get("character_id") for c in spec.get("characters", []) if c.get("character_id")]
    # 제품 + 장소로 예약할 슬롯 수
    # 광고(instatoon_ad·brand_series)는 제품 등록 시 모든 컷에 제품 참조 → 항상 2슬롯 예약
    cut_has_product = spec.get("has_product", False)
    # 설명 컷: 제품 미등록이면 has_product 강제 해제 (에러 없이 캐릭터만)
    if _is_explain_cut and cut_has_product:
        from app.products.models import Product as _ProdCheck
        _has_real_product = db.query(_ProdCheck).filter(
            _ProdCheck.episode_id == episode_id, _ProdCheck.photo_url.isnot(None)
        ).first() is not None
        if not _has_real_product:
            cut_has_product = False
            logger.info("Cut %s explain: no product registered → has_product forced False", cut.cut_id)
    _ad_needs_product_ref = _is_ad_purpose and _ep_purpose != "onecut_ad"  # instatoon·brand만
    _reserved = 2 if (cut_has_product or _ad_needs_product_ref) else 1
    ref_images, ref_labels, char_descs = _get_character_references(
        episode_id, char_ids, db, cut_spec=spec, reserved_slots=_reserved
    )
    # 참조 추적 (generation_logs.refs 기록용)
    ref_tracking = [{"type": lbl.split(" - ")[0] if " - " in lbl else "char", "label": lbl} for lbl in ref_labels]

    # 1.5. 제품 레퍼런스
    # has_product 컷: 제품 clause(들고 있음·라벨) + 참조 이미지 (기존)
    # 광고 비has_product 컷: 타 포장 금지 clause + 참조 이미지 (가짜 병 방지)
    product_desc = ""
    product_ref_attached = False
    _should_attach_product = cut_has_product or _ad_needs_product_ref
    if _should_attach_product:
        from app.products.models import Product
        from app.prompts.product import build_product_clause, build_product_exclusion_clause
        products = db.query(Product).filter(
            Product.episode_id == episode_id, Product.photo_url.isnot(None)
        ).all()
        for prod in products:
            # 제품 참조 이미지: photo_url(실사) 우선, 없으면 sheet_url
            prod_url = prod.photo_url or prod.sheet_url
            if prod_url and len(ref_images) < MAX_REF_IMAGES:
                from app.image_util import composite_on_white
                prod_bytes = _load_image_bytes(prod_url)
                if prod_bytes:
                    # 투명 PNG면 흰 배경 합성
                    if prod.photo_url and prod_url == prod.photo_url:
                        prod_bytes = composite_on_white(prod_bytes)
                    ref_images.append(prod_bytes)
                    ref_labels.append(f"Product '{prod.name}' — reference photo, reproduce EXACTLY")
                    ref_tracking.append({"type": "product", "product_id": prod.id, "label": prod.name})
                    product_ref_attached = True
                    logger.info("Cut %s product_ref: attached (photo) product=%d", cut.cut_id, prod.id)
            # has_product 컷: 풀 clause (등장·라벨·크기), 비has_product 컷: 타 포장 금지만
            if cut_has_product:
                product_desc = build_product_clause(prod, anatomy_hint=(_ep_purpose in ("instatoon_ad", "brand_series")))
            else:
                product_desc = build_product_exclusion_clause(prod)
                logger.info("Cut %s: non-product cut with exclusion clause (ad purpose)", cut.cut_id)

    # 2. 장소 레퍼런스 로드 (샷 타입에 따라 이미지 첨부 여부 분기)
    location_id = spec.get("location_id")
    loc_ref, loc_desc, loc_is_photo = None, "", False
    loc_image_attached = False
    shot_type = spec.get("shot", "full")
    _TEXT_ONLY_SHOTS = frozenset({"bust", "close_up"})
    if location_id:
        loc_ref, loc_desc, loc_is_photo = _get_location_reference(episode_id, location_id, db)
        if loc_ref and shot_type not in _TEXT_ONLY_SHOTS:
            if len(ref_images) < MAX_REF_IMAGES:
                loc_ref = _downscale_image(loc_ref, max_long_side=768)
                ref_images.append(loc_ref)
                loc_image_attached = True
                if loc_is_photo:
                    ref_labels.append(
                        "Location reference photograph — use ONLY for spatial layout and furniture placement, "
                        "REDRAW everything in illustration style"
                    )
                else:
                    ref_labels.append("Location background reference — style guide only, do NOT reproduce as a separate image")
                ref_tracking.append({"type": "location", "label": location_id})
                logger.info("Cut %s location_ref: attached(768px) shot=%s", cut.cut_id, shot_type)
            else:
                logger.warning(
                    "Ref image limit (%d): skipping location '%s'",
                    MAX_REF_IMAGES, location_id,
                )
        else:
            logger.info("Cut %s location_ref: text_only shot=%s", cut.cut_id, shot_type)

    # 2.4. (181) 지금 구도 유지 — 현재 컷 이미지를 레이아웃 참고로 (이번 호출만, 참고 슬롯에 저장 안 함)
    _layout_ref_attached = None
    if layout_ref_url:
        _layout_ref_attached = _attach_layout_image(
            ref_images, ref_labels, ref_tracking, layout_ref_url, LAYOUT_KEEP_LABEL, "layout_keep", cut.cut_id)

    # 2.5. 참고 광고 레퍼런스 (follow_layout ON이면 이미지 첨부, 3순위)
    ref_ad_analysis = ""
    episode_for_refads = db.query(Episode).filter(Episode.id == episode_id).first()
    ref_ads = (episode_for_refads.gate_status or {}).get("reference_ads", [])
    for ra in ref_ads:
        note = (ra.get("analysis") or {}).get("note", "")
        if note:
            ref_ad_analysis += note + " "
        if ra.get("follow_layout") and ra.get("url"):
            _attach_layout_image(ref_images, ref_labels, ref_tracking, ra["url"], REF_AD_LABEL, "reference_ad", cut.cut_id)
    ref_ad_analysis = ref_ad_analysis.strip()

    # refs 추적 로그
    logger.info("Cut %s refs(%d/%d): %s",
                cut.cut_id, len(ref_images), MAX_REF_IMAGES,
                " | ".join(r.get("label", r.get("type", "?")) for r in ref_tracking))

    # 3. 스타일 프롬프트
    style = db.query(Style).filter(Style.episode_id == episode_id).first()
    style_prompt = style.prompt_snippet if style else STYLE_PRESETS["korean_webtoon"]["prompt"]

    # 4. 프로젝트 규칙 (AI Context Manager)
    episode = db.query(Episode).filter(Episode.id == episode_id).first()
    project_memory = db.query(ProjectMemory).filter(ProjectMemory.project_id == project_id).first()
    project_rules = project_memory.rules if project_memory else None

    # 4.5. 에피소드 비율 (컷 생성은 에피소드 비율 사용, 시트는 1:1 고정)
    ep_aspect_ratio = get_aspect_ratio(episode.gate_status)

    # 4.6. 형식↔비율 정합성 검증
    page_format = get_page_format(episode.gate_status)
    fmt_def = PAGE_FORMATS.get(page_format)
    if fmt_def and fmt_def["cell_ratio"] and ep_aspect_ratio != fmt_def["cell_ratio"]:
        raise ValueError(
            f"형식 '{page_format}'은 비율 '{fmt_def['cell_ratio']}'만 허용합니다 "
            f"(현재 비율: {ep_aspect_ratio})"
        )

    # 4.7. 연출 강도 (drama.py)
    from app.prompts.drama import resolve_level, normalize_emotion, build_drama_prompt
    drama_level = resolve_level(episode.gate_status, spec)
    # 첫 번째 캐릭터의 감정 기준(2인 이상이면 대표 감정)
    first_emotion = ""
    for ch in spec.get("characters", []):
        e = ch.get("emotion", "")
        if e and e != "neutral":
            first_emotion = e
            break
    if not first_emotion:
        first_emotion = spec.get("characters", [{}])[0].get("emotion", "neutral") if spec.get("characters") else "neutral"
    drama_category, drama_motions = normalize_emotion(first_emotion, spec.get("action", ""))
    # 흑백 스타일 판별
    is_bw = "monochrome" in style_prompt.lower() or "black and white" in style_prompt.lower()
    drama_extra = build_drama_prompt(drama_level, drama_category, drama_motions, is_photo_real=use_gpt, is_bw=is_bw)
    if drama_extra:
        logger.info("Cut %s drama: level=%s category=%s motions=%s", cut.cut_id, drama_level, drama_category, drama_motions)

    # 4.8. 설명 컷 프롬프트 (explain cut — kind=explain)
    explain_clause = ""
    _onecut_has_device = False  # 한 컷 광고 + 설명 장치 복합 모드
    if _is_explain_cut:
        _explain_device = spec.get("device", "zoom_inset")
        _explain_labels = spec.get("labels") or []
        _explain_compare = spec.get("compare", "")
        _explain_mechanism = spec.get("mechanism", "")
        _explain_elements = spec.get("elements") or []
        # palette: 제품 analyze 결과에서 가져옴 (products 테이블 description에 색 정보 포함)
        _explain_palette = []
        if _should_attach_product:
            from app.products.models import Product as _ProdModel
            _prods = db.query(_ProdModel).filter(
                _ProdModel.episode_id == episode_id, _ProdModel.photo_url.isnot(None)
            ).all()
            for _p in _prods:
                # description에서 color keywords 추출은 비용 — palette는 gate_status에 저장된 것 사용
                pass
            # gate_status의 idea_brief에 저장된 palette 참조
            _gs_for_palette = _ep_for_purpose.gate_status or {}
            _ib_palette = (_gs_for_palette.get("idea_brief") or {}).get("product_palette", [])
            if _ib_palette:
                _explain_palette = _ib_palette
        # 한 컷 광고 + 설명 장치: 카피 렌더와 결합, 제품 미등록 시 제품 문구 제거
        _onecut_has_device = _ep_purpose == "onecut_ad"
        _product_registered = product_ref_attached
        from app.prompts.explain import build_explain_clause
        explain_clause = build_explain_clause(
            _explain_device, _explain_labels,
            compare=_explain_compare,
            elements=_explain_elements,
            palette=_explain_palette,
            mechanism=_explain_mechanism,
            product_registered=_product_registered,
            allow_copy_text=_onecut_has_device,
        )
        if explain_clause:
            logger.info("Cut %s explain: device=%s labels=%s mechanism=%s elements=%d palette=%s onecut=%s",
                        cut.cut_id, _explain_device, _explain_labels, _explain_mechanism,
                        len(_explain_elements), _explain_palette, _onecut_has_device)
        # 한 컷 + 설명 장치: 캐릭터 포즈에 가이드 힌트 추가
        if _onecut_has_device:
            for ch in spec.get("characters", []):
                pose = ch.get("pose", "")
                if "guide" not in pose.lower() and "point" not in pose.lower():
                    ch["pose"] = (pose + ", guide gesture toward the panel").strip(", ")

    # 5. 프롬프트 조립 (Prompt Engine)
    # 참고 광고 분석 텍스트는 제품 설명 뒤에 삽입
    full_product_desc = product_desc
    if ref_ad_analysis:
        full_product_desc += (
            f" Reference ad mood/composition: {ref_ad_analysis}. "
            "Match the mood, colors, and composition described above. "
            "Do NOT reproduce any text, logo, or real person from references."
        )

    # 5.5. 카피 렌더 (헤드카피·서브카피를 그림에 직접)
    # onecut_ad: 모든 컷 (1컷뿐) — head+sub
    # instatoon_ad·brand_series: 첫 컷=hook_copy만, 마지막 컷=head+sub
    copy_clause = ""
    _copy_head = ""
    _copy_sub = ""
    _should_copy_render = False
    _is_hook_cut = False  # 훅 컷(1컷)은 hook_copy만 렌더
    if _ep_purpose == "onecut_ad":
        _should_copy_render = True
    elif _ep_purpose in ("instatoon_ad", "brand_series"):
        _cut_num = spec.get("cut_number", 0)
        _total_cuts_q = db.query(Cut).filter(Cut.episode_id == episode_id).count()
        if _cut_num == 1:
            _should_copy_render = True
            _is_hook_cut = True
            logger.info("Cut %s %s: hook copy render (cut 1/%d)", cut.cut_id, _ep_purpose, _total_cuts_q)
        elif _cut_num == _total_cuts_q:
            _should_copy_render = True
            logger.info("Cut %s %s: copy render (last cut %d/%d)", cut.cut_id, _ep_purpose, _cut_num, _total_cuts_q)

    if _should_copy_render:
        ib = get_idea_brief(_ep_for_purpose.gate_status) or {}
        copy_sel = ib.get("copy_selected", 0)
        copies = ib.get("copy_candidates", [])
        chosen = copies[copy_sel] if isinstance(copy_sel, int) and copy_sel < len(copies) else (copies[0] if copies else {})

        if _is_hook_cut:
            # 훅 컷: dialogue에서 headcopy 텍스트를 hook_copy로 사용 (대본이 생성한 문제 제기형)
            hook_text = ""
            for d in spec.get("dialogue", []):
                if d.get("bubble_style") == "headcopy":
                    hook_text = d.get("text", "")
                    break
            _copy_head = hook_text or chosen.get("head", "")
            _copy_sub = ""  # 훅 컷은 서브카피 없음
        else:
            _copy_head = chosen.get("head", "")
            _copy_sub = chosen.get("sub", "")

        copy_design = ib.get("copy_design")
        if _copy_head or _copy_sub:
            from app.prompts.copy_render import build_copy_clause
            copy_clause = build_copy_clause(_copy_head, _copy_sub, copy_design)
            # 한 컷 + 설명 장치 복합: copy_clause에서 "No other text" 제거 (끝 블록에서 통합 처리)
            if _onecut_has_device:
                copy_clause = copy_clause.replace(". No other text anywhere except the product's own label", "")
            logger.info("Cut %s copy_clause: head='%s' sub='%s' hook=%s design=%s onecut_device=%s",
                        cut.cut_id, _copy_head, _copy_sub, _is_hook_cut, copy_design, _onecut_has_device)

    # 5.6. 부연·CTA 줄 (extra_lines) — 카피가 렌더되는 컷에만
    _extra_lines = []
    if _should_copy_render and not _is_hook_cut:
        ib_for_el = get_idea_brief(_ep_for_purpose.gate_status) or {}
        _copy_obj = ib_for_el.get("copy", {})
        _extra_lines = _copy_obj.get("extra_lines", []) if isinstance(_copy_obj, dict) else []

    prompt = build_cut_prompt(
        cut_spec=apply_hand_pose(spec, hand_pose),  # 손 칩: 이번 호출만 포즈 우선 적용
        character_descs=char_descs,
        location_desc=loc_desc,
        style_prompt=style_prompt,
        project_rules=project_rules,
        loc_is_photo=loc_is_photo,
        loc_image_attached=loc_image_attached,
        aspect_ratio=ep_aspect_ratio,
        product_desc=full_product_desc,
        has_photo_real_char=use_gpt,
        extra_prompt=drama_extra,
        copy_clause=copy_clause,
        explain_clause=explain_clause if _is_explain_cut else "",
        explain_labels=spec.get("labels") if _is_explain_cut else None,
        copy_head=_copy_head,
        copy_sub=_copy_sub,
        extra_lines=_extra_lines if _extra_lines else None,
        user_note=user_note,
        is_ad_track=_ep_purpose in ("onecut_ad", "instatoon_ad", "brand_series", "detail_page"),
    )
    prompt = insert_change_notes(prompt, change_notes)

    # 최종 프롬프트 추적 (본문 해시 + 참조 라벨) — 프롬프트 diff 확인용, 호출 내용은 바꾸지 않음
    import hashlib as _hl
    logger.info("Cut %s prompt sha1=%s len=%d ref_labels=%s", cut.cut_id,
                _hl.sha1(prompt.encode("utf-8")).hexdigest()[:12], len(prompt), ref_labels)

    logger.info("prompt_rules cut=%s purpose=%s %s", cut.cut_id, _ep_purpose, rules_in_prompt(prompt))  # (221)

    # 6. 이미지 생성 (레퍼런스 주입 + 앵커링!)
    result = await adapter.generate_image(
        prompt=prompt,
        reference_images=ref_images if ref_images else None,
        reference_labels=ref_labels if ref_labels else None,
        seed=cut.seed,
        aspect_ratio=ep_aspect_ratio,
    )

    # 6.3. 카피 렌더 글자 검사 + 자동 재시도 1회 (onecut_ad, 0패킷)
    _copy_check_result = None
    _copy_retried = False
    if copy_clause and (_copy_head or _copy_sub):
        from app.prompts.copy_render import check_copy_text
        _copy_check_result = check_copy_text(result.image_bytes, _copy_head, _copy_sub, _extra_lines or None)
        logger.info("Cut %s copy_check: %s", cut.cut_id, _copy_check_result)

        _sub_ok = _copy_check_result.get("sub_ok", True) if _copy_sub else True  # 훅 컷: sub 없으면 skip
        if not (_copy_check_result.get("head_ok", True) and _sub_ok):
            # 불일치 → 자동 재시도 1회 (같은 프롬프트, 새 시드)
            logger.warning("Cut %s copy_check MISMATCH → retry once", cut.cut_id)
            _copy_retried = True
            try:
                result = await adapter.generate_image(
                    prompt=prompt,
                    reference_images=ref_images if ref_images else None,
                    reference_labels=ref_labels if ref_labels else None,
                    seed=None,  # 새 시드
                    aspect_ratio=ep_aspect_ratio,
                )
                _copy_check_result = check_copy_text(result.image_bytes, _copy_head, _copy_sub, _extra_lines or None)
                logger.info("Cut %s copy_check retry: %s", cut.cut_id, _copy_check_result)
            except Exception as e:
                logger.warning("Cut %s copy retry failed (using first result): %s", cut.cut_id, e)

    # 6.3.5. 설명 컷 라벨 글자 검사 + 자동 재시도 1회 (0패킷)
    _label_check_result = None
    _label_retried = False
    if _is_explain_cut and spec.get("labels"):
        _expected_labels = spec["labels"]
        from app.prompts.copy_render import check_copy_text as _check_labels
        # 개별 라벨 검사: 각 라벨을 head로 검사
        _label_detail = {}
        for _lbl in _expected_labels:
            _lbl_r = _check_labels(result.image_bytes, _lbl, "")
            _label_detail[_lbl] = _lbl_r.get("head_ok", True)
        _all_labels_ok = all(_label_detail.values())
        _label_check_result = {"labels": _label_detail, "all_ok": _all_labels_ok, "found_text": _lbl_r.get("found_text", "")}
        logger.info("Cut %s label_check: expected=%s result=%s", cut.cut_id, _expected_labels, _label_check_result)

        if not _all_labels_ok:
            logger.warning("Cut %s label_check MISMATCH → retry once", cut.cut_id)
            _label_retried = True
            try:
                result = await adapter.generate_image(
                    prompt=prompt,
                    reference_images=ref_images if ref_images else None,
                    reference_labels=ref_labels if ref_labels else None,
                    seed=None,
                    aspect_ratio=ep_aspect_ratio,
                )
                _label_detail = {}
                for _lbl in _expected_labels:
                    _lbl_r = _check_labels(result.image_bytes, _lbl, "")
                    _label_detail[_lbl] = _lbl_r.get("head_ok", True)
                _label_check_result = {"labels": _label_detail, "all_ok": all(_label_detail.values()), "found_text": _lbl_r.get("found_text", "")}
                logger.info("Cut %s label_check retry: %s", cut.cut_id, _label_check_result)
            except Exception as e:
                logger.warning("Cut %s label retry failed (using first result): %s", cut.cut_id, e)

    # 6.4. 손·팔 개수 비전 검사 + 자동 재시도 1회 (instatoon_ad·brand_series의 has_product 컷)
    _anatomy_check_result = None
    _anatomy_retried = False
    if cut_has_product and _ep_purpose in ("instatoon_ad", "brand_series"):
        from app.prompts.copy_render import check_anatomy
        _anatomy_check_result = check_anatomy(result.image_bytes)
        logger.info("Cut %s anatomy_check: %s", cut.cut_id, _anatomy_check_result)

        if not _anatomy_check_result.get("ok", True):
            logger.warning("Cut %s anatomy FAIL (hands=%s arms=%s) → retry once",
                           cut.cut_id, _anatomy_check_result.get("hands"), _anatomy_check_result.get("arms"))
            _anatomy_retried = True
            try:
                result = await adapter.generate_image(
                    prompt=prompt,
                    reference_images=ref_images if ref_images else None,
                    reference_labels=ref_labels if ref_labels else None,
                    seed=None,
                    aspect_ratio=ep_aspect_ratio,
                )
                _anatomy_check_result = check_anatomy(result.image_bytes)
                logger.info("Cut %s anatomy_check retry: %s", cut.cut_id, _anatomy_check_result)
                # 재시도 후 카피 검사도 다시 (카피 렌더 컷이면)
                if copy_clause and (_copy_head or _copy_sub):
                    _copy_check_result = check_copy_text(result.image_bytes, _copy_head, _copy_sub, _extra_lines or None)
            except Exception as e:
                logger.warning("Cut %s anatomy retry failed (using previous result): %s", cut.cut_id, e)

    # 6.5. 첫 이미지 생성 시 비율 잠금
    if not is_aspect_ratio_locked(episode.gate_status):
        episode.gate_status = lock_aspect_ratio(episode.gate_status)

    # 7. 저장
    version = (cut.version or 0) + 1
    filename = f"{cut.cut_id}_v{version}.png"
    url = upload_image(
        image_bytes=result.image_bytes,
        path_prefix=f"episodes/{episode_id}/cuts",
        filename=filename,
        mime_type=result.mime_type,
    )

    # 8. 컷 레코드 업데이트
    cut.prev_image_url = cut.image_url
    cut.image_url = url
    cut.seed = result.seed
    cut.version = version
    cut.status = "approved"

    # 말풍선 조판 (dialogue가 있으면 합성)
    from datetime import datetime, timezone
    from app.composition.service import compose_cut, RENDERER_VERSION
    dialogue = spec.get("dialogue", [])

    # 카피 렌더 컷: headcopy 레이어 제거 (그림에 직접 렌더됨)
    # onecut_ad: 전 컷, instatoon_ad: 첫/마지막 컷 (copy_clause가 있는 컷만)
    if copy_clause and _should_copy_render:
        def _is_copy_layer(d):
            if d.get("bubble_style") == "headcopy":
                return True
            if d.get("type") == "narration" and d.get("bubble_style") == "box" and _copy_sub and d.get("text", "").strip() == _copy_sub.strip():
                return True
            return False
        dialogue = [d for d in dialogue if not _is_copy_layer(d)]
        spec["dialogue"] = [d for d in spec.get("dialogue", []) if not _is_copy_layer(d)]
        logger.info("Cut %s onecut_ad: headcopy/subcopy layers removed from dialogue", cut.cut_id)

    composed_url = compose_cut(url, dialogue, episode_id, cut.cut_id, cut_spec=spec)
    cut.composed_image_url = composed_url
    cut.composed_renderer_version = RENDERER_VERSION
    cut.composed_at = datetime.now(timezone.utc)

    # generation 정보를 spec에도 기록
    updated_spec = dict(spec)
    used_refs = char_ids.copy()
    if location_id:
        used_refs.append(location_id)
    if product_ref_attached:
        used_refs.append("product")
    if style:
        used_refs.append(f"style:{style.preset_key}")

    gen_info = {
        "image_url": url,
        "previous_image_url": cut.prev_image_url,
        "seed": result.seed,
        "model": result.model,
        "used_references": used_refs,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "version": version,
    }
    # 카피 렌더 검사 결과 기록
    if _copy_check_result is not None:
        gen_info["copy_check"] = _copy_check_result
        gen_info["copy_retried"] = _copy_retried
        # (177) 글자 박스 — 부분 수정 겹침 판정용. 없으면 키 생략 → 휴리스틱 폴백
        if _copy_check_result.get("text_boxes"):
            gen_info["copy_text_boxes"] = _copy_check_result["text_boxes"]
    # 설명 컷 라벨 검사 결과 기록
    if _label_check_result is not None:
        gen_info["label_check"] = _label_check_result
        gen_info["label_retried"] = _label_retried
    # 손·팔 검사 결과 기록
    if _anatomy_check_result is not None:
        gen_info["anatomy_check"] = _anatomy_check_result
        gen_info["anatomy_retried"] = _anatomy_retried
    # 사용자 재생성 요청 문구 기록
    if user_note:
        gen_info["user_note"] = user_note
    # (181) 지금 구도 유지 요청 기록 (요청 없으면 키 없음)
    if change_notes:
        gen_info["change_notes"] = change_notes
    if hand_pose:
        gen_info["hand_pose"] = hand_pose
    if layout_ref_url:
        gen_info["layout_keep"] = {"source_url": layout_ref_url, "attached": bool(_layout_ref_attached)}
    updated_spec["generation"] = gen_info
    updated_spec["status"] = "approved"

    # 이미지 재생성 → motion 자동 삭제 (이미지 불일치 방지)
    if updated_spec.get("motion", {}).get("status") not in (None, "none"):
        from app.motion.service import _delete_video_files
        _delete_video_files(episode_id, cut.cut_id)
        updated_spec["motion"] = {"status": "none"}
        logger.info("Motion auto-deleted on image regen: cut=%s", cut.cut_id)

    cut.spec = updated_spec

    # 9. cut_asset_refs 재작성 (무효화 인덱스)
    # raw SQL DELETE 사용 (ORM DELETE는 MariaDB 시스템 버전 테이블에서 1020 에러 발생)
    from sqlalchemy import text
    db.execute(text("DELETE FROM cut_asset_refs WHERE cut_id = :cid"), {"cid": cut.cut_id})
    for char_id in char_ids:
        db.add(CutAssetRef(cut_id=cut.cut_id, episode_id=episode_id, asset_type="character", asset_ref=char_id))
    if location_id:
        db.add(CutAssetRef(cut_id=cut.cut_id, episode_id=episode_id, asset_type="location", asset_ref=location_id))
    if style:
        db.add(CutAssetRef(cut_id=cut.cut_id, episode_id=episode_id, asset_type="style", asset_ref=style.preset_key))

    # 10. generation_logs 기록 (회계)
    log = GenerationLog(
        cut_id=cut.cut_id,
        episode_id=episode_id,
        project_id=project_id,
        user_id=user_id,
        kind="cut",
        model=result.model,
        model_tier="gpt" if use_gpt else "flash",
        cost_usd=0.02,  # 실측 전 추정값
        credits_charged=0,  # legacy 크레딧 비활성화
        packets_charged=1,
        seed=result.seed,
        source=source,
    )
    db.add(log)
    db.flush()

    # 11. 패킷 차감 (3단계: 컷 1패킷)
    charge_packets(user_id, 1, "generation", log.id, db)

    # legacy 크레딧 차감 비활성화 (롤백 대비 코드 보존)
    # try:
    #     charge_generation(user_id, 2, log.id, db)
    # except Exception:
    #     pass

    return {
        "cut_id": cut.cut_id,
        "image_url": url,
        "version": version,
        "seed": result.seed,
    }


async def generate_all_cuts(
    episode_id: int,
    project_id: int,
    user_id: int,
    job_id: str,
    db: Session,
):
    """에피소드의 모든 pending 컷 이미지를 배치(5컷씩) 생성한다."""

    # cut_id 목록만 먼저 수집 (rollback 시 객체 참조 깨짐 방지)
    cut_ids = [
        c.cut_id for c in
        db.query(Cut.cut_id)
        .filter(Cut.episode_id == episode_id, Cut.status.in_(["pending", "invalidated", "regenerating"]))
        .order_by(Cut.cut_number)
        .all()
    ]

    total = len(cut_ids)

    # 패킷 사전 확인 (배치 전체 필요량 — 상세페이지 섹션은 2패킷)
    from app.packets.service import require_packets
    from app.workflow.gate import get_purpose as _get_purpose
    _ep = db.query(Episode).filter(Episode.id == episode_id).first()
    _pkt_per = 2 if _ep and _get_purpose(_ep.gate_status) == "detail_page" else 1
    require_packets(user_id, total * _pkt_per, db)
    logger.warning("generate_all_cuts START: episode=%s, total=%s, cut_ids=%s", episode_id, total, cut_ids)
    results = []
    failed_cuts = []
    consecutive_failures = 0
    done = 0

    # 5컷씩 배치 처리
    for batch_start in range(0, total, BATCH_SIZE):
        batch_ids = cut_ids[batch_start:batch_start + BATCH_SIZE]

        for cut_id in batch_ids:
            # 매번 DB에서 fresh하게 로드 (rollback 후에도 안전)
            cut = db.query(Cut).filter(Cut.cut_id == cut_id).first()
            if not cut:
                done += 1
                continue

            cut.status = "regenerating"
            db.flush()

            try:
                logger.warning("Generating cut %s ...", cut_id)
                result = await generate_cut_image(cut, episode_id, project_id, user_id, db)
                logger.warning("Cut %s SUCCESS: image_url=%s", cut_id, result.get("image_url"))
                results.append(result)
                consecutive_failures = 0
            except Exception as e:
                logger.error("Cut %s FAILED: %s", cut_id, e, exc_info=True)
                db.rollback()
                # rollback 후 cut을 다시 로드해서 상태 복구
                cut = db.query(Cut).filter(Cut.cut_id == cut_id).first()
                if cut:
                    cut.status = "pending"
                    db.commit()
                results.append({"cut_id": cut_id, "error": user_facing_error(e), "error_code": error_code(e)})
                failed_cuts.append(cut_id)
                consecutive_failures += 1

                # 연속 5회 실패 시 조기 종료
                if consecutive_failures >= 5:
                    job = get_job(job_id)
                    if job:
                        job.failed = failed_cuts
                    update_job(job_id, progress={"done": done + len(batch_ids), "total": total})
                    return {"cuts": results, "total": total, "failed": failed_cuts, "early_stop": True}

            done += 1

        # 배치 완료 시 진행률 갱신 + DB 커밋 (중간 저장)
        logger.warning("Batch commit: done=%s, total=%s", done, total)
        update_job(job_id, progress={"done": done, "total": total})
        try:
            db.commit()
            logger.warning("Batch commit SUCCESS")
        except Exception as e:
            logger.error("Batch commit FAILED: %s", e, exc_info=True)
            db.rollback()

    # 최종 상태: 실패 목록을 job에 기록
    job = get_job(job_id)
    if job:
        job.failed = failed_cuts

    logger.warning("generate_all_cuts DONE: total=%s, failed=%s", total, failed_cuts)
    return {"cuts": results, "total": total, "failed": failed_cuts}
