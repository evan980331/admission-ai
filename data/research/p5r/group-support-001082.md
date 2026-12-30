# P1 001082 性別分組支援 — 調查與影響分析（research_only，未執行）

## 事實（2026-10-16 查核）

- 115 官方明細 `115_001082.htm`：單一 `招生名額 17`＋`性別要求 男8女9`。
  性別是同一系組紀錄上的一個屬性，不是兩筆紀錄。
- 篩選標準報表（114 圖、111–113 OCR 候選）：001082 皆為單一代碼列；
  111–113 的多列是 OCR `variantIndex` 候選（國=12 vs 國=13），不是男／女分列。
  目前**沒有任何來源**產出同校系同年度的兩筆性別分列。
- 匯入鏈保留屬性：`parser.ts:33`（性別要求→genderRequirement）→
  `fromDetail.ts:146`（special `gender_restriction`）→
  `loaders/admission.ts:183-188`（`special_requirements` 子表）。
  驗證鏈 `validation.ts:122-124` 要求該欄不遺失。單一列＋屬性模型下無合併／覆蓋問題。
- 代審 UI（本次已改）：`groups[]` 顯示；`variant` 仲裁的第 5 段分組不再丟棄；
  同 key 出現 >1 分組時追加 `group collision` issue 並保持 pending，需人工拆分。

## 模型缺口（潛在，非現行阻塞）

- `historical_results` 為 `UNIQUE(year, department_id, program_id)`，無分組維度；
  若未來某來源出現同系同年男／女兩列，寫入會衝突或被迫合併。
- 同理：官方 `identityKey(year,school,dept)`（`dataset.ts:18`）、`recordKey()`
  （`loaders/admission.ts:204`）、P50 task key（`year|school|code`）皆無分組段；
  僅 sieve 層 `identity.ts` 有第 5 段 `groupName ?? "∅"`。

## 決策

- 現況不需 schema 變更：無雙列來源，建分組欄等於為不存在的資料改正式庫。
- 若未來出現雙列來源，啟用同目錄 `historical-results-group.draft.sql`
  （草案，**禁止直接執行**，需另案授權＋排程）。
- 原則：原始資料沒有性別資訊時不得推斷；`group_key` 缺省恆為 `∅`，
  不得把 `∅` 與具名分組合併或互相覆寫。

## P5.2 語意邊界（2026-10-16）

三者不可混用：

1. `genderRequirement`（官方明細屬性）：單一系組紀錄上的字串欄，
   如 `男8女9`。來源 `115_*.htm` 的「性別要求」格；缺漏為 null，不推斷。
2. `special_requirements(kind='gender_restriction')`（正式子表）：
   上者的正式落點，掛於單一 `department_admissions` 列下；
   回歸測試鎖定 001082 恰一列且值為 `男8女9`
  （`tests/official-detail.test.ts` P1 段）。
3. 代審 `groups[]`（佇列去重輔助）：sieve identity 第 5 段在 queue 層的投影，
   只用於「同 key 多分組不可合併」的防呆（collision issue＋pending），
   不代表正式分列、不進入任何正式鍵。

## 回填影響分析（draft 啟用條件下，皆未執行）

- 現況 0 列受影響（無雙列來源）；`group_key` 預設 `∅` 使既有列語意不變。
- 需同步改的讀寫點：`recordKey()`／`identityKey()`（official dataset）、
  `normalize-historical`／`scopedApply` 寫入、`fit-check` 查詢、backtest、
  history pipeline 分組、P50 task key。任一漏改即造成合併或查無列，
  故 draft 綁定「雙列來源凍結證據＋回歸測試」雙門檻，缺一不可。
