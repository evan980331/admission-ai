import { apiGet } from "@/lib/api";

interface School {
  school_code: string;
  name: string;
  short_name: string | null;
  school_type: string | null;
  location: string | null;
}

interface ApiResponse {
  ok: boolean;
  data: School[];
  meta: { count: number; limit: number; offset: number; orderBy: string; query: string | null };
}

export const revalidate = 0;

export default async function SchoolsPage({ searchParams }: { searchParams: { q?: string } }) {
  const q = (searchParams.q ?? "").trim();
  let data: School[] = [];
  let count = 0;
  let err: string | null = null;
  try {
    const j = (await apiGet(`/api/schools?q=${encodeURIComponent(q)}&limit=100`)) as ApiResponse;
    if (j.ok) {
      data = j.data;
      count = j.meta.count;
    } else {
      err = "載入學校清單失敗";
    }
  } catch (e) {
    err = e instanceof Error ? e.message : "載入失敗";
  }

  return (
    <main style={{ padding: 24, maxWidth: 900, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}>
      <h1>學校搜尋</h1>
      <form style={{ marginBottom: 16, display: "flex", gap: 8, alignItems: "center" }}>
        <label style={{ fontSize: 14 }}>關鍵字（校系代碼／名稱）</label>
        <input
          name="q"
          defaultValue={q}
          style={{ padding: "6px 10px", fontSize: 14, minWidth: 260 }}
        />
        <button type="submit" style={{ padding: "6px 12px", fontSize: 14 }}>搜尋</button>
      </form>
      {err && <div style={{ color: "#b00", marginBottom: 12 }}>{err}</div>}
      {data.length === 0 && !err && <div style={{ color: "#555" }}>找不到符合的學校。</div>}
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
        <thead>
          <tr style={{ textAlign: "left", color: "#555", borderBottom: "2px solid #ccc" }}>
            <th style={{ padding: "8px 4px" }}>校系代碼</th>
            <th style={{ padding: "8px 4px" }}>學校名稱</th>
            <th style={{ padding: "8px 4px" }}>簡稱</th>
            <th style={{ padding: "8px 4px" }}>學校類型</th>
            <th style={{ padding: "8px 4px" }}>所在地</th>
          </tr>
        </thead>
        <tbody>
          {data.map((s) => (
            <tr key={s.school_code} style={{ borderBottom: "1px solid #eee" }}>
              <td style={{ padding: "6px 4px", fontFamily: "ui-monospace, SFMono-Regular, monospace" }}>{s.school_code}</td>
              <td style={{ padding: "6px 4px" }}>{s.name}</td>
              <td style={{ padding: "6px 4px", color: "#666" }}>{s.short_name ?? "—"}</td>
              <td style={{ padding: "6px 4px", color: "#666" }}>{s.school_type ?? "—"}</td>
              <td style={{ padding: "6px 4px", color: "#666" }}>{s.location ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={{ marginTop: 12, fontSize: 12, color: "#777" }}>
        共 {count} 筆資料，來源：正式資料庫（唯讀 API）。
      </p>
    </main>
  );
}
