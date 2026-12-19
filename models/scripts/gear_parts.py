"""gear_parts.py - rigid gear rigs (skateboards, cyber-boards, inline skates,
grind shoes, broomstaff). Node trees/pivots are copied 1:1 from
skeleton-spec.json gearRigs; meshes are authored in world space and re-based
onto the bone that drives them (wheels on wheel_*, deck on deck, ...).
"""
import numpy as np
import rig_spec
from mesh_prims import shoe_shell, q
from glb_builder import (GLB, V, T, S, Rx, Ry, Rz, merge, loft, tube, cone, rounded_box, wheel_x, torus,
                         cylinder, extrude, sphere, lathe)
from outfit_parts import BOLT, star


class GearRig:
    def __init__(self, name, rig, cfg, prefix=None, extra_chains=(), extras=None):
        self.g = GLB(name, extras=dict({"id": name, "pod": "pod3-character-gear", "kind": "gear", "rig": rig}, **(extras or {})))
        self.cfg = cfg
        self.mesh_parts = {}
        self.idx, self.G = {}, {}
        bones = rig_spec.spec()["gearRigs"][rig]["bones"]
        if prefix:
            bones = [b for b in bones if b["name"].startswith(prefix)]
        for b in list(bones) + list(extra_chains):
            par = b["parent"]
            self.idx[b["name"]] = self.g.node(b["name"], b["t"], parent=None if par is None else self.idx[par],
                                              extras={"gearBone": True, **({"secondary": True} if b.get("secondary") else {})})
            self.G[b["name"]] = (np.zeros(3) if par is None else self.G[par]) + np.array(b["t"], float)
        self.root = bones[0]["name"]

    def P(self, n):
        return self.G[n].copy()

    def add(self, bone, mesh, key):
        self.mesh_parts.setdefault(bone, []).append((mesh, key))

    def finish(self, path, root_extras=None):
        mats = self.cfg["mats"]
        for bone, parts in self.mesh_parts.items():
            off = self.G[bone]
            plist = []
            for m, key in parts:
                hexc, kw = mats[key]
                plist.append((m.xf(T(*(-off))), self.g.material("%s_%s" % (self.g.name, key), hexc, **kw)))
            self.g.nodes[self.idx[bone]]["mesh"] = self.g.add_mesh("%s_%s" % (self.g.name, bone), plist)
        if root_extras:
            for r in self.g.roots:
                self.g.nodes[r].setdefault("extras", {}).update(root_extras)
        size = self.g.write(path)
        return self.g.tri_count(), size


# ---------------------------------------------------------------- decks
def _deck_loop(w, y, th, top_only=False, m=None):
    """Rounded deck cross-section: slight concave top, half-round bevelled rails, flat-ish bottom."""
    m = m or q(6, 3)
    if top_only:
        xs = np.linspace(-w, w, 2 * m + 1)
        top = [(x, y + th + 0.0018 * (x / w) ** 2) for x in xs]
        return top + [(x, yy + 0.0018) for x, yy in top[::-1]]
    r = th / 2
    loop = []
    for a in np.linspace(-np.pi / 2, np.pi / 2, m + 1):            # right rail, bottom -> top
        loop.append((w - r + r * np.cos(a), y + r + r * np.sin(a)))
    for x in np.linspace(w - r, -(w - r), 2 * m + 1)[1:-1]:         # concave top
        loop.append((x, y + th + 0.0025 * ((x / w) ** 2 - 1)))
    for a in np.linspace(np.pi / 2, 3 * np.pi / 2, m + 1):          # left rail, top -> bottom
        loop.append((-(w - r) + r * np.cos(a), y + r + r * np.sin(a)))
    for x in np.linspace(-(w - r), w - r, m + 1)[1:-1]:             # bottom
        loop.append((x, y))
    return loop


def deck_sections(L=0.47, W=0.21, y0=0.103, th=0.012, kick=0.05, kz=0.30, n=26, top_only=False, inset=0.0):
    """Kicktail deck lofted nose->tail: rounded nose/tail plan, smooth kick curve, bevelled rails."""
    R, zc = W / 2, L - W / 2
    u = np.linspace(-1, 1, q(n, 14))
    zs = np.sign(u) * (np.abs(u) ** 0.8) * L
    zs[0], zs[-1] = -L * 0.999, L * 0.999
    secs = []
    for z in zs:
        az = abs(z)
        w = W / 2 if az <= zc else max(np.sqrt(max(R * R - (az - zc) ** 2, 0)), 0.014)
        w -= inset
        t = np.clip((az - kz * 0.85) / (L - kz * 0.85), 0, 1)
        y = y0 + kick * t * t * (3 - 2 * t) * (0.6 + 0.4 * t)
        loop = _deck_loop(w, y, th, top_only)
        secs.append([(x, yy, z) for x, yy in loop])
    return np.array(secs)


