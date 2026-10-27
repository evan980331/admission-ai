import { apiGet } from "@/lib/api";

interface Department {
  department_code: string;
  name: string;
  group_name: string | null;
  is_active: boolean;
  school_code: string;
  school_name: string;
}

interface ApiResponse {
  ok: boolean;
  data: Department[];
  meta: { count: number; schoolCode: string | null; query: string | null };
}

export const revalidate = 0;

export default async function DepartmentsPage({
  searchParams,
}: { searchParams: { schoolCode?: string; q?: string } }) {
  const schoolCode = (searchParams.schoolCode ?? "").trim();
  const q = (searchParams.q ?? "").trim();
  let data: Department[] = [];
  let count = 0;
  let err: string | null = null;
  try {
    const j = (await apiGet(
      `/api/departments?${new URLSearchParams({ schoolCode, q, limit: "100" }).toString()}`,
    )) as ApiResponse;
    if (j.ok) {
      data = j.data;
      count = j.meta.count;
    } else {
      err = "載入校系清單失敗";
    }
  } catch (e) {
    err = e instanceof Error ? e.message : "載入失敗";
  }

  return (
    <main style={{ padding: 24, maxWidth: 960, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}>
      <h1>校系搜尋</h1>
      <form style={{ marginBottom: 16, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ fontSize: 14 }}>學校代碼</label>
        <input
          name="schoolCode"
          defaultValue={schoolCode}
          style={{ padding: "6px 10px", fontSize: 14, minWidth: 130 }}
        />
        <label style={{ fontSize: 14 }}>關鍵字（校系代碼／名稱）</label>
        <input
          name="q"
          defaultValue={q}
          style={{ padding: "6px 10px", fontSize: 14, minWidth: 200 }}
        />
        <button type="submit" style={{ padding: "6px 12px", fontSize: 14 }}>搜尋</button>
      </form>
      {err && <div style={{ color: "#b00", marginBottom: 12 }}>{err}</div>}
      {data.length === 0 && !err && <div style={{ color: "#555" }}>找不到符合的校系。</div>}
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
        <thead>
          <tr style={{ textAlign: "left", color: "#555", borderBottom: "2px solid #ccc" }}>
            <th style={{ padding: "8px 4px" }}>校系代碼</th>
            <th style={{ padding: "8px 4px" }}>校系名稱</th>
            <th style={{ padding: "8px 4px" }}>學校代碼</th>
            <th style={{ padding: "8px 4px" }}>學校名稱</th>
            <th style={{ padding: "8px 4px" }}>群組</th>
            <th style={{ padding: "8px 4px" }}>狀態</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={`${d.school_code}|${d.department_code}`} style={{ borderBottom: "1px solid #eee" }}>
              <td style={{ padding: "6px 4px", fontFamily: "ui-monospace, monospace" }}>{d.department_code}</td>
              <td style={{ padding: "6px 4px" }}>{d.name}</td>
              <td style={{ padding: "6px 4px", fontFamily: "ui-monospace, monospace" }}>{d.school_code}</td>
              <td style={{ padding: "6px 4px" }}>{d.school_name}</td>
              <td style={{ padding: "6px 4px", color: "#666" }}>{d.group_name ?? "—"}</td>
              <td style={{ padding: "6px 4px", color: "#666" }}>{d.is_active ? "啟用" : "停用"}</td>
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
