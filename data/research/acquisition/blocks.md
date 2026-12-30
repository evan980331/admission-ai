# 報表取得阻塞清單（research_only；政策合規，不嘗試繞過）

> 本文件追蹤「還缺什麼、為什麼拿不到、解鎖後做什麼」。不含任何實際取得操作；
> dry-run 規劃結果不得當成實際取得；重編碼圖永不標原始已驗證。

## 1. 需要確認的官方來源

- `https://www.cac.edu.tw/cacportal/apply_his_report/114/114_sieve_standard/report/` 下各校報表頁（001／002／008 已有飛行員手動 CDP canvas readback 圖；其餘未列）.
- 114 學年度 collegeList（目標報表總數的唯一可信分母；repo 內無此檔）。

## 2. 目前缺少的報表

- 除 001／002／008 外的全部 114 篩選報表（數量未知——無 collegeList，不猜數字）。
- 001 頂部 5 列（001012–001052）A-output；002 主表體 45 碼 A-output（框線缺是原圖屬性，換引擎或人工）。

## 3. 已知取得方式

- 飛行員手動 CDP canvas readback（既有 3 圖皆此方式；`origin_verified=false`）。
- 自動化缺口由 `scripts/acquire-sieve-report.ts` dry-run 規劃（排隊、SHA、冪等、版本化）；live 一律 fail-closed，需站方確認後才可執行。

## 4. 目前政策限制

- robots `Disallow: /`：live 全擋；禁止 direct fetch／curl／wget 取官方內容。
- 禁止更改 User-Agent、禁止代理或規避存取限制。
- 政策放寬需站方明確許可（見下一節），本階段不自行放寬。

## 5. 需要站方確認或許可的事項

1. 是否允許以合規方式提供 collegeList（或等效目標清單）。
2. 是否允許自動化取得其餘報表（速率、方式、授權範圍）。
3. 重編碼圖是否可被認可為審查底圖（現一律標 `origin_verified=false`）。

## 6. 解除阻塞後可以執行的下一步（依序，需另案授權）

1. 取得 collegeList → 凍結目標總數 → 重算整體覆蓋率（此前不報）。
2. 依 dry-run 規劃合規取得缺圖 → SHA 登記 → manifest 更新。
3. 缺 A-output 者跑受控 OCR（P5-N2，另案）或排人工謄寫（002 需 fresh 人力）。
4. 新報表接入 review UI（manifest＋A-output＋provenance 齊才標 reviewReady）。

## 7. 本期不做的事

- 不實際取得受限制官方資料；不啟動 P5-N2 批次 OCR；不呼叫 OCR API。
