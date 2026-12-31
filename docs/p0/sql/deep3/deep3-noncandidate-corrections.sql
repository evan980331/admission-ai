-- deep3 noncandidate AI-visual corrections (6 sieve_1 cells), 2026-12-31
-- Guard: before value must match. Audit table retained. Apply via neon_exec.py --batch (single transaction).
BEGIN;
CREATE TABLE IF NOT EXISTS sieve_standard_ocr_deep3_noncandidate_audit (
  id bigint NOT NULL, field text NOT NULL, before_value text, after_value text,
  method text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id, field));
INSERT INTO sieve_standard_ocr_deep3_noncandidate_audit (id, field, before_value, after_value, method) VALUES (4718, 'sieve_1', '國社10', '國社14', 'ai_visual_rowcrop_deep3') ON CONFLICT (id, field) DO NOTHING;
UPDATE sieve_standard_ocr SET sieve_1 = '國社14' WHERE id = 4718 AND sieve_1 = '國社10';
INSERT INTO sieve_standard_ocr_deep3_noncandidate_audit (id, field, before_value, after_value, method) VALUES (4899, 'sieve_1', '國英數A自49', '國英數A自42', 'ai_visual_rowcrop_deep3') ON CONFLICT (id, field) DO NOTHING;
UPDATE sieve_standard_ocr SET sieve_1 = '國英數A自42' WHERE id = 4899 AND sieve_1 = '國英數A自49';
INSERT INTO sieve_standard_ocr_deep3_noncandidate_audit (id, field, before_value, after_value, method) VALUES (5600, 'sieve_1', '(數學A+自然)23', '(數學A+自然)25', 'ai_visual_rowcrop_deep3') ON CONFLICT (id, field) DO NOTHING;
UPDATE sieve_standard_ocr SET sieve_1 = '(數學A+自然)25' WHERE id = 5600 AND sieve_1 = '(數學A+自然)23';
INSERT INTO sieve_standard_ocr_deep3_noncandidate_audit (id, field, before_value, after_value, method) VALUES (6849, 'sieve_1', '國文4', '國英4', 'ai_visual_rowcrop_deep3') ON CONFLICT (id, field) DO NOTHING;
UPDATE sieve_standard_ocr SET sieve_1 = '國英4' WHERE id = 6849 AND sieve_1 = '國文4';
INSERT INTO sieve_standard_ocr_deep3_noncandidate_audit (id, field, before_value, after_value, method) VALUES (7148, 'sieve_1', '國社16', '國社10', 'ai_visual_rowcrop_deep3') ON CONFLICT (id, field) DO NOTHING;
UPDATE sieve_standard_ocr SET sieve_1 = '國社10' WHERE id = 7148 AND sieve_1 = '國社16';
INSERT INTO sieve_standard_ocr_deep3_noncandidate_audit (id, field, before_value, after_value, method) VALUES (7152, 'sieve_1', '國社16', '國社10', 'ai_visual_rowcrop_deep3') ON CONFLICT (id, field) DO NOTHING;
UPDATE sieve_standard_ocr SET sieve_1 = '國社10' WHERE id = 7152 AND sieve_1 = '國社16';
COMMIT;
