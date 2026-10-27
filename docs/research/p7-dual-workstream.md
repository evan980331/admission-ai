# P7 雙工作線整合開發狀態

## 已完成
- DB 驗收命令：`npm run db:validate`（唯讀，輸出 PASS/FAIL/BLOCKED/NOT_APPLICABLE）。
- Neon 連線、migration 001–008、業務表列數、孤兒檢查、特殊值與歷史結果 BLOCKED 均已驗證。
- `npm test` / typecheck / lint 通過。

## 後端/規則引擎
- 尚未建立完整 API 與規則引擎；下一階段應沿用既有 src/server 與 src/data/sieve 模組擴充。
- 第一版落點分析維持「規則型資格判定」，不虛構機率。

## 資料管線
- OCR 候選 1,603 列仍為待驗證，未匯入正式招生資料表。
- 歷史結果僅 1 筆，正式機率模型仍 BLOCKED。

## 剩餘阻塞
- API/規則引擎實作與測試。
- 100+ 獨立標準答案。
- Dry-run 匯入與 staging 隔離。
- 正式環境效能量測（BLOCKED）。
