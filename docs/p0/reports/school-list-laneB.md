# Lane B HTML 榜單彙總報告 (115 學年度)

查證日期: 2027-01-01。範圍: registry 中 format=html 且 aggregable 共 29 校。解析器: `scripts/school-list/parse_html.py`; 彙總: `reports/school-list-laneB.csv`。

## 規則執行

- 只存彙總 (校碼/校名/系組代碼/系組名稱/名額類別/正取人數/備取人數/來源 URL/查證日期); 姓名/應試號碼解析當下丟棄, 未存檔/未寫入本報告/未印出, 僅以條目計數做交叉驗證。
- 實際甄試人數/報名人數榜單未載, CSV 中 `actual_exam_count`/`applicant_count` 一律留空 (null), 未推估。
- 未使用 com.tw。原始頁面僅經管道進記憶體處理, 未落盤 (無原始檔需刪)。
- 名額類別保留來源原文 (招生名額/原住民外加名額/離島外加名額…;004 成大為一般生/原住民外加/離島外加), 未做類別對照合併。
- 備取人數留空表示該段頁面未列備取 (null), 不補 0; 明示「備取:無/0名」才記 0。

## 結果總覽: OK 11 校 / PARTIAL 5 校 / BLOCKED 13 校; 彙總列 1129 列

| 校碼 | 學校 | 狀態 | 系所頁 | 彙總列 | 正取合計 | 備取合計 | 驗證/原因 |
|---|---|---|---:|---:|---:|---:|---|
| 004 | 國立成功大學 | OK | 65 | 105 | 1288 | 2076 | 頁面無明示人數, 以名次括號條目計數 (僅計數); 名次異常段數=0 (同分並列重複/跳號屬正常); 從缺系組正取記0、類別/備取留空 |
| 006 | 國立政治大學 | OK | 45 | 80 | 892 | 1092 | 索引頁 https://aca.nccu.edu.tw/exam/115/ApplicationList/SKjsoahauoek@LKdjSF@kjsit/passqual_006.htm; 條目計數不一致段數=0 |
| 009 | 東海大學 | OK | 45 | 82 | 1787 | 2443 | 索引頁 https://np.thu.edu.tw/admission_thu/IhqGheAqayN5b3V3YWiBzZG93YX/passqual_009.htm; 條目計數不一致段數=0 |
| 015 | 逢甲大學 | OK | 53 | 93 | 2555 | 4570 | 條目計數不一致段數=0; 索引公告總數 正取2504/備取4527 vs 招生名額彙總 正取2504/備取4527; 原住民外加公告 正取51/備取43 vs 彙總 正取51/備取43 |
| 017 | 中國文化大學 | PARTIAL_ENUMERATED | 54 | 106 | 1458 | 1558 | 條目計數不一致段數=0; 未找到 passqual 索引頁, 以 pattern 枚舉序號01-80;完整性未經索引證實 (序號>80 或非標準代碼可能遺漏) |
| 018 | 靜宜大學 | PARTIAL_ENUMERATED | 36 | 61 | 1469 | 2053 | 條目計數不一致段數=0; 未找到 passqual 索引頁, 以 pattern 枚舉序號01-80;完整性未經索引證實 (序號>80 或非標準代碼可能遺漏) |
| 019 | 大同大學 | PARTIAL_ENUMERATED | 11 | 20 | 469 | 613 | 條目計數不一致段數=0; 未找到 passqual 索引頁, 以 pattern 枚舉序號01-80;完整性未經索引證實 (序號>80 或非標準代碼可能遺漏) |
| 020 | 輔仁大學 | PARTIAL_SINGLE_DEPT | 1 | 3 | 28 | 42 | 條目計數不一致段數=0; 登記 URL 僅單一系所榜單頁, 頁面未載系組代碼,全校索引未查得; 不推測代碼 |
| 021 | 國立臺灣海洋大學 | OK | 30 | 73 | 757 | 967 | 索引頁 https://admission.ntou.edu.tw/webfile/021_toZbzEncat5JlkCFVFBH/passqual_021.htm; 條目計數不一致段數=0 |
| 026 | 中山醫學大學 | OK | 26 | 54 | 723 | 1076 | 索引頁 https://recruit.csmu.edu.tw/var/file/19/1019/img/2495/passqual_026.htm; 條目計數不一致段數=0 |
| 030 | 長庚大學 | BLOCKED | 0 | 0 | 0 | 0 | 公告頁各系榜單為 PDF 附件 (ServerFile 連結 30 個,抽查 Content-Type=application/pdf), 非 HTML, 屬 PDF lane |
| 031 | 國立臺中教育大學 | BLOCKED | 0 | 0 | 0 | 0 | 登記 URL 抓取失敗 (HTTP 連線失敗/空回應, 重試 3 次) |
| 033 | 國立臺南大學 | BLOCKED | 0 | 0 | 0 | 0 | 公告/索引頁未含可解析之 HTML 榜單連結或名額類別欄位 (連結 60 個, pass_ 連結 0 個) |
| 038 | 國立臺東大學 | PARTIAL_ENUMERATED | 22 | 56 | 585 | 595 | 條目計數不一致段數=0; 未找到 passqual 索引頁, 以 pattern 枚舉序號01-80;完整性未經索引證實 (序號>80 或非標準代碼可能遺漏) |
| 039 | 國立體育大學 | BLOCKED | 0 | 0 | 0 | 0 | 榜單為 PDF 附件 (PDF 連結 2 個), 非 HTML, 屬 PDF lane |
| 042 | 大葉大學 | OK | 41 | 67 | 353 | 437 | 條目計數不一致段數=0 |
| 044 | 華梵大學 | BLOCKED | 0 | 0 | 0 | 0 | 榜單為 PDF 附件 (PDF 連結 8 個), 非 HTML, 屬 PDF lane |
| 045 | 義守大學 | BLOCKED | 0 | 0 | 0 | 0 | 榜單連結至 SharePoint, 非公開 HTML 頁面 |
| 046 | 銘傳大學 | OK | 54 | 102 | 2264 | 2624 | 索引頁 https://web2.mcu.edu.tw/wp-content/uploads/2026/05/passqual_046.htm; 條目計數不一致段數=0 |
| 047 | 世新大學 | BLOCKED | 0 | 0 | 0 | 0 | 榜單連結至 Google Drive (連結 3 個), 非公開 HTML 頁面 |
| 050 | 實踐大學 | BLOCKED | 0 | 0 | 0 | 0 | 榜單連結至 Google Drive (連結 3 個), 非公開 HTML 頁面 |
| 051 | 長榮大學 | BLOCKED | 0 | 0 | 0 | 0 | 榜單為 PDF 附件 (PDF 連結 7 個), 非 HTML, 屬 PDF lane |
| 058 | 國立暨南國際大學 | BLOCKED | 0 | 0 | 0 | 0 | 榜單為 PDF 附件 (PDF 連結 4 個), 非 HTML, 屬 PDF lane |
| 059 | 南華大學 | BLOCKED | 0 | 0 | 0 | 0 | 登記 URL 抓取失敗 (HTTP 連線失敗/空回應, 重試 3 次) |
| 100 | 國立嘉義大學 | OK | 47 | 99 | 920 | 1171 | 索引頁 https://www.ncyu.edu.tw/newsite/enroll/100_ncyu/passqual_100.htm; 條目計數不一致段數=0 |
| 101 | 國立高雄大學 | OK | 26 | 56 | 538 | 639 | 索引頁 https://admissions.nuk.edu.tw/var/file/6/1006/img/200/passqual_101.htm; 條目計數不一致段數=0 |
| 109 | 臺北醫學大學 | BLOCKED | 0 | 0 | 0 | 0 | 榜單為 PDF 附件 (PDF 連結 17 個), 非 HTML, 屬 PDF lane |
| 113 | 中信金融管理學院 | BLOCKED | 0 | 0 | 0 | 0 | 登記 URL 抓取失敗 (HTTP 連線失敗/空回應, 重試 3 次) |
| 134 | 亞洲大學 | OK | 38 | 72 | 1525 | 2165 | 公告頁單系連結推得索引頁 https://rd.asia.edu.tw/var/file/2/1002/img/32/passqual_134.htm; 條目計數不一致段數=0 |

