// P5-D WinRT OCR helper (research_only). Compiled with inbox .NET csc
// against inbox WinMetadata contracts; no SDK, no packages.
// Usage: p5d-ocr-winrt.exe <image.png> <out.json> [zh-Hant-TW]
using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using Windows.Globalization;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage.Streams;

public static class P5dWinRtOcr {
  static string Esc(string s) {
    return s.Replace("\\", "\\\\").Replace("\"", "\\\"")
            .Replace("\r", "").Replace("\n", "\\n").Replace("\t", "\\t");
  }
  static T Run<T>(Windows.Foundation.IAsyncOperation<T> op) {
    var ev = new System.Threading.ManualResetEvent(false);
    T result = default(T);
    Exception err = null;
    op.Completed = (o, s) => {
      try { if (s == Windows.Foundation.AsyncStatus.Completed) result = o.GetResults(); }
      catch (Exception e) { err = e; }
      finally { ev.Set(); }
    };
    ev.WaitOne();
    if (err != null) throw err;
    if (op.Status != Windows.Foundation.AsyncStatus.Completed)
      throw new Exception("async status " + op.Status);
    return result;
  }
  static string Recognize(string path, string lang) {
    byte[] bytes = File.ReadAllBytes(path);
    var mem = new InMemoryRandomAccessStream();
    var writer = new DataWriter(mem);
    writer.WriteBytes(bytes);
    Run(writer.StoreAsync());
    Run(writer.FlushAsync());
    writer.DetachStream();
    mem.Seek(0);
    var dec = Run(BitmapDecoder.CreateAsync(mem));
    var sb = Run(dec.GetSoftwareBitmapAsync());
    var gray = SoftwareBitmap.Convert(sb, BitmapPixelFormat.Gray8);
    var eng = OcrEngine.TryCreateFromLanguage(new Language(lang));
    if (eng == null) throw new Exception("no WinRT recognizer for " + lang);
    var res = Run(eng.RecognizeAsync(gray));
    var b = new StringBuilder();
    b.Append("[");
    bool firstLine = true;
    foreach (var ln in res.Lines) {
      if (!firstLine) b.Append(",");
      firstLine = false;
      var wt = new StringBuilder();
      foreach (var w in ln.Words) wt.Append(w.Text);
      b.Append("{\"text\":\"").Append(Esc(wt.ToString())).Append("\",\"words\":[");
      bool firstW = true;
      foreach (var w in ln.Words) {
        if (!firstW) b.Append(",");
        firstW = false;
        var r = w.BoundingRect;
        b.Append("{\"text\":\"").Append(Esc(w.Text)).Append("\"");
        b.Append(",\"x\":").Append(((int)Math.Round(r.X)).ToString());
        b.Append(",\"y\":").Append(((int)Math.Round(r.Y)).ToString());
        b.Append(",\"w\":").Append(((int)Math.Round(r.Width)).ToString());
        b.Append(",\"h\":").Append(((int)Math.Round(r.Height)).ToString());
        b.Append("}");
      }
      b.Append("]}");
    }
    b.Append("]");
    return b.ToString();
  }
  static string Sha256(string path) {
    using (var sha = System.Security.Cryptography.SHA256.Create())
    using (var f = File.OpenRead(path)) {
      var h = sha.ComputeHash(f);
      var s = new StringBuilder();
      foreach (var x in h) s.Append(x.ToString("x2"));
      return s.ToString();
    }
  }
  public static int Main(string[] args) {
    if (args.Length < 2) { Console.Error.WriteLine("usage: exe <png> <out.json> [lang]"); return 2; }
    string lang = args.Length > 2 ? args[2] : "zh-Hant-TW";
    var sw = Stopwatch.StartNew();
    string linesJson;
    try { linesJson = Recognize(args[0], lang); }
    catch (Exception e) { Console.Error.WriteLine("OCR-FAIL " + e.Message); return 1; }
    sw.Stop();
    var fi = new FileInfo(args[0]);
    string meta = "{\"research_only\":true,\"engine\":\"Windows.Media.Ocr (inbox)\","
      + "\"language\":\"" + Esc(lang) + "\",\"input_sha256\":\"" + Sha256(args[0]) + "\""
      + ",\"input_bytes\":" + fi.Length + ",\"elapsed_ms\":" + sw.ElapsedMilliseconds + "}";
    File.WriteAllText(args[1], "{\"meta\":" + meta + ",\"lines\":" + linesJson + "}\n", new UTF8Encoding(false));
    int n = 0, k = linesJson.IndexOf("\"words\"");
    while (k >= 0) { n++; k = linesJson.IndexOf("\"words\"", k + 1); }
    Console.WriteLine("lines=" + n + " elapsed_ms=" + sw.ElapsedMilliseconds + " out=" + args[1]);
    return 0;
  }
}
