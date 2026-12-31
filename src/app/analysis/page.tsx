"use client";

/**
 * Minimal usable page for the four analysis compute APIs (longterm lane A).
 * Red-line copy is part of the UI contract:
 * - 落點 = historical-standard comparison, NOT a probability/recommendation.
 * - 適合 = keyword matching, NOT a probability/recommendation.
 * - 證據整理 does not score; 文章檢查 does not rewrite or score.
 * - null renders as 資料不足/未填, never as 0. No accuracy is claimed.
 * Inputs are sent to compute endpoints only; nothing is persisted.
 */
import { useState } from "react";

const SUBJECTS = [
  { key: "chinese", label: "國文" },
  { key: "english", label: "英文" },
  { key: "math_a", label: "數學A" },
  { key: "math_b", label: "數學B" },
  { key: "social", label: "社會" },
  { key: "science", label: "自然" },
] as const;

const banner: React.CSSProperties = {
  background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 6,
  padding: "8px 12px", fontSize: 13, color: "#7c2d12", margin: "8px 0",
};
const section: React.CSSProperties = {
  border: "1px solid #ddd", borderRadius: 8, padding: 16, marginBottom: 20,
};
const input: React.CSSProperties = { padding: "5px 8px", fontSize: 13 };
const btn: React.CSSProperties = { padding: "7px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer" };

async function postJson(path: string, body: unknown): Promise<Record<string, unknown>> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(typeof j.error === "string" ? j.error : `請求失敗（${res.status}）`);
  return j;
}

function ErrorBox({ text }: { text: string }) {
  if (!text) return null;
  return <div style={{ color: "#b00020", fontSize: 13, margin: "8px 0" }}>{text}</div>;
}

