# Lane A 113 榜單彙總報告 (校碼 001-056) + 清華 011 的 114 補齊

查證日期: 2027-01-02。範圍: registry aggregable 且校碼 001-056 共 35 校 (113 學年度) + 011 清華 114 學年度。彙總: `reports/school-list-113-laneA.csv`; 解析器: `scripts/school-list/parse_113_laneA.py` (沿用 parse_html.py / parse_cac_template.py)。未寫 DB (協調者統一入庫)。

## 規則執行

- 只存彙總 (年度/校碼/系組代碼/系組名稱/名額類別/正取人數/備取人數/來源 URL/查證日期); 姓名/應試號碼解析當下丟棄, 未存檔、未印出、未寫入本報告, 僅以條目計數交叉驗證。搜尋摘要曾曝光此類內容, 一律未轉載。
- waitlist 省略 = null (CSV 空值) 不補 0; 來源明示 0/無才記 0。實際甄試/報名人數一律 null, 未推估。未使用 com.tw。
- 每頁/每檔驗證表頭含目標學年度 (113; 清華 114) 與申請入學才採用;系組代碼前綴須等於校碼; 檔名代碼與頁首不一致者不採用。
- robots: 逐 host 查證。目標路徑無 Disallow (aca.nccu 僅 /administrator/ 等系統路徑; ap2.pccu 僅 /postSystem/down.ashx; admissionex.tnua Disallow 為空; recruit.csmu/enrl.nttu/exam.ndhu/ts.ndhu/adms.site.nthu 無 Disallow 行; webadmi.fcu/admission.ntou/np.thu/exam.nycu/api-gateway.fju/www.hfu/pa.hfu/aca.ntua/c.nknu/enroll.dyu robots 404 無 Disallow 證據)。adm21.cmu.edu.tw 與 web2.mcu.edu.tw 為 Crawl-delay: 10 (web2 另 Disallow /wp-admin/, 目標不在內), 兩校循序抓取並間隔 10 秒。
- 名額類別保留來源字面, 未做正規化合併 (013 為一般生/原住民外加/離島外加-縣市; 其餘多為招生名額/原住民外加名額/離島外加名額(縣市))。
- 原始頁面僅經管道進記憶體; PDF 下載至 temp 解析後立即刪除。

## 結果總覽: OK 7 校 / PARTIAL 3 校 / BLOCKED 26 校 (含 011-114); 彙總列 596 列

