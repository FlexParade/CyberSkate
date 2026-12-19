"""build_rival_crews.py - Pod 3 (3D Character & Gear Modeler): 4 rival factions x (leader + member) = 8 skinned .glb.
IMPORTS (never edits) glb_builder / mesh_prims / rig_spec / body_parts / hair_parts / outfit_parts / roster.
Spec: VISION_AND_SPECS.md v1.5 sec 2E (+ boss-tier v2 sheets for Iron Tide / Volt Vandals / Sky Reapers).
Rig: canonical skeleton from rigging-motion/skeleton-spec.json (16 core bones + 8 extras, -Z fwd, Y-up, metres).
Wheels/frames hang below the sole (y<0) exactly like gear_inline_skates (soleLift 0.111 applied by the rig at runtime).
Run: python3 build_rival_crews.py
"""
import os, sys, json, struct, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glb_builder import *            # GLB, Mesh prims (V, T, S, tube, sphere, loft, torus, cone, wheel_x, ...)
import rig_spec
import body_parts as bp
import hair_parts as hp
import outfit_parts as op
from roster import M, G, CLOTH

ROOT = "/workspace/CyberSkate"
OUT = os.path.join(ROOT, "models/npcs")
MANIFEST = os.path.join(ROOT, "models/model_manifest.json")
CORE16 = ['root', 'hips', 'chest', 'head', 'armL', 'forearmL', 'handL', 'armR', 'forearmR', 'handR',
          'thighL', 'shinL', 'shoeL', 'thighR', 'shinR', 'shoeR']
BUDGET = {'leader': 6000, 'member': 4000}
MEMBER_MAT_MAX = 4
COMMON = {'eye_white': M('#F7F7F2', rough=0.3), 'iris': M('#3A2A20', rough=0.3), 'ink': M('#07090F', rough=0.9)}


def A(h, strength=2.0, alpha=0.5):
    """translucent emissive holo material"""
    return (h, dict(metal=0.0, rough=0.3, emissive=h, strength=strength, double=True, alpha=alpha))


# ------------------------------------------------------------------ low-level helpers
def box(size, center=(0, 0, 0), rot=None):
    h = np.asarray(size, float) / 2
    P, I, N = [], [], []
    for ax in range(3):
        for sg in (-1, 1):
            u, v = [k for k in range(3) if k != ax]
            n = np.zeros(3); n[ax] = sg
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                p = np.zeros(3); p[ax] = sg * h[ax]; p[u] = a * h[u]; p[v] = b * h[v]
                P.append(p); N.append(n)
            i = len(P) - 4
            I += [[i, i + 1, i + 2], [i, i + 2, i + 3]]
    m = Mesh(P, I, np.zeros((24, 2)), N)
    m.align_winding()
    R = np.eye(4) if rot is None else rot
    return m.xf(T(*center) @ R)


def ring_on(c, a, b, t, r, th, key, cands, seg=10, sides=4):
    """torus ring around segment a->b at param t"""
    p = a + (b - a) * t
    c.add(torus(r, th, seg, sides).xf(T(*p) @ align_y(b - a)), key, cands)


def limb(c, P, rad, bands, cands, seg):
    bp._limb(c, P, rad, bands, cands, seg)


def arms(c, bands, seg=8, grow=1.0, bulk=1.0, side_bulk=None, shoulder=True):
    s = c.s
    if shoulder:
        bp.shoulders(c, (bands['R'] if isinstance(bands, dict) else bands)[0][2], bulk)
    for side in 'LR':
        b = (side_bulk or {}).get(side, bulk)
        rad = lambda t, b=b: s * b * grow * (0.052 - 0.02 * t if t < 0.5 else 0.042 - 0.018 * (t - 0.5) / 0.5)
        P = [c.J('arm' + side), c.J('forearm' + side), c.J('hand' + side)]
        bk = bands if not isinstance(bands, dict) else bands[side]
        limb(c, P, rad, bk, ['chest', 'arm' + side, 'forearm' + side, 'hand' + side], seg)
        bp.hand(c, side)


def legs(c, bands, seg=8, bulk=1.0, cuff=0.0, boot=None):
    s = c.s

    def rad(t):
        r = 0.088 - 0.03 * t / 0.5 if t < 0.5 else 0.057 - 0.017 * (t - 0.5) / 0.5
        b = bulk if t < 0.9 else bulk * (1 - cuff) + cuff
        return r * s * b
    for side in 'LR':
        P = [c.J('thigh' + side) + V(0, 0.06 * s, 0), c.J('shin' + side), c.J('shoe' + side) + V(0, 0.02 * s, 0)]
        limb(c, P, rad, bands, ['hips', 'thigh' + side, 'shin' + side, 'shoe' + side], seg)


def pockets_knees(c, pocket_key, knee_key=None, bulk=1.0):
    s = c.s
    for side in 'LR':
        sg = -1 if side == 'L' else 1
        a, b = c.J('thigh' + side) + V(0, 0.06 * s, 0), c.J('shin' + side)
        p = a + (b - a) * 0.55 + V(sg * 0.088 * s * bulk, 0, 0)
        c.add(box(V(0.04, 0.11, 0.1) * s, p), pocket_key, ['thigh' + side])
        if knee_key:
            k = c.J('shin' + side) + V(0, -0.01, -0.062 * bulk) * s
            c.add(box(V(0.115, 0.13, 0.05) * s, k), knee_key, ['shin' + side, 'thigh' + side])


