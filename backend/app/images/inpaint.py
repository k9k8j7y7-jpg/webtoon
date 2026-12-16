"""(166) 한 컷 부분 수정 — 네모 1개 마스크 인페인팅 (GPT images.edit + mask).

흐름: 현재 이미지 + 마스크(네모 안 투명) → GPT edit → 결과를 네모 안에만 합성(가장자리 페더)
      → 새 버전 저장(prev_image_url = 이전, 되돌리기 동일) → 말풍선 재조판
      → 글자 영역과 겹치면 copy_render 검사 → generation_logs(source=inpaint) + 1패킷 차감.
과금: 성공 시에만 차감(기존 생성 경로와 같은 '실패 미차감' 규칙). 실패는 예외로 끝나 차감 없음.
프롬프트: 영어 고정 문구 + 스타일·캐릭터 영문(appearance_en) + 사용자 메모(한글 그대로, 지시서 허용).
"""

import io
import logging
from datetime import datetime, timezone

from PIL import Image, ImageChops, ImageDraw, ImageFilter

from app.prompts.safety_rules import cut_rules, rules_in_prompt
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

MIN_SIDE = 0.08   # 네모 한 변 최소 8%
MAX_SIDE = 0.60   # 네모 한 변 최대 60%
FEATHER_PX = 10   # 합성 가장자리 부드럽게 (네모 안쪽으로만)
# 저장된 글자 박스가 없을 때 카피 영역 휴리스틱 (상단 30%·하단 20%)
COPY_TOP = 0.30
COPY_BOTTOM = 0.20

_GPT_SIZES = [(1024, 1024), (1024, 1536), (1536, 1024)]

INPAINT_INSTRUCTION = (
    "Repaint only the masked region so it blends seamlessly; "
    "keep everything outside the mask pixel-identical. "
)
HAND_HINT = "anatomically correct hands, five fingers, natural wrist"
_HAND_WORDS = ("손", "손가락", "손목", "hand", "finger")


def validate_box(box: dict) -> dict:
    """정규화 박스 검증. 실패 시 ValueError(한글 메시지)."""
    try:
        x, y, w, h = (float(box[k]) for k in ("x", "y", "w", "h"))
    except Exception:
        raise ValueError("고칠 부분을 다시 그려 주세요")
    if not (0 <= x < 1 and 0 <= y < 1 and w > 0 and h > 0 and x + w <= 1.0001 and y + h <= 1.0001):
        raise ValueError("고칠 부분이 그림 밖으로 나갔어요")
    if w < MIN_SIDE or h < MIN_SIDE:
        raise ValueError("고칠 부분을 조금 더 크게 잡아 주세요")
    if w > MAX_SIDE or h > MAX_SIDE:
        raise ValueError("고칠 부분이 너무 커요 — 전체를 바꾸려면 다시 그리기를 써 주세요")
    return {"x": x, "y": y, "w": min(w, 1 - x), "h": min(h, 1 - y)}


def text_boxes_of(spec: dict) -> list[dict] | None:
    """(177) 저장된 글자 박스 — 생성 로그(spec.generation.copy_text_boxes). 옛 이미지는 None."""
    boxes = (spec.get("generation") or {}).get("copy_text_boxes")
    return boxes if isinstance(boxes, list) and boxes else None


def overlaps_copy_area(box: dict, text_boxes: list[dict] | None = None) -> bool:
    """네모가 카피 글자 영역과 실제로 교차하는지. 저장된 글자 박스가 있으면 그걸로만, 없으면(옛 이미지) 휴리스틱."""
    bx2, by2 = box["x"] + box["w"], box["y"] + box["h"]
    if text_boxes:
        for t in text_boxes:
            if box["x"] < t["x"] + t["w"] and t["x"] < bx2 and box["y"] < t["y"] + t["h"] and t["y"] < by2:
                return True
        return False
    return box["y"] < COPY_TOP or by2 > 1 - COPY_BOTTOM


def _canvas_for(w: int, h: int) -> tuple[int, int]:
    """원본을 담을 수 있는 GPT 크기(같은 방향, 가장 작은 것)."""
    fits = [s for s in _GPT_SIZES if s[0] >= w and s[1] >= h]
    if fits:
        return min(fits, key=lambda s: s[0] * s[1])
    # 원본이 더 크면 비율 유지 축소 후 담는다 (호출부에서 처리)
    return max(_GPT_SIZES, key=lambda s: min(s[0] / w, s[1] / h))


