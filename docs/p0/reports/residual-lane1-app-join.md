# 殘留修復線1：app 116 列表改 join v_department_name_by_year（2026-12-31）

未 commit git、未寫 DB（僅 SELECT，經 `scripts/neon_exec.py`）。
產物：overlay `longterm/residual-lane1-app-join/`（13 檔，含 README 組裝順序）。

## 盤點：以 departments.name 顯示系名的查詢（全改）

`departments.name` = 115 主檔名（repairB 裁決不覆寫）；116 與之不同 1,112/2,240。
改版前下列查詢在 116 顯示錯系名，現全改
`LEFT JOIN v_department_name_by_year dyn ON dyn.department_id=a.department_id AND dyn.year=a.year`
+ `COALESCE(dyn.department_name, d.name)` + `department_name_source`
（`department_year_identity`／`departments_master_fallback`）+
`department_name_identity_confidence`，共用片段 `src/lib/department-name.ts`：

| 查詢 | base | 備註 |
|---|---|---|
| `GET /api/admissions` 列表 | repo | `q` 搜尋同步改比對逐年顯示名（原只搜主檔名，116 新系名搜不到） |
| `GET /api/admissions/[id]` 詳情 | repairA overlay | 保留 APCS 假表下架修補 |
| `POST /api/fit-check` | repairA overlay | `dept_name` 逐年名；`departmentNameSource` 經 engine verdict 揭露 |
| `GET /api/notices`、`schedule`、`screening-rules`、`second-stage-items` | repo | 子表 route 同步 |
| `GET /api/departments` | repo | 無年度語意：新增選填 `?year=`；無 year 維持主檔名但標 `name_source=departments_master_fallback`、`meta.year=null` |
| suitability `loadDepartmentProfiles` | app-integration | 選填 `year`；未指定時 service warning 明示 115 主檔名、116 可能不同 |

盤點未改（非 departments.name 顯示）：OCR review queue（candidate 檔 research 名）、
placement（僅 dept_code）、essay-check（使用者輸入）、schools/data-sources/
review-requirements/special-requirements/tech-screening（不顯示系名）、
data 層 importer/loader（寫入主檔非顯示）。頁面層（admissions 列表/詳情、
departments、fit-check page）只消費 API 欄位，無需改。

## 驗證

DB SELECT（app SQL 形狀實跑）：

- view 覆蓋：115=2,206、116=2,240（distinct department_id 同數，join 不膨脹）。
- admissions join：115 2,206/2,206 命中且與主檔名差異 0（**115 不受影響**）；
  116 2,240/2,240 命中、1,112 列改顯示逐年名；111–114 共 198 列無 identity，
  全走 fallback 並標源（不得宣稱為該年官方系名）。
- 116 對官方索引抽樣：索引採集檔（`docs/research/116-school-data-manual-capture.md`，
  2,240 列）確定性抽 31 碼（每 97 列 + 名額不符 3 碼 011352/013012/015012 +
  detail78 代表 017552/026312/012182 + 002082/001012），app 116 名 **31/31 相符**。
  證據等級同 repairB：人工採集檔、官方即時抽樣未做、confidence 85 已由 API 揭露。
- 子表 route join 覆蓋（116）：notices 2,240/2,240、schedule 2,240/2,240、
  screening 5,798/5,798、second-stage 4,089/4,089。
- 列表形狀抽樣：002082 主檔「公民教育與活動領導學系」→ 116 顯示
  「幼兒與家庭科學學系幼兒發展與教育組(青年儲蓄帳戶組)」、source=department_year_identity。

測試（組裝環境 /tmp：repo→app-integration→repairA→本 overlay）：

- 新增 `tests/longterm/department-name-by-year.test.ts` 10 tests PASS
  （片段形狀、列表 SQL+搜尋、departments year 有/無/非法、suitability year
  傳遞+warning、verdict source 傳遞）。
- 相關既有：admissions route 4、analysis-services 14、db-adapters 5、
  eligibility-engine 19 全 PASS；`tests/longterm`+`tests/app` 共 145 PASS，
  2 FAIL 為 health route（本線未觸碰、組裝前後檔案一致，屬既有環境問題）。
- `tsc --noEmit`：本 overlay 觸及檔案 0 錯（其餘為組裝環境缺 scripts/ 的既有錯）。

## 待 coordinator

1. 組裝順序 repo→app-integration→repairA→本 overlay 後 commit（本機 clone
   落後 remote db6ae0a，組裝前與 remote 同路徑 diff；尤其 engine.ts、
   admissions/route.ts 等 repo-base 檔）。
2. suitability/departments 的 `year` 為選填、預設主檔名+標源；前端是否預設
   帶 116 由產品裁決，未在本線擅自改預設語意。
3. 111–114 fallback 名僅為主檔名標源顯示；歷史正式系名仍待同年 inventory（不變）。
