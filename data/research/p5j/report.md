# P5-J 報告：官方分則跨年度差異驗證 MVP（研究工具，未入庫）

工具：`scripts/p5j-diff.py`（比較器＋115 結構化＋庫存輸出）；測試：`scripts/p5j-test.py`
（15 項全 PASS，**全合成碼 999xxx**，無真實資料混入）。
輸出：`differences.csv`（40 列）、`source-inventory.csv`、`quality-115-sample.json`。

## 1. 114 資料是否存在

**不存在。** `data/raw/official/114` 下 HTML 數為 0；114 僅有篩選報表 PNG／OCR／候選。
115 分則 HTML 2206 個（原生文字）。因此**跨年度差異驗證 blocked**，
`differences.csv` 誠實輸出 5 樣本×8 欄＝40 列 `source_missing`（114 側），
無一列捏造比對。

## 2. 哪些欄位可可靠比較（設計）

year／school／code／name／quota／gender／check[]／mult[]／notes。
身分閘：(school, code) 相同＋正規化名稱相等才比欄位；更名／分組／管道改變→
`identity_unresolved` 且欄位差異被抑制（合成測試：改名、換碼皆只出 1 列 identity）。
正規化只做空白修剪；`""`／`--`／`*`／`無`／`0`／null 六態永不合併
（合成 6 對＋null-vs-zero 測試覆蓋）。

## 3. 001032 檢定引擎測試

**Blocked。** 引擎的 changed 偵測在合成 001032 型案例（check 前標→均標漂移）上通過，
但真實 114 分則 HTML 不存在，無法執行真實測試。P5-I 觀察到的 114→115 檢定變化
（GT 報表值 vs 115 HTML）因來源型別不同（報表圖 vs 分則文），**不輸入引擎**。

## 4. 實際變動／格式差異／無法判定

- 實際變動：`changed`（值正規化後不同，附 old/new 原文＋來源）。
- 格式差異：目前歸 `changed` 並保留原文（MVP 未做語義等價層；如下一步要加，須另案＋測試）。
- 無法判定：`source_missing`（本輪全部 40 列）、`identity_unresolved`。
- 每列必有 old_src／new_src（合成 provenance 測試覆蓋）。

## 5. 115 同年度品質檢查（5 樣本）

001012／001032／001042／008012／002012：核心欄（code/name/quota/gender）零缺失；
check/mult 序列可結構化；特殊值未合併。 extractor 為輕量正則結構器，
check_n 含二階檢定 token（11/10/10）——結構檢查通過，語義欄位映射留待正式 parser。

## 6. 對未來自動匯入的幫助

本工具是匯入前閘門：年度快照入庫前先跑 diff，前次版本→`changed` 列人工覆核、
`identity_unresolved` 阻擋自動歸戶、`source_missing` 阻擋跨年斷言。
待 114 分則 HTML 補齊，當日即可跑出第一份真實差異表；此UT前毋須重寫引擎。

## 驗收

- 合成 15 項 PASS（6 類全覆蓋、特殊值、追溯）；真實 40 列全 source_missing（無捏造）。
- 零 DB 寫入；未動 P5-F–I／GT／原圖；未動正式程式依賴。
