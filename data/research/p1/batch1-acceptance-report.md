# P1–P4 歷屆個人申請資料建置：批次驗收報告（2026-10-18）

> 本批次**實際取得並解析了資料**，不是只有報告。
> 零 Neon 寫入、零 SQL、零 migration、未 push/deploy、未修改正式模型行為。
> 所有正式資料僅以本機 staging（`data/processed/**`）形式產出。

## 0. 本批次成果總覽

| 階段 | 年度／類型 | 新增原始檔 | 新增資料列 | **真正具有實際結果**的列 |
|---|---|---|---|---|
| **P1** 五標 | 學測五標（官方 CEEC `.xls`） | **2** | 406（合併後 216 格／年表） | 不適用（門檻，非結果） |
| **P2** 篩選規則 | 111–115 全國規則 | 0（沿用既有 DB／本地第三方） | **12,701** | 0（規則面） |
| **P3** 第一階段實際結果 | 106–115 校系級篩選結果（官方校方） | **10** | **473** 校系年度列 | **473（100%）** |
| **P4** 二階／最終結果 | 106–115 校系級正備取與最低錄取標準 | （同上 10） | **481** 校系年度列 | **481（100%）** |

---

## P1：五標與校系基本標準

### 取得內容（官方）
- `data/raw/official/ceec/112/score_standards_112.xls`
  sha256 `fe90d3fb…c154119`，46,080 bytes，來源頁
  `https://www.ceec.edu.tw/xmdoc/cont?xsmsid=0J018604485538810196&sid=0N018387842066834903`
- `data/raw/official/ceec/113/score_standards_113.xls`
  sha256 `fe442511…79b3668`，44,544 bytes，來源頁 `…&sid=0O058280874969877357`
- 每檔附 `.meta.json`（source_type=official、source_url、retrieved_at、SHA-256、bytes、
  robots 狀態、授權狀態）。

### 解析與驗證（`scripts/p1-parse-ceec-standards.py` + `scripts/p1-verify-standards.py`）
- 產出 `data/processed/ceec/standards-by-year/standards-<year>.json`：**90、108–113** 七個年度
  × 7 科 × 5 標 ＝ 每檔 35 格。
- **跨檔交叉驗證**：109／110／111／112 同時存在於兩份官方檔 → 35/35 格
  **一致、0 衝突**（`cross_file_status=agree`）。
- **`-----`／空白 → `null`＋`missing_reason`，真實 0 保留為 0**（本批 0 個 0 值）。

### 重大發現（與既有研究文件的差異）
`111 英文五標`：官方檔為 **[13, 12, 8, 5, 4]**，
而 `data/research/p5r/five-standards-formal-model.md`（媒體交叉讀取）記載為
**[12, 8, 5, 4, 3]** → **5 格全部不符，且舊值整體位移一階**。
112／113 與舊記載**完全一致**（0 不符）。
→ 舊文件之 111 英文值應以官方檔為準修正（**本輪未改動該文件與程式碼常數**，
僅記錄差異並由測試鎖定）。

### 覆蓋率
| 年度 | 有值格 | 缺漏 | 缺漏科目 | 證據層級 |
|---|---|---|---|---|
| 108 | 25/35 | 10 | math_a, math_b（該年度學測科目制） | official file |
| 109 | 25/35 | 10 | 同上 | official file |
| 110 | 25/35 | 10 | 同上 | official file |
| 111 | 30/35 | 5 | math（科目已改制） | official file ×2 |
| 112 | 30/35 | 5 | math | official file ×2 |
| 113 | 30/35 | 5 | math | official file |
| 90 | 24/35 | 11 | 舊制科目＋無底標 | official file |

**尚未取得官方檔的年度：114、115**（既有 PDF 證據在 `data/research/p5r/`），
本輪未重抓，故 114／115 的 `evidence_level` 仍為既有文件記載，未升級為 file。

---

## P2：第一階段篩選與超額篩選規則

### 產出（`scripts/p2-export-rules.ts` → `data/processed/rules/`）
| 年度 | 來源層級 | 列數 | 檢定標準 | 倍率 | 名額 | 超額篩選 | 同分參酌 | 二階項目 |
|---|---|---|---|---|---|---|---|---|
| 115 | **official**（CAC 校系分則，DB 唯讀匯出） | 2,206 | 99.7% | 80.5% | 100% | 100% | 96.6% | 100% |
| 114 | third_party | 2,674 | 70.7% | 70.7% | 0% | 0 | 0 | 0 |
| 113 | third_party | 2,428 | 0% | 0% | 0% | 0 | 0 | 0 |
| 112 | third_party | 2,455 | — | — | 0% | 0 | 0 | 0 |
| 111 | third_party | 2,356 | — | — | 0% | 0 | 0 | 0 |

- 115 官方匯出取自 Neon `BEGIN READ ONLY` 並 `ROLLBACK`，未寫入。
- 四類語意分離落實：**校系公告規則／推導門檻／實際超篩／實際通過結果** 分屬不同
  `data_type` 與不同檔案，測試禁止結果欄位出現在規則檔。
- 111–113 的第三方來源 `filters`（門檻字串）保留於 `notes` 原文，未升格為官方。

---

## P3：第一階段實際結果（關鍵階段）

### 來源
**國立中興大學 教務處 招生組**「S4-B{年度}學年度大學甄選入學資料統計」
（`oaa.nchu.edu.tw/zh-tw/recruit-download/download-list.107`），官方校方公開統計頁，
robots 無指令、無登入、無驗證碼。已取得 **106–115 共 10 檔**，各附 `.meta.json`。