def bolt(scale_x, scale_z, y, cz=0.0, flip=False):
    P = BOLT * (V(-1, 1) if flip else 1) * [scale_x, scale_z] + [0, cz]
    return extrude(P, 0.0015, y)


def strokes(rects, y):
    """rects: (cx, cz, w, l, angle) thin bars -> merged decal."""
    out = []
    for cx, cz, w, l, a in rects:
        r = np.array([(-w / 2, -l / 2), (w / 2, -l / 2), (w / 2, l / 2), (-w / 2, l / 2)])
        c, s = np.cos(a), np.sin(a)
        r = r @ np.array([[c, s], [-s, c]]) + [cx, cz]
        out.append(extrude(r, 0.0015, y))
    return merge(out)


def flames(y, z0=-0.28, z1=0.2, w=0.09, n=5):
    pts = [(-w, z1)]
    for i in range(n * 2 + 1):
        t = i / (n * 2)
        x = -w + 2 * w * t
        pts.append((x, z0 + (0.0 if i % 2 else 0.12) + 0.05 * np.sin(t * 9)))
    pts.append((w, z1))
    return extrude(np.array(pts), 0.0015, y)


def skateboard(name, cfg, path):
    sk = rig_spec.spec()["gearRigs"]["skateboard"]
    chains = []
    if cfg.get("bristles"):
        ch = sk["optionalChains"][0]
        par = ch["parent"]
        for i in range(ch["count"]):
            nm = "%s%02d" % (ch["prefix"], i + 1)
            chains.append({"name": nm, "parent": par, "t": [0, -0.01, ch["segmentLength"]], "secondary": True})
            par = nm
    r = GearRig(name, "skateboard", cfg, extra_chains=chains)
    top = 0.115
    r.add("deck", loft(deck_sections(), crease=50), "deck")
    r.add("deck", loft(deck_sections(top_only=True, inset=0.004, th=0.0105), crease=50), "grip")
    for t in ("truck_f", "truck_b"):
        p = r.P(t)
        r.add(t, rounded_box((0.062, 0.012, 0.09), 0.004, center=p + V(0, 0.037, 0)), "truck")
        r.add(t, rounded_box((0.13, 0.026, 0.045), 0.008, center=p + V(0, 0.01, 0)), "truck")
        r.add(t, tube([p + V(-0.118, -0.025, 0), p + V(0.118, -0.025, 0)], 0.0055, 8), "truck")
    for wname in ("wheel_fl", "wheel_fr", "wheel_bl", "wheel_br"):
        r.add(wname, wheel_x(0.035, 0.032, 20).xf(T(*r.P(wname))), "wheel")
    for deco in cfg.get("decals", []):
        r.add("deck", deco(top + 0.0006), cfg.get("decal_key", "decal"))
    for deco in cfg.get("decals2", []):
        r.add("deck", deco(top + 0.0009), "decal2")
    if cfg.get("rails"):
        for sg in (-1, 1):
            r.add("deck", tube([(sg * 0.103, 0.11, z) for z in np.linspace(-0.3, 0.3, 4)], 0.004, 6), "rail")
    if cfg.get("spikes"):
        for z in np.linspace(-0.28, 0.28, 6):
            for sg in (-1, 1):
                b = V(sg * 0.1, 0.109, z)
                r.add("deck", cone(b, b + V(sg * 0.035, 0.004, 0), 0.008, 6), "spike")
        for sg in (-1, 1):
            b = V(0, 0.12, sg * 0.45)
            r.add("deck", cone(b, b + V(0, 0.02, sg * 0.04), 0.012, 6), "spike")
    if chains:
        a = r.P("deck_tail")
        pts = [a + V(0, -0.005, -0.02)] + [r.P(c["name"]) for c in chains] + [r.P(chains[-1]["name"]) + V(0, -0.01, 0.08)]
        r.add(chains[0]["name"], tube(pts, [0.02, 0.035, 0.05, 0.07], 10), "bristle")
        r.add("deck_tail", torus(0.024, 0.006, 12, 6).xf(T(*(a + V(0, -0.005, 0.01))) @ Rx(np.pi / 2)), "rune")
    return r.finish(path, {"gearClass": "skateboard", "attach": "socket_board",
                           "origin": sk["origin"], "deckTopY": top})


