"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { adminFetch } from "@/lib/admin-fetch";
import { AdminTokenBar } from "@/components/AdminTokenBar";

interface P50Issue { kind: string; detail: string; source: string; }
interface P50Item {
  key: string; year: string; school: string; code: string; group: string | null;
  groups: string[];
  issues: P50Issue[]; status: string;
}
interface P50Task {
  item: P50Item;
  utw: Record<string, string | null> | null;
  imageValues: { name: string | null; quota: string | null; eq: string | null } | null;
  codeMapping: { utwCode: string; imageCode: string; status: "proposed-unconfirmed" | "human-confirmed" | "amended-unconfirmed"; reason: string } | null;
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

const MAP_STATUS_LABEL: Record<string, string> = {
  "proposed-unconfirmed": "待確認（僅供對照）",
  "human-confirmed": "已人工確認（非 CAC 驗證）",
  "amended-unconfirmed": "已修改待確認",
};

const show = (v: string | null | undefined): string =>
  v === null || v === undefined ? "未提供" : v === "" ? "未提供（空）" : v;

function fieldRows(task: P50Task): { label: string; raw: string | null; cur: string | null }[] {
  const u = task.utw ?? {};
  const iv = task.imageValues;
  return [
    { label: "校系名稱", raw: iv?.name ?? null, cur: u.depName ?? null },
    { label: "招生名額", raw: iv?.quota ?? null, cur: u.enrollment ?? null },
    { label: "篩選順序一門檻", raw: null, cur: u.filter1 ?? null },
    { label: "篩選順序二門檻", raw: null, cur: u.filter2 ?? null },
    { label: "篩選順序三門檻", raw: null, cur: u.filter3 ?? null },
    { label: "超額篩選", raw: iv?.eq ?? null, cur: u.excess ?? null },
  ];
}

export default function P50Workbench() {
  const [items, setItems] = useState<P50Item[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [filter, setFilter] = useState("all");
  const [key, setKey] = useState<string | null>(null);
  const [task, setTask] = useState<P50Task | null>(null);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [mapCode, setMapCode] = useState("");
  const [mapReason, setMapReason] = useState("");
  const [mapSummary, setMapSummary] = useState<null | {
    newCode: string; target: { name: string | null; quota: string | null; eq: string | null } | null;
  }>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const boxRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null);

  const loadQueue = useCallback(async () => {
    const r = await adminFetch("/api/review/p50-queue");
    const j = await r.json();
    setItems(j.items ?? []);
    setCounts(j.counts ?? {});
  }, []);

  useEffect(() => { loadQueue().catch((e) => setErr(String(e))); }, [loadQueue]);

  const openTask = useCallback(async (k: string) => {
    setKey(k);
    setMsg("");
    setErr("");
    const r = await adminFetch(`/api/review/p50-task?key=${encodeURIComponent(k)}`);
    const j = (await r.json()) as P50Task;
    if (!r.ok) { setErr("讀取失敗"); setTask(null); return; }
    setTask(j);
    // 修改欄預設留白：空白＝不修改此欄（placeholder 顯示目前值供參考）。
    setEdit({});
    // 映射草稿預設為目前報表代碼；系統代碼（task key）永不改寫。
    const cur = (j as P50Task).codeMapping?.imageCode ?? (j as P50Task).item.code;
    setMapCode(cur);
    setMapReason("");
    setMapSummary(null);
    setScale(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const filtered = useMemo(
    () => items.filter((i) => filter === "all" || i.status === filter || i.issues.some((x) => x.kind === filter)),
    [items, filter],
  );

  const advance = useCallback(async (fromKey: string | null) => {
    await loadQueue();
    // 下一筆：同篩選條件下第一筆待審；跳過不留紀錄（保持待審）。
    // 注意：直接讀取最新佇列，避免在 setState updater 內做副作用。
    try {
      const r = await adminFetch("/api/review/p50-queue");
      const j = await r.json();
      const list: P50Item[] = (j.items ?? []).filter((i: P50Item) =>
        filter === "all" || i.status === filter || i.issues.some((x) => x.kind === filter));
      const idx = list.findIndex((i) => i.key === fromKey);
      const next = list[(idx + 1) % Math.max(list.length, 1)];
      if (next && next.key !== fromKey) await openTask(next.key);
      else if (list.length === 0) setTask(null);
    } catch (e) {
      setErr(String(e));
    }
  }, [filter, loadQueue, openTask]);

  const act = useCallback(async (action: "confirm" | "correct", value?: string) => {
    if (!key) return;
    setErr("");
    setMsg("");
    const body: Record<string, unknown> = { key, action };
    if (action === "correct") {
      body.value = value ?? "";
      // 以實際送出的修改內容判定是否為空（edit 預設全空，空白＝不修改）。
      if (!value || value === "{}") {
        setErr("沒有可儲存的修改內容。");
        return;
      }
    }
    if (task?.image?.imageSha) body.imageSha = task.image.imageSha;
    if (task) body.evidence = task.item.issues.map((x) => `${x.kind}:${x.source}`);
    const r = await adminFetch("/api/review/p50-submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = await r.json();
    if (!r.ok) { setErr(j.error ?? "儲存失敗，已保留輸入"); return; }
    setMsg(action === "confirm" ? "已確認，前往下一筆。" : "已儲存修正，前往下一筆。");
    setEdit({});
    await advance(key);
  }, [key, task, advance]);

  const curReportCode = task?.codeMapping?.imageCode ?? task?.item.code ?? "";

  const previewMap = useCallback(async () => {
    if (!task) return;
    setErr("");
    const nc = mapCode.trim();
    if (!/^\d{6}$/.test(nc)) { setErr("報表代碼須為六位數字。"); return; }
    try {
      const r = await adminFetch(`/api/review/p50-image-values?school=${encodeURIComponent(task.item.school)}&code=${encodeURIComponent(nc)}`);
      const j = await r.json();
      setMapSummary({ newCode: nc, target: j.found ? { name: j.name ?? null, quota: j.quota ?? null, eq: j.eq ?? null } : null });
    } catch (e) { setErr(String(e)); }
  }, [task, mapCode]);

  const submitMap = useCallback(async (kind: "confirm-map" | "amend-map") => {
    if (!key || !task) return;
    setErr("");
    setMsg("");
    const oldCode = task.codeMapping?.imageCode ?? task.item.code;
    const newCode = kind === "confirm-map" ? oldCode : mapCode.trim();
    const reason = mapReason.trim();
    if (kind === "amend-map" && newCode === oldCode) { setErr("報表代碼未變更；確認現況請用「確認目前映射」。"); return; }
    const body: Record<string, unknown> = {
      key,
      action: kind === "confirm-map" ? "confirm" : "correct",
      mapping: { systemCode: task.item.code, oldReportCode: oldCode, newReportCode: newCode, reason },
    };
    if (kind === "amend-map") {
      if (!reason) { setErr("修改報表代碼必須填寫原因。"); return; }
      body.value = JSON.stringify({ reportCode: newCode });
      body.reason = reason;
    } else if (reason) {
      body.reason = reason;
    }
    if (task.image?.imageSha) body.imageSha = task.image.imageSha;
    body.evidence = task.item.issues.map((x) => `${x.kind}:${x.source}`);
    const r = await adminFetch("/api/review/p50-submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = await r.json();
    if (!r.ok) { setErr(j.error ?? "儲存失敗，已保留輸入"); return; }
    setMsg(kind === "confirm-map" ? "映射已確認（仍非 CAC 驗證），留在本筆。" : "映射修改已記錄（待再確認），留在本筆。");
    setMapSummary(null);
    setMapReason("");
    await openTask(key);
  }, [key, task, mapCode, mapReason, openTask]);

  const revertMap = useCallback(() => {
    setMapCode(curReportCode);
    setMapReason("");
    setMapSummary(null);
    setErr("");
    setMsg("已還原尚未提交的映射修改。");
  }, [curReportCode]);

  const retainPending = useCallback(async () => {
    setErr("");
    await advance(key);
    setMsg("已保留待審，未寫入任何紀錄。");
  }, [advance, key]);

  // ---- 圖片拖曳＋游標縮放 ----
  const onWheel = useCallback((e: React.WheelEvent) => {
    const box = boxRef.current;
    const img = imgRef.current;
    if (!box || !img) return;
    e.preventDefault();
    const rect = box.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    setScale((s) => {
      const next = Math.min(6, Math.max(0.2, s * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
      setPan((p) => {
        const k = next / s;
        const nx = cx - (cx - p.x) * k;
        const ny = cy - (cy - p.y) * k;
        // 寬鬆邊界：放大後仍可拖回，圖片不會完全遺失
        const w = img.naturalWidth * next;
        const h = img.naturalHeight * next;
        const mx = Math.max(rect.width, w) + 200;
        const my = Math.max(rect.height, h) + 200;
        return { x: Math.min(mx, Math.max(-mx, nx)), y: Math.min(my, Math.max(-my, ny)) };
      });
      return next;
    });
  }, []);

  // React 的 onWheel 是 passive，無法 preventDefault；改用原生非 passive 監聽避免整頁捲動。
  const onWheelRef = useRef(onWheel);
  useEffect(() => { onWheelRef.current = onWheel; });
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const h = (e: WheelEvent) => {
      e.preventDefault();
      onWheelRef.current(e as unknown as React.WheelEvent);
    };
    box.addEventListener("wheel", h, { passive: false });
    return () => box.removeEventListener("wheel", h);
  }, []);

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("a,button")) return;
    e.preventDefault();
    dragRef.current = { x: e.clientX, y: e.clientY, tx: pan.x, ty: pan.y };
    (e.currentTarget as HTMLElement).setPointerCapture?.((e.nativeEvent as PointerEvent).pointerId);
  }, [pan]);

  const onMouseMove = useCallback((e: React.MouseEvent) => {
    const d = dragRef.current;
    if (!d) return;
    e.preventDefault();
    setPan({ x: d.tx + (e.clientX - d.x), y: d.ty + (e.clientY - d.y) });
  }, []);

  const fitView = useCallback(() => {
    const box = boxRef.current;
    const img = imgRef.current;
    if (!box || !img || !img.naturalWidth) { setScale(1); setPan({ x: 0, y: 0 }); return; }
    const rect = box.getBoundingClientRect();
    setScale(Math.min(rect.width / img.naturalWidth, (rect.height || 600) / img.naturalHeight, 3));
    setPan({ x: 0, y: 0 });
  }, []);

  const resetView = useCallback(() => { setScale(1); setPan({ x: 0, y: 0 }); }, []);

  const imgSrc = task?.image?.strip
    ? `/api/review/p50-image?strip=${encodeURIComponent(task.image.strip)}`
    : task?.image?.reportImage
      ? `/api/review/image?report=${encodeURIComponent(`${task.item.year}-${task.item.school}`)}`
      : null;

  const rows = task ? fieldRows(task) : [];
  const diffs = useMemo(() => {
    if (!task) return [] as string[];
    const out: string[] = [];
    for (const r of fieldRows(task)) {
      const a = (r.raw ?? "").trim();
      const b = (r.cur ?? "").trim();
      if (a !== b) out.push(`${r.label}：原始報表「${show(r.raw)}」 vs 系統整理「${show(r.cur)}」`);
    }
    return out;
  }, [task]);

  return (
    <main style={{ display: "flex", height: "100vh", fontFamily: "system-ui, sans-serif", fontSize: 14 }}>
      <AdminTokenBar />
      {/* 左：佇列 */}
      <aside style={{ width: 300, minWidth: 300, overflowY: "auto", borderRight: "1px solid #ccc", padding: 12 }}>
        <strong>P5.0 審查佇列</strong>
        <div style={{ fontSize: 12, color: "#555", margin: "4px 0" }}>
          共 {counts.total ?? items.length} 筆・待審 {counts.pending ?? 0}・已確認 {counts.confirm ?? 0}・已修改 {counts.correct ?? 0}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 8 }}>
          {["all", "pending", "rekey", "offset", "variant", "unmapped", "unverified", "insufficient", "verify"].map((f) => (
            <button key={f} onClick={() => setFilter(f)} style={{ fontWeight: filter === f ? "bold" : "normal", fontSize: 12 }}>{f === "all" ? "全部" : f}</button>
          ))}
        </div>
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {filtered.map((i) => (
            <li key={i.key} style={{ padding: "6px 4px", borderBottom: "1px solid #eee", background: key === i.key ? "#eef" : undefined }}>
              <button onClick={() => openTask(i.key)} style={{ all: "unset", cursor: "pointer", display: "block", width: "100%" }}>
                <div><code>{i.code}</code> <span style={{ color: "#666", fontSize: 12 }}>{i.year}／{i.school}{i.group ? `／${i.group}` : ""}</span></div>
                <div style={{ fontSize: 12 }}>{i.status !== "pending" ? `✓ ${STATUS_LABEL[i.status] ?? i.status}` : `○ ${i.issues.map((x) => KIND_LABEL[x.kind] ?? x.kind).join("＋")}`}</div>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      {/* 中：圖片（拖曳平移＋游標縮放） */}
      <section style={{ flex: 2.4, minWidth: 0, display: "flex", flexDirection: "column", borderRight: "1px solid #ccc" }}>
        <div style={{ padding: 8, borderBottom: "1px solid #ccc", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <strong>原圖（唯讀）</strong>
          <button onClick={() => setScale((s) => Math.min(6, +(s * 1.25).toFixed(2)))}>＋</button>
          <button onClick={() => setScale((s) => Math.max(0.2, +(s / 1.25).toFixed(2)))}>－</button>
          <button onClick={fitView}>適合視窗</button>
          <button onClick={resetView}>重設檢視</button>
          <span style={{ fontSize: 12 }}>縮放 {scale.toFixed(2)}×・左鍵拖曳平移・滾輪以游標為中心縮放</span>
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
      <div
        ref={boxRef}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={() => { dragRef.current = null; }}
        onMouseLeave={() => { dragRef.current = null; }}
        style={{ flex: 1, overflow: "hidden", background: "#222", cursor: "grab", userSelect: "none", touchAction: "none" }}
      >
          {imgSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={imgRef}
              src={imgSrc}
              alt="原圖"
              draggable={false}
              onLoad={fitView}
              style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`, transformOrigin: "top left", maxWidth: "none", pointerEvents: "auto" }}
            />
          ) : (
            <div style={{ color: "#eee", padding: 24, fontSize: 13 }}>
              {task ? (
                <div>
                  <div>本地無此圖：{task.noImageReason}</div>
                  <div style={{ marginTop: 8 }}>請開啓 <a style={{ color: "#9cf" }} href={task.image?.reportPageUrl} target="_blank" rel="noreferrer">CAC 報表頁（新分頁）</a>
                    {" "}或 <a style={{ color: "#9cf" }} href={task.image?.utwUrl} target="_blank" rel="noreferrer">UTW 系頁（新分頁）</a>核對。</div>
                </div>
              ) : "請從左側開啟審查項目。"}
            </div>
          )}
        </div>
      </section>

      {/* 右：資料對照＋兩種操作 */}
      <section style={{ flex: 1.2, minWidth: 340, display: "flex", flexDirection: "column" }}>
        <div style={{ flex: 1, overflowY: "auto", padding: 8 }}>
          {task ? (
            <>
              <div><strong><code>{task.item.code}</code> {task.item.year}／{task.item.school}</strong>（{STATUS_LABEL[task.item.status] ?? task.item.status}）</div>
              {task.codeMapping && (
                <div style={{ marginTop: 6, padding: 6, background: "#fff8e1", border: "1px solid #e0c36a", fontSize: 13 }}>
                  <strong>代碼重編{task.codeMapping.status === "human-confirmed" ? "已人工確認" : task.codeMapping.status === "amended-unconfirmed" ? "已修改待確認" : "待確認"}</strong>：
                  系統代碼 <code>{task.codeMapping.utwCode}</code>
                  {" ↔ "}報表代碼 <code>{task.codeMapping.imageCode}</code>
                  <div style={{ fontSize: 12, color: "#555" }}>下方「原始報表」取自報表代碼；{task.codeMapping.reason}</div>
                  <div style={{ fontSize: 12, color: "#555" }}>
                    {task.codeMapping.status === "human-confirmed"
                      ? "此映射已由人工確認，但仍非 CAC 驗證，不進入正式結果。"
                      : "未確認映射僅供對照，不得進入正式結果。"}
                  </div>
                </div>
              )}
              {task.item.groups.length > 0 && (
                <div style={{ marginTop: 6, fontSize: 12, color: "#555" }}>
                  分組：{task.item.groups.join("、")}（同代碼多分組不可合併，需分別確認）
                </div>
              )}
              <div style={{ marginTop: 8 }}><strong>代碼映射</strong> <span style={{ fontSize: 12, color: "#555" }}>（系統任務 ID 不因改報表代碼而變）</span></div>
              <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse", marginTop: 4 }}>
                <tbody>
                  <tr style={{ borderTop: "1px solid #eee" }}><td>系統任務代碼</td><td><code>{task.item.code}</code>（唯讀）</td></tr>
                  <tr style={{ borderTop: "1px solid #eee" }}><td>目前報表代碼</td><td><code>{curReportCode}</code></td></tr>
                  <tr style={{ borderTop: "1px solid #eee" }}><td>映射狀態</td><td>{task.codeMapping ? (MAP_STATUS_LABEL[task.codeMapping.status] ?? task.codeMapping.status) : "同碼直連（無重編）"}</td></tr>
                  <tr style={{ borderTop: "1px solid #eee" }}><td>報表側校系</td><td><code>{show(task.imageValues?.name)}／{show(task.imageValues?.quota)}</code></td></tr>
                  <tr style={{ borderTop: "1px solid #eee" }}><td>證據來源</td><td style={{ fontSize: 12 }}>rekey 提案＋條帶影像（單人判讀，待第二人確認；非 CAC 驗證）</td></tr>
                </tbody>
              </table>
              <div style={{ marginTop: 4 }}>
                <label style={{ fontSize: 12 }}>新報表代碼（六位數字）</label>
                <input value={mapCode} onChange={(e) => { setMapCode(e.target.value); setMapSummary(null); }} style={{ width: "100%" }} />
              </div>
              <div style={{ marginTop: 4 }}>
                <label style={{ fontSize: 12 }}>修改原因（改代碼必填）</label>
                <input value={mapReason} onChange={(e) => setMapReason(e.target.value)} placeholder="例如：條帶 002102 列為特殊教育學系／15，與系統列一致" style={{ width: "100%" }} />
              </div>
              <div style={{ marginTop: 4, display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button onClick={() => void submitMap("confirm-map")}>確認目前映射</button>
                <button onClick={() => void previewMap()}>預覽摘要</button>
                <button onClick={revertMap}>還原</button>
                <button onClick={() => void retainPending()} title="不寫入紀錄，直接看下一筆（保持待審）">保留待審</button>
              </div>
              {mapSummary && (
                <div style={{ marginTop: 6, padding: 6, background: "#eef6ee", border: "1px solid #9c9", fontSize: 13 }}>
                  <strong>確認摘要</strong>
                  <div>系統代碼 <code>{task.item.code}</code>（不變）</div>
                  <div>報表代碼 <code>{curReportCode}</code> → <code>{mapSummary.newCode}</code></div>
                  <div>新代碼對應：<code>{mapSummary.target ? `${show(mapSummary.target.name)}／${show(mapSummary.target.quota)}` : "無圖列（未驗證的新代碼）"}</code></div>
                  <div>系統整理：<code>{show(task.utw?.depName)}／{show(task.utw?.enrollment)}</code></div>
                  <div>映射狀態：改為「已修改待確認」；原因：{mapReason.trim() || "（未填）"}</div>
                  <div style={{ fontSize: 12, color: "#555" }}>人工確認不等於 CAC 驗證；伺服器將再驗格式／校碼前綴／衝突／身分一致性，不符即退回。</div>
                  <div style={{ marginTop: 4 }}><button onClick={() => void submitMap("amend-map")} style={{ fontWeight: "bold" }}>確認送出</button></div>
                </div>
              )}
              <div style={{ marginTop: 8 }}><strong>資料對照</strong> <span style={{ fontSize: 12, color: "#555" }}>（原始報表 vs 系統整理）</span></div>
              <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse", marginTop: 4 }}>
                <thead><tr style={{ textAlign: "left", color: "#555" }}><th>欄位</th><th>原始報表</th><th>系統整理</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label} style={{ borderTop: "1px solid #eee" }}>
                      <td>{r.label}</td>
                      <td><code>{show(r.raw)}</code></td>
                      <td><code>{show(r.cur)}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ marginTop: 8 }}><strong>差異在哪</strong></div>
              {diffs.length === 0
                ? <div style={{ fontSize: 13 }}>兩邊一致（或皆未提供）。</div>
                : <ul style={{ fontSize: 13, paddingLeft: 18, margin: "4px 0" }}>{diffs.map((d, n) => <li key={n}>{d}</li>)}</ul>}
              <div style={{ fontSize: 12, color: "#555", marginTop: 4 }}>
                問題：{task.item.issues.map((x) => KIND_LABEL[x.kind] ?? x.kind).join("、")}
              </div>

              <div style={{ marginTop: 8 }}><strong>修改（選填）</strong></div>
              {rows.map((r) => (
                <div key={r.label} style={{ marginTop: 4 }}>
                  <label style={{ fontSize: 12 }}>{r.label}（目前：{show(r.cur)}）</label>
                  <input
                    value={edit[r.label] ?? ""}
                    onChange={(e) => setEdit((p) => ({ ...p, [r.label]: e.target.value }))}
                    placeholder={`保留空白＝不修改此欄`}
                    style={{ width: "100%" }}
                  />
                </div>
              ))}
              <details style={{ marginTop: 8 }}>
                <summary style={{ fontSize: 13, cursor: "pointer" }}>進階資訊（原始資料／雜湊／技術細節）</summary>
                <pre style={{ fontSize: 11, background: "#f6f6f6", padding: 6, whiteSpace: "pre-wrap" }}>{JSON.stringify({ utw: task.utw, imageSha: task.image?.imageSha ?? null, history: task.history }, null, 1)}</pre>
              </details>
              {task.history.length > 0 && (
                <div style={{ marginTop: 8, fontSize: 12 }}>
                  <strong>本次紀錄</strong>
                  <ul style={{ paddingLeft: 18, margin: "4px 0" }}>
                    {task.history.map((h, n) => <li key={n}>{h.ts}・{h.action}{h.value ? ` → ${h.value}` : ""}{h.reason ? `・${h.reason}` : ""}</li>)}
                  </ul>
                </div>
              )}
              {err && <div style={{ color: "red" }}>{err}</div>}
              {msg && <div style={{ color: "green" }}>{msg}</div>}
            </>
          ) : (
            <div>{err ? <span style={{ color: "red" }}>{err}</span> : "請從左側開啟審查項目。"}</div>
          )}
        </div>
        {task && (
          <div style={{ borderTop: "1px solid #ccc", padding: 8, display: "flex", gap: 8, background: "#fff", position: "sticky", bottom: 0 }}>
            <button onClick={() => act("confirm")} style={{ flex: 1, padding: "10px 0", fontSize: 15, fontWeight: "bold" }}>OK</button>
            <button onClick={() => {
              const changed: Record<string, string> = {};
              for (const [k, v] of Object.entries(edit)) if (v.trim() !== "") changed[k] = v.trim();
              if (Object.keys(changed).length === 0) { setErr("沒有填寫任何修改內容；未修改請按 OK。"); return; }
              void act("correct", JSON.stringify(changed));
            }} style={{ flex: 1, padding: "10px 0", fontSize: 15 }}>採用修改</button>
          </div>
        )}
      </section>
    </main>
  );
}
