#!/usr/bin/env python3
"""Build, validate and mirror CyberSkate's modular atmosphere prop kits.

Standard-library Python 3. Reuses ../build_arena_meshes.py for geometry and
glTF 2.0 encoding. All textures are embedded so each GLB is self-contained.

    python3 godot/assets/arena/kits/build_atmosphere_kits.py
    python3 godot/assets/arena/kits/build_atmosphere_kits.py --check

Coordinates: right-handed, Y-up, meters. Fronts face +Z.
Ramps enter from +Z and launch toward -Z.
"""
import argparse
import colorsys
import hashlib
import importlib.util
import json
import math
import shutil
import struct
import sys
from pathlib import Path

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parent
ARENA = ROOT.parent
PROJECT = ARENA.parents[2]
UNITY = PROJECT / "unity" / "Assets" / "StreamingAssets" / "arena" / "kits"

spec = importlib.util.spec_from_file_location("cyberskate_arena_base", ARENA / "build_arena_meshes.py")
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)

add, sub, mul, dot = base.add, base.sub, base.mul, base.dot
cross, norm, length = base.cross, base.norm, base.length
lerp, vlerp = base.lerp, base.vlerp
TAU = math.tau
require = base.require
THEMES = {"daylight": "broad_daylight", "sunset": "sunset", "nightclub": "nightclub"}
ASSETS = []


def new(name, category):
    m = base.Mesh(name, category)
    m.kit = name.split("_", 1)[0]
    m.meta.update({"integration": "additional", "grind_splines": [], "colliders": []})
    m.artwork = None
    ASSETS.append(m)
    return m


def collider(m, center, size):
    m.meta["colliders"].append({"type": "box", "center": list(center), "size": list(size)})


def box(m, c, s, color="blue", solid=False, bevel=0):
    m.box(c, s, color, bevel=bevel)
    if solid:
        collider(m, c, s)


def rail(m, points, accent="cyan_glow", radius=.09, color="chrome", ident=None, closed=False):
    pts = [tuple(float(v) for v in p) for p in points]
    d0 = norm(sub(pts[1], pts[0]))
    d1 = norm(sub(pts[-1], pts[-2]))
    cap = min(.24, length(sub(pts[1], pts[0])) * .3, length(sub(pts[-1], pts[-2])) * .3)
    inner = [add(pts[0], mul(d0, cap))] + pts[1:-1] + [sub(pts[-1], mul(d1, cap))]
    m.tube(inner, radius, color, sides=8)
    m.tube([pts[0], inner[0]], radius, accent, sides=8)
    m.tube([inner[-1], pts[-1]], radius, accent, sides=8)
    spline = {
        "id": ident or f"grind_{len(m.meta['grind_splines'])}",
        "points": [list(p) for p in pts],
        "radius": radius,
        "closed": closed,
        "bidirectional": True,
    }
    m.meta["grind_splines"].append(spline)
    return pts


def wall(m, center, width, height, normal=(0, 0, 1)):
    m.meta.setdefault("wallride_planes", []).append({
        "center": list(center), "normal": list(normal), "width": width, "height": height})


def graffiti(m, center, width, height, normal=(0, 0, 1), color="white", display=False):
    """Create an actual planar surface for a graffiti or billboard decal."""
    m.panel(center, width, height, normal=normal, color=color, display=display)
    zone = base.graffiti_zone(center, width, height, normal, 0 if display else 1)
    m.meta.setdefault("graffiti_zones", []).append(zone)
    if not display:
        m.meta.setdefault("_decal_planes", []).append(zone)


def front_quad(m, x0, x1, y0, y1, z, color, side=1):
    m.face([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], color, (0, 0, side))


def disc(m, center, radius, color, normal=(0, 0, 1), sides=12, inner=0):
    n = norm(normal)
    ref = (0, 1, 0) if abs(n[1]) < .95 else (1, 0, 0)
    u = norm(cross(ref, n))
    v = cross(n, u)
    def p(r, j):
        a = TAU * j / sides
        return add(center, add(mul(u, r * math.cos(a)), mul(v, r * math.sin(a))))
    for j in range(sides):
        if inner > 0:
            m.face([p(inner, j), p(radius, j), p(radius, j + 1), p(inner, j + 1)], color, n)
        else:
            m.face([center, p(radius, j), p(radius, j + 1)], color, n)


def ring(m, center, radius, thickness, color, normal=(0, 1, 0), sides=12, tube_sides=4):
    n = norm(normal)
    ref = (1, 0, 0) if abs(n[0]) < .9 else (0, 0, 1)
    u = norm(cross(n, ref))
    v = cross(n, u)
    def p(i, j):
        a, b = TAU * i / sides, TAU * j / tube_sides
        radial = add(mul(u, math.cos(a)), mul(v, math.sin(a)))
        return add(center, add(mul(radial, radius + thickness * math.cos(b)),
                               mul(n, thickness * math.sin(b))))
    for i in range(sides):
        a = TAU * (i + .5) / sides
        radial = add(mul(u, math.cos(a)), mul(v, math.sin(a)))
        for j in range(tube_sides):
            b = TAU * (j + .5) / tube_sides
            outward = add(mul(radial, math.cos(b)), mul(n, math.sin(b)))
            m.face([p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)], color, outward)


def ribbon(m, points, width, color, side=(1, 0, 0)):
    """Upward-facing strip following a path."""
    for a, b in zip(points[:-1], points[1:]):
        m.face([add(a, mul(side, -width / 2)), add(a, mul(side, width / 2)),
                add(b, mul(side, width / 2)), add(b, mul(side, -width / 2))], color, (0, 1, 0))


def hazard_front(m, x0, x1, y0, y1, z, a="yellow", b="purple", side=1, spacing=.45):
    poly = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    lo = math.floor((x0 - y1) / spacing) - 1
    hi = math.ceil((x1 - y0) / spacing) + 1
    for i in range(lo, hi + 1):
        p = base.clip(poly, lambda q, i=i: q[0] - q[1] - i * spacing)
        p = base.clip(p, lambda q, i=i: (i + 1) * spacing - (q[0] - q[1]))
        if len(p) >= 3:
            m.face([(x, y, z) for x, y in p], a if i % 2 == 0 else b, (0, 0, side))


FONT = {
    "A": ["01110","10001","10001","11111","10001","10001","10001"],
    "B": ["11110","10001","10001","11110","10001","10001","11110"],
    "C": ["01111","10000","10000","10000","10000","10000","01111"],
    "E": ["11111","10000","10000","11110","10000","10000","11111"],
    "K": ["10001","10010","10100","11000","10100","10010","10001"],
    "R": ["11110","10001","10001","11110","10100","10010","10001"],
    "S": ["01111","10000","10000","01110","00001","00001","11110"],
    "T": ["11111","00100","00100","00100","00100","00100","00100"],
    "Y": ["10001","10001","01010","00100","00100","00100","00100"],
    "U": ["10001","10001","10001","10001","10001","10001","01110"],
    "N": ["10001","11001","11001","10101","10011","10011","10001"],
    "I": ["11111","00100","00100","00100","00100","00100","11111"],
    "D": ["11110","10001","10001","10001","10001","10001","11110"],
    " ": ["00000"] * 7,
}


def vinyl_art():
    w, h = 512, 256
    img = [[(0, 174, 220) for _ in range(w)] for _ in range(h)]

    def text(s, x, y, scale, color):
        for ci, ch in enumerate(s):
            for gy, row in enumerate(FONT[ch]):
                for gx, bit in enumerate(row):
                    if bit == "1":
                        for yy in range(scale):
                            for xx in range(scale):
                                px = x + (ci * 6 + gx) * scale + xx
                                py = y + gy * scale + yy
                                if 0 <= px < w and 0 <= py < h:
                                    img[py][px] = color

    for y in range(h):
        for x in range(w):
            c = (0, 169, 224)
            dx, dy = x - 385, y - 128
            angle = math.atan2(dy, dx)
            if int((angle + math.pi) / TAU * 16) % 2 == 0:
                c = (0, 190, 211)
            r = math.hypot(dx, dy)
            if r < 91:
                c = (255, 211, 43)
            if 99 < r < 108:
                c = (255, 245, 225)
            if y > 174 + 15 * math.sin(x / 48):
                c = (245, 45, 145)
            if y > 194 + 15 * math.sin(x / 48 + .4):
                c = (255, 239, 220)
            if y > 207 + 12 * math.sin(x / 48 + .8):
                c = (121, 61, 224)
            if y > 235 + 8 * math.sin(x / 48 + 1.2):
                c = (40, 100, 223)
            if x < 8 or x >= w - 8 or y < 8 or y >= h - 8:
                c = (255, 245, 225)
            img[y][x] = c
    # Solid title panel keeps the lettering crisp against the background.
    for y in range(18, 165):
        for x in range(18, 285):
            img[y][x] = (40, 100, 223)
    text("SUNBURST", 30, 29, 3, (255, 211, 43))
    text("CYBER", 30, 59, 6, (255, 245, 225))
    text("SKATE", 30, 111, 6, (255, 245, 225))
    return base.png(w, h, [[v for c in row for v in c] for row in img])


