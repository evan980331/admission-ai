# P0-J.1 模型目標與資料架構（research_only，2026-10-18）

> 本檔為**架構建議**，不含任何 migration、不含任何 Neon 寫入、不改任何應用程式碼。
> 上游：`source-matrix.md`（來源）、`label-matrix.md`（三類標籤）、`collection-plan-and-backtest-gates.md`（G 閘門）。

## A. 模型目標分離（五個目標，管道不得混為單一標籤）

### 目標 1：申請入學第一階段篩選結果

| 欄位 | 內容 |
|---|---|
| 標籤定義 | `sieve_pass`：某考生對某校系是否通過第一階段篩選（含檢定與倍率） |
| 觀測時間 | 各校放榜後（篩選結果公告日） |
| 來源 | 官方：無校系級公開統計（僅 CAC 年度彙總）；候選層級：CAC 已停止查詢、COM 圖像標記 |
| 母體與分母 | **母體定義未確認**（全部報名者 vs 通過檢定者）＝unknown；分母不明 |
| 是否官方確認 | 否（無官方系組級檔案） |
| 缺漏／未回報處理 | `observation_status = not_released`（未放榜）／`no_result`（放榜但查無）／`missing_unknown`（來源缺漏）；三者**皆不得**推論為 `not_passed` |
| 可用特徵與時點 | 檢定標準、倍率、招生名額、學測五標（皆放榜前可得）；**禁用**放榜後資料 |
| 樣本偏差與限制 | COM 母體不明 → 母體偏差未知；無官方分母 → 無法計算真實篩選率 |
| 現況 | **不可建模**（無可信標籤） |

### 目標 2：申請入學第二階段結果（正取／備取／未錄取）

| 欄位 | 內容 |
|---|---|
| 標籤定義 | 三分：`admitted_ primary`／`waitlisted`／`not_admitted`；**備取序位**另立欄位，不得併入類別 |
| 觀測時間 | 校系放榜日（114 系清單頁設有「放榜日」欄） |
| 來源 | 各校公告榜單（SECONDARY）；COM 交叉查榜（`candidate_unverified`） |
| 母體與分母 | 母體＝通過第一階段並進入第二階段者（推定，**未確認**） |
| 是否官方確認 | 各校公告＝官方；COM＝否 |
| 缺漏／未回報處理 | 未出現在榜單 ≠ 未錄取。必須記錄 `in_source=false` 與 `reason`，禁止直接判 `not_admitted` |
| 可用特徵與時點 | 一階檢定／倍率、名額、五標；**禁用**二階成績本身 |
| 樣本偏差與限制 | 選擇偏差（進入二階者已受一階篩選）；學校間榜單格式不一 |
| 現況 | **不可建模**（來源未驗證、授權未確認） |

### 目標 3：最終分發／實際就讀結果

| 欄位 | 內容 |
|---|---|
| 標籤定義 | 須**分開**三件事：① 校方正取 ② 甄選會統一分發結果 ③ 報到／實際就讀。三者**不可**視為同一結果 |
| 觀測時間 | 分發結果公布（年度 6 月）；報到統計更晚 |
| 來源 | CAC 年度彙總（獲分發 42,628、放棄 2,471，115）；個人層級不可公開取得 |
| 母體與分母 | 年度全體考生；**系組層級分母未公開** |
| 是否官方確認 | 年度彙總＝是 |
| 缺漏處理 | 未獲分發 ≠ 未錄取；放棄統計有截止日（115 為 6/14），須記錄統計截止日 |
| 可用特徵與時點 | 同目標 1（放榜前特徵） |
| 限制 | 無系組級分發結果；個人結果需考生本人查詢 |
| 現況 | 僅年度層級錨點 |

### 目標 4：分發入學系組年度錄取人數與最低錄取分數 ★唯一可回測

| 欄位 | 內容 |
|---|---|
| 標籤定義 | `T1_final_admitted_count`（錄取人數含外加）、`T2_min_admitted_score`（普通生最低錄取分數） |
| 觀測時間 | 放榜記者會後（UAC 每年 8 月前後發布） |
| 來源 | **UAC 官方 PDF**（`{YY}data/{YY}_04.pdf`）；COM 分發系頁可作交叉驗證（未授權，僅交叉比對） |
| 母體與分母 | 系組年度；分母（報名人數）**官方未公開** |
| 是否官方確認 | 是 |
| 缺漏處理 | `-----` → `null`＋`missing_reason=not_admitted`；**禁止補 0** |
| 可用特徵與時點 | 採計加權、採計科目、名額、最低登記標準（**放榜前**）；五標；**黑名單**：當年度最低錄取標準、最低登記標準、放榜統計 |
| 限制 | 系組代碼跨年重編；制度變更（指考→分科、級分制）；最低值受同分參酌影響 |
| 現況 | **可回測**（P0-J 方案 A，須先取得檔案） |

