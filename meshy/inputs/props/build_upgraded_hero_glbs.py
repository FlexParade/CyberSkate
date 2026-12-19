#!/usr/bin/env python3
"""
CyberSkate - Upgraded Cel-Shaded Hero Landmark & Prop GLB Generator
Outputs high-detail parametric hero GLBs under:
  /workspace/CyberSkate/meshy/inputs/props/upgraded_glb/

Pure Python 3 (struct, json, math, pathlib).
Every GLB follows CyberSkate v1.3 §2D & v1.5 conventions:
  - Binary glTF 2.0, right-handed Y-up, -Z forward, 1 unit = 1 m
  - Pivot at bottom-center (min Y = 0.0, XZ centered)
  - Crisp cel-shaded material palette with bold neon emissive accents & dark ink-trim framing
  - Strict v1.3 §2D poly budgets (props <= 2000 tris, skateable rails/pads <= 1500 tris)
"""
import json
import math
import pathlib
import struct

OUT_DIR = pathlib.Path("/workspace/CyberSkate/meshy/inputs/props/upgraded_glb")
OUT_DIR.mkdir(parents=True, exist_ok=True)


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_rgba(h, a=1.0):
    r = ((h >> 16) & 255) / 255.0
    g = ((h >> 8) & 255) / 255.0
    b = (h & 255) / 255.0
    return [srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), a]


def hex_to_emissive(h, strength=1.0):
    r = ((h >> 16) & 255) / 255.0
    g = ((h >> 8) & 255) / 255.0
    b = (h & 255) / 255.0
    return [min(1.0, srgb_to_linear(r) * strength),
            min(1.0, srgb_to_linear(g) * strength),
            min(1.0, srgb_to_linear(b) * strength)]


# Cel-shaded high-contrast PBR palette (JSRF / Bomb Rush Cyberfunk)
MATERIALS = {
    "ink_trim":       dict(color=0x111520, metalness=0.15, roughness=0.92),
    "dark_steel":     dict(color=0x262e3d, metalness=0.65, roughness=0.48),
    "mid_steel":      dict(color=0x586478, metalness=0.75, roughness=0.38),
    "chrome_cap":     dict(color=0xcfd8e6, metalness=0.90, roughness=0.22),
    "concrete":       dict(color=0x5d636e, metalness=0.05, roughness=0.90),
    "wood_tank":      dict(color=0x4a3b52, metalness=0.08, roughness=0.82),
    "hazard_yellow":  dict(color=0xffc81a, metalness=0.12, roughness=0.55),
    "cabinet_cyan":   dict(color=0x0d79a8, metalness=0.30, roughness=0.42),
    "cabinet_magenta":dict(color=0xb5186f, metalness=0.30, roughness=0.42),
    "spray_body":     dict(color=0x00d9ff, metalness=0.25, roughness=0.35),
    "spray_band":     dict(color=0xff2a85, metalness=0.20, roughness=0.35),
    "neon_cyan":      dict(color=0x00f5ff, metalness=0.05, roughness=0.20, emissive=0x00e5ff, strength=1.0),
    "neon_magenta":   dict(color=0xff2a9d, metalness=0.05, roughness=0.20, emissive=0xff1f8f, strength=1.0),
    "neon_yellow":    dict(color=0xffe600, metalness=0.05, roughness=0.20, emissive=0xffd500, strength=1.0),
    "neon_lime":      dict(color=0x7cff1c, metalness=0.05, roughness=0.20, emissive=0x66ff00, strength=1.0),
    "neon_orange":    dict(color=0xff6a00, metalness=0.05, roughness=0.20, emissive=0xff5500, strength=1.0),
    "white_glow":     dict(color=0xf2f8ff, metalness=0.05, roughness=0.25, emissive=0xdcf2ff, strength=0.85),
}


def v_sub(a, b): return (a[0] - b[0], a[1] - b[1], a[2] - b[2])
def v_cross(a, b): return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])
def v_norm(a):
    l = math.sqrt(a[0]*a[0] + a[1]*a[1] + a[2]*a[2])
    return (0.0, 1.0, 0.0) if l < 1e-12 else (a[0]/l, a[1]/l, a[2]/l)


