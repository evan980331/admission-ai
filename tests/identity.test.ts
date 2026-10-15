/** Identity keys: codes alone never merge groups; missing names stay unresolved. */
import { describe, expect, it } from "vitest";
import { buildIdentityKey, extractGroupQualifier, normalizeName, sameGroup } from "../src/data/sieve/identity";

const base = { year: 114, schoolCode: "002", departmentCode: "002472", programType: "application" };

describe("buildIdentityKey", () => {
  it("same code different groups yield different keys", () => {
    const a = buildIdentityKey({ ...base, groupName: "晨光招生(學習科學學士學位學程)" });
    const b = buildIdentityKey({ ...base, groupName: "設計學系視覺設計組" });
    expect(a).not.toBe(b);
  });
  it("whitespace-insensitive match", () => {
    expect(buildIdentityKey({ ...base, groupName: "應用數學系" }))
      .toBe(buildIdentityKey({ ...base, groupName: "應用數學系　" }));
  });
  it("missing name is explicitly unresolved and unique per code", () => {
    const a = buildIdentityKey({ ...base, groupName: null });
    expect(a).toMatch(/∅$/);
    expect(a).not.toBe(buildIdentityKey({ ...base, groupName: "設計學系視覺設計組" }));
  });
  it("cross-year same code+group share prefix but differ by year", () => {
    const a = buildIdentityKey({ ...base, groupName: "應用數學系" });
    const b = buildIdentityKey({ ...base, year: 115, groupName: "應用數學系" });
    expect(a).not.toBe(b);
    expect(a.split("|")[0]).toBe("114");
  });
});

describe("extractGroupQualifier", () => {
  it("extracts parenthetical group", () => {
    expect(extractGroupQualifier("體育與運動科學系(公費生A組)")).toBe("公費生A組");
    expect(extractGroupQualifier("應用數學系")).toBeNull();
    expect(extractGroupQualifier(null)).toBeNull();
  });
});

describe("sameGroup", () => {
  it("tri-state: true/false/null", () => {
    expect(sameGroup("晨光招生(X)", "設計學系視覺設計組")).toBe(false);
    expect(sameGroup("應用數學系", "應用數學系　")).toBe(true);
    expect(sameGroup(null, "應用數學系")).toBeNull();
    expect(normalizeName("")).toBeNull();
  });
});
