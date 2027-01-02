# 115 個人申請榜單彙整報告（2027-01-01）

依據 school-list-url-registry-20261231.csv 50 aggregable 校，三線平行解析。只存彙總，姓名/應試號碼解析當下丟棄，未存檔/入庫/寫報告；actual_examinee/applicant 全 null；未用 com.tw；未寫 DB。

## 結果
- Lane A cac_template_pdf 13校：成功11（全校6、部分5）、BLOCKED2（007 HTTP400、065 TLS空回應），361列
- Lane B html 29校：OK11、PARTIAL5、BLOCKED13（多為PDF附件/Drive/SharePoint/連線失敗），1,129列
- Lane C own_pdf+unknown 8校：OK5、PARTIAL2、BLOCKED1（005東吳403），403列
- 合併：1,893列、35校有資料、系組代碼1,007個
- 對帳：115 DB校系2,206，榜單覆蓋系組1,007（45.6%）；名額抽查015逢甲公告總數完全吻合（正取2,504/備取4,527、原住民51/43），022標頭總和一致
- waitlist null 575列（榜單未列備取，未補0，入庫前需定省略語意）；primary null 6列（BLOCKED）

## 產出
- 解析器 scripts/school-list/parse_cac_template.py、parse_html.py、parse_own_pdf.py
- 彙總 reports/school-list-aggregate-115.csv/.json（provenance=official_school_list）
- DB dry-run sql/school-list-aggregate-dryrun.sql（新表school_list_aggregate，BEGIN...ROLLBACK，未執行，等核准）

## 待辦
- BLOCKED校重試/改PDF lane（B線13校多屬PDF附件）、部分覆蓋校補索引URL、005東吳live browser、108慈濟掃描圖OCR
- 14校（personal2+notfound12）人工複查
- waitlist null語意決策後才入庫
- git同步：核准逾時慣例，檔案留overlay待推
