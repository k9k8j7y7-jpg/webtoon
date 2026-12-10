"""손님 후기로 시작하기 — 실제 고객 후기 1개 → 인스타툰 4컷 재구성 (지시서-마케팅리포트 3).

scratch(docs/조사-마케팅리포트.md 리뷰 웹툰 A·B) 스키마 + 이모지 금지·리뷰 밖 금지·금지어 대체·헤드 15자.
note "실제 고객 후기를 바탕으로 재구성했어요"는 코드에서 고정(모델 출력 무시).
"""

import re

from app.prompts.ad_banned_words import BANNED, find, prompt_block, scrub
from app.prompts.marketing_report import strip_emoji, _walk_strip

REVIEW_NOTE = "실제 고객 후기를 바탕으로 재구성했어요"
BEATS = ["고민", "계기", "변화", "만족"]
MAX_REVIEW_CHARS = 1500
HOOK_MAX = 15
HEAD_MAX = 15
_BANNED_TO = {label: to for _, label, to in BANNED}

SYSTEM_PROMPT = f"""\
너는 이지툰의 리뷰 웹툰 작가다. 실제 고객 후기 1개를 인스타툰 4컷으로 재구성한다.

## 반드시 지킬 것
- 후기에 있는 내용만 쓴다. 후기에 없는 효능·수치·사건·감정·사용 기간·가격·사람을 만들지 않는다.
- 장면(scene)의 배경·소품·표정 묘사는 연출로 허용하지만, 후기에 없는 '사실'(결과·기간·가격·동행인)은 넣지 않는다.
- 대사(line)는 후기 속 말투·표현을 살려 쓴다. 후기에 없는 감탄·결과를 지어내지 않는다.
- 의료·질병 치료 표현은 대사·카피에 쓰지 않는다(아래 금지어 표).
- 후기에 없는 내용을 넣었다면 not_in_review에 스스로 적는다(없으면 빈 배열).
- 캐릭터는 후기 작성자 1명. 고객 이름·아이디는 쓰지 않는다.
- 이모지·이모티콘·특수 기호(😊✨★♥ 등)를 쓰지 않는다. 문장부호(… ! ? ~)만 쓴다.
- 컷 4개의 beat는 순서대로 고민, 계기, 변화, 만족.
- line은 대사 1줄(20자 안팎). hook은 1컷 위 훅 카피(15자 이내, 문제 제기형).
- head는 마지막 컷 헤드카피(15자 이내), sub는 서브카피(25자 이내). hook과 head는 다른 문장.

{prompt_block("banned")}
## 출력
설명·마크다운 없이 JSON만:
{{"review_text":"(이미지로 받은 경우에만) 캡처 속 후기 본문 원문 그대로, 이름·아이디·날짜·옵션 제외",
 "hook":"", "cuts":[{{"beat":"고민","scene":"장면 설명","line":"대사 1줄"}},{{"beat":"계기","scene":"","line":""}},{{"beat":"변화","scene":"","line":""}},{{"beat":"만족","scene":"","line":""}}],
 "head":"", "sub":"", "banned":[], "not_in_review":[]}}
"""


def build_user_prompt(review_text: str = "", product_name: str = "", from_image: bool = False) -> str:
    parts = []
    if product_name:
        parts.append(f"## 제품·가게 이름\n{product_name}\n(장면 소품으로만 써도 된다. 후기에 없는 특징은 붙이지 않는다.)")
    if from_image:
        parts.append("## 후기\n첨부한 캡처 속 후기 1개(여러 개면 가장 구체적인 1개)를 읽어 review_text에 원문 그대로 옮기고, 그 후기로 4컷을 만든다.")
    else:
        parts.append(f"## 후기 원문\n{review_text}")
    parts.append("위 후기로 JSON을 작성해 줘.")
    return "\n\n".join(parts)


def validate_shape(raw: dict) -> str | None:
    """구조 문제(재시도 사유) — 정상이면 None."""
    if not isinstance(raw, dict):
        return "not dict"
    cuts = [c for c in (raw.get("cuts") or []) if isinstance(c, dict)]
    if len(cuts) != 4:
        return f"cuts={len(cuts)}"
    if not all((c.get("line") or "").strip() and (c.get("scene") or "").strip() for c in cuts):
        return "empty cut"
    if not (raw.get("hook") or "").strip() or not (raw.get("head") or "").strip():
        return "no hook/head"
    return None


