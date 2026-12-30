/** P5.6 workbench mapping UI: source-level assertions (no browser harness). */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const PAGE = path.join(process.cwd(), "src", "app", "review", "p50", "page.tsx");
const readPage = () => fs.readFileSync(PAGE, "utf8");

describe("mapping editor UI", () => {
  it("shows system/report codes separately with an editable report code", () => {
    const t = readPage();
    expect(t).toMatch(/系統任務代碼/);
    expect(t).toMatch(/目前報表代碼/);
    expect(t).toMatch(/新報表代碼/);
    expect(t).toMatch(/系統任務 ID 不因改報表代碼而變/);
    expect(t).toMatch(/setMapCode\(curReportCode\)/);
  });
  it("offers confirm-map, amend-map with summary, revert and retain-pending", () => {
    const t = readPage();
    expect(t).toMatch(/確認目前映射/);
    expect(t).toMatch(/預覽摘要/);
    expect(t).toMatch(/確認送出/);
    expect(t).toMatch(/還原/);
    expect(t).toMatch(/保留待審/);
    // Revert is client-local: no fetch in the revert path.
    const revertBlock = t.slice(t.indexOf("const revertMap"), t.indexOf("const retainPending"));
    expect(revertBlock).not.toMatch(/fetch/);
    // Retain-pending writes nothing: advance without a submit POST.
    const retainBlock = t.slice(t.indexOf("const retainPending"));
    const retainEnd = retainBlock.indexOf("}, [advance, key]);");
    const retainBody = retainBlock.slice(0, retainEnd);
    expect(retainBody).toMatch(/advance/);
    expect(retainBody).not.toMatch(/p50-submit/);
  });
  it("summary distinguishes human confirmation from CAC verification", () => {
    const t = readPage();
    expect(t).toMatch(/人工確認不等於 CAC 驗證/);
    expect(t).toMatch(/非 CAC 驗證/);
  });
  it("no svg/icon markup anywhere in the workbench", () => {
    const t = readPage();
    expect(t.toLowerCase()).not.toMatch(/svg/);
    expect(t).not.toMatch(/<svg/);
    expect(t).not.toMatch(/<Icon/);
  });
});