class MeshBuilder:
    def __init__(self, name):
        self.name = name
        self.prims = {}  # mat_name -> list of (p0, p1, p2, n0, n1, n2)

    def add_tri(self, mat, p0, p1, p2, smooth_normals=None):
        if smooth_normals is not None:
            n0, n1, n2 = smooth_normals
        else:
            n = v_norm(v_cross(v_sub(p1, p0), v_sub(p2, p0)))
            n0 = n1 = n2 = n
        self.prims.setdefault(mat, []).append((p0, p1, p2, n0, n1, n2))

    def add_quad(self, mat, p0, p1, p2, p3, smooth_normals=None):
        if smooth_normals is not None:
            n0, n1, n2, n3 = smooth_normals
            self.add_tri(mat, p0, p1, p2, (n0, n1, n2))
            self.add_tri(mat, p0, p2, p3, (n0, n2, n3))
        else:
            self.add_tri(mat, p0, p1, p2)
            self.add_tri(mat, p0, p2, p3)

    def add_box(self, mat, cx, cy, cz, sx, sy, sz, rot_y=0.0, rot_x=0.0, rot_z=0.0):
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        corners = [
            (-hx, -hy, -hz), ( hx, -hy, -hz), ( hx,  hy, -hz), (-hx,  hy, -hz),
            (-hx, -hy,  hz), ( hx, -hy,  hz), ( hx,  hy,  hz), (-hx,  hy,  hz),
        ]
        cy_, sy_ = math.cos(rot_y), math.sin(rot_y)
        cx_, sx_ = math.cos(rot_x), math.sin(rot_x)
        cz_, sz_ = math.cos(rot_z), math.sin(rot_z)

        def xform(p):
            x, y, z = p
            if rot_z:
                x, y = x * cz_ - y * sz_, x * sz_ + y * cz_
            if rot_x:
                y, z = y * cx_ - z * sx_, y * sx_ + z * cx_
            if rot_y:
                x, z = x * cy_ + z * sy_, -x * sy_ + z * cy_
            return (x + cx, y + cy, z + cz)

        v = [xform(c) for c in corners]
        faces = [
            (4, 5, 6, 7),  # +Z
            (1, 0, 3, 2),  # -Z
            (5, 1, 2, 6),  # +X
            (0, 4, 7, 3),  # -X
            (7, 6, 2, 3),  # +Y
            (0, 1, 5, 4),  # -Y
        ]
        for a, b, c, d in faces:
            self.add_quad(mat, v[a], v[b], v[c], v[d])

    def add_cylinder(self, mat, cx, y0, cz, r0, r1, height, segs=16, cap_bot=True, cap_top=True):
        y1 = y0 + height
        ring0, ring1 = [], []
        for i in range(segs):
            ang = 2.0 * math.pi * i / segs
            ca, sa = math.cos(ang), math.sin(ang)
            ring0.append((cx + r0 * ca, y0, cz + r0 * sa))
            ring1.append((cx + r1 * ca, y1, cz + r1 * sa))
        for i in range(segs):
            j = (i + 1) % segs
            self.add_quad(mat, ring0[i], ring0[j], ring1[j], ring1[i])
        if cap_top and r1 > 1e-6:
            tc = (cx, y1, cz)
            for i in range(segs):
                j = (i + 1) % segs
                self.add_tri(mat, tc, ring1[i], ring1[j])
        if cap_bot and r0 > 1e-6:
            bc = (cx, y0, cz)
            for i in range(segs):
                j = (i + 1) % segs
                self.add_tri(mat, bc, ring0[j], ring0[i])

    def add_torus(self, mat, cx, cy, cz, major_r, minor_r, segs_u=20, segs_v=8):
        grid = []
        for iu in range(segs_u):
            u = 2.0 * math.pi * iu / segs_u
            cu, su = math.cos(u), math.sin(u)
            row = []
            for iv in range(segs_v):
                v = 2.0 * math.pi * iv / segs_v
                cv, sv = math.cos(v), math.sin(v)
                r = major_r + minor_r * cv
                row.append((cx + r * cu, cy + minor_r * sv, cz + r * su))
            grid.append(row)
        for iu in range(segs_u):
            ju = (iu + 1) % segs_u
            for iv in range(segs_v):
                jv = (iv + 1) % segs_v
                self.add_quad(mat, grid[iu][iv], grid[ju][iv], grid[ju][jv], grid[iu][jv])

    def add_strut(self, mat, p0, p1, radius, segs=6):
        dx, dy, dz = p1[0]-p0[0], p1[1]-p0[1], p1[2]-p0[2]
        length = math.sqrt(dx*dx + dy*dy + dz*dz)
        if length < 1e-6:
            return
        axis = (dx/length, dy/length, dz/length)
        up = (0.0, 1.0, 0.0) if abs(axis[1]) < 0.95 else (1.0, 0.0, 0.0)
        u = v_norm(v_cross(up, axis))
        v = v_norm(v_cross(axis, u))
        r0, r1 = [], []
        for i in range(segs):
            ang = 2.0 * math.pi * i / segs
            ca, sa = math.cos(ang), math.sin(ang)
            off = ((u[0]*ca + v[0]*sa)*radius, (u[1]*ca + v[1]*sa)*radius, (u[2]*ca + v[2]*sa)*radius)
            r0.append((p0[0]+off[0], p0[1]+off[1], p0[2]+off[2]))
            r1.append((p1[0]+off[0], p1[1]+off[1], p1[2]+off[2]))
        for i in range(segs):
            j = (i + 1) % segs
            self.add_quad(mat, r0[i], r0[j], r1[j], r1[i])

    def add_tube_along(self, mat, pts, radius, segs=12, cap=True):
        rings = []
        for idx, p in enumerate(pts):
            if idx == 0:
                t = v_norm(v_sub(pts[1], pts[0]))
            elif idx == len(pts) - 1:
                t = v_norm(v_sub(pts[-1], pts[-2]))
            else:
                t = v_norm(v_sub(pts[idx+1], pts[idx-1]))
            up = (0.0, 1.0, 0.0) if abs(t[1]) < 0.95 else (1.0, 0.0, 0.0)
            u = v_norm(v_cross(up, t))
            v = v_norm(v_cross(t, u))
            ring = []
            for i in range(segs):
                ang = 2.0 * math.pi * i / segs
                ca, sa = math.cos(ang), math.sin(ang)
                ring.append((
                    p[0] + (u[0]*ca + v[0]*sa)*radius,
                    p[1] + (u[1]*ca + v[1]*sa)*radius,
                    p[2] + (u[2]*ca + v[2]*sa)*radius,
                ))
            rings.append(ring)
        for k in range(len(rings) - 1):
            r0, r1 = rings[k], rings[k+1]
            for i in range(segs):
                j = (i + 1) % segs
                self.add_quad(mat, r0[i], r0[j], r1[j], r1[i])
        if cap and len(rings) >= 2:
            for i in range(segs):
                j = (i + 1) % segs
                self.add_tri(mat, pts[0], rings[0][j], rings[0][i])
                self.add_tri(mat, pts[-1], rings[-1][i], rings[-1][j])

    def center_and_ground(self):
        all_pts = []
        for tris in self.prims.values():
            for p0, p1, p2, *_ in tris:
                all_pts.extend((p0, p1, p2))
        if not all_pts:
            return
        min_x = min(p[0] for p in all_pts)
        max_x = max(p[0] for p in all_pts)
        min_y = min(p[1] for p in all_pts)
        min_z = min(p[2] for p in all_pts)
        max_z = max(p[2] for p in all_pts)
        ox = 0.5 * (min_x + max_x)
        oy = min_y
        oz = 0.5 * (min_z + max_z)
        for mat, tris in self.prims.items():
            self.prims[mat] = [
                ((p0[0]-ox, p0[1]-oy, p0[2]-oz),
                 (p1[0]-ox, p1[1]-oy, p1[2]-oz),
                 (p2[0]-ox, p2[1]-oy, p2[2]-oz),
                 n0, n1, n2)
                for p0, p1, p2, n0, n1, n2 in tris
            ]

    def export_glb(self, out_path):
        self.center_and_ground()
        mat_names = sorted(self.prims.keys())
        mat_list = []
        for mn in mat_names:
            spec = MATERIALS[mn]
            m = {
                "name": mn,
                "pbrMetallicRoughness": {
                    "baseColorFactor": hex_to_rgba(spec["color"]),
                    "metallicFactor": spec["metalness"],
                    "roughnessFactor": spec["roughness"],
                },
                "doubleSided": False,
            }
            if "emissive" in spec:
                m["emissiveFactor"] = hex_to_emissive(spec["emissive"], spec.get("strength", 1.0))
            mat_list.append(m)

        bin_chunks = bytearray()
        buffer_views = []
        accessors = []
        primitives = []
        total_tris = 0

        def pad4():
            rem = len(bin_chunks) % 4
            if rem:
                bin_chunks.extend(b"\x00" * (4 - rem))

        for mi, mn in enumerate(mat_names):
            tris = self.prims[mn]
            total_tris += len(tris)
            pos_data = bytearray()
            nrm_data = bytearray()
            idx_data = bytearray()
            xs, ys, zs = [], [], []
            v_idx = 0
            for p0, p1, p2, n0, n1, n2 in tris:
                for p, n in ((p0, n0), (p1, n1), (p2, n2)):
                    pos_data.extend(struct.pack("<fff", *p))
                    nrm_data.extend(struct.pack("<fff", *n))
                    xs.append(p[0]); ys.append(p[1]); zs.append(p[2])
                idx_data.extend(struct.pack("<III", v_idx, v_idx + 1, v_idx + 2))
                v_idx += 3

            # Position
            pad4()
            p_off = len(bin_chunks)
            bin_chunks.extend(pos_data)
            p_bv = len(buffer_views)
            buffer_views.append({"buffer": 0, "byteOffset": p_off, "byteLength": len(pos_data), "target": 34962})
            p_acc = len(accessors)
            accessors.append({
                "bufferView": p_bv, "componentType": 5126, "count": v_idx, "type": "VEC3",
                "min": [min(xs), min(ys), min(zs)],
                "max": [max(xs), max(ys), max(zs)],
            })

            # Normal
            pad4()
            n_off = len(bin_chunks)
            bin_chunks.extend(nrm_data)
            n_bv = len(buffer_views)
            buffer_views.append({"buffer": 0, "byteOffset": n_off, "byteLength": len(nrm_data), "target": 34962})
            n_acc = len(accessors)
            accessors.append({
                "bufferView": n_bv, "componentType": 5126, "count": v_idx, "type": "VEC3",
            })

            # Indices
            pad4()
            i_off = len(bin_chunks)
            bin_chunks.extend(idx_data)
            i_bv = len(buffer_views)
            buffer_views.append({"buffer": 0, "byteOffset": i_off, "byteLength": len(idx_data), "target": 34963})
            i_acc = len(accessors)
            accessors.append({
                "bufferView": i_bv, "componentType": 5125, "count": v_idx, "type": "SCALAR",
            })

            primitives.append({
                "attributes": {"POSITION": p_acc, "NORMAL": n_acc},
                "indices": i_acc,
                "material": mi,
            })

        pad4()
        gltf = {
            "asset": {"version": "2.0", "generator": "CyberSkate-HeroPropUpgrader-1.0"},
            "scene": 0,
            "scenes": [{"name": self.name, "nodes": [0]}],
            "nodes": [{"name": self.name, "mesh": 0}],
            "meshes": [{"name": self.name, "primitives": primitives}],
            "materials": mat_list,
            "buffers": [{"byteLength": len(bin_chunks)}],
            "bufferViews": buffer_views,
            "accessors": accessors,
        }
        json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
        while len(json_bytes) % 4:
            json_bytes += b" "

        total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_chunks)
        with open(out_path, "wb") as f:
            f.write(struct.pack("<4sII", b"glTF", 2, total_len))
            f.write(struct.pack("<I4s", len(json_bytes), b"JSON"))
            f.write(json_bytes)
            f.write(struct.pack("<I4s", len(bin_chunks), b"BIN\x00"))
            f.write(bin_chunks)
        return total_tris


