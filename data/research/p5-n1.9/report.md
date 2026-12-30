# P5-N1.9 報告：覆蓋盤點、缺漏、審計閘、7000 服務（研究用）

服務：http://localhost:7000/review（`node node_modules/next/dist/bin/next dev -p 7000`；
終止：關閉該 process；3000／3101 未動）。7000 經 API＋頁面回應驗證；
真人點擊未做（無自動化工具，見 manual-browser-checklist.md 待使用者勾選）。

## 覆蓋統計（分母定義見 coverage.json，可重算）

- 報表：確認存在 3（manifest）、有圖 3、有 OCR 3、review 列出 3；
  **目標總數未知**（無 collegeList，政策 blocked）——不報整體百分比。
- 校系：001 manifest 45 碼／錨定 40（GT 11 中 6 錨定；頂部 5 列未覆蓋）；
  002 候選 69 列 51 碼／錨定 6 碼 11 列；008 42/42。
- 欄位：OCR 格 2236（非空 1855）；cell 級可信座標 **0**（僅 7 列 strip 區）；
  審查狀態 corrected 1＋confirmed 1（皆 agent curl 驗證提交，非人工）。

## 缺漏（gaps.md）

001 頂部 5 列＋34 碼無真值；002 主表體 45 碼＋碎裂不用；008 尾脱落待引擎修。
離線可解：002312 系（源本無）、檢視用切圖；其餘需外部（重跑／人工／站方許可）。

## R01／R02（r01r02-matrix.md）

實作與測試齊；**缺口：review UI 未顯示審計旗**（提案記錄，未實作）；
零不確定標示輸入通道（政策處理）；其餘（原始保護、狀態分離、六態、跨年）皆有測。

## 取得政策（重申）

robots Disallow:/ 下 live 全擋；dry-run 規劃＋runs.jsonl 紀錄；重編碼圖永不標原始已驗證；
目標清單不猜。合規人工確認流程見既有 acquisition runner（本次未動）。

## 驗證

p5n19-verify 10/10；全套待跑（下節）；正式 DB 零動；未 commit。
