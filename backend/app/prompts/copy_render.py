"""카피 렌더 프롬프트 + 비전 검사 — build_copy_clause · check_copy_text · check_anatomy 단일 진입점.

광고 에피소드: 헤드카피·서브카피를 이미지 안에 직접 디자인으로 렌더하도록
프롬프트를 조립한다. has_product 컷은 손·팔 개수 비전 검사도 수행한다.
"""

# 글씨체별 스타일 지시
_FONT_STYLES = {
    "handwritten": "brush calligraphy style, energetic strokes",
    "bold_gothic": "bold sans-serif, high contrast",
    "clean_gothic": "clean light sans-serif",
}

# 위치별 배치 지시
_POSITION_STYLES = {
    "auto": "place the text in the natural empty space away from the face and product",
    "top": "place the headline text in the top third of the image",
    "bottom": "place the headline text in the bottom third of the image",
}


def build_copy_clause(
    head: str,
    sub: str,
    copy_design: dict | None = None,
) -> str:
    """헤드카피·서브카피 → 컷 프롬프트에 주입할 카피 렌더 지시 문자열.

    copy_design: {font, position, emphasis} — 없으면 기본값 사용.
    """
    if not head and not sub:
        return ""

    design = copy_design or {}
    font = design.get("font", "handwritten")
    position = design.get("position", "auto")
    emphasis = design.get("emphasis")  # 배열 or 문자열 or None

    parts = []

    # 공통: 한글 카피를 그림의 일부로 디자인
    head_part = f"the Korean headline '{head}'" if head else ""
    sub_part = f"the subline '{sub}'" if sub else ""
    copy_text = " and ".join(filter(None, [head_part, sub_part]))

    parts.append(
        f"Render {copy_text} as part of the artwork, integrated like a professional ad poster. "
        f"Spell every Korean character exactly — even one wrong character is a failure. "
        f"No other text anywhere except the product's own label"
    )

    # 글씨체
    font_style = _FONT_STYLES.get(font, _FONT_STYLES["handwritten"])
    parts.append(f"Text style: {font_style}")

    # 위치
    pos_style = _POSITION_STYLES.get(position, _POSITION_STYLES["auto"])
    parts.append(pos_style)

    # 강조 단어 (배열 또는 단일 문자열)
    if emphasis:
        words = emphasis if isinstance(emphasis, list) else [emphasis]
        words = [w for w in words if w]
        if words:
            joined = "' and '".join(words)
            parts.append(f"Emphasize the word(s) '{joined}' with an accent color")
        else:
            parts.append("You may accent one key word with a contrasting color")
    else:
        parts.append("You may accent one key word with a contrasting color")

    return ". ".join(parts)


_BOX_ROLES = ("head", "sub", "extra", "cta")
_BOX_PAD = 0.01  # 글자 테두리·그림자 여유


def normalize_text_boxes(raw) -> list[dict]:
    """(177) 비전 응답 text_boxes({role,ymin,xmin,ymax,xmax} 0~1000) → [{role,x,y,w,h}] 0~1 정규화.

    형식이 틀린 항목은 버린다. 박스가 하나도 없으면 [] (호출부는 옛 휴리스틱으로 폴백).
    """
    out = []
    if not isinstance(raw, list):
        return out
    for t in raw:
        try:
            ymin, xmin, ymax, xmax = (float(t[k]) for k in ("ymin", "xmin", "ymax", "xmax"))
        except Exception:
            continue
        scale = 1000.0 if max(ymin, xmin, ymax, xmax) > 1.5 else 1.0
        y0, x0 = max(0.0, min(ymin, ymax) / scale - _BOX_PAD), max(0.0, min(xmin, xmax) / scale - _BOX_PAD)
        y1, x1 = min(1.0, max(ymin, ymax) / scale + _BOX_PAD), min(1.0, max(xmin, xmax) / scale + _BOX_PAD)
        if x1 - x0 <= 0.005 or y1 - y0 <= 0.005:
            continue
        role = t.get("role") if t.get("role") in _BOX_ROLES else "extra"
        out.append({"role": role, "x": round(x0, 4), "y": round(y0, 4),
                    "w": round(x1 - x0, 4), "h": round(y1 - y0, 4)})
    return out


