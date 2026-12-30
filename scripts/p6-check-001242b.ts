import fs from "node:fs";

const html = fs.readFileSync("data/raw/official/116/application/departments/116_001242.htm", "utf8");

const grdStart = html.indexOf('id="G_GRD"');
if (grdStart >= 0) {
  const grdSection = html.slice(grdStart, grdStart + 5000);
  console.log("=== G_GRD section (first 5000 chars) ===");
  console.log(grdSection);
}
