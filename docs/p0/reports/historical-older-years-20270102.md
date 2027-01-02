# 往更舊年份補歷史資料（官方優先）整合報告 2027-01-02

原則：官方優先；com.tw 僅抽樣交叉驗證（research_only），不整表抓取複製入庫；官方查無標 null/BLOCKED，不以 com 填正式值。未寫 DB（dry-run 待核准）。

## Lane A 甄選會歷年篩選標準（111–114）
- 111–114 全部有官方歷年篩選標準，甄選會「歷年資料」專區，路徑型態 `cac.edu.tw/cacportal/apply_his_report/{年}/{年}_sieve_standard/collegeList.htm`；同型態另見 107–110。靜態 HTML 逐校表，無官方 CSV/XLS/API。
- 欄位與既有 `sieve_standard_ocr`（9,622 列）一一對應；官方表是缺失的同年系名來源。`*` 超篩級分依決議不公布，存 boolean+null 永不補值。
- 對帳設計：逐年逐校列數分解 → 分層抽樣約 640 列 → 差異分 A 記法/B OCR 錯/C 官方版差/D 結構差。詳 `historical-laneA-cac-sieve-20270102.md`。
- BLOCKED：文字抓取直連失敗（≠下線），即時可達性需 live browser 驗證；整表解析待 robots 查證+授權洽詢。

## Lane B 各校 114 榜單（PARTIALLY_COMPLETE / BLOCKED_APPROVAL）
- 64 校盤點確認官方 114 榜單 URL 31 校；臺北大 robots Disallow 未抓；嘉義 robots Disallow 未抓。
- 已彙總 215 列（臺師大 89、陽明交大 75、元智 49、中教大 2 PARTIAL），只存彙總、無個資，CSV：`school-list-aggregate-114-partial.csv`，waitlist null 34。
- 解析未完成：東華/慈濟掃描需 OCR、暨南無系組代碼、北醫抓取失敗。
- 後續批次（HTML 分系校、公告附件校、111–113 抽查）因 approval 逾時未執行，需使用者核准續跑（低併發、robots 檢查、只存彙總）。

## Lane C 大考中心級分統計（111–115）
- 入口 ceec.edu.tw 學測統計資料，111–115 各年 17 XLS 齊全；已下載落點相關四表×5 年=20 檔至 `data/ceec/`（21 原得總分對照、22 各科級分累計、23 組合累計 50 組/年、26 五標），manifest 含 SHA/URL。
- 解析驗證 115 實測加總吻合；組合母數非申請者母數，不可當申請人數；26 表 90 學年度殘留列 parser 須截斷。
- BLOCKED：無開放授權，內部研究+註明出處先行，整表公開散布須書面洽詢，原始 XLS 不進公開 repo。116 統計尚不存在。
- DB 設計草案在 laneC 報告（ceec_* 五表），未執行。

## DB dry-run（待核准，未執行）
1. `school_list_aggregate` 增量載入 114 部分 215 列（同 115 格式+academic_year=114，waitlist 省略=null，provenance=official_school_list）；載入前備份分支、交易斷言列數。
2. CEEC 五表建表+載入（480/11,500/150/480 列級），fail-closed 驗證（加總=母數、累計單調、殘留列丟棄）。
3. 篩選標準官方表整表解析與 OCR 對帳：待 live browser 可達性確認+robots/授權後再議。

## 待決策
- 核准 Lane B 後續彙總批次續跑？
- 核准 114 部分 215 列 + CEEC 統計 dry-run 載入？
- 甄選會/大考中心書面洽詢授權（公開散布前提）？