def build_inputs(image_bytes: bytes, box: dict) -> dict:
    """GPT edit 입력(캔버스 이미지·마스크)과 되돌림 정보."""
    src = Image.open(io.BytesIO(image_bytes)).convert("RGBA")
    W, H = src.size
    cw, ch = _canvas_for(W, H)
    scale = min(1.0, cw / W, ch / H)
    sw, sh = int(round(W * scale)), int(round(H * scale))
    scaled = src if scale == 1.0 else src.resize((sw, sh), Image.LANCZOS)
    ox, oy = (cw - sw) // 2, (ch - sh) // 2

    canvas = Image.new("RGBA", (cw, ch), (255, 255, 255, 255))
    canvas.paste(scaled, (ox, oy))

    # 마스크: 불투명 = 유지, 투명 = 다시 그림
    mask = Image.new("RGBA", (cw, ch), (0, 0, 0, 255))
    px = (ox + int(box["x"] * sw), oy + int(box["y"] * sh),
          ox + int((box["x"] + box["w"]) * sw), oy + int((box["y"] + box["h"]) * sh))
    ImageDraw.Draw(mask).rectangle(px, fill=(0, 0, 0, 0))

    def _png(im):
        b = io.BytesIO(); im.save(b, format="PNG"); return b.getvalue()

    return {
        "canvas_png": _png(canvas), "mask_png": _png(mask), "size": f"{cw}x{ch}",
        "orig": src, "orig_size": (W, H), "scaled_size": (sw, sh), "offset": (ox, oy),
    }


def composite(orig: Image.Image, edited_png: bytes, inputs: dict, box: dict) -> tuple[bytes, dict]:
    """편집 결과에서 원본 영역을 잘라 원본 크기로 되돌리고, 네모 안에만 합성.

    Returns: (png bytes, stats) — stats.raw_outside_diff_pct = 모델이 네모 밖을 바꾼 비율(합성 전),
             stats.final_outside_diff_pct = 최종 이미지의 네모 밖 차이(합성 후, 0이어야 정상).
    """
    W, H = inputs["orig_size"]
    sw, sh = inputs["scaled_size"]
    ox, oy = inputs["offset"]
    ed = Image.open(io.BytesIO(edited_png)).convert("RGBA")
    cw, ch = map(int, inputs["size"].split("x"))
    if ed.size != (cw, ch):
        ed = ed.resize((cw, ch), Image.LANCZOS)
    ed = ed.crop((ox, oy, ox + sw, oy + sh))
    if (sw, sh) != (W, H):
        ed = ed.resize((W, H), Image.LANCZOS)

    x0, y0 = int(box["x"] * W), int(box["y"] * H)
    x1, y1 = int((box["x"] + box["w"]) * W), int((box["y"] + box["h"]) * H)

    # 합성 전 — 모델이 네모 밖을 얼마나 바꿨나 (채널 차 > 8 인 픽셀 비율)
    outside = Image.new("L", (W, H), 255)
    ImageDraw.Draw(outside).rectangle((x0, y0, x1, y1), fill=0)
    raw_pct = _diff_pct(orig, ed, outside)

    # 네모 안쪽으로만 페더된 알파 마스크
    alpha = Image.new("L", (W, H), 0)
    f = FEATHER_PX
    ImageDraw.Draw(alpha).rectangle((x0 + f, y0 + f, x1 - f, y1 - f), fill=255)
    alpha = alpha.filter(ImageFilter.GaussianBlur(f / 2))
    inner = Image.new("L", (W, H), 0)
    ImageDraw.Draw(inner).rectangle((x0, y0, x1, y1), fill=255)
    alpha = ImageChops.multiply(alpha, inner)  # 네모 밖은 0 보장

    out = Image.composite(ed, orig, alpha).convert("RGB")
    final_pct = _diff_pct(orig.convert("RGB"), out, outside)
    buf = io.BytesIO(); out.save(buf, format="PNG")
    return buf.getvalue(), {"raw_outside_diff_pct": raw_pct, "final_outside_diff_pct": final_pct}


def _diff_pct(a: Image.Image, b: Image.Image, region: Image.Image) -> float:
    d = ImageChops.difference(a.convert("RGB"), b.convert("RGB")).convert("L")
    changed = d.point(lambda v: 255 if v > 8 else 0)
    changed = ImageChops.multiply(changed, region)
    total = region.histogram()[255] or 1
    return round(changed.histogram()[255] * 100.0 / total, 3)


def build_prompt(style_prompt: str, appearances: list[str], note: str | None, has_product: bool = False) -> str:
    parts = [INPAINT_INSTRUCTION.strip(), f"Style: {style_prompt}."]
    apps = [a for a in appearances if a]
    if apps:
        parts.append("Characters in this image: " + " | ".join(apps) + ".")
    parts.append("Do not add any new text, letters or logos.")
    parts.append(cut_rules(has_product) + ".")  # (221) 제품 등록 작품은 제품 라벨 예외
    if note:
        parts.append(f"Fix request: {note}")
    if not note or any(w in note.lower() for w in _HAND_WORDS):
        parts.append(HAND_HINT + ".")
    return " ".join(parts)


