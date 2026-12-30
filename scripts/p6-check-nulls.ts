import fs from "node:fs";
import path from "node:path";

const DETAIL_DIR = path.join(process.cwd(), "data", "processed", "official", "116", "application", "detail");
const files = fs.readdirSync(DETAIL_DIR).filter((f) => f.endsWith(".json"));

let nullQuota = 0;
let nullDeptName = 0;
let nullSchoolName = 0;
let total = 0;

for (const f of files) {
  const record = JSON.parse(fs.readFileSync(path.join(DETAIL_DIR, f), "utf8")) as any;
  total++;
  if (record.quota === null) nullQuota++;
  if (record.departmentName === null) nullDeptName++;
  if (record.schoolName === null) nullSchoolName++;
}

console.log(`Total parsed: ${total}`);
console.log(`Null quota: ${nullQuota}`);
console.log(`Null departmentName: ${nullDeptName}`);
console.log(`Null schoolName: ${nullSchoolName}`);
