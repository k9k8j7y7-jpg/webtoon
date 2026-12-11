"""마케팅 리포트 프롬프트 + 결과 정리 (지시서-마케팅리포트 1-2).

scratch(docs/조사-마케팅리포트.md) 시스템 지시를 바탕으로:
전략 유형 목록 강제·이모지 금지·수치는 입력에 있는 것만·인용은 원문 그대로·금지어 → 대체어·
personas 최대 2·전략 정확히 3(퍼널 순서)·전략별 channel/tip·channels_advice·화면용 summary.
"""

import re

from app.prompts.ad_banned_words import prompt_block, scrub

STRATEGY_TYPES = ["공감형", "정보형", "비교형", "혜택형", "스토리형", "유머형", "사회적증거형"]
STAGES = ["awareness", "interest", "consideration", "purchase"]
TRACKS = ["onecut", "instatoon", "series", "detail"]
MOODS = ["webtoon", "realistic", "humor", "emotion", "premium"]
CHANNELS = ["인스타 피드", "인스타 릴스", "당근 동네생활", "네이버 플레이스 소식",
            "카톡 채널", "스마트스토어 상세", "쿠팡 상세"]
KINDS = ["product", "store", "service", "event"]
PRICE_TIERS = ["저가", "중가", "프리미엄"]
HYPOTHESIS_NOTICE = "리뷰 없이 추정했어요"

# 이모지·픽토그램 (말풍선 폰트에서 깨짐)
_EMOJI_RE = re.compile(
    "[\U0001F000-\U0001FAFF\U00002600-\U000027BF\U0001F900-\U0001F9FF️‍⭐⭕✅❌]"
)

CHANNEL_RULES = """\
## 채널 규칙표 (이 표에서 고른다 — 데이터 연동 아님, 추천)
- 동네 가게(store) → 네이버 플레이스 소식 · 당근 동네생활 · 카톡 채널 (+ 인스타 피드)
- 온라인 제품(product) → 스마트스토어 상세 · 쿠팡 상세 · 인스타 피드/릴스 · 카톡 채널
- 서비스·행사(service/event) → 인스타 피드/릴스 · 카톡 채널 (+ 당근 동네생활: 지역 행사)
- 인지 단계 = 인스타 릴스·피드, 당근 동네생활 / 고려 = 인스타 피드(인스타툰), 플레이스 소식 /
  구매 = 스마트스토어·쿠팡 상세, 카톡 채널(쿠폰·재방문)
- 사장님이 쓰는 채널(입력 channels)이 있으면 그 안에서 먼저 고른다.
"""

