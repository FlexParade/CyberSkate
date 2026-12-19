#!/usr/bin/env python3
"""validate_studio_manifests.py - CyberSkate cross-pod QA validator (Overflow #4).

Author: Audio Director (Assets Pod), routed by Executive Producer.
Spec  : docs/VISION_AND_SPECS.md v1.3.1 (16-bone / 14-socket lock) + v1.4 (JSRF/BRC north star, section 2D LODs),
        docs/CHARACTER_ROSTER_SPECS.md (12 riders incl. Zeno, 6 gear classes).

Validates, without modifying anything:
  Pod 2  assets/asset_manifest.json, assets/audio/audio-manifest.json (+ graffiti / signage manifests if present)
  Pod 3  models/model_manifest.json, models/environment/manifest.json, models/props/manifest.json
         (+ any other models/*/manifest.json): JSON, broken paths, GLB headers/chunks, LOD0/LOD1 metadata,
         12-character + 6-gear-class coverage
  Pod 4  rigging-motion/rig_manifest.json, rigging-motion/skeleton-spec.json, rigs/*.json + rigs/*.glb:
         JSON, broken paths, 16-bone core + 14 mandatory sockets (v1.3.1), 12-character + 6-gear coverage

Statuses: PASS, WARN (works but drifts from spec / not indexed yet), FAIL (broken), MISSING (file not on disk).
Exit code: 1 if any FAIL (default) or any FAIL/MISSING/WARN (--strict); else 0.

Usage:
  python3 code/tools/validate_studio_manifests.py            # human summary
  python3 code/tools/validate_studio_manifests.py --verbose  # + every check
  python3 code/tools/validate_studio_manifests.py --json     # machine-readable report
  python3 code/tools/validate_studio_manifests.py --strict   # WARN / MISSING also fail
"""
import argparse
import json
import os
import struct
import sys
from collections import OrderedDict

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))

ROSTER = ["chrom", "jinx", "razor", "vex", "witch", "kira", "volt", "blaze", "talia", "inferno", "luna", "zeno"]
GEAR_CLASSES = ["inline_skates", "skateboard", "cyber_board", "motorcycle", "grind_shoes", "broomstaff"]
GEAR_SYNONYMS = {"ebike": "motorcycle", "e_bike": "motorcycle", "motorcycle_ebike": "motorcycle", "heelys": "grind_shoes",
                 "cyberboard": "cyber_board", "inline": "inline_skates", "blades": "inline_skates", "broom": "broomstaff",
                 "broomstaff": "broomstaff"}
CORE_BONES = ["root", "hips", "chest", "head", "armL", "forearmL", "handL", "armR", "forearmR", "handR",
              "thighL", "shinL", "shoeL", "thighR", "shinR", "shoeR"]
CORE_PARENTS = {"root": None, "hips": "root", "chest": "hips", "head": "chest", "armL": "chest", "forearmL": "armL",
                "handL": "forearmL", "armR": "chest", "forearmR": "armR", "handR": "forearmR", "thighL": "hips",
                "shinL": "thighL", "shoeL": "shinL", "thighR": "hips", "shinR": "thighR", "shoeR": "shinR"}
MANDATORY_SOCKETS = ["socket_board", "socket_blade_L", "socket_blade_R", "socket_spraycan_R", "socket_hat", "socket_jacket",
                     "socket_accessory_back", "socket_vehicle", "socket_broomstaff", "socket_grind_L", "socket_grind_R",
                     "socket_vfx_hand_L", "socket_vfx_hand_R", "socket_vfx_aura"]
# Pod 4 names that functionally cover a spec socket (reported as WARN, FAIL under --strict).
SOCKET_ALIASES = {"socket_vehicle": ["socket_seat"], "socket_broomstaff": ["socket_broom_carry", "socket_broom_back"],
                  "socket_grind_L": ["socket_blade_L"], "socket_grind_R": ["socket_blade_R"]}
REQUIRED_AUDIO = {  # brief SFX + music + ambient per district
    "jump": "SFX jump", "land": "SFX land", "grind_loop": "SFX grind", "wallride_loop": "SFX wall-ride", "bail": "SFX bail",
    "boost": "SFX boost", "graffiti_spray": "SFX graffiti spray", "police_siren_loop": "SFX police siren",
    "theme_menu": "music menu", "theme_downtown": "music Downtown", "theme_harbor": "music Harbor",
    "theme_industrial": "music Industrial", "theme_rooftops": "music Rooftops", "theme_chase": "music chase",
    "ambient_downtown_loop": "ambient Downtown", "ambient_harbor_loop": "ambient Harbor",
    "ambient_industrial_loop": "ambient Industrial", "ambient_rooftops_loop": "ambient Rooftops"}
