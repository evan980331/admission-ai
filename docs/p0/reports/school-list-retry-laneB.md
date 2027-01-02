# Lane B：not_found 12 校榜單人工複查（115 個人申請）

查證日期：2027-01-02。範圍：registry（`school-list-url-registry-20261231.csv`）中 `not_found` 的 12 校。

## 結論摘要

| 結果 | 校數 | 學校 |
|---|---:|---|
| aggregated（找到公開榜單並彙整） | 2 | 008 中原、011 清華 |
| BLOCKED（公告存在但本次抓取失敗） | 1 | 150 宜蘭 |
| not_found（查無公開二階榜單） | 9 | 003 中興、014 淡江、016 中央、023 彰師大、032 北教大、036 屏東、041 中正、079 真理、112 康寧 |
| personal_query_only | 0 | 無一校取得「僅個人查詢、無公開榜單」的明確證據，故不推測標記 |

新增彙總列：**143 列**（008：63 列；011：80 列；合計 99 個系組），寫入 `school-list-retry-laneB.csv`，欄位格式同 `school-list-aggregate-115.csv`；`lane=retryB`（區別既有 html lane B）、`checked_date=2027-01-02`、`provenance=official_school_list`、`parse_status=OK`、`dept_name` 留空（比照既有列）、`actual_examinee_count`／`applicant_count` 一律留空（null）。本批無 waitlist 省略列；waitlist=0 的 13 列為來源明示 0 人，非補 0。

規則執行：只存校碼／系組代碼／名額類別／正取／備取人數／來源 URL／查證日期；姓名與應試號碼僅供解析器計數驗證，當下丟棄，未存入任何檔案或本報告。未使用 com.tw，未繞登入／付費／robots／個人查詢。未寫 DB。

## 逐校結果

### aggregated

- **008 中原大學 — 63 列。** 索引頁 `https://acadm.cycu.edu.tw/115cycuadmissionpage/` 有 43 個各系「查詢榜單」連結（`oraa.cycu.edu.tw/wp-content/uploads/008xxx_115…錄取名單.htm`），全數抓取成功並以既有解析器彙整，無失敗頁。CSV 中 `source_url` 為各系榜單頁。
- **011 國立清華大學 — 80 列（56 系組）。** 申請入學頁 `https://adms.site.nthu.edu.tw/p/412-1207-3131.php?Lang=zh-tw` 兩則公告：主榜 `https://adms.site.nthu.edu.tw/p/406-1207-308900,r1289.php?Lang=zh-tw`（附件 PDF，78 列／55 系組）＋音樂系 `https://adms.site.nthu.edu.tw/p/406-1207-308903,r1289.php?Lang=zh-tw`（子群加總後 2 列／1 系組，011552）。CSV 中 `source_url` 為附件下載直連。

### BLOCKED

- **150 國立宜蘭大學 — 公告存在，本次未彙整。** 招生系統申請入學頁 `https://admniu.niu.edu.tw/p/412-1054-2067.php` 公告列表確認有「【榜單公告】115學年度大學申請入學招生『錄取名單』」（`https://admniu.niu.edu.tw/p/406-1054-72545,r570.php`），但該公告頁本次多次抓取皆連線失敗（curl 000、文字抓取亦失敗），附件 URL 無法取得。屬網路／站台可用性問題，非查無；建議稍後重試該 URL 後再彙整。

### not_found（附搜尋證據）

共通方法：逐校一般搜尋「校名 115學年度 申請入學 錄取名單 榜單」、模板關鍵字「"115學年度大學申請入學" "網路錄取名單" 校名」、site: 搜尋各校招生網域，並深挖招生站首頁→申請入學頁→公告列表；另以 2026-05-28 NOWnews 二階放榜彙整文的各校查榜連結為線索逐一驗證。以下為各校關鍵證據：

- **003 國立中興大學。** 申請入學頁 `https://recruit.nchu.edu.tw/college-exam/CAAC/index-CAAC.aspx?examc=L` 現為 116 內容，最新公告僅 116 簡章代售，115 榜單連結已移除；NOWnews 所載查榜連結（postid=L00010）開啟後內容近乎空白、無標題；site:nchu.edu.tw 搜尋無 115 申請入學榜單。推論：榜單疑已下架（推論，非證實）；僅個人查詢未證實。
- **014 淡江大學。** 榜單資訊列表分頁（2026-12 至 2026-02）無 115 申請入學二階榜單（2026-05-28 條目為博士班考試錄取）；申請入學專區（`FrontPointOfEntry.aspx?Sn=24`）無榜單連結；系所通知僅載 2026-05-28 校網公佈，未查得現存 URL。
- **016 國立中央大學。** NOWnews 查榜連結現回 404；申請入學頁與公告分類列表（`admission.ncu.edu.tw/p/403-1024-608.php`）僅剩 116 特殊選才等 4 則公告，115 公告已不在列表；搜尋無公開榜單。推論：公告已移除。
- **023 國立彰化師範大學。** 教務處申請入學頁 `https://acadaff.ncue.edu.tw/p/412-1002-3455.php?Lang=zh-tw` 與公告分類列表無榜單公告（僅簡章分則、審查指引、一階篩選暨考生須知）；搜尋僅見面試時間表與其他管道榜單。
- **032 國立臺北教育大學。** 招生專區 exam.ntue.edu.tw 連線失敗；新招生系統 `https://recruit.ntue.edu.tw/EXAM/`（含公告事項頁）為 JS 渲染，本次抓取未取得 115 榜單公告；考生須知載二階繳費／查詢走招生系統（個人登入），但無證據證明榜單僅供個人查詢，故不標 personal_query_only。
- **036 國立屏東大學。** 大學申請入學頁 `https://admission.nptu.edu.tw/p/412-1005-23.php` 僅有簡章分則與個人「成績查詢」／「查詢繳費結果」系統連結，無公開榜單連結；招生首頁「錄取通知及榜示」為錨點選單、無 115 申請入學榜單條目；site:nptu.edu.tw 搜尋僅見其他管道。
- **041 國立中正大學。** NOWnews 所載公告（exams.ccu.edu.tw，90462）現回 404；申請入學分類頁 `https://exams.ccu.edu.tw/p/403-1032-2836.php?Lang=zh-tw` 的「錄取名單」連結為失效 placeholder，其他查詢連結指向 system_closed.html；甄試須知載榜示 115.5.28。推論：公告曾存在、已下架（404 為證據）。
- **079 真理大學。** 榜單公告列表 `https://admissions.au.edu.tw/p/403-1023-113334.php?Lang=zh-tw`（共 2 頁）有「115學年度大學申請入學統一分發結果公告」，但無二階正備取榜單；大學申請入學頁僅審查指引。證據較強。
- **112 康寧大學。** 招生網與校首頁無申請入學榜單；site:ukn.edu.tw 搜尋僅見分發入學、五專、二專在職專班等其他管道錄取公告，無大學申請入學二階榜單。

## 驗證

- CSV 共 144 行（含表頭），143 列資料；(school_code, dept_code, quota_category) 無重複鍵。
- 名額類別分布：招生名額 99、原住民外加名額 40、離島外加名額（金門縣）3、離島外加名額（澎湖縣）1（來源字形已正規化）。
- 解析器計數與名單計數驗證無不一致（mismatch 旗標全 0）；primary_count 無 null。
- 未寫 DB；150 待重試，9 校 not_found 如需再查，建議方向：向校方索取榜單存檔，或於 116 放榜期觀察各校公告保留政策。
