-- step43_down (190): 'welcome' → 'admin_grant' 되돌린 뒤 enum에서 제거
-- 순서: 코드 롤백(welcome 기록 중단) 먼저 → 이 SQL. welcome 행이 남은 채 MODIFY하면 strict 모드에서 실패.

UPDATE packet_transactions SET reason = 'admin_grant' WHERE reason = 'welcome';

ALTER TABLE packet_transactions
  MODIFY reason ENUM('purchase','generation','refund','admin_grant') NOT NULL;
