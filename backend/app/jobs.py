"""비동기 Job 관리 — API-Spec 9장.

MVP는 BackgroundTasks + 인메모리 저장소로 구현.
추후 Celery + Redis로 교체 가능.
"""

import uuid
import asyncio
import logging
from datetime import datetime, timezone
from typing import Any, Coroutine
from dataclasses import dataclass, field

logger = logging.getLogger(__name__)

from fastapi import BackgroundTasks

from app.adapters.safety import error_code, user_facing_error


@dataclass
class Job:
    job_id: str
    status: str = "queued"  # queued | processing | completed | completed_partial | failed
    progress: dict = field(default_factory=lambda: {"done": 0, "total": 0})
    result: Any = None
    error: str | None = None
    error_code: str | None = None  # (224) safety_blocked = 안전 정책 차단
    failed: list = field(default_factory=list)  # 실패한 cut_id 목록
    created_at: str = ""
    owner_id: int | None = None  # (203) 폴링 소유자 확인 — None이면 확인 생략(하위호환)
    updated_at: str = ""  # (210) 마지막 상태·진행 갱신 — 배포 가드 판단용

    def to_dict(self) -> dict:
        return {
            "job_id": self.job_id,
            "status": self.status,
            "progress": self.progress,
            "result": self.result,
            "error": self.error,
            "error_code": self.error_code,
            "failed": self.failed,
        }


# 인메모리 job 저장소 (MVP)
_jobs: dict[str, Job] = {}

ACTIVE_STATUSES = ("queued", "processing")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def active_jobs_summary(fresh_sec: int = 600, recent_sec: int = 1800) -> dict:
    """(210) 배포 가드: 진행 중 job 수.
    busy = queued/processing 중 10분 안에 갱신됐거나 30분 안에 만들어진 것. stale = 그보다 오래 멈춘 것(막지 않음)."""
    now = datetime.now(timezone.utc)
    busy, stale = [], []
    for j in list(_jobs.values()):
        if j.status not in ACTIVE_STATUSES:
            continue
        try:
            upd = (now - datetime.fromisoformat(j.updated_at or j.created_at)).total_seconds()
            age = (now - datetime.fromisoformat(j.created_at)).total_seconds()
        except (TypeError, ValueError):
            upd = age = 0
        item = {"job_id": j.job_id, "status": j.status, "age_sec": int(age), "idle_sec": int(upd),
                "progress": j.progress}
        (busy if (upd <= fresh_sec or age <= recent_sec) else stale).append(item)
    return {"busy": len(busy), "stale": len(stale), "jobs": busy + stale}


def create_job(total: int = 0, owner_id: int | None = None) -> Job:
    job_id = f"job_{uuid.uuid4().hex[:12]}"
    job = Job(
        job_id=job_id,
        progress={"done": 0, "total": total},
        created_at=_now(),
        owner_id=owner_id,
        updated_at=_now(),
    )
    _jobs[job_id] = job
    return job


def get_job(job_id: str) -> Job | None:
    return _jobs.get(job_id)


def update_job(job_id: str, **kwargs):
    job = _jobs.get(job_id)
    if job:
        for k, v in kwargs.items():
            setattr(job, k, v)
        job.updated_at = _now()


async def run_job_async(job_id: str, coro: Coroutine):
    """비동기 코루틴을 Job으로 실행한다."""
    job = _jobs.get(job_id)
    if not job:
        return
    job.status = "processing"
    job.updated_at = _now()
    try:
        result = await coro
        job.result = result
        # 부분 실패 시 completed_partial
        if isinstance(result, dict) and result.get("failed"):
            job.status = "completed_partial"
        else:
            job.status = "completed"
    except Exception as e:
        logger.error("Job %s failed: %s", job_id, e, exc_info=True)
        job.error = user_facing_error(e)  # (224) 외부 API·DB 원문은 로그에만
        job.error_code = error_code(e)
        job.status = "failed"
    finally:
        job.updated_at = _now()


def run_job_in_background(background_tasks: BackgroundTasks, job_id: str, coro: Coroutine):
    """FastAPI BackgroundTasks에서 비동기 Job을 실행한다."""
    async def wrapper():
        await run_job_async(job_id, coro)

    # BackgroundTasks는 동기 함수만 지원하므로 asyncio.run 사용
    def sync_wrapper():
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        try:
            loop.run_until_complete(wrapper())
        finally:
            loop.close()

    background_tasks.add_task(sync_wrapper)
