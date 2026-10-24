# 資料品質待解決事項清單（2026-10-24）

> 唯讀盤點，未修改正式資料。所有問題採 P0/P1/P2 分級。
> 嚴重度定義：P0 = 可能造成錯誤資格判定或嚴重資料污染；P1 = 核心資料缺漏；P2 = 品質改善與維護性。

## P0：可能造成錯誤資格判定或嚴重資料污染

| ID | 問題 | 範圍 | 數量 | 證據 | 下游影響 | 建議修復 | 前置條件 | 人工確認 |
|----|------|------|------|------|---------|---------|---------|---------|
| P0-1 | `item_type` 全 NULL，無法區分甄試項目類型 | 115 年 | 4178/4200 | `second_stage_items.item_type` 全 NULL；分類器規則 IT-01..05 已實作但未寫入 DB | 二階項目無法分類為 interview/review/written/practical/portfolio，影響後續分析 | 建立證據驗證流程後回填；`other` 92 筆需人工複核 | classification_evidence 表（migration 008）；evidenceVerified 獨立驗證步驟 | 是（other 92 筆） |
| P0-2 | `second_stage_weight` 全 NULL | 115 年 | 2207/2207 | `department_admissions.second_stage_weight` 全 NULL | 二階整體權重無法查詢 | 語意正確（個別 weight 在子表），非缺陷，無需修復 | — | 否 |
| P0-3 | `screening_ratio_1/2/3` 全 NULL | 115 年 | 2206/2207 | `department_admissions.screening_ratio_*` 全 NULL | 一階超篩倍率無法結構化查詢 | 語意正確（明細頁為每科倍率，非 aggregate ratio），非缺陷 | — | 否 |
| P0-4 | `screening_score_1/2/3` 全 NULL | 115 年 | 2207/2207 | `department_admissions.screening_score_*` 全 NULL | 一階超篩分數無法查詢 | 語意正確，非缺陷 | — | 否 |
| P0-5 | `source_url` 1 筆 NULL | 114 年 TEST | 1 | `department_admissions.source_url` 1 筆 NULL（TEST-CS 種子） | 測試資料追溯缺漏 | research_only 種子，非正式缺漏，無需修復 | — | 否 |
| P0-6 | `data_sources` 4 筆缺追溯欄位 | — | 4 | `data_sources` 4 筆 official 缺 `retrieved_at`/`parser_version`/`source_url` | 來源追溯不完整，無法審計 | 人工補追溯欄位，不可虛構網址/雜湊/時間 | 人工確認可信來源 | 是 |

## P1：核心資料缺漏或無法可靠支援功能

| ID | 問題 | 範圍 | 數量 | 證據 | 下游影響 | 建議修復 | 前置條件 | 人工確認 |
|----|------|------|------|------|---------|---------|---------|---------|
| P1-1 | 1 admission 無 SSI（second_stage_items） | 115 年 | 1 | `department_admissions` LEFT JOIN `second_stage_items` 為空 | 該系組無二階項目資訊，影響完整性 | 人工確認該系組是否確實無二階項目，或補漏解析 | 原始簡章頁人工核對 | 是 |
| P1-2 | 7 admissions 無 SSR（screening_subject_rules） | 115 年 | 7 | `department_admissions` LEFT JOIN `screening_subject_rules` 為空 | 該系組無一階檢定規則 | 人工確認是否為純術科系（如 008432/009432），或補漏解析 | 原始簡章頁人工核對 | 是 |
| P1-3 | 2142 admissions 無 tech screening | 115 年 | 2142 | `department_admissions` LEFT JOIN `tech_screening_groups` 為空 | 術科系無法識別 | 建立 tech 適用性分類（applicable/not_applicable/unknown/needs_review） | 原始版面判定術科系 | 是（部分） |
| P1-4 | 65 tech items multiplier NULL | 115 年 | 65 | `tech_screening_items.multiplier` 65 筆 NULL | 術科項目倍率缺漏 | 逐筆確認是否為來源缺值/不適用/解析缺陷 | 原始版面人工核對 | 是 |
| P1-5 | Big5 mojibake in `departments.name` | 115 年 | 全域 | Neon `departments.name` 含 Big5 誤讀（如 `中�??�學�?`） | 校系名稱不可靠，影響跨年映射與搜尋 | 重新從 UTF-8 原始 htm 解析並修正，或保留為已知缺陷 | 原始 htm 檔案仍在 | 是（大量） |
| P1-6 | README 範圍描述過時（10 校 vs 64 校） | docs | — | README 說「10 校 496 筆」，實際 DB 64 校 2206 筆 | 讀者誤解專案範圍 | 更新 README 與 plan.md 說明 | — | 否 |

