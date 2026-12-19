#!/usr/bin/env python3
"""
CyberSkate - Pod 3 (3D Environment & Prop Modeler)
Procedural environment / prop / skateable-geometry generator.

Pure Python 3 (struct, json, math, pathlib). No external packages.

Outputs (relative to models/environment/):
  glb/<asset_id>.glb      binary glTF 2.0, Y-up, metres, pivot = base centre (bbox min Y = 0, bbox XZ centred)
  manifest.json           full asset metadata (bbox, polycounts, materials, decal hooks, gameplay metadata)
  three/recipes.js        AUTO-GENERATED primitive recipes + material palette used by the Three.js builders
                          so procedural fallbacks match the .glb geometry 1:1.

Districts covered (official 4): Neon Downtown, Harbor District, Industrial Zone, Rooftops District
plus shared skateable gameplay pieces and street props.

Source alignment: CyberSkate-full-source.txt -> WebDemo/game/sim.ts (RAILS, RAMPS, WALLS, PHYSICS),
WebDemo/game/boot.ts (railMat/rampMat/wallMat/buildingMat), Game/Physics/ColliderType.h,
Game/Physics/WallRideDetector.cpp (detect distance 2.0), Game/World/ZoneType.h, Game/Demo/*.

Run:  python3 build_environment_models.py
"""
import json
import math
import struct
import pathlib
import sys
from contextlib import contextmanager

HERE = pathlib.Path(__file__).resolve().parent
ENV = HERE.parent
GLB_DIR = ENV / "glb"
THREE_DIR = ENV / "three"
MANIFEST_PATH = ENV / "manifest.json"
GENERATOR_VERSION = "1.2.0"
MODELS_DIR = ENV.parent
MODEL_MANIFEST_PATH = MODELS_DIR / "model_manifest.json"
TEX_DIR = ENV / "textures"

# LOD state read by sub-builders (qp_profile, bezier counts, container ribs)
CUR = {"lod": 0, "seg_div": 1.0}

# --- WebDemo physics constants (sim.ts PHYSICS) used for gameplay metadata ---
GRIND_SNAP_RADIUS = 1.35   # PHYSICS.grindRadius
GRIND_SPEED = 14.0         # PHYSICS.grindSpeed
WALL_DETECT_DISTANCE = 2.0 # WallRideDetector::distance
WALL_MIN_SPEED = 6.0       # sim: tricks/manual gates use speed > 6

# ----------------------------------------------------------------------------------------------
# vector helpers
# ----------------------------------------------------------------------------------------------
def v_add(a, b): return (a[0] + b[0], a[1] + b[1], a[2] + b[2])
def v_sub(a, b): return (a[0] - b[0], a[1] - b[1], a[2] - b[2])
def v_mul(a, s): return (a[0] * s, a[1] * s, a[2] * s)
def v_dot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def v_cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
def v_len(a): return math.sqrt(v_dot(a, a))
def v_norm(a):
    l = v_len(a)
    return a if l < 1e-12 else (a[0] / l, a[1] / l, a[2] / l)
def roty(v, yaw):
    """Same convention as THREE.Object3D.rotation.y / BufferGeometry.rotateY."""
    c, s = math.cos(yaw), math.sin(yaw)
    return (v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c)

# ----------------------------------------------------------------------------------------------
# Material palette (sRGB hex like Three.js; converted to linear for glTF factors)
# Hook names are the contract with the Assets Pod (texture sets / emissive overrides / decals).
# ----------------------------------------------------------------------------------------------
PALETTE = {
    # surfaces
    "concrete":        dict(color=0x5a5f69, metalness=0.05, roughness=0.90),
    "concrete_dark":   dict(color=0x2f3440, metalness=0.05, roughness=0.88),
    "concrete_bowl":   dict(color=0x6b6f78, metalness=0.04, roughness=0.70),
    "asphalt":         dict(color=0x1e222b, metalness=0.00, roughness=0.95),
    "sidewalk":        dict(color=0x3a404c, metalness=0.02, roughness=0.85),
    "building_shell":  dict(color=0x2a3242, metalness=0.22, roughness=0.78),   # boot.ts buildingMat-ish
    "metal_dark":      dict(color=0x1a2030, metalness=0.60, roughness=0.45),
    "metal_steel":     dict(color=0x8a93a3, metalness=0.90, roughness=0.35),
    "steel_plate":     dict(color=0x5d6675, metalness=0.85, roughness=0.40),
    "metal_coping":    dict(color=0xb8c2d0, metalness=0.95, roughness=0.28),
    "metal_rail":      dict(color=0x9af6ff, metalness=0.80, roughness=0.25, emissive=0x3df0ff, emissiveIntensity=0.85),  # boot.ts railMat
    "ramp_deck":       dict(color=0x1c2433, metalness=0.18, roughness=0.72, emissive=0xff3d8a, emissiveIntensity=0.08),  # boot.ts rampMat
    "ramp_steel_teal": dict(color=0x1f7a73, metalness=0.75, roughness=0.42),
    "ramp_steel_red":  dict(color=0x8c2a22, metalness=0.75, roughness=0.42),
    "wall_panel":      dict(color=0x1a2030, metalness=0.15, roughness=0.80, emissive=0x3df0ff, emissiveIntensity=0.12), # boot.ts wallMat
    "glass_dark":      dict(color=0x0d1a2a, metalness=0.90, roughness=0.08, emissive=0x123a5a, emissiveIntensity=0.30, opacity=0.85),
    "chainlink":       dict(color=0x8a93a3, metalness=0.80, roughness=0.40, opacity=0.35, doubleSided=True),
    "steam":           dict(color=0xcfe8ff, metalness=0.00, roughness=1.00, emissive=0xcfe8ff, emissiveIntensity=0.20, opacity=0.25, doubleSided=True),
    # emissive / neon
    "neon_cyan":       dict(color=0x3df0ff, metalness=0.0, roughness=0.30, emissive=0x3df0ff, emissiveIntensity=4.0),
    "neon_magenta":    dict(color=0xff3d8a, metalness=0.0, roughness=0.30, emissive=0xff3d8a, emissiveIntensity=4.0),
    "neon_yellow":     dict(color=0xffd23d, metalness=0.0, roughness=0.30, emissive=0xffd23d, emissiveIntensity=3.0),
    "neon_amber":      dict(color=0xffa13d, metalness=0.0, roughness=0.30, emissive=0xffa13d, emissiveIntensity=3.5),
    "holo_screen":     dict(color=0x0a1a2a, metalness=0.1, roughness=0.20, emissive=0x3df0ff, emissiveIntensity=1.6, opacity=0.92, doubleSided=True),
    "holo_magenta":    dict(color=0x2a0a1a, metalness=0.1, roughness=0.20, emissive=0xff3d8a, emissiveIntensity=1.6, opacity=0.92, doubleSided=True),
    # harbor / industrial
    "container_red":   dict(color=0x8c2a22, metalness=0.55, roughness=0.60),
    "container_teal":  dict(color=0x1f7a73, metalness=0.55, roughness=0.60),
    "container_yellow":dict(color=0xd9a514, metalness=0.55, roughness=0.60),
    "container_blue":  dict(color=0x1f4f8c, metalness=0.55, roughness=0.60),
    "hazard_yellow":   dict(color=0xe0b020, metalness=0.30, roughness=0.55),
    "hazard_black":    dict(color=0x111216, metalness=0.20, roughness=0.70),
    "wood":            dict(color=0x6b4a2e, metalness=0.00, roughness=0.85),
    "rubber":          dict(color=0x15161a, metalness=0.00, roughness=0.95),
    # night market
    "lantern_red":     dict(color=0xff4a3d, metalness=0.0, roughness=0.50, emissive=0xff5a2a, emissiveIntensity=3.0),
    "fabric_canopy":   dict(color=0x7a1f3d, metalness=0.0, roughness=0.90),
}
for _k, _m in PALETTE.items():
    _m.setdefault("emissive", 0x000000)
    _m.setdefault("emissiveIntensity", 0.0)
    _m.setdefault("opacity", 1.0)
    _m.setdefault("doubleSided", False)
    _m["hook"] = f"cyberskate.mat.{_k}"
    _m["textureSlots"] = ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap"]

def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def hex_lin(h):
    return [round(srgb_to_linear(((h >> s) & 255) / 255.0), 6) for s in (16, 8, 0)]

# ----------------------------------------------------------------------------------------------
# Mesh accumulation (one glTF primitive per material)
# ----------------------------------------------------------------------------------------------
class Mesh:
    def __init__(self):
        self.prims = {}

    def g(self, mat):
        if mat not in PALETTE:
            raise KeyError(f"unknown material {mat}")
        return self.prims.setdefault(mat, {"p": [], "n": [], "uv": [], "i": []})

    @staticmethod
    def vert(g, p, n, uv):
        g["p"].append(tuple(p)); g["n"].append(tuple(v_norm(n))); g["uv"].append(tuple(uv))
        return len(g["p"]) - 1

    @staticmethod
    def tri(g, a, b, c):
        """Auto-orient so the geometric winding (CCW) agrees with the authored vertex normals."""
        pa, pb, pc = g["p"][a], g["p"][b], g["p"][c]
        fn = v_cross(v_sub(pb, pa), v_sub(pc, pa))
        vn = v_add(v_add(g["n"][a], g["n"][b]), g["n"][c])
        if v_dot(fn, vn) < 0:
            b, c = c, b
        g["i"].extend((a, b, c))

BOX_FACES = [  # normal, u axis, v axis
    ((1, 0, 0), (0, 0, -1), (0, 1, 0)),
    ((-1, 0, 0), (0, 0, 1), (0, 1, 0)),
    ((0, 1, 0), (1, 0, 0), (0, 0, -1)),
    ((0, -1, 0), (1, 0, 0), (0, 0, 1)),
    ((0, 0, 1), (1, 0, 0), (0, 1, 0)),
    ((0, 0, -1), (-1, 0, 0), (0, 1, 0)),
]

def geom_box(g, C, s, yaw):
    half = (s[0] / 2, s[1] / 2, s[2] / 2)
    for n, u, v in BOX_FACES:
        hn = v_dot(tuple(abs(x) for x in n), half)
        hu = v_dot(tuple(abs(x) for x in u), half)
        hv = v_dot(tuple(abs(x) for x in v), half)
        idx = []
        for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            lp = v_add(v_add(v_mul(n, hn), v_mul(u, su * hu)), v_mul(v, sv * hv))
            idx.append(Mesh.vert(g, v_add(C, roty(lp, yaw)), roty(n, yaw), ((su + 1) * hu, (sv + 1) * hv)))
        Mesh.tri(g, idx[0], idx[1], idx[2]); Mesh.tri(g, idx[0], idx[2], idx[3])

def tube_frames(P, closed):
    n = len(P)
    T = []
    for i in range(n):
        if closed:
            t = v_norm(v_add(v_norm(v_sub(P[(i + 1) % n], P[i])), v_norm(v_sub(P[i], P[i - 1]))))
        elif i == 0:
            t = v_norm(v_sub(P[1], P[0]))
        elif i == n - 1:
            t = v_norm(v_sub(P[-1], P[-2]))
        else:
            t = v_norm(v_add(v_norm(v_sub(P[i + 1], P[i])), v_norm(v_sub(P[i], P[i - 1]))))
        T.append(t)
    ref = (0, 1, 0) if abs(T[0][1]) < 0.9 else (1, 0, 0)
    N = [v_norm(v_sub(ref, v_mul(T[0], v_dot(ref, T[0]))))]
    for i in range(1, n):
        prev = N[-1]
        cand = v_sub(prev, v_mul(T[i], v_dot(prev, T[i])))
        if v_len(cand) < 1e-6:
            r2 = (0, 1, 0) if abs(T[i][1]) < 0.9 else (1, 0, 0)
            cand = v_sub(r2, v_mul(T[i], v_dot(r2, T[i])))
        N.append(v_norm(cand))
    B = [v_cross(T[i], N[i]) for i in range(n)]
    return T, N, B

def geom_tube(g, P, radii, segs, caps, closed):
    n = len(P)
    T, N, B = tube_frames(P, closed)
    rings = []
    L = 0.0
    order = list(range(n)) + ([0] if closed else [])
    for k, i in enumerate(order):
        if k > 0:
            L += v_len(v_sub(P[i], P[order[k - 1]]))
        r = radii[i]
        ring = []
        for j in range(segs + 1):
            a = 2 * math.pi * j / segs
            d = v_add(v_mul(N[i], math.cos(a)), v_mul(B[i], math.sin(a)))
            ring.append(Mesh.vert(g, v_add(P[i], v_mul(d, r)), d, (j / segs, L)))
        rings.append(ring)
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for j in range(segs):
            Mesh.tri(g, r0[j], r1[j], r1[j + 1]); Mesh.tri(g, r0[j], r1[j + 1], r0[j + 1])
    if caps and not closed:
        for i, sgn in ((0, -1.0), (n - 1, 1.0)):
            if radii[i] <= 1e-6:
                continue
            nn = v_mul(T[i], sgn)
            c = Mesh.vert(g, P[i], nn, (0.5, 0.5))
            ring = []
            for j in range(segs):
                a = 2 * math.pi * j / segs
                d = v_add(v_mul(N[i], math.cos(a)), v_mul(B[i], math.sin(a)))
                ring.append(Mesh.vert(g, v_add(P[i], v_mul(d, radii[i])), nn, (0.5 + 0.5 * math.cos(a), 0.5 + 0.5 * math.sin(a))))
            for j in range(segs):
                Mesh.tri(g, c, ring[j], ring[(j + 1) % segs])

def geom_extrude(g, prof, x0, x1, smooth):
    m = len(prof)
    area = 0.0
    for i in range(m):
        z0, y0 = prof[i]; z1, y1 = prof[(i + 1) % m]
        area += z0 * y1 - z1 * y0
    sgn = 1.0 if area > 0 else -1.0
    en = []
    for i in range(m):
        z0, y0 = prof[i]; z1, y1 = prof[(i + 1) % m]
        dz, dy = z1 - z0, y1 - y0
        en.append(v_norm((0.0, -dz * sgn, dy * sgn)))
    smooth = set(smooth)
    def vn(i, edge):
        if i in smooth:
            return v_norm(v_add(en[(i - 1) % m], en[i % m]))
        return en[edge]
    L = 0.0
    for i in range(m):
        j = (i + 1) % m
        (za, ya), (zb, yb) = prof[i], prof[j]
        seg = math.hypot(zb - za, yb - ya)
        if seg < 1e-9:
            continue
        na, nb = vn(i, i), vn(j, i)
        a0 = Mesh.vert(g, (x0, ya, za), na, (0.0, L))
        a1 = Mesh.vert(g, (x1, ya, za), na, (x1 - x0, L))
        b1 = Mesh.vert(g, (x1, yb, zb), nb, (x1 - x0, L + seg))
        b0 = Mesh.vert(g, (x0, yb, zb), nb, (0.0, L + seg))
        Mesh.tri(g, a0, a1, b1); Mesh.tri(g, a0, b1, b0)
        L += seg
    for x, nx in ((x0, -1.0), (x1, 1.0)):
        ids = [Mesh.vert(g, (x, y, z), (nx, 0, 0), (z, y)) for z, y in prof]
        for i in range(1, m - 1):
            Mesh.tri(g, ids[0], ids[i], ids[i + 1])

# ----------------------------------------------------------------------------------------------
# Asset authoring API
# ----------------------------------------------------------------------------------------------
REGISTRY = []
MODULE_FOR = {"nightmarket": "nightmarket.js", "downtown": "downtown.js", "harbor": "harbor.js", "industrial": "industrial.js",
              "rooftops": "rooftops.js", "skateable": "skateable.js", "props": "props.js"}

def builder_name(aid):
    return "build" + "".join(p.capitalize() for p in aid.split("_"))

def asset(aid, district, category, module, title):
    def deco(fn):
        REGISTRY.append((aid, district, category, module, title, fn))
        return fn
    return deco