def cyber_board(name, cfg, path):
    cb = rig_spec.spec()["gearRigs"]["cyber_board"]
    r = GearRig(name, "cyber_board", cfg)
    top = 0.225
    r.add("deck", loft(deck_sections(L=0.5, W=0.25, y0=0.21, th=0.015, kick=0.035, kz=0.34), crease=50), "deck")
    r.add("deck", loft(deck_sections(L=0.5, W=0.25, y0=0.21, th=0.0135, kick=0.035, kz=0.34, top_only=True,
                                     inset=0.006)), "grip")
    for t in ("thruster_fl", "thruster_fr", "thruster_bl", "thruster_br"):
        p = r.P(t)
        r.add(t, cylinder(0.04, 0.032, 0.04, 16).xf(T(*(p + V(0, -0.03, 0)))), "body")
        r.add(t, cylinder(0.028, 0.028, 0.004, 16).xf(T(*(p + V(0, -0.034, 0)))), "glow")
    for f, sg in (("fin_l", -1), ("fin_r", 1)):
        p = r.P(f)
        r.add(f, rounded_box((0.012, 0.05, 0.16), 0.005, center=p + V(sg * 0.01, -0.02, 0)), "body")
        r.add(f, rounded_box((0.006, 0.008, 0.6), 0.003, center=p + V(sg * 0.012, 0.006, -0.1), small=True), "glow")
    if cfg.get("wheels"):
        for w in ("wheel_1", "wheel_2", "wheel_3", "wheel_4"):
            p = r.P(w)
            r.add(w, wheel_x(0.05, 0.04, 18).xf(T(*p)), "wheel")
            r.add("deck", rounded_box((0.03, 0.13, 0.03), 0.008, center=p + V(0, 0.08, 0), small=True), "body")
    for sg in (-1, 1):
        r.add("deck", tube([(sg * 0.123, 0.217, z) for z in np.linspace(-0.4, 0.4, 5)], 0.004, 6), "glow")
    for deco in cfg.get("decals", []):
        r.add("deck", deco(top + 0.0006), "decal")
    if cfg.get("spikes"):
        for z in (-0.42, 0.42):
            for sg in (-1, 1):
                b = V(sg * 0.08, 0.222, z)
                r.add("deck", cone(b, b + V(sg * 0.03, 0.01, np.sign(z) * 0.06), 0.012, 6), "spike")
    return r.finish(path, {"gearClass": "cyber_board", "attach": "socket_board", "origin": cb["origin"],
                           "deckTopY": top, "hover": not cfg.get("wheels")})


# ---------------------------------------------------------------- feet
def inline_skate(name, cfg, path, sides="lr"):
    rigname = "inline_skates"
    r = None
    g_bones = []
    for sd in sides:
        g_bones += [b for b in rig_spec.spec()["gearRigs"][rigname]["bones"] if b["name"].startswith("skate_%s_" % sd)]
    r = GearRig(name, rigname, cfg, prefix=None if sides == "lr" else "skate_%s_" % sides)
    for sd in sides:
        p = "skate_%s_" % sd
        r.add(p + "boot", shoe_shell(0.285, 0.118, 0.11, heel_z=0.1325, toe_drop=0.45).xf(T(0, 0.008, 0)), "boot")
        r.add(p + "boot", shoe_shell(0.292, 0.124, 0.018, heel_z=0.136, toe_drop=0.15).xf(T(0, -0.002, 0)), "sole")
        r.add(p + "boot", torus(1.0, 0.12, 20, 8).xf(T(0, 0.075, -0.07) @ Rx(0.35) @ S(0.06, 0.06, 0.05)), "accent")
        r.add(p + "cuff", tube([V(0, 0.07, 0.035), V(0, 0.15, 0.035), V(0, 0.22, 0.04)], [0.066, 0.064, 0.068], 16), "boot")
        r.add(p + "cuff", torus(0.067, 0.008, 18, 6).xf(T(0, 0.2, 0.04)), "accent")
        r.add(p + "frame", rounded_box((0.034, 0.05, 0.32), 0.008, center=V(0, -0.035, 0)), "frame")
        r.add(p + "soulplate", rounded_box((0.05, 0.02, 0.07), 0.006, center=V(0, -0.012, 0.01)), "accent")
        for i in range(1, 5):
            w = p + "wheel_%d" % i
            r.add(w, wheel_x(0.036, 0.024, 20).xf(T(*r.P(w))), "wheel")
        if cfg.get("decal"):
            m = extrude(cfg["decal"], 0.002).xf(T(0.06, 0.06, -0.02) @ Rz(-np.pi / 2))
            r.add(p + "boot", m, "glow")
    return r.finish(path, {"gearClass": "inline_skates", "attach": ["socket_blade_L", "socket_blade_R"],
                           "origin": "boot root at sole centre (Y=0); wheels contact at Y=-0.111 (soleLift)"})


