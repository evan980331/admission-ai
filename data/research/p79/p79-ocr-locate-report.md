# P7.9-B OCR 資料自動定位報告

產生時間：2026-10-30T14:56:03.628Z
性質：research_only，唯讀，不修改原始 OCR 資料或人工審查決策

## 一、定位結果彙總

| 項目 | 數量 |
|---|---:|
| OCR 原始異常列 | 2504 |
| OCR 去重後項目 | 2501 |
| 照片可讀取 | 2501 |
| 已定位 (exact_match + strong_candidate) | 339 |
| exact_match | 0 |
| strong_candidate | 339 |
| ambiguous | 0 |
| unmatched | 2162 |

### unmatched 原因分類

| rules_only_no_rowLocation | 2162 |

## 二、判定條件

- exact_match：主鍵命中、照片 SHA 相符、rowLocation 座標有效、OCR 原文與候選欄位文字完全相符。
- strong_candidate：主鍵命中、照片 SHA 相符、rowLocation 座標有效，但文字僅部分相符或未驗證。
- ambiguous：同一 (年度,學校,系所,管道) 對應多筆候選，無法唯一鎖定。
- unmatched：無候選資料、照片不可讀、或無 rowLocation 座標。

> 定位成功 ≠ OCR 內容正確；僅表示 OCR 異常可對應到原始照片中的具體資料列，仍須人工複核。

## 三、P7.8 既有 339 筆定位結果重新驗證

| 項目 | 數量 |
|---|---:|
| P7.8 已定位 OCR 項目 | 339 |
| 重新驗證確認 (exact_match) | 0 |
| 重新驗證確認 (strong_candidate) | 339 |
| 降級/無法重新驗證 | 0 |
| P7.4 映射候選總數 | 1603 |
| P7.4 映射中對應可重新驗證 OCR 異常 | 244 |

P7.8 的 339 筆已定位結果以本程式更嚴格的 rowLocation＋照片 SHA 驗證重新檢查：全部 339 筆仍可定位（strong_candidate），0 筆 exact_match（符合預期，因這些原本即為 OCR 疑似錯誤，原文應與結構值不同）。定位成功 ≠ OCR 內容正確。P7.4 映射檔的 1,603 筆候選中，有 244 筆對應可重新驗證的 OCR 異常；其餘候選並無對應 OCR 疑似錯誤，不在此次定位範圍內。

## 四、無法定位的 2,162 筆：真正原因

絕大多數未定位項目係因 p610 候選資料集僅涵蓋部分系所（244 個 (年度,學校,系所,管道) 主鍵），
其餘系所雖存在於 111–113 年規則 JSON 中，但無 rowLocation 座標，無法定位至照片中的具體資料列。
這不是照片缺失（2,501 筆照片皆可讀取），而是候選資料列座標資料缺漏。

## 五、人工快速核對清單 (unmatched 前 50 筆)

