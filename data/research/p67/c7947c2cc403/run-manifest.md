# P6.7-E Photo Pipeline Run c7947c2cc403

- school: 001
- academic_year: 114
- image: data/raw/official/114/apply-sieve/report/114_001.png
- image_sha256: 35dcc4d818f0cfb32e677806aaf6a30175ea92903348612f46e0edc20e99b5f4
- image_size: 2008x3011
- source_url: https://www.cac.edu.tw/cacportal/apply_his_report/114/114_sieve_standard/report/pict/001.png
- source_page_url: https://www.cac.edu.tw/cacportal/apply_his_report/114/114_sieve_standard/report/001.htm
- captured_at: 2026-10-11T05:06:03.599Z
- acquisition_method: browser-cdp-canvas-readback
- origin_verified: false
- parser_version: photo-standardize-v0.1.0
- research_only: true
- import_eligibility: NONE (research candidate only; formal import requires GT freeze + authorization)

## Counts
- OCR words: 2869
- Path A rows: 123
- Path B rows: 95
- Standardized rows: 74
- Valid code rows: 74
- Missing quota: 15
- Auto-pass: 71 (95.9%)
- Needs human review: 3 (4.1%)
- Rule pass: 0, warning: 71, fail: 3, insufficient: 0

## Verification (Path A vs Path B)
- independently_verified: 0
- parser_agreement_only: 94
- parser_conflict: 424
- insufficient_source: 962
- mapping_uncertain: 0
- human_review: 1393

## Field Accuracy (vs ground truth)
- total: 14/29 (code=11/11, quota=3/11, eq=0/7)

## Input hashes
- report/114_001.png: 35dcc4d818f0cfb32e677806aaf6a30175ea92903348612f46e0edc20e99b5f4
- report/114_001.ocr.json: 79999f6947c50580fa0d50bf652ef2905627b9a9fdfb3894fb92274bf8c2f7e4
- report/114_001.png.meta.json: e0d998fa6de110fe6123fbcaff02e6a0e899aececc3d7b4ceed722bd68fd4091
- report/114_001.manifest.json: 368bd5a0106cc6a25661d7c016a2d7fdb90fee2e72c3c5c5436e1c52f40ed522

## Outputs
- standardized.json
- rules.json
- review-queue.json
- quality.json

## Notes
- null = 缺漏，永不補 0（AGENTS §5）
- 缺漏 / 無法辨識 / 不適用 / 有效 0 / 驗證失敗 五態分離
- 115 資料僅作為一致性參照，絕非 114 的正確答案
- 所有輸出標記 research_only，不得進入正式 DB
