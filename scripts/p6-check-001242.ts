import fs from "node:fs";

const html = fs.readFileSync("data/raw/official/116/application/departments/116_001242.htm", "utf8");
console.log("Has G_GRD:", html.includes('id="G_GRD"'));
console.log("Has BASIC:", html.includes('id="BASIC"'));
console.log("Has 國文:", html.includes("國文"));
console.log("Has 數學A:", html.includes("數學A"));
console.log("Has 審查資料:", html.includes("審查資料"));

const grdStart = html.indexOf('id="G_GRD"');
if (grdStart >= 0) {
  console.log("\nG_GRD context:");
  console.log(html.slice(grdStart, grdStart + 1000));
} else {
  console.log("\nNo G_GRD section found");
  // Check what sections exist
  const sectionMatches = html.match(/id="[A-Za-z_]+"/g);
  console.log("Sections found:", sectionMatches);
}