| 校碼 | 學校 | 年度 | 狀態 | 系組數 | 列數 | 正取合計 | 備取合計* | waitlist null 列 | 驗證/原因 |
|---|---|---:|---|---:|---:|---:|---:|---:|---|
| 001 | 國立臺灣大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 113 簡易版榜單檔名變體皆 404, 搜尋未查得 113 申請榜單 (114 亦 BLOCKED) |
| 002 | 國立臺灣師範大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | art.ntnu.edu.tw 連線失敗 (000, 2024/05 與 2024/06 兩式皆然); pr.ntnu archive pattern 404; 搜尋未查得其他官方連結 |
| 004 | 國立成功大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 搜尋未查得 113 二階榜單 (114 為 img 隨機檔名全校 PDF, 115 為 img/3878 單頁, 皆無 113 對應可推) |
| 005 | 東吳大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 搜尋未查得 113 申請榜單公告; 登記站 114 曾回 403 WAF, 不繞 |
| 006 | 國立政治大學 | 113 | OK | 46 | 86 | 942 | 883 | 15 | 索引 45 系連結; 條目計數不一致段數=0; 另含索引外分系 PDF 1 檔 (政星甲組) |
| 007 | 高雄醫學大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 公告頁 (enr.kmu qurq001) 內容非伺服器渲染/需登入系統, 搜尋僅見統一分發結果, 未查得二階榜單附件 |
| 009 | 東海大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 搜尋索引確認 113 分系頁曾存在 (pass_009_009312.htm), 本次抓取全數 404, 頁面已下架, 不以搜尋摘要補數字 |
| 012 | 中國醫藥大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | PDF 抓取/解析失敗: https://adm21.cmu.edu.tw/sites/default/113/012012.pdf (表頭無文字層且 OCR 表頭擷取不完整 (BLOCKED_OCR 慣例)); https://adm21.cmu.edu.tw/sites/default/113/012022.pdf (表頭無文字層且 OCR 表頭擷取不完整 (BLOCKED_OCR 慣例)); https://adm21.cmu.edu.tw/sites/default/113/012032.pdf (表頭無文字層且 OCR 表頭擷取不完整 (BLOCKED_OCR 慣例)) |
| 013 | 國立陽明交通大學 | 113 | OK | 55 | 69 | 1046 | 1737 | 3 | 自有格式全校 PDF; 條目計數不一致段數=0; 未列備取列者備取留 null |
| 015 | 逢甲大學 | 113 | OK | 49 | 89 | 2554 | 3241 | 21 | 索引 49 系連結; 條目計數不一致段數=0; 索引公告總數 正取2506/備取3203 vs 招生名額彙總 正取2506/備取3203 |
| 017 | 中國文化大學 | 113 | OK | 57 | 114 | 1773 | 1154 | 45 | 索引 57 系連結; 條目計數不一致段數=0 |
| 018 | 靜宜大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 搜尋未查得 113 pass_018 目錄 (115 為 img/1161 隨機目錄, 無法推 113) |
| 019 | 大同大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 115 目錄 reg.ttu.edu.tw/var/file/68/1068/img/ 已覆寫為 115 榜單, 搜尋未查得 113 封存 |
| 020 | 輔仁大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | PDF 抓取/解析失敗: https://api-gateway.fju.edu.tw/Admission/data/Bulletins/c170d665-d26d-4067-b18e-07b66fe53b3a.pdf (表頭無文字層且 OCR 表頭擷取不完整 (BLOCKED_OCR 慣例)) |
| 021 | 國立臺灣海洋大學 | 113 | OK | 26 | 71 | 734 | 761 | 43 | 索引 26 系連結; 條目計數不一致段數=0 |
| 022 | 國立高雄師範大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | PDF 抓取/解析失敗: https://c.nknu.edu.tw/aca/UploadFile/userfiles/4/files/招生目錄/04學士班/02個人申請/113申請入學錄取名單.pdf (表頭無文字層且 OCR 表頭擷取不完整 (BLOCKED_OCR 慣例)) |
| 026 | 中山醫學大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 搜尋索引確認 113 分系頁曾存在 (pass_026_026192.htm), 本次抓取全數 404, 頁面已下架, 不以搜尋摘要補數字 |
| 027 | 國立中山大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 搜尋僅見確定入學名單/西灣南星分發結果, 未查得二階正備取榜單 (114 亦 BLOCKED) |
| 028 | 國立臺北藝術大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | PDF 抓取/解析失敗: https://admissionex.tnua.edu.tw/wp-content/uploads/2024/05/113_cac_newmedia_list.pdf.pdf (表頭無文字層且 OCR 表頭擷取不完整 (BLOCKED_OCR 慣例)); https://admissionex.tnua.edu.tw/wp-content/uploads/2024/05/113_cac_newmedia_list.pdf (404); https://admissionex.tnua.edu.tw/wp-content/uploads/2024/05/113_cac_mit_list.pdf.pdf (表頭無文字層且 OCR 表頭擷取不完整 (BLOCKED_OCR 慣例)) |
| 030 | 長庚大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 113 主榜單公告 Detail id 未查得 (114=67428, 115=78201; 113 雲嘉花東/深耕名單非主榜單, 不採用) |
| 031 | 國立臺中教育大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 搜尋未查得 113 榜單 (114/115 為 storage/media 隨機檔名) |
| 033 | 國立臺南大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 搜尋未查得 113 申請榜單公告 |
| 034 | 國立東華大學 | 113 | PARTIAL | 3 | 5 | 33 | 38 | 2 | 成功 2/2 檔; 子組加總列 0; ; 僅查得音樂學系甲/乙組與臺灣文化學系分系 PDF; 一般學系全校榜單 PDF 未查得 (114/115 為 attach 隨機檔名), 不猜 |
| 035 | 臺北市立大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 搜尋未查得 113 榜單 (114/115 為 img/1887 隨機檔名 PDF) |
| 038 | 國立臺東大學 | 113 | PARTIAL_ENUMERATED | 23 | 54 | 569 | 503 | 23 | 條目計數不一致段數=0; 無 passqual 索引頁, 以 pattern 枚舉序號 01-80;完整性未經索引證實 |
| 039 | 國立體育大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 搜尋未查得 113 申請榜單公告 (114/115 為 downloadfile token 附件) |
| 040 | 元智大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | PersonalApplication/113/ 檔名變體 (榜單/錄取名單 × 0528/0530/無日期) 皆 404; 系所公告稱至報名系統查個人成績單, 疑僅個人查詢 |
| 042 | 大葉大學 | 113 | OK | 48 | 86 | 563 | 223 | 60 | 索引 48 系連結; 條目計數不一致段數=0 |
| 044 | 華梵大學 | 113 | OK | 10 | 15 | 61 | 4 | 13 | 成功 11/26 檔; 子組加總列 0; 檔名代碼與頁首系組代碼一致才採用 (解析器驗證前綴); 公告 (pa.hfu Sn=666) 列 10 系組全數解析; 以系組代碼檔名探測序號 01-13 (含 (1) 變體), 成功檔見 CSV; 完整性以公告清單核對 |
| 045 | 義守大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 搜尋未查得 113 申請榜單公告 (115 公告為 isu news slug, 113 對應未查得) |
| 046 | 銘傳大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 搜尋索引確認 113 分系頁曾存在 (uploads/2024/06/pass_046_046342.htm), 本次枚舉序號 01-80 全數 404, 頁面已下架, 不以搜尋摘要補數字 |
| 047 | 世新大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 搜尋未查得 113 榜單 (114/115 為 Google Drive 連結, 113 連結未查得) |
| 050 | 實踐大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 搜尋未查得 113 榜單 (114/115 為 Google Drive 連結, 113 連結未查得) |
| 051 | 長榮大學 | 113 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 113 榜單公告頁 (dweb spotlight/6945) 現無附件連結, 搜尋未查得 ShepherdFiles 榜單 PDF |
| 056 | 國立臺灣藝術大學 | 113 | PARTIAL | 2 | 7 | 85 | 134 | 3 | 成功 2/15 檔; 子組加總列 1; 索引公告列 15 系 PDF; 1%e5%9c%96%e6%96%87.pdf OCR表頭解析 (conf~63, 明示合計0 vs token計數0); 10%e5%8f%a4%e8%b9%9f.pdf OCR表頭解析 (conf~69, 明示合計0 vs token計數0); 11%e8%a6%96%e5%82%b3.pdf OCR表頭解析 (conf~66, 明示合計0 vs token計數0); 12%e5%b7%a5%e8%97%9d.pdf OCR表頭解析 (conf~60, 明示合計0 vs token計數0); 公告總數 正取299/備取308 vs 彙總合計 正取85/備取134 (含外加名額; 備取未列段以 null 計入差額); 13 檔失敗: 1%e5%9c%96%e6%96%87.pdf(表頭無文字層且 OCR 表頭擷取不完整 (BLOCKED_OCR 慣例)); 10%e5%8f%a4%e8%b9%9f.pdf(表頭無文字層且 OCR 表頭擷取不完整 (BLOCKED_OCR 慣例)); 11%e8%a6%96%e5%82%b3.pdf(表頭無文字層且 OCR 表頭擷取不完整 (BLOCKED_OCR 慣例)); 12%e5%b7%a5%e8%97%9d.pdf(表頭無文字層且 OCR 表頭擷取不完整 (BLOCKED_OCR 慣例)); 13%e5%a4%9a%e5%aa%92.pdf(表頭無文字層且 OCR 表頭擷取不完整 (BLOCKED_OCR 慣例)) |
| 011 | 國立清華大學 | 114 | BLOCKED | 0 | 0 | 0 | 0 | 0 | 114 補齊: 搜尋未查得 adms.site.nthu.edu.tw 114 申請入學榜單 downloadfile/公告連結 (僅見考生須知載 114-05-29 公告; 115 為 downloadfile 兩檔已彙總)。Lane C 確認其存在, 本次未能定位 URL, 不猜 |