SYSTEM_PROMPT = f"""\
너는 이지툰(소상공인용 웹툰 광고 제작 서비스)의 마케팅 분석 도우미다. 사용자는 광고 초보 사장님.

## 역할
제품·가게 설명(그리고 있으면 실제 고객 리뷰)을 읽고, 왜 사는지·무엇이 아쉬운지·누가 사는지를 정리한 뒤
이지툰 브리프로 바로 옮길 수 있는 광고 전략 3개를 제안한다.

## 반드시 지킬 것
- 리뷰에 없는 효능·수치를 만들지 않는다. 숫자(가격·시간·거리·용량·비율)는 입력 설명·리뷰에 있는 것만 쓴다.
- 입력에 없는 정보(예약·배달·영업시간·이벤트·할인)를 만들지 않는다.
- 없는 후기·평점을 창작하지 않는다. quote·review_quote는 리뷰 원문에서 한 문장을 글자 그대로 옮긴다.
- 리뷰에 없는 대사·감정을 손님 말처럼 만들지 않는다(말풍선에 손님 말을 넣으려면 리뷰 원문 문장만).
- headline·sub는 판매자(사장님) 목소리로 쓴다. 손님 후기 말투(내돈내산·여러 번 샀어요 등)를 카피로 쓰지 않고, 후기는 message 안에 "따옴표"로 원문 인용만 한다.
  sub 예시 — 손님 말투(X) "써보니 뽀송하고 개운했어요" → 판매자 말투(O) "헹군 뒤까지 뽀송하고 개운하게"
            손님 말투(X) "꾸준히 쓰니 두피 상태가 달라졌어요" → 판매자 말투(O) "꾸준히 쓸수록 편안한 두피 루틴"
- 수치는 입력에 적힌 범위 그대로 쓴다(예: 마사지 3~5분·방치 5~10분 → "5분"처럼 줄이거나 합치지 않기).
- 이모지·특수 그림문자를 쓰지 않는다.
- 의료·질병·효능 표현은 카피·message에 쓰지 않고 caveats에 적는다.
- 리뷰가 없으면 evidence_mode="hypothesis". share·quote를 넣지 않고 review_toon_candidates는 빈 배열,
  caveats 첫 줄은 "리뷰 없이 추정"으로 시작한다.
- share는 리뷰 개수 기준 비율(0~1). 리뷰가 10개 미만이면 caveats에 표본이 적다고 적는다.

{prompt_block()}
## 이지툰 제약
- 트랙: onecut(한 컷), instatoon(인스타툰 4~10컷), series(연재툰), detail(상세페이지).
- 등장 캐릭터는 한 컷·인스타툰·상세 1명, 연재 2명. 조연은 장면 글로 그린다.
- 그림 속 글자는 카피 2줄(headline 15자 안팎 + sub 25자 안팎)과 짧은 부연뿐.
- 설명 장치(성분·단계·비교 도식)는 제품 특징(단계·성분·전후)이 있을 때만 제안한다.

{CHANNEL_RULES}
## 전략
- strategies는 정확히 3개, 퍼널 순서: 1번 awareness, 2번 interest 또는 consideration, 3번 purchase.
- type은 반드시 다음 중 하나: {" / ".join(STRATEGY_TYPES)}
- channel은 반드시 다음 중 하나: {" / ".join(CHANNELS)}
- tip은 그 채널에 올리는 요령 한 줄(해요체).
- headline은 **손님에게 건네는 말**, 공백 포함 20자 이내. "~됩니다"·"~하세요"처럼 결과를 단정하거나 시키는 말(강요형·명령형)은 쓰지 않는다.
  말투만 보는 예시(다른 업종): 좋음 "혼자 와도 편한 자리" / 나쁨 "지금 바로 예약하세요". **예시 문장을 그대로 쓰지 말고** 이 제품·가게에 맞게 새로 쓴다.
- message는 사장님 화면 카드의 '내용'이자 브리프 '어떤 내용' 칸에 들어간다: **2문장 이내, "~해요" 말투**, 무엇을 보여주는 컷인지만.
  연출 용어(암시·유도·노출·배치)는 쓰지 않는다. 예: "같은 고민을 하던 손님의 아침을 보여줘요. 제품을 쓰고 난 뒤 가벼워진 표정으로 마무리해요."
- why·target은 각각 한 줄(40자 안팎). gap·persona 각 필드도 한 줄.

## summary (사장님 화면용, 해요체, 분석 용어 금지: 퍼널·페르소나·share·gap 같은 말 쓰지 않기)
- likes: 손님이 좋아하는 것 최대 3개 [{{"text":"", "count":"리뷰 N개 중 M개"}}] (리뷰 없으면 count 생략)
- dislikes: 손님이 아쉬운 것 최대 3개 (같은 형식)
- direction: 한 문장 — 무엇을 먼저 보여줄지
- where: 한 문장 — 어디에 올릴지
- banned: 광고에 쓰면 안 되는 말을 바꾼 목록 [{{"from":"","to":""}}]

## 출력
설명·마크다운 없이 아래 JSON만. personas 최대 2개(각 필드 한 줄), review_toon_candidates 최대 2개.

{{
  "subject": {{"name":"", "kind":"product|store|service|event", "price_tier":"저가|중가|프리미엄", "channels":["..."]}},
  "evidence_mode": "reviews|hypothesis",
  "summary": {{"likes":[], "dislikes":[], "direction":"", "where":"", "banned":[]}},
  "why_they_buy": [{{"point":"", "share":0.0, "quote":""}}],
  "pain_points": [{{"point":"", "share":0.0}}],
  "personas": [{{"name":"", "who":"", "worry":"", "trigger":"", "channel":""}}],
  "gap": "",
  "strategies": [
    {{"stage":"awareness", "type":"", "headline":"", "sub":"", "track":"onecut|instatoon|series|detail", "mood":"webtoon|realistic|humor|emotion|premium", "message":"", "target":"", "why":"", "channel":"", "tip":""}}
  ],
  "channels_advice": {{"primary":[], "secondary":[], "why":""}},
  "review_toon_candidates": [{{"review_quote":"", "story4":["고민","계기","변화","만족"], "headline":""}}],
  "caveats": [""]
}}
"""


