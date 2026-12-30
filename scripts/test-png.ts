import fs from "node:fs";

const buf = fs.readFileSync("D:/落點/data/raw/official/111/apply-sieve/report/111_001.png");
console.log("len:", buf.length);
console.log("buf0:", buf[0], "match0x89:", buf[0] === 0x89);

const expected = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
let ok = true;
for (let i = 0; i < 8; i++) {
  if (buf[i] !== expected[i]) { ok = false; console.log("mismatch at", i, buf[i], expected[i]); }
}
console.log("PNG sig valid:", ok);

let found = false;
for (let i = 0; i < buf.length - 4; i++) {
  if (buf[i] === 0x49 && buf[i+1] === 0x45 && buf[i+2] === 0x4e && buf[i+3] === 0x44) { found = true; break; }
}
console.log("Has IEND:", found);
console.log("validPng && hasIEND:", ok && found);
