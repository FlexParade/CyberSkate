#!/usr/bin/env python3
"""build_asset_manifest.py - generates assets/asset_manifest.json and assets/materials.json by indexing what is
really on disk under assets/ (Audio Director, Manifest & QA Convergence pass).

Safe by default: refuses to overwrite an existing manifest/materials file unless --force (so Art & UI Director's work is
never clobbered); with --merge-check it only verifies an existing file.  Reads (never edits) the sub-manifests:
graffiti/graffiti-manifest.json, signage/signage-manifest.json, skyboxes/skybox-spec.json,
textures/shared/deck_graphics/decks.json, audio/audio-manifest.json.
Usage: python3 code/tools/build_asset_manifest.py [--root DIR] [--force]
"""
import argparse, json, os, re, struct, sys
from collections import OrderedDict, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
DISTRICTS = ["downtown", "harbor", "industrial", "rooftops", "nightmarket"]
MAP_SUFFIXES = ["basecolor", "normal", "orm", "roughness", "metallic", "height", "emissive"]


def jload(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def img_size(p):
    ext = p.lower().rsplit(".", 1)[-1]
    try:
        with open(p, "rb") as f:
            h = f.read(32)
            if ext == "png" and h[:8] == b"\x89PNG\r\n\x1a\n":
                return list(struct.unpack(">II", h[16:24]))
            if ext in ("jpg", "jpeg"):
                f.seek(2)
                while True:
                    b = f.read(1)
                    while b and b != b"\xff": b = f.read(1)
                    while b == b"\xff": b = f.read(1)
                    if not b: return None
                    m = b[0]
                    if 0xC0 <= m <= 0xCF and m not in (0xC4, 0xC8, 0xCC):
                        f.read(3); hh, ww = struct.unpack(">HH", f.read(4)); return [ww, hh]
                    ln = struct.unpack(">H", f.read(2))[0]; f.seek(ln - 2, 1)
    except Exception:
        return None
    return None


class Idx:
    def __init__(self, root):
        self.root = root; self.adir = os.path.join(root, "assets")

    def rel(self, p): return os.path.relpath(p, self.adir).replace(os.sep, "/")

    def files(self, sub, exts=None):
        out = []
        for d, ds, fs in os.walk(os.path.join(self.adir, sub)):
            ds[:] = [x for x in ds if x not in ("__pycache__", "_qa", "node_modules")]
            for f in sorted(fs):
                if f.endswith((".pyc",)) or (exts and not f.lower().endswith(exts)): continue
                out.append(os.path.join(d, f))
        return sorted(out)

    def fmeta(self, p):
        e = {"path": self.rel(p), "bytes": os.path.getsize(p)}
        sz = img_size(p)
        if sz: e["width"], e["height"] = sz
        return e


def group_stem(name):
    """ui/graffiti/signage style: 'x@2x.png' / 'x_128.png' / 'x.svg' share an id."""
    base, ext = os.path.splitext(name)
    kind = ext[1:].lower()
    if base.endswith("@2x"): return base[:-3], "png2x"
    m = re.match(r"^(.*)_(\d+)$", base)
    if m and kind == "png": return m.group(1), f"png{m.group(2)}"
    return base, kind


def build_textures(ix):
    sets = []
    for dist in sorted(os.listdir(os.path.join(ix.adir, "textures"))):
        dd = os.path.join(ix.adir, "textures", dist)
        if not os.path.isdir(dd): continue
        for sname in sorted(os.listdir(dd)):
            sd = os.path.join(dd, sname)
            if not os.path.isdir(sd): continue
            maps, variants, extra = OrderedDict(), OrderedDict(), OrderedDict()
            for p in ix.files(os.path.relpath(sd, ix.adir)):
                f = os.path.basename(p); b = os.path.splitext(f)[0]
                if not f.endswith(".png"):
                    extra[f] = ix.rel(p); continue
                tail = b[len(sname) + 1:] if b.startswith(sname + "_") else b
                if tail in MAP_SUFFIXES: maps[tail] = ix.fmeta(p)
                else: variants[tail] = ix.fmeta(p)
            e = OrderedDict(id=f"tex_{sname}", category="texture", district=dist, set=sname, colorSpace={
                "basecolor": "sRGB", "emissive": "sRGB", "normal": "linear", "orm": "linear", "roughness": "linear",
                "metallic": "linear", "height": "linear"})
            e["maps"] = maps
            if variants: e["variants"] = variants
            if extra: e["extra"] = extra
            sets.append(e)
    return sets


def build_ui(ix):
    out = []
    for grp in sorted(os.listdir(os.path.join(ix.adir, "ui"))):
        gd = os.path.join(ix.adir, "ui", grp)
        if not os.path.isdir(gd): continue
        groups = OrderedDict()
        for p in ix.files(f"ui/{grp}"):
            gid, kind = group_stem(os.path.basename(p))
            if grp == "fonts" and kind not in ("ttf", "otf", "woff2"): kind = "doc"
            groups.setdefault(gid, OrderedDict())[kind] = ix.fmeta(p)
        for gid, files in groups.items():
            e = OrderedDict(id=gid, category=f"ui.{grp}", files=OrderedDict((k, v["path"]) for k, v in files.items()))
            png = files.get("png")
            if png and "width" in png: e["width"], e["height"] = png["width"], png["height"]
            if grp == "fonts" and not any(k in files for k in ("ttf", "otf")): continue
            out.append(e)
    return out


def build_graffiti(ix):
    gm = jload(os.path.join(ix.adir, "graffiti/graffiti-manifest.json"))
    dec = {d["id"]: d for d in gm.get("decals", [])}
    groups = OrderedDict()
    for p in ix.files("graffiti"):
        if p.endswith(".json"): continue
        gid, kind = group_stem(os.path.basename(p))
        sub = os.path.relpath(os.path.dirname(p), os.path.join(ix.adir, "graffiti")).replace(os.sep, "/")
        groups.setdefault((sub, gid), OrderedDict())[kind] = ix.fmeta(p)
    out = []
    for (sub, gid), files in groups.items():
        e = OrderedDict(id=gid, category="graffiti", group=sub, files=OrderedDict((k, v["path"]) for k, v in files.items()))
        if sub in DISTRICTS: e["district"] = sub
        d = dec.get(gid)
        if d:
            for k in ("graffitiType", "styleTier", "text", "worldSizeMeters", "character", "slot"):
                if d.get(k) is not None: e[k] = d[k]
            e["inGraffitiManifest"] = True
        png = files.get("png")
        if png and "width" in png: e["width"], e["height"] = png["width"], png["height"]
        out.append(e)
    return out, sorted(set(dec) - {g for _, g in groups})


def build_signage(ix):
    sm = jload(os.path.join(ix.adir, "signage/signage-manifest.json"))
    meta = {s["id"]: s for s in sm.get("signs", [])}
    groups = OrderedDict()
    for p in ix.files("signage"):
        if p.endswith(".json"): continue
        sub = os.path.relpath(os.path.dirname(p), os.path.join(ix.adir, "signage")).replace(os.sep, "/")
        b = os.path.splitext(os.path.basename(p))[0]; kind = os.path.splitext(p)[1][1:]
        role = kind
        for suf in ("_emissive", "_albedo", "_preview"):
            if b.endswith(suf):
                b = b[: -len(suf)]; role = suf[1:] if kind == "png" else "svgEmissive"; break
        groups.setdefault((sub, b), OrderedDict())[role] = ix.fmeta(p)
    out = []
    for (sub, sid), files in groups.items():
        e = OrderedDict(id=sid, category="signage", district=sub, files=OrderedDict((k, v["path"]) for k, v in files.items()))
        m = meta.get(sid)
        if m:
            for k in ("text", "primaryColor", "worldSizeMeters", "plate"):
                if k in m: e[k] = m[k]
            e["inSignageManifest"] = True
        a = files.get("albedo")
        if a and "width" in a: e["width"], e["height"] = a["width"], a["height"]
        out.append(e)
    return out


def build_skyboxes(ix):
    spec = jload(os.path.join(ix.adir, "skyboxes/skybox-spec.json"))
    out = []
    for sid, s in spec["skies"].items():
        e = OrderedDict(id=sid, category="skybox", district=s["district"], projection="equirectangular 2:1",
                        files=OrderedDict(equirect=s["equirect"], equirectLowRes=s["equirectLowRes"]),
                        fogColor=s["fog"]["color"], toneMappingExposure=s.get("toneMappingExposure", 1.15))
        for k, v in e["files"].items():
            sz = img_size(os.path.join(ix.adir, v))
            if sz and k == "equirect": e["width"], e["height"] = sz
        out.append(e)
    return out


def build_concepts(ix):
    out = []
    for p in ix.files("concepts"):
        b = os.path.splitext(os.path.basename(p))[0]
        cat = "environment" if b.startswith("env_") else "rival_crew" if b.startswith("rival_") else "character"
        e = OrderedDict(id="concept_" + b, category="concept." + cat, files=OrderedDict(jpg=ix.rel(p)))
        for d in DISTRICTS:
            if d in b: e["district"] = d
        sz = img_size(p)
        if sz: e["width"], e["height"] = sz
        out.append(e)
    return out


def build_audio(ix):
    am = jload(os.path.join(ix.adir, "audio/audio-manifest.json"))
    items, cats, dur = [], defaultdict(int), 0.0
    for a in am["assets"]:
        cats[a["category"]] += 1; dur += a.get("durationSec", 0)
        e = OrderedDict(id=a["id"], category="audio." + a["category"], bus=a.get("bus"), cueId=a["id"],
                        files=OrderedDict(wav="audio/" + a["path"], ogg="audio/" + a["oggPath"]), loop=a.get("loop", False),
                        durationSec=a.get("durationSec"))
        if a.get("district"): e["district"] = a["district"]
        items.append(e)
    return OrderedDict(manifest="audio/audio-manifest.json", runtime="audio/CyberSkateAudio.js", generator="audio/generate_audio.py",
                       verifier="audio/verify_audio.py", renderReport="audio/_render_report.json", spec="../docs/AUDIO_SPEC.md",
                       summary=OrderedDict(assets=len(items), byCategory=dict(cats), totalDurationSec=round(dur, 2),
                                           format=am["format"], buses=am["buses"], musicStates=am["musicStates"]),
                       assets=items)


def collect_paths(o, out):
    if isinstance(o, dict):
        for k, v in o.items(): collect_paths(v, out)
    elif isinstance(o, list):
        for v in o: collect_paths(v, out)
    elif isinstance(o, str) and re.search(r"\.(png|svg|jpg|wav|ogg|ttf|js|json|py|md)$", o) and " " not in o and not o.startswith(("../", "http")):
        out.append(o)


def build_manifest(ix):
    graf, orphan_decals = build_graffiti(ix)
    audio = build_audio(ix)
    m = OrderedDict()
    m["schema"] = "cyberskate.assets.manifest/1"
    m["version"] = "1.0.0"
    m["owner"] = "Pod 2 Assets - Art & UI Director + Audio Director (index generated by code/tools/build_asset_manifest.py)"
    m["spec"] = "docs/VISION_AND_SPECS.md v1.4 (section 3 standards, Pod 2 contract)"
    m["root"] = "assets/"
    m["conventions"] = OrderedDict(paths="relative to assets/ unless prefixed", naming="lowercase snake_case",
                                   colorSpace="albedo/emissive sRGB, normal/orm/roughness/metallic/height linear",
                                   orm="R=ambient occlusion, G=roughness, B=metallic (glTF packing)",
                                   toneMapping="ACESFilmic exposure 1.15", ink="#07090F inverted hull +4.5%..+7%")
    m["audioManifest"] = "audio/audio-manifest.json"
    m["materialsManifest"] = "materials.json"
    m["subManifests"] = OrderedDict(audio="audio/audio-manifest.json", materials="materials.json",
                                    graffiti="graffiti/graffiti-manifest.json", signage="signage/signage-manifest.json",
                                    skyboxes="skyboxes/skybox-spec.json", deckGraphics="textures/shared/deck_graphics/decks.json",
                                    rivalCrews="ui/crews/rival-crews.json", zenoCharacter="ui/characters/zeno.json",
                                    modelManifest="../models/model_manifest.json", rigManifest="../rigging-motion/rig_manifest.json")
    m["districts"] = DISTRICTS
    m["audio"] = audio
    m["ui"] = build_ui(ix)
    m["fontLicenses"] = "ui/fonts/LICENSES.md"
    m["graffiti"] = graf
    m["skyboxes"] = build_skyboxes(ix)
    m["signage"] = build_signage(ix)
    m["textures"] = build_textures(ix)
    m["concepts"] = build_concepts(ix)
    m["summary"] = OrderedDict(
        audioAssets=audio["summary"]["assets"], uiEntries=len(m["ui"]), graffitiEntries=len(graf), skyboxes=len(m["skyboxes"]),
        signageEntries=len(m["signage"]), textureSets=len(m["textures"]), conceptImages=len(m["concepts"]))
    paths = []
    collect_paths({k: v for k, v in m.items() if k not in ("subManifests", "conventions", "audio")}, paths)
    for a in audio["assets"]: paths += list(a["files"].values())
    paths += [audio["manifest"], audio["runtime"], audio["generator"], audio["verifier"], audio["renderReport"], "ui/fonts/LICENSES.md"]
    for t in m["textures"]:
        for g in ("maps", "variants"):
            for v in t.get(g, {}).values(): paths.append(v["path"])
    broken = sorted({p for p in paths if not os.path.exists(os.path.join(ix.adir, p))})
    m["summary"]["indexedFilePaths"] = len(set(paths))
    m["summary"]["brokenPaths"] = len(broken)
    if broken or orphan_decals:
        print("WARNING broken:", broken, "orphan decals:", orphan_decals, file=sys.stderr)
    return m


def build_materials(ix, tex):
    sky = jload(os.path.join(ix.adir, "skyboxes/skybox-spec.json"))["skies"]
    sg = jload(os.path.join(ix.adir, "signage/signage-manifest.json")).get("materialDefaults", {})
    tmap = {t["set"]: t for t in tex}

    def T(name):
        t = tmap.get(name)
        if not t: return None
        out = OrderedDict((k, v["path"]) for k, v in t["maps"].items())
        if t.get("variants"): out["variants"] = OrderedDict((k, v["path"]) for k, v in t["variants"].items())
        return out

    def surf(sid, tset, dist, base, rough, metal, ramp="toon_3band_street", ink=0.0, emissive=None, **kw):
        e = OrderedDict(id=sid, shading="toon", ramp=ramp, district=dist, baseColor=base, roughness=rough, metalness=metal,
                        emissive=emissive or {"color": "#000000", "intensity": 0.0}, inkOutline=OrderedDict(enabled=ink > 0, thicknessPct=ink, color="#07090F"))
        tx = T(tset) if tset else None
        if tx: e["textures"] = tx; e["textureSet"] = tset
        e.update(kw)
        return e

    M = OrderedDict()
    M["schema"] = "cyberskate.materials/1"
    M["version"] = "1.0.0"
    M["owner"] = "Pod 2 Assets (Audio Director index pass; values tuned by Art & UI Director)"
    M["spec"] = "docs/VISION_AND_SPECS.md v1.4 - JSRF / Bomb Rush Cyberfunk cel-shaded ink-outline north star"
    M["renderer"] = OrderedDict(outputColorSpace="SRGBColorSpace", toneMapping="ACESFilmicToneMapping", exposure=1.15,
                                background="#10151F", pixelRatioCap=2, note="no PBR env blur: keep lighting crisp/banded; bloom threshold 0.85 optional")
    M["palette"] = OrderedDict(nightSkyFog="#10151F", asphalt="#242C3A", neonCyan="#3DF0FF", hotMagenta="#FF3D8A", electricLime="#8BFF3D",
                               warmAmber="#FFB83D", inkOutline="#07090F", deepIndigoInk="#0B0A24", jacketSlate="#1C2838", pantsPlum="#24182C", warmKey="#FFF1E0")
    M["toonRamps"] = OrderedDict(
        toon_3band_street=OrderedDict(bands=3, thresholds=[0.0, 0.36, 0.72], shades=[0.42, 0.74, 1.0], smoothing=0.01, gradientMap="3x1 NearestFilter DataTexture", use="environment, props, buildings"),
        toon_3band_character=OrderedDict(bands=3, thresholds=[0.0, 0.32, 0.68], shades=[0.50, 0.80, 1.0], smoothing=0.008, gradientMap="3x1 NearestFilter DataTexture", rim=OrderedDict(color="#3DF0FF", power=3.0, intensity=0.55), use="riders, NPCs, outfits"),
        toon_3band_metal=OrderedDict(bands=3, thresholds=[0.0, 0.40, 0.78], shades=[0.35, 0.70, 1.0], smoothing=0.01, specularBand=OrderedDict(threshold=0.92, intensity=0.9, color="#FFFFFF"), use="rails, gear, vehicles"),
        toon_2band_flat=OrderedDict(bands=2, thresholds=[0.0, 0.5], shades=[0.7, 1.0], smoothing=0.0, use="distant LOD1/LOD2, instanced crowds"))
    M["inkOutline"] = OrderedDict(
        method="inverted-hull back-face shell (MeshBasicMaterial side=BackSide), scale about pivot",
        color="#07090F", deepIndigoAlt="#0B0A24", altUsedIn=["rooftops", "nightmarket"],
        thicknessPct=OrderedDict(character=5.5, characterRange=[4.5, 7.0], heroGear=5.0, vehicle=4.5, streetPropHero=3.0, building=0.0, ground=0.0, signage=0.0),
        lodRule="LOD0 only; LOD1 uses 1.25x thickness hull or none; LOD2 none", screenSpacePx=OrderedDict(min=1.5, max=3.0),
        distanceFade=OrderedDict(start=35, end=90, note="matches NPC lod0/lod1 distances"))
    M["districts"] = OrderedDict()
    pal = {"downtown": ["#FF3D8A", "#3DF0FF", "#B48CFF"], "harbor": ["#FFB347", "#3DF0FF", "#FF5A3D"],
           "industrial": ["#FF8A1A", "#3DF0FF", "#B8F21A"], "rooftops": ["#FF3DF0", "#3DF0FF", "#6A5CFF"], "nightmarket": ["#3DF0FF", "#FF3D8A", "#FFF1E0"]}
    for k, s in sky.items():
        d = s["district"]
        M["districts"][d] = OrderedDict(
            displayName={"downtown": "Neon Downtown", "harbor": "Harbor District", "industrial": "Industrial Zone", "rooftops": "Rooftops District", "nightmarket": "Night Market"}[d],
            neonAccents=pal[d], fog=s["fog"], hemisphere=s["hemisphere"], toneMappingExposure=s.get("toneMappingExposure", 1.15),
            skybox=s["equirect"], inkColor="#0B0A24" if d in ("rooftops", "nightmarket") else "#07090F",
            saturation="vibrant, unmuddied: shadow band shifts toward indigo/purple, never grey", wetStreet=(d in ("downtown", "harbor", "nightmarket")))
    S = []
    S.append(surf("surf_asphalt_wet", "wet_asphalt", "downtown", "#242C3A", 0.28, 0.0, specularOverride=OrderedDict(
        wet=True, roughness=0.12, envMapIntensity=1.4, specularBand=0.88, neonReflectionTint=["#FF3D8A", "#3DF0FF"], note="override applied when district.wetStreet; puddle mask from basecolor luminance")))
    S.append(surf("surf_sidewalk_concrete", "sidewalk_concrete", "downtown", "#4A5468", 0.7, 0.0))
    S.append(surf("surf_brick_wall", "brick_wall", "downtown", "#5A3A4A", 0.85, 0.0, graffitiReceiver=True))
    S.append(surf("surf_building_facade", "building_facade", "downtown", "#2A3350", 0.55, 0.1, emissive={"color": "#FFB83D", "intensity": 1.2, "mask": "emissive map (lit windows)"}))
    S.append(surf("surf_wallride_panel", "wallride_panel", "downtown", "#3A4260", 0.5, 0.15, ink=3.0, graffitiReceiver=True))
    S.append(surf("surf_dock_planks", "dock_planks", "harbor", "#6B4A3A", 0.85, 0.0))
    S.append(surf("surf_rusted_container", "rusted_container", "harbor", "#B3202A", 0.6, 0.55, ramp="toon_3band_metal", instancedTintVariants=True))
    S.append(surf("surf_diamond_plate_steel", "diamond_plate_steel", "industrial", "#6B6E73", 0.45, 0.9, ramp="toon_3band_metal"))
    S.append(surf("surf_pipeline_steel", "pipeline_steel", "industrial", "#7A5A3A", 0.5, 0.85, ramp="toon_3band_metal", ink=3.0))
    S.append(surf("surf_halfpipe_metal", "halfpipe_metal", "rooftops", "#7A8AA0", 0.4, 0.85, ramp="toon_3band_metal", ink=3.0))
    S.append(surf("surf_roof_membrane", "roof_membrane", "rooftops", "#2A2E40", 0.8, 0.0))
    S.append(surf("surf_canopy_tarp", "canopy_tarp", "nightmarket", "#FF3D8A", 0.75, 0.0, doubleSided=True))
    S.append(surf("surf_cobblestone", "cobblestone", "nightmarket", "#4A4A5A", 0.8, 0.0))
    S.append(surf("surf_lot_grid_asphalt", "lot_grid_asphalt", "nightmarket", "#242C3A", 0.35, 0.0, specularOverride=OrderedDict(wet=True, roughness=0.18, envMapIntensity=1.2)))
    S.append(surf("surf_stucco_wall", "stucco_wall", "nightmarket", "#B8957A", 0.9, 0.0, graffitiReceiver=True))
    S.append(surf("surf_grind_rail_steel", "grind_rail_steel", "shared", "#C9CED6", 0.3, 1.0, ramp="toon_3band_metal", ink=3.0, skateable="grind"))
    S.append(surf("surf_grip_tape", "grip_tape", "shared", "#101216", 0.95, 0.0, ink=5.0))
    S.append(surf("surf_hazard_stripe_concrete", "hazard_stripe_concrete", "shared", "#FFB83D", 0.7, 0.0))
    S.append(surf("surf_skate_ramp_concrete", "skate_ramp_concrete", "shared", "#5A6478", 0.65, 0.0, ink=3.0, skateable="ramp"))
    pbr = {}
    pc = os.path.join(ix.adir, "materials/materials.json")
    if os.path.exists(pc):
        for mid, mat in jload(pc).get("materials", {}).items():
            b = (mat.get("textures") or {}).get("basecolor", "")
            pbr[b] = mid
    for e in S:
        ts = e.get("textureSet")
        if ts and ts in tmap:
            mid = pbr.get(tmap[ts]["maps"]["basecolor"]["path"])
            if mid: e["pbrMaterial"] = mid
    if os.path.exists(pc):
        M["pbrCatalog"] = "materials/materials.json"
        M["pbrCatalogNote"] = "Art & UI PBR texture bindings (MeshStandard/Physical + glTF + cpp). This file is the cel-shaded / ink-outline STYLE LAYER on top; surfaces[].pbrMaterial points at the catalog id."
        M["districtPresets"] = OrderedDict((d, f"materials/{d}.json") for d in DISTRICTS + ["shared", "characters"] if os.path.exists(os.path.join(ix.adir, f"materials/{d}.json")))
    M["surfaces"] = S
    M["emissiveNeon"] = OrderedDict(
        trim=OrderedDict(shading="unlit-emissive", intensity=2.5, intensityWithBloom=1.6, colors=["#3DF0FF", "#FF3D8A", "#8BFF3D", "#FFB83D"], toneMapped=True, inkOutline=False),
        signage=OrderedDict(shading="unlit-emissive", albedo="signage/<district>/<id>_albedo.png", emissiveMap="signage/<district>/<id>_emissive.png", **{k: v for k, v in sg.items() if k != "note"}),
        flicker=["steady", "flicker", "chase", "slow_pulse", "broken_letter"], manifest="signage/signage-manifest.json")
    M["decalOverlay"] = OrderedDict(
        id="mat_graffiti_decal", shading="unlit-toon-tint", source="graffiti/graffiti-manifest.json", pxPerMeter=256,
        transparent=True, depthWrite=False, alphaTest=0.02, polygonOffset=-4, offsetM=0.01, blend="normal", inkOutline=False,
        reveal="radial alphaMap / clip uniform 0..1 (spray reveal)", states=OrderedDict(Untagged=None, PlayerOwned="#3DF0FF", RivalOwned="#FF7A1A", Contested="#FFD23D"),
        receivers=["surf_brick_wall", "surf_wallride_panel", "surf_stucco_wall"])
    M["shaderProfiles"] = OrderedDict(
        character=OrderedDict(ramp="toon_3band_character", inkOutline="characters 4.5-7% hull", palette="4x4 palette texture (models/npcs palette UV grid) / per-material flat colors", emissiveSlots=["emissive_a", "emissive_b"], rim=True, receiveShadow=True, instancing="NPC members x3"),
        gear=OrderedDict(ramp="toon_3band_metal", inkOutline="hero gear 5%, vehicles 4.5%", classes=["inline_skates", "skateboard", "cyber_board", "motorcycle", "grind_shoes", "broomstaff"], deckGraphics="textures/shared/deck_graphics/decks.json", emissiveTrim=True),
        outfit=OrderedDict(ramp="toon_3band_character", inkOutline="shared with rider hull", sockets=["socket_hat", "socket_jacket", "socket_accessory_back"]),
        prop=OrderedDict(ramp="toon_3band_street", inkOutline="hero props 3%, others none", maxMaterials=2, instancing=True),
        environment=OrderedDict(ramp="toon_3band_street", inkOutline="none (silhouette via value contrast)", atlas="models/environment/textures/", lod="LOD2 uses toon_2band_flat"),
        vfx=OrderedDict(boost="additive #8BFF3D", spray="additive #FF3D8A / #3DF0FF", police="#FFB83D", ink=False))
    M["deckGraphics"] = "textures/shared/deck_graphics/decks.json"
    return M


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--root", default=ROOT); ap.add_argument("--force", action="store_true")
    a = ap.parse_args(); ix = Idx(os.path.abspath(a.root))
    mp, tp = os.path.join(ix.adir, "asset_manifest.json"), os.path.join(ix.adir, "materials.json")
    man = build_manifest(ix)
    if os.path.exists(mp) and not a.force:
        print("NOTE: assets/asset_manifest.json exists (Art & UI Director's) - left untouched; --force would REPLACE it")
    for path, data, name in ((mp, man, "asset_manifest.json"), (tp, None, "materials.json")):
        if os.path.exists(path) and not a.force:
            print(f"SKIP {name}: exists (use --force to regenerate)"); continue
        if data is None: data = build_materials(ix, man["textures"])
        with open(path, "w", encoding="utf-8") as f: json.dump(data, f, indent=1, ensure_ascii=False); f.write("\n")
        print("wrote", path, os.path.getsize(path), "bytes")
    print(json.dumps(man["summary"]))


if __name__ == "__main__":
    main()