def _check_schema(n_extra: int) -> dict:
    """check_copy_text 구조화 출력 스키마 (extra_{i}_ok 는 부연 줄 수만큼)."""
    box = {"type": "OBJECT", "properties": {
        "role": {"type": "STRING", "enum": list(_BOX_ROLES)},
        "ymin": {"type": "INTEGER"}, "xmin": {"type": "INTEGER"},
        "ymax": {"type": "INTEGER"}, "xmax": {"type": "INTEGER"}},
        "required": ["role", "ymin", "xmin", "ymax", "xmax"]}
    props = {
        "found_text": {"type": "STRING"},
        "head_ok": {"type": "BOOLEAN"},
        "sub_ok": {"type": "BOOLEAN"},
        "brand_logo": {"type": "BOOLEAN"},
        "brand_logo_where": {"type": "STRING"},
        "text_boxes": {"type": "ARRAY", "items": box},
    }
    for i in range(n_extra):
        props[f"extra_{i}_ok"] = {"type": "BOOLEAN"}
    return {"type": "OBJECT", "properties": props,
            "required": ["found_text", "head_ok", "sub_ok", "brand_logo", "text_boxes"]}


def check_copy_text(
    image_bytes: bytes,
    expected_head: str,
    expected_sub: str,
    extra_lines: list[dict] | None = None,
) -> dict:
    """생성된 이미지의 카피 텍스트를 비전으로 검사한다.

    Returns: {head_ok: bool, sub_ok: bool, found_text: str, extra_ok: list[bool],
              brand_logo, brand_logo_where, text_boxes: [{role,x,y,w,h}] 0~1 (177)}
    검사 자체 실패(타임아웃 등)면 head_ok=True, sub_ok=True 반환 (통과 처리).
    """
    try:
        import time as _time
        from google.genai import types
        from app.adapters.gemini import get_client, AI_TOKENS_SHORT, parse_ai_json

        client = get_client()
        _el_checks = ""
        if extra_lines:
            for i, el in enumerate(extra_lines):
                txt = el.get("text", "")
                if txt:
                    _el_checks += f', "extra_{i}_ok": true/false (does it contain exactly \'{txt}\'?)'
        prompt = (
            "Read ALL Korean text visible in this image. Return JSON: "
            '{"found_text": "exact text you see", '
            f'"head_ok": true/false (does the image contain exactly \'{expected_head}\'?), '
            f'"sub_ok": true/false (does the image contain exactly \'{expected_sub}\'?)'
            f"{_el_checks}"
            ', "brand_logo": true/false (is any real-world brand logo or trademark visible, '
            "e.g. Nike swoosh, Adidas stripes, on clothing, shoes, bags, bottles, equipment or signs? "
            "The advertised product's own label does not count), "
            '"brand_logo_where": "where and which logo, empty if none", '
            '"text_boxes": [{"role": "head|sub|extra|cta", "ymin": int, "xmin": int, "ymax": int, "xmax": int}] '
            "(one tight bounding box per rendered copy text block — headline, subline, extra note, "
            "call-to-action — edges normalized 0-1000 from the top-left corner, ymin<ymax and xmin<xmax; "
            "exclude speech bubbles and the product's own label; empty list if no such text)"
            "}. "
            "Compare character by character. A single wrong character means false. ONLY JSON."
        )
        _t0 = _time.time()
        resp = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=[
                types.Part.from_bytes(data=image_bytes, mime_type="image/jpeg"),
                prompt,
            ],
            config=types.GenerateContentConfig(
                temperature=0.1,
                max_output_tokens=AI_TOKENS_SHORT,
                # (177) 박스 배열만 돌려주는 감지 모드 응답 방지 — 객체 형식 강제
                response_mime_type="application/json",
                response_schema=_check_schema(len(extra_lines or [])),
            ),
        )
        _dur = int((_time.time() - _t0) * 1000)
        try:
            from app.costs.recorder import record_api_call
            _u = {}
            _usage = getattr(resp, "usage_metadata", None)
            if _usage:
                _u["tokens_in"] = getattr(_usage, "prompt_token_count", 0) or 0
                _u["tokens_out"] = getattr(_usage, "candidates_token_count", 0) or 0
            record_api_call(provider="gemini", model="gemini-2.5-flash", kind="vision", purpose="check", units=_u, duration_ms=_dur)
        except Exception:
            pass
        result = parse_ai_json(resp.text)
        if isinstance(result, list):  # 스키마 무시 대비: [ {객체} ] 이면 꺼내고, 아니면 박스 배열로 본다
            result = result[0] if result and isinstance(result[0], dict) and "head_ok" in result[0] else {"text_boxes": result}
        _extra_ok = []
        if extra_lines:
            for i, el in enumerate(extra_lines):
                if el.get("text"):
                    _extra_ok.append(bool(result.get(f"extra_{i}_ok", True)))
        return {
            "head_ok": bool(result.get("head_ok", True)),
            "sub_ok": bool(result.get("sub_ok", True)),
            "found_text": result.get("found_text", ""),
            "extra_ok": _extra_ok,
            "brand_logo": bool(result.get("brand_logo", False)),
            "brand_logo_where": (result.get("brand_logo_where") or "") if result.get("brand_logo") else "",
            "text_boxes": normalize_text_boxes(result.get("text_boxes")),
        }
    except Exception as e:
        import logging
        logging.getLogger(__name__).warning("copy text check failed (pass-through): %s", e)
        return {"head_ok": True, "sub_ok": True, "found_text": f"check_error: {e}", "extra_ok": [],
                "brand_logo": False, "brand_logo_where": "", "text_boxes": []}


