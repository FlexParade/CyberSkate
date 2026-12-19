#!/usr/bin/env python3
"""validate_models.py - structural + rig validation for every Pod 3 character/gear GLB.

Checks: glTF magic/version/total length, 4-byte aligned JSON+BIN chunks, JSON,
bufferView/accessor bounds, POSITION min/max, index range, NaN/Inf, unit normals,
skin weights/joints, inverseBindMatrices, bone/socket/chain alignment against
rigging-motion/skeleton-spec.json, gear-rig node alignment, ground contact and
tri budgets. Writes models/character_gear_manifest.json and merges entries into
models/model_manifest.json (other pods' entries preserved). Exit 1 on any FAIL.
"""
import glob, json, os, struct, sys
import numpy as np
import rig_spec

ROOT = rig_spec.ROOT
MODELS = os.path.join(ROOT, "models")
POD = "pod3-character-gear"
DT = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
BUDGET = {'hero_rider': 12000, 'character': 12000, 'npc': 6000, 'board': 3000, 'blade': 3000, 'blade_pair': 6000,
          'vehicle': 8000, 'outfit': 4000, 'broomstaff': 3000, 'grind_shoes': 6000}


def files():
    pats = ["rider.glb", "characters/*.glb", "npcs/*.glb", "gear/*.glb", "gear/skates/*.glb", "outfits/*.glb"]
    out = []
    for f in (f for p in pats for f in sorted(glob.glob(os.path.join(MODELS, p)))):
        try:  # only GLBs written by this pod's generator (other pods/agents share models/npcs etc.)
            b = open(f, "rb").read()
            jl = struct.unpack_from("<I", b, 12)[0]
            ex = json.loads(b[20:20 + jl]).get("asset", {}).get("extras", {})
            if ex.get("pod") == POD or ex.get("gearPod") == POD:
                out.append(f)
        except OSError:
            pass
    return out


def parse(path, errs):
    b = open(path, "rb").read()
    magic, ver, total = struct.unpack_from("<4sII", b, 0)
    if magic != b"glTF": errs.append("bad magic")
    if ver != 2: errs.append("version %d" % ver)
    if total != len(b): errs.append("length header %d != file %d" % (total, len(b)))
    jl, jt = struct.unpack_from("<I4s", b, 12)
    if jt != b"JSON" or jl % 4: errs.append("JSON chunk type/alignment")
    doc = json.loads(b[20:20 + jl].decode("utf-8"))
    o = 20 + jl
    bl, bt = struct.unpack_from("<I4s", b, o)
    if bt != b"BIN\x00" or bl % 4: errs.append("BIN chunk type/alignment")
    if o + 8 + bl != len(b): errs.append("chunk sizes do not sum to file length")
    binc = b[o + 8:o + 8 + bl]
    if doc["buffers"][0]["byteLength"] > bl: errs.append("buffer larger than BIN chunk")
    return doc, binc, len(b)


def acc(doc, binc, i, errs):
    a = doc["accessors"][i]; v = doc["bufferViews"][a["bufferView"]]
    n = NC[a["type"]]; dt = DT[a["componentType"]]
    need = a["count"] * n * np.dtype(dt).itemsize
    if need > v["byteLength"] or v["byteOffset"] + v["byteLength"] > len(binc):
        errs.append("accessor %d out of bounds" % i); return np.zeros((0, n))
    if v["byteOffset"] % 4: errs.append("bufferView %d misaligned" % a["bufferView"])
    return np.frombuffer(binc, dt, a["count"] * n, v["byteOffset"]).reshape(a["count"], n)


def node_mats(doc):
    loc = []
    for n in doc["nodes"]:
        M = np.eye(4)
        M[:3, :3] = rig_spec.qmat(n.get("rotation", [0, 0, 0, 1])) * np.array(n.get("scale", [1, 1, 1]))
        M[:3, 3] = n.get("translation", [0, 0, 0]); loc.append(M)
    parent = {c: i for i, n in enumerate(doc["nodes"]) for c in n.get("children", [])}
    G = {}
    def g(i):
        if i not in G: G[i] = (g(parent[i]) if i in parent else np.eye(4)) @ loc[i]
        return G[i]
    for i in range(len(doc["nodes"])): g(i)
    return G, parent


