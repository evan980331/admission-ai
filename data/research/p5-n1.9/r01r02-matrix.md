# R01／R02 規格—實作對照（P5-N1.9）

既有定義（`scripts/p5o-audit.py`）：R01＝列尾連續 null＋前值→`tail_null_review_required`
（只覆核不補值）；R02＝`-–`→`suspicious_dash_glyph`（永不改寫）。

| 項 | 規格 | 實作 | 測試 | 缺口／人工條件 |
|---|---|---|---|---|
| R01 觸發 | 尾 null＋前值 | p5o-audit 全表 runner | p5o-test 37 格全命中＋負控 | 中段 null 不觸發（設計）；需 zoom 裁定才結案 |
| R02 標示 | `-–` 留原值 | 同上 | 6 格命中＋`--`零誤報 | 需人工確認是否真為 `--` |
| 原始不可覆寫 | 唯讀來源 | runner 只寫 p5o/；review store 另存歷史 | hash/mtime 測試 | — |
| 人工／來源分離 | 狀態分軸 | 六態＋review 四態分開 | P5-K 21/21 | review UI 未顯示 R01/R02 旗（**缺口**：審查時看不見審計旗，須人工另查 audit-results.csv） |
| 一致≠正確 | 互比不升級 | N1.1 不變式測試 | 全過 | — |
| 未驗證不入庫 | 閘門 | P5-K gates | 21/21 | — |
| 缺失語義 | 六態 | classify() | R03 | Gemini 零 null 通道（引擎外風險，已記錄） |
| 跨年不合併 | 身分閘 | P5-J／K | 全過 | — |
| 無座標不虛構 | null＋明示 | UI「無座標」＋store null | 靜態＋curl | cell 級全 null 是現狀，不是缺陷隱瞞 |

**需人工確認**：一切 R01 命中格的結案；R02 格的真值；review UI 整合審計旗（改動提案，
本階段只記錄不實作）。