def skate(c, side, boot, frame, wheel, wheels=True, seg=10, accent=None, tall=False, cuff=None, wing=None):
    s = c.s
    x, cz = c.J('shoe' + side)[0], -0.058 * s
    a = c.J('shoe' + side)
    cands = ['shin' + side, 'shoe' + side, 'toe' + side]
    rows = [(0.0, 0.046, 0.135), (0.03, 0.05, 0.135), (0.07, 0.047, 0.115), (0.10, 0.04, 0.08)]
    secs = []
    for y, hw, hd in rows:
        e = superellipse(hw * s, hd * s, 2.5, 10, y=y * s, cz=cz)
        e[:, 0] += x
        secs.append(e)
    c.add(loft(secs), boot, cands)
    top = 0.34 if tall else 0.2
    c.add(tube([a + V(0, 0.09, 0.02) * s, a + V(0, top, 0.02) * s], [0.054 * s, 0.058 * s], 8), cuff or boot,
          cands + ['thigh' + side])
    if wheels:
        c.add(box(V(0.026, 0.04, 0.26) * s, V(x, -0.02 * s, cz)), frame, cands)
        for zo in (-0.135, -0.045, 0.045, 0.135):
            c.add(wheel_x(0.036 * s, 0.022 * s, seg, 0.5).xf(T(x, -0.075 * s, cz + zo * s)), wheel, cands)
        if accent:
            c.add(box(V(0.05, 0.012, 0.2) * s, V(x, 0.0, cz)), accent, cands)
        if wing:   # winged skate fin
            sg = -1 if side == 'L' else 1
            c.add(cone(V(x + sg * 0.05 * s, 0.07 * s, cz + 0.03 * s), V(x + sg * 0.12 * s, 0.12 * s, cz + 0.13 * s),
                       0.02 * s, 5), wing, cands)
            c.add(cone(V(x + sg * 0.05 * s, 0.05 * s, cz + 0.05 * s), V(x + sg * 0.1 * s, 0.07 * s, cz + 0.17 * s),
                       0.016 * s, 5), wing, cands)
    else:
        c.add(box(V(0.1, 0.03, 0.27) * s, V(x, 0.012 * s, cz)), frame, cands)


def head(c, skin='skin', skull=True, face=True, iris='iris', neck=None, glow_eye=None, seg=12):
    s, k, hc, hr = c.s, c.k, c.hc, c.hr
    hj = c.J('head')
    c.add(tube([hj - V(0, 0.03 * s, 0), hj + V(0, 0.1 * k, 0.005)], [0.048 * s, 0.043 * k], 8), neck or skin,
          ['chest', 'head'])
    if not skull:
        return
    c.add(sphere(1.0, seg, 8, center=hc, scale=hr), skin, ['head'])
    c.add(sphere(1.0, 8, 5, center=hc + V(0, -0.055, -0.022) * k, scale=V(0.072, 0.07, 0.078) * k), skin, ['head'])
    if face:
        c.add(cone(hc + V(0, -0.02, -0.095) * k, hc + V(0, -0.035, -0.118) * k, 0.012 * k, 6), skin, ['head'])
        for sg in (-1, 1):
            e = hc + V(sg * 0.037, 0.004, -0.088) * k
            ik = glow_eye if (glow_eye and sg == -1) else iris
            c.add(sphere(1.0, 8, 5, center=e, scale=V(0.021, 0.026, 0.012) * k), 'eye_white' if ik == iris else ik, ['head'])
            c.add(sphere(1.0, 8, 5, center=e + V(0, -0.002, -0.009) * k, scale=V(0.011, 0.016, 0.006) * k), ik, ['head'])
            c.add(box(V(0.034, 0.006, 0.01) * k, e + V(0, 0.034, -0.004) * k), 'hair', ['head'])
        c.add(box(V(0.03, 0.004, 0.006) * k, hc + V(0, -0.072, -0.093) * k), 'ink', ['head'])


def helmet(c, shell, grow=1.12, seg=14, jaw=True):
    k, hc, hr = c.k, c.hc, c.hr
    c.add(sphere(1.0, seg, 8, center=hc, scale=hr * grow), shell, ['head'])
    if jaw:
        c.add(sphere(1.0, 10, 6, center=hc + V(0, -0.06, -0.02) * k, scale=V(0.085, 0.08, 0.09) * k * grow), shell, ['head'])


def visor(c, key, y0, y1, half=1.0, grow=1.12, extra=1.018, n=3, nth=14):
    """curved front band on the helmet ellipsoid; y0<y1 in metres relative to head centre"""
    hc, hr = c.hc, c.hr * grow
    rows = []
    for y in np.linspace(y1, y0, n) * c.k:
        f = np.sqrt(max(1 - (y / hr[1]) ** 2, 0.04))
        rows.append((hc[1] + y, hr[0] * f * extra, hr[2] * f * extra))
    c.add(op.ring_shell(rows, np.pi - half, np.pi + half, nth, 1, center=(hc[0], 0, hc[2])), key, ['head'])


def horn(c, sg, key, base, tip_out, up, r=0.02, seg=6):
    k = c.k
    b = c.hc + base * k
    pts = [b, b + V(sg * tip_out * 0.6, up * 0.5, -0.02) * k, b + V(sg * tip_out, up, -0.06) * k]
    c.add(tube(pts, [r * k, r * 0.65 * k, 0.0], seg), key, ['head'])


def jacket(c, key, y0=-0.05, y1=0.545, out=0.014, bulk=1.0, N=14, mid=(0.08, 0.3, 0.46)):
    ys = [y0] + [y for y in mid if y0 < y < y1] + [y1]
    secs = []
    for y in ys:
        hw, hd = c.torso_dims(min(y, 0.58), bulk)
        secs.append(superellipse(hw + out * c.s, hd + out * c.s, 2.5, N, y=c.hy(y)))
    c.add(loft(secs), key, ['hips', 'chest'])


def zip_trim(c, key, y0, y1, w=0.014, out=0.03):
    p0, _ = c.torso_point(y0, 0.0, out=out * c.s)
    p1, _ = c.torso_point(y1, 0.0, out=out * c.s)
    c.add(box(V(w * c.s, abs(p1[1] - p0[1]), 0.01 * c.s), (p0 + p1) / 2), key, ['chest', 'hips'])


def tesla_rings(c, key, key2):
    s = c.s
    for side in 'LR':
        f, h = c.J('forearm' + side), c.J('hand' + side)
        a = c.J('arm' + side)
        c.add(torus(0.115 * s, 0.011 * s, 14, 4).xf(T(*(f + (h - f) * 0.3)) @ align_y(h - f) @ Rx(0.25)), key,
              ['forearm' + side, 'hand' + side])
        c.add(torus(0.14 * s, 0.009 * s, 14, 4).xf(T(*(f + (h - f) * 0.62)) @ align_y(h - f) @ Rz(-0.3)), key2,
              ['forearm' + side, 'hand' + side])
        c.add(torus(0.15 * s, 0.01 * s, 14, 4).xf(T(*(a + V(0, 0.02, 0) * s)) @ align_y(f - a) @ Rx(-0.2)), key2,
              ['arm' + side, 'chest'])


