# Gemini API OCR 可行性測試（P5-N1，研究用）

## 用途

以 Gemini API 重建招生報表 PNG 表格，對照既有 `img2table + PaddleOCR` 管線。
輸出只能是 `machine_candidate`，不入庫、不覆蓋既有產物。

## 設定（`.env.local`，絕不提交）

```sh
GEMINI_API_KEY=...        # 必填（本檔只放範例，見 .env.example）
GEMINI_MODEL=gemini-2.0-flash
GEMINI_MAX_RETRIES=3
GEMINI_BASE_DELAY_MS=2000
GEMINI_MAX_OUTPUT_TOKENS=65536
```

## 使用

```sh
node scripts/gemini-ocr.mjs "data/raw/official/114/apply-sieve/report/114_008.png"
# → data/research/gemini-ocr/114_008.gemini.json（已存在則拒寫）
node --test scripts/gemini-ocr.test.mjs   # 15 項單元測試，免 Key、免連網
```

## 行為保證

- 六態（`--`／`*`／`無`／`0`／空字串／null）分開；不確定填 null＋`uncertain_fields`。
- 429/500/502/503/504＋逾時才重試（指數退避＋抖動，遵守 Retry-After，上限可設）；
  400/401/403/404 直接失敗。Key 與標頭永不記日誌。
- 原子寫入（tmp＋rename）；JSON／Schema 失敗即退出，不留半份成功檔。
- usageMetadata 有才記、無不估；Base64 不入檔；截斷必標 `truncated`。

## 限制（已知）

- 使用者回報 Cline 曾遇約 25K token／分鐘限制；本工具未實作全域 Token 預算，
  連打多張圖前須先加節流（P5-N2 範圍）。重試≠突破配額。
- Schema 相容性以實際送出為準；若模型拒收 responseSchema，改用純文字＋本地解析（待驗）。
- WinRT／PaddleOCR 的逐格座標在此無對應物；Gemini 输出無 bounding box，
  與 P5-C 歸因對接需另設計。
- 費用／額度依專案的 API 方案而定；首輪只打一張 008（見測試結果節）。

## 測試結果（2026-10-11 首輪真實呼叫）

- 模型：`gemini-3.1-flash-lite`（帳戶 `models.list` 實測含 generateContent；
  使用者偏好順位第一，不猜 ID）。圖片：`114_008.png`（679,540 bytes）。
- 成功 1 次（attempts=1，無重試）：11,387ms，finish STOP，未截斷，42 列全有 code。
- Token：prompt 1269＋candidates 3837＝total 5106（thoughts 無回傳，記 null 不估算）。
- 指定欄位：`008362.screening_first=國英自30` 與人工覆核一致（正確）；
  `008422` 尾欄 `--` **未正確**（screening_last 誤放 s2「創意表現75」，尾部 `--` 全遺失）。
- 附帶觀察（未逐格驗證，不宣稱正確率）：`無` 42/42；`*` 0 檢出（全滅）；
  `--` 僅 22 格；`uncertain_fields` 全空（模型從不認錯）；
  專名誤讀：008212（密爾→大學爾）、008222（運算→聯網）、008382（牛津布魯克斯→中津肯普）、
  008362/008422 疑掉「組」字——**皆須人工複核**。
- 輸出：`data/research/gemini-ocr/114_008.gemini.json`（machine_candidate＋unverified）。
- PaddleOCR 對照（既有）：同圖 `無` 正確、`--` 419 格、`*/39 格；Gemini 在星號與尾欄遺失上重蹈 P5-M 覆轍，專名弱於 PaddleOCR。
