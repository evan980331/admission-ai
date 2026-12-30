# P0 checkpoint 2026-12-31

Admission AI P0（database 補完）checkpoint。內容：reports/（盤點、對帳、驗收、裁決報告）、
scripts/（OCR 管線、後處理、SQL 產生器）、sql/exec/（DB 執行包 00–08）、計劃 v3。

未進 git 的大型產物：
- sql/ocr-full insert SQL 約 49MB（sieve_standard_ocr 9,622 列：111:2,420/112:2,438/113:2,419/114:2,345）
  與 sql/ocr-partial-test 約 12MB。產生方式：scripts/ocr-pipeline.mjs 全量重跑 256 張
  preprocessed PNG → scripts/ocr-postprocess.py 後處理 → scripts/gen-ocr-sql.py 產入庫 SQL。
  資料已入 Neon DB（sieve_standard_ocr），SQL 可由上述管線重建。
- node_modules、pylibs、ocr-out、png、tessdata 為暫存/依賴，不進 git。

狀態見 reports/P0-CHECKPOINT.md。