def build_daylight():
    m = new("daylight_tram_spiral_tower", "props")
    m.cyl(0, 0, 0, .12, .58, "blue", sides=12)
    m.cyl(0, 0, .12, .28, .43, "yellow", sides=12, top=.34)
    m.cyl(0, 0, .28, 7.5, .28, "teal", sides=12, top=.22)
    helix = []
    for i in range(49):
        t = i / 48
        a = TAU * 3 * t
        r = lerp(.285, .232, t)
        helix.append((r * math.cos(a), .35 + 5.75 * t, r * math.sin(a)))
    m.tube(helix, .045, "yellow", sides=4)
    for y in (1.5, 3.0, 4.5, 6.0):
        r = lerp(.28, .22, (y - .28) / 7.22)
        m.cyl(0, 0, y - .09, y + .09, r + .045, "pink" if y in (3.0, 6.0) else "white", sides=12)
    # Overhead tram hardware stays above the skater's spiral path.
    for y, span in ((6.55, 4.8), (7.25, 3.6)):
        m.box((0, y, 0), (span, .22, .30), "blue")
        for s in (-1, 1):
            m.box((s * (span / 2 - .12), y, 0), (.24, .30, .38), "yellow")
            m.beam((0, y - .85, 0), (s * span * .36, y - .08, 0), .11, .11, "teal")
    for x in (-1.9, -.95, .95, 1.9):
        m.cyl(x, 0, 6.66, 6.73, .15, "white", sides=6)
        m.cyl(x, 0, 6.73, 6.91, .10, "pink", sides=6)
        m.cyl(x, 0, 6.91, 6.98, .15, "white", sides=6)
    for x in (-1.9, 1.9):
        m.tube([(x, 6.98, -1.5), (x, 6.85, 0), (x, 6.98, 1.5)], .035, "steel", sides=4)
    m.box((0, 7.25, 0), (.34, .34, 2.4), "teal")
    m.cyl(0, 0, 7.5, 7.85, .16, "pink", sides=8, top=.04)
    m.box((0, 7.25, .18), (1.5, .48, .08), "yellow")
    for x in (-.45, 0, .45):
        front_quad(m, x - .13, x + .13, 7.14, 7.36, .224, "blue")
    m.meta["collision"] = {"type": "pole", "radius": .33, "height": 6.2}
    m.meta["colliders"].append({"type": "cylinder", "center": [0, 3.1, 0], "radius": .33, "height": 6.2})
    m.meta["spiral_radius_m"] = .95
    spiral_points = []
    for i in range(49):
        t = i / 48
        a = TAU * 3 * t
        spiral_points.append([.95 * math.cos(a), 6.2 * t, .95 * math.sin(a)])
    m.meta["spiral"] = {
        "axis": [0, 1, 0], "center": [0, 0, 0], "pole_radius_m": .33,
        "radius_m": .95, "min_height_m": 0.0, "max_height_m": 6.2,
        "pitch_m_per_turn": 6.2 / 3, "turns": 3,
        "directions": ["clockwise", "counterclockwise"], "snap_distance_m": .85,
        "points": spiral_points,
        "note": "Overhead tram hardware begins above the spiral exit."
    }

    m = new("daylight_skybridge_rail_curved", "ramps")
    n = 12
    radius = 10.0
    def curve(t, offset=0, y=0):
        a = lerp(-.5, .5, t)
        r = radius + offset
        return (r * math.sin(a), y, -(r * math.cos(a) - radius * math.cos(.5)))
    def radial(t):
        a = lerp(-.5, .5, t)
        return (math.sin(a), 0, -math.cos(a))

    # Curved deck sections. Adjacent sections share their boundary edges.
    for i in range(n):
        t0, t1 = i / n, (i + 1) / n
        top = [curve(t0, -1.2, 2.15), curve(t1, -1.2, 2.15),
               curve(t1, 1.2, 2.15), curve(t0, 1.2, 2.15)]
        bottom = [(p[0], 1.85, p[2]) for p in top]
        m.face(top, "concrete" if i % 2 == 0 else "white", (0, 1, 0))
        m.face(bottom, "blue", (0, -1, 0))
        mid = (t0 + t1) / 2
        for ia, ib, sign in ((0, 1, -1), (3, 2, 1)):
            m.face([bottom[ia], bottom[ib], top[ib], top[ia]], "teal", mul(radial(mid), sign))
        if i == 0 or i == n - 1:
            ia, ib = (0, 3) if i == 0 else (1, 2)
            a = lerp(-.5, .5, t0 if i == 0 else t1)
            tangent = (math.cos(a), 0, math.sin(a))
            m.face([bottom[ia], bottom[ib], top[ib], top[ia]], "yellow",
                   mul(tangent, -1 if i == 0 else 1))
        collider_pts = top + bottom
        m.meta["colliders"].append({"type": "convex", "points": [list(p) for p in collider_pts]})

    main = [curve(i / n, 0, 3.2) for i in range(n + 1)]
    rail(m, main, "cyan_glow", ident="skybridge_center")
    for i in (0, 4, 8, 12):
        t = lerp(.035, .965, i / 12)
        p = curve(t, 0, 0)
        m.cyl(p[0], p[2], 2.15, 3.14, .065, "blue", sides=6)
    for s in (-1, 1):
        edge = [curve(i / n, s * 1.12, 3.2) for i in range(n + 1)]
        rail(m, edge, "yellow_glow", radius=.065, color="yellow",
             ident="skybridge_inner" if s < 0 else "skybridge_outer")
        for i in (0, 6, 12):
            t = lerp(.03, .97, i / 12)
            p = curve(t, s * 1.12)
            m.cyl(p[0], p[2], 2.15, 3.16, .055, "teal", sides=6)
        arch = []
        for i in range(7):
            t = i / 6
            arch.append(curve(t, s * 1.12, 2.15 + 2.65 * math.sin(math.pi * t)))
        m.tube(arch, .13, "pink", sides=6)
        for i in (1, 3, 5):
            t = i / 6
            m.beam(curve(t, s * 1.12, 2.15), arch[i], .06, .06, "blue")
    for t in (.08, .92):
        for s in (-1, 1):
            p = curve(t, s * .85)
            m.box((p[0], .10, p[2]), (.65, .20, .65), "blue")
            m.beam((p[0], .20, p[2]), (p[0], 1.88, p[2]), .32, .32, "teal")
            collider(m, (p[0], .94, p[2]), (.32, 1.88, .32))
    for t in (.5,):
        arch = [curve(t, lerp(-1.12, 1.12, j / 6), 4.80 + .45 * math.sin(math.pi * j / 6))
                for j in range(7)]
        m.tube(arch, .10, "yellow", sides=6)
    m.meta["deck_height_m"] = 2.15
    m.meta["curve_radius_m"] = radius

    m = new("daylight_vert_bowl_quarter", "ramps")
    w = 6.0
    profile = [(3.0, 0.0), (2.4, 0.0)]
    R = 3.0
    for i in range(1, 13):
        a = math.pi / 2 * i / 12
        profile.append((2.4 - R * math.sin(a), R * (1 - math.cos(a))))
    profile += [(-.6, 3.5), (-3.0, 3.5)]
    build_profile_ramp(m, w, profile, "concrete", "teal", smooth=True)
    coping = [(-w / 2, 3.5, -.6), (w / 2, 3.5, -.6)]
    rail(m, coping, "steel_light", radius=.075, color="chrome", ident="steel_coping")
    # Coping is centered on the lip; its upper half remains available for grinds.
    graffiti(m, (0, 1.8, -3.006), 5.2, 2.6, (0, 0, -1), "yellow")
    for s in (-1, 1):
        # Side graphics sit just outside the structural side.
        x = s * (w / 2 + .006)
        for j, col in enumerate(("pink", "yellow", "white")):
            y0 = .35 + j * .65
            # Keep graphics within the tall rear portion of the side.
            pts = [(x, y0, -2.8), (x, y0, -.85), (x, y0 + .32, -.85), (x, y0 + .32, -2.8)]
            m.face(pts, col, (s, 0, 0))
        disc(m, (s * (w / 2 + .012), 2.65, -1.8), .48, "blue", (s, 0, 0), sides=12)
        disc(m, (s * (w / 2 + .018), 2.65, -1.8), .25, "white", (s, 0, 0), sides=12)
    for x in (-2.7, 2.7):
        m.box((x, 1.7, -3.04), (.16, 3.4, .10), "blue")
    # Tile seams follow the curved riding surface.
    for i in (4, 8, 11):
        z, y = profile[i]
        a = math.atan2(2.4 - z, R - y)
        nn = (0, math.cos(a), math.sin(a))
        tangent = (0, math.sin(a), -math.cos(a))
        c = add((0, y, z), mul(nn, .006))
        p0 = sub(c, mul(tangent, .025))
        p1 = add(c, mul(tangent, .025))
        m.face([(-2.8, p0[1], p0[2]), (2.8, p0[1], p0[2]),
                (2.8, p1[1], p1[2]), (-2.8, p1[1], p1[2])], "teal", nn)
    m.meta["coping"] = {"spline": "steel_coping", "material": "steel"}

    m = new("daylight_vinyl_billboard", "billboards")
    m.texture = "billboards/bb_cyberskate_nightmarket.png"
    m.artwork = vinyl_art()
    box(m, (0, 2.5, 0), (8.0, 4.8, .36), "blue", solid=True)
    for s in (-1, 1):
        m.box((s * 4.05, 2.55, .03), (.30, 5.1, .62), "yellow")
        m.box((s * 3.3, .12, 0), (.85, .24, 1.6), "teal")
        m.beam((s * 3.0, .12, -1.25), (s * 3.0, 3.8, -.20), .18, .18, "teal")
        m.box((s * 3.0, .10, -1.05), (.55, .20, .8), "blue")
    m.box((0, 5.0, .03), (8.4, .28, .62), "pink")
    m.box((0, .16, .03), (8.4, .32, .62), "pink")
    m.box((0, 5.25, .20), (8.6, .16, 1.05), "teal")
    graffiti(m, (0, 2.58, .205), 7.8, 3.9, (0, 0, 1), display=True)
    graffiti(m, (0, 2.58, -.185), 7.8, 3.9, (0, 0, -1), display=True)
    wall(m, (0, 2.5, .205), 8.0, 5.0)
    wall(m, (0, 2.5, -.185), 8.0, 5.0)
    rail(m, [(-4, 5.43, .20), (4, 5.43, .20)], "cyan_glow", radius=.075, ident="billboard_top")
    for x in (-3.8, 0, 3.8):
        for y in (.16, 5.0):
            disc(m, (x, y, .345), .065, "white", sides=6)
    m.meta["billboard_uv"] = {"uv_set": 0, "projection": "planar", "range": [0, 0, 1, 1],
                              "origin": "top-left", "replaceable": True}


