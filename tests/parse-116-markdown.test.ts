import { describe, it, expect } from "vitest";
import { parseMarkdown } from "../scripts/parse-116-markdown";

describe("116 Markdown parser", () => {
  const baseHeader = `# 116 學年度學校資料人工採集 Markdown

## 二、64 校資料區塊（依校碼順序）

`;

  function buildSchoolSection(
    schoolCode: string,
    schoolName: string,
    declaredCount: number,
    schoolNameLine: string,
    dataRows: string[],
  ): string {
    const rows = [schoolNameLine, ...dataRows].join("\n");
    return `### ${schoolCode} ${schoolName}（校碼：${schoolCode}，校系數：${declaredCount}\）

- 學校頁面網址：https://www.cac.edu.tw/apply116/system/ColQry_116ApplyxForStudent_F75reOza/ShowSchGsd.php?colno=${schoolCode}
- 資料複製狀態：待複製
- 校系數量：${declaredCount}
- 實際取得校系數量：

#### 原始複製資料

${rows}

---`;
  }

  function buildDataRow(
    nameAndCode: string,
    quota: string,
    gender: string,
    expected: string,
    indigenous: string,
    offshore: string,
    vision: string,
    fee: string,
    date: string,
    category: string,
    tech: string,
    assistance: string,
    url: string,
  ): string {
    return [
      nameAndCode,
      quota,
      gender,
      expected,
      indigenous,
      offshore,
      vision,
      fee,
      date,
      category,
      tech,
      assistance,
      url,
    ].join("\t");
  }

  it("parses normal tab-separated data rows correctly", () => {
    const content =
      baseHeader +
      buildSchoolSection(
        "001",
        "國立臺灣大學",
        2,
        "國立臺灣大學",
        [
          buildDataRow(
            "中國文學系 (001012)",
            "30",
            "不要求",
            "50",
            "無",
            "無",
            "無",
            "500",
            "2026-03-01",
            "一般",
            "否",
            "否",
            "詳細資料",
          ),
          buildDataRow(
            "歷史學系 (001022)",
            "25",
            "男8女9",
            "40",
            "2",
            "1",
            "0",
            "600",
            "2026-03-02",
            "一般",
            "是",
            "是",
            "詳細資料",
          ),
        ],
      ) +
      "\n";

    const report = parseMarkdown(content);

    expect(report.summary.totalSchools).toBe(1);
    expect(report.summary.totalDepartmentsParsed).toBe(2);
    // Both rows have "詳細資料" as last column, which is not a valid URL -> 2 URL errors
    expect(report.summary.errorCount).toBe(2);

    const depts = report.schools[0].departments;
    expect(depts[0].解析結果.departmentCode).toBe("001012");
    expect(depts[0].解析結果.departmentName).toBe("中國文學系");
    expect(depts[0].欄位["招生名額"]).toBe("30");
    expect(depts[0].欄位["性別要求"]).toBe("不要求");
    expect(depts[0].解析結果.detailUrl).toBeNull(); // "詳細資料" is not a URL
    expect(depts[0].issues.some((i) => i.check === "detail_url")).toBe(true);

    expect(depts[1].解析結果.departmentCode).toBe("001022");
    expect(depts[1].解析結果.departmentName).toBe("歷史學系");
  });

  it("handles 無, --, 空白 cells separately", () => {
    const content =
      baseHeader +
      buildSchoolSection(
        "002",
        "測試學校",
        1,
        "測試學校",
        [
          buildDataRow(
            "資訊工程系 (002012)",
            "30",
            "不要求",
            "50",
            "無",
            "--",
            "",
            "500",
            "2026-03-01",
            "一般",
            "否",
            "無",
            "詳細資料",
          ),
        ],
      ) +
      "\n";

    const report = parseMarkdown(content);
    // "詳細資料" is not a valid URL -> 1 URL error
    expect(report.summary.errorCount).toBe(1);
    expect(report.summary.errorCount).toBeGreaterThan(0);

    const dept = report.schools[0].departments[0];
    expect(dept.欄位["招生名額"]).toBe("30");
    expect(dept.欄位["性別要求"]).toBe("不要求");
    expect(dept.欄位["預計甄試人數"]).toBe("50");
    expect(dept.欄位["原住民外加名額"]).toBeNull();
    expect(dept.欄位["離島外加名額"]).toBeNull();
    expect(dept.欄位["願景計畫外加名額"]).toBeNull();
    expect(dept.欄位["指定項目甄試費"]).toBe("500");
    expect(dept.欄位["指定項目甄試日期"]).toBe("2026-03-01");
    expect(dept.欄位["類別"]).toBe("一般");
    expect(dept.欄位["是否要參加術科考試"]).toBe("否");
    expect(dept.欄位["是否有扶弱措施"]).toBeNull();
  });

  it("skips placeholder rows (no tab or no dept code)", () => {
    const content =
      baseHeader +
      buildSchoolSection(
        "003",
        "測試學校3",
        5,
        "測試學校3",
        [
          "這是一行沒有tab的普通文字",
          buildDataRow(
            "數學系 (003012)",
            "20",
            "不要求",
            "30",
            "無",
            "無",
            "無",
            "400",
            "2026-03-01",
            "一般",
            "否",
            "否",
            "詳細資料",
          ),
        ],
      ) +
      "\n";

    const report = parseMarkdown(content);
    expect(report.summary.totalDepartmentsParsed).toBe(1);
    expect(report.schools[0].departments[0].解析結果.departmentCode).toBe("003012");
  });

  it("detects missing department code", () => {
    const content =
      baseHeader +
      buildSchoolSection(
        "004",
        "測試學校4",
        1,
        "測試學校4",
        [
          buildDataRow(
            "未知系 (00101)",
            "10",
            "不要求",
            "20",
            "無",
            "無",
            "無",
            "300",
            "2026-03-01",
            "一般",
            "否",
            "否",
            "詳細資料",
          ),
        ],
      ) +
      "\n";

    const report = parseMarkdown(content);
    expect(report.summary.errorCount).toBeGreaterThan(0);
    const dept = report.schools[0].departments[0];
    // 5-digit code fails format validation
    expect(dept.issues.some((i) => i.check === "department_code_format")).toBe(true);
  });

  it("detects school code prefix mismatch", () => {
    const content =
      baseHeader +
      buildSchoolSection(
        "008",
        "學校008",
        1,
        "學校008",
        [
          buildDataRow(
            "系所X (009012)",
            "10",
            "不要求",
            "20",
            "無",
            "無",
            "無",
            "300",
            "2026-03-01",
            "一般",
            "否",
            "否",
            "詳細資料",
          ),
        ],
      ) +
      "\n";

    const report = parseMarkdown(content);
    expect(report.summary.errorCount).toBeGreaterThan(0);
    const dept = report.schools[0].departments[0];
    expect(dept.issues.some((i) => i.check === "school_code_prefix")).toBe(true);
  });

  it("detects missing required fields", () => {
    const content =
      baseHeader +
      buildSchoolSection(
        "010",
        "學校010",
        1,
        "學校010",
        [
          buildDataRow(
            "系所Y (010012)",
            "",
            "",
            "",
            "無",
            "無",
            "無",
            "",
            "",
            "",
            "",
            "",
            "詳細資料",
          ),
        ],
      ) +
      "\n";

    const report = parseMarkdown(content);
    expect(report.summary.warningCount).toBeGreaterThan(0);
    const dept = report.schools[0].departments[0];
    expect(dept.issues.some((i) => i.check === "missing_required_field")).toBe(true);
  });

  it("handles multi-line date continuation", () => {
    const content =
      baseHeader +
      buildSchoolSection(
        "001",
        "國立臺灣大學",
        2,
        "國立臺灣大學",
        [
          buildDataRow(
            "哲學系 (001042)",
            "20",
            "不要求",
            "60",
            "無",
            "無",
            "無",
            "1500",
            "116.05.22",
            "一般",
            "否",
            "否",
            "詳細資料",
          ),
          "至116.05.23\t一般\t否\t否\t詳細資料",
        ],
      ) +
      "\n";

    const report = parseMarkdown(content);
    expect(report.summary.totalDepartmentsParsed).toBe(1);
    const dept = report.schools[0].departments[0];
    expect(dept.解析結果.departmentCode).toBe("001042");
    // The date should be merged from both lines
    expect(dept.欄位["指定項目甄試日期"]).toContain("116.05.22");
    expect(dept.欄位["指定項目甄試日期"]).toContain("116.05.23");
  });

  it("returns zero departments when no data exists", () => {
    const content = baseHeader + "\n";
    const report = parseMarkdown(content);
    expect(report.summary.totalSchools).toBe(0);
    expect(report.summary.totalDepartmentsParsed).toBe(0);
  });

  it("detects duplicate department codes across schools", () => {
    const content =
      baseHeader +
      buildSchoolSection("006", "學校A", 1, "學校A", [
        buildDataRow(
          "系所A (006012)",
          "10",
          "不要求",
          "20",
          "無",
          "無",
          "無",
          "300",
          "2026-03-01",
          "一般",
          "否",
          "否",
          "詳細資料",
        ),
      ]) +
      buildSchoolSection("007", "學校B", 1, "學校B", [
        buildDataRow(
          "系所B (006012)",
          "10",
          "不要求",
          "20",
          "無",
          "無",
          "無",
          "300",
          "2026-03-01",
          "一般",
          "否",
          "否",
          "詳細資料",
        ),
      ]) +
      "\n";

    const report = parseMarkdown(content);
    expect(report.summary.duplicateCodes).toContain("006012");
  });
});
