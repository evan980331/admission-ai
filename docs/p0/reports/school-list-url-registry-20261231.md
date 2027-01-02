# 64 校個人申請榜單 URL 登錄盤點（115 學年度）

日期：2026-12-31。唯讀盤點，未寫 DB，未記錄任何姓名/應試號碼。校碼清單以 Neon DB `schools` 64 校為準（010 不存在）。三線平行分校查證（Lane A 22 校 / B 21 校 / C 21 校），每校至少一次搜尋，多數 aggregable URL 經 browser.open 複核。

## 覆蓋率統計

| status_115 | 校數 | 比例 |
|---|---|---|
| aggregable（公開榜單可彙整） | 50 | 78.1% |
| personal_query_only（僅個人查詢） | 2 | 3.1% |
| not_found（查無） | 12 | 18.8% |
| removed（已下架） | 0 | 0.0% |

格式分布：html 29、cac_template_pdf 13、own_pdf 5、query_system 2、unknown 15（公告頁附件未擷取或查無）。
114 榜單仍存：yes 5 校（039、040、056、058、130），其餘 59 校 unknown（本輪未逐校查 114，未由 115 存在推論）。

## 未可彙整 14 校

- 003 國立中興大學：not_found。多次搜尋未查得115申請入學二階榜單URL；招生資訊網recruit.nchu.edu.tw頁面抓取失敗，未證實為僅個人查詢
- 008 中原大學：not_found。多次搜尋未查得115申請入學二階榜單URL；問鼎中原榜單查詢系統存在但未證實115申請入學僅個人查詢
- 011 國立清華大學：not_found。考生須知載明115-05-29於招生策略中心網站公告錄取名單，惟首頁開啟未擷取到公告連結、搜尋未查得榜單URL；下架與否未證實
- 014 淡江大學：not_found。系所通知載明2026-05-28於校網公告正備取名單，惟招生策略中心公告列表與搜尋均未查得115申請入學榜單URL
- 016 國立中央大學：not_found。多次搜尋未查得115申請入學二階榜單URL
- 023 國立彰化師範大學：not_found。未查得官方115申請入學榜單URL；社群圖片顯示甄選會模板式系所榜單曾存在但非官方URL，不予登記
- 032 國立臺北教育大學：not_found。一般搜尋及site:ntue.edu.tw/exam.ntue.edu.tw均未找到115申請入學二階公開榜單；無個人查詢或下架明確證據
- 036 國立屏東大學：not_found。一般搜尋及site:nptu.edu.tw/admission.nptu.edu.tw僅見面試報到表，未找到115申請入學二階公開榜單
- 041 國立中正大學：not_found。一般搜尋及site:ccu.edu.tw/exams.ccu.edu.tw未找到115申請入學二階公開榜單；甄試須知載榜示115.5.28但無可達榜單URL
- 079 真理大學：not_found。多次搜尋僅查得統一分發結果公告與面試公告，未查得二階公開榜單
- 110 開南大學：personal_query_only。未查得公開二階榜單；招生頁說明至招生系統榜單查詢確認
- 112 康寧大學：not_found。多次搜尋僅查得分發入學等其他管道，未查得二階公開榜單
- 150 國立宜蘭大學：not_found。多次搜尋未查得二階公開榜單
- 151 國立聯合大學：personal_query_only。未查得公開二階榜單；學系頁載考生自行至報名系統查詢成績單

## 登錄表

完整登錄見 `school-list-url-registry-20261231.csv`（64 列），分線原始檔 `school-list-registry-lane{A,B,C}.csv`。

