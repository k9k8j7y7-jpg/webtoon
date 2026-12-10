# 지시서 — 마케팅 리포트 + 리뷰 웹툰 (scratch 품질 비교)

> 목적: "마케팅 분석으로 시작하기"(리포트) · "리뷰로 시작하기"(리뷰 웹툰)를 본 구현하기 전에 **Sonnet이 어느 품질로 뽑는지** 본다. 도도가 눈으로 판단. 참고 광고 scratch(docs/조사-참고광고브리프.md)와 같은 방식.
> 범위: `scratch/mktreport/`만. **앱 코드·프롬프트·DB 변경 금지.** api_calls purpose=scratch. 키 출력 금지. 리뷰 원문은 테스트 후 삭제(개인정보).

## 0. 입력 (도도가 준비 → `scratch/mktreport/in/`)
- `hairpack.txt`: 자연바람 아로마 헤어팩 — 제품 설명 5~10줄(상세페이지 요약, 가격대, 판매 채널)
- `hairpack_reviews.txt`: 실제 리뷰 20~30개(한 줄 한 리뷰, 별점 있으면 앞에 `★5|`, **고객 이름·아이디 삭제**)
- `cafe.txt`: 토실단 카페 — 가게 설명 5줄(리뷰 없음 → 가설 모드 비교)
- 선택: `hairpack.jpg` 제품 사진 1장

## 1. 리포트 출력 스키마 (JSON, 한국어, 사장님 말투 아님 — 브리프에 들어갈 서술체)
```json
{
  "subject": {"name":"", "kind":"product|store|service|event", "price_tier":"저가|중가|프리미엄", "channels":["인스타","당근","스마트스토어"]},
  "evidence_mode": "reviews|hypothesis",
  "why_they_buy": [{"point":"", "share":0.0, "quote":"리뷰 원문 한 줄(있을 때만)"}],
  "pain_points": [{"point":"", "share":0.0}],
  "personas": [{"name":"", "who":"한 줄", "worry":"", "trigger":"구매 계기", "channel":""}],
  "gap": "사장님이 강조하는 것 vs 손님이 실제로 좋아하는 것 (있으면)",
  "strategies": [
    {"stage":"awareness|interest|consideration|purchase", "type":"공감형|정보형|비교형|혜택형|스토리형|유머형|사회적증거형", "headline":"", "sub":"", "track":"onecut|instatoon|series|detail", "mood":"webtoon|realistic|humor|emotion|premium", "message":"브리프 '어떤 내용' 칸 3~5문장", "target":"", "why":"한 줄"}
  ],
  "review_toon_candidates": [{"review_quote":"", "story4":["고민","계기","변화","만족"], "headline":""}],
  "caveats": ["효능 표현 주의 등"]
}
```
- strategies는 **정확히 3개, 퍼널 순서(인지→고려→구매)**. 리뷰가 없으면 `evidence_mode=hypothesis`, share 생략, quote 없음, 리포트 머리에 "리뷰 없이 추정" 표시.
- 규칙(시스템 지시에): 리뷰에 없는 효능·수치 만들지 않기 / 없는 후기 창작 금지 / 의료·효능 표현은 caveats로 / 이지툰 제약(캐릭터 1명, 카피 2줄+부연, 설명 장치 조건) 반영 / 한국 소상공인 채널(카톡·인스타·당근·플레이스) 기준.

## 2. 리뷰 웹툰 출력 스키마
- 입력: 리뷰 1개(hairpack_reviews에서 가장 구체적인 것 2개 골라 각각)
- 출력: `{"hook":"", "cuts":[{"beat":"고민|계기|변화|만족","scene":"장면 설명","line":"대사 1줄"}×4], "head":"", "sub":"", "extra_lines":[{"role":"note","text":"실제 고객 후기를 바탕으로 재구성했어요"}], "not_in_review":[]}`
- `not_in_review`: 모델이 리뷰에 없는 내용을 넣었으면 스스로 적게(검증용). 비어 있어야 정상.

## 3. 실행
- 모델: **claude-sonnet-4-6** 1종(참고 광고 때 선택). 온도 낮게. 케이스 3개: ① 헤어팩+리뷰 ② 헤어팩 리뷰 없이(가설) ③ 토실단 카페(가설). 리뷰 웹툰 2개.
- 각 호출 토큰·비용·시간 기록.

## 4. 산출물
- `docs/조사-마케팅리포트.md`: 케이스별 JSON 원문 + 사람이 읽는 요약(전략 3개를 카드처럼). ①과 ②를 나란히(리뷰가 결과를 얼마나 바꾸는지). 리뷰 웹툰 2개는 4컷 표. 끝에 비용 표. **점수 매기지 말 것 — 도도가 봄.**
- 리뷰 원문·`in/` 폴더는 커밋 금지(.gitignore scratch/ 확인), 보고 후 삭제.

## 5. 금지
- 앱 코드·프롬프트·DB 변경 금지. 키 출력 금지. 리뷰 원문을 문서에 통째로 싣지 말 것(인용 한 줄씩만).