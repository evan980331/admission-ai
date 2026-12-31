# deep2 殘留處理報告（2026-12-31）

範圍：review parser/UI 去重、detail 71 網路再搜官方補採、bridge
insufficient 9 搜 MOE ODS、quota 3 官方重採。規則：官方優先、第三方僅
交叉、fail-closed 不硬抓 CAC、DB 本輪**零寫入**（無新官方值可入庫，
不產空 SQL）。起點狀態實測：116 READY 2,158／PARTIAL 82、review
44,301（coded 44,228＋uncoded 73）、116 quota 總和 50,606。

## 1. review parser/UI 去重：完成（overlay，未 commit）

產物 `longterm/deep2-review-dedup/`（組裝序 repo → app-integration →
repairA → residual-lane1 → 本 overlay），10 檔：

- 新增 `src/domain/admission/reviewItems.ts`：A-Q 官方名（115 簡章乙表）、
  `parseReviewItems` 與 deep-lane2 SQL 同文法（其他組貪婪到行尾、R/S/T
  巢狀括號不截斷）、`groupReviewRequirements` 大項分組、
  `isReviewDataSecondStageItem` exact「審查資料」。
- `fromDetail.ts`：review 由單列 blob 改展開 1 列/A-T 項目（position
  依原文序、sourceText 全文複製每列、required/min/max/description/
  restriction 維持 null）；無代碼文字維持單列 uncoded blob（73 列語意），
  未來匯入不再回歸 blob 形狀。
- `validation.ts`：移除「structured review codes present」warn，改
  error（代碼超出 A-T、同 DA 重複代碼）＋warn（coded 缺 categoryName）。
  `types.ts` 註解 A-S→A-T。
- `db-adapters.ts`（evidence）：SELECT 加 category_code；coded 列存在時
  second_stage「審查資料」去重——DB 實測 **4,298 DA** 同時有 coded 列與
  second_stage「審查資料」（該名共 4,371 列），原串接使 evidence coverage
  分母重複計一整組。佔比改以 `groupWeightText` 攜帶（顯示用，per-item
  `weightText` 維持 null、不逐項加總）；coded 列 `requirementText` 不再
  用每列重複的全文 source_text（否則每項命中所有關鍵字），改
  description（現全 null）＋name 匹配；uncoded blob 不抑制 second_stage
  （其文為面試評分等，非審查項目表）。
- 詳情頁 `admissions/[id]/page.tsx`：原未渲染 reviewRequirements；新增
  分組區塊（修課紀錄/課程學習成果/多元表現/學習歷程自述/其他/未編碼原文），
  整體佔比只標一次並註明不重複計項，分則原文收合於 details。
- 測試：新增 review-dedup 9 tests；同步 db-adapters、admission-domain
  斷言（001012 review blob→10 coded 列 A,B,C,F,J,K,N,O,P,Q）。
  組裝副本驗證：vitest 5 檔 **66 PASS**、tsc 本 overlay 檔案 0 error；
  parseReviewItems 對 DB 抽樣 30 DA 與 SQL 展開 codes 全符（mismatch 0）。

殘留（未做）：73 uncoded 列歸屬裁決、116 說明段（description/required
約束）補採、notices review_items 雙真源——皆需桌面 CAC 通道或裁決，
同 deep-lane2 §6。

## 2. detail 71 再搜官方補採：新增 0 列

71 列分布（DB 實測，23 校）：文大 19、暨南 15、靜宜 7（已有校級日期）、
成大 4、嘉大 3、義守 3、中興 2、中教 2、清華 2、其餘 14 校各 1。
本輪再搜：文大/暨南/靜宜 116 申請入學校系分則 PDF、CAC 分則頁快取、
逐碼搜尋（017682 等）——結果與 deep-lane5 一致：各校僅公開特殊選才/
碩博/外生簡章，申請入學分則一律指向 CAC；CAC detail 直連（004672
實測）network error，fail-closed 未硬抓、未繞 robots。第三方
（1111/University TW 等）僅交叉、零列入庫。**71 列維持
detail_not_captured，桌面 CDP 逐頁補採為唯一路徑**（逐列清單見
deep-lane5 §5，扣已補 7 列）。

## 3. bridge insufficient 9 搜 MOE ODS：定案 0 列

- MOE 高教司電子布告欄確認「116學年度一般大學院系所及學位學程增設及
  調整核定一覽表 .ods」（115-11-20）存在，附件為二進位 ODS，本環境
  文字擷取失敗（與前兩線一致），未以其他途徑硬抓。
- 改搜各校官方核定公告（文化/南華/靜宜/義守/開南/中信）：均未找到
  明載前身關係（增設/更名/整併/停招類別）的校方頁；靜宜學訊僅證
  人文跨域與應用存在、開南僅見舊國際榮譽學程課程表、中信 UDB 仍列
  企業管理學系（115 口徑）。不硬配。
- **9 列維持 insufficient_evidence**（017262/017272、018042、045132、
  059292、059462/059472、110032、113032），跨年比較禁用。桌面下載
  ODS 後可一次定案（查 7 校申請類別）。

## 4. quota 3 官方重採：確認 0 列、維持 PARTIAL

011352（清華工學院學士班，quota 23）、013012（陽明交大電機甲
電資國際組，7）、015012（逢甲機械智慧機械組，64）：DB 現值與官方
索引＋總量閉合（50,606）一致、英聽 null；但 detail 指紋污染簇
（國/英/數A/自然全頂標、倍率 1.5/1.5/3/3、二階數學/物理筆試）
真值仍未知。本輪搜三校官方 116 申請分則：陽明交大招生網僅流程/
日程、逢甲僅系所新聞、清大無分則頁；第三方影片稱電機甲名額 7
（交叉一致，未入庫）。CAC 分則頁本環境不可達。**三列維持
detail_suspect_manual_local／PARTIAL，不洗白**；桌面以官方分則頁
重採 detail（檢定/倍率/二階/審查）後才解除。

## 5. 量化總表

| 項 | 起點 | 本輪 | 殘留 |
|---|---|---|---|
| review 去重 | parser blob＋warn、adapter 重複計 4,298 DA、UI 未渲染 | overlay 10 檔完成、66 tests PASS、抽樣 30 DA mismatch 0 | 待組裝 commit；73 uncoded 歸屬、116 說明段 |
| detail 71 | 71 detail_not_captured | 官方再搜新增補採 **0** | 71 桌面 CDP（文大19/暨南15/靜宜7/成大4/其餘26） |
| bridge insufficient | 9 | ODS 不可擷取、各校公告無明載，定案 **0** | 9 待桌面 ODS |
| quota 3 | PARTIAL 3 | 官方重採確認 **0**（quota 值維持 23/7/64） | 3 待桌面 CAC 重採 |
| DB 寫入 | — | **0**（無新官方值，不產空 SQL） | 116 READY 2,158／PARTIAL 82 不變 |

方法揭露：review 去重為 program_rule（regex 與 SQL 同文法，抽樣驗證）；
網路搜尋為 AI 讀官方/搜尋原文判斷，無第三方值入庫。
