# P6.7-E Photo Pipeline Run e08ff6c150e7

- school: 002
- academic_year: 114
- image: data/raw/official/114/apply-sieve/report/114_002.png
- image_sha256: f4180e684e7413e1d42a192a909e51621f72fc63c5330168e79251d3981c952b
- image_size: 2828x3756
- source_url: https://www.cac.edu.tw/cacportal/apply_his_report/114/114_sieve_standard/report/pict/002.png
- source_page_url: https://www.cac.edu.tw/cacportal/apply_his_report/114/114_sieve_standard/report/002.htm
- captured_at: 2026-10-11T06:45:58.531Z
- acquisition_method: browser-cdp-canvas-readback
- origin_verified: false
- parser_version: photo-standardize-v0.1.0
- research_only: true
- import_eligibility: NONE (research candidate only; formal import requires GT freeze + authorization)

## Counts
- OCR words: 3611
- Path A rows: 173
- Path B rows: 105
- Standardized rows: 51
- Valid code rows: 51
- Missing quota: 14
- Auto-pass: 48 (94.1%)
- Needs human review: 3 (5.9%)
- Rule pass: 1, warning: 47, fail: 3, insufficient: 0

## Verification (Path A vs Path B)
- independently_verified: 0
- parser_agreement_only: 70
- parser_conflict: 407
- insufficient_source: 1459
- mapping_uncertain: 0
- human_review: 1866

## Field Accuracy (vs ground truth)
- no ground truth available for 002

## Input hashes
- report/114_002.png: f4180e684e7413e1d42a192a909e51621f72fc63c5330168e79251d3981c952b
- report/114_002.ocr.json: 174b2a3864f8790a35c12a0bb7cc6adc785be297be37651c493f310abd1e2e40
- report/114_002.png.meta.json: 34707113ef0b1e932255d685ba1dd1be20503c81d2aef9d4f95fff34fcfeafdf
- report/114_002.manifest.json: 0f22af7bc7e6854ddd44d57d19d0f55ad0cba88f89989ec008a97d9e79f04196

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