def build_profile_ramp(m, width, profile, surface, side_color, smooth=False):
    hw = width / 2
    seg = []
    for (z0, y0), (z1, y1) in zip(profile[:-1], profile[1:]):
        dz, dy = z1 - z0, y1 - y0
        seg.append(norm((0, -dz, dy)))
    for i, ((z0, y0), (z1, y1)) in enumerate(zip(profile[:-1], profile[1:])):
        pts = [(-hw, y0, z0), (hw, y0, z0), (hw, y1, z1), (-hw, y1, z1)]
        ns = None
        if smooth:
            def vn(k):
                if 2 <= k <= 13:
                    return norm(add(seg[k - 1], seg[k]))
                return seg[i]
            a, b = vn(i), vn(i + 1)
            ns = [a, a, b, b]
        m.face(pts, surface, seg[i], normals=ns)
        for s in (-1, 1):
            m.face([(s * hw, 0, z0), (s * hw, 0, z1), (s * hw, y1, z1),
                    (s * hw, y0, z0)], side_color, (s, 0, 0))
    front, back = profile[0][0], profile[-1][0]
    m.face([(-hw, 0, front), (hw, 0, front), (hw, 0, back), (-hw, 0, back)],
           side_color, (0, -1, 0))
    h = profile[-1][1]
    m.face([(-hw, 0, back), (hw, 0, back), (hw, h, back), (-hw, h, back)],
           side_color, (0, 0, -1))
    m.meta["riding_profile_zy"] = [list(p) for p in profile]
    m.meta["collision"] = {"type": "profile_extrusion", "width": width,
                           "profile_zy": [list(p) for p in profile]}
    m.meta["colliders"].append({"type": "profile_extrusion", "width": width,
                                "profile_zy": [list(p) for p in profile]})


