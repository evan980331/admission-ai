import { apiGet } from "@/lib/api";

const PROGRAMS = ["application", "stars", "distribution", "tech_application"] as const;
const PROGRAM_LABELS: Record<(typeof PROGRAMS)[number], string> = {
  application: "大學個人申請",
  stars: "繁星推薦",
  distribution: "分發入學",
  tech_application: "技職甄試",
};

interface Admission {
  id: string;
  year: number;
  program_type: string;
  quota: number | null;
  final_quota: number | null;
  first_stage_weight: string | null;
  second_stage_weight: string | null;
  source_url: string | null;
  quality_status: string | null;
  null_reason: string | null;
  school_code: string;
  school_name: string;
  department_code: string;
  department_name: string;
  group_name: string | null;
  source_name: string | null;
  source_type: string | null;
  data_version: string | null;
}

interface ApiResponse {
  ok: boolean;
  data: Admission[];
  meta: { count: number; totalCount: number; year: number; programType: string };
}

export const revalidate = 0;

export default async function AdmissionsPage({
  searchParams,
}: {
  searchParams: {
    year?: string;
    programType?: string;
    departmentCode?: string;
    schoolCode?: string;
    q?: string;
    offset?: string;
  };
}) {
  const yearRaw = searchParams.year ?? "115";
  const programType = (searchParams.programType ?? "application").trim();
  const departmentCode = (searchParams.departmentCode ?? "").trim();
  const schoolCode = (searchParams.schoolCode ?? "").trim();
  const q = (searchParams.q ?? "").trim();
  const requestedOffset = Number(searchParams.offset ?? "0");
  const offset = Number.isInteger(requestedOffset) && requestedOffset >= 0 ? requestedOffset : 0;
  const year = Number(yearRaw);
  const validYear = Number.isInteger(year) && year >= 100 && year <= 200 ? year : 115;
  const validProgram = (PROGRAMS as readonly string[]).includes(programType)
    ? (programType as (typeof PROGRAMS)[number])
    : "application";

  let data: Admission[] = [];
  let totalCount = 0;
  let err: string | null = null;

  try {
    const j = (await apiGet(
      `/api/admissions?${new URLSearchParams({
        year: String(validYear),
        programType: validProgram,
        departmentCode,
        schoolCode,
        q,
        limit: "100",
        offset: String(offset),
      }).toString()}`,
    )) as ApiResponse;
    if (j.ok) {
      data = j.data;
      totalCount = j.meta.totalCount;
    } else {
      err = "載入招生資料失敗";
    }
  } catch (e) {
    err = e instanceof Error ? e.message : "載入失敗";
  }

  const pageUrl = (nextOffset: number) => {
    const params = new URLSearchParams({
      year: String(validYear),
      programType: validProgram,
      departmentCode,
      schoolCode,
      q,
      offset: String(nextOffset),
    });
    return `/admissions?${params.toString()}`;
  };
  const hasPreviousPage = offset > 0;
  const hasNextPage = offset + data.length < totalCount;

  return (
    <main style={{ padding: 24, maxWidth: 1100, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}>
      <h1>年度招生資料</h1>
      <form style={{ marginBottom: 16, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ fontSize: 14 }}>學年度</label>
        <select
          name="year"
          defaultValue={String(validYear)}
          style={{ padding: "6px 10px", fontSize: 14 }}
        >
          {[111, 112, 113, 114, 115].map((y) => (
            <option key={y} value={y}>{y} 年</option>
          ))}
        </select>
        <label style={{ fontSize: 14 }}>招生管道</label>
        <select
          name="programType"
          defaultValue={validProgram}
          style={{ padding: "6px 10px", fontSize: 14 }}
        >
          {PROGRAMS.map((p) => (
            <option key={p} value={p}>
              {PROGRAM_LABELS[p]}
            </option>
          ))}
        </select>
        <label style={{ fontSize: 14 }} htmlFor="q">學校／科系搜尋</label>
        <input
          id="q"
          name="q"
          defaultValue={q}
          maxLength={100}
          placeholder="輸入學校或科系名稱"
          style={{ padding: "6px 10px", minWidth: 180 }}
        />
        <label style={{ fontSize: 14 }}>校系代碼</label>
        <input
          name="departmentCode"
          defaultValue={departmentCode}
          placeholder="如 001032"
          style={{ padding: "6px 10px", fontSize: 14, minWidth: 140 }}
        />
        <label style={{ fontSize: 14 }}>學校代碼</label>
        <input
          name="schoolCode"
          defaultValue={schoolCode}
          placeholder="如 001"
          style={{ padding: "6px 10px", fontSize: 14, minWidth: 140 }}
        />
        <button type="submit" style={{ padding: "6px 12px", fontSize: 14 }}>查詢</button>
      </form>
      {err && <div style={{ color: "#b00", marginBottom: 12 }}>{err}</div>}
      {data.length === 0 && !err && <div style={{ color: "#555" }}>查無符合條件的招生資料。</div>}
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr style={{ textAlign: "left", color: "#555", borderBottom: "2px solid #ccc" }}>
            <th style={{ padding: "6px 4px" }}>學年度</th>
            <th style={{ padding: "6px 4px" }}>招生管道</th>
            <th style={{ padding: "6px 4px" }}>學校</th>
            <th style={{ padding: "6px 4px" }}>校系代碼</th>
            <th style={{ padding: "6px 4px" }}>校系名稱</th>
            <th style={{ padding: "6px 4px" }}>名額</th>
            <th style={{ padding: "6px 4px" }}>來源／驗證</th>
          </tr>
        </thead>
        <tbody>
          {data.map((a) => (
            <tr key={a.id} style={{ borderBottom: "1px solid #eee" }}>
              <td style={{ padding: "5px 4px", fontFamily: "ui-monospace, monospace" }}>{a.year}</td>
              <td style={{ padding: "5px 4px" }}>{a.program_type}</td>
              <td style={{ padding: "5px 4px" }}>
                <a href={`/schools?schoolCode=${encodeURIComponent(a.school_code)}`}>{a.school_name}</a>
              </td>
              <td style={{ padding: "5px 4px", fontFamily: "ui-monospace, monospace" }}>{a.department_code}</td>
              <td style={{ padding: "5px 4px" }}>
                <a href={`/admissions/${encodeURIComponent(a.id)}`}>{a.department_name}</a>
              </td>
              <td style={{ padding: "5px 4px", fontFamily: "ui-monospace, monospace" }}>{a.quota ?? "—"}</td>
              <td style={{ padding: "5px 4px", fontSize: 12, color: "#666" }}>
                {a.source_url ? (
                  <a href={a.source_url} target="_blank" rel="noreferrer">
                    {a.source_type ?? "來源"}（{a.source_name ?? "官方頁面"}）
                  </a>
                ) : (
                  <>{a.source_type ?? "—"}（{a.source_name ?? "—"}）</>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {totalCount > 0 && (
        <nav aria-label="招生資料分頁" style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 16 }}>
          {hasPreviousPage ? <a href={pageUrl(Math.max(0, offset - 100))}>上一頁</a> : <span aria-disabled="true">上一頁</span>}
          <span>
            顯示 {offset + 1}–{offset + data.length} / {totalCount}
          </span>
          {hasNextPage ? <a href={pageUrl(offset + 100)}>下一頁</a> : <span aria-disabled="true">下一頁</span>}
        </nav>
      )}
      <p style={{ marginTop: 12, fontSize: 12, color: "#777" }}>
        共 {totalCount} 筆資料，年度 {validYear}，管道 {PROGRAM_LABELS[validProgram]}，來源：唯讀 API。
      </p>
    </main>
  );
}