async def run_inpaint(cut_id: str, box: dict, note: str | None, user_id: int, db: Session,
                      force_error: bool = False) -> dict:
    """백그라운드 잡 본체. 예외면 아무것도 저장·차감하지 않는다."""
    from app.storyboard.models import Cut
    from app.projects.models import Episode
    from app.styles.models import Style, STYLE_PRESETS
    from app.characters.models import Character, EpisodeCharacter
    from app.products.models import Product
    from app.images.service import _load_image_bytes
    from app.storage import upload_image
    from app.adapters.openai_image import get_openai_image_adapter
    from app.composition.service import compose_cut, RENDERER_VERSION
    from app.storyboard.models import GenerationLog
    from app.packets.service import charge_packets
    from app.workflow.gate import get_idea_brief
    from app.costs.recorder import set_api_purpose, set_api_user, set_api_episode

    cut = db.query(Cut).filter(Cut.cut_id == cut_id).first()
    episode = db.query(Episode).filter(Episode.id == cut.episode_id).first()
    set_api_purpose("inpaint"); set_api_user(user_id); set_api_episode(episode.id)

    before_url = cut.image_url
    img_bytes = _load_image_bytes(before_url)
    if not img_bytes:
        raise RuntimeError("이미지를 찾을 수 없어요")

    style = db.query(Style).filter(Style.episode_id == episode.id).first()
    style_prompt = style.prompt_snippet if style else STYLE_PRESETS["korean_webtoon"]["prompt"]
    chars = (db.query(Character).join(EpisodeCharacter, EpisodeCharacter.character_id == Character.id)
             .filter(EpisodeCharacter.episode_id == episode.id).all())
    has_product = db.query(Product.id).filter(Product.episode_id == episode.id).first() is not None
    prompt = build_prompt(style_prompt, [c.appearance_en or "" for c in chars], note, has_product)
    logger.info("prompt_rules inpaint cut=%s %s", cut_id, rules_in_prompt(prompt))

    inputs = build_inputs(img_bytes, box)
    if force_error:
        raise RuntimeError("forced inpaint failure (test)")
    result = await get_openai_image_adapter().edit_with_mask(
        inputs["canvas_png"], inputs["mask_png"], prompt, inputs["size"])
    out_png, stats = composite(inputs["orig"], result.image_bytes, inputs, box)
    logger.info("Cut %s inpaint box=%s stats=%s", cut_id, box, stats)

    # 저장 — 새 버전 (되돌리기 = 기존 revert 그대로)
    version = (cut.version or 0) + 1
    url = upload_image(image_bytes=out_png, path_prefix=f"episodes/{episode.id}/cuts",
                       filename=f"{cut.cut_id}_v{version}.png", mime_type="image/png")
    cut.prev_image_url = cut.image_url
    cut.image_url = url
    cut.version = version

    spec = dict(cut.spec or {})
    composed_url = compose_cut(url, spec.get("dialogue", []), episode.id, cut.cut_id, cut_spec=spec)
    cut.composed_image_url = composed_url
    cut.composed_renderer_version = RENDERER_VERSION
    cut.composed_at = datetime.now(timezone.utc)

    gen = dict(spec.get("generation") or {})
    gen.update({
        "image_url": url, "previous_image_url": cut.prev_image_url, "version": version,
        "model": result.model, "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": "inpaint",
        "inpaint": {"box": box, "note": note or "", **stats},
    })
    gen.pop("copy_retried", None)

    # 글자 영역과 겹칠 때만 카피 검사 재실행
    overlap = overlaps_copy_area(box, text_boxes_of(spec))
    if overlap:
        ib = get_idea_brief(episode.gate_status) or {}
        copies = ib.get("copy_candidates") or []
        sel = ib.get("copy_selected", 0)
        chosen = copies[sel] if isinstance(sel, int) and 0 <= sel < len(copies) else (copies[0] if copies else {})
        if chosen.get("head") or chosen.get("sub"):
            from app.prompts.copy_render import check_copy_text
            el = (ib.get("copy") or {}).get("extra_lines") if isinstance(ib.get("copy"), dict) else None
            gen["copy_check"] = check_copy_text(out_png, chosen.get("head", ""), chosen.get("sub", ""), el or None)
            if gen["copy_check"].get("text_boxes"):  # 글자가 움직였을 수 있으니 새 박스로 갱신
                gen["copy_text_boxes"] = gen["copy_check"]["text_boxes"]
    gen["inpaint"]["copy_overlap"] = overlap
    spec["generation"] = gen
    cut.spec = spec

    # 회계 + 1패킷 (원장 reason=generation, 로그 source=inpaint → 내역 "부분 수정")
    log = GenerationLog(
        cut_id=cut.cut_id, episode_id=episode.id, project_id=episode.project_id, user_id=user_id,
        kind="cut", model=result.model, model_tier="gpt", cost_usd=0.02, credits_charged=0,
        packets_charged=1, seed=0, source="inpaint",
    )
    db.add(log)
    db.flush()
    charge_packets(user_id, 1, "generation", log.id, db)
    db.commit()
    return {"cut_id": cut.cut_id, "image_url": url, "previous_image_url": cut.prev_image_url,
            "version": version, "copy_overlap": overlap, **stats}
