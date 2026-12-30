-- 020_ocr_cell_results_add_gender
-- 將 gender 加入 ocr_cell_results.cell_type 的 CHECK 約束，
-- 對應 p69-batch-cells-ocr.ts 中的 COL_TYPE[2] = 'gender'（性別要求：無/男/女）。
-- Does NOT touch 001..019 files.

ALTER TABLE ocr_cell_results DROP CONSTRAINT IF EXISTS ocr_cell_results_cell_type_check;
ALTER TABLE ocr_cell_results
  ADD CONSTRAINT ocr_cell_results_cell_type_check
  CHECK (cell_type IN ('digits','decimal','level','flag','name','rule','gender'));
