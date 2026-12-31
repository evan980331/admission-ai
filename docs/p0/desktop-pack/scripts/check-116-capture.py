#!/usr/bin/env python3
"""116 detail 採集完整性檢查（唯讀）。
用法:
  check-116-capture.py --dir data/raw/official/116/application/departments \
      --codes-file codes-78.txt        # 每行一系碼（6 碼）
  check-116-capture.py --selftest      # 無桌面檔案時驗證腳本本身
檢查: 檔案存在、>1KB、內含系碼；.meta.json 存在（缺失記 warning）。
"""
import argparse, os, sys, tempfile

def check(dirpath, codes):
    errors, warnings = [], []
    for code in codes:
        html = os.path.join(dirpath, f"116_{code}.htm")
        if not os.path.exists(html):
            errors.append(f"{code}: missing {html}")
            continue
        if os.path.getsize(html) <= 1024:
            errors.append(f"{code}: file <=1KB (possible 404 page)")
            continue
        with open(html, "rb") as f:
            if code.encode() not in f.read():
                errors.append(f"{code}: department code not found in file")
        if not os.path.exists(os.path.join(dirpath, f"116_{code}.meta.json")):
            warnings.append(f"{code}: .meta.json missing")
    return errors, warnings

def selftest():
    with tempfile.TemporaryDirectory() as d:
        with open(os.path.join(d, "116_001592.htm"), "w") as f:
            f.write("<html>001592 " + "x" * 2000 + "</html>")
        with open(os.path.join(d, "116_001592.meta.json"), "w") as f:
            f.write("{}")
        with open(os.path.join(d, "116_999999.htm"), "w") as f:
            f.write("404")
        errors, warnings = check(d, ["001592", "999999", "000000"])
        assert len(errors) == 2, errors          # 999999 太小、000000 缺檔
        assert warnings == [], warnings
    print("selftest PASS")
    return 0

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir")
    ap.add_argument("--codes-file")
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    if a.selftest:
        return selftest()
    if not (a.dir and a.codes_file):
        ap.error("--dir and --codes-file required (or --selftest)")
    codes = [ln.strip() for ln in open(a.codes_file, encoding="utf-8") if ln.strip()]
    errors, warnings = check(a.dir, codes)
    for w in warnings:
        print("WARN", w)
    for e in errors:
        print("ERROR", e)
    print(f"checked={len(codes)} errors={len(errors)} warnings={len(warnings)}")
    return 1 if errors else 0

if __name__ == "__main__":
    sys.exit(main())
