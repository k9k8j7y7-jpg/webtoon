"""S3 스토리지 서비스 — Tech-Stack 5장.

이미지(캐릭터 시트·장소 레퍼런스·컷 이미지) 저장.
AWS 자격증명이 없으면 로컬 파일 시스템으로 폴백.
"""

import uuid
from pathlib import Path

import boto3
from botocore.exceptions import NoCredentialsError

from app.config import get_settings

settings = get_settings()

LOCAL_STORAGE_DIR = "/home/bitnami/project-t/storage"


def _get_s3_client():
    if not settings.AWS_ACCESS_KEY_ID:
        return None
    return boto3.client(
        "s3",
        aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
        aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY,
        region_name=settings.AWS_REGION,
    )


def upload_image(
    image_bytes: bytes,
    path_prefix: str,
    filename: str | None = None,
    mime_type: str = "image/png",
) -> str:
    """이미지를 S3(또는 로컬)에 업로드하고 URL을 반환한다."""
    ext = "png" if "png" in mime_type else "jpg"
    if filename is None:
        filename = f"{uuid.uuid4().hex}.{ext}"

    key = f"{path_prefix}/{filename}"

    s3 = _get_s3_client()
    if s3:
        try:
            s3.put_object(
                Bucket=settings.S3_BUCKET,
                Key=key,
                Body=image_bytes,
                ContentType=mime_type,
            )
            return f"https://{settings.S3_BUCKET}.s3.{settings.AWS_REGION}.amazonaws.com/{key}"
        except NoCredentialsError:
            pass

    # 로컬 폴백
    local_path = Path(LOCAL_STORAGE_DIR) / key
    local_path.parent.mkdir(parents=True, exist_ok=True)
    local_path.write_bytes(image_bytes)
    return f"/storage/{key}"


def _key_from_url(url: str) -> str | None:
    """upload_image가 돌려준 URL → 저장 키. 앱이 만든 형식(S3 버킷 URL 또는 /storage/)만 인정."""
    url = (url or "").strip()
    if url.startswith("/storage/"):
        return url[len("/storage/"):]
    s3_base = f"https://{settings.S3_BUCKET}.s3.{settings.AWS_REGION}.amazonaws.com/"
    if settings.S3_BUCKET and url.startswith(s3_base):
        return url[len(s3_base):]
    return None


def delete_uploaded_file(url: str, *, allowed_prefix: str) -> bool:
    """앱이 올린 파일 1개 삭제(208). allowed_prefix(예: "marketing/12/") 밖이거나 '..'가 있으면 지우지 않음.
    반환: 실제로 지웠으면 True. 실패는 호출 측에서 로그만(삭제 실패가 기능 실패로 번지지 않게)."""
    key = _key_from_url(url)
    if not key or ".." in key.split("/") or not allowed_prefix or not key.startswith(allowed_prefix):
        return False
    if url.startswith("/storage/"):
        base = Path(LOCAL_STORAGE_DIR).resolve()
        p = (base / key).resolve()
        if base not in p.parents:
            return False
        if p.is_file():
            p.unlink()
            return True
        return False
    s3 = _get_s3_client()
    if not s3:
        return False
    s3.delete_object(Bucket=settings.S3_BUCKET, Key=key)
    return True


# 탈퇴 파기(214)용 — 이 접두사 아래만 통째 삭제 허용. inquiries/(분쟁 3년)·presets/·landing/·quick/은 대상 아님
DELETE_TREE_PREFIXES = ("episodes/", "characters/", "marketing/", "avatars/", "og_cache/")


def delete_tree(rel_path: str) -> int:
    """저장소 상대 경로(폴더 또는 파일) 하나를 통째로 삭제하고 지운 파일 수를 반환(214).
    거부(0 반환 + 경고 로그): 빈 값·절대경로·'..'·허용 접두사 밖·접두사 자체(예: "episodes/")·저장소 루트 밖.
    S3 자격증명이 있으면 같은 접두사의 객체도 지운다(운영은 로컬 저장소만 사용 중)."""
    import logging
    import shutil
    log = logging.getLogger(__name__)

    rel = (rel_path or "").strip().replace("\\", "/")
    parts = [p for p in rel.split("/") if p]
    norm = "/".join(parts)
    if (not norm or rel.startswith("/") or ".." in parts or ":" in norm
            or not any(norm.startswith(p) for p in DELETE_TREE_PREFIXES)
            or (norm + "/") in DELETE_TREE_PREFIXES or len(parts) < 2):
        log.warning("delete_tree refused: %r", rel_path)
        return 0

    count = 0
    base = Path(LOCAL_STORAGE_DIR).resolve()
    target = (base / norm).resolve()
    if base not in target.parents:
        log.warning("delete_tree refused (outside storage): %r", rel_path)
        return 0
    if target.is_symlink():
        log.warning("delete_tree refused (symlink): %r", rel_path)
        return 0
    if target.is_dir():
        count += sum(1 for p in target.rglob("*") if p.is_file())
        shutil.rmtree(target)
    elif target.is_file():
        target.unlink()
        count += 1

    s3 = _get_s3_client()
    if s3 and settings.S3_BUCKET:
        prefix = norm if target.suffix else norm + "/"
        paginator = s3.get_paginator("list_objects_v2")
        for page in paginator.paginate(Bucket=settings.S3_BUCKET, Prefix=prefix):
            keys = [{"Key": o["Key"]} for o in page.get("Contents", [])]
            if keys:
                s3.delete_objects(Bucket=settings.S3_BUCKET, Delete={"Objects": keys})
                count += len(keys)
    return count
