# dept-name-map 覆蓋報告

產出：`reports/dept-name-map.json`（dept_code → school_code/school_name/dept_name/source_year），
由 `scripts/build-dept-name-map.py` 從 repo `origin/main`（git show，未 checkout、未連 DB）產生。

## 來源

| 欄位 | 來源 | 說明 |
|---|---|---|
| dept_code / dept_name / school_code（115、116） | `data/research/115-116-admission-rate-calculation.json` | department_admissions (official HTML detail parser)；generated_at 2026-12-04T11:30:04.036Z |
| school_code → school_name | `db/migrations/005_school_masters.sql` + `007_school_masters_54.sql` | 官方 TotalGsdShow school-index 逐字校名，10+54 校 |

repo 內其他候選來源盤點：`data/research/p13-completion/gate-115/*.json` 只有 dept_code
identityKey 與計數、無系名；`116-children-dryrun.json` 只有計數/子表樣本、無系名清單；
`src/data/discovery/official/application115/universe.ts` 是 parser、無內嵌校名表；
`docs/research/116-manual-review.csv` 有校系名但僅 122 列子集（見交叉驗證）。
完整系碼-系名清單即上表第一列，無缺口需替代來源。

## 覆蓋數字

- 115 系碼：2206；116 系碼：2162；合併（115 優先、116 補）：**2206**
  - 來自 115：2206；116 補入（115 無此碼）：0
  - 僅 115 有、116 無：44（合併表保留，source_year=115）
  - 兩年同碼但系名不同：0 筆（保留 115 名；範例見 coverage.json）
- 校名：migration 64 校；系資料涉及 64 校；
  缺校名：無；未被系資料使用：無
- 完整性（腳本 assert）：系碼皆 6 位數字、前 3 碼 = school_code、系名非空、同年無重複碼。

## 交叉驗證

- p13 gate-115 identityKey 共 2206 碼，與 115 集合相等：True
  （gate 多出 0、115 多出 0）
- 116-manual-review.csv 122 列：0 碼在 116 集合內、
  122 碼不在；系名不一致 0 筆、
  校名不一致 16 校。

## OCR run6 命中率

`ocr-out/post-run6/structured.jsonl`（run6 後處理，111_001+114_001）：

| 範圍 | 列數 | dept_code 命中 | 命中率 | 推論碼列（命中） | 前綴不符 | OCR 系名與對照表完全一致（/命中） |
|---|---|---|---|---|---|---|
| all | 150 | 147 | 98.0% | 3（3） | 1 | 97（66.0%） |
| 111 | 74 | 74 | 100.0% | 0（0） | 0 | 48（64.9%） |
| 114 | 76 | 73 | 96.0% | 3（3） | 1 | 49（67.1%） |

未命中 dept_code：['001742', '001752', '061712']。

## 使用注意

- 回填鍵是 dept_code 全碼；111-114 已停招/改碼的系組不在 115/116 表內，
  未命中列須保留 OCR 名並進 review queue，不可猜測。
- 同碼跨年改名 0 筆以 115 名為準（距 111-114 較近）；若需 116 名，
  coverage.json 有差異清單範例，完整清單可由腳本重跑取得。
- 校名為 115 官方名；111-114 期間改名學校（如合併更名）回填會得到現名，
  屬預期行為，OCR 原名仍保留作交叉驗證。
