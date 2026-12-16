-- step46_down: 관리자 비공개 잠금·작품 신고 제거
-- 순서: 코드 롤백 먼저 → 이 SQL (새 코드가 떠 있는 채로 컬럼을 지우면 episodes 조회 500).
-- 주의: 신고 내역과 잠금 표시가 사라진다 — 잠긴 작품은 비공개로 남지만 작가가 다시 공개할 수 있게 됨. 먼저 덤프.
DROP TABLE episode_reports;

ALTER TABLE episodes
  DROP COLUMN admin_locked;
