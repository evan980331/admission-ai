# 招生結果資料盤點（research_only，2026-10-17 建立；2026-10-18 以唯讀稽核覆核；未寫 DB）

> 目的：辨明「第一階段篩選結果／第二階段結果／最終錄取結果」三類是否有
> 可回測標籤。結論先行：**三類皆無真實標籤**，不可回測，不可宣稱準確率。
>
> 證據：`scripts/p0i-results-inventory.ts`（SELECT only＋ROLLBACK）實測輸出
> `data/research/p5r/p0i-results-inventory-20261018.json`。

## 1. 第一階段篩選結果（通過／未通過人數、最低篩選門檻）

- 現有筆數／年度：`historical_results` 僅 1 筆（114／TEST-TPU／TEST-CS，
  source `research_only: p1-test-seed`），quota 320 系…實際欄位
  quota 40／applicants 320／screened 120／admitted 40，**minimum_score／
  average_score 為 null**。真實官方：**0 筆**。本地
  `data/processed/historical/114/canonical-records.json` 同為該 1 筆 TEST。
- 來源：官方放榜計數（大考中心／甄選會）**未取得**；115 明細頁「預計甄試人數」
  為規則欄（planned），**不是**實際通過結果，不可混用。
- 缺漏欄位：真實列的 applicants／screened／second_stage／admitted／
  minimum_score／average_score 全無來源。
- 可回測樣本：不可（無二元標籤；唯一列為 TEST，不得當歷史標籤）。
- 人工核驗需求：官方計數來源定位＋逐校系年比對。

## 2. 第二階段篩選結果（甄試出席／二階成績／加權總分）

- 現有：規則面完整（115：`second_stage_items` 4178 項、`screening_subject_rules`
  5965 條、術科 tech groups），但**結果面 0**（無出席、無二階成績、無加權總分）。
- `historical_results.second_stage`／`waitlisted` 欄位存在但真實列 0 筆覆蓋。
- 來源：官方甄試成績／榜單未定位。
- 缺漏：二階出席、二階各項目成績、二階加權總分、是否進入正取。
- 可回測樣本：不可。人工核驗：來源定位。

## 3. 最終錄取結果（正取／備取／遞補／最終分發）

- 現有：真實 **0**（`admitted` 僅 TEST 值；分發結果未取）；
  `department_admissions.final_quota` 115／114 皆 0 列非空。
- 來源：大學分發委員會放榜（uac.edu.tw）**未取得**。
- 缺漏：正取／備取名次、遞補狀態、最終錄取系組、放弃／報到狀態。
- 可回測樣本：不可。人工核驗：來源定位＋逐系組鍵對應。

## 4. 名額／篩選倍率／校系規則／制度變動（規則面，非結果）

- 2026-10-18 唯讀計數：`department_admissions` 115＝**2206**（全 official
  source；quota 全非空）、114＝1（TEST）；`screening_ratio_1` 115＝0 列非空
  （倍率以 `screening_subject_rules` per-subject 序列表達，文字序列）；
  `final_quota` 全 0。
- 校系規則：115 官方明細完整；跨年代碼重編（002 等）已建守衛。
- 制度變動：115 起 60 級分制（分發）vs 15 級分制（檢定）；111–114 術科／APCS
  差異；皆為「規則」非「結果」。
- `score_statistics` 30 列（111–115×6，TEST 種子）、`score_distributions` 0 列、
  `verified_score_standards` 表不存在——五標另案（P0-I.1 A），不屬結果資料。

## 5. 來源／年度／識別鍵／可信度

| 資料類 | 來源 | 年度 | 識別鍵 | 筆數 | 可信度 |
|---|---|---|---|---|---|
| 五標 | CEEC 官方 PDF | 111/114/115 | year×subject | 90 格 | 已封存；111 未逐格 |
| 115 規則 | CAC 官方明細 | 115 | year\|school\|code\|program | 2206 | 官方（source_type=official） |
| 111–114 門檻 | 第三方 TSV／研究 | 111–114 | dep_key | 2356–2674 | third_party／研究 |
| 結果標籤 | 無 | — | — | 0（1 TEST：research_only） | 不可用 |

## 明確區分

- 招生簡章／預估門檻（規則）≠ 實際篩選結果（標籤）。
- TEST 值（score_statistics 30、historical_results 1、department_admissions@114 1）
  不得當歷史標籤；`data_sources.source_type='research_only'` 即為 TEST 辨識依據。

## 可回測樣本判定

現無任何官方結果標籤 → **無法建立可回測樣本**；Brier／log loss／校準
一律不可計算（機制雖已實作於 `backtest.ts`，門檻 ≥30 標籤，現有 0）。

## 需人工核驗的來源（優先序）

1. 大考中心：111–115 學測各科「通過第一階段人數／最低篩選分數」統計。
2. 甄選會（CAC）：各校系二階甄試實際通過與加權總分（robots 政策，需人工開頁）。
3. 大學分發入學委員會（uac.edu.tw）：各年度分發錄取人數／最低分。
4. 校系識別鍵跨源對應（111–113 代碼重編）逐年確認。

