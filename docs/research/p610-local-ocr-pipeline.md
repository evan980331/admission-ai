# P6.10 本機歷史照片 OCR 與品質驗收

本流程只產生 `research_only` 研究輸出，不寫入正式資料庫，也不修改原始照片、舊 OCR 或人工標註。OCR 與標準化每次應使用新的輸出目錄；只有續跑同一批輸入和設定時才使用 `--resume`。

## Tesseract 批次

在 Windows 環境確認 Tesseract 5.4、`chi_tra.traineddata`、Python 與 Pillow 可用後，逐年執行完整照片集：

```powershell
111..114 | ForEach-Object {
  npx tsx scripts\p69-batch-tesseract-ocr.ts --year $_ --out "data\research\p610\tesseract-$_"
}
```

中斷後以相同年度和輸出目錄加 `--resume`。不得把新輸出指向 `data\raw\official`。每個 run 保存 `run.json`、`events.jsonl`、OCR JSON、原始 TSV 及前處理圖片；錯誤依完整性、前處理、引擎或版面解析階段分類。

若要分學校或分批執行，使用 `--schools 001,002`、`--limit N`，並為不同範圍指定不同輸出目錄。`--resume` 僅接受原有年度、學校範圍、引擎設定一致的 run；相同影像 SHA 可在 run 內去重。

## 標準化批次

待該年度 OCR run 完成後，從原始照片檔名取得校碼，將該年的全部可用照片一次交給既有 P6.7-E pipeline。以下為 111 年範例；其他年度替換年度和目錄：

```powershell
$year = 111
$reportDir = "data\raw\official\$year\apply-sieve\report"
$schools = (Get-ChildItem $reportDir -Filter "$year`_*.png" |
  ForEach-Object { $_.BaseName.Substring(4) }) -join ","
npx tsx scripts\p67-batch-pipeline.ts --year $year --schools $schools `
  --ocr-root "data\research\p610\tesseract-$year\ocr" `
  --out "data\research\p610\normalized-$year"
```

標準化輸出包含逐照片 run、原始 OCR 封存、規則結果與 batch manifest。若中斷，對既有輸出目錄加 `--resume`；只有同一輸入與 pipeline 版本才重用既有 run。照片尺寸直接從 PNG IHDR 讀取，因此不依賴舊 metadata 是否記錄寬高。舊 OCR 輸入 hash、來源照片 hash 不匹配時，該筆不得當成有效輸出。

## 品質報告與候選資料

四年 OCR 與標準化都完成後執行：

```powershell
npx tsx scripts\p610-quality-report.ts
```

報告產生器會建立唯一 report ID 的 JSON/Markdown 品質報告，以及候選資料集、待複核佇列和 verified 候選 JSONL。產物位於 `data\research\p610\`，不會覆寫既有報告。只有具有完整且獨立標準答案的列才可標為已驗證；目前資料覆蓋不足，因此不能把 OCR 候選當成正式資料或自動使用資料。

報告列出照片可讀性與 SHA、年度及學校處理狀態、舊 OCR 追溯、標準答案欄位級比較、查證佇列狀態和每欄正確數／分母。008 的外部交叉比對列不混入視覺確認標準答案的準確率；尚無完整標準答案的整列正確率不宣稱。`null`、空字串、`--`、`0`、`*` 不應互相替代。

## 已知引擎限制

- Tesseract 5.4 使用 `chi_tra`；目前語言包缺少 `chi_tra_vert`，有垂直文字辨識限制。可執行不代表達到可自動使用的品質。
- WinRT smoke test 因 `Windows.Storage.StorageFile` 型別不可用而失敗。
- PaddleOCR 3.7.0 / PaddlePaddle 3.3.1 的 PP-OCRv6 遇到 `pir::ArrayAttribute<pir::DoubleAttribute>` NotImplementedError；停用 oneDNN 的 PP-OCRv6 與 PP-OCRv5 mobile 測試均超過 120 秒，故不列入全批次引擎。
- Gemini 不在批次 fallback 路徑中；本階段未呼叫 Gemini API。

最終指標以實際產生的 run events 和品質報告為準，不得以舊報告中的照片數或處理數替代實際盤點。
