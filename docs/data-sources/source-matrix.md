# 資料來源矩陣（Source Matrix）

> 唯讀盤點，未修改正式資料。依據：Git HEAD、實際 DB、程式碼、測試結果、既有報告。
> 最後更新：2026-10-24

## 1. 來源總覽

| 年度 | 來源名稱 | 類型 | 檔案數 | 列數 | 系統數 | 取得狀態 | SHA 驗證 | 可信度 | 可匯入正式表 | 封鎖原因 |
|------|---------|------|--------|------|--------|----------|----------|--------|-------------|---------|
| 115 | CAC 官方簡章 htm | official | 2206 | 2206 | 64 校 | 已下載 | N/A（重編碼） | official | 是（已入庫） | — |
| 115 | CAC 官方簡章 meta | official | 2206 | 2206 | 64 校 | 已下載 | N/A | official | 是（已入庫） | — |
| 115 | CAC 官方簡章 PDF | official | 65 | — | 64 校 | 已下載 | N/A | official | 否（未解析） | 未解析器 |
| 114 | CAC 篩選報表 PNG | official | 3 | 3 | 001/002/008 | 已下載 | 是 | official | 否（僅研究） | robots 全站禁自動 |
| 114 | CAC 篩選報表 OCR | official | 3 | — | 001/002/008 | 已產出 | N/A | official | 否 | OCR 僅研究 |
| 114 | UTW-114 結果 TSV | third_party | 1 | 2674 | 64 校 + 59 j 碼 | 已下載 | 是 | third_party | 否 | 無官方交叉驗證 |
| 114 | UTW-115 結果 TSV | third_party | 1 | 2072 | 64 校 | 斷言存在，未下載 | 否 | third_party | 否 | 未下載 |
| 111–113 | FingerTips TSV 鏡像 | third_party | 3（斷言） | 684/846/903 | 64 校 | 未下載 | 否（斷言） | third_party | 否 | 未下載，母體未知 |
| 112–113 | CEEC 五標 XLSX | official | 2 | — | — | 已下載 | 是 | official | 否（草案未執行） | SQL 草案未執行 |
| 114–115 | CEEC 五標 PDF | official | 0 | — | — | 未下載 | 否 | official | 否 | robots 保守政策 |
| 106–115 | NCHU S4-B 統計 PDF | university | 10 | 473+481 | 39–51 校系/年 | 已下載 | 是 | university | 否（研究_only） | 僅單校，無全台 |
| 105–115 | NCCU 統計 PDF | university | 10 | 307 | — | 已下載（109 未公開） | 是 | university | 否（研究_only） | 單校，109 缺 |
| 107–115 | NTU 註冊統計 PDF | university | 9 | 686 | — | 已下載 | 是 | university | 否（研究_only） | 僅個人申請錄取註冊 |
| 97 | MOE 開放資料 CSV | official | 1 | — | — | 已下載 | 是 | official | 否 | 僅 97 學年度，無重疊 |

## 2. 來源可信度分級定義

| 分級 | 定義 | 可否進入正式表 | 範例 |
|------|------|-------------|------|
| official | 官方原始來源（CAC、CEEC、UAC、各大學官方） | 是（需授權＋驗證） | CAC 115 明細頁 |
| official_mirror | 官方來源的可驗證鏡像或衍生檔 | 是（需獨立驗證） | —（目前無） |
| third_party | 第三方資料（FingerTips、university-tw、COM.tw） | 否（禁止升格） | UTW-114 TSV |
| unverified | 尚未驗證的來源 | 否 | 111–113 圖片斷言 |

## 3. 來源取得狀態五態

| 狀態 | 定義 | 範例 |
|------|------|------|
| source_exists | URL/檔案已知存在 | CAC 114 圖片 URL 型已知 |
| source_acquired | 位元組已取得，雜湊已記錄 | 115 htm 2206、UTW-114 TSV |
| content_parsed | 已解析為結構化列 | 115 htm 2206/2206 |
| rows_mapped | 列已連結至目標資料記錄 | 115 department_admissions 2206 |
| evidence_verified | 獨立驗證完成 | 0 筆（目前無） |

## 4. 封鎖原因清單

| 來源 | 封鎖原因 | 解除條件 |
|------|---------|---------|
| CAC 114 圖片 | robots.txt `Disallow:/`，fail-closed | 人工開頁 + CDP readback，授權前提下 |
| CAC 114–115 五標 PDF | robots 保守政策，未下載 | 人工下載 + SHA 凍結 + 審核 |
| UTW-114 TSV | third_party，無官方交叉驗證 | 官方來源對照，授權後重新評估 |
| FingerTips 111–113 TSV | 未下載，SHA 未驗證，母體未知 | 單次取得 + SHA 比對 |
| CEEC 114–115 五標 PDF | 未下載，SQL 草案未執行 | 人工下載 + 草案審核 + migration |
| NCHU/NCCU/NTU 結果 | 單校，研究_only | 擴大至更多校，跨校對齊欄位語意 |

## 5. 母體與覆蓋率說明

- **母體未知**：無 collegeList，無法計算正式覆蓋率。所有百分比皆為「已知列數／已知列數」，不得對外宣稱完成率。
- **115 年官方校系數**：2,206（CAC 年度統計實測）
- **114 年官方校系數**：2,168（CAC 年度統計實測）
- **113 年官方校系數**：2,208（CAC 年度統計實測）
- **112 年官方校系數**：2,229（CAC 年度統計實測）
- **111 年**：unknown（不推估）
- **COM.tw 宇宙**：2,224（與 CAC 2,206 差 18，未解釋）

## 6. 個人級資料限制

- 公開官方渠道**不存在**考生個資（五標、應試號碼、結果配對）。
- 個人錄取機率模型**不可行**（無「考生條件 × 結果」配對來源）。
- 誠實替代目標：校系年度「名額 vs 錄取人數」校準、篩選門檻 × 實際錄取線關聯、規則式符合度引擎（非 ML、不得輸出機率）。