def check_rig(doc, G, parent, errs, info):
    ex = doc["asset"].get("extras", {})
    names = {n["name"]: i for i, n in enumerate(doc["nodes"])}
    pname = lambda i: doc["nodes"][parent[i]]["name"] if i in parent else None
    props = ex["proportions"]
    entry = rig_spec.char_entry(ex.get("specId", ex["id"])) or rig_spec.char_entry("chrom")
    sk = rig_spec.skeleton(props)
    nb = ns = nc = 0
    for (bn, bp, t, r) in sk["bones"]:
        i = names.get(bn)
        if i is None: errs.append("missing bone " + bn); continue
        n = doc["nodes"][i]
        if pname(i) != bp: errs.append("bone %s parent %s != %s" % (bn, pname(i), bp))
        if not np.allclose(n.get("translation", [0, 0, 0]), t, atol=1e-5): errs.append("bone %s translation" % bn)
        if not np.allclose(n.get("rotation", [0, 0, 0, 1]), r, atol=1e-6): errs.append("bone %s rotation" % bn)
        nb += 1
    for (sn, sp, t, r) in rig_spec.sockets(sk):
        i = names.get(sn)
        if i is None: errs.append("missing socket " + sn); continue
        if pname(i) != sp or not np.allclose(doc["nodes"][i].get("translation", [0, 0, 0]), t, atol=1e-5):
            errs.append("socket %s misaligned" % sn)
        ns += 1
    for (cn, cp, lt, g, pre, st) in rig_spec.chains(sk, ex.get("chainTemplates", [])):
        i = names.get(cn)
        if i is None or pname(i) != cp or not np.allclose(G[i][:3, 3], g, atol=1e-5):
            errs.append("chain %s misaligned" % cn)
        nc += 1
    skin = doc["skins"][0]
    if doc["nodes"][skin["skeleton"]]["name"] != "root": errs.append("skin skeleton root != root")
    info.update(bones=nb, sockets=ns, chains=nc, joints=len(skin["joints"]))
    if entry and ex.get("kind") != "hero_rider" and ex.get("kind") != "outfit_skinned":
        if any(abs(entry["proportions"][k] - props[k]) > 1e-9 for k in entry["proportions"]):
            errs.append("proportions differ from skeleton-spec entry")
    hips = G[names["hips"]][:3, 3]; head = G[names["head"]][:3, 3]
    info["hipsY"], info["headY"] = round(float(hips[1]), 4), round(float(head[1]), 4)
    return skin


def check_gear(doc, G, parent, errs, info, rig):
    spec = rig_spec.spec()["gearRigs"].get(rig)
    names = {n["name"]: i for i, n in enumerate(doc["nodes"])}
    n = 0
    present = [b for b in spec["bones"] if b["name"] in names]
    if not present: errs.append("no %s gear bones" % rig)
    for b in present:
        i = names[b["name"]]
        pn = doc["nodes"][parent[i]]["name"] if i in parent else None
        if pn != b["parent"] or not np.allclose(doc["nodes"][i].get("translation", [0, 0, 0]), b["t"], atol=1e-6):
            errs.append("gear bone %s misaligned" % b["name"])
        n += 1
    info["gearBones"] = n


