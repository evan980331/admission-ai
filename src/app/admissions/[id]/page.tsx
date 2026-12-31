import { apiGet } from "@/lib/api";
import { groupReviewRequirements, isReviewDataSecondStageItem } from "@/domain/admission/reviewItems";

interface AdmissionDetail {
  admission: {
    id: string;
    year: number;
    program_type: string;
    quota: number;
    final_quota: number | null;
    first_stage_weight: string | null;
    second_stage_weight: string | null;
    source_url: string | null;
    school_code: string;
    school_name: string;
    department_code: string;
    department_name: string;
    group_name: string | null;
    source_name: string | null;
    source_type: string | null;
    data_version: string | null;
  };
  screeningSubjects: Array<{
    position: number;
    subject: string;
    requirement: string | null;
    multiplier: number | null;
    score_method: string | null;
    status: string;
    source_text: string;
  }>;
  secondStageItems: Array<{
    position: number;
    name: string;
    requirement: string | null;
    weight: string | null;
    item_type: string | null;
    description: string | null;
    source_text: string;
  }>;
  techScreening: Array<{ weight: string | null; weight_status: string; source_text: string }>;
  // repairA 2026-12-31: APCS 明細假表已下架；僅旗標 + unavailable 狀態。
  apcsRequirementStatus: {
    hasApcsRequirement: boolean;
    flagBasis: string;
    detailStatus: string;
    requirements: null;
  };
  specialRequirements: Array<{ kind: string; value: string | null; source_text: string | null }>;
  reviewRequirements: Array<{
    position: number;
    category_code: string | null;
    category_name: string | null;
    required: string;
    minimum_count: number | null;
    maximum_count: number | null;
    description: string | null;
    restriction: string | null;
    source_text: string;
  }>;
  schedule: {
    application_fee: number | null;
    application_fee_source: string | null;
    notification_date: string | null;
    notification_source: string | null;
    material_deadline: string | null;
    material_deadline_source: string | null;
    second_stage_date: string | null;
    second_stage_date_source: string | null;
    result_date: string | null;
    result_date_source: string | null;
    recheck_deadline: string | null;
    recheck_deadline_source: string | null;
  } | null;
  notices: Array<{ position: number; type: string; text: string; source_text: string }>;
}

interface ApiResponse {
  ok: boolean;
  data: AdmissionDetail;
}

export const revalidate = 0;