| 校碼 | 校名 | status | format | URL |
|---|---|---|---|---|
| 001 | 國立臺灣大學 | aggregable | own_pdf | https://www.aca.ntu.edu.tw/WebUPD/aca/A02/%E7%94%B3%E8%AB%8B%E5%85%A5%E5%AD%B8115%E7%B0%A1%E6%98%93%E7%89%88%E6%A6%9C%E5%96%AE.pdf |
| 002 | 國立臺灣師範大學 | aggregable | cac_template_pdf | https://www.art.ntnu.edu.tw/wp-content/uploads/2026/06/115學年度國立臺灣師範大學申請入學錄取名單.pdf |
| 003 | 國立中興大學 | not_found | unknown |  |
| 004 | 國立成功大學 | aggregable | html | https://adms-acad.ncku.edu.tw/var/file/44/1044/img/3878/327771598.htm |
| 005 | 東吳大學 | aggregable | unknown | https://entrance.exam.scu.edu.tw/zh-hant/node/3246 |
| 006 | 國立政治大學 | aggregable | html | https://aca.nccu.edu.tw/exam/115/ApplicationList/SKjsoahauoek@LKdjSF@kjsit/pass_006_006152.htm |
| 007 | 高雄醫學大學 | aggregable | cac_template_pdf | https://enr.kmu.edu.tw/yamgetdocbef.php?bno=baa,259&at=baa259_30.pdf |
| 008 | 中原大學 | not_found | unknown |  |
| 009 | 東海大學 | aggregable | html | https://np.thu.edu.tw/admission_thu/IhqGheAqayN5b3V3YWiBzZG93YX/pass_009_009052.htm |
| 011 | 國立清華大學 | not_found | unknown |  |
| 012 | 中國醫藥大學 | aggregable | cac_template_pdf | https://adm21.cmu.edu.tw/sites/default/files/115%E6%A6%9C%E5%96%AE%E7%B6%B2%E8%B7%AF%E5%85%AC%E5%91%8A%E7%89%88.pdf |
| 013 | 國立陽明交通大學 | aggregable | own_pdf | https://exam.nycu.edu.tw/stdapply/115/nycu%200529.pdf |
| 014 | 淡江大學 | not_found | unknown |  |
| 015 | 逢甲大學 | aggregable | html | https://webadmi.fcu.edu.tw/115/college/apply/2182/passqual_015.htm |
| 016 | 國立中央大學 | not_found | unknown |  |
| 017 | 中國文化大學 | aggregable | html | https://ap2.pccu.edu.tw/enroll/apply/utucZ6177d99IEvdsviqrT6L9V3g5Dk8wS5Twd6BHAEv/pass_017_017092.htm |
| 018 | 靜宜大學 | aggregable | html | https://adms.pu.edu.tw/var/file/123/1123/img/1161/pass_018_018292.htm |
| 019 | 大同大學 | aggregable | html | https://reg.ttu.edu.tw/var/file/68/1068/img/pass_019_019052.htm |
| 020 | 輔仁大學 | aggregable | html | https://www.commarts.fju.edu.tw/news/id/902 |
| 021 | 國立臺灣海洋大學 | aggregable | html | https://admission.ntou.edu.tw/webfile/021_toZbzEncat5JlkCFVFBH/pass_021_021292.htm |
| 022 | 國立高雄師範大學 | aggregable | cac_template_pdf | https://c.nknu.edu.tw/aca/UploadFile/News/20265288108/%E9%99%84%E4%BB%B61.115%E7%94%B3%E8%AB%8B%E5%85%A5%E5%AD%B8%E6%A6%9C%E5%96%AE.pdf |
| 023 | 國立彰化師範大學 | not_found | unknown |  |
| 026 | 中山醫學大學 | aggregable | html | https://recruit.csmu.edu.tw/var/file/19/1019/img/2495/pass_026_026022.htm |
| 027 | 國立中山大學 | aggregable | own_pdf | https://oaa.nsysu.edu.tw/static/file/3/1003/attach/39/pta_243762_9886848_33391.pdf |
| 028 | 國立臺北藝術大學 | aggregable | cac_template_pdf | https://admissionex.tnua.edu.tw/wp-content/uploads/2026/05/115_cac_newmedia_list.pdf |
| 030 | 長庚大學 | aggregable | html | https://www.cgu.edu.tw/recruit/Subject/Detail/78201?nodeId=231 |
| 031 | 國立臺中教育大學 | aggregable | html | http://as.ntcu.edu.tw/data/1/263 |
| 032 | 國立臺北教育大學 | not_found | unknown |  |
| 033 | 國立臺南大學 | aggregable | html | https://material.nutn.edu.tw/index.php?temp=news&lang=cht |
| 034 | 國立東華大學 | aggregable | cac_template_pdf | https://exam.ndhu.edu.tw/var/file/104/1104/attach/24/pta_153768_5610366_77920.pdf |
| 035 | 臺北市立大學 | aggregable | cac_template_pdf | https://admission.utaipei.edu.tw/var/file/33/1033/img/1887/443087874.pdf |
| 036 | 國立屏東大學 | not_found | unknown |  |
| 038 | 國立臺東大學 | aggregable | html | https://enrl.nttu.edu.tw/var/file/40/1040/img/2234/pass_038_038232.htm |
| 039 | 國立體育大學 | aggregable | html | https://aca.ntsu.edu.tw/p/406-1004-64501,r250.php?Lang=zh-tw |
| 040 | 元智大學 | aggregable | cac_template_pdf | https://nursing.yzu.edu.tw/images/2026/05/4781.pdf |
| 041 | 國立中正大學 | not_found | unknown |  |
| 042 | 大葉大學 | aggregable | html | http://enroll.dyu.edu.tw/proc/exam12/115/result/passqual_042.htm |
| 044 | 華梵大學 | aggregable | html | https://pa.hfu.edu.tw/Front/News/News.aspx?id=9kvKyFQwyY8=&page=2&Sn=777 |
| 045 | 義守大學 | aggregable | html | https://www.isu.edu.tw/admissions/news/115%E5%AD%B8%E5%B9%B4%E5%BA%A6%E5%A4%A7%E5%AD%B8%E7%94%B3%E8%AB%8B%E5%85%A5%E5%AD%B8%E7%AC%AC%E4%BA%8C%E9%9A%8E%E6%AE%B5%E7%94%84%E8%A9%A6%E6%A6%9C%E5%96%AE%E5%85%AC%E5%91%8A-YMMFeSIV5oIY |
| 046 | 銘傳大學 | aggregable | html | https://web2.mcu.edu.tw/wp-content/uploads/2026/05/pass_046_046452.htm |
| 047 | 世新大學 | aggregable | html | https://www.shu.edu.tw/News.aspx?from=01&sID=32643 |
| 050 | 實踐大學 | aggregable | html | https://finance.usc.edu.tw/p/406-1097-36216,r22.php?Lang=zh-tw |
| 051 | 長榮大學 | aggregable | html | https://dweb.cjcu.edu.tw/admission/article/2712 |
| 056 | 國立臺灣藝術大學 | aggregable | cac_template_pdf | https://aca.ntua.edu.tw/article.aspx?ca=102&id=2351 |
| 058 | 國立暨南國際大學 | aggregable | html | https://admission.ncnu.edu.tw/p/406-1055-34817,r567.php?Lang=zh-tw |
| 059 | 南華大學 | aggregable | html | https://marchexam.nhu.edu.tw/passqual_059/pass_059_059192.htm |
| 060 | 國立臺灣體育運動大學 | aggregable | cac_template_pdf | https://admission.ntus.edu.tw/upload/enrol/attachment/e7a7c343b721d14f74358f9a571d9c33.pdf |
| 063 | 國立臺南藝術大學 | aggregable | cac_template_pdf | https://acad.tnnua.edu.tw/var/file/3/1003/img/811536944.pdf |
| 065 | 玄奘大學 | aggregable | cac_template_pdf | https://www.hcu.edu.tw/upload/userfiles/7C38F4ED57614E278365DBC8FA404F1A/files/115-065022.pdf |
| 079 | 真理大學 | not_found | unknown |  |
| 099 | 國立臺北大學 | aggregable | cac_template_pdf | https://cms-carrier.ntpu.edu.tw/uploads/_753bea94cf.pdf |
| 100 | 國立嘉義大學 | aggregable | html | https://www.ncyu.edu.tw/newsite/enroll/100_ncyu/pass_100_100142.htm |
| 101 | 國立高雄大學 | aggregable | html | https://admissions.nuk.edu.tw/var/file/6/1006/img/200/pass_101_101192.htm |
| 108 | 慈濟大學 | aggregable | own_pdf | https://admissions.tcu.edu.tw/wp-content/uploads/2026/05/115%E5%AD%B8%E5%B9%B4%E5%BA%A6%E5%A4%A7%E5%AD%B8%E3%80%8C%E7%94%B3%E8%8B%9B%E5%85%A5%E5%AD%B8%E3%80%8D%E6%8B%9B%E7%94%9F%E8%80%83%E8%A9%A6%E9%8C%84%E5%8F%96%E6%A6%9C%E5%96%AE.pdf |
| 109 | 臺北醫學大學 | aggregable | html | https://www.tmu.edu.tw/Front/Template/News.aspx?id=zTq4pS6u2k8=&Sn=4118 |
| 110 | 開南大學 | personal_query_only | query_system | https://recruit.knu.edu.tw/p/406-1003-56061,r14.php?Lang=zh-tw |
| 112 | 康寧大學 | not_found | unknown |  |
| 113 | 中信金融管理學院 | aggregable | html | https://admissions.ctbc.edu.tw/p/406-1027-45667,r16.php?Lang=zh-tw |
| 130 | 佛光大學 | aggregable | unknown | https://fguas.fgu.edu.tw/zh_tw/bachelor/Admission/ |
| 134 | 亞洲大學 | aggregable | html | https://ot.asia.edu.tw/zh_tw/news/-%E6%8B%9B%E7%94%9F%E5%85%AC%E5%91%8A-%E4%BA%9E%E6%B4%B2%E5%A4%A7%E5%AD%B8%E8%81%B7%E8%83%BD%E6%B2%BB%E7%99%82%E5%AD%B8%E7%B3%BB115%E5%AD%B4%E5%BA%A6%E5%80%8B%E4%BA%BA%E7%94%B3%E8%AB%8B%E7%AC%AC%E4%BA%8C%E9%9A%8E%E6%AE%B5%E9%8C%84%E5%8F%96%E6%A6%9C%E5%96%AE-24658303 |
| 150 | 國立宜蘭大學 | not_found | unknown |  |
| 151 | 國立聯合大學 | personal_query_only | query_system | https://deeweb.nuu.edu.tw/p/412-1043-4247.php?Lang=zh-tw |
| 152 | 馬偕醫學大學 | aggregable | unknown | https://admissions.mmu.edu.tw/newsList.asp?hidPage1=1&hidNewsCatID=18 |
| 153 | 國立金門大學 | aggregable | own_pdf | https://teach.nqu.edu.tw/p/404-1001-29434.php?Lang=zh-tw |