def validate(path):
    errs, warns, info = [], [], {}
    doc, binc, size = parse(path, errs)
    G, parent = node_mats(doc)
    ex = doc["asset"].get("extras", {})
    skin = doc["skins"][0] if doc.get("skins") else None
    if skin:
        ibm = acc(doc, binc, skin["inverseBindMatrices"], errs).reshape(-1, 4, 4).transpose(0, 2, 1)
        for k, j in enumerate(skin["joints"]):
            if not np.allclose(ibm[k] @ G[j], np.eye(4), atol=1e-4): errs.append("IBM %d mismatch" % k); break
    tris, lo, hi, mats = 0, np.full(3, 1e9), np.full(3, -1e9), set()
    for ni, n in enumerate(doc["nodes"]):
        if "mesh" not in n: continue
        W = np.eye(4) if "skin" in n else G[ni]
        for p in doc["meshes"][n["mesh"]]["primitives"]:
            a = p["attributes"]; mats.add(doc["materials"][p["material"]]["name"])
            P = acc(doc, binc, a["POSITION"], errs).astype(float)
            pa = doc["accessors"][a["POSITION"]]
            if not (np.allclose(P.min(0), pa["min"], atol=1e-6) and np.allclose(P.max(0), pa["max"], atol=1e-6)):
                errs.append("POSITION min/max mismatch")
            N = acc(doc, binc, a["NORMAL"], errs).astype(float); UV = acc(doc, binc, a["TEXCOORD_0"], errs)
            for nm, arr in (("POSITION", P), ("NORMAL", N), ("UV", UV)):
                if not np.isfinite(arr).all(): errs.append("NaN/Inf in " + nm)
            if np.abs(np.linalg.norm(N, axis=1) - 1).max() > 1e-3: errs.append("non-unit normals")
            I = acc(doc, binc, p["indices"], errs)
            if len(I) and I.max() >= len(P): errs.append("index out of range")
            tris += len(I) // 3
            if "JOINTS_0" in a:
                J = acc(doc, binc, a["JOINTS_0"], errs); Wt = acc(doc, binc, a["WEIGHTS_0"], errs).astype(float)
                if not np.isfinite(Wt).all() or np.abs(Wt.sum(1) - 1).max() > 1e-3: errs.append("weights not normalised")
                if J.max() >= len(skin["joints"]): errs.append("joint index out of range")
                if (Wt > 0).sum(1).max() > 4: errs.append(">4 influences")
            Pw = P @ W[:3, :3].T + W[:3, 3]
            lo, hi = np.minimum(lo, Pw.min(0)), np.maximum(hi, Pw.max(0))
    kind = ex.get("kind") or doc["nodes"][doc["scenes"][0]["nodes"][0]].get("extras", {}).get("gearClass", "gear")
    root_ex = doc["nodes"][doc["scenes"][0]["nodes"][0]].get("extras", {})
    gclass = root_ex.get("gearClass")
    if skin:
        check_rig(doc, G, parent, errs, info)
        if kind in ("character", "npc", "hero_rider") and abs(lo[1]) > 0.003: errs.append("feet not on Y=0 (minY %.4f)" % lo[1])
    elif gclass:
        check_gear(doc, G, parent, errs, info, gclass)
        if gclass in ("skateboard", "cyber_board", "motorcycle", "ebike") and not root_ex.get("hover") and abs(lo[1]) > 0.0015:
            errs.append("ground contact minY %.4f != 0" % lo[1])
        if gclass == "inline_skates" and abs(lo[1] + 0.111) > 0.0015: errs.append("skate wheels not at -soleLift")
    cat = budget_class(path, kind, gclass)
    if tris > BUDGET.get(cat, 1e9): warns.append("over %s budget %d" % (cat, BUDGET[cat]))
    return dict(path=os.path.relpath(path, MODELS), size=size, tris=tris, errs=errs, warns=warns, info=info,
                bbox=[lo.round(4).tolist(), hi.round(4).tolist()], mats=sorted(mats), kind=kind, gearClass=gclass,
                category=cat, extras=ex, rootExtras=root_ex)


def budget_class(path, kind, g):
    b = os.path.basename(path)
    if kind in ("hero_rider", "character", "npc"): return kind
    if kind.startswith("outfit"): return "outfit"
    if g in ("skateboard", "cyber_board"): return "board"
    if g == "inline_skates": return "blade" if ("left" in b or "right" in b) else "blade_pair"
    if g in ("motorcycle", "ebike"): return "vehicle"
    return g or "gear"


