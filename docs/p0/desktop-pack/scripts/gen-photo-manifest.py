#!/usr/bin/env python3
"""原始照片 manifest 產生/驗證（規格見 ../04-photo-manifest.md）。
唯讀：不改原始檔。可用任意目錄 dry-run。
用法:
  gen-photo-manifest.py --root DIR --out photo-manifest.json
  gen-photo-manifest.py --verify photo-manifest.json --root DIR
"""
import argparse, hashlib, json, os, re, struct, sys
from datetime import datetime, timezone

IMG_EXT = {".png", ".jpg", ".jpeg"}
NAME_RE = re.compile(r"(11[1-4])[_-](\d{3})")

def sha256_of(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()

def dimensions(p):
    """PNG/JPEG header 寬高，失敗回 (None, None)。"""
    try:
        with open(p, "rb") as f:
            head = f.read(32)
            if head[:8] == b"\x89PNG\r\n\x1a\n" and head[12:16] == b"IHDR":
                w, h = struct.unpack(">II", head[16:24])
                return w, h
            if head[:2] == b"\xff\xd8":
                f.seek(2)
                while True:
                    marker = f.read(2)
                    if len(marker) < 2 or marker[0] != 0xFF:
                        break
                    if marker[1] in (0xC0, 0xC1, 0xC2):
                        seg = f.read(7)
                        h, w = struct.unpack(">HH", seg[3:7])
                        return w, h
                    length = struct.unpack(">H", f.read(2))[0]
                    f.seek(length - 2, 1)
    except Exception:
        pass
    return None, None

def build(root):
    entries, warnings = [], []
    for dirpath, _dirs, files in os.walk(root):
        for name in sorted(files):
            if os.path.splitext(name)[1].lower() not in IMG_EXT:
                continue
            full = os.path.join(dirpath, name)
            rel = os.path.relpath(full, root).replace(os.sep, "/")
            m = NAME_RE.search(rel)
            year = int(m.group(1)) if m else None
            school = m.group(2) if m else None
            if not m:
                warnings.append(f"unparsed year/school: {rel}")
            w, h = dimensions(full)
            if w is None:
                warnings.append(f"dimensions unknown: {rel}")
            entries.append({
                "academic_year": year, "school_code": school,
                "relative_path": rel, "sha256": sha256_of(full),
                "bytes": os.path.getsize(full), "width": w, "height": h,
                "preprocessed_path": None, "source": "unknown",
                "captured_at": None, "notes": None,
            })
    coverage, missing = {}, []
    for year in (111, 112, 113, 114):
        schools = {e["school_code"] for e in entries if e["academic_year"] == year}
        coverage[str(year)] = len(schools)
    return {
        "manifest_version": 1,
        "generated_at": datetime.now(timezone.utc).astimezone().isoformat(),
        "root": root, "entries": entries, "coverage": coverage,
        "missing": missing, "warnings": warnings,
    }

def verify(manifest_path, root):
    with open(manifest_path, encoding="utf-8") as f:
        man = json.load(f)
    errors = []
    for e in man["entries"]:
        full = os.path.join(root, e["relative_path"])
        if not os.path.exists(full):
            errors.append(f"missing file: {e['relative_path']}")
        elif sha256_of(full) != e["sha256"]:
            errors.append(f"sha256 mismatch: {e['relative_path']}")
    for year, n in man["coverage"].items():
        actual = len({e["school_code"] for e in man["entries"]
                      if str(e["academic_year"]) == year})
        if actual != n:
            errors.append(f"coverage {year}: manifest {n} != entries {actual}")
    return errors

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", required=True)
    ap.add_argument("--out")
    ap.add_argument("--verify", metavar="MANIFEST")
    a = ap.parse_args()
    if a.verify:
        errors = verify(a.verify, a.root)
        for e in errors:
            print("ERROR", e)
        print(f"verify: {'FAIL' if errors else 'PASS'} ({len(errors)} errors)")
        return 1 if errors else 0
    if not a.out:
        ap.error("--out required when not verifying")
    man = build(a.root)
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(man, f, ensure_ascii=False, indent=2)
    print(f"entries={len(man['entries'])} coverage={man['coverage']} "
          f"warnings={len(man['warnings'])} -> {a.out}")
    return 0

if __name__ == "__main__":
    sys.exit(main())