class Asset:
    def __init__(self, aid, district, category, module, title, lod=0, drop_frac=0.0, seg_div=1.0, ref_diag=1.0):
        self.lod, self.drop_frac, self.seg_div, self.ref_diag = lod, drop_frac, seg_div, ref_diag
        self.id, self.district, self.category, self.module, self.title = aid, district, category, module, title
        self.mesh = Mesh()
        self.ops = []
        self.meta = {"grindSplines": [], "rampSurfaces": [], "wallRidePlanes": [], "colliders": [], "decalZones": []}
        self._xf = [(0.0, 0.0, 0.0, 0.0)]
        self.notes = []

    # transforms -------------------------------------------------------------
    @contextmanager
    def at(self, tx=0.0, ty=0.0, tz=0.0, yaw=0.0):
        o = self.T((tx, ty, tz))
        self._xf.append((o[0], o[1], o[2], self._xf[-1][3] + yaw))
        try:
            yield
        finally:
            self._xf.pop()

    def T(self, p):
        tx, ty, tz, yaw = self._xf[-1]
        r = roty(p, yaw)
        return (r[0] + tx, r[1] + ty, r[2] + tz)

    def R(self, n):
        return roty(n, self._xf[-1][3])

    @property
    def yaw(self):
        return self._xf[-1][3]

    # primitives ---------------------------------------------------------------
    def _skip(self, diag):
        return self.lod > 0 and diag < self.drop_frac * self.ref_diag

    def _segs(self, segs):
        return segs if self.lod == 0 else max(3, int(round(segs / self.seg_div)))

    def box(self, c, s, mat, yaw=0.0, col=False, ctype="Static"):
        C = self.T(c); Y = self.yaw + yaw
        if col and self.lod == 0:
            self.meta["colliders"].append({"type": "box", "colliderType": ctype, "center": C, "size": list(s), "yaw": Y})
        if self._skip(math.sqrt(s[0] ** 2 + s[1] ** 2 + s[2] ** 2)):
            return
        geom_box(self.mesh.g(mat), C, s, Y)
        self.ops.append({"t": "box", "c": list(C), "s": list(s), "yaw": Y, "m": mat})

    def tube(self, pts, r, mat, segs=12, caps=True, closed=False, col=False):
        P = [self.T(p) for p in pts]
        radii = list(r) if isinstance(r, (list, tuple)) else [r] * len(P)
        if col and self.lod == 0:
            self.meta["colliders"].append({"type": "capsuleChain", "colliderType": "Static", "points": P, "radius": max(radii)})
        span = sum(v_len(v_sub(P[i + 1], P[i])) for i in range(len(P) - 1)) + 2 * max(radii)
        if self._skip(span):
            return
        segs = self._segs(segs)
        geom_tube(self.mesh.g(mat), P, radii, segs, caps, closed)
        self.ops.append({"t": "tube", "pts": [list(p) for p in P], "r": radii, "seg": segs, "caps": caps, "closed": closed, "m": mat})

    def cyl(self, x, y0, y1, z, r, mat, segs=12, col=False):
        self.tube([(x, y0, z), (x, y1, z)], r, mat, segs=segs, caps=True, col=col)

    def extrude(self, prof, x0, x1, mat, smooth=(), col=False, ctype="Static"):
        assert abs(self.yaw) < 1e-9, "extrude supports translation-only transforms (profile in ZY, extruded along X)"
        tx, ty, tz, _ = self._xf[-1]
        prof = [(z + tz, y + ty) for z, y in prof]
        x0, x1 = x0 + tx, x1 + tx
        geom_extrude(self.mesh.g(mat), prof, x0, x1, smooth)
        self.ops.append({"t": "extrude", "prof": [list(p) for p in prof], "x0": x0, "x1": x1, "smooth": sorted(smooth), "m": mat})
        if col and self.lod == 0:
            self.meta["colliders"].append({"type": "prism", "colliderType": ctype, "axis": "x", "xRange": [x0, x1], "profileZY": prof})

    # gameplay metadata --------------------------------------------------------
    def grind(self, name, pts, radius=0.05, kind="rail", contact=None):
        P = [self.T(p) for p in pts]
        L = sum(v_len(v_sub(P[i + 1], P[i])) for i in range(len(P) - 1))
        self.meta["grindSplines"].append({
            "name": name, "kind": kind, "points": P, "radius": radius,
            "contactOffsetY": radius if contact is None else contact,
            "length": L, "snapRadius": GRIND_SNAP_RADIUS, "grindSpeed": GRIND_SPEED,
            "closed": False, "interpolation": "linear" if len(P) <= 4 else "polyline",
        })
        self.meta["colliders"].append({"type": "capsuleChain", "colliderType": "GrindRail", "spline": name, "radius": max(radius, 0.03)})

    def ramp(self, name, kind, samples, width, **extra):
        S = [{"p": self.T(p), "n": self.R(v_norm(n))} for p, n in samples]
        d = {"name": name, "type": kind, "width": width, "samples": S}
        for k, v in extra.items():
            d[k] = self.R(v) if k in ("ascendDir",) else v
        self.meta["rampSurfaces"].append(d)
        self.meta["colliders"].append({"type": "rampSurface", "colliderType": "Static", "surface": name})

    def wall(self, name, center, normal, tangent, width, height, sides=1):
        n = self.R(v_norm(normal)); t = self.R(v_norm(tangent))
        up = v_norm(v_cross(n, t))
        if up[1] < 0:
            up = v_mul(up, -1)
        self.meta["wallRidePlanes"].append({
            "name": name, "center": self.T(center), "normal": n, "tangent": t, "up": up,
            "width": width, "height": height, "detectDistance": WALL_DETECT_DISTANCE,
            "minSpeed": WALL_MIN_SPEED, "maxEntryAngleDeg": 65, "inclineDeg": round(math.degrees(math.acos(max(-1, min(1, up[1])))), 2),
        })
        self.meta["colliders"].append({"type": "plane", "colliderType": "WallRideSurface", "surface": name})

    def decal(self, name, center, normal, size, slot="graffiti", graffiti=True, location_id=None):
        d = {"name": name, "slot": slot, "center": self.T(center), "normal": self.R(v_norm(normal)),
             "size": list(size), "allowGraffiti": graffiti, "hook": f"cyberskate.decal.{slot}"}
        if location_id:
            d["graffitiLocationId"] = location_id
        self.meta["decalZones"].append(d)

    # finalize -----------------------------------------------------------------
    def finalize(self, off=None):
        pts = [p for g in self.mesh.prims.values() for p in g["p"]]
        if off is None:
            mn = [min(p[k] for p in pts) for k in range(3)]
            mx = [max(p[k] for p in pts) for k in range(3)]
            off = (-(mn[0] + mx[0]) / 2, -mn[1], -(mn[2] + mx[2]) / 2)
        for g in self.mesh.prims.values():
            g["p"] = [v_add(p, off) for p in g["p"]]
        for op in self.ops:
            if op["t"] == "box":
                op["c"] = list(v_add(op["c"], off))
            elif op["t"] == "tube":
                op["pts"] = [list(v_add(p, off)) for p in op["pts"]]
            else:
                op["x0"] += off[0]; op["x1"] += off[0]
                op["prof"] = [[z + off[2], y + off[1]] for z, y in op["prof"]]
        shift_meta(self.meta, off)
        self.offset = off
        pts = [p for g in self.mesh.prims.values() for p in g["p"]]
        self.bmin = [min(p[k] for p in pts) for k in range(3)]
        self.bmax = [max(p[k] for p in pts) for k in range(3)]
        self.tris = sum(len(g["i"]) // 3 for g in self.mesh.prims.values())
        self.verts = len(pts)

def shift_meta(o, off):
    if isinstance(o, dict):
        for k, v in list(o.items()):
            if k == "points":
                o[k] = [v_add(p, off) for p in v]
            elif k in ("center", "p"):
                o[k] = v_add(v, off)
            elif k == "profileZY":
                o[k] = [(z + off[2], y + off[1]) for z, y in v]
            elif k == "xRange":
                o[k] = [v[0] + off[0], v[1] + off[0]]
            else:
                shift_meta(v, off)
    elif isinstance(o, list):
        for x in o:
            shift_meta(x, off)

# ----------------------------------------------------------------------------------------------
# Reusable sub-builders
# ----------------------------------------------------------------------------------------------
def tower_block(a, w, d, y0, h, x=0.0, z=0.0, shell="building_shell", neon="neon_cyan", floor=3.6, parapet=True):
    a.box((x, y0 + h / 2, z), (w, h, d), shell, col=True)
    k = 0
    while True:
        yb = y0 + k * floor + floor * 0.55
        if yb + floor * 0.21 > y0 + h - 0.5:
            break
        a.box((x, yb, z), (w + 0.08, floor * 0.42, d + 0.08), "glass_dark")
        k += 1
    for sx in (-1, 1):
        for sz in (-1, 1):
            a.box((x + sx * (w / 2 + 0.05), y0 + h / 2, z + sz * (d / 2 + 0.05)), (0.14, h, 0.14), neon)
    if parapet:
        t, ph = 0.3, 1.0
        yt = y0 + h + ph / 2
        a.box((x, yt, z + d / 2 - t / 2), (w, ph, t), shell)
        a.box((x, yt, z - d / 2 + t / 2), (w, ph, t), shell)
        a.box((x + w / 2 - t / 2, yt, z), (t, ph, d - 2 * t), shell)
        a.box((x - w / 2 + t / 2, yt, z), (t, ph, d - 2 * t), shell)
        a.box((x, y0 + h + ph + 0.04, z + d / 2 - t / 2), (w, 0.08, t + 0.04), neon)
        a.box((x, y0 + h + ph + 0.04, z - d / 2 + t / 2), (w, 0.08, t + 0.04), neon)

def roof_units(a, x, y, z, w, d):
    a.box((x - w * 0.22, y + 0.7, z - d * 0.18), (2.2, 1.4, 1.6), "metal_steel", col=True)
    a.cyl(x - w * 0.22, y + 1.4, y + 1.55, z - d * 0.18, 0.5, "rubber", segs=14)
    a.box((x + w * 0.2, y + 0.55, z + d * 0.2), (1.6, 1.1, 1.2), "metal_steel", col=True)
    a.box((x + w * 0.2, y + 0.9, z + d * 0.2 + 0.61), (0.9, 0.08, 0.02), "neon_magenta")
    a.cyl(x + w * 0.3, y, y + 6.0, z - d * 0.3, 0.06, "metal_steel", segs=8)
    a.box((x + w * 0.3, y + 6.05, z - d * 0.3), (0.16, 0.16, 0.16), "neon_magenta")

def billboard(a, w, h, name, standoff=0.6, screen="holo_screen", trim="neon_cyan"):
    """Local frame: mount wall at z=0 facing +Z, bottom edge at y=0."""
    a.box((0, h / 2, standoff + 0.1), (w, h, 0.2), "metal_dark")
    a.box((0, h / 2, standoff + 0.22), (w - 0.3, h - 0.3, 0.04), screen)
    for yy in (0.06, h - 0.06):
        a.box((0, yy, standoff + 0.24), (w, 0.12, 0.08), trim)
    for xx in (-w / 2 + 0.06, w / 2 - 0.06):
        a.box((xx, h / 2, standoff + 0.24), (0.12, h, 0.08), trim)
    if standoff > 0.05:
        for xx in (-w / 2 + 0.6, w / 2 - 0.6):
            for yy in (0.5, h - 0.5):
                a.box((xx, yy, standoff / 2), (0.15, 0.15, standoff), "metal_steel")
    a.decal(name, (0, h / 2, standoff + 0.245), (0, 0, 1), (w - 0.3, h - 0.3), slot="billboard_screen", graffiti=False)

def hazard_band(a, center, length, height, depth, axis="x", count=None, yaw=0.0):
    """Alternating black/yellow hazard stripe blocks along an axis (local)."""
    count = count or max(2, int(round(length / 0.4)))
    seg = length / count
    for i in range(count):
        o = -length / 2 + seg * (i + 0.5)
        c = (center[0] + o, center[1], center[2]) if axis == "x" else (center[0], center[1], center[2] + o)
        s = (seg, height, depth) if axis == "x" else (depth, height, seg)
        a.box(c, s, "hazard_yellow" if i % 2 == 0 else "hazard_black", yaw=yaw)

def hazard_collar(a, center_pts, r, axis_pts=None, bands=4, mat_r=None, segs=10):
    """Striped collar on a pipe between two points p0->p1 (alternating rings)."""
    p0, p1 = center_pts
    for i in range(bands):
        t0, t1 = i / bands, (i + 1) / bands
        q0 = v_add(p0, v_mul(v_sub(p1, p0), t0)); q1 = v_add(p0, v_mul(v_sub(p1, p0), t1))
        a.tube([q0, q1], r, "hazard_yellow" if i % 2 == 0 else "hazard_black", segs=segs, caps=False)

def qp_profile(H, R, deck, lip_z=0.0, dirn=-1, segs=14, vert_to=None):
    """Quarter-pipe ZY profile. Rises from lip (ground) toward dirn*Z. Returns (profile, smooth_idx, samples, zc, top_z).
    If vert_to is given (> R) the transition runs to 90deg (height R) then vertical up to vert_to."""
    segs = max(4, int(round(segs / CUR["seg_div"])))
    if vert_to:
        th_max = math.pi / 2
        H = vert_to
        top_curve = R
    else:
        th_max = math.acos((R - H) / R)
        top_curve = H
    curve = []
    samples = []
    for i in range(segs + 1):
        t = th_max * i / segs
        z, y = lip_z + dirn * R * math.sin(t), R * (1 - math.cos(t))
        curve.append((z, y))
        samples.append(((0.0, y, z), (0.0, math.cos(t), -dirn * math.sin(t))))
    zc = R * math.sin(th_max)
    top_z = lip_z + dirn * zc
    prof_curve = list(curve)
    if vert_to:
        prof_curve.append((top_z, vert_to))
        samples.append(((0.0, vert_to, top_z), (0.0, 0.0, -dirn * 1.0)))
    back = top_z + dirn * deck
    prof = [(back, 0.0)] + prof_curve + ([(back, H)] if deck > 0 else [])
    smooth = list(range(2, 1 + segs))
    return prof, smooth, samples, zc, top_z, H

def container(a, L, mat, name, decals=True, walls=True, grind=True):
    """Corrugated ISO container. Local frame: length along X, centred, base y=0."""
    W, H = 2.438, 2.591
    a.box((0, H / 2, 0), (L - 0.12, H - 0.16, W - 0.12), mat, col=True)
    n = max(2, int((L - 0.6) / 0.28))
    for i in range(n + 1 if a.lod == 0 else 0):
        x = -(L - 0.6) / 2 + i * (L - 0.6) / n
        for sz in (-1, 1):
            a.box((x, H / 2, sz * (W / 2 - 0.04)), (0.11, H - 0.36, 0.06), mat)
    for sx in (-1, 1):
        for sz in (-1, 1):
            a.box((sx * (L / 2 - 0.08), H / 2, sz * (W / 2 - 0.08)), (0.16, H, 0.16), "metal_dark")
    for yy in (0.08, H - 0.08):
        for sz in (-1, 1):
            a.box((0, yy, sz * (W / 2 - 0.06)), (L - 0.32, 0.16, 0.12), "metal_dark")
        for sx in (-1, 1):
            a.box((sx * (L / 2 - 0.06), yy, 0), (0.12, 0.16, W - 0.32), "metal_dark")
    for zz in (-0.85, -0.35, 0.35, 0.85):
        a.tube([(L / 2 + 0.02, 0.25, zz), (L / 2 + 0.02, H - 0.25, zz)], 0.025, "metal_steel", segs=6)
    if grind:
        for sz, tag in ((-1, "n"), (1, "s")):
            a.grind(f"{name}_top_edge_{tag}", [(-L / 2 + 0.1, H, sz * (W / 2 - 0.04)), (L / 2 - 0.1, H, sz * (W / 2 - 0.04))], radius=0.0, kind="ledge")
    if walls:
        for sz, tag in ((-1, "n"), (1, "s")):
            a.wall(f"{name}_side_{tag}", (0, H / 2, sz * W / 2), (0, 0, sz), (1, 0, 0), L - 0.3, H - 0.3)
    if decals:
        for sz, tag in ((-1, "n"), (1, "s")):
            a.decal(f"{name}_graffiti_panel_{tag}", (0, H / 2, sz * (W / 2 + 0.01)), (0, 0, sz), (L * 0.8, H * 0.75), slot="graffiti_large")
    return W, H

def railing(a, x0, x1, z, y0, h, mat="metal_steel", spacing=1.5, top_mat=None, name=None, mesh=False):
    """Railing along X at given z: posts + top rail (+ optional chain-link panel)."""
    n = max(1, int(round((x1 - x0) / spacing)))
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        a.cyl(x, y0, y0 + h, z, 0.03, mat, segs=8)
    a.tube([(x0, y0 + h, z), (x1, y0 + h, z)], 0.035, top_mat or mat, segs=10)
    a.tube([(x0, y0 + h * 0.5, z), (x1, y0 + h * 0.5, z)], 0.02, mat, segs=6)
    if mesh:
        a.box(((x0 + x1) / 2, y0 + h / 2, z), (x1 - x0, h - 0.1, 0.01), "chainlink")
    if name:
        a.grind(name, [(x0, y0 + h, z), (x1, y0 + h, z)], radius=0.035, kind="rail")

# ==============================================================================================
# NEON DOWNTOWN
# ==============================================================================================
@asset("downtown_tower_a", "downtown", "building", "downtown", "Neon Downtown tower A (podium + shaft + crown, billboard mount)")
def b_tower_a(a):
    a.box((0, 3, 0), (16, 6, 16), "concrete_dark", col=True)
    a.box((0, 2.6, 0), (16.08, 3.2, 16.08), "glass_dark")
    a.box((0, 6.05, 8.05), (16, 0.12, 0.12), "neon_magenta"); a.box((0, 6.05, -8.05), (16, 0.12, 0.12), "neon_magenta")
    a.box((8.05, 6.05, 0), (0.12, 0.12, 16), "neon_magenta"); a.box((-8.05, 6.05, 0), (0.12, 0.12, 16), "neon_magenta")
    tower_block(a, 12, 12, 6, 38, neon="neon_cyan")
    tower_block(a, 9, 9, 44, 6, neon="neon_magenta", parapet=True)
    roof_units(a, 0, 51, 0, 9, 9)
    with a.at(0, 14, 6):
        billboard(a, 8, 6, "tower_a_billboard_south")
    with a.at(6, 24, 0, math.pi / 2):
        billboard(a, 6, 9, "tower_a_billboard_east", screen="holo_magenta", trim="neon_magenta")
    for sz, tag in ((1, "s"), (-1, "n")):
        a.decal(f"tower_a_podium_graffiti_{tag}", (0, 1.2, sz * 8.05), (0, 0, sz), (12, 1.6), slot="graffiti")

@asset("downtown_tower_b", "downtown", "building", "downtown", "Neon Downtown twin-shaft tower B with rooftop billboard")
def b_tower_b(a):
    a.box((0, 2.5, 0), (22, 5, 16), "concrete_dark", col=True)
    a.box((0, 2.3, 0), (22.08, 2.8, 16.08), "glass_dark")
    tower_block(a, 10, 14, 5, 35, x=-3, z=0, neon="neon_cyan")
    tower_block(a, 8, 8, 5, 47, x=5, z=2, neon="neon_magenta")
    for y in (12, 20, 28):
        a.box((1.5, y, 0), (3.0, 0.2, 6.0), "neon_cyan")
    with a.at(-3, 41, -2):
        a.box((-3.2, 1.5, 0), (0.3, 3.0, 0.3), "metal_steel"); a.box((3.2, 1.5, 0), (0.3, 3.0, 0.3), "metal_steel")
        with a.at(0, 3.0, 0):
            billboard(a, 8, 3.5, "tower_b_rooftop_billboard", standoff=0.0)
    roof_units(a, 5, 53, 2, 8, 8)
    a.decal("tower_b_podium_graffiti_s", (0, 1.0, 8.05), (0, 0, 1), (16, 1.6))

@asset("downtown_midrise_plaza", "downtown", "building", "downtown", "Mid-rise with storefront, awning, forecourt ledges")
def b_midrise(a):
    tower_block(a, 22, 16, 0, 15, neon="neon_magenta")
    a.box((0, 2.0, 8.06), (20, 3.4, 0.06), "glass_dark")
    a.box((0, 4.1, 9.0), (21, 0.25, 2.0), "metal_dark")
    a.box((0, 3.95, 9.95), (21, 0.06, 0.06), "neon_cyan")
    with a.at(0, 16.0, -2):
        a.box((-4.6, 1.2, 0), (0.25, 2.4, 0.25), "metal_steel"); a.box((4.6, 1.2, 0), (0.25, 2.4, 0.25), "metal_steel")
        with a.at(0, 2.4, 0):
            billboard(a, 10, 4, "midrise_rooftop_billboard", standoff=0.0, screen="holo_magenta", trim="neon_magenta")
    a.box((0, 0.075, 12), (22, 0.15, 8), "sidewalk", col=True)
    for x in (-7, 7):
        a.box((x, 0.4, 13), (4, 0.5, 1.2), "concrete", col=True)
        a.box((x, 0.67, 13 + 0.6), (4, 0.04, 0.04), "metal_coping")
        a.box((x, 0.67, 13 - 0.6), (4, 0.04, 0.04), "metal_coping")
        a.grind(f"planter_ledge_{'w' if x < 0 else 'e'}", [(x - 2, 0.67, 13.6), (x + 2, 0.67, 13.6)], radius=0.02, kind="ledge")
    a.decal("midrise_side_graffiti_w", (-11.05, 3.0, 0), (-1, 0, 0), (12, 4))

@asset("downtown_street_tile", "downtown", "street", "downtown", "16x16 m modular street tile (road along Z, sidewalks, curbs)")
def b_street(a):
    a.box((0, 0.025, 0), (10, 0.05, 16), "asphalt", col=True)
    for sx in (-1, 1):
        a.box((sx * 6.5, 0.1, 0), (3, 0.2, 16), "sidewalk", col=True)
        a.box((sx * 5.06, 0.1, 0), (0.12, 0.2, 16), "concrete")
        a.box((sx * 5.0, 0.2, 0), (0.04, 0.02, 16), "metal_coping")
        a.grind(f"curb_{'w' if sx < 0 else 'e'}", [(sx * 5.0, 0.2, -8), (sx * 5.0, 0.2, 8)], radius=0.0, kind="ledge")
        a.box((sx * 4.7, 0.055, 0), (0.12, 0.01, 16), "neon_cyan")
    for i in range(4):
        a.box((0, 0.055, -6 + i * 4), (0.15, 0.01, 2.0), "neon_yellow")
    a.cyl(2.5, 0.05, 0.06, 3.0, 0.4, "metal_dark", segs=16)
    a.decal("street_tile_road_decal", (0, 0.06, 0), (0, 1, 0), (8, 14), slot="road_marking")

@asset("downtown_plaza_stairs_ledge", "downtown", "skateable", "downtown", "6-stair set with twin metal handrails and hubba ledges")
def b_stairs(a):
    rise, run, n = 0.18, 0.35, 6
    H, Lr, back = rise * n, run * n, -5.1
    prof = [(back, 0.0), (0.0, 0.0)]
    for i in range(n):
        prof += [(-i * run, (i + 1) * rise), (-(i + 1) * run, (i + 1) * rise)]
    prof[-1] = (prof[-1][0], H)
    prof.append((back, H))
    # merge last step top into landing (remove duplicate interior point)
    a.extrude(prof[:-2] + [(back, H)], -3.0, 3.0, "concrete", col=True)
    hub = [(back, 0.0), (0.6, 0.0), (0.6, 0.5), (0.0, 0.5), (-Lr, H + 0.5), (back, H + 0.5)]
    for sx, tag in ((-1, "w"), (1, "e")):
        x0, x1 = (sx * 3.0, sx * 3.5) if sx > 0 else (-3.5, -3.0)
        a.extrude(hub, min(x0, x1), max(x0, x1), "concrete", col=True)
        ex = sx * 3.48
        pts = [(ex, 0.5, 0.6), (ex, 0.5, 0.0), (ex, H + 0.5, -Lr), (ex, H + 0.5, back)]
        a.tube(pts, 0.025, "metal_coping", segs=8)
        a.grind(f"hubba_ledge_{tag}", pts, radius=0.025, kind="ledge")
    for x, tag in ((-1.2, "w"), (1.2, "e")):
        top = [(x, 0.9, 0.9), (x, 0.9, 0.0), (x, H + 0.9, -Lr), (x, H + 0.9, -Lr - 1.0)]
        a.tube(top, 0.045, "metal_rail", segs=10)
        a.grind(f"handrail_{tag}", top, radius=0.045, kind="rail")
        for (px, py, pz) in ((x, 0.0, 0.6), (x, 3 * rise, -2.5 * run), (x, H, -Lr - 0.8)):
            a.cyl(px, py, py + (0.9 if pz > 0 else 0.9) + (rise * 0 if True else 0) - 0.02, pz, 0.03, "metal_steel", segs=8)
    slope = math.atan2(H, Lr)
    a.ramp("stairs_surface", "stairs", [((0, 0, 0), (0, math.cos(slope), math.sin(slope))), ((0, H, -Lr), (0, math.cos(slope), math.sin(slope)))],
           6.0, height=H, length=Lr, slopeDeg=round(math.degrees(slope), 2), ascendDir=(0, 0, -1), stepCount=n, rise=rise, run=run)
    a.decal("stairs_ledge_graffiti_e", (3.51, 0.9, -2.5), (1, 0, 0), (4, 0.8))

@asset("downtown_skybridge_segment", "downtown", "structure", "downtown", "12 m enclosed skybridge segment with grindable side rails")
def b_skybridge(a):
    a.box((0, 0.2, 0), (4, 0.4, 12), "metal_dark", col=True)
    for sx in (-1, 1):
        a.box((sx * 1.95, 0.95, 0), (0.06, 1.1, 12), "glass_dark")
        a.tube([(sx * 1.95, 1.55, -6), (sx * 1.95, 1.55, 6)], 0.04, "metal_rail", segs=10)
        a.grind(f"skybridge_rail_{'w' if sx < 0 else 'e'}", [(sx * 1.95, 1.55, -6), (sx * 1.95, 1.55, 6)], radius=0.04)
        for z in (-6, -3, 0, 3, 6):
            a.box((sx * 1.95, 1.8, z * 0.98), (0.12, 2.8, 0.12), "metal_steel")
        a.box((sx * 2.02, 0.2, 0), (0.04, 0.08, 12), "neon_cyan")
        a.box((sx * 1.6, -0.2 + 0.1, 0), (0.3, 0.2, 12), "metal_steel")
        a.decal(f"skybridge_fascia_{'w' if sx < 0 else 'e'}", (sx * 2.01, 0.2, 0), (sx, 0, 0), (11, 0.3), slot="signage")
    a.box((0, 3.25, 0), (4.3, 0.15, 12), "metal_dark")
    a.box((0, 3.15, 0), (0.1, 0.05, 12), "neon_magenta")

@asset("downtown_neon_arch", "downtown", "structure", "downtown", "Street gateway arch with neon tubes and hanging holo sign")
def b_arch(a):
    for sx in (-1, 1):
        a.box((sx * 5, 3, 0), (1, 6, 1), "concrete_dark", col=True)
        a.box((sx * 5, 3, 0.52), (0.1, 5.6, 0.04), "neon_cyan")
        a.box((sx * 5, 3, -0.52), (0.1, 5.6, 0.04), "neon_cyan")
        a.box((sx * 5, 0.35, 0), (1.6, 0.7, 1.6), "concrete", col=True)
    arc = [(5 * math.cos(math.pi * i / 24), 6 + 5 * math.sin(math.pi * i / 24), 0) for i in range(25)]
    a.tube(arc, 0.18, "neon_magenta", segs=10)
    arc2 = [(5.4 * math.cos(math.pi * i / 24), 6 + 5.4 * math.sin(math.pi * i / 24), 0) for i in range(25)]
    a.tube(arc2, 0.12, "metal_steel", segs=8)
    for x in (-2, 2):
        a.tube([(x, 8.2, 0), (x, 6 + math.sqrt(25 - x * x) - 0.15, 0)], 0.02, "metal_steel", segs=6)
    a.box((0, 7.6, 0), (5, 1.1, 0.15), "metal_dark")
    a.box((0, 7.6, 0.09), (4.8, 0.9, 0.02), "holo_screen")
    a.decal("arch_sign_face", (0, 7.6, 0.105), (0, 0, 1), (4.8, 0.9), slot="signage", graffiti=False)

@asset("downtown_monorail_segment", "downtown", "structure", "downtown", "Elevated monorail guideway on concrete T-pillars with cyan neon underside trim")
def b_monorail(a):
    span, y = 20.0, 8.0
    for z in (-span / 2 + 1.0, span / 2 - 1.0):
        a.box((0, y / 2 - 0.4, z), (1.2, y - 0.8, 1.2), "concrete", col=True)
        a.box((0, y - 0.6, z), (3.2, 0.8, 1.6), "concrete", col=True)
        a.box((0, 0.3, z), (2.0, 0.6, 2.0), "concrete_dark", col=True)
        a.decal(f"monorail_pillar_graffiti_{'n' if z < 0 else 's'}", (0, 2.2, z + 0.61), (0, 0, 1), (1.1, 3.0))
    a.box((0, y + 0.6, 0), (1.0, 1.2, span), "concrete", col=True)
    for sx in (-1, 1):
        a.box((sx * 0.52, y + 0.03, 0), (0.06, 0.06, span), "neon_cyan")
        a.box((sx * 0.3, y - 0.01, 0), (0.08, 0.02, span), "neon_cyan")
        a.box((sx * 0.62, y + 1.15, 0), (0.12, 0.12, span), "metal_steel")
        a.grind(f"monorail_beam_edge_{'w' if sx < 0 else 'e'}", [(sx * 0.5, y + 1.2, -span / 2), (sx * 0.5, y + 1.2, span / 2)], radius=0.0, kind="ledge")
    a.box((0, y + 1.25, 0), (0.3, 0.1, span), "metal_steel")

# ==============================================================================================
# HARBOR DISTRICT
# ==============================================================================================
@asset("harbor_container_20ft", "harbor", "structure", "harbor", "20 ft ISO container (teal) with large graffiti panels")
def b_c20(a):
    container(a, 6.058, "container_teal", "c20")

@asset("harbor_container_40ft", "harbor", "structure", "harbor", "40 ft ISO container (red) with large graffiti panels")
def b_c40(a):
    container(a, 12.192, "container_red", "c40")

@asset("harbor_container_skate_stack", "harbor", "structure", "harbor", "Container skate stack (red/teal/yellow) with launch ramp")
def b_stack(a):
    with a.at(0, 0, -1.25):
        container(a, 12.192, "container_red", "stack_lower_n")
    with a.at(0, 0, 1.25):
        container(a, 12.192, "container_teal", "stack_lower_s")
    with a.at(-3.0, 2.591, 0, math.pi / 2):
        container(a, 6.058, "container_yellow", "stack_top")
    H = 2.591
    z0, z1 = 2.47, 2.47 + 5.0
    a.extrude([(z0, 0.0), (z1, 0.0), (z0, H)], -4.0, 4.0, "ramp_deck", col=True)
    for x in (-4.0, 4.0):
        a.tube([(x, 0.02, z1), (x, H, z0)], 0.03, "neon_magenta", segs=8)
    s = math.atan2(H, 5.0)
    a.ramp("stack_launch_ramp", "linear", [((0, 0, z1), (0, math.cos(s), math.sin(s))), ((0, H, z0), (0, math.cos(s), math.sin(s)))], 8.0,
           height=H, length=5.0, slopeDeg=round(math.degrees(s), 2), ascendDir=(0, 0, -1))

@asset("harbor_dock_pier", "harbor", "structure", "harbor", "Timber pier deck on pilings with edge railing, bull rail and cleats")
def b_pier(a):
    top = 2.0
    for ix in (-3.4, 0, 3.4):
        for k in range(6):
            a.cyl(ix, 0.0, top - 0.3, -9 + k * 3.6, 0.25, "wood", segs=12, col=True)
    for k in range(6):
        a.box((0, top - 0.25, -9 + k * 3.6), (8, 0.2, 0.3), "wood")
    for k in range(66):
        a.box((0, top - 0.06, -9.9 + k * 0.3), (8, 0.12, 0.26), "wood")
    a.meta["colliders"].append({"type": "box", "colliderType": "Static", "center": a.T((0, top - 0.2, 0)), "size": [8, 0.4, 20], "yaw": 0.0})
    a.box((3.85, top + 0.15, 0), (0.3, 0.3, 20), "wood", col=True)
    a.grind("pier_bull_rail_e", [(3.85, top + 0.3, -10), (3.85, top + 0.3, 10)], radius=0.0, kind="ledge")
    for k in range(9):
        a.cyl(-3.9, top, top + 1.05, -10 + k * 2.5, 0.04, "metal_steel", segs=8)
    a.tube([(-3.9, top + 1.05, -10), (-3.9, top + 1.05, 10)], 0.045, "hazard_yellow", segs=10)
    a.tube([(-3.9, top + 0.55, -10), (-3.9, top + 0.55, 10)], 0.025, "metal_steel", segs=6)
    a.grind("pier_edge_railing_w", [(-3.9, top + 1.05, -10), (-3.9, top + 1.05, 10)], radius=0.045)
    for z in (-6, 0, 6):
        a.cyl(3.3, top, top + 0.3, z, 0.12, "metal_dark", segs=10)
    for z in (-10, 10):
        for x in (-3.6, 3.6):
            a.cyl(x, top, top + 1.4, z * 0.98, 0.06, "metal_steel", segs=8)
            a.box((x, top + 1.45, z * 0.98), (0.2, 0.1, 0.2), "neon_cyan")
    a.decal("pier_deck_marking", (0, top + 0.01, 8), (0, 1, 0), (6, 2.5), slot="road_marking")

@asset("harbor_warehouse_facade", "harbor", "building", "harbor", "Warehouse facade with roll-up doors, loading-dock ledge and neon sign")
def b_warehouse(a):
    a.box((0, 5, -0.3), (24, 10, 0.6), "concrete_dark", col=True)
    for x in (-12, -6, 0, 6, 12):
        a.box((x * 0.98, 5, 0.1), (0.6, 10, 0.3), "concrete")
    for x in (-8, 0, 8) if False else (-9, -3, 3, 9):
        a.box((x, 1.2 + 2.25, 0.02), (4.0, 4.5, 0.06), "steel_plate")
        for k in range(10):
            a.box((x, 1.4 + k * 0.45, 0.07), (4.0, 0.04, 0.03), "metal_dark")
    a.box((0, 0.6, 1.25), (24, 1.2, 2.5), "concrete", col=True)
    a.box((0, 1.2, 2.48), (24, 0.05, 0.05), "metal_coping")
    a.grind("loading_dock_edge", [(-12, 1.2, 2.48), (12, 1.2, 2.48)], radius=0.025, kind="ledge")
    hazard_band(a, (0, 0.3, 2.51), 24, 0.25, 0.02)
    a.box((0, 7.6, 0.06), (22, 1.6, 0.08), "glass_dark")
    a.box((0, 9.8, 0.08), (24, 0.12, 0.12), "neon_cyan")
    with a.at(0, 8.4, 0.1):
        billboard(a, 6, 1.2, "warehouse_sign", standoff=0.2, screen="holo_magenta", trim="neon_magenta")
    a.wall("warehouse_wall", (0, 5.6, 0.25), (0, 0, 1), (1, 0, 0), 23, 8.6)
    for x, tag in ((-6, "w"), (6, "e")):
        a.decal(f"warehouse_graffiti_{tag}", (x, 5.0, 0.26), (0, 0, 1), (4.5, 2.5), slot="graffiti_large")

@asset("harbor_gantry_crane", "harbor", "structure", "harbor", "Tall yellow ship-to-shore gantry crane")
def b_crane(a):
    Hh = 26.0
    for sx in (-8, 8):
        for sz in (-5, 5):
            a.box((sx, Hh / 2, sz), (1.0, Hh, 1.0), "hazard_yellow", col=True)
            a.box((sx, 0.5, sz), (1.6, 1.0, 2.0), "metal_dark")
            hazard_band(a, (sx, 2.0, sz + 0.51), 1.0, 1.0, 0.02, count=4)
        a.box((sx, 1.4, 0), (0.8, 0.8, 10), "hazard_yellow")
        a.box((sx, Hh - 0.6, 0), (1.0, 1.2, 11), "hazard_yellow")
        a.tube([(sx, 2.0, -4.5), (sx, Hh - 2, 4.5)], 0.18, "hazard_yellow", segs=8)
        a.tube([(sx, 2.0, 4.5), (sx, Hh - 2, -4.5)], 0.18, "hazard_yellow", segs=8)
    for sz in (-5, 5):
        a.box((0, Hh + 0.75, sz), (17, 1.5, 1.0), "hazard_yellow")
    for sx in (-1.5, 1.5):
        a.box((sx, Hh + 2.3, 8), (0.8, 1.6, 40), "hazard_yellow")
    a.box((0, Hh + 3.2, 8), (3.8, 0.3, 0.6), "hazard_yellow")
    a.box((0, Hh + 2.1, 16), (2.6, 1.2, 2.4), "metal_dark")
    a.tube([(0, Hh + 1.5, 16), (0, 12.0, 16)], 0.05, "metal_steel", segs=6)
    a.box((0, 11.7, 16), (2.6, 0.5, 6.1), "hazard_yellow")
    a.box((0, Hh - 0.8, 4), (2.2, 2.2, 2.4), "metal_dark")
    a.box((0, Hh - 0.8, 5.21), (2.0, 1.4, 0.02), "glass_dark")
    for x in (-8, 8):
        for z in (-5, 5):
            a.box((x, Hh + 1.65, z), (0.3, 0.3, 0.3), "neon_magenta")
    a.box((0, Hh + 3.45, 27.8), (0.3, 0.3, 0.3), "neon_magenta")
    a.decal("crane_leg_logo", (8.51, 12, -5), (1, 0, 0), (0.9, 5.0), slot="signage", graffiti=False)

@asset("harbor_seawall_barrier", "harbor", "street", "harbor", "Black/yellow hazard-striped concrete seawall barrier with steel coping")
def b_seawall(a):
    prof = [(-0.6, 0.0), (0.6, 0.0), (0.6, 0.15), (0.1, 1.1), (-0.6, 1.1)]
    a.extrude(prof, -4.0, 4.0, "concrete", col=True)
    a.tube([(-4, 1.1, 0.1), (4, 1.1, 0.1)], 0.03, "metal_coping", segs=8)
    a.grind("seawall_coping", [(-4, 1.1, 0.1), (4, 1.1, 0.1)], radius=0.03, kind="ledge")
    slope = math.atan2(0.5, 0.95)
    nrm = (0, math.sin(slope), math.cos(slope))
    for i in range(10):
        x = -4 + 0.4 + i * 0.8
        mat = "hazard_yellow" if i % 2 == 0 else "hazard_black"
        a.box((x, 0.62, 0.36 + 0.012), (0.8, 0.5, 0.02), mat, yaw=0.0)
    for x in (-3, 0, 3):
        a.box((x, 0.55, -0.66), (0.5, 0.7, 0.12), "rubber")
    a.wall("seawall_bank_face", (0, 0.62, 0.35), nrm, (1, 0, 0), 8, 1.0)
    a.decal("seawall_graffiti_back", (0, 0.6, -0.61), (0, 0, -1), (6, 0.8))

@asset("harbor_cargo_crates", "harbor", "prop", "harbor", "Cargo crate & barrel cluster")
def b_crates(a):
    def crate(c, s, yaw=0.0):
        a.box(c, s, "wood", yaw=yaw, col=True)
        with a.at(c[0], c[1], c[2], yaw):
            for yy in (-s[1] / 2 + 0.08, s[1] / 2 - 0.08):
                a.box((0, yy, 0), (s[0] + 0.02, 0.08, s[2] + 0.02), "metal_dark")
    crate((0, 0.6, 0), (1.2, 1.2, 1.2))
    crate((0.1, 1.7, 0.05), (1.0, 1.0, 1.0), 0.3)
    crate((1.7, 0.45, 0.2), (1.6, 0.9, 1.0), -0.15)
    a.box((-1.6, 0.07, 0.3), (1.2, 0.14, 1.0), "wood")
    crate((-1.6, 0.44, 0.3), (0.8, 0.6, 0.8), 0.5)
    for (x, z) in ((-0.8, 1.4), (-0.1, 1.6)):
        a.cyl(x, 0.0, 0.9, z, 0.3, "container_blue", segs=14, col=True)
        a.cyl(x, 0.3, 0.36, z, 0.305, "hazard_yellow", segs=14)
    a.grind("long_crate_edge", [a_ for a_ in []] or [(1.0, 0.9, 0.7), (2.4, 0.9, 0.5)], radius=0.0, kind="ledge")
    a.decal("crate_stencil", (0, 0.6, 0.61), (0, 0, 1), (1.0, 0.8), slot="stencil")

@asset("harbor_container_quarter_pipe", "harbor", "skateable", "harbor", "Container-backed quarter-pipe (teal steel face flush against red 40 ft container)")
def b_cqp(a):
    H = 2.591
    W = 2.438
    with a.at(0, 0, -W / 2):
        container(a, 12.192, "container_red", "cqp_backing", walls=False)
    prof, smooth, samples, zc, top_z, _ = qp_profile(H, 3.0, 0.0, lip_z=zc_lip(H, 3.0), dirn=-1)
    a.extrude(prof, -6.0, 6.0, "ramp_steel_teal", smooth=smooth, col=True)
    a.tube([(-6.0, H, 0.03), (6.0, H, 0.03)], 0.045, "metal_coping", segs=10)
    a.grind("cqp_coping", [(-6.0, H, 0.03), (6.0, H, 0.03)], radius=0.045, kind="coping")
    a.ramp("cqp_transition", "quarterPipe", samples, 12.0, height=H, radius=3.0, ascendDir=(0, 0, -1), copingSpline="cqp_coping")
    for x in (-6.0, 6.0):
        a.box((x, 0.06, zc_lip(H, 3.0) + 0.05), (0.06, 0.12, 0.1), "neon_cyan")

def zc_lip(H, R):
    return math.sqrt(R * R - (R - H) ** 2)

@asset("harbor_pier_flatbar", "harbor", "skateable", "harbor", "Yellow low flat-bar pier grind rail")
def b_flatbar(a):
    L, h = 8.0, 0.3
    a.box((0, h, 0), (0.06, 0.1, L), "hazard_yellow")
    for z in (-3.6, 0, 3.6):
        a.box((0, h / 2 - 0.02, z), (0.06, h - 0.06, 0.06), "hazard_yellow")
        a.box((0, 0.01, z), (0.35, 0.02, 0.2), "metal_dark")
    a.grind("pier_flatbar", [(0, h + 0.05, -L / 2), (0, h + 0.05, L / 2)], radius=0.03, contact=0.0, kind="flatbar")

@asset("harbor_pier07_sign", "harbor", "prop", "harbor", "Pier 07 glowing sign post")
def b_pier07(a):
    a.box((0, 0.2, 0), (0.8, 0.4, 0.8), "concrete", col=True)
    a.cyl(0, 0.4, 4.2, 0, 0.1, "metal_steel", segs=10, col=True)
    a.box((0, 3.4, 0.0), (2.4, 0.9, 0.14), "metal_dark")
    a.box((0, 3.4, 0.08), (2.2, 0.7, 0.02), "neon_amber")
    a.box((0, 3.4, -0.08), (2.2, 0.7, 0.02), "neon_amber")
    a.tube([(-1.2, 2.95, 0.1), (1.2, 2.95, 0.1), (1.2, 3.85, 0.1), (-1.2, 3.85, 0.1)], 0.025, "neon_cyan", segs=6, closed=True)
    a.box((0, 4.3, 0), (0.25, 0.2, 0.25), "neon_magenta")
    for sz in (1, -1):
        a.decal(f"pier07_sign_text_{'f' if sz > 0 else 'b'}", (0, 3.4, sz * 0.095), (0, 0, sz), (2.2, 0.7), slot="signage_text", graffiti=False)
    hazard_collar(a, ((0, 0.4, 0), (0, 1.2, 0)), 0.105)

# ==============================================================================================
# INDUSTRIAL ZONE
# ==============================================================================================
def bezier(p0, p1, p2, p3, n):
    out = []
    for i in range(n + 1):
        t = i / n; u = 1 - t
        out.append(tuple(u ** 3 * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t ** 3 * p3[k] for k in range(3)))
    return out

@asset("industrial_pipeline_rail", "industrial", "skateable", "industrial", "Sweeping curved ribbed steel pipeline grind rail with hazard collars")
def b_pipeline(a):
    r = 0.18
    pts = bezier((-9, 0.75, -3), (-3, 0.75, -6), (3, 1.15, 6), (9, 1.15, 3), max(8, int(24 / CUR["seg_div"])))
    a.tube(pts, r, "metal_steel", segs=10)
    a.grind("pipeline_rail", pts, radius=r, kind="pipe")
    T, N, B = tube_frames(pts, False)
    nP = len(pts) - 1
    for i in range(3, nP - 1, 4):
        p, t = pts[i], T[i]
        a.tube([v_sub(p, v_mul(t, 0.04)), v_add(p, v_mul(t, 0.04))], r + 0.025, "metal_dark", segs=10)
    for i in (0, nP - 1):
        hazard_collar(a, (pts[i], pts[i + 1]), r + 0.03, bands=3)
    for f in (1 / 6, 5 / 12, 7 / 12, 5 / 6):
        i = int(round(f * nP))
        p = pts[i]
        hazard_collar(a, (v_sub(p, v_mul(T[i], 0.25)), v_add(p, v_mul(T[i], 0.25))), r + 0.03, bands=3)
        a.box((p[0], (p[1] - r) / 2, p[2]), (0.22, p[1] - r, 0.22), "metal_dark", col=True)
        a.box((p[0], 0.03, p[2]), (0.6, 0.06, 0.6), "concrete_dark")
    a.cyl(-9.2, 0.0, 0.75 + 0.3, -3, 0.3, "steel_plate", segs=14, col=True)
    a.cyl(9.2, 0.0, 1.15 + 0.3, 3, 0.3, "steel_plate", segs=14, col=True)

@asset("industrial_halfpipe_bowl", "industrial", "skateable", "industrial", "Concrete half-pipe bowl with hazard-striped deck barriers and graffiti zones")
def b_bowl(a):
    H, R, Wd, flat, deck = 3.0, 3.4, 10.0, 4.0, 2.0
    a.box((0, -0.03, 0), (Wd, 0.06, flat + 2 * (zc_lip(H, R) + deck)), "concrete_bowl")
    for dirn, tag in ((-1, "n"), (1, "s")):
        lip = dirn * flat / 2
        prof, smooth, samples, zc, top_z, _ = qp_profile(H, R, deck, lip_z=lip, dirn=dirn)
        a.extrude(prof, -Wd / 2, Wd / 2, "concrete_bowl", smooth=smooth, col=True)
        a.tube([(-Wd / 2, H, top_z), (Wd / 2, H, top_z)], 0.05, "metal_coping", segs=10)
        a.grind(f"bowl_coping_{tag}", [(-Wd / 2, H, top_z), (Wd / 2, H, top_z)], radius=0.05, kind="coping")
        a.ramp(f"bowl_wall_{tag}", "quarterPipe", samples, Wd, height=H, radius=R, ascendDir=(0, 0, dirn), copingSpline=f"bowl_coping_{tag}")
        bz = top_z + dirn * (deck - 0.35)
        a.box((0, H + 0.45, bz), (Wd, 0.9, 0.4), "concrete", col=True)
        hazard_band(a, (0, H + 0.7, bz - dirn * 0.21), Wd, 0.3, 0.02)
        a.decal(f"bowl_barrier_graffiti_{tag}", (0, H + 0.35, bz - dirn * 0.21), (0, 0, -dirn), (Wd * 0.8, 0.4))
    for sx in (-1, 1):
        a.decal(f"bowl_side_graffiti_{'w' if sx < 0 else 'e'}", (sx * (Wd / 2 + 0.01), 1.5, 0), (sx, 0, 0), (12, 2.4), slot="graffiti_large")
    a.ramp("bowl_flat", "flat", [((0, 0, 0), (0, 1, 0))], Wd, length=flat)

@asset("industrial_floodlight_tower", "industrial", "prop", "industrial", "Steel truss floodlight tower with cyan/amber heads")
def b_flood(a):
    Ht = 14.0
    a.box((0, 0.3, 0), (2.2, 0.6, 2.2), "concrete", col=True)
    hb, ht = 0.8, 0.4
    legs = [(sx, sz) for sx in (-1, 1) for sz in (-1, 1)]
    for sx, sz in legs:
        a.tube([(sx * hb, 0.6, sz * hb), (sx * ht, Ht, sz * ht)], 0.06, "metal_steel", segs=8)
    def hw(y):
        return hb + (ht - hb) * (y - 0.6) / (Ht - 0.6)
    y = 0.6
    while y < Ht - 0.1:
        y2 = min(Ht, y + 1.8)
        h1, h2 = hw(y), hw(y2)
        ring = [(h1, y, h1), (-h1, y, h1), (-h1, y, -h1), (h1, y, -h1)]
        a.tube(ring, 0.03, "metal_steel", segs=6, closed=True)
        a.tube([(-h1, y, h1), (h2, y2, h2)], 0.025, "metal_steel", segs=6, caps=False)
        a.tube([(h1, y, -h1), (-h2, y2, -h2)], 0.025, "metal_steel", segs=6, caps=False)
        y = y2
    a.box((0, Ht + 0.1, 0), (2.8, 0.2, 1.2), "metal_dark")
    a.meta["colliders"].append({"type": "box", "colliderType": "Static", "center": a.T((0, Ht / 2, 0)), "size": [1.7, Ht, 1.7], "yaw": 0.0})
    for i, x in enumerate((-1.05, -0.35, 0.35, 1.05)):
        mat = "neon_cyan" if i % 2 == 0 else "neon_amber"
        a.box((x, Ht + 0.75, 0.1), (0.6, 0.9, 0.35), "metal_dark")
        a.box((x, Ht + 0.75, 0.29), (0.5, 0.75, 0.03), mat)
    a.decal("floodlight_base_stencil", (0, 0.3, 1.11), (0, 0, 1), (1.8, 0.4), slot="stencil")

@asset("industrial_catwalk_overpass", "industrial", "structure", "industrial", "Elevated steel catwalk overpass with chain-link railings and steam vent unit")
def b_catwalk(a):
    L, Wd, y = 16.0, 2.0, 5.0
    a.box((0, y - 0.1, 0), (L, 0.2, Wd), "steel_plate", col=True)
    a.box((0, y - 0.35, -0.8), (L, 0.3, 0.15), "metal_dark")
    a.box((0, y - 0.35, 0.8), (L, 0.3, 0.15), "metal_dark")
    for x in (-6.0, 6.0):
        for sz in (-1, 1):
            a.box((x, (y - 0.5) / 2, sz * 0.85), (0.3, y - 0.5, 0.3), "hazard_yellow", col=True)
        a.box((x, y - 0.6, 0), (0.35, 0.3, Wd), "metal_dark")
        a.tube([(x, 0.5, -0.85), (x, y - 0.8, 0.85)], 0.05, "metal_steel", segs=6)
        hazard_band(a, (x, 0.6, 0.0), Wd, 0.6, 0.32, axis="z", count=5)
    for sz, tag in ((-1, "n"), (1, "s")):
        railing(a, -L / 2, L / 2, sz * (Wd / 2 - 0.05), y, 1.1, name=f"catwalk_toprail_{tag}", mesh=True)
        a.box((0, y + 0.06, sz * (Wd / 2 - 0.02)), (L, 0.12, 0.03), "neon_cyan")
    a.box((0, y - 0.21, 0), (L, 0.02, 0.1), "neon_amber")
    # steam vent unit (on deck end)
    with a.at(L / 2 - 1.2, y, 0):
        a.box((0, 0.6, 0), (1.4, 1.2, 1.2), "metal_steel", col=True)
        a.cyl(-0.3, 1.2, 2.2, 0, 0.18, "metal_dark", segs=12)
        a.cyl(0.35, 1.2, 1.8, 0, 0.14, "metal_dark", segs=12)
        a.tube([(-0.3, 2.2, 0), (-0.3, 3.4, 0), (-0.25, 4.4, 0)], [0.2, 0.45, 0.75], "steam", segs=12, caps=False)
        a.box((0, 0.9, 0.61), (0.6, 0.08, 0.02), "neon_amber")
    a.decal("catwalk_fascia_n", (0, y - 0.35, -0.88), (0, 0, -1), (14, 0.25), slot="signage")
    a.decal("catwalk_fascia_s", (0, y - 0.35, 0.88), (0, 0, 1), (14, 0.25), slot="signage")

# ==============================================================================================
# ROOFTOPS DISTRICT
# ==============================================================================================
@asset("rooftop_neon_vert_ramp", "rooftops", "skateable", "rooftops", "Massive rooftop vert ramp with cyan/magenta/amber neon edge tubes and giant graffiti wall")
def b_vert(a):
    R, Hv, Wd, deck = 3.6, 4.5, 10.0, 2.5
    prof, smooth, samples, zc, top_z, H = qp_profile(Hv, R, deck, lip_z=0.0, dirn=-1, segs=18, vert_to=Hv)
    a.box((0, -0.15, top_z / 2 - 1.5), (Wd + 4, 0.3, abs(top_z) + deck + 6), "concrete_dark", col=True)
    a.extrude(prof, -Wd / 2, Wd / 2, "ramp_deck", smooth=smooth, col=True)
    a.tube([(-Wd / 2, Hv, top_z), (Wd / 2, Hv, top_z)], 0.06, "neon_cyan", segs=12)
    a.grind("vert_coping", [(-Wd / 2, Hv, top_z), (Wd / 2, Hv, top_z)], radius=0.06, kind="coping")
    a.ramp("vert_transition", "vert", samples, Wd, height=Hv, radius=R, vertExtension=round(Hv - R, 3), ascendDir=(0, 0, -1), copingSpline="vert_coping")
    for sx in (-1, 1):
        edge = [(sx * (Wd / 2 + 0.03), y, z) for z, y in prof[1:-1]]
        a.tube(edge, 0.05, "neon_magenta", segs=8)
    back = top_z - deck
    a.tube([(-Wd / 2, Hv + 0.03, back + 0.05), (Wd / 2, Hv + 0.03, back + 0.05)], 0.05, "neon_amber", segs=8)
    a.box((0, Hv + 2.0, back - 0.2), (Wd + 2, 4.0, 0.4), "concrete", col=True)
    a.box((0, Hv + 4.05, back - 0.2), (Wd + 2, 0.1, 0.45), "neon_magenta")
    a.decal("rooftop_giant_graffiti_wall", (0, Hv + 2.0, back + 0.01), (0, 0, 1), (Wd + 1.6, 3.6), slot="graffiti_giant")
    for sx in (-1, 1):
        railing(a, -1.0, 1.0, 0, 0, 1.0) if False else None
        a.cyl(sx * (Wd / 2 - 0.1), Hv, Hv + 1.0, back + 0.4, 0.035, "metal_steel", segs=8)
    a.tube([(-Wd / 2 + 0.1, Hv + 1.0, back + 0.4), (Wd / 2 - 0.1, Hv + 1.0, back + 0.4)], 0.035, "metal_steel", segs=8)

@asset("rooftop_steel_kicker", "rooftops", "skateable", "rooftops", "Angled steel-framed rooftop launch kicker with hazard-striped base")
def b_rkicker(a):
    L, Wd, H = 3.0, 2.4, 1.0
    a.extrude([(-L / 2, 0.15), (L / 2, 0.15), (-L / 2, H)], -Wd / 2, Wd / 2, "steel_plate", col=True)
    hazard_band(a, (0, 0.075, 0), Wd + 0.1, 0.15, L + 0.1, count=8)
    for sx in (-1, 1):
        x = sx * (Wd / 2 + 0.03)
        a.tube([(x, 0.15, L / 2), (x, H, -L / 2), (x, 0.15, -L / 2)], 0.04, "metal_dark", segs=8, caps=True)
        a.tube([(x, 0.15, 0.0), (x, (H + 0.15) / 2 + 0.0, 0.0)], 0.03, "metal_dark", segs=6)
        a.tube([(sx * Wd / 2, 0.16, L / 2 - 0.02), (sx * Wd / 2, H + 0.01, -L / 2)], 0.02, "neon_amber", segs=6)
    a.tube([(-Wd / 2, H, -L / 2), (Wd / 2, H, -L / 2)], 0.03, "metal_coping", segs=8)
    s = math.atan2(H - 0.15, L)
    a.ramp("rooftop_kicker_surface", "kicker", [((0, 0.15, L / 2), (0, math.cos(s), math.sin(s))), ((0, H, -L / 2), (0, math.cos(s), math.sin(s)))],
           Wd, height=H, length=L, slopeDeg=round(math.degrees(s), 2), ascendDir=(0, 0, -1), lipHeight=H)

@asset("rooftop_cable_bridge", "rooftops", "skateable", "rooftops", "Rooftop-to-rooftop narrow skybridge with twin tensioned grind cables")
def b_cable(a):
    L, Wd = 18.0, 1.2
    a.box((0, 0.06, 0), (Wd, 0.12, L), "steel_plate", col=True)
    for k in range(int(L / 0.6)):
        a.box((0, 0.13, -L / 2 + 0.3 + k * 0.6), (Wd, 0.02, 0.5), "wood")
    a.box((0, 0.0 + 0.01, 0), (0.12, 0.02, L), "neon_cyan")
    for z in (-L / 2 + 0.4, L / 2 - 0.4):
        for sx in (-1, 1):
            a.box((sx * 0.75, 1.4, z), (0.15, 2.8, 0.15), "metal_dark", col=True)
        a.box((0, 2.85, z), (1.65, 0.15, 0.15), "metal_dark")
        a.box((0, 2.98, z), (1.4, 0.1, 0.1), "neon_magenta")
    for sx, tag in ((-1, "w"), (1, "e")):
        n = 18
        cable = [(sx * 0.55, 1.05 - 0.12 * (1 - (2 * i / n - 1) ** 2), -L / 2 + 0.4 + (L - 0.8) * i / n) for i in range(n + 1)]
        a.tube(cable, 0.025, "metal_rail", segs=6)
        a.grind(f"bridge_cable_{tag}", cable, radius=0.025, kind="cable")
        main = [(sx * 0.75, 2.8 - 1.4 * (1 - (2 * i / n - 1) ** 2), -L / 2 + 0.4 + (L - 0.8) * i / n) for i in range(n + 1)]
        a.tube(main, 0.02, "metal_steel", segs=4)
        for i in range(2, n - 1, 2):
            c, m = cable[i], main[i]
            a.tube([(sx * 0.66, 0.12, c[2]), (sx * 0.75, m[1], m[2])], 0.008, "metal_steel", segs=4, caps=False)
    a.decal("bridge_deck_marking", (0, 0.15, 0), (0, 1, 0), (0.9, 16), slot="road_marking")

@asset("rooftop_water_tower", "rooftops", "prop", "rooftops", "Cylindrical rooftop water tower on steel stilts with graffiti tank panel + HVAC housing")
def b_wtower(a):
    a.box((0, 0.1, 0), (7.5, 0.2, 7.5), "concrete_dark", col=True)
    r, y0, y1 = 2.2, 5.0, 9.0
    for ang in range(4):
        t = math.pi / 4 + ang * math.pi / 2
        x, z = 1.7 * math.cos(t), 1.7 * math.sin(t)
        a.tube([(x * 1.15, 0.2, z * 1.15), (x, y0, z)], 0.1, "metal_dark", segs=8, col=True)
        a.box((x * 1.15, 0.3, z * 1.15), (0.4, 0.2, 0.4), "metal_steel")
    for yy in (1.8, 3.4):
        h = 1.7 * (1.15 - 0.15 * (yy - 0.2) / (y0 - 0.2))
        ring = [(h * math.cos(math.pi / 4 + k * math.pi / 2), yy, h * math.sin(math.pi / 4 + k * math.pi / 2)) for k in range(4)]
        a.tube(ring, 0.04, "metal_dark", segs=6, closed=True)
    a.box((0, y0 - 0.15, 0), (4.2, 0.3, 4.2), "metal_dark")
    a.tube([(0, y0, 0), (0, y1, 0)], r, "wood", segs=20, caps=True, col=True)
    nh = max(6, int(16 / CUR["seg_div"]))
    for yy in (5.6, 6.7, 7.8, 8.7):
        hoop = [(r * 1.01 * math.cos(2 * math.pi * k / nh), yy, r * 1.01 * math.sin(2 * math.pi * k / nh)) for k in range(nh)]
        a.tube(hoop, 0.03, "metal_steel", segs=4, closed=True)
    a.tube([(0, y1, 0), (0, y1 + 1.2, 0), (0, y1 + 1.5, 0)], [r * 1.05, 0.35, 0.05], "metal_dark", segs=20, caps=True)
    a.box((0, y1 + 1.55, 0), (0.12, 0.12, 0.12), "neon_magenta")
    for k in range(9):
        a.box((r + 0.25, 0.4 + k * 1.0, 0), (0.05, 0.05, 0.5), "metal_steel")
    a.tube([(r + 0.25, 0.2, -0.25), (r + 0.25, y1, -0.25)], 0.025, "metal_steel", segs=6)
    a.tube([(r + 0.25, 0.2, 0.25), (r + 0.25, y1, 0.25)], 0.025, "metal_steel", segs=6)
    a.decal("water_tank_graffiti", (0, 7.0, r + 0.02), (0, 0, 1), (3.2, 2.4), slot="graffiti_large")
    with a.at(-2.4, 0.2, -2.2):
        a.box((0, 0.8, 0), (2.4, 1.6, 1.8), "metal_steel", col=True)
        a.cyl(0.4, 1.6, 1.75, 0, 0.55, "rubber", segs=16)
        a.cyl(-0.6, 1.6, 1.7, 0, 0.3, "rubber", segs=12)
        for k in range(5):
            a.box((1.21, 0.3 + k * 0.25, 0), (0.02, 0.06, 1.5), "metal_dark")
        a.box((0, 1.2, 0.91), (1.0, 0.06, 0.02), "neon_cyan")

# ==============================================================================================
# SKATEABLE GAMEPLAY GEOMETRY (shared kit, aligned with WebDemo sim.ts)
# ==============================================================================================
@asset("rail_straight_flat", "shared", "rail", "skateable", "6 m flat rail @0.46 m (tile x3 = WebDemo RAILS[0])")
def b_rail_flat(a):
    h, L = 0.46, 6.0
    a.tube([(0, h, -L / 2), (0, h, L / 2)], 0.06, "metal_rail", segs=12)
    for z in (-2.6, 0.0, 2.6):
        a.cyl(0, 0.02, h, z, 0.04, "metal_steel", segs=8)
        a.box((0, 0.01, z), (0.25, 0.02, 0.25), "metal_dark")
    a.grind("rail", [(0, h, -L / 2), (0, h, L / 2)], radius=0.06)

@asset("rail_straight_tall", "shared", "rail", "skateable", "22 m flat rail @1.05 m (= WebDemo RAILS[2])")
def b_rail_tall(a):
    h, L = 1.05, 22.0
    a.tube([(0, h, -L / 2), (0, h, L / 2)], 0.06, "metal_rail", segs=12)
    for i in range(6):
        z = -L / 2 + 0.4 + i * (L - 0.8) / 5
        a.cyl(0, 0.02, h, z, 0.045, "metal_steel", segs=8)
        a.box((0, 0.01, z), (0.3, 0.02, 0.3), "metal_dark")
    a.grind("rail", [(0, h, -L / 2), (0, h, L / 2)], radius=0.06)

@asset("rail_stair_kinked", "shared", "rail", "skateable", "Kinked down-rail (flat-down-flat), slope matches plaza stairs")
def b_rail_kink(a):
    pts = [(0, 1.98, -3.3), (0, 1.98, -2.1), (0, 0.9, 0.0), (0, 0.9, 1.2)]
    a.tube(pts, 0.05, "metal_rail", segs=12)
    for (x, y, z) in [(0, 1.98, -3.1), (0, 1.98, -2.1), (0, 1.44, -1.05), (0, 0.9, 0.0), (0, 0.9, 1.0)]:
        a.cyl(x, 0.02, y, z, 0.035, "metal_steel", segs=8)
        a.box((x, 0.01, z), (0.22, 0.02, 0.22), "metal_dark")
    a.grind("rail", pts, radius=0.05)

@asset("rail_curved_arc", "shared", "rail", "skateable", "90 deg curved rail, R=6 m @0.55 m")
def b_rail_arc(a):
    R, h = 6.0, 0.55
    pts = [(R * math.cos(math.pi / 2 * i / 16), h, -R * math.sin(math.pi / 2 * i / 16)) for i in range(17)]
    a.tube(pts, 0.05, "metal_rail", segs=12)
    for i in (1, 5, 11, 15):
        p = pts[i]
        a.cyl(p[0], 0.02, h, p[2], 0.035, "metal_steel", segs=8)
        a.box((p[0], 0.01, p[2]), (0.22, 0.02, 0.22), "metal_dark")
    a.grind("rail", pts, radius=0.05)

@asset("rail_neon_plaza", "shared", "rail", "skateable", "16 m elevated hero neon rail @3.2 m (= WebDemo RAILS[1], kicker-fed)")
def b_rail_neon(a):
    h, L = 3.2, 16.0
    a.tube([(-L / 2, h, 0), (L / 2, h, 0)], 0.07, "metal_rail", segs=14)
    a.tube([(-L / 2 + 0.2, h - 0.15, 0), (L / 2 - 0.2, h - 0.15, 0)], 0.025, "neon_cyan", segs=8)
    for x in (-6, 0, 6):
        a.box((x, (h - 0.07) / 2, 0), (0.3, h - 0.07, 0.3), "metal_dark", col=True)
        for sz in (-1, 1):
            a.box((x, (h - 0.07) / 2, sz * 0.16), (0.06, h - 0.4, 0.02), "neon_magenta")
        a.box((x, 0.15, 0), (1.0, 0.3, 1.0), "concrete")
    a.grind("rail", [(-L / 2, h, 0), (L / 2, h, 0)], radius=0.07)

@asset("ramp_quarter_pipe", "shared", "ramp", "skateable", "Quarter pipe H=2.4 R=2.7 W=6 with deck and coping")
def b_qp(a):
    H, R, Wd, deck = 2.4, 2.7, 6.0, 1.8
    prof, smooth, samples, zc, top_z, _ = qp_profile(H, R, deck, lip_z=0.0, dirn=-1)
    a.extrude(prof, -Wd / 2, Wd / 2, "ramp_deck", smooth=smooth, col=True)
    a.tube([(-Wd / 2, H, top_z), (Wd / 2, H, top_z)], 0.04, "metal_coping", segs=10)
    a.grind("coping", [(-Wd / 2, H, top_z), (Wd / 2, H, top_z)], radius=0.04, kind="coping")
    a.box((0, H + 0.01, top_z - deck + 0.05), (Wd, 0.02, 0.1), "neon_magenta")
    for sx in (-1, 1):
        a.tube([(sx * (Wd / 2 + 0.02), y, z) for z, y in prof[1:-1]], 0.02, "neon_magenta", segs=6)
    a.ramp("transition", "quarterPipe", samples, Wd, height=H, radius=R, ascendDir=(0, 0, -1), copingSpline="coping")
    a.decal("qp_side_graffiti_e", (Wd / 2 + 0.01, 0.9, top_z - 0.3), (1, 0, 0), (2.4, 1.4))

@asset("ramp_kicker_launch", "shared", "ramp", "skateable", "Launch kicker L=12 W=7 H=3.2 (= WebDemo RAMPS[0])")
def b_kicker(a):
    L, Wd, H = 12.0, 7.0, 3.2
    a.extrude([(-L / 2, 0.0), (L / 2, 0.0), (-L / 2, H)], -Wd / 2, Wd / 2, "ramp_deck", col=True)
    for sx in (-1, 1):
        a.tube([(sx * (Wd / 2 + 0.03), 0.045, L / 2 - 0.05), (sx * (Wd / 2 + 0.03), H - 0.045, -L / 2 + 0.05)], 0.04, "neon_magenta", segs=8)
    a.box((0, 0.006, L / 2 - 0.3), (Wd, 0.012, 0.6), "metal_coping")
    a.tube([(-Wd / 2, H - 0.04, -L / 2 + 0.04), (Wd / 2, H - 0.04, -L / 2 + 0.04)], 0.04, "metal_coping", segs=8)
    s = math.atan2(H, L)
    a.ramp("kicker_surface", "linear", [((0, 0, L / 2), (0, math.cos(s), math.sin(s))), ((0, H, -L / 2), (0, math.cos(s), math.sin(s)))],
           Wd, height=H, length=L, slopeDeg=round(math.degrees(s), 2), ascendDir=(0, 0, -1), webDemo="RAMPS[0]")
    a.decal("kicker_side_e", (Wd / 2 + 0.01, 0.8, -2.5), (1, 0, 0), (5, 1.2))

@asset("ramp_funbox_rail", "shared", "ramp", "skateable", "Concrete funbox/bank with curved steel pipe rail")
def b_funbox(a):
    H, Wd = 0.9, 4.0
    prof = [(-3.25, 0.0), (3.25, 0.0), (1.5, H), (-1.5, H)]
    a.extrude(prof, -Wd / 2, Wd / 2, "concrete", col=True)
    for z in (1.5, -1.5):
        a.tube([(-Wd / 2, H, z), (Wd / 2, H, z)], 0.03, "metal_coping", segs=8)
    pts = []
    for i in range(13):
        t = i / 12
        z = 3.25 - 6.5 * t
        x = 0.9 * math.sin(math.pi * t) - 0.2
        surf = H * min(1.0, max(0.0, (3.25 - abs(z)) / 1.75))
        pts.append((x, surf + 0.35, z))
    a.tube(pts, 0.045, "metal_steel", segs=10)
    for i in (1, 4, 8, 11):
        p = pts[i]
        a.cyl(p[0], p[1] - 0.35, p[1], p[2], 0.03, "metal_dark", segs=8)
    a.grind("funbox_pipe_rail", pts, radius=0.045, kind="pipe")
    s = math.atan2(H, 1.75)
    up_n = (0, math.cos(s), math.sin(s)); dn_n = (0, math.cos(s), -math.sin(s))
    a.ramp("funbox_up", "linear", [((0, 0, 3.25), up_n), ((0, H, 1.5), up_n)], Wd, height=H, length=1.75, slopeDeg=round(math.degrees(s), 2), ascendDir=(0, 0, -1))
    a.ramp("funbox_deck", "flat", [((0, H, 1.5), (0, 1, 0)), ((0, H, -1.5), (0, 1, 0))], Wd, height=H, length=3.0)
    a.ramp("funbox_down", "linear", [((0, H, -1.5), dn_n), ((0, 0, -3.25), dn_n)], Wd, height=H, length=1.75, slopeDeg=round(math.degrees(s), 2), ascendDir=(0, 0, 1))
    for sx in (-1, 1):
        a.box((sx * (Wd / 2 + 0.01), H - 0.05, 0), (0.02, 0.06, 3.0), "neon_cyan")
        a.decal(f"funbox_side_graffiti_{'w' if sx < 0 else 'e'}", (sx * (Wd / 2 + 0.01), 0.4, 0), (sx, 0, 0), (4.0, 0.6))

@asset("ramp_spine_transfer", "shared", "ramp", "skateable", "Spine transfer: back-to-back quarter pipes H=1.8 R=2.2")
def b_spine(a):
    H, R, Wd, segs = 1.8, 2.2, 6.0, 14
    zc = zc_lip(H, R)
    pa, _, sa, _, _, _ = qp_profile(H, R, 0.0, lip_z=0.1 + zc, dirn=-1, segs=segs)
    pb, _, sb, _, _, _ = qp_profile(H, R, 0.0, lip_z=-(0.1 + zc), dirn=1, segs=segs)
    curve_a = pa[1:]
    curve_b = list(reversed(pb[1:]))
    prof = [(0.0, 0.0)] + curve_a + curve_b
    smooth = list(range(2, segs + 1)) + list(range(segs + 3, 2 * segs + 2))
    a.extrude(prof, -Wd / 2, Wd / 2, "ramp_deck", smooth=smooth, col=True)
    a.tube([(-Wd / 2, H, 0), (Wd / 2, H, 0)], 0.05, "metal_coping", segs=10)
    a.grind("spine_coping", [(-Wd / 2, H, 0), (Wd / 2, H, 0)], radius=0.05, kind="coping")
    a.ramp("spine_side_s", "quarterPipe", sa, Wd, height=H, radius=R, ascendDir=(0, 0, -1), copingSpline="spine_coping")
    a.ramp("spine_side_n", "quarterPipe", sb, Wd, height=H, radius=R, ascendDir=(0, 0, 1), copingSpline="spine_coping")
    for sx in (-1, 1):
        a.tube([(sx * (Wd / 2 + 0.02), y, z) for z, y in prof[1:]], 0.02, "neon_cyan", segs=6)

@asset("ramp_half_pipe_section", "shared", "ramp", "skateable", "Half-pipe section H=3 R=3.4 W=8, 4 m flat")
def b_halfpipe(a):
    H, R, Wd, flat, deck = 3.0, 3.4, 8.0, 4.0, 2.0
    zc = zc_lip(H, R)
    a.box((0, -0.01, 0), (Wd, 0.02, flat + 2 * (zc + deck)), "ramp_deck")
    for dirn, tag in ((-1, "n"), (1, "s")):
        prof, smooth, samples, _, top_z, _ = qp_profile(H, R, deck, lip_z=dirn * flat / 2, dirn=dirn)
        a.extrude(prof, -Wd / 2, Wd / 2, "ramp_deck", smooth=smooth, col=True)
        a.tube([(-Wd / 2, H, top_z), (Wd / 2, H, top_z)], 0.05, "metal_coping", segs=10)
        a.grind(f"coping_{tag}", [(-Wd / 2, H, top_z), (Wd / 2, H, top_z)], radius=0.05, kind="coping")
        a.ramp(f"wall_{tag}", "quarterPipe", samples, Wd, height=H, radius=R, ascendDir=(0, 0, dirn), copingSpline=f"coping_{tag}")
        bz = top_z + dirn * (deck - 0.1)
        for sx in (-1, 1):
            a.cyl(sx * (Wd / 2 - 0.1), H, H + 1.0, bz, 0.03, "metal_steel", segs=8)
        a.tube([(-Wd / 2 + 0.1, H + 1.0, bz), (Wd / 2 - 0.1, H + 1.0, bz)], 0.03, "metal_steel", segs=8)
        a.box((0, H + 0.01, top_z + dirn * 0.15), (Wd, 0.02, 0.06), "neon_cyan")
    a.ramp("flat_bottom", "flat", [((0, 0, 0), (0, 1, 0))], Wd, length=flat)

@asset("wallride_holo_billboard", "shared", "wallride", "skateable", "22 x 4.2 m holo billboard wall-ride wall (= WebDemo WALLS[0])")
def b_wr_holo(a):
    L, H, t = 22.0, 4.2, 0.5
    a.box((0, H / 2, 0), (t, H, L), "wall_panel", col=True)
    a.box((-t / 2 - 0.02, H / 2 + 0.1, 0), (0.04, H - 0.8, L - 2), "holo_screen")
    a.box((t / 2 + 0.02, H / 2 + 0.1, 0), (0.04, H - 0.8, L - 2), "concrete_dark")
    for sx in (-1, 1):
        for yy in (0.2, H - 0.1):
            a.box((sx * (t / 2 + 0.03), yy, 0), (0.06, 0.08, L), "neon_cyan")
    a.box((0, H + 0.04, 0), (t + 0.04, 0.08, L), "metal_coping")
    a.grind("wall_top_ledge", [(0, H + 0.08, -L / 2), (0, H + 0.08, L / 2)], radius=0.0, kind="ledge")
    a.wall("holo_face", (-t / 2, H / 2, 0), (-1, 0, 0), (0, 0, 1), L, H)
    a.wall("graffiti_face", (t / 2, H / 2, 0), (1, 0, 0), (0, 0, -1), L, H)
    a.decal("holo_screen_face", (-t / 2 - 0.045, H / 2 + 0.1, 0), (-1, 0, 0), (L - 2, H - 0.8), slot="billboard_screen", graffiti=False)
    a.decal("starter_graffiti_wall", (t / 2 + 0.045, H / 2 + 0.1, 0), (1, 0, 0), (L - 2, H - 0.8), slot="graffiti_large", location_id="STARTER_WALL")

@asset("wallride_concrete_bank", "shared", "wallride", "skateable", "Tall curved concrete graffiti wall-ride bank (4.5 m)")
def b_wr_bank(a):
    prof = [(-0.6, 0.0), (1.8, 0.0), (1.05, 0.7), (0.5, 1.8), (0.18, 3.0), (0.0, 4.5), (-0.6, 4.5)]
    a.extrude(prof, -5.0, 5.0, "concrete", smooth=[2, 3, 4], col=True)
    a.tube([(-5, 4.5, 0.0), (5, 4.5, 0.0)], 0.04, "metal_coping", segs=8)
    a.grind("bank_coping", [(-5, 4.5, 0.0), (5, 4.5, 0.0)], radius=0.04, kind="coping")
    n = v_norm((0, 0.18, 1.5))
    a.wall("bank_face", (0, 3.0, 0.15), n, (1, 0, 0), 10, 3.0)
    s = math.atan2(0.7, 0.75)
    a.ramp("bank_entry", "bank", [((0, 0, 1.8), (0, math.cos(s), math.sin(s))), ((0, 1.8, 0.5), v_norm((0, 0.27, 1)))], 10, height=1.8, ascendDir=(0, 0, -1))
    a.decal("bank_graffiti_face", (0, 2.6, 0.32), n, (9.0, 3.4), slot="graffiti_large")
    a.box((0, 0.02, 1.85), (10, 0.04, 0.1), "neon_magenta")

@asset("wallride_container_panel", "shared", "wallride", "skateable", "Freestanding corrugated container wall-ride panel (12.19 m)")
def b_wr_cont(a):
    L, H = 12.192, 2.591
    a.box((0, H / 2, 0), (0.2, H, L), "container_teal", col=True)
    n = 42
    for i in range(n + 1 if a.lod == 0 else 0):
        z = -L / 2 + 0.2 + i * (L - 0.4) / n
        for sx in (-1, 1):
            a.box((sx * 0.13, H / 2, z), (0.06, H - 0.3, 0.11), "container_teal")
    a.box((0, H - 0.06, 0), (0.32, 0.12, L), "metal_dark")
    a.box((0, 0.06, 0), (0.32, 0.12, L), "metal_dark")
    for z in (-L / 2 + 0.3, L / 2 - 0.3):
        a.box((0, 0.1, z), (2.0, 0.2, 0.3), "metal_dark", col=True)
        a.tube([(-0.95, 0.2, z), (0, H - 0.2, z), (0.95, 0.2, z)], 0.05, "metal_dark", segs=6)
    a.grind("panel_top_ledge", [(0, H, -L / 2), (0, H, L / 2)], radius=0.0, kind="ledge")
    a.wall("panel_face_w", (-0.16, H / 2, 0), (-1, 0, 0), (0, 0, 1), L - 0.6, H - 0.3)
    a.wall("panel_face_e", (0.16, H / 2, 0), (1, 0, 0), (0, 0, -1), L - 0.6, H - 0.3)
    a.decal("panel_graffiti_w", (-0.17, H / 2, 0), (-1, 0, 0), (10, 2.0), slot="graffiti_large")
    a.decal("panel_graffiti_e", (0.17, H / 2, 0), (1, 0, 0), (10, 2.0), slot="graffiti_large")

# ==============================================================================================
# STREET PROPS
# ==============================================================================================
@asset("prop_neon_streetlight", "shared", "prop", "props", "Neon streetlamp (6 m)")
def p_light(a):
    a.box((0, 0.2, 0), (0.5, 0.4, 0.5), "concrete", col=True)
    a.cyl(0, 0.4, 5.6, 0, 0.09, "metal_dark", segs=10, col=True)
    a.tube([(0, 5.6, 0), (0, 6.0, 0.3), (0, 6.0, 1.8)], 0.07, "metal_dark", segs=10)
    a.box((0, 5.92, 1.6), (0.35, 0.12, 0.9), "metal_dark")
    a.box((0, 5.85, 1.6), (0.25, 0.02, 0.75), "neon_cyan")
    a.cyl(0, 2.3, 2.7, 0, 0.11, "neon_magenta", segs=12)

@asset("prop_holo_kiosk", "shared", "prop", "props", "Holo info kiosk with canopy")
def p_kiosk(a):
    a.box((0, 0.05, 0), (1.4, 0.1, 1.0), "concrete")
    a.box((0, 1.1, 0), (1.2, 2.0, 0.8), "metal_dark", col=True)
    a.box((0, 1.3, 0.41), (0.9, 1.2, 0.03), "holo_screen")
    a.box((0, 2.3, 0), (1.5, 0.08, 1.1), "metal_steel")
    a.box((0, 2.25, 0.55), (1.5, 0.04, 0.04), "neon_cyan")
    a.box((0, 2.85, 0), (1.0, 0.6, 0.02), "holo_magenta")
    a.cyl(0, 2.34, 2.55, 0, 0.03, "metal_steel", segs=6)
    a.decal("kiosk_screen", (0, 1.3, 0.43), (0, 0, 1), (0.9, 1.2), slot="ui_screen", graffiti=False)

@asset("prop_grind_bench", "shared", "prop", "props", "Concrete grind bench with steel edges")
def p_bench(a):
    a.box((0, 0.225, 0), (2.4, 0.45, 0.55), "concrete", col=True)
    for sz, tag in ((-1, "n"), (1, "s")):
        a.tube([(-1.2, 0.45, sz * 0.275), (1.2, 0.45, sz * 0.275)], 0.02, "metal_coping", segs=8)
        a.grind(f"bench_edge_{tag}", [(-1.2, 0.45, sz * 0.275), (1.2, 0.45, sz * 0.275)], radius=0.02, kind="ledge")
    a.decal("bench_side", (0, 0.22, 0.28), (0, 0, 1), (2.0, 0.3))

@asset("prop_jersey_barrier", "shared", "prop", "props", "Hazard-striped jersey barrier (3 m)")
def p_jersey(a):
    prof = [(-0.305, 0.0), (0.305, 0.0), (0.305, 0.075), (0.2, 0.33), (0.075, 0.81), (-0.075, 0.81), (-0.2, 0.33), (-0.305, 0.075)]
    a.extrude(prof, -1.5, 1.5, "concrete", col=True)
    for sz in (-1, 1):
        for i in range(6):
            a.box((-1.25 + i * 0.5, 0.2, sz * 0.31), (0.5, 0.18, 0.02), "hazard_yellow" if i % 2 == 0 else "hazard_black")
    a.grind("barrier_top", [(-1.5, 0.81, 0), (1.5, 0.81, 0)], radius=0.0, kind="ledge")

@asset("prop_bollard_set", "shared", "prop", "props", "Set of 4 LED bollards")
def p_bollards(a):
    for i in range(4):
        x = -2.1 + i * 1.4
        a.box((x, 0.01, 0), (0.35, 0.02, 0.35), "metal_dark")
        a.cyl(x, 0.02, 0.85, 0, 0.11, "metal_dark", segs=12, col=True)
        a.cyl(x, 0.85, 0.92, 0, 0.115, "neon_cyan", segs=12)
        a.cyl(x, 0.3, 0.36, 0, 0.112, "hazard_yellow", segs=12)

@asset("prop_dumpster", "shared", "prop", "props", "Street dumpster")
def p_dumpster(a):
    a.box((0, 0.75, 0), (1.83, 1.2, 1.1), "container_teal", col=True)
    a.box((0, 1.38, -0.02), (1.85, 0.06, 1.12), "rubber")
    for sx in (-1, 1):
        a.box((sx * 0.94, 0.8, 0), (0.06, 0.3, 0.8), "metal_dark")
        for sz in (-1, 1):
            a.tube([(sx * 0.75 - 0.05, 0.08, sz * 0.4), (sx * 0.75 + 0.05, 0.08, sz * 0.4)], 0.08, "rubber", segs=10)
    a.grind("dumpster_lip", [(-0.9, 1.35, 0.55), (0.9, 1.35, 0.55)], radius=0.0, kind="ledge")
    a.decal("dumpster_side", (0, 0.75, 0.56), (0, 0, 1), (1.6, 0.9))

@asset("prop_vent_unit", "shared", "prop", "props", "Rooftop / alley HVAC vent unit")
def p_vent(a):
    a.box((0, 0.7, 0), (2.0, 1.2, 1.4), "metal_steel", col=True)
    a.box((0, 0.05, 0), (2.1, 0.1, 1.5), "metal_dark")
    for x in (-0.5, 0.5):
        a.cyl(x, 1.3, 1.45, 0, 0.45, "metal_dark", segs=16)
        a.cyl(x, 1.45, 1.47, 0, 0.4, "rubber", segs=16)
    for k in range(6):
        a.box((1.01, 0.3 + k * 0.15, 0), (0.02, 0.05, 1.2), "metal_dark")
    a.box((-0.8, 1.0, 0.71), (0.15, 0.06, 0.02), "neon_cyan")

@asset("prop_neon_sign_frame", "shared", "prop", "props", "Free-standing neon sign frame")
def p_sign(a):
    for sx in (-1, 1):
        a.cyl(sx * 1.6, 0.0, 3.4, 0, 0.06, "metal_steel", segs=8, col=True)
        a.box((sx * 1.6, 0.01, 0), (0.35, 0.02, 0.35), "metal_dark")
    a.box((0, 2.6, 0), (3.0, 1.4, 0.12), "metal_dark")
    a.tube([(-1.5, 1.9, 0.07), (1.5, 1.9, 0.07), (1.5, 3.3, 0.07), (-1.5, 3.3, 0.07)], 0.03, "neon_magenta", segs=6, closed=True)
    a.decal("sign_face", (0, 2.6, 0.065), (0, 0, 1), (2.8, 1.2), slot="signage_text", graffiti=False)

@asset("prop_vertical_neon_sign", "downtown", "prop", "props", "Vertical Japanese/English neon blade sign")
def p_vsign(a):
    a.box((0, 0.15, 0), (0.6, 0.3, 0.6), "concrete", col=True)
    a.cyl(0, 0.3, 3.0, 0, 0.08, "metal_steel", segs=8, col=True)
    a.box((0, 5.0, 0), (0.9, 4.2, 0.18), "metal_dark")
    for sz in (1, -1):
        a.box((0, 5.0, sz * 0.1), (0.7, 3.9, 0.02), "holo_magenta" if sz > 0 else "holo_screen")
        a.decal(f"vsign_text_{'f' if sz > 0 else 'b'}", (0, 5.0, sz * 0.115), (0, 0, sz), (0.7, 3.9), slot="signage_text_vertical", graffiti=False)
    a.tube([(-0.45, 2.9, 0.1), (0.45, 2.9, 0.1), (0.45, 7.1, 0.1), (-0.45, 7.1, 0.1)], 0.025, "neon_cyan", segs=6, closed=True)
    a.tube([(-0.45, 2.9, -0.1), (0.45, 2.9, -0.1), (0.45, 7.1, -0.1), (-0.45, 7.1, -0.1)], 0.025, "neon_magenta", segs=6, closed=True)

@asset("prop_vending_machine_pair", "downtown", "prop", "props", "Side-by-side cyan & magenta glowing vending machines")
def p_vending(a):
    for x, face, trim in ((-0.52, "holo_screen", "neon_cyan"), (0.52, "holo_magenta", "neon_magenta")):
        a.box((x, 0.95, 0), (1.0, 1.9, 0.8), "metal_dark", col=True)
        a.box((x - 0.1, 1.15, 0.41), (0.7, 1.3, 0.02), face)
        a.box((x + 0.36, 1.1, 0.41), (0.16, 0.5, 0.02), "metal_steel")
        a.box((x, 0.25, 0.41), (0.8, 0.2, 0.02), "rubber")
        a.box((x, 1.88, 0.41), (1.0, 0.06, 0.03), trim)
        a.decal(f"vending_face_{'c' if x < 0 else 'm'}", (x - 0.1, 1.15, 0.425), (0, 0, 1), (0.7, 1.3), slot="vending_art", graffiti=False)

@asset("prop_harbor_cleat_post", "harbor", "prop", "props", "Mooring cleat / bollard post")
def p_cleat(a):
    a.box((0, 0.025, 0), (0.6, 0.05, 0.6), "metal_dark")
    a.cyl(0, 0.05, 0.55, 0, 0.18, "metal_dark", segs=14, col=True)
    a.cyl(0, 0.55, 0.63, 0, 0.24, "metal_dark", segs=14)
    a.tube([(-0.35, 0.45, 0), (0.35, 0.45, 0)], 0.06, "metal_dark", segs=10)
    a.cyl(0, 0.2, 0.28, 0, 0.185, "hazard_yellow", segs=14)

# ==============================================================================================
# NIGHT MARKET (v1.3 2D modular kit - snap 4 m)
# ==============================================================================================
def lantern(a, x, y, z, r=0.2, mat="lantern_red"):
    a.tube([(x, y + 0.3, z), (x, y + 0.22, z), (x, y, z), (x, y - 0.22, z), (x, y - 0.3, z)], [0.04, r * 0.75, r, r * 0.75, 0.04], mat, segs=8, caps=True)
    a.tube([(x, y + 0.3, z), (x, y + 0.36, z)], 0.04, "metal_dark", segs=4)

@asset("nightmarket_stall_module", "nightmarket", "prop", "nightmarket", "Night-Market modular food stall (4 x 3 m snap module) with canopy, lanterns, signage")
def nm_stall(a):
    W, D = 3.9, 2.9
    a.box((0, 0.5, 0.6), (W - 0.2, 1.0, 0.7), "wood", col=True)
    a.box((0, 1.03, 0.6), (W - 0.1, 0.06, 0.8), "metal_steel")
    a.grind("stall_counter_edge", [(-W / 2 + 0.05, 1.06, 1.0), (W / 2 - 0.05, 1.06, 1.0)], radius=0.0, kind="ledge")
    a.box((0, 1.3, -D / 2 + 0.05), (W, 2.6, 0.1), "building_shell", col=True)
    for sx in (-1, 1):
        for sz in (-1, 1):
            a.box((sx * (W / 2 - 0.06), 1.3, sz * (D / 2 - 0.06)), (0.1, 2.6, 0.1), "metal_dark")
    a.box((0, 2.7, 0.15), (W + 0.3, 0.08, D + 0.6), "fabric_canopy")
    a.box((0, 2.6, D / 2 + 0.44), (W + 0.3, 0.2, 0.04), "neon_amber")
    a.box((0, 3.05, D / 2 - 0.2), (2.4, 0.6, 0.08), "metal_dark")
    a.box((0, 3.05, D / 2 - 0.15), (2.2, 0.45, 0.02), "holo_magenta")
    a.decal("stall_sign", (0, 3.05, D / 2 - 0.135), (0, 0, 1), (2.2, 0.45), slot="signage_text", graffiti=False)
    a.decal("stall_counter_front", (0, 0.5, 0.96), (0, 0, 1), (3.4, 0.8), slot="vending_art")
    for i in range(4):
        lantern(a, -1.35 + i * 0.9, 2.25, D / 2 + 0.3)

@asset("nightmarket_lantern_arch", "nightmarket", "structure", "nightmarket", "Night-Market lantern gateway arch (8 m snap) with hanging lanterns and neon sign")
def nm_arch(a):
    for sx in (-1, 1):
        a.box((sx * 3.5, 2.6, 0), (0.4, 5.2, 0.4), "fabric_canopy", col=True)
        a.box((sx * 3.5, 0.2, 0), (0.8, 0.4, 0.8), "concrete", col=True)
    a.box((0, 5.3, 0), (8.4, 0.35, 0.5), "fabric_canopy")
    a.box((0, 4.7, 0), (7.4, 0.25, 0.3), "wood")
    a.box((0, 5.75, 0), (3.0, 0.6, 0.12), "metal_dark")
    a.box((0, 5.75, 0.07), (2.8, 0.45, 0.02), "neon_amber")
    a.decal("arch_sign", (0, 5.75, 0.085), (0, 0, 1), (2.8, 0.45), slot="signage_text", graffiti=False)
    n = 7
    for i in range(n):
        x = -3.0 + 6.0 * i / (n - 1)
        sag = 4.55 - 0.25 * (1 - (x / 3.0) ** 2)
        lantern(a, x, sag - 0.35, 0.0, mat="lantern_red" if i % 2 == 0 else "neon_amber")
    a.tube([(-3.3, 4.55, 0.0)] + [(-3.0 + 6.0 * i / 8, 4.55 - 0.25 * (1 - ((-3.0 + 6.0 * i / 8) / 3.0) ** 2), 0.0) for i in range(9)] + [(3.3, 4.55, 0.0)], 0.012, "metal_dark", segs=4)

# ----------------------------------------------------------------------------------------------
# GPU-instancing trim atlas (v1.3 2D: repeated props <= 2 materials)
# Every palette material gets a 32 px swatch in an 8x8 grid (256 px). Atlas assets collapse to
#   kit_trim_atlas      (opaque PBR: baseColor + metallicRoughness swatches)
#   kit_emissive_atlas  (neon / holo / glowing rails: baseColor + emissive swatches)
# Pod 2 can replace the PNGs with a painted trim sheet / signage atlas using the same swatch rects.
# ----------------------------------------------------------------------------------------------
import zlib
ATLAS_GRID, ATLAS_CELL = 8, 32
ATLAS_SIZE = ATLAS_GRID * ATLAS_CELL
ATLAS_ORDER = list(PALETTE.keys())
ATLAS_EMISSIVE_STRENGTH = 4.0
ATLAS_CATEGORIES = {"prop", "street", "rail"}
ATLAS_EXTRA_IDS = {"harbor_container_20ft", "harbor_container_40ft", "wallride_container_panel", "nightmarket_lantern_arch"}

def is_emissive_mat(m):
    return PALETTE[m]["emissiveIntensity"] >= 0.5

def atlas_uv(m):
    i = ATLAS_ORDER.index(m)
    return ((i % ATLAS_GRID + 0.5) / ATLAS_GRID, (i // ATLAS_GRID + 0.5) / ATLAS_GRID)

def lin_to_srgb8(c):
    c = max(0.0, min(1.0, c))
    v = c * 12.92 if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055
    return int(round(v * 255))

def png_bytes(w, h, pixel_fn):
    rows = bytearray()
    for y in range(h):
        rows.append(0)
        for x in range(w):
            rows.extend(pixel_fn(x, y))
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(bytes(rows), 9)) + chunk(b"IEND", b"")

def _swatch(x, y):
    i = (y // ATLAS_CELL) * ATLAS_GRID + (x // ATLAS_CELL)
    return PALETTE[ATLAS_ORDER[i]] if i < len(ATLAS_ORDER) else None

def _px_base(x, y):
    m = _swatch(x, y)
    if not m: return (0, 0, 0, 255)
    c = m["color"]; return ((c >> 16) & 255, (c >> 8) & 255, c & 255, 255)

def _px_mr(x, y):
    m = _swatch(x, y)
    if not m: return (255, 255, 0, 255)
    return (255, int(round(m["roughness"] * 255)), int(round(m["metalness"] * 255)), 255)

def _px_em(x, y):
    m = _swatch(x, y)
    if not m or m["emissiveIntensity"] <= 0: return (0, 0, 0, 255)
    k = min(1.0, m["emissiveIntensity"] / ATLAS_EMISSIVE_STRENGTH)
    return tuple(lin_to_srgb8(c * k) for c in hex_lin(m["emissive"])) + (255,)

ATLAS_PNGS = {}
def atlas_pngs():
    if not ATLAS_PNGS:
        ATLAS_PNGS["base"] = png_bytes(ATLAS_SIZE, ATLAS_SIZE, _px_base)
        ATLAS_PNGS["mr"] = png_bytes(ATLAS_SIZE, ATLAS_SIZE, _px_mr)
        ATLAS_PNGS["emissive"] = png_bytes(ATLAS_SIZE, ATLAS_SIZE, _px_em)
    return ATLAS_PNGS

def atlasize(prims):
    out = {}
    for m, g in prims.items():
        if not g["i"]:
            continue
        key = "kit_emissive_atlas" if is_emissive_mat(m) else "kit_trim_atlas"
        o = out.setdefault(key, {"p": [], "n": [], "uv": [], "i": []})
        base = len(o["p"]); uv = atlas_uv(m)
        o["p"].extend(g["p"]); o["n"].extend(g["n"]); o["uv"].extend([uv] * len(g["p"]))
        o["i"].extend(i + base for i in g["i"])
    return out

def atlas_materials_json(names, tex_index):
    out = []
    for n in names:
        if n == "kit_trim_atlas":
            out.append({"name": n, "pbrMetallicRoughness": {"baseColorTexture": {"index": tex_index["base"]}, "metallicRoughnessTexture": {"index": tex_index["mr"]},
                        "metallicFactor": 1.0, "roughnessFactor": 1.0}, "extras": {"cyberskateHook": "cyberskate.mat.kit_trim_atlas"}})
        else:
            out.append({"name": n, "pbrMetallicRoughness": {"baseColorTexture": {"index": tex_index["base"]}, "metallicFactor": 0.0, "roughnessFactor": 0.35},
                        "emissiveTexture": {"index": tex_index["emissive"]}, "emissiveFactor": [1.0, 1.0, 1.0],
                        "extensions": {"KHR_materials_emissive_strength": {"emissiveStrength": ATLAS_EMISSIVE_STRENGTH}},
                        "extras": {"cyberskateHook": "cyberskate.mat.kit_emissive_atlas"}})
    return out

# ----------------------------------------------------------------------------------------------
# glTF writer
# ----------------------------------------------------------------------------------------------
def gltf_material(name):
    m = PALETTE[name]
    base = hex_lin(m["color"]) + [m["opacity"]]
    out = {"name": name, "pbrMetallicRoughness": {"baseColorFactor": base, "metallicFactor": m["metalness"], "roughnessFactor": m["roughness"]},
           "extras": {"cyberskateHook": m["hook"]}}
    ei = m["emissiveIntensity"]
    if ei > 0:
        e = hex_lin(m["emissive"])
        if ei <= 1.0:
            out["emissiveFactor"] = [round(c * ei, 6) for c in e]
        else:
            out["emissiveFactor"] = e
            out["extensions"] = {"KHR_materials_emissive_strength": {"emissiveStrength": ei}}
    if m["opacity"] < 1.0:
        out["alphaMode"] = "BLEND"
    if m["doubleSided"]:
        out["doubleSided"] = True
    return out

def rnd(o, nd=5):
    if isinstance(o, float):
        r = round(o, nd)
        return 0.0 if r == 0 else r
    if isinstance(o, (list, tuple)):
        return [rnd(x, nd) for x in o]
    if isinstance(o, dict):
        return {k: rnd(v, nd) for k, v in o.items()}
    return o

def write_glb(a, path, atlas=False, lod=0):
    bin_ = bytearray()
    views, accs, prims, mats = [], [], [], []
    uses_strength = False
    def view(data, target):
        while len(bin_) % 4:
            bin_.append(0)
        off = len(bin_)
        bin_.extend(data)
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(data), "target": target})
        return len(views) - 1
    prims_src = atlasize(a.mesh.prims) if atlas else a.mesh.prims
    extra_doc = {}
    if atlas:
        pngs = atlas_pngs()
        tex_index, images, textures = {}, [], []
        for k in ("base", "mr", "emissive"):
            images.append({"name": f"kit_atlas_{k}", "mimeType": "image/png", "bufferView": None, "_data": pngs[k]})
        names = list(prims_src.keys())
        atlas_mats = atlas_materials_json(names, {"base": 0, "mr": 1, "emissive": 2})
    for mat, g in prims_src.items():
        if not g["i"]:
            continue
        mi = len(mats)
        gm = atlas_mats[names.index(mat)] if atlas else gltf_material(mat)
        if "extensions" in gm:
            uses_strength = True
        mats.append(gm)
        cnt = len(g["p"])
        flat_p = [c for p in g["p"] for c in p]
        flat_n = [c for n in g["n"] for c in n]
        flat_uv = [c for uv in g["uv"] for c in uv]
        vp = view(struct.pack(f"<{len(flat_p)}f", *flat_p), 34962)
        vn = view(struct.pack(f"<{len(flat_n)}f", *flat_n), 34962)
        vu = view(struct.pack(f"<{len(flat_uv)}f", *flat_uv), 34962)
        big = cnt > 65535
        vi = view(struct.pack(f"<{len(g['i'])}{'I' if big else 'H'}", *g["i"]), 34963)
        pmin = [min(p[k] for p in g["p"]) for k in range(3)]
        pmax = [max(p[k] for p in g["p"]) for k in range(3)]
        # min/max must bound the float32-rounded values
        f32 = lambda x: struct.unpack("<f", struct.pack("<f", x))[0]
        accs.append({"bufferView": vp, "componentType": 5126, "count": cnt, "type": "VEC3", "min": [f32(x) for x in pmin], "max": [f32(x) for x in pmax]})
        accs.append({"bufferView": vn, "componentType": 5126, "count": cnt, "type": "VEC3"})
        accs.append({"bufferView": vu, "componentType": 5126, "count": cnt, "type": "VEC2"})
        accs.append({"bufferView": vi, "componentType": 5125 if big else 5123, "count": len(g["i"]), "type": "SCALAR"})
        b = len(accs) - 4
        prims.append({"attributes": {"POSITION": b, "NORMAL": b + 1, "TEXCOORD_0": b + 2}, "indices": b + 3, "material": mi, "mode": 4})
    if atlas:
        for im in images:
            d = im.pop("_data")
            while len(bin_) % 4:
                bin_.append(0)
            off = len(bin_); bin_.extend(d)
            views.append({"buffer": 0, "byteOffset": off, "byteLength": len(d)})
            im["bufferView"] = len(views) - 1
        extra_doc = {"images": images, "samplers": [{"magFilter": 9728, "minFilter": 9984, "wrapS": 33071, "wrapT": 33071}],
                     "textures": [{"source": i, "sampler": 0} for i in range(3)]}
    while len(bin_) % 4:
        bin_.append(0)
    node_extras = {"cyberskate": rnd(dict(a.meta, assetId=a.id, district=a.district, category=a.category))} if lod == 0 else {"cyberskateLod": lod, "assetId": a.id}
    doc = {
        "asset": {"version": "2.0", "generator": f"CyberSkate Pod3 build_environment_models.py v{GENERATOR_VERSION}",
                  "extras": {"units": "meters", "upAxis": "Y", "pivot": "base-center"}},
        "scene": 0,
        "scenes": [{"name": a.id, "nodes": [0]}],
        "nodes": [{"name": a.id if lod == 0 else f"{a.id}_lod{lod}", "mesh": 0, "extras": node_extras}],
        "meshes": [{"name": a.id if lod == 0 else f"{a.id}_lod{lod}", "primitives": prims}],
        "materials": mats,
        "accessors": accs,
        "bufferViews": views,
        "buffers": [{"byteLength": len(bin_)}],
    }
    doc.update(extra_doc)
    if uses_strength:
        doc["extensionsUsed"] = ["KHR_materials_emissive_strength"]
    js = json.dumps(doc, separators=(",", ":")).encode("utf-8")
    while len(js) % 4:
        js += b" "
    total = 12 + 8 + len(js) + 8 + len(bin_)
    out = struct.pack("<III", 0x46546C67, 2, total) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(bin_), 0x004E4942) + bytes(bin_)
    path.write_bytes(out)
    return len(out)

