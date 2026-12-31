/**
 * Stage 10 — route access classification + guard decision (pure logic).
 *
 * Current repo state: no authentication; write endpoints (review submit,
 * ocr-review submit, p50 submit) are writable by anyone who can reach them.
 * Red line: such endpoints must never be publicly deployed as-is.
 * This module defines the classification the future auth layer enforces;
 * it does not itself authenticate anyone.
 */

export type RouteClass = "public-read" | "compute" | "auth-write" | "admin";
export type Role = "anonymous" | "user" | "admin";

export interface RouteRule {
  pattern: string; // exact path or prefix ending in /*
  methods: string[];
  routeClass: RouteClass;
  note: string;
}

/** Inventory of current repo API routes (src/app/api/**, read 2026-12-31). */
export const ROUTE_RULES: RouteRule[] = [
  { pattern: "/api/health", methods: ["GET"], routeClass: "public-read", note: "健康檢查，不得回傳版本/環境細節" },
  { pattern: "/api/schools", methods: ["GET"], routeClass: "public-read", note: "官方公開資料" },
  { pattern: "/api/departments", methods: ["GET"], routeClass: "public-read", note: "官方公開資料" },
  { pattern: "/api/admissions", methods: ["GET"], routeClass: "public-read", note: "預設 READY only，PARTIAL 需標示" },
  { pattern: "/api/admissions/*", methods: ["GET"], routeClass: "public-read", note: "" },
  { pattern: "/api/screening-rules", methods: ["GET"], routeClass: "public-read", note: "" },
  { pattern: "/api/second-stage-items", methods: ["GET"], routeClass: "public-read", note: "" },
  { pattern: "/api/review-requirements", methods: ["GET"], routeClass: "public-read", note: "" },
  { pattern: "/api/apcs-requirements", methods: ["GET"], routeClass: "public-read", note: "" },
  { pattern: "/api/special-requirements", methods: ["GET"], routeClass: "public-read", note: "" },
  { pattern: "/api/tech-screening", methods: ["GET"], routeClass: "public-read", note: "" },
  { pattern: "/api/schedule", methods: ["GET"], routeClass: "public-read", note: "" },
  { pattern: "/api/notices", methods: ["GET"], routeClass: "public-read", note: "" },
  { pattern: "/api/data-sources", methods: ["GET"], routeClass: "public-read", note: "不得洩漏 research_only 來源細節以外資訊" },
  { pattern: "/api/fit-check", methods: ["POST"], routeClass: "compute", note: "純計算不落盤；含個人級分，須 rate-limit 且不記錄請求內容" },
  { pattern: "/api/review/*", methods: ["GET", "POST"], routeClass: "admin", note: "OCR/review 佇列與提交：寫入正式資料，僅管理員" },
  { pattern: "/api/ocr-review/*", methods: ["GET", "POST"], routeClass: "admin", note: "同上；圖片端點亦須授權，避免未授權存取來源影像" },
];

export function classifyRoute(path: string, method: string): RouteRule | null {
  const m = method.toUpperCase();
  // Exact match wins over prefix match.
  const exact = ROUTE_RULES.find((r) => r.pattern === path && r.methods.includes(m));
  if (exact) return exact;
  const prefix = ROUTE_RULES
    .filter((r) => r.pattern.endsWith("/*") && path.startsWith(r.pattern.slice(0, -1)) && r.methods.includes(m))
    .sort((a, b) => b.pattern.length - a.pattern.length)[0];
  return prefix ?? null;
}

export type GuardDecision =
  | { allow: true; routeClass: RouteClass }
  | { allow: false; status: 401 | 403 | 404; reason: string };

/**
 * Fail-closed: unclassified routes are denied (404) rather than allowed,
 * so a newly added write endpoint cannot silently ship unauthenticated.
 */
export function guard(path: string, method: string, role: Role): GuardDecision {
  const rule = classifyRoute(path, method);
  if (!rule) return { allow: false, status: 404, reason: "未分類路由，fail-closed 拒絕；新增端點須先登記 ROUTE_RULES" };
  switch (rule.routeClass) {
    case "public-read":
    case "compute":
      return { allow: true, routeClass: rule.routeClass };
    case "auth-write":
      return role === "anonymous"
        ? { allow: false, status: 401, reason: "寫入端點須登入" }
        : { allow: true, routeClass: rule.routeClass };
    case "admin":
      if (role === "anonymous") return { allow: false, status: 401, reason: "管理端點須登入" };
      return role === "admin"
        ? { allow: true, routeClass: rule.routeClass }
        : { allow: false, status: 403, reason: "管理端點僅限管理員" };
  }
}