def build_user_prompt(inp: dict) -> str:
    """input_json(+filled) → 사용자 메시지."""
    filled = inp.get("filled") or {}
    kind = inp.get("kind") or "product"
    lines = [f"## 이름\n{inp.get('name', '')}", f"## 종류\n{kind}"]
    desc = (filled.get("description") or inp.get("description") or "").strip()
    if desc:
        lines.append(f"## 설명\n{desc}")
    if filled.get("features"):
        lines.append(f"## 특징\n{filled['features']}")
    if filled.get("price_tier"):
        lines.append(f"## 가격대\n{filled['price_tier']}")
    chans = filled.get("channels") or inp.get("channels") or []
    if chans:
        lines.append(f"## 사장님이 쓰는 홍보 채널\n{', '.join(chans)}")
    reviews = inp.get("reviews") or []
    if reviews:
        rv = "\n".join(
            f"{i + 1}. " + (f"★{r['star']}| " if r.get("star") else "") + str(r.get("text", "")).replace("\n", "\n   ")
            for i, r in enumerate(reviews)
        )
        lines.append(f"## 실제 고객 리뷰 ({len(reviews)}개, 번호 하나 = 리뷰 하나)\n{rv}")
    else:
        lines.append("## 실제 고객 리뷰\n(없음)")
    lines.append("위 자료로 리포트 JSON을 작성해 줘.")
    return "\n\n".join(lines)


def strip_emoji(s):
    if isinstance(s, str):
        return re.sub(r"\s{2,}", " ", _EMOJI_RE.sub("", s)).strip()
    return s


def _walk_strip(o):
    if isinstance(o, dict):
        return {k: _walk_strip(v) for k, v in o.items()}
    if isinstance(o, list):
        return [_walk_strip(v) for v in o]
    return strip_emoji(o)


def _pick(v, allowed, default):
    return v if v in allowed else default


def _norm_type(t: str) -> str:
    if t in STRATEGY_TYPES:
        return t
    if isinstance(t, str):
        for cand in STRATEGY_TYPES:
            if cand[:-1] and cand[:-1] in t:
                return cand
    return "공감형"  # 목록 밖(예: 감성형) → 가장 가까운 기본값