def check_anatomy(image_bytes: bytes) -> dict:
    """생성된 이미지의 손·팔 개수를 비전으로 검사한다.

    Returns: {hands: int, arms: int, ok: bool}
    hands>2 또는 arms>2 → ok=False.
    검사 실패(타임아웃 등)면 ok=True 반환 (통과 처리).
    """
    try:
        import time as _time
        from google.genai import types
        from app.adapters.gemini import get_client, AI_TOKENS_SHORT, parse_ai_json

        client = get_client()
        prompt = (
            "Count the number of human hands and human arms visible in this illustration. "
            "Include partial hands/arms that are cut off by the frame. "
            'Return JSON only: {"hands": <int>, "arms": <int>}. '
            "ONLY JSON, no other text."
        )
        _t0 = _time.time()
        resp = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=[
                types.Part.from_bytes(data=image_bytes, mime_type="image/jpeg"),
                prompt,
            ],
            config=types.GenerateContentConfig(
                temperature=0.1,
                max_output_tokens=AI_TOKENS_SHORT,
            ),
        )
        _dur = int((_time.time() - _t0) * 1000)
        try:
            from app.costs.recorder import record_api_call
            _u = {}
            _usage = getattr(resp, "usage_metadata", None)
            if _usage:
                _u["tokens_in"] = getattr(_usage, "prompt_token_count", 0) or 0
                _u["tokens_out"] = getattr(_usage, "candidates_token_count", 0) or 0
            record_api_call(provider="gemini", model="gemini-2.5-flash", kind="vision", purpose="check", units=_u, duration_ms=_dur)
        except Exception:
            pass
        result = parse_ai_json(resp.text)
        hands = int(result.get("hands", 2))
        arms = int(result.get("arms", 2))
        return {"hands": hands, "arms": arms, "ok": hands <= 2 and arms <= 2}
    except Exception as e:
        import logging
        logging.getLogger(__name__).warning("anatomy check failed (pass-through): %s", e)
        return {"hands": 0, "arms": 0, "ok": True, "error": str(e)}
