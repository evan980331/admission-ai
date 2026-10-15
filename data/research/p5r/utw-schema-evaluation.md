# Schema 評估（P4.5 工作五；提案 only，零 migration、零寫入）

## 圖片需求（工作四，依覆蓋矩陣）

- UTW 已取得且語意大致已知：008 filer 欄全定義；14 列 CAC 已驗證。
- UTW 已取得但待驗證：008 其餘 27 列＋他校 114 列約 2030 列（2072−42；皆 `utw_only` 起跳）。
- UTW 缺值需 CAC／人工補：008422 型空白列（已知 1；全表 181 空名額／208 空門檻，
  交集未知不估）；111–113 全年（UTW 無表）；114 UTW 缺列。
- 無法合法取得：CAC 批量（政策封鎖）；其餘待授權。
- 结论：不需 64×N 預設；需求＝2030＋111–113（母體未知）列候選驗證＋缺值補齊，
  圖片僅為缺值／無驗證列的最後手段。

## `historical_screening_rules` 是否足夠

对照契約 9 項：年度✓／校系組別✓（department_code）／順序✓（sequence_no）／
原始＋標準化✓（raw_text＋型別欄）／門檻語意✓（requirement／threshold 分欄）／
URL＋類型＋SHA✓（source_id＋file_sha256）／解析器＋時間△／驗證狀態✓／
人工＋差異✓。缺口僅二：缺 `acquired_at`、`verified_at` 時間欄（契約要求
「取得時間及驗證時間」）。修正案：增二欄，餘不動。

## 既有表沿用判定

- `historical_results`（結局計數）：UTW／CAC 報表皆不提供 admitted/waitlisted；
  不動、不混用（沿用 P4.4-D 規則層／結果層分離）。
- `departments`／`schools`／`admission_programs`／`data_sources`（五級 tier 已備）／
  `data_import_runs`：沿用；`j` 碼不得寫入 departments（CAC 碼系外）。
- 匯入設計（未執行）：候選→（UTW/CAC 雙源＋tier 標記）→ frozen GT→
  `historical_screening_rules` 冪等寫入（UNIQUE 年系管道科目順位）；
  `estimated`／`missing_unknown` 永不入訓練視圖（`isTrainable=false` 測試鎖定）。
