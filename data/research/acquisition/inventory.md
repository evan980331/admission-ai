# 報表與校系盤點（實算值，非引舊報告）

- 目標學年度：114（篩選報表）。目標報表總數：**未知**——repo 內無 collegeList；
  取得它需走既有 CDP 流程並經站方確認，現政策（robots Disallow:/）下記為 blocked。
- 原圖：3（001／002／008，manifest＋SHA＋canvas-readback provenance 齊；
  `origin_verified=false`，瀏覽器重編碼，不得標原始位元組已驗證）。
- OCR：3（WinRT pilot，1:1 對應）。Review UI 接入：3 報表皆可列，
  實質可用：008（42/42）、001（40/45 碼）、002（6 碼 defaults＋碎裂 borderless 除外）。
- 校系：001 manifest 45 碼（A-output 40＋GT 5 碼）；002 候選 69 列／51 碼；
  008 42 碼。缺 metadata：無（.meta.json 三份齊）。缺 hash：無。
  缺 provenance：002／001 校系名（002 名全 unresolved；001 非 GT 名為 OCR 衍生）。
- 圖片↔OCR：檔名 1:1 對應；內容對應（列錨定）僅 008 完整。
- 取得方式現況：飛行員手動 CDP canvas readback；自動化缺口＝全部
  （排隊、SHA、冪等、版本化現由 `acquire-sieve-report.ts` dry-run 規劃，
  live 一律 fail-closed）。
- 品質限制：001 頂部 5 列缺＋001402 配額爭議；002 主表體缺（6/51）；
  008 全覆蓋＋4 格爭議（已裁定）；B（PP-StructureV3）此環境不可行。