def build_sunset():
    m = new("sunset_harbor_crane_gantry", "props")
    # Four splayed legs form a portal beneath the elevated grind girder.
    for x in (-3.6, 3.6):
        for s in (-1, 1):
            m.box((x, .15, s * 1.65), (1.15, .30, .85), "red")
            m.beam((x, .30, s * 1.65), (x, 2.85, s * .55), .38, .38, "orange")
            m.meta["colliders"].append({"type": "capsule", "start": [x, .30, s * 1.65],
                                        "end": [x, 2.85, s * .55], "radius": .22})
        m.beam((x, 1.35, -1.25), (x, 1.35, 1.25), .20, .20, "yellow")
        m.beam((x, .65, -1.5), (x, 2.65, .62), .13, .13, "red")
        m.beam((x, .65, 1.5), (x, 2.65, -.62), .13, .13, "red")

    # Elevated open-web girder, with the main grind line at 3.2 m.
    for z in (-.62, .62):
        m.box((0, 2.65, z), (10.0, .20, .18), "orange")
        m.box((0, 3.02, z), (10.0, .16, .18), "yellow")
    m.box((0, 2.91, 0), (10.0, .16, 1.35), "red")
    collider(m, (0, 2.83, 0), (10, .55, 1.42))
    for i in range(8):
        x0 = -5 + i * 1.25
        x1 = x0 + 1.25
        for z in (-.72, .72):
            m.beam((x0, 2.60 if i % 2 == 0 else 3.02, z),
                   (x1, 3.02 if i % 2 == 0 else 2.60, z), .09, .09, "orange")
    rail(m, [(-5, 3.2, 0), (5, 3.2, 0)], "orange_glow", ident="crane_girder")
    for x in (-4.6, -2.3, 0, 2.3, 4.6):
        m.cyl(x, 0, 2.98, 3.14, .07, "yellow", sides=6)

    # Rear-offset upper crane keeps the main grind path unobstructed.
    mast_x, mast_z = -3.6, -1.35
    m.box((mast_x, 2.75, -.98), (.8, .35, 1.15), "orange")
    for dx in (-.32, .32):
        for dz in (-.32, .32):
            m.beam((mast_x + dx, 2.8, mast_z + dz),
                   (mast_x + dx * .65, 6.5, mast_z + dz * .65), .12, .12, "orange")
    for k in range(3):
        y0, y1 = 2.9 + k * 1.15, 2.9 + (k + 1) * 1.15
        m.beam((mast_x - .28, y0, mast_z - .32), (mast_x + .28, y1, mast_z - .32), .08, .08, "red")
        m.beam((mast_x - .28, y0, mast_z + .32), (mast_x + .28, y1, mast_z + .32), .08, .08, "red")
    m.box((0, 6.35, mast_z), (10.4, .28, .65), "orange")
    m.box((0, 7.05, mast_z), (10.4, .16, .40), "yellow")
    for i in range(8):
        x0 = -5.2 + i * 1.3
        x1 = x0 + 1.3
        m.beam((x0, 6.48, mast_z), (x1, 7.0, mast_z), .10, .12, "orange")
    m.box((-4.65, 6.05, mast_z), (1.25, 1.05, 1.15), "red")
    m.box((-3.6, 5.65, mast_z + .05), (1.15, 1.0, 1.0), "yellow")
    front_quad(m, -4.05, -3.15, 5.40, 6.00, mast_z + .556, "teal")
    m.tube([(mast_x, 7.1, mast_z), (mast_x, 7.85, mast_z)], .13, "red", sides=6)
    m.tube([(mast_x, 7.8, mast_z), (4.9, 7.1, mast_z)], .035, "steel", sides=4)
    m.tube([(mast_x, 7.8, mast_z), (-5.1, 7.1, mast_z)], .035, "steel", sides=4)
    # Suspended spreader hangs behind the main riding line.
    for x in (2.4, 3.6):
        m.tube([(x, 6.22, mast_z), (x, 4.35, mast_z)], .035, "steel", sides=4)
    m.box((3.0, 4.25, mast_z), (2.0, .20, .65), "yellow")
    for x in (2.15, 3.85):
        m.box((x, 4.05, mast_z), (.15, .35, .65), "red")
    rail(m, [(-2.8, 7.25, mast_z), (5.2, 7.25, mast_z)], "orange_glow",
         radius=.075, ident="crane_upper_jib")
    for x in (-2.5, 1.2, 4.9):
        m.cyl(x, mast_z, 7.1, 7.2, .06, "orange", sides=6)

    m = new("sunset_container_wallride_stack", "props")
    # Two lower containers and one upper container share a flush front plane.
    containers = [
        (-3.0, 0.0, 6.0, "orange"),
        (3.0, 0.0, 6.0, "teal"),
        (-1.5, 2.6, 6.0, "red"),
    ]
    for cx, y0, cw, color in containers:
        ch = 2.6
        x0, x1 = cx - cw / 2, cx + cw / 2
        box(m, (cx, y0 + ch / 2, -.08), (cw, ch, 2.32), color, solid=True)
        for side in (-1, 1):
            z = 1.08 if side > 0 else -1.24
            # Corrugated folded sheet, using three faces per ridge.
            count = 12
            for j in range(count):
                a = x0 + .22 + j * (cw - .44) / count
                step = (cw - .44) / count
                xs = [a, a + step * .22, a + step * .58, a + step * .80]
                zs = [z, z + side * .10, z + side * .10, z]
                for k in range(3):
                    pts = [(xs[k], y0 + .16, zs[k]), (xs[k + 1], y0 + .16, zs[k + 1]),
                           (xs[k + 1], y0 + ch - .16, zs[k + 1]), (xs[k], y0 + ch - .16, zs[k])]
                    m.face(pts, color if k == 1 else {"orange": "wood", "teal": "blue", "red": "orange"}[color],
                           (0, 0, side))
            for yy in (y0 + .09, y0 + ch - .09):
                m.box((cx, yy, z + side * .04), (cw, .18, .20), "yellow" if color != "red" else "orange")
        for xx in (x0 + .09, x1 - .09):
            for zz in (-1.24, 1.08):
                m.box((xx, y0 + ch / 2, zz), (.18, ch, .20), "purple")
        # End-door locking bars.
        for s in (-1, 1):
            xx = cx + s * (cw / 2 + .025)
            for zz in (-.75, -.25, .25, .75):
                m.box((xx, y0 + ch / 2, zz), (.05, ch - .4, .055), "chrome")

    # Exposed corrugation surrounds a flat, framed graffiti panel.
    m.box((-3.0, 1.30, 1.13), (3.8, 1.94, .10), "white")
    graffiti(m, (-3.0, 1.30, 1.185), 3.6, 1.78, color="yellow")

    m.box((3.0, 1.30, 1.13), (2.6, 1.5, .10), "teal")
    for j in range(3):
        x = 1.85 + j * .65
        m.face([(x, .70, 1.191), (x + .30, .70, 1.191),
                (x + .85, 1.90, 1.191), (x + .55, 1.90, 1.191)],
               "yellow" if j != 1 else "white", (0, 0, 1))
    disc(m, (-1.5, 3.9, 1.192), .78, "yellow", sides=16)
    for j in range(3):
        yy = 3.45 + j * .22
        half = math.sqrt(max(0, .78 ** 2 - (yy - 3.9) ** 2))
        front_quad(m, -1.5 - half, -1.5 + half, yy, yy + .07, 1.197, "red")
    wall(m, (0, 1.30, 1.185), 12.0, 2.6)
    wall(m, (-1.5, 3.90, 1.185), 6.0, 2.6)
    wall(m, (0, 1.30, -1.34), 12.0, 2.6)
    rail(m, [(-4.5, 5.30, 1.08), (1.5, 5.30, 1.08)], "orange_glow", ident="upper_container_edge")
    rail(m, [(1.5, 2.70, 1.08), (6.0, 2.70, 1.08)], "orange_glow", ident="lower_container_edge")
    for x in (-4.3, -1.5, 1.3):
        m.box((x, 5.22, 1.08), (.16, .12, .16), "yellow")
    for x in (1.7, 3.75, 5.8):
        m.box((x, 2.62, 1.08), (.16, .12, .16), "yellow")

    m = new("sunset_highway_overpass_transfer", "ramps")
    # Swept transfer: entry at +Z, rising and bending toward +X / -Z.
    width = 4.0
    sections = []
    count = 8
    for i in range(count + 1):
        t = i / count
        x = 1.8 * t * t
        z = 5.0 - 8.0 * t
        y = 3.2 * t
        tangent = norm((3.6 * t, 0, -8.0))
        side = norm(cross(tangent, (0, 1, 0)))
        sections.append(((x, y, z), side, tangent))
    deck = []
    for i in range(count + 1):
        t = i / count
        c, side, tangent = sections[-1]
        if i == 0:
            continue
        deck.append(((c[0] + tangent[0] * 2.5 * t, 3.2, c[2] + tangent[2] * 2.5 * t), side, tangent))
    all_sections = sections + [deck[-1]]

    def edge(sec, offset, dy=0):
        c, side, _ = sec
        p = add(c, mul(side, offset))
        return (p[0], p[1] + dy, p[2])

    surface_tris = []
    for i in range(len(all_sections) - 1):
        a, b = all_sections[i], all_sections[i + 1]
        l0, r0 = edge(a, -width / 2), edge(a, width / 2)
        l1, r1 = edge(b, -width / 2), edge(b, width / 2)
        m.face([l0, r0, r1, l1], "steel" if i < count else "dark", (0, 1, 0))
        surface_tris.extend([[list(l0), list(r0), list(r1)], [list(l0), list(r1), list(l1)]])
        # Solid underside near entry; elevated sections have a fixed slab thickness.
        def lower(p):
            return (p[0], max(0, p[1] - .38), p[2])
        bl0, br0, bl1, br1 = map(lower, (l0, r0, l1, r1))
        m.face([bl0, br0, br1, bl1], "red", (0, -1, 0))
        for s in (-1, 1):
            p0, p1 = edge(a, s * width / 2), edge(b, s * width / 2)
            m.face([lower(p0), lower(p1), p1, p0], "orange", mul(a[1], s))
            # Hazard barriers outside the clear riding width.
            inner0, inner1 = edge(a, s * 2.0), edge(b, s * 2.0)
            outer0, outer1 = edge(a, s * 2.32), edge(b, s * 2.32)
            def up(p, h): return (p[0], p[1] + h, p[2])
            col = "yellow" if i % 2 == 0 else "red"
            m.face([inner0, inner1, up(inner1, .72), up(inner0, .72)], col, mul(a[1], -s))
            m.face([lower(outer0), lower(outer1), up(outer1, .72), up(outer0, .72)], col, mul(a[1], s))
            m.face([up(inner0, .72), up(outer0, .72), up(outer1, .72), up(inner1, .72)],
                   "white", (0, 1, 0))
            m.face([lower(inner0), lower(outer0), lower(outer1), lower(inner1)], "red", (0, -1, 0))
            m.meta["colliders"].append({"type": "convex", "points": [list(p) for p in
                [inner0, inner1, outer0, outer1, up(inner0, .72), up(inner1, .72),
                 up(outer0, .72), up(outer1, .72)]]})
            # Lane markings.
            q0, q1 = edge(a, s * 1.65, .008), edge(b, s * 1.65, .008)
            q2, q3 = edge(b, s * 1.78, .008), edge(a, s * 1.78, .008)
            m.face([q0, q1, q2, q3], "white", (0, 1, 0))
        if i % 2 == 0 and i < count:
            p = vlerp(a[0], b[0], .2)
            q = vlerp(a[0], b[0], .75)
            p = add(p, (0, .009, 0)); q = add(q, (0, .009, 0))
            sd = a[1]
            m.face([add(p, mul(sd, -.07)), add(p, mul(sd, .07)),
                    add(q, mul(sd, .07)), add(q, mul(sd, -.07))], "yellow", (0, 1, 0))

    for sec, sign in ((all_sections[0], -1), (all_sections[-1], 1)):
        l, r = edge(sec, -2.32), edge(sec, 2.32)
        direction = mul(sec[2], sign)
        if sign > 0:
            m.face([(l[0], 2.82, l[2]), (r[0], 2.82, r[2]), r, l], "red", direction)
        for s in (-1, 1):
            p, q = edge(sec, s * 2), edge(sec, s * 2.32)
            bottom = max(0, sec[0][1] - .38)
            m.face([(p[0], bottom, p[2]), (q[0], bottom, q[2]),
                    (q[0], q[1] + .72, q[2]), (p[0], p[1] + .72, p[2])], "yellow", direction)
    for idx in (5, 8, 9):
        sec = all_sections[idx]
        for s in (-1, 1):
            p = edge(sec, s * 1.45)
            top = p[1] - .38
            m.box((p[0], top / 2, p[2]), (.48, top, .48), "orange")
            m.box((p[0], .10, p[2]), (.78, .20, .78), "red")
            collider(m, (p[0], top / 2, p[2]), (.48, top, .48))
        m.beam(edge(sec, -1.8, -.55), edge(sec, 1.8, -.55), .30, .30, "red")
    end = all_sections[-1]
    rail(m, [edge(end, -2, 0), edge(end, 2, 0)], "orange_glow", radius=.085, ident="overpass_coping")
    for s in (-1, 1):
        rail(m, [edge(sec, s * 2.16, .80) for sec in all_sections], "orange_glow",
             radius=.065, color="chrome", ident="overpass_left" if s < 0 else "overpass_right")
    m.meta["collision"] = {"type": "trimesh", "triangles": surface_tris}
    m.meta["colliders"].append({"type": "trimesh", "triangles": surface_tris})
    m.meta["transfer"] = {
        "entry": list(all_sections[0][0]), "exit": list(end[0]),
        "entry_direction": list(all_sections[0][2]), "exit_direction": list(end[2]),
        "width": width, "centerline": [list(s[0]) for s in all_sections],
        "angle_degrees": round(math.degrees(math.atan2(end[2][0], -end[2][2])), 3)
    }
    m.meta["coping"] = {"spline": "overpass_coping", "material": "steel"}

    m = new("sunset_pier_rail_chain", "ramps")
    box(m, (0, .20, 0), (3.0, .16, 8.0), "red", solid=True)
    for i in range(10):
        z0 = -4 + i * .8
        m.bounds_box((-1.5, .28, z0 + .012), (1.5, .34, z0 + .788),
                     "wood" if i % 3 else "orange")
    for z in (-3.5, 0, 3.5):
        for x in (-1.22, 1.22):
            m.cyl(x, z, 0, .28, .18, "teal", sides=8)
    pts = [(0, 1.05, 4), (0, 1.05, -4)]
    rail(m, pts, "orange_glow", ident="pier_main")
    m.tube([(0, .91, 3.8), (0, .91, -3.8)], .035, "orange_glow", sides=4)
    for z in (-3.5, -1.17, 1.17, 3.5):
        m.cyl(0, z, .34, .40, .20, "teal", sides=8)
        m.cyl(0, z, .40, 1.0, .07, "teal", sides=8)
        m.cyl(0, z, .83, .96, .11, "yellow", sides=8)
    for x in (-1.25, 1.25):
        for z in (-3.65, 3.65):
            m.cyl(x, z, .34, .85, .13, "teal", sides=8)
            m.cyl(x, z, .85, .96, .19, "yellow", sides=8)
            m.cyl(x, z, .62, .70, .145, "orange_glow", sides=8)
        m.box((x, .345, 0), (.09, .012, 6.6), "yellow")
    m.meta["deck_height_m"] = .34
    m.meta["module_length_m"] = 8.0


