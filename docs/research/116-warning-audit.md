# 116 學年度 Warning 分類與資料品質稽核 (P6.3)

生成時間：2026-11-13T13:48:23.803Z

## 摘要
- 總警告數：741

| 分類 | 類別 | 數量 | 影響校系 | 影響學校 | 根本原因 | 補救措施 |
|------|------|------|---------|---------|---------|---------|
| C | Parser extraction gap - Layout-B combined subject cells | 671 | 671 | 54 | Layout-B 合併科目格（如「國英數B社」），已修復 Parser 跳過不產生 warning... | Parser fix deployed... |
| C | Parser extraction gap - Layout-B 術科 block | 42 | 42 | 19 | Layout-B 術科區塊多項目非 1:1 歸屬... | 需模型決策... |
| A | Legitimate null - notes empty | 16 | 16 | 2 | 備註區段存在但無公告內容... | 無需動作，NULL 正確... |
| D | Format anomaly - empty lines | 1 | 1 | 1 | Layout-B 空白填充行... | 過濾空白行不產生 warning... |
| A | Legitimate null - no tie-break | 0 | 0 | 0 | 部分校系未公告同分參酌規則... | 無需動作... |
| A | Legitimate null - missing section | 0 | 0 | 0 | 部分頁面無所有區段（G_CMP、step_sd 等）... | 無需動作... |
| C | Parser extraction gap - Layout-A G_GRD tbody | 8 | 8 | 8 | 已修復 Parser 查詢 tbody > tr，餘下為確實無科目之校系... | Parser fix deployed... |
| C | Parser extraction gap - Layout-A stage2 | 1 | 1 | 1 | 同 tbody 修復，餘下為確實無二階項目之校系... | Parser fix deployed... |
| E | Cannot determine - other | 2 | 2 | 2 | 警告類型未匹配已知模式... | 人工審查... |

## 分類說明
- **A - 合法缺值**：官方頁面本來就沒有該欄位，NULL 正確，不需修復。
- **B - 真正資料缺漏**：頁面應有欄位但內容缺少，不可自行填補。（本次無）
- **C - Parser extraction gap**：原始 HTML 有資料但 Parser 未擷取，已修復 Parser 並重新解析全部 2,161 筆。
- **D - 格式或資料異常**：格式問題，不影響資料正確性。
- **E - 無法判斷**：保留原始狀態，列入人工審查。（本次無）

## Parser 修復項目
1. Layout-A G_GRD 區段：`<tbody>` 包裹 `<tr>`，原 Parser 查詢 `:scope > tr` 漏掉所有行。已改為查詢 `:scope > tr, :scope > tbody > tr`。
2. Layout-B 合併科目格：如「國英數B社」為科目摘要格，個別科目已從其他行擷取，現跳過不產生警告。