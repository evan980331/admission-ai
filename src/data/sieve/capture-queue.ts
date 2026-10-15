/**
 * Semi-auto sieve image capture queue (P4.8-B, pure planning + injectable I/O).
 * Policy: NEVER navigates, NEVER fetches. The operator opens report pages by
 * hand; this queue only reads already-open tabs (loopback CDP) and stores
 * bytes + SHA + manifest. Same SHA never creates a duplicate; failures are
 * recorded with resume support (re-plan skips captured items).
 */

export const CAPTURE_QUEUE_VERSION = "capture-queue-v0.1.0";

/** Canvas readback of the already-loaded report image: zero new requests. */
export const SIEVE_IMAGE_READBACK_EXPR = `(() => {
  const img = [...document.images].find((i) => i.currentSrc.includes('/pict/') && i.naturalWidth > 0)
    || document.querySelector('img');
  if (!img) return JSON.stringify({ ok: false, reason: 'no-image' });
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  c.getContext('2d').drawImage(img, 0, 0);
  return JSON.stringify({ ok: true, src: img.currentSrc, png: c.toDataURL('image/png') });
})()`;

export interface QueueItem {
  year: number;
  report: string;
  pageUrl: string;
  imageRelPath: string;
}

export interface ManifestState {
  [imageRelPath: string]: { sha256: string };
}

export type ItemPlan = { item: QueueItem; action: "capture-pending" | "skip-present"; detail: string };

export function planQueue(items: QueueItem[], state: ManifestState): ItemPlan[] {
  const seen = new Set<string>();
  return items.map((item) => {
    if (seen.has(item.imageRelPath)) {
      return { item, action: "skip-present" as const, detail: "duplicate queue entry; first occurrence wins" };
    }
    seen.add(item.imageRelPath);
    const st = state[item.imageRelPath];
    if (st && st.sha256) {
      return { item, action: "skip-present" as const, detail: `already captured sha ${st.sha256.slice(0, 12)}; same bytes never re-saved` };
    }
    return { item, action: "capture-pending" as const, detail: "operator opens page, runner reads loaded image only" };
  });
}

export type CaptureFn = (tabUrl: string, pageUrl: string) => Promise<{ pngBase64: string; src: string }>;

export interface AttemptResult {
  item: QueueItem;
  outcome: "captured" | "failed" | "skipped";
  attempts: number;
  sha256: string | null;
  error: string | null;
}

export async function runQueue(
  plans: ItemPlan[],
  matchTab: (pageUrl: string) => string | null,
  capture: CaptureFn,
  hash: (pngBase64: string) => string,
  maxAttempts = 3,
): Promise<AttemptResult[]> {
  const out: AttemptResult[] = [];
  for (const p of plans) {
    if (p.action === "skip-present") {
      out.push({ item: p.item, outcome: "skipped", attempts: 0, sha256: null, error: null });
      continue;
    }
    const tab = matchTab(p.item.pageUrl);
    if (!tab) {
      out.push({ item: p.item, outcome: "failed", attempts: 0, sha256: null, error: "no open tab matches pageUrl; operator must open the page first" });
      continue;
    }
    let lastErr: string | null = null;
    let done: AttemptResult | null = null;
    for (let a = 1; a <= maxAttempts; a++) {
      try {
        const { pngBase64 } = await capture(tab, p.item.pageUrl);
        done = { item: p.item, outcome: "captured", attempts: a, sha256: hash(pngBase64), error: null };
        break;
      } catch (e) {
        lastErr = e instanceof Error ? e.message.slice(0, 200) : String(e).slice(0, 200);
      }
    }
    out.push(done ?? { item: p.item, outcome: "failed", attempts: maxAttempts, sha256: null, error: lastErr });
  }
  return out;
}

export function summarizeAttempts(results: AttemptResult[]): Record<string, number> {
  const s: Record<string, number> = { total: results.length, captured: 0, skipped: 0, failed: 0, retries: 0 };
  for (const r of results) {
    if (r.outcome === "captured") s["captured"]!++;
    else if (r.outcome === "skipped") s["skipped"]!++;
    else s["failed"]!++;
    s["retries"]! += Math.max(0, r.attempts - 1);
  }
  return s;
}
