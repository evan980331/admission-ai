# 111–115 歷年超篩資料庫建置提案（研究階段；零 migration、零匯入）

## 工作4：圖片工作量（實數＋標示假設）

- 已知：114 已取得 **3 張**（001／002／008）；其餘年度本地 **0 張**。
- 母體：未知（無 111–114 collegeList 實證）。**情境上限**（標示為假設，非事實）：
  以 115 的 64 校、UTW-114 的 64 標準校為參照，若每年皆 ~64 報表，
  111–115 上限約 **320 張報表圖**（64×5），已取得 3，缺 ≤317。
- 區分三數：**報表圖約 64／年**（一校一圖；情境假設）≠ **校系約 2072–2206／年**
  （UTW-114 標準列 2072；115 為 2206；年度間校系增減，未斷言相等）≠
  **圖片請求數**（逐校一圖時＝報表數；CDP readback 逐頁一次）。
- 結構化替代（第三方候選，非官方）：
  FingerTips `history[]` 覆蓋（以 2206 為分母）：111: 684（31%）、112: 846（38%）、
  113: 903（41%）、114: 1767（80%）、115: 1993（90%）；
  UTW-114 標準列 2072（94% 對 2206 量級，年度不同，僅量級參照）。
  替代的是「逐格 OCR＋謄寫」工作，不是驗證工作：每列仍需交叉驗證才能升級。
- 三方案：
  1. 全人工：逐報表開頁＋存圖＋記錄（約 320 次人工操作上限情境；已有 3）。
  2. 半自動（已建成）：人工開頁一次 → CDP readback＋SHA＋manifest＋OCR＋P5-G＋
     p5q 全自動；人工量降為「開頁」＋覆核清單（008 實測 32／43 列需覆核）。
  3. 合法全自動：**目前 0 可行**（CAC fail-closed；UTW 禁批量；無授權 API）。

## 圖片自動取得方案比較

| 方案 | 實測證據 | 政策限制 | 人工量 | 失敗原因／狀態 |
|---|---|---|---|---|
| CAC 批量 crawl／URL 推測 | 無（禁止執行） | robots 全站 Disallow；`acquire-sieve-report` 拒絕未知報表 | — | fail-closed 維持 |
| Playwright 全自動巡覽 | 未測試（等同繞過） | 同上 | — | 不採用 |
| 既有 Chrome／CDP readback（已開頁面） | 3 張成功＋manifest | 需人工開頁＋站方授權記錄 | 每報表一次開頁 | 可行（半自動） |
| FingerTips TSV 鏡像 | 114 TSV 單次取得驗證（2674 列） | 第三方候選；無授權條款；禁入正式 DB | 零（已整理） | 可交叉驗證 |
| UTW 站內頁 | robots 僅禁 search／go-to（文件記載） | 無授權條款；最小範圍；禁批量存檔 | 逐頁 | 候選 |
| 學校／輔導室整理 PDF／TSV | 未調查 | — | 未知 | 待查 |

## 工作5：最小 schema 提案（沿用既有表；未執行）

沿用：`schools`、`departments`（校系組別以 `department_code` 區分）、
`admission_programs`、`data_sources`（`source_type` 已有五級）、
`data_import_runs`、`historical_results`（結局計數層，不動）。

新增（提案名，另案 migration PR）：

```sql
-- 規則層：一階篩選門檻（per-subject），對應超篩報表列
CREATE TABLE historical_screening_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  year INTEGER NOT NULL CHECK (year BETWEEN 100 AND 200),
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  program_id UUID NOT NULL REFERENCES admission_programs(id) ON DELETE RESTRICT,
  subject TEXT NOT NULL,                 -- 國文/英文/數學A/…
  requirement TEXT,                      -- 檢定等級原文；NULL=缺漏，永不補0
  multiplier NUMERIC,                    -- 倍率；NULL=缺漏
  threshold TEXT,                        -- 門檻原文（如 數A=8）；NULL=缺漏
  sequence_no INTEGER,                   -- 超篩順位 filter_1/2/3；NULL=不適用
  raw_text TEXT NOT NULL,                -- 原始儲存格原文（含 --/*/空字串原樣）
  tier TEXT NOT NULL CHECK (tier IN ('official','university','third_party','user_report','research_only')),
  kind TEXT NOT NULL CHECK (kind IN ('official_value','third_party_value','ocr_candidate','human_confirmed','estimated','missing_unknown')),
  source_id UUID NOT NULL REFERENCES data_sources(id),
  file_sha256 TEXT NOT NULL,             -- 原始檔雜湊
  parser_version TEXT NOT NULL,
  verified_status TEXT NOT NULL DEFAULT 'unverified',
  reviewed_status TEXT NOT NULL DEFAULT 'pending',
  exception_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (year, department_id, program_id, subject, sequence_no)
);
```

- 分數語意：`requirement`（檢定等級，序數標籤）與 `threshold`（最低分，級分制）
  分欄；單位寫入 `data_sources.license_note` 或同列註記（實作時定）。
- 六態：`official_value／third_party_value／ocr_candidate／human_confirmed／
  estimated／missing_unknown`（`history-tiers.ts` 已用測試鎖定升級規則；
  third_party 永不升 official；estimated／missing 永不可訓練）。
- 推估值：`kind='estimated'` 僅供展示，`isTrainable=false`（測試鎖定）。

## 工作6：驗證策略（每年度）

1. inventory（原始檔＋SHA＋URL＋取得時間）→ `source-inventory-v2.json` 格式延用。
2. 覆蓋率＋缺漏清單（分母一律註明：未知母體不報率；已知分母如 2206 才報）。
3. 重複檢查（`dep_key` 唯一；UTW-114 實測 2072 唯一）。
4. 校系年度對應（`history_codes` 跨年碼一致性；改名改組列 `standardChanged` 待查）。
5. 語意一致性（`--`／`*`／空／null／`?` 分布；`?` 損傷列全標 uncertain）。
6. 追溯鏈（原始檔→解析→候選→GT→凍結 run ID）。
7. 代表樣本交叉驗證（008012 三源一致為範例：影像＝UTW＝FingerTips）。
8. 標註不足時禁報準確率／完整率（沿用 backtest 30 件門檻精神）。

## 阻塞事項與最小下一步

- 阻塞：111–113 本地零檔案；114 母體未知；CAC 自動化政策封鎖；第三方無授權條款；
  UTW `j` 碼 59 組語意未明；`filter_excess`↔`eq=*` 語意映射未解；全檔 Big5 編碼
  （重取需位元組級處理）。
- 最小可驗證下一步：以 UTW-114 64 校 2072 列為候選池，對 008 已凍結 GT 以外的
  002（11 列 A-output）做第三方三方比對（影像→a-table→UTW），產出差異報告；
  不寫 DB、不下載新檔。成功標準：差異分類 closure（每差異皆有歸因），非準確率數字。
