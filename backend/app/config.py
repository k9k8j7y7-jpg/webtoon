from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    # App
    APP_NAME: str = "EziToon"
    DEBUG: bool = False
    # SQLAlchemy SQL 문장 로그 — 기본 끔. 개발 PC .env에만 SQL_ECHO=true (운영 금지: 파라미터에 이메일 등 개인정보·journald 용량)
    SQL_ECHO: bool = False
    SECRET_KEY: str = "change-me-in-production"
    API_V1_PREFIX: str = "/api/v1"

    # JWT
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days

    # Database
    DB_HOST: str = "localhost"
    DB_PORT: int = 3306
    DB_USER: str = "root"
    DB_PASSWORD: str = ""
    DB_NAME: str = "project_t"

    @property
    def DATABASE_URL(self) -> str:
        return (
            f"mysql+pymysql://{self.DB_USER}:{self.DB_PASSWORD}"
            f"@{self.DB_HOST}:{self.DB_PORT}/{self.DB_NAME}"
            "?charset=utf8mb4"
        )

    # OAuth - Google
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = "http://localhost:8000/api/v1/auth/google/callback"

    # OAuth - Kakao
    KAKAO_CLIENT_ID: str = ""
    KAKAO_CLIENT_SECRET: str = ""
    KAKAO_REDIRECT_URI: str = "http://localhost:8000/api/v1/auth/kakao/callback"

    # OAuth - Naver
    NAVER_CLIENT_ID: str = ""
    NAVER_CLIENT_SECRET: str = ""
    NAVER_REDIRECT_URI: str = "http://localhost:8000/api/v1/auth/naver/callback"

    # AWS S3
    AWS_ACCESS_KEY_ID: str = ""
    AWS_SECRET_ACCESS_KEY: str = ""
    AWS_REGION: str = "ap-northeast-2"
    S3_BUCKET: str = "project-t-assets"

    # Redis
    REDIS_URL: str = "redis://localhost:6379/0"

    # Gemini API
    GEMINI_API_KEY: str = ""
    IMAGE_MODEL: str = "gemini-2.5-flash-image"

    # Anthropic API (참고 광고 브리프)
    ANTHROPIC_API_KEY: str = ""
    REF_BRIEF_MODEL: str = "claude-sonnet-4-6"
    # 내 마케팅 기능 플래그 — "all"(기본, 216 전체 공개) 또는 쉼표 user id(관리자 + 그 회원만). 판정은 app/marketing/flags.py
    # 운영 .env에 없으면 이 기본값. 좁힐 때는 .env 줄 단위 추가 후 deploy.sh --restart-only
    FEATURE_MARKETING_USERS: str = "all"

    # 회원 탈퇴(214) — provider_uid 해시 솔트. 비어 있으면 탈퇴 거부(503). 값은 .env에만(도도가 nano로 추가)
    WITHDRAW_SALT: str = ""
    # 탈퇴 불가 계정(1=testuser1·ep71, 3=관리자·랜딩/예시/시스템 프로젝트 소유). 관리자(is_admin)는 이 목록과 별개로 항상 거부
    PROTECTED_USER_IDS: str = "1,3"

    # OpenAI API
    OPENAI_API_KEY: str = ""

    # Toss Payments
    TOSS_CLIENT_KEY: str = ""
    TOSS_SECRET_KEY: str = ""

    # Motion (Gemini Omni Flash — Veo preview 2026-10-22 폐기 후 대체)
    VIDEO_MODEL: str = "gemini-omni-1.2-flash"
    MOTION_PACKETS: int = 4
    MOTION_CANDIDATES: int = 2
    MOTION_CLIP_SEC: float = 3.0
    MOTION_MAX_RETRY: int = 1
    MOTION_CONCURRENCY: int = 1

    # Web Push (VAPID) — 비어 있으면 푸시 발송을 건너뜀(알림센터 기록은 그대로)
    VAPID_PUBLIC: str = ""
    VAPID_PRIVATE: str = ""
    VAPID_SUBJECT: str = ""

    model_config = {
        "env_file": ".env",
        "env_file_encoding": "utf-8",
        "case_sensitive": True,
    }


@lru_cache()
def get_settings() -> Settings:
    return Settings()
