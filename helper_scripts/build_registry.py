#!/usr/bin/env python3
"""Auto-scans projects/**/project.json and regenerates root REGISTRY.json."""
import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
projects = []
for pj in sorted((ROOT / "projects").rglob("project.json")):
    try:
        data = json.loads(pj.read_text(encoding="utf-8"))
        data.setdefault("path", str(pj.parent.relative_to(ROOT)).replace("\\", "/"))
        projects.append(data)
    except Exception as exc:
        print(f"[WARN] Skipping {pj}: {exc}")

registry = {
    "schemaVersion": "1.0",
    "updatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    "projectCount": len(projects),
    "projects": projects,
}
out = ROOT / "REGISTRY.json"
out.write_text(json.dumps(registry, indent=2) + "\n", encoding="utf-8")
print(f"[OK] Updated {out.name} with {len(projects)} project(s).")
