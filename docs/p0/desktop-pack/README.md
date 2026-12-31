# 桌面一鍵包（Admission AI P0 後，2026-12-31）

回桌面（`D:\落點` repo clone）後依序執行。原則：預設 dry-run；
DB 寫入、刪除、push 均須使用者裁決；不程式硬抓 CAC（人工監督 CDP）；
null 不補值、年度不覆寫、research_only 不進正式表。

## 內容

| 檔 | 用途 | 需桌面檔案 |
|---|---|---|
| `01-116-detail-78.md` | 78 列補採集步驟 | 是（CDP 採集） |
| `02-apcs-parser-fix.md` | APCS parser 修復規格（guard/表選擇/warning） | 是（3 樣本定案 layout） |
| `tests/application116-apcs-parser.test.ts` | regression test（合成例可先跑，fixture 例待樣本自動啟用） | 合成例否 |
| `03-child-values.md` | 子表 VALUES 產生器使用說明 | 是（raw/candidate） |
| `04-photo-manifest.md` + `scripts/gen-photo-manifest.py` | 原始照片 manifest 規格與產生器 | 產生器可對任意目錄 dry-run |
| `scripts/check-116-capture.py` | 78 檔採集完整性檢查（存在/大小/系碼） | 可用 `--selftest` 無檔案驗證 |
| `scripts/verify-pack.py` | 一鍵包自檢（檔案齊全、manifest schema、產驗證 SQL 路徑） | 否，任何機器可跑 |
| `05-verify-queries.sql` | 入庫後唯讀驗證查詢（SELECT only） | 否（需 DB 連線執行） |
| `run-all.ps1` | Windows 一鍵入口（預設 -DryRun，只跑檢查與指令提示） | 部分 |

## 執行順序（不可顛倒處已標）

0. 前置：`git pull` 至 main `4645c39` 以後；確認 DB 備份 branch
   `p0-baseline-20261231` 存在；`python scripts/verify-pack.py` 全綠。
1. APCS 樣本定案（`02` §1）：複製 3 個既有 116 HTML 至 fixtures，記錄 layout。
2. 修 parser + 跑 regression test（`02` §2–3）。合成例先綠、fixture 例後綠。
3. 重解析 61 列 APCS、產匯入 SQL、dry-run 對帳（`02` §4）。**不重新採集。**
4. 78 頁補採集（`01`，CDP 人工監督；017+058 共 34 列優先）。
5. 78 列重解析入庫（`01` §3）：quota 以 detail 覆核索引摘要，差異逐列記錄。
6. 子表 VALUES（`03`）：產生器產 SQL → 對帳預期列數 → 裁決後入庫。
7. 原始照片 manifest（`04`）：產生 manifest、驗證覆蓋 64 校×111–114。
8. 品質收尾（順序不可顛倒）：修 step 05 規則（查 APCS/detail、守衛
   4,368→4,446）→ `null_reason` 補標 dry-run→裁決執行 → 04 dry-run →
   套用 05。`001012` 52 列刪除裁決併行完成後才跑 05。
9. 全量驗證：跑 `05-verify-queries.sql`，逐項核對期望值；結果回報後才 push。

## BLOCKED 標示

- 步驟 1–5 需桌面 HTML／CDP，未回桌面時全數 BLOCKED，不擋文件與模組線。
- 步驟 6 需桌面 raw/candidate；產生器 `--templates` 模式任何機器可 dry-run。
- 步驟 7 需桌面原始照片；產生器本身可先以任意目錄驗證。
- 所有 DB 寫入步驟在裁決前只產 SQL/dry-run 報告，不直接 apply。