# ------------------------------------------------------------------
# 1. Hero Spray Can Pickup (prop_spray_can_hero.glb)
# ------------------------------------------------------------------
def build_spray_can_hero():
    m = MeshBuilder("prop_spray_can_hero")
    # Glowing neon halo ring at base (Y=0.04)
    m.add_torus("neon_cyan", 0, 0.045, 0, 0.34, 0.028, segs_u=24, segs_v=8)
    m.add_torus("ink_trim", 0, 0.018, 0, 0.35, 0.018, segs_u=24, segs_v=6)
    # Recessed bottom rim + ink base collar
    m.add_cylinder("ink_trim", 0, 0.04, 0, 0.175, 0.185, 0.045, segs=20)
    m.add_cylinder("chrome_cap", 0, 0.085, 0, 0.185, 0.185, 0.035, segs=20)
    # Main cylindrical can body with bold cel-shaded graphic bands
    m.add_cylinder("spray_body", 0, 0.12, 0, 0.185, 0.185, 0.18, segs=20, cap_bot=False, cap_top=False)
    m.add_cylinder("spray_band", 0, 0.30, 0, 0.188, 0.188, 0.15, segs=20, cap_bot=False, cap_top=False)
    m.add_cylinder("neon_yellow", 0, 0.45, 0, 0.189, 0.189, 0.045, segs=20, cap_bot=False, cap_top=False)
    m.add_cylinder("spray_body", 0, 0.495, 0, 0.185, 0.185, 0.085, segs=20, cap_bot=False, cap_top=False)
    # Ink ring seams
    m.add_torus("ink_trim", 0, 0.30, 0, 0.189, 0.008, segs_u=20, segs_v=6)
    m.add_torus("ink_trim", 0, 0.495, 0, 0.189, 0.008, segs_u=20, segs_v=6)
    # Stepped dome shoulder (3-tier smooth taper)
    m.add_cylinder("chrome_cap", 0, 0.58, 0, 0.185, 0.155, 0.05, segs=20, cap_bot=False, cap_top=False)
    m.add_cylinder("chrome_cap", 0, 0.63, 0, 0.155, 0.095, 0.05, segs=20, cap_bot=False, cap_top=False)
    m.add_cylinder("ink_trim", 0, 0.68, 0, 0.095, 0.075, 0.025, segs=16)
    # Valve stem + angled spray cap nozzle with finger bevel
    m.add_cylinder("mid_steel", 0, 0.705, 0, 0.032, 0.032, 0.035, segs=12)
    m.add_cylinder("white_glow", 0, 0.735, 0, 0.068, 0.064, 0.075, segs=16)
    # Colored spray orifice dot facing -Z (front)
    m.add_box("neon_magenta", 0, 0.775, -0.066, 0.032, 0.026, 0.018)
    # Floating accent chevron tabs on sides
    for side in (-1, 1):
        m.add_box("neon_magenta", side * 0.25, 0.38, 0, 0.035, 0.16, 0.035, rot_z=side * 0.22)
    return m