## 各校來源 (登記 URL)

- 004 國立成功大學 [OK]: https://adms-acad.ncku.edu.tw/var/file/44/1044/img/3878/327771598.htm
- 006 國立政治大學 [OK]: https://aca.nccu.edu.tw/exam/115/ApplicationList/SKjsoahauoek@LKdjSF@kjsit/pass_006_006152.htm
- 009 東海大學 [OK]: https://np.thu.edu.tw/admission_thu/IhqGheAqayN5b3V3YWiBzZG93YX/pass_009_009052.htm
- 015 逢甲大學 [OK]: https://webadmi.fcu.edu.tw/115/college/apply/2182/passqual_015.htm
- 017 中國文化大學 [PARTIAL_ENUMERATED]: https://ap2.pccu.edu.tw/enroll/apply/utucZ6177d99IEvdsviqrT6L9V3g5Dk8wS5Twd6BHAEv/pass_017_017092.htm
- 018 靜宜大學 [PARTIAL_ENUMERATED]: https://adms.pu.edu.tw/var/file/123/1123/img/1161/pass_018_018292.htm
- 019 大同大學 [PARTIAL_ENUMERATED]: https://reg.ttu.edu.tw/var/file/68/1068/img/pass_019_019052.htm
- 020 輔仁大學 [PARTIAL_SINGLE_DEPT]: https://www.commarts.fju.edu.tw/news/id/902
- 021 國立臺灣海洋大學 [OK]: https://admission.ntou.edu.tw/webfile/021_toZbzEncat5JlkCFVFBH/pass_021_021292.htm
- 026 中山醫學大學 [OK]: https://recruit.csmu.edu.tw/var/file/19/1019/img/2495/pass_026_026022.htm
- 030 長庚大學 [BLOCKED]: https://www.cgu.edu.tw/recruit/Subject/Detail/78201?nodeId=231
- 031 國立臺中教育大學 [BLOCKED]: http://as.ntcu.edu.tw/data/1/263
- 033 國立臺南大學 [BLOCKED]: https://material.nutn.edu.tw/index.php?temp=news&lang=cht
- 038 國立臺東大學 [PARTIAL_ENUMERATED]: https://enrl.nttu.edu.tw/var/file/40/1040/img/2234/pass_038_038232.htm
- 039 國立體育大學 [BLOCKED]: https://aca.ntsu.edu.tw/p/406-1004-64501,r250.php?Lang=zh-tw
- 042 大葉大學 [OK]: http://enroll.dyu.edu.tw/proc/exam12/115/result/passqual_042.htm
- 044 華梵大學 [BLOCKED]: https://pa.hfu.edu.tw/Front/News/News.aspx?id=9kvKyFQwyY8=&page=2&Sn=777
- 045 義守大學 [BLOCKED]: https://www.isu.edu.tw/admissions/news/115%E5%AD%B8%E5%B9%B4%E5%BA%A6%E5%A4%A7%E5%AD%B8%E7%94%B3%E8%AB%8B%E5%85%A5%E5%AD%B8%E7%AC%AC%E4%BA%8C%E9%9A%8E%E6%AE%B5%E7%94%84%E8%A9%A6%E6%A6%9C%E5%96%AE%E5%85%AC%E5%91%8A-YMMFeSIV5oIY
- 046 銘傳大學 [OK]: https://web2.mcu.edu.tw/wp-content/uploads/2026/05/pass_046_046452.htm
- 047 世新大學 [BLOCKED]: https://www.shu.edu.tw/News.aspx?from=01&sID=32643
- 050 實踐大學 [BLOCKED]: https://finance.usc.edu.tw/p/406-1097-36216,r22.php?Lang=zh-tw
- 051 長榮大學 [BLOCKED]: https://dweb.cjcu.edu.tw/admission/article/2712
- 058 國立暨南國際大學 [BLOCKED]: https://admission.ncnu.edu.tw/p/406-1055-34817,r567.php?Lang=zh-tw
- 059 南華大學 [BLOCKED]: https://marchexam.nhu.edu.tw/passqual_059/pass_059_059192.htm
- 100 國立嘉義大學 [OK]: https://www.ncyu.edu.tw/newsite/enroll/100_ncyu/pass_100_100142.htm
- 101 國立高雄大學 [OK]: https://admissions.nuk.edu.tw/var/file/6/1006/img/200/pass_101_101192.htm
- 109 臺北醫學大學 [BLOCKED]: https://www.tmu.edu.tw/Front/Template/News.aspx?id=zTq4pS6u2k8=&Sn=4118
- 113 中信金融管理學院 [BLOCKED]: https://admissions.ctbc.edu.tw/p/406-1027-45667,r16.php?Lang=zh-tw
- 134 亞洲大學 [OK]: https://ot.asia.edu.tw/zh_tw/news/-%E6%8B%9B%E7%94%9F%E5%85%AC%E5%91%8A-%E4%BA%9E%E6%B4%B2%E5%A4%A7%E5%AD%B8%E8%81%B7%E8%83%BD%E6%B2%BB%E7%99%82%E5%AD%B8%E7%B3%BB115%E5%AD%B4%E5%BA%A6%E5%80%8B%E4%BA%BA%E7%94%B3%E8%AB%8B%E7%AC%AC%E4%BA%8C%E9%9A%8E%E6%AE%B5%E9%8C%84%E5%8F%96%E6%A6%9C%E5%96%AE-24658303

## 方法與限制

- 甄選會模板系所頁 (`pass_<校碼>_<系組代碼>.htm`): 解析名額類別與明示正/備取人數, 並以名單條目計數交叉驗證 (不一致段數見上表)。
- 系所分頁展開: 優先索引頁 `passqual_<校碼>.htm` 連結清單; 無索引者以 pattern 枚舉系組代碼序號 01-80, 每頁驗證頁首代碼與檔名一致才採用,標 PARTIAL_ENUMERATED, 完整性未證實。
- 004 成大: 全校單頁無明示人數, 以名次括號條目計數。
- BLOCKED 校多為榜單本體是 PDF/Drive/SharePoint 附件 (屬其他 lane)或登記頁抓取失敗; 未猜任何數字。
- PARTIAL_SINGLE_DEPT (020) 僅單系且頁面無系組代碼, 列中 dept_code 留空, 不可直接 join 系組主表。
