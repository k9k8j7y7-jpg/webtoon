-- step46 (220·222): 관리자 작품 비공개 잠금 + 작품 신고
-- 2026-12-16 (지시서-소명-준비.md 커밋 B)
-- 배포 순서: 이 SQL 먼저 → 코드 배포(projects/models.py admin_locked, comments/models.py EpisodeReport).
--   추가만 하므로 옛 코드는 이 SQL 뒤에도 그대로 동작(admin_locked 기본 0).
--   반대로 새 코드를 먼저 올리면 episodes 조회가 전부 500 — 순서 지킬 것.

-- 1. (220) 관리자가 비공개로 돌린 작품 — 작가가 다시 공개할 수 없음(문의 후 관리자가 해제)
ALTER TABLE episodes
  ADD COLUMN admin_locked TINYINT(1) NOT NULL DEFAULT 0 COMMENT '관리자 비공개 — 1이면 작가 재공개 차단';

-- 2. (222) 작품 신고 — comment_reports와 같은 구조(1인 1작품 1회)
CREATE TABLE episode_reports (
  id          BIGINT AUTO_INCREMENT PRIMARY KEY,
  episode_id  BIGINT      NOT NULL,
  reporter_id BIGINT      NOT NULL,
  reason      VARCHAR(30) NOT NULL COMMENT 'spam/abuse/sexual/copyright/other',
  status      ENUM('open','resolved','dismissed') NOT NULL DEFAULT 'open',
  created_at  DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_episode_report (episode_id, reporter_id),
  KEY idx_episode_report_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 확인:
--   SHOW COLUMNS FROM episodes LIKE 'admin_locked';  → tinyint(1) NOT NULL 0
--   SELECT COUNT(*) FROM episodes WHERE admin_locked<>0;  → 0
--   SHOW CREATE TABLE episode_reports;
