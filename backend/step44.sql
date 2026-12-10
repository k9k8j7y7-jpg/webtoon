-- step44: 마케팅 리포트 (지시서-마케팅리포트 커밋 1)
-- 2026-12-10
-- 배포 순서: 이 SQL 먼저 → 코드 배포(app/marketing). 새 테이블만 추가 → 기존 코드 영향 없음.
-- episodes 쪽 marketing_report_id·strategy_index·origin은 스키마 변경 없이 idea_brief JSON 안에 저장.
-- 패킷 내역 "마케팅 리포트" 표시: generation_logs는 episode_id·project_id NOT NULL + kind ENUM이라
--   손대지 않고, 원장 행 id를 marketing_reports.packet_tx_id에 남겨 내역 조회에서 LEFT JOIN으로 구분.

CREATE TABLE IF NOT EXISTS marketing_reports (
  id              BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id         BIGINT       NOT NULL,
  name            VARCHAR(100) NOT NULL COMMENT '제품·가게 이름',
  kind            ENUM('product','store','service','event') NOT NULL DEFAULT 'product',
  input_json      JSON         NULL COMMENT '설명·URL·사진 경로·채널·리뷰(마스킹)·filled·입력 출처',
  report_json     JSON         NULL,
  status          ENUM('draft','queued','running','done','failed') NOT NULL DEFAULT 'draft'
                  COMMENT 'draft = 입력 보강만 끝난 상태(아직 분석 전)',
  error           VARCHAR(300) NULL,
  packets_charged INT          NOT NULL DEFAULT 0 COMMENT '첫 리포트 0, 이후 1',
  packet_tx_id    BIGINT       NULL COMMENT 'packet_transactions.id (차감 시) — 내역 라벨용',
  cost_krw        INT          NULL,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at      DATETIME     NULL,
  CONSTRAINT fk_mkt_reports_user FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_mkt_reports_user (user_id, deleted_at, created_at),
  INDEX idx_mkt_reports_tx (packet_tx_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Sonnet 텍스트 단가 (vision 행만 있어서 텍스트 호출이 원가 0으로 남는 것 방지)
-- $3/1M in, $15/1M out — 기존 vision 행과 같은 값
INSERT INTO api_prices (provider, model, kind, unit, usd_per_unit, note) VALUES
  ('anthropic', 'claude-sonnet-4-6', 'text', '1k_tokens_in',  0.00300, 'Sonnet 4.6 text input $3/1M (vision 행과 동일)'),
  ('anthropic', 'claude-sonnet-4-6', 'text', '1k_tokens_out', 0.01500, 'Sonnet 4.6 text output $15/1M (vision 행과 동일)')
ON DUPLICATE KEY UPDATE usd_per_unit=VALUES(usd_per_unit), note=VALUES(note), updated_at=CURRENT_TIMESTAMP;

-- 확인: SHOW CREATE TABLE marketing_reports;
--       SELECT kind, unit, usd_per_unit FROM api_prices WHERE provider='anthropic';  → vision 2 + text 2