def speaker(m, cx, cy, front, radius, accent, sides=12):
    # Recessed-looking cone built from concentric rings facing +Z.
    rings = [
        (radius, front, accent),
        (radius * .84, front + .025, "ink"),
        (radius * .70, front - .015, "dark"),
        (radius * .30, front - .10, "steel"),
    ]
    def p(r, z, j):
        a = TAU * j / sides
        return (cx + r * math.cos(a), cy + r * math.sin(a), z)
    for k in range(len(rings) - 1):
        r0, z0, col = rings[k]
        r1, z1, _ = rings[k + 1]
        for j in range(sides):
            m.face([p(r0, z0, j), p(r0, z0, j + 1), p(r1, z1, j + 1), p(r1, z1, j)],
                   col, (0, 0, 1))
    m.tube([(cx, cy, front - .10), (cx, cy, front + .015)], radius * .30,
           accent, sides=sides, end_radius=radius * .16)


def build_nightclub():
    m = new("nightclub_dj_booth_perimeter", "props")
    deck = 1.05
    box(m, (0, deck / 2, 0), (8.0, deck, 5.0), "purple", solid=True)
    m.box((0, deck - .025, 0), (8.0, .05, 5.0), "violet")
    # Dance-floor tiles on the raised deck.
    colors = ["teal", "purple", "blue", "pink"]
    for ix in range(8):
        for iz in range(5):
            x0, z0 = -3.9 + ix * .975, -2.4 + iz * .96
            y = deck + .004
            m.face([(x0 + .025, y, z0 + .025), (x0 + .95, y, z0 + .025),
                    (x0 + .95, y, z0 + .935), (x0 + .025, y, z0 + .935)],
                   colors[(ix + 2 * iz) % 4], (0, 1, 0))
    hazard_front(m, -3.85, 3.85, .12, .36, 2.506, "pink", "yellow", spacing=.55)
    front_quad(m, -3.85, 3.85, .86, .96, 2.508, "cyan_glow")
    for s in (-1, 1):
        base.side_stripes(m, s * 4.006, s, -2.35, 2.35, .12, .36, "yellow", "pink", .55)
        m.face([(s * 4.008, .86, -2.4), (s * 4.008, .86, 2.4),
                (s * 4.008, .96, 2.4), (s * 4.008, .96, -2.4)], "cyan_glow", (s, 0, 0))

    # Rear access ramp leaves the three-sided perimeter available for grinding.
    m.face([(-1.3, 0, -5.0), (1.3, 0, -5.0), (1.3, deck, -2.5), (-1.3, deck, -2.5)],
           "violet", (0, 1, 0))
    for s in (-1, 1):
        m.face([(s * 1.3, 0, -5), (s * 1.3, 0, -2.5), (s * 1.3, deck, -2.5)],
               "purple", (s, 0, 0))
    m.face([(-1.3, 0, -5), (1.3, 0, -5), (1.3, 0, -2.5), (-1.3, 0, -2.5)],
           "purple", (0, -1, 0))
    m.meta["colliders"].append({"type": "convex", "points": [
        [-1.3, 0, -5], [1.3, 0, -5], [-1.3, 0, -2.5], [1.3, 0, -2.5],
        [-1.3, deck, -2.5], [1.3, deck, -2.5]]})

    y = 2.10
    perimeter = [(-3.8, y, -2.3)]
    for j in range(5):
        a = math.pi - (math.pi / 2) * j / 4
        perimeter.append((-3.4 + .4 * math.cos(a), y, 1.9 + .4 * math.sin(a)))
    for j in range(5):
        a = math.pi / 2 - (math.pi / 2) * j / 4
        perimeter.append((3.4 + .4 * math.cos(a), y, 1.9 + .4 * math.sin(a)))
    perimeter.append((3.8, y, -2.3))
    rail(m, perimeter, "pink_glow", color="cyan_glow", ident="dj_three_sided_perimeter")
    for x, z in [(-3.8, -2.3), (-3.8, 0), (-3.4, 2.3), (-1.27, 2.3),
                 (1.27, 2.3), (3.4, 2.3), (3.8, 0), (3.8, -2.3)]:
        m.cyl(x, z, deck, y - .05, .065, "yellow", sides=6)
        m.cyl(x, z, deck, deck + .06, .14, "purple", sides=6)

    # DJ console faces the front (+Z).
    box(m, (0, deck + .52, .55), (3.4, 1.04, 1.0), "blue", solid=True)
    m.box((0, deck + 1.08, .55), (3.65, .12, 1.18), "pink")
    for x in (-1.05, 1.05):
        m.cyl(x, .55, deck + 1.14, deck + 1.18, .39, "white", sides=12)
        m.cyl(x, .55, deck + 1.18, deck + 1.21, .34, "ink", sides=12)
        m.cyl(x, .55, deck + 1.21, deck + 1.225, .11, "yellow", sides=8)
        m.beam((x + .40, deck + 1.20, .20), (x + .18, deck + 1.23, .65), .035, .035, "chrome")
    for i in range(4):
        x = -.30 + i * .20
        m.box((x, deck + 1.16, .55), (.07, .04, .48), "ink")
        m.box((x, deck + 1.19, .43 + (i % 3) * .12), (.13, .04, .08), "cyan_glow")
    for i in range(7):
        x = -1.35 + i * .45
        h = [.25, .45, .65, .78, .55, .38, .25][i]
        front_quad(m, x - .12, x + .12, deck + .12, deck + .12 + h, 1.056,
                   "cyan_glow" if i % 2 == 0 else "pink_glow")
    wall(m, (0, deck / 2, 2.508), 8, deck)
    m.meta["deck_height_m"] = deck
    m.meta["access"] = {"entry": [0, 0, -5], "exit": [0, deck, -2.5], "width": 2.6}

    m = new("nightclub_speaker_wall_ride", "props")
    # Three-by-three speaker monolith with a continuous front wall-ride plane.
    box(m, (0, 3.0, -.15), (7.2, 6.0, 1.5), "purple", solid=True)
    for row in range(3):
        for col in range(3):
            cx = (col - 1) * 2.35
            cy = 1.0 + row * 2.0
            accent = ["cyan_glow", "pink_glow", "yellow_glow"][(row + col) % 3]
            front_quad(m, cx - 1.10, cx + 1.10, cy - .91, cy + .91, .605,
                       "blue" if (row + col) % 2 == 0 else "teal")
            if row == 1 and col == 1:
                graffiti(m, (cx, cy, .635), 2.20, 1.82, color="yellow")
                continue
            # Speaker cabinet front is recessed behind the outer riding plane.
            if row == 0:
                speaker(m, cx, cy, .60, .82, accent, sides=12)
            else:
                speaker(m, cx, cy - .20, .60, .60, accent, sides=10)
                disc(m, (cx, cy + .62, .615), .19, "ink", sides=8)
                disc(m, (cx, cy + .62, .620), .10, accent, sides=8)
    for x in (-3.54, -1.175, 1.175, 3.54):
        m.box((x, 3.0, .60), (.12, 6.0, .10), "pink")
    for yy in (.07, 2.0, 4.0, 5.93):
        m.box((0, yy, .60), (7.2, .12, .10), "violet")
    rail(m, [(-3.6, 6.12, .52), (3.6, 6.12, .52)], "pink_glow", ident="speaker_top")
    for x in (-3.3, 0, 3.3):
        m.box((x, 6.03, .52), (.15, .10, .15), "yellow")
    for s in (-1, 1):
        x = s * 3.606
        for row in range(3):
            yy = .45 + row * 2
            m.face([(x, yy, -.65), (x, yy, .35), (x, yy + 1.1, .35), (x, yy + 1.1, -.65)],
                   "teal" if row % 2 == 0 else "pink", (s, 0, 0))
        m.box((s * 2.8, .12, -.95), (.65, .24, .5), "blue")
    wall(m, (0, 3.0, .65), 7.2, 6.0)
    graffiti(m, (0, 3.0, -.906), 6.6, 5.2, (0, 0, -1), "blue")
    wall(m, (0, 3.0, -.906), 7.2, 6.0, (0, 0, -1))

    m = new("nightclub_light_truss_skyrail", "ramps")
    # Grounded side towers suspend the concert truss above the riding area.
    for s in (-1, 1):
        x = s * 4.6
        box(m, (x, .12, 0), (1.1, .24, 1.5), "purple", solid=True)
        for dx in (-.28, .28):
            for dz in (-.28, .28):
                m.tube([(x + dx, .24, dz), (x + dx, 4.65, dz)], .055, "violet", sides=4)
        for k in range(4):
            y0, y1 = .24 + k * 1.1, .24 + (k + 1) * 1.1
            for dz in (-.28, .28):
                m.beam((x - .28, y0, dz), (x + .28, y1, dz), .055, .055, "pink")
            m.beam((x + s * .28, y0, -.28), (x + s * .28, y1, .28), .055, .055, "teal")
        collider(m, (x, 2.4, 0), (.68, 4.8, .68))
        m.box((x, 4.65, 0), (.85, .22, .85), "yellow")

    # Horizontal triangular/rectangular truss.
    for y in (2.55, 3.02):
        for z in (-.38, .38):
            m.tube([(-4.6, y, z), (4.6, y, z)], .065, "teal", sides=6)
    for i in range(8):
        x0, x1 = -4.6 + i * 1.15, -4.6 + (i + 1) * 1.15
        for z in (-.38, .38):
            m.beam((x0, 2.55 if i % 2 == 0 else 3.02, z),
                   (x1, 3.02 if i % 2 == 0 else 2.55, z), .055, .055, "violet")
        m.beam((x0, 2.55, -.38), (x0, 2.55, .38), .055, .055, "pink")
    for x in (-3.4, 3.4):
        m.tube([(x, 3.02, 0), (math.copysign(4.6, x), 4.65, 0)], .035, "chrome", sides=4)
    rail(m, [(-4.6, 3.2, 0), (4.6, 3.2, 0)], "cyan_glow", ident="light_truss_skyrail")
    for x in (-4.3, -2.15, 0, 2.15, 4.3):
        m.cyl(x, 0, 3.02, 3.14, .055, "yellow", sides=6)
    lights = []
    for i, x in enumerate((-3.6, -2.16, -.72, .72, 2.16, 3.6)):
        col = ["pink_glow", "cyan_glow", "yellow_glow"][i % 3]
        m.box((x, 2.43, 0), (.12, .24, .12), "purple")
        m.box((x, 2.25, 0), (.62, .12, .48), "pink" if i % 2 == 0 else "blue")
        direction = norm((0, -.65, .76))
        c = (x, 2.02, .02)
        a = sub(c, mul(direction, .22))
        b = add(c, mul(direction, .25))
        m.tube([a, b], .22, "purple", sides=8, end_radius=.29)
        disc(m, add(b, mul(direction, .006)), .245, col, direction, sides=8)
        lights.append({"position": list(b), "direction": list(direction), "color": col})
    m.meta["lighting_pods"] = lights
    m.meta["suspension"] = {"type": "suspended_between_towers", "clearance_m": 1.7}

    m = new("nightclub_neon_floor_ramp", "ramps")
    w, length_z, h = 4.0, 6.0, 1.8
    profile = [(3.0, 0.0), (-2.2, h), (-3.0, h)]
    build_profile_ramp(m, w, profile, "purple", "blue")

    def at(x, z, lift=.008):
        y = base.surface_height(profile, z)
        return (x, y + lift, z)

    # Chevron strips follow the planar slope and point toward the -Z launch.
    for j, z in enumerate((2.15, 1.05, -.05, -1.15)):
        col = "cyan_glow" if j % 2 == 0 else "pink_glow"
        for s in (-1, 1):
            pts2 = [(0, z - .48), (s * 1.35, z + .30),
                    (s * 1.35, z + .64), (0, z - .14)]
            pts = [at(x, zz) for x, zz in pts2]
            m.face(pts, col, (0, 1, 0))
    for s in (-1, 1):
        for (z0, y0), (z1, y1) in zip(profile[:-1], profile[1:]):
            xa, xb = sorted((s * 1.72, s * 1.94))
            # Trim begins exactly at ground level at the entry.
            pts = []
            for x, z in ((xa, z0), (xb, z0), (xb, z1), (xa, z1)):
                lift = 0 if z == 3.0 else .008
                pts.append(at(x, z, lift))
            m.face(pts, "pink_glow" if s < 0 else "cyan_glow", (0, 1, 0))
        x = s * (w / 2 + .006)
        base.side_stripes(m, x, s, -2.95, -.3, .12, .65, "yellow", "pink", .48)
        m.tube([(s * 2.0, .10, 2.70), (s * 2.0, h - .04, -2.2),
                (s * 2.0, h - .04, -3.0)], .045, "cyan_glow", sides=4)
    rail(m, [(-2, h, -2.2), (2, h, -2.2)], "pink_glow", radius=.065, ident="neon_ramp_lip")
    hazard_front(m, -1.9, 1.9, .15, 1.6, -3.006, "pink", "yellow", side=-1, spacing=.5)
    m.meta["entry_flush"] = True