def wings(c, spar, blades, n=5, span=1.0, folded=False, r=0.03):
    s = c.s
    ch = c.J('chest')
    for sg in (-1, 1):
        B = ch + V(sg * 0.07, 0.2, 0.13) * s
        if not folded:
            S1 = B + V(sg * 0.32, 0.27, 0.12) * s * span
            S2 = S1 + V(sg * 0.3, 0.1, 0.05) * s * span
            c.add(tube([B, S1, S2], [0.022 * s, 0.018 * s, 0.01 * s], 6), spar, ['chest'])
            for i in range(n):
                f = i / max(n - 1, 1)
                base = B + (S1 - B) * min(1, f * 1.6) + (S2 - S1) * max(0, f * 1.6 - 1) * 1.0
                ang = 0.1 + 1.0 * f
                d = V(sg * np.cos(ang), -np.sin(ang) * 0.9 + 0.15, 0.22)
                d = d / np.linalg.norm(d)
                L = (0.62 - 0.22 * f) * s * span
                pts = [base, base + d * L * 0.5 + V(0, 0.02, 0.01) * s, base + d * L]
                c.add(tube(pts, [r * s, r * 0.85 * s, 0.0], 4, flat=0.12), blades[i % len(blades)], ['chest'])
        else:
            c.add(tube([B, B + V(sg * 0.1, 0.12, 0.08) * s], [0.02 * s, 0.014 * s], 6), spar, ['chest'])
            for i in range(n):
                f = i / max(n - 1, 1)
                st = B + V(sg * (0.03 + 0.03 * f), 0.08 - 0.03 * f, 0.02) * s
                d = V(sg * (0.28 + 0.18 * f), -0.55 + 0.1 * f, 0.7)
                d = d / np.linalg.norm(d)
                L = (0.5 - 0.08 * f) * s
                c.add(tube([st, st + d * L * 0.5, st + d * L], [r * s, r * 0.8 * s, 0.0], 4, flat=0.12),
                      blades[i % len(blades)], ['chest'])


def longcoat(c, key, lining=None, gap=0.5, length=1.0, nth=18, sub=2, trim=None):
    ky = op._knee_y(c) * length
    spec = [(0.47, 0.035, 0.03), (0.30, 0.04, 0.035), (0.10, 0.05, 0.04), (-0.05, 0.06, 0.05),
            (ky * 0.5, 0.10, 0.09), (ky - 0.04, 0.15, 0.13)]
    rows = op._rows(c, spec, c.cfg.get('torso_bulk', 1.0))
    cands = ['chest', 'hips']
    th0, th1 = -np.pi + gap, np.pi - gap
    c.add(op.ring_shell(rows, th0, th1, nth, sub), key, cands)
    if lining:
        c.add(op.ring_shell([(y, rx * 0.975, rz * 0.97) for y, rx, rz in rows], th0, th1, nth, sub), lining, cands)
    if trim:   # trim bands along both front edges
        for th in (th0, th1):
            pts = [V(rx * 1.01 * np.sin(th), y, rz * 1.01 * np.cos(th)) for y, rx, rz in rows]
            c.add(tube(pts, 0.014 * c.s, 5, flat=0.5), trim, cands)


def cape2(c, key, nth=14, sub=2, scarf=None):
    ky = op._knee_y(c)
    rows = op._rows(c, [(0.47, 0.03, 0.04), (0.3, 0.06, 0.07), (0.0, 0.1, 0.1), (ky, 0.14, 0.16)])
    drop = lambda th: -0.07 * c.s * np.abs(np.sin(th * 9.0))
    c.add(op.ring_shell(rows, -1.25, 1.25, nth, sub, drop=drop), key,
          ['chest', 'hips'] + c.chain_names('capeL', 'capeC', 'capeR'))
    if scarf:
        y = c.hy(0.53)
        c.add(torus(1.0, 0.35, 14, 6).xf(T(0, y, 0.005 * c.s) @ S(0.11 * c.s, 0.11 * c.s, 0.1 * c.s)), scarf, ['chest', 'head'])
        if c.has('scarfTail'):
            P = c.chain_pts('scarfTail')
            c.add(tube(P, np.linspace(0.035, 0.012, len(P)) * c.s, 6, flat=0.35), scarf, ['chest'] + c.chain_names('scarfTail'))


# ------------------------------------------------------------------ assembly
def assemble(name, c, sk, chain_list, mats, extras, path):
    glb = GLB(name, extras)
    sock = rig_spec.sockets(sk)
    idx, jn, ibms, Gm = rig_spec.add_skeleton(glb, sk, chain_list, sock)
    segs = rig_spec.segments(Gm, jn, chain_list)
    jindex = {n: i for i, n in enumerate(jn)}
    matidx, parts = {}, []
    for mesh, key, cands in c.parts:
        if key not in matidx:
            hexv, kw = mats[key]
            kw = dict(kw)
            alpha = kw.pop('alpha', None)
            mi = glb.material(key, hexv, metal=kw.get('metal', 0.05), rough=kw.get('rough', 0.72),
                              emissive=kw.get('emissive'), strength=kw.get('strength', 1.0),
                              double=kw.get('double', False))
            if alpha is not None:
                glb.materials[mi]['pbrMetallicRoughness']['baseColorFactor'][3] = alpha
                glb.materials[mi]['alphaMode'] = 'BLEND'
            matidx[key] = mi
        J, W = rig_spec.weights_for(mesh.pos, cands, segs, jindex)
        mesh.joints, mesh.weights = J, W
        parts.append((mesh, matidx[key]))
    mi = glb.add_mesh(name, parts, skinned=True)
    si = glb.add_skin(name, [idx[n] for n in jn], ibms, idx['root'])
    glb.node(name + "_mesh", mesh=mi, skin=si)
    size = glb.write(path)
    return glb.tri_count(), len(glb.materials), size


