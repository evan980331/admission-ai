import { createWorker } from "tesseract.js";

async function test() {
  console.log("正在初始化 worker...");
  const worker = await createWorker("chi_tra");
  console.log("Worker 已就緒");

  const imgPath = "D:/落點/data/raw/official/112/apply-sieve/report/112_012.png";
  console.log("開始 OCR:", imgPath);
  const start = Date.now();
  const ret = await worker.recognize(imgPath);
  const elapsed = Date.now() - start;
  console.log("OCR 耗時:", elapsed, "ms");
  console.log("文字長度:", ret.data.text.length);
  console.log("信心分數:", ret.data.confidence);
  console.log("前 300 字符:", ret.data.text.substring(0, 300));
  await worker.terminate();
  console.log("完成");
}

test().catch((e) => {
  console.error(e);
  process.exit(1);
});