# ----------------------------------------------------------------------------------------------
# validator (independent re-parse of the written file)
# ----------------------------------------------------------------------------------------------
COMP = {5126: ("f", 4), 5123: ("H", 2), 5125: ("I", 4)}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}

def validate_glb(path, check_pivot=True):
    errs, warns = [], []
    data = path.read_bytes()
    if len(data) < 28:
        return {"ok": False, "errors": ["file too small"]}
    magic, ver, length = struct.unpack_from("<III", data, 0)
    if magic != 0x46546C67: errs.append("bad magic")
    if ver != 2: errs.append("version != 2")
    if length != len(data): errs.append("header length mismatch")
    jl, jt = struct.unpack_from("<II", data, 12)
    if jt != 0x4E4F534A: errs.append("chunk0 not JSON")
    if jl % 4: errs.append("JSON chunk not 4-byte aligned")
    doc = json.loads(data[20:20 + jl].decode("utf-8"))
    bo = 20 + jl
    bl, bt = struct.unpack_from("<II", data, bo)
    if bt != 0x004E4942: errs.append("chunk1 not BIN")
    if bl % 4: errs.append("BIN chunk not 4-byte aligned")
    if bo + 8 + bl != len(data): errs.append("chunk sizes do not sum to file length")
    binc = data[bo + 8: bo + 8 + bl]
    if doc.get("asset", {}).get("version") != "2.0": errs.append("asset.version != 2.0")
    if doc["buffers"][0]["byteLength"] != bl: errs.append("buffer byteLength mismatch")
    def read(ai):
        acc = doc["accessors"][ai]; bv = doc["bufferViews"][acc["bufferView"]]
        fmt, size = COMP[acc["componentType"]]
        n = acc["count"] * NCOMP[acc["type"]]
        if bv["byteOffset"] % 4: errs.append("bufferView misaligned")
        if bv["byteOffset"] + bv["byteLength"] > bl or n * size > bv["byteLength"]: errs.append("accessor out of range")
        vals = struct.unpack_from(f"<{n}{fmt}", binc, bv["byteOffset"] + acc.get("byteOffset", 0))
        k = NCOMP[acc["type"]]
        return acc, [vals[i:i + k] for i in range(0, n, k)]
    tris = 0
    bmin = [math.inf] * 3; bmax = [-math.inf] * 3
    degenerate = 0
    for pr in doc["meshes"][0]["primitives"]:
        acc, P = read(pr["attributes"]["POSITION"])
        _, N = read(pr["attributes"]["NORMAL"])
        _, UV = read(pr["attributes"]["TEXCOORD_0"])
        _, I = read(pr["indices"])
        I = [i[0] for i in I]
        if not (len(P) == len(N) == len(UV)): errs.append("attribute count mismatch")
        for p in P:
            if not all(math.isfinite(c) for c in p): errs.append("non-finite position"); break
            for k in range(3):
                bmin[k] = min(bmin[k], p[k]); bmax[k] = max(bmax[k], p[k])
        for n in N:
            if not all(math.isfinite(c) for c in n) or abs(math.sqrt(sum(c * c for c in n)) - 1) > 1e-3:
                errs.append("bad normal"); break
        for uv in UV:
            if not all(math.isfinite(c) for c in uv): errs.append("non-finite uv"); break
        pm = [min(p[k] for p in P) for k in range(3)]; px = [max(p[k] for p in P) for k in range(3)]
        if any(abs(pm[k] - acc["min"][k]) > 1e-5 or abs(px[k] - acc["max"][k]) > 1e-5 for k in range(3)): errs.append("accessor min/max mismatch")
        if len(I) % 3 or not I: errs.append("bad index count")
        if I and max(I) >= len(P): errs.append("index out of range")
        tris += len(I) // 3
        for t in range(0, len(I), 3):
            a_, b_, c_ = P[I[t]], P[I[t + 1]], P[I[t + 2]]
            if v_len(v_cross(v_sub(b_, a_), v_sub(c_, a_))) < 1e-10:
                degenerate += 1
        if pr["material"] >= len(doc["materials"]): errs.append("material index out of range")
    if tris == 0: errs.append("zero triangles")
    for im in doc.get("images", []):
        bv = doc["bufferViews"][im["bufferView"]]
        if binc[bv["byteOffset"]:bv["byteOffset"] + 8] != b"\x89PNG\r\n\x1a\n": errs.append("embedded image is not PNG")
    if len(doc["materials"]) == 0: errs.append("no materials")
    if not check_pivot:
        pass
    elif abs(bmin[1]) > 1e-4: errs.append(f"pivot: bbox min Y = {bmin[1]:.5f} (expected 0)")
    if check_pivot and (abs(bmin[0] + bmax[0]) > 2e-3 or abs(bmin[2] + bmax[2]) > 2e-3): errs.append("pivot: bbox not XZ-centred")
    if degenerate:
        warns.append(f"{degenerate} degenerate triangles")
    return {"ok": not errs, "errors": sorted(set(errs)), "warnings": warns, "triangles": tris, "bboxMin": bmin, "bboxMax": bmax,
            "primitives": len(doc["meshes"][0]["primitives"]), "materials": len(doc["materials"]), "bytes": len(data)}