### 目標 5：適性推薦與學習歷程分析

| 欄位 | 內容 |
|---|---|
| 標籤定義 | **無招生結果標籤**；屬「學習歷程證據」功能，與錄取結果**獨立驗證** |
| 觀測時間 | 不適用 |
| 來源 | 官方備審指引頁（CAC／各校）；COM p.html 提供考生端工具（未授權） |
| 母體與分母 | 不適用 |
| 是否官方確認 | 規則面＝是 |
| 缺漏處理 | 學習歷程欄位缺漏＝缺漏（warning），不得以 0 或預設值代替 |
| 可用特徵 | 校系備審項目（既有 `review_requirements` 等表） |
| 限制 | **不得**以任何錄取機率宣稱；本功能不得作為錄取結果之替代驗證 |
| 現況 | 規則面已有資料；不需外部結果來源 |

## B. 現有 schema 盤點（優先重用，不預設新增）

| 既有物件 | 可否重用 | 說明 |
|---|---|---|
| `data_sources` | ✅ 直接重用 | 已有 `source_type` CHECK 含 `third_party`／`user_report`；COM 應登為 **`third_party`**（**不可** `official`）。欄位已有 `source_url`／`license_note`／`retrieved_at`／`parser_version`／`data_version` |
| `schools` | ✅ 重用 | 跨年校碼主檔（005／007 已建 64 校） |
| `departments` | ✅ 重用 | `department_code` + `name` + `group_name`；UNIQUE(school_id, department_code) |
| `admission_programs` | ✅ 重用 | `program_type` 已含 `application`／`distribution`／`stars`／`tech_application` → **足以表達管道分離**，無須新增管道欄位 |
| `department_admissions` | ✅ 重用（規則） | 115 官方 2,206 筆 |
| `historical_results` | ✅ 可重用但**需擴充** | 現有欄位 `applicants/screened/second_stage/admitted/waitlisted/minimum_score/average_score` 已能承載系組級 T1/T2；缺 `observation_status` 與 `missing_reason` |
| `data_import_runs` | ✅ 重用 | provenance 執行紀錄 |
| 原始檔登錄（SHA-256、取得方式、授權狀態） | ❌ **缺** | 現有 `data_sources` 無「單一檔案」層級 |
| 跨來源識別碼對照 | ❌ **缺** | 現有 `departments.department_code` 只能容納**單一**碼制 |
| 觀測層級 provenance | ❌ **缺** | `historical_results` 是彙總層級，無法表達「此列來自哪個檔案哪一頁、狀態為何」 |

## C. 最小必要資料模型（建議，**不執行 migration**）

### C1. `source_documents`（原始檔登錄；新增）
```
id, source_id (FK data_sources), document_url, academic_year, pipeline,
retrieval_method ('manual_browser'|'manual_download'), retrieved_at,
sha256, byte_size, local_path, content_type,
authorization_status ('unknown'|'granted'|'denied'),
robots_status, human_verified BOOLEAN, verified_by, verified_at, notes
UNIQUE (source_id, document_url, academic_year, sha256)
```
理由：現有模型無法證明「某一列資料出自哪個檔案、該檔案是否被下載過、hash 為何」。

### C2. `program_identifier_mappings`（跨源校系鍵；新增）
```
id, canonical_department_id (FK departments) NULL,
system_code TEXT CHECK IN ('cac','uac','com'),
raw_code, academic_year, raw_name, school_code,
mapping_basis ('identical_code'|'same_school_same_name'|'manual'|'unresolved'),
confidence NUMERIC NULL, review_status ('pending'|'verified'|'rejected'),
reviewed_by, reviewed_at, notes
UNIQUE (system_code, raw_code, academic_year)
```
規則：
- `mapping_basis='manual'` 必須有 `reviewed_by`／`reviewed_at`，否則驗收失敗。
- CAC 6 碼與 COM 申請 6 碼**可能同碼制但不可假定相同**；UAC／COM 分發 4 碼另計。
- `unresolved` 之列不得進入任何 join 結果，只進稽核報告。

