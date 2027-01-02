# school_list_aggregate BLOCKED 重試補齊（2027-01-02）

三線平行，只存彙總、姓名/應試號碼當下丟棄、waitlist 省略=NULL、實際甄試/報名人數=NULL、未用 com.tw、未繞登入/付費/robots/個人查詢。

## 結果
- Lane A（BLOCKED/PARTIAL 重試）：377 列。成功 6 校（030長庚、031中教大、047世新、051長榮、058暨南、108慈濟）、PARTIAL 3（039體育、044華梵、050實踐）、BLOCKED 8（005東吳403需live browser、007高醫公告下架、033臺南附件API需核准、045義守SharePoint登入、059南華/065玄奘/109北醫/113中信空回應疑WAF）。
- Lane B（not_found 12校複查）：143 列。008中原63列、011清華80列彙整成功；150宜蘭公告存在但連線失敗 BLOCKED；9校 not_found（003/014/016/023/032/036/041/079/112，016/041原連結404、003連結移除，推論下架）。
- Lane C（personal_query_only+PARTIAL補齊）：372 列。110開南改判 aggregable 35列；151聯合 BLOCKED 無公開替代；020輔仁/035北市大/040元智/108慈濟/038臺東補齊；099臺北大 robots Disallow 未抓（40 BLOCKED列）。

## 合併對帳與入庫
- 跨線重複 30 列（108慈濟 A/C 重疊）：採 Lane A token 驗證值，C 重複列丟棄；其中 4 列數值不一致（108062/082/132/182）以 A 為準並記錄於此。
- 合併新增 862 列；刪除舊空 dept_code 4 列（020×3、108 BLOCKED×1）。
- 備份分支 pre-school-list-retry-20270102（br-summer-frog-b480b5wq）。
- 單一交易增量載入 + DO 斷言，成功。SQL：sql/school-list-retry-load-20270102.sql；合併 CSV：reports/school-list-retry-merged-20270102.csv。

## 驗證（DB 實查）
- 總列數 2,751（1,893-4+862）；校數 47（有資料校 45，含 BLOCKED 列校 151/099 等）
- 系組覆蓋（非BLOCKED distinct dept_code）1,454 / 2,206 = 65.9%（原約45.6%）
- waitlist NULL 834；actual/applicant 非null 0
- parse_status：OK 2,232、PARTIAL_ENUMERATED 243、OK_SINGLE_PAGE 105、BLOCKED 79、OK_OCR 56、PARTIAL 32、其他PARTIAL 4

## 待決策/殘餘
- 099臺北大既有入庫4列（099072/082）來源 host robots Disallow /，是否保留待使用者決定；本次未抓新增。
- 005東吳需 live browser（政治/經濟更正版）；033臺南附件 API 需核准；059/065/109/113 疑 WAF 換網路或 live browser；150宜蘭稍後重試。
- 108202/212 類別命名（一般生 vs 招生名額）未統一，保留原值。
- git 同步：overlay 待推（核准逾時慣例，未推）。