def new_ctx(props, chains, cfg, q):
    sk = rig_spec.skeleton(props)
    cl = rig_spec.chains(sk, chains)
    return sk, cl, bp.Ctx(sk, cl, cfg, q)


# ------------------------------------------------------------------ NEON PHANTOMS
def neon_leader():
    mats = dict(COMMON, skin=M('#E2B7A0'), hair=M('#0F1016'), magenta=G('#FF3D8A', 3.0), hoodie=M('#0B0D12', rough=0.5),
                pants=M('#171A22'), holo=A('#FF3D8A', 1.6, 0.42), boot=M('#0B0D12', metal=0.3, rough=0.3),
                frame=M('#20232C', metal=0.7, rough=0.35), white=M('#F4F4F4'), mask=G('#FF3D8A', 2.2, base='#C2145E'),
                slit=M('#07090F'))
    cfg = dict(torso_bands=[(-0.10, 0.05, 'pants'), (0.05, 0.585, 'hoodie')], glove='hoodie', fingers='hoodie')
    sk, cl, c = new_ctx(None, ['hair_ponytail_high', 'cape_tattered'], cfg, 0.75)
    bp.torso(c)
    arms(c, [(0, 0.5, 'hoodie'), (0.5, 1.0, 'hoodie')], seg=9, grow=1.1)
    legs(c, [(0.0, 1.0, 'pants')], seg=9, bulk=1.2, cuff=0.3)
    op.leg_straps(c, 'magenta', ts=(0.3, 0.7), pockets='pants')
    op.hood_back(c, 'hoodie')
    op.belt(c, 'magenta')
    for side in 'LR':
        skate(c, side, 'boot', 'frame', 'magenta', seg=9, accent='magenta')
    head(c, 'skin', iris='iris')
    # glowing horned Oni mask
    visor(c, 'mask', -0.085, 0.075, half=1.05, grow=1.06, extra=1.02, n=4, nth=16)
    for sg in (-1, 1):
        horn(c, sg, 'mask', V(sg * 0.05, 0.1, -0.05), 0.07, 0.17, 0.022)
        e = c.hc + V(sg * 0.04, 0.012, -0.1) * c.k
        c.add(box(V(0.045, 0.012, 0.02) * c.k, e, Rz(sg * 0.35)), 'slit', ['head'])
        c.add(cone(c.hc + V(sg * 0.03, -0.075, -0.105) * c.k, c.hc + V(sg * 0.034, -0.12, -0.108) * c.k, 0.008 * c.k, 5),
              'white', ['head'])
    c.add(box(V(0.07, 0.01, 0.016) * c.k, c.hc + V(0, -0.075, -0.105) * c.k), 'slit', ['head'])
    hp.spikes(c, 'hair', n=7, length=0.12, tip_key='magenta', back_bias=0.7, up=0.6)
    hp.chain_tube(c, 'hairTail', 'hair', 0.05, 0.014, tip_key='magenta', flat=0.8)
    longcoat(c, 'holo', gap=0.55, length=0.95)
    cape2(c, 'holo')
    return 'neon_phantoms', 'leader', mats, sk, cl, c, dict(palette=['#07090F', '#3DF0FF', '#FF3D8A', '#FFFFFF'])


def neon_member():
    mats = dict(black=M('#0B0D12', metal=0.45, rough=0.22), pants=M('#171A22', rough=0.8), cyan=G('#3DF0FF', 3.0))
    cfg = dict(torso_bands=[(-0.10, 0.05, 'pants'), (0.05, 0.585, 'black')], glove='black', fingers='black')
    sk, cl, c = new_ctx(None, [], cfg, 0.6)
    bp.torso(c)
    jacket(c, 'black', y0=-0.02)
    zip_trim(c, 'cyan', 0.0, 0.5)
    arms(c, [(0, 0.5, 'black'), (0.5, 0.88, 'black'), (0.88, 1.0, 'cyan')], grow=1.12)
    legs(c, [(0.0, 1.0, 'pants')], bulk=1.2, cuff=0.3)
    pockets_knees(c, 'pants', bulk=1.2)
    for side in 'LR':
        skate(c, side, 'black', 'pants', 'cyan', seg=8, accent='cyan')
    head(c, skull=False, neck='black')
    helmet(c, 'black')
    visor(c, 'cyan', -0.03, 0.06, half=1.0)
    return 'neon_phantoms', 'member', mats, sk, cl, c, dict(palette=['#07090F', '#3DF0FF'])


