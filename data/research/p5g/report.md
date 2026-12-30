# P5-G 研究報告：img2table + PaddleOCR（A）／ PP-StructureV3（B）表格辨識對照

- 狀態：研究實驗，不接入正式管線、不寫 DB。所有候選結果皆非確認值。
- 產物目錄：`data/research/p5g/`（本報告、`comparison.csv`、`analysis.json`、A 原生輸出、`b-*.log`）。
- 機器可讀比較表：`comparison.csv`（A＝4 列實測；B＝2 列 `success=no`，原因見 §5）。
- 人工校對 Excel：`review-A-008.xlsx`（4 表全覆蓋）、`review-A-002.xlsx`（T＝2 bordered 表＋BDRLESS-＝9 碎裂表，封面有警告）；B 的校對 Excel **缺失**（無產出可轉，中斷所致）。

## 1. 方法、套件與模型版本

- 隔離 venv：`%LOCALAPPDATA%\admission-ai-p5g-venv`（Python 3.11.7；專案 Python／package.json／lockfile 未動）。
- 管線 A：`img2table==2.0.0` ＋ `img2table.ocr.PaddleOCR(lang="ch")` → `Image.extract_tables(ocr, implicit_rows=False, implicit_columns=False, borderless_tables=False, min_confidence=50)`，原生 `to_xlsx`。另做一組 `borderless_tables=True` 有限參數實驗（有記錄）。
- 相依（venv 實測）：`paddleocr==3.7.0`、`paddlex==3.7.2`、`paddlepaddle==3.3.1`（CPU）、`opencv-contrib-python==4.10.0.84`、`numpy==2.3.5`、`xlsxwriter==3.2.9`。
- A 实际下载模型（`~\.paddlex\official_models`，官方源）：PP-LCNet_x1_0_textline_ori（6.5MB）、PP-OCRv6_medium_det（59MB）、PP-OCRv6_medium_rec（73MB）。
- B 实际下载模型（同目录，未进入推理）：PP-DocLayout_plus-L（124MB）、PP-OCRv5_server_det（84MB）、PP-OCRv5_server_rec（81MB）、PP-LCNet_x1_0_table_cls、SLANeXt_wired（349MB）、SLANet_plus、RT-DETR-L_wired/wireless_table_cell_det（各124MB）等共 15 組、約 1.9GB。
- 關鍵運行選項：`PADDLE_PDX_ENABLE_MKLDNN_BYDEFAULT=0`（官方 fallback；本機 oneDNN＋PIR executor 崩潰，見 P5-G 過程紀錄）。CPU 優先；GPU（MX330 2GB）未用。

## 2. 三張圖片執行狀態

| 圖片 | A 預設 | A 變體 | B |
|---|---|---|---|
| 001（2008×3011） | 成功，2 表，832s | — | 未跑（B 已判不可行，見 §5） |
| 002（2828×3756） | 成功，2 表，1032s | borderless 9 表，1030s | 中斷（模型載完、推理前被外部終止） |
| 008（2828×1800） | 成功，4 表，551s | — | 中斷（同 002，同死亡點） |

輸入 SHA-256 已覆核，與 manifest 一致（001 `35dcc4d…`、002 `f4180e68…`、008 `a181de04…`），原圖未變。

## 3. 管線 A 結構品質（可用性評估；002/008 無 GT，不宣稱準確率）

- **008（最佳）**：4 表覆蓋全部 42 系（20＋20＋1＋1；表 3 的 008422 為 29 欄特殊欄組）。欄位對位正確（code／性別／名稱／名額／檢定…，與表頭一致；抽查 008012 與 pilot  strip 對比，A 有序乾淨）。同碼多列：008 無實例。Excel 4 sheet 可開啟，表頭有合併格（每表 8–20 處，皆在表頭區）。
- **002（預設：覆蓋崩潰）**：2 表僅覆蓋末端 6 系（002472–002522，碼覆蓋 6/51）。主表體無可偵測框線。同碼多列被拆成兩列（002482×2 等）——身分未合併（對校對是好事，但列數膨脹）。
- **002 borderless（結構崩解）**：9 表、碼覆蓋 48/51（含 APCS 002282 及藝術組尾 3 碼仍缺席），但欄數 4–18 互不一致（主表被切成 7/11/9/18/5 欄碎塊），同碼 002452 被塗抹於兩塊（12×＋7×）。**不可直接用**，需跨塊重對齊（工具不提供）。另其 xlsx 只寫出 2 sheet（疑似 `to_xlsx` 僅匯出 bordered 表），CSV／JSON 才有 9 表——原生 Excel 在此模式下不完整。
- **001**：2 表覆蓋 001202–001592（40 碼；頂部 001012–001192 缺席）。詳見 §4。

