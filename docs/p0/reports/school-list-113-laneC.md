# Lane C：113 榜單彙總（校碼 111–154 區段，2027-01-02）

產出：`school-list-113-laneC.csv`，**69 列、3 校有資料**（欄位同 114 Lane 產出）。解析器：`scripts/school-list/parse_113_laneC.py`（沿用 parse_html / parse_retry_laneA / parse_cac_template，113 URL pattern）。診斷：`school-list-113-laneC-diag.json`。未寫 DB。

## 範圍

registry `status_115=aggregable` 且校碼 111–154 共 5 校：113 中信金融管理學院、130 佛光大學、134 亞洲大學、152 馬偕醫學大學、153 國立金門大學。（112 康寧、150 宜蘭為 not_found，151 聯合為 personal_query_only，不在本批。）

先以 152（索引頁權威清單）單校驗證通過（11 系全數解析、明示人數與名單 token 計數不一致 0）後再批量其餘校。

## 規則執行

- 只存彙總：年度、校碼、系組代碼、名額類別、正取/備取人數、來源 URL、查證日期。姓名/應試號碼僅解析當下於記憶體丟棄（僅 token 計數驗證），未存檔、未印出；CSV 檢核無 8 位數 token。搜尋摘要曾曝光此類內容，一律未轉載。
- `waitlist_count` 榜單未列備取段者留空（null）共 52 列，不補 0；明示正取 0 者記 0。`actual_examinee_count`、`applicant_count` 全 null，不推估。
- 未用 com.tw；未繞登入/付費。每來源驗證含「113 學年度」才採用（134 的 pweb.asia.edu.tw/rd/ 分系頁實測已覆寫為 114，未採用）。
- robots.txt 逐 host 檢查：audslp.asia.edu.tw、teach.nqu.edu.tw 回 200 且無 Disallow；admissions.mmu.edu.tw 通過；www.fgu.edu.tw robots 抓取逾時、admissions.ctbc.edu.tw 連線被重置，無 Disallow 證據下依既有 Lane 慣例處理並在此揭露（113 本體亦抓不到，見下）。

## 結果

| 校碼 | 學校 | 狀態 | 列 | 系組 | 備取 null | 來源/方法 |
|---|---|---|---:|---:|---:|---|
| 130 | 佛光大學 | PARTIAL_ENUMERATED | 50 | 25 | 44 | `www.fgu.edu.tw/~fguas/exam/113fgu/pass_130_<系組>.htm` 枚舉 60 碼、25 頁成功（其餘 404）、計數不一致 0；無索引頁證完整性 |
| 152 | 馬偕醫學大學 | OK | 17 | 11 | 7 | 索引 `passqual_152_2024.htm` → 11 系 `pass_152_2024_<系組>.htm` 全數成功、計數不一致 0 |
| 134 | 亞洲大學 | PARTIAL_SINGLE_DEPT | 2 | 1 | 1 | 僅查得單系（134122）官方 PDF「亞洲大學113個申錄取名單.pdf」（audslp.asia.edu.tw，2 頁，宣告正+備 160 = token 160）；全校榜單未查得，114 用的 pweb 分系 pattern 已覆寫為 114 年內容 |

## BLOCKED（2 校）

| 校碼 | 學校 | 狀態 | 說明 |
|---|---|---|---|
| 113 | 中信金融管理學院 | BLOCKED_FETCH | 官方 113 榜單公告頁存在（admissions.ctbc.edu.tw/p/406-1027-38989,r16.php，搜尋索引可見全校 CAC 段落），但該主機自本環境連線一律被重置/empty reply（urllib、curl 皆然，robots.txt 亦然）；非 robots Disallow。需換環境/live browser |
| 153 | 國立金門大學 | BLOCKED_OCR | 官方公告（teach.nqu.edu.tw/p/404-1001-15127.php）附件「113錄取名單公告.pdf」20 頁，文字層僅遮罩姓名，表頭（系組/名額類別/正取/備取）為向量外框無文字層；既有 ocr_headers 工具 200/350 dpi OCR conf 約 60–70，系組/類別標頭大量缺漏，無法可靠歸屬，不猜數字。需 AI 視覺逐頁判讀或文字版來源 |

## 檢核

- 主鍵 (school_code, dept_code, quota_category) 重複 0；dept_code 前綴全等於校碼；primary_count 無 null；正取合計 130:366、152:146、134:64。
- 130 備取 null 比例高（44/50）：多數系組頁僅列正取段或外加名額正取 0 未列備取，照規則留 null，未補 0。
- 本批未寫 DB、未 commit/push。
