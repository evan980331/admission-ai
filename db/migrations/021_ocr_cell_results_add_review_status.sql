-- 021_ocr_cell_results_add_review_status
-- 將 'review' 加入 ocr_cell_results.snap_status 的 CHECK 約束，
-- 表示 OCR 結果需要人工複審（與 pending_review 不同：pending_review 是 OCR 未產生結果，
-- review 是 OCR 產生了結果但未通過規則驗證）。
-- Does NOT touch 001..020 files.

ALTER TABLE ocr_cell_results DROP CONSTRAINT IF EXISTS ocr_cell_results_snap_status_check;
ALTER TABLE ocr_cell_results
  ADD CONSTRAINT ocr_cell_results_snap_status_check
  CHECK (snap_status IN ('exact','near','mismatch','pending_review','review'));
