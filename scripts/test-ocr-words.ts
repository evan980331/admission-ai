import { createWorker } from "tesseract.js";

async function test() {
  const worker = await createWorker("chi_tra");
  const imgPath = "D:/落點/data/raw/official/112/apply-sieve/report/112_013.png";
  
  // Try to get TSV output as string
  const ret = await worker.recognize(imgPath);
  
  // Check if there are methods on the worker
  console.log("Worker methods:", Object.getOwnPropertyNames(Object.getPrototypeOf(worker)).filter(k => typeof (worker as any)[k] === 'function').slice(0, 30));
  
  // Check recognize return - does it have words inside?
  const text = ret.data.text;
  const lines = text.split('\n');
  console.log("\nTotal text lines:", lines.length);
  console.log("First 5 lines:");
  for (let i = 0; i < Math.min(5, lines.length); i++) {
    console.log(`  ${i}: ${lines[i]}`);
  }
  
  // Check confidence per line? Not available, only overall confidence
  console.log("\nOverall confidence:", ret.data.confidence);
  console.log("Version:", ret.data.version);
  
  await worker.terminate();
}

test().catch((e) => {
  console.error(e);
  process.exit(1);
});