def finalize(m):
    lo, hi = m.bounds()
    require(lo[1] >= -1e-6, f"{m.name}: geometry below ground: {lo[1]}")
    d = (-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2)
    m.translate(d)
    seen = set()

    def point(p):
        return [p[0] + d[0], p[1] + d[1], p[2] + d[2]]

    def walk(obj):
        if isinstance(obj, (dict, list)):
            if id(obj) in seen:
                return
            seen.add(id(obj))
        if isinstance(obj, dict):
            for k, v in obj.items():
                if k in ("center", "position", "start", "end", "entry", "exit") and isinstance(v, list):
                    obj[k] = point(v)
                elif k in ("points", "centerline"):
                    obj[k] = [point(p) for p in v]
                elif k == "triangles":
                    obj[k] = [[point(p) for p in tri] for tri in v]
                elif k in ("profile_zy", "riding_profile_zy"):
                    obj[k] = [[p[0] + d[2], p[1] + d[1]] for p in v]
                else:
                    walk(v)
        elif isinstance(obj, list):
            for v in obj:
                walk(v)

    # Display faces were already translated by Mesh.translate.
    seen.add(id(m.meta.get("display_faces", [])))
    walk(m.meta)


def unpack(data):
    magic, version, total = struct.unpack_from("<4sII", data)
    require(magic == b"glTF" and version == 2 and total == len(data), "invalid GLB header")
    n, kind = struct.unpack_from("<I4s", data, 12)
    require(kind == b"JSON", "missing JSON chunk")
    doc = json.loads(data[20:20 + n])
    bn, bk = struct.unpack_from("<I4s", data, 20 + n)
    require(bk == b"BIN\x00", "missing binary chunk")
    return doc, bytearray(data[28 + n:28 + n + bn])


def pack(doc, binary):
    binary.extend(b"\x00" * ((-len(binary)) % 4))
    doc["buffers"][0]["byteLength"] = len(binary)
    js = json.dumps(doc, separators=(",", ":"), sort_keys=True).encode("utf8")
    js += b" " * ((-len(js)) % 4)
    total = 28 + len(js) + len(binary)
    return (struct.pack("<4sII", b"glTF", 2, total) +
            struct.pack("<I4s", len(js), b"JSON") + js +
            struct.pack("<I4s", len(binary), b"BIN\x00") + bytes(binary))


