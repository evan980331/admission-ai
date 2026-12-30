/**
 * P6.8-A2 CAC 歷史照片批次下載器 (research_only, offline-ish, single-request-at-a-time).
 *
 * 流程：讀取待下載清單 → 逐張下載圖片 → 計算 SHA-256 → 保存原始圖片 + metadata
 * → 去重（相同 SHA 不重複儲存）→ 續跑（已存在則跳過）→ 失敗記錄
 *
 * 遵守存取規則：
 *   - 一次只下載一張（不批量、不併發）
 *   - 加入間隔避免對伺服器造成壓力
 *   - 不繞過登入、CAPTCHA 或其他存取限制（若回應非 200 即記錄失敗）
 *   - 每張照片保留真實 provenance（來源 URL、擷取時間、SHA-256、檔案大小）
 *
 * 輸出：
 *   data/raw/official/{YY}/apply-sieve/report/{YY}_{SSS}.png
 *   data/raw/official/{YY}/apply-sieve/report/{YY}_{SSS}.png.meta.json
 *   data/research/p68-download/results.jsonl
 *   data/research/p68-download/failures.json
 *   data/research/p68-download/manifest.json
 *
 * 用法：
 *   npx tsx scripts/p68-download-cac-photos.ts [--limit N] [--delay-ms N] [--resume]
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import https from "node:https";
import http from "node:http";

const ROOT = process.cwd();
const OUT_ROOT = path.join(ROOT, "data", "research", "p68-download");
const TODO_PATH = path.join(ROOT, "data", "research", "p68-discovery", "cac-sources-todo.json");

function shaBuffer(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function flag(name: string): boolean {
  return process.argv.includes(name);
}

function ensureDir(p: string): void {
  fs.mkdirSync(p, { recursive: true });
}

function readJson<T>(p: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as T;
  } catch {
    return null;
  }
}

interface TodoItem {
  year: number;
  schoolCode: string;
  imageUrl: string;
  reportPageUrl: string;
  targetPath: string;
}

interface DownloadResult {
  year: number;
  schoolCode: string;
  imageUrl: string;
  targetPath: string;
  status: "downloaded" | "skipped-exists" | "skipped-dup-sha" | "failed";
  sha256?: string;
  sizeBytes?: number;
  httpStatus?: number;
  error?: string;
  capturedAt?: string;
  sourceType: "cac_official";
}

interface MetaData {
  sourceType: "official";
  sourceUrl: string;
  sourcePageUrl: string;
  capturedAt: string;
  academicYear: number;
  schoolCode: string;
  departmentCode: string | null;
  sha256: string;
  acquisitionMethod: "direct-http-get";
  acquisitionNote: string;
  width?: number;
  height?: number;
  sizeBytes: number;
  status: "downloaded";
  research_only: true;
}

/** 下載單一圖片（單請求，帶 User-Agent 與 Referer）。 */
function downloadImage(url: string, referer: string): Promise<{
  status: number;
  body: Buffer | null;
  headers: Record<string, string>;
  error?: string;
}> {
  return new Promise((resolve) => {
    const lib = url.startsWith("https:") ? https : http;
    const req = lib.get(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
        "Referer": referer,
        "Accept": "image/png,image/*;q=0.9,*/*;q=0.8",
      },
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => {
        const body = chunks.length > 0 ? Buffer.concat(chunks) : null;
        const headers: Record<string, string> = {};
        for (const [k, v] of Object.entries(res.headers)) {
          headers[k] = Array.isArray(v) ? v.join(", ") : String(v);
        }
        resolve({ status: res.statusCode ?? 0, body, headers });
      });
    });
    req.on("error", (e) => {
      resolve({ status: 0, body: null, headers: {}, error: e.message });
    });
    req.setTimeout(30000, () => {
      req.destroy();
      resolve({ status: 0, body: null, headers: {}, error: "timeout" });
    });
  });
}