| Review ID | 年度 | 學校 | 系所 | 欄位 | 原因 | 照片 |
|---|---|---|---|---|---|---|
| p75:159821989aad187e | 111 | 001 | 001042 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 111_001.png |
| p75:c48c5ce4c40338e1 | 111 | 001 | 001052 | raw_fields.filter_2 vs ocr_filter_2 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 111_001.png |
| p75:8246c289ce8dccb9 | 112 | 001 | 001052 | raw_fields.filter_2 vs ocr_filter_2 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 112_001.png |
| p75:eef6a19d95dcb42d | 113 | 001 | 001052 | raw_fields.filter_2 vs ocr_filter_2 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 113_001.png |
| p75:1598c64e1c108ac6 | 111 | 001 | 001062 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 111_001.png |
| p75:5093b4a57e966995 | 112 | 001 | 001062 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 112_001.png |
| p75:d83297af77adf36d | 113 | 001 | 001062 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 113_001.png |
| p75:2826dfb23ac41ddf | 111 | 001 | 001072 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 111_001.png |
| p75:23cbd31c4b0bc810 | 112 | 001 | 001072 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 112_001.png |
| p75:e6f335f2e5fa01ae | 113 | 001 | 001072 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 113_001.png |
| p75:cace0c3283983a61 | 111 | 001 | 001082 | raw_fields.filter_2 vs ocr_filter_2 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 111_001.png |
| p75:7917714f9287e264 | 111 | 001 | 001082 | raw_fields.filter_3 vs ocr_filter_3 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 111_001.png |
| p75:5256a7f72d19dd01 | 112 | 001 | 001082 | raw_fields.filter_2 vs ocr_filter_2 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 112_001.png |
| p75:99418e239efcb172 | 112 | 001 | 001082 | raw_fields.filter_3 vs ocr_filter_3 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 112_001.png |
| p75:6e3a64d531177a3b | 112 | 001 | 001082 | raw_fields.filter_2 vs ocr_filter_2 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 112_001.png |
| p75:120fb4d9cc571570 | 112 | 001 | 001082 | raw_fields.filter_3 vs ocr_filter_3 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 112_001.png |
| p75:1d41be8e5f0b0d7d | 113 | 001 | 001082 | raw_fields.filter_2 vs ocr_filter_2 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 113_001.png |
| p75:5dd3856052fe6187 | 113 | 001 | 001082 | raw_fields.filter_3 vs ocr_filter_3 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 113_001.png |
| p75:711b18cf9b6b84bb | 113 | 001 | 001082 | raw_fields.filter_3 vs ocr_filter_3 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 113_001.png |
| p75:26676cc46624c7e9 | 111 | 001 | 001092 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 111_001.png |
| p75:5f9cf0d1e4170aed | 111 | 001 | 001092 | raw_fields.filter_2 vs ocr_filter_2 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 111_001.png |
| p75:bd9ae1e2f7c9bfca | 112 | 001 | 001092 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 112_001.png |
| p75:e98055e801c2ab8c | 112 | 001 | 001092 | raw_fields.filter_2 vs ocr_filter_2 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 112_001.png |
| p75:326bdae96cff81e1 | 113 | 001 | 001092 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 113_001.png |
| p75:51a113e1a5576696 | 113 | 001 | 001092 | raw_fields.filter_2 vs ocr_filter_2 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 113_001.png |
| p75:b18520293a42561e | 111 | 001 | 001102 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 111_001.png |
| p75:cc6f0ebf13b2f65a | 111 | 001 | 001102 | raw_fields.filter_2 vs ocr_filter_2 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 111_001.png |
| p75:f7978290d65bb2fe | 112 | 001 | 001102 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 112_001.png |
| p75:9899a12041d1de9c | 112 | 001 | 001102 | raw_fields.filter_2 vs ocr_filter_2 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 112_001.png |
| p75:713ad9d8ae2a5b4b | 113 | 001 | 001102 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 113_001.png |
| p75:1892bd2ef77631b5 | 113 | 001 | 001102 | raw_fields.filter_2 vs ocr_filter_2 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 113_001.png |
| p75:4444701afd7e4741 | 111 | 001 | 001112 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 111_001.png |
| p75:6dce841b28351c14 | 111 | 001 | 001112 | raw_fields.filter_2 vs ocr_filter_2 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 111_001.png |
| p75:9b94b5ce50f53c1c | 112 | 001 | 001112 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 112_001.png |
| p75:ea511efbf7b3c4ca | 112 | 001 | 001112 | raw_fields.filter_2 vs ocr_filter_2 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 112_001.png |
| p75:ef3bed9fb3b4b932 | 113 | 001 | 001112 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 113_001.png |
| p75:52174a15e2c22364 | 113 | 001 | 001112 | raw_fields.filter_2 vs ocr_filter_2 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 113_001.png |
| p75:859164185e127403 | 111 | 001 | 001122 | raw_fields.filter_3 vs ocr_filter_3 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 111_001.png |
| p75:29a1df257289a2d4 | 111 | 001 | 001122 | raw_fields.filter_4 vs ocr_filter_4 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 111_001.png |
| p75:4464a3022e54d33e | 112 | 001 | 001122 | raw_fields.filter_3 vs ocr_filter_3 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 112_001.png |
| p75:dfb6dac4ab55828e | 112 | 001 | 001122 | raw_fields.filter_4 vs ocr_filter_4 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 112_001.png |
| p75:262114fde7466016 | 113 | 001 | 001122 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 113_001.png |
| p75:45c637548d63c128 | 113 | 001 | 001122 | raw_fields.filter_2 vs ocr_filter_2 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 113_001.png |
| p75:1e0b8cc7a1282cb4 | 113 | 001 | 001122 | raw_fields.filter_3 vs ocr_filter_3 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 113_001.png |
| p75:c0a6639276b37f4d | 111 | 001 | 001142 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 111_001.png |
| p75:5104004d8fb05c11 | 111 | 001 | 001142 | raw_fields.filter_3 vs ocr_filter_3 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 111_001.png |
| p75:d729d9be2651dc52 | 112 | 001 | 001142 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 112_001.png |
| p75:2f2e855118c54cba | 112 | 001 | 001142 | raw_fields.filter_3 vs ocr_filter_3 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 112_001.png |
| p75:c0b716a05ca11f19 | 113 | 001 | 001142 | raw_fields.filter_1 vs ocr_filter_1 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 113_001.png |
| p75:bd35cc095ad0e085 | 113 | 001 | 001142 | raw_fields.filter_3 vs ocr_filter_3 | 規則資料確認系所存在於該年度，但 p610 候選集無該系所 rowLocation 座標，無法定位至具體資料列 | 113_001.png |

完整結果請見 `data/research/p79/p79-ocr-locate-report.json`。
