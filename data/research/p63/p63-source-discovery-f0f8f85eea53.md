# P6.3 歷史資料來源發現報告（111–114 年）

產生時間：2026-10-24T14:46:43.505Z
發現版本：historical-source-discovery-v0.1.0
研究性質：research_only，不寫入正式資料表，不進行網路請求

## 來源彙總

| 指標 | 數量 |
|------|------|
| 來源總數 | 23 |
| 官方來源 | 7 |
| 第三方來源 | 4 |
| 大學來源 | 12 |
| 已取得本地檔案 | 14 |
| 僅 source_exists（未取得） | 9 |
| 可匯入正式表 | 0 |

### 各年度來源

| 年度 | 來源數 | 已取得 | 未取得 |
|------|--------|--------|--------|
| 111 | 5 | 3 | 2 |
| 112 | 6 | 4 | 2 |
| 113 | 6 | 4 | 2 |
| 114 | 6 | 3 | 3 |

## 詳細來源清單

### 111 年

| 來源 ID | 層級 | 狀態 | 本地檔案 | 可取得 | 封鎖原因 |
|---------|------|------|----------|--------|----------|
| cac-111-official-pages | official | source_exists | 否 | 否 | not acquired; robots Disallow:/; fail-closed |
| fingertips-111-tsv | third_party | source_exists | 否 | 是 | not_downloaded; hash_unverified; third_party |
| nchu-111-selection-stats | university | source_acquired | 是 | 是 | university_source_research_only; single-school coverage |
| nccu-111-admission-stats | university | source_acquired | 是 | 是 | university_source_research_only; single-school coverage |
| ntu-111-multiadmit | university | source_acquired | 是 | 是 | university_source_research_only; single-school coverage |

### 112 年

| 來源 ID | 層級 | 狀態 | 本地檔案 | 可取得 | 封鎖原因 |
|---------|------|------|----------|--------|----------|
| cac-112-official-pages | official | source_exists | 否 | 否 | not acquired; robots Disallow:/; fail-closed |
| fingertips-112-tsv | third_party | source_exists | 否 | 是 | not_downloaded; hash_unverified; third_party |
| ceec-112-five-standards | official | source_acquired | 是 | 是 | SQL grass cao not executed; five-standard data not in admission schema |
| nchu-112-selection-stats | university | source_acquired | 是 | 是 | university_source_research_only; single-school coverage |
| nccu-112-admission-stats | university | source_acquired | 是 | 是 | university_source_research_only; single-school coverage |
| ntu-112-multiadmit | university | source_acquired | 是 | 是 | university_source_research_only; single-school coverage |

### 113 年

| 來源 ID | 層級 | 狀態 | 本地檔案 | 可取得 | 封鎖原因 |
|---------|------|------|----------|--------|----------|
| cac-113-official-pages | official | source_exists | 否 | 否 | not acquired; robots Disallow:/; fail-closed |
| fingertips-113-tsv | third_party | source_exists | 否 | 是 | not_downloaded; hash_unverified; third_party |
| ceec-113-five-standards | official | source_acquired | 是 | 是 | SQL grass cao not executed; five-standard data not in admission schema |
| nchu-113-selection-stats | university | source_acquired | 是 | 是 | university_source_research_only; single-school coverage |
| nccu-113-admission-stats | university | source_acquired | 是 | 是 | university_source_research_only; single-school coverage |
| ntu-113-multiadmit | university | source_acquired | 是 | 是 | university_source_research_only; single-school coverage |

### 114 年

| 來源 ID | 層級 | 狀態 | 本地檔案 | 可取得 | 封鎖原因 |
|---------|------|------|----------|--------|----------|
| university-tw-114-results | third_party | source_exists | 否 | 是 | third_party_source_not_official; no official cross-check |
| cac-114-official-pages | official | source_exists | 否 | 否 | robots Disallow:/; fail-closed; not acquired |
| ceec-114-115-five-standards-pdf | official | source_exists | 否 | 否 | robots conservative policy; not downloaded |
| nchu-114-selection-stats | university | source_acquired | 是 | 是 | university_source_research_only; single-school coverage |
| nccu-114-admission-stats | university | source_acquired | 是 | 是 | university_source_research_only; single-school coverage |
| ntu-114-multiadmit | university | source_acquired | 是 | 是 | university_source_research_only; single-school coverage |

## 匯入資格檢查

