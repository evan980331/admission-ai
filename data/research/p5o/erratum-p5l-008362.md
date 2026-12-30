# 勘誤：P5-L review-008.csv 中 008362.s1 的 prefill_raw（研究用，不改原檔）

- 原檔值：`data/research/p5l/review-008.csv` 的 008362.s1 列 `prefill_raw=國英數B30`。
- 事實：`data/research/p5g/a-008/a-table1.json` 該格實為 `國英自30`（與覆核值一致）。
  查證：`node` 直讀 JSON（col18）＋ P5-H `sample-008.csv` 同列 `prefill_value=國英自30`。
- 根因：P5-L 撰寫時引用了修正前評分腳本某次 console 殘留（機械映射錯誤版本），
  未以落檔 CSV 為準。屬人類記錄錯誤，非 OCR 錯誤。
- 影響：P5-L「2對1錯1漏」改為「3對1漏」；匯入候選仍為同 4 格（覆核值未變）；
  008362 從「prefill 誤讀」改列「prefill 正確＋人工 trace」。
- 處置：依 P5-L 不可覆寫規則，原檔保留；本勘誤為準。審計流程（R07）因比對原始 JSON
  而捕獲此差異——證明「審計讀源文件而非抄報告」的要求有效。