# ------------------------------------------------------------------ IRON TIDE (v2)
def iron_leader():
    mats = dict(COMMON, skin=M('#A9744F'), hair=M('#14141A'), crimson=M('#9E1B22', double=True),
                coat=CLOTH('#9E1B22'), lining=CLOTH('#3A0E12'), yellow=M('#F2C300'), navy=M('#16233F'),
                chrome=M('#CBD5DE', metal=0.95, rough=0.14), teal=G('#2FE0C8', 3.0), boot=M('#15161B', rough=0.55),
                chain=M('#8C949E', metal=0.9, rough=0.3), tealiris=G('#2FE0C8', 3.5))
    props = dict(heightM=1.90, shoulderWidth=1.2, hipWidth=1.12, armLength=1.04)
    cfg = dict(torso_bands=[(-0.10, 0.05, 'navy'), (0.05, 0.585, 'skin')], torso_bulk=1.18, glove='skin',
               fingers='skin', leg_bulk=1.25)
    sk, cl, c = new_ctx(props, [], cfg, 0.75)
    s = c.s
    bp.torso(c)
    bands = {'R': [(0, 0.5, 'skin'), (0.5, 1.0, 'skin')], 'L': [(0, 0.5, 'chrome'), (0.5, 1.0, 'chrome')]}
    arms(c, bands, seg=12, bulk=1.12, side_bulk={'L': 1.85, 'R': 1.15})
    # chrome left arm extras: pauldron, teal conduits, huge fist
    a, f, h = c.J('armL'), c.J('forearmL'), c.J('handL')
    c.add(sphere(1.0, 12, 8, center=a + V(-0.02, 0.03, 0) * s, scale=V(0.13, 0.1, 0.12) * s), 'chrome', ['chest', 'armL'])
    for off in (V(0, 0, -0.085), V(0, 0, 0.085), V(0.0, 0.085, 0.0)):
        c.add(tube([a + off * s * 1.1, f + off * s * 1.1, h + off * s * 0.95], 0.012 * s, 6), 'teal',
              ['armL', 'forearmL', 'handL'])
    c.add(box(V(0.05, 0.12, 0.2) * s, f + (h - f) * 0.4 + V(0, 0.03, 0) * s), 'chrome', ['forearmL'])
    c.add(sphere(1.0, 10, 7, center=h + (h - f) * 0.15, scale=V(0.075, 0.09, 0.075) * s), 'chrome',
          ['handL', 'forearmL', 'fingersL'])
    legs(c, [(0.0, 1.0, 'navy')], seg=12, bulk=1.25, cuff=0.45)
    pockets_knees(c, 'navy', 'chrome', bulk=1.25)
    op.belt(c, 'yellow')
    for side in 'LR':
        sg = -1 if side == 'L' else 1
        t0 = c.J('thigh' + side) + V(sg * 0.1, 0.02, 0) * s
        c.add(tube([t0, t0 + V(sg * 0.05, -0.12, -0.03) * s, t0 + V(sg * 0.02, -0.26, 0.0) * s], 0.009 * s, 5),
              'chain', ['hips', 'thigh' + side])
        for ty in (0.18, 0.45):
            c.add(torus(0.11 * s, 0.012 * s, 12, 4).xf(T(*(c.J('thigh' + side) + V(0, 0.06 - ty * 0.5, 0) * s))),
                  'chain', ['thigh' + side])
        skate(c, side, 'boot', 'chain', 'boot', wheels=False, tall=True)
        sh = c.J('shin' + side) + V(0, -0.04, -0.06) * s
    head(c, 'skin', glow_eye='tealiris')
    # braided top-knot dreads
    hc, k = c.hc, c.k
    knot = hc + V(0, 0.115, 0.045) * k
    c.add(sphere(1.0, 10, 7, center=knot, scale=V(0.07, 0.06, 0.07) * k), 'hair', ['head'])
    c.q = 0.5
    hp.cap(c, 'hair', front=0.15, back=-0.2, scale=1.04, side=0.1)
    c.q = 0.75
    for i in range(7):
        ang = i / 7 * 2 * np.pi
        d = V(np.sin(ang) * 0.1, 0, np.cos(ang) * 0.1)
        pts = [knot + V(0, 0.02, 0) * k, knot + d * k + V(0, 0.08, 0) * k, knot + d * 1.6 * k + V(0, -0.02, 0.04) * k,
               knot + d * 1.8 * k + V(0, -0.14, 0.06) * k]
        c.add(tube(pts, [0.022 * k, 0.02 * k, 0.017 * k, 0.012 * k], 6), 'hair', ['head'])
        c.add(cone(pts[-1], pts[-1] + V(0, -0.05, 0.01) * k, 0.012 * k, 5), 'crimson', ['head'])
    # open tattered long coat (sleeveless) over bare torso
    longcoat(c, 'coat', lining='lining', gap=0.65, trim='yellow', length=1.0)
    for sg in (-1, 1):   # hazard bands on coat edge (front)
        p, _ = c.torso_point(0.2, np.pi - 0.95 * sg * 0.0, out=0.0)
    return 'iron_tide', 'leader', mats, sk, cl, c, dict(palette=['#F2C300', '#9E1B22', '#16233F', '#2FE0C8'])


def iron_member():
    mats = dict(navy=M('#16233F', rough=0.8), yellow=G('#F2C300', 1.3, base='#F2C300'),
                dark=M('#23262C', metal=0.5, rough=0.4))
    cfg = dict(torso_bands=[(-0.10, 0.05, 'navy'), (0.05, 0.30, 'navy'), (0.30, 0.37, 'yellow'), (0.37, 0.585, 'navy')],
               glove='dark', fingers='dark')
    sk, cl, c = new_ctx(dict(shoulderWidth=1.08, hipWidth=1.05), [], cfg, 0.6)
    bp.torso(c)
    arms(c, [(0, 0.4, 'navy'), (0.4, 0.5, 'yellow'), (0.5, 1.0, 'navy')], grow=1.1, bulk=1.05)
    legs(c, [(0.0, 0.62, 'navy'), (0.62, 0.7, 'yellow'), (0.7, 1.0, 'navy')], bulk=1.2, cuff=0.4)
    pockets_knees(c, 'navy', 'dark', bulk=1.2)
    for side in 'LR':
        skate(c, side, 'dark', 'dark', 'dark', wheels=False, tall=True)
    head(c, skull=False, neck='navy')
    k, hc = c.k, c.hc
    helmet(c, 'navy', grow=1.08, seg=12)
    c.add(cylinder(0.05 * k, 0.04 * k, 0.07 * k, 8).xf(T(*(hc + V(0, -0.06, -0.11) * k)) @ Rx(-np.pi / 2)), 'dark', ['head'])
    visor(c, 'yellow', -0.01, 0.06, half=0.95, grow=1.08)
    for sg in (-1, 1):
        c.add(cylinder(0.03 * k, 0.03 * k, 0.05 * k, 8).xf(T(*(hc + V(sg * 0.08, -0.06, -0.08) * k)) @ Rz(-sg * np.pi / 2)),
              'dark', ['head'])
    return 'iron_tide', 'member', mats, sk, cl, c, dict(palette=['#F2C300', '#16233F'])


