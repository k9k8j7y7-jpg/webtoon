"""(221) 전 트랙 공통 이미지 지시 — 기존 캐릭터·실존 인물·타사 마스코트 모사 금지, 타사 로고 금지.

컷·시트 프롬프트는 영어(한글 금지 규칙), 상세페이지는 한글 요청문이라 같은 뜻의 문장을 두 벌 둔다.
고칠 때는 두 벌을 함께 고칠 것.
"""

NO_IMITATION_EN = (
    "Do NOT recreate any existing manga, anime, cartoon or game character, any real public figure "
    "such as a celebrity or politician, or another brand's mascot. "
    "Exceptions: the person in a reference photo the user uploaded with consent, "
    "and the user's own product label or mascot"
)
NO_IMITATION_KO = (
    "기존 만화·애니·게임 캐릭터, 연예인·정치인 등 실존 인물, 타사 브랜드 마스코트를 재현하지 마. "
    "예외: 사용자가 동의 체크 후 올린 사진의 인물, 사용자 소유 제품 라벨·마스코트."
)

# (167) 옷·신발·소품의 타사 로고 금지 — 광고 컷에서 시작해 (221) 전 트랙으로 확대
NO_LOGO_EN = (
    "No real-world brand logos, trademarks, or brand names anywhere — clothing, shoes, bags, "
    "bottles, equipment and signage must be generic and unbranded"
)
PRODUCT_LABEL_EXCEPTION_EN = " (the advertised product keeps its own label exactly as in its reference image)"
NO_LOGO_KO = "옷·신발·소품·간판 어디에도 타사 브랜드 로고나 상표를 넣지 마(첨부한 제품의 라벨은 예외)."


def cut_rules(has_product: bool) -> str:
    """컷 프롬프트용 한 덩어리 — 로고 금지(제품 라벨 예외) + 모사 금지."""
    return NO_LOGO_EN + (PRODUCT_LABEL_EXCEPTION_EN if has_product else "") + ". " + NO_IMITATION_EN


def rules_in_prompt(prompt: str) -> dict:
    """최종 프롬프트에 지시가 들어갔는지 — 생성 직전 로그용."""
    return {
        "no_imitation": NO_IMITATION_EN in prompt or NO_IMITATION_KO in prompt,
        "no_logo": NO_LOGO_EN in prompt or NO_LOGO_KO in prompt,
    }
