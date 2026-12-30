#!/usr/bin/env python3
"""Create Neon backup branch p0-baseline-20261231 from production. No secrets printed."""
import json, sys, urllib.request
sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request, read_json_response

PROJECT = "blue-union-44034956"
PARENT = "br-misty-tree-b4ymvfil"
body = json.dumps({"branch": {"name": "p0-baseline-20261231", "parent_id": PARENT},
                   "endpoints": [{"type": "read_write"}]}).encode()
req = urllib.request.Request(f"https://console.neon.tech/api/v2/projects/{PROJECT}/branches",
    data=body, method="POST", headers={"Content-Type": "application/json"})
add_surrogate_to_request(req, "custom.neon-db", allowed_hosts=["console.neon.tech"])
try:
    with urllib.request.urlopen(req, timeout=120) as r:
        d = read_json_response(r)
    b = d.get("branch", {})
    print("created:", b.get("id"), b.get("name"), "parent:", b.get("parent_id"), "expires:", b.get("expires_at"))
except urllib.error.HTTPError as e:
    print("HTTP", e.code, e.read().decode()[:500]); sys.exit(1)
