# 113 各校榜單彙總續補並入庫（2027-01-02）

規則：只存彙總不存個資、waitlist 省略=null、人數 null、不用 com 整表、robots Disallow 不抓、不繞登入。

## 三線結果
- Lane A（001–056＋清華114）：596 列。OK 7 校（006政大86、013陽明交大69、015逢甲89、017文化114、021海洋71、042大葉86、044華梵15）；PARTIAL 3（038臺東54、034東華5、056臺藝大7）；BLOCKED 26（含清華011的114未查得公告連結，未補齊）。
- Lane B（057–110）：123 列/3 校（101高雄54 PARTIAL_ENUMERATED、108慈濟32 OK、109北醫37 OK）；BLOCKED：058/065/059 連線重置或503、060/099/100 robots Disallow 未抓、063 113公告已移除。
- Lane C（111–154）：69 列/3 校（152馬偕17 OK、130佛光50 PARTIAL_ENUMERATED、134亞洲2 PARTIAL_SINGLE_DEPT）；BLOCKED：113中信連線重置、153金門 PDF 無文字層 OCR 不可靠。

## 合併與入庫
- 合併去重 788 列、16 校、系組 432；waitlist null 317；actual/applicant 全 null；無個資欄位。
- 備份分支 `pre-school-list-113-20270102`（br-hidden-field-b4eoqfle）。
- 單一交易＋DO 斷言載入 `school_list_aggregate` 年度113（sql/school-list-113-load-20270102.sql），成功。
- 對帳：逢甲113正取2506/備取3203與公告吻合；各校計數 mismatch 0（Lane 報告）。

## DB 驗證（實查）
| 年度 | 列 | 校 | 系組 | waitlist_null | actual/applicant 非null |
|---|---:|---:|---:|---:|---:|
| 113 | 788 | 16 | 432 | 317 | 0/0 |
| 114 | 1,716 | 29 | 902 | 531 | 0/0 |
| 115 | 2,747 | 47 | 1,530 | 833 | 0/0 |

## 未完成/BLOCKED
- 清華114未補齊（需 live browser 追公告列表）。
- 113 多校已下架/404、表頭無文字層 PDF（012/020/022/028/056/153）、連線重置校（002/058/059/065/113）需換環境或更好 OCR。
- 113 覆蓋明顯低於114/115，屬榜單保存期限衰減，非解析遺漏為主。

產出：reports/school-list-aggregate-113.csv、school-list-113-laneA/B/C.csv+md、sql/school-list-113-load-20270102.sql。已複製 overlay 待 git 同步（未推）。