/** 等待指定毫秒。 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main(): Promise<void> {
  const limit = Number(arg("--limit") ?? "0"); // 0 = 無限制
  const delayMs = Number(arg("--delay-ms") ?? "1000"); // 預設 1 秒間隔
  const resume = flag("--resume");

  ensureDir(OUT_ROOT);

  const todoRaw = readJson<{ todoCount: number; todo: TodoItem[] }>(TODO_PATH);
  if (!todoRaw || !todoRaw.todo) {
    console.error("找不到待下載清單：請先執行 p68-discover-cac-sources.ts");
    process.exit(2);
  }

  const todos: TodoItem[] = todoRaw.todo;
  console.log(`[p68-download] 待下載總數：${todos.length}，限制：${limit || "無限制"}，間隔：${delayMs}ms，續跑：${resume}`);

  const results: DownloadResult[] = [];
  let downloaded = 0, skipped = 0, failed = 0;

  for (let i = 0; i < todos.length; i++) {
    const item = todos[i];
    if (limit > 0 && downloaded >= limit) {
      console.log(`[p68-download] 已達限制 ${limit}，停止`);
      break;
    }

    const targetDir = path.dirname(path.join(ROOT, item.targetPath));
    ensureDir(targetDir);

    // 續跑：若本地已有同檔名，檢查 SHA 是否一致
    const targetFullPath = path.join(ROOT, item.targetPath);
    if (resume && fs.existsSync(targetFullPath)) {
      try {
        const existingSha = shaBuffer(fs.readFileSync(targetFullPath));
        // 若已有同檔名，視為跳過（不重新下載）
        results.push({
          year: item.year, schoolCode: item.schoolCode, imageUrl: item.imageUrl,
          targetPath: item.targetPath, status: "skipped-exists",
          sha256: existingSha, sourceType: "cac_official",
        });
        skipped++;
        console.log(`[${i + 1}/${todos.length}] 跳過（已存在）：${item.year}_${item.schoolCode}`);
        continue;
      } catch {
        // 檔案讀取失敗，重新下載
      }
    }

    // 下載
    const capturedAt = new Date().toISOString();
    const resp = await downloadImage(item.imageUrl, item.reportPageUrl);

    if (resp.status !== 200 || !resp.body) {
      results.push({
        year: item.year, schoolCode: item.schoolCode, imageUrl: item.imageUrl,
        targetPath: item.targetPath, status: "failed",
        httpStatus: resp.status,
        error: resp.error ?? `HTTP ${resp.status}`,
        capturedAt, sourceType: "cac_official",
      });
      failed++;
      console.log(`[${i + 1}/${todos.length}] 失敗：${item.year}_${item.schoolCode} HTTP=${resp.status}`);
    } else if (resp.body.length === 0) {
      results.push({
        year: item.year, schoolCode: item.schoolCode, imageUrl: item.imageUrl,
        targetPath: item.targetPath, status: "failed",
        httpStatus: resp.status,
        error: "empty body",
        capturedAt, sourceType: "cac_official",
      });
      failed++;
      console.log(`[${i + 1}/${todos.length}] 失敗：${item.year}_${item.schoolCode} 空檔案`);
    } else {
      // 計算 SHA 並檢查是否重複（與既有 114 年 3 張比對）
      const sha = shaBuffer(resp.body);
      let isDuplicate = false;

      // 檢查與現有照片的 SHA 是否重複
      for (const existing of ["001", "002", "008"]) {
        const p = path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report", `114_${existing}.png`);
        if (fs.existsSync(p)) {
          const existingSha = shaBuffer(fs.readFileSync(p));
          if (existingSha === sha) {
            isDuplicate = true;
            break;
          }
        }
      }

      if (isDuplicate) {
        results.push({
          year: item.year, schoolCode: item.schoolCode, imageUrl: item.imageUrl,
          targetPath: item.targetPath, status: "skipped-dup-sha",
          sha256: sha, sourceType: "cac_official",
        });
        skipped++;
        console.log(`[${i + 1}/${todos.length}] 跳過（SHA 重複）：${item.year}_${item.schoolCode}`);
      } else {
        // 保存圖片
        fs.writeFileSync(targetFullPath, resp.body);

        // 保存 metadata
        const meta: MetaData = {
          sourceType: "official",
          sourceUrl: item.imageUrl,
          sourcePageUrl: item.reportPageUrl,
          capturedAt,
          academicYear: item.year,
          schoolCode: item.schoolCode,
          departmentCode: null,
          sha256: sha,
          acquisitionMethod: "direct-http-get",
          acquisitionNote: "直接 HTTP GET 從 CAC 官方歷史報表頁面下載；origin_verified 待確認（見 policy）",
          sizeBytes: resp.body.length,
          status: "downloaded",
          research_only: true,
        };
        fs.writeFileSync(targetFullPath + ".meta.json", JSON.stringify(meta, null, 1) + "\n");

        results.push({
          year: item.year, schoolCode: item.schoolCode, imageUrl: item.imageUrl,
          targetPath: item.targetPath, status: "downloaded",
          sha256: sha, sizeBytes: resp.body.length,
          httpStatus: resp.status, capturedAt, sourceType: "cac_official",
        });
        downloaded++;
        console.log(`[${i + 1}/${todos.length}] 下載：${item.year}_${item.schoolCode} (${resp.body.length} bytes, SHA=${sha.slice(0,12)})`);
      }
    }

    // 間隔（最後一張不需要等待）
    if (i < todos.length - 1) {
      await sleep(delayMs);
    }
  }

  // 寫出結果
  const resultsPath = path.join(OUT_ROOT, "results.jsonl");
  const logStream = fs.createWriteStream(resultsPath, { flags: "a" });
  for (const r of results) {
    logStream.write(JSON.stringify({ ...r, ts: new Date().toISOString(), research_only: true }) + "\n");
  }
  logStream.end();

  const failures = results.filter((r) => r.status === "failed");
  const failuresPath = path.join(OUT_ROOT, "failures.json");
  fs.writeFileSync(failuresPath, JSON.stringify({
    research_only: true,
    failureCount: failures.length,
    failures: failures.map((f) => ({
      year: f.year,
      schoolCode: f.schoolCode,
      imageUrl: f.imageUrl,
      httpStatus: f.httpStatus,
      error: f.error,
      capturedAt: f.capturedAt,
    })),
  }, null, 2) + "\n");

  const manifest = {
    research_only: true,
    batchVersion: "p68-download-v0.1.0",
    totalAttempted: todos.length,
    downloaded,
    skipped,
    failed,
    generatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(OUT_ROOT, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");

  console.log(`\n========================================`);
  console.log(`P6.8-A2 下載完成`);
  console.log(`嘗試：${todos.length}，下載：${downloaded}，跳過：${skipped}，失敗：${failed}`);
  console.log(`結果：${resultsPath}`);
  console.log(`失敗清單：${failuresPath}`);
  console.log(`清單：${path.join(OUT_ROOT, "manifest.json")}`);
  console.log(`========================================`);
}

main().catch((e) => {
  console.error(String(e).slice(0, 500));
  process.exit(1);
});
