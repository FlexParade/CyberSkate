#!/usr/bin/env python3
"""preview.py - numpy software rasterizer for visual QA: smooth (Phong-interpolated
vertex normals) shading with key/fill/rim lights, 2x supersampling, PNG output.
Usage: preview.py out.png a.glb [b.glb ...]   (views: front, 3/4, side, back)"""
import json, struct, sys, zlib
import numpy as np

BG = np.array([0.063, 0.082, 0.122])


def _qm(qt):
    x, y, z, w = qt
    return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)],
                     [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])


def load(path, with_normals=False):
    b = open(path, 'rb').read()
    jl = struct.unpack_from('<I', b, 12)[0]
    doc = json.loads(b[20:20 + jl]); binc = b[20 + jl + 8:]

    def acc(i):
        a = doc['accessors'][i]; v = doc['bufferViews'][a['bufferView']]
        dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}[a['componentType']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        return np.frombuffer(binc, dt, a['count'] * n, v['byteOffset'] + a.get('byteOffset', 0)).reshape(a['count'], n)
    tris, nrms, cols = [], [], []

    def mat(n):
        M = np.eye(4)
        if 'translation' in n: M[:3, 3] = n['translation']
        if 'rotation' in n: M[:3, :3] = _qm(n['rotation'])
        if 'scale' in n: M[:3, :3] = M[:3, :3] * n['scale']
        return M

    def walk(i, P):
        n = doc['nodes'][i]; W = P @ mat(n)
        if 'mesh' in n:
            Wm = np.eye(4) if 'skin' in n else W
            for p in doc['meshes'][n['mesh']]['primitives']:
                pos = acc(p['attributes']['POSITION']).astype(float) @ Wm[:3, :3].T + Wm[:3, 3]
                nr = acc(p['attributes']['NORMAL']).astype(float) @ np.linalg.inv(Wm[:3, :3])
                idx = acc(p['indices']).reshape(-1, 3)
                m = doc['materials'][p['material']]
                c = np.array(m['pbrMetallicRoughness']['baseColorFactor'][:3])
                e = np.array(m.get('emissiveFactor', [0, 0, 0]))
                e = e * m.get('extensions', {}).get('KHR_materials_emissive_strength', {}).get('emissiveStrength', 1.0) * 0.45
                tris.append(pos[idx]); nrms.append(nr[idx]); cols.append(np.tile(np.r_[c, e], (len(idx), 1)))
        for ch in n.get('children', []): walk(ch, W)
    for r in doc['scenes'][0]['nodes']: walk(r, np.eye(4))
    if with_normals:
        return np.vstack(tris), np.vstack(cols), np.vstack(nrms)
    return np.vstack(tris), np.vstack(cols)


def view_matrix(view):
    if view == 'front': return np.diag([-1.0, 1, 1])    # camera in front (at -Z) looking toward +Z
    if view == 'back': return np.diag([1.0, 1, -1])
    if view == 'side': return np.array([[0, 0, -1.0], [0, 1, 0], [-1, 0, 0]])
    yaw = {'three': np.radians(35), 'three_r': np.radians(-35)}.get(view, np.radians(35))
    pitch = np.radians(10)
    Ry = np.array([[np.cos(yaw), 0, np.sin(yaw)], [0, 1, 0], [-np.sin(yaw), 0, np.cos(yaw)]])
    Rx = np.array([[1, 0, 0], [0, np.cos(pitch), -np.sin(pitch)], [0, np.sin(pitch), np.cos(pitch)]])
    return Rx @ np.diag([-1.0, 1, 1]) @ Ry


def render(T, C, view, W=360, H=480, N=None, box=None, ss=2):
    R = view_matrix(view)
    W2, H2 = W * ss, H * ss
    P = T @ R.T                      # camera space: x right, y up, +z away from camera
    if N is None:
        fn = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
        N = np.repeat(fn[:, None], 3, 1)
    Nc = N @ R.T
    Nc = Nc / (np.linalg.norm(Nc, axis=2, keepdims=True) + 1e-12)
    lo, hi = box if box else (P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0))
    sc = 0.9 * min(W2 / (hi[0] - lo[0] + 1e-9), H2 / (hi[1] - lo[1] + 1e-9))
    cx, cy = (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2
    X = (P[..., 0] - cx) * sc + W2 / 2; Y = H2 / 2 - (P[..., 1] - cy) * sc; Z = P[..., 2]
    key = np.array([-0.45, 0.65, -0.62]); key /= np.linalg.norm(key)
    fill = np.array([0.6, 0.2, -0.5]); fill /= np.linalg.norm(fill)
    img = np.empty((H2, W2, 3)); img[:] = BG
    zb = np.full((H2, W2), 1e9)
    for t in range(len(T)):
        xs, ys, zs = X[t], Y[t], Z[t]
        x0, x1 = int(max(xs.min(), 0)), int(min(xs.max() + 1, W2)); y0, y1 = int(max(ys.min(), 0)), int(min(ys.max() + 1, H2))
        if x0 >= x1 or y0 >= y1: continue
        d = (ys[1] - ys[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (ys[0] - ys[2])
        if abs(d) < 1e-12: continue
        gx, gy = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
        a = ((ys[1] - ys[2]) * (gx - xs[2]) + (xs[2] - xs[1]) * (gy - ys[2])) / d
        b = ((ys[2] - ys[0]) * (gx - xs[2]) + (xs[0] - xs[2]) * (gy - ys[2])) / d
        c = 1 - a - b; m = (a >= -1e-6) & (b >= -1e-6) & (c >= -1e-6)
        if not m.any(): continue
        z = a * zs[0] + b * zs[1] + c * zs[2]
        sub = zb[y0:y1, x0:x1]; upd = m & (z < sub)
        if not upd.any(): continue
        n = a[upd, None] * Nc[t, 0] + b[upd, None] * Nc[t, 1] + c[upd, None] * Nc[t, 2]
        n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
        n[n[:, 2] > 0] *= -1             # double-sided: face the camera
        dk = np.clip(n @ key, 0, 1); df = np.clip(n @ fill, 0, 1)
        rim = np.clip(1 + n[:, 2], 0, 1) ** 3
        h = key + np.array([0, 0, -1.0]); h /= np.linalg.norm(h)
        spec = np.clip(n @ h, 0, 1) ** 40
        base = C[t, :3]
        col = base[None] * (0.22 + 0.85 * dk + 0.25 * df)[:, None] + (0.35 * rim)[:, None] * np.array([0.55, 0.8, 1.0]) \
            + (0.18 * spec)[:, None] + C[t, 3:][None]
        sub[upd] = z[upd]
        img[y0:y1, x0:x1][upd] = col
    img = np.clip(img, 0, 1) ** (1 / 2.2)
    return img.reshape(H, ss, W, ss, 3).mean((1, 3))


def png(path, img):
    h, w, _ = img.shape
    raw = b''.join(b'\x00' + (np.clip(img[y], 0, 1) * 255).astype(np.uint8).tobytes() for y in range(h))
    ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) +
                           ch(b'IDAT', zlib.compress(raw, 6)) + ch(b'IEND', b''))


def sheet(out, files, views=('front', 'three', 'side', 'back'), W=300, H=420):
    rows = []
    for f in files:
        T, C, N = load(f, True)
        rows.append(np.concatenate([render(T, C, v, W, H, N) for v in views], 1))
    png(out, np.concatenate(rows, 0))


if __name__ == '__main__':
    sheet(sys.argv[1], sys.argv[2:])
