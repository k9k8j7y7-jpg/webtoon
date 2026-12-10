"""연작 대본 프롬프트 조각 — P5: 시리즈 컨텍스트 주입.

추후 프롬프트 컴파일러의 부품으로 재사용할 수 있도록 상수 분리.
P1의 story/prompt_fragments.py 패턴과 동일.
"""


NARRATOR_PERSPECTIVE_KR = {
    "first_person": "1인칭",
    "third_person": "3인칭",
}


def build_narrator_block(narrator: dict) -> str:
    """화자 정보를 프롬프트 블록으로 조립한다."""
    name = narrator.get("name", "")
    ref_key = narrator.get("ref_key", "")
    perspective = narrator.get("perspective", "third_person")
    perspective_kr = NARRATOR_PERSPECTIVE_KR.get(perspective, "3인칭")

    lines = [f"\n[화자] 이 이야기는 {name}({ref_key})의 {perspective_kr} 시점."]
    if perspective == "first_person":
        lines.append(f"대본의 '나'는 {name}을 가리킨다. 나레이션은 {name}의 목소리로 서술할 것.")
    else:
        lines.append("전지적 시점으로 서술할 것.")
    return "\n".join(lines)


def build_series_context_block(series_context: dict) -> str:
    """시리즈 컨텍스트 dict를 프롬프트 블록으로 조립한다.

    series_context 구조:
        synopsis: str          — 시리즈 전체 시놉시스
        world: str | None      — 세계관 요약
        characters: list       — 주요 인물 배열
        episode_no: int        — 현재 회차 번호
        total_episodes: int    — 전체 회차 수
        current_summary: str   — 이번 회차 요약
        current_hook: str      — 이번 회차 엔딩 훅
        prev_summary: str|None — 직전 회차 요약 (1화면 None)
        prev_hook: str|None    — 직전 회차 훅 (1화면 None)
    """
    if not series_context:
        return ""

    parts = []

    parts.append("=== 연작 시리즈 컨텍스트 ===")
    parts.append(f"이 화는 전체 이야기의 {series_context['episode_no']}/{series_context['total_episodes']}화입니다.")

    parts.append(f"\n[시리즈 시놉시스]\n{series_context['synopsis']}")

    if series_context.get("world"):
        parts.append(f"\n[세계관]\n{series_context['world']}")

    # 화자 블록
    narrator = series_context.get("narrator")
    if narrator:
        parts.append(build_narrator_block(narrator))

    if series_context.get("characters"):
        char_lines = []
        for c in series_context["characters"]:
            ref_key = c.get("ref_key", "")
            name = c.get("name", "")
            role = c.get("role", "")
            desc = c.get("description", "")
            line = f"- {name}"
            if ref_key:
                line = f"- [{ref_key}] {name}"
            if role:
                line += f" ({role})"
            if desc:
                line += f": {desc}"
            char_lines.append(line)
        parts.append("\n[주요 인물]\n" + "\n".join(char_lines))

    # 직전 회차 컨텍스트
    prev_summary = series_context.get("prev_summary")
    prev_hook = series_context.get("prev_hook")
    if prev_summary:
        prev_text = f"직전 화({series_context['episode_no'] - 1}화) 요약: {prev_summary}"
        if prev_hook:
            prev_text += f"\n직전 화 엔딩: {prev_hook}"
        parts.append(f"\n[직전 회차]\n{prev_text}")

    # 이번 회차 지시
    parts.append(f"\n[이번 회차 ({series_context['episode_no']}화) 방향]")
    parts.append(f"요약: {series_context['current_summary']}")
    if series_context.get("current_hook"):
        parts.append(f"엔딩 훅: 마지막 컷은 \"{series_context['current_hook']}\" 방향으로 마무리할 것.")

    parts.append("=== 연작 컨텍스트 끝 ===")

    return "\n".join(parts)


