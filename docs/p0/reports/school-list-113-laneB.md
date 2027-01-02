# Lane B：113 各校個人申請榜單彙總（校碼 057–110）2027-01-02

## 範圍
registry（`school-list-url-registry-20261231.csv`）`status_115=aggregable` 且校碼 057–110，共 10 校：058、059、060、063、065、099、100、101、108、109（079 not_found、110 personal_query_only 不在本批）。先以 101 單頁驗證解析器（113 表頭、系組代碼、條目計數 mismatch=0）再批量。

## 結果：123 列、3 校有資料、76 系組
CSV：`school-list-113-laneB.csv`（欄位同 114 laneB，academic_year=113，provenance=official_school_list，未入庫）。waitlist null 37 列（來源省略備取，未補 0）；primary null 0；actual_examinee/applicant 全 null；重複鍵 0。名額類別：招生名額 76、原住民外加 39、離島外加（澎湖 3／連江 3／金門 2）。

| 校碼 | 校名 | 狀態 | 列 | 系組 | 正取合計 | 來源/驗證 |
|---|---|---|---:|---:|---:|---|
| 058 | 國立暨南國際大學 | BLOCKED_FETCH | 0 | – | – | 113 全校榜單 PDF 在 bst.ncnu.edu.tw（搜尋確認，公告正取 531／備取 478），本環境連線一律重置（urllib/curl、https+http）；招生組公告列表 2024-05 區段無 113 錄取名單公告可替代 |
| 059 | 南華大學 | BLOCKED_FETCH | 0 | – | – | 113 索引 marchexam.nhu.edu.tw/passqual_059/passqual_059.htm 本環境回 503（https+http），分系頁無法抓取 |
| 060 | 國立臺灣體育運動大學 | BLOCKED_ROBOTS | 0 | – | – | admission.ntus.edu.tw robots.txt `Disallow: /`（僅 Allow `/$`、`/index.php`），依規則不抓 |
| 063 | 國立臺南藝術大學 | BLOCKED_NOT_FOUND | 0 | – | – | 搜尋未查得 113 榜單 PDF；教務處申請入學分類列表僅保留 6 則（114/115/116），113 公告已移除 |
| 065 | 玄奘大學 | BLOCKED_FETCH | 0 | – | – | 113 分系 CAC PDF pattern 確認（hcu.edu.tw/acc.hcu.edu.tw `.../files/<系組>.pdf`，搜尋索引可見 065012–065112），本環境連線一律重置（同 114） |
| 099 | 國立臺北大學 | BLOCKED_ROBOTS | 0 | – | – | robots Disallow，依規則不抓（同 114） |
| 100 | 國立嘉義大學 | BLOCKED_ROBOTS | 0 | – | – | robots Disallow，依規則不抓（同 114） |
| 101 | 國立高雄大學 | PARTIAL_ENUMERATED | 54 | 35 | 516 | 分系 CAC HTML `www.nuk.edu.tw/var/file/0/1000/mobilehomepage/151/pass_101_<系組>.htm`，101012–101352 連續 35 系（113 含願景組/資安組獨立代碼，114 後合併故系組數較多），101362 起 404；條目計數 mismatch 0；無索引頁證完整性 |
| 108 | 慈濟大學 | OK | 32 | 19 | 291 | 分系 CAC PDF `admissions.tcu.edu.tw/wp-content/uploads/2024/05/網路錄取名單_pass_113_<系組>.pdf` 17 系（declared=token 計數 538）；108172/108192 無分系檔，由全校榜單 PDF（23 頁）補入，與其索引 108012–108192 共 19 系吻合；全校 declared 547、token 556，差 9 為翔飛組錄取學系註記重複計數 |
| 109 | 臺北醫學大學 | OK | 37 | 22 | 632 | 招生組公告 Sn=3693（2024-05-30）18 檔分系 CAC PDF（download.php），含展翅合併檔 109182–109222；逐檔 declared 與 token 計數吻合，例外：展翅檔 token 多 16（錄取學系註記重複）、109122 token 少 1（文字層合併），均採表頭明示數 |

## 規則執行
- 只存彙總（校碼、系組代碼、名額類別、正取、備取、來源 URL、查證日期、年度）；姓名/應試號碼僅解析器計數驗證，當下丟棄，未存檔未印出；原始檔僅暫存目錄、解析後刪除。CSV 中 8 位數字串僅出現在 109 source_url 的檔名 hash，非應試號碼。
- 每頁/每檔驗證表頭含「113 學年度」才採用；系組代碼須屬該校碼；分系頁檔名代碼與頁首一致。
- waitlist 省略=null 不補 0；來源明示 0/從缺才記 0。actual_examinee/applicant 全 null，不推估。
- 未用 com.tw；未繞登入/付費；robots Disallow 不抓（060/099/100）。未寫 DB。
- 解析器：`scripts/school-list/parse_113_laneB.py`（重用 parse_cac_template / parse_html / parse_retry_laneA）。

## 待後續
- BLOCKED_FETCH 3 校（058/059/065）換環境或 live browser 重試已知 URL；063 需向校方索取存檔或找公告索引；060/099/100 維持不抓。
- 101 完整性未經索引證實（枚舉至連續 404 為止）。