*備取合計僅加總明示備取列; waitlist null 列未計入, 不代表 0。

## 對帳抽查

- 索引公告總數對帳: 見上表各校驗證欄 (015/042 等索引頁公告總數 vs 招生名額彙總; 056 公告正取 299/備取 308 vs 彙總合計)。
- 明示人數 vs 名單條目計數: HTML 系所頁逐段交叉驗證, 不一致段數見上表 (僅計數, 內容即丟棄)。
- 主鍵 (academic_year, school_code, dept_code, quota_category) 寫出前去重並檢核無重複; dept_code 前綴 = 校碼逐列檢核。

## 各校來源 (入口)

- 006 國立政治大學 [OK]: https://aca.nccu.edu.tw/exam/113/ApplicationList/QW@tkwN8tG6fdZF+qWCt7qkytQGm/passqual_006.htm
- 009 東海大學 [BLOCKED]: https://np.thu.edu.tw/admission_thu/113/
- 012 中國醫藥大學 [BLOCKED]: https://adm21.cmu.edu.tw/sites/default/113/012012.pdf
- 012 中國醫藥大學 [BLOCKED]: https://adm21.cmu.edu.tw/sites/default/113/012022.pdf
- 012 中國醫藥大學 [BLOCKED]: https://adm21.cmu.edu.tw/sites/default/113/012032.pdf
- 013 國立陽明交通大學 [OK]: https://exam.nycu.edu.tw/std/113/申請入學/國立陽明交通大學113大學申請入學招生錄取名單.pdf
- 015 逢甲大學 [OK]: https://webadmi.fcu.edu.tw/113/college/apply/2186-1/passqual_015.htm
- 017 中國文化大學 [OK]: https://ap2.pccu.edu.tw/enroll/Apply/rp6sMPHk/passqual_017.htm
- 020 輔仁大學 [BLOCKED]: https://api-gateway.fju.edu.tw/Admission/data/Bulletins/c170d665-d26d-4067-b18e-07b66fe53b3a.pdf
- 021 國立臺灣海洋大學 [OK]: https://admission.ntou.edu.tw/webfile/113_021_slkoi3temglktolvsrteg/passqual_021.htm
- 022 國立高雄師範大學 [BLOCKED]: https://c.nknu.edu.tw/aca/UploadFile/userfiles/4/files/招生目錄/04學士班/02個人申請/113申請入學錄取名單.pdf
- 026 中山醫學大學 [BLOCKED]: https://recruit.csmu.edu.tw/var/file/19/1019/img/2273/
- 028 國立臺北藝術大學 [BLOCKED]: https://admissionex.tnua.edu.tw/wp-content/uploads/2024/05/113_cac_newmedia_list.pdf.pdf
- 028 國立臺北藝術大學 [BLOCKED]: https://admissionex.tnua.edu.tw/wp-content/uploads/2024/05/113_cac_newmedia_list.pdf
- 028 國立臺北藝術大學 [BLOCKED]: https://admissionex.tnua.edu.tw/wp-content/uploads/2024/05/113_cac_mit_list.pdf.pdf
- 034 國立東華大學 [PARTIAL]: https://exam.ndhu.edu.tw/var/file/104/1104/attach/74/pta_129255_4526891_54855.pdf
- 034 國立東華大學 [PARTIAL]: https://ts.ndhu.edu.tw/var/file/58/1058/attach/65/pta_129654_4844892_32148.pdf
- 038 國立臺東大學 [PARTIAL_ENUMERATED]: https://enrl.nttu.edu.tw/var/file/40/1040/img/2119/pass_038_<系組代碼>.htm
- 042 大葉大學 [OK]: http://enroll.dyu.edu.tw/proc/exam12/113/result/passqual_042.htm
- 044 華梵大學 [PARTIAL]: https://www.hfu.edu.tw/File/Userfiles/0000000001/files/044012.pdf
- 044 華梵大學 [PARTIAL]: https://www.hfu.edu.tw/File/Userfiles/0000000001/files/044012(1).pdf
- 044 華梵大學 [PARTIAL]: https://www.hfu.edu.tw/File/Userfiles/0000000001/files/044022.pdf
- 044 華梵大學 [PARTIAL]: …
- 046 銘傳大學 [BLOCKED]: https://web2.mcu.edu.tw/wp-content/uploads/2024/06/
- 056 國立臺灣藝術大學 [PARTIAL]: https://aca.ntua.edu.tw/article.aspx?ca=102&id=1999

## 方法與限制

- 索引校 (006/015/017/021/042): passqual 索引連結為權威系組清單。
- 枚舉校 (009/026/038/046 htm; 012 PDF): 無索引, pattern 枚舉序號,標 PARTIAL_ENUMERATED, 完整性未證實 (序號範圍外或非標準代碼可能遺漏)。
- PARTIAL 校 (034/038/056; 028 為 BLOCKED_OCR): 僅查得部分系組官方榜單, 原因見上表,未以其他年度或第三方資料補齊。
- BLOCKED 校: 搜尋與 pattern 探測未查得 113 官方榜單 URL 或來源需登入/WAF/已覆寫, 未猜任何數字; 後續可用 live browser 或公告列表追蹤再試 (尤其 002 art 主機連線、011-114 公告連結、030 公告 id)。