# ------------------------------------------------------------------ VOLT VANDALS (v2)
def volt_leader():
    mats = dict(COMMON, skin=M('#E3B48E'), lime=G('#B6FF1A', 1.8), hair=G('#B6FF1A', 1.4), orange=M('#FF7A1A', rough=0.5),
                orange_glow=G('#FF7A1A', 3.0), black=M('#0D0E12'), shorts=M('#23262C'), boot=M('#FF7A1A', rough=0.4),
                frame=M('#2B2F36', metal=0.8, rough=0.3), iris=M('#2E7BFF', rough=0.3), gun=M('#4A5058', metal=0.7, rough=0.35))
    cfg = dict(torso_bands=[(-0.10, 0.05, 'shorts'), (0.05, 0.17, 'skin'), (0.17, 0.585, 'black')], glove='black', fingers='skin')
    sk, cl, c = new_ctx(None, [], cfg, 0.75)
    s = c.s
    bp.torso(c)
    jacket(c, 'orange', y0=0.15, y1=0.54, out=0.016)
    hw, hd = c.torso_dims(0.15)
    c.add(torus(1.0, 0.1, 18, 5).xf(T(0, c.hy(0.15), 0) @ S(hw + 0.016 * s, 0.02 * s, hd + 0.016 * s)), 'lime', ['hips', 'chest'])
    arms(c, [(0, 0.5, 'orange'), (0.5, 0.86, 'orange'), (0.86, 1.0, 'black')], seg=8, grow=1.14)
    legs(c, [(0.0, 0.52, 'shorts'), (0.52, 1.0, 'skin')], seg=8, bulk=1.25, cuff=0.0)
    op.leg_straps(c, 'orange_glow', ts=(0.3,), pockets='shorts')
    pockets_knees(c, 'lime', None, bulk=1.25)
    for side in 'LR':
        skate(c, side, 'boot', 'frame', 'lime', seg=8, accent='lime')
    head(c, 'skin', iris='iris')
    c.q = 0.5
    hp.cap(c, 'hair', front=0.35, back=-0.5)
    c.q = 0.75
    hp.spikes(c, 'hair', n=13, length=0.17, radius=0.042, back_bias=0.35, up=1.0, seed=7)
    hp.fringe(c, 'hair', n=5, length=0.08)
    # headphones around the neck
    y = c.hy(0.55)
    c.add(torus(1.0, 0.1, 18, 6).xf(T(0, y, -0.005 * s) @ S(0.125 * s, 0.7 * s, 0.11 * s) @ Rx(-0.3)), 'orange', ['chest', 'head'])
    for sg in (-1, 1):
        c.add(cylinder(0.045 * s, 0.045 * s, 0.035 * s, 10).xf(T(sg * 0.135 * s, y - 0.01 * s, -0.04 * s) @ Rz(-sg * np.pi / 2)),
              'orange', ['chest'])
        c.add(cylinder(0.03 * s, 0.03 * s, 0.01 * s, 8).xf(T(sg * 0.158 * s, y - 0.01 * s, -0.04 * s) @ Rz(-sg * np.pi / 2)),
              'lime', ['chest'])
    tesla_rings(c, 'orange_glow', 'lime')
    return 'volt_vandals', 'leader', mats, sk, cl, c, dict(palette=['#B6FF1A', '#FF7A1A', '#4A5058', '#1C1F24'])


def volt_member():
    mats = dict(orange=M('#FF7A1A', metal=0.3, rough=0.35), gun=M('#4A5058', metal=0.6, rough=0.4),
                lime=G('#B6FF1A', 2.2), charcoal=M('#1C1F24', metal=0.4, rough=0.5))
    cfg = dict(torso_bands=[(-0.10, 0.05, 'gun'), (0.05, 0.585, 'gun')], glove='charcoal', fingers='charcoal')
    sk, cl, c = new_ctx(None, [], cfg, 0.6)
    bp.torso(c)
    arms(c, [(0, 0.5, 'gun'), (0.5, 1.0, 'gun')], grow=1.08)
    legs(c, [(0.0, 1.0, 'gun')], bulk=1.18, cuff=0.3)
    pockets_knees(c, 'gun', 'lime', bulk=1.18)
    for sg in (-1, 1):   # harness straps
        p0, _ = c.torso_point(0.5, sg * 0.5, out=0.012 * c.s)
        p1, _ = c.torso_point(0.02, -sg * 0.5, out=0.012 * c.s)
        c.add(tube([p0, p1], 0.012 * c.s, 5, flat=0.4), 'lime', ['chest', 'hips'])
    c.add(box(V(0.06, 0.06, 0.012) * c.s, c.torso_point(0.28, 0.0, out=0.02 * c.s)[0]), 'charcoal', ['chest'])
    for side in 'LR':
        skate(c, side, 'lime', 'charcoal', 'lime', seg=8)
    head(c, skull=False, neck='gun')
    helmet(c, 'orange')
    visor(c, 'lime', -0.03, 0.06, half=1.0)
    k = c.k
    for sg in (-1, 1):
        b = c.hc + V(sg * 0.07, 0.09, 0.0) * k
        c.add(tube([b, b + V(sg * 0.03, 0.1, 0.0) * k, b + V(sg * 0.07, 0.19, 0.02) * k], 0.008 * k, 5), 'orange', ['head'])
        c.add(sphere(0.014 * k, 6, 4, center=b + V(sg * 0.07, 0.19, 0.02) * k), 'lime', ['head'])
    return 'volt_vandals', 'member', mats, sk, cl, c, dict(palette=['#B6FF1A', '#FF7A1A'])


