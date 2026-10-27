"use client";

import { useCallback, useMemo, useState } from "react";

const PROGRAMS = ["application", "stars", "distribution", "tech_application"] as const;
const SUBJECTS = [
  { key: "chinese", label: "國文" },
  { key: "english", label: "英文" },
  { key: "mathA", label: "數學 A" },
  { key: "mathB", label: "數學 B" },
  { key: "social", label: "社會" },
  { key: "science", label: "自然" },
] as const;
const LISTENING = ["A", "B", "C", "F"] as const;

interface ScoreInput {
  academicYear: number;
  chinese: number | null;
  english: number | null;
  mathA: number | null;
  mathB: number | null;
  social: number | null;
  science: number | null;
  listening: string | null;
  gender: string | null;
}

interface FitCheckRequest {
  academicYear: number;
  programType: string;
  scores: ScoreInput;
  departmentCodes?: string[];
  interests?: string[];
  regions?: string[];
  excludedRegions?: string[];
}

interface SubjectCheck {
  subject: string;
  requirement: string | null;
  standard: string | null;
  threshold: number | null;
  studentLevel: number | null;
  verdict: "pass" | "fail" | "undecidable";
  reason: string;
}

interface EligibilityVerdict {
  academicYear: number;
  schoolCode: string;
  departmentCode: string;
  departmentName: string | null;
  status: "meets-thresholds" | "fails-thresholds" | "insufficient-data";
  computability: "computable" | "partial" | "insufficient";
  checks: SubjectCheck[];
  weightedReference: { steps: unknown[]; skipped: string[]; total: number | null };
  secondStage: Array<{ name: string; requirement: string | null; weight: string | null }>;
  risks: string[];
  missingData: string[];
  provenance: { sourceUrl: string | null; dataVersion: string | null; standardsTrust?: unknown };
}

interface SuitabilityVerdict {
  schoolCode: string;
  departmentCode: string;
  departmentName: string | null;
  overlapCount: number;
  matchedKeywords: string[];
  notes: Array<{ kind: string; text: string }>;
  warnings: string[];
}

interface FitCheckResponse {
  academicYear: number;
  programType: string;
  eligibility: EligibilityVerdict[];
  suitability: SuitabilityVerdict[];
  probability: { available: false; reason: string };
  warnings: string[];
}

const STATUS_LABEL: Record<string, string> = {
  "meets-thresholds": "符合可驗證篩選條件",
  "fails-thresholds": "不符合可驗證篩選條件",
  "insufficient-data": "資料不足或無法判定",
};
const STATUS_COLOR: Record<string, string> = {
  "meets-thresholds": "#15803d",
  "fails-thresholds": "#b00020",
  "insufficient-data": "#9a6200",
};
const VERDICT_LABEL: Record<string, string> = {
  pass: "符合",
  fail: "不符合",
  undecidable: "無法判定",
};
const VERDICT_COLOR: Record<string, string> = {
  pass: "#15803d",
  fail: "#b00020",
  undecidable: "#9a6200",
};

