/**
 * P6.1 Encoding tests — 004332 double-UTF-8 encoding repair.
 *
 * Covers:
 * 1. UTF-8 正常資料 (normal UTF-8 data)
 * 2. Big5／CP950 正常資料 (Big5/CP950 encoded data)
 * 3. 錯誤 charset 宣告 (wrong charset declaration)
 * 4. 無法判斷編碼 (undetectable encoding)
 * 5. 修復不覆蓋原始檔 (repair does not overwrite original)
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { describe, it, expect } from "vitest";
import { parseDetailHtml } from "@/data/importers/official/application115/detail/parser";
import { validateDetail } from "@/data/importers/official/application115/detail/validator";

const FIXTURE_DIR = path.join(process.cwd(), "tests", "fixtures", "p6-encoding");
const REPAIR_DIR = path.join(
  process.cwd(),
  "data",
  "processed",
  "official",
  "116",
  "application",
  "encoding-repair",
);

// ---------- helpers ----------

function writeFixture(name: string, content: string | Buffer): string {
  fs.mkdirSync(FIXTURE_DIR, { recursive: true });
  const p = path.join(FIXTURE_DIR, name);
  fs.writeFileSync(p, content);
  return p;
}

function sha256(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

/**
 * Simulate double UTF-8 encoding correctly:
 * 1. Original text → UTF-8 bytes
 * 2. Those bytes interpreted as Latin1 → mojibake string
 * 3. Mojibake string → UTF-8 bytes (double-encoded)
 */
function doubleEncodeUtf8(text: string): Buffer {
  const utf8Bytes = Buffer.from(text, "utf8"); // step 1
  const mojibake = utf8Bytes.toString("latin1"); // step 2: each byte → Latin1 char
  return Buffer.from(mojibake, "utf8"); // step 3: re-encode as UTF-8
}

/**
 * Repair double UTF-8 encoding:
 * 1. Read double-encoded bytes as UTF-8 → mojibake string
 * 2. Interpret mojibake as Latin1 → recover original UTF-8 bytes
 * 3. Decode bytes as UTF-8 → correct text
 */
function repairDoubleUtf8(doubleEncodedBuf: Buffer): string {
  const mojibake = doubleEncodedBuf.toString("utf8"); // step 1
  const recoveredBytes = Buffer.from(mojibake, "latin1"); // step 2
  return recoveredBytes.toString("utf8"); // step 3
}

// ---------- test fixture HTML (matches CAC Layout-A structure) ----------

const LAYOUT_A_HTML = `
<!DOCTYPE html>
<html><head><meta charset="utf-8"></head>
<body>
<td bgcolor="#1A4899"><font color="#FFFFFF"><b>國立成功大學<br>企業管理學系</b></font></td>
<tr id="BASIC">
<td><div align="center">
<table border="1" align="center" bgcolor="#FFFAF0" cellspacing="0" cellpadding="2">
<tr><td align=center width=190 bgcolor="#ffcccc"><font color=red>校系代碼</font></td>
<td align=center width=190 bgcolor="#ffcccc"><font color=red>004332</font></td></tr>
<tr><td align=center width=190>招生名額</td>
<td align=center width=190>15</td></tr>
<tr><td align=center width=190>性別要求</td>
<td align=center width=190>無</td></tr>
<tr><td align=center width=190>預計甄試人數</td>
<td align=center width=190>45</td></tr>
</table></div></td></tr>
<tr id="G_GRD">
<td><table>
<tr><td>國文</td><td>前標</td><td>3</td><td>*1.50</td></tr>
<tr><td>英文</td><td>均標</td><td>6</td><td>*1.00</td></tr>
</table></td></tr>
<div id="step_sd">項目：審查資料 說明：AOPQN必備</div>
<div id="step_st">1.口試</div>
<div id="step_no">1.備註</div>
</body></html>`;

