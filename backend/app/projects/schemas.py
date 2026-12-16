from pydantic import BaseModel
from datetime import datetime


# --- Project ---

class ProjectCreate(BaseModel):
    title: str
    kind: str = "story"  # story / ad / series
    genre: str | None = None
    language: str = "ko"
    visibility: str = "private"
    # series 전용 옵션
    series_cut_count: int | None = None  # 6/8/10
    series_ratio: str | None = None      # 9:16, 1:1, 4:5


class ProjectUpdate(BaseModel):
    title: str | None = None
    genre: str | None = None
    language: str | None = None
    visibility: str | None = None


class ProjectResponse(BaseModel):
    id: int
    title: str
    kind: str = "story"
    genre: str | None
    language: str
    visibility: str
    series_defaults: dict | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


# --- Episode ---

class EpisodeCreate(BaseModel):
    episode_no: int
    title: str | None = None
    idea: str = ""
    mood: str | None = None
    is_ad: bool = False
    purpose: str = "story"
    product_name: str = ""
    product_features: str = ""
    page_format_override: str | None = None


class EpisodeResponse(BaseModel):
    id: int
    episode_no: int
    title: str | None
    gate_status: dict
    series_id: int | None = None
    created_at: datetime
    # 작가 공개 상태 (step30) — 게이트5 [공개하기] 버튼용
    is_public: bool = False
    published_at: datetime | None = None
    share_token: str | None = None
    brief_public: bool = False
    admin_locked: bool = False  # (220) 관리자 비공개 — 작가 재공개 차단

    model_config = {"from_attributes": True}
