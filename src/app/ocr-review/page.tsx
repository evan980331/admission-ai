"use client";

import { useCallback, useEffect, useState } from "react";

type Status = "pending" | "verified" | "rejected" | "unreadable" | "unresolved";

interface Candidate {
  candidateId: string;
  status: Status;
  academicYear: number;
  schoolCode: string;
  departmentCode: string | null;
  departmentName: string | null;
  programType: string | null;
  quota: string | null;
  eqFlag: string | null;
  needsReview: boolean;
  reviewReasons: string[];
  imagePath: string | null;
  sha256: string | null;
  sourceUrl: string | null;
  sourcePageUrl: string | null;
  decision: {
    status: Status;
    confirmedBy: string | null;
    confirmedAt: string | null;
    confirmedValues: Record<string, string | null> | null;
    notes: string | null;
    secondReviewAgreed: boolean | null;
  } | null;
}

interface QueueResponse {
  ok: boolean;
  researchOnly: boolean;
  data: Candidate[];
  statusCounts: Record<Status, number>;
  meta: { total: number; page: number; limit: number };
}

const STATUS_LABEL: Record<Status, string> = {
  pending: "待核對",
  verified: "已確認",
  rejected: "拒絕",
  unreadable: "無法判讀",
  unresolved: "未能解決",
};

