# P6.6 規則型一階落點基線

## 定位

此服務只回答「依可追溯且可解讀的招生規則，考生符合哪些已知條件」。它不回答正式一階篩選結果、二階結果或最終錄取機率。倍率名額與超額／同分參酌序列只可描述候選名額或排序依據；缺少同屆考生分布與官方截點時，選取結果固定為 `not-determined-without-applicant-pool`。

使用入口：

```powershell
npx tsx scripts/p66-rule-baseline.ts --input tests/fixtures/eligibility/research-only-115-input.json
```

CLI 必須提供 `research_only: true`、年度、招生管道、學校代碼、系組代碼及考生成績 JSON。資料只由精確識別碼讀取官方 DB 規則，採 `BEGIN READ ONLY`，不使用預設模擬規則、不連線失敗後退回假資料。`--out` 可將評估 JSON 寫到明確指定的研究輸出路徑。示範輸入明確標記 `research_only`，不得解讀成真實考生、官方成績或結果。

## 評估與語意

| 輸出 | 語意 |
|---|---|
| `clear-pass` | 符合所有可驗證的已知檢定條件；不代表正式通過一篩 |
| `clear-fail` | 至少一個已驗證、必要的檢定條件明確不符 |
| `undecidable` | 規則可解讀，但必要考生成績、標準或階段分數缺漏／未驗證 |
| `rule-incomplete` | 規則缺漏、映射不確定、重複矛盾、來源不完整或 parser 無法重建 |
| `invalid-input` | 年度、管道、分數格式或值域不符 |

規則輸入保留 `sourceType`、`sourceName`、逐系 `sourceUrl`、`retrievedAt`、`parserVersion`、`dataVersion`、`sourceText`、年度、管道、校系代碼與規則順序。資料庫目前缺少部分來源登錄欄位時，結果仍標出限制，不自行補值。

- 學測級分只接受 0–15 的整數；`0` 是有效分數，`null` 是缺漏。
- `screening_subject_rules.status=not_applicable` 才能表示明確不適用。`null`、文字 `--`、未知狀態不會被互換或視為通過；原始規則文字仍保留。
- 五標門檻僅在該年度有明確可信來源時評估；沒有可信標準時回報不可判定。
- `multiplier` 是倍率，不是分數權重。引擎可計算 `quota × multiplier` 作為名額參考，但不據此判斷個人通過。
- `score_method` 只解析明確的 `*factor` 形式，供序列分數重建；倍率不得代替採計係數。未知採計方式會使規則不完整。
- `screening_sequences` 依 kind 與來源 position 保序；只有既有 `parseSequenceItem` 能解讀的格式才計算。分數為排序參考，不存在官方分數截點時不判通過。
- 術科、APCS、特殊資格與二階結果若缺少可用輸入或規則證據，輸出缺口，不當作通過。
- 興趣、地區、適合度、學習歷程及申請文章分析不進入客觀條件結果。

`src/server/fitcheck` 的適合度仍獨立輸出；`probability.available=false` 代表機率模型尚未建立。前端與 metadata 不得以規則結果替代機率欄位。

## 115 學年度資料可用性矩陣

以下為 2026-10-25 對目前 production DB 的唯讀查詢結果；招生主檔只計入 `data_sources.source_type='official'` 的 CAC 列，排除同年度研究測試列。

| 資料 | 實際數量／覆蓋 | 分流 |
|---|---:|---|
| `department_admissions` | 2,206 官方列；資料庫另有 1 列非官方測試資料 | 官方列可用；測試列不得進基線 |
| 校系、年度、管道識別 | 全部官方列有 115 年、學校代碼、系組代碼及 `application` 管道 | 精確複合鍵可查；不做跨年或模糊名稱合併 |
| 逐系 `source_url` | 2,206／2,206 有值 | 可追到 CAC 官方 HTML URL；原始 HTML 不在目前工作目錄，未重新抓取 |
| `screening_subject_rules` | 5,965 列，涵蓋 2,200 系；6 系沒有子規則列 | 有規則列可重建明示文字；缺列不可推論 |
| 科目規則缺值 | 1,807 列 `requirement IS NULL`；2,588 列 `multiplier IS NULL`；896 列 `score_method IS NULL` | 各欄獨立保留；任何必要欄缺漏都會回報不完整或不可判定 |
| `screening_sequences` | 11,796 列；over-quota 4,150 列／2,206 系，tie-break 7,646 列／2,132 系 | 既有 parser 重建率：over-quota 4,053／4,150（97.66%）；tie-break 6,873／7,646（89.89%）；其餘保留原文並分流 |
| `second_stage_items` | 4,230 列，2,206 系皆有 | 可說明二階項目存在；不足以推定二階或最終結果 |
| 特殊資格／其他考科 | 2,206 筆 gender rows（source text 尚未獨立核驗）；65 tech groups；387 APCS rows | gender、術科、APCS 不以欄位存在推定已正確解析；相關案例 fail-closed |
| `data_sources` 追溯欄 | 2,206 個官方招生列均缺 registry `source_url` 與 `retrieved_at`；2,190 列缺 `parser_version`；`data_version` 有值 | per-admission CAC URL 可用；批次來源追溯不完整 |
| `source_records`／`row_source_links` | production DB 中兩表均不存在 | 不執行 migration；P6.6 結果不依賴未部署 schema |
| 成績標準 | 115 CEEC 五標在 `verified-standards.ts` 有獨立核驗值與 frozen PDF SHA | 可用於門檻條件，不是個人錄取標籤 |
| 個人考生分數及一階／最終結果標籤 | 沒有合格、可追溯的個人層級訓練列 | 不可建立個人錄取機率 |

