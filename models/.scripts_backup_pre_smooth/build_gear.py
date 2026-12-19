#!/usr/bin/env python3
"""build_gear.py - generates all signature/core gear GLBs (boards, cyber-boards,
inline skates, grind shoes, broomstaff, cyber-bikes, e-bike) into models/gear/
and swappable outfit pieces into models/outfits/.
"""
import os
import numpy as np
import rig_spec
from roster import M, G, CLOTH, ROSTER, COMMON
from glb_builder import GLB, V, T, Rx, Rz, rounded_box, tube, sphere, torus, extrude, merge
from gear_parts import skateboard, cyber_board, inline_skate, grind_shoes, broomstaff, bolt, strokes, flames
from gear_vehicles import motorcycle, ebike
from outfit_parts import star, ring_shell
import body_parts
import outfit_parts as op
from build_characters import make_ctx, write_skinned

OUT = os.path.join(rig_spec.ROOT, "models")
GEAR, OUTF = os.path.join(OUT, "gear"), os.path.join(OUT, "outfits")
MET = lambda h: M(h, metal=0.85, rough=0.3)
TRUCK = MET('#B8BEC8')
BASE = {'truck': TRUCK, 'grip': M('#141518', rough=0.95)}

KIRA = [(-0.04, -0.12, 0.012, 0.09, 0), (-0.04, -0.15, 0.06, 0.012, 0.1), (-0.04, -0.105, 0.07, 0.012, 0.1),
        (-0.035, -0.12, 0.012, 0.11, 0.25), (0.04, 0.02, 0.05, 0.012, 0), (0.04, 0.07, 0.07, 0.012, 0),
        (0.065, 0.11, 0.012, 0.08, 0.2), (0.04, 0.15, 0.05, 0.012, 0.6)]
CIRCUIT = [(0.0, 0.0, 0.006, 0.5, 0), (-0.05, -0.12, 0.1, 0.006, 0), (-0.1, -0.06, 0.006, 0.12, 0),
           (0.05, 0.1, 0.1, 0.006, 0), (0.1, 0.16, 0.006, 0.12, 0), (0.03, -0.2, 0.06, 0.006, 0)]
RUNES = lambda y: merge([extrude(star(5, 1.0, 0.38) * 0.03 + [0, z], 0.0015, y) for z in (-0.2, 0.0, 0.2)])
CHEV = lambda y: merge([strokes([(-0.04, z, 0.012, 0.1, -0.8), (0.04, z, 0.012, 0.1, 0.8)], y) for z in (-0.15, 0.0, 0.15)])

