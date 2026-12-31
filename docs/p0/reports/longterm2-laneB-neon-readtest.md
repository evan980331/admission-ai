# 長程續跑線 B：新 API DB 查詢 Neon 唯讀實測

日期：2026-12-31 09:06–09:08（Asia/Taipei）。方法：抽出
`longterm/app-integration/src/server/analysis/db-adapters.ts` 三個 adapter 的
實際 SQL（參數以字面值代入），經 `scripts/neon_exec.py` 對 Neon 唯讀執行
（全程 SELECT，未寫 DB）。essay-check 為純函數、無 DB 路徑，未實測查詢。
另實測 `trend-queries.sql` 草案 Q1–Q5 與全表值域/null 分布。

**重要前提：實測期間 DB 有其他線同時寫入。** 116 年 admissions 在數分鐘內
於 2,162 ↔ 2,240 列間來回（78 列 PARTIAL 被刪後重建；PARTIAL 62 ↔ 140），
系碼 003522 的 admission 列一度查無、隨後復現。以下列數為時點值；
sieve／departments／schools／review_requirements 在期間穩定。

時點總量：sieve_standard_ocr 9,622；departments 2,284；schools 64；
department_admissions 4,644（115 READY 2,206；116 READY 2,100 + PARTIAL 140）；
review_requirements 4,368；second_stage_items 8,267。view 共 6 個存在
（v_admission_wide 等），v_admission_wide 與 department_admissions 同為 4,644。

## 每端點查詢與結果

### POST /api/placement — loadPlacementHistory(departmentCode)

SQL：`sieve_standard_ocr` 28 欄 SELECT，`WHERE dept_code=$1`，全 review_status。

| 參數 | 列數 | 結果 |
|---|---|---|
| `001012`（臺大中文） | 4 | 111–114 各 1 列 general/無，quota 21/21/23/23；chk 前標/均標/`--`；mul numeric 以字串回傳（`"3.0"`），mapper `Number()` 可處理；`--` 的 mul 為 null |
| `031172`（多組別） | 58 | other 組 111–113 共 57 列 + general 114 pending 1 列 → service 多組別守衛會回 null 請選組，符合設計 |
| `999999` | 0 | 回 null+reason 路徑正確 |

欄位全存在。型別：`school_code char(3)`、`dept_code char(6)`（無 padding 問題，
長度恆 3/6，dept_code null 2 列）；quota integer（null 3 列、0 值 12 列）；
mul_* numeric；chk_*/sieve_* text；source_file/parser_version 無 null。

值域（9,622 列 × 6 科 = 57,732 格）：

- chk_*：僅五標 + `--`（41,594 格），**無 null、無異常值**。注意 adapter 把
  `--`（不適用）與 null（缺漏）都映為 null，contracts 註解宣稱兩者區分，
  實際邊界未區分——語意決策，未改，僅記錄。
- mul_*：null 44,650/57,732（77%）；非 null 值域 1.0–30.0，合理。
  adapter 未選 `mul_combo`（非 null 2,292 列）與 `chk_listening`
  （A/B/C，非 `--` 190 列）——placement 不用，屬設計範圍。
- block_category：general 7,856 / other 1,482 / apcs 220 / hope 32 /
  youth_savings 32 / unknown 0，皆在 mapper 列舉內。
- review_status：accepted 4,404 / pending 5,215 / rejected 3 / flagged 0。
- gender：無 9,556 / 女 37 / 男 26 / unknown 3，無 null。

**發現並修復（唯一程式錯誤）：sieve 組合格式以括號形為主，parser 解析不了。**
非 `--` 的 sieve 格 15,584 個中：single 9,423、括號組合全名
`(國文+英文)28` 型 2,088（13.4%；general usable 1,831 格、涉及 921 個系碼）、
裸組合全名僅 18、其餘 unparsed 4,055（縮寫組合 國英數A自 型、主修/素描/APCS
等非學測科目，維持 unparsed 不猜測，符合模組決策）。修復前括號組合全落
unparsed → 該年 verdict unknown、bindingMargin 可能 null，placement 大面積
退化為「資料不足」。已修 `parseSieveStep` 接受括號包裹的全名組合
（縮寫標籤 `(國文+英)28` 仍拒絕），raw 原文保留。

### POST /api/suitability — loadDepartmentProfiles(filter)

SQL：`departments JOIN schools ON s.id=d.school_id`，可選
`department_code = ANY($n)` / `school_code=$n`，`LIMIT 5001`。