# ------------------------------------------------------------------ SKY REAPERS (v2)
def sky_leader():
    mats = dict(COMMON, skin=M('#EBCDB6'), hair=M('#D8DEEA', rough=0.4), white=M('#F4F6FA', rough=0.5),
                gold=M('#E8B83A', metal=0.85, rough=0.25), violet=G('#7A4DFF', 3.0), indigo=M('#1B2050'),
                cape=CLOTH('#F4F6FA'), lens=A('#7A4DFF', 2.5, 0.55), iris=M('#6A5ACD', rough=0.3),
                frame=M('#7A4DFF', metal=0.7, rough=0.3), boot=M('#F4F6FA', rough=0.4))
    cfg = dict(torso_bands=[(-0.10, 0.05, 'indigo'), (0.05, 0.585, 'white')], glove='white', fingers='white')
    sk, cl, c = new_ctx(None, ['hair_long_back', 'cape_tattered'], cfg, 0.75)
    s = c.s
    bp.torso(c)
    jacket(c, 'white', y0=-0.06, y1=0.545, out=0.016)
    c.add(torus(1.0, 0.1, 18, 5).xf(T(0, c.hy(-0.055), 0) @ S(c.torso_dims(-0.055)[0] + 0.018 * s, 0.022 * s,
          c.torso_dims(-0.055)[1] + 0.018 * s)), 'gold', ['hips'])
    zip_trim(c, 'gold', 0.0, 0.5, w=0.02, out=0.033)
    arms(c, [(0, 0.5, 'white'), (0.5, 0.88, 'white'), (0.88, 1.0, 'gold')], seg=10, grow=1.14)
    legs(c, [(0.0, 1.0, 'indigo')], seg=10, bulk=1.15, cuff=0.25)
    op.leg_straps(c, 'gold', ts=(0.42, 0.8))
    for side in 'LR':
        skate(c, side, 'boot', 'frame', 'gold', seg=9, accent='violet', wing='gold')
    head(c, 'skin', iris='iris')
    c.q = 0.5
    hp.cap(c, 'hair', front=0.4, back=-0.6, scale=1.08)
    c.q = 0.75
    hp.fringe(c, 'hair', n=6, length=0.09)
    hp.chain_tube(c, 'hairBack', 'hair', 0.1, 0.06, flat=0.3)
    # gold monocle visor over right eye + ear-wing ornament
    k, hc = c.k, c.hc
    e = hc + V(0.037, 0.004, -0.1) * k
    c.add(torus(0.036 * k, 0.005 * k, 14, 5).xf(T(*e) @ Rx(np.pi / 2)), 'gold', ['head'])
    c.add(cylinder(0.034 * k, 0.034 * k, 0.003 * k, 12).xf(T(*(e + V(0, 0, 0.0015) * k)) @ Rx(-np.pi / 2)), 'lens', ['head'])
    c.add(tube([e + V(0.036, 0, 0.01) * k, hc + V(0.09, 0.0, 0.0) * k], 0.004 * k, 4), 'gold', ['head'])
    for i, (up, ln) in enumerate(((0.045, 0.1), (0.015, 0.13), (-0.015, 0.1))):
        b = hc + V(-0.095, up, 0.01) * k
        c.add(cone(b, b + V(-ln * 0.7, ln * 0.45 + 0.02, 0.07) * k, 0.012 * k, 5), 'gold', ['head'])
    cape2(c, 'cape', scarf='gold')
    wings(c, 'white', ['white', 'violet', 'gold', 'white', 'violet'], n=5)
    return 'sky_reapers', 'leader', mats, sk, cl, c, dict(palette=['#7A4DFF', '#F4F6FA', '#E8B83A', '#1B2050'])


def sky_member():
    mats = dict(white=M('#F4F6FA', metal=0.2, rough=0.35), indigo=M('#1B2050'), violet=G('#7A4DFF', 3.0),
                gold=M('#E8B83A', metal=0.85, rough=0.25))
    cfg = dict(torso_bands=[(-0.10, 0.05, 'indigo'), (0.05, 0.3, 'indigo'), (0.3, 0.45, 'white'), (0.45, 0.585, 'indigo')],
               glove='white', fingers='white')
    sk, cl, c = new_ctx(None, [], cfg, 0.6)
    bp.torso(c)
    c.add(box(V(0.1, 0.03, 0.01) * c.s, c.torso_point(0.4, 0.0, out=0.02 * c.s)[0]), 'gold', ['chest'])
    op.belt(c, 'gold')
    arms(c, [(0, 0.35, 'white'), (0.35, 1.0, 'indigo')], grow=1.1)
    legs(c, [(0.0, 1.0, 'indigo')], bulk=1.1, cuff=0.2)
    op.leg_straps(c, 'gold', ts=(0.5,))
    for side in 'LR':
        skate(c, side, 'white', 'violet', 'violet', seg=8, accent='gold')
    head(c, skull=False, neck='indigo')
    helmet(c, 'white')
    visor(c, 'violet', -0.03, 0.06, half=1.0)
    k = c.k
    for sg in (-1, 1):
        b = c.hc + V(sg * 0.1, 0.0, 0.0) * k
        c.add(cone(b, b + V(sg * 0.06, 0.05, 0.12) * k, 0.014 * k, 5), 'gold', ['head'])
    wings(c, 'white', ['white', 'violet', 'white'], n=3, folded=True)
    return 'sky_reapers', 'member', mats, sk, cl, c, dict(palette=['#7A4DFF', '#F4F6FA', '#E8B83A', '#1B2050'])


BUILDERS = [neon_leader, neon_member, iron_leader, iron_member, volt_leader, volt_member, sky_leader, sky_member]