describe("P6.1 — 004332 encoding repair", () => {
  it("1. UTF-8 正常資料可直接解析", () => {
    const fp = writeFixture("116_utf8-normal.htm", LAYOUT_A_HTML);
    const html = fs.readFileSync(fp, "utf8");
    const result = parseDetailHtml(html, {
      sourceUrl: "https://example.com/116_004332.htm",
      academicYear: 116,
    });
    expect(result.record).not.toBeNull();
    expect(result.record!.departmentCode).toBe("004332");
    expect(result.record!.schoolName).toBe("國立成功大學");
    expect(result.record!.departmentName).toBe("企業管理學系");
    expect(result.record!.quota).toBe(15);
  });

  it("2. 雙重 UTF-8 編碼可修復並解析", () => {
    const doubleEncoded = doubleEncodeUtf8(LAYOUT_A_HTML);
    const fp = writeFixture("116_double-utf8.htm", doubleEncoded);
    const buf = fs.readFileSync(fp);

    // Direct UTF-8 read produces mojibake (should NOT contain 校系代碼)
    const directText = buf.toString("utf8");
    expect(directText.includes("校系代碼")).toBe(false);

    // Double-decode repair
    const repairedText = repairDoubleUtf8(buf);
    expect(repairedText.includes("校系代碼")).toBe(true);
    expect(repairedText.includes("國立成功大學")).toBe(true);

    const result = parseDetailHtml(repairedText, {
      sourceUrl: "https://example.com/116_004332.htm",
      academicYear: 116,
    });
    expect(result.record).not.toBeNull();
    expect(result.record!.departmentCode).toBe("004332");
    expect(result.record!.schoolName).toBe("國立成功大學");
    expect(result.record!.departmentName).toBe("企業管理學系");
    expect(result.record!.quota).toBe(15);
  });

  it("3. 錯誤 charset 宣告不影響實際內容解析（雙重編碼可修復）", () => {
    const doubleEncoded = doubleEncodeUtf8(LAYOUT_A_HTML);
    const mojibake = doubleEncoded.toString("utf8");
    const htmlWithWrongMeta = `
<!DOCTYPE html>
<html><head><META http-equiv=content-type content="text/html;charset=utf-8"></head>
<body>${mojibake}</body></html>`;
    const fp = writeFixture("116_wrong-charset.htm", htmlWithWrongMeta);
    const buf = fs.readFileSync(fp);
    const text = buf.toString("utf8");

    // The mojibake text should NOT contain correct Chinese
    expect(text.includes("校系代碼")).toBe(false);

    // After double-decode repair, full data is recoverable
    const repairedText = repairDoubleUtf8(buf);
    expect(repairedText.includes("校系代碼")).toBe(true);

    const result = parseDetailHtml(repairedText, {
      sourceUrl: "https://example.com/116_004332.htm",
      academicYear: 116,
    });
    expect(result.record).not.toBeNull();
    expect(result.record!.departmentCode).toBe("004332");
  });

  it("4. 無法判斷編碼的資料不應崩潰解析器", () => {
    // Random high bytes that don't form valid encoding
    const randomBuf = Buffer.from([
      0x3c, 0x68, 0x74, 0x6d, 0x6c, 0x3e, // <html>
      0xff, 0xfe, 0xfd, 0xfc, // random high bytes
      0x3c, 0x2f, 0x68, 0x74, 0x6d, 0x6c, 0x3e, // </html>
    ]);
    const fp = writeFixture("116_undetectable.htm", randomBuf);
    const text = fs.readFileSync(fp, "utf8");
    expect(() => {
      parseDetailHtml(text, {
        sourceUrl: "https://example.com/116_unknown.htm",
        academicYear: 116,
      });
    }).not.toThrow();
  });

  it("5. 修復不覆蓋原始檔", () => {
    const originalPath = path.join(
      process.cwd(),
      "data",
      "raw",
      "official",
      "116",
      "application",
      "departments",
      "116_004332.htm",
    );
    const originalBuf = fs.readFileSync(originalPath);
    const originalSha = sha256(originalBuf);

    // Original SHA256 must match metadata record
    const metaPath = path.join(
      process.cwd(),
      "data",
      "raw",
      "official",
      "116",
      "application",
      "departments",
      "116_004332.htm.meta.json",
    );
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
    expect(originalSha).toBe(meta.sha256);

    // Repaired file should exist with different SHA256
    const repairedPath = path.join(REPAIR_DIR, "116_004332.double-utf8-fixed.htm");
    expect(fs.existsSync(repairedPath)).toBe(true);
    const repairedBuf = fs.readFileSync(repairedPath);
    const repairedSha = sha256(repairedBuf);
    expect(repairedSha).not.toBe(originalSha);

    // Original file must still have encoding issue (no correct Chinese)
    const originalText = originalBuf.toString("utf8");
    expect(originalText.includes("校系代碼")).toBe(false);
  });

  it("6. 實際 004332 修復後可解析且通過驗證", () => {
    const repairedPath = path.join(REPAIR_DIR, "116_004332.double-utf8-fixed.htm");
    expect(fs.existsSync(repairedPath)).toBe(true);
    const repairedText = fs.readFileSync(repairedPath, "utf8");

    const result = parseDetailHtml(repairedText, {
      sourceUrl: "https://www.cac.edu.tw/apply116/system/ColQry_116ApplyxForStudent_F75reOza/html/116_004332.htm?v=1.0",
      academicYear: 116,
    });
    expect(result.record).not.toBeNull();
    expect(result.record!.departmentCode).toBe("004332");
    expect(result.record!.schoolCode).toBe("004");
    expect(result.record!.schoolName).toBe("國立成功大學");
    expect(result.record!.departmentName).toBe("企業管理學系");
    expect(result.record!.quota).toBe(15);

    const issues = validateDetail(result.record!);
    const errors = issues.filter((i) => i.level === "error");
    expect(errors.length).toBe(0);
  });
});
