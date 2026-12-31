/**
 * Fetch wrapper for admin pages (/review, /ocr-review): sends the session
 * cookie and the CSRF custom header required for cookie-authenticated
 * writes (see src/server/auth/admin-auth.ts). The admin token itself is
 * never stored in browser storage.
 */
export function adminFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("x-admission-admin", "1");
  return fetch(input, { ...init, headers, credentials: "same-origin" });
}