### 取得的實際結果欄位（`stage1_screening_result`）
| 欄位 | 語意 |
|---|---|
| `stage1_applicants` | 第一階段報名人數（分母） |
| `stage1_passed` | **通過第一階段篩選人數**（實際結果） |
| `stage1_passed_indigenous` / `_offshore` | 原住民／離島外加名額篩選通過人數 |
| `stage1_passed_total` / `stage1_pass_rate` | 小計與通過率（官方自行計算） |

### 覆蓋率
| 年度 | 校系列 | 有通過人數 | 有系代碼 | 合計 |
|---|---|---|---|---|
| 106–110 | 39／43／46／48／48 | 100% | 39／43／46／47／47 | — |
| 111 | 48（＋48 含二階報名人數） | 100% | 48 | — |
| 112–115 | 49／50／51／51 | 100% | 48／49／49／49 | **473 列** |

- 另取得 **`stage1_cut_score`**（106–110 共 223 列）：第一階段**實際採用的總級分門檻**
  （含跨年對照欄），屬實際超額篩選的界線證據。
- **狀態**：全部 `verified_result`（官方校方公布、有分母、無個資）。

---

## P4：第二階段與最終錄取結果

### 取得欄位（`admission_outcome`, channel=application）
| 欄位 | 語意 |
|---|---|
| `applicants` / `quota` | 報名人數／招生名額 |
| `primary_admitted` / `primary_min_score` | **正取人數／正取最後一名成績** |
| `waitlist_admitted` / `waitlist_min_score` | **備取人數／備取最後一名成績** |

- 481 列（106–115），正取人數覆蓋率 **100%**；正取與備取分開建模，
  最低錄取成績亦分開（**正取最低 ≠ 備取最低**，測試斷言備取 ≤ 正取）。
- 111 另含 **`stage2_applicants`**（實際參加二階甄試人數）48 列。
- `stars_result`（繁星管道）**獨立存放**（`data_type=stars_result`、`channel=stars`），
  與申請入學不混；含報名／錄取／缺額／放棄／實際報到。
- 學校年度合計列另存 `year_total`（非校系），可供與 CAC 年度彙總對帳。

### P4 缺口（誠實）
- **校方未公布二階各項成績或加權總分** → 該類資料 `not_public`。
- **未公布考生個人結果** → 本批次無任何個資（測試斷言）。
- **統一分發結果／報到／缺額**（申請口徑）未取得 → `source_unresolved`。

---

## P5：跨年對齊、完整性與演算法可用性（初評）

- **校系鍵**：NCHU 6 碼（`003032` 等）在 10 年間穩定；跨年僅「興翼招生」等招生組
  於部分年度無系碼 → `department_code=null` 且 `mapping_basis` 留空，**不自動合併**。
- **制度變更**：108–110 與 111+ 數學科目不同 → 五標缺漏為真實缺漏，未補值。
- **資料量（校系年度層級）**：一階 473 列、最終 481 列，跨 10 年
  → 可支援「單校系年度」模型，**不足以支撐全台 2,200 系組**。
- **個人級模型**：仍**不成立**（無考生特徵×結果配對）。

---

## 各來源狀態總表

| 來源 | 資料類型 | 狀態 |
|---|---|---|
| CEEC 各科成績標準一覽表 | 五標 | `verified_result`（108–113、90） |
| CAC 校系分則（DB） | 篩選規則 115 | `rules_only` |
| 第三方 gsat 彙整 111–114 | 篩選規則 | `rules_only`（third_party，禁止升格） |
| NCHU S4-B 106–115 | 一階篩選結果＋界線＋正備取＋繁星 | `verified_result` |
| CAC 第一階段篩選通過名單 | 考生級一階 | `not_public`（需考生登入、已停止） |
| 中正大學篩選／錄取名單 | 校系級＋考生級 | `not_public`（`system_closed.html`） |
| COM 申請榜單 | 考生級 | `blocked`（驗證碼＋條款 unknown） |
| 各校放榜 PDF（清大等） | 考生級正備取 | `blocked`（PII、授權 unknown） |

## 測試與 Git 狀態

- 新增測試：`tests/p1-score-standards.test.ts`（20）、
  `tests/p2-screening-rules.test.ts`（9）、
  `tests/p3-stage1-results.test.ts`（9）＝ **38 項全過**。
- 全量 `npm test`：**76 檔／919 測試全過**；`typecheck` 0 error；`lint` 零警告。
- Git：僅新增檔案，**未 commit、未 push、未改動任何既有未提交修改**。
  新增解析器 `scripts/p1-parse-ceec-standards.py`、`scripts/p1-verify-standards.py`、
  `scripts/p2-export-rules.ts`、`scripts/p3-parse-nchu-stats.py`、
  `scripts/p3-write-nchu-meta.py`；新增驗證模組 `src/data/ceec/score-standards.ts`。

## 下一批建議

1. 擴張同一模式到其他大學（清大、成大、政大等是否有同類公開統計檔）——
   需逐校確認 robots 與授權，成本低、風險可控。
2. 補 114／115 官方五標檔，將其 evidence_level 由 values 升級為 file。
3. 跨年 rekey 表（NCHU 系碼穩定，可先以 identity 建立 106–115 對照）。
4. 個人級建模仍 blocked：需要另外的授權途徑（PIPIA）。