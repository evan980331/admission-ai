# P6.9 WinRT OCR direct runner (no C# compilation).
# Uses Windows.Media.Ocr.OcrEngine via PowerShell's WinRT projection.
param(
  [Parameter(Mandatory = $true)][string]$Image,
  [Parameter(Mandatory = $true)][string]$Out,
  [string]$Lang = "zh-Hant-TW"
)

Add-Type -AssemblyName System.Runtime.WindowsRuntime

# Load image
$storageFile = [Windows.Storage.StorageFile]::GetFileFromPathAsync($Image).GetAwaiter().GetResult()
$stream = $storageFile.OpenAsync([Windows.Storage.FileAccessMode]::Read).GetAwaiter().GetResult()
$decoder = [Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream).GetAwaiter().GetResult()
$bitmap = $decoder.GetSoftwareBitmapAsync().GetAwaiter().GetResult()
$gray = [Windows.Graphics.Imaging.SoftwareBitmap]::Convert($bitmap, [Windows.Graphics.Imaging.BitmapPixelFormat]::Gray8)

# Create OCR engine
$langObj = New-Object Windows.Globalization.Language($Lang)
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($langObj)
if ($engine -eq $null) { throw "no recognizer for $Lang" }

# Recognize
$result = $engine.RecognizeAsync($gray).GetAwaiter().GetResult()

# Build JSON
$lines = @()
foreach ($line in $result.Lines) {
  $words = @()
  foreach ($word in $line.Words) {
    $r = $word.BoundingRect
    $words += @{
      text = $word.Text
      x = [int][Math]::Round($r.X)
      y = [int][Math]::Round($r.Y)
      w = [int][Math]::Round($r.Width)
      h = [int][Math]::Round($r.Height)
    }
  }
  $lineText = ($words | ForEach-Object { $_.text }) -join ""
  $lines += @{
    text = $lineText
    words = $words
  }
}

$outObj = @{
  meta = @{
    research_only = $true
    engine = "Windows.Media.Ocr (inbox)"
    language = $Lang
    width = $bitmap.PixelWidth
    height = $bitmap.PixelHeight
  }
  lines = $lines
}

$outObj | ConvertTo-Json -Depth 10 | Out-File -LiteralPath $Out -Encoding utf8
Write-Output ("lines=" + $lines.Count + " out=" + $Out)
