export default function Home() {
  return (
    <main style={{ padding: 32, maxWidth: 860, margin: "0 auto" }}>
      <h1>Admission AI 升學輔助平台（資料建置與規則基線階段）</h1>
      <p>
        本階段以可追溯的招生資料與規則型一階基線為主。符合已知門檻不代表正式通過篩選或最終錄取；
        本站<strong>尚未建立</strong>錄取機率模型，也不以規則結果代填機率。
      </p>
      <ul>
        <li>官方資料優先（大考中心 / 甄選會 / 分發會 / 各大學）</li>
        <li>所有資料保留 provenance（source / 年度 / parser / data version）</li>
        <li>歷史年度資料不覆寫， schema 支援全台校系擴充</li>
        <li>客觀篩選條件、適合度與二階準備分開評估</li>
      </ul>
      <ul>
        <li><a href="/fit-check">規則型資格判定（fit-check）</a></li>
        <li><a href="/analysis">落點（非機率）／適合程度／學習歷程證據／文章結構檢查</a></li>
      </ul>
      <p>
        文件：
        <code>docs/research/P0-market.md</code>、
        <code>docs/research/P1-data-sources.md</code>、
        <code>docs/architecture/data-model.md</code>、
        <code>docs/data-sources/source-policy.md</code>
      </p>
    </main>
  );
}