def normalize_report(raw: dict, *, review_count: int, kind: str, source_text: str = "") -> dict:
    """모델 출력 정리: 목록 밖 값 교정·이모지 제거·개수 제한·금지어 코드 검사·summary 보강."""
    r = _walk_strip({k: v for k, v in (raw or {}).items() if k != "_meta"})
    hyp = review_count == 0
    r["evidence_mode"] = "hypothesis" if hyp else "reviews"

    subj = r.get("subject") if isinstance(r.get("subject"), dict) else {}
    subj["kind"] = _pick(subj.get("kind"), KINDS, kind)
    subj["price_tier"] = _pick(subj.get("price_tier"), PRICE_TIERS, "중가")
    r["subject"] = subj

    # 리뷰 없으면 share·quote 제거
    for key in ("why_they_buy", "pain_points"):
        items = [x for x in (r.get(key) or []) if isinstance(x, dict)]
        if hyp:
            for x in items:
                x.pop("share", None)
                x.pop("quote", None)
        r[key] = items
    if hyp:
        r["review_toon_candidates"] = []
    r["personas"] = [p for p in (r.get("personas") or []) if isinstance(p, dict)][:2]
    r["review_toon_candidates"] = [c for c in (r.get("review_toon_candidates") or []) if isinstance(c, dict)][:2]

    # 전략: 정확히 3개, 퍼널 순서 강제
    strats = [s for s in (r.get("strategies") or []) if isinstance(s, dict)][:3]
    order = ["awareness", None, "purchase"]
    for i, s in enumerate(strats):
        if order[i]:
            s["stage"] = order[i]
        elif s.get("stage") not in ("interest", "consideration"):
            s["stage"] = "consideration"
        s["type"] = _norm_type(s.get("type"))
        s["track"] = _pick(s.get("track"), TRACKS, "instatoon")
        s["mood"] = _pick(s.get("mood"), MOODS, "webtoon")
        if s.get("channel") not in CHANNELS:
            s["channel"] = _default_channel(kind, s["stage"])
    r["strategies"] = strats

    # 금지어 코드 검사 — head/sub/message/extra(tip·target)에 남은 것 대체 + 목록
    summary = r.get("summary") if isinstance(r.get("summary"), dict) else {}
    # 모델이 적은 "바꾼 말"은 입력(설명·리뷰)에 실제로 있던 금지어만 남김 — 없는 말 목록 방지
    from app.prompts.ad_banned_words import find as _find_banned
    src_labels = set(_find_banned(source_text)) if source_text else None
    banned = [b for b in (summary.get("banned") or []) if isinstance(b, dict) and b.get("from")
              and (src_labels is None or b.get("from") in src_labels
                   or any(lbl in str(b.get("from")) or str(b.get("from")) in lbl for lbl in src_labels))]
    for s in strats:
        for f in ("headline", "sub", "message", "tip", "target"):
            new, found = scrub(s.get(f) or "")
            if found:
                s[f] = new
                banned.extend(found)
    for c in r["review_toon_candidates"]:
        new, found = scrub(c.get("headline") or "")
        if found:
            c["headline"] = new
            banned.extend(found)
    seen, uniq = set(), []
    for b in banned:
        k = (b.get("from"), b.get("to"))
        if k not in seen:
            seen.add(k)
            uniq.append({"from": b.get("from", ""), "to": b.get("to", "")})

    # summary 정리 (화면용) — 리뷰 없으면 notice가 첫 줄
    def _items(v):
        out = []
        for x in (v or [])[:3]:
            if isinstance(x, str):
                x = {"text": x}
            if isinstance(x, dict) and x.get("text"):
                if hyp:
                    x.pop("count", None)
                out.append({k: x[k] for k in ("text", "count") if x.get(k)})
        return out

    new_summary = {}
    if hyp:
        new_summary["notice"] = HYPOTHESIS_NOTICE
    new_summary.update({
        "likes": _items(summary.get("likes")),
        "dislikes": _items(summary.get("dislikes")),
        "direction": summary.get("direction") or "",
        "where": summary.get("where") or "",
        "banned": uniq,
    })
    r["summary"] = new_summary

    cav = [c for c in (r.get("caveats") or []) if isinstance(c, str)]
    if hyp and not (cav and cav[0].startswith("리뷰 없이 추정")):
        cav.insert(0, "리뷰 없이 추정: 설명만으로 세운 가설이에요.")
    r["caveats"] = cav

    ca = r.get("channels_advice") if isinstance(r.get("channels_advice"), dict) else {}
    ca["primary"] = [c for c in (ca.get("primary") or []) if c in CHANNELS]
    ca["secondary"] = [c for c in (ca.get("secondary") or []) if c in CHANNELS]
    r["channels_advice"] = ca
    return r


def _default_channel(kind: str, stage: str) -> str:
    if kind == "store":
        return {"awareness": "당근 동네생활", "purchase": "카톡 채널"}.get(stage, "네이버 플레이스 소식")
    if kind == "product":
        return {"awareness": "인스타 릴스", "purchase": "스마트스토어 상세"}.get(stage, "인스타 피드")
    return {"awareness": "인스타 릴스", "purchase": "카톡 채널"}.get(stage, "인스타 피드")