def main():
    res = [validate(f) for f in files()]
    print("%-44s %-12s %7s %9s  %s" % ("file", "class", "tris", "bytes", "status"))
    for r in res:
        st = "PASS" if not r["errs"] else "FAIL: " + "; ".join(r["errs"][:3])
        if r["warns"]: st += "  (warn: %s)" % "; ".join(r["warns"])
        print("%-44s %-12s %7d %9d  %s" % (r["path"], r["category"], r["tris"], r["size"], st))
    ok = all(not r["errs"] for r in res)
    tr = [r["tris"] for r in res]
    print("\n%d models | %.2f MB total | tris %d..%d | %s" % (len(res), sum(r["size"] for r in res) / 1e6, min(tr), max(tr),
                                                          "ALL PASS" if ok else "FAILURES"))
    write_manifest(res, ok)
    return 0 if ok else 1


def write_manifest(res, ok):
    assets = []
    for r in res:
        e = {"id": os.path.splitext(os.path.basename(r["path"]))[0], "pod": POD, "owner": "3D Character & Gear Modeler",
             "type": "character" if r["kind"] in ("character", "hero_rider", "npc") else "outfit" if r["kind"].startswith("outfit") else "gear",
             "category": r["category"], "title": r["extras"].get("title", r["path"]), "path": r["path"],
             "tri_count": r["tris"], "bytes": r["size"], "bbox_min_m": r["bbox"][0], "bbox_max_m": r["bbox"][1],
             "bbox_size_m": [round(b - a, 4) for a, b in zip(*r["bbox"])], "materials": r["mats"],
             "material_count": len(r["mats"]), "budget": {"class": r["category"], "max": BUDGET.get(r["category"]),
                                                          "within": not r["warns"]}, "valid": not r["errs"]}
        if r["info"].get("bones"):
            e["rig"] = {"spec": "rigging-motion/skeleton-spec.json", "skinned": True, "bones": r["info"]["bones"],
                        "sockets": r["info"]["sockets"], "secondaryChainJoints": r["info"]["chains"],
                        "joints": r["info"]["joints"], "pose": "A-pose, -Z forward, Y-up, metres",
                        "pivot": "origin (0,0,0) bottom-centre, soles on Y=0"}
            e["proportions"] = r["extras"].get("proportions")
        if r["gearClass"]:
            e["gear"] = {k: v for k, v in r["rootExtras"].items() if k != "gearBone"}
            e["gear"]["gearBones"] = r["info"].get("gearBones")
        if r["kind"] == "outfit_rigid":
            e["attach"] = r["extras"].get("attach")
        if e["id"] == "rider":
            e["aliases"] = ["Assets/rider.glb", "code/Assets/rider.glb"]
        if e["id"] == "npc_pedestrian":
            e["aliases"] = ["npc_civilian"]
        assets.append(e)
    own = {"schema": "cyberskate.models.character-gear/1", "root": "models/", "generator": "models/scripts/",
           "allValid": ok, "count": len(assets), "assets": assets}
    with open(os.path.join(MODELS, "character_gear_manifest.json"), "w") as f:
        json.dump(own, f, indent=1, ensure_ascii=False)
    mpath = os.path.join(MODELS, "model_manifest.json")
    m = json.load(open(mpath)) if os.path.exists(mpath) else {"schema": "cyberskate.models.manifest/1", "root": "models/", "assets": []}
    m["assets"] = [a for a in m.get("assets", []) if a.get("pod") != POD] + assets
    m.setdefault("pods", {})[POD] = {"owner": "3D Character & Gear Modeler", "manifest": "character_gear_manifest.json",
                                     "generator": "scripts/build_characters.py + scripts/build_gear.py",
                                     "validator": "scripts/validate_models.py", "spec": "../docs/CHARACTER_GEAR_MODELS_SPEC.md",
                                     "assets": len(assets), "glbFiles": len(assets), "allValid": ok,
                                     "budgetViolations": [a["id"] for a in assets if not a["budget"]["within"]]}
    tmp = mpath + ".tmp"
    with open(tmp, "w") as f:
        json.dump(m, f, indent=1, ensure_ascii=False)
    os.replace(tmp, mpath)
    print("manifest: models/character_gear_manifest.json + merged %d entries into models/model_manifest.json" % len(assets))


if __name__ == "__main__":
    sys.exit(main())
