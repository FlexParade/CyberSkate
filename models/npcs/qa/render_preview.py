#!/usr/bin/env python3
"""QA preview: software-rasterizes NPC GLBs (rest pose + a skinned test pose) to a contact sheet PNG.
Usage: python3 models/npcs/qa/render_preview.py [lod1]"""
import json, struct, sys, math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
HERE = Path(__file__).resolve().parent; GLB = HERE.parent / "glb"

def load(p):
    b = p.read_bytes(); jl = struct.unpack_from("<I", b, 12)[0]
    g = json.loads(b[20:20 + jl]); binb = b[28 + jl:]
    def acc(i):
        a = g["accessors"][i]; v = g["bufferViews"][a["bufferView"]]
        dt = {5126: np.float32, 5123: np.uint16, 5121: np.uint8}[a["componentType"]]
        k = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[a["type"]]
        return np.frombuffer(binb, dt, a["count"] * k, v["byteOffset"]).reshape(a["count"], k)
    prims = g["meshes"][0]["primitives"]; at = prims[0]["attributes"]
    P, N, C, J, W = (acc(at[k]).astype(np.float64) for k in ("POSITION", "NORMAL", "COLOR_0", "JOINTS_0", "WEIGHTS_0"))
    I = np.concatenate([acc(p["indices"]).reshape(-1, 3) for p in prims]).astype(int)
    emis = np.concatenate([np.full(len(acc(p["indices"])) // 3, g["materials"][p["material"]].get("extensions") is not None) for p in prims])
    ibm = acc(g["skins"][0]["inverseBindMatrices"]).reshape(16, 4, 4).transpose(0, 2, 1).astype(np.float64)
    return g, P, N, C, J.astype(int), W, I, emis, ibm

def qmat(q):
    x, y, z, w = q
    return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w), 0], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w), 0], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y), 0], [0, 0, 0, 1]])
def eul(x, y, z):
    x, y, z = map(math.radians, (x, y, z))
    rx = np.array([[1,0,0,0],[0,math.cos(x),-math.sin(x),0],[0,math.sin(x),math.cos(x),0],[0,0,0,1]])
    ry = np.array([[math.cos(y),0,math.sin(y),0],[0,1,0,0],[-math.sin(y),0,math.cos(y),0],[0,0,0,1]])
    rz = np.array([[math.cos(z),-math.sin(z),0,0],[math.sin(z),math.cos(z),0,0],[0,0,1,0],[0,0,0,1]])
    return rx @ ry @ rz

POSE = {"armL": (0, 0, -45), "armR": (60, 0, 20), "forearmR": (80, 0, 0), "thighL": (50, 0, 0), "shinL": (-80, 0, 0), "chest": (-15, 20, 0), "head": (10, -20, 0)}

def skin(g, P, N, J, W, ibm, pose):
    joints = g["skins"][0]["joints"]; nodes = g["nodes"]
    parent = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []): parent[c] = i
    world = {}
    for ji, ni in enumerate(joints):
        n = nodes[ni]; T = np.eye(4); T[:3, 3] = n["translation"]
        L = T @ qmat(n["rotation"]) @ (eul(*pose[n["name"]]) if n["name"] in pose else np.eye(4))
        world[ni] = (world[parent[ni]] @ L) if ni in parent else L
    M = np.stack([world[ni] @ ibm[ji] for ji, ni in enumerate(joints)])
    S = np.einsum("vk,vkij->vij", W, M[J])
    Ph = np.c_[P, np.ones(len(P))]
    P2 = np.einsum("vij,vj->vi", S, Ph)[:, :3]
    N2 = np.einsum("vij,vj->vi", S[:, :3, :3], N); N2 /= np.linalg.norm(N2, axis=1, keepdims=True)
    return P2, N2

def raster(P, N, C, I, emis, yaw, size=300):
    a = math.radians(yaw); R = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])
    Q = P @ R.T; Nn = N @ R.T
    sc = size / 2.2; img = np.full((size, size, 3), (24, 28, 40), np.float64); zb = np.full((size, size), -1e9)
    xs = -Q[:, 0] * sc + size / 2; ys = size - (Q[:, 1] * sc + 0.05 * size); zs = -Q[:, 2]  # camera looks along +Z toward -Z? we view from -Z side (front)
    light = np.array([-0.4, 0.7, -0.6]); light /= np.linalg.norm(light)
    for t, (i0, i1, i2) in enumerate(I):
        x = xs[[i0, i1, i2]]; y = ys[[i0, i1, i2]]; z = zs[[i0, i1, i2]]
        area = (x[1]-x[0])*(y[2]-y[0]) - (x[2]-x[0])*(y[1]-y[0])
        if abs(area) < 1e-9: continue
        n = (Nn[i0] + Nn[i1] + Nn[i2]); n /= (np.linalg.norm(n) + 1e-12)
        col = (C[i0, :3] + C[i1, :3] + C[i2, :3]) / 3
        col = col ** (1 / 2.2)
        if emis[t]: shade = 1.15
        else:
            d = max(0.0, float(np.dot(n, light))); shade = 1.0 if d > 0.5 else (0.78 if d > 0.15 else 0.55)  # 3-band toon ramp
        rgb = np.clip(col * shade * 255, 0, 255)
        x0, x1 = int(max(0, x.min())), int(min(size - 1, x.max())); y0, y1 = int(max(0, y.min())), int(min(size - 1, y.max()))
        if x1 < x0 or y1 < y0: continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        w0 = ((x[1]-gx)*(y[2]-gy) - (x[2]-gx)*(y[1]-gy)) / area
        w1 = ((x[2]-gx)*(y[0]-gy) - (x[0]-gx)*(y[2]-gy)) / area
        w2 = 1 - w0 - w1
        m = (w0 >= 0) & (w1 >= 0) & (w2 >= 0)
        if not m.any(): continue
        zz = w0 * z[0] + w1 * z[1] + w2 * z[2]
        sub = zb[y0:y1+1, x0:x1+1]; upd = m & (zz > sub)
        sub[upd] = zz[upd]; img[y0:y1+1, x0:x1+1][upd] = rgb
    return Image.fromarray(img.astype(np.uint8))

def main():
    suffix = "_lod1" if "lod1" in sys.argv else ""
    files = sorted(f for f in GLB.glob("*.glb") if f.stem.endswith("_lod1") == bool(suffix))
    tiles = []
    for f in files:
        g, P, N, C, J, W, I, emis, ibm = load(f)
        P2, N2 = skin(g, P, N, J, W, ibm, POSE)
        Pr, Nr = skin(g, P, N, J, W, ibm, {})
        if np.abs(Pr - P).max() > 1e-4: print("WARN rest skinning drift", f.name, np.abs(Pr - P).max())
        row = [raster(P, N, C, I, emis, 0), raster(P, N, C, I, emis, -35), raster(P, N, C, I, emis, 180), raster(P2, N2, C, I, emis, -20)]
        tiles.append((f.stem, row))
    S = 300; cols = 4
    sheet = Image.new("RGB", (S * cols * 2, (S + 20) * math.ceil(len(tiles) / 2)), (12, 14, 20))
    d = ImageDraw.Draw(sheet)
    for k, (name, row) in enumerate(tiles):
        ox = (k % 2) * S * cols; oy = (k // 2) * (S + 20)
        for j, im in enumerate(row): sheet.paste(im, (ox + j * S, oy + 20))
        d.text((ox + 6, oy + 4), name + "  (front | 3/4 | back | skinned test pose)", fill=(220, 230, 255))
    out = HERE / f"preview_contact_sheet{suffix}.png"; sheet.save(out); print(out)

main()
