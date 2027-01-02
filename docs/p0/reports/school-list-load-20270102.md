# school_list_aggregate 入庫報告（2027-01-02）

使用者定案：waitlist 省略視為未知 = NULL（不補 0），核准入庫。

## 執行
1. 備份分支：`pre-school-list-20270102`（id `br-little-base-b4ut63q0`，parent production `br-misty-tree-b4ymvfil`，建立 2027-01-01T16:30:41Z）。
2. dry-run SQL 檢查發現缺陷：`school_code`/`dept_code` 未加引號（如 `002`、`002012`），入 text 欄位會遺失前導零。改由 `reports/school-list-aggregate-115.csv` 重新產生載入 SQL：`sql/school-list-aggregate-load-20270102.sql`（校碼加引號、表/欄位註解含 waitlist NULL 語意、交易內 DO 斷言列數/校數/waitlist null/人數全 null，不符即 RAISE 全 rollback）。
3. 單一交易執行（Neon HTTP batch）：CREATE + 4 COMMENT + 10 INSERT（200×9 + 93）+ DO 斷言，全部成功。

## 驗證（入庫後查詢）
- 列數 1,893；校數 35；系組（distinct dept_code）1,007
- waitlist_count NULL = 575（未知，非 0）
- actual_examinee_count / applicant_count 非 null = 0 / 0（全 null，未推估）
- provenance 非 `official_school_list` = 0
- school_code 長度異常（≠3）= 0，前導零保留
- 逢甲（015，排除原住民外加）正取總和 2,504、備取總和 4,527，與公告吻合
- 欄位 13 個，無姓名/應試號碼等個資欄位；表註解已載明彙總-only 與 provenance

## 備註
- 執行初期 SQL endpoint 兩次 RemoteDisconnected（compute 喚醒後恢復）；寫入僅執行一次，結果由驗證查詢確認，無重複載入。
- 報告與載入 SQL 已複製 checkpoint overlay 待 git 同步（未推）。