SERIES_SCRIPT_INSTRUCTION_ADDON = """
추가 원칙 (연작):
- 이번 회차의 요약과 엔딩 훅 방향을 반드시 따를 것.
- 직전 회차가 있으면 그 엔딩과 자연스럽게 이어질 것.
- 이번 회차에서 이야기를 완결하지 말고, 엔딩 훅에서 끊을 것.
- character_id는 반드시 [주요 인물] 목록의 대괄호 안 ref_key를 그대로 사용할 것. 새 키를 만들지 말 것.
"""


STANDALONE_SCRIPT_INSTRUCTION_ADDON = """
추가 원칙 (단편 — 완결 필수):
- 이 에피소드는 단편이다. 하나의 완결된 이야기를 만들어야 한다.
- 마지막 씬은 반드시 갈등이 해소된 결말로 마무리하라. 여운·감동·교훈 등으로 끝낼 것.
- "과연 ~할 수 있을까?", "이야기는 계속된다", 다음 화 예고, 미해결 떡밥은 절대 금지.
- 시놉시스의 아크가 크면 시간 경과 연출('3개월 후', '그해 겨울' 등)을 써서 압축하라. 이야기를 잘라서 미완결로 남기지 마라.
- 구조: 도입(상황 설정) → 전개(갈등 심화) → 클라이맥스(전환점) → 결말(해소·마무리). 이 네 단계가 모두 포함되어야 한다.
"""


AD_SCRIPT_INSTRUCTION_ADDON = """
추가 원칙 (광고 웹툰 — 완결 필수 + 제품 자연 노출):
- 이 에피소드는 광고 웹툰이다. 하나의 완결된 이야기를 만들어야 한다.
- 컷 수: 4~8컷. 상황→문제→해결→CTA(마무리) 구조.
- 마지막 씬은 반드시 갈등이 해소된 결말로 마무리하라. 여운·감동·교훈 등으로 끝낼 것.
- "과연 ~할 수 있을까?", "이야기는 계속된다", 다음 화 예고, 미해결 떡밥은 절대 금지.
- 제품/브랜드를 스토리에 자연스럽게 녹여라. 노골적 광고 문구("지금 구매하세요!", "최고의 제품!")는 절대 금지.
- 캐릭터가 제품을 실제로 사용하거나 경험하는 장면을 통해 제품의 가치를 보여줘라.
- 등장인물: 모델 1명(character_id는 기획안 등장인물의 ref_key 또는 "model") + 필요 시 조연 1명까지. 3명 이상 금지.
- 첫 컷(1컷)에는 **훅 카피**(문제 제기형, 15자 이내)를 dialogue에 넣어라:
  {"type": "narration", "speaker": null, "text": "훅 카피 문구", "bubble_style": "headcopy"}
  훅 카피는 독자가 "나도 그래!" 하고 공감할 문제 제기 한 줄. 헤드카피(CTA형)와 다른 문장이어야 한다.
- 마지막 컷에는 헤드카피·서브카피를 dialogue에 넣어라:
  {"type": "narration", "speaker": null, "text": "헤드카피", "bubble_style": "headcopy"}
  {"type": "narration", "speaker": null, "text": "서브카피", "bubble_style": "box"}
- 한 컷에 손 동작은 하나만(제품 들기 vs 머리 만지기 중 택1). 제품 든 컷은 나머지 손은 자연스럽게 내려놓거나 몸 옆에.
- dialogue의 text 필드에 화자 이름 접두("model: ", "주인공: " 등)를 절대 넣지 마라. text는 순수 대사/나레이션 본문만.
"""

