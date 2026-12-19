#!/usr/bin/env python3
"""preview.py - tiny numpy software rasterizer: renders front/side/back views of
any GLB to PNG for visual QA (no external deps). Usage: preview.py out.png a.glb [b.glb ...]"""
import json, struct, sys, zlib
import numpy as np


def load(path):
    b = open(path, 'rb').read()
    jl = struct.unpack_from('<I', b, 12)[0]
    doc = json.loads(b[20:20 + jl]); binc = b[20 + jl + 8:]
    def acc(i):
        a = doc['accessors'][i]; v = doc['bufferViews'][a['bufferView']]
        dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}[a['componentType']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        return np.frombuffer(binc, dt, a['count'] * n, v['byteOffset'] + a.get('byteOffset', 0)).reshape(a['count'], n)
    tris, cols = [], []
    def mat(n):
        M = np.eye(4)
        if 'translation' in n: M[:3, 3] = n['translation']
        if 'rotation' in n:
            x, y, z, w = n['rotation']
            M[:3, :3] = [[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]]
        if 'scale' in n: M[:3, :3] *= n['scale']
        return M
    def walk(i, P):
        n = doc['nodes'][i]; W = P @ mat(n)
        if 'mesh' in n:
            Wm = np.eye(4) if 'skin' in n else W
            for p in doc['meshes'][n['mesh']]['primitives']:
                pos = acc(p['attributes']['POSITION']).astype(float) @ Wm[:3, :3].T + Wm[:3, 3]
                idx = acc(p['indices']).reshape(-1, 3)
                m = doc['materials'][p['material']]
                c = np.array(m['pbrMetallicRoughness']['baseColorFactor'][:3])
                e = np.array(m.get('emissiveFactor', [0, 0, 0]))
                tris.append(pos[idx]); cols.append(np.tile(np.r_[c, e], (len(idx), 1)))
        for ch in n.get('children', []): walk(ch, W)
    for r in doc['scenes'][0]['nodes']: walk(r, np.eye(4))
    return np.vstack(tris), np.vstack(cols)


def render(T, C, view, W=360, H=480, box=None):
    R = {'front': np.eye(3), 'side': np.array([[0, 0, -1], [0, 1, 0], [1, 0, 0.]]),
         'back': np.diag([-1, 1, -1.]), 'top': np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0.]]),
         'three': None}[view]
    if R is None:
        a, b = np.radians(35), np.radians(-20)
        Ry = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
        Rx = np.array([[1, 0, 0], [0, np.cos(b), -np.sin(b)], [0, np.sin(b), np.cos(b)]])
        R = Rx @ Ry
    P = T @ R.T  # camera looks toward +Z (front view sees -Z face)
    P[..., 2] *= -1
    lo, hi = box if box else (P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0))
    sc = 0.92 * min(W / (hi[0] - lo[0] + 1e-9), H / (hi[1] - lo[1] + 1e-9))
    cx, cy = (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2
    X = (P[..., 0] - cx) * sc + W / 2; Y = H / 2 - (P[..., 1] - cy) * sc; Z = P[..., 2]
    n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    L = np.array([-0.4, 0.6, -0.7]); L /= np.linalg.norm(L)
    shade = 0.35 + 0.65 * np.clip(np.abs(n @ L), 0, 1)
    col = np.clip(C[:, :3] * shade[:, None] + C[:, 3:], 0, 1) ** (1 / 2.2)
    img = np.full((H, W, 3), 0.12); zb = np.full((H, W), -1e9)
    for t in range(len(T)):
        xs, ys, zs = X[t], Y[t], Z[t]
        x0, x1 = int(max(xs.min(), 0)), int(min(xs.max() + 1, W)); y0, y1 = int(max(ys.min(), 0)), int(min(ys.max() + 1, H))
        if x0 >= x1 or y0 >= y1: continue
        gx, gy = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
        d = (ys[1] - ys[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (ys[0] - ys[2])
        if abs(d) < 1e-12: continue
        a = ((ys[1] - ys[2]) * (gx - xs[2]) + (xs[2] - xs[1]) * (gy - ys[2])) / d
        b = ((ys[2] - ys[0]) * (gx - xs[2]) + (xs[0] - xs[2]) * (gy - ys[2])) / d
        c = 1 - a - b; m = (a >= 0) & (b >= 0) & (c >= 0)
        z = a * zs[0] + b * zs[1] + c * zs[2]
        sub = zb[y0:y1, x0:x1]; upd = m & (z > sub)
        sub[upd] = z[upd]; img[y0:y1, x0:x1][upd] = col[t]
    return img


def png(path, img):
    h, w, _ = img.shape
    raw = b''.join(b'\x00' + (np.clip(img[y], 0, 1) * 255).astype(np.uint8).tobytes() for y in range(h))
    ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + ch(b'IDAT', zlib.compress(raw, 6)) + ch(b'IEND', b''))


if __name__ == '__main__':
    out, files = sys.argv[1], sys.argv[2:]
    views = ['front', 'three', 'side', 'back']
    rows = []
    for f in files:
        T, C = load(f)
        rows.append(np.concatenate([render(T, C, v, 240, 320) for v in views], 1))
    png(out, np.concatenate(rows, 0))
