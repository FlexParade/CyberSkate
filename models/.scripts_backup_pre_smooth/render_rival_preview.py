"""Quick CPU preview of rival crew GLBs (bind pose, flat-shaded painter's algorithm)."""
import json, struct, sys, os, numpy as np
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection
OUT = "/workspace/CyberSkate/models/npcs"

def load(path):
    raw = open(path, 'rb').read()
    jl = struct.unpack('<I', raw[12:16])[0]
    doc = json.loads(raw[20:20 + jl]); o = 20 + jl; bl = struct.unpack('<I', raw[o:o + 4])[0]
    b = raw[o + 8:o + 8 + bl]
    tris = []
    for m in doc['meshes']:
        for p in m['primitives']:
            def rd(i, nc, dt):
                a = doc['accessors'][i]; v = doc['bufferViews'][a['bufferView']]
                return np.frombuffer(b, dt, a['count'] * nc, v['byteOffset'])
            pos = rd(p['attributes']['POSITION'], 3, np.float32).reshape(-1, 3)
            ia = doc['accessors'][p['indices']]
            idx = rd(p['indices'], 1, np.uint16 if ia['componentType'] == 5123 else np.uint32).reshape(-1, 3)
            mat = doc['materials'][p['material']]
            col = np.array(mat['pbrMetallicRoughness']['baseColorFactor'][:3]) ** (1 / 2.2)
            em = np.array(mat.get('emissiveFactor', [0, 0, 0])) ** (1 / 2.2)
            tris.append((pos[idx], col, em, mat.get('alphaMode') == 'BLEND'))
    return tris

def draw(ax, tris, yaw):
    c, s = np.cos(yaw), np.sin(yaw)
    R = np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])
    polys, cols, depth = [], [], []
    for P, col, em, bl in tris:
        Q = P @ R.T
        n = np.cross(Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0]); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        facing = n[:, 2]
        keep = facing > -0.0 if not bl else np.ones(len(Q), bool)
        L = np.clip(0.45 + 0.55 * (n @ np.array([-0.3, 0.5, 0.8])), 0.25, 1)
        for i in np.where(keep)[0]:
            polys.append(Q[i][:, :2]); depth.append(-Q[i][:, 2].mean())
            cc = np.clip(col * L[i] + em * 0.6, 0, 1)
            cols.append(cc)
    order = np.argsort(depth)[::-1]
    ax.add_collection(PolyCollection([polys[i] for i in order], facecolors=[cols[i] for i in order], edgecolors='none', linewidths=0))
    ax.set_xlim(-1.1, 1.1); ax.set_ylim(-0.15, 2.0); ax.set_aspect('equal'); ax.axis('off'); ax.set_facecolor('#10151F')

names = ['neon_phantoms', 'iron_tide', 'volt_vandals', 'sky_reapers']
fig, axs = plt.subplots(2, 8, figsize=(32, 10), facecolor='#10151F')
for i, f in enumerate(names):
    for j, r in enumerate(('leader', 'member')):
        t = load(f"{OUT}/npc_rival_{f}_{r}.glb")
        for k, yaw in enumerate((0.0, np.pi)):
            ax = axs[k][i * 2 + j]; draw(ax, t, yaw)
            if k == 0: ax.set_title(f"{f} {r}", color='white', fontsize=14)
plt.tight_layout(); plt.savefig(f"{OUT}/previews/rival_crews_sheet.png", dpi=110, facecolor='#10151F')
