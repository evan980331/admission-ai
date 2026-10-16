"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

interface P50Issue { kind: string; detail: string; source: string; }
interface P50Item {
  key: string; year: string; school: string; code: string; group: string | null;
  issues: P50Issue[]; status: string;
}
interface P50Task {
  item: P50Item;
  utw: Record<string, string | null> | null;
  image: {
    strip: string | null; reportImage: string | null; imageSha: string | null;
    reportPageUrl: string; utwUrl: string;
  } | null;
  noImageReason: string | null;
  history: { action: string; value: string | null; reason: string; ts: string }[];
}

const KIND_LABEL: Record<string, string> = {
  rekey: "重鍵待確認", offset: "偏移待查", variant: "變體仲裁",
  unmapped: "無法對應", unverified: "待 CAC 驗證", insufficient: "證據不足",
  verify: "快速確認",
};
const STATUS_LABEL: Record<string, string> = {
  pending: "待審", confirm: "已確認", correct: "已修改",
  undetermined: "無法判定", needs_evidence: "待補證據",
};

export default function P50Workbench() {
  const [items, setItems] = useState<P50Item[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [filter, setFilter] = useState("all");
  const [key, setKey] = useState<string | null>(null);
  const [task, setTask] = useState<P50Task | null>(null);
  const [zoom, setZoom] = useState(1);
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const loadQueue = useCallback(async () => {
    const r = await fetch("/api/review/p50-queue");
    const j = await r.json();
    setItems(j.items ?? []);
    setCounts(j.counts ?? {});
  }, []);

  useEffect(() => { loadQueue().catch((e) => setErr(String(e))); }, [loadQueue]);

  const openTask = useCallback(async (k: string) => {
    setKey(k);
    setMsg("");
    setErr("");
    setValue("");
    setReason("");
    const r = await fetch(`/api/review/p50-task?key=${encodeURIComponent(k)}`);
    const j = await r.json();
    if (!r.ok) { setErr(j.error ?? "task failed"); setTask(null); return; }
    setTask(j as P50Task);
  }, []);

  const act = useCallback(async (action: string) => {
    if (!key) return;
    setErr("");
    setMsg("");
    const body: Record<string, unknown> = { key, action };
    if (action === "correct") {
      body.value = value;
      if (reason.trim()) body.reason = reason;
    } else if (reason.trim()) {
      body.reason = reason;
    }
    if (task?.image?.imageSha) body.imageSha = task.image.imageSha;
    if (task) body.evidence = task.item.issues.map((i) => `${i.kind}:${i.source}`);
    const r = await fetch("/api/review/p50-submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = await r.json();
    if (!r.ok) { setErr(j.error ?? "submit failed"); return; }
    setValue("");
    setReason("");
    setMsg(`已記錄：${action}`);
    await loadQueue();
    await openTask(key);
  }, [key, value, reason, task, loadQueue, openTask]);

  const filtered = useMemo(
    () => items.filter((i) => filter === "all" || i.status === filter || i.issues.some((x) => x.kind === filter)),
    [items, filter],
  );

  const imgSrc = task?.image?.strip
    ? `/api/review/p50-image?strip=${encodeURIComponent(task.image.strip)}`
    : task?.image?.reportImage
      ? `/api/review/image?report=${encodeURIComponent(`${task.item.year}-${task.item.school}`)}`
      : null;

  return (
    <main style={{ display: "flex", height: "100vh", fontFamily: "system-ui, sans-serif", fontSize: 14 }}>
      {/* left: queue */}
      <aside style={{ width: 340, minWidth: 340, borderRight: "1px solid #ccc", overflowY: "auto", padding: 12 }}>
        <strong>P5.0 審查佇列</strong>
        <div style={{ fontSize: 12, color: "#555", margin: "4px 0" }}>
          共 {(counts.total ?? items.length)} 筆・待審 {counts.pending ?? 0}・
          已確認 {counts.confirm ?? 0}・已修改 {counts.correct ?? 0}・
          無法判定 {counts.undetermined ?? 0}・待補證據 {counts.needs_evidence ?? 0}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 8 }}>
          {["all", "pending", "rekey", "offset", "variant", "unmapped", "unverified", "insufficient", "verify", "confirm", "correct", "undetermined", "needs_evidence"].map((f) => (
            <button key={f} onClick={() => setFilter(f)} style={{ fontWeight: filter === f ? "bold" : "normal", fontSize: 12 }}>
              {KIND_LABEL[f] ?? STATUS_LABEL[f] ?? f}
            </button>
          ))}
        </div>
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {filtered.map((i) => (
            <li key={i.key} style={{ padding: "6px 4px", borderBottom: "1px solid #eee", background: key === i.key ? "#eef" : undefined }}>
              <button onClick={() => openTask(i.key)} style={{ all: "unset", cursor: "pointer", display: "block", width: "100%" }}>
                <div><code>{i.code}</code> <span style={{ color: "#666" }}>{i.year}／{i.school}{i.group ? `／${i.group}` : ""}</span></div>
                <div style={{ fontSize: 12 }}>{i.issues.map((x) => KIND_LABEL[x.kind] ?? x.kind).join("＋")}・{STATUS_LABEL[i.status] ?? i.status}</div>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      {/* middle: image (always shows actual image or explicit source link) */}
      <section style={{ flex: 2, minWidth: 0, display: "flex", flexDirection: "column", borderRight: "1px solid #ccc" }}>
        <div style={{ padding: 8, borderBottom: "1px solid #ccc", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <strong>原圖（唯讀）</strong>
          <button onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))}>＋</button>
          <button onClick={() => setZoom((z) => Math.max(0.25, +(z - 0.25).toFixed(2)))}>－</button>
          <button onClick={() => setZoom(1)}>重設</button>
          <span style={{ fontSize: 12 }}>縮放 {zoom}×</span>
          {task?.image && (
            <span style={{ fontSize: 12 }}>
              來源：
              <a href={task.image.reportPageUrl} target="_blank" rel="noreferrer">CAC 報表頁</a>
              {" ｜ "}
              <a href={task.image.utwUrl} target="_blank" rel="noreferrer">UTW 系頁</a>
              {task.image.imageSha && <span> ｜ SHA {task.image.imageSha.slice(0, 12)}…</span>}
            </span>
          )}
        </div>
        <div style={{ flex: 1, overflow: "auto", background: "#222", display: "flex", alignItems: "flex-start", justifyContent: "center" }}>
          {imgSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imgSrc} alt="原圖" draggable={false} style={{ transform: `scale(${zoom})`, transformOrigin: "top center", maxWidth: "none" }} />
          ) : (
            <div style={{ color: "#eee", padding: 24, fontSize: 13 }}>
              {task ? (
                <>
                  <div>本地無此列圖片：{task.noImageReason}</div>
                  <div style={{ marginTop: 8 }}>
                    請開啓 <a style={{ color: "#9cf" }} href={task.image?.reportPageUrl} target="_blank" rel="noreferrer">CAC 報表頁（新分頁）</a>
                    {" "}或 <a style={{ color: "#9cf" }} href={task.image?.utwUrl} target="_blank" rel="noreferrer">UTW 系頁（新分頁）</a> 核對。
                  </div>
                </>
              ) : "請從左側開啟審查項目"}
            </div>
          )}
        </div>
      </section>

      {/* right: evidence + actions + history */}
      <section style={{ flex: 1.2, minWidth: 360, display: "flex", flexDirection: "column", overflowY: "auto", padding: 8 }}>
        {task ? (
          <>
            <div><strong><code>{task.item.code}</code> {task.item.year}／{task.item.school}</strong>（{STATUS_LABEL[task.item.status]}）</div>
            {task.item.group && <div>組別：{task.item.group}</div>}
            <div style={{ marginTop: 8 }}><strong>問題</strong></div>
            <ul style={{ margin: "4px 0", paddingLeft: 18, fontSize: 13 }}>
              {task.item.issues.map((x, n) => (
                <li key={n}><strong>{KIND_LABEL[x.kind] ?? x.kind}</strong>：{x.detail} <span style={{ color: "#888" }}>（{x.source}）</span></li>
              ))}
            </ul>
            <div style={{ marginTop: 8 }}><strong>UTW 候選</strong></div>
            <pre style={{ fontSize: 12, background: "#f6f6f6", padding: 6 }}>{task.utw ? JSON.stringify(task.utw, null, 1) : "（無 UTW 列；見問題）"}</pre>
            <div style={{ marginTop: 8 }}><strong>操作</strong></div>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
              <button onClick={() => act("confirm")}>確認正確</button>
              <button onClick={() => act("undetermined")}>無法判定</button>
              <button onClick={() => act("needs_evidence")}>退回補證據</button>
            </div>
            <div style={{ marginTop: 6 }}>
              <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="修正值（選「修正資料」時必填）" style={{ width: "100%" }} />
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="備註（選填；空值修正必填）" style={{ width: "100%", marginTop: 4 }} />
              <button style={{ marginTop: 4 }} onClick={() => act("correct")}>修正資料並提交</button>
            </div>
            {msg && <div style={{ color: "green" }}>{msg}</div>}
            {err && <div style={{ color: "red" }}>{err}</div>}
            <div style={{ marginTop: 8 }}><strong>操作歷史</strong></div>
            {task.history.length === 0 ? <div style={{ fontSize: 12 }}>尚無紀錄</div> : (
              <ul style={{ fontSize: 12, paddingLeft: 18 }}>
                {task.history.map((h, n) => (
                  <li key={n}>{h.ts}・{h.action}{h.value ? ` → ${h.value}` : ""}{h.reason ? `・${h.reason}` : ""}</li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <div>{err ? <span style={{ color: "red" }}>{err}</span> : "請從左側開啟審查項目。"}</div>
        )}
      </section>
    </main>
  );
}
