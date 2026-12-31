"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { adminFetch } from "@/lib/admin-fetch";
import { AdminTokenBar } from "@/components/AdminTokenBar";

interface QueueItem {
  key: string;
  report: string;
  school: string;
  code: string;
  occ: number;
  name: string;
  fieldCount: number;
  doneFields: number;
  status: string;
  table: number;
}

/** 完成判定：所有欄位皆有 confirmed/corrected 紀錄（與後端 doneFields 口徑一致）。 */
const isComplete = (i: { fieldCount: number; doneFields: number }): boolean =>
  i.fieldCount > 0 && (i.doneFields ?? 0) >= i.fieldCount;

interface Axis { label: string; detail: string; }

interface FieldRow {
  index: number;
  label: string;
  raw: string | null;
  record: {
    status: string;
    history: { ts: string; action: string; from: string | null; to: string | null; reason: string }[];
  } | null;
  audit: { state: string; rules: string[]; coverage: string; basis: string } | null;
  axes: {
    ocrCandidate: Axis;
    engineConsistency: Axis;
    humanReview: Axis;
    sourceVerification: Axis;
    auditGate: Axis;
    importEligibility: Axis;
  } | null;
}

interface TaskData {
  report: string;
  school: string;
  year: string;
  code: string;
  occ: number;
  table: number;
  coords: { x0: number; y0: number; x1: number; y1: number; source: string } | null;
  fields: FieldRow[];
}

interface ReportInfo {
  key: string;
  year: string;
  school: string;
  deptTotal: number;
  loaded: number;
  loadedRows: number;
  counts: Record<string, number>;
  undetermined: number;
  provenanceComplete: boolean;
  missingReason: string | null;
  imageSha: string | null;
  ocr: string | null;
}

const show = (v: string | null): string => (v === null ? "∅(null)" : v === "" ? "␣(empty)" : v);

/** 簡短狀態文案（僅供校對者辨識進度；已確認／已修改只是人工校對狀態）。 */
const shortStatus = (s: string | undefined): string =>
  s === "confirmed" ? "已確認"
  : s === "corrected" ? "已修改"
  : s === "undetermined" ? "待處理"
  : s === "needs_second_review" ? "待覆核"
  : "待校對";