# ------------------------------------------------------------------
# 2. Dual Cyan/Magenta Vending Kiosk Pair (prop_vending_pair_hero.glb)
# ------------------------------------------------------------------
def build_vending_pair_hero():
    m = MeshBuilder("prop_vending_pair_hero")
    # Shared base plinth (2.04m wide x 0.82m deep)
    m.add_box("ink_trim", 0, 0.04, 0, 2.04, 0.08, 0.82)
    for idx, (cx, cab_mat, neon_mat) in enumerate([(-0.51, "cabinet_cyan", "neon_cyan"), (0.51, "cabinet_magenta", "neon_magenta")]):
        # Main cabinet shell
        m.add_box(cab_mat, cx, 0.99, 0.04, 0.96, 1.82, 0.72)
        # Ink outline side ribs & top cap
        m.add_box("ink_trim", cx, 1.90, 0.02, 1.00, 0.06, 0.80)
        m.add_box("ink_trim", cx - 0.47, 0.99, -0.33, 0.04, 1.82, 0.08)
        m.add_box("ink_trim", cx + 0.47, 0.99, -0.33, 0.04, 1.82, 0.08)
        # Top neon marquee header
        m.add_box(neon_mat, cx, 1.79, -0.34, 0.86, 0.14, 0.05)
        # Illuminated display bay backing
        m.add_box("white_glow", cx - 0.08, 1.24, -0.31, 0.66, 0.82, 0.04)
        # 3 drink shelves + colorful cans
        can_mats = ["neon_cyan", "neon_magenta", "neon_yellow", "neon_lime", "neon_orange"]
        for row in range(3):
            sy = 0.95 + row * 0.25
            m.add_box("ink_trim", cx - 0.08, sy, -0.34, 0.66, 0.025, 0.08)
            for col in range(5):
                kx = (cx - 0.32) + col * 0.12
                cmat = can_mats[(row * 2 + col + idx) % len(can_mats)]
                m.add_cylinder(cmat, kx, sy + 0.015, -0.34, 0.032, 0.032, 0.13, segs=8)
        # Right keypad & coin slot panel
        m.add_box("dark_steel", cx + 0.34, 1.15, -0.34, 0.16, 0.56, 0.05)
        m.add_box("neon_yellow", cx + 0.34, 1.32, -0.37, 0.10, 0.08, 0.02)
        m.add_box(neon_mat, cx + 0.34, 1.15, -0.37, 0.10, 0.16, 0.02)
        # Dispenser chute recess & flap
        m.add_box("ink_trim", cx - 0.06, 0.42, -0.34, 0.68, 0.34, 0.07)
        m.add_box("mid_steel", cx - 0.06, 0.44, -0.36, 0.58, 0.22, 0.03)
        # Bottom neon accent bar
        m.add_box(neon_mat, cx, 0.14, -0.36, 0.88, 0.05, 0.04)
    return m