BOARDS = {
    'skateboard_street': dict(mats=dict(BASE, deck=M('#C99A5B'), wheel=M('#F2EDE2', rough=0.5), decal=M('#E0182D')),
                              decals=[lambda y: bolt(0.05, 0.12, y)]),
    'skateboard_cyber_neon': dict(mats=dict(BASE, deck=M('#1C2838'), wheel=G('#FF3D8A', 2.2), decal=G('#3DF0FF', 2.4),
                                            rail=G('#3DF0FF', 3.0)), rails=True, decals=[lambda y: strokes(CIRCUIT, y)]),
    'board_razor_spiked': dict(mats=dict(BASE, deck=M('#121214'), wheel=M('#C8102E'), decal=M('#E0182D'),
                                         decal2=MET('#C9CED6'), spike=MET('#C9CED6')), spikes=True,
                               decals=[lambda y: bolt(0.07, 0.2, y)], decals2=[lambda y: bolt(0.03, 0.09, y, cz=0.25, flip=True)]),
    'board_witch_broom': dict(mats=dict(BASE, deck=M('#2A1F1A'), wheel=M('#B9A3F5'), decal=G('#3DFFA8', 2.6),
                                        bristle=M('#8A6A3A', rough=0.95), rune=G('#3DFFA8', 2.6)), bristles=True,
                              decals=[RUNES]),
    'board_kira_katakana': dict(mats=dict(BASE, deck=M('#F4F4F2'), grip=M('#16171C', rough=0.95), wheel=M('#1EC8C8'),
                                          decal=M('#FFC23D', metal=0.6, rough=0.35)), decals=[lambda y: strokes(KIRA, y)]),
    'board_volt_circuit': dict(mats=dict(BASE, deck=M('#141B33'), wheel=G('#3DB8FF', 2.4), decal=G('#3DF0FF', 2.8),
                                         rail=G('#3DB8FF', 2.6)), rails=True, decals=[lambda y: strokes(CIRCUIT, y)]),
    'board_blaze_lightning': dict(mats=dict(BASE, deck=M('#141416'), wheel=M('#FFC23D', metal=0.5, rough=0.4),
                                            decal=G('#FFB83D', 2.0)), decals=[lambda y: bolt(0.07, 0.2, y)]),
    'board_talia_storm': dict(mats=dict(BASE, deck=M('#151B2E'), wheel=G('#2E7BFF', 2.4), decal=G('#2E7BFF', 2.6),
                                        decal2=M('#9AA58A')),
                              decals=[lambda y: bolt(0.06, 0.18, y)], decals2=[lambda y: bolt(0.025, 0.07, y, cz=-0.26, flip=True)]),
    'board_inferno_flame': dict(mats=dict(BASE, deck=M('#0E0E10'), wheel=G('#FF5A1F', 2.4), decal=G('#FF7A1F', 2.0),
                                          decal2=M('#B3121F')), decals=[lambda y: flames(y)],
                                decals2=[lambda y: flames(y, -0.2, 0.25, 0.06, 4)]),
    'board_zeno_lightning': dict(mats=dict(BASE, deck=M('#101012'), wheel=G('#2BFF88', 2.4), decal=G('#2BFF88', 2.6),
                                           decal2=M('#C8102E')),
                                 decals=[lambda y: bolt(0.06, 0.18, y, cz=-0.05)], decals2=[lambda y: bolt(0.05, 0.14, y, cz=0.2, flip=True)]),
}
CYBER = {
    'board_vex_hover': dict(mats=dict(deck=M('#141C33'), grip=M('#2A3348', rough=0.9), body=M('#A9B0BC', metal=0.5, rough=0.4),
                                      glow=G('#3DF0FF', 3.0), decal=G('#3DF0FF', 2.6), spike=MET('#C9CED6')),
                            wheels=False, spikes=True, decals=[CHEV]),
    'board_chrom_hover': dict(mats=dict(deck=M('#2A1747'), grip=M('#141218', rough=0.9), body=M('#14121C', metal=0.4, rough=0.4),
                                        glow=G('#3DF0FF', 2.8), decal=G('#9B5CFF', 2.4), wheel=G('#9B5CFF', 1.8)),
                              wheels=True, decals=[lambda y: strokes(CIRCUIT, y)]),
}
SK = lambda boot, wheel, accent, frame='#2A2E36', sole='#121214', **kw: dict(mats=dict(
    boot=M(boot), wheel=wheel, accent=accent, frame=MET(frame), sole=M(sole), glow=G('#FFFFFF', 1.5)), **kw)
SKATES = {
    'jinx': SK('#16141C', G('#8BFF3D', 2.4), M('#7A2BD9')), 'witch': SK('#0F0F12', G('#B9A3F5', 2.0), MET('#C9CED6')),
    'kira': SK('#F4F4F2', G('#3DF0FF', 2.4), M('#FFC23D', metal=0.6, rough=0.35), sole='#16171C'),
    'volt': SK('#141826', G('#3DB8FF', 2.6), G('#3DB8FF', 2.0)), 'blaze': SK('#121214', M('#FFC23D', metal=0.5, rough=0.35), G('#FFB83D', 2.0)),
    'talia': SK('#15171C', G('#2E7BFF', 2.6), M('#7E848C')), 'chrom': SK('#1A1426', G('#9B5CFF', 2.0), G('#3DF0FF', 2.2)),
    'inferno': SK('#121214', G('#FF5A1F', 2.6), M('#B3121F')), 'luna': SK('#3A2F7A', G('#C9A8F0', 2.4), M('#FFFFFF')),
    'zeno': SK('#121214', G('#2BFF88', 2.6), M('#C8102E')),
}
BIKE = lambda body, glow, rim, decal=None, **kw: dict(mats=dict(
    body=M(body, metal=0.35, rough=0.35), dark=M('#15161A', rough=0.6), glow=glow, rimglow=rim, tire=M('#0C0C0E', rough=0.9),
    rim=M('#22252C', metal=0.8, rough=0.3), metal=TRUCK, seat=M('#121214', rough=0.8), headlight=G('#F4FBFF', 3.0),
    tail=G('#FF2A3D', 2.6), decal=decal or glow, battery=M('#121214'), gold=M('#FFC23D', metal=0.8, rough=0.3)), **kw)
