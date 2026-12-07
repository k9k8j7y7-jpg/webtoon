-- step42: GPT 이미지 출력 단가 $32 → $30 /1M tok (공식 가격 페이지 기준)
-- 2026-12-07

UPDATE api_prices
   SET usd_per_unit = 0.03000,
       note = 'GPT image output $30/1M tok, developers.openai.com/api/docs/pricing 2026-12-07',
       updated_at = CURRENT_TIMESTAMP
 WHERE provider = 'openai' AND model = 'gpt-image-2.5-sunburst' AND kind = 'image' AND unit = '1k_tokens_out';
