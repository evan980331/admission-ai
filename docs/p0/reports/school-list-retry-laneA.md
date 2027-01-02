# Lane A 重試：BLOCKED/PARTIAL 校彙總（115 學年度，查證日期 2027-01-02）

範圍：2027-01-01 聚合報告的 BLOCKED 16 校（007、065、HTML lane 13 校、005）
＋ PARTIAL 108 慈濟，共 17 校。方法：附件直連改 PDF lane、公開 Drive 直下、
圖片/掃描 PDF OCR（tesseract.js chi_tra+eng，既有 tessdata）。
解析器：`scripts/school-list/parse_retry_laneA.py`＋`ocr_headers.mjs`；
彙總：`reports/school-list-retry-laneA.csv`（欄位同 school-list-aggregate-115.csv，
lane=A-retry）。未寫 DB。

## 規則執行

- 只存彙總（校碼/系組代碼/系組名稱/名額類別/正取/備取/來源 URL/查證日期）；
  姓名/應試號碼解析當下丟棄，僅以 8 碼 token「計數」交叉驗證，未存檔/未寫入報告；
  下載與渲染檔只在 temp 目錄，處理後刪除。
- waitlist 來源省略＝null（117 列），不補 0；明示「從缺」才記 0（058）。
  actual_examinee/applicant 全 null。未用 com.tw。
- 不繞登入/付費/robots/403：005 東吳 403、045 義守 SharePoint 需登入，皆標 BLOCKED。
- 先單校驗證（031 中教大 25 系 token 全吻合）後批量；OCR 先驗 030 單系
  （正59+備203＝token 262 全吻合）與 108 單頁（30+20＝50）後批量。

## 結果：成功 6 校、PARTIAL 3 校、BLOCKED 8 校；新增 377 列

| 校碼 | 學校 | 狀態 | 新增列 | 系組覆蓋 | 正取合計 | 備取合計（null 不計） | 方法/驗證 |
|---|---|---|---:|---|---:|---:|---|
| 030 | 長庚大學 | OK | 53 | 30/30 | 672 | 1,315 | 公告頁 30 個分系 PDF 為 Print-to-PDF 圖片型，OCR 標頭；30/30 系 declared＝token 計數全吻合；備取 null 26 列 |
| 031 | 國立臺中教育大學 | OK | 45 | 25/25 | 381 | 715 | 登記 http URL 空回應，改 https 索引頁 25 個分系 PDF；token 全吻合；音樂系 A 組子分組（主修樂器）無名額類別標頭，隱含招生名額加總 19/130 |
| 039 | 國立體育大學 | PARTIAL | 13 | 6/9 | 85 | 139 | 公告附件1 全校 PDF；缺 039032/039052/039062（皆青年儲蓄帳戶組，榜單未列，未補 0）；token 差 1：039042 青儲組正取 1 名無 8 碼 token，其餘段全吻合 |
| 044 | 華梵大學 | PARTIAL | 13 | 8/11 | 48 | 40 | 公告頁 8 個分系 PDF，token 全吻合；缺 044012 大數據與管理組、044042 空間設計青儲組、044082 佛學組（公告未列） |
| 047 | 世新大學 | OK | 56 | 28/28 | 1,131 | 1,191 | 公告 Drive 公開檔直下（全校 PDF）；token 差 114＝047032 電視組正取名單頁圖片化無文字層，標頭「正取：114名」文字明確，其餘段全吻合 |
| 050 | 實踐大學 | PARTIAL | 4 | 2/88 | 50 | 67 | 財金系頁 2 個 Drive 分系 PDF（050302/050312），token 全吻合；全校公告 recruit.usc.edu.tw/?p=9092 現回 404，其餘 86 系組無官方直連 |
| 051 | 長榮大學 | OK | 103 | 60/60 | 525 | 857 | 公告全校榜單 PDF（61 頁）；token 1,382 全吻合 |
| 058 | 國立暨南國際大學 | OK | 60 | 30/30 | 540 | 767 | 公告附件 PDF（系名標頭、從缺＝0，代碼以 dept-name-map 對照）；正/備合計與公告「正取540名，備取767名」完全吻合，token 全吻合 |
| 108 | 慈濟大學 | OK | 30 | 21/23（+既有翔飛 A/B 2 系＝23/23） | 417 | 402 | 31 頁掃描 PDF OCR；declared 826＝token 826 全吻合（含既有翔飛 A/B 7 人，該 2 系不重複收錄）；翔飛 C 組 108222 正取 0、備取 null |
| 005 | 東吳大學 | BLOCKED | 0 | – | – | – | 招生資訊網回 403 拒絕存取，不繞；需 live browser，且政治/經濟兩系須取更正版榜單 |
| 007 | 高雄醫學大學 | BLOCKED | 0 | – | – | – | 登記附件回 HTTP 400「單號:baa259 無資料，請確認!!」，公告頁內容已清空，校方已下架；無其他官方直連 |
| 033 | 國立臺南大學 | BLOCKED | 0 | – | – | – | 材料系公告指向主站公告（boardno=103815），附件清單由頁面 AJAX API（POST attachmentdetail）載入；該 POST 核准逾時未執行、不重試，待核准後可續 |
| 045 | 義守大學 | BLOCKED | 0 | – | – | – | 榜單連結 SharePoint 個人分享，導向 Microsoft 登入，不繞登入 |
| 059 | 南華大學 | BLOCKED | 0 | – | – | – | marchexam.nhu.edu.tw https 空回應（curl 52）、http 回 503；主站 www.nhu.edu.tw 正常，榜單子網域不可達 |
| 065 | 玄奘大學 | BLOCKED | 0 | – | – | – | www.hcu.edu.tw 全站空回應（http/https、TLS/HTTP 版本變體皆 curl 52） |
| 109 | 臺北醫學大學 | BLOCKED | 0 | – | – | – | 公告頁可達（17 個分系 PDF 連結），附件子網域 release.tmu.edu.tw 空回應（http/https 皆 curl 52） |
| 113 | 中信金融管理學院 | BLOCKED | 0 | – | – | – | admissions.ctbc.edu.tw 全站空回應（curl 52） |

