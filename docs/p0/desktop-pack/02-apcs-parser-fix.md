# APCS parser 修復（63 列）

## 背景（已驗證，laneC 定位）
- 應有 APCS 條件 63 列 = 已入庫 61（48 APCS 組 + 13 資安組）+ 未採集 2
  （012182、026312，隨 78 補採集）；`apcs_requirements` 116 = 0
  （115 = 387 列/63 系，跨年不可套用）。
- 根因在 parser（`src/data/importers/official/application115/detail/parser.ts`
  與 `layout-b.ts`）：以「APCS篩選方式」marker 選 innermost table 後，
  逐列接受 `c.length>=3` 且首欄不含「科目|APCS」的列，**無科目白名單、
  無檢定格式檢查**；116 layout 使甄試時程表被選中，產出
  subject=第一階段/第二階段/指定項目甄試費 的污染列，p13 正確拒絕匯入。
- 合成重現已實測：時程列原樣誤入；標準 APCS 表（觀念題 4級/倍率 null、
  實作題 4級/倍率 5）解析正確。

## 1. 樣本定案（不需採集，檔案已在桌面）
```powershell
New-Item -ItemType Directory -Force tests\fixtures\official\application116\detail
Copy-Item data\raw\official\116\application\departments\116_001592.htm tests\fixtures\official\application116\detail\
Copy-Item data\raw\official\116\application\departments\116_001012.htm tests\fixtures\official\application116\detail\
# 資安組：自 data\processed\official\116\application\116-children-dryrun.json
# 的 skipped.apcs 61 碼中挑系名含「資安組」一碼，同法複製，並記下系碼
```
逐檔記錄：有無 `#BASIC`（Layout A/B）、marker 位置、APCS 表與時程表
巢狀關係、資安組表形狀。寫入修復 PR 說明。驗收：3 檔 >1KB、含校系代碼。

## 2. 修法規格（parser.ts 與 layout-b.ts 同步）
1. 科目 guard：項目列僅接受 subject 命中 `/程式設計(觀念題|實作題)/`
   （或樣本確認後的 APCS 科目集合）；時程科目一律拒絕並記 warning
   `apcs-schedule-row-rejected`，不得靜默丟棄。
2. 檢定格式 guard：requirement 非 null 須含「級」；日期/金額形狀
   （`116.03.01`、`1500`）拒絕並記 warning。
3. 表選擇優先序：候選 table 優先選含「程式設計」列者；無此列回傳
   apcs=null + warning `apcs-marker-without-items`，不得退而抓時程表。
4. guard 後 items 空但 marker 存在 → apcs=null + warning，下游以
   「APCS 條件未知」處理（PARTIAL），不得視為無要求。

## 3. Regression test
本包 `tests/application116-apcs-parser.test.ts`（laneC 草案整理版：
合成負/正例 + 001592/001012 fixture 例 + 資安組 fixture 例以
`APCS_ZIAN_CODE` 常數填入系碼後啟用）移至 repo `tests/` 後執行：
```powershell
npm test -- tests/application116-apcs-parser.test.ts tests/admission-domain.test.ts tests/official-detail.test.ts tests/official-detail-layout.test.ts
```
驗收：全綠；115 既有 001592 APCS 測試仍綠（觀念題 4級/null、實作題 4級/5）；
全套件無新增失敗。修復前合成負例應失敗（鎖定缺陷），修復後通過。

## 4. 重解析 61 列並產匯入 SQL（不重新採集）
```powershell
npx tsx scripts/p6-reparse-all.ts
npx tsx scripts/p6-quality-classification.ts
npx tsx scripts/p13-116-children.ts   # dry-run：skipped.apcs 應為 0 或僅真異常
```
注意：`p13-116-children.ts` 目前不寫 apcs，須先補 apcs 匯入段
（ON CONFLICT DO NOTHING、null 不補 0）並 dry-run 對帳，裁決後 apply。
驗收：61 列 items 科目全為程式設計觀念題/實作題、requirement 含「級」、
無時程科目；明細列數以實測為準（估計約 122，不預設）；
入庫後 `apcs_requirements` 116 由 0 增至實測值，61 列解除
apcsRequirementsMissing 交 step 05 重評（順序見 README 步驟 8）。