`status` 目前 5,965 筆皆為 `active`；`--` 仍出現在 `source_text`，不得因 DB 欄位映射成 null 而升格成 not-applicable。資料列數、規則可重建率、來源驗證狀態是不同指標，不相互代替。

### 官方規則對照案例

`tests/fixtures/eligibility/official-115-001012-rules.json` 保存 DB 中 115 年 001／001012 的官方來源 URL、五筆科目原始文字及六筆序列原文。測試確認 parser 可重建的 over-quota 排序，並保留未支援的「語文測驗筆試」與「寫作筆試」tie-break，不宣稱全部官方條文已獨立驗真。CAC 原始 HTML 不在本機，且來源存取政策為 fail-closed；本階段不繞過 robots 或重新抓取。此案例是規則重建／資料一致性測試，不是預測準確率測試。

## 111–114 歷史資料補齊與合法取得分流

| 分流 | 後續工作 | 使用限制 |
|---|---|---|
| 本地可自動完成 | 重跑 P6.5 去重、來源 hash 對照、mapping audit；對可取得之 NCHU／NCCU/XLS/PDF 逐欄檢查年度、校系、管道、結果欄位及統計單位 | 不把來源數、feature 候選數當作標籤列數；hash 缺檔仍標 missing |
| 合法公開可取得 | 持續查核 CEEC 成績標準、NCHU 與 NCCU 公開統計；記錄來源層級、定義、年度、取得時間與可用時間 | 大學來源按實際證據與統計單位評級；不因來源是大學自動判不可靠，也不自動當個人標籤 |
| 需操作者合規取得 | CAC 需要登入或在瀏覽器中可見的公開招生頁，由操作者確認用途與條款後人工保存必要資料、URL 與時間 | 不自動化登入、不讀取受限名單、不保存個資、不繞過 robots、驗證或存取限制 |
| 需官方／提供者授權 | CAC 受限資料、個人層級匿名成績與結果、缺少可公開下載權限的資料 | 先取得明確授權及用途範圍，再決定 staging；未授權不匯入 |
| 不適合作個人校系標籤 | 學校總計、全管道統計、規則本身、名額、五標、特徵候選、無校系／年度／管道對應的比例 | 僅能依本身統計單位做描述，不轉成個人通過／錄取標籤 |

P6.5 的 111–114 標準資料集為 847 筆去重列，其中 20 筆校級、827 筆管道級、0 筆系組級，模型訓練資格 0；另有 163 筆「模型特徵候選」，它們不是 163 個有結果標籤的訓練樣本。既有 NCHU／NCCU 文件中的系組級統計候選須先與這份 P6.5 資料集分開，再逐來源審核欄位及映射，不能宣稱已完成個人模型資料集。

## 機率模型資料需求與開訓門檻

每筆合格觀測至少需有：

1. `academic_year`、`school_code`、`department_code`、`program_type`，以及帶證據的跨年 mapping；不同管道及不同年度不可合併。
2. 預測時點已知的考生分數、量尺、轉換方式、採計科目與版本化規則；缺值保持 null，另記 missing reason。
3. 明確結果標籤及定義：一階「實際通過」、二階結果、最終正取／備取／未錄取分開；標籤須有來源 URL／文件 hash／欄位映射和人工或獨立驗證狀態。
4. 統計單位、樣本來源、抽樣／納入母體、重複樣本鍵；個人層級研究需去識別且不得含姓名、應試號碼或高中等識別資料。
5. `retrieved_at`、資料實際可用的 `available_at`、事件發生時間與資料版本，能證明每個模型特徵在預測截點已可取得；結果後才產生的欄位不得洩漏到特徵。
6. 可依年度／招生週期分組的訓練、驗證、時間外測試集；同一考生或同一結果的重複列不得跨集合。
7. 對每個測試觀測保存二元真值與預測機率，且測試樣本有足夠正負例與代表性，才可計算 Brier score、log loss 及可靠度／校準曲線。

目前有的是招生規則、五標、少量彙總統計候選與若干來源 metadata；缺的是合格個人分數—結果配對、標籤證據／明確統計單位、可用時間欄位及時間外測試樣本。只有這些缺口補齊、標籤審核通過並通過隱私／授權檢查後，才可另行評估訓練資格。本階段不訓練模型、不輸出百分比。
