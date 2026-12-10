"""광고 금지어 사전 (1차) — 화장품법·의료법·식품표시법 기준으로 자주 걸리는 표현.

- 프롬프트에 목록을 넣어 모델이 대체어로 바꾸게 하고(prompt_block),
- 코드에서도 남은 금지어를 대체어로 바꾸고 "바꾼 말" 목록을 만든다(scrub).
법률 자문이 아니라 1차 걸러내기. 목록 추가는 BANNED에 한 줄.
"""

import re

# (정규식, 화면에 보일 원래 말, 대체어)
BANNED: list[tuple[str, str, str]] = [
    # 비듬 + (8자 안) 개선·없어짐류 — "비듬, 이제 없어요"·"비듬까지 안녕"도 포함. "비듬 고민" 같은 단순 언급은 허용
    (r"비듬[^.!?/\n]{0,8}?(?:완화\w*|개선\w*|해결\w*|치료\w*|없어\w*|없애\w*|사라\w*|안녕)", "비듬 개선", "두피가 산뜻해요"),
    (r"탈모\s*(?:예방|방지|개선|완화|치료|케어)?", "탈모", "건강한 두피 관리"),
    (r"(?:지루성\s*)?(?:두피|피부)염", "두피염", "예민한 두피"),
    (r"치료", "치료", "관리"),
    (r"효능", "효능", "특징"),
    (r"면역\s*(?:력)?", "면역", "컨디션"),
    (r"다이어트\s*효과", "다이어트 효과", "가볍게 즐기는"),
    (r"살균", "살균", "깨끗하게"),
    (r"항균", "항균", "깔끔하게"),
    (r"미백", "미백", "맑은 느낌"),
    (r"주름\s*(?:개선|완화|제거)", "주름 개선", "탄력 있는 느낌"),
    (r"(?:업계\s*)?1\s*위", "1위", "많이 찾는"),
    (r"최고(?:의)?", "최고", "자신 있는"),
]

_COMPILED = [(re.compile(p), label, to) for p, label, to in BANNED]


def prompt_block(target: str = "summary.banned") -> str:
    """시스템 지시에 넣을 금지어 → 대체어 표. target = "바꾼 말"을 적을 JSON 위치."""
    rows = "\n".join(f"- {label} → {to}" for _, label, to in BANNED)
    return (
        "## 광고 금지어 (카피·message·대사에 쓰지 않는다. 쓰고 싶으면 대체어로)\n"
        f"{rows}\n"
        f"- 바꾼 경우 {target}에 {{\"from\":\"원래 말\",\"to\":\"바꾼 말\"}}로 적는다.\n"
    )


def scrub(text: str) -> tuple[str, list[dict]]:
    """금지어를 대체어로 바꾼 문자열과 바꾼 목록 [{from,to}]."""
    if not text or not isinstance(text, str):
        return text, []
    found: list[dict] = []
    out = text
    for rx, label, to in _COMPILED:
        if rx.search(out):
            out = rx.sub(to, out)
            found.append({"from": label, "to": to})
    return out, found


def find(text: str) -> list[str]:
    """남아 있는 금지어 라벨 목록 (검사용)."""
    if not text or not isinstance(text, str):
        return []
    return [label for rx, label, _ in _COMPILED if rx.search(text)]
