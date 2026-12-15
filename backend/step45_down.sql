-- step45_down: 회원 탈퇴 컬럼·테스트 provider·테스트 사용자 제거
-- 순서: 코드 롤백(users/withdraw.py·모델 컬럼·enum 'test' 제거) 먼저 → 이 SQL.
-- 주의1: 실제 탈퇴한 사용자가 있으면 deleted_at·provider_uid_hash가 사라져 탈퇴 계정이 다시 로그인 가능해짐
--   (provider_uid는 'deleted:{id}'라 원래 소셜 계정과는 안 이어지지만, 재가입 판정 해시가 없어짐). 먼저 덤프.
-- 주의2: 테스트 사용자(provider='test')가 작품·알림 등 자식 행을 가지면 FK RESTRICT로 DELETE 실패 →
--   그 사용자 자식 행(projects·episodes·notifications·comments·push_subscriptions·marketing_reports 등)을 먼저 정리.
--   enum 축소 전에 'test' 행이 남아 있으면 MODIFY가 실패(strict) — 아래 DELETE가 반드시 먼저.

DELETE FROM users WHERE provider = 'test';

ALTER TABLE users
  MODIFY provider ENUM('google','kakao','naver') NOT NULL;

ALTER TABLE users
  DROP INDEX idx_users_uid_hash;

ALTER TABLE users
  DROP COLUMN withdraw_reason,
  DROP COLUMN provider_uid_hash,
  DROP COLUMN deleted_at;