export default function AnalysisPage() {
  return (
    <main style={{ padding: 24, maxWidth: 960, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}>
      <h1>落點／適合／證據／文章分析</h1>
      <div style={banner}>
        本頁四項功能彼此獨立、不可互相換算：<strong>落點</strong>是與歷年篩選標準的描述性比對，
        <strong>不是錄取機率、不是志願推薦</strong>；<strong>適合程度</strong>是興趣關鍵字匹配，
        未經效度驗證；<strong>學習歷程證據整理不評分</strong>；<strong>文章結構檢查不代寫、不評分</strong>。
        錄取機率模型尚未建立（回測證據不足），本站不提供機率數字，也不宣稱任何準確率。
        資料缺漏顯示為「資料不足」，不會以 0 代填。輸入僅供即時計算，不儲存。
      </div>
      <PlacementSection />
      <SuitabilitySection />
      <EvidenceSection />
      <EssaySection />
    </main>
  );
}

// ---------------------------------------------------------------- placement
interface PlacementData {
  placement: null | {
    band: string; disclaimer: string; yearsCompared: number;
    yearsAbove: number; yearsBelow: number; yearsUnknown: number;
    medianBindingMargin: number;
    years: Array<{ academicYear: number; bindingMargin: number | null; verdict: string }>;
    excludedYears: Array<{ academicYear: number; reason: string }>;
  };
  reason: string | null;
}

function PlacementSection() {
  const [scores, setScores] = useState<Record<string, string>>({});
  const [deptCode, setDeptCode] = useState("");
  const [blockCategory, setBlockCategory] = useState("");
  const [gender, setGender] = useState("");
  const [result, setResult] = useState<PlacementData | null>(null);
  const [meta, setMeta] = useState<{ availableSelections?: Array<{ blockCategory: string; gender: string; years: number[] }>; warnings?: string[] } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run() {
    setError(""); setBusy(true);
    try {
      const parsed: Record<string, number | null> = {};
      for (const s of SUBJECTS) {
        const v = (scores[s.key] ?? "").trim();
        parsed[s.key] = v === "" ? null : Number(v);
      }
      const j = await postJson("/api/placement", {
        scores: parsed,
        departmentCode: deptCode.trim(),
        blockCategory: blockCategory.trim() || null,
        gender: gender.trim() || null,
      });
      setResult(j.data as PlacementData);
      setMeta(j.meta as typeof meta);
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e.message : "請求失敗");
    } finally { setBusy(false); }
  }

  return (
    <section style={section}>
      <h2 style={{ marginTop: 0 }}>落點分析（非機率）</h2>
      <div style={banner}>將個人級分與該校系 111–114 年公布篩選標準逐年比對。當年度是否通過篩選取決於當年度考生群、名額與規則，歷年 margin 不決定結果。</div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end" }}>
        {SUBJECTS.map((s) => (
          <label key={s.key} style={{ fontSize: 13 }}>
            {s.label}<br />
            <input type="number" min="0" max="15" style={{ ...input, width: 56 }}
              value={scores[s.key] ?? ""} placeholder="未填"
              onChange={(e) => setScores((p) => ({ ...p, [s.key]: e.target.value }))} />
          </label>
        ))}
        <label style={{ fontSize: 13 }}>校系代碼（6 碼）<br />
          <input style={{ ...input, width: 90 }} value={deptCode} onChange={(e) => setDeptCode(e.target.value)} placeholder="001012" />
        </label>
        <label style={{ fontSize: 13 }}>組別 blockCategory（選填）<br />
          <input style={{ ...input, width: 110 }} value={blockCategory} onChange={(e) => setBlockCategory(e.target.value)} placeholder="general" />
        </label>
        <label style={{ fontSize: 13 }}>性別組（選填）<br />
          <input style={{ ...input, width: 70 }} value={gender} onChange={(e) => setGender(e.target.value)} placeholder="無" />
        </label>
        <button style={btn} disabled={busy} onClick={() => void run()}>{busy ? "計算中…" : "比對歷年標準"}</button>
      </div>
      <ErrorBox text={error} />
      {meta?.availableSelections && meta.availableSelections.length > 0 && (
        <p style={{ fontSize: 12, color: "#555" }}>
          可用歷年標準組別：{meta.availableSelections.map((s) => `${s.blockCategory}/${s.gender}（${s.years.join(",")}）`).join("、")}
        </p>
      )}
      {result && (result.placement === null ? (
        <p style={{ fontSize: 14 }}>資料不足：{result.reason}</p>
      ) : (
        <div style={{ fontSize: 14 }}>
          <p><strong>描述性分帶：{result.placement.band}</strong>
            （可比對 {result.placement.yearsCompared} 年；高於標準 {result.placement.yearsAbove} 年、
            低於標準 {result.placement.yearsBelow} 年、無法判定 {result.placement.yearsUnknown} 年；
            binding margin 中位數 {result.placement.medianBindingMargin} 級分）</p>
          <table style={{ borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr><th style={{ padding: "4px 10px", textAlign: "left" }}>年度</th><th style={{ padding: "4px 10px", textAlign: "left" }}>binding margin</th><th style={{ padding: "4px 10px", textAlign: "left" }}>判定</th></tr></thead>
            <tbody>
              {result.placement.years.map((y) => (
                <tr key={y.academicYear}>
                  <td style={{ padding: "4px 10px" }}>{y.academicYear}</td>
                  <td style={{ padding: "4px 10px" }}>{y.bindingMargin === null ? "資料不足" : y.bindingMargin}</td>
                  <td style={{ padding: "4px 10px" }}>{y.verdict === "above-all-steps" ? "高於該年全部步驟" : y.verdict === "below-some-step" ? "低於該年某步驟" : "無法判定"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {result.placement.excludedYears.map((x) => (
            <p key={x.academicYear} style={{ fontSize: 12, color: "#9a6200" }}>{x.academicYear} 年未納入：{x.reason}</p>
          ))}
          <p style={{ fontSize: 12, color: "#666" }}>{result.placement.disclaimer}</p>
        </div>
      ))}
      {meta?.warnings?.map((w) => <p key={w} style={{ fontSize: 12, color: "#9a6200" }}>{w}</p>)}
    </section>
  );
}

// -------------------------------------------------------------- suitability
interface SuitabilityRow {
  schoolCode: string; deptCode: string;
  matches: Array<{ keyword: string; matchedTerm: string; matchType: string }>;
  unmatchedKeywords: string[]; coverage: number | null;
  excludedByKeyword: string[]; regionExcluded: boolean;
  evidenceGaps: string[]; warnings: string[];
}

function SuitabilitySection() {
  const [keywords, setKeywords] = useState("");
  const [excludeKeywords, setExcludeKeywords] = useState("");
  const [excludedRegions, setExcludedRegions] = useState("");
  const [deptCodes, setDeptCodes] = useState("");
  const [rows, setRows] = useState<SuitabilityRow[] | null>(null);
  const [summary, setSummary] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const split = (s: string) => s.split(/[\s,，、]+/).map((x) => x.trim()).filter(Boolean);

  async function run() {
    setError(""); setBusy(true);
    try {
      const j = await postJson("/api/suitability", {
        keywords: split(keywords),
        excludeKeywords: split(excludeKeywords),
        excludedRegions: split(excludedRegions),
        departmentCodes: split(deptCodes),
        limit: 50,
      });
      const data = j.data as { results: SuitabilityRow[]; totalAssessed: number; matchedCount: number };
      setRows(data.results);
      setSummary(`共評估 ${data.totalAssessed} 校系，其中 ${data.matchedCount} 校系有興趣關鍵字匹配。順序僅依匹配數排列，不構成推薦。`);
    } catch (e) {
      setRows(null);
      setError(e instanceof Error ? e.message : "請求失敗");
    } finally { setBusy(false); }
  }

  return (
    <section style={section}>
      <h2 style={{ marginTop: 0 }}>適合程度（非機率、非推薦）</h2>
      <div style={banner}>興趣關鍵字與校系名稱/同義詞的描述性匹配，每筆匹配標明類型。系所標籤與簡介尚未採集，缺漏不視為不匹配。</div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end" }}>
        <label style={{ fontSize: 13 }}>興趣關鍵字（空白分隔）<br />
          <input style={{ ...input, width: 220 }} value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="資訊 程式" /></label>
        <label style={{ fontSize: 13 }}>排除關鍵字<br />
          <input style={{ ...input, width: 140 }} value={excludeKeywords} onChange={(e) => setExcludeKeywords(e.target.value)} /></label>
        <label style={{ fontSize: 13 }}>排除地區<br />
          <input style={{ ...input, width: 110 }} value={excludedRegions} onChange={(e) => setExcludedRegions(e.target.value)} /></label>
        <label style={{ fontSize: 13 }}>限定校系代碼（選填）<br />
          <input style={{ ...input, width: 180 }} value={deptCodes} onChange={(e) => setDeptCodes(e.target.value)} placeholder="001012 001013" /></label>
        <button style={btn} disabled={busy} onClick={() => void run()}>{busy ? "計算中…" : "匹配"}</button>
      </div>
      <ErrorBox text={error} />
      {summary && <p style={{ fontSize: 13 }}>{summary}</p>}
      {rows && (
        <table style={{ borderCollapse: "collapse", fontSize: 13, width: "100%" }}>
          <thead><tr>
            <th style={{ padding: "4px 8px", textAlign: "left" }}>校系代碼</th>
            <th style={{ padding: "4px 8px", textAlign: "left" }}>匹配（類型）</th>
            <th style={{ padding: "4px 8px", textAlign: "left" }}>coverage</th>
            <th style={{ padding: "4px 8px", textAlign: "left" }}>旗標/證據缺口</th>
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.schoolCode}-${r.deptCode}`} style={{ borderTop: "1px solid #eee" }}>
                <td style={{ padding: "4px 8px", fontFamily: "monospace" }}>{r.deptCode}</td>
                <td style={{ padding: "4px 8px" }}>
                  {r.matches.length === 0 ? "無匹配" : r.matches.map((m) => `${m.keyword}→${m.matchedTerm}（${m.matchType}）`).join("、")}
                </td>
                <td style={{ padding: "4px 8px" }}>{r.coverage === null ? "未填興趣" : `${Math.round(r.coverage * 100)}%`}</td>
                <td style={{ padding: "4px 8px", color: "#9a6200" }}>
                  {[r.excludedByKeyword.length ? `排除關鍵字命中：${r.excludedByKeyword.join("、")}` : "",
                    r.regionExcluded ? "地區排除命中" : "",
                    ...r.evidenceGaps].filter(Boolean).join("；") || "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

// ----------------------------------------------------------------- evidence
interface EvidenceData {
  disclaimer: string;
  coverages: Array<{
    requirement: { name: string }; weightPercent: number | null;
    status: string; candidateArtifactIds: string[]; note: string | null;
  }>;
  uncoveredRequirements: string[]; unknownRequirements: string[];
  unassignedArtifactIds: string[]; artifactsMissingDate: string[]; artifactsMissingType: string[];
}

function EvidenceSection() {
  const [year, setYear] = useState("115");
  const [deptCode, setDeptCode] = useState("");
  const [lines, setLines] = useState("");
  const [result, setResult] = useState<EvidenceData | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run() {
    setError(""); setBusy(true);
    try {
      const artifacts = lines.split("\n").map((l) => l.trim()).filter(Boolean).map((l, i) => {
        const [title, type, tags, date] = l.split("|").map((x) => x.trim());
        return {
          id: `artifact-${i + 1}`,
          title: title ?? "",
          type: type || null,
          tags: tags ? tags.split(/[,，、]/).map((x) => x.trim()).filter(Boolean) : [],
          date: date || null,
          description: null,
        };
      });
      const j = await postJson("/api/evidence", {
        year: Number(year), departmentCode: deptCode.trim(),
        programType: "application", artifacts,
      });
      setResult(j.data as EvidenceData);
      setWarnings((j.warnings as string[]) ?? []);
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e.message : "請求失敗");
    } finally { setBusy(false); }
  }

  return (
    <section style={section}>
      <h2 style={{ marginTop: 0 }}>學習歷程證據整理（不評分）</h2>
      <div style={banner}>將既有素材對應至校系公布的審查資料項目。「已對應」不代表審查委員會給予肯定，本功能不判斷品質、不預測審查結果。</div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end" }}>
        <label style={{ fontSize: 13 }}>年度<br />
          <input style={{ ...input, width: 70 }} value={year} onChange={(e) => setYear(e.target.value)} /></label>
        <label style={{ fontSize: 13 }}>校系代碼（6 碼）<br />
          <input style={{ ...input, width: 90 }} value={deptCode} onChange={(e) => setDeptCode(e.target.value)} placeholder="001012" /></label>
        <button style={btn} disabled={busy} onClick={() => void run()}>{busy ? "整理中…" : "整理證據"}</button>
      </div>
      <label style={{ fontSize: 13, display: "block", marginTop: 10 }}>
        素材清單（每行一件：標題|類型|標籤1,標籤2|日期；類型/日期可空）
        <textarea style={{ ...input, width: "100%", minHeight: 90, marginTop: 4 }} value={lines}
          onChange={(e) => setLines(e.target.value)}
          placeholder={"資訊專題成果|課程學習成果|程式,專題|2026-05-01\n校內程式競賽|多元表現|競賽|"} />
      </label>
      <ErrorBox text={error} />
      {warnings.map((w) => <p key={w} style={{ fontSize: 12, color: "#9a6200" }}>{w}</p>)}
      {result && (
        <div style={{ fontSize: 13 }}>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead><tr>
              <th style={{ padding: "4px 8px", textAlign: "left" }}>審查項目</th>
              <th style={{ padding: "4px 8px", textAlign: "left" }}>權重</th>
              <th style={{ padding: "4px 8px", textAlign: "left" }}>對應狀態</th>
              <th style={{ padding: "4px 8px", textAlign: "left" }}>候選素材</th>
            </tr></thead>
            <tbody>
              {result.coverages.map((c, i) => (
                <tr key={i} style={{ borderTop: "1px solid #eee" }}>
                  <td style={{ padding: "4px 8px" }}>{c.requirement.name}</td>
                  <td style={{ padding: "4px 8px" }}>{c.weightPercent === null ? "資料不足" : `${c.weightPercent}%`}</td>
                  <td style={{ padding: "4px 8px" }}>{c.status === "covered" ? "已對應" : c.status === "uncovered" ? "尚無對應素材" : "無法歸類，請人工對照簡章"}</td>
                  <td style={{ padding: "4px 8px" }}>{c.candidateArtifactIds.join("、") || "—"}{c.note ? `（${c.note}）` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>未對應到任何項目的素材：{result.unassignedArtifactIds.join("、") || "無"}；
            缺日期：{result.artifactsMissingDate.join("、") || "無"}；
            缺類型：{result.artifactsMissingType.join("、") || "無"}</p>
          <p style={{ fontSize: 12, color: "#666" }}>{result.disclaimer}</p>
        </div>
      )}
    </section>
  );
}

// -------------------------------------------------------------------- essay
interface EssayData {
  report: null | {
    disclaimer: string; charCount: number; paragraphCount: number;
    sectionsPresent: string[]; sectionsMissing: string[];
    findings: Array<{ level: string; message: string }>;
  };
  reason: string | null;
}

function EssaySection() {
  const [text, setText] = useState("");
  const [deptName, setDeptName] = useState("");
  const [result, setResult] = useState<EssayData | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run() {
    setError(""); setBusy(true);
    try {
      const j = await postJson("/api/essay-check", { text, departmentName: deptName.trim() || null });
      setResult(j.data as EssayData);
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e.message : "請求失敗");
    } finally { setBusy(false); }
  }

  return (
    <section style={section}>
      <h2 style={{ marginTop: 0 }}>申請文章結構檢查（不代寫、不評分）</h2>
      <div style={banner}>僅指出段落組成與可讀性問題，不產生或改寫任何文字，不保證對審查結果有任何效果；內容真實性由申請者自行負責。文章僅供即時計算，不儲存。</div>
      <label style={{ fontSize: 13 }}>目標系所名稱（選填，用於檢查是否提及）<br />
        <input style={{ ...input, width: 220 }} value={deptName} onChange={(e) => setDeptName(e.target.value)} placeholder="資訊工程" /></label>
      <textarea style={{ ...input, width: "100%", minHeight: 160, marginTop: 10 }} value={text}
        onChange={(e) => setText(e.target.value)} placeholder="貼上申請文章（學習歷程自述/就讀動機）…" />
      <div style={{ marginTop: 8 }}>
        <button style={btn} disabled={busy} onClick={() => void run()}>{busy ? "檢查中…" : "檢查結構"}</button>
      </div>
      <ErrorBox text={error} />
      {result && (result.report === null ? (
        <p style={{ fontSize: 14 }}>{result.reason}</p>
      ) : (
        <div style={{ fontSize: 13 }}>
          <p>字數 {result.report.charCount}、段落 {result.report.paragraphCount}；
            已偵測段落：{result.report.sectionsPresent.join("、") || "無"}；
            未偵測：{result.report.sectionsMissing.join("、") || "無"}</p>
          <ul>
            {result.report.findings.map((f, i) => (
              <li key={i} style={{ color: f.level === "warning" ? "#9a6200" : "#444" }}>{f.message}</li>
            ))}
          </ul>
          {result.report.findings.length === 0 && <p>未發現結構問題（不代表內容品質或審查結果）。</p>}
          <p style={{ fontSize: 12, color: "#666" }}>{result.report.disclaimer}</p>
        </div>
      ))}
    </section>
  );
}
