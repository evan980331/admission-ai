# 操作者待辦：111–113 年 008 報表（research_only，一次一頁）

> 前提：操作者自有 Chrome、單一分頁、正常開頁；流程見
> `cac-manual-capture-runbook.md`。未授權不得批次； pict 路徑為類推，
> 若實際頁面結構不同，以實際所見為準並回報。

## 待開頁面（依序，一次一頁，做完一頁再做下一頁）

1. `https://www.cac.edu.tw/cacportal/apply_his_report/111/111_sieve_standard/report/008.htm`
2. `https://www.cac.edu.tw/cacportal/apply_his_report/112/112_sieve_standard/report/008.htm`
3. `https://www.cac.edu.tw/cacportal/apply_his_report/113/113_sieve_standard/report/008.htm`

## 每頁回報欄位（缺一不可）

- 頁面是否可讀（整頁載入／部分／404）。
- 圖片是否可見（pict 內嵌圖是否顯示；若 img URL 與類推不同，抄錄實際 URL）。
- 圖片是否已取得（CDP readback 存檔路徑）。
- 來源是否核實（本次一律 `origin_verified=false`，不得更改）。
- SHA-256、擷取時間、檔案路徑。

## 同步待辦（代審工作台，不寫正式庫）

- 11 筆 REVIEW 映射的 OK／修正確認（`http://localhost:3101/review/p50`），
  第二人判讀見 `visual-002-second-review.json`；確認前維持 REVIEW。
- 若條帶字跡模糊或不同意第二人判讀，回報具體代碼，不要猜測按 OK。
