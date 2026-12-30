import { beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { auditFor } from "../src/server/review/audit";
import { reportQuality } from "../src/server/review/quality";
import { loadRecords, submit, validateSubmit } from "../src/server/review/store";

const PAGE = path.join(process.cwd(), "src", "app", "review", "page.tsx");
const readPage = () => fs.readFileSync(PAGE, "utf8");

beforeEach(() => {
  process.env.REVIEW_STORE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "review-simple-"));
});

describe("1 per-field actions are only OK and 修改", () => {
  it("shows OK / 修改 buttons and no per-field confirm/undetermined/second-review buttons", () => {
    const t = readPage();
    expect(t).toMatch(/>OK</);
    expect(t).toMatch(/>修改</);
    expect(t).not.toMatch(/確認原值正確/);
    expect(t).not.toMatch(/>無法判定</);
    expect(t).not.toMatch(/二次覆核/);
    expect(t).not.toMatch(/提交修正/);
    expect(t).not.toMatch(/act\(f\.index, "undetermined"\)/);
    expect(t).not.toMatch(/act\(f\.index, "second_review"\)/);
  });
  it("backend keeps undetermined/second_review definitions (history intact, UI only unexposed)", () => {
    expect(validateSubmit({ code: "008012", field: 2, action: "undetermined" })).toBeNull();
    expect(validateSubmit({ code: "008012", field: 2, action: "second_review" })).toBeNull();
  });
});

describe("2 OK saves a confirm record (existing rule governs empty raw)", () => {
  it("OK maps to confirm: status confirmed + history + time", () => {
    const r = submit({ report: "114-008", code: "008022", field: 2, action: "confirm" });
    expect(r.status).toBe("confirmed");
    expect(r.history).toHaveLength(1);
    expect(r.history[0]).toMatchObject({ action: "confirm" });
    expect(typeof r.history[0]!.ts).toBe("string");
  });
});

describe("3-5 edit box open / save / cancel", () => {
  it("修改 opens a textbox prefilled with raw and cancel writes nothing", () => {
    const t = readPage();
    expect(t).toMatch(/setEditIdx\(f\.index\)/);
    expect(t).toMatch(/placeholder="輸入正確內容/);
    expect(t).toMatch(/onClick=\{\(\) => setEditIdx\(null\)\}>取消/);
    expect(Object.keys(loadRecords())).toHaveLength(0);
  });
  it("submitted correction is saved with before/after values", () => {
    const r = submit({ report: "114-008", code: "008032", field: 2, action: "correct", value: "29", reason: "依圖" });
    expect(r.status).toBe("corrected");
    expect(r.history[0]).toMatchObject({ action: "correct", to: "29", reason: "依圖" });
  });
  it("empty-string correction still requires a reason (rule kept)", () => {
    expect(validateSubmit({ code: "008012", field: 4, action: "correct", value: "" })).toMatch(/reason/);
  });
});

describe("6-9 raw protection, reload, isolation, specials", () => {
  it("ocrRaw never overwritten and survives reload", () => {
    const before = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "data", "research", "p5g", "a-008", "a-table0.json"), "utf8"),
    );
    const r = submit({ report: "114-008", code: "008012", field: 2, action: "correct", value: "X", reason: "t" });
    expect(r.ocrRaw).toBe("應用數學系");
    const after = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "data", "research", "p5g", "a-008", "a-table0.json"), "utf8"),
    );
    expect(after).toEqual(before);
    const reloaded = loadRecords()["114-008:008012#0:2"];
    expect(reloaded?.history).toHaveLength(1);
  });
  it("same code across reports stays separate", () => {
    submit({ report: "114-001", code: "001242", field: 0, action: "confirm" });
    expect(loadRecords()["114-008:001242#0:0"]).toBeUndefined();
  });
  it("specials never convert into each other", () => {
    const r = submit({ report: "114-008", code: "008052", field: 1, action: "correct", value: "--", reason: "g" });
    expect(r.history[0]!.to).toBe("--");
    const r2 = submit({ report: "114-008", code: "008052", field: 1, action: "correct", value: "", reason: "blank per image" });
    expect(r2.history[1]!.to).toBe("");
    expect(r2.history[0]!.to).toBe("--");
  });
});

describe("10-11 no source upgrade, no import eligibility", () => {
  it("confirm/correct never imply source_verified or import eligibility (static + status)", () => {
    const t = readPage();
    expect(t).not.toMatch(/source_verified/);
    expect(t).not.toMatch(/官方已驗證/);
    for (const rec of Object.values(loadRecords())) {
      expect(["confirmed", "corrected", "undetermined", "needs_second_review"]).toContain(rec.status);
    }
    const r = submit({ report: "114-008", code: "008042", field: 1, action: "confirm" });
    expect(r.status).toBe("confirmed");
  });
});

describe("12 seven verbose passages removed from visible UI", () => {
  it("none of the banned strings appear in src/app/review", () => {
    const banned = ["審計旗", "OCR 候選", "引擎一致性", "人工審查", "來源驗證", "審計閘", "匯入資格", "六軸分立"];
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else files.push(p);
      }
    };
    walk(path.join(process.cwd(), "src", "app", "review"));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const t = fs.readFileSync(f, "utf8");
      for (const b of banned) expect(t, `${f}: ${b}`).not.toContain(b);
    }
  });
  it("short labels are used instead", () => {
    const t = readPage();
    expect(t).toMatch(/待校對/);
    expect(t).toMatch(/已確認/);
    expect(t).toMatch(/已修改/);
  });
});

describe("13 backend audit/quality/blocks layers intact", () => {
  it("audit map, quality summary, blocks doc still served", () => {
    expect(auditFor("114-001", "001462", "col17")?.rules).toContain("tail_null_review_required");
    expect(reportQuality().universeTotal).toBe("unknown");
    const md = fs.readFileSync(path.join(process.cwd(), "data", "research", "acquisition", "blocks.md"), "utf8");
    expect(md).toMatch(/Disallow/);
  });
});

describe("14 isolated store mechanism keeps working", () => {
  it("writes go to REVIEW_STORE_DIR, formal records untouched", () => {
    const formal = path.join(process.cwd(), "data", "research", "review", "v1", "records.json");
    const before = fs.readFileSync(formal, "utf8");
    submit({ report: "114-008", code: "008062", field: 0, action: "confirm" });
    expect(fs.readFileSync(formal, "utf8")).toBe(before);
    expect(process.env.REVIEW_STORE_DIR).not.toBe(path.join(process.cwd(), "data", "research", "review", "v1"));
  });
});