export default function FitCheckPage() {
  const [req, setReq] = useState<FitCheckRequest>({
    academicYear: 115,
    programType: "application",
    scores: {
      academicYear: 115,
      chinese: null,
      english: null,
      mathA: null,
      mathB: null,
      social: null,
      science: null,
      listening: null,
      gender: null,
    },
    interests: [],
    regions: [],
    excludedRegions: [],
  });
  const [result, setResult] = useState<FitCheckResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const setScore = useCallback((key: string, value: string) => {
    const n = Number(value);
    const parsed = value.trim() === "" ? null : Number.isFinite(n) ? n : null;
    setReq((p) => ({ ...p, scores: { ...p.scores, [key]: parsed } }));
  }, []);

  const setYear = useCallback((y: number) => {
    setReq((p) => ({ ...p, academicYear: y, scores: { ...p.scores, academicYear: y } }));
  }, []);

  const run = useCallback(async () => {
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const res = await fetch("/api/fit-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req),
      });
      const j = (await res.json()) as FitCheckResponse & { error?: string };
      if (!res.ok) {
        setError(j.error ?? "判定失敗");
        setResult(null);
        return;
      }
      setResult(j);
      if (j.eligibility.length === 0) {
        setMessage("查無符合條件的校系（請檢查年度與招生管道）。");
      } else {
        const nMeet = j.eligibility.filter((e) => e.status === "meets-thresholds").length;
        const nFail = j.eligibility.filter((e) => e.status === "fails-thresholds").length;
        const nUnk = j.eligibility.filter((e) => e.status === "insufficient-data").length;
        setMessage(
          `共 ${j.eligibility.length} 校系：${nMeet} 符合・${nFail} 不符合・${nUnk} 無法判定。`,
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "網路錯誤");
      setResult(null);
    } finally {
      setLoading(false);
    }
  }, [req]);

  const depScores = useMemo(() => {
    const m = new Map<string, { pass: number; fail: number; undecidable: number }>();
    for (const e of result?.eligibility ?? []) {
      let cur = m.get(e.departmentCode) ?? { pass: 0, fail: 0, undecidable: 0 };
      for (const c of e.checks) {
        if (c.verdict === "pass") cur.pass++;
        else if (c.verdict === "fail") cur.fail++;
        else cur.undecidable++;
      }
      m.set(e.departmentCode, cur);
    }
    return m;
  }, [result]);

  const byStatus = useMemo(() => {
    const groups: Record<string, EligibilityVerdict[]> = {
      "meets-thresholds": [],
      "fails-thresholds": [],
      "insufficient-data": [],
    };
    for (const e of result?.eligibility ?? []) groups[e.status].push(e);
    return groups;
  }, [result]);

  const yearOptions = [111, 112, 113, 114, 115].map((y) => <option key={y} value={String(y)}>{y} 年</option>);
  const programOptions = PROGRAMS.map((p) => {
    const label =
      p === "application"
        ? "共同考試（指考）"
        : p === "stars"
          ? "繁星推薦"
          : p === "distribution"
            ? "分發入學"
            : "技職甄試";
    return <option key={p} value={p}>{label}</option>;
  });

  return (
    <main style={{ padding: 20, maxWidth: 1200, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}>
      <h1>規則型落點分析</h1>
      <p style={{ color: "#666", fontSize: 13, marginBottom: 12 }}>
        輸入學測成績與偏好，針對指定年度／招生管道的校系進行「規則型資格判定」。結果僅反映「可驗證的篩選條件」，不等於最終錄取機率。
      </p>

      <div style={{ border: "1px solid #ddd", borderRadius: 8, padding: 16, marginBottom: 16, display: "flex", gap: 16, flexWrap: "wrap" }}>
        <div style={{ minWidth: 220, display: "flex", flexDirection: "column", gap: 8 }}>
          <label style={{ fontSize: 13, fontWeight: 600 }}>學年度</label>
          <select value={String(req.academicYear)} onChange={(e) => setYear(Number(e.target.value))} style={{ padding: "6px 10px" }}>
            {yearOptions}
          </select>
        </div>
        <div style={{ minWidth: 220, display: "flex", flexDirection: "column", gap: 8 }}>
          <label style={{ fontSize: 13, fontWeight: 600 }}>招生管道</label>
          <select value={req.programType} onChange={(e) => setReq((p) => ({ ...p, programType: e.target.value }))} style={{ padding: "6px 10px" }}>
            {programOptions}
          </select>
        </div>
        <div style={{ minWidth: 220, display: "flex", flexDirection: "column", gap: 8 }}>
          <label style={{ fontSize: 13, fontWeight: 600 }}>學測成績（級分，空白＝未填）</label>
          {SUBJECTS.map((s) => (
            <div key={s.key} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
              <span style={{ width: 60 }}>{s.label}</span>
              <input type="number" min="0" max="15" value={req.scores[s.key] ?? ""} onChange={(e) => setScore(s.key, e.target.value)} style={{ width: 50, padding: "4px 6px" }} />
              級分
            </div>
          ))}
          <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
            <span style={{ width: 60 }}>英語聽力</span>
            <select value={req.scores.listening ?? ""} onChange={(e) => setScore("listening", e.target.value)} style={{ width: 70, padding: "4px 6px" }}>
              <option value="">—</option>
              {LISTENING.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
            <span style={{ width: 60 }}>性別</span>
            <input value={req.scores.gender ?? ""} onChange={(e) => setScore("gender", e.target.value)} placeholder="不填＝未指定" style={{ width: 120, padding: "4px 6px" }} />
          </div>
        </div>
        <div style={{ minWidth: 240, display: "flex", flexDirection: "column", gap: 8 }}>
          <label style={{ fontSize: 13, fontWeight: 600 }}>興趣關鍵字（僅影響適合度排序）</label>
          <input value={(req.interests ?? []).join(" ")} onChange={(e) => setReq((p) => ({ ...p, interests: e.target.value.split(/\s+/).filter(Boolean) }))} placeholder="例如：資工 歷史" style={{ padding: "6px 10px" }} />
          <label style={{ fontSize: 13, fontWeight: 600, marginTop: 6, display: "block" }}>排除地區</label>
          <input value={(req.excludedRegions ?? []).join(" ")} onChange={(e) => setReq((p) => ({ ...p, excludedRegions: e.target.value.split(/\s+/).filter(Boolean) }))} placeholder="例如：北部" style={{ padding: "6px 10px" }} />
        </div>
        <div style={{ alignSelf: "end", marginTop: 28 }}>
          <button onClick={run} disabled={loading} style={{ padding: "10px 20px", fontSize: 14, fontWeight: 600, cursor: loading ? "not-allowed" : "pointer" }}>
            {loading ? "判定中…" : "執行規則判定"}
          </button>
        </div>
      </div>

      {error && <div style={{ color: "#b00", marginBottom: 10, padding: 8, background: "#fee", border: "1px solid #fcc", borderRadius: 4 }}>{error}</div>}
      {message && <div style={{ color: "#1a1a1a", marginBottom: 12, fontSize: 13 }}>{message}</div>}

      {result && (
        <>
          <div style={{ display: "flex", gap: 10, marginBottom: 12, fontSize: 12, color: "#555" }}>
            <span><strong>年度：</strong>{result.academicYear}</span>
            <span><strong>管道：</strong>{result.programType}</span>
            <span><strong>機率：</strong>不可估計（{result.probability.reason}）</span>
            {result.warnings.slice(0, 3).map((w, i) => (
              <span key={i} style={{ marginLeft: 10, fontSize: 11, color: "#a60" }}>{w}</span>
            ))}
          </div>

          <section style={{ marginBottom: 16, border: "1px solid #ddd", borderRadius: 8, padding: 12 }}>
            <h2 style={{ marginTop: 0, fontSize: 15 }}>判定結果摘要</h2>
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
              {[
                ["meets-thresholds", "符合篩選條件", "#15803d"],
                ["fails-thresholds", "不符合篩選條件", "#b00020"],
                ["insufficient-data", "無法判定", "#9a6200"],
              ].map(([key, label, color]) => {
                const arr = byStatus[key];
                return (
                  <div key={key} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: "50%", background: color }} />
                    <strong>{label}：</strong>{arr.length} 校系
                  </div>
                );
              })}
            </div>
          </section>

          {[["meets-thresholds", "符合可驗證篩選條件", "#15803d"], ["fails-thresholds", "不符合可驗證篩選條件", "#b00020"], ["insufficient-data", "資料不足／無法判定", "#9a6200"]].map(([key, label, color]) => {
            const arr = byStatus[key];
            if (arr.length === 0) return null;
            return (
              <section key={key} style={{ marginBottom: 18, border: "1px solid #ddd", borderRadius: 8, overflow: "hidden" }}>
                <div style={{ background: color, color: "#fff", padding: "8px 12", fontSize: 14, fontWeight: 600 }}>{label}（{arr.length} 校系）</div>
                <div style={{ padding: 10, overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                    <thead>
                      <tr style={{ textAlign: "left", color: "#555", borderBottom: "2px solid #ccc" }}>
                        <th style={{ padding: "6px 4px" }}>學校</th>
                        <th style={{ padding: "6px 4px" }}>校系代碼</th>
                        <th style={{ padding: "6px 4px" }}>校系名稱</th>
                        <th style={{ padding: "6px 4px" }}>判定依據</th>
                        <th style={{ padding: "6px 4px" }}>缺漏資料</th>
                        <th style={{ padding: "6px 4px" }}>來源與年度</th>
                      </tr>
                    </thead>
                    <tbody>
                      {arr.map((e) => {
                        const s = depScores.get(e.departmentCode) ?? { pass: 0, fail: 0, undecidable: 0 };
                        return (
                          <tr key={`${e.schoolCode}|${e.departmentCode}`} style={{ borderBottom: "1px solid #eee" }}>
                            <td style={{ padding: "5px 4px" }}>{e.schoolCode}</td>
                            <td style={{ padding: "5px 4px", fontFamily: "ui-monospace, monospace" }}>{e.departmentCode}</td>
                            <td style={{ padding: "5px 4px" }}>{e.departmentName ?? "—"}</td>
                            <td style={{ padding: "5px 4px", color: STATUS_COLOR[e.status] }}>{s.pass} 符合・{s.fail} 不符合・{s.undecidable} 無法判定</td>
                            <td style={{ padding: "5px 4px", fontSize: 12, color: "#666" }}>{e.missingData.join("、") || "—"}</td>
                            <td style={{ padding: "5px 4px", fontSize: 11, color: "#777" }}>{e.academicYear} 年・{e.provenance.sourceUrl ?? "來源未記錄"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}

          {result.eligibility.length > 0 && (
            <section style={{ marginTop: 10, border: "1px solid #eee", borderRadius: 8, padding: 12 }}>
              <h2 style={{ marginTop: 0, fontSize: 15 }}>單校系判定細節（範例：{result.eligibility[0].departmentCode}）</h2>
              <DetailVerdict e={result.eligibility[0]} />
            </section>
          )}

          <div style={{ marginTop: 14, fontSize: 12, color: "#666" }}>
            <p><strong>重要限制：</strong>「符合篩選條件」不等於「最終錄取」。二階甄試、申請審查、競爭名額等不在此規則引擎涵蓋範圍。</p>
            <p>機率欄位顯示「不可估計」，原因：{result.probability.reason}。系統不會虛構錄取機率。</p>
          </div>
        </>
      )}
    </main>
  );
}

function DetailVerdict({ e }: { e: EligibilityVerdict }) {
  return (
    <div>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr style={{ textAlign: "left", color: "#555", borderBottom: "2px solid #ccc" }}>
            <th style={{ padding: "6px 4px" }}>科目</th>
            <th style={{ padding: "6px 4px" }}>檢定門檻</th>
            <th style={{ padding: "6px 4px" }}>學生級分</th>
            <th style={{ padding: "6px 4px" }}>判定</th>
            <th style={{ padding: "6px 4px" }}>原因</th>
          </tr>
        </thead>
        <tbody>
          {e.checks.map((c) => (
            <tr key={c.subject} style={{ borderBottom: "1px solid #eee" }}>
              <td style={{ padding: "5px 4px" }}>{c.subject}</td>
              <td style={{ padding: "5px 4px" }}>{c.requirement ?? "—"}</td>
              <td style={{ padding: "5px 4px" }}>{c.studentLevel ?? "未填"}</td>
              <td style={{ padding: "5px 4px", color: VERDICT_COLOR[c.verdict], fontWeight: 600 }}>{VERDICT_LABEL[c.verdict]}</td>
              <td style={{ padding: "5px 4px", fontSize: 12, color: "#555" }}>{c.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {e.risks.length > 0 && (
        <div style={{ marginTop: 8, fontSize: 12, color: "#9a6200" }}>
          <strong>風險提示：</strong>
          <ul style={{ paddingLeft: 18, margin: "4px 0" }}>{e.risks.map((r, i) => <li key={i}>{r}</li>)}</ul>
        </div>
      )}
      {e.secondStage.length > 0 && (
        <div style={{ marginTop: 8, fontSize: 12, color: "#555" }}>
          <strong>二階要求：</strong>
          <ul style={{ paddingLeft: 18, margin: "4px 0" }}>
            {e.secondStage.map((s, i) => (
              <li key={i}>{s.name}{s.requirement ? `（${s.requirement}）` : ""}{s.weight ? `，權重 ${s.weight}` : ""}</li>
            ))}
          </ul>
        </div>
      )}
      <div style={{ marginTop: 8, fontSize: 11, color: "#888" }}>來源：{e.provenance.sourceUrl ?? "—"}・資料版本：{e.provenance.dataVersion ?? "—"}</div>
    </div>
  );
}