def encode(m):
    original_category = m.category
    m.category = "kits/" + m.kit
    try:
        doc, binary = unpack(base.encode(m))
    finally:
        m.category = original_category

    def append(data):
        binary.extend(b"\x00" * ((-len(binary)) % 4))
        doc["bufferViews"].append({"buffer": 0, "byteOffset": len(binary), "byteLength": len(data)})
        binary.extend(data)
        return len(doc["bufferViews"]) - 1

    # Embed the same shared palette and artwork for portable Unity/Godot copies.
    for i, image in enumerate(doc["images"]):
        if i == 0:
            content = (ARENA / "arena_palette.png").read_bytes()
        elif i == 1:
            content = (ARENA / "arena_palette_emissive.png").read_bytes()
        else:
            content = m.artwork
        require(content is not None, f"{m.name}: missing artwork")
        doc["images"][i] = {"bufferView": append(content), "mimeType": "image/png",
                            "name": image["name"] if i < 2 else "DaylightVinyl"}

    zones = m.meta.get("_decal_planes", [])
    if zones:
        for primitive in doc["meshes"][0]["primitives"]:
            part = m.parts["palette" if primitive["material"] == 0 else "display"]
            uvs = []
            for p, n in zip(part["p"], part["n"]):
                uv = (0.0, 0.0)
                for z in zones:
                    rel = sub(p, z["center"])
                    if dot(n, z["normal"]) > .999 and abs(dot(rel, z["normal"])) < 1e-5:
                        u = dot(rel, z["right"]) / z["width"] + .5
                        v = .5 - rel[1] / z["height"]
                        if -1e-5 <= u <= 1 + 1e-5 and -1e-5 <= v <= 1 + 1e-5:
                            uv = (min(1, max(0, u)), min(1, max(0, v)))
                            break
                uvs.append(uv)
            flat = [c for uv in uvs for c in uv]
            view = append(struct.pack("<" + "f" * len(flat), *flat))
            doc["bufferViews"][view]["target"] = 34962
            doc["accessors"].append({"bufferView": view, "componentType": 5126,
                                     "count": len(uvs), "type": "VEC2"})
            primitive["attributes"]["TEXCOORD_1"] = len(doc["accessors"]) - 1
    doc["asset"]["generator"] = "CyberSkate build_atmosphere_kits.py"
    doc["nodes"][0]["extras"].update({"kit": m.kit, "preferred_atmosphere": THEMES[m.kit]})
    return pack(doc, binary)


def clean(v):
    if isinstance(v, float):
        r = round(v, 6)
        return 0.0 if r == 0 else r
    if isinstance(v, list):
        return [clean(x) for x in v]
    if isinstance(v, tuple):
        return [clean(x) for x in v]
    if isinstance(v, dict):
        return {k: clean(x) for k, x in v.items() if not k.startswith("_")}
    return v


def chain(points, prefix, kind="grind_rail"):
    return [
        {"id": prefix + "_start", "type": kind, "position": list(points[0]),
         "outward_tangent": list(norm(sub(points[0], points[1]))),
         "travel_tangent": list(norm(sub(points[1], points[0]))), "bidirectional": True},
        {"id": prefix + "_end", "type": kind, "position": list(points[-1]),
         "outward_tangent": list(norm(sub(points[-1], points[-2]))),
         "travel_tangent": list(norm(sub(points[-1], points[-2]))), "bidirectional": True}
    ]


def image_bytes(doc, binary, index):
    im = doc["images"][index]
    v = doc["bufferViews"][im["bufferView"]]
    return bytes(binary[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]])