# ----------------------------------------------------------------------------------------------
# main
# ----------------------------------------------------------------------------------------------
WEBDEMO_ALIGNMENT = {
    "RAILS[0]": {"asset": "rail_straight_flat", "placement": "3 tiles at x=-8, z=-9/-15/-21 (rail y=0.46, z -6..-24)"},
    "RAILS[1]": {"asset": "rail_neon_plaza", "placement": "x=0,z=-30 (rail along X -8..8, y=3.2), fed by RAMPS[0]"},
    "RAILS[2]": {"asset": "rail_straight_tall", "placement": "x=18, z=5 (rail along Z -6..16, y=1.05)"},
    "RAMPS[0]": {"asset": "ramp_kicker_launch", "placement": "x=0,z=-20, rotationY=0 (ascends toward -Z to 3.2 m)"},
    "RAMPS[1]": {"asset": "ramp_kicker_launch", "placement": "x=-16,z=8, rotationY=PI/2, scale=(6/7, 2.2/3.2, 10/12)"},
    "WALLS[0]": {"asset": "wallride_holo_billboard", "placement": "x=11,z=0, rotationY=0 (22 m along Z, 4.2 m tall)"},
}

BUDGETS = {  # VISION_AND_SPECS.md v1.3 2D
    "street_prop":      {"lod0_max": 2000, "lod0_target": 1500, "lod1_max": 400, "lod2": False},
    "modular_building": {"lod0_max": 6000, "lod0_target": 4000, "lod1_max": 1000, "lod2": True, "lod2_max": 300},
    "rail_ramp":        {"lod0_max": 1500, "lod0_target": 1500, "lod1_max": 600, "lod2": False},
}
BUDGET_CLASS = {"prop": "street_prop", "street": "street_prop", "building": "modular_building", "structure": "modular_building",
                "rail": "rail_ramp", "ramp": "rail_ramp", "wallride": "rail_ramp", "skateable": "rail_ramp"}
