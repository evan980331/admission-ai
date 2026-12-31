# Admission AI 桌面一鍵包入口（Windows PowerShell）
# 預設 DryRun：只跑唯讀檢查並印出後續指令，不採集、不寫 DB、不 push。
# 用法: .\run-all.ps1 [-Step 0..9]  （步驟定義見 README.md）
param([int]$Step = 0)
$ErrorActionPreference = "Stop"
$Pack = $PSScriptRoot

function Show-Step($n, $text) { Write-Host "`n=== Step $n ===`n$text" }

if ($Step -le 0) {
    Show-Step 0 "一鍵包自檢（唯讀）"
    python "$Pack\scripts\verify-pack.py"
    python "$Pack\scripts\check-116-capture.py" --selftest
}
if ($Step -le 1) { Show-Step 1 "APCS 樣本定案：依 02-apcs-parser-fix.md §1 複製 3 個 fixture 並記錄 layout（人工）" }
if ($Step -le 2) { Show-Step 2 "修 parser 後執行:`n  npm test -- tests/application116-apcs-parser.test.ts tests/admission-domain.test.ts tests/official-detail.test.ts tests/official-detail-layout.test.ts" }
if ($Step -le 3) { Show-Step 3 "重解析 APCS 61 列（dry-run）:`n  npx tsx scripts/p6-reparse-all.ts`n  npx tsx scripts/p6-quality-classification.ts`n  npx tsx scripts/p13-116-children.ts" }
if ($Step -le 4) { Show-Step 4 "78 頁補採集（Chrome CDP 9222，人工監督）:`n  npx tsx scripts/p5c-collect-116-detail.ts --phase 3 --resume`n  python `"$Pack\scripts\check-116-capture.py`" --dir data\raw\official\116\application\departments --codes-file codes-78.txt" }
if ($Step -le 5) { Show-Step 5 "78 列重解析入庫：同 Step 3 三指令，dry-run 對帳後經裁決才 apply（見 01-116-detail-78.md §3）" }
if ($Step -le 6) { Show-Step 6 "子表 VALUES：見 03-child-values.md（先 --templates 對帳，再真實產生）" }
if ($Step -le 7) { Show-Step 7 "原始照片 manifest:`n  python `"$Pack\scripts\gen-photo-manifest.py`" --root <照片根目錄> --out photo-manifest.json`n  python `"$Pack\scripts\gen-photo-manifest.py`" --verify photo-manifest.json --root <照片根目錄>" }
if ($Step -le 8) { Show-Step 8 "品質收尾（順序不可顛倒，須裁決）：修 step05 -> null_reason 補標 dry-run -> 04 dry-run -> 套用 05；001012 刪除裁決併行" }
if ($Step -le 9) { Show-Step 9 "全量驗證：於 Neon SQL Editor 執行 05-verify-queries.sql，逐項核對期望值後回報" }
Write-Host "`nDryRun 完成：未採集、未寫 DB、未 push。"
