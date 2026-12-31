/**
 * Admin/auth audit log (longterm2 lane C) — design + minimal implementation.
 *
 * Events: auth.session.success | auth.session.failure | auth.session.throttled
 *         | auth.denied | admin.write.allowed
 * Each event is one structured JSON line: {ts, event, path, method, role,
 * via, status?, actorHash}. NEVER logged: tokens, cookies, request bodies,
 * personal scores/essays, raw IPs (actorHash = truncated SHA-256 of the
 * client key + optional ADMISSION_AUDIT_SALT).
 *
 * Sink: default writes to stdout (platform log collection). Replace via
 * setAuditSink() for tests or a durable append-only store. Long-term target
 * is an append-only DB table (operator/time/before-after per write); the
 * current shared-token model has no per-operator identity, so before/after
 * capture belongs with the IdP migration — see auth-and-deploy.md.
 *
 * Fail-closed: if the sink throws while recording an admin WRITE allowance,
 * requireRouteAccess denies with 503 rather than letting an unaudited write
 * through. Denial/session events are best-effort (never mask the 401/403).
 */
import { createHash } from "node:crypto";

export type AuditEventName =
  | "auth.session.success" | "auth.session.failure" | "auth.session.throttled"
  | "auth.denied" | "admin.write.allowed";

export interface AuditEvent {
  ts: string;
  event: AuditEventName;
  path: string;
  method: string;
  role: string;
  via: string;
  status?: number;
  actorHash: string;
}

export type AuditSink = (line: string, event: AuditEvent) => void;

const defaultSink: AuditSink = (line) => { console.info(line); };
let sink: AuditSink = defaultSink;

export function setAuditSink(s: AuditSink | null): void { sink = s ?? defaultSink; }

export function actorHash(clientKeyValue: string, salt = process.env.ADMISSION_AUDIT_SALT ?? ""): string {
  return createHash("sha256").update(`${salt}:${clientKeyValue}`).digest("hex").slice(0, 16);
}

export function audit(
  event: AuditEventName,
  fields: { path: string; method: string; role: string; via: string; status?: number; clientKey: string },
  nowMs = Date.now(),
): void {
  const e: AuditEvent = {
    ts: new Date(nowMs).toISOString(), event, path: fields.path,
    method: fields.method.toUpperCase(), role: fields.role, via: fields.via,
    ...(fields.status !== undefined ? { status: fields.status } : {}),
    actorHash: actorHash(fields.clientKey),
  };
  sink(JSON.stringify({ audit: e }), e);
}

/** Best-effort variant for denials/session events: swallow sink errors. */
export function auditBestEffort(...args: Parameters<typeof audit>): void {
  try { audit(...args); } catch { /* never mask the auth decision */ }
}