FILE_EXT = (".glb", ".gltf", ".wav", ".ogg", ".mp3", ".png", ".jpg", ".jpeg", ".webp", ".ktx2", ".svg", ".json",
            ".js", ".mjs", ".ts", ".h", ".md", ".py", ".ttf", ".otf", ".woff", ".woff2", ".bin")
SKIP_KEYS = {"$schema", "schema", "generator", "generatedBy", "source", "sources", "spec", "eventSource", "fragmentOf", "note"}


class Report:
    def __init__(self):
        self.sections = OrderedDict()

    def add(self, section, status, check, detail=""):
        self.sections.setdefault(section, []).append({"status": status, "check": check, "detail": detail})

    def counts(self, section=None):
        c = {"PASS": 0, "WARN": 0, "FAIL": 0, "MISSING": 0}
        for s, items in self.sections.items():
            if section and s != section: continue
            for it in items: c[it["status"]] += 1
        return c


# ------------------------------------------------------------------------------------------------ helpers
def load_json(rep, sec, root, rel, required=True):
    path = os.path.join(root, rel)
    if not os.path.exists(path):
        rep.add(sec, "MISSING" if required else "WARN", f"{rel} exists", "not on disk yet")
        return None
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        rep.add(sec, "PASS", f"{rel} valid JSON", f"{os.path.getsize(path)} bytes")
        return data
    except Exception as e:  # noqa: BLE001
        rep.add(sec, "FAIL", f"{rel} valid JSON", str(e)[:200])
        return None