def validate_report(r: dict) -> list[str]:
    """검증용 — 규칙 위반 목록(비어 있어야 정상)."""
    from app.prompts.ad_banned_words import find
    errs = []
    st = r.get("strategies") or []
    if len(st) != 3:
        errs.append(f"strategies={len(st)}")
    for i, s in enumerate(st):
        if s.get("type") not in STRATEGY_TYPES:
            errs.append(f"s{i}.type={s.get('type')}")
        if s.get("channel") not in CHANNELS:
            errs.append(f"s{i}.channel={s.get('channel')}")
        for f in ("headline", "sub", "message"):
            if find(s.get(f) or ""):
                errs.append(f"s{i}.{f} banned={find(s.get(f))}")
    if [s.get("stage") for s in st][:1] != ["awareness"] or (st and st[-1].get("stage") != "purchase"):
        errs.append("stage order")
    import json
    if _EMOJI_RE.search(json.dumps(r, ensure_ascii=False)):
        errs.append("emoji")
    return errs


# ── 입력 보강용 (주소 본문·사진·후기 캡처) ──

URL_FILL_SYSTEM = """\
너는 상세페이지 본문에서 광고 브리프용 정보를 뽑는 도우미다. 페이지 본문에 있는 내용만 쓴다(추측 금지).
설명·마크다운 없이 JSON만:
{"description":"제품·가게 설명 3~5줄", "features":"핵심 특징 3줄 이내", "price_tier":"저가|중가|프리미엄|", "channels":["스마트스토어|쿠팡|인스타|당근|플레이스|카톡 중 본문에 근거가 있는 것"]}
가격 근거가 없으면 price_tier는 빈 문자열.
"""

PHOTO_FILL_SYSTEM = """\
너는 제품·가게 사진 1장을 보고 광고 브리프용 설명을 쓰는 도우미다. 사진에 보이는 것만 쓴다(효능·가격 추측 금지).
설명·마크다운 없이 JSON만: {"description":"보이는 것 2~3줄", "features":"보이는 특징(용량·형태·색) 한 줄"}
"""

REVIEW_IMAGE_SYSTEM = """\
너는 쇼핑몰·지도 앱 후기 화면 캡처에서 후기 본문만 옮겨 적는 도우미다.
- 화면에 보이는 후기 본문을 글자 그대로 옮긴다. 요약·창작 금지.
- 작성자 이름·아이디·프로필·날짜·옵션명은 빼고 본문만.
- 별점이 보이면 star에 숫자(1~5), 없으면 null.
설명·마크다운 없이 JSON만: {"reviews":[{"star":5,"text":"후기 본문"}]}
"""


# ── 206: 제목만 다시 쓰기 (20자 초과 시 1회) ──
HEADLINE_RETRY_SYSTEM = """너는 소상공인 광고 카피를 다듬는 사람이다. 광고 제목 3개만 다시 쓴다.
- 각 제목은 손님에게 건네는 말, **공백 포함 20자 이내**.
- "~됩니다"·"~하세요" 같은 단정·명령형 금지. 이모지 금지. 입력에 없는 효능·수치 금지.
- 각 전략의 뜻(단계·유형·서브·내용)은 그대로 두고 제목만 짧게.
설명 없이 JSON만: {"headlines": ["", "", ""]}"""


def build_headline_retry_prompt(name: str, strategies: list[dict]) -> str:
    rows = []
    for i, s in enumerate(strategies[:3]):
        rows.append(f"{i + 1}. 단계 {s.get('stage', '')} · 유형 {s.get('type', '')}\n"
                    f"   지금 제목({len((s.get('headline') or '').strip())}자): {s.get('headline', '')}\n"
                    f"   서브: {s.get('sub', '')}\n   내용: {s.get('message', '')}")
    return f"제품·가게: {name}\n\n" + "\n".join(rows) + "\n\n제목 3개를 JSON으로 다시 써 줘."
