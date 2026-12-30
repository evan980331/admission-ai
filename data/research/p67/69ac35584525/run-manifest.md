# P6.7-E Photo Pipeline Run 69ac35584525

- school: 008
- academic_year: 114
- image: data/raw/official/114/apply-sieve/report/114_008.png
- image_sha256: a181de043229e86b5bfbc83fb443f9dabf6c9ec642141d290d6f05cad3e9a4d1
- image_size: 2828x1800
- source_url: https://www.cac.edu.tw/cacportal/apply_his_report/114/114_sieve_standard/report/pict/008.png
- source_page_url: https://www.cac.edu.tw/cacportal/apply_his_report/114/114_sieve_standard/report/008.htm
- captured_at: 2026-10-11T06:46:08.486Z
- acquisition_method: browser-cdp-canvas-readback
- origin_verified: false
- parser_version: photo-standardize-v0.1.0
- research_only: true
- import_eligibility: NONE (research candidate only; formal import requires GT freeze + authorization)

## Counts
- OCR words: 1823
- Path A rows: 79
- Path B rows: 59
- Standardized rows: 42
- Valid code rows: 42
- Missing quota: 10
- Auto-pass: 42 (100.0%)
- Needs human review: 0 (0.0%)
- Rule pass: 0, warning: 42, fail: 0, insufficient: 0

## Verification (Path A vs Path B)
- independently_verified: 0
- parser_agreement_only: 17
- parser_conflict: 395
- insufficient_source: 652
- mapping_uncertain: 0
- human_review: 1049

## Field Accuracy (vs ground truth)
- total: 71/118 (code=42/42, quota=29/34, eq=0/42)

## Input hashes
- report/114_008.png: a181de043229e86b5bfbc83fb443f9dabf6c9ec642141d290d6f05cad3e9a4d1
- report/114_008.ocr.json: 9739668278b183e7c0300366f79d854e8abc6ae7e77217724f3a6ecc36d0edcd
- report/114_008.png.meta.json: 81d56b594486b1a162adb7ff7cef860555e048d85489fb9a19140c03598f9fed
- report/114_008.manifest.json: eff1b95625b1874dcbe3b3c9329cc9296e6465b8f79a55679cf9421696c9e1fd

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