LOD1_STEPS = [(0.02, 2.0), (0.04, 2.0), (0.06, 3.0), (0.10, 3.0), (0.15, 4.0), (0.25, 6.0), (0.35, 8.0)]
LOD2_STEPS = [(0.12, 4.0), (0.20, 6.0), (0.30, 8.0), (0.45, 12.0), (0.6, 16.0)]
LOD_SWITCH_M = {"street_prop": [0, 25, None], "rail_ramp": [0, 35, None], "modular_building": [0, 60, 160]}
SNAP_BY_CATEGORY = {"building": 8, "structure": 4, "street": 4, "rail": 2, "ramp": 2, "wallride": 2, "skateable": 2, "prop": 1}
SNAP_OVERRIDE = {"downtown_tower_a": 16, "downtown_tower_b": 16, "downtown_midrise_plaza": 8, "downtown_street_tile": 16,
                 "harbor_container_20ft": 2, "harbor_container_40ft": 2, "harbor_container_skate_stack": 4, "nightmarket_stall_module": 4,
                 "nightmarket_lantern_arch": 8, "harbor_gantry_crane": 8, "harbor_warehouse_facade": 8, "industrial_catwalk_overpass": 8,
                 "industrial_halfpipe_bowl": 4, "rooftop_neon_vert_ramp": 4, "downtown_monorail_segment": 4}
