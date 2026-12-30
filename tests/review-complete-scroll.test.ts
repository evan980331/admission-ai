import { beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildQueue, loadRecords, loadReport, submit } from "../src/server/review/store";

const PAGE = path.join(process.cwd(), "src", "app", "review", "page.tsx");
const readPage = () => fs.readFileSync(PAGE, "utf8");
/** UI 完成口徑（與 page.tsx isComplete 一致）：全部欄位皆 confirmed/corrected。 */
const uiComplete = (i: { fieldCount: number; doneFields: number }) =>
  i.fieldCount > 0 && (i.doneFields ?? 0) >= i.fieldCount;

beforeEach(() => {
  process.env.REVIEW_STORE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "review-done-"));
});

describe("1-5 scroll only after successful save", () => {
  it("act() sets pendingScroll only after loadAll succeeds; error path returns first", () => {
    const t = readPage();
    expect(t).toMatch(/queueEndRef/);
    expect(t).toMatch(/scrollIntoView/);
    const actBlock = t.slice(t.indexOf("const act = useCallback"), t.indexOf("const showHist"));
    // 失敗分支：setErr 後直接 return，其後無 scroll／無狀態清除
    const errBranch = actBlock.slice(actBlock.indexOf("if (!r.ok)"), actBlock.indexOf("setEditIdx(null)"));
    expect(errBranch).toMatch(/setErr/);
    expect(errBranch).toMatch(/return/);
    expect(errBranch).not.toMatch(/PendingScroll/);
    // 成功分支：loadAll 之後才 setPendingScroll（儲存前不跳）
    const okBranch = actBlock.slice(actBlock.indexOf("await loadAll(report);"));
    expect(okBranch).toMatch(/setPendingScroll\(true\)/);
  });
  it("scroll effect runs after DOM update and targets the queue sentinel", () => {
    const t = readPage();
    expect(t).toMatch(/requestAnimationFrame/);
    expect(t).toMatch(/queueEndRef\.current\?\.scrollIntoView/);
    expect(t).toMatch(/<div ref=\{queueEndRef\}/);
  });
  it("failed correct keeps edit state; cancel never scrolls", () => {
    const t = readPage();
    const actBlock = t.slice(t.indexOf("const act = useCallback"), t.indexOf("const showHist"));
    // act 內 setEditIdx(null) 只出現一次（成功分支；失敗分支不清除輸入）
    const clears = actBlock.match(/setEditIdx\(null\)/g) ?? [];
    expect(clears).toHaveLength(1);
    const cancelLine = t.split("\n").find((l) => l.includes(">取消<")) ?? "";
    expect(cancelLine).not.toMatch(/PendingScroll/);
  });
});

describe("6-8 completion counting rules", () => {
  it("single-field OK does not complete the dept", () => {
    submit({ report: "114-008", code: "008022", field: 2, action: "confirm" });
    const item = buildQueue("114-008").find((x) => x.code === "008022")!;
    expect(item.doneFields).toBe(1);
    expect(item.fieldCount).toBeGreaterThan(1);
    expect(uiComplete(item)).toBe(false);
  });
  it("dept completes only when every field is confirmed/corrected", () => {
    const entry = loadReport("114-008").find((d) => d.code === "008022")!;
    entry.row.forEach((_, i) => submit({ report: "114-008", code: "008022", field: i, action: "confirm" }));
    const item = buildQueue("114-008").find((x) => x.code === "008022")!;
    expect(item.doneFields).toBe(item.fieldCount);
    expect(uiComplete(item)).toBe(true);
  });
  it("undetermined / needs_second_review do not count as done", () => {
    submit({ report: "114-008", code: "008032", field: 0, action: "confirm" });
    submit({ report: "114-008", code: "008032", field: 1, action: "undetermined", reason: "糊" });
    submit({ report: "114-008", code: "008032", field: 2, action: "second_review", reason: "覆核" });
    const item = buildQueue("114-008").find((x) => x.code === "008032")!;
    expect(item.doneFields).toBe(1);
    expect(uiComplete(item)).toBe(false);
  });
});

describe("9 008012 stays honestly incomplete (no fabricated records)", () => {
  it("one legacy-equivalent record over 25 fields is not complete", () => {
    submit({ report: "114-008", code: "008012", field: 2, action: "correct", value: "應用數學系", reason: "walkthrough-equivalent" });
    const item = buildQueue("114-008").find((x) => x.code === "008012")!;
    expect(item.fieldCount).toBe(25);
    expect(item.doneFields).toBe(1);
    expect(uiComplete(item)).toBe(false);
    // 無捏造：store 只有實際提交的一筆
    expect(Object.keys(loadRecords())).toEqual(["114-008:008012#0:2"]);
  });
});

describe("10 raw, history and formal data untouched", () => {
  it("formal records + sources unchanged after counting exercises", () => {
    const formal = path.join(process.cwd(), "data", "research", "review", "v1", "records.json");
    const before = fs.readFileSync(formal, "utf8");
    const src = path.join(process.cwd(), "data", "research", "p5g", "a-008", "a-table0.json");
    const srcBefore = fs.readFileSync(src, "utf8");
    submit({ report: "114-008", code: "008042", field: 1, action: "confirm" });
    buildQueue("114-008");
    expect(fs.readFileSync(formal, "utf8")).toBe(before);
    expect(fs.readFileSync(src, "utf8")).toBe(srcBefore);
  });
});

describe("completion icon is visible text, not color-only", () => {
  it("queue renders ✓ 已完成 / ○ 待校對 with done/total counts", () => {
    const t = readPage();
    expect(t).toMatch(/✓ 已完成/);
    expect(t).toMatch(/○ 待校對/);
    expect(t).toMatch(/doneFields/);
    expect(t).not.toMatch(/官方已驗證/);
  });
});