# ------------------------------------------------------------------
# 3. Rooftop Water Tower (rooftop_water_tower_hero.glb)
# ------------------------------------------------------------------
def build_rooftop_water_tower_hero():
    m = MeshBuilder("rooftop_water_tower_hero")
    # 6 steel support legs with concrete footers (radius 2.8m at base -> 2.3m at deck Y=4.8m)
    n_legs = 6
    base_r, top_r, deck_y = 2.95, 2.35, 4.6
    leg_bot, leg_top = [], []
    for i in range(n_legs):
        ang = 2.0 * math.pi * i / n_legs
        bx, bz = base_r * math.cos(ang), base_r * math.sin(ang)
        tx, tz = top_r * math.cos(ang), top_r * math.sin(ang)
        leg_bot.append((bx, 0.35, bz))
        leg_top.append((tx, deck_y, tz))
        # Concrete footer pad
        m.add_box("concrete", bx, 0.18, bz, 0.72, 0.36, 0.72, rot_y=ang)
        m.add_strut("dark_steel", (bx, 0.32, bz), (tx, deck_y, tz), 0.14, segs=6)
    # Cross X-bracing between adjacent legs
    for i in range(n_legs):
        j = (i + 1) % n_legs
        mid_y = 2.45
        b0, b1 = leg_bot[i], leg_bot[j]
        t0, t1 = leg_top[i], leg_top[j]
        m0 = (0.5*(b0[0]+t0[0]), mid_y, 0.5*(b0[2]+t0[2]))
        m1 = (0.5*(b1[0]+t1[0]), mid_y, 0.5*(b1[2]+t1[2]))
        m.add_strut("ink_trim", m0, m1, 0.06, segs=6)
        m.add_strut("mid_steel", b0, m1, 0.055, segs=6)
        m.add_strut("mid_steel", b1, m0, 0.055, segs=6)
        m.add_strut("mid_steel", m0, t1, 0.055, segs=6)
        m.add_strut("mid_steel", m1, t0, 0.055, segs=6)
    # Central riser pipe
    m.add_cylinder("mid_steel", 0, 0.0, 0, 0.28, 0.28, deck_y, segs=10)
    # Circular platform deck + wraparound catwalk railing
    m.add_cylinder("dark_steel", 0, deck_y, 0, 3.45, 3.45, 0.26, segs=16)
    m.add_torus("ink_trim", 0, deck_y + 1.15, 0, 3.38, 0.05, segs_u=14, segs_v=4)
    m.add_torus("neon_magenta", 0, deck_y + 0.65, 0, 3.38, 0.035, segs_u=14, segs_v=4)
    for i in range(8):
        ang = 2.0 * math.pi * i / 8
        sx, sz = 3.38 * math.cos(ang), 3.38 * math.sin(ang)
        m.add_cylinder("ink_trim", sx, deck_y + 0.26, sz, 0.04, 0.04, 0.90, segs=6)
    # Main cylindrical wooden/steel tank body (Y=4.86..8.76)
    m.add_cylinder("wood_tank", 0, deck_y + 0.26, 0, 2.48, 2.48, 3.90, segs=14)
    # 4 steel tension hoops around tank
    for hy in (5.25, 6.25, 7.25, 8.25):
        m.add_torus("ink_trim", 0, hy, 0, 2.51, 0.045, segs_u=14, segs_v=4)
    # Bold neon graffiti crown/band billboard wrapped on front arc
    m.add_box("neon_magenta", 0, 6.75, -2.56, 2.2, 0.85, 0.08)
    m.add_box("neon_yellow", 0, 7.55, -2.56, 1.1, 0.42, 0.08)
    m.add_box("neon_cyan", 0, 5.95, -2.56, 1.8, 0.42, 0.08)
    # Conical roof + spire antenna (up to Y=10.6m)
    m.add_cylinder("dark_steel", 0, 8.76, 0, 2.75, 0.14, 1.38, segs=14)
    m.add_cylinder("mid_steel", 0, 10.14, 0, 0.08, 0.03, 0.46, segs=8)
    m.add_cylinder("neon_magenta", 0, 10.48, 0, 0.09, 0.09, 0.14, segs=8)
    return m