KIT_GRIDS = {
    "downtown":    {"block_m": 16, "street_tile_m": 16, "building_snap_m": 8, "tower_snap_m": 16, "prop_snap_m": 1, "skate_snap_m": 2},
    "harbor":      {"block_m": 16, "structure_snap_m": 4, "container_row_pitch_m": 2.5, "container_stack_height_m": 2.591, "prop_snap_m": 1},
    "industrial":  {"block_m": 16, "structure_snap_m": 8, "skate_snap_m": 4, "prop_snap_m": 1},
    "rooftops":    {"roof_slab_m": 8, "skate_snap_m": 4, "prop_snap_m": 1, "bridge_span_m": 18},
    "nightmarket": {"stall_module_m": 4, "arch_span_m": 8, "aisle_width_m": 4},
    "shared":      {"rail_ramp_snap_m": 2, "prop_snap_m": 1},
}

def build_asset(spec, lod=0, drop_frac=0.0, seg_div=1.0, ref_diag=1.0, off=None):
    aid, district, category, module, title, fn = spec
    CUR["lod"], CUR["seg_div"] = lod, seg_div
    try:
        a = Asset(aid, district, category, module, title, lod=lod, drop_frac=drop_frac, seg_div=seg_div, ref_diag=ref_diag)
        fn(a)
        a.finalize(off)
    finally:
        CUR["lod"], CUR["seg_div"] = 0, 1.0
    return a