# 인스타툰 광고 컷 수별 구조 — target_cuts로 분기
_AD_CUT_STRUCTURES = {
    4: "[훅(상황 제시), 문제(갈등·고민), 해결(제품 등장·사용), CTA(결과·마무리)]",
    6: "[훅(상황 제시), 문제(갈등·고민), 해결(제품 등장), 포인트(효과·장점), 사용법(활용 장면), CTA(결과·마무리)]",
    8: "[훅(상황 제시), 문제(갈등·고민), 해결(제품 등장), 포인트1(핵심 장점), 포인트2(추가 장점), 사용법1(활용 장면), 사용법2(다른 활용), CTA(결과·마무리)]",
}


def _build_explain_addon(visual_points: list[dict]) -> str:
    """선택된 visual_points → 대본 AI에 설명 컷 배치 지시."""
    if not visual_points:
        return ""
    _DEVICE_KR = {
        "zoom_inset": "확대 단면",
        "icon_badges": "아이콘 배지 3개",
        "before_after": "전·후 반반",
        "steps": "단계 미니 패널 3~4개",
        "size_compare": "크기 비교",
        "process": "작용 과정 3~4패널",
    }
    n = len(visual_points)
    lines = [f"\n\n[설명 컷 배치 — 아래 {n}개 특징을 정확히 {n}개의 explain 컷으로 만들어라. 하나도 빠뜨리지 말 것]"]
    for i, vp in enumerate(visual_points, 1):
        device = vp.get("device", "zoom_inset")
        labels = vp.get("labels", [])
        feature = vp.get("feature", "")
        mechanism = vp.get("mechanism", "")
        elements = vp.get("elements", [])
        device_kr = _DEVICE_KR.get(device, device)
        labels_str = ", ".join(f'"{l}"' for l in labels) if labels else ""
        line = f"  {i}. 특징: {feature} → device: \"{device}\" ({device_kr}), 라벨: [{labels_str}]"
        if mechanism:
            line += f", 작용: {mechanism}"
        if elements:
            line += f", 그릴 요소: {', '.join(elements[:5])}"
        lines.append(line)
    lines.append(
        f"위 {n}개 설명 컷을 포인트·사용법·해결 자리에 배치해라. "
        f"반드시 정확히 {n}개의 kind:\"explain\" 컷이 있어야 한다 — {n - 1}개는 부족, {n + 1}개는 초과. "
        "설명 컷의 JSON에 kind: \"explain\", device: \"영문키(zoom_inset/icon_badges/before_after/steps/size_compare/process 중 택1)\", "
        "labels: [\"라벨\"], mechanism: \"작용 원리 영문 한 줄\", elements: [\"그릴 요소\"] 필드를 추가해라. "
        "일반 장면 컷은 kind 필드 없거나 \"scene\". "
        "설명 컷에서도 캐릭터가 등장해야 한다(가이드 역할: 들고·가리키고). "
        "훅(1컷)과 카피(마지막 컷)는 반드시 scene이다."
    )
    return "\n".join(lines)


