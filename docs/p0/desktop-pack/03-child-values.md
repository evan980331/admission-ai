# 子表 VALUES 產生器使用說明

## 背景
子表真實 VALUES 不在 git（`data/raw`、`data/processed` 被 gitignore，
僅桌面）。產生器已備於 P0 工作區 `scripts/gen-child-rebuild-sql.py`
（+ `scripts/export-115-normalized.ts`）；入庫後路徑以 repo 實際位置為準。
紅線：ON CONFLICT DO NOTHING（年度不覆寫）、null 不補 0、
research_only 不進正式表、APCS 116 不由舊 candidate 產生（parser 缺陷，
須先完成 `02-apcs-parser-fix.md` 重解析）。

## 輸入
- 115：桌面 `data/raw/official/115/application/departments/115_<code>.htm`
  先以 repo parser 重解析匯出：
  ```powershell
  npx tsx scripts/export-115-normalized.ts   # 產 normalized-115.json（toDbRecords 形狀）
  ```
- 116：桌面 `data/processed/official/116/application/116-import-candidates.json`
  （78 補採集與 APCS 修復後須先重跑 p6 兩腳本更新 candidate）。

## 產生（dry-run 模式先行）
```powershell
# 無輸入模板模式：任何機器可跑，產 10 表 template SQL（不可直接執行）
python scripts\gen-child-rebuild-sql.py --templates --out out\child-templates

# 真實產生：桌面執行，逐表分檔、每檔 <=1000 VALUES 列（Neon Editor 貼上安全）
python scripts\gen-child-rebuild-sql.py --input115 normalized-115.json --input116 data\processed\official\116\application\116-import-candidates.json --out out\child-values
```
Join key：(year, school_code, department_code, program_type='application')
→ admission_id；department_code 僅校內唯一，必須帶 school_code。

## 對帳（入庫前必做）
預期列數（產生器 EXPECTED，115 gate/DB 基線、116 p13 基線）：
screening_subject_rules 5963/5798、second_stage_items 4228/4089、
review_requirements 2205/2162、screening_sequences 11789/11259、
apcs_requirements 387/0（修復後 116 改實測）、special_requirements
13230/213、tech_screening_groups 65/60、tech_screening_items 170/148、
admission_schedule 2205/2162、admission_notices 6662/2162。
注意已知 drift：115 DB 基線多表 +2~+6（001012 測試列等），對帳差異
須逐項歸因，不得為湊數改資料。78 補採集後 116 各表預期增加，
以 dry-run 報告為準更新期望值並記錄。

## 入庫順序
tech_screening_groups 先於 tech_screening_items（items 以 INSERT..SELECT
join groups）；其餘表無相依。每檔先跑檔尾 verification SELECT，
裁決後才執行 INSERT；執行後跑 `05-verify-queries.sql` Q4。
