import Jimp from "jimp";
import fs from "node:fs";
import path from "node:path";

async function test() {
  const inputPath = "D:/落點/data/raw/official/112/apply-sieve/report/112_013.png";
  const outputPath = "D:/落點/data/research/p85-ocr/preprocessed/test_pre.png";

  console.log("讀取圖片:", inputPath);
  const start = Date.now();
  const image = await Jimp.read(inputPath);
  console.log("讀取耗時:", Date.now() - start, "ms");
  console.log("圖片尺寸:", image.getWidth(), "x", image.getHeight());

  console.log("開始前處理...");
  const pstart = Date.now();
  image.scale(2);
  console.log("scale 耗時:", Date.now() - pstart, "ms");

  const cstart = Date.now();
  image.greyscale();
  console.log("greyscale 耗時:", Date.now() - cstart, "ms");

  const tstart = Date.now();
  image.contrast(0.25);
  console.log("contrast 耗時:", Date.now() - tstart, "ms");

  const gstart = Date.now();
  image.gaussian(1);
  console.log("gaussian 耗時:", Date.now() - gstart, "ms");

  const wstart = Date.now();
  await image.writeAsync(outputPath);
  console.log("寫入耗時:", Date.now() - wstart, "ms");
  console.log("輸出文件大小:", fs.statSync(outputPath).size, "bytes");
  console.log("前處理完成");
}

test().catch((e) => {
  console.error("錯誤:", e);
  process.exit(1);
});
