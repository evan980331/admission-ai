# P6.2 獨立證據驗證與回填候選報告

產生時間：2026-10-24T11:30:38.227Z
策略版本：evidence-verification-policy-v1.0
分類規則版本：item-type-classifier-v0.1.0
學年度：115
執行模式：dry-run（僅讀，不寫入正式資料）
研究性質：research_only，不宣稱準確率

## 盤點彙總

| 指標 | 數量 |
|------|------|
| 候選項目總數 | 4231 |
| 已有獨立證據 (evidence_verified) | 0 |
| 可安全回填候選 | 0 |
| 已填 item_type（測試資料等） | 46 |
| 測試資料 | 27 |
| 原始文字受損 | 0 |
| 校系／管道映射不確定 | 0 |
| 分類器 rule_matched | 4133 |
| 僅 source_present（無規則命中） | 0 |
| 分類器 other（無規則命中） | 98 |

### 證據狀態分佈

| 狀態 | 數量 |
|------|------|
| unverified | 4231 |
| source_present | 0 |
| rule_matched | 0 |
| evidence_verified | 0 |
| needs_review | 0 |

### 來源鏈五層分佈

| 層級 | 數量 | 說明 |
|------|------|------|
| 來源存在 | 4231 | source_exists |
| 已取得 | 0 | source_acquired |
| 已解析 | 0 | content_parsed |
| 已映射 | 4231 | rows_mapped |
| 獨立證據已驗證 | 0 | evidence_verified |

## 排除原因統計

| 排除原因 | 數量 |
|----------|------|
| evidence not independently verified | 4231 |
| no rule match | 98 |
| already typed | 46 |
| test data | 27 |

## 回填候選評估

- 可安全回填候選：0 筆
- 排除候選：4231 筆

### 可安全回填候選清單（預設不執行正式回填）

（無可安全回填候選——所有項目均未通過獨立證據驗證或不符合其他必要條件。）

## 已知缺口

- No item has completed independent evidence verification; evidence_verified = 0.
- 98 items are classifier 'other' with no rule match, requiring manual review.

## 驗證政策（P6.2）

- 有可信原始來源，且能將來源內容準確對應到該 item，才可能成為合格證據。
- 分類規則命中本身不是獨立證據。
- 同一段文字經不同模型重複解析，不構成獨立來源。
- 多模型結果一致只能作為輔助品質訊號。
- 第三方資料不得自動升級為官方證據。
- P6.1 canvas-readback 重編碼照片若 `origin_verified=false`，不可直接作為正式獨立驗證證據。
- 若只有受損文字或無法確認原始來源，必須保留未驗證狀態。
- 不可虛構 verifier、source hash、官方 URL 或驗證方法。

## 形式資料不變性
- 本次執行為 dry-run，未寫入 `second_stage_items`。
- 重複執行不會產生重複證據紀錄（證據表採用 upsert，(item_id, rule_version) 唯一）。

