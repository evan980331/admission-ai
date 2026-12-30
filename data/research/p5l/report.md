# P5-L 報告：008 欄位級覆核＋115 交叉評估（研究用，未入庫）

產物：`data/research/p5l/`（`review-008.csv` 4 列、`cross-year-mapping.csv` 20 列、
`gate-test-results.csv` 9/9、`strips/`  zoom 證據）。原圖 SHA 覆核一致。

## 1. 四格覆核結果（全 source_verified， method 皆為 agent zoom 判讀＋區域名）

| code.field | prefill | reviewer_value | 判定 |
|---|---|---|---|
| 008062.s1 | 國英數A自34 | 國英數A自34 | 驗證：2x 誤讀修正，prefill 對 |
| 008212.s1 | (英文+數學A)18 | (英文+數學A)18 | 驗證：2x 誤讀修正，prefill 對 |
| 008362.s1 | 國英數B30 | 國英自30 | 驗證：**prefill 錯**（幻覺數B），判圖為準 |
| 008422.eq | null | -- | 驗證：**prefill 漏**（尾欄 dash 脫落），全頁＋3x 為證 |

2 格 prefill 正確、1 格 prefill 錯值、1 格 prefill 漏值——正是覆核存在的理由；
未為湊數降低標準（008422 曾列爭議，經兩級 zoom 才定）。

## 2. 115 可交叉 vs 不可比較

- 可比（身分一致：008062／008212／008362）：name／quota／gender。quota 實變
  008212：15→20（記錄 changed，115 只證 115，不覆蓋 114）。
- 008422：115 同碼已是**半導體產業學士學位學程**→全欄 `identity_unresolved`，
  同碼跨年歸戶的禁令實證。
- s1／eq：`not_comparable`（分則無篩選結果分數與超額記號）——三格 s1 爭議
  115 幫不上忙，只能靠圖。

## 3. 匯入候選集合

**首次非空：恰 4 格**（上表）。正式匯入仍需授權，未執行、未寫 DB。

## 4. 測試

- P5-L gates 9/9（含 114/115 隔離：reviewer 值無 115 專屬值）。
- P5-K gates 21/21（重跑，見下）；P5-J 比較器 15/15（重跑，見下）。

## 5. 未動證明／阻塞／下一步

- 正式 DB／程式／migration 零變更；P5-F–K／GT／原圖未改；未 commit。
- 阻塞：008 其餘 80 格仍 machine_agreed（無獨立源）；001 爭議未動；114 分則仍缺。
- 下一步：008422 尾欄 dash 脫落模式回查他表（是否系統性）；115 分則對 008 全表做策略 B 交叉（先可比欄）。
