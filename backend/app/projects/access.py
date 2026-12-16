"""(178) 작품 접근 공통 가드 — 쓰기·생성 API는 전부 여기를 거친다.

통과 조건: 요청자 소유 프로젝트 + 프로젝트·에피소드 모두 soft-delete 아님.
아니면 404 (남의 것·삭제된 것 존재 여부를 드러내지 않음). 읽기 API는 각자 기존 경로 유지.

- load_episode_for_user: 에피소드 로더 (project_id 주면 소속까지 확인)
- get_cut_for_user / load_episode_of: 컷·장소·제품 ID로 들어오는 엔드포인트용
- get_character_for_user: 캐릭터 ID로 들어오는 쓰기 엔드포인트용 (218)
"""

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.projects.models import Project, Episode


def load_episode_for_user(db: Session, episode_id: int, user_id: int, project_id: int | None = None) -> Episode:
    q = (
        db.query(Episode)
        .join(Project, Project.id == Episode.project_id)
        .filter(
            Episode.id == episode_id,
            Episode.deleted_at.is_(None),
            Project.user_id == user_id,
            Project.deleted_at.is_(None),
        )
    )
    if project_id is not None:
        q = q.filter(Episode.project_id == project_id)
    episode = q.first()
    if not episode:
        raise HTTPException(status_code=404, detail="Episode not found")
    return episode


def load_episode_of(db: Session, episode_id: int | None, user_id: int, what: str = "Item") -> Episode:
    """장소·제품처럼 episode_id 를 가진 자산의 에피소드 가드. 실패 시 '<what> not found' 404."""
    try:
        if episode_id is None:
            raise HTTPException(status_code=404)
        return load_episode_for_user(db, episode_id, user_id)
    except HTTPException:
        raise HTTPException(status_code=404, detail=f"{what} not found")


def get_cut_for_user(db: Session, cut_id: str, user_id: int):
    """컷 ID 엔드포인트 가드 → (cut, episode). 남의 컷·삭제된 작품의 컷은 404."""
    from app.storyboard.models import Cut

    cut = db.query(Cut).filter(Cut.cut_id == cut_id).first()
    if not cut:
        raise HTTPException(status_code=404, detail="Cut not found")
    episode = load_episode_of(db, cut.episode_id, user_id, "Cut")
    return cut, episode


def get_character_for_user(db: Session, character_id: int, user_id: int):
    """(218) 캐릭터 쓰기 가드. 남의 것·프리셋·삭제된 작품에만 남은 캐릭터는 404.

    소유자 = 캐릭터가 만들어진 에피소드(episode_id)의 프로젝트 주인.
    project_id로 판정하면 안 된다 — 프리셋 복제본은 project_id가 시스템 프로젝트(7)로 남는다.
    미삭제 = 원래 에피소드가 살아 있거나, 다른 살아 있는 내 작품에 연결돼 있거나(다음 화로 승계),
    캐릭터의 프로젝트가 살아 있거나, 내 라이브러리(user_id)에 있는 경우.
    """
    from app.characters.models import Character, EpisodeCharacter

    not_found = HTTPException(status_code=404, detail="Character not found")
    character = db.query(Character).filter(Character.id == character_id).first()
    if not character:
        raise not_found
    owned = (
        db.query(Episode.id)
        .join(Project, Project.id == Episode.project_id)
        .filter(Episode.id == character.episode_id, Project.user_id == user_id)
        .first()
    )
    if not owned:
        raise not_found
    if character.user_id == user_id:
        return character
    live_project = db.query(Project.id).filter(
        Project.id == character.project_id, Project.user_id == user_id, Project.deleted_at.is_(None)
    ).first()
    if live_project:
        return character
    live_episode = (
        db.query(Episode.id)
        .join(Project, Project.id == Episode.project_id)
        .outerjoin(EpisodeCharacter, EpisodeCharacter.episode_id == Episode.id)
        .filter(
            (Episode.id == character.episode_id) | (EpisodeCharacter.character_id == character.id),
            Episode.deleted_at.is_(None),
            Project.user_id == user_id,
            Project.deleted_at.is_(None),
        )
        .first()
    )
    if not live_episode:
        raise not_found
    return character
