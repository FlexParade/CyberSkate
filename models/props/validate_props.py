#!/usr/bin/env python3
"""Independent validator for models/props/glb (glTF 2.0 header, finite POSITION/NORMAL, tris, materials, budgets). Exit 1 on failure."""
import json, struct, math, os, sys
import numpy as np
ROOT = os.path.dirname(os.path.abspath(__file__)); MODELS = os.path.dirname(ROOT)
BUD = {"street_prop": (2000, 400), "rail_ramp": (1500, 600)}
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
def check(path):
    err = []; d = open(path, "rb").read()
    magic, ver, ln = struct.unpack_from("<4sII", d, 0)
    if magic != b"glTF": err.append("bad magic")
    if ver != 2: err.append(f"version {ver}")
    if ln != len(d): err.append("length mismatch")
    jl, jt = struct.unpack_from("<I4s", d, 12)
    if jt != b"JSON": err.append("chunk0 not JSON")
    j = json.loads(d[20:20 + jl]); off = 20 + jl
    bl, bt = struct.unpack_from("<I4s", d, off); binb = d[off + 8: off + 8 + bl]
    if j.get("asset", {}).get("version") != "2.0": err.append("asset.version != 2.0")
    def acc(i):
        a = j["accessors"][i]; bv = j["bufferViews"][a["bufferView"]]
        dt = CT[a["componentType"]]; n = NC[a["type"]]
        o = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        return np.frombuffer(binb, dtype=dt, count=a["count"] * n, offset=o).reshape(a["count"], n)
    tris = 0; mats = set(); mn = np.full(3, 1e9); mx = np.full(3, -1e9)
    for m in j["meshes"]:
        for p in m["primitives"]:
            P = acc(p["attributes"]["POSITION"]).astype(float)
            if not np.isfinite(P).all(): err.append("non-finite POSITION")
            if "NORMAL" in p["attributes"]:
                N = acc(p["attributes"]["NORMAL"]).astype(float)
                if not np.isfinite(N).all(): err.append("non-finite NORMAL")
                if np.abs(np.linalg.norm(N, axis=1) - 1).max() > 0.02: err.append("normals not unit")
            else: err.append("no NORMAL")
            idx = acc(p["indices"]).ravel() if "indices" in p else np.arange(len(P))
            if idx.max() >= len(P): err.append("index OOR")
            tris += len(idx) // 3; mats.add(p.get("material"))
            mn = np.minimum(mn, P.min(0)); mx = np.maximum(mx, P.max(0))
    return {"errors": err, "tris": tris, "materials": len(mats), "min": mn.tolist(), "max": mx.tolist(), "extras": any("cyberskate" in (n.get("extras") or {}) for n in j["nodes"])}
def main():
    man = json.load(open(os.path.join(ROOT, "manifest.json"))); bad = 0; files = set(os.listdir(os.path.join(ROOT, "glb")))
    listed = set()
    for a in man["assets"]:
        b0, b1 = BUD[a["budget"]["class"]]
        for lv in a["lod_levels"]:
            r = check(os.path.join(MODELS, lv["path"])); listed.add(os.path.basename(lv["path"]))
            lim = b0 if lv["level"] == 0 else b1; errs = list(r["errors"])
            if r["tris"] != lv["tri_count"]: errs.append(f"tri mismatch manifest {lv['tri_count']} vs {r['tris']}")
            if r["tris"] > lim: errs.append(f"over budget {r['tris']}>{lim}")
            if r["materials"] > 2: errs.append("materials>2")
            if abs(r["min"][1]) > 1e-3: errs.append(f"pivot minY {r['min'][1]}")
            if not r["extras"]: errs.append("no extras.cyberskate")
            print(f"{'OK  ' if not errs else 'FAIL'} {a['id']:26s} LOD{lv['level']} {r['tris']:5d} tris (max {lim}) mats={r['materials']} {errs}")
            bad += bool(errs)
        if not a.get("instancing_group"): print("FAIL no instancing_group", a["id"]); bad += 1
    if files != listed: print("FAIL orphan/missing glb", files ^ listed); bad += 1
    print("RESULT", "PASS" if not bad else f"FAIL({bad})", f"{len(man['assets'])} assets, {len(listed)} glbs")
    return 1 if bad else 0
if __name__ == "__main__": sys.exit(main())
