# AI 稽核獨立複驗彙總 + 修復計劃（2026-12-31）

唯讀複驗，未改 DB。四線報告：ai-audit-verify-lane1-116.md、lane2-ocr.md（220 列逐格、零重疊新樣本）、lane2b-ocr.md（113/114 內容級逐格 104+7 列）、lane3-apcs.md。證據裁切：reports/audit-verify-crops/（220 檔）、audit-verify-crops2/（39 檔）。

## 判定總表

| 項目 | 判定 | 修正 |
|---|---|---|
| 1. 116 READY 對齊錯位 | **確認 critical，規模低估約 2.8 倍** | 機制修正：非 parser 位移，是系名/identity 沿用 115 未隨官方代碼重編更新 |
| 2. OCR 誤收 | **確認核心，點估計修正** | pending 與 accepted general 同級約四至五成列帶錯；「accepted 比 pending 差」不成立 |
| 3. APCS 假資料 | **三項全確認，數字精確** | PARTIAL 非 APCS 語意計 23 列（非 24） |
| 中度：裸 code join | 確認精確 | app 無實際裸 join，屬潛在陷阱 |
| 中度：116 一階權重 null | 確認精確 | second_stage_weight 全表 4,644 全 null |
| 中度：placement 雙計 | 機制確認、範圍修正 | 非重複列是術科子組；實際爆發點 8 組/131 列，刪組會丟真資料 |

## 1. 116 identity 錯位（確認，規模更大）

新證據：repo 內官方 116 索引採集檔（2,240 列）全量對帳。

- 系名不符 1,112/2,240（49.6%），READY 1,080/2,100（51.4%），52/64 校；僅 12 校全符。
- 名額與索引相符 2,237/2,240（99.9%）、source_url 代碼 2,162/2,162 相符 → parser 位移推翻，detail 對官方代碼正確，錯的只有代碼→系名對照。
- 真實名額變動推翻：系名相符列名額比≥3 僅 0.29%，不符列 35.0%。
- detail 78：同名新代碼 48（舊碼列 READY 47＋PARTIAL 1，修正原報告）／拆組新組 17／全新 13。
- **應降級 READY 1,081/2,100（51.5%）**；系名名額皆符 READY 僅 1,019；department_id 跨年配對 51.4% 實為不同系，identity 重建前跨年比較無效。
- 限制：索引為人工採集檔（名額 99.9% 交叉支持，未即時連官方再驗）；115 系名正確性未獨立對帳。

## 2. OCR 內容級逐格複驗（確認）

兩線新樣本共 324+ 列逐格對原圖：

- pending 列級錯誤 48.8%（lane2）/45.8%（lane2b 113-114）；accepted general 43.8%/56.2%；合併估計同級約四至五成（外推 pending ≈2,542、accepted general ≈1,173 列帶錯）。114 年 51.9% 明顯爛於 113 年 32.7%。
- 逐欄：dept_code 近 0 錯；chk 漏值為主（11/11 全漏，chk_chinese 熱區）；mul 漏值主型；tiebreak 假陽性 general 約 15.6%/列、假陰性 0（DB 星號列假陽率 22.5–27.0%）；dept_name_ocr 錯誤 46.2%（other 93.8%）；instrument 亂碼（薩克斯管→了莽克斯管等）。
- 爛讀模式：漏值（chk/mul）＞tie 星號假陽＞形近誤讀（10→16、9→0、quota 尾數漏）＞sieve 科目漏字/數字黏連（國文196←國文10）＞系名亂碼。表頭當資料樣本 0 列；整列錯位未見。
- 母體全查新證：quota=0 共 8 列 8/8 全錯（9→0）；APCS gender=女 6 列 6/6 全錯；mul_combo=16 共 7 列 7/7 全錯（科目欄 16 多真值不可批次改）。
- 結論：general 約 7,854 列須整列重驗 chk/mul/tiebreak；重驗前 mul null/chk `--` 不得解讀為無要求、tiebreak_star 不可用於超額篩選、flagged=0 ≠ 正確。

## 3. APCS（全確認）

- apcs_requirements 387 列全屬 115，subject 只有六種表頭各 63 列＋9 列資安系名；APCS 關鍵字命中 0；multiplier/note 全 null。詳情頁以「APCS 篩選要求」呈現假表。
- 116 APCS 系名 56＝READY 27＋PARTIAL 29；63 宿主在 116 劈成 READY 31/PARTIAL 32，內部不一致（官方核對未做 caveat）。
- PARTIAL 61 中非 APCS/資安 24 列（語意 23），0/24 為 115 宿主。

## 中度

- 裸 code join：111–113 join 141 列中真正同系僅 21，identity 橋接 198/198 正確；程式碼無實際裸 join。
- 116 READY 2,100/2,100 first_stage_weight null 且 null_reason 未揭露；115 僅 6/2,206。
- placement：67 組/1,016 列是術科樂器子組共用 dept_code，非重複；無去重逐列計年成立，實際多重加權 8 組/131 列；應補子組鍵。

---

# 修復計劃（待裁決，未執行）

原則：每步 dry-run diff → 備份 branch 確認（p0-baseline-20261231）→ 執行 → 對帳 → checkpoint；可逆優先；官方資料未確認前不寫正式值。

## 階段 A：止血標記（不需外部資料，可立即）

1. apcs_requirements 標記禁用（COMMENT + app 詳情頁下架假表、fit-check 旗標改依系名/官方來源）；116 APCS READY 27 列降 PARTIAL+null_reason，PARTIAL 24 列非 APCS 解除誤標。
2. 116 READY 1,081 列降 PARTIAL（identity_mismatch），quality 規則 v4 納入系名對照檢查；文件數字同步。
3. OCR 使用禁令寫入契約：mul null/chk `--`/tiebreak_star 在重驗前不得解讀；placement 補子組鍵去重；裸 code join 禁用、identity 橋接 view 封裝。

## 階段 B：116 identity 重建（需官方確認）

1. BLOCKED 待官方 116 索引再驗（連官方核對採集檔 2,240 列）；確認後以索引重建 departments 系名對照與 department_year_identity（2,162 列 detail 可挽救，不需重抓）。
2. detail 78 補抓（桌面 CDP，BLOCKED 桌面）；名額不符 3 列（011352/013012/015012）個別複核。
3. 重建後 quality 重新判定，對帳 READY/PARTIAL 分布；跨年比較恢復有效。

## 階段 C：OCR general 重驗（程式+AI 分批）

1. 先修確定性爛讀：quota=0（8 列）、APCS gender=女（6 列）、mul_combo=16（7 列）逐列原圖確認後修正（dry-run）。
2. general 7,854 列 chk/mul/tiebreak 整列重驗：改進管線（chk 標字偵測、mul 漏值召回、tie 星號去假陽）→ 全量重跑 → 與現值 diff → AI 分批逐格複核 diff 列 → 回寫。114 年優先。
3. dept_name_ocr/instrument 以官方系名對照回填或標不可用，不保留亂碼。
4. 重驗後重新抽樣驗收（目標列級錯誤 <5%），未達標欄位維持禁令。

## 階段 D：權重與子表

1. 116 一階權重來源盤點（桌面 detail HTML，BLOCKED 桌面）；second_stage_weight 全 null 口徑文件化或補齊。
2. review_requirements 結構欄與 notices 雙真源收斂；schools location/type 補官方資料。

## 回滾

每階段 DB 寫入前建新備份 branch；UPDATE 保留 before 值表（audit 表）可逐列還原；quality 降級可由規則重跑還原；app 變更經 git revert。