# ------------------------------------------------------------------
# 4. Harbor PIER 07 Glowing Sign Tower (harbor_pier07_sign_hero.glb)
# ------------------------------------------------------------------
def build_harbor_pier07_sign_hero():
    m = MeshBuilder("harbor_pier07_sign_hero")
    # Twin concrete pedestal bases
    for sx in (-0.92, 0.92):
        m.add_box("concrete", sx, 0.22, 0, 0.56, 0.44, 0.72)
        m.add_box("dark_steel", sx, 2.20, 0, 0.16, 3.85, 0.16)
        # Side truss chords
        m.add_box("ink_trim", sx, 2.20, -0.22, 0.08, 3.85, 0.08)
        m.add_box("ink_trim", sx, 2.20,  0.22, 0.08, 3.85, 0.08)
    # Diagonal truss cross-braces between legs (lower section)
    for y0 in (0.55, 1.15):
        m.add_strut("mid_steel", (-0.92, y0, 0), (0.92, y0 + 0.55, 0), 0.035, segs=6)
        m.add_strut("mid_steel", (0.92, y0, 0), (-0.92, y0 + 0.55, 0), 0.035, segs=6)
    # Main industrial lightbox housing (Y=1.75..4.15)
    m.add_box("ink_trim", 0, 2.95, 0, 2.18, 2.40, 0.46)
    m.add_box("dark_steel", 0, 2.95, 0, 2.02, 2.24, 0.50)
    # Glowing cyan neon border tubes (front & back)
    for fz in (-0.27, 0.27):
        m.add_box("neon_cyan", 0, 3.98, fz, 1.88, 0.08, 0.06)
        m.add_box("neon_cyan", 0, 1.92, fz, 1.88, 0.08, 0.06)
        m.add_box("neon_cyan", -0.90, 2.95, fz, 0.08, 2.14, 0.06)
        m.add_box("neon_cyan",  0.90, 2.95, fz, 0.08, 2.14, 0.06)
        # Top "PIER" header neon bar
        m.add_box("white_glow", 0, 3.60, fz, 1.38, 0.22, 0.05)
        # Facing sign normal: when viewed from -Z, +X is viewer's left; when viewed from +Z, -X is viewer's left
        sgn = -1.0 if fz < 0 else 1.0
        # Geometric "0" (viewer's left)
        m.add_box("neon_cyan", -0.44 * sgn, 3.16, fz, 0.52, 0.10, 0.06)
        m.add_box("neon_cyan", -0.44 * sgn, 2.24, fz, 0.52, 0.10, 0.06)
        m.add_box("neon_cyan", -0.66 * sgn, 2.70, fz, 0.10, 1.02, 0.06)
        m.add_box("neon_cyan", -0.22 * sgn, 2.70, fz, 0.10, 1.02, 0.06)
        # Geometric "7" (viewer's right)
        m.add_box("neon_cyan",  0.38 * sgn, 3.16, fz, 0.56, 0.10, 0.06)
        m.add_box("neon_cyan",  0.44 * sgn, 2.70, fz, 0.12, 0.96, 0.06, rot_z=0.20 * sgn)
    # Top hazard beacon bar + side maintenance brackets
    m.add_box("hazard_yellow", 0, 4.24, 0, 2.36, 0.14, 0.54)
    m.add_cylinder("neon_orange", -0.92, 4.31, 0, 0.09, 0.09, 0.12, segs=10)
    m.add_cylinder("neon_orange",  0.92, 4.31, 0, 0.09, 0.09, 0.12, segs=10)
    return m


