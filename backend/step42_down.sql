-- step42_down: GPT 이미지 출력 단가 롤백($32)
UPDATE api_prices
   SET usd_per_unit = 0.03200,
       note = 'GPT image output $32/1M tok, developers.openai.com/api/docs/pricing 2026-11-19',
       updated_at = CURRENT_TIMESTAMP
 WHERE provider = 'openai' AND model = 'gpt-image-2.5-sunburst' AND kind = 'image' AND unit = '1k_tokens_out';
