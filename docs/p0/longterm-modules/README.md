# Admission AI 長程計劃線 C：模組層（階段 4–10）

產物位置：`admission-ai-p0-work/longterm/modules/`（未改 DB、未 push、未改 repo）。
純 TypeScript 邏輯、零依賴；與 repo 既有 eligibility engine / suitability
heuristic / prediction placeholder 銜接但不重造、不互相轉換。

## 紅線（全模組）

- 落點 / 機率 / 適合 / 推薦不混用；各模組輸出以 `kind` 標明身分，
  非機率模組的 `probability` 結構上為 `null`。
- null = 缺漏/未知，永不補 0；資料不足回 `null + 原因`。
- 未回測不稱準確率；無標籤結果不產機率數字（階段 9 gate）。
- 無 auth 寫入端點不公開部署（階段 10）。

## 模組

| 階段 | 目錄 | 內容 | 狀態 |
|---|---|---|---|
| 4 演算法就緒 | `04-algorithm-ready/` | 資料契約+驗證（sieve 解析、歷史標準、eligibility 輸入）、`trend-queries.sql` 唯讀草案（未執行） | 完成（SQL 待 coordinator 審核後才可跑） |
| 5 落點（非機率） | `05-placement/` | 個人級分 vs 歷年篩選標準逐年比對、binding margin、描述性分帶 | 完成 |
| 6 適合程度 | `06-suitability/` | 同義詞/標籤/簡介匹配（標明匹配類型）、coverage、排除旗標；`EVALUATION.md` 評估方法 | 完成（效度未驗證，警告常駐） |
| 7 學習歷程證據 | `07-evidence/` | 素材對應審查項目、缺口/重複/缺日期旗標，不評分 | 完成 |
| 8 申請文章分析 | `08-essay/` | 結構檢查（段落/重複/佔位/空泛宣稱），不代寫不評分 | 完成 |
| 9 機率前置 | `09-probability-prep/` | 回測框架（AUC/ECE/F1/coverage/時間與系所切分/洩漏檢查/readiness gate）；`DATA-REQUIREMENTS.md` 盤點 | 完成（gate 對現有資料正確回 not-ready） |
| 10 App/API | `10-app-api/` | `route-guard.ts` 路由分類+fail-closed 守衛、`AUTH-DESIGN.md`、`DEPLOY-CHECKLIST.md` | 設計完成；auth 實作未做（屬 repo 變更，待授權） |

共用：`shared/subjects.ts`（科目詞彙與 repo engine 一致、級分/校系碼驗證）。

## 執行測試

```bash
cd admission-ai-p0-work/longterm/modules
node --test tests/*.test.ts   # Node >= 22，零依賴（type stripping）
# 或 npm test
```

測試為 describe/it 風格，移入 repo 後可直接以 vitest 執行（import 改 vitest）。
合成 fixture 僅證明機制，不是真實回測/效度證據。

## 整合建議（coordinator）

1. 階段 4 契約作為 DB→演算法的唯一邊界；`trend-queries.sql` 審核後以
   唯讀方式驗證 wide view 與 null 比例，再接 placement。
2. placement/suitability/evidence/essay 可先以純函數接 fit-check 回應的
   獨立區塊，維持分開呈現；機率區塊維持 null 直到 gate 通過。
3. route-guard 分類表接上 repo route handler 前，部署維持本機/受信網路。
