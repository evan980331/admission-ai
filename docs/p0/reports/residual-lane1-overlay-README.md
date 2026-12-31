# residual lane1 app overlay：116 列表改 join 逐年系名（2026-12-31）

組裝順序：repo → `longterm/app-integration` → `longterm/repairA-app-overlay`
→ 本 overlay（同相對路徑覆蓋）。未在本機 git commit；coordinator 統一處理。
前置：DB 已執行 repairB（`v_department_name_by_year` 存在，115=2,206／116=2,240）。

原則：`departments.name` 是 115 主檔名、不覆寫；逐年顯示一律
`LEFT JOIN v_department_name_by_year dyn ON dyn.department_id = a.department_id AND dyn.year = a.year`，
`COALESCE(dyn.department_name, d.name)` + `department_name_source`
（`department_year_identity`／`departments_master_fallback`）+
`department_name_identity_confidence`（fallback 為 null）。
共用片段在 `src/lib/department-name.ts`，禁止再寫裸 `d.name AS department_name`。

| overlay 檔案 | base | 修補 |
|---|---|---|
| `src/lib/department-name.ts` | 新增 | join/select/source 標籤共用片段 |
| `src/app/api/admissions/route.ts` | repo | 列表逐年系名；`q` 搜尋改比對顯示名（逐年名） |
| `src/app/api/admissions/[id]/route.ts` | repairA overlay | 詳情逐年系名 + source/confidence |
| `src/app/api/fit-check/route.ts` | repairA overlay | `dept_name` 逐年名 + `departmentNameSource` |
| `src/domain/eligibility/engine.ts` | repo | verdict 傳遞 `departmentNameSource`（缺省 null） |
| `src/app/api/notices/route.ts` | repo | 逐年系名 + source |
| `src/app/api/schedule/route.ts` | repo | 同上 |
| `src/app/api/screening-rules/route.ts` | repo | 同上 |
| `src/app/api/second-stage-items/route.ts` | repo | 同上 |
| `src/app/api/departments/route.ts` | repo | 新增選填 `?year=`：有 year 用逐年名搜尋/顯示；無 year 維持 115 主檔名且 `name_source=departments_master_fallback`、`meta.year=null` |
| `src/server/analysis/db-adapters.ts` | app-integration | `loadDepartmentProfiles` 選填 `year`，同上標源 |
| `src/server/analysis/services.ts` | app-integration | suitability 選填 `year` 傳遞；未指定時 warning 明示系名為 115 主檔名 |
| `tests/longterm/department-name-by-year.test.ts` | 新增 | 10 tests：片段、列表 SQL、departments year、suitability、verdict source |

未改（盤點後判定非 departments.name 顯示）：OCR review queue 系名來自
candidate 檔（research）；placement 只用 dept_code；essay-check 系名由使用者輸入；
schools/data-sources/review-requirements/special-requirements/tech-screening
不顯示系名；data 層 importer/loader 是寫入主檔、非顯示。

fallback 語意：111–114 admissions 無 identity 列（198 列），顯示主檔名但
source 標 `departments_master_fallback`，不得宣稱為該年度官方系名。
116 identity confidence=85（官方即時抽樣未做，repairB GATE 記錄），
API 以 `department_name_identity_confidence` 揭露。

回滾：git revert 組裝 commit（DB 不需回滾，view 保留無害）。
