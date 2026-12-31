#!/usr/bin/env python3
"""桌面一鍵包自檢：任何機器可跑，不需桌面檔案、不連 DB。
檢查檔案齊全、腳本 selftest、manifest 產生/驗證往返。"""
import json, os, subprocess, sys, tempfile

PACK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REQUIRED = [
    "README.md", "01-116-detail-78.md", "02-apcs-parser-fix.md",
    "03-child-values.md", "04-photo-manifest.md", "05-verify-queries.sql",
    "run-all.ps1", "tests/application116-apcs-parser.test.ts",
    "scripts/gen-photo-manifest.py", "scripts/check-116-capture.py",
    "scripts/verify-pack.py",
]

def run(*args):
    return subprocess.run([sys.executable, *args], capture_output=True, text=True)

def main():
    failures = []
    for rel in REQUIRED:
        if not os.path.exists(os.path.join(PACK, rel)):
            failures.append(f"missing {rel}")
    r = run(os.path.join(PACK, "scripts/check-116-capture.py"), "--selftest")
    if r.returncode != 0:
        failures.append(f"check-116-capture selftest: {r.stdout} {r.stderr}")
    with tempfile.TemporaryDirectory() as d:
        photos = os.path.join(d, "photos")
        os.makedirs(os.path.join(photos, "111"))
        # 最小 PNG（1x1）header 足夠驗證 dimensions 解析路徑
        import base64
        png = base64.b64decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=")
        with open(os.path.join(photos, "111", "111_001.png"), "wb") as f:
            f.write(png)
        man = os.path.join(d, "photo-manifest.json")
        r = run(os.path.join(PACK, "scripts/gen-photo-manifest.py"),
                "--root", photos, "--out", man)
        if r.returncode != 0:
            failures.append(f"gen manifest: {r.stdout} {r.stderr}")
        else:
            data = json.load(open(man, encoding="utf-8"))
            e = data["entries"][0]
            if not (e["academic_year"] == 111 and e["school_code"] == "001"
                    and len(e["sha256"]) == 64 and e["width"] == 1):
                failures.append(f"manifest entry wrong: {e}")
            r = run(os.path.join(PACK, "scripts/gen-photo-manifest.py"),
                    "--verify", man, "--root", photos)
            if r.returncode != 0:
                failures.append(f"verify manifest: {r.stdout} {r.stderr}")
    sql = open(os.path.join(PACK, "05-verify-queries.sql"), encoding="utf-8").read()
    for kw in ("INSERT", "UPDATE", "DELETE", "DROP", "ALTER"):
        # 僅允許出現在註解行
        for line in sql.splitlines():
            if kw in line.upper() and not line.strip().startswith("--"):
                failures.append(f"verify SQL contains {kw}: {line.strip()}")
    if failures:
        print("verify-pack FAIL")
        for f in failures:
            print(" -", f)
        return 1
    print(f"verify-pack PASS ({len(REQUIRED)} files, selftests ok)")
    return 0

if __name__ == "__main__":
    sys.exit(main())
