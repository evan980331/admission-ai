# P0-B 115 年官方招生資料完整性稽核報告（research_only，可重現）

- 稽核時間：2026-10-16；方法：唯讀（`BEGIN READ ONLY … ROLLBACK`＋本地檔讀取）。
- 重現腳本：`scripts/p0b-audit-115.ts`（`npx tsx scripts/p0b-audit-115.ts`，需 `DATABASE_URL`；只 SELECT＋讀檔，輸出 JSON 到 stdout，不寫庫）。
- 限制： Serie 明細 htm 全量解析未做（processed 僅 4 pilot）；111–114 非本報告範圍；
  五標真值未取得；本報告不宣稱機率能力。

## A. 數量與關聯（115 年，application 管道）

- 招生列 2206＝唯一系所 2206＝64 校；重複鍵 0；孤兒關聯 0；系名空值 0。
- 本地原始檔：htm 2206＋meta 2206（1:1）。
- 子表覆盖系所數：subject 2200／sequences 2206／stage2 2206／special 2206。
  6 系無 subject 規則（多為純術科／APCS 系，待逐系確認，非錯誤推定）。

## B. 欄位完整性（NULL／空字串分開計）

- `quota`：2206 非空，0 NULL。
- subject `requirement`：4158 有值／1807 NULL／0 空字串（NULL＝該科無檢定，合法）。
- subject `multiplier`：3377 有值／2588 NULL／0 空字串。
- `screening_sequences`：over_quota 4150＋tie_break 7646，`subjects` 欄**全空**、
  內容全在 `description` 文字；序列機讀結構缺失（模型不可用序列）。
- `second_stage_items`：4178 列，`weight` 全非空，`requirement` 僅 337 非空。
- specials（2206 系各一列）：gender 6／listening 27／indigenous 1450／
  offshore 182／offshore_restriction 182／vision 155 有值，餘 NULL（「無」正規化結果），0 空字串。
- header：`source_url` 2206 非空；`first_stage_weight` 2200；`second_stage_weight` 0。
- **映射遺失**：`expectedInterviewCount`（預計甄試人數）有解析、無 DB 欄位，
  未入庫（`toDbRecords` 無此欄）。

## C. 來源追溯（抽查 001082＋全量來源分布）

- 抽查 `115_001082.htm` → DB：戲劇學系／名額 17／性別 男8女9／
  國文前標×5、數學B均標×10、社會均標×15、英文前標×3／
  超額「國英數B社總和」／同分參酌三順位／二階審查 20%＋口試 80分 30%——全一致。
- 來源分布：acquire-runner 2187（`parser_version` NULL）、scan-department 1、
  local-import 2、reconcile-115-v1 16（有 parser 版本）；**官方四列 `retrieved_at` 全 NULL**。
- 缺口：2187 列缺 parser 版本；全部官方來源缺擷取時間；htm→DB 全量逐列比對未做
  （僅 pilot 4 系＋本抽查）；PDF／115 sieves 非本報告範圍。

## D. 五標資料（獨立章節）

- 所需來源：大考中心各年度學測五標（官方公告），目前**未取得**。
- 現況位置：`score_statistics` 30 列（111–115×gsat×6 科），值與 TEST 種子一致，
  且該表**無來源欄**，庫內不可分；`score_distributions` 0 列。
- 核驗方式（未執行）：取得官方公告→凍結 PDF＋SHA→帶 source 寫入（需 schema 草案）→
  回歸測試鎖定 legacy 列恆不可信。本報告不把現值當正式五標。

## P0-A.1 信任守衛稽核結論（同日）

- 生產呼叫鏈唯一：route→service→evaluateBatch（trust 實算傳入）；
  直接 engine 呼叫者僅測試。`evaluateBatch` 預設信任為機制測試保留，
  已文件化；未來直接呼叫者省略 trust 即默認可信——列為**接受的殘餘風險**
  （大規模型別重構延後，先以文件＋測試鎖定）。
- Trust 為呼叫方聲明，唯一權威構造點是 route；`source_type` 僅作隔離分類，
  從不用作驗證證據（五標信任獨立判定）。回應三路徑（verdict／suitability／
  probability＋warnings）皆不把 undecidable 渲染成通過／失敗／機率。
- 缺省 trust：service 無 provider 即 fail-closed（測試鎖定）；route 必提供。

## 下一階段資料取得優先順序

1. **真實五標**（官方公告凍結＋schema 草案執行審核）：解鎖可信 B1。
2. **第一階段歷年結果**（官方放榜計數：報考／通過／最低門檻）：解鎖門檻比較＋B2 群體估計。
3. **第二階段及最終錄取結果**（二階分數／正備取）：解鎖 B3；此三類分立取數，
   不得因取到五標就宣稱結果數據具備。
