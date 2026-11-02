# P8.4-B OCR 引擎環境評估

生成時間: 2026-11-01T14:45:44.731Z

## OCR 引擎可用性

| 引擎 | 已安裝 | 執行檔可用 | 測試結果 | 錯誤訊息 |
|------|--------|--------|--------|--------|
| pytesseract (Python) | 是 | 否 | failed | Tesseract executable not found in PATH |
| PaddleOCR (Python) | 是 | 是 | failed | ConvertPirAttribute2RuntimeAttribute not support [pir::ArrayAttribute<pir::DoubleAttribute>] - compatibility issue with PaddlePaddle 3.3.1 |

## 圖片資料統計

| 年度 | PNG 圖片 | OCR JSON | Ground Truth |
|------|--------|--------|--------|
| 111 | 64 | 64 | 0 |
| 112 | 64 | 11 | 0 |
| 113 | 64 | 0 | 0 |
| 114 | 64 | 3 | 1 |

## 結論

- **OCR 引擎不可用**: Tesseract 二進位檔未安裝；PaddleOCR 3.7.0 與 PaddlePaddle 3.3.1 不相容
- **339 筆 strong_candidate**: 可作為 Ground Truth 測試集，但無法在本環境執行 OCR
- **2,162 筆 unmatched**: 無法在本環境進行 OCR 定位
- **建議**: 安裝 Tesseract OCR 或升級 PaddlePaddle 至相容版本