BIKES = {
    'cyberbike_volt': (motorcycle, BIKE('#141B33', G('#3DF0FF', 3.0), G('#3DB8FF', 2.6))),
    'cyberbike_talia': (motorcycle, BIKE('#15171C', G('#2E7BFF', 2.8), G('#2E7BFF', 3.0), decals=[np.array(
        [(0.15, 1.0), (-0.35, 0.05), (0.02, 0.05), (-0.2, -1.0), (0.38, 0.12), (0.02, 0.12)]) * [0.06, 0.16]])),
    'cyberbike_chrom': (motorcycle, BIKE('#3A1E66', G('#3DF0FF', 2.8), G('#9B5CFF', 2.4))),
    'cyberbike_inferno': (motorcycle, BIKE('#7A0E16', G('#FF3B1F', 3.0), G('#FF7A1F', 3.2), decal=G('#FFB83D', 2.2),
                                           decals=[np.array([(-0.05, -0.15), (0.0, -0.05), (0.04, -0.14), (0.05, 0.0), (0.09, -0.08),
                                                             (0.07, 0.15), (-0.07, 0.15), (-0.08, 0.0)]) * [1.0, 1.0]])),
    'ebike_blaze': (ebike, BIKE('#121214', G('#FFB83D', 2.6), G('#FFC23D', 2.2), decal=G('#FFB83D', 2.2))),
}


def build_outfits():
    sk = rig_spec.char_entry('chrom')['proportions']
    base = dict(top=M('#1C2838'), trim=G('#3DF0FF', 2.6), magenta=M('#FF3D8A'), skip=M('#000000'))
    jobs = {
        'outfit_cyber_jacket': (dict(mats=base, torso_bands=[(0.0, 0.585, 'top')], torso_bulk=1.07, arm_bulk=1.12,
                                     arm_bands=[(0, 0.5, 'top'), (0.5, 0.95, 'top')], glove='skip', fingers='skip'),
                                [], 'jacket'),
        'outfit_street_hoodie': (dict(mats=dict(top=M('#3B4048', rough=0.9), white=M('#F2F2F2'), skip=M('#000000')),
                                      torso_bands=[(-0.04, 0.585, 'top')], torso_bulk=1.1, arm_bulk=1.2,
                                      arm_bands=[(0, 0.5, 'top'), (0.5, 0.97, 'top')], glove='skip', fingers='skip'),
                                 ['hood_back', 'puffer_hood_drawstrings'], 'hoodie'),
        'outfit_cyber_sneakers': (dict(mats=dict(shoes=M('#F2F4F8'), sole=G('#3DF0FF', 2.6), skip=M('#000000'))),
                                  [], 'sneakers'),
    }
    for name, (cfg, chains, kind) in jobs.items():
        c = make_ctx(name, cfg, sk, chains)
        if kind in ('jacket', 'hoodie'):
            body_parts.torso(c)
            body_parts.arms(c)
        if kind == 'jacket':
            op.lines(c, 'trim', [[(0.52, -0.25), (0.06, -0.12)], [(0.52, 0.25), (0.06, 0.12)]], bulk=1.07)
            op.rings(c, 'trim', (0.02,), 1.07)
            for sd in 'LR':
                op.wrist_band(c, 'magenta', sd, t=0.9)
        if kind == 'hoodie':
            op.hood_back(c, 'top')
            p, _ = c.torso_point(0.1, 0.0, 1.1, out=0.01 * c.s)
            c.add(rounded_box(V(0.2, 0.09, 0.02) * c.s, 0.01 * c.s, center=p), 'top', ['hips', 'chest'])
            for pfx in ('drawstringL', 'drawstringR'):
                c.add(tube(c.chain_pts(pfx), 0.005 * c.s, 5), 'white', ['chest'] + c.chain_names(pfx))
        if kind == 'sneakers':
            for sd in 'LR':
                body_parts.footwear(c, sd)
        tris, size = write_skinned(c, name, os.path.join(OUTF, name + '.glb'), name,
                                   include=lambda key, cands: key != 'skip', kind='outfit_skinned')
        print("  %-26s %6d tris %8d B" % (name, tris, size))
    rigid_outfits()


