# 001 盲測執行檢查表（P5-N1.3，API 呼叫前必須全過）

- [x] C1 官方圖片＋manifest＋SHA 齊全（`114_001.png`，`35dcc4d…`）。
- [x] C2 PaddleOCR 輸出可追溯（`a-001/`＋meta：版本／參數／耗時）。
- [x] C3 GT 每欄有依據（`groundtruth-114-001.json`：人工轉錄法＋`?`排除規則；47 欄分母固定）。
- [ ] C4 Gemini 辨識**尚未執行**（`data/research/gemini-ocr/` 無 `114_001.gemini.json`）——待執行項。
- [x] C5 範圍明確（47 欄；頂部 5 列只計覆蓋，不計分母外對錯）。
- [x] C6 頂部未覆蓋不判對錯（comparison 設計：無輸出→unverified，非 miss）。
- [ ] C7 真值凍結紀錄（hash＋時間戳）——缺：GT 早於比對但從未形式凍結；執行前補。
- [ ] C8 揭露順序（凍結→呼叫→評分）——待 C4＋C7 後。

機器可檢：`scripts/p5n13-check001.py`（C1–C6 實查；C4/C7/C8 為待辦不斷言成功）。
