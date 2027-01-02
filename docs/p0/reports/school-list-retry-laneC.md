# 115 榜單彙整 Lane C 重試：personal_query_only 評估 + PARTIAL 校補齊（2027-01-02）

產出：`reports/school-list-retry-laneC.csv`（新增列，格式同 `school-list-aggregate-115.csv`，lane=`C` 標示本批重試）。未寫 DB。
規則：只存彙總（姓名／應試號碼解析當下丟棄，僅以條目計數交叉驗證）；waitlist 省略=null 不補 0，明示 0 才記 0；實際甄試／報名人數恆 null；不用 com.tw；不繞登入、付費、robots。

## 結論摘要

本批新增 372 列：OK 208、OK_OCR 86、PARTIAL 4（OCR 條目不一致 2、無類別 1、標頭人數缺漏 1）、BLOCKED 74。補齊系組：020 +71、035 +25、040 +29、108 +21、110 +16、038 +1。

| 校 | 原狀態 | 本批結果 | 新增列 | 系組覆蓋（補後/母體） |
|---|---|---|---:|---|
| 110 開南 | personal_query_only | **改判 aggregable**：公開 CAC 模板榜單檔存在 | 35（31 OK + 1 PARTIAL + 3 BLOCKED） | 16/19（3 青年組未列） |
| 151 聯合 | personal_query_only | **BLOCKED**：無公開彙總替代 | 23 BLOCKED | 0/23 |
| 020 輔仁 | HTML PARTIAL_SINGLE_DEPT | 公開 pattern 目錄逐系抓取補齊 | 131（130 OK + 1 BLOCKED） | 71/72 |
| 035 北市大 | 模板 PDF 部分 | 官方榜單索引 21 PDF 全解析 | 51（47 OK + 4 BLOCKED） | 26/30 |
| 040 元智 | 模板 PDF 部分 | 全校掃描 PDF OCR 標頭擷取 | 50（48 OK_OCR + 2 PARTIAL_OCR_ENTRY_MISMATCH） | 30/30 |
| 108 慈濟 | own_pdf PARTIAL | 掃描 PDF OCR 標頭擷取 | 38 OK_OCR | 23/23 |
| 099 臺北大 | 模板 PDF 部分 | **BLOCKED（robots）** | 40 BLOCKED | 2/42（既有） |
| 038 臺東 | HTML PARTIAL | 缺漏 1 系補入（無類別標頭） | 1 PARTIAL_NO_CATEGORY | 23/23 |
| 018 靜宜 | HTML PARTIAL | 缺漏青年組無公開頁 | 1 BLOCKED | 36/37 |
| 028 北藝大 | 模板 PDF 部分 | 缺漏青年組未公告 | 1 BLOCKED | 3/4 |
| 063 南藝大 | 模板 PDF 部分 | 缺漏青年組未公告 | 1 BLOCKED | 3/4 |
| 017 文化 | HTML PARTIAL | 系組已齊（54/54），不新增 | 0 | 54/54 |
| 019 大同 | HTML PARTIAL | 系組已齊（11/11），不新增 | 0 | 11/11 |
| 153 金門 | own_pdf PARTIAL | 青年組複查仍無附件，維持既有 BLOCKED | 0 | 21/25（+4 BLOCKED 既有） |

## 任務1：personal_query_only 評估

### 110 開南大學 — 改判 aggregable，已彙整
- 原證據：招生頁載明至招生系統以身分證字號+生日登入確認逕予錄取（個人查詢，未嘗試登入）。
- 新發現：招生網公開下載檔即 115 CAC 模板格式全校榜單（系組標頭+名額類別+正/備取人數），非個人查詢：`https://recruit.knu.edu.tw/app/index.php?Action=downloadfile&file=...`（完整 URL 見 CSV source_url）。主機自本 VM 直連逾時，經搜尋索引快取文字擷取標頭；姓名／應試號碼未存檔。
- 覆蓋 16/19 系組、32 列 OK；備取未列者 waitlist=null（招生名額 6 列含 110082、原住民外加 16 列全數未列備取）。
- 110082 休閒與運動管理招生名額標頭人數缺漏（條目計數 7，僅供參考未採用）：primary=null、parse_status=`PARTIAL_HEADER_MISSING`，不以條目數冒充公告人數。
- 青年儲蓄帳戶組 110022/110142/110162 未列於榜單：各 1 列 BLOCKED。

### 151 國立聯合大學 — BLOCKED，無公開彙總替代
- 證據：registry 學系頁載考生自行至報名系統查詢成績單；招生平台申請入學頁 `https://enroll.nuu.edu.tw/p/412-1065-7907.php` 現為 116 學年度日程，無 115 榜單／正備取統計連結；多次搜尋（校名+115+申請入學+錄取/正取/備取/統計、系組代碼）僅見面試梯次公告與報名系統（exam.nuu.edu.tw），未查得公開正備取榜單或公告統計。
- 未嘗試個人查詢、未輸入任何個資。23 系組各 1 列 BLOCKED（source_url=招生平台申請入學頁）。

## 任務2：PARTIAL 校補齊