export default function OcrReviewPage() {
  const [year, setYear] = useState<number | null>(null);
  const [schoolCode, setSchoolCode] = useState("");
  const [status, setStatus] = useState<Status | "">("");
  const [needsReview, setNeedsReview] = useState<boolean | "">("");
  const [page, setPage] = useState(1);
  const [queue, setQueue] = useState<QueueResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(page), limit: "50" });
      if (year) params.set("year", String(year));
      if (schoolCode) params.set("schoolCode", schoolCode);
      if (status) params.set("status", status);
      if (needsReview !== "") params.set("needsReview", String(needsReview === true));
      const res = await fetch(`/api/ocr-review/queue?${params.toString()}`, { cache: "no-store" });
      const j = (await res.json()) as QueueResponse & { error?: string };
      if (!res.ok || !j.ok) throw new Error(j.error ?? "載入複核佇列失敗");
      setQueue(j);
    } catch (e) {
      setError(e instanceof Error ? e.message : "載入失敗");
    } finally {
      setLoading(false);
    }
  }, [year, schoolCode, status, needsReview, page]);

  useEffect(() => { load(); }, [load]);

  const submit = useCallback(async (cid: string, st: Status) => {
    const by = prompt("請輸入複核者姓名（用於紀錄）:");
    if (!by) return;
    const res = await fetch("/api/ocr-review/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ candidateId: cid, status: st, confirmedBy: by, sourceSha256: null }),
    });
    const j = await res.json();
    if (!res.ok || !(j as { ok?: boolean }).ok) { setError((j as { error?: string }).error ?? "儲存失敗"); return; }
    setMessage("已儲存複核決定");
    setQueue((q) => {
      if (!q) return q;
      return {
        ...q,
        data: q.data.map((c) =>
          c.candidateId === cid ? { ...c, status: st as Status, decision: j.data as any } : c,
        ),
      };
    });
  }, []);

  const [message, setMessage] = useState("");

  if (!queue) {
    return (
      <main style={{ padding: 24, maxWidth: 700, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}>
        <h1>OCR 候選複核</h1>
        {loading ? <div>載入中…</div> : error && <div style={{ color: "#b00" }}>{error}</div>}
      </main>
    );
  }

  return (
    <main style={{ padding: 20, maxWidth: 1100, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}>
      <h1>OCR 候選複佇列（研究用，不寫入正式招生資料）</h1>
      <p style={{ color: "#666", fontSize: 13, marginBottom: 12 }}>
        每筆皆來自原始照片 OCR 與標準化結果，須經人工確認後方可視為可用；未確認資料不得視為正式招生資料。
      </p>
      {error && <div style={{ color: "#b00", marginBottom: 10 }}>{error}</div>}
      {message && <div style={{ color: "#15803d", marginBottom: 10 }}>{message}</div>}

      <form style={{ marginBottom: 12, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ fontSize: 13 }}>年度</label>
        <select value={year ?? ""} onChange={(e) => { setPage(1); setYear(e.target.value ? Number(e.target.value) : null); }} style={{ padding: "4px 8px" }}>
          <option value="">全部</option>
          {[111, 112, 113, 114].map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <label style={{ fontSize: 13 }}>學校代碼</label>
        <input
          value={schoolCode}
          onChange={(e) => { setPage(1); setSchoolCode(e.target.value); }}
          style={{ padding: "4px 8px", minWidth: 100 }}
        />
        <label style={{ fontSize: 13 }}>狀態</label>
        <select value={status} onChange={(e) => { setPage(1); setStatus(e.target.value as Status); }} style={{ padding: "4px 8px" }}>
          <option value="">全部</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <label style={{ fontSize: 13 }}>待複核</label>
        <select value={needsReview === true ? "true" : needsReview === false ? "false" : ""} onChange={(e) => { setPage(1); setNeedsReview(e.target.value === "true" ? true : e.target.value === "false" ? false : ""); }} style={{ padding: "4px 8px" }}>
          <option value="">全部</option>
          <option value="true">是</option>
          <option value="false">否</option>
        </select>
        <button type="button" onClick={load} style={{ padding: "4px 10px" }}>查詢</button>
      </form>

      <div style={{ display: "flex", gap: 14, marginBottom: 10, fontSize: 12, color: "#555" }}>
        {Object.entries(queue.statusCounts).map(([k, v]) => (
          <span key={k}><strong>{STATUS_LABEL[k as Status]}：</strong>{v} 筆&nbsp;&nbsp;</span>
        ))}
      </div>

      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr style={{ textAlign: "left", color: "#555", borderBottom: "2px solid #ccc" }}>
            <th style={{ padding: "6px 4px" }}>年度</th>
            <th style={{ padding: "6px 4px" }}>學校</th>
            <th style={{ padding: "6px 4px" }}>校系代碼</th>
            <th style={{ padding: "6px 4px" }}>校系名稱</th>
            <th style={{ padding: "6px 4px" }}>名額</th>
            <th style={{ padding: "6px 4px" }}>eq</th>
            <th style={{ padding: "6px 4px" }}>狀態</th>
            <th style={{ padding: "6px 4px" }}>複核</th>
            <th style={{ padding: "6px 4px" }}>操作</th>
          </tr>
        </thead>
        <tbody>
          {queue.data.map((c) => {
            const decided = c.decision !== null;
            return (
              <tr key={c.candidateId} style={{ borderBottom: "1px solid #eee" }}>
                <td style={{ padding: "5px 4px" }}>{c.academicYear}</td>
                <td style={{ padding: "5px 4px" }}>{c.schoolCode}</td>
                <td style={{ padding: "5px 4px", fontFamily: "ui-monospace, monospace" }}>{c.departmentCode ?? "—"}</td>
                <td style={{ padding: "5px 4px" }}>{c.departmentName ?? "—"}</td>
                <td style={{ padding: "5px 4px" }}>{c.quota ?? "—"}</td>
                <td style={{ padding: "5px 4px" }}>{c.eqFlag ?? "—"}</td>
                <td style={{ padding: "5px 4px", color: decided ? "#15803d" : "#9a6200", fontWeight: decided ? 600 : 400 }}>
                  {STATUS_LABEL[c.status]}
                </td>
                <td style={{ padding: "5px 4px", fontSize: 12, color: "#666" }}>
                  {decided && c.decision ? (c.decision.confirmedBy ?? "—") : "—"}
                </td>
                <td style={{ padding: "5px 4px" }}>
                  {!decided && (
                    <>
                      <button onClick={() => submit(c.candidateId, "verified")} style={{ padding: "3px 8px", fontSize: 12, marginRight: 4 }}>確認</button>
                      <button onClick={() => submit(c.candidateId, "rejected")} style={{ padding: "3px 8px", fontSize: 12, marginRight: 4 }}>拒絕</button>
                      <button onClick={() => submit(c.candidateId, "unreadable")} style={{ padding: "3px 8px", fontSize: 12 }}>無法判讀</button>
                    </>
                  )}
                  {decided && c.decision ? <span style={{ fontSize: 12, color: "#666" }}>{c.decision.confirmedAt?.slice(0, 16)}</span> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div style={{ marginTop: 8, fontSize: 12, color: "#777" }}>
        第 {queue.meta.page} 頁・每頁 {queue.meta.limit} 筆・共 {queue.meta.total} 筆（研究用資料，research_only）
      </div>
    </main>
  );
}
