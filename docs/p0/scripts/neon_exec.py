#!/usr/bin/env python3
"""Execute a .sql file against Neon production via HTTP SQL API.
Connection URI is fetched in-memory via management API, never printed/stored.
Usage: neon_exec.py <file.sql> [more.sql ...]"""
import json, sys, urllib.request, urllib.parse
sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
sys.path.insert(0, "/home/hatch/workspace/admission-ai-p0-work/pylibs")
from dynamic_credentials import add_surrogate_to_request, read_json_response
import pglast

PROJECT = "blue-union-44034956"
BRANCH = "br-misty-tree-b4ymvfil"

def get_uri():
    path = (f"/api/v2/projects/{PROJECT}/connection_uri"
            f"?database_name=neondb&role_name=neondb_owner&branch_id={BRANCH}")
    req = urllib.request.Request(f"https://console.neon.tech{path}")
    add_surrogate_to_request(req, "custom.neon-db", allowed_hosts=["console.neon.tech"])
    with urllib.request.urlopen(req, timeout=60) as r:
        return read_json_response(r)["uri"]

URI = get_uri()
HOST = urllib.parse.urlparse(URI).hostname

def run_query(sql):
    body = json.dumps({"query": sql, "params": []}).encode()
    req = urllib.request.Request(f"https://{HOST}/sql", data=body, method="POST",
        headers={"Content-Type": "application/json", "Neon-Connection-String": URI})
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code}: {e.read().decode()[:500]}")

def run_batch(stmts):
    """Execute statements in one transaction via Neon HTTP batch API."""
    body = json.dumps({"queries": [{"query": s, "params": []} for s in stmts]}).encode()
    req = urllib.request.Request(f"https://{HOST}/sql", data=body, method="POST",
        headers={"Content-Type": "application/json", "Neon-Connection-String": URI})
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code}: {e.read().decode()[:800]}")

def main():
    args = sys.argv[1:]
    batch = "--batch" in args
    args = [a for a in args if a != "--batch"]
    for fname in args:
        sql = open(fname).read()
        stmts = [s for s in pglast.split(sql) if s.strip()]
        if batch:
            stmts = [s for s in stmts if s.strip().rstrip(";").strip().upper() not in ("BEGIN", "COMMIT", "ROLLBACK")]
            print(f"== {fname}: {len(stmts)} statements (single transaction)")
            res = run_batch(stmts)
            for i, r in enumerate(res.get("results", []), 1):
                rows = r.get("rows", [])
                print(f"-- [{i}/{len(stmts)}] {r.get('command','')} rows={len(rows)} rowCount={r.get('rowCount')}")
                for row in rows[:60]:
                    print("   ", json.dumps(row, ensure_ascii=False, default=str)[:400])
                if len(rows) > 60:
                    print(f"    ... ({len(rows)-60} more rows)")
            continue
        print(f"== {fname}: {len(stmts)} statements")
        for i, stmt in enumerate(stmts, 1):
            res = run_query(stmt)
            rows = res.get("rows", [])
            cmd = res.get("command", "")
            print(f"-- [{i}/{len(stmts)}] {cmd} rows={len(rows)} rowCount={res.get('rowCount')}")
            for row in rows[:60]:
                print("   ", json.dumps(row, ensure_ascii=False, default=str)[:400])
            if len(rows) > 60:
                print(f"    ... ({len(rows)-60} more rows)")

if __name__ == "__main__":
    main()