def iter_paths(obj, key=None):
    """Yield (jsonKey, string) for every string that looks like a relative file path."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k in SKIP_KEYS: continue
            yield from iter_paths(v, k)
    elif isinstance(obj, list):
        for v in obj:
            yield from iter_paths(v, key)
    elif isinstance(obj, str):
        s = obj.split("#")[0].strip()
        if (s.lower().endswith(FILE_EXT) and "/" in s or s.lower().endswith((".glb", ".wav", ".ogg", ".png"))) \
                and not any(ch in s for ch in "<>*{} ") and not s.startswith(("http:", "https:", "data:", "cyberskate.")):
            yield key, s


def resolve(root, s, bases):
    if os.path.isabs(s):
        return s if os.path.exists(s) else None
    for b in bases:
        p = os.path.normpath(os.path.join(b, s))
        if os.path.exists(p): return p
    # engine-style "Assets/<sub>/..." (C++ ResourceManager root) -> models/<sub> or assets/<sub>
    if s.startswith("Assets/"):
        for b in ("models", "assets"):
            p = os.path.join(root, b, s[len("Assets/"):])
            if os.path.exists(p): return p
    # Pod 4 logical gear names ("gear_<class>.glb") -> Pod 3 delivered models/gear/**/<class>.glb or <class>_<variant>.glb
    if s.startswith("gear_") and s.endswith(".glb") and "/" not in s:
        stem = s[len("gear_"):-len(".glb")]
        for dp, _, fns in os.walk(os.path.join(root, "models", "gear")):
            for f in sorted(fns):
                if f.endswith(".glb") and (f[:-4] == stem or f.startswith(stem + "_")) and not f.endswith("_lod1.glb"):
                    return os.path.join(dp, f)
    # case-insensitive fallback
    for b in bases:
        p = os.path.normpath(os.path.join(b, s))
        d, f = os.path.split(p)
        if os.path.isdir(d) and f.lower() in (x.lower() for x in os.listdir(d)): return os.path.join(d, f)
    return None


def check_paths(rep, sec, root, rel, data, extra_bases=(), soft_keys=()):
    mdir = os.path.dirname(os.path.join(root, rel))
    bases = [mdir, *[os.path.join(root, b) for b in extra_bases], root]
    found, broken, soft, seen = [], [], [], set()
    for k, s in iter_paths(data):
        if s in seen: continue
        seen.add(s)
        p = resolve(root, s, bases)
        if p: found.append(p)
        elif k in soft_keys: soft.append(f"{k}={s}")
        else: broken.append(f"{k}={s}")
    if broken:
        rep.add(sec, "FAIL", f"{rel} file paths resolve", f"{len(broken)} broken / {len(seen)}: " + ", ".join(broken[:8]) + (" ..." if len(broken) > 8 else ""))
    else:
        rep.add(sec, "PASS", f"{rel} file paths resolve", f"{len(found)} referenced files on disk")
    if soft:
        rep.add(sec, "WARN", f"{rel} engine/runtime paths", f"{len(soft)} not on disk (engine-side, pending): " + ", ".join(soft[:5]))
    return found


def glb_check(path):
    """Return (ok, error, info). Validates magic, version 2, total length, JSON chunk, BIN chunk, buffer views."""
    try:
        with open(path, "rb") as f:
            d = f.read()
    except OSError as e:
        return False, str(e), {}
    if len(d) < 20: return False, "file too short", {}
    magic, ver, length = struct.unpack_from("<4sII", d, 0)
    if magic != b"glTF": return False, "bad magic", {}
    if ver != 2: return False, f"version {ver}", {}
    if length != len(d): return False, f"header length {length} != file {len(d)}", {}
    jl, jt = struct.unpack_from("<I4s", d, 12)
    if jt != b"JSON" or 20 + jl > len(d): return False, "chunk0 not JSON", {}
    try:
        gl = json.loads(d[20:20 + jl].decode("utf-8"))
    except Exception as e:  # noqa: BLE001
        return False, f"JSON chunk parse: {e}", {}
    if gl.get("asset", {}).get("version") != "2.0": return False, "asset.version != 2.0", {}
    binlen = 0
    off = 20 + jl
    if off < len(d):
        bl, bt = struct.unpack_from("<I4s", d, off)
        if bt != b"BIN\x00": return False, "chunk1 not BIN", {}
        binlen = bl
    bufs = gl.get("buffers", [])
    if bufs and "uri" not in bufs[0] and bufs[0].get("byteLength", 0) > binlen:
        return False, "buffer[0].byteLength > BIN chunk", {}
    for v in gl.get("bufferViews", []):
        if v.get("buffer", 0) == 0 and bufs and "uri" not in bufs[0] and v.get("byteOffset", 0) + v["byteLength"] > binlen:
            return False, "bufferView out of BIN range", {}
    tris = 0
    for m in gl.get("meshes", []):
        for p in m.get("primitives", []):
            if "indices" in p:
                tris += gl["accessors"][p["indices"]]["count"] // 3
            elif "POSITION" in p.get("attributes", {}):
                tris += gl["accessors"][p["attributes"]["POSITION"]]["count"] // 3
    nodes = [n.get("name", "") for n in gl.get("nodes", [])]
    return True, "", {"tris": tris, "meshes": len(gl.get("meshes", [])), "skins": len(gl.get("skins", [])), "nodes": nodes,
                      "materials": len(gl.get("materials", []))}


def check_glbs(rep, sec, label, paths):
    glbs = sorted({p for p in paths if p.lower().endswith(".glb")})
    bad = []
    for p in glbs:
        ok, err, _ = glb_check(p)
        if not ok: bad.append(f"{os.path.basename(p)}: {err}")
    if not glbs:
        rep.add(sec, "WARN", f"{label} GLB headers", "no GLBs referenced")
    elif bad:
        rep.add(sec, "FAIL", f"{label} GLB headers (glTF/v2/chunks/JSON)", f"{len(bad)}/{len(glbs)} invalid: " + "; ".join(bad[:6]))
    else:
        rep.add(sec, "PASS", f"{label} GLB headers (glTF/v2/chunks/JSON)", f"{len(glbs)} GLBs valid")
    return glbs


def norm_gear(s):
    s = s.lower().replace("-", "_")
    for g in GEAR_CLASSES:
        if g in s or g.replace("_", "") in s.replace("_", ""): return g
    for k, g in GEAR_SYNONYMS.items():
        if k in s: return g
    return None


def asset_list(m):
    if isinstance(m, dict):
        a = m.get("assets")
        if isinstance(a, list): return a
        if isinstance(a, dict): return [dict(v, id=k) if isinstance(v, dict) else {"id": k} for k, v in a.items()]
    return []


# ------------------------------------------------------------------------------------------------ Pod 2
def validate_assets(rep, root):
    sec = "Pod 2 - Assets"
    am = load_json(rep, sec, root, "assets/asset_manifest.json")
    if am is not None:
        found = check_paths(rep, sec, root, "assets/asset_manifest.json", am, ("assets",))
        s = json.dumps(am)
        if "audio-manifest.json" in s or "audio" in (am.keys() if isinstance(am, dict) else []):
            rep.add(sec, "PASS", "asset_manifest links audio/audio-manifest.json")
        else:
            rep.add(sec, "FAIL", "asset_manifest links audio/audio-manifest.json", "no audio reference")
        am_link = am.get("audioManifest") if isinstance(am, dict) else None
        rep.add(sec, "PASS" if am_link == "audio/audio-manifest.json" else "WARN", "asset_manifest top-level audioManifest == audio/audio-manifest.json", str(am_link))
        mm_link = am.get("materialsManifest") if isinstance(am, dict) else None
        if mm_link and os.path.exists(os.path.join(root, "assets", mm_link)):
            rep.add(sec, "PASS", "asset_manifest top-level materialsManifest resolves", mm_link)
            md = load_json(rep, sec, root, "assets/" + mm_link)
            if md is not None:
                check_paths(rep, sec, root, "assets/" + mm_link, md, ("assets",))
                nsurf = len(md.get("surfaces", [])) if isinstance(md, dict) else 0
                ok_ink = isinstance(md, dict) and md.get("inkOutline", {}).get("color", "").upper() == "#07090F" and md.get("toonRamps")
                rep.add(sec, "PASS" if (ok_ink and nsurf) else "FAIL", "materials.json cel/ink spec (toonRamps + inkOutline #07090F + surfaces)", f"{nsurf} surfaces, {len(md.get('toonRamps', {}))} ramps")
        else:
            rep.add(sec, "FAIL", "asset_manifest top-level materialsManifest resolves", str(mm_link))
    else:
        rep.add(sec, "MISSING", "asset_manifest links audio/audio-manifest.json", "canonical asset_manifest.json pending (Art & UI Director)")
    au = load_json(rep, sec, root, "assets/audio/audio-manifest.json")
    if au is not None:
        check_paths(rep, sec, root, "assets/audio/audio-manifest.json", au, ("assets/audio", "assets"))
        ids = {a.get("id"): a for a in asset_list(au)}
        miss = [f"{k} ({v})" for k, v in REQUIRED_AUDIO.items() if k not in ids]
        empty, badwav = [], []
        for a in ids.values():
            for key in ("path", "oggPath"):
                if key not in a: continue
                p = resolve(root, a[key], [os.path.join(root, "assets/audio"), os.path.join(root, "assets"), root])
                if not p: continue
                if os.path.getsize(p) == 0: empty.append(a[key])
                elif p.endswith(".wav"):
                    with open(p, "rb") as f: h = f.read(12)
                    if h[:4] != b"RIFF" or h[8:12] != b"WAVE": badwav.append(a[key])
                elif p.endswith(".ogg"):
                    with open(p, "rb") as f: h = f.read(4)
                    if h != b"OggS": badwav.append(a[key])
        rep.add(sec, "FAIL" if miss else "PASS", "audio coverage (8 core SFX + 6 music + 4 district ambients)",
                ("missing: " + ", ".join(miss)) if miss else f"{len(REQUIRED_AUDIO)}/{len(REQUIRED_AUDIO)} required cues; {len(ids)} total cues")
        rep.add(sec, "FAIL" if (empty or badwav) else "PASS", "audio files non-empty with valid RIFF/WAVE / OggS headers",
                ("empty: %s bad header: %s" % (empty[:5], badwav[:5])) if (empty or badwav) else f"{sum(('path' in a) + ('oggPath' in a) for a in ids.values())} files")
        st = au.get("characterStingers", {})
        rep.add(sec, "PASS" if "zeno" in st else "WARN", "audio Zeno character stinger", ", ".join(sorted(st)) or "none")
    clutter = []
    adir = os.path.join(root, "assets/audio")
    for dp, dn, fn in os.walk(adir):
        for d in dn:
            if d in ("__pycache__", "_qa"): clutter.append(os.path.relpath(os.path.join(dp, d), root))
        for f in fn:
            if f.endswith((".pyc", ".png")): clutter.append(os.path.relpath(os.path.join(dp, f), root))
    rep.add(sec, "WARN" if clutter else "PASS", "assets/audio ship hygiene (no __pycache__/_qa/*.png/*.pyc)", ", ".join(clutter[:6]) or "clean")
    for rel in ("assets/graffiti/graffiti-manifest.json", "assets/signage/signage-manifest.json"):
        d = load_json(rep, sec, root, rel, required=False)
        if d is not None: check_paths(rep, sec, root, rel, d, ("assets",))


# ------------------------------------------------------------------------------------------------ Pod 3
LOD_EXEMPT_TYPES = ("character", "gear", "outfit")  # skinned riders / gear / outfits: single hero mesh, LOD tier lives in pod3-npcs


def validate_lods(rep, sec, rel, assets, root, base):
    """LOD0+LOD1 on disk for every asset that spec section 2D requires it for (env / props / npc crowd / rival NPC heroes).
    Riders, gear and outfits (type character/gear/outfit) are single-LOD by spec and counted as exempt (never as OK).
    A hero rival NPC with only LOD0 passes only if a LOD0+LOD1 entry in the same manifest declares pairs_with=<its id>."""
    def has01(a):
        lv = a.get("lod_levels") or []
        return any(isinstance(l, dict) and l.get("level") == 0 for l in lv) and any(isinstance(l, dict) and l.get("level") == 1 for l in lv)
    paired = {a.get("pairs_with"): a.get("id") for a in assets if a.get("pairs_with") and has01(a)}
    no_lod, bad_lod, ok, exempt, via_pair = [], [], 0, 0, 0
    for a in assets:
        lv = a.get("lod_levels")
        if not lv:
            if a.get("type") in LOD_EXEMPT_TYPES: exempt += 1
            else: no_lod.append(a.get("id", "?"))
            continue
        levels = {l.get("level"): l for l in lv if isinstance(l, dict)}
        if 0 not in levels or 1 not in levels:
            if a.get("id") in paired:   # hero-detail mesh; its LOD1 lives in the paired instancing/LOD-tier entry
                partner = next(x for x in assets if x.get("id") == paired[a["id"]])
                miss = [l.get("path") for l in partner["lod_levels"] if l.get("path") and not resolve(root, l["path"], [base, os.path.join(root, "models"), root])]
                if miss: bad_lod.append(f"{a.get('id')}: paired LOD entry {partner.get('id')} missing {miss}")
                else: via_pair += 1
                continue
            bad_lod.append(f"{a.get('id')}: levels {sorted(levels)}"); continue
        miss = [l.get("path") for l in lv if l.get("path") and not resolve(root, l["path"], [base, os.path.join(root, "models"), root])]
        if miss: bad_lod.append(f"{a.get('id')}: missing {miss}"); continue
        ok += 1
    extra = f"; {via_pair} hero NPC meshes get LOD1 via pairs_with crowd entry" if via_pair else ""
    extra += f"; {exempt} rider/gear/outfit entries single-LOD by spec" if exempt else ""
    if bad_lod:
        rep.add(sec, "FAIL", f"{rel} LOD0/LOD1 metadata", f"{len(bad_lod)} bad: " + "; ".join(bad_lod[:5]))
    elif no_lod:
        rep.add(sec, "WARN", f"{rel} LOD0/LOD1 metadata", f"{ok} ok, {len(no_lod)} without lod_levels: " + ", ".join(no_lod[:6]))
    else:
        rep.add(sec, "PASS", f"{rel} LOD0/LOD1 metadata", f"{ok} assets with LOD0+LOD1 on disk{extra}")


def validate_models(rep, root):
    sec = "Pod 3 - 3D Models"
    rels = ["models/model_manifest.json", "models/environment/manifest.json", "models/props/manifest.json"]
    mdir = os.path.join(root, "models")
    if os.path.isdir(mdir):
        for d in sorted(os.listdir(mdir)):
            r = f"models/{d}/manifest.json"
            if os.path.isfile(os.path.join(root, r)) and r not in rels: rels.append(r)
    all_ids, gear_hits, char_hits, mm = set(), set(), set(), None
    for rel in rels:
        data = load_json(rep, sec, root, rel)
        if data is None: continue
        if rel == "models/model_manifest.json": mm = data
        base = os.path.join(root, "models") if rel == "models/model_manifest.json" or (isinstance(data, dict) and data.get("root") == "models/") else os.path.dirname(os.path.join(root, rel))
        found = check_paths(rep, sec, root, rel, data, ("models",))
        check_glbs(rep, sec, rel, found)
        assets = asset_list(data)
        if assets:
            validate_lods(rep, sec, rel, assets, root, base)
            # pivot / bbox sanity where declared
            badpiv = []
            for a in assets:
                bb = a.get("bbox")
                if isinstance(bb, dict) and "min" in bb and abs(float(bb["min"][1])) > 1e-3: badpiv.append(a.get("id"))
            if any(isinstance(a.get("bbox"), dict) for a in assets):
                rep.add(sec, "FAIL" if badpiv else "PASS", f"{rel} bottom-centre pivots (bbox min Y = 0)", ", ".join(badpiv[:6]) or "all declared bboxes minY=0")
        for a in assets:
            aid = str(a.get("id", "")).lower(); all_ids.add(aid)
            blob = (aid + " " + str(a.get("type", "")) + " " + str(a.get("category", ""))).lower()
            if a.get("type") in ("character", "rider") or aid in ROSTER:
                for c in ROSTER:
                    if aid == c or aid.startswith(c + "_") or aid.endswith("_" + c): char_hits.add(c)
            if "gear" in blob or a.get("type") == "gear":
                gc = a.get("gear", {}).get("gearClass") if isinstance(a.get("gear"), dict) else None
                g = norm_gear(gc) if gc else norm_gear(aid)   # authoritative: gear.gearClass declared by the modeler
                if g: gear_hits.add(g)
    if mm is not None:
        dedup = mm.get("deduplicated_to_environment", {})
        if dedup:
            rep.add(sec, "PASS", "model_manifest dedup alias table", ", ".join(f"{k}->{v.get('replacedBy')}" for k, v in dedup.items()))
        pods = mm.get("pods", {})
        rep.add(sec, "PASS", "model_manifest pods indexed", ", ".join(f"{k}({v.get('assets', '?')})" for k, v in pods.items()))
    # roster coverage
    on_disk = [c for c in ROSTER if os.path.exists(os.path.join(root, "models/characters", f"{c}.glb"))]
    missing = [c for c in ROSTER if c not in char_hits]
    if not missing:
        rep.add(sec, "PASS", "12-character coverage in model manifests (incl. Zeno)", "12/12")
    else:
        disk_only = [c for c in missing if c in on_disk]
        if disk_only and len(disk_only) == len(missing):
            bad = [c for c in disk_only if not glb_check(os.path.join(root, "models/characters", f"{c}.glb"))[0]]
            rep.add(sec, "FAIL" if bad else "WARN", "12-character coverage in model manifests (incl. Zeno)",
                    f"{len(char_hits)}/12 indexed; {len(on_disk)}/12 GLBs on disk in models/characters/ (valid headers{', bad: ' + ','.join(bad) if bad else ''}) but NOT in model_manifest.json: " + ", ".join(disk_only))
        else:
            rep.add(sec, "MISSING", "12-character coverage in model manifests (incl. Zeno)",
                    f"{len(char_hits)}/12 indexed, {len(on_disk)}/12 on disk; missing: " + ", ".join(missing))
    # gear coverage: classes declared in the manifest (gear.gearClass) vs GLB filenames on disk in models/gear/
    gdir = os.path.join(root, "models/gear")
    disk_gear = set()
    if os.path.isdir(gdir):
        for dp, _, fns in os.walk(gdir):
            for f in fns:
                if f.endswith(".glb"):
                    g = norm_gear(f)
                    if g: disk_gear.add(g)
    gm = [g for g in GEAR_CLASSES if g not in gear_hits]
    gm_disk = [g for g in gm if g in disk_gear]
    if not gm:
        rep.add(sec, "PASS", "6 gear-class models (manifest or models/gear/)", "6/6 classes indexed in model_manifest.json (gear.gearClass)")
    elif len(gm_disk) == len(gm):
        rep.add(sec, "WARN", "6 gear-class models (manifest or models/gear/)", f"{6 - len(gm)}/6 indexed; on disk but not indexed: " + ", ".join(gm))
    else:
        rep.add(sec, "MISSING", "6 gear-class models (manifest or models/gear/)", f"{6 - len(gm)}/6 indexed; missing: " + ", ".join(g for g in gm if g not in disk_gear))
    # every GLB on disk in the rider/gear/NPC/outfit dirs must be indexed in a models manifest (real coverage, no suppression)
    if mm is not None:
        indexed = set()
        for rel in rels:
            d = load_json_quiet(root, rel)
            if d is not None:
                bb = os.path.join(root, "models") if rel == "models/model_manifest.json" or (isinstance(d, dict) and d.get("root") == "models/") else os.path.dirname(os.path.join(root, rel))
                for _, sp in iter_paths(d):
                    pth = resolve(root, sp, [bb, os.path.join(root, "models"), root])
                    if pth: indexed.add(os.path.normpath(pth))
        cm = load_json_quiet(root, "models/character_gear_manifest.json")
        if cm is not None:
            for _, sp in iter_paths(cm):
                pth = resolve(root, sp, [os.path.join(root, "models"), root])
                if pth: indexed.add(os.path.normpath(pth))
        counts, unindexed = OrderedDict(), []
        for sub in ("characters", "gear", "npcs", "outfits"):
            n = 0
            for dp, dn, fns in os.walk(os.path.join(root, "models", sub)):
                dn[:] = [x for x in dn if x not in ("qa", "previews", "__pycache__", "generator", "three", "textures")]
                for f in fns:
                    if f.endswith(".glb"):
                        n += 1
                        if os.path.normpath(os.path.join(dp, f)) not in indexed: unindexed.append(os.path.relpath(os.path.join(dp, f), os.path.join(root, "models")))
            counts[sub] = n
        summ = ", ".join(f"{k}={v}" for k, v in counts.items())
        rep.add(sec, "WARN" if unindexed else "PASS", "models/{characters,gear,npcs,outfits} GLBs all indexed in manifests",
                (f"{len(unindexed)} not indexed: " + ", ".join(unindexed[:8]) + f" ({summ})") if unindexed else f"{sum(counts.values())} GLBs indexed ({summ})")


def load_json_quiet(root, rel):
    try:
        with open(os.path.join(root, rel), encoding="utf-8") as f: return json.load(f)
    except Exception:  # noqa: BLE001
        return None


def bone_names(seq):
    out = []
    for b in seq or []:
        if isinstance(b, str): out.append(b)
        elif isinstance(b, dict) and "name" in b: out.append(b["name"])
    return out


def validate_rig(rep, root):
    sec = "Pod 4 - Rigging & Motion"
    rm = load_json(rep, sec, root, "rigging-motion/rig_manifest.json")
    spec = load_json(rep, sec, root, "rigging-motion/skeleton-spec.json", required=False)
    sockets_all, rig_chars, rig_gears = set(), set(), set()
    if rm is not None:
        found = check_paths(rep, sec, root, "rigging-motion/rig_manifest.json", rm, ("rigging-motion",), soft_keys=("docs",))
        check_glbs(rep, sec, "rig_manifest", found)
        rg = rm.get("rigging", rm)
        core = rg.get("coreBones") or [b for b in (rg.get("bones") or []) if isinstance(b, dict) and b.get("tier") == "core"]
        names = bone_names(core)
        parents = {b["name"]: b.get("parent") for b in core if isinstance(b, dict)}
        hier_bad = [n for n in CORE_BONES if n in parents and parents[n] != CORE_PARENTS[n]]
        if names == CORE_BONES and not hier_bad:
            rep.add(sec, "PASS", "v1.3.1 canonical 16-bone core (names, order, hierarchy)", "16/16 root->hips->chest->head, arms, legs")
        else:
            miss = [n for n in CORE_BONES if n not in names]; extra = [n for n in names if n not in CORE_BONES]
            rep.add(sec, "FAIL", "v1.3.1 canonical 16-bone core (names, order, hierarchy)",
                    f"{len(names)} core bones; missing {miss} extra {extra} hierarchy {hier_bad}")
        sockets_all |= set(bone_names(rg.get("sockets")))
        for c in rg.get("characters", []):
            if isinstance(c, dict): rig_chars.add(str(c.get("id", "")).lower())
        for g in rg.get("gearRigs", []):
            gg = norm_gear(str(g.get("id", ""))) if isinstance(g, dict) else None
            if gg: rig_gears.add(gg)
        for g in rg.get("gearClasses", []):
            gg = norm_gear(g)
            if gg: rig_gears.add(gg)
        clips = rm.get("clips", {}); blend = rm.get("blendMatrix", {})
        nclips = len(clips.get("items", [])) if isinstance(clips, dict) else len(clips or [])
        ntr = len(blend.get("transitions", [])) if isinstance(blend, dict) else len(blend or [])
        rep.add(sec, "PASS" if nclips else "MISSING", "rig_manifest clip set", f"{nclips} clips" + ("" if nclips else f" (status: {clips.get('status', 'pending') if isinstance(clips, dict) else 'pending'})"))
        rep.add(sec, "PASS" if ntr else "MISSING", "rig_manifest blend transition matrix", f"{ntr} transitions" + ("" if ntr else " (pending)"))
    if spec is not None:
        check_paths(rep, sec, root, "rigging-motion/skeleton-spec.json", spec, ("rigging-motion", "models"),
                    soft_keys=("glb",))
        cbc = spec.get("coreBoneCount")
        core = [b for b in spec.get("bones", []) if isinstance(b, dict) and b.get("tier") == "core"]
        rep.add(sec, "PASS" if cbc == 16 and bone_names(core) == CORE_BONES else "FAIL", "skeleton-spec coreBoneCount == 16 & names",
                f"coreBoneCount={cbc}, core tier={len(core)}")
        sockets_all |= set(bone_names(spec.get("sockets")))
        for c in spec.get("characters", []):
            if isinstance(c, dict): rig_chars.add(str(c.get("id", "")).lower())
        for g in spec.get("gearClasses", []):
            gg = norm_gear(g)
            if gg: rig_gears.add(gg)
    # 14 mandatory sockets
    if sockets_all:
        exact = [s for s in MANDATORY_SOCKETS if s in sockets_all]
        aliased = {s: [a for a in SOCKET_ALIASES.get(s, []) if a in sockets_all] for s in MANDATORY_SOCKETS if s not in sockets_all}
        unmet = [s for s, a in aliased.items() if not a]
        alias_ok = {s: a for s, a in aliased.items() if a}
        if len(exact) == 14:
            rep.add(sec, "PASS", "v1.3.1 14 mandatory sockets", f"14/14 exact ({len(sockets_all)} sockets total)")
        elif not unmet:
            rep.add(sec, "WARN", "v1.3.1 14 mandatory sockets",
                    f"{len(exact)}/14 exact; covered only by Pod 4 aliases: " + ", ".join(f"{s}~{'/'.join(a)}" for s, a in alias_ok.items()) + " (rename/alias in skeleton-spec to lock)")
        else:
            rep.add(sec, "FAIL", "v1.3.1 14 mandatory sockets", f"{len(exact)}/14 exact; missing: {unmet}; aliased: {list(alias_ok)}")
    else:
        rep.add(sec, "MISSING", "v1.3.1 14 mandatory sockets", "no sockets declared")
    # per-character rigs
    rigs_dir = os.path.join(root, "rigging-motion/rigs")
    per_bad, per_ok = [], 0
    for c in ROSTER:
        jp, gp = os.path.join(rigs_dir, f"{c}_rig.json"), os.path.join(rigs_dir, f"{c}_rig.glb")
        if not os.path.exists(jp) and not os.path.exists(gp):
            continue
        errs = []
        if os.path.exists(jp):
            try:
                with open(jp) as f: rj = json.load(f)
                bn = bone_names(rj.get("bones"))
                if bn[:16] != CORE_BONES and not all(b in bn for b in CORE_BONES): errs.append("core bones")
                sk = set(bone_names(rj.get("sockets")))
                need = [s for s in MANDATORY_SOCKETS if s not in sk and not any(a in sk for a in SOCKET_ALIASES.get(s, []))]
                if need: errs.append(f"sockets {need}")
            except Exception as e:  # noqa: BLE001
                errs.append(f"json {e}")
        if os.path.exists(gp):
            ok, err, info = glb_check(gp)
            if not ok: errs.append(f"glb {err}")
            elif not all(b in info["nodes"] for b in CORE_BONES): errs.append("glb missing core joints")
            elif info["skins"] < 1: errs.append("glb has no skin")
        if errs: per_bad.append(f"{c}: {', '.join(errs)}")
        else: per_ok += 1
    if per_bad:
        rep.add(sec, "FAIL", "per-character rigs (16 core joints, skin, sockets)", f"{per_ok} ok; " + "; ".join(per_bad[:6]))
    else:
        rep.add(sec, "PASS" if per_ok == 12 else "MISSING", "per-character rigs (16 core joints, skin, sockets)", f"{per_ok}/12 rig JSON+GLB pass")
    miss = [c for c in ROSTER if c not in rig_chars]
    rep.add(sec, "PASS" if not miss else "FAIL", "12-character rig coverage (incl. Zeno)", f"{12 - len(miss)}/12" + (f"; missing {miss}" if miss else ""))
    gm = [g for g in GEAR_CLASSES if g not in rig_gears]
    rep.add(sec, "PASS" if not gm else "FAIL", "6 gear classes in rig manifest/spec", f"{6 - len(gm)}/6" + (f"; missing {gm}" if gm else ""))


# ------------------------------------------------------------------------------------------------ main
def main(argv=None):
    ap = argparse.ArgumentParser(description="CyberSkate cross-pod manifest validator")
    ap.add_argument("--root", default=DEFAULT_ROOT, help="CyberSkate project root (default: two levels above this script)")
    ap.add_argument("--json", action="store_true", help="print machine-readable JSON report")
    ap.add_argument("--strict", action="store_true", help="treat WARN and MISSING as failures")
    ap.add_argument("--verbose", "-v", action="store_true", help="list every check in the human summary")
    args = ap.parse_args(argv)
    root = os.path.abspath(args.root)
    rep = Report()
    for fn in (validate_assets, validate_models, validate_rig):
        try:
            fn(rep, root)
        except Exception as e:  # noqa: BLE001 - never crash; report
            rep.add(fn.__name__, "FAIL", "validator crashed in section", repr(e)[:300])
    tot = rep.counts()
    failed = tot["FAIL"] > 0 or (args.strict and (tot["MISSING"] > 0 or tot["WARN"] > 0))
    if args.json:
        print(json.dumps({"root": root, "strict": args.strict, "totals": tot, "result": "FAIL" if failed else "PASS",
                          "sections": rep.sections}, indent=1))
    else:
        print(f"CyberSkate cross-pod manifest validation  (root: {root}{', STRICT' if args.strict else ''})")
        print("=" * 96)
        for sec, items in rep.sections.items():
            c = rep.counts(sec)
            print(f"\n## {sec}   PASS {c['PASS']}  WARN {c['WARN']}  FAIL {c['FAIL']}  MISSING {c['MISSING']}")
            for it in items:
                if args.verbose or it["status"] != "PASS":
                    print(f"  [{it['status']:7s}] {it['check']}" + (f" - {it['detail']}" if it["detail"] else ""))
        print("\n" + "=" * 96)
        print(f"TOTAL  PASS {tot['PASS']}  WARN {tot['WARN']}  FAIL {tot['FAIL']}  MISSING {tot['MISSING']}  ->  {'FAIL' if failed else 'PASS'}"
              + ("" if args.verbose else "   (use --verbose to list PASS checks)"))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
