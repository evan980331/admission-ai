/**
 * Internal API client for calling the app's own API routes from server
 * components. Never exposes credentials; only used for read-only admission
 * data within the same deployment.
 */

export function apiBaseUrl(headers?: Headers): string {
  const env = process.env.NEXT_PUBLIC_BASE_URL;
  if (env) return env.replace(/\/$/, "");
  const host = headers?.get("host");
  const proto = headers?.get("x-forwarded-proto") || (host?.includes("localhost") ? "http" : "https");
  return `${proto}://${host ?? "localhost:3000"}`;
}

export async function apiGet(path: string, headers?: Headers): Promise<unknown> {
  const res = await fetch(`${apiBaseUrl(headers)}${path}`, {
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`API ${path} failed with ${res.status}`);
  }
  return res.json();
}
