/**
 * Regression test — 116 APCS parser 修復（laneC 草案整理版，桌面一鍵包 2026-12-31）
 * 放置位置（桌面 repo）：tests/application116-apcs-parser.test.ts
 * 前置：桌面提供 116 APCS 組/資安組 detail HTML 樣本至
 *   tests/fixtures/official/application116/detail/116_<code>.htm
 *   （至少 1 APCS 組，如 001592；1 資安組，取 skipped.apcs 清單中
 *    系名含「資安組」者；1 非 APCS 對照，如 001012）
 * 現況：repo 內無 116 detail HTML（data/raw 被 gitignore），本草案中
 *   fixture 依賴的 case 在桌面補樣本前會 skip；合成 HTML case 可先跑，
 *   鎖定「時程表不得誤入 apcs」的 guard 行為。
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseDetailHtml } from "../src/data/importers/official/application115/detail/parser";

const FIX = path.join(process.cwd(), "tests/fixtures/official/application116/detail");
const has = (f: string) => fs.existsSync(path.join(FIX, f));
const parse116 = (code: string) =>
  parseDetailHtml(fs.readFileSync(path.join(FIX, `116_${code}.htm`), "utf8"), {
    sourceUrl: `https://www.cac.edu.tw/apply116/system/ColQry_116ApplyxForStudent_F75reOza/html/116_${code}.htm?v=1.0`,
    academicYear: 116,
  });

const SCHEDULE_SUBJECTS = ["第一階段", "第二階段", "指定項目甄試費", "甄試費"];
const APCS_SUBJECT_RE = /程式設計(觀念題|實作題)/;

describe("116 APCS parser regression", () => {
  it.skipIf(!has("116_001592.htm"))("APCS 組：apcs.items 為 APCS 科目，檢定級分/倍率有值", () => {
    const { record, issues } = parse116("001592");
    expect(record).not.toBeNull();
    expect(record!.apcs).not.toBeNull();
    expect(record!.apcs!.items.length).toBeGreaterThanOrEqual(1);
    for (const item of record!.apcs!.items) {
      expect(item.subject).toMatch(APCS_SUBJECT_RE);
      expect(SCHEDULE_SUBJECTS).not.toContain(item.subject);
      // requirement 應為級分（如「4級」）或 null，不得為日期/金額
      if (item.requirement !== null) expect(item.requirement).toMatch(/級/);
      if (item.multiplier !== null) expect(item.multiplier).toBeGreaterThan(0);
    }
    expect(issues.filter((i) => i.level === "error")).toEqual([]);
  });

  it.skipIf(!has("116_001012.htm"))("非 APCS 組對照：apcs 為 null（不誤抓時程表）", () => {
    const { record } = parse116("001012");
    expect(record).not.toBeNull();
    expect(record!.apcs).toBeNull();
  });

  // 合成負例：APCS marker 存在但內嵌表實為甄試時程（116 candidate 現況重現）。
  // 修復後 parser 必須拒絕把時程列寫入 apcs.items（回 null 或空 items + warning），
  // 不得產出 subject=第一階段/第二階段/指定項目甄試費 的 apcs 列。
  it("合成：時程表不得誤入 apcs（guard）", () => {
    const html = `<html><body>
      <table><tr><td bgcolor="#1A4899">國立臺灣大學<br>資訊工程學系(APCS組)</td></tr></table>
      <div id="BASIC"><table>
        <tr><td>校系代碼</td><td>001592</td></tr>
        <tr><td>招生名額</td><td>10</td></tr>
      </table></div>
      <div id="G_GRD"><table>
        <tr><td>APCS篩選方式</td><td><table>
          <tr><td>第一階段</td><td>116.03.01</td><td>--</td></tr>
          <tr><td>第二階段</td><td>116.05.15</td><td>--</td></tr>
          <tr><td>指定項目甄試費</td><td>1500</td><td>--</td></tr>
        </table></td></tr>
      </table></div>
    </body></html>`;
    const { record } = parseDetailHtml(html, { sourceUrl: "synthetic", academicYear: 116 });
    expect(record).not.toBeNull();
    const subjects = record!.apcs?.items.map((i) => i.subject) ?? [];
    for (const s of SCHEDULE_SUBJECTS) expect(subjects).not.toContain(s);
  });

  // 合成正例：標準 APCS 內嵌表（115 fixture 001592 形狀）必須照常解析，
  // 確保 guard 不誤殺合法列。115 期望值：觀念題 4級/倍率 null、實作題 4級/倍率 5。
  it("合成：標準 APCS 表照常解析", () => {
    const html = `<html><body>
      <table><tr><td bgcolor="#1A4899">國立臺灣大學<br>資訊工程學系(APCS組)</td></tr></table>
      <div id="BASIC"><table>
        <tr><td>校系代碼</td><td>001592</td></tr>
        <tr><td>招生名額</td><td>10</td></tr>
      </table></div>
      <div id="G_GRD"><table>
        <tr><td>APCS篩選方式</td><td><table>
          <tr><td>科目</td><td>檢定</td><td>篩選倍率</td></tr>
          <tr><td>程式設計觀念題</td><td>4級</td><td>--</td></tr>
          <tr><td>程式設計實作題</td><td>4級</td><td>5</td></tr>
          <tr><td>APCS說明</td><td>須參加APCS檢測</td><td></td></tr>
        </table></td></tr>
      </table></div>
    </body></html>`;
    const { record } = parseDetailHtml(html, { sourceUrl: "synthetic", academicYear: 116 });
    expect(record!.apcs!.items).toEqual([
      { subject: "程式設計觀念題", requirement: "4級", multiplier: null },
      { subject: "程式設計實作題", requirement: "4級", multiplier: 5 },
    ]);
    expect(record!.apcs!.note).toContain("APCS");
  });

  // 資安組 fixture：桌面自 skipped.apcs 61 碼挑系名含「資安組」一碼，
  // 填入 APCS_ZIAN_CODE 並複製 116_<code>.htm 至 fixtures 後自動啟用。
  const APCS_ZIAN_CODE = ""; // TODO(桌面): 填資安組系碼，如 "0xxxxx"
  it.skipIf(!APCS_ZIAN_CODE || !has(`116_${APCS_ZIAN_CODE}.htm`))(
    "資安組：apcs.items 為 APCS 科目，無時程污染",
    () => {
      const { record } = parse116(APCS_ZIAN_CODE);
      expect(record).not.toBeNull();
      expect(record!.apcs).not.toBeNull();
      for (const item of record!.apcs!.items) {
        expect(item.subject).toMatch(APCS_SUBJECT_RE);
        expect(SCHEDULE_SUBJECTS).not.toContain(item.subject);
        if (item.requirement !== null) expect(item.requirement).toMatch(/級/);
      }
    },
  );
});