## P2：品質改善與維護性問題

| ID | 問題 | 範圍 | 數量 | 證據 | 下游影響 | 建議修復 | 前置條件 | 人工確認 |
|----|------|------|------|------|---------|---------|---------|---------|
| P2-1 | `special_requirements` 6 種 × 2206 可能為 placeholder 全填 | 115 年 | 2206 | 6 個 kind 各 2206 筆，可疑為全填 | 特殊資格（性別/外加/離島/視力）正確性無法保證 | 人工抽查驗證，確認每種 kind 是否對該系組適用 | 原始簡章頁人工核對 | 是（抽查） |
| P2-2 | 114 年僅 TEST 1 筆，無正式歷史資料 | 114 年 | — | `department_admissions` 114 年僅 1 TEST 筆 | 無法進行跨年比對與回測 | 來源登錄、人工下載 CAC 頁面（受 robots 限制）、或等待授權 | 人工下載授權 | 是 |
| P2-3 | 跨年度映射僅研究層，未入 DB | — | — | `rekey-002.json` 等研究檔，DB 無映射表 | 跨年分析可能錯配（代碼重編如 002452→002382） | 建立 `program_identifier_mappings` 表，人工確認後入 DB | 人工確認映射 | 是 |
| P2-4 | 111–113 年本地零檔 | 111–113 | — | `data/raw` 111–113 零檔，僅第三方斷言 | 無法驗證歷史資料，母體未知 | 來源登錄、缺口報告、等待授權或人工提供原檔 | 授權或人工提供 | 是 |
| P2-5 | `*` 語義未完全解決（圖例待查） | 111–115 | — | `filter_excess` ↔ `eq=*` 語義未解 | 超篩發生判斷不確定 | 取得 CAC 報表圖例原文，人工確認 | CAC 授權 | 是 |
| P2-6 | `j` 碼 59 組語義未明 | 114 UTW | 59 | UTW-114 TSV 含 59 個 j 碼 | 技專體系代碼無法解析 | 尋找 j 碼說明文件，或標記為技專體系排除 | 文件來源 | 是 |

## 已隔離（不屬本清單，已記錄）

| ID | 問題 | 處置 |
|----|------|------|
| ISO-1 | 正式 store `008012:2→?????` 疑為測試污染 | 已隔離（`quarantine-008012-2.md`），未刪，GT/比對/匯入排除該 key |
| ISO-2 | `null→--` 語義缺口（舊紀錄） | 已修 `store.ts` 新提交守衛，舊證據保留 |
| ISO-3 | `1,843 → 1,795` 列數差異無法重建 | `data/processed/` 未進 git，記為 `unresolved_provenance_gap`，不補故事 |

## 下一階段優先順序（依風險與依賴）

1. **P0-1**：建立 `evidenceVerified` 獨立驗證流程，對 4096 筆分類器命中項目執行證據驗證，再決定回填
2. **P0-6**：補 `data_sources` 4 筆追溯欄位（人工，不可虛構）
3. **P1-1/P1-2**：人工核對 1 筆無 SSI、7 筆無 SSR 的系組
4. **P1-3**：建立 tech 適用性分類，區分 2142 無 tech 中的不適用 vs 缺漏
5. **P1-4**：逐筆確認 65 筆 tech items multiplier NULL 的語意
6. **P2-3**：建立跨年度映射表，人工確認 rekey 提案（33 筆 + 11 筆高風險）
7. **P2-4**：111–113 年來源登錄，明確記錄可取得與不可取得的原因
