-- step43 (190): packet_transactions.reason에 'welcome'(가입 환영 지급) 추가 + 기존 환영 지급 1행 이관
-- 2026-12-09
-- 배포 순서: 이 SQL 먼저 → 코드 배포(auth/router.py가 'welcome' 기록). 역순이면 환영 지급 INSERT가 enum 오류로 실패.
-- 백필 대상(12-09 운영 조회): 사용자 첫 원장 행 + admin_grant +3 + 가입 시각 10초 이내 → id 363(u6) 1건뿐

ALTER TABLE packet_transactions
  MODIFY reason ENUM('purchase','generation','refund','admin_grant','welcome') NOT NULL;

UPDATE packet_transactions
   SET reason = 'welcome'
 WHERE id = 363 AND user_id = 6 AND reason = 'admin_grant' AND delta = 3 AND ref_log_id IS NULL;

-- 확인: SELECT reason, COUNT(*) FROM packet_transactions GROUP BY reason;  → welcome 1
