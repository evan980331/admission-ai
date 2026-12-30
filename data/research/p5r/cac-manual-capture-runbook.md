# CAC 歷史報表手動擷取操作流程（research_only，可重複執行）

> 限制：操作者以自有 Chrome 正常開頁（一般瀏覽），再對**已載入分頁**
> 做 CDP canvas-readback。專案腳本 `--live` 維持 fail-closed（exit 3）；
> 任何腳本化自動抓取在取得網站授權前一律禁止（robots `Disallow:/`）。
> 本流程不繞過任何存取限制、不建立爬蟲。

## 前置

1. 目標限定已列入 `data/research/p5r/cac-retrieval-status.json`
   `scope111_115` 的 (year, school)；其他校先做來源盤點，不得發明 URL。
2. 確認 `scripts/acquire-sieve-report.ts --report SSS --dry-run`
   顯示 `fetch-missing`（已有 sha 者跳過，避免重複）。

## 操作步驟（單一校系，每次一頁）

1. 操作者以自有 Chrome 開啟**一個**分頁，輸入報表頁 URL
   `https://www.cac.edu.tw/cacportal/apply_his_report/{YYY}/{YYY}_sieve_standard/report/{SSS}.htm`，
   等待圖片完整載入（單一分頁、單次正常載入；一次只做一校）。
2. 在本機對該分頁執行既有 CDP canvas-readback（唯讀取已載入圖素，
   零新增 HTTP 請求），存為
   `data/raw/official/{YYY}/apply-sieve/report/{YYY}_{SSS}.png`。
3. 同目錄寫入 `{YYY}_{SSS}.png.meta.json`：
   `sourceUrl`（pict 直連）、`sourcePageUrl`、`capturedAt`、
   `academicYear`、`schoolCode`、sha256、`acquisitionMethod:
   browser-cdp-canvas-readback`、`origin_verified: false`。
4. 以 `scripts/build-sieve-manifest.ts`（既有）產生／更新
   `{YYY}_{SSS}.manifest.json`（含 byte_size、width／height、sha256）。
5. SHA-256 重算比對 meta＋manifest 一致後，才標記
   `image_content_verified`；任一不一致即停，保留現場。
6. 更新 `cac-retrieval-status.json` 五態與
   `gap-inventory-111-115.json`（重跑 `scripts/p5r-gap-inventory.ts`）；
   解析進度另行記錄，不得因圖已取得就宣稱已解析或已驗證。

## 失敗處理（ 遇任一即停，不重試硬闖）

| 現象 | 處置 |
|---|---|
| 頁面 404／導向 collegeList | 記 `link_exists=no`（該年校），關分頁；不得猜測替代 URL |
| 圖片破圖／空白／只載入一半 | 記 `page_readable=partial`，不存檔；隔日 single retry 一次為限 |
| SHA 重算與寫入值不一致 | 記 `image_content_verified=no`，保留三檔現場，回報後停 |
| 圖中校名與目標校不符 | 視為錯頁，刪除當次 PNG＋meta，記 `page_readable=no`，停 |
| CDP 連不上操作者 Chrome | 不自行啟動 Chrome、不開新行程；記 blocked，停 |
| 同一校連續兩次失敗 | 升級為人工檢視，不加碼重試、不换工具繞行 |

## 不可變守則（擷取後）

- 不更改 `origin_verified`（重編碼位元恆與伺服器檔不同；改值需另案授權＋比對證據）。
- 不把新圖／新 OCR 標為 READY（freeze 僅能判 REVIEW；READY 需 GT＋雙人＋授權）。
- 不把本次單頁流程擴成批次（全量需另案授權＋排程）。

## 禁止事項

- 迴圈／批次開頁、併發、`--live` 腳本化抓取。
- 把 `link_exists` 寫成 `page_readable` 或把取得寫成已驗證。
- 將 102–110 候選混入 111–115 正式範圍統計。