def length_problem(t: dict) -> str | None:
    """정리된 결과의 길이 초과(재시도 1회 사유, 두 번째엔 수용)."""
    if len(t.get("hook") or "") > HOOK_MAX:
        return f"hook {len(t['hook'])}자"
    if len(t.get("head") or "") > HEAD_MAX:
        return f"head {len(t['head'])}자"
    return None


def _clean(s) -> str:
    s = strip_emoji(s if isinstance(s, str) else "")
    return re.sub(r"\s{2,}", " ", s).strip()


def normalize(raw: dict) -> dict:
    """모델 출력 정리: 이모지 제거·beat 순서 고정·금지어 코드 대체·note 고정."""
    r = _walk_strip({k: v for k, v in (raw or {}).items() if k != "_meta"})
    # 모델이 적은 "바꾼 말"은 사전 라벨로 정규화(설명문 "to" 버림) — 사전에 없는 말은 버림
    banned: list[dict] = []
    for b in r.get("banned") or []:
        if isinstance(b, dict):
            for label in find(re.sub(r"\(.*?\)", "", str(b.get("from") or ""))):  # 괄호 설명 제외
                banned.append({"from": label, "to": _BANNED_TO[label]})

    def _sc(s):
        new, found = scrub(_clean(s))
        banned.extend(found)
        return new

    cuts = [c for c in (r.get("cuts") or []) if isinstance(c, dict)][:4]
    out_cuts = []
    for i, c in enumerate(cuts):
        out_cuts.append({"beat": BEATS[i], "scene": _sc(c.get("scene")), "line": _sc(c.get("line"))})

    seen, uniq = set(), []
    for b in banned:
        k = (str(b.get("from", "")), str(b.get("to", "")))
        if k not in seen:
            seen.add(k)
            uniq.append({"from": k[0], "to": k[1]})

    return {
        "review_text": _clean(r.get("review_text"))[:MAX_REVIEW_CHARS],
        "hook": _sc(r.get("hook")),
        "cuts": out_cuts,
        "head": _sc(r.get("head")),
        "sub": _sc(r.get("sub")),
        "extra_lines": [{"role": "note", "text": REVIEW_NOTE}],
        "not_in_review": [_clean(x) for x in (r.get("not_in_review") or []) if isinstance(x, str) and _clean(x)],
        "banned": uniq,
    }


def build_key_message(t: dict) -> str:
    """브리프 '어떤 내용' 칸 — 훅 + 4컷 요약."""
    lines = [f"실제 손님 후기를 4컷으로: {t.get('hook', '')}"]
    for i, c in enumerate(t.get("cuts") or []):
        lines.append(f"{i + 1}. {c.get('beat', '')} — {c.get('line', '')}")
    return "\n".join(lines)


def build_prefill(t: dict, review_text: str, *, source: str, kind: str = "product",
                  report_id: int | None = None) -> dict:
    """idea_brief에 병합할 키들 — origin=review + review_toon + scene_outline."""
    return {
        "origin": "review",
        "scene_outline": t["cuts"],
        "review_toon": {
            "review_text": review_text,
            "source": source,
            "report_id": report_id,
            "hook": t["hook"],
            "cuts": t["cuts"],
            "head": t["head"],
            "sub": t["sub"],
            "not_in_review": t["not_in_review"],
            "banned": t["banned"],
            # 참고 광고와 같은 카피 구조 (AdBriefForm extras.ref_structure로 전달)
            "ref_structure": {
                "message": build_key_message(t),
                "copy_candidates": [{"head": t["head"], "sub": t["sub"]}],
            },
        },
        "ad_purpose": "brand_promo" if kind == "store" else "product_ad",
        "key_message": build_key_message(t),
        "mood": "emotional",
    }


def merge_note_line(extra_lines) -> list[dict]:
    """부연 줄에 고정 note 보장 — 기존 note는 고정 문구로 교체, 다른 줄(caution·cta)은 유지."""
    rest = [el for el in (extra_lines or []) if isinstance(el, dict) and el.get("role") in ("caution", "cta")]
    return [{"role": "note", "text": REVIEW_NOTE}] + rest