def instancing_group(aid, district, category, atlas):
    if atlas:
        grp = "containers" if "container" in aid else ("nightmarket" if district == "nightmarket" else category + "s")
        return f"inst_{grp}_atlas"
    if category in ("ramp", "wallride", "skateable", "rail"):
        return f"skate_{district}_{category}s"
    return f"static_{district}_{category}s"

def main():
    GLB_DIR.mkdir(parents=True, exist_ok=True)
    THREE_DIR.mkdir(parents=True, exist_ok=True)
    TEX_DIR.mkdir(parents=True, exist_ok=True)
    for k, d in atlas_pngs().items():
        (TEX_DIR / {"base": "kit_trim_atlas_basecolor.png", "mr": "kit_trim_atlas_metal_rough.png", "emissive": "kit_emissive_atlas_emissive.png"}[k]).write_bytes(d)
    assets, recipes, report, model_entries = [], {}, [], []
    ok_all = True
    budget_flags = []
    for spec in REGISTRY:
        aid, district, category, module, title, fn = spec
        a = build_asset(spec)
        atlas = category in ATLAS_CATEGORIES or aid in ATLAS_EXTRA_IDS
        bclass = BUDGET_CLASS[category]
        budget = BUDGETS[bclass]
        path = GLB_DIR / f"{aid}.glb"
        nbytes = write_glb(a, path, atlas=atlas)
        v = validate_glb(path)
        if v["triangles"] != a.tris:
            v["ok"] = False; v["errors"].append("triangle count mismatch")
        ok_all &= v["ok"]
        report.append((aid, 0, v))
        diag = v_len(v_sub(tuple(a.bmax), tuple(a.bmin)))
        lods = [{"level": 0, "path": f"environment/glb/{aid}.glb", "tri_count": a.tris, "switch_distance_m": 0, "bytes": nbytes}]
        lod_ops = {}
        plan = [(1, LOD1_STEPS, budget["lod1_max"])]
        if budget.get("lod2"):
            plan.append((2, LOD2_STEPS, budget["lod2_max"]))
        prev_tris = a.tris
        for level, steps, maxt in plan:
            chosen = None
            for frac, div in steps:
                la = build_asset(spec, lod=level, drop_frac=frac, seg_div=div, ref_diag=diag, off=a.offset)
                chosen = (la, frac, div)
                if la.tris <= maxt and la.tris < prev_tris:
                    break
            la, frac, div = chosen
            lp = GLB_DIR / f"{aid}_lod{level}.glb"
            lb = write_glb(la, lp, atlas=atlas, lod=level)
            lv = validate_glb(lp, check_pivot=False)
            if lv["triangles"] != la.tris:
                lv["ok"] = False; lv["errors"].append("triangle count mismatch")
            ok_all &= lv["ok"]
            report.append((aid, level, lv))
            within = la.tris <= maxt
            if not within:
                budget_flags.append(f"{aid} LOD{level} {la.tris} > {maxt}")
            lods.append({"level": level, "path": f"environment/glb/{aid}_lod{level}.glb", "tri_count": la.tris,
                         "switch_distance_m": LOD_SWITCH_M[bclass][level], "bytes": lb, "drop_fraction": frac, "segment_divisor": div,
                         "within_budget": within, "role": "silhouette" if level == 2 else "reduced"})
            lod_ops[str(level)] = la.ops
            prev_tris = la.tris
        within0 = a.tris <= budget["lod0_max"]
        if not within0:
            budget_flags.append(f"{aid} LOD0 {a.tris} > {budget['lod0_max']}")
        mats = [m for m, g in a.mesh.prims.items() if g["i"]]
        glb_mats = sorted(atlasize(a.mesh.prims).keys()) if atlas else mats
        size = [a.bmax[k] - a.bmin[k] for k in range(3)]
        snap = SNAP_OVERRIDE.get(aid, SNAP_BY_CATEGORY[category])
        cells = [max(1, math.ceil(size[0] / snap - 1e-3)), max(1, math.ceil(size[2] / snap - 1e-3))]
        inst = instancing_group(aid, district, category, atlas)
        entry = {
            "id": aid, "title": title, "district": district, "category": category,
            "glb": f"glb/{aid}.glb", "bytes": nbytes,
            "three": {"module": f"three/{MODULE_FOR[module]}", "export": builder_name(aid)},
            "triangles": a.tris, "tri_count": a.tris, "vertices": a.verts,
            "budget": {"class": bclass, "lod0_max": budget["lod0_max"], "lod1_max": budget["lod1_max"], "within": within0 and all(l.get("within_budget", True) for l in lods)},
            "lod_levels": lods,
            "instancing_group": inst,
            "gpu_instancing": {"materialCount": len(glb_mats), "glbMaterials": glb_mats, "atlas": atlas},
            "snap_grid_m": snap, "footprint_cells": cells,
            "bbox": {"min": a.bmin, "max": a.bmax, "size": size},
            "materials": mats,
            "materialSlots": [{"material": m, "hook": PALETTE[m]["hook"], "textureSlots": PALETTE[m]["textureSlots"],
                               "emissive": PALETTE[m]["emissiveIntensity"] > 0, "atlasUV": list(atlas_uv(m)) if atlas else None} for m in mats],
            "decalZones": a.meta["decalZones"],
            "grindSplines": a.meta["grindSplines"],
            "rampSurfaces": a.meta["rampSurfaces"],
            "wallRidePlanes": a.meta["wallRidePlanes"],
            "colliders": a.meta["colliders"],
            "validation": {"ok": v["ok"], "errors": v["errors"], "warnings": v["warnings"]},
        }
        assets.append(rnd(entry))
        model_entries.append(rnd({
            "id": aid, "pod": "pod3-environment", "owner": "3D Environment & Prop Modeler", "type": "environment",
            "district": district, "category": category, "title": title,
            "path": f"environment/glb/{aid}.glb", "tri_count": a.tris, "lod_levels": [{k: l[k] for k in ("level", "path", "tri_count", "switch_distance_m")} for l in lods],
            "instancing_group": inst, "material_count": len(glb_mats), "materials": glb_mats,
            "snap_grid_m": snap, "footprint_cells": cells, "bbox_size_m": size,
            "budget": entry["budget"], "three_builder": f"environment/three/{MODULE_FOR[module]}#{builder_name(aid)}",
            "gameplay": {"grindSplines": len(a.meta["grindSplines"]), "rampSurfaces": len(a.meta["rampSurfaces"]),
                         "wallRidePlanes": len(a.meta["wallRidePlanes"]), "decalZones": len(a.meta["decalZones"])},
        }, 4))
        recipes[aid] = rnd({"title": title, "district": district, "category": category, "atlas": atlas,
                            "bbox": {"min": a.bmin, "max": a.bmax}, "ops": a.ops, "lods": lod_ops,
                            "lodSwitchM": LOD_SWITCH_M[bclass][:len(lods)],
                            "cyberskate": dict(a.meta, assetId=aid, district=district, category=category, instancingGroup=inst, snapGridM=snap)}, 4)
    districts = {}
    for e in assets:
        d = districts.setdefault(e["district"], {"assets": 0, "triangles": 0})
        d["assets"] += 1; d["triangles"] += e["triangles"]
    atlas_info = {"gridCells": ATLAS_GRID, "cellPx": ATLAS_CELL, "sizePx": ATLAS_SIZE, "emissiveStrength": ATLAS_EMISSIVE_STRENGTH,
                  "materials": {"kit_trim_atlas": "opaque PBR (baseColor + metallicRoughness swatches)", "kit_emissive_atlas": "neon/holo/glow (baseColor + emissive swatches)"},
                  "textures": {"baseColor": "environment/textures/kit_trim_atlas_basecolor.png", "metallicRoughness": "environment/textures/kit_trim_atlas_metal_rough.png",
                               "emissive": "environment/textures/kit_emissive_atlas_emissive.png"},
                  "swatches": {m: {"index": i, "uvCenter": list(atlas_uv(m)), "uvRect": [(i % ATLAS_GRID) / ATLAS_GRID, (i // ATLAS_GRID) / ATLAS_GRID, 1 / ATLAS_GRID, 1 / ATLAS_GRID],
                                   "emissive": is_emissive_mat(m)} for i, m in enumerate(ATLAS_ORDER)},
                  "hooks": ["cyberskate.mat.kit_trim_atlas", "cyberskate.mat.kit_emissive_atlas"]}
    manifest = {
        "schema": "cyberskate.environment.manifest/2",
        "generator": f"models/environment/generator/build_environment_models.py v{GENERATOR_VERSION}",
        "pod": "Pod 3 - 3D Models / 3D Environment & Prop Modeler",
        "spec": "VISION_AND_SPECS.md v1.3 section 2D (poly budgets, LODs, GPU instancing, snap-aligned kit)",
        "source": "CyberSkate-full-source.txt (WebDemo/game/sim.ts, boot.ts; Game/Physics; Game/World/ZoneType.h) + official district concept art (assets/concepts/env_*.jpg)",
        "conventions": {"units": "meters (1 unit = 1 m)", "upAxis": "+Y", "forward": "-Z (ramps ascend toward -Z at rotationY=0, matching sim.ts heading=0)",
                        "pivot": "base centre: LOD0 bbox min Y = 0, bbox centred on X and Z (LOD1/LOD2 share the LOD0 pivot)", "handedness": "right-handed (glTF / Three.js)",
                        "uv0": "palette assets: planar world-metre UVs (1.0 UV = 1 m); atlas assets: swatch-centre UVs into the 8x8 kit atlas",
                        "gameplayMetadata": "embedded in each LOD0 GLB node extras.cyberskate (GLTFLoader -> object.userData.cyberskate)"},
        "physicsRefs": {"grindSnapRadius": GRIND_SNAP_RADIUS, "grindSpeed": GRIND_SPEED, "wallDetectDistance": WALL_DETECT_DISTANCE, "wallMinSpeed": WALL_MIN_SPEED,
                        "colliderTypes": ["Static", "Dynamic", "Trigger", "GrindRail", "WallRideSurface"]},
        "budgets": BUDGETS, "lodSwitchDistancesM": LOD_SWITCH_M, "kitGrids": KIT_GRIDS, "atlas": atlas_info,
        "webDemoAlignment": WEBDEMO_ALIGNMENT,
        "materials": {k: {kk: (f"#{vv:06x}" if kk in ("color", "emissive") else vv) for kk, vv in m.items()} for k, m in PALETTE.items()},
        "summary": {"assets": len(assets), "glbFiles": len(report), "triangles": sum(e["triangles"] for e in assets), "districts": districts,
                    "allValid": ok_all, "budgetViolations": budget_flags},
        "assets": assets,
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=1))
    # ---- studio-wide models/model_manifest.json (preserve other pods' entries) ----
    mm = {}
    if MODEL_MANIFEST_PATH.exists():
        try:
            mm = json.loads(MODEL_MANIFEST_PATH.read_text())
        except Exception:
            bak = MODEL_MANIFEST_PATH.with_suffix(".json.bak")
            bak.write_text(MODEL_MANIFEST_PATH.read_text()); mm = {"_recovered_from": bak.name}
    if not isinstance(mm, dict):
        mm = {"legacy": mm}
    ours = {e["id"] for e in model_entries}
    others = [e for e in mm.get("assets", []) if isinstance(e, dict) and e.get("pod") != "pod3-environment" and e.get("id") not in ours]
    mm.setdefault("schema", "cyberskate.models.manifest/1")
    mm.setdefault("root", "models/")
    mm["spec"] = "VISION_AND_SPECS.md v1.3 section 2D"
    mm.setdefault("pods", {})
    mm["pods"]["pod3-environment"] = {"owner": "3D Environment & Prop Modeler", "manifest": "environment/manifest.json", "generator": "environment/generator/build_environment_models.py",
                                      "three": "environment/three/index.js", "spec": "../docs/environment-models-spec.md", "assets": len(model_entries),
                                      "glbFiles": len(report), "allValid": ok_all, "budgetViolations": budget_flags}
    mm["budgets"] = {**mm.get("budgets", {}), **BUDGETS} if isinstance(mm.get("budgets"), dict) else BUDGETS
    mm["kit_grids"] = KIT_GRIDS
    mm["environment_atlas"] = {k: atlas_info[k] for k in ("sizePx", "gridCells", "textures", "hooks")}
    mm["assets"] = others + model_entries
    MODEL_MANIFEST_PATH.write_text(json.dumps(mm, indent=1))
    palette_js = {k: {kk: vv for kk, vv in m.items()} for k, m in PALETTE.items()}
    atlas_js = {"grid": ATLAS_GRID, "cell": ATLAS_CELL, "size": ATLAS_SIZE, "order": ATLAS_ORDER, "emissiveStrength": ATLAS_EMISSIVE_STRENGTH,
                "emissive": [m for m in ATLAS_ORDER if is_emissive_mat(m)]}
    js = ("// AUTO-GENERATED by models/environment/generator/build_environment_models.py - do not edit by hand.\n"
          "// Primitive recipes (box / tube / extrude) that reproduce each .glb (LOD0 + LOD1/LOD2) 1:1, plus palette & atlas layout.\n"
          f"export const GENERATOR_VERSION = {json.dumps(GENERATOR_VERSION)};\n"
          f"export const MATERIAL_PALETTE = {json.dumps(palette_js, separators=(',', ':'))};\n"
          f"export const ATLAS_LAYOUT = {json.dumps(atlas_js, separators=(',', ':'))};\n"
          f"export const KIT_GRIDS = {json.dumps(KIT_GRIDS, separators=(',', ':'))};\n"
          f"export const ASSET_RECIPES = {json.dumps(recipes, separators=(',', ':'))};\n"
          "export const ASSET_IDS = Object.keys(ASSET_RECIPES);\n")
    (THREE_DIR / "recipes.js").write_text(js)
    w = max(len(r[0]) for r in report) + 5
    for aid, lvl, v in report:
        name = aid if lvl == 0 else f"{aid}_lod{lvl}"
        print(f"{'OK  ' if v['ok'] else 'FAIL'} {name:<{w}} tris={v['triangles']:>6} mats={v['materials']:>2} bytes={v['bytes']:>8}"
              + (f" ERR={v['errors']}" if v["errors"] else "") + (f" WARN={v['warnings']}" if v["warnings"] else ""))
    print(f"\n{len(assets)} assets / {len(report)} GLB files, LOD0 triangles {manifest['summary']['triangles']}, all valid: {ok_all}")
    print("budget violations:", budget_flags or "none")
    for d, st in districts.items():
        print(f"  {d:<11} {st['assets']:>3} assets {st['triangles']:>7} tris")
    return 0 if ok_all else 1

if __name__ == "__main__":
    sys.exit(main())
