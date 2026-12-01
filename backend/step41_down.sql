-- step41_down: Anthropic 단가 롤백
DELETE FROM api_prices WHERE provider = 'anthropic' AND model = 'claude-sonnet-4-6';
