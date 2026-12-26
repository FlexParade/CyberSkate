#!/usr/bin/env python3
"""Build and validate the CyberSkate Night Market arena mesh kit.

Pure Python 3 standard library. Run:
    python3 godot/assets/arena/build_arena_meshes.py
    python3 godot/assets/arena/build_arena_meshes.py --check

Coordinates: right-handed, Y-up, meters, bottom-center pivots.
Display fronts face +Z, matching QuadMesh in night_market_arena.gd.
Ramps are entered from +Z and launch toward -Z.
"""
import argparse
import hashlib
import json
import math
import re
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent
TAU = math.tau

# name: (sRGB color, emissive)
PALETTE = {
    "ink": ("211b3d", False),
    "dark": ("40366f", False),
    "steel": ("59628f", False),
    "steel_light": ("929bc4", False),
    "chrome": ("c4d2e5", False),
    "white": ("f2efff", False),
    "purple": ("793de0", False),
    "violet": ("a45cff", False),
    "pink": ("f52d91", False),
    "teal": ("00a6ad", False),
    "blue": ("2864df", False),
    "orange": ("f07832", False),
    "yellow": ("ffc934", False),
    "red": ("c93455", False),
    "wood": ("b96b48", False),
    "concrete": ("e2dcf2", False),
    "cyan_glow": ("00e5ff", True),
    "pink_glow": ("ff3cb4", True),
    "purple_glow": ("a65cff", True),
    "yellow_glow": ("ffd43b", True),
    "green_glow": ("35ff91", True),
    "blue_glow": ("36b8ff", True),
    "orange_glow": ("ff8a32", True),
    "warm_glow": ("fff0b5", True),
}
PKEYS = list(PALETTE)


def add(a, b): return tuple(x + y for x, y in zip(a, b))
def sub(a, b): return tuple(x - y for x, y in zip(a, b))
def mul(a, s): return tuple(x * s for x in a)
def dot(a, b): return sum(x * y for x, y in zip(a, b))
def cross(a, b): return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])
def length(a): return math.sqrt(dot(a, a))
def lerp(a, b, t): return a + (b-a)*t
def vlerp(a, b, t): return tuple(lerp(x, y, t) for x, y in zip(a, b))


def norm(a):
    n = length(a)
    if n < 1e-12:
        raise ValueError("zero-length vector")
    return mul(a, 1.0/n)


