#!/usr/bin/env python3
"""Merge models/npcs/manifest.json into models/model_manifest.json under pod "pod3-npcs".
Concurrency-safe: fcntl.flock(/tmp/cyberskate_manifest.lock) + re-read + atomic os.replace. Every entry
owned by other pods is preserved untouched; only entries with pod == "pod3-npcs" are replaced."""
import fcntl, json, os, tempfile
from pathlib import Path
NPC = Path(__file__).resolve().parent.parent
MODELS = NPC.parent
TARGET = MODELS / "model_manifest.json"
POD = "pod3-npcs"

def entries(src):
    out = []
    for m in src["models"]:
        l0, l1 = m["lods"]
        out.append({
            "id": m["id"], "pod": POD, "owner": "3D Environment & Prop Modeler", "type": "npc", "category": "npc",
            "role": m["role"], "faction": m["faction"], "title": m["title"],
            "path": l0["path"], "glb": l0["path"], "tri_count": l0["tri_count"], "triangles": l0["tri_count"],
            "lod_levels": [{"level": l["level"], "path": l["path"], "glb": l["path"], "tri_count": l["tri_count"], "triangles": l["tri_count"],
                            "switch_distance_m": 0 if l["level"] == 0 else 35, "max_distance": 35 if l["level"] == 0 else 90} for l in m["lods"]],
            "instancing_group": m["instancing_group"], "occluder": False,
            "squad_instances": 3 if m["role"] == "rival_crew_member" else (1 if m["role"] == "rival_crew_leader" else None),
            "skeleton": src["skeleton"], "bone_count": 16, "skinned": True, "rig_profile": m["rig_profile"], "rig_file": m["rig_file"],
            "material_count": len(l0["materials"]), "materials": l0["materials"],
            "bbox": l0["bbox"], "pivot": "bottom-center (0,0,0), feet on Y=0, facing -Z", "sockets": l0["sockets"],
            "budget": {"lod0_max": l0["budget"], "lod1_max": l1["budget"]},
            "palette_hook": f"cyberskate.npc.palette.{m['faction']}", "palette_texture": m["palette_texture"],
            "pairs_with": m.get("pairs_with"), "validated": all(l["validation"]["ok"] for l in m["lods"]),
        })
    return out

def main():
    src = json.loads((NPC / "manifest.json").read_text())
    new = entries(src)
    with open("/tmp/cyberskate_manifest.lock", "w") as lk:
        fcntl.flock(lk, fcntl.LOCK_EX)
        data = json.loads(TARGET.read_text())  # re-read under lock
        before = len(data["assets"])
        others = [a for a in data["assets"] if a.get("pod") != POD]
        clash = {a["id"] for a in others} & {e["id"] for e in new}
        if clash:
            raise SystemExit(f"id collision with other pods, refusing to merge: {sorted(clash)}")
        data["assets"] = others + new
        data.setdefault("pods", {})[POD] = {
            "owner": "3D Environment & Prop Modeler (Pod 3 NPC overflow, routed by Executive Producer)",
            "manifest": "npcs/manifest.json", "generator": "npcs/generator/build_npc_models.py",
            "merge": "npcs/generator/merge_into_model_manifest.py", "three": "npcs/three/index.js",
            "spec": "../docs/npc-models-spec.md", "skeleton": src["skeleton"],
            "assets": len(new), "glbFiles": sum(len(m["lods"]) for m in src["models"]),
            "allValid": src["all_valid"], "budgetViolations": [],
            "note": "Instancing/LOD tier (<=2 materials, LOD0+LOD1). Hero-detail rival/police meshes by 3D Character & Gear Modeler stay under pod3-characters-rivals / pod3-character-gear (see pairs_with).",
        }
        data.setdefault("budgets", {})["npc_instanced"] = {"lod0_max": 3500, "lod1_max": 1000, "materials_max": 2}
        data["budgets"]["npc_leader"] = {"lod0_max": 4500, "lod1_max": 1200, "materials_max": 2}
        fd, tmp = tempfile.mkstemp(dir=str(MODELS), prefix=".model_manifest.", suffix=".tmp")
        with os.fdopen(fd, "w") as f:
            json.dump(data, f, indent=2); f.flush(); os.fsync(f.fileno())
        os.replace(tmp, TARGET)
        print(f"merged {len(new)} pod3-npcs entries; assets {before} -> {len(data['assets'])}; other-pod entries preserved: {len(others)}")

if __name__ == "__main__":
    main()
