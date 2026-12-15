-- step45 (214): 회원 탈퇴 — users 익명화 컬럼 + 테스트 provider + 탈퇴 검증용 테스트 사용자 1명
-- 2026-12-15 (지시서-탈퇴-보완2.md 커밋 ①)
-- 배포 순서: 이 SQL 먼저 → 코드 배포(users/models.py provider enum에 'test' 추가, users/withdraw.py 등).
-- 주의: 아래 4번 INSERT(provider='test') 행이 있는 동안 옛 코드(ORM enum google/kakao/naver)는
--   그 행을 읽으면 LookupError → 관리자 사용자 목록(admin/router.py db.query(User)) 500.
--   코드 배포 전까지의 공백을 줄이려면 INSERT만 코드 배포 직후로 미루는 것도 가능(보고 참고).
-- 결정(지시서): users 행은 지우지 않고 익명화. provider_uid는 해시로 보관(재가입 시 환영 패킷 미지급 판정).

-- 1. 탈퇴 시각·재가입 판정 해시·탈퇴 사유(칩 값만)
ALTER TABLE users
  ADD COLUMN deleted_at        DATETIME     NULL COMMENT '탈퇴 시각 — NULL이 아니면 탈퇴 계정(JWT 401)',
  ADD COLUMN provider_uid_hash CHAR(64)     NULL COMMENT 'sha256(provider:provider_uid:WITHDRAW_SALT) — 탈퇴 시 저장',
  ADD COLUMN withdraw_reason   VARCHAR(100) NULL COMMENT '탈퇴 사유 칩 값(자유 입력 아님)';

ALTER TABLE users
  ADD INDEX idx_users_uid_hash (provider_uid_hash);

-- 2. 테스트 provider (운영 탈퇴 검증 전용 계정)
ALTER TABLE users
  MODIFY provider ENUM('google','kakao','naver','test') NOT NULL;

-- 3. 탈퇴 검증용 테스트 사용자 1명 (검증 후 탈퇴 행으로 남겨 다음 테스트에 재사용)
INSERT INTO users (provider, provider_uid, email, display_name, nickname, is_admin)
VALUES ('test', 'withdraw-test-001', NULL, '탈퇴 테스트', '탈퇴테스트1', 0);

-- 확인:
--   SHOW CREATE TABLE users;  → deleted_at·provider_uid_hash·withdraw_reason·idx_users_uid_hash, provider enum에 'test'
--   SELECT id, provider, provider_uid, nickname, deleted_at FROM users WHERE provider='test';  → 1행
--   SELECT COUNT(*) FROM users WHERE deleted_at IS NOT NULL;  → 0