export default async function AdmissionDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { year?: string };
}) {
  const id = params.id;
  let data: AdmissionDetail | null = null;
  let err: string | null = null;
  let notFound = false;

  try {
    const j = (await apiGet(`/api/admissions/${encodeURIComponent(id)}`)) as ApiResponse;
    if (j.ok) {
      data = j.data;
    } else {
      err = "載入失敗";
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("404")) notFound = true;
    else err = msg;
  }

  if (notFound) {
    return (
      <main style={{ padding: 24, maxWidth: 560, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}>
        <h1>查無資料</h1>
        <p>找不到編號為 {id} 的招生紀錄。</p>
      </main>
    );
  }

  const a = data!.admission;
  const {
    screeningSubjects,
    secondStageItems,
    techScreening,
    apcsRequirementStatus,
    specialRequirements,
    reviewRequirements,
    schedule,
    notices,
  } = data!;
  const show = (v: string | null) => (v === null || v === "" ? "—" : v);

  return (
    <main style={{ padding: 24, maxWidth: 1000, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}>
      <h1>{a.department_name}（{a.department_code}）</h1>
      <p style={{ color: "#666", fontSize: 13 }}>
        {a.school_name}（{a.school_code}）・{a.year} 年・{a.program_type}
      </p>
      {err && <div style={{ color: "#b00", marginBottom: 12 }}>{err}</div>}

      <section style={{ marginTop: 16, border: "1px solid #ddd", padding: 12, borderRadius: 6 }}>
        <h2 style={{ marginTop: 0, fontSize: 15 }}>基本資訊</h2>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <tbody>
            <tr style={{ borderBottom: "1px solid #eee" }}>
              <td style={{ padding: "6px 8px", width: 140, color: "#555" }}>學年度</td>
              <td style={{ padding: "6px 8px" }}>{a.year}</td>
            </tr>
            <tr style={{ borderBottom: "1px solid #eee" }}>
              <td style={{ padding: "6px 8px", color: "#555" }}>招生管道</td>
              <td style={{ padding: "6px 8px" }}>{a.program_type}</td>
            </tr>
            <tr style={{ borderBottom: "1px solid #eee" }}>
              <td style={{ padding: "6px 8px", color: "#555" }}>名額</td>
              <td style={{ padding: "6px 8px" }}>{a.quota}</td>
            </tr>
            <tr style={{ borderBottom: "1px solid #eee" }}>
              <td style={{ padding: "6px 8px", color: "#555" }}>最終名額</td>
              <td style={{ padding: "6px 8px" }}>{show(String(a.final_quota ?? null))}</td>
            </tr>
            <tr style={{ borderBottom: "1px solid #eee" }}>
              <td style={{ padding: "6px 8px", color: "#555" }}>資料來源</td>
              <td style={{ padding: "6px 8px" }}>{a.source_type ?? "—"}（{a.source_name ?? "—"}）</td>
            </tr>
            <tr>
              <td style={{ padding: "6px 8px", color: "#555" }}>驗證版本</td>
              <td style={{ padding: "6px 8px" }}>{show(a.data_version)}</td>
            </tr>
          </tbody>
        </table>
      </section>

      {screeningSubjects.length > 0 && (
        <section style={{ marginTop: 16, border: "1px solid #ddd", padding: 12, borderRadius: 6 }}>
          <h2 style={{ marginTop: 0, fontSize: 15 }}>學測篩選科目、檢定與倍率</h2>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: "left", color: "#555", borderBottom: "2px solid #ccc" }}>
                <th style={{ padding: "6px 4px" }}>位置</th>
                <th style={{ padding: "6px 4px" }}>科目</th>
                <th style={{ padding: "6px 4px" }}>檢定門檻</th>
                <th style={{ padding: "6px 4px" }}>倍率</th>
                <th style={{ padding: "6px 4px" }}>採計方式</th>
                <th style={{ padding: "6px 4px" }}>狀態</th>
              </tr>
            </thead>
            <tbody>
              {screeningSubjects.map((s) => (
                <tr key={s.position} style={{ borderBottom: "1px solid #eee" }}>
                  <td style={{ padding: "5px 4px" }}>{s.position}</td>
                  <td style={{ padding: "5px 4px" }}>{s.subject}</td>
                  <td style={{ padding: "5px 4px" }}>{show(s.requirement)}</td>
                  <td style={{ padding: "5px 4px" }}>{show(String(s.multiplier ?? null))}</td>
                  <td style={{ padding: "5px 4px" }}>{show(s.score_method)}</td>
                  <td style={{ padding: "5px 4px", fontSize: 12, color: "#666" }}>{s.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {secondStageItems.length > 0 && (
        <section style={{ marginTop: 16, border: "1px solid #ddd", padding: 12, borderRadius: 6 }}>
          <h2 style={{ marginTop: 0, fontSize: 15 }}>二階甄試項目</h2>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: "left", color: "#555", borderBottom: "2px solid #ccc" }}>
                <th style={{ padding: "6px 4px" }}>位置</th>
                <th style={{ padding: "6px 4px" }}>項目名稱</th>
                <th style={{ padding: "6px 4px" }}>要求</th>
                <th style={{ padding: "6px 4px" }}>權重</th>
                <th style={{ padding: "6px 4px" }}>類型</th>
              </tr>
            </thead>
            <tbody>
              {secondStageItems.map((s) => (
                <tr key={s.position} style={{ borderBottom: "1px solid #eee" }}>
                  <td style={{ padding: "5px 4px" }}>{s.position}</td>
                  <td style={{ padding: "5px 4px" }}>{s.name}</td>
                  <td style={{ padding: "5px 4px" }}>{show(s.requirement)}</td>
                  <td style={{ padding: "5px 4px" }}>{show(s.weight)}</td>
                  <td style={{ padding: "5px 4px", color: "#666" }}>{show(s.item_type)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {reviewRequirements.length > 0 && (
        <section style={{ marginTop: 16, border: "1px solid #ddd", padding: 12, borderRadius: 6 }}>
          <h2 style={{ marginTop: 0, fontSize: 15 }}>審查資料項目</h2>
          {(() => {
            // Dedup note: 二階「審查資料」佔比 is the group weight for the
            // coded items below, not an extra item (see db-adapters).
            const w = secondStageItems.find((x) => isReviewDataSecondStageItem(x.name))?.weight;
            return w ? (
              <p style={{ color: "#666", fontSize: 12, margin: "0 0 8px" }}>
                審查資料整體佔比 {w}（見二階甄試項目）；以下逐項列示，不重複計項。
              </p>
            ) : null;
          })()}
          {groupReviewRequirements(reviewRequirements).map((bucket) => (
            <div key={bucket.group} style={{ marginBottom: 8 }}>
              <h3 style={{ fontSize: 13, margin: "8px 0 4px", color: "#444" }}>{bucket.group}</h3>
              {bucket.group === "未編碼原文" ? (
                bucket.items.map((r) => (
                  <div key={r.position} style={{ fontSize: 13, whiteSpace: "pre-wrap" }}>{r.source_text}</div>
                ))
              ) : (
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
                  {bucket.items.map((r) => (
                    <li key={r.position}>
                      {r.category_code}．{show(r.category_name)}
                      {r.description ? `：${r.description}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
          {reviewRequirements.some((r) => r.category_code !== null) && (
            <details style={{ fontSize: 12, color: "#666" }}>
              <summary>分則原文</summary>
              <div style={{ whiteSpace: "pre-wrap" }}>{reviewRequirements[0]?.source_text}</div>
            </details>
          )}
        </section>
      )}

      {techScreening.length > 0 && (
        <section style={{ marginTop: 16, border: "1px solid #ddd", padding: 12, borderRadius: 6 }}>
          <h2 style={{ marginTop: 0, fontSize: 15 }}>術科篩選</h2>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <tbody>
              {techScreening.map((t) => (
                <tr key={t.weight_status} style={{ borderBottom: "1px solid #eee" }}>
                  <td style={{ padding: "6px 4px", color: "#555" }}>{t.weight_status}</td>
                  <td style={{ padding: "6px 4px" }}>{show(t.weight)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {apcsRequirementStatus?.hasApcsRequirement && (
        <section style={{ marginTop: 16, border: "1px solid #ddd", padding: 12, borderRadius: 6 }}>
          <h2 style={{ marginTop: 0, fontSize: 15 }}>APCS 篩選要求</h2>
          <p style={{ fontSize: 13, color: "#666", margin: 0 }}>
            本校系含 APCS 篩選規則，但級分門檻明細資料尚未取得（原資料已確認為誤灌內容並下架），
            不以未驗證資料呈現。請以當年度官方簡章為準。
          </p>
        </section>
      )}

      {schedule && (
        <section style={{ marginTop: 16, border: "1px solid #ddd", padding: 12, borderRadius: 6 }}>
          <h2 style={{ marginTop: 0, fontSize: 15 }}>招生時程</h2>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <tbody>
              {[
                ["報名截止", schedule.material_deadline, schedule.material_deadline_source],
                ["複查截止", schedule.recheck_deadline, schedule.recheck_deadline_source],
                ["二階甄試日期", schedule.second_stage_date, schedule.second_stage_date_source],
                ["放榜日期", schedule.result_date, schedule.result_date_source],
                ["通知日期", schedule.notification_date, schedule.notification_source],
              ].map(([label, val, src]) => (
                <tr key={label} style={{ borderBottom: "1px solid #eee" }}>
                  <td style={{ padding: "6px 8px", color: "#555" }}>{label}</td>
                  <td style={{ padding: "6px 8px" }}>{show(val)}</td>
                  <td style={{ padding: "6px 8px", fontSize: 12, color: "#666" }}>{show(src)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {notices.length > 0 && (
        <section style={{ marginTop: 16, border: "1px solid #ddd", padding: 12, borderRadius: 6 }}>
          <h2 style={{ marginTop: 0, fontSize: 15 }}>招生公告</h2>
          {notices.map((n) => (
            <div key={n.position} style={{ borderBottom: "1px solid #eee", padding: "6px 0", fontSize: 13 }}>
              {show(n.text)}
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
