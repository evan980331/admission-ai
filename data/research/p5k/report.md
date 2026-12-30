# P5-K 報告：覆核流程整合設計（研究用，未入庫）

產物：`candidate-schema.json`（18 欄＋狀態機＋信心政策）、`field-validation-rules.csv`
（R01–R12）、`artifact-inventory.csv`（18 項抽查建檔）、`gate-test-results.csv`
（21/21 PASS，腳本 `scripts/p5k-gates.py`＋抽查 `scripts/p5k-spot.py`）。

## 1. 新增檔案及用途

如上。Schema 獨立於正式 DB；規則無寫死信心門檻（狀態＝尚未校準）。

## 2. Schema 與狀態轉換

- 18 欄：year／school_code／department_code／department_name_raw／field_name／
  raw_value／normalized_value／value_state（8 態）／source_url／source_path／
  source_sha256／source_region／extraction_method／review_status／reviewer_value／
  reviewer_note／cross_validation_source／cross_validation_status。
- 六態＋轉換（schema 內）：machine_candidate→{agreed,review,rejected}；
  agreed→{review,cross_validated,rejected}；review→{verified,cross_validated,rejected,candidate}；
  verified／cross_validated→rejected；**agreed 永不自動升級 verified**。
- 可研究查詢：candidate／agreed／review（須標示）；可進匯入候選：
  verified／cross_validated；正式匯入另需授權（簽核＋稽核＋迴歸，超出本階段）。

## 3. 001／008 真實驗證

- 008：42/42 覆蓋；但全 machine_candidate、無人工 GT→**可匯入集合為空**；
  80 格 agreed 照擋（T5），4 格 review 照擋（T6）。抽樣準確率**不推廣**。
- 001：GT 12 列中 5 列（001012–001052）記**未覆蓋**非不存在（T2/T7）；
  001402 quota 爭議送 review；覆蓋內 21/25。
- 特殊值：`*`／`--`／null／`無` 全保留、無合併、無改寫（T3）。
- 身分：真實 114 缺源 40 列 source_missing（讀 P5-J 檔斷言）；改名負控用標示合成（T4）。
- 追溯：1008＋001 列全有 sha＋region＋method（T8）；版本具名。

## 4. 閘門測試

21/21 PASS，見 `gate-test-results.csv`：T1–T8 真實案例＋N1–N4 負控
（agreed／review／candidate 皆拒入庫、特殊值合併企圖失敗）。

## 5. 阻塞項與缺證據

- 人工 GT（008 全表、001 爭議格）：缺→可匯入集合恆空。
- 114 分則 HTML：缺→跨年 blocked（沿用 P5-J）。
- com.tw：blocked-403→非獨立源；獨立源實為 115 分則 HTML（待 114 對齊）。
- OCR 信心校準數據：無→R12 鎖定「尚未校準」。
- 真實耗時：未測（P5-H 待使用者測量）。

## 6. 正式 DB／程式

完全未動：零 tracked 修改（下節）、零 migration、零寫入；P5-F–J／GT／原圖未改
（P5-F xlsx 重驗 intact）。

## 7. 測試與 Git 狀態

- `scripts/p5k-gates.py` 21/21；`scripts/p5j-test.py` 15/15（既有）；
  本輪僅 python＋data，無 TS 變更故未跑 npm 全套。
- `git status`：全 `??`、零 `M`；未 commit／push／reset。

## 8. 下一階段建議

1. 008 人工 GT 收尾（4 格）→ 首批 cross_validated／verified 出現，可匯入集合非空。
2. 001 頂部 5 列人工補登（未覆蓋→verified）。
3. 115 分則 HTML 對 114 報表做策略 B 交叉（P5-H-B），先行 008。
4. 信心校準資料收集後再訂 R12 門檻；此前面試門檻一律視為捏造。
