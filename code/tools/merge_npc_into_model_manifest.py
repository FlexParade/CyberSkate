#!/usr/bin/env python3
"""DEPRECATED guard for merging NPC entries into models/model_manifest.json.

The canonical merge is models/npcs/generator/merge_into_model_manifest.py. This legacy entry point is kept
only so old scripts cannot duplicate `npc_crowd_*` entries or clobber the "pod3-npcs" pod:

  * Default run: if any "pod3-npcs" entry (by pod) or any NPC glb path from models/npcs/manifest.json already
    exists in model_manifest.json -> print a deprecation notice, exit 0, DO NOT touch the manifest.
  * Fresh manifest (no pod3-npcs entries yet) or --force: delegate entry construction to the canonical script,
    then de-duplicate by BOTH `id` and `glb` path (an entry owned by another pod that collides is a hard error,
    exit 2, nothing written). Writes under fcntl.flock(/tmp/cyberskate_manifest.lock) with re-read + atomic os.replace.

Options: --force, --manifest PATH (test override), --dry-run.
"""
import argparse, fcntl, importlib.util, json, os, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / "models"
CANON = MODELS / "npcs" / "generator" / "merge_into_model_manifest.py"
NPC_MANIFEST = MODELS / "npcs" / "manifest.json"
LOCK = "/tmp/cyberskate_manifest.lock"
POD = "pod3-npcs"
MSG = ("DEPRECATED: code/tools/merge_npc_into_model_manifest.py is superseded by "
       "models/npcs/generator/merge_into_model_manifest.py (idempotent, replaces only pod3-npcs entries).")


def load_canon():
    spec = importlib.util.spec_from_file_location("canon_npc_merge", CANON)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def glbs_of(entry):
    out = {entry.get("glb") or entry.get("path")}
    for l in entry.get("lod_levels") or []:
        out.add(l.get("glb") or l.get("path"))
    out.discard(None)
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--manifest", default=str(MODELS / "model_manifest.json"))
    args = ap.parse_args()
    target = Path(args.manifest)

    src = json.loads(NPC_MANIFEST.read_text())
    new = load_canon().entries(src)
    new_ids = {e["id"] for e in new}
    new_glbs = set().union(*(glbs_of(e) for e in new))

    os.makedirs(os.path.dirname(LOCK), exist_ok=True)
    with open(LOCK, "w") as lk:
        fcntl.flock(lk, fcntl.LOCK_EX)
        data = json.loads(target.read_text())  # re-read under lock
        assets = data["assets"]
        existing = [a for a in assets if a.get("pod") == POD
                    or a.get("id") in new_ids or (glbs_of(a) & new_glbs)]
        if existing and not args.force:
            print(MSG)
            print(f"{len(existing)} NPC entries already present ({POD}); manifest left untouched. "
                  "Use models/npcs/generator/merge_into_model_manifest.py to refresh, or --force to rewrite.")
            return 0

        others = [a for a in assets if a.get("pod") != POD]
        clash = sorted({a["id"] for a in others if a.get("id") in new_ids} |
                       {a["id"] for a in others if glbs_of(a) & new_glbs})
        if clash:
            print(f"ERROR: id/glb collision with entries owned by other pods, refusing to write: {clash}", file=sys.stderr)
            return 2

        seen_id, seen_glb, merged_new = set(), set(), []
        for e in new:  # dedupe the incoming set itself by id + glb
            g = e.get("glb") or e.get("path")
            if e["id"] in seen_id or g in seen_glb:
                continue
            seen_id.add(e["id"]); seen_glb.add(g); merged_new.append(e)
        data["assets"] = others + merged_new
        ids = [a["id"] for a in data["assets"]]
        assert len(ids) == len(set(ids)), "duplicate ids after merge"
        if args.dry_run:
            print(f"[dry-run] would write {len(merged_new)} {POD} entries; assets {len(assets)} -> {len(data['assets'])}")
            return 0
        fd, tmp = tempfile.mkstemp(dir=str(target.parent), prefix=".model_manifest.", suffix=".tmp")
        with os.fdopen(fd, "w") as f:
            json.dump(data, f, indent=2); f.flush(); os.fsync(f.fileno())
        os.replace(tmp, target)
        print(MSG)
        print(f"merged {len(merged_new)} {POD} entries; assets {len(assets)} -> {len(data['assets'])}; other-pod entries preserved: {len(others)}")
        return 0


if __name__ == "__main__":
    sys.exit(main())