# ------------------------------------------------------------------
# 5. Industrial Pipeline Grind Rail (industrial_pipeline_rail_hero.glb)
# ------------------------------------------------------------------
def build_industrial_pipeline_rail_hero():
    m = MeshBuilder("industrial_pipeline_rail_hero")
    # Exact 19.0m X span, S-curve in Z (~7.2m), peak height ~1.45m matching industrial_pipeline_rail
    n_pts = 19
    pts = []
    for i in range(n_pts):
        t = i / (n_pts - 1)
        x = -9.5 + 19.0 * t
        z = 3.25 * math.sin(2.0 * math.pi * (t - 0.5) * 0.65)
        y = 0.72 + 0.45 * math.sin(math.pi * t)
        pts.append((x, y, z))
    # Main ribbed industrial steel pipe (radius 0.28m -> top at ~1.45m)
    m.add_tube_along("mid_steel", pts, 0.28, segs=12, cap=True)
    # Top bright chrome/lime grind wear strip along spine
    top_pts = [(p[0], p[1] + 0.25, p[2]) for p in pts]
    m.add_tube_along("neon_orange", top_pts, 0.048, segs=6, cap=False)
    # Bolted flange collars + concrete saddle supports every 3 segments
    for idx in range(0, n_pts, 3):
        p = pts[idx]
        if idx < n_pts - 1:
            tvec = v_norm(v_sub(pts[idx+1], pts[idx]))
        else:
            tvec = v_norm(v_sub(pts[idx], pts[idx-1]))
        yaw = math.atan2(tvec[0], tvec[2])
        # Bolted dark collar ring
        m.add_box("ink_trim", p[0], p[1], p[2], 0.72, 0.72, 0.22, rot_y=yaw)
        m.add_box("hazard_yellow", p[0], p[1], p[2], 0.76, 0.16, 0.26, rot_y=yaw)
        # Concrete saddle stanchion to Y=0
        h = p[1] - 0.22
        if h > 0.08:
            m.add_box("concrete", p[0], h * 0.5, p[2], 0.58, h, 0.48, rot_y=yaw)
            m.add_box("ink_trim", p[0], 0.06, p[2], 0.78, 0.12, 0.64, rot_y=yaw)
    return m