def png(width, height, rows):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xffffffff)
    raw = b"".join(b"\x00" + bytes(r) for r in rows)
    return (b"\x89PNG\r\n\x1a\n" +
            chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)) +
            chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def palette_uv(color):
    i = PKEYS.index(color)
    return ((i % 8 + 0.5) / 8.0, (i // 8 + 0.5) / 4.0)


def palette_png(emissive=False):
    rows = []
    for y in range(32):
        row = []
        for x in range(64):
            i = (y // 8) * 8 + x // 8
            c, e = PALETTE[PKEYS[i]] if i < len(PKEYS) else ("000000", False)
            if emissive and not e:
                c = "000000"
            row.extend(bytes.fromhex(c))
        rows.append(row)
    return png(64, 32, rows)


class Mesh:
    def __init__(self, name, category, texture=None, emissive_texture=None):
        self.name = name
        self.category = category
        self.texture = texture
        self.emissive_texture = emissive_texture
        self.parts = {}
        self.meta = {}
        self.placements = []

    def face(self, pts, color="dark", normal=None, uv=None, normals=None, display=False):
        pts = [tuple(float(c) for c in p) for p in pts]
        # Remove consecutive duplicate points.
        clean, clean_uv, clean_n = [], [], []
        for i, p in enumerate(pts):
            if clean and length(sub(p, clean[-1])) < 1e-8:
                continue
            clean.append(p)
            if uv is not None: clean_uv.append(uv[i])
            if normals is not None: clean_n.append(normals[i])
        if len(clean) > 1 and length(sub(clean[0], clean[-1])) < 1e-8:
            clean.pop()
            if uv is not None: clean_uv.pop()
            if normals is not None: clean_n.pop()
        pts = clean
        if len(pts) < 3:
            return
        n = (0.0, 0.0, 0.0)
        for i in range(len(pts)):
            n = add(n, cross(pts[i], pts[(i+1) % len(pts)]))
        if length(n) < 1e-10:
            return
        n = norm(n)
        order = list(range(len(pts)))
        if normal is not None and dot(n, normal) < 0:
            order.reverse()
            n = mul(n, -1)
        key = "display" if display else "palette"
        part = self.parts.setdefault(key, {"p": [], "n": [], "uv": [], "i": [], "lookup": {}})
        ids = []
        for i in order:
            p = pts[i]
            nn = tuple(norm(clean_n[i])) if normals is not None else n
            t = tuple(clean_uv[i]) if uv is not None else palette_uv(color)
            sig = tuple(round(v, 7) for v in (*p, *nn, *t))
            if sig not in part["lookup"]:
                part["lookup"][sig] = len(part["p"])
                part["p"].append(p)
                part["n"].append(nn)
                part["uv"].append(t)
            ids.append(part["lookup"][sig])
        for j in range(1, len(ids)-1):
            tri = (ids[0], ids[j], ids[j+1])
            a, b, c = (part["p"][k] for k in tri)
            if length(cross(sub(b, a), sub(c, a))) > 1e-9:
                part["i"].extend(tri)

    def box(self, c, s, color="dark", bevel=0.0, axes=None):
        axes = axes or ((1, 0, 0), (0, 1, 0), (0, 0, 1))
        h = [v / 2 for v in s]
        if min(h) <= 0:
            raise ValueError(f"{self.name}: invalid box {s}")

        def world(v):
            out = c
            for k in range(3):
                out = add(out, mul(axes[k], v[k]))
            return out

        def emit(local):
            pts = [world(v) for v in local]
            center = mul(tuple(sum(v[k] for v in local) for k in range(3)), 1/len(local))
            direction = (0, 0, 0)
            for k in range(3):
                direction = add(direction, mul(axes[k], center[k] / max(h[k], 1e-9)))
            # Use the polygon's own normal and orient it away from the box center.
            nn = (0, 0, 0)
            for i in range(len(pts)):
                nn = add(nn, cross(pts[i], pts[(i+1) % len(pts)]))
            if length(nn) < 1e-10:
                return
            fc = mul(tuple(sum(p[k] for p in pts) for k in range(3)), 1/len(pts))
            outward = sub(fc, c)
            if dot(nn, outward) < 0:
                nn = mul(nn, -1)
            self.face(pts, color, norm(nn))

        if bevel <= 0:
            for a in range(3):
                b, d = (a+1) % 3, (a+2) % 3
                for sign in (-1, 1):
                    pts = []
                    for sb, sd in ((-1,-1),(1,-1),(1,1),(-1,1)):
                        v = [0.0, 0.0, 0.0]
                        v[a], v[b], v[d] = sign*h[a], sb*h[b], sd*h[d]
                        pts.append(v)
                    emit(pts)
            return

        b = min(bevel, min(h)*0.8)

        def p(a, signs):
            return [signs[k] * (h[k] if k == a else h[k]-b) for k in range(3)]

        for a in range(3):
            j, k = (a+1) % 3, (a+2) % 3
            for sa in (-1, 1):
                pts = []
                for sj, sk in ((-1,-1),(1,-1),(1,1),(-1,1)):
                    signs = [1,1,1]
                    signs[a], signs[j], signs[k] = sa, sj, sk
                    pts.append(p(a, signs))
                emit(pts)
        for a in range(3):
            for j in range(a+1, 3):
                k = 3-a-j
                for sa in (-1,1):
                    for sj in (-1,1):
                        pts = []
                        for axis, sk in ((a,-1),(a,1),(j,1),(j,-1)):
                            signs = [1,1,1]
                            signs[a], signs[j], signs[k] = sa, sj, sk
                            pts.append(p(axis, signs))
                        emit(pts)
        for sx in (-1,1):
            for sy in (-1,1):
                for sz in (-1,1):
                    emit([p(a, (sx,sy,sz)) for a in range(3)])

    def bounds_box(self, lo, hi, color="dark", bevel=0):
        self.box(tuple((a+b)/2 for a,b in zip(lo,hi)), tuple(b-a for a,b in zip(lo,hi)), color, bevel)

    def beam(self, a, b, width, depth, color="steel", bevel=0):
        d = sub(b, a)
        t = norm(d)
        ref = (0,1,0) if abs(t[1]) < .95 else (0,0,1)
        x = norm(cross(ref, t))
        z = norm(cross(x, t))
        self.box(vlerp(a,b,.5), (width, length(d), depth), color, bevel, axes=(x,t,z))

    def tube(self, points, radius, color="chrome", sides=8, caps=True, end_radius=None, flat=False):
        points = [tuple(p) for p in points]
        dirs = [norm(sub(points[i+1], points[i])) for i in range(len(points)-1)]
        tangents = []
        for i in range(len(points)):
            if i == 0: tangents.append(dirs[0])
            elif i == len(points)-1: tangents.append(dirs[-1])
            else: tangents.append(norm(add(dirs[i-1], dirs[i])))
        rings, ring_normals = [], []
        previous_x = None
        for i, (p, t) in enumerate(zip(points, tangents)):
            ref = (0,1,0) if abs(t[1]) < .98 else (0,0,1)
            x = norm(cross(ref, t))
            if previous_x is not None and dot(x, previous_x) < 0:
                x = mul(x, -1)
            previous_x = x
            y = norm(cross(t, x))
            f = i / max(1, len(points)-1)
            r = radius if end_radius is None else lerp(radius, end_radius, f)
            ring, ns = [], []
            for j in range(sides):
                ang = TAU*j/sides
                radial = add(mul(x, math.cos(ang)), mul(y, math.sin(ang)))
                offset = radial
                if 0 < i < len(points)-1:
                    # Miter the joint so both adjoining segments retain their radius.
                    d = dirs[i-1]
                    denom = dot(t, d)
                    if abs(denom) > .2:
                        offset = sub(radial, mul(d, dot(radial, t)/denom))
                ring.append(add(p, mul(offset, r)))
                ns.append(radial)
            rings.append(ring)
            ring_normals.append(ns)
        for i in range(len(points)-1):
            for j in range(sides):
                k = (j+1) % sides
                pts = [rings[i][j], rings[i][k], rings[i+1][k], rings[i+1][j]]
                ns = [ring_normals[i][j], ring_normals[i][k], ring_normals[i+1][k], ring_normals[i+1][j]]
                outward = norm(add(ns[0], ns[1]))
                if end_radius is not None and end_radius != radius:
                    slope = (radius-end_radius) / max(length(sub(points[-1], points[0])), 1e-9)
                    ns = [norm(add(n, mul(tangents[0], slope))) for n in ns]
                    outward = norm(add(ns[0], ns[1]))
                self.face(pts, color, outward, normals=None if flat else ns)
        if caps:
            self.face(rings[0], color, mul(dirs[0], -1))
            self.face(rings[-1], color, dirs[-1])

    def cyl(self, x, z, y0, y1, r, color="steel", sides=8, top=None, flat=False):
        self.tube([(x,y0,z),(x,y1,z)], r, color, sides, True, top, flat)

    def panel(self, center, width, height, normal=(0,0,1), color=None, display=True):
        """Planar vertical display. UV (0,0) is the image's top-left."""
        n = norm(normal)
        right = norm(cross(mul(n,-1), (0,1,0)))
        up = (0,1,0)
        tl = add(add(center, mul(right,-width/2)), mul(up,height/2))
        tr = add(add(center, mul(right,width/2)), mul(up,height/2))
        br = add(add(center, mul(right,width/2)), mul(up,-height/2))
        bl = add(add(center, mul(right,-width/2)), mul(up,-height/2))
        self.face([tl,tr,br,bl], color or "white", n,
                  uv=[(0,0),(1,0),(1,1),(0,1)] if display else None, display=display)
        if display:
            self.meta.setdefault("display_faces", []).append({
                "center": list(center), "width": width, "height": height,
                "normal": list(n), "uv_range": [0,0,1,1]
            })

    def extrude_x(self, profile, x0, x1, color="dark"):
        """Extrude a convex (z,y) profile along X."""
        a = [(x0,y,z) for z,y in profile]
        b = [(x1,y,z) for z,y in profile]
        self.face(a, color, (-1,0,0))
        self.face(b, color, (1,0,0))
        cz = sum(p[0] for p in profile)/len(profile)
        cy = sum(p[1] for p in profile)/len(profile)
        for i in range(len(profile)):
            j = (i+1) % len(profile)
            z0,y0 = profile[i]; z1,y1 = profile[j]
            mid = (0, (y0+y1)/2-cy, (z0+z1)/2-cz)
            edge = (0, z1-z0, -(y1-y0))
            if length(edge) < 1e-9: continue
            edge = norm(edge)
            if dot(edge, mid) < 0: edge = mul(edge,-1)
            self.face([a[i],a[j],b[j],b[i]], color, edge)

    def translate(self, d):
        for part in self.parts.values():
            part["p"] = [add(p,d) for p in part["p"]]
        for f in self.meta.get("display_faces", []):
            f["center"] = list(add(f["center"], d))

    def bounds(self):
        pts = [p for part in self.parts.values() for p in part["p"]]
        return ([min(p[k] for p in pts) for k in range(3)],
                [max(p[k] for p in pts) for k in range(3)])

    def recenter(self):
        lo, hi = self.bounds()
        d = (-(lo[0]+hi[0])/2, 0, -(lo[2]+hi[2])/2)
        self.translate(d)
        return [-d[0], 0, -d[2]]


def clip(poly, fn):
    """Clip a 2D polygon to fn(point) >= 0."""
    if not poly: return []
    out = []
    prev = poly[-1]
    fp = fn(prev)
    for cur in poly:
        fc = fn(cur)
        if (fc >= -1e-10) != (fp >= -1e-10):
            t = fp/(fp-fc)
            out.append((lerp(prev[0],cur[0],t), lerp(prev[1],cur[1],t)))
        if fc >= -1e-10:
            out.append(cur)
        prev, fp = cur, fc
    return out


ASSETS = []


def asset(name, category, texture=None, emissive=None):
    m = Mesh(name, category, texture, emissive)
    ASSETS.append(m)
    return m


def place(m, position, yaw=0.0, source=""):
    m.placements.append({"position": [round(float(v),6) for v in position],
                         "rotation_y_degrees": yaw, "source": source})


def side_stripes(m, x, side, z0, z1, y0, y1, color_a="yellow", color_b="ink", spacing=.48):
    """Flat, non-overlapping diagonal hazard band on an X-facing side."""
    poly = [(z0,y0),(z1,y0),(z1,y1),(z0,y1)]
    lo = math.floor((z0-y1)/spacing)-1
    hi = math.ceil((z1-y0)/spacing)+1
    for i in range(lo, hi+1):
        a, b = i*spacing, (i+1)*spacing
        p = clip(poly, lambda q, a=a: q[0]-q[1]-a)
        p = clip(p, lambda q, b=b: b-(q[0]-q[1]))
        if len(p) >= 3:
            m.face([(x,y,z) for z,y in p], color_a if i % 2 == 0 else color_b, (side,0,0))


def ramp_body(m, width, profile, accent="cyan_glow", curved=False):
    """Closed ramp. profile is a list of (z,y), from entry (+Z) to launch (-Z).
    The first point is at ground level; the last point is the back lip."""
    hw = width/2
    inset = .045
    inner = hw-inset
    back = profile[-1][0]
    front = profile[0][0]
    height = profile[-1][1]

    # Riding surface spans the complete collision footprint.
    for i in range(len(profile)-1):
        z0,y0 = profile[i]
        z1,y1 = profile[i+1]
        def uv(x,z):
            return ((x+hw)/width, (z-back)/(front-back))
        pts = [(-inner,y0,z0),(inner,y0,z0),(inner,y1,z1),(-inner,y1,z1)]
        n0 = profile_normal(profile,i,curved)
        n1 = profile_normal(profile,i+1,curved)
        if curved:
            m.face(pts, normal=(0,1,0), uv=[uv(p[0],p[2]) for p in pts],
                   normals=[n0,n0,n1,n1], display=True)
        else:
            dz,dy=z1-z0,y1-y0
            n=norm((0,-dz,dy))
            if n[1]<0:n=mul(n,-1)
            m.face(pts, normal=n, uv=[uv(p[0],p[2]) for p in pts], display=True)

    # Bottom and inset back.
    m.face([(-hw,0,front),(hw,0,front),(hw,0,back),(-hw,0,back)], "ink", (0,-1,0))
    m.face([(-inner,0,back+.045),(inner,0,back+.045),
            (inner,height,back+.045),(-inner,height,back+.045)], "dark", (0,0,-1))
    # Close the back edge between the riding lip and recessed back.
    m.face([(-hw,height,back),(hw,height,back),(inner,height,back+.045),(-inner,height,back+.045)],
           "chrome",(0,1,0))

    for side in (-1,1):
        x = side*inner
        outer = side*hw
        for i in range(len(profile)-1):
            z0,y0=profile[i]; z1,y1=profile[i+1]
            pts=[(x,0,z0),(x,0,z1),(x,y1,z1),(x,y0,z0)]
            m.face(pts, "purple" if curved else "blue", (side,0,0))
            # Outer edge cap connects full-width riding surface to recessed skirt.
            m.face([(outer,y0,z0),(outer,y1,z1),(x,y1,z1),(x,y0,z0)],
                   "chrome",(0,1,0))

        # Hazard band follows the ground and is clipped under the ramp surface.
        band_h = min(.32,height*.22)
        spacing=.62
        if not curved:
            strips=[(profile[0],profile[-1])]
        else:
            strips=list(zip(profile[:-1],profile[1:]))

        # A continuous lower hazard band, generated per strip.
        for (z0,y0),(z1,y1) in strips:
            if abs(z1-z0)<1e-8: continue
            poly=[(z0,0),(z1,0),(z1,y1),(z0,y0)]
            poly=clip(poly,lambda q: band_h-q[1])
            if len(poly)<3: continue
            lo=math.floor((min(z0,z1)-band_h)/spacing)-1
            hi=math.ceil(max(z0,z1)/spacing)+1
            for k in range(lo,hi+1):
                a,b=k*spacing,(k+1)*spacing
                p=clip(poly,lambda q,a=a:q[0]-q[1]-a)
                p=clip(p,lambda q,b=b:b-(q[0]-q[1]))
                if len(p)>=3:
                    # Put the hazard band on a thin outer skirt.
                    m.face([(side*(hw-.012),y,z) for z,y in p],
                           "yellow" if k%2==0 else "ink",(side,0,0))

        # Structural ribs, kept beneath the riding surface.
        rib_count=4
        for k in range(rib_count):
            z=lerp(back+.16,front-.65,k/(rib_count-1))
            top=surface_height(profile,z)
            if top<.18: continue
            z_a,z_b=z-.065,z+.065
            # Limit rib height by the lower neighboring surface point.
            rh=min(surface_height(profile,z_a),surface_height(profile,z_b))-.025
            if rh<=.03: continue
            xa,xb=sorted((side*(inner-.005),side*hw))
            m.bounds_box((xa,0,z_a),(xb,rh,z_b),"steel_light")
            # Small bolt on the rib.
            if rh>.45:
                m.tube([(side*(hw-.014),rh*.62,z),(side*hw,rh*.62,z)],
                       min(.045,rh*.1),"chrome",sides=6)

        # Neon edge follows the slope, slightly below the riding surface.
        edge=[]
        for z,y in profile:
            if y>.16:
                edge.append((side*(hw-.022),y-.065,z))
        if len(edge)>=2:
            # Flattened edge strip avoids protruding above the riding plane.
            for a,b in zip(edge[:-1],edge[1:]):
                xx=side*(hw-.006)
                m.face([(xx,a[1]-.035,a[2]),(xx,b[1]-.035,b[2]),
                        (xx,b[1]+.025,b[2]),(xx,a[1]+.025,a[2])],
                       accent,(side,0,0))

        # Close bottom side edge.
        m.face([(x,0,front),(x,0,back),(outer,0,back),(outer,0,front)],"ink",(0,-1,0))
        m.face([(x,0,back),(outer,0,back),(outer,height,back),(x,height,back)],
               "dark",(0,0,-1))

    # Back structural ribs and diagonal braces.
    for k in range(5):
        x=lerp(-inner+.10,inner-.10,k/4)
        m.bounds_box((x-.065,0,back),(x+.065,height-.10,back+.045),"steel")
    for direction in (-1,1):
        x0,x1=-inner+.12,inner-.12
        y0,y1=(.18,height-.28) if direction==1 else (height-.28,.18)
        # Slightly separate the crossing braces to avoid coplanar overlap.
        z=back+(.012 if direction==1 else .006)
        m.face([(x0,y0-.045,z),(x1,y1-.045,z),(x1,y1+.045,z),(x0,y0+.045,z)],
               "steel_light",(0,0,-1))

    # Coping pipe tucked inside the launch lip envelope.
    r=.075
    m.tube([(-hw+.10,height-r,back+r),(hw-.10,height-r,back+r)],r,"chrome",sides=8)
    for side in (-1,1):
        a,b=sorted((side*(hw-.10),side*hw))
        m.tube([(a,height-r,back+r),(b,height-r,back+r)],r,accent,sides=8)
    # Lower back neon strip.
    m.bounds_box((-inner+.1,.12,back),(inner-.1,.19,back+.025),accent)


def profile_normal(profile,i,curved):
    def seg(j):
        z0,y0=profile[j]; z1,y1=profile[j+1]
        n=norm((0,-(z1-z0),y1-y0))
        return n if n[1]>=0 else mul(n,-1)
    if i==0:return seg(0)
    if i==len(profile)-1:return seg(len(profile)-2)
    return norm(add(seg(i-1),seg(i)))


def surface_height(profile,z):
    for (z0,y0),(z1,y1) in zip(profile[:-1],profile[1:]):
        if min(z0,z1)-1e-8 <= z <= max(z0,z1)+1e-8:
            if abs(z1-z0)<1e-9:return max(y0,y1)
            return lerp(y0,y1,(z-z0)/(z1-z0))
    return 0.0


def build_ramps():
    specs=[
        ("ramp_launch_2p2",5.5,7.5,2.2,[([-14,0,22],-12)]),
        ("ramp_launch_2p3",5.5,7.5,2.3,[([-19,0,-24],-30),([19,0,-24],30)]),
        ("ramp_launch_2p0",5.0,7.0,2.0,[([24,0,22],145)]),
    ]
    for name,w,l,h,places in specs:
        m=asset(name,"ramps","ramps/ramp_surface_cel.png")
        profile=[(l/2,0),(-l/2,h)]
        ramp_body(m,w,profile,"yellow_glow")
        m.meta.update({
            "collision":{"type":"convex","points":[
                [-w/2,0,l/2],[w/2,0,l/2],[-w/2,0,-l/2],
                [w/2,0,-l/2],[-w/2,h,-l/2],[w/2,h,-l/2]]},
            "riding_profile_zy":[list(p) for p in profile],
            "surface_note":"Exact planar collision surface from night_market_arena.gd.",
            "expected_bounds":[[-w/2,0,-l/2],[w/2,h,l/2]]
        })
        for p,yaw in places:place(m,p,yaw,"_build_ramps")

    m=asset("ramp_quarterpipe","ramps","ramps/ramp_surface_cel.png")
    w,l,h=6.0,6.0,3.0
    # Circular transition starts tangent to the ground and ends near vertical.
    profile=[]
    transition=4.6
    for i in range(13):
        a=(math.pi/2)*i/12
        z=l/2-transition*math.sin(a)
        y=h*(1-math.cos(a))
        profile.append((z,y))
    profile.append((-l/2,h))
    ramp_body(m,w,profile,"cyan_glow",curved=True)
    m.meta.update({
        "collision":{"type":"profile_extrusion","width":w,
                     "profile_zy":[list(p) for p in profile]},
        "riding_profile_zy":[list(p) for p in profile],
        "integration":"additional",
        "surface_note":"New quarter-pipe; requires the supplied profile collider when placed.",
        "expected_bounds":[[-w/2,0,-l/2],[w/2,h,l/2]]
    })

    m=asset("boost_pad","ramps","ramps/boost_pad_chevrons.png","ramps/boost_pad_emissive.png")
    w,l,h=3.4,5.2,.03
    m.bounds_box((-w/2,0,-l/2),(w/2,.018,l/2),"purple")
    # Full textured trigger footprint, with neon borders outside neither dimension.
    m.face([(-w/2,h,-l/2),(w/2,h,-l/2),(w/2,h,l/2),(-w/2,h,l/2)],
           normal=(0,1,0),uv=[(0,0),(1,0),(1,1),(0,1)],display=True)
    for s in (-1,1):
        xa,xb=sorted((s*(w/2-.10),s*w/2))
        m.bounds_box((xa,.018,-l/2),(xb,.027,l/2),"cyan_glow")
        za,zb=sorted((s*(l/2-.10),s*l/2))
        m.bounds_box((-w/2+.1,.018,za),(w/2-.1,.027,zb),"cyan_glow")
    # Connect the top perimeter to the base.
    for s in (-1,1):
        m.face([(s*w/2,.018,-l/2),(s*w/2,.018,l/2),(s*w/2,h,l/2),(s*w/2,h,-l/2)],"steel",(s,0,0))
        m.face([(-w/2,.018,s*l/2),(w/2,.018,s*l/2),(w/2,h,s*l/2),(-w/2,h,s*l/2)],"steel",(0,0,s))
    m.meta.update({
        "collision":{"type":"trigger_radius","radius":2.6},
        "expected_bounds":[[-w/2,0,-l/2],[w/2,h,l/2]],
        "surface_note":"Top remains at the original boost-pad height of 0.03 m."
    })
    for p,yaw in [
        ([0,.03,14],0),([0,.03,-24],0),([-16,.03,4],0),
        ([16,.03,4],0),([-24,.03,-12],90),( [24,.03,-12],-90)]:
        place(m,[p[0],0,p[2]],yaw,"_build_boost_pads")


def make_rail(name, world_points, accent, elevated=False, existing=False, source=""):
    m=asset(name,"ramps")
    pts=[tuple(map(float,p)) for p in world_points]
    r=.095
    # Main tube and end caps occupy the exact start-to-end span.
    d0=norm(sub(pts[1],pts[0]))
    d1=norm(sub(pts[-1],pts[-2]))
    cap=.24
    inner=[add(pts[0],mul(d0,cap))]+pts[1:-1]+[sub(pts[-1],mul(d1,cap))]
    m.tube(inner,r,"chrome",sides=8)
    m.tube([pts[0],inner[0]],r,accent,sides=8)
    m.tube([inner[-1],pts[-1]],r,accent,sides=8)

    # Under-rail neon strip, continuous along the same polyline.
    under=[(p[0],p[1]-r-.025,p[2]) for p in pts]
    m.tube(under,.035,accent,sides=4)

    support_ids=[i for i in range(len(pts)) if i==0 or i==len(pts)-1 or i%2==0]
    if not existing:
        count=3 if not elevated else 4
        support_ids=None
        supports=[]
        for k in range(count):
            t=lerp(.06,.94,k/(count-1))
            supports.append(vlerp(pts[0],pts[-1],t))
    else:
        supports=[]
        for i in support_ids:
            p=pts[i]
            if i==0:p=add(p,mul(d0,.32))
            if i==len(pts)-1:p=sub(p,mul(d1,.32))
            supports.append(p)

    for p in supports:
        x,y,z=p
        flange=.25 if elevated else .19
        m.cyl(x,z,0,.055,flange,"ink",sides=8,flat=True)
        m.cyl(x,z,.055,.10,flange*.72,"steel_light",sides=8,flat=True)
        top=y-r*.65
        m.cyl(x,z,.10,top,.085 if elevated else .065,"steel",sides=8,
              top=.065 if elevated else .055)
        m.cyl(x,z,max(.11,top-.13),top+.015,.105,"purple" if elevated else "steel_light",sides=8)
        if elevated:
            # A-frame braces in the transverse horizontal direction.
            idx=min(range(len(pts)),key=lambda j:length(sub(pts[j],p)))
            ia=max(0,min(len(pts)-2,idx))
            tangent=norm((pts[ia+1][0]-pts[ia][0],0,pts[ia+1][2]-pts[ia][2]))
            side=norm(cross((0,1,0),tangent))
            for s in (-1,1):
                foot=add((x,.06,z),mul(side,.48))
                m.beam(foot,(x,min(y-.3,1.65),z),.075,.075,"steel_light")
                m.cyl(foot[0],foot[2],0,.07,.13,"ink",sides=6,flat=True)

    if elevated and not existing:
        # Longitudinal lower tie and cross bracing between sky-rail supports.
        for a,b in zip(supports[:-1],supports[1:]):
            m.beam((a[0],1.15,a[2]),(b[0],1.15,b[2]),.07,.07,"purple")
            m.beam((a[0],1.15,a[2]),(b[0],b[1]-.22,b[2]),.055,.055,"steel")

    offset=m.recenter()
    local=[list(sub(p,offset)) for p in pts]
    m.meta.update({
        "collision":{"type":"grind_polyline","points":local,"radius":r},
        "height_reference":"Rail centerline, matching the controller grind path.",
        "support_count":len(supports),
        "integration":"existing" if existing else "additional"
    })
    if existing:
        m.meta["source_world_points"]=[list(p) for p in pts]
        place(m,offset,0,source)
    return m


def build_rails():
    twin_l=[]; twin_r=[]
    for i in range(13):
        t=i/12
        z=lerp(10,-34,t)
        y=1.15+math.sin(t*math.pi)*.95
        twin_l.append((-2.1,y,z)); twin_r.append((2.1,y,z))
    east=[]
    for i in range(17):
        t=i/16
        ang=lerp(-.55,1.15,t)*math.pi*.5
        east.append((12+math.cos(ang)*26*.85,
                     1.35+math.sin(t*math.pi*2)*.45,
                     -6-math.sin(ang)*26*1.15))
    west=[]
    for i in range(15):
        t=i/14
        west.append((-22+math.sin(t*math.pi*2)*6,
                     1.1+math.cos(t*math.pi)*.35+.35,
                     lerp(32,-28,t)))
    north=[(-24,1.1,-44),(-12,1.9,-46),(0,2.3,-47),(12,1.9,-46),(24,1.1,-44)]
    south=[(-16,.95,34),(-6,1.25,36),(6,1.25,36),(16,.95,34)]
    for name,pts,col,label in [
        ("rail_twin_center_left",twin_l,"cyan_glow","Twin Center Left"),
        ("rail_twin_center_right",twin_r,"pink_glow","Twin Center Right"),
        ("rail_east_circuit",east,"yellow_glow","East Neon Circuit"),
        ("rail_west_scurve",west,"purple_glow","West Market S-Curve"),
        ("rail_north_skyline",north,"green_glow","North Skyline Rail"),
        ("rail_south_plaza",south,"blue_glow","South Plaza Rail")]:
        make_rail(name,pts,col,existing=True,source="Rail_"+label)

    make_rail("rail_low_flatbar_046",[(0,.46,4),(0,.46,-4)],"cyan_glow")
    make_rail("rail_mid_street_105",[(0,1.05,5),(0,1.05,-5)],"pink_glow")
    make_rail("rail_sky_320",[(0,3.2,6),(0,3.2,-6)],"purple_glow",elevated=True)


def neon_rect(m, cx, cy, z, w, h, radius, color, sides=6):
    x0,x1=cx-w/2,cx+w/2
    y0,y1=cy-h/2,cy+h/2
    # Separate straight tubes with corner joints.
    corners=[(x0,y0,z),(x1,y0,z),(x1,y1,z),(x0,y1,z)]
    for i in range(4):
        m.tube([corners[i],corners[(i+1)%4]],radius,color,sides=sides)


def build_billboards():
    specs=[
        ("bb_cyberskate_nightmarket",[-13.5,3,-8],90,18,5.2,"cyan_glow"),
        ("bb_neon_phantoms",[13.5,3,-8],-90,16+2,5.2,"purple_glow"),
        ("bb_skate_or_die",[0,3.2,-39.5],0,20,5.4,"pink_glow"),
        ("bb_volt_vandals",[32,3,14],-90,16,5,"blue_glow"),
        ("bb_ramen_synth_ad",[-32,3,14],90,16,5,"yellow_glow"),
        ("bb_zeno_tag",[0,3,44],180,18,5,"green_glow"),
    ]
    for tex,pos,yaw,w,h,accent in specs:
        m=asset(tex.replace("bb_","billboard_",1),"billboards",
                f"billboards/{tex}.png",f"billboards/{tex}_emissive.png")
        c=pos[1]; bottom=c-h/2; top=c+h/2
        hw=w/2
        # Backing stays behind both display planes.
        m.bounds_box((-hw+.12,bottom+.12,-.29),(hw-.12,top-.12,.29),"dark")

        # Visible neon perimeter and artwork form one continuous wall-ride face.
        # Both remain within the original physical collider.
        border=.14
        radius=.07
        for side in (1,-1):
            m.panel((0,c,side*.35),w-2*border,h-2*border,(0,0,side))
            z=side*(.35-radius)
            neon_rect(m,0,c,z,w-2*radius,h-2*radius,radius,accent,sides=8)

            # Recessed backing behind the rounded neon tubes.
            za,zb=sorted((side*.27,side*.30))
            m.bounds_box((-hw,top-border,za),(hw,top,zb),"purple")
            m.bounds_box((-hw,bottom,za),(hw,bottom+border,zb),"purple")
            for q in (-1,1):
                xa,xb=sorted((q*(hw-border),q*hw))
                m.bounds_box((xa,bottom+border,za),(xb,top-border,zb),"purple")

            # Corner brackets stay within the perimeter border.
            for q in (-1,1):
                for yy,yt in ((bottom,bottom+border),(top-border,top)):
                    xa,xb=sorted((q*(hw-.32),q*hw))
                    za,zb=sorted((side*.25,side*.35))
                    m.bounds_box((xa,yy,za),(xb,yt,zb),"chrome")
                for yy,yt in ((bottom+border,bottom+.32),(top-.32,top-border)):
                    xa,xb=sorted((q*(hw-border),q*hw))
                    za,zb=sorted((side*.25,side*.35))
                    m.bounds_box((xa,yy,za),(xb,yt,zb),"chrome")

        m.bounds_box((-hw,top-.06,-.29),(hw,top,.29),"steel_light")
        m.bounds_box((-hw,bottom,-.29),(hw,bottom+.06,.29),"steel")
        for q in (-1,1):
            xa,xb=sorted((q*(hw-.06),q*hw))
            m.bounds_box((xa,bottom,-.29),(xb,top,.29),"steel_light")

        # Ground plinth closes the original gap beneath the floating billboard.
        m.bounds_box((-hw,0,-.30),(hw,bottom,.30),"dark")
        for s in (-1,1):
            z=s*.35
            # Hazard stripes on the plinth, facing Z.
            spacing=.65
            poly=[(-hw,0),(hw,0),(hw,bottom),( -hw,bottom)]
            for k in range(math.floor((-hw-bottom)/spacing)-1,math.ceil(hw/spacing)+1):
                a,b=k*spacing,(k+1)*spacing
                p=clip(poly,lambda v,a=a:v[0]-v[1]-a)
                p=clip(p,lambda v,b=b:b-(v[0]-v[1]))
                if len(p)>=3:
                    m.face([(x,y,z) for x,y in p],"yellow" if k%2==0 else "ink",(0,0,s))
            # Connect plinth front to its core.
            m.face([(-hw,bottom,s*.30),(hw,bottom,s*.30),(hw,bottom,z),(-hw,bottom,z)],"steel",(0,1,0))
            m.face([(-hw,0,s*.30),(hw,0,s*.30),(hw,0,z),(-hw,0,z)],"ink",(0,-1,0))
        for q in (-1,1):
            m.face([(q*hw,0,-.35),(q*hw,0,.35),(q*hw,bottom,.35),(q*hw,bottom,-.35)],"steel",(q,0,0))

        # End trusses and catwalk brackets are contained within the end thickness.
        for q in (-1,1):
            x=q*hw
            count=4
            for k in range(count):
                y0=lerp(bottom+.12,top-.12,k/count)
                y1=lerp(bottom+.12,top-.12,(k+1)/count)
                za,zb=(-.27,.27) if k%2==0 else (.27,-.27)
                # Draw flat diagonal braces just inside the end plane would hide them.
                # Place contrasting brace faces directly on the outer end surface.
                m.face([(x,y0,za-.025),(x,y0,za+.025),
                        (x,y1,zb+.025),(x,y1,zb-.025)],"chrome",(q,0,0))

        # Top catwalk grating: alternating strips on the upper surface.
        for k in range(9):
            x=lerp(-hw+.5,hw-.5,k/8)
            m.face([(x-.07,top,-.27),(x+.07,top,-.27),(x+.07,top,.27),(x-.07,top,.27)],
                   "chrome",(0,1,0))

        m.meta.update({
            "collision":{"type":"box","center":[0,c,0],"size":[w,h,.7]},
            "wallride_planes":[
                {"center":[0,c,.38],"normal":[0,0,1],"width":w,"height":h},
                {"center":[0,c,-.38],"normal":[0,0,-1],"width":w,"height":h}],
            "expected_bounds":[[-hw,0,-.35],[hw,top,.35]],
            "surface_note":"Artwork and neon perimeter fill the physical box collider at z=+/-0.35 m. "
                           "The controller's wall-ride reference planes remain at z=+/-0.38 m. "
                           "A ground plinth fills the space below the original raised collider.",
            "taggable":tex=="bb_zeno_tag"
        })
        place(m,[pos[0],0,pos[2]],yaw,"_build_wallride_billboards")

    # Additional rooftop billboard with exposed rear industrial truss and catwalk.
    m=asset("billboard_rooftop","billboards","billboards/bb_cyberskate_nightmarket.png",
            "billboards/bb_cyberskate_nightmarket_emissive.png")
    w,h=8.0,4.0
    y0=1.5; cy=y0+h/2
    m.box((0,cy,.25),(w+.3,h+.3,.30),"dark",bevel=.06)
    m.panel((0,cy,.405),w,h,(0,0,1))
    neon_rect(m,0,cy,.44,w+.16,h+.16,.065,"pink_glow",sides=6)
    for x in (-3.2,3.2):
        m.box((x,.08,-.25),(.8,.16,1.8),"ink",bevel=.03)
        m.box((x,2.8,-.05),(.22,5.6,.22),"steel",bevel=.025)
        m.beam((x,.12,-1.05),(x,4.9,-.02),.14,.14,"steel_light")
    for y in (1.65,3.45,5.3):
        m.beam((-3.8,y,-.12),(3.8,y,-.12),.12,.12,"steel_light")
    for i in range(4):
        xa=-3.6+i*1.8; xb=xa+1.8
        m.beam((xa,1.65,-.16),(xb,3.45,-.16),.09,.09,"steel")
        m.beam((xb,3.45,-.16),(xa,5.3,-.16),.09,.09,"steel")
    # Front maintenance catwalk.
    m.box((0,1.25,.65),(8.4,.14,.85),"steel",bevel=.025)
    for x in (-3.8,-1.9,0,1.9,3.8):
        m.beam((x,.65,.12),(x,1.2,1.0),.10,.10,"steel_light")
        m.cyl(x,1.02,1.32,2.05,.035,"chrome",sides=6)
    m.tube([(-3.8,2.05,1.02),(3.8,2.05,1.02)],.04,"chrome",sides=6)
    for x in (-2.7,0,2.7):
        m.beam((x,5.65,.1),(x,5.95,.65),.08,.08,"steel")
        m.box((x,5.91,.72),(.65,.16,.25),"warm_glow",bevel=.025)
    finish_additional(m,"rooftop billboard")

    # Street-side double-sided sign.
    m=asset("billboard_street_sign","billboards","billboards/bb_ramen_synth_ad.png",
            "billboards/bb_ramen_synth_ad_emissive.png")
    m.box((0,.10,0),(1.5,.20,.85),"ink",bevel=.04)
    m.cyl(0,0,.20,2.0,.13,"steel",sides=8)
    m.box((0,2.65,0),(3.5,1.95,.32),"purple",bevel=.07)
    for s in (1,-1):
        m.panel((0,2.65,s*.165),3.2,1.6,(0,0,s))
        neon_rect(m,0,2.65,s*.18,3.32,1.72,.045,"yellow_glow",sides=6)
    m.box((0,3.72,0),(3.7,.16,.48),"dark",bevel=.035)
    for x in (-1.25,1.25):
        m.beam((0,1.25,0),(x,1.75,0),.09,.09,"chrome")
    finish_additional(m,"street sign")

    # Dedicated graffiti wall with clean, full-range paintable faces.
    m=asset("wall_graffiti_taggable","billboards","billboards/bb_zeno_tag.png",
            "billboards/bb_zeno_tag_emissive.png")
    w,h,d=8.0,3.6,.6
    m.box((0,h/2,0),(w,h,d-.06),"dark",bevel=.04)
    # Front is a clean concrete canvas for runtime decals.
    m.panel((0,1.85,d/2),7.4,2.9,(0,0,1),color="concrete",display=False)
    m.meta["taggable_surface"]={"center":[0,1.85,d/2],"normal":[0,0,1],
                                "width":7.4,"height":2.9,"uv_range":[0,0,1,1]}
    m.panel((0,1.85,-d/2),7.4,2.9,(0,0,-1))
    for s in (-1,1):
        for x in (-3.85,3.85):
            m.box((x,h/2,s*.275),(.30,h,.05),"purple",bevel=.015)
        m.box((0,.20,s*.275),(7.4,.40,.05),"ink")
        m.box((0,3.45,s*.275),(7.4,.30,.05),"purple")
        m.tube([(-3.7,.36,s*.275),(3.7,.36,s*.275)],.025,"green_glow",sides=6)
        m.tube([(-3.7,3.34,s*.275),(3.7,3.34,s*.275)],.025,"green_glow",sides=6)
        for k in range(8):
            x=-3.5+k
            m.box((x,.16,s*.292),(.48,.16,.016),"yellow")
    m.meta.update({
        "collision":{"type":"box","center":[0,h/2,0],"size":[w,h,d]},
        "integration":"additional",
        "expected_bounds":[[-w/2,0,-d/2],[w/2,h,d/2]]
    })


def finish_additional(m,kind):
    offset=m.recenter()
    m.meta["integration"]="additional"
    m.meta["kind"]=kind
    lo,hi=m.bounds()
    m.meta["collision"]={"type":"box","center":[(a+b)/2 for a,b in zip(lo,hi)],
                         "size":[b-a for a,b in zip(lo,hi)]}


def box_collider(m,w,h,d):
    m.meta["collision"]={"type":"box","center":[0,h/2,0],"size":[w,h,d]}
    m.meta["expected_bounds"]=[[-w/2,0,-d/2],[w/2,h,d/2]]


def front_stripes(m,x0,x1,y0,y1,z,side=1,spacing=.4):
    poly=[(x0,y0),(x1,y0),(x1,y1),(x0,y1)]
    for k in range(math.floor((x0-y1)/spacing)-1,math.ceil((x1-y0)/spacing)+1):
        a,b=k*spacing,(k+1)*spacing
        p=clip(poly,lambda q,a=a:q[0]-q[1]-a)
        p=clip(p,lambda q,b=b:b-(q[0]-q[1]))
        if len(p)>=3:
            m.face([(x,y,z) for x,y in p],"yellow" if k%2==0 else "ink",(0,0,side))


def build_props():
    # Existing night-market kiosk collider: 3.6 x 3.2 x 2.4 m.
    m=asset("prop_kiosk","props","props/vending_neon_front.png")
    w,h,d=3.6,3.2,2.4
    m.box((0,.12,0),(w,.24,d),"ink",bevel=.04)
    m.box((0,1.48,-.12),(3.36,2.52,2.04),"purple",bevel=.08)
    m.box((0,.66,.91),(3.30,1.08,.40),"teal",bevel=.05)
    m.box((0,1.25,.91),(3.52,.14,.50),"chrome",bevel=.035)
    # Recessed service window and shelves.
    m.panel((-.40,1.98,.785),2.25,1.25,(0,0,1),color="ink",display=False)
    # The main body front is at z=.90, so put the window in front of it.
    m.panel((-.40,1.98,.906),2.25,1.25,(0,0,1),color="ink",display=False)
    for y in (1.48,1.94):
        m.box((-.40,y,.96),(2.20,.06,.12),"steel_light")
    for row,y in enumerate((1.64,2.10)):
        for k in range(5):
            x=-1.28+k*.43
            col=["pink","yellow","cyan_glow","orange","violet"][(k+row)%5]
            m.box((x,y,.97),(.23,.25,.12),col,bevel=.025)
    m.panel((1.20,1.91,.908),.72,1.40,(0,0,1))
    # Chunky striped awning, sloping toward the customer.
    stripes=8
    for k in range(stripes):
        x0=-w/2+k*w/stripes; x1=x0+w/stripes
        col="pink" if k%2==0 else "white"
        profile=[(.70,2.88),(1.20,2.62),(1.20,2.48),(.70,2.72)]
        m.extrude_x(profile,x0,x1,col)
    m.box((0,2.98,0),(w,.44,d),"dark",bevel=.07)
    m.box((0,2.98,1.185),(3.25,.25,.03),"pink_glow")
    m.box((0,3.17,0),(3.30,.06,2.10),"violet",bevel=.02)
    # Restore exact roof height with a broad roof cap.
    m.box((0,3.19,0),(3.40,.02,2.20),"dark")
    for s in (-1,1):
        m.box((s*1.73,1.48,-.10),(.14,2.52,2.12),"dark",bevel=.025)
        for k in range(4):
            xa,xb=sorted((s*1.795,s*1.80))
            m.bounds_box((xa,.65+k*.38,-.85),(xb,.75+k*.38,.55),"violet")
        m.box((s*1.77,1.48,1.02),(.06,2.40,.06),"cyan_glow")
        m.box((s*1.62,1.40,-1.17),(.12,2.40,.06),"steel_light")
    m.panel((0,1.65,-1.145),2.65,1.65,(0,0,-1),color="dark",display=False)
    for k in range(5):
        m.box((0,1.05+k*.28,-1.17),(2.65,.07,.06),"steel")
    front_stripes(m,-1.55,1.55,.28,.48,1.112,spacing=.38)
    m.tube([(-1.65,1.17,1.17),(1.65,1.17,1.17)],.03,"cyan_glow",sides=6)
    box_collider(m,w,h,d)
    for p in [(-42,0,-24),(-42,0,0),(42,0,-24),(42,0,0),(-24,0,42),(24,0,42)]:
        place(m,p,0,"_build_night_market_props")

    # Existing shipping crate collider.
    m=asset("prop_shipping_crate","props","props/crate_shipping_cel.png")
    w,h,d=4.5,2.2,2.2
    m.box((0,h/2,0),(w-.16,h-.12,d-.16),"teal",bevel=.035)
    for s in (-1,1):
        m.panel((0,h/2,s*(d/2-.035)),2.05,2.05,(0,0,s))
        for k in range(12):
            x=-2.05+k*(4.10/11)
            if abs(x)<1.12: continue
            za,zb=sorted((s*(d/2-.09),s*(d/2-.015)))
            m.bounds_box((x-.045,.13,za),(x+.045,h-.13,zb),"teal" if k%2 else "blue")
        for y in (.09,h-.09):
            m.box((0,y,s*(d/2-.09)),(w,.18,.18),"orange",bevel=.025)
        for x in (-w/2+.10,w/2-.10):
            m.box((x,h/2,s*(d/2-.10)),(.20,h,.20),"dark",bevel=.025)
            for y in (.12,h-.12):
                m.box((x,y,s*(d/2-.10)),(.20,.24,.20),"yellow",bevel=.025)
        m.box((0,h-.09,s*(d/2-.012)),(3.65,.055,.024),"cyan_glow")
    for s in (-1,1):
        # End doors, locking bars and handles.
        x=s*(w/2-.065)
        for z in (-.52,.52):
            m.box((x,h/2,z),(.07,1.85,.055),"chrome")
            m.box((s*(w/2-.035),1.0,z),(.07,.10,.30),"yellow")
        m.box((x,h/2,0),(.06,1.90,.035),"ink")
        for y in (.09,h-.09):
            m.box((s*(w/2-.09),y,0),(.18,.18,d),"orange",bevel=.02)
    for k in range(7):
        x=-1.8+k*.6
        m.box((x,h-.035,0),(.12,.07,d-.30),"steel_light")
    box_collider(m,w,h,d)
    for p in [(-36,0,-38),(36,0,-38),(-44,0,28),(44,0,28)]:
        place(m,p,0,"_build_night_market_props")

    m=asset("prop_vending_machine","props","props/vending_neon_front.png")
    m.box((0,.08,0),(1.12,.16,.82),"ink",bevel=.025)
    m.box((0,1.12,-.03),(1.20,2.08,.84),"pink",bevel=.07)
    m.panel((0,1.16,.391),1.02,1.88,(0,0,1))
    for s in (-1,1):
        m.box((s*.565,1.15,.415),(.07,1.98,.07),"cyan_glow",bevel=.012)
        for k in range(5):
            xa,xb=sorted((s*.595,s*.60))
            m.bounds_box((xa,.45+k*.16,-.28),(xb,.51+k*.16,.20),"dark")
    m.box((0,2.16,0),(1.20,.08,.90),"dark",bevel=.02)
    m.box((0,.16,.40),(1.12,.12,.10),"steel")
    for k in range(4):
        m.box((0,.55+k*.30,-.435),( .85,.07,.03),"dark")
    box_collider(m,1.2,2.2,.9)
    m.meta["integration"]="additional"

    # Jersey-style barrier with chunky feet.
    m=asset("prop_barrier","props")
    profile=[(-.30,0),(.30,0),(.30,.16),(.16,.34),(.12,.92),(-.12,.92),(-.16,.34),(-.30,.16)]
    # Split the non-convex? The profile is symmetric and convex? Check by using separate convex pieces.
    m.extrude_x([(-.30,0),(.30,0),(.30,.16),(-.30,.16)],-1.2,1.2,"dark")
    m.extrude_x([(-.30,.16),(.30,.16),(.14,.40),(-.14,.40)],-1.2,1.2,"purple")
    m.extrude_x([(-.14,.40),(.14,.40),(.12,.92),(-.12,.92)],-1.2,1.2,"white")
    for s in (-1,1):
        # Hazard panel mounted on the upper barrier.
        front_stripes(m,-1.08,1.08,.48,.80,s*.143,s,.32)
        m.box((0,.91,s*.10),(2.28,.06,.035),"pink_glow")
    m.box((0,.96,0),(2.40,.08,.28),"dark",bevel=.02)
    for x in (-1.08,1.08):
        m.box((x,.50,0),(.24,1.0,.60),"dark",bevel=.035)
        for s in (-1,1):
            m.box((x,.65,s*.292),(.12,.35,.016),"yellow_glow")
    box_collider(m,2.4,1.0,.6)
    m.meta["integration"]="additional"

    m=asset("prop_neon_pylon","props")
    m.cyl(0,0,0,.12,.35,"ink",sides=8,flat=True)
    m.cyl(0,0,.12,.28,.35,"yellow",sides=8,top=.27,flat=True)
    m.cyl(0,0,.28,1.95,.22,"purple",sides=8,top=.16,flat=True)
    for y,r in ((.40,.235),(1.05,.21),(1.70,.185)):
        m.cyl(0,0,y,y+.12,r,"cyan_glow",sides=8,flat=True)
    m.cyl(0,0,1.95,2.08,.29,"dark",sides=8,flat=True)
    m.cyl(0,0,2.08,2.28,.25,"pink_glow",sides=8,top=.18,flat=True)
    m.cyl(0,0,2.28,2.40,.18,"dark",sides=8,top=.08,flat=True)
    finish_additional(m,"neon pylon")
    # Octagonal base is symmetric.

    m=asset("prop_bench","props")
    # Seat slats along X.
    for k in range(3):
        z=-.19+k*.19
        m.box((0,.48,z),(2.20,.10,.17),"wood" if k!=1 else "orange",bevel=.025)
    for y in (.70,.88):
        m.box((0,y,-.29),(2.20,.14,.10),"purple",bevel=.025)
    for x in (-.82,.82):
        m.box((x,.035,0),(.20,.07,.70),"ink",bevel=.015)
        m.box((x,.25,.20),(.12,.43,.12),"steel",bevel=.015)
        m.box((x,.49,-.25),(.12,.91,.12),"steel",bevel=.015)
        m.box((x,.68,.02),(.16,.07,.58),"chrome",bevel=.02)
        m.box((x,.57,.25),(.09,.22,.09),"steel")
    m.box((0,.405,.285),(1.90,.045,.035),"cyan_glow")
    m.box((0,.70,-.232),(1.90,.035,.025),"pink_glow")
    finish_additional(m,"bench")

    m=asset("prop_lantern","props")
    m.cyl(0,0,0,.12,.40,"ink",sides=8,flat=True)
    m.cyl(0,0,.12,.30,.30,"purple",sides=8,top=.18,flat=True)
    m.cyl(0,0,.30,2.65,.085,"steel",sides=8,top=.065)
    m.cyl(0,0,1.25,1.34,.105,"cyan_glow",sides=8)
    m.cyl(0,0,2.60,2.72,.30,"dark",sides=8,flat=True)
    m.cyl(0,0,2.72,3.25,.25,"warm_glow",sides=8,top=.30,flat=True)
    for k in range(4):
        a=TAU*k/4+math.pi/4
        x,z=math.cos(a)*.28,math.sin(a)*.28
        m.beam((x,2.70,z),(x*1.08,3.28,z*1.08),.045,.045,"pink")
    m.cyl(0,0,3.25,3.43,.40,"purple",sides=8,top=.16,flat=True)
    m.cyl(0,0,3.43,3.60,.12,"pink_glow",sides=8,top=.04,flat=True)
    finish_additional(m,"lantern")

    # Existing pole-interaction props. Keep the slender original radius.
    for suffix,h,p in [("6p2",6.2,[10,0,18]),("5p4",5.4,[-16,0,8])]:
        m=asset("prop_pole_"+suffix,"props")
        m.cyl(0,0,0,.12,.08,"ink",sides=12)
        m.cyl(0,0,.12,h-.12,.065,"chrome",sides=12)
        for k in range(5):
            y=.12+k*(h-.36)/4
            m.cyl(0,0,y,y+.16,.08,"cyan_glow" if k%2==0 else "purple",sides=12)
        m.cyl(0,0,h-.12,h,.08,"pink_glow",sides=12)
        m.meta.update({
            "collision":{"type":"pole","radius":.08,"height":h},
            "expected_bounds":[[-.08,0,-.08],[.08,h,.08]]
        })
        place(m,p,0,"_build_poles")

    for suffix,z,accent in [
        ("cyan",6,"cyan_glow"),("purple",-14,"purple_glow"),("pink",-34,"pink_glow")]:
        m=asset("prop_portal_arch_"+suffix,"props")
        for s in (-1,1):
            x=s*8.5
            m.box((x,.18,0),(.45,.36,.45),"ink",bevel=.035)
            m.box((x,4.5,0),(.30,8.64,.30),"dark",bevel=.025)
            for q in (-1,1):
                m.box((x,4.55,q*.19),(.12,8.30,.07),accent)
                m.box((x+q*.19,4.55,0),(.07,8.30,.12),"steel_light")
            for y in (1.0,3.0,5.0,7.0,8.65):
                m.box((x,y,0),(.45,.16,.45),"purple",bevel=.02)
            # Inner diagonal shoulder braces.
            m.beam((x,7.65,0),(x-s*1.25,8.88,0),.16,.20,"steel_light")
        m.box((0,9,0),(17.5,.45,.30),"dark",bevel=.035)
        for q in (-1,1):
            m.box((0,9,q*.19),(17.1,.13,.07),accent)
        for k in range(9):
            x=-8+k*2
            m.box((x,9,0),(.16,.45,.45),"steel_light")
        m.meta.update({
            "collision":{"type":"none","note":"Original portal arches are visual only."},
            "expected_bounds":[[-8.75,0,-.225],[8.75,9.225,.225]]
        })
        place(m,[0,0,z],0,"_build_night_market_props")


def build_all():
    ASSETS.clear()
    build_ramps()
    build_rails()
    build_billboards()
    build_props()
    return ASSETS


def encode(m):
    import os
    binary=bytearray()
    views=[]; accessors=[]

    def view(data,target=None):
        while len(binary)%4: binary.append(0)
        v={"buffer":0,"byteOffset":len(binary),"byteLength":len(data)}
        if target is not None:v["target"]=target
        binary.extend(data)
        views.append(v)
        return len(views)-1

    def accessor(values,kind,component=5126,target=34962,bounds=False):
        n={"SCALAR":1,"VEC2":2,"VEC3":3}[kind]
        flat=[v for row in values for v in row] if n>1 else list(values)
        fmt={5126:"f",5123:"H",5125:"I"}[component]
        data=struct.pack("<"+fmt*len(flat),*flat)
        a={"bufferView":view(data,target),"componentType":component,"count":len(values),"type":kind}
        if bounds:
            packed=struct.unpack("<"+fmt*len(flat),data)
            rows=[packed[i:i+n] for i in range(0,len(packed),n)]
            a["min"]=[min(r[k] for r in rows) for k in range(n)]
            a["max"]=[max(r[k] for r in rows) for k in range(n)]
        accessors.append(a)
        return len(accessors)-1

    # Shared external palettes avoid duplicate textures when Godot imports the kit.
    images=[
        {"uri":"../arena_palette.png","name":"ArenaPalette"},
        {"uri":"../arena_palette_emissive.png","name":"ArenaPaletteEmissive"}
    ]
    textures=[{"sampler":0,"source":0},{"sampler":0,"source":1}]
    materials=[{
        "name":"Arena_CelPalette",
        "pbrMetallicRoughness":{"baseColorFactor":[1,1,1,1],
            "baseColorTexture":{"index":0},"metallicFactor":0.0,"roughnessFactor":.65},
        "emissiveTexture":{"index":1},
        "emissiveFactor":[1,1,1],
        "extensions":{"KHR_materials_emissive_strength":{"emissiveStrength":2.2}}
    }]

    def external(path):
        full=ROOT/path
        if not full.is_file():raise FileNotFoundError(full)
        uri=Path(os.path.relpath(full,ROOT/m.category)).as_posix()
        images.append({"uri":uri,"name":full.stem})
        textures.append({"sampler":1,"source":len(images)-1})
        return len(textures)-1

    if m.texture:
        mat={"name":"Arena_Display",
             "pbrMetallicRoughness":{"baseColorFactor":[1,1,1,1],
                 "baseColorTexture":{"index":external(m.texture)},
                 "metallicFactor":0.0,"roughnessFactor":.65}}
        if m.emissive_texture:
            mat.update({"emissiveTexture":{"index":external(m.emissive_texture)},
                        "emissiveFactor":[1,1,1],
                        "extensions":{"KHR_materials_emissive_strength":{"emissiveStrength":1.6}}})
        if m.name.startswith("billboard_"):
            # Full-strength albedo plus masked emission keeps artwork readable
            # under both direct daylight and darker atmospheric lighting.
            mat["pbrMetallicRoughness"]["baseColorFactor"]=[1,1,1,1]
        if m.name=="boost_pad":
            mat["alphaMode"]="MASK"
            mat["alphaCutoff"]=.08
        materials.append(mat)

    primitives=[]
    for key in ("palette","display"):
        if key not in m.parts:continue
        p=m.parts[key]
        comp=5123 if len(p["p"])<65536 else 5125
        attributes={
                "POSITION":accessor(p["p"],"VEC3",bounds=True),
                "NORMAL":accessor(p["n"],"VEC3"),
                "TEXCOORD_0":accessor(p["uv"],"VEC2")}
        if "taggable_surface" in m.meta:
            zone=m.meta["taggable_surface"]
            decal=[]
            for v,n,uv in zip(p["p"],p["n"],p["uv"]):
                c=zone["center"]
                if key=="display":
                    decal.append(uv)
                elif n[2]>.999 and abs(v[2]-c[2])<1e-6 and abs(v[0]-c[0])<=zone["width"]/2+1e-6 and abs(v[1]-c[1])<=zone["height"]/2+1e-6:
                    decal.append(((v[0]-c[0])/zone["width"]+.5,.5-(v[1]-c[1])/zone["height"]))
                else:
                    decal.append((0.0,0.0))
            attributes["TEXCOORD_1"]=accessor(decal,"VEC2")
        primitives.append({
            "attributes":attributes,
            "indices":accessor(p["i"],"SCALAR",comp,34963),
            "material":0 if key=="palette" else 1,
            "mode":4
        })
    while len(binary)%4:binary.append(0)
    used=sorted({e for mat in materials for e in mat.get("extensions",{})})
    doc={
        "asset":{"version":"2.0","generator":"CyberSkate build_arena_meshes.py"},
        "extensionsUsed":used,
        "scene":0,"scenes":[{"name":m.name,"nodes":[0]}],
        "nodes":[{"name":m.name,"mesh":0,"extras":{
            "pivot":"bottom-center","instancing_group":m.name}}],
        "meshes":[{"name":m.name,"primitives":primitives}],
        "materials":materials,
        "samplers":[
            {"magFilter":9728,"minFilter":9984,"wrapS":33071,"wrapT":33071},
            *([{"magFilter":9729,"minFilter":9987,"wrapS":33071,"wrapT":33071}] if m.texture else [])],
        "images":images,"textures":textures,
        "buffers":[{"byteLength":len(binary)}],
        "bufferViews":views,"accessors":accessors
    }
    js=json.dumps(doc,separators=(",",":"),sort_keys=True).encode("utf8")
    js+=b" "*((-len(js))%4)
    total=12+8+len(js)+8+len(binary)
    return (struct.pack("<4sII",b"glTF",2,total)+
            struct.pack("<I4s",len(js),b"JSON")+js+
            struct.pack("<I4s",len(binary),b"BIN\x00")+bytes(binary))


def require(condition,message):
    if not condition:raise ValueError(message)


def decode(path):
    data=path.read_bytes()
    require(len(data)>=20,f"{path}: truncated GLB")
    magic,version,total=struct.unpack_from("<4sII",data)
    require(magic==b"glTF" and version==2 and total==len(data),f"{path}: invalid header")
    chunks=[]; offset=12
    while offset<len(data):
        require(offset+8<=len(data),f"{path}: truncated chunk")
        size,kind=struct.unpack_from("<I4s",data,offset)
        offset+=8
        require(size%4==0 and offset+size<=len(data),f"{path}: invalid chunk")
        chunks.append((kind,data[offset:offset+size]));offset+=size
    require([c[0] for c in chunks]==[b"JSON",b"BIN\x00"],f"{path}: unexpected chunks")
    doc=json.loads(chunks[0][1]); binary=chunks[1][1]
    require(doc["asset"]["version"]=="2.0",f"{path}: invalid glTF version")
    require(doc["buffers"][0]["byteLength"]<=len(binary),f"{path}: invalid buffer")

    def read(index):
        a=doc["accessors"][index]; v=doc["bufferViews"][a["bufferView"]]
        n={"SCALAR":1,"VEC2":2,"VEC3":3,"VEC4":4}[a["type"]]
        fmt={5126:"f",5123:"H",5125:"I",5121:"B"}[a["componentType"]]
        size=struct.calcsize("<"+fmt)*n
        start=v.get("byteOffset",0)+a.get("byteOffset",0)
        require(start+size*a["count"]<=v.get("byteOffset",0)+v["byteLength"]<=len(binary),
                f"{path}: accessor out of range")
        return [struct.unpack_from("<"+fmt*n,binary,start+i*size) for i in range(a["count"])]

    primitives=[]
    for mesh in doc["meshes"]:
        for p in mesh["primitives"]:
            primitives.append({
                "p":read(p["attributes"]["POSITION"]),
                "n":read(p["attributes"]["NORMAL"]),
                "uv":read(p["attributes"]["TEXCOORD_0"]),
                "i":[v[0] for v in read(p["indices"])],
                "material":p["material"]})
    return doc,primitives


def ray_height(primitives,x,z):
    """Highest upward-facing surface at (x,z), read back from exported triangles."""
    hits=[]
    for p in primitives:
        pts=p["p"]; ids=p["i"]
        for j in range(0,len(ids),3):
            a,b,c=(pts[ids[j+k]] for k in range(3))
            den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2])
            if abs(den)<1e-12:continue
            u=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/den
            v=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/den
            w=1-u-v
            if min(u,v,w)>=-1e-6:
                hits.append(u*a[1]+v*b[1]+w*c[1])
    return max(hits) if hits else None


def close(a,b,tol=2e-5):
    if isinstance(a,(list,tuple)):
        return len(a)==len(b) and all(close(x,y,tol) for x,y in zip(a,b))
    return abs(a-b)<=tol


def validate(m,path):
    doc,prims=decode(path)
    name=m.name
    require(len(doc["nodes"])==1 and doc["nodes"][0]["name"]==name,f"{name}: node mismatch")
    node=doc["nodes"][0]
    require(not any(k in node for k in ("translation","rotation","scale","matrix")),f"{name}: transformed root")
    pts=[v for p in prims for v in p["p"]]
    tris=0
    for p in prims:
        require(len(p["p"])==len(p["n"])==len(p["uv"]),f"{name}: attribute count")
        require(len(p["i"])%3==0,f"{name}: index count")
        for v in p["p"]+p["n"]+p["uv"]:
            require(all(math.isfinite(c) for c in v),f"{name}: non-finite attribute")
        for n in p["n"]:
            require(abs(length(n)-1)<1e-4,f"{name}: non-unit normal")
        for uv in p["uv"]:
            require(all(-1e-6<=c<=1+1e-6 for c in uv),f"{name}: UV outside 0..1")
        require(all(0<=i<len(p["p"]) for i in p["i"]),f"{name}: invalid index")
        for j in range(0,len(p["i"]),3):
            ids=p["i"][j:j+3]
            a,b,c=(p["p"][i] for i in ids)
            crossn=cross(sub(b,a),sub(c,a))
            require(length(crossn)>1e-10,f"{name}: degenerate triangle")
            avg=tuple(sum(p["n"][i][k] for i in ids) for k in range(3))
            require(dot(crossn,avg)>0,f"{name}: inverted triangle winding")
            if doc["materials"][p["material"]]["name"]=="Arena_Display":
                ua,ub,uc=(p["uv"][i] for i in ids)
                e1,e2=sub(b,a),sub(c,a)
                du1,dv1=ub[0]-ua[0],ub[1]-ua[1]
                du2,dv2=uc[0]-ua[0],uc[1]-ua[1]
                det=du1*dv2-du2*dv1
                require(abs(det)>1e-10,f"{name}: degenerate display UV")
                dpdu=mul(sub(mul(e1,dv2),mul(e2,dv1)),1/det)
                dpdv=mul(sub(mul(e2,du1),mul(e1,du2)),1/det)
                require(dot(cross(dpdu,mul(dpdv,-1)),avg)>0,f"{name}: mirrored display UV")
        tris+=len(p["i"])//3

    lo=[min(p[k] for p in pts) for k in range(3)]
    hi=[max(p[k] for p in pts) for k in range(3)]
    require(abs(lo[1])<1e-6,f"{name}: min.y={lo[1]}")
    require(abs(lo[0]+hi[0])<2e-5 and abs(lo[2]+hi[2])<2e-5,
            f"{name}: not centered: {lo} {hi}")
    budget=1500 if m.category=="ramps" else 2000
    require(tris<=budget,f"{name}: {tris} triangles exceeds {budget}")
    require(len(doc["materials"])<=2,f"{name}: too many materials")
    if "expected_bounds" in m.meta:
        expected=m.meta["expected_bounds"]
        require(close([lo,hi],expected),f"{name}: bounds {[lo,hi]} != expected {expected}")
    for im in doc.get("images",[]):
        if "uri" in im:
            require((path.parent/im["uri"]).is_file(),f"{name}: missing texture {im['uri']}")

    if "riding_profile_zy" in m.meta:
        profile=m.meta["riding_profile_zy"]
        width=hi[0]-lo[0]
        # Sample every profile interval, including near both side edges.
        for (z0,y0),(z1,y1) in zip(profile[:-1],profile[1:]):
            for t in (.1,.5,.9):
                z=lerp(z0,z1,t); expected=lerp(y0,y1,t)
                for x in (-width*.49,0,width*.49):
                    actual=ray_height(prims,x,z)
                    require(actual is not None and abs(actual-expected)<3e-5,
                            f"{name}: riding surface mismatch at {(x,z)}: {actual} vs {expected}")

    col=m.meta.get("collision",{})
    if col.get("type")=="grind_polyline":
        rail=col["points"]
        # Both terminal cap centers must lie on the exported end-cap planes.
        for endpoint,neighbor in ((rail[0],rail[1]),(rail[-1],rail[-2])):
            direction=norm(sub(endpoint,neighbor))
            ring=[p for p in pts if abs(dot(sub(p,endpoint),direction))<2e-5
                  and abs(length(sub(p,endpoint))-col["radius"])<2e-5]
            require(len(ring)>=8,f"{name}: missing rail endpoint {endpoint}")
        if "source_world_points" in m.meta:
            offset=m.placements[0]["position"]
            require(close([list(add(p,offset)) for p in rail],m.meta["source_world_points"]),
                    f"{name}: world rail placement mismatch")

    for f in m.meta.get("display_faces",[]):
        display=[p for p in prims if doc["materials"][p["material"]]["name"]=="Arena_Display"]
        n=f["normal"]; c=f["center"]
        right=norm(cross(mul(n,-1),(0,1,0)))
        found=False
        for p in display:
            corners={}
            for v,nn,uv in zip(p["p"],p["n"],p["uv"]):
                if dot(nn,n)>.999 and abs(dot(sub(v,c),n))<2e-5:
                    rel=sub(v,c)
                    if abs(abs(dot(rel,right))-f["width"]/2)<2e-5 and abs(abs(rel[1])-f["height"]/2)<2e-5:
                        corners[tuple(round(q,4) for q in uv)]=v
            if len(corners)==4:
                for uv,v in corners.items():
                    expected=add(add(c,mul(right,(uv[0]-.5)*f["width"])),(0,(.5-uv[1])*f["height"],0))
                    require(close(v,expected),f"{name}: display orientation mismatch")
                found=True
        require(found,f"{name}: display face not found")

    relpath=path.relative_to(ROOT).as_posix()
    entry={
        "id":name,"path":"res://assets/arena/"+relpath,
        "node":name,"category":m.category,
        "tri_count":tris,"material_count":len(doc["materials"]),
        "materials":[mat["name"] for mat in doc["materials"]],
        "bounds":{"min":[round(v,6) for v in lo],"max":[round(v,6) for v in hi],
                  "size":[round(b-a,6) for a,b in zip(lo,hi)]},
        "pivot":"bottom-center","instancing_group":name,
        "multimesh_ready":True,
        "integration":m.meta.get("integration","existing"),
        "placements":m.placements,
        "sha256":hashlib.sha256(path.read_bytes()).hexdigest()
    }
    entry.update({k:v for k,v in m.meta.items() if k not in ("expected_bounds","integration")})
    return entry


def verify_source(assets):
    """Cross-check recorded dimensions and placements against the read-only arena script."""
    source=ROOT.parent.parent/"scripts"/"night_market_arena.gd"
    if not source.exists():
        return "arena script unavailable; skipped"
    text=source.read_text()
    by={m.name:m for m in assets}
    num=r"(-?\d+(?:\.\d+)?)"
    vec=r"Vector3\(\s*"+num+r"\s*,\s*"+num+r"\s*,\s*"+num+r"\s*\)"

    ramps=re.findall(r"_add_ramp\(\s*"+vec+r"\s*,\s*"+num+r"\s*,\s*"+num+r"\s*,\s*"+num+r"\s*,\s*"+num+r"\s*\)",text)
    require(len(ramps)==4,"source ramp count changed")
    for row in ramps:
        x,y,z,yaw,w,l,h=map(float,row)
        matches=[m for m in assets if m.name.startswith("ramp_launch") and
                 any(close(p["position"],[x,y,z]) and close(p["rotation_y_degrees"],yaw) for p in m.placements)]
        require(len(matches)==1,"source ramp placement changed")
        require(close(matches[0].meta["expected_bounds"],[[-w/2,0,-l/2],[w/2,h,l/2]]),
                "source ramp dimensions changed")

    boards=re.findall(r'_add_wallride_billboard\(\s*"[^"]+"\s*,\s*'+vec+r"\s*,\s*"+num+
                      r"\s*,\s*"+num+r"\s*,\s*"+num+r'\s*,\s*"res://assets/arena/([^"]+)"',text)
    require(len(boards)==6,"source billboard count changed")
    for row in boards:
        x,y,z,yaw,w,h=map(float,row[:6]); tex=row[6]
        matches=[m for m in assets if m.texture==tex and m.name in by and
                 m.meta.get("wallride_planes")]
        require(len(matches)==1,f"source billboard missing: {tex}")
        m=matches[0]
        require(close(m.placements[0]["position"],[x,0,z]) and
                close(m.placements[0]["rotation_y_degrees"],yaw),"source billboard placement changed")
        require(close(m.meta["collision"]["size"],[w,h,.7]) and
                close(m.meta["collision"]["center"],[0,y,0]),"source billboard dimensions changed")

    for literal in ("Vector3(3.6, 3.2, 2.4)","Vector3(4.5, 2.2, 2.2)",
                    "Vector2(3.4, 5.2)","cyl.top_radius = 0.095"):
        require(literal in text,f"source geometry changed: {literal}")

    # Evaluate only the simple numeric expressions used by the rail definitions.
    # This detects changes to the existing grind paths without executing GDScript.
    rail_text=text[text.index("func _build_rails"):text.index("func _add_wallride_billboard")]
    expected_fragments=[
        "var z := lerpf(10.0, -34.0, t)","var y := 1.15 + sin(t * PI) * 0.95",
        "var ang := lerpf(-0.55, 1.15, t) * PI * 0.5","var rad := 26.0",
        "var x := 12.0 + cos(ang) * rad * 0.85",
        "var z := -6.0 - sin(ang) * rad * 1.15",
        "var y := 1.35 + sin(t * PI * 2.0) * 0.45",
        "var z := lerpf(32.0, -28.0, t)",
        "var x := -22.0 + sin(t * PI * 2.0) * 6.0",
        "var y := 1.1 + cos(t * PI) * 0.35 + 0.35"]
    for fragment in expected_fragments:
        require(fragment in rail_text,f"source rail definition changed: {fragment}")
    literal_points=[[float(v) for v in row] for row in re.findall(vec,rail_text)]
    recorded=by["rail_north_skyline"].meta["source_world_points"]+by["rail_south_plaza"].meta["source_world_points"]
    require(close(literal_points,recorded),"source polyline rail points changed")
    return "matched night_market_arena.gd"



ATMOSPHERES=["broad_daylight","sunset","night_time","nightclub"]


def rounded(v):
    return [round(float(x),6) for x in v]


def graffiti_zone(center,width,height,normal,uv_set=0):
    return {
        "center":rounded(center),"width":width,"height":height,
        "normal":list(normal),"right":rounded(norm(cross(mul(normal,-1),(0,1,0)))),
        "up":[0,1,0],"uv_set":uv_set,
        "min":[0,0],"max":[1,1],
        "top_left":[0,0],"top_right":[1,0],
        "bottom_right":[1,1],"bottom_left":[0,1],
        "origin":"top-left"
    }


def add_stage_metadata(e):
    name=e["id"]
    col=e.get("collision",{})
    lo,hi=e["bounds"]["min"],e["bounds"]["max"]
    e["snap_grid_m"]=1.0
    e["snap_rotation_degrees"]=15
    e["preserve_existing_placements"]=bool(e["placements"])
    e["stage_maker_reusable"]=True
    e["atmospheres_supported"]=list(ATMOSPHERES)
    e["stage_maker_tags"]=[]

    if col.get("type")=="grind_polyline":
        pts=col["points"]
        e["stage_maker_category"]="grind_rails"
        e["stage_maker_tags"]=["grind_rail","chainable"]
        e["chain_attachments"]=[
            {"id":"start","type":"grind_rail","position":rounded(pts[0]),
             "outward_tangent":rounded(norm(sub(pts[0],pts[1]))),
             "travel_tangent":rounded(norm(sub(pts[1],pts[0]))),"bidirectional":True},
            {"id":"end","type":"grind_rail","position":rounded(pts[-1]),
             "outward_tangent":rounded(norm(sub(pts[-1],pts[-2]))),
             "travel_tangent":rounded(norm(sub(pts[-1],pts[-2]))),"bidirectional":True}
        ]
        e["chain_snap_tolerance_m"]=.25

    elif "wallride_planes" in e or name=="wall_graffiti_taggable":
        if "wallride_planes" not in e:
            e["wallride_planes"]=[
                {"center":[0,1.8,.30],"normal":[0,0,1],"width":8.0,"height":3.6},
                {"center":[0,1.8,-.30],"normal":[0,0,-1],"width":8.0,"height":3.6}]
        e["stage_maker_category"]="graffiti_spots" if name=="wall_graffiti_taggable" else "rideable_walls"
        e["stage_maker_tags"]=["rideable_wall","wallride","graffiti_spot","chainable"]
        e["wallride_normal"]=[0,0,1]
        e["wallride_normals"]=[list(w["normal"]) for w in e["wallride_planes"]]
        attachments=[]
        for i,w in enumerate(e["wallride_planes"]):
            n=w["normal"]; c=w["center"]
            right=norm(cross(mul(n,-1),(0,1,0)))
            for label,sign in (("left",-1),("right",1)):
                attachments.append({
                    "id":f"side_{i}_{label}","type":"wallride",
                    "position":rounded(add(c,mul(right,sign*w["width"]/2))),
                    "normal":list(n),"outward_tangent":rounded(mul(right,sign)),
                    "bidirectional":True})
        e["chain_attachments"]=attachments
        e["chain_snap_tolerance_m"]=.25
        if name=="wall_graffiti_taggable":
            t=e["taggable_surface"]
            front=graffiti_zone(t["center"],t["width"],t["height"],t["normal"],1)
            back=e["display_faces"][0]
            e["graffiti_zone_uv"]=front
            e["graffiti_zones"]=[front,graffiti_zone(back["center"],back["width"],back["height"],back["normal"],1)]
        else:
            zones=[graffiti_zone(f["center"],f["width"],f["height"],f["normal"],0)
                   for f in e["display_faces"]]
            e["graffiti_zone_uv"]=zones[0]
            e["graffiti_zones"]=zones

    elif col.get("type")=="pole":
        h=col["height"]
        e["stage_maker_category"]="power_poles"
        e["stage_maker_tags"]=["power_pole","spiral","vertical_launch","chainable"]
        e["snap_grid_m"]=.5
        e["spiral_radius_m"]=.65
        e["spiral"]={
            "axis":[0,1,0],"center":[0,0,0],
            "pole_radius_m":col["radius"],"radius_m":.65,
            "min_height_m":0.0,"max_height_m":h,
            "pitch_m_per_turn":2.0,"directions":["clockwise","counterclockwise"],
            "snap_distance_m":.85,
            "note":"Suggested Stage Maker spiral. Existing controller retains its current pole movement."
        }
        e["chain_attachments"]=[
            {"id":"base","type":"power_pole","position":[0,0,0],"direction":[0,-1,0]},
            {"id":"top","type":"vertical_launch","position":[0,h,0],"direction":[0,1,0]}
        ]

    elif "riding_profile_zy" in e:
        profile=e["riding_profile_zy"]
        e["stage_maker_category"]="ramps"
        e["stage_maker_tags"]=["ramp","launch","chainable"]
        e["chain_attachments"]=[
            {"id":"entry","type":"ground","position":[0,profile[0][1],profile[0][0]],
             "outward_tangent":[0,0,1]},
            {"id":"launch","type":"air_transfer","position":[0,profile[-1][1],profile[-1][0]],
             "outward_tangent":[0,0,-1]}
        ]

    elif name=="boost_pad":
        e["stage_maker_category"]="boost_pads"
        e["stage_maker_tags"]=["boost"]
        e["chain_attachments"]=[
            {"id":"entry","type":"ground","position":[0,0,hi[2]],"outward_tangent":[0,0,1]},
            {"id":"exit","type":"ground","position":[0,0,lo[2]],"outward_tangent":[0,0,-1]}
        ]
    elif e["category"]=="billboards":
        e["stage_maker_category"]="signs"
        e["stage_maker_tags"]=["sign","graffiti_spot"]
        zones=[graffiti_zone(f["center"],f["width"],f["height"],f["normal"],0)
               for f in e.get("display_faces",[])]
        if zones:
            e["graffiti_zone_uv"]=zones[0]
            e["graffiti_zones"]=zones
    else:
        e["stage_maker_category"]="lighting" if name=="prop_lantern" or "portal_arch" in name else "street_props"
        e["stage_maker_tags"]=["decoration"]
        e["snap_grid_m"]=.5

    # Measure base albedo independently of emission, weighted by surface area.
    path=ROOT/e["path"].removeprefix("res://assets/arena/")
    doc,prims=decode(path)
    uv_colors={tuple(round(c,6) for c in palette_uv(k)):k for k in PKEYS}
    samples=[]
    for prim in prims:
        if doc["materials"][prim["material"]]["name"]!="Arena_CelPalette":continue
        for j in range(0,len(prim["i"]),3):
            ids=prim["i"][j:j+3]
            a,b,c=(prim["p"][i] for i in ids)
            area=length(cross(sub(b,a),sub(c,a)))/2
            key=uv_colors[tuple(round(c,6) for c in prim["uv"][ids[0]])]
            rgb=[int(PALETTE[key][0][k:k+2],16)/255 for k in (0,2,4)]
            linear=[v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in rgb]
            lum=dot(linear,(.2126,.7152,.0722))
            samples.append((lum,area))
    samples.sort()
    total=sum(a for _,a in samples)
    def percentile(q):
        acc=0
        for lum,area in samples:
            acc+=area
            if acc>=total*q:return lum
        return samples[-1][0]
    low,high=percentile(.1),percentile(.9)
    contrast=(high+.05)/(low+.05)
    e["readability"]={
        "base_albedo_contrast_p90_p10":round(contrast,3),
        "emission_required":False,
        "palette_base_colors_include_neon_accents":True
    }
    require(e["snap_grid_m"]>0 and bool(e["stage_maker_category"]),f"{name}: missing stage metadata")
    if "wallride_normal" in e:
        require(all(abs(length(n)-1)<1e-6 for n in e["wallride_normals"]),f"{name}: invalid wall normal")
    # Textured surfaces carry additional contrast beyond the structural palette.
    distinct={tuple(round(c,6) for c in uv)
              for prim in prims
              if doc["materials"][prim["material"]]["name"]=="Arena_CelPalette"
              for uv in prim["uv"]}
    require(len(distinct)>=3,f"{name}: insufficient base color variation")
    e["readability"]["palette_color_count"]=len(distinct)
    e["readability"]["textured_display"]=any(
        mat["name"]=="Arena_Display" for mat in doc["materials"])
    return e


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check",action="store_true",help="validate existing files without rewriting them")
    args=parser.parse_args()
    assets=build_all()
    source_status=verify_source(assets)
    entries=[]; errors=[]
    for filename,emissive in (("arena_palette.png",False),("arena_palette_emissive.png",True)):
        palette_path=ROOT/filename
        data=palette_png(emissive)
        if args.check:
            require(palette_path.is_file() and palette_path.read_bytes()==data,
                    f"{filename}: shared palette is missing or out of date")
        else:
            palette_path.write_bytes(data)
    for m in assets:
        path=ROOT/m.category/(m.name+".glb")
        try:
            if not args.check:
                path.parent.mkdir(parents=True,exist_ok=True)
                path.write_bytes(encode(m))
            entries.append(add_stage_metadata(validate(m,path)))
        except (ValueError,AssertionError,FileNotFoundError) as e:
            errors.append(str(e))
    if errors:
        for e in errors:print("ERROR:",e)
        raise SystemExit(1)

    expected={ROOT/m.category/(m.name+".glb") for m in assets}
    extra=set(ROOT.rglob("*.glb"))-expected
    require(not extra,f"unexpected GLB files: {sorted(map(str,extra))}")
    manifest={
        "schema_version":1,
        "atmospheres_supported":list(ATMOSPHERES),
        "stage_maker":{"reusable_across_stages":14,"coordinate_space":"asset-local",
                       "default_snap_grid_m":1.0,"preserve_existing_placements":True},
        "readability_note":"Saturated base albedo and contrasting structural colors remain visible with emission disabled.",
        "baseline":"4a8c29d",
        "coordinate_system":"right-handed, Y-up, meters; bottom-center pivots",
        "display_front":"+Z",
        "ramp_entry":"+Z",
        "ramp_launch":"-Z",
        "integration_note":"Visual replacements for procedural arena meshes. "
            "Lead Gameplay Engineer must attach these assets in night_market_arena.gd "
            "and retain the existing gameplay collision and trigger data.",
        "shared_textures":["res://assets/arena/arena_palette.png",
                           "res://assets/arena/arena_palette_emissive.png"],
        "asset_count":len(entries),
        "total_unique_triangles":sum(e["tri_count"] for e in entries),
        "assets":entries
    }
    path=ROOT/"arena_manifest.json"
    content=json.dumps(manifest,indent=2)+"\n"
    if args.check:
        require(path.is_file() and path.read_text()==content,"manifest is missing or out of date")
    else:
        path.write_text(content)
    for e in entries:
        print(f'{e["path"].removeprefix("res://assets/arena/"):48s} '
              f'{e["tri_count"]:4d} tris  {e["material_count"]} mat  '
              f'size={e["bounds"]["size"]}')
    print(f'PASS: {len(entries)} assets, {manifest["total_unique_triangles"]} unique triangles; {source_status}')


if __name__=="__main__":
    main()
