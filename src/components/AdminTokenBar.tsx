"use client";

/**
 * Minimal admin login bar for review pages. The token is posted once to
 * /api/admin/session and exchanged for an HttpOnly cookie; it is not kept
 * in component state after submit and never written to browser storage.
 * After login/logout the page reloads so queues/images refetch with the
 * new cookie (image endpoints are admin-guarded too).
 */
import { useState } from "react";

export function AdminTokenBar() {
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");

  async function login() {
    setMessage("");
    try {
      const res = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
        credentials: "same-origin",
      });
      setToken("");
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        setMessage(j.error ?? `登入失敗（${res.status}）`);
        return;
      }
      window.location.reload();
    } catch {
      setToken("");
      setMessage("網路錯誤，登入失敗");
    }
  }

  async function logout() {
    await fetch("/api/admin/session", { method: "DELETE", credentials: "same-origin" }).catch(() => undefined);
    window.location.reload();
  }

  return (
    <div
      style={{
        display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap",
        padding: "6px 12px", fontSize: 12, background: "#fff7ed",
        borderBottom: "1px solid #fed7aa", color: "#7c2d12",
      }}
    >
      <strong>管理端點已啟用 auth</strong>
      <span>佇列/圖片/提交需管理員登入（token 由伺服器環境變數 ADMISSION_ADMIN_TOKEN 設定）：</span>
      <input
        type="password"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") void login(); }}
        placeholder="admin token"
        autoComplete="off"
        style={{ padding: "3px 6px", fontSize: 12 }}
      />
      <button onClick={() => void login()} style={{ fontSize: 12 }}>登入</button>
      <button onClick={() => void logout()} style={{ fontSize: 12 }}>登出</button>
      {message && <span style={{ color: "#b00020" }}>{message}</span>}
    </div>
  );
}