def rigid_outfits():
    def out(name, socket, parts, mats):
        g = GLB(name, extras={"id": name, "pod": "pod3-character-gear", "kind": "outfit_rigid", "attach": socket})
        root = g.node("attach_" + socket, extras={"attachSocket": socket})
        plist = [(m, g.material("%s_%s" % (name, k), mats[k][0], **mats[k][1])) for m, k in parts]
        g.node(name + "_mesh", parent=root, mesh=g.add_mesh(name, plist))
        size = g.write(os.path.join(OUTF, name + '.glb'))
        print("  %-26s %6d tris %8d B" % (name, g.tri_count(), size))
    # helmet: origin = socket_hat (head + 0.30); head centre sits 0.13 below
    hc, hr = V(0, -0.13, -0.005), V(0.092, 0.118, 0.102)
    from mesh_prims import shell, S
    capm = shell(lambda th, t: (np.cos(-0.5 + t * 2.07), np.sin(-0.5 + t * 2.07)), -np.pi, np.pi, 28, 10)
    parts = [(capm.xf(T(*hc) @ S(*(hr * 1.22))), 'shell'),
             (ring_shell([(hc[1] + 0.05, hr[0] * 1.24, hr[2] * 1.26), (hc[1] - 0.04, hr[0] * 1.2, hr[2] * 1.24)],
                         np.pi - 1.35, np.pi + 1.35, 18, 2, center=V(0, 0, hc[2])), 'visor'),
             (rounded_box((0.02, 0.05, 0.16), 0.008, center=V(0, 0.01, 0.02)), 'fin')]
    for sg in (-1, 1):
        parts.append((tube([hc + V(sg * 0.1, -0.01, 0), hc + V(sg * 0.125, -0.01, 0)], 0.045, 14), 'shell'))
        parts.append((torus(0.045, 0.006, 14, 4).xf(T(*(hc + V(sg * 0.126, -0.01, 0))) @ Rz(np.pi / 2)), 'trim'))
    out('outfit_visor_helmet', 'socket_hat', parts,
        {'shell': M('#1C2838', metal=0.3, rough=0.35), 'visor': G('#3DF0FF', 2.4), 'fin': M('#FF3D8A'),
         'trim': G('#FF3D8A', 2.4)})
    # backpack: origin = socket_accessory_back (chest +0.22 up, +0.16 back)
    parts = [(rounded_box((0.28, 0.36, 0.12), 0.04, center=V(0, -0.08, 0.03)), 'bag'),
             (rounded_box((0.22, 0.14, 0.04), 0.02, center=V(0, -0.16, 0.1)), 'pocket'),
             (rounded_box((0.18, 0.012, 0.012), 0.004, center=V(0, -0.02, 0.095)), 'neon'),
             (rounded_box((0.012, 0.28, 0.012), 0.004, center=V(-0.135, -0.08, 0.06)), 'neon2'),
             (rounded_box((0.012, 0.28, 0.012), 0.004, center=V(0.135, -0.08, 0.06)), 'neon2')]
    for sg in (-1, 1):
        parts.append((tube([V(sg * 0.08, 0.08, -0.03), V(sg * 0.1, 0.1, -0.2), V(sg * 0.11, -0.05, -0.3),
                            V(sg * 0.11, -0.25, -0.26)], 0.012, 6, flat=0.4), 'strap'))
    out('outfit_neon_backpack', 'socket_accessory_back', parts,
        {'bag': M('#1C2838', rough=0.8), 'pocket': M('#24182C'), 'neon': G('#FF3D8A', 2.8), 'neon2': G('#3DF0FF', 2.6),
         'strap': M('#121214')})


def main():
    os.makedirs(GEAR, exist_ok=True); os.makedirs(OUTF, exist_ok=True)
    os.makedirs(os.path.join(GEAR, "skates"), exist_ok=True)
    print("Building gear ->", GEAR)
    jobs = []
    for n, cfg in BOARDS.items():
        jobs.append((n, skateboard, cfg, os.path.join(GEAR, n + '.glb')))
    for n, cfg in CYBER.items():
        jobs.append((n, cyber_board, cfg, os.path.join(GEAR, n + '.glb')))
    default = SK('#141826', G('#3DF0FF', 2.4), M('#FF3D8A'))
    jobs.append(('inline_blade_left', lambda n, c, p: inline_skate(n, c, p, 'l'), default, os.path.join(GEAR, 'inline_blade_left.glb')))
    jobs.append(('inline_blade_right', lambda n, c, p: inline_skate(n, c, p, 'r'), default, os.path.join(GEAR, 'inline_blade_right.glb')))
    for cid, cfg in SKATES.items():
        jobs.append(('inline_skates_' + cid, inline_skate, cfg, os.path.join(GEAR, 'skates', 'inline_skates_%s.glb' % cid)))
    jobs.append(('grind_shoes_talia', grind_shoes, dict(mats=dict(shoe=M('#16181E'), sole=M('#0E0F12'), glow=G('#2E7BFF', 2.6),
                 plate=MET('#8A93A3'), wheel=G('#2E7BFF', 2.2))), os.path.join(GEAR, 'grind_shoes_talia.glb')))
    jobs.append(('broomstaff_witch', broomstaff, dict(mats=dict(wood=M('#3A2A1E', rough=0.8), rune=G('#3DFFA8', 2.8),
                 wrap=M('#5B2399'), metal=MET('#C9CED6'), bristle=M('#8A6A3A', rough=0.95), band=M('#8E3BD9'))),
                 os.path.join(GEAR, 'broomstaff_witch.glb')))
    for n, (fn, cfg) in BIKES.items():
        jobs.append((n, fn, cfg, os.path.join(GEAR, n + '.glb')))
    for n, fn, cfg, path in jobs:
        tris, size = fn(n, cfg, path)
        print("  %-26s %6d tris %8d B" % (n, tris, size))
    print("Building outfits ->", OUTF)
    build_outfits()


if __name__ == "__main__":
    main()
