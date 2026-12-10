-- step44_down: 마케팅 리포트 테이블·Sonnet 텍스트 단가 제거
-- 순서: 코드 롤백(app/marketing 제거) 먼저 → 이 SQL. 리포트 데이터(리뷰 원문 포함)는 함께 삭제됨 — 필요하면 먼저 덤프.

DROP TABLE IF EXISTS marketing_reports;

DELETE FROM api_prices
 WHERE provider = 'anthropic' AND model = 'claude-sonnet-4-6' AND kind = 'text';
