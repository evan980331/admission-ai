# Admission AI — 專案現況總覽

> 本檔整理 `D:\落點` 專案內容，綜合 `README.md`、`plan.md` 與程式碼／Git 狀態。
> 最後整理日期：2026-10-23。現階段定位：**資料基礎建設階段**，非產品上線階段。

## 1. 專案簡介

- **名稱**：Admission AI 升學輔助平台（repo `admission-ai`）。
- **定位**：升學輔助平台，**落點分析只是其中一個模組**，不是整個專案。
- **現階段**：資料基礎建設（官方招生資料取得／解析／normalization／稽核），不提供錄取機率、不宣稱模型準確率、不提供選填建議。
- **四類獨立功能**（皆須各自驗證，不可混用）：客觀錄取機率、適合程度、學習歷程證據、申請文章分析；加上落點分析模組。
- **名詞紅線**：「落點／機率／適合／推薦」不可混用；未經回測數字不得稱準確率。

## 2. 技術架構

- Next.js 14 + TypeScript + ESLint + Prettier
- PostgreSQL on Neon（app 用 `@neondatabase/serverless`；migration／scripts 用 `pg`）
- Raw SQL migrations（可重複部署，`schema_migrations` 追蹤；`005` 僅冪等 DML）
- 測試：vitest（最新全量 **1067 tests / 86 files 全過**）
- typecheck（`tsc --noEmit`）與 lint 全綠為合併前門檻
- 秘密僅進 `.env.local` / Neon secrets，永不進 Git

## 3. 目錄結構概覽

| 路徑 | 說明 |
|---|---|
| `db/` | schema / migration / seed |
| `src/data/importers/official/application115/` | 官方簡章 CSV 解析與 import pipeline |
| `src/data/importers/official/application115/detail/` | 招生 detail HTML 解析（layout-A/B） |
| `src/data/acquisition/` + `scripts/admission-acquire.ts` | Acquisition（單分頁 CDP、PENDING/LOAD_REQUIRED） |
| `src/data/discovery/official/application115/` | 學校/系組 inventory（10 校、496 筆、010 不存在） |
| `src/data/normalization/admission115.ts` + `scripts/normalize-admission-115.ts` | Normalization（DB 來源、dry-run、reconcile） |
| `src/data/sieve/` | 歷史超篩比對／UTW 驗證／identity 等研究管線 |
| `src/server/prediction/` | Prediction 介面（僅 types，一律回 null + 警告） |
| `src/domain/student/` | 學生/志願 domain types（types only） |
| `src/app/review/p50/` | P5.1 歷史招生人工審查工作台（localhost:3101） |
| `scripts/` | 各階段腳本（acquire/queue/normalize/validate/研究） |
| `tests/` | vitest 測試（1067 項） |
| `data/research/` | 研究產物（research_only，不入正式 DB） |
| `docs/` | 資料來源政策、研究文件 |

## 4. 已完成事項

### P1：schema / migration / seed / validation / prediction 介面 — 完成
### P2：官方 CSV import pipeline（含 `data_import_runs` bookkeeping）— 完成
### P3：115 學年度 10 校共 **496/496 LOADED**
（001=73、002=58、003=51、004=65、005=25、006=47、007=32、008=43、009=45、011=57；010 官方不存在），pending=0、failed=0。
### P3.5：inventory 擴充（004~009、011）+ regression tests — 完成
### P4（001~003，182 筆）：normalization + reconcile import + gate — PASS
### P4.1（全庫 496）：dry-run 發現 2 筆缺口，gate FAIL（見問題段），未 import
### P4.2：008 凍結 GT 43 列；高信心 precision 11/11、誤放 0；recall 不宣稱
### P4.3：001/002 研究模式已跑；母體未知；Docker 不需要；匯入條件全未滿足
### P4.4：Neon 唯讀稽核、來源盤點、語意缺口修正（null→`--` 守衛 + 6 項測試）、模型資料契約提案
### P4.5–P4.9：111–115 歷年超篩資料庫建置研究（取得 5 鏡像 SHA 驗證、統一管線、offset 修復、品質報告）
### P5.0：缺口攻堅與凍結（002 52 列 provisional、`*` 定案、115 缺因閉合）
### P5.1：歷史招生人工審查工作台（`/review/p50`，77 筆佇列、圖片白名單、append-only decisions）
### P5.2：映射安全（002452→002382 三態）、分組邊界、CAC 擷取驗證
### P5.3：缺口盤點（320 列 × 7 態）與人工擷取流程
### P5.4：高風險 rekey 核實（11 筆全 REVIEW，0 VERIFIED）
### P5.5：既有圖片複核與受控補齊（13/13 第二人同意）

