# P13.0 Baseline reconciliation

Generated: 2026-11-29T06:43:53.031Z

## DB counts

| year | admissions | url NULL | sha NULL | parser NULL | quality NULL | source NULL |
|---|---|---|---|---|---|---|
| 111 | 48 | 0 | 48 | 48 | 48 | 0 |
| 112 | 49 | 0 | 49 | 49 | 49 | 0 |
| 113 | 50 | 0 | 50 | 50 | 50 | 0 |
| 114 | 52 | 1 | 52 | 52 | 51 | 0 |
| 115 | 2207 | 1 | 1 | 1 | 0 | 0 |
| 116 | 2162 | 0 | 0 | 0 | 0 | 0 |

## Child table coverage

| year | rules | stage2 | review | tech groups | apcs | special |
|---|---|---|---|---|---|---|
| 111 | 0 | 0 | 0 | 0 | 0 | 0 |
| 112 | 0 | 0 | 0 | 0 | 0 | 0 |
| 113 | 0 | 0 | 0 | 0 | 0 | 0 |
| 114 | 0 | 0 | 0 | 0 | 0 | 0 |
| 115 | 5965 | 4231 | 2206 | 65 | 387 | 13236 |
| 116 | 5798 | 4089 | 2162 | 60 | 0 | 213 |

## Detail HTML/meta vs DB

### 115

- disk: 2206 htm / 2206 meta (dir exists)
- DB: 2207 rows
- in file, not in DB: 0
  - (none)
- in DB, not in file: 1
  - TEST-CS
- htm without meta: 0

### 116

- disk: 2206 htm / 2206 meta (dir exists)
- DB: 2162 rows
- in file, not in DB: 44
  - 014532, 014542, 014552, 014562, 019112, 032352, 032362, 035302, 036392, 036402, 042472, 042482, 042492, 044112, 046552, 046562, 046572, 046582, 047262, 047272, 047282, 051592, 051602, 056182, 056192, 056202, 056212, 059512, 059522, 059532, 059542, 079182, 079192, 079202, 079212, 079222, 079232, 079242, 079252, 110182, 110192, 130222, 153242, 153252
- in DB, not in file: 0
  - (none)
- htm without meta: 0

## Historical OCR inventory

| year | PNG | pipeline-completed | OCR JSON on disk | missing (disk) | state-only |
|---|---|---|---|---|---|
| 111 | 64 | 64 | 64 | 0 | 0 |
| 112 | 64 | 64 | 11 | 53 | 53 |
| 113 | 64 | 64 | 0 | 64 | 64 |
| 114 | 64 | 64 | 3 | 61 | 61 |

- PNGs without an OCR JSON artifact in data/raw/official/*/apply-sieve/report: **178**.
- Note: `scripts/p12/batch-ocr.mjs` processes images in memory and writes evidence/completeness rows to the DB; it does not persist per-image OCR JSON under batches/. `pipeline-completed` (from state.json) is therefore the authoritative OCR progress, and the DB coverage tables are the authoritative output.
- p12 state.json claims 256 images across 32 batches (pipeline p12.1-batch-ocr-v1.0.0); disk artifacts differ — see state-only column.

### OCR missing stems

- 112 (53): 112_013, 112_014, 112_015, 112_016, 112_017, 112_018, 112_019, 112_020, 112_021, 112_022, 112_023, 112_026, 112_027, 112_028, 112_030, 112_031, 112_032, 112_033, 112_034, 112_035, 112_036, 112_038, 112_039, 112_040, 112_041, 112_042, 112_044, 112_045, 112_046, 112_047, 112_050, 112_051, 112_056, 112_058, 112_059, 112_060, 112_063, 112_065, 112_079, 112_099, 112_100, 112_101, 112_108, 112_109, 112_110, 112_112, 112_113, 112_130, 112_134, 112_150, 112_151, 112_152, 112_153
- 113 (64): 113_001, 113_002, 113_003, 113_004, 113_005, 113_006, 113_007, 113_008, 113_009, 113_011, 113_012, 113_013, 113_014, 113_015, 113_016, 113_017, 113_018, 113_019, 113_020, 113_021, 113_022, 113_023, 113_026, 113_027, 113_028, 113_030, 113_031, 113_032, 113_033, 113_034, 113_035, 113_036, 113_038, 113_039, 113_040, 113_041, 113_042, 113_044, 113_045, 113_046, 113_047, 113_050, 113_051, 113_056, 113_058, 113_059, 113_060, 113_063, 113_065, 113_079, 113_099, 113_100, 113_101, 113_108, 113_109, 113_110, 113_112, 113_113, 113_130, 113_134, 113_150, 113_151, 113_152, 113_153
- 114 (61): 114_003, 114_004, 114_005, 114_006, 114_007, 114_009, 114_011, 114_012, 114_013, 114_014, 114_015, 114_016, 114_017, 114_018, 114_019, 114_020, 114_021, 114_022, 114_023, 114_026, 114_027, 114_028, 114_030, 114_031, 114_032, 114_033, 114_034, 114_035, 114_036, 114_038, 114_039, 114_040, 114_041, 114_042, 114_044, 114_045, 114_046, 114_047, 114_050, 114_051, 114_056, 114_058, 114_059, 114_060, 114_063, 114_065, 114_079, 114_099, 114_100, 114_101, 114_108, 114_109, 114_110, 114_112, 114_113, 114_130, 114_134, 114_150, 114_151, 114_152, 114_153

## Provenance infrastructure

- source_records: 2
- row_source_links by year: 115=2206, 116=2162
- data_import_runs: 6

## TEST fixtures present in formal tables

- 114 TEST-TPU/TEST-CS source_id=2c7fc42b-5eaf-4a1e-8da4-d6d6d763a7b7 quality=QUARANTINE
- 115 TEST-TPU/TEST-CS source_id=2c7fc42b-5eaf-4a1e-8da4-d6d6d763a7b7 quality=QUARANTINE

## Notes

- 116 index has 2,240 codes; 44 captured pages are CAC 404; the rest of the difference is the 78 never-captured pages (see 116-index-reconciliation.md).
- All numbers above are read-only observations; no writes were performed by this script.