## 4. 001 的 47 欄位獨立評估（GT 隔離聲明）

- 標準答案（`groundtruth-114-001.json`）**從未輸入辨識管線**；評分是事後在已存輸出上沿用 P5-C 同分母同規則（band…此處為表列 join 含答案即命中）計算，僅供管線間可比。
- 結果：**21/47**；覆蓋內 21/25，唯一覆蓋內 miss 為 001402.quota（GT 29 vs A 儲存格 25；WinRT 亦讀 25，須人工仲裁，疑 GT／欄位雙解）。
- 此指標**不等於整列正確率**（子字串命中會跨格借分，如 001412.quota 命中來自後方「自然14」而配額格實為 39；完整列正確率另計為 0/11 級別，P5-C 已述）。
- A 在覆蓋區修復 WinRT 硬傷：醫學系、森林環境暨資源學系、農業化學系、無 40×（益 0×）、`*` 39×、`--` 201×；儲存格以 null 表無內容（175 格），不與 `--`／空白混同；多行格保留 `\n`（Excel 需換行顯示）。退化：001322.name 工→二（解析度依賴反轉，P5-E 全圖 2x 亦見）。

## 5. 管線 B 中斷證據（措辭經審查）

- **結論：此環境下預設模型組合不可行；高度疑似記憶體不足導致外部終止。未找到直接 OOM 系統證據，不寫成確證。**
- 最後成功載入：RT-DETR-L_wireless_table_cell_det（b-002.log／b-008.log 末行；之前 14 組皆 cached／載入成功）。
- Python traceback：**無**（三次死亡皆無例外輸出；對照組 oneDNN 錯誤有完整 traceback）。
- 外部終止證據：`Unknown: ChildProcess.kill`／`[Tool execution was interrupted]`；輸出目錄空；死亡點三次一致（模型全載完、推理前）。
- 記憶體：主機 12GB，測試時可用約 2–3GB（一次見 6GB）；B 一次載入 layout-L＋OCRv5-server×2＋table-cls＋SLANeXt＋SLANet＋RT-DETR-L×2，僅權重即數 GB。A（3 中小模型）同機全數跑完；008 小圖亦死於同點→指向**權重總量**而非圖片尺寸。已試降載（關 seal／formula／chart／region、OMP／MKL＝2）仍不足。
- 尚未確證：未讀取系統 OOM 日誌；理論上仍有「執行器守護超限」等他因，但無證據支持。
- 處置：不再重試、不刪模型、不動系統設定。

## 6. 與 P5-F 人工校對流程比較

- P5-F 是「WinRT＋人工逐格填」；A 在 008/001 覆蓋區可提供**已對齊欄位的預填稿**（code／名額／名稱／`--`／`*` 直接入格），校對步驟從「找格＋辨字」降為「核對＋改錯」，但僅限覆蓋區。
- A 產物可直接作為 P5-F Sheet B 的 OCR 原始值來源（今日 B 表多格留空）；null 語義（無內容）與 `--`／空白的區分正好補上 P5-F 需求。
- 成本：A 全圖 9–17 分鐘／張＋約 0.5–1GB 模型（已下載）；人工仍須逐列核（尤其配額異值如 39/25、複合條件格）。

## 7. 建議

- **可採用 A（預設 bordered）作為預填工具**，範圍限「有框線主表」；borderless 模式不用（結構碎裂＋xlsx 不全）。
- **仍必須人工確認的欄位**：配額數字（25/29、39/14 類異值）、複合條件格、`*`／`--`（A 保留但須逐格核）、性別（A 讀 無 正確但仍抽核）、同碼多列（A 拆列呈現，須人工歸戶）、APCS／術科特殊列、**未覆蓋區整段**（002 主表體、001 頂部——A 在此等於沒跑）。
- B：此環境放棄；若未來要在強機重試，先從 008＋小 layout 模型開始，並預留 8GB＋RAM。
- 下一步：以 008 全覆蓋表做一份 A-預填 vs 人工 GT 的小規模標註，即可量化預填省力度（目前缺 GT，只能談結構）。
