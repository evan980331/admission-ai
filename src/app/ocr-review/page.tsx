"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { adminFetch } from "@/lib/admin-fetch";
import { AdminTokenBar } from "@/components/AdminTokenBar";

type Status = "pending" | "verified" | "rejected" | "unreadable" | "unresolved";

interface CandidateValue {
  value: string | null;
  confidence: number | null;
  source: string | null;
  occurrences: number;
}

interface Candidate {
  candidateId: string;
  identityKey: string;
  status: Status;
  academicYear: number;
  schoolCode: string;
  schoolName: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  programType: string | null;
  quota: string | null;
  genderRequirement: string | null;
  eqFlag: string | null;
  needsReview: boolean;
  reviewReasons: string[];
  imagePath: string | null;
  sha256: string | null;
  sourceUrl: string | null;
  sourcePageUrl: string | null;
  parserVersion: string | null;
  researchOnly: boolean;
  decision: {
    status: Status;
    confirmedBy: string | null;
    confirmedAt: string | null;
    confirmedValues: Record<string, string | null> | null;
    notes: string | null;
    secondReviewAgreed: boolean | null;
  } | null;
  riskLevel: string;
  riskScore: number;
  fieldName: string | null;
  originalValue: string | null;
  candidateValue: string | null | (string | null)[];
  candidateValues: CandidateValue[] | null;
  anomalyStatus: string | null;
  anomalyReasons: string[];
  anomalyDescription: string | null;
  confidence: number | null;
  image: string | null;
  rawImagePath: string | null;
  rawImageSha256: string | null;
  hasRealConflict: boolean | null;
  _dupInfo: { mergedFrom: number; duplicateRemoved: number } | null;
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

const STATUS_COLOR: Record<Status, string> = {
  pending: "#9a6200",
  verified: "#15803d",
  rejected: "#b91c1c",
  unreadable: "#6b7280",
  unresolved: "#ca8a04",
};

const trunc = (v: string | null, n = 40) => {
  if (v === null || v === undefined) return "—";
  const s = String(v);
  return s.length > n ? s.slice(0, n) + "…" : s;
};

export default function OcrReviewPage() {
  const [year, setYear] = useState<number | null>(null);
  const [schoolCode, setSchoolCode] = useState("");
  const [statusFilter, setStatusFilter] = useState<Status | "">("");
  const [page, setPage] = useState(1);
  const [queue, setQueue] = useState<QueueResponse | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const imgContainerRef = useRef<HTMLDivElement>(null);
  const imgElRef = useRef<HTMLImageElement>(null);
  const [imageLoadState, setImageLoadState] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const [imageErrorMsg, setImageErrorMsg] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const [translateX, setTranslateX] = useState(0);
  const [translateY, setTranslateY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0, tx: 0, ty: 0 });
  const [pointerId, setPointerId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(page), limit: "200" });
      if (year) params.set("year", String(year));
      if (schoolCode) params.set("schoolCode", schoolCode);
      if (statusFilter) params.set("status", statusFilter);
      const res = await adminFetch(`/api/ocr-review/queue?${params.toString()}`, {
        cache: "no-store",
      });
      const j = (await res.json()) as QueueResponse & { error?: string };
      if (!res.ok || !j.ok) throw new Error(j.error ?? "載入複核佇列失敗");
      setQueue(j);
      if (!selectedId && j.data.length > 0) {
        const firstPending =
          j.data.find((c) => c.status === "pending") ?? j.data[0];
        setSelectedId(firstPending.candidateId);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "載入失敗");
    } finally {
      setLoading(false);
    }
  }, [year, schoolCode, statusFilter, page]);

  useEffect(() => { load(); }, [load]);

  const submit = useCallback(
    async (cid: string, st: Status, fieldName: string | null) => {
      let confirmedValues: Record<string, string | null> | null = null;
      let notes: string | null = null;
      if (st === "verified" && fieldName) {
        const fix = prompt(
          `是否要修正「${fieldName}」的 OCR 結果？留空則保留 OCR 原始值。`,
        );
        if (fix !== null) {
          confirmedValues = { [fieldName]: fix === "" ? null : fix };
          notes = fix === "" ? "保留 OCR 原始值（未修正）" : `手動修正為：${fix}`;
        }
      }
      if (st === "rejected") {
        notes = prompt("標記理由（來源本身缺漏／不適用）：") ?? null;
      }
      const res = await adminFetch("/api/ocr-review/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidateId: cid,
          status: st,
          confirmedBy: null,
          confirmedValues,
          notes,
          sourceSha256: null,
        }),
      });
      const j = await res.json();
      if (!res.ok || !(j as { ok?: boolean }).ok) {
        setError((j as { error?: string }).error ?? "儲存失敗");
        return;
      }
      setMessage("已儲存複核決定");
      setQueue((q) => {
        if (!q) return q;
        return {
          ...q,
          data: q.data.map((c) =>
            c.candidateId === cid
              ? { ...c, status: st as Status, decision: j.data as any }
              : c,
          ),
        };
      });
      if (st !== "pending") setSelectedId(null);
    },
    [],
  );

  // Image URL from selected candidate
  const selected = useMemo(
    () => queue?.data.find((c) => c.candidateId === selectedId) ?? null,
    [queue, selectedId],
  );
  const imgWeb = selected ? selected.rawImagePath?.replace(/\\/g, "/") : null;
  const imageUrl = useMemo(
    () => (imgWeb ? `/api/ocr-review/image?path=${encodeURIComponent(imgWeb)}` : null),
    [imgWeb],
  );

  const handleImageLoad = () => {
    setImageLoadState("ready");
    setImageErrorMsg(null);
    fitToContainer();
  };

  const handleImageError = () => {
    setImageLoadState("error");
    setImageErrorMsg(
      `圖片載入失敗：${selected?.image ?? "未知檔名"}\n路徑：${selected?.rawImagePath ?? selected?.imagePath ?? "—"}`,
    );
    setScale(1);
    setTranslateX(0);
    setTranslateY(0);
  };

  // 統一的邊界限制：根據容器尺寸、圖片顯示尺寸及目前縮放比例動態計算
  const constrainPosition = useCallback(
    (tx: number, ty: number, s: number) => {
      const container = imgContainerRef.current;
      const img = imgElRef.current;
      if (!container || !img) return { x: tx, y: ty };
      const vw = container.clientWidth;
      const vh = container.clientHeight;
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      const scaledW = iw * s;
      const scaledH = ih * s;

      let x = tx;
      let y = ty;

      // 圖片小於容器時保持置中；大於容器時限制在邊界內，不可露出空白
      if (scaledW <= vw) {
        x = (vw - scaledW) / 2;
      } else {
        x = Math.min(0, Math.max(vw - scaledW, x));
      }
      if (scaledH <= vh) {
        y = (vh - scaledH) / 2;
      } else {
        y = Math.min(0, Math.max(vh - scaledH, y));
      }

      return { x, y };
    },
    [],
  );

  // 適合視窗：等比例 contain，置中
  const fitToContainer = useCallback(() => {
    const container = imgContainerRef.current;
    const img = imgElRef.current;
    if (!container || !img) return;
    const vw = container.clientWidth;
    const vh = container.clientHeight;
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!vw || !vh || !iw || !ih) return;
    const fitScale = Math.min(vw / iw, vh / ih);
    const clampedScale = Math.min(Math.max(fitScale, 0.5), 5);
    setScale(clampedScale);
    setTranslateX((vw - iw * clampedScale) / 2);
    setTranslateY((vh - ih * clampedScale) / 2);
  }, []);

  // 滾輪縮放：以滑鼠游標位置為縮放中心，縮放後保持同一圖片點在同一螢幕位置
  const onWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();
      const container = imgContainerRef.current;
      const img = imgElRef.current;
      if (!container || !img) return;
      const delta = -e.deltaY * 0.001;
      const newScale = Math.min(Math.max(0.5, scale + delta), 5);
      const rect = container.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      const beforeX = (cx - translateX) / scale;
      const beforeY = (cy - translateY) / scale;
      const nx = cx - beforeX * newScale;
      const ny = cy - beforeY * newScale;
      const constrained = constrainPosition(nx, ny, newScale);
      setScale(newScale);
      setTranslateX(constrained.x);
      setTranslateY(constrained.y);
    },
    [scale, translateX, translateY, constrainPosition],
  );

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setIsDragging(true);
    setPointerId(e.pointerId);
    setDragStart({ x: e.clientX, y: e.clientY, tx: translateX, ty: translateY });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  }, [translateX, translateY]);

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!isDragging || e.pointerId !== pointerId) return;
      e.preventDefault();
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;
      const constrained = constrainPosition(dragStart.tx + dx, dragStart.ty + dy, scale);
      setTranslateX(constrained.x);
      setTranslateY(constrained.y);
    },
    [isDragging, pointerId, dragStart, scale, constrainPosition],
  );

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    setIsDragging(false);
    setPointerId(null);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
  }, [pointerId]);

  const onPointerCancel = useCallback((e: React.PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    setIsDragging(false);
    setPointerId(null);
  }, [pointerId]);

  const zoomIn = useCallback(() => {
    setScale((prevScale) => {
      const newScale = Math.min(prevScale + 0.1, 5);
      const container = imgContainerRef.current;
      const img = imgElRef.current;
      if (!container || !img) return newScale;
      const vw = container.clientWidth;
      const vh = container.clientHeight;
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      const scaledW = iw * newScale;
      const scaledH = ih * newScale;
      let x = translateX;
      let y = translateY;
      if (scaledW <= vw) x = (vw - scaledW) / 2;
      else x = Math.min(0, Math.max(vw - scaledW, x));
      if (scaledH <= vh) y = (vh - scaledH) / 2;
      else y = Math.min(0, Math.max(vh - scaledH, y));
      setTranslateX(x);
      setTranslateY(y);
      return newScale;
    });
  }, [translateX, translateY]);

  const zoomOut = useCallback(() => {
    setScale((prevScale) => {
      const newScale = Math.max(prevScale - 0.1, 0.5);
      const container = imgContainerRef.current;
      const img = imgElRef.current;
      if (!container || !img) return newScale;
      const vw = container.clientWidth;
      const vh = container.clientHeight;
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      const scaledW = iw * newScale;
      const scaledH = ih * newScale;
      let x = translateX;
      let y = translateY;
      if (scaledW <= vw) x = (vw - scaledW) / 2;
      else x = Math.min(0, Math.max(vw - scaledW, x));
      if (scaledH <= vh) y = (vh - scaledH) / 2;
      else y = Math.min(0, Math.max(vh - scaledH, y));
      setTranslateX(x);
      setTranslateY(y);
      return newScale;
    });
  }, [translateX, translateY]);

  const fitView = useCallback(() => {
    fitToContainer();
  }, [fitToContainer]);

  // 圖片切換時：重設縮放與位置，等待新圖片載入後重新 fit
  useEffect(() => {
    if (!imageUrl) return;
    setTranslateX(0);
    setTranslateY(0);
    setScale(1);
    const img = imgElRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      fitToContainer();
    } else {
      const t = setTimeout(fitToContainer, 200);
      return () => clearTimeout(t);
    }
  }, [imageUrl, fitToContainer]);

  // 容器尺寸變更時重新適應視窗（ResizeObserver）
  useEffect(() => {
    const container = imgContainerRef.current;
    if (!container) return;
    const ro = new ResizeObserver(() => {
      const img = imgElRef.current;
      if (!img || !img.naturalWidth) return;
      fitToContainer();
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, [fitToContainer]);

  const decidedCount = queue ? queue.data.filter((c) => c.decision !== null).length : 0;
  const pendingCount = queue ? (queue.statusCounts.pending ?? 0) : 0;

  if (!queue) {
    return (
      <main style={{ padding: 24, maxWidth: 700, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}>
        <h1>OCR 候選複核</h1>
        <AdminTokenBar />
        {loading ? <div>載入中…</div> : error && <div style={{ color: "#b00" }}>{error}</div>}
      </main>
    );
  }

  return (
    <div style={{ height: "100dvh", overflow: "hidden", display: "flex", flexDirection: "column", fontFamily: "system-ui, sans-serif", background: "#f3f4f6" }}>
      <header style={{ background: "#111827", color: "#fff", padding: "14px 24px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h1 style={{ fontSize: 17, margin: 0 }}>P12.1 OCR 候選複核 — Batch 1（111 年）</h1>
        <span style={{ fontSize: 12, color: "#9ca3af", borderLeft: "1px solid #374151", paddingLeft: 10, marginLeft: 10 }}>
          研究用資料，research_only，不寫入正式招生資料
        </span>
      </header>

      <AdminTokenBar />
      <div style={{ flex: 1, overflow: "hidden", display: "flex" }}>
        {/* Left: directory */}
        <aside style={{ width: "30%", minWidth: 260, maxWidth: 420, background: "#fff", borderRight: "1px solid #e5e7eb", overflowY: "auto", display: "flex", flexDirection: "column" }}>
          <div style={{ padding: 12, borderBottom: "1px solid #e5e7eb", background: "#f9fafb" }}>
            <h2 style={{ margin: 0, fontSize: 14, color: "#111827" }}>異常項目目錄</h2>
            <p style={{ fontSize: 11, color: "#6b7280", margin: "4px 0 0" }}>{queue.meta.total} 筆異常 · {decidedCount} 已複核 · {pendingCount} 待複核</p>
          </div>
          <div style={{ padding: 10 }}>
            <div style={{ display: "flex", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
              <select value={year ?? ""} onChange={(e) => { setPage(1); setYear(e.target.value ? Number(e.target.value) : null); }} style={{ padding: "3px 6px", fontSize: 11 }}>
                <option value="">年度全部</option>
                {[111, 112, 113, 114].map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
              <input value={schoolCode} onChange={(e) => { setPage(1); setSchoolCode(e.target.value); }} placeholder="學校代碼" style={{ padding: "3px 6px", fontSize: 11, flex: 1, minWidth: 90 }} />
              <select value={statusFilter} onChange={(e) => { setPage(1); setStatusFilter(e.target.value as Status); }} style={{ padding: "3px 6px", fontSize: 11 }}>
                <option value="">狀態全部</option>
                {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button onClick={load} style={{ padding: "3px 8px", fontSize: 11, cursor: "pointer" }}>查詢</button>
            </div>
            <div style={{ fontSize: 11, color: "#6b7280", marginBottom: 6, display: "flex", gap: 12, flexWrap: "wrap" }}>
              {Object.entries(queue.statusCounts).map(([k, v]) => (
                <span key={k} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 2, background: STATUS_COLOR[k as Status], display: "inline-block" }} />
                  {STATUS_LABEL[k as Status]}：{v}
                </span>
              ))}
            </div>
          </div>
          <div style={{ flex: 1, overflowY: "auto", padding: 6 }}>
            {queue.data.map((c) => {
              const decided = c.decision !== null;
              const isSelected = selectedId === c.candidateId;
              return (
                <div key={c.candidateId} onClick={() => setSelectedId(c.candidateId)} style={{ padding: "8px 10px", borderBottom: "1px solid #f3f4f6", background: isSelected ? "#dbeafe" : decided ? "#f0fdf4" : "#fff", cursor: "pointer", fontSize: 11.5 }}>
                  <div style={{ fontWeight: 700, color: "#111827", marginBottom: 2, display: "flex", justifyContent: "space-between", gap: 6 }}>
                    <span>{c.academicYear} 年</span>
                    <span style={{ fontSize: 10, color: "#6b7280" }}>{c.schoolCode}</span>
                  </div>
                  <div style={{ color: "#374151", marginBottom: 2 }}>{c.schoolName ? trunc(c.schoolName, 18) : "—"}{c.departmentName ? ` · ${trunc(c.departmentName, 14)}` : ""}</div>
                  <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 10.5, color: "#6b7280", marginBottom: 4 }}>{c.departmentCode ?? "—"} · {c.fieldName ?? "—"}</div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <span style={{ fontSize: 9.5, padding: "1px 6px", borderRadius: 8, background: STATUS_COLOR[c.status] + "15", color: STATUS_COLOR[c.status], border: `1px solid ${STATUS_COLOR[c.status]}40` }}>{STATUS_LABEL[c.status]}</span>
                    {c._dupInfo && <span style={{ fontSize: 9, color: "#6b7280" }}>(多候選×{c._dupInfo.mergedFrom})</span>}
                    {decided && <span style={{ fontSize: 9, color: "#15803d" }}>✓ 已複核</span>}
                  </div>
                  {c.hasRealConflict && <div style={{ fontSize: 10, color: "#b91c1c", marginTop: 3 }}>⚠ 多候選值（{c.candidateValues ? c.candidateValues.length : 0}）</div>}
                </div>
              );
            })}
            {queue.data.length === 0 && <div style={{ padding: 14, color: "#6b7280", fontSize: 12, textAlign: "center" }}>無符合條件的異常項目</div>}
          </div>
        </aside>

        {/* Middle: image viewer - minimal working version */}
        <section style={{ flex: 1, minWidth: 0, background: "#fff", borderRight: "1px solid #e5e7eb", display: "flex", flexDirection: "column", position: "relative" }}>
          <div style={{ padding: 10, borderBottom: "1px solid #e5e7eb", background: "#f9fafb", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 14, color: "#111827" }}>原始圖片對照</h2>
            <div style={{ fontSize: 11, color: "#6b7280" }}>{selected ? selected.image + " (" + selected.academicYear + " 年)" : "未選取"}</div>
          </div>
          <div
            ref={imgContainerRef}
            onWheel={onWheel}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onDragStart={(e) => e.preventDefault()}
            style={{
              flex: 1,
              overflow: "hidden",
              position: "relative",
              background: "#e5e7eb",
              touchAction: "none",
              cursor: isDragging ? "grabbing" : imageUrl ? "grab" : "default",
              minHeight: 0,
            }}
          >
            {imageLoadState === "loading" && (
              <div style={{ color: "#6b7280", fontSize: 13 }}>載入圖片中…</div>
            )}
            {imageLoadState === "error" && (
              <div style={{
                position: "absolute", top: 12, left: 12, right: 12,
                background: "#fee2e2", color: "#991b1b", border: "1px solid #fca5a5",
                padding: 10, borderRadius: 6, fontSize: 11.5, textAlign: "center", zIndex: 10,
                whiteSpace: "pre-wrap",
              }}>
                {imageErrorMsg}
              </div>
            )}
            {imageUrl ? (
              <img
                ref={imgElRef}
                src={imageUrl}
                alt={selected?.image ?? ""}
                draggable={false}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  transform: `translate(${translateX}px, ${translateY}px) scale(${scale})`,
                  transformOrigin: "0 0",
                  cursor: isDragging ? "grabbing" : "grab",
                  userSelect: "none",
                  display: "block",
                }}
                title={`SHA256: ${selected?.rawImageSha256 ?? selected?.sha256 ?? "—"}\n檔案：${selected?.image}\n路徑：${selected?.rawImagePath ?? selected?.imagePath}`}
                onLoad={handleImageLoad}
                onError={handleImageError}
              />
            ) : (
              <div style={{ color: "#9ca3af", fontSize: 13 }}>無原始圖片可供檢視</div>
            )}
          </div>
          <div style={{ padding: 8, background: "#f9fafb", borderTop: "1px solid #e5e7eb", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {selected ? (
              <>
                <button
                  onClick={zoomOut}
                  disabled={scale <= 0.5}
                  style={{ padding: "3px 8px", fontSize: 11, cursor: "pointer", opacity: scale <= 0.5 ? 0.5 : 1 }}
                >縮小</button>
                <button
                  onClick={zoomIn}
                  disabled={scale >= 5}
                  style={{ padding: "3px 8px", fontSize: 11, cursor: "pointer", opacity: scale >= 5 ? 0.5 : 1 }}
                >放大</button>
                <button onClick={fitView} style={{ padding: "3px 8px", fontSize: 11, cursor: "pointer" }}>適合視窗</button>
                <span style={{ fontSize: 11, color: "#6b7280", fontFamily: "ui-monospace, monospace" }}>({(scale * 100).toFixed(0)}%)</span>
                <span style={{ fontSize: 11, color: "#6b7280", fontFamily: "ui-monospace, monospace" }}>SHA256：{selected.rawImageSha256 ?? selected.sha256 ?? "—"}</span>
                {imageUrl && (
                  <a href={imageUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: "#2563eb", marginLeft: 8 }}>開啟原始檔</a>
                )}
              </>
            ) : (
              <span style={{ fontSize: 11, color: "#9ca3af" }}>請從左側選取異常項目</span>
            )}
          </div>
        </section>

        {/* Right: OCR data & modification */}
        <aside style={{ width: "34%", minWidth: 300, maxWidth: 520, background: "#fff", overflowY: "auto", display: "flex", flexDirection: "column" }}>
          <div style={{ padding: 12, borderBottom: "1px solid #e5e7eb", background: "#f9fafb" }}>
            <h2 style={{ margin: 0, fontSize: 14, color: "#111827" }}>OCR 資料及修改說明</h2>
            <p style={{ fontSize: 11, color: "#6b7280", margin: "4px 0 0" }}>{selected ? selected.fieldName ?? "欄位" : "—"}</p>
          </div>
          {!selected ? (
            <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "#9ca3af", fontSize: 13 }}>請從左側目錄選取異常項目</div>
          ) : (
            <div style={{ flex: 1, padding: 12, overflowY: "auto" }}>
              <div style={{ marginBottom: 10, borderBottom: "1px solid #e5e7eb", paddingBottom: 8 }}>
                <div style={{ fontSize: 10, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 4 }}>基本資訊</div>
                <table style={{ width: "100%", fontSize: 12, borderCollapse: "collapse" }}>
                  <tr><td style={{ padding: "3px 6px", width: 80, verticalAlign: "top" }}>年度</td><td style={{ padding: "3px 6px" }}>{selected.academicYear}</td></tr>
                  <tr><td style={{ padding: "3px 6px", verticalAlign: "top" }}>學校</td><td style={{ padding: "3px 6px" }}>{selected.schoolCode}{selected.schoolName ? ` · ${selected.schoolName}` : ""}</td></tr>
                  <tr><td style={{ padding: "3px 6px", verticalAlign: "top" }}>校系</td><td style={{ padding: "3px 6px" }}>{selected.departmentCode ?? "—"}{selected.departmentName ? ` · ${selected.departmentName}` : ""}</td></tr>
                  <tr><td style={{ padding: "3px 6px", verticalAlign: "top" }}>欄位</td><td style={{ padding: "3px 6px" }}>{selected.fieldName ?? "—"}</td></tr>
                </table>
              </div>
              <div style={{ marginBottom: 10, borderBottom: "1px solid #e5e7eb", paddingBottom: 8 }}>
                <div style={{ fontSize: 10, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 4 }}>OCR 辨識結果</div>
                <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 12, background: "#f3f4f6", padding: 8, borderRadius: 4, border: "1px solid #e5e7eb", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>{selected.originalValue == null ? "（無 / 空白）" : String(selected.originalValue)}</div>
                <div style={{ fontSize: 10.5, color: "#6b7280", marginTop: 4 }}>信心：{selected.confidence == null ? "—" : selected.confidence}{selected.candidateValues?.length && selected.candidateValues.length > 1 ? ` · 多候選值（${selected.candidateValues.length}）` : ""}</div>
              </div>
              {selected.candidateValues && selected.candidateValues.length > 0 && (
                <div style={{ marginBottom: 10, borderBottom: "1px solid #e5e7eb", paddingBottom: 8 }}>
                  <div style={{ fontSize: 10, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 4 }}>所有候選值及來源</div>
                  {selected.candidateValues.map((cv, i) => (
                    <div key={i} style={{ marginBottom: 6, fontSize: 12 }}>
                      <div style={{ fontWeight: 600, color: "#111827", marginBottom: 2 }}>候選值 {i + 1}</div>
                      <div style={{ fontFamily: "ui-monospace, monospace", background: "#f3f4f6", padding: "4px 8px", borderRadius: 3, marginBottom: 2, whiteSpace: "pre-wrap" }}>{cv.value == null ? "（無 / 空白）" : String(cv.value)}</div>
                      <div style={{ fontSize: 10.5, color: "#6b7280" }}>來源：{cv.source ?? "—"}{cv.confidence != null ? ` · 信心 ${cv.confidence}` : ""}{cv.occurrences > 1 ? ` · 出現 ${cv.occurrences} 次` : ""}</div>
                    </div>
                  ))}
                  {selected.hasRealConflict && <div style={{ fontSize: 10.5, color: "#b91c1c", marginTop: 6 }}>⚠ 偵測到多個不同候選值，須人工判斷孰正孰誤。</div>}
                </div>
              )}
              <div style={{ marginBottom: 10, borderBottom: "1px solid #e5e7eb", paddingBottom: 8 }}>
                <div style={{ fontSize: 10, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 4 }}>異常原因及判斷依據</div>
                <div style={{ fontSize: 12, color: "#b91c1c", fontWeight: 600, marginBottom: 4 }}>{selected.anomalyStatus ?? selected.reviewReasons.join(",")}</div>
                <div style={{ fontSize: 11.5, color: "#374151", whiteSpace: "pre-wrap" }}>{selected.anomalyDescription ?? selected.reviewReasons.join(", ")}</div>
              </div>
              <div style={{ marginBottom: 10, borderBottom: "1px solid #e5e7eb", paddingBottom: 8 }}>
                <div style={{ fontSize: 10, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 4 }}>原始圖片及定位資訊</div>
                <table style={{ width: "100%", fontSize: 11.5, borderCollapse: "collapse" }}>
                  <tr><td style={{ padding: "3px 6px", width: 80, verticalAlign: "top" }}>檔案</td><td style={{ padding: "3px 6px", wordBreak: "break-all" }}>{selected.image ?? "—"}</td></tr>
                  <tr><td style={{ padding: "3px 6px", verticalAlign: "top" }}>SHA256</td><td style={{ padding: "3px 6px", wordBreak: "break-all", fontFamily: "ui-monospace, monospace", fontSize: 10.5 }}>{selected.rawImageSha256 ?? selected.sha256 ?? "—"}</td></tr>
                  <tr><td style={{ padding: "3px 6px", verticalAlign: "top" }}>路徑</td><td style={{ padding: "3px 6px", wordBreak: "break-all", fontFamily: "ui-monospace, monospace", fontSize: 10.5 }}>{selected.rawImagePath ?? selected.imagePath ?? "—"}</td></tr>
                </table>
              </div>
              <div style={{ marginBottom: 8, borderBottom: "1px solid #e5e7eb", paddingBottom: 8 }}>
                <div style={{ fontSize: 10, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>複核操作</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button onClick={() => submit(selected.candidateId, "verified", null)} disabled={selected.decision?.status === "verified"} style={{ padding: "4px 10px", fontSize: 11, background: "#15803d", color: "#fff", border: "none", borderRadius: 4, cursor: "pointer", flex: 1 }}>{selected.decision?.status === "verified" ? "已確認" : "確認正確"}</button>
                  <button onClick={() => submit(selected.candidateId, "verified", selected.fieldName)} disabled={selected.decision?.status === "verified"} style={{ padding: "4px 10px", fontSize: 11, background: "#2563eb", color: "#fff", border: "none", borderRadius: 4, cursor: "pointer", flex: 1 }}>修正結果</button>
                  <button onClick={() => submit(selected.candidateId, "unreadable", selected.fieldName)} disabled={selected.decision?.status === "unreadable"} style={{ padding: "4px 10px", fontSize: 11, background: "#6b7280", color: "#fff", border: "none", borderRadius: 4, cursor: "pointer", flex: 1 }}>無法判讀</button>
                  <button onClick={() => submit(selected.candidateId, "rejected", selected.fieldName)} disabled={selected.decision?.status === "rejected"} style={{ padding: "4px 10px", fontSize: 11, background: "#b91c1c", color: "#fff", border: "none", borderRadius: 4, cursor: "pointer", flex: 1 }}>來源缺漏/不適用</button>
                </div>
              </div>
              {selected.decision && (
                <div style={{ marginBottom: 8 }}>
                  <div style={{ fontSize: 10, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 4 }}>複核紀錄</div>
                  <div style={{ background: "#f0fdf4", padding: 8, borderRadius: 4, border: "1px solid #bbf7d0", fontSize: 11.5 }}>
                    <div style={{ fontWeight: 600, color: "#15803d", marginBottom: 2 }}>{STATUS_LABEL[selected.decision.status]}</div>
                    <div style={{ color: "#374151", marginBottom: 2 }}>審查者：{selected.decision.confirmedBy ?? "—"} · {selected.decision.confirmedAt?.slice(0, 16)}</div>
                    {selected.decision.confirmedValues && <div style={{ color: "#15803d", marginBottom: 2, fontFamily: "ui-monospace, monospace", fontSize: 10.5 }}>修正值：{JSON.stringify(selected.decision.confirmedValues)}</div>}
                    {selected.decision.notes && <div style={{ color: "#6b7280", fontSize: 10.5, whiteSpace: "pre-wrap" }}>{selected.decision.notes}</div>}
                  </div>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      <div style={{ marginTop: 12, padding: "0 24px 24px", fontSize: 12, color: "#6b7280" }}>
        異常去重說明：相同欄位若出現多個不同 OCR 候選值，已合併為單一審查項目並列出所有候選值與來源；純重複（同值）項目已移除。
        原始 OCR 值不會被覆蓋，複核決定僅追加紀錄至 data/research/ocr-review/decisions.jsonl。
      </div>
    </div>
  );
}