export default function ReviewPage() {
  const [reports, setReports] = useState<ReportInfo[]>([]);
  const [report, setReport] = useState("114-008");
  const [items, setItems] = useState<QueueItem[]>([]);
  const [filter, setFilter] = useState("all");
  const [collapsed, setCollapsed] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [occ, setOcc] = useState(0);
  const [task, setTask] = useState<TaskData | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [editVal, setEditVal] = useState("");
  const [editReason, setEditReason] = useState("");
  const [msg, setMsg] = useState("");
  const [quality, setQuality] = useState<{ report: { knownLimits: string[]; reviewReady: boolean; reviewReadyReason: string; uncoveredCodes: string[]; note: string } | null; depts: { code: string; occ: number; identityReliable: string; pendingGaps: string[]; mappingIssue: string | null; reviewStatus: string }[] } | null>(null);
  const [blocks, setBlocks] = useState("");
  const [showQuality, setShowQuality] = useState(false);
  const [histCode, setHistCode] = useState<string | null>(null);
  const [hist, setHist] = useState<unknown[]>([]);
  const [err, setErr] = useState("");
  const queueEndRef = useRef<HTMLDivElement | null>(null);
  const [pendingScroll, setPendingScroll] = useState(false);

  const loadAll = useCallback(async (rep: string) => {
    const rr = await adminFetch("/api/review/reports");
    setReports(((await rr.json()).reports ?? []) as ReportInfo[]);
    const q = await adminFetch(`/api/review/queue?report=${encodeURIComponent(rep)}`);
    setItems((((await q.json()).items ?? []) as QueueItem[]));
    try {
      const qq = await adminFetch(`/api/review/quality?report=${encodeURIComponent(rep)}`);
      setQuality(await qq.json());
    } catch { setQuality(null); }
    try {
      const bb = await adminFetch("/api/review/blocks");
      setBlocks(((await bb.json()).body ?? "") as string);
    } catch { setBlocks(""); }
  }, []);

  useEffect(() => {
    loadAll(report).catch((e) => setErr(String(e)));
  }, [loadAll, report]);

  // 成功保存後才捲動佇列到底部（DOM 更新後執行；失敗／取消／切換報表不觸發）。
  useEffect(() => {
    if (!pendingScroll) return;
    const t = requestAnimationFrame(() => {
      queueEndRef.current?.scrollIntoView({ block: "end" });
      setPendingScroll(false);
    });
    return () => cancelAnimationFrame(t);
  }, [pendingScroll, items]);

  const openTask = useCallback(async (rep: string, c: string, o: number) => {
    setCode(c);
    setOcc(o);
    setEditIdx(null);
    setMsg("");
    const r = await adminFetch(`/api/review/task?report=${encodeURIComponent(rep)}&code=${encodeURIComponent(c)}&occ=${o}`);
    setTask(await r.json());
  }, []);

  const cur = useMemo(() => reports.find((r) => r.key === report) ?? null, [reports, report]);
  const filtered = useMemo(
    () => items.filter((i) => filter === "all" || i.status === filter),
    [items, filter],
  );
  const pending = useMemo(() => items.filter((i) => i.status === "pending").length, [items]);

  const act = useCallback(
    async (index: number, action: string) => {
      setErr("");
      setMsg("");
      const body: Record<string, unknown> = { report, code, occ, field: index, action };
      if (action === "correct") {
        body.value = editVal;
        if (editReason.trim()) body.reason = editReason;
      }
      const r = await adminFetch("/api/review/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await r.json();
      if (!r.ok) {
        setErr(j.error ?? "submit failed");
        return;
      }
      setEditIdx(null);
      setEditVal("");
      setEditReason("");
      if (code !== null) await openTask(report, code, occ);
      await loadAll(report);
      setMsg(action === "correct" ? "已保存修改。" : "已記錄 OK。");
      setPendingScroll(true);
    },
    [report, code, occ, editVal, editReason, loadAll, openTask],
  );

  const showHist = useCallback(async (c: string, o: number) => {
    setHistCode(`${c}#${o}`);
    const r = await adminFetch(`/api/review/history?report=${encodeURIComponent(report)}&code=${encodeURIComponent(c)}&occ=${o}`);
    setHist(((await r.json()).records ?? []) as unknown[]);
  }, [report]);

  return (
    <main style={{ display: "flex", height: "100vh", fontFamily: "system-ui, sans-serif", fontSize: 14 }}>
      <AdminTokenBar />
      {/* A. queue */}
      {!collapsed && (
        <aside style={{ width: 320, minWidth: 320, borderRight: "1px solid #ccc", overflowY: "auto", padding: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong>審查佇列</strong>
            <button onClick={() => setCollapsed(true)}>收合</button>
          </div>
          <div style={{ margin: "8px 0" }}>
            <label>報表：</label>
            <select value={report} onChange={(e) => { setReport(e.target.value); setCode(null); setTask(null); }}>
              {reports.map((r) => (
                <option key={r.key} value={r.key}>{r.key}（載入 {r.loaded}/{r.deptTotal}）</option>
              ))}
            </select>
          </div>
          {cur && (
            <div style={{ fontSize: 12, border: "1px solid #ddd", padding: 6, marginBottom: 8 }}>
              <div>列數 {cur.loadedRows}・待校對 {pending}・待處理 {cur.undetermined}</div>
              <div>原圖 {cur.imageSha ? "齊" : "缺"}・OCR {cur.ocr ? "齊" : "缺"}・provenance {cur.provenanceComplete ? "完整" : "不完整"}</div>
              {cur.missingReason && <div style={{ color: "#a60" }}>注意：{cur.missingReason}</div>}
            </div>
          )}
          <div style={{ margin: "8px 0", display: "flex", flexWrap: "wrap", gap: 4 }}>
            {[["all", "全部"], ["pending", "待校對"], ["confirmed", "已確認"], ["corrected", "已修改"], ["undetermined", "待處理"], ["needs_second_review", "待覆核"]].map(([f, label]) => (
              <button key={f} onClick={() => setFilter(f)} style={{ fontWeight: filter === f ? "bold" : "normal" }}>
                {label}
              </button>
            ))}
          </div>
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {filtered.map((i) => (
              <li key={i.key} style={{ padding: "6px 4px", borderBottom: "1px solid #eee", background: code === i.code && occ === i.occ ? "#eef" : undefined }}>
                <button onClick={() => openTask(i.report, i.code, i.occ)} style={{ all: "unset", cursor: "pointer", display: "block", width: "100%" }}>
                  <div>
                    {isComplete(i)
                      ? <span style={{ color: "#15803d", fontWeight: "bold" }} aria-label="已完成">✓ 已完成</span>
                      : <span style={{ color: "#666" }} aria-label="待校對">○ 待校對</span>}{" "}
                    <code>{i.code}</code>{i.occ > 0 && <span>（同碼第{i.occ + 1}列）</span>} {i.name}
                  </div>
                  <div style={{ color: "#666", fontSize: 12 }}>{shortStatus(i.status)}・{i.doneFields ?? 0}/{i.fieldCount} 欄・表{i.table}</div>
                </button>
                <button style={{ fontSize: 12 }} onClick={() => showHist(i.code, i.occ)}>歷史</button>
              </li>
            ))}
          </ul>
          <div ref={queueEndRef} aria-hidden="true" />
          {histCode && (
            <div style={{ borderTop: "2px solid #999", marginTop: 8, paddingTop: 8 }}>
              <strong>歷史：{histCode}</strong> <button onClick={() => setHistCode(null)}>關閉</button>
              <pre style={{ fontSize: 11, whiteSpace: "pre-wrap" }}>{JSON.stringify(hist, null, 1)}</pre>
            </div>
          )}
        </aside>
      )}
      {collapsed && (
        <aside style={{ width: 48, minWidth: 48, borderRight: "1px solid #ccc", padding: 8 }}>
          <button onClick={() => setCollapsed(false)}>展開</button>
        </aside>
      )}

      {/* B. image */}
      <section style={{ flex: 2, minWidth: 0, overflow: "hidden", display: "flex", flexDirection: "column", borderRight: "1px solid #ccc" }}>
        <div style={{ padding: 8, borderBottom: "1px solid #ccc", display: "flex", gap: 8, alignItems: "center" }}>
          <strong>原圖（{report}，唯讀）</strong>
          <button onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))}>＋</button>
          <button onClick={() => setZoom((z) => Math.max(0.25, +(z - 0.25).toFixed(2)))}>－</button>
          <button onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>重設</button>
          <button onClick={() => setPan((p) => ({ ...p, x: p.x - 60 }))}>◀</button>
          <button onClick={() => setPan((p) => ({ ...p, x: p.x + 60 }))}>▶</button>
          <span style={{ fontSize: 12 }}>縮放 {zoom}×</span>
        </div>
        <div style={{ flex: 1, overflow: "auto", background: "#222" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/review/image?report=${encodeURIComponent(report)}`}
            alt={`${report} 原圖`}
            draggable={false}
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: "top left", maxWidth: "none" }}
          />
        </div>
        <div style={{ padding: 8, borderTop: "1px solid #ccc", fontSize: 12 }}>
          {task?.coords
            ? `列區域（近似）：x[${task.coords.x0}-${task.coords.x1}] y[${task.coords.y0}-${task.coords.y1}]（${task.coords.source}）`
            : "無座標：本表儲存格無可信框選位置，僅能整圖對照。"}
        </div>
      </section>

      {/* C. fields */}
      <section style={{ flex: 1.4, minWidth: 360, display: "flex", flexDirection: "column" }}>
        <div style={{ padding: 8, borderBottom: "1px solid #ccc", position: "sticky", top: 0, background: "#fff" }}>
          <strong>{task ? `${task.code}${task.occ > 0 ? `（同碼第${task.occ + 1}列）` : ""}（表${task.table}）` : "請從左側開啟校系"}</strong>
          {err && <div style={{ color: "red" }}>{err}</div>}
          {msg && <div style={{ color: "green" }}>{msg}</div>}
          <div style={{ marginTop: 4 }}>
            <button onClick={() => setShowQuality((s) => !s)}>{showQuality ? "隱藏品質摘要" : "顯示品質摘要"}</button>
          </div>
          {showQuality && (
            <div style={{ fontSize: 12, border: "1px solid #ddd", padding: 6, marginTop: 4, maxHeight: 220, overflowY: "auto" }}>
              <div><strong>報表品質（{report}，可重算）</strong></div>
              <div>是否可審查：{quality?.report ? (quality.report.reviewReady ? `可（${quality.report.reviewReadyReason}）` : `否（${quality.report.reviewReadyReason}）`) : "未知"}</div>
              <div>已知品質限制：</div>
              <ul style={{ margin: "4px 0", paddingLeft: 18 }}>
                {(quality?.report?.knownLimits ?? ["未知"]).map((l) => <li key={l}>{l}</li>)}
              </ul>
              <div>未覆蓋校系碼（缺 OCR＝未覆蓋，不得解讀為官方不存在）：{(quality?.report?.uncoveredCodes ?? []).join("、") || "無（或未知）"}</div>
              <div style={{ marginTop: 4 }}><strong>校系層級（本報表前 200 列摘要）</strong></div>
              <ul style={{ margin: "4px 0", paddingLeft: 18 }}>
                {(quality?.depts ?? []).slice(0, 200).filter((d) => d.code === task?.code || (d.pendingGaps.length > 0 || d.mappingIssue)).slice(0, 20).map((d) => (
                  <li key={`${d.code}#${d.occ}`}>{d.code}{d.occ > 0 ? `#${d.occ}` : ""}：身分 {d.identityReliable}・審查 {d.reviewStatus}{d.mappingIssue ? `・${d.mappingIssue}` : ""}{d.pendingGaps.length ? `・待處理 ${d.pendingGaps.join("；")}` : ""}</li>
                ))}
              </ul>
              <div style={{ marginTop: 4 }}><strong>取得阻塞（目標總數未知，不報整體覆蓋率）</strong></div>
              <pre style={{ whiteSpace: "pre-wrap", fontSize: 11 }}>{blocks || "載入中…"}</pre>
              <div>{quality?.report?.note}</div>
            </div>
          )}
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: 8 }}>
          <div style={{ fontSize: 12, color: "#555", marginBottom: 8 }}>
            逐欄核對原圖後按 OK；有誤按修改。已確認／已修改僅為人工校對狀態，非官方驗證。
          </div>
          {task?.fields.map((f) => (
            <div key={f.index} style={{ border: "1px solid #ddd", marginBottom: 8, padding: 8 }}>
              <div><strong>{f.label}</strong>（{shortStatus(f.record?.status)}）</div>
              <div>原始 OCR：<code>{show(f.raw)}</code></div>
              {f.record && f.record.history.length > 0 && (
                <div style={{ fontSize: 12 }}>
                  {show(f.record.history[f.record.history.length - 1]?.from ?? null)} →{" "}
                  {show(f.record.history[f.record.history.length - 1]?.to ?? null)}
                  {f.record.history.some((h) => h.reason) && (
                    <span>・備註：{f.record.history.filter((h) => h.reason).map((h) => h.reason).join("｜")}</span>
                  )}
                </div>
              )}
              {editIdx === f.index ? (
                <div style={{ marginTop: 6 }}>
                  <div style={{ fontSize: 12, color: "#555" }}>目前 OCR 值：<code>{show(f.raw)}</code></div>
                  <input value={editVal} onChange={(e) => setEditVal(e.target.value)} placeholder="輸入正確內容（空字串須填備註）" style={{ width: "100%", marginTop: 4 }} />
                  <input value={editReason} onChange={(e) => setEditReason(e.target.value)} placeholder="備註（選填；空值修正必填）" style={{ width: "100%", marginTop: 4 }} />
                  <div style={{ marginTop: 4, display: "flex", gap: 4 }}>
                    <button onClick={() => act(f.index, "correct")}>提交</button>
                    <button onClick={() => setEditIdx(null)}>取消</button>
                  </div>
                </div>
              ) : (
                <div style={{ marginTop: 6, display: "flex", gap: 4 }}>
                  <button onClick={() => act(f.index, "confirm")}>OK</button>
                  <button onClick={() => { setEditIdx(f.index); setEditVal(f.raw ?? ""); setEditReason(""); }}>修改</button>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
