import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admission AI｜升學輔助與招生資料分析",
  description: "以可追溯招生規則評估已知一階條件，適合度獨立呈現；錄取機率模型尚未建立。",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant-TW">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0 }}>{children}</body>
    </html>
  );
}