## 驗證

- CSV 377 列，欄位與 school-list-aggregate-115.csv 相同；主鍵
  (school_code, dept_code, quota_category) 無重複，與既有 1,893 列無重疊；
  dept_code 前綴全等於校碼；primary_count 無 null；waitlist null 117 列；
  actual_examinee/applicant 全空。
- 名額類別保留來源原文（招生名額/原住民外加/離島外加（縣市）/願景外加），未做對照合併；
  058「願景外加名額」與他校「願景計畫外加名額」是否同類，入庫前需定對照。
- waitlist null 117 列多為原住民/離島外加段：多校 token 計數證明該段確實未列
  備取名單，但「省略＝0」語意仍未經官方證實，維持 null 待決策（同前次）。
- 完整性以 dept-name-map.json（115 系組清單）為準；PARTIAL 校缺漏系組未補 0。

## 未納入本 lane（前次 PARTIAL，非本次背景清單）

- 單系/部分覆蓋：020 輔仁（1 系、無代碼）、028 北藝（3/4）、035 北市大（1/30）、
  040 元智（1/30）、063 南藝（3/4）、099 北大（2/42）：需補全校索引 URL。
- 枚舉型 PARTIAL（017 文化、018 靜宜、019 大同、038 臺東）與 153 金門
  （4 青儲組未列）：完整性未經索引證實，維持原狀。

## 待辦

- BLOCKED 8 校：005 需 live browser；033 待 POST 核准；007 已下架需校方/人工來源；
  045 需校方公開連結；059/065/109/113 空回應疑似 IP/WAF 阻擋，換網路或 live browser 重試。
- 050 全校公告 404、039/044 缺漏系組：需校方補索引或人工確認是否無人錄取。
- 入庫前決策：waitlist null 語意、名額類別對照（願景外加 vs 願景計畫外加、
  一般生 vs 招生名額既有列）。