## Caveat（誠實標示）

- 系所分頁型學校登錄的是單一系所範例 URL（notes 載明 pattern），非全校單一檔案；彙整時需依 pattern 展開各系。
- 公告頁型學校（多校）榜單附件/外部連結未擷取本文，fields 留空，未以推論填補；format=unknown 者需彙整階段逐校確認附件格式。
- 005 東吳全校榜單公告存在經招生消息列表確認，但直接 URL 未擷取，登錄更正公告頁。012 中國醫、017 文化抓取失敗，欄位依搜尋摘要。
- 12 校 not_found 經多次查詢（含 site: 限定）仍查無公開二階榜單；011 清華、014 淡江有曾公告跡象但無現存 URL，未逕標 removed。not_found 不等於不存在，可能為個人查詢系統、校內入口或搜尋未索引，需人工/桌面複查。
- 實際甄試人數/報名人數不在榜單上（僅正備取人數與名額類別），維持 null 或標推估。

## 建議下一步

1. 以 50 校 aggregable 為彙整範圍，依 format 分三種解析器（甄選會模板 PDF / 自有 PDF / HTML 系所頁 pattern），只存彙總欄位。
2. 14 校未可彙整逐校人工複查招生組網站（尤其 003、011、016、041 等國立大學，推測有個人查詢系統）。
3. 114 逐校補查存在性，決定歷史彙整範圍。