def grind_shoes(name, cfg, path):
    r = GearRig(name, "grind_shoes", cfg)
    for sd in "lr":
        p = "gshoe_%s_" % sd
        r.add(p + "root", shoe_shell(0.27, 0.112, 0.085, heel_z=0.125).xf(T(0, 0.004, 0)), "shoe")
        r.add(p + "root", shoe_shell(0.28, 0.118, 0.022, heel_z=0.13, toe_drop=0.15).xf(T(0, -0.015, 0)), "sole")
        r.add(p + "root", rounded_box((0.116, 0.012, 0.05), 0.004, center=V(0, 0.06, -0.08)), "glow")
        r.add(p + "plate", rounded_box((0.124, 0.012, 0.09), 0.004, center=V(0, -0.016, 0.0)), "plate")
        r.add(p + "heelwheel", wheel_x(0.02, 0.02, 14).xf(T(0, 0.006, 0.09)), "wheel")
    return r.finish(path, {"gearClass": "grind_shoes", "attach": ["socket_blade_L", "socket_blade_R"],
                           "origin": "per shoe sole centre; sole bottom at Y=-0.015 (soleLift)"})


def broomstaff(name, cfg, path):
    r = GearRig(name, "broomstaff", cfg)
    tip, br = r.P("staff_tip"), r.P("bristles_root")
    r.add("staff", tube([tip, V(0, 0.0, 0), br], [0.018, 0.022, 0.024], 10), "wood")
    for z in np.linspace(-0.75, 0.4, 6):
        r.add("staff", torus(0.024, 0.004, 12, 4).xf(T(0, 0, z) @ Rx(np.pi / 2)), "rune")
    for gname in ("grip_front", "grip_rear"):
        p = r.P(gname)
        r.add(gname, tube([p + V(0, -0.02, -0.06), p + V(0, -0.02, 0.06)], 0.027, 10), "wrap")
    r.add("saddle", rounded_box((0.16, 0.04, 0.2), 0.015, center=r.P("saddle") + V(0, 0.01, 0)), "wrap")
    for f in ("footrest_l", "footrest_r"):
        p = r.P(f)
        r.add(f, tube([V(0, 0, p[2]), p + V(0, 0.02, 0)], 0.008, 6), "metal")
        r.add(f, rounded_box((0.1, 0.012, 0.05), 0.004, center=p), "metal")
    pts = [br] + [r.P("bristles_%02d" % i) for i in (1, 2, 3)] + [r.P("bristles_03") + V(0, 0, 0.06)]
    r.add("bristles_root", tube(pts[:2], [0.035, 0.07], 12), "bristle")
    r.add("bristles_01", tube(pts[1:3], [0.07, 0.1], 12), "bristle")
    r.add("bristles_02", tube(pts[2:4], [0.1, 0.12], 12), "bristle")
    r.add("bristles_03", tube(pts[3:], [0.12, 0.09], 12, caps=True), "bristle")
    r.add("bristles_root", torus(0.04, 0.007, 14, 6).xf(T(*(br + V(0, 0, 0.02))) @ Rx(np.pi / 2)), "band")
    moon = np.array([(np.cos(a), np.sin(a)) for a in np.linspace(0.6, 5.7, 12)] +
                    [(0.55 * np.cos(a) + 0.35, 0.55 * np.sin(a)) for a in np.linspace(5.2, 1.1, 8)])
    r.add("staff_tip", extrude(moon * 0.05, 0.008).xf(T(*(tip + V(0, 0.04, -0.01))) @ Rx(np.pi / 2)), "rune")
    return r.finish(path, {"gearClass": "broomstaff", "attach": "socket_seat (saddle), carry socket_broom_carry, holster socket_broom_back",
                           "origin": "staff centre, Y=0; rideHeight 1.1"})
