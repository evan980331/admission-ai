# P6.4 Source Acquisition & Parsing Report

Generated: 2026-10-24T15:28:29.241Z
Version: source-acquisition-v0.1.0

## Summary

| Metric | Value |
|--------|-------|
| Sources processed | 14 |
| Parsed successfully | 4 |
| Unparseable | 2 |
| Damaged | 8 |
| Total records | 1025 |
| Total errors | 10 |
| Total warnings | 0 |
| SHA mismatches | 8 |

## Records by Year

| 111 | 287 |
| 112 | 242 |
| 113 | 246 |
| 114 | 250 |

## Records by Type

| stars_result | 168 |
| stage1_cut_score | 49 |
| stage1_screening_result | 202 |
| screening_rule | 355 |
| admission_outcome | 198 |
| stage1_and_stage2_result | 49 |
| year_total | 4 |

## Records by Tier

| university | 1025 |
| official | 0 |

## Source Details

| Source ID | Year | Tier | Status | Records | Errors | SHA-256 |
|-----------|------|------|--------|---------|--------|---------|
| nchu-111-selection-stats | 111 | university | damaged | 287 | 1 | cfdd99acb69821b596f4e4602fdb47a80b534cc8345e547e840486069fac6ce6 |
| nccu-111-admission-stats | 111 | university | damaged | 0 | 1 | a4cd309f6d76ac46f6be4741fc6478507cb0fb183982f80c1fad1fe72fd20717 |
| ntu-111-multiadmit | 111 | university | parsed | 0 | 0 | 5fcef6c879cc40784db8bda58c8f4ffa67ae65d19bb1b4528912541c14ba5f2d |
| ceec-112-five-standards | 112 | official | unparseable | 0 | 1 | fe90d3fbfebc2fde51681b1744c14919ee7cc69e95697661331ab8c34c154119 |
| nchu-112-selection-stats | 112 | university | damaged | 242 | 1 | ca251acae5b39f4ff70a4edb93438ac684c2c7204a88661816b4cee5f67b544c |
| nccu-112-admission-stats | 112 | university | damaged | 0 | 1 | 6a6ef6a83f6b984f29a886ae9b15eeb1c4f927fb476611641abbcbfe259d37ac |
| ntu-112-multiadmit | 112 | university | parsed | 0 | 0 | 9cfc2080e92fc32f4c00e54b880f930bb687a1fabe7e960f9f099bb2955ca106 |
| ceec-113-five-standards | 113 | official | unparseable | 0 | 1 | fe442511d58b326adffedec8115b2e4947752b28635f2186d0fd39fc079b3668 |
| nchu-113-selection-stats | 113 | university | damaged | 246 | 1 | 06d9a72ba2a7f4dd55e1f5c5df400279834dead3d865c0b8a1465abf5736ad41 |
| nccu-113-admission-stats | 113 | university | damaged | 0 | 1 | 687158af8d605155af147ece965b9e9a56f659e433baffd0ad33bd8387b1bb22 |
| ntu-113-multiadmit | 113 | university | parsed | 0 | 0 | 3ba84d444db54effd79756948f5b1cf9a63bebc6a9520104b31ee4049487f162 |
| nchu-114-selection-stats | 114 | university | damaged | 250 | 1 | dbbf80e07c6442c690fbf2cd83c7636fdd31a167ab4a71aa41c5cef09fb2f3e9 |
| nccu-114-admission-stats | 114 | university | damaged | 0 | 1 | 450c3f706e4ec7e6357b4e229fc18ca0bb209b53f42fac67ed6788a940b86ff3 |
| ntu-114-multiadmit | 114 | university | parsed | 0 | 0 | 1cb8bdbdb9b6127f6a8c6d11d276062e5b4ce9fbc41b9830f49b6a397cba2ffa |

## Policy

- No production database writes.
- All sources remain research_only.
- SHA-256 verified against source files.