# ------------------------------------------------------------------
# 6. Hero Boost Pad (boost_pad_hero.glb)
# ------------------------------------------------------------------
def build_boost_pad_hero():
    m = MeshBuilder("boost_pad_hero")
    # Exact 2.0m x 0.105m x 3.0m flush skateable pad
    m.add_box("ink_trim", 0, 0.032, 0, 2.00, 0.064, 3.00)
    m.add_box("dark_steel", 0, 0.064, 0, 1.84, 0.036, 2.84)
    # Beveled side hazard rails
    for sx in (-0.92, 0.92):
        m.add_box("hazard_yellow", sx, 0.082, 0, 0.12, 0.044, 2.90)
        for cz in (-1.15, 0.0, 1.15):
            m.add_box("ink_trim", sx, 0.095, cz, 0.14, 0.025, 0.28)
    # 3 glowing forward chevrons pointing -Z
    for idx, cz in enumerate((-0.82, 0.0, 0.82)):
        cmat = "neon_cyan" if idx != 1 else "neon_yellow"
        m.add_box(cmat, -0.34, 0.092, cz + 0.12, 0.78, 0.026, 0.20, rot_y=-0.52)
        m.add_box(cmat,  0.34, 0.092, cz + 0.12, 0.78, 0.026, 0.20, rot_y= 0.52)
    # Corner anchor bolts
    for sx in (-0.82, 0.82):
        for sz in (-1.34, 1.34):
            m.add_cylinder("chrome_cap", sx, 0.08, sz, 0.055, 0.045, 0.025, segs=8)
    return m


BUILDERS = [
    ("prop_spray_can_hero.glb",          build_spray_can_hero,          2000),
    ("prop_vending_pair_hero.glb",       build_vending_pair_hero,       2000),
    ("rooftop_water_tower_hero.glb",     build_rooftop_water_tower_hero,2000),
    ("harbor_pier07_sign_hero.glb",      build_harbor_pier07_sign_hero, 2000),
    ("industrial_pipeline_rail_hero.glb",build_industrial_pipeline_rail_hero, 1500),
    ("boost_pad_hero.glb",               build_boost_pad_hero,          1500),
]


def validate_glb(path, max_tris):
    data = path.read_bytes()
    magic, ver, length = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF" and ver == 2 and length == len(data), f"Bad GLB header in {path.name}"
    jlen, jtype = struct.unpack_from("<I4s", data, 12)
    assert jtype == b"JSON"
    gltf = json.loads(data[20:20+jlen].decode("utf-8"))
    blen, btype = struct.unpack_from("<I4s", data, 20 + jlen)
    assert btype == b"BIN\x00"
    bin_buf = data[28+jlen:28+jlen+blen]

    tris = 0
    min_y = 1e9
    max_y = -1e9
    min_x, max_x = 1e9, -1e9
    min_z, max_z = 1e9, -1e9
    for prim in gltf["meshes"][0]["primitives"]:
        p_acc = gltf["accessors"][prim["attributes"]["POSITION"]]
        n_acc = gltf["accessors"][prim["attributes"]["NORMAL"]]
        i_acc = gltf["accessors"][prim["indices"]]
        tris += i_acc["count"] // 3
        p_bv = gltf["bufferViews"][p_acc["bufferView"]]
        n_bv = gltf["bufferViews"][n_acc["bufferView"]]
        for k in range(p_acc["count"]):
            x, y, z = struct.unpack_from("<fff", bin_buf, p_bv["byteOffset"] + k * 12)
            nx, ny, nz = struct.unpack_from("<fff", bin_buf, n_bv["byteOffset"] + k * 12)
            assert all(math.isfinite(v) for v in (x, y, z, nx, ny, nz)), "Non-finite vertex!"
            nlen = math.sqrt(nx*nx + ny*ny + nz*nz)
            assert 0.98 <= nlen <= 1.02, f"Unnormalized normal {nlen}"
            min_x, max_x = min(min_x, x), max(max_x, x)
            min_y, max_y = min(min_y, y), max(max_y, y)
            min_z, max_z = min(min_z, z), max(max_z, z)
    assert abs(min_y) < 0.005, f"Pivot min_y={min_y} != 0"
    assert tris <= max_tris, f"Polycount {tris} exceeds budget {max_tris}"
    return dict(
        file=path.name,
        bytes=len(data),
        tris=tris,
        budget=max_tris,
        materials=len(gltf["materials"]),
        size=[round(max_x - min_x, 3), round(max_y - min_y, 3), round(max_z - min_z, 3)],
        min_y=round(min_y, 5),
        status="PASS",
    )


def main():
    report = []
    for fname, fn, budget in BUILDERS:
        builder = fn()
        out = OUT_DIR / fname
        builder.export_glb(out)
        res = validate_glb(out, budget)
        report.append(res)
        print(f"  [PASS] {res['file']:36s} | {res['tris']:4d}/{res['budget']} tris | mats={res['materials']:2d} | size={res['size']} | {res['bytes']//1024} KB")
    (OUT_DIR / "validation_report.json").write_text(json.dumps(report, indent=2))
    print(f"\nValidated {len(report)}/{len(BUILDERS)} upgraded hero GLBs successfully.")


if __name__ == "__main__":
    main()
