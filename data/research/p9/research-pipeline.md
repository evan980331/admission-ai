# 研究資料重建流程（Research Data Rebuild）

本文件說明歷史招生資料研究流程的重建方式、成因與限制。
**這是研究資料流程，不是產品資料管線，也不會寫入資料庫。**

---

## 一句話

```bash
python scripts/p9-rebuild-research-data.py
```

這會依相依順序重跑整條離線流程，並在結尾比對輸出雜湊。
缺少原始來源時它**會失敗**，不會產出一份看起來成功但其實是空的資料集。

---

## 前置條件

| 項目 | 需求 | 缺少時 |
|---|---|---|
| Python | ≥ 3.9 | preflight 失敗 |
| 套件 | `pdfplumber`、`pandas`、`openpyxl`、`xlrd` | preflight 失敗並指名缺哪一個 |
| 原始來源 | `data/raw/**`（見下表） | 對應步驟以 `skipped_missing_sources` 失敗 |

全部檢查由 preflight 自動完成，**不需要人工確認**。

## 原始來源需求

| 步驟 | 需要的檔案 |
|---|---|
| `nchu-s4b` | `data/raw/university/nchu/*.xlsx` |
| `nccu-layout` | `data/raw/university/nccu/*.pdf` |
| `ntu-multiadmit` | `data/raw/university/ntu/multiadmit_*.pdf` |
| `nchu-s1pass` | `data/raw/university/nchu/s1pass/*.pdf` |
| `stars-probe` | `data/raw/university/nccu/*.pdf` |
| `ceec-standards`（選用） | `data/raw/official/ceec/*/*.xls*` |

`ceec-standards` 標記為選用，因為它的產物並未被統一資料集使用；
缺少時只會略過該步驟並記錄原因，不影響其餘資料集。

---

## 執行模式

| 指令 | 用途 |
|---|---|
| `python scripts/p9-rebuild-research-data.py` | 完整重建 |
| `--check` | 只列出會執行什麼，不實際執行 |
| `--stage parse\|derive\|manifest` | 只跑某一階段 |
| `--write-baseline` | 記錄目前的原始檔與輸出雜湊作為基準 |
| `--verify-hashes` | 重建後逐一比對基準 |

## 產出

- `data/processed/eval/rebuild-summary-v1.json` —— 每個步驟的狀態、耗時、輸入數、輸出雜湊
- 步驟失敗時以非零結束碼結束，並記錄 `overall: failed_at_<step>` 或 `missing_sources_at_<step>`

---

## 確定性：為什麼比對的是「穩定雜湊」而不是檔案雜湊

多數產物都帶有 `generated_at` 時間戳，因此**位元級比對永遠失敗，且完全說明不了任何事**。
流程改用 `stable_digest()`：移除 `generated_at` / `elapsed_ms` / `seconds` 等
真正會變動的欄位後再雜湊。

這樣做的代價與收穫都必須講清楚：

- **收穫**：時間戳雜訊被移除後，**內容真的改變時一定會被抓到**。
- **代價**：若某個產物把時間戳放進了語意欄位，本方法看不到那個差異。
  這是已知限制，不是零風險。

實測結果（見 `isolated-rebuild-verification-v1.json`）：

- 完整重建：**57 個輸出全部與基準相符**
- 乾淨目錄 + 原始來源：**56 / 57 相符**
  唯一差異是 `reproducibility-assessment-v1.json`，
  因為該產物刻意記錄 git 狀態（追蹤的解析器數量），隔離目錄沒有 git。
  **這是設計上的環境相依，不是資料內容不一致。**
- 乾淨目錄 + **無**原始來源：**exit 5，且未產生統一資料集** ✅

## 三種狀態必須分開講

| 狀態 | 意思 | 目前 |
|---|---|---|
| 程式可重建 | 產生程式已進 git，流程可執行 | ✅ 已達成 |
| 來源可取得 | 原始檔目前在本機且通過 SHA-256 比對 | ⚠️ 僅限現有 58 個檔案 |
| 結果已獨立驗證 | 有第二個官方系統或校驗恆等式佐證 | 部分達成，逐資料集見 lineage manifest |

**不可宣稱的**：官方網站是活的資源，可能改版、移除檔案或限制存取。
「記錄了 URL 與 SHA-256」**不等於**「未來一定重建得到」——
它只能讓你**察覺**來源已經變了（比對失敗會直接報錯），不能保證還下載得到。
若某來源消失，唯一的替代是重新尋找官方管道並記錄新的雜湊。

---

## 產生的資料集

| 資料集 | 產出 | 說明 |
|---|---|---|
| 中興 S4-B | `results/nchu-selection-{106..115}.json` | 一階篩選／二階／正取／備取／遞補 |
| 政大 v2 | `results/nccu-admission-v2-{105..115}.json` | 申請／繁星分開存放 |
| 臺大 | `results/ntu-multiadmit-{99..115}.json` | 錄取與註冊結果；90–98 為純掃描檔，未解析 |
| 中興 S1PassData | `results/nchu-s1pass-{112..115}.json` | 與 S4-B 完全一致，屬獨立佐證 |
| 跨年校系對照 | `mapping/*.json` | 中興以**系名**為跨年識別鍵 |
| 統一資料集 | `unified/admission-results-unified.json` | 三校合併，管道永不混合 |
| 品質稽核 | `eval/data-quality-audit-v1.json` | 11 項檢查 |
| 溯源清單 | `eval/data-lineage-manifest-v1.json` | 各資料集來源／解析／去重／最終列數 |

## 已知且刻意保留的缺口

| 缺口 | 狀態 | 原因 |
|---|---|---|
| 臺大 90–98 | `unparseable` | 純掃描檔，無文字圖層；OCR 引擎於本環境不可用。**不推估補值。** |
| 政大 110/111 繁星 | `parse_failed` | 表頭欄位語義無法獨立證實，fail closed |
| 中興 112–115 超篩界線 | `not_public` | 教務處與招生組兩個獨立系統皆未公布分數欄 |
| 1,843 → 1,795 列數差 | `unresolved_provenance_gap` | 產生腳本與中間檔從未進 git，差異不可重建 |
| 個人錄取機率 | 不存在 | 無合法的個人層級配對資料 |

**重建流程不會、也不得用推估值填補以上任何一項。**

---

## 新增解析器時

1. 寫成**獨立腳本**，不做跨腳本 import（目前 68 個解析器皆無共用函式庫）。
2. **不得**引入資料庫驅動或網路呼叫；preflight 會直接拒絕。
3. 在 `scripts/p9-rebuild-research-data.py` 的 `STEPS` 中註冊，
   填入 `requires`（必要的原始來源 glob）與 `produces`（產出 glob）。
4. 重跑 `--write-baseline` 再 `--verify-hashes`，確認新步驟可重現。
5. 為它補一項回歸測試。