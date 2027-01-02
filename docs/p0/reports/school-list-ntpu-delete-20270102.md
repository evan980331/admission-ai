# 臺北大 robots 來源 4 列刪除（2027-01-02）

使用者核准刪除 `school_list_aggregate` 中臺北大（099）來源 host robots Disallow 的 4 列。

## 刪除前確認（SELECT）
- 總列數 2,751；099 共 44 列。
- 目標 4 列：dept_code 099072（原住民外加名額、離島外加名額(金門縣)、招生名額）與 099082（招生名額），parse_status=OK，source_url=https://cms-carrier.ntpu.edu.tw/uploads/_753bea94cf.pdf，checked_date=2027-01-01。
- 其餘 40 列為 BLOCKED（source new.ntpu.edu.tw 公告頁，未抓取內容），不在刪除範圍。

## 執行
- SQL：sql/school-list-ntpu-delete-20270102.sql
- 單一交易（--batch）+ DO 斷言：刪除前總數=2,751、目標=4、刪除列數=4、刪除後總數=2,747、目標來源殘留=0；任一不符全 rollback。執行成功。
- 未另建備份分支（交易斷言保護；刪除前值記錄於本報告）。

## 驗證（刪除後實查）
- 總列數 2,747（2,751-4）。
- 099 列數 40（全 BLOCKED）；cms-carrier.ntpu.edu.tw 來源 0 列。
- parse_status：OK 2,228（原 2,232，-4）、BLOCKED 79、OK_OCR 56、OK_SINGLE_PAGE 105、PARTIAL 32、PARTIAL_ENUMERATED 243、其他 PARTIAL 4；其他資料不變。

## Git
- 本報告與 SQL 複製 overlay 待 git 同步（未推）。
