# P5-D WinRT OCR runner (research_only).
# Runs the inbox Windows.Media.Ocr engine on one image file and emits
# pilot-compatible JSON: { meta, lines: [{ text, words: [{text,x,y,w,h}]}] }.
# Coordinates are relative to the input image. No installs, no uploads.
#
# Implementation: C# inline compiled against the inbox WinMetadata contracts
# (PowerShell 5.1 cannot await WinRT IAsyncOperation objects directly).
param(
  [Parameter(Mandatory = $true)][string]$Image,
  [Parameter(Mandatory = $true)][string]$Out,
  [string]$Lang = "zh-Hant-TW"
)

$winmeta = "C:\Windows\System32\WinMetadata"
$refs = @(
  "$winmeta\Windows.Foundation.winmd",
  "$winmeta\Windows.Globalization.winmd",
  "$winmeta\Windows.Graphics.winmd",
  "$winmeta\Windows.Media.winmd",
  "$winmeta\Windows.Storage.winmd"
)

$code = @"
using System;
using System.Text;
using System.Threading.Tasks;
using Windows.Globalization;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage.Streams;

public static class P5dWinRtOcr {
  public static string Recognize(string path, string lang) {
    return RecognizeAsync(path, lang).GetAwaiter().GetResult();
  }
  private static string Esc(string s) {
    return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", "\\n");
  }
  private static async Task<string> RecognizeAsync(string path, string lang) {
    byte[] bytes = System.IO.File.ReadAllBytes(path);
    var mem = new InMemoryRandomAccessStream();
    var writer = new DataWriter(mem);
    writer.WriteBytes(bytes);
    await writer.StoreAsync();
    await writer.FlushAsync();
    writer.DetachStream();
    mem.Seek(0);
    var dec = await BitmapDecoder.CreateAsync(mem);
    var sb = await dec.GetSoftwareBitmapAsync();
    var gray = SoftwareBitmap.Convert(sb, BitmapPixelFormat.Gray8);
    var eng = OcrEngine.TryCreateFromLanguage(new Language(lang));
    if (eng == null) throw new Exception("no WinRT recognizer for " + lang);
    var res = await eng.RecognizeAsync(gray);
    var b = new StringBuilder();
    b.Append("[");
    bool firstLine = true;
    foreach (var ln in res.Lines) {
      if (!firstLine) b.Append(",");
      firstLine = false;
      var wt = new StringBuilder();
      foreach (var w in ln.Words) {
        if (wt.Length > 0) wt.Append("");
        wt.Append(w.Text);
      }
      b.Append("{\"text\":\"").Append(Esc(wt.ToString())).Append("\",\"words\":[");
      bool firstW = true;
      foreach (var w in ln.Words) {
        if (!firstW) b.Append(",");
        firstW = false;
        var r = w.BoundingRect;
        b.Append("{\"text\":\"").Append(Esc(w.Text)).Append("\"");
        b.Append(",\"x\":").Append(((int)System.Math.Round(r.X)).ToString());
        b.Append(",\"y\":").Append(((int)System.Math.Round(r.Y)).ToString());
        b.Append(",\"w\":").Append(((int)System.Math.Round(r.Width)).ToString());
        b.Append(",\"h\":").Append(((int)System.Math.Round(r.Height)).ToString());
        b.Append("}");
      }
      b.Append("]}");
    }
    b.Append("]");
    return b.ToString();
  }
}
"@

Add-Type -TypeDefinition $code -ReferencedAssemblies $refs -Language CSharp

$full = (Resolve-Path -LiteralPath $Image).Path
$sw = [System.Diagnostics.Stopwatch]::StartNew()
$linesJson = [P5dWinRtOcr]::Recognize($full, $Lang)
$sw.Stop()
$sha = (Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash.ToLower()
$size = (Get-Item -LiteralPath $full).Length
$img = New-Object System.Drawing.Bitmap($full)
$w = $img.Width; $h = $img.Height
$img.Dispose()
$metaJson = '{"research_only":true,"engine":"Windows.Media.Ocr (inbox)",' +
  '"language":"' + $Lang + '","input_sha256":"' + $sha + '"' +
  ',"input_bytes":' + $size + ',"width":' + $w + ',"height":' + $h +
  ',"elapsed_ms":' + $sw.ElapsedMilliseconds + '}'

$outJson = '{"meta":' + $metaJson + ',"lines":' + $linesJson + '}'
$outJson | Out-File -LiteralPath $Out -Encoding utf8
$n = ([regex]::Matches($linesJson, '"words"')).Count
Write-Output ("lines=" + $n + " elapsed_ms=" + $sw.ElapsedMilliseconds + " out=" + $Out)