| 參數 | 列數 | 結果 |
|---|---|---|
| codes `[001012,001022,999999]` | 2 | 999999 靜默無列（合理）；school/dept 名稱正確 |
| schoolCode `001` | 73 | 臺大 73 系 |
| 無篩選 | 2,284 | < 5,000 上限，truncated=false |

departments 2,284 列、department_code 無重複（distinct 2,284）、
academic_year 全 null、is_active 全 true、dept/school 名稱無 null。
**`schools.location` 64/64 全 null** → region 恆 null：
excludedRegions 永不命中、assess 會在有 excludedRegions 時加 evidenceGap
（行為正確，不誤判排除），但地區排除功能目前無資料可用。已更新 adapter
註解記錄此實況（原註解稱 free text 原文）。

### POST /api/evidence — loadEvidenceRequirements(year, code, programType)

三段查詢：admission id（JOIN departments/admission_programs/data_sources，
source_type IN official/university）→ review_requirements → second_stage_items。

| 參數 | 結果 |
|---|---|
| 115 / `001012` / application | admission 1 列（READY, official）；review 1 列；second_stage 3 列（審查資料 25%、語文測驗筆試 20%、寫作筆試 15%） |
| 116 / `001012` / application | 同上（READY, official；review 1、second_stage 3） |
| 116 / `003522` / application | PARTIAL 缺明細列：review 0、second_stage 0（實測期間該列一度被併發寫入刪除，查詢回 0 列；兩種狀態 adapter 皆回 `[]` → service 警告路徑正確） |
| 115 / `999999`；115 / `001012` / stars | 皆 0 列（admission_programs 僅 application，111–116 各 1 列；stars 等 programType 目前無資料，回 `[]`+警告） |

- (year, department_code, program_type) 無重複組，`LIMIT 1` 無歧義。
- data_sources 僅 official（9）與 research_only（4），無 university；
  115/116 admissions 來源全 official，隔離條件不誤殺。111–114 admissions
  198 列 quality_status null。
- 覆蓋：115 全部 2,206 列皆有 review+second_stage；116 有 78 列兩者皆無
  （即 PARTIAL 缺明細批）。
- **review_requirements 的 category_name / category_code / description /
  required 全表 null（4,368/4,368）**，項目文字只在 source_text
  （無 null）→ mapper 的 fallback 名稱「審查資料項目（名稱缺漏）」目前
  恆被使用，requirementText=source_text、weightText=null，null 語意正確
  但名稱無資訊量。已更新 adapter 註解記錄。
- second_stage_items：name/weight/position 無 null；requirement null
  7,618/8,267（92%）；item_type 全 null（adapter 未用）。

### POST /api/essay-check

無 DB 查詢（純函數），不在本次實測範圍。

### trend-queries.sql 草案 Q1–Q5（附帶實測）

Q1（001012, accepted/pending）4 列；Q2 逐年 null 稽核正常（flagged 全 0、
rejected 112 年 2 / 113 年 1）；Q3 115 與 116 的 001012 皆回 5 列
screening_subject_rules（multiplier null 科目保留 null，不補 0）；
Q4 view parity 4,644=4,644、quality_null 198；Q5 校碼 001 回 302 列。
草案 SQL 全可執行、欄位皆存在。

## 錯誤與修復清單（整合目錄，未寫 DB、未改模組語意）

1. `src/domain/algorithm-ready/contracts.ts`：`parseSieveStep` 接受括號
   組合 `(國文+英文)28`（2,088 格、921 系碼受影響）；縮寫組合仍 unparsed。
2. `tests/longterm/contracts.test.ts`：新增括號組合與括號縮寫拒絕案例。
3. `src/server/analysis/db-adapters.ts`：兩處註解更新為實測實況
   （location 全 null；review category/description 全 null），行為未變。

驗證：repo 複本 overlay 整合目錄後
`vitest run tests/longterm/{contracts,placement,db-adapters}.test.ts`
→ 3 files / 22 tests 全 PASS（overlay 已刪除，未動 repo 工作樹）。

## 未修、待決策（記錄不擅改）

- chk `--` 與 null 在 adapter 邊界合併為 null，與 contracts 註解的區分
  宣稱不一致；要區分需改 HistoricalSieveStandard 型別，屬模組語意決策。
- quota=0 共 12 列（accepted 5 / pending 7）：validate 僅 warning、仍 usable；
  placement 不用 quota，無直接影響，資料面待審。
- suitability 地區排除、evidence 項目名稱目前無資料支撐（location、
  category_name 全 null），功能面為 evidenceGap/警告呈現，非錯誤。
- 實測期間 116 年 78 列被併發刪建，列數為時點值；coordinator 驗收時
  應在無併發寫入時複核 116 總量（2,240）與 PARTIAL 數。
