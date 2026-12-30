/**
 * P12.1 異常去重模組
 *
 * 將 batch-01-report.json 的 reviewEntries 去重：
 * - 相同 image+departmentCode+fieldName+status 且 candidateValue 相同 → 視為重複執行，只保留一筆
 * - 相同 image+departmentCode+fieldName+status 但 candidateValue 不同 → 合併為同一審查項目，列出所有候選值及來源
 * - 不同 fieldName 或不同 departmentCode → 拆成獨立審查項目（不可誤刪）
 *
 * 輸出：data/research/p12-ocr/batch-01-dedup.json
 */
import fs from "node:fs";
import path from "node:path";

const REPORT = "data/research/p12-ocr/batch-reports/batch-01-report.json";
const P86 = "data/research/p86-pipeline/historical_p86-2026-11-03T14-27-44-232Z.json";
const OUT = "data/research/p12-ocr/batch-01-dedup.json";

function readableDescription(e) {
  const status = e.status;
  const field = e.fieldName;
  const orig = e.originalValue;
  const cand = e.candidateValue;
  if (status === "value_conflict") {
    let detail = "";
    if (orig != null && cand != null && String(orig) !== String(cand)) {
      detail = `，OCR 原始值 ${JSON.stringify(orig)} 與參考候選值 ${JSON.stringify(cand)} 不一致`;
    } else if (orig != null) {
      detail = `，OCR 辨識值 ${JSON.stringify(orig)} 與 P8.6 參考值衝突`;
    } else {
      detail = "，與 P8.6 參考值衝突";
    }
    return `欄位 ${field}${detail}，須人工判斷孰正孰誤。`;
  }
  if (status === "ocr_failed") {
    return `欄位 ${field} OCR 信心過低（${e.confidence == null ? "未知" : e.confidence}），無法可靠辨識原始內容（原始值：${orig == null ? "無" : JSON.stringify(orig)}），須人工確認。`;
  }
  if (status === "missing") {
    return `欄位 ${field} 未辨識出內容（原始值為空）。若原圖確實有內容則屬漏抓；若原圖本身空白／不適用，則不需處理。`;
  }
  if (status === "misidentification") {
    return `欄位 ${field} 可能誤譯，原始值 ${orig == null ? "無" : JSON.stringify(orig)}，須人工確認。`;
  }
  return `欄位 ${field} 異常（${status}）。`;
}

function main() {
  const rep = JSON.parse(fs.readFileSync(REPORT, "utf8"));
  const ents = (rep.reviewEntries || []).filter(
    (e) => e.status === "value_conflict" || e.status === "ocr_failed",
  );
  console.log("輸入 true-anomaly 筆數:", ents.length);

  // Enrich from P8-6 (schoolName, departmentName, sha256)
  const p86 = JSON.parse(fs.readFileSync(P86, "utf8")).records || [];
  const byFile = {};
  p86.forEach((r) => {
    byFile[r.fileName] = r;
  });
  const enrich = (e) => {
    const rec = byFile[`${e.image}.png`];
    if (!rec) return {};
    const d = rec.departments.find((x) => x.code === e.departmentCode);
    return {
      schoolName: rec.schoolName || null,
      departmentName: d ? d.name : null,
      imageSha256: rec.sha256 || null,
    };
  };

  // Group by image+departmentCode+fieldName+status
  const groups = {};
  ents.forEach((e) => {
    const k = `${e.image}||${e.departmentCode}||${e.fieldName}||${e.status}`;
    if (!groups[k]) groups[k] = [];
    groups[k].push(e);
  });

  const items = [];
  let dupRemoved = 0;
  let merged = 0;

  for (const [k, group] of Object.entries(groups)) {
    if (group.length === 1) {
      items.push(group[0]);
      continue;
    }
    // Multiple entries for same field+status
    const byValue = {};
    group.forEach((e) => {
      const vk = JSON.stringify(e.candidateValue);
      if (!byValue[vk]) byValue[vk] = [];
      byValue[vk].push(e);
    });
    const valueKeys = Object.keys(byValue);
    if (valueKeys.length === 1) {
      // True duplicate: same value, keep first
      dupRemoved += group.length - 1;
      items.push(group[0]);
    } else {
      // Multiple different candidate values -> merge into one item
      merged += 1;
      const mergedEntry = { ...group[0] };
      mergedEntry.candidateValues = valueKeys.map((vk) => {
        const es = byValue[vk];
        return {
          value: es[0].candidateValue,
          confidence: es[0].confidence,
          source: es.length > 1 ? `重複出現 ${es.length} 次（同值）` : "OCR 欄位解析",
          occurrences: es.length,
        };
      });
      mergedEntry._mergedFrom = group.length;
      mergedEntry._duplicateCount = group.length - 1;
      items.push(mergedEntry);
    }
  }

  console.log("去重後審查項目:", items.length);
  console.log("重複移除（同值）:", dupRemoved, "筆");
  console.log("多候選值合併:", merged, "個項目");

  // Build readable, review-ready records
  const now = new Date().toISOString();
  const records = items.map((e) => {
    const env = enrich(e);
    const image = e.image; // '111_001'
    const imagePath = `D:\\落點\\data\\raw\\official\\111\\apply-sieve\\report\\${image}.png`;
    const candidateValues = e.candidateValues || [
      { value: e.candidateValue, confidence: e.confidence, source: "OCR 欄位解析", occurrences: 1 },
    ];
    const allValues = candidateValues.map((c) => c.value).filter((v) => v != null);
    const hasRealConflict =
      allValues.length > 1 ||
      (e.originalValue != null && !allValues.includes(e.originalValue));
    return {
      candidateId: `p12-b1|${e.image}||${e.departmentCode}||${e.fieldName}||${e.status}`,
      identityKey: `111|${e.schoolCode}|${e.departmentCode}|${e.fieldName}`,
      academicYear: 111,
      schoolCode: e.schoolCode,
      schoolName: env.schoolName,
      departmentCode: e.departmentCode,
      departmentName: env.departmentName,
      programType: "application",
      fieldName: e.fieldName,
      anomalyStatus: e.status,
      anomalyDescription: readableDescription(e),
      originalValue: e.originalValue,
      candidateValues,
      hasRealConflict,
      confidence: e.confidence || null,
      reviewReasons: e.reasons || [e.status],
      needsReview: true,
      image: image,
      imagePath,
      rawImagePath: imagePath,
      rawImageSha256: env.imageSha256,
      sourceFile: imagePath,
      parserVersion: "p12.1-batch-ocr-v1.0.0",
      research_only: true,
      dataVersion: "p12-batch1-dedup-v1",
      datasetStatus: "needs_review",
      createdAt: now,
      _dupInfo: e._mergedFrom
        ? { mergedFrom: e._mergedFrom, duplicateRemoved: e._duplicateCount }
        : null,
      p86Reference: env.departmentName ? { quota: null, gender: null } : null,
    };
  });

  fs.writeFileSync(OUT, JSON.stringify({ generatedAt: now, total: records.length, records }, null, 2) + "\n");
  console.log("寫入", OUT, "共", records.length, "筆");
  return records;
}

main();