### P13.0（2026-11-29）：DB 補完第一輪（provenance／116 子表／115 gate 品質）
- 115：2,206 筆回填 `source_url`／`source_html_sha256`／`parser_version`／`source_captured_at`；建立 `CAC 115 Detail Page` source record 與 2,206 筆 `row_source_links`。
- 116：2,162 筆回填 `source_url`；補 `review_requirements` 2,162、`tech_screening_groups` 60／items 148、`special_requirements` 213（offshore 208 + 既有 gender 5）、8 筆降 `PARTIAL`。
- 115 gate：逐校重驗 63/64 PASS → `READY` 2,133、`PARTIAL` 73（001，含 `001012` 二階列數 drift）、`QUARANTINE` 1（TEST fixture）。
- 111–114 OCR：256/256 張完成（P13.D）；`historical_admission_results` 610 筆、證據 9,536、完整度 9,481；待確認欄位 5,782（仍待人工複審）。
- 尚未完成：116 78 頁未採集與 44 頁 404（需 Chrome CDP）、`apcs` 116（candidate 區塊為時程表，屬 parser 缺陷）、25 欄 parser（倍率／同分參酌／術科）、`001012` 二階列 drift reconcile。

## 5. 進行中 / 未提交修改

Git 工作樹目前有大量未提交變更（含 `.env.example`、`package.json`、`src/`、`tests/`、`data/research/`、`scripts/` 等），以及大量未追蹤研究檔案。近期提交（git log）最後為 `fix(research): assert the pipeline is tracked...`。本輪未執行 commit/push。

## 6. 待做 / 規劃中

- P4.1 gate 修復：支援術科 `table.tech` 版面二階提取（008432、009432），需另開任務 + regression test，不可順手改
- P4.1 正式 import：待 gate PASS 後以 `--import` 執行（現階段禁止）
- 33 筆 rekey 提案人工確認（第二人判讀）
- 002 主表體缺列補齊
- 111–113 實圖取得與 page_readable（需操作者手開瀏覽器，授權前提）
- `*` 圖例／變體人工仲裁（8 筆）
- migration 授權與執行（`historical_screening_rules` 草案在 `data/research/p5r/`，禁止移入 `db/migrations/` 未授權）
- 長期規劃中：落點 UI、錄取機率模型、AI 聊天、embedding、正式 import

## 7. 目前問題 / 缺口 / 阻塞

1. **P4.1 術科缺口**：`008432`、`009432`（術科系，`table.tech` 版面）一階學測格全為 `--`（純術科篩選，來源真值），但二階（審查/術科百分比）存在於來源卻未被 layout-B parser 提取。規則維持嚴格，未放寬。
   - 註：P4.4-A 唯讀稽核顯示 DB 側 tech 列齊備，tech corroboration verified 6/6（含兩筆），dry-run 0 errors；但正式 import 仍未執行，README 仍列為已知缺口。
2. **歷史資料來源授權**：CAC 全站 `Disallow:/`，專案 fail-closed（`--live` exit 3）；UTW 禁批量；無 CAC 授權頁/API。合法自動取得 = 0，僅能人工開頁 + CDP readback。
3. **母體未知**：超篩總母體未知（無 collegeList），不報完成率。
4. **Big5 編碼損傷**：Neon `departments.name` 含 Big5 誤讀 mojibake；P5-G A-output CJK 欄含歷史 Big5 解碼損傷。
5. **GT 稀疏**：008 無全表 GT；001 僅弱 GT 12 列；002 無 GT。recall 不宣稱。
6. **最終成績未確認**：全範圍未確認，不得作標籤。
7. **111–113 零取圖**：實圖全無，僅雙源斷言。
8. **正式 store 污染**：`008012:2→?????` 疑為測試污染，已隔離（未刪），待清理（另案）。
9. **null→`--` 語意缺口**：P4.4-C 已修 + 測試，但舊證據保留。

## 8. 驗證狀態

- `npm test`：1067 passed / 86 files
- `npm run typecheck`：exit 0
- `npm run lint`：零警告
- `npm run db:validate`：PASS（orphan 0、dup 0、migration 18/18）
- Normalization dry-run：0 errors（2150 warnings：apcs-absent 2143 / tech-only 6 / notices-empty 1）
- DB 變更：本階段零 migration / INSERT / UPDATE / DELETE / DDL（研究候選不進 `historical_results`）

## 9. 相關文件索引

- `README.md`：產品定位、模組狀態、已知缺口、快速開始、開發限制
- `AGENTS.md`：工作準則、現階段任務（P4.1）、資料庫/工程準則
- `plan.md`：完整執行計畫（P0–P5.5，含最終回答與驗收條件）
- `docs/data-sources/source-policy.md`：資料來源政策
- `docs/data-sources/application-history-official-statistics.md`：歷史統計來源

## 10. 紅線提醒（不可違反）

- 禁止 `--import`（P4.1 gate FAIL 期間）
- 禁止改規則、手寫資料、放寬驗證
- 禁止落點 UI、機率模型、AI 聊天、embedding、爬 com.tw
- 測試資料必須標 `research_only`
- null = 缺漏，永不補 0
- 不得 reset / revert / commit / push（除非使用者明確指示）