| 年度 | 可匯入 | 封鎖原因 |
|------|--------|----------|
| 111 | 否 | cac-111-official-pages: CAC robots.txt Disallow:/; project policy is fail-closed; requires manual open + CDP readback under authorization; cac-111-official-pages: not acquired; robots Disallow:/; fail-closed; cac-111-official-pages: status=source_exists (not mapped/verified); fingertips-111-tsv: tier=third_party (not official); fingertips-111-tsv: not_downloaded; hash_unverified; third_party; fingertips-111-tsv: status=source_exists (not mapped/verified); nchu-111-selection-stats: tier=university (not official); nchu-111-selection-stats: university_source_research_only; single-school coverage; nchu-111-selection-stats: status=source_acquired (not mapped/verified); nccu-111-admission-stats: tier=university (not official); nccu-111-admission-stats: university_source_research_only; single-school coverage; nccu-111-admission-stats: status=source_acquired (not mapped/verified); ntu-111-multiadmit: tier=university (not official); ntu-111-multiadmit: university_source_research_only; single-school coverage; ntu-111-multiadmit: status=source_acquired (not mapped/verified) |
| 112 | 否 | cac-112-official-pages: CAC robots.txt Disallow:/; project policy is fail-closed; requires manual open + CDP readback under authorization; cac-112-official-pages: not acquired; robots Disallow:/; fail-closed; cac-112-official-pages: status=source_exists (not mapped/verified); fingertips-112-tsv: tier=third_party (not official); fingertips-112-tsv: not_downloaded; hash_unverified; third_party; fingertips-112-tsv: status=source_exists (not mapped/verified); ceec-112-five-standards: SQL grass cao not executed; five-standard data not in admission schema; ceec-112-five-standards: status=source_acquired (not mapped/verified); nchu-112-selection-stats: tier=university (not official); nchu-112-selection-stats: university_source_research_only; single-school coverage; nchu-112-selection-stats: status=source_acquired (not mapped/verified); nccu-112-admission-stats: tier=university (not official); nccu-112-admission-stats: university_source_research_only; single-school coverage; nccu-112-admission-stats: status=source_acquired (not mapped/verified); ntu-112-multiadmit: tier=university (not official); ntu-112-multiadmit: university_source_research_only; single-school coverage; ntu-112-multiadmit: status=source_acquired (not mapped/verified) |
| 113 | 否 | cac-113-official-pages: CAC robots.txt Disallow:/; project policy is fail-closed; requires manual open + CDP readback under authorization; cac-113-official-pages: not acquired; robots Disallow:/; fail-closed; cac-113-official-pages: status=source_exists (not mapped/verified); fingertips-113-tsv: tier=third_party (not official); fingertips-113-tsv: not_downloaded; hash_unverified; third_party; fingertips-113-tsv: status=source_exists (not mapped/verified); ceec-113-five-standards: SQL grass cao not executed; five-standard data not in admission schema; ceec-113-five-standards: status=source_acquired (not mapped/verified); nchu-113-selection-stats: tier=university (not official); nchu-113-selection-stats: university_source_research_only; single-school coverage; nchu-113-selection-stats: status=source_acquired (not mapped/verified); nccu-113-admission-stats: tier=university (not official); nccu-113-admission-stats: university_source_research_only; single-school coverage; nccu-113-admission-stats: status=source_acquired (not mapped/verified); ntu-113-multiadmit: tier=university (not official); ntu-113-multiadmit: university_source_research_only; single-school coverage; ntu-113-multiadmit: status=source_acquired (not mapped/verified) |
| 114 | 否 | university-tw-114-results: tier=third_party (not official); university-tw-114-results: third_party_source_not_official; no official cross-check; university-tw-114-results: status=source_exists (not mapped/verified); cac-114-official-pages: CAC robots.txt Disallow:/; project policy is fail-closed; requires manual open + CDP readback under authorization; cac-114-official-pages: robots Disallow:/; fail-closed; not acquired; cac-114-official-pages: status=source_exists (not mapped/verified); ceec-114-115-five-standards-pdf: CEEC conservative download policy; requires manual download + SHA freeze + review; ceec-114-115-five-standards-pdf: robots conservative policy; not downloaded; ceec-114-115-five-standards-pdf: status=source_exists (not mapped/verified); nchu-114-selection-stats: tier=university (not official); nchu-114-selection-stats: university_source_research_only; single-school coverage; nchu-114-selection-stats: status=source_acquired (not mapped/verified); nccu-114-admission-stats: tier=university (not official); nccu-114-admission-stats: university_source_research_only; single-school coverage; nccu-114-admission-stats: status=source_acquired (not mapped/verified); ntu-114-multiadmit: tier=university (not official); ntu-114-multiadmit: university_source_research_only; single-school coverage; ntu-114-multiadmit: status=source_acquired (not mapped/verified) |

## 建議

- Year 111: 3 source file(s) acquired locally. Consider parsing and cross-checking before any import consideration.
- Year 112: 4 source file(s) acquired locally. Consider parsing and cross-checking before any import consideration.
- Year 113: 4 source file(s) acquired locally. Consider parsing and cross-checking before any import consideration.
- Year 114: UTW-114 TSV acquired (third_party). CAC official pages blocked. University sources available for cross-check.
- No historical year is import-eligible to formal tables. All sources remain research_only.

## 政策聲明

- 第三方來源不得自動升級為官方。
- CAC 官方頁面受 robots 政策阻擋，fail-closed，不進行自動抓取。
- 所有來源保持 research_only，不得匯入正式表。
- migration 008 尚未套用至 production，此模組僅使用記憶體中登錄。

