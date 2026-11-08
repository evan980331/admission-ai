import type { CdpTarget } from "./types";
import { DEFAULT_DETAIL_YEAR } from "../../importers/official/application115/detail/types";

/**
 * Current-tab selection: exactly ONE open page may match the CAC detail
 * pattern for the given academic year. Zero matches -> tell the user to open
 * the page; multiple matches -> refuse (never guess, never iterate tabs).
 */
export function isCacDetailTabUrl(url: string, academicYear: number = DEFAULT_DETAIL_YEAR): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;
    if (u.hostname.toLowerCase() !== "www.cac.edu.tw") return false;
    if (!new RegExp(`(^|/)mobile_apply${academicYear}/|(^|/)apply${academicYear}/`).test(u.pathname)) return false;
    const m = u.pathname.match(/(\d{3})_(\d{6})\.htm$/i);
    if (!m || Number(m[1]) !== academicYear) return false;
    return true;
  } catch {
    return false;
  }
}

export function selectCurrentTab(targets: CdpTarget[], academicYear: number = DEFAULT_DETAIL_YEAR): { target: CdpTarget } | { error: string } {
  const pages = targets.filter((t) => t.type === "page" && t.webSocketDebuggerUrl);
  const matches = pages.filter((t) => isCacDetailTabUrl(t.url, academicYear));
  if (matches.length === 0) {
    return {
      error:
        `no CAC ${academicYear} detail tab found. Open one official detail page (${academicYear}_XXXXXX.htm) in the debug Chrome and keep other CAC tabs closed.`,
    };
  }
  if (matches.length > 1) {
    return {
      error: `found ${matches.length} CAC detail tabs; keep exactly one open (no auto-iteration).`,
    };
  }
  return { target: matches[0]! };
}