def validate(m, path):
    name = m.name
    doc, prims = base.decode(path)
    require(len(doc["nodes"]) == 1 and len(doc["meshes"]) == 1 and
            doc["nodes"][0].get("mesh") == 0 and doc["nodes"][0]["name"] == name,
            f"{name}: expected one mesh node")
    require(not any(k in doc["nodes"][0] for k in ("translation", "rotation", "scale", "matrix")),
            f"{name}: transformed node")
    pts = [v for p in prims for v in p["p"]]
    tris = 0
    palette = {tuple(round(c, 6) for c in base.palette_uv(k)): k for k in base.PKEYS}
    area_total = saturated = bright = 0.0
    samples = []
    colors = set()
    for p in prims:
        require(len(p["p"]) == len(p["n"]) == len(p["uv"]), f"{name}: attribute count")
        for v in p["p"] + p["n"] + p["uv"]:
            require(all(math.isfinite(c) for c in v), f"{name}: non-finite value")
        for n in p["n"]:
            require(abs(length(n) - 1) < 1e-4, f"{name}: invalid normal")
        require(all(0 <= i < len(p["p"]) for i in p["i"]), f"{name}: invalid index")
        require(all(-1e-6 <= c <= 1 + 1e-6 for uv in p["uv"] for c in uv), f"{name}: invalid UV")
        for j in range(0, len(p["i"]), 3):
            ids = p["i"][j:j + 3]
            a, b, c = (p["p"][i] for i in ids)
            cn = cross(sub(b, a), sub(c, a))
            require(length(cn) > 1e-10, f"{name}: degenerate triangle")
            avg = tuple(sum(p["n"][i][k] for i in ids) for k in range(3))
            require(dot(cn, avg) > 0, f"{name}: inverted winding")
            if p["material"] == 0:
                key = palette[tuple(round(c, 6) for c in p["uv"][ids[0]])]
                colors.add(key)
                rgb = [int(base.PALETTE[key][0][k:k + 2], 16) / 255 for k in (0, 2, 4)]
                _, sat, val = colorsys.rgb_to_hsv(*rgb)
                area = length(cn) / 2
                area_total += area
                if sat >= .35:
                    saturated += area
                if val >= .5:
                    bright += area
                linear = [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in rgb]
                samples.append((dot(linear, (.2126, .7152, .0722)), area))
            else:
                ua, ub, uc = (p["uv"][i] for i in ids)
                e1, e2 = sub(b, a), sub(c, a)
                du1, dv1 = ub[0] - ua[0], ub[1] - ua[1]
                du2, dv2 = uc[0] - ua[0], uc[1] - ua[1]
                det = du1 * dv2 - du2 * dv1
                require(abs(det) > 1e-10, f"{name}: degenerate display UV")
                dpdu = mul(sub(mul(e1, dv2), mul(e2, dv1)), 1 / det)
                dpdv = mul(sub(mul(e2, du1), mul(e1, du2)), 1 / det)
                require(dot(cross(dpdu, mul(dpdv, -1)), avg) > 0, f"{name}: mirrored display UV")
            tris += 1

    lo = [min(p[k] for p in pts) for k in range(3)]
    hi = [max(p[k] for p in pts) for k in range(3)]
    require(abs(lo[1]) < 1e-6, f"{name}: min_y={lo[1]}")
    require(abs(lo[0] + hi[0]) < 2e-5 and abs(lo[2] + hi[2]) < 2e-5,
            f"{name}: pivot not centered")
    require(0 < tris <= 2000, f"{name}: triangle budget exceeded ({tris})")
    require(1 <= len(doc["materials"]) == len(prims) <= 2, f"{name}: material budget")
    require(bright / area_total >= .75, f"{name}: base albedo too dark")
    require(saturated / area_total >= .50, f"{name}: base albedo insufficiently saturated")

    for spline in m.meta["grind_splines"]:
        pp = spline["points"]
        require(len(pp) >= 2, f"{name}: short grind spline")
        for endpoint, neighbor in ((pp[0], pp[1]), (pp[-1], pp[-2])):
            direction = norm(sub(endpoint, neighbor))
            ring_pts = [p for p in pts if abs(dot(sub(p, endpoint), direction)) < 3e-5
                        and abs(length(sub(p, endpoint)) - spline["radius"]) < 3e-5]
            require(len(ring_pts) >= 8, f"{name}: missing grind endpoint {spline['id']}")

    if "riding_profile_zy" in m.meta:
        profile = m.meta["riding_profile_zy"]
        require(abs(profile[0][1]) < 1e-6, f"{name}: ramp entry is not flush")
        width = m.meta["collision"]["width"]
        for (z0, y0), (z1, y1) in zip(profile[:-1], profile[1:]):
            if abs(z1 - z0) < 1e-6:
                continue
            for t in (.25, .5, .75):
                z = lerp(z0, z1, t)
                expected = lerp(y0, y1, t)
                for x in (-width * .4, 0, width * .4):
                    actual = base.ray_height(prims, x, z)
                    # A steel coping lip can overhang the steep upper transition.
                    if actual is not None and actual - expected > .09:
                        for sp in m.meta["grind_splines"]:
                            if sp["id"] != "steel_coping":
                                continue
                            cp = sp["points"][0]
                            if math.hypot(actual - cp[1], z - cp[2]) <= sp["radius"] + 1e-4:
                                actual = expected
                    require(actual is not None and -.0001 <= actual - expected <= .09,
                            f"{name}: ramp surface mismatch at {(x, z)}: {actual}, expected {expected}")

    for z in m.meta.get("graffiti_zones", []):
        n = z["normal"]
        corners = []
        for u, v in ((0, 0), (1, 0), (1, 1), (0, 1)):
            corners.append(add(add(z["center"], mul(z["right"], (u - .5) * z["width"])),
                               (0, (.5 - v) * z["height"], 0)))
        for corner in corners:
            require(any(length(sub(p, corner)) < 3e-5 for p in pts),
                    f"{name}: graffiti corner missing")
        require(abs(length(n) - 1) < 1e-6, f"{name}: invalid graffiti normal")

    samples.sort()
    def percentile(q):
        acc = 0
        for lum, area in samples:
            acc += area
            if acc >= area_total * q:
                return lum
        return samples[-1][0]

    rel = path.relative_to(ARENA).as_posix()
    meta = clean(m.meta)
    splines = meta["grind_splines"]
    if "collision" not in meta:
        require(bool(splines), f"{name}: no collision")
        meta["collision"] = {"type": "grind_polyline", "points": splines[0]["points"],
                             "radius": splines[0]["radius"]}
    attachments = []
    tags = []
    if "spiral" in meta:
        category = "power_poles"
        tags += ["power_pole", "spiral", "vertical_launch", "chainable"]
        sp = meta["spiral"]
        c = sp["center"]
        attachments += [
            {"id": "base", "type": "power_pole", "position": list(c), "direction": [0, -1, 0]},
            {"id": "top", "type": "vertical_launch",
             "position": [c[0], sp["max_height_m"], c[2]], "direction": [0, 1, 0]}]
    elif "riding_profile_zy" in meta or "transfer" in meta:
        category = "ramps"
        tags += ["ramp", "launch", "chainable"]
        if "transfer" in meta:
            tr = meta["transfer"]
            attachments += [
                {"id": "entry", "type": "ground", "position": tr["entry"],
                 "outward_tangent": list(mul(tr["entry_direction"], -1))},
                {"id": "launch", "type": "air_transfer", "position": tr["exit"],
                 "outward_tangent": tr["exit_direction"]}]
        else:
            pr = meta["riding_profile_zy"]
            attachments += [
                {"id": "entry", "type": "ground", "position": [0, pr[0][1], pr[0][0]],
                 "outward_tangent": [0, 0, 1]},
                {"id": "launch", "type": "air_transfer", "position": [0, pr[-1][1], pr[-1][0]],
                 "outward_tangent": [0, 0, -1]}]
    elif meta.get("wallride_planes") and name != "nightclub_dj_booth_perimeter":
        category = "rideable_walls"
    else:
        category = "grind_rails"

    if splines:
        tags.append("grind_rail")
        if "chainable" not in tags:
            tags.append("chainable")
        for sp in splines:
            attachments += chain(sp["points"], sp["id"])
    walls = meta.get("wallride_planes", [])
    if walls:
        tags += ["rideable_wall", "wallride"]
        if "chainable" not in tags:
            tags.append("chainable")
        for i, w in enumerate(walls):
            n = w["normal"]
            right = norm(cross(mul(n, -1), (0, 1, 0)))
            for label, sign in (("left", -1), ("right", 1)):
                attachments.append({
                    "id": f"side_{i}_{label}", "type": "wallride",
                    "position": list(add(w["center"], mul(right, sign * w["width"] / 2))),
                    "normal": list(n), "outward_tangent": list(mul(right, sign)),
                    "bidirectional": True})
    zones = meta.get("graffiti_zones", [])
    if zones:
        tags.append("graffiti_spot")
    if name == "daylight_vinyl_billboard":
        tags.append("sign")
    if name == "nightclub_light_truss_skyrail":
        tags.append("lighting")

    entry = {
        "id": name, "path": "res://assets/arena/" + rel, "node": name,
        "category": m.category, "tri_count": tris,
        "material_count": len(doc["materials"]),
        "materials": [mat["name"] for mat in doc["materials"]],
        "bounds": {"min": clean(lo), "max": clean(hi),
                   "size": clean([b - a for a, b in zip(lo, hi)])},
        "pivot": "bottom-center", "instancing_group": name, "multimesh_ready": True,
        "integration": "additional", "placements": [],
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "kit": m.kit, "preferred_atmosphere": THEMES[m.kit],
        "unity_path": "StreamingAssets/arena/" + rel,
        "textures_embedded": True,
        "snap_grid_m": .5 if category == "power_poles" else 1.0,
        "snap_rotation_degrees": 15, "preserve_existing_placements": False,
        "stage_maker_reusable": True, "stage_maker_category": category,
        "stage_maker_tags": tags, "atmospheres_supported": list(base.ATMOSPHERES),
        "wallride_normal": walls[0]["normal"] if walls else None,
        "wallride_normals": [w["normal"] for w in walls],
        "spiral_radius_m": meta.get("spiral_radius_m"),
        "graffiti_zone_uv": zones[0] if zones else None,
        "chain_attachments": attachments, "chain_snap_tolerance_m": .25,
        "height_reference": "Rail centerline, matching the controller grind path.",
        "readability": {
            "base_albedo_contrast_p90_p10": round((percentile(.9) + .05) / (percentile(.1) + .05), 3),
            "emission_required": False,
            "palette_base_colors_include_neon_accents": True,
            "palette_color_count": len(colors),
            "textured_display": len(doc["materials"]) > 1,
            "saturated_area_fraction": round(saturated / area_total, 4),
            "bright_area_fraction": round(bright / area_total, 4)
        }
    }
    entry.update({k: v for k, v in meta.items() if k != "integration"})
    return clean(entry)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="verify existing outputs without writing")
    parser.add_argument("--no-unity", action="store_true", help="only build or check the Godot kit")
    args = parser.parse_args()
    ASSETS.clear()
    build_daylight()
    build_sunset()
    build_nightclub()
    require(len(ASSETS) == 12, "expected 12 assets")
    for filename, emissive in (("arena_palette.png", False), ("arena_palette_emissive.png", True)):
        require((ARENA / filename).read_bytes() == base.palette_png(emissive),
                f"{filename}: shared palette differs from base generator")

    entries, errors = [], []
    for m in ASSETS:
        try:
            finalize(m)
            path = ROOT / m.kit / (m.name + ".glb")
            data = encode(m)
            if args.check:
                require(path.is_file() and path.read_bytes() == data, f"{m.name}: missing or out of date")
            else:
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(data)
            # Keep embedded textures inside Godot resources instead of extracting
            # a separate PNG for every kit asset. Preserve Godot-assigned UIDs.
            imp = Path(str(path) + ".import")
            if not args.check:
                if imp.exists():
                    old = imp.read_text()
                    lines = [line for line in old.splitlines()
                             if not line.startswith("gltf/embedded_image_handling=")]
                    updated = "\n".join(lines) + "\n"
                    if "[params]" not in updated:
                        updated += "\n[params]\n"
                    updated = updated.replace("[params]\n", "[params]\n\ngltf/embedded_image_handling=3\n", 1)
                    if "gltf/embedded_image_handling=3" not in old:
                        imp.write_text(updated)
                else:
                    imp.write_text('[remap]\n\nimporter="scene"\nimporter_version=1\n'
                                   'type="PackedScene"\n\n[params]\n\n'
                                   'gltf/naming_version=1\ngltf/embedded_image_handling=3\n')
            else:
                require(imp.is_file() and "gltf/embedded_image_handling=3" in imp.read_text(),
                        f"{m.name}: Godot import settings missing or incorrect")
            entries.append(validate(m, path))
        except (ValueError, AssertionError, FileNotFoundError) as exc:
            errors.append(f"{m.name}: {exc}")
    if errors:
        for error in errors:
            print("ERROR:", error)
        raise SystemExit(1)

    expected = {ROOT / m.kit / (m.name + ".glb") for m in ASSETS}
    require(set(ROOT.rglob("*.glb")) == expected, "unexpected kit GLB files")
    original = json.loads((ARENA / "arena_manifest.json").read_text())
    manifest = {k: v for k, v in original.items() if k != "assets"}
    manifest.update({
        "integration_note": "Additive Stage Maker kits. Attach the supplied collision, grind, "
                            "wall-ride and spiral metadata when placing these assets.",
        "shared_textures": [],
        "texture_storage": "embedded",
        "asset_count": len(entries),
        "total_unique_triangles": sum(e["tri_count"] for e in entries),
        "assets": entries
    })
    content = json.dumps(manifest, indent=2) + "\n"
    manifest_path = ROOT / "kits_manifest.json"
    if args.check:
        require(manifest_path.is_file() and manifest_path.read_text() == content,
                "kits manifest is missing or out of date")
    else:
        manifest_path.write_text(content)

    if not args.no_unity:
        files = [p.relative_to(ROOT) for p in sorted(expected)] + [Path("kits_manifest.json")]
        for rel in files:
            src, dst = ROOT / rel, UNITY / rel
            if not args.check:
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(src, dst)
            require(dst.is_file() and hashlib.sha256(src.read_bytes()).digest() ==
                    hashlib.sha256(dst.read_bytes()).digest(), f"Unity parity failure: {rel}")

    for e in entries:
        print(f'{e["kit"] + "/" + e["id"]:48s} {e["tri_count"]:4d} tris '
              f'{e["material_count"]} mat  size={e["bounds"]["size"]}')
    print(f'PASS: {len(entries)} assets, {manifest["total_unique_triangles"]} triangles')


if __name__ == "__main__":
    main()