### 020 輔仁大學 — 71/72
- 公開 pattern：`https://travellerlink.fju.edu.tw/Admission/data/Apply/115/cac-<hash>/pass_020_<dept_code>.htm`，以母體 72 系組逐一抓取，71 頁成功、130 列、條目計數與標頭人數不一致段數=0；正取合計 2,355、備取合計（null 不計）3,357、waitlist null 19 列。robots 無限制。
- 020142 公共衛生學系（青年儲蓄帳戶組）頁面 404：BLOCKED。
- **舊列處理建議**：既有 3 列 PARTIAL_SINGLE_DEPT（dept_code 空、影像傳播）數字與新列 020072 完全一致，入庫時應刪除舊空代碼列避免重複。

### 035 臺北市立大學 — 26/30
- 官方索引「申請入學-榜單公告連結」`https://admission.utaipei.edu.tw/p/426-1033-24.php?Lang=zh-tw` 內 21 PDF 全解析：48 列 / 26 系組；扣除已入庫 035152 招生名額 18/16，本批新增 47 列。含 035242 音樂學系子分組加總（招生 44/219、16 子分組）。
- 該站下載常截斷，以續傳重試至完整（公開檔、robots 空白，非繞登入）。
- 青年組 035112/035142/035232/035302 索引未列、搜尋無榜單：各 1 列 BLOCKED。

### 040 元智大學 — 30/30
- 全校榜單 PDF（56 頁、Print to PDF 無文字層）：`https://www.yzu.edu.tw/admissions/files/PersonalApplication/115/115申請入學第二階段錄取名單0528.pdf`（URL 編碼見 CSV）。robots 僅擋後台路徑。
- 方法：200dpi 渲染 + tesseract.js（chi_tra+eng）OCR，僅擷取系組／名額類別／正取／備取標頭行，姓名／應試號碼不落盤（僅條目計數）。
- 驗證：錨點 040012 護理 招生 31/26、原住民正取 2 與已入庫完全一致（該系 2 列不重複新增）；全校 52 段中 50 段條目計數與標頭人數一致。040092 招生正取標頭 29（條目計數 28）、040112 招生備取標頭 9（條目計數 8）：保留標頭數字、標 `PARTIAL_OCR_ENTRY_MISMATCH`（疑單一應試號碼 OCR 漏讀）。
- 9 段第二類別標頭 200dpi 漏讀，300dpi 重跑逐段確認皆為原住民外加名額，未以推測填入。本批新增 50 列（招生 29、原住民 20、離島金門 1），parse_status=`OK_OCR`（2 列 mismatch 除外）。

### 108 慈濟大學 — 23/23
- 官方 PDF（31 頁，多數掃描圖；前輪僅翔飛 A/B 文字頁可解析）：`https://admissions.tcu.edu.tw/wp-content/uploads/2026/05/115學年度大學「申請入學」招生考試錄取榜單.pdf`（URL 編碼見 CSV；直連附件跳首頁，經公告頁 `https://admissions.tcu.edu.tw/?p=26333` 連結取得）。
- 同 040 OCR 方法：21 系組 38 列（招生 21、原住民 17），條目計數全數與標頭一致，parse_status=`OK_OCR`。8 段第二類別標頭漏讀經 300dpi 重跑確認皆原住民外加名額。
- 108202 翔飛A（招生 2/2）、108212 翔飛B（招生 1/2）與既有入庫列（quota_category=`一般生`）數字一致，不重複新增；類別命名差異（模板「招生名額」vs 既有「一般生」）請 parent 入庫時統一。既有 108 空 dept_code BLOCKED 列建議刪除。

### 099 國立臺北大學 — BLOCKED（robots）
- 官方公告 `https://new.ntpu.edu.tw/news/6a168815a3956c33cd27d98f` 載全校總數：招生名額 766（含外加）、正取 755、備取 982（非系組別，不入 CSV，僅記錄於此）。
- 公告內 20 分系 PDF 全在 `cms-carrier.ntpu.edu.tw`，其 robots.txt 明示 `User-agent: * / Allow: /$ / Disallow: /`；依不繞 robots 未抓取。缺漏 40 系組各 1 列 BLOCKED（source_url=公告頁）。
- **flag**：既有入庫 099072/099082 兩系即來自該 host（前輪抓取），是否保留請 parent 決定。

### 小缺漏
- 038192 音樂學系(A組)：pattern 頁存在但無名額類別標頭，僅「主修樂器：鋼琴 正取1 備取1」；記 1 列 quota_category 留空、1/1、parse_status=`PARTIAL_NO_CATEGORY`，不推測類別。補後 23/23。
- 018092 生態人文（青年儲蓄）：pattern 頁 404，BLOCKED。
- 028042 新媒體藝術（青年儲蓄）：官方索引 `https://admissionex.tnua.edu.tw/tnua/cac/list/` 僅列 3 系，BLOCKED。
- 063042 材質創作（青年儲蓄）：官方 PDF 僅 3 系，搜尋無青年組榜單，BLOCKED。

### 複查無新增
- 017 文化 54/54、019 大同 11/11：系組覆蓋與母體完全一致，PARTIAL 僅為枚舉完整性未證實，本批確認齊全，不新增列。
- 153 金門青年組 4 系：公告頁僅單一附件，複查仍無其他附件，維持既有 4 列 BLOCKED，不新增。

## 驗證
- 與既有 aggregate 主鍵（school_code, dept_code, quota_category）重複=0（020072 舊空代碼列除外，見上建議）；本批內重複=0。
- actual_examinee_count / applicant_count 全空；非 BLOCKED 列 waitlist null 共 74 列。
- 原始榜單檔僅存 /tmp，解析後刪除。