### C3. `admission_outcome_observations`（觀測層；新增，取代直接擴充 historical_results）
```
id, program_id (FK admission_programs), department_id (FK departments) NULL,
canonical_department_id NULL,
academic_year, pipeline ('application'|'distribution'|'stars'|'tech_application'),
source_id (FK data_sources), document_id (FK source_documents) NULL,
result_definition TEXT,          -- 例：'min_admitted_score' / 'admitted_primary'
observed_value NUMERIC NULL,
observed_text TEXT NULL,
observation_status CHECK IN
  ('released','not_released','no_result','missing_unknown','not_applicable'),
missing_reason TEXT NULL,        -- 例：'no_admission'（對應 '-----'）
grain TEXT CHECK IN ('dept_group_year','dept_year','cohort_year','candidate_dept'),
candidate_ref_digest TEXT NULL,   -- 個資隔離：僅存不可逆摘要，見 C4
observed_at TIMESTAMPTZ NULL,    -- 觀測時間（放榜日/統計截止日）
UNIQUE (source_id, program_id, department_id, academic_year, result_definition)
```
理由：把「觀測」與「彙總」分開，才能誠實表達 not_released / no_result / missing_unknown，
並保留逐列 provenance。

### C4. 個資隔離設計（**僅設計，不實作**）
1. **物理隔離**：個資列（`grain='candidate_dept'`）僅存於獨立資料庫／獨立 schema，
   生產 DB 不存任何 `candidate_ref_digest`（欄位保留但 production 恆 NULL）。
2. **摘要化**：`candidate_ref_digest = HMAC-SHA256(secret, 應試號碼)`，secret 不進 repo；
   摘要不可回推，但同 secret 下可做去重與跨頁 join（僅限隔離環境內）。
3. **禁止輸出**：任何 API／UI／報告不得回傳 digest 或任何可識別欄位。
4. **准入條件**：需同時具備①書面授權②個資法評估（PIPIA）③隔離環境④留存期限與刪除政策；
   四者未齊 → 該資料**不得離開隔離環境**，且**不得**用於任何模型訓練。
5. **COM 適用性**：COM 條款 unknown → 現階段第①項即不成立，故 COM 個資**全面 blocked**。

### C5. 缺漏值五態（強制分開，禁止合併）

| 狀態 | 來源表現 | 儲存 | 允許推論 |
|---|---|---|---|
| 真實 0 | 錄取 0 人 | `observed_value = 0` | 「確實為 0」 |
| 未錄取 | UAC `-----` | `observed_value = NULL`, `missing_reason='no_admission'` | 僅「該系該年無錄取紀錄」 |
| 尚未放榜 | COM「未放榜」 | `observation_status='not_released'` | **不得**推論未錄取 |
| 放榜但查無 | COM 頁面無結果 | `observation_status='no_result'` | **不得**推論未錄取 |
| 缺漏／未知 | 來源缺頁、欄位空白 | `observation_status='missing_unknown'` | 僅可報缺漏率 |

## D. 歸屬原則

1. COM 一律 `source_type='third_party'`、`authorization_status='unknown'`、
   `pipeline` 依頁面（申請／分發／科大四技）分別登記，**不進正式 `historical_results`**。
2. COM 與 UAC 的分發欄位若交叉比對，比對結果另存研究檔（`data/research/…`），
   不覆寫 UAC 官方值。
3. 所有年度不寫死於程式邏輯；由 `source_documents` 的 `academic_year` 驅動。

## E. 回測閘門（沿用 P0-J ＋ COM 專屬）

沿用不變：G0 provenance、G1 標籤品質、G2 年度切分與洩漏防護、G3 指標適用性、G4 宣告條件。

### COM 專屬閘門（C-Gate）

| # | 閘門 | 現況 |
|---|---|---|
| C1 | 來源政策與允許取得方式已確認（條款／robots／授權書面） | ✗ `unknown` → **未過** |
| C2 | 實際有結果的校系數與可解析筆數可重現（≠ 顯示校系數 ≠ 已放榜數） | ✗ `unknown` → **未過** |
| C3 | 形成方式與代表性有證據（母體定義、母體分母） | ✗ `unknown` → **未過** |
| C4 | 同考生／同校系重複、矛盾、跨年鍵值已檢查 | ✗ 未做（需資料） |
| C5 | 正取／備取／未錄取定義與觀測時間已固定 | △ 定義已寫（見目標 2），但來源語意為圖像未確認 → **未過** |
| C6 | 未回報／查無資料／尚未放榜／未錄取 四者分離 | ✓ 已在 C3/C5 模型設計落實 |
| C7 | 申請與分發分開評估 | ✓ 已於 A 節目標 1–4 分離 |
| C8 | 標籤可驗證、量與代表性足夠才提回測 | ✗ **未過**（無標籤） |
| C9 | 僅有校系彙總資料時，不宣稱能訓練個人錄取機率 | ✓ 規則寫入；COM 現況為考生層級但**授權未過**，同樣禁止訓練 |

**結論：COM 目前 C-Gate 僅 C6、C7 通過，C1–C5、C8 未過 → 不得進入回測流程。**