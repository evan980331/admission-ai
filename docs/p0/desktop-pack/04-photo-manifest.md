# 原始照片 manifest 規格（111–114）

## 背景
git 內有 111–114 前處理 PNG 完整覆蓋（64 校×4 年，256 張），但
**原始參考照片不在 git**，僅桌面。OCR 結果（sieve_standard_ocr 9,622 列）
的可追溯性需要原始照片 manifest 對應：哪張原圖 → 哪張前處理圖 →
哪個 OCR run。

## Manifest 格式（JSON，UTF-8）
```json
{
  "manifest_version": 1,
  "generated_at": "2026-12-31T00:00:00+08:00",
  "root": "D:\\落點\\data\\raw\\sieve-photos",
  "entries": [
    {
      "academic_year": 111,
      "school_code": "001",
      "relative_path": "111/111_001.jpg",
      "sha256": "<64 hex>",
      "bytes": 1234567,
      "width": 2480, "height": 3508,
      "preprocessed_path": "data/research/p610/.../111_001.png",
      "source": "official | manual_capture | unknown",
      "captured_at": null,
      "notes": null
    }
  ],
  "coverage": {"111": 64, "112": 64, "113": 64, "114": 64},
  "missing": []
}
```
規則：
- `academic_year`/`school_code` 由路徑或檔名解析（`YYY_SSS` 形狀），
  解析失敗列入 `missing`/warnings，不得猜測。
- sha256 對原始檔 bytes 計算；manifest 本身可入 git（不含照片本體）。
- null = 未知（captured_at 等），不補假值；`source` 不明填 `unknown`。
- 覆蓋期望：111–114 各 64 校（010 不存在）；缺校逐列列入 `missing`，
  不得以他年照片替代（年度不覆寫）。

## 產生與驗證
```powershell
python desktop-pack\scripts\gen-photo-manifest.py --root D:\落點\data\raw\sieve-photos --out photo-manifest.json
python desktop-pack\scripts\gen-photo-manifest.py --verify photo-manifest.json --root D:\落點\data\raw\sieve-photos
```
- `--verify` 重算 sha256 比對、檢查覆蓋與 missing，exit code 非 0 即不合格。
- 產生器可對任意目錄 dry-run（本包已以合成目錄自測，見 verify-pack）。
- 寬高讀取：僅支援 PNG/JPEG header 解析，失敗填 null 並記 warning，
  不安裝額外套件、不改原始檔。
