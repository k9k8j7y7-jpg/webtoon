-- step41: Anthropic Claude Sonnet 4.6 비전 단가 추가
-- 2026-12-01

INSERT INTO api_prices (provider, model, kind, unit, usd_per_unit, note) VALUES
  ('anthropic', 'claude-sonnet-4-6', 'vision', '1k_tokens_in',  0.00300, 'Claude Sonnet 4.6 input $3/1M tok, docs.anthropic.com/en/docs/about-claude/pricing 2026-12-01'),
  ('anthropic', 'claude-sonnet-4-6', 'vision', '1k_tokens_out', 0.01500, 'Claude Sonnet 4.6 output $15/1M tok, docs.anthropic.com/en/docs/about-claude/pricing 2026-12-01')
ON DUPLICATE KEY UPDATE usd_per_unit=VALUES(usd_per_unit), note=VALUES(note), updated_at=CURRENT_TIMESTAMP;