# ------------------------------------------------------------------ validation
def validate(path, role):
    errs, info = [], {}
    raw = open(path, 'rb').read()
    magic, ver, total = struct.unpack('<4sII', raw[:12])
    if magic != b'glTF': errs.append('magic')
    if ver != 2: errs.append('version')
    if total != len(raw): errs.append('length %d != %d' % (total, len(raw)))
    jl, jt = struct.unpack('<I4s', raw[12:20])
    if jt != b'JSON' or jl % 4: errs.append('json chunk/align')
    doc = json.loads(raw[20:20 + jl])
    o = 20 + jl
    bl, bt = struct.unpack('<I4s', raw[o:o + 8])
    if bt != b'BIN\x00' or bl % 4: errs.append('bin chunk/align')
    if o + 8 + bl != len(raw): errs.append('chunk sum')
    binb = raw[o + 8:o + 8 + bl]
    if doc['buffers'][0]['byteLength'] != bl: errs.append('buffer length')
    bad = 0
    for a in doc['accessors']:
        if a['componentType'] == 5126:
            v = doc['bufferViews'][a['bufferView']]
            nc = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
            arr = np.frombuffer(binb, np.float32, a['count'] * nc, v['byteOffset'] + a.get('byteOffset', 0))
            bad += int((~np.isfinite(arr)).sum())
    if bad: errs.append('%d NaN/Inf' % bad)
    # weights
    for m in doc['meshes']:
        for p in m['primitives']:
            at = p['attributes']
            a = doc['accessors'][at['WEIGHTS_0']]; v = doc['bufferViews'][a['bufferView']]
            w = np.frombuffer(binb, np.float32, a['count'] * 4, v['byteOffset']).reshape(-1, 4)
            if np.abs(w.sum(1) - 1).max() > 1e-3: errs.append('weights not normalized')
    # skeleton
    spec = rig_spec.spec()
    nodes = doc['nodes']
    byname = {n['name']: i for i, n in enumerate(nodes)}
    parent = {}
    for i, n in enumerate(nodes):
        for ch in n.get('children', []): parent[ch] = i
    for b in spec['bones']:
        i = byname.get(b['name'])
        if i is None: errs.append('missing bone ' + b['name']); continue
        pn = nodes[parent[i]]['name'] if i in parent else None
        if pn != b['parent']: errs.append('bone parent ' + b['name'])
    core = [b['name'] for b in spec['bones']][:16]
    if core != CORE16: errs.append('core16 mismatch with spec')
    sk = doc['skins'][0]
    if len(doc['accessors'][sk['inverseBindMatrices']] and [0] * doc['accessors'][sk['inverseBindMatrices']]['count']) != len(sk['joints']):
        errs.append('ibm count')
    tris = sum(doc['accessors'][p['indices']]['count'] // 3 for m in doc['meshes'] for p in m['primitives'])
    nm = len(doc['materials'])
    if tris > BUDGET[role]: errs.append('tris %d > %d' % (tris, BUDGET[role]))
    if role == 'member' and nm > MEMBER_MAT_MAX: errs.append('materials %d > %d' % (nm, MEMBER_MAT_MAX))
    ys = [a for a in doc['accessors'] if a.get('type') == 'VEC3' and 'min' in a]
    mn = np.min([a['min'] for a in ys], 0); mx = np.max([a['max'] for a in ys], 0)
    info = dict(tris=tris, mats=nm, size=len(raw), bbox_min=[round(float(x), 3) for x in mn],
                bbox_max=[round(float(x), 3) for x in mx], prims=sum(len(m['primitives']) for m in doc['meshes']))
    return errs, info



def register(results):
    """merge the 8 rival entries into model_manifest.json (fresh read, atomic write, existing entries preserved)"""
    entries = []
    for name, path, role, faction, errs, info in results:
        rel = os.path.relpath(path, os.path.join(ROOT, 'models'))
        member = role == 'member'
        entries.append({
            "id": name, "pod": "pod3-characters-rivals", "owner": "3D Character & Gear Modeler", "type": "npc_rival",
            "faction": faction, "role": role, "path": rel, "tri_count": info['tris'], "material_count": info['mats'],
            "size_bytes": info['size'], "budget_tris": BUDGET[role],
            "bbox_m": {"min": info['bbox_min'], "max": info['bbox_max']},
            "skeleton": "canonical_16_bone", "bone_count": 24, "skeleton_spec": "rigging-motion/skeleton-spec.json",
            "skinned": True, "coordinate_system": "Y-up, -Z forward, metres",
            "instancing_group": ("rival_%s_member" % faction) if member else None,
            "squad_instances": 3 if member else 1,
            "lod_levels": [{"level": 0, "path": rel, "tri_count": info['tris'], "switch_distance_m": 0}],
            "sockets": "all skeleton-spec sockets present (socket_hat, socket_face, socket_blade_L/R, ...)",
            "inline_skates": "built-in; wheels/frame hang to y=-0.111 (rig applies soleLift 0.111)" if faction != 'iron_tide' else "heavy boots (no wheels)",
            "spec": "VISION_AND_SPECS.md v1.5 sec 2E", "validated": not errs})
    cur = json.load(open(MANIFEST))                       # fresh read
    ids = {e['id'] for e in entries}
    cur['assets'] = [a for a in cur.get('assets', []) if a.get('id') not in ids] + entries
    cur.setdefault('pods', {})['pod3-characters-rivals'] = {
        "owner": "3D Character & Gear Modeler", "generator": "scripts/build_rival_crews.py", "dir": "npcs/",
        "assets": len(entries), "glbFiles": len(entries), "allValid": all(not r[4] for r in results),
        "budgetViolations": [r[0] for r in results if r[4]]}
    tmp = MANIFEST + ".tmp.%d" % os.getpid()
    json.dump(cur, open(tmp, 'w'), indent=1)
    os.replace(tmp, MANIFEST)
    return len(cur['assets'])

def main():
    os.makedirs(OUT, exist_ok=True)
    results = []
    for fn in BUILDERS:
        t0 = time.time()
        faction, role, mats, sk, cl, c, ex = fn()
        name = "npc_rival_%s_%s" % (faction, role)
        path = os.path.join(OUT, name + ".glb")
        extras = dict(id=name, faction=faction, role=role, skeleton="canonical_16_bone (skeleton-spec.json)",
                      forward="-Z", up="Y", units="m", heightM=sk['props']['heightM'], palette=ex['palette'],
                      inlineSkateRig="wheels hang to y=-0.111 (soleLift)" if role else None,
                      instancing=("GPU-instanced x3 per squad" if role == 'member' else "unique"))
        if os.environ.get('DBG'):
            top = sorted(((len(m.idx), k, cd[0]) for m, k, cd in c.parts), reverse=True)[:12]
            print('  top parts:', top, 'total', sum(len(m.idx) for m, _, _ in c.parts))
        tris, nm, size = assemble(name, c, sk, cl, mats, extras, path)
        errs, info = validate(path, role)
        results.append((name, path, role, faction, errs, info))
        print("%-38s tris=%5d mats=%d %6.1fKB %s (%.1fs)" % (name, info['tris'], info['mats'], info['size'] / 1024,
              'PASS' if not errs else 'FAIL ' + str(errs), time.time() - t0), flush=True)
    if all(not r[4] for r in results):
        print('manifest assets now:', register(results))
    return results


if __name__ == '__main__':
    main()
