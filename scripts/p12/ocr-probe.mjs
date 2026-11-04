import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { createWorker } = require("tesseract.js");

const file = process.argv[2];
const t0 = Date.now();
const worker = await createWorker("chi_tra", 1, {
  langPath: "data/research/tessdata",
  gzip: false,
  logger: () => {},
});
const { data } = await worker.recognize(file);
console.log("elapsed_ms", Date.now() - t0, "confidence", data.confidence, "text_len", data.text.length);
console.log("---- TEXT ----");
console.log(data.text.slice(0, 2500));
await worker.terminate();