def build_review_structure(n: int) -> str:
    """손님 후기 웹툰 컷 구조: 고민→계기→변화→만족. N>4면 단계 사이를 늘림(순서 유지)."""
    if n <= 4:
        return "[고민(훅 카피 + 후기 속 고민), 계기(제품을 알게 된 순간), 변화(써 본 느낌), 만족(결과·마무리)]"
    extra = n - 4
    per = [extra // 4 + (1 if i < extra % 4 else 0) for i in range(4)]
    names = [("고민", "후기 속 고민"), ("계기", "제품을 알게 된 순간"), ("변화", "써 본 느낌"), ("만족", "결과·마무리")]
    parts = []
    for (beat, desc), k in zip(names, per):
        parts.append(f"{beat}({desc})")
        parts.extend(f"{beat}-이어서" for _ in range(k))
    return "[" + ", ".join(parts) + "]"


def get_ad_script_addon(target_cuts: int | None = None, series: bool = False, visual_points: list[dict] | None = None,
                        structure_override: str | None = None) -> str:
    """인스타툰/연재툰 광고 대본 addon. target_cuts가 있으면 컷 수 구조 강제.

    structure_override: 인스타툰 컷 구조 문자열 대체(손님 후기 웹툰). None이면 기존 구조.
    """
    if series:
        return _get_brand_series_addon(target_cuts, visual_points=visual_points)
    explain_addon = _build_explain_addon(visual_points or [])
    if target_cuts and isinstance(target_cuts, int) and target_cuts >= 4:
        structure = structure_override or _build_instatoon_structure(target_cuts)
        return f"""
추가 원칙 (광고 웹툰 — 완결 필수 + 제품 자연 노출):
- 이 에피소드는 광고 웹툰이다. 하나의 완결된 이야기를 만들어야 한다.
- **반드시 정확히 {target_cuts}컷**을 만들어라. {target_cuts - 1}컷이나 {target_cuts + 1}컷은 안 된다.
- 컷 구조: {structure}. 각 컷의 역할을 이 순서대로 따라라.
- 제품/브랜드를 스토리에 자연스럽게 녹여라. 노골적 광고 문구("지금 구매하세요!", "최고의 제품!")는 절대 금지.
- 캐릭터가 제품을 실제로 사용하거나 경험하는 장면을 통해 제품의 가치를 보여줘라.
- 등장인물: 모델 1명(character_id는 기획안 등장인물의 ref_key 또는 "model") + 필요 시 조연 1명까지. 3명 이상 금지.
- 첫 컷(1컷)에는 **훅 카피**(문제 제기형, 15자 이내)를 dialogue에 넣어라:
  {{"type": "narration", "speaker": null, "text": "훅 카피 문구", "bubble_style": "headcopy"}}
  훅 카피는 독자가 "나도 그래!" 하고 공감할 문제 제기 한 줄. 헤드카피(CTA형)와 다른 문장이어야 한다.
- 마지막 컷에는 헤드카피·서브카피를 dialogue에 넣어라:
  {{"type": "narration", "speaker": null, "text": "헤드카피", "bubble_style": "headcopy"}}
  {{"type": "narration", "speaker": null, "text": "서브카피", "bubble_style": "box"}}
- 한 컷에 손 동작은 하나만(제품 들기 vs 머리 만지기 중 택1). 제품 든 컷은 나머지 손은 자연스럽게 내려놓거나 몸 옆에.
""" + explain_addon
    return AD_SCRIPT_INSTRUCTION_ADDON + explain_addon


# ── brand_series 전용 ──

_BRAND_SERIES_CUT_STRUCTURES = {
    6: "[훅(일상 시작), 일상 장면(공감), 제품 자연 등장(전환), 포인트(핵심 장점), 사용 결과(변화), 여운(마무리·CTA 선택)]",
    8: "[훅(일상 시작), 일상 장면(공감·디테일), 문제 인식(고민), 제품 자연 등장, 포인트1(핵심 장점), 포인트2(추가 장점), 사용 결과(변화), 여운(마무리·CTA 선택)]",
    10: "[훅(일상 시작), 일상 장면1(공감), 일상 장면2(디테일), 문제 인식(고민), 제품 자연 등장, 포인트1(핵심 장점), 포인트2(추가 장점), 사용법(활용), 사용 결과(변화), 여운(마무리·CTA 선택)]",
}


def _build_brand_series_structure(n: int) -> str:
    """brand_series 임의 N컷 구조 생성: 훅 1 + 문제 ⌈N×0.2⌉ + 나머지(포인트·사용법·해결) + CTA 1."""
    if n in _BRAND_SERIES_CUT_STRUCTURES:
        return _BRAND_SERIES_CUT_STRUCTURES[n]
    import math
    problem_count = math.ceil(n * 0.2)
    # 훅 1 + 문제 + CTA 1 = 고정, 나머지 = 해결·포인트·사용법
    middle = n - 1 - problem_count - 1
    if middle < 1:
        middle = 1
        problem_count = max(1, n - 3)
    parts = ["훅(일상 시작)"]
    if problem_count == 1:
        parts.append("문제 인식(고민)")
    else:
        for i in range(1, problem_count + 1):
            parts.append(f"일상·문제{i}(공감·고민)")
    parts.append("제품 자연 등장(전환)")
    remaining = middle - 1  # 제품 등장이 1자리 차지
    if remaining < 0:
        remaining = 0
    # 포인트·사용법을 번갈아 배분 (explain 자리)
    point_count = (remaining + 1) // 2
    usage_count = remaining - point_count
    for i in range(1, point_count + 1):
        label = f"포인트{i}(장점)" if point_count > 1 else "포인트(핵심 장점)"
        parts.append(label)
    for i in range(1, usage_count + 1):
        label = f"사용법{i}(활용)" if usage_count > 1 else "사용법(활용 장면)"
        parts.append(label)
    parts.append("여운(마무리·CTA 선택)")
    return "[" + ", ".join(parts) + "]"


def _build_instatoon_structure(n: int) -> str:
    """인스타툰 임의 N컷 구조: 4/6/8 중 가장 가까운 구조를 N에 맞춰 늘리거나 줄임."""
    if n in _AD_CUT_STRUCTURES:
        return _AD_CUT_STRUCTURES[n]
    # 기본 뼈대: 훅·문제·해결·CTA 고정, 중간(포인트·사용법) 조절
    fixed_head = ["훅(상황 제시)", "문제(갈등·고민)"]
    fixed_tail = ["CTA(결과·마무리)"]
    middle_budget = n - len(fixed_head) - len(fixed_tail)
    if middle_budget < 1:
        middle_budget = 1
    parts = list(fixed_head)
    parts.append("해결(제품 등장·사용)")
    remaining = middle_budget - 1
    point_count = (remaining + 1) // 2
    usage_count = remaining - point_count
    for i in range(1, point_count + 1):
        parts.append(f"포인트{i}(효과·장점)" if point_count > 1 else "포인트(효과·장점)")
    for i in range(1, usage_count + 1):
        parts.append(f"사용법{i}(활용 장면)" if usage_count > 1 else "사용법(활용 장면)")
    parts.extend(fixed_tail)
    return "[" + ", ".join(parts) + "]"


def _get_brand_series_addon(target_cuts: int | None = None, visual_points: list[dict] | None = None) -> str:
    """brand_series 전용 대본 addon — 연재 구조 + 이번 화 소재."""
    tc = target_cuts or 6
    structure = _build_brand_series_structure(tc)
    return f"""
추가 원칙 (브랜드 연재툰 — 완결 필수 + 제품 자연 노출):
- 이 에피소드는 브랜드 연재 웹툰의 한 화다. 이번 화 안에서 완결되는 이야기를 만들어야 한다.
- **반드시 정확히 {tc}컷**을 만들어라. {tc - 1}컷이나 {tc + 1}컷은 안 된다.
- 컷 구조: {structure}. 각 컷의 역할을 이 순서대로 따라라.
- 연재 톤: 일상 공감형. 캐릭터의 평범한 하루에 제품이 자연스럽게 녹아드는 구성.
- 제품/브랜드를 스토리에 자연스럽게 녹여라. 노골적 광고 문구("지금 구매하세요!", "최고의 제품!")는 절대 금지.
- 캐릭터가 제품을 실제로 사용하거나 경험하는 장면을 통해 제품의 가치를 보여줘라.
- 등장인물: 모델 최대 2명(character_id는 기획안 등장인물의 ref_key). 3명 이상 금지.
- 마지막 컷에 CTA를 넣을지는 선택. "다음 화에 계속"은 금지 — 이번 화 안에서 마무리.
- 첫 컷(1컷)에는 **훅 카피**(문제 제기형, 15자 이내)를 dialogue에 넣어라:
  {{"type": "narration", "speaker": null, "text": "훅 카피 문구", "bubble_style": "headcopy"}}
  훅 카피는 독자가 "나도 그래!" 하고 공감할 문제 제기 한 줄. 헤드카피(CTA형)와 다른 문장이어야 한다.
- 마지막 컷에는 헤드카피·서브카피를 dialogue에 넣어라:
  {{"type": "narration", "speaker": null, "text": "헤드카피", "bubble_style": "headcopy"}}
  {{"type": "narration", "speaker": null, "text": "서브카피", "bubble_style": "box"}}
- 한 컷에 손 동작은 하나만(제품 들기 vs 머리 만지기 중 택1). 제품 든 컷은 나머지 손은 자연스럽게 내려놓거나 몸 옆에.
""" + _build_explain_addon(visual_points or [])


ONECUT_AD_SCRIPT_INSTRUCTION_ADDON = """
추가 원칙 (한 컷 광고 — 1컷만):
- 이 에피소드는 한 컷 광고다. 씬 1개, 컷 1개만 생성하라.
- 최소 6컷·씬당 2컷 규칙을 적용하지 않는다.
- dialogue에 narration 타입으로 headcopy(헤드카피)와 subcopy(서브카피)를 넣어라.
  headcopy는 bubble_style "headcopy"로, subcopy는 bubble_style "box"로 지정.
- speech 타입 말풍선은 선택(있으면 1개).
- 제품/브랜드를 장면에 자연스럽게 녹여라. 노골적 광고 문구 금지.
"""

ONECUT_AD_SYSTEM_INSTRUCTION = """너는 SNS 한 컷 광고 대본 작가야.
기획안을 받아서 **씬 1개, 컷 1개짜리** 대본을 만들어줘.

핵심 원칙:
- 반드시 씬 1개, 컷 1개만. 여러 컷을 만들지 마라.
- 등장인물은 모델 1명만. character_id는 기획안의 등장인물 ref_key를 그대로 써라 (없으면 "model").
- 새 등장인물을 만들지 마라. 기획안에 주어진 인물만 써라.
- 헤드카피(짧은 광고 문구)와 서브카피를 dialogue에 넣어라.
- 제품을 장면에 자연스럽게 녹여라. 노골적 광고 문구 금지.

반드시 아래 JSON 형식으로만 응답해. 다른 텍스트는 절대 넣지 마.

{
  "scenes": [
    {
      "scene_id": "s01",
      "scene_no": 1,
      "summary": "장면 요약",
      "location": "장소 (영문 식별자, 예: beauty_shop)",
      "cuts": [
        {
          "cut_number": 1,
          "characters": [
            {
              "character_id": "model",
              "emotion": "smile",
              "pose": "제품을 손에 들고 사용하는 중",
              "outfit": "default"
            }
          ],
          "location_id": "beauty_shop",
          "shot": "bust",
          "action": "장면 지문",
          "dialogue": [
            {"order": 1, "type": "narration", "speaker": null, "text": "헤드카피 12자 이내", "bubble_style": "headcopy"},
            {"order": 2, "type": "narration", "speaker": null, "text": "서브카피 25자 이내", "bubble_style": "box"}
          ],
          "emphasis": "normal",
          "transition": null
        }
      ]
    }
  ],
  "locations": [
    {
      "ref_key": "beauty_shop",
      "name": "뷰티숍",
      "description": "밝고 깨끗한 매장"
    }
  ]
}

규칙:
- dialogue의 첫 번째는 bubble_style "headcopy" (헤드카피, 12자 이내 한국어)
- 두 번째는 bubble_style "box" (서브카피, 25자 이내)
- speech 타입 말풍선은 선택 (있으면 1개, 없어도 됨)
- shot 값: long | full | bust | close_up 중 택1
- character_id는 기획안 등장인물의 ref_key를 그대로 사용
- dialogue의 text에 화자 이름 접두("model: " 등)를 넣지 마라. text는 순수 본문만.
"""
