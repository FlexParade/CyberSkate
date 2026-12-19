#!/usr/bin/env python3
"""build_characters.py - generates rig-ready skinned character GLBs:
models/rider.glb, models/characters/<12 roster>.glb, models/npcs/<3 npcs>.glb.
Skeleton (24 bones + secondary chains + 34 sockets) comes from
rigging-motion/skeleton-spec.json via rig_spec.py. A-pose, -Z forward, Y-up, metres.
"""
import os
import sys
import numpy as np
import rig_spec
from glb_builder import GLB, V, T, S, Rz, rounded_box, tube, sphere, cylinder, extrude
from body_parts import Ctx, build_body
import mesh_prims
import hair_parts
import outfit_parts as op
from roster import ROSTER, RIDER, NPCS, COMMON

MODELS = os.path.join(rig_spec.ROOT, "models")


def features(c):
    f = c.cfg.get('features', {})
    bulk = c.cfg.get('torso_bulk', 1.0)
    if 'coat' in f:
        op.coat(c, **f['coat'])
    if 'coat_tails' in f:
        op.coat_tails(c, *f['coat_tails'])
    if 'poncho' in f:
        op.poncho(c, *f['poncho'])
    if 'cape' in f:
        op.cape(c, *f['cape'])
    if 'skirt' in f:
        op.skirt(c, f['skirt'])
    if 'hood' in f:
        op.hood_back(c, f['hood'])
    if 'rings' in f:
        op.rings(c, f['rings'][0], f['rings'][1], bulk)
    if 'studs' in f:
        op.studs(c, f['studs'], bulk)
    if 'lines' in f:
        op.lines(c, f['lines'][0], f['lines'][1], bulk=bulk)
    for k in ('straps', 'straps2'):
        if k in f:
            a = f[k]
            op.leg_straps(c, a[0], a[1], a[2] if len(a) > 2 else None)
    if 'cargo_straps' in f:
        op.cargo_straps(c, f['cargo_straps'])
    if 'knee_guards' in f:
        op.knee_guards(c, f['knee_guards'])
    if 'cuffs' in f:
        for sd in 'LR':
            op.wrist_band(c, f['cuffs'], sd)
    if 'watch' in f:
        op.wrist_band(c, f['watch'], 'L', w=0.025, out=0.008, t=0.86)
    if 'necklace' in f:
        op.necklace(c, *f['necklace'])
    if 'wallet_chains' in f:
        op.wallet_chains(c, f['wallet_chains'])
    if 'belt' in f:
        op.belt(c, *f['belt'])
    for d in f.get('decals', []):
        op.chest_decal(c, d[0], d[1], y=d[2], ang=d[3], size=d[4], bulk=bulk)
    if 'drawstrings' in f:
        for p in ('drawstringL', 'drawstringR'):
            if c.has(p):
                c.add(tube(c.chain_pts(p), 0.005 * c.s, 5), f['drawstrings'], ['chest'] + c.chain_names(p))
    if 'rips' in f:
        for sd in 'LR':
            p = c.J('shin' + sd) + V(0, 0.05, -0.058) * c.s
            c.add(rounded_box(V(0.05, 0.03, 0.01) * c.s, 0.004 * c.s, center=p), f['rips'], ['thigh' + sd, 'shin' + sd])
    if 'shoulder_plate' in f:
        for sd in 'LR':
            a = c.J('arm' + sd)
            c.add(sphere(1.0, 10, 6, center=a + V(0, 0.03, 0) * c.s, scale=V(0.085, 0.045, 0.085) * c.s),
                  f['shoulder_plate'], ['chest', 'arm' + sd])
    if 'tank_letters' in f:  # stylised "杰诺" stroke block on the chest
        strokes = [(-0.05, 0.36, 0.05, 0.008), (-0.05, 0.33, 0.008, 0.06), (-0.05, 0.30, 0.04, 0.008),
                   (0.04, 0.37, 0.04, 0.008), (0.04, 0.33, 0.008, 0.05), (0.055, 0.31, 0.03, 0.008)]
        for x, y, w, h in strokes:
            p, _ = c.torso_point(y, np.arctan2(x, 0.11), out=0.003 * c.s)
            c.add(rounded_box(V(w, h, 0.006) * c.s, 0.002 * c.s, center=p), f['tank_letters'], ['chest'])
    if f.get('police'):
        police(c)


def police(c):
    s = c.s
    G = c.sk['G']
    soc = {n: (p, t) for n, p, t, r in rig_spec.sockets(c.sk)}

    def at(name):
        p, t = soc[name]
        return (G[p] @ np.r_[t, 1.0])[:3]
    for y, sgn in ((0.3, 1), (0.3, -1)):
        pass
    for ang in (0.0, np.pi):
        p, d = c.torso_point(0.30, ang, 1.0, out=0.02 * s)
        c.add(rounded_box(V(0.30, 0.30, 0.04) * s, 0.015 * s, center=p), 'vest', ['chest', 'hips'])
    badge = extrude(op.star(5) * 0.025 * s, 0.006 * s)
    c.add(badge.xf(T(*at('socket_police_badge')) @ op.Rx(-np.pi / 2)), 'gold', ['chest'])
    c.add(rounded_box(V(0.05, 0.08, 0.03) * s, 0.008 * s, center=at('socket_police_radio')), 'vest', ['chest'])
    c.add(sphere(0.012 * s, 6, 4, center=at('socket_police_radio') + V(0, 0.045, 0) * s), 'red', ['chest'])
    b = at('socket_baton')
    c.add(cylinder(0.016 * s, 0.016 * s, 0.5 * s, 8).xf(T(*(b + V(0.02 * s, -0.42 * s, 0)))), 'helmet', ['hips'])
    for sd in 'LR':
        a = c.J('arm' + sd)
        c.add(sphere(1.0, 10, 6, center=a + V(0, 0.03, 0) * s, scale=V(0.09, 0.05, 0.09) * s), 'vest', ['chest', 'arm' + sd])
        c.add(sphere(0.01 * s, 6, 4, center=a + V(0, 0.08, -0.03) * s), 'red', ['chest'])


def make_ctx(cid, cfg, props, chain_ids, quality=1.0, spec_id='chrom'):
    sk = rig_spec.skeleton(props)
    ch = rig_spec.chains(sk, chain_ids)
    cfg = dict(cfg)
    cfg['_mats'] = cfg['mats']
    c = Ctx(sk, ch, cfg, quality)
    c.chain_ids, c.spec_id = list(chain_ids), spec_id
    return c


def write_skinned(c, cid, path, title, include=None, kind='character'):
    mats = dict(COMMON, **c.cfg['mats'])
    g = GLB(cid, extras={"id": cid, "title": title, "pod": "pod3-character-gear", "kind": kind,
                         "rigSpec": "rigging-motion/skeleton-spec.json", "pose": "A-pose (arms 40deg), -Z forward, Y-up, metres",
                         "proportions": c.p, "scale": c.s, "specId": c.spec_id,
                         "chainTemplates": c.chain_ids, "secondaryChains": sorted(c.prefixes)})
    socks = rig_spec.sockets(c.sk)
    idx, joints, ibms, G = rig_spec.add_skeleton(g, c.sk, c.chains, socks)
    jindex = {n: i for i, n in enumerate(joints)}
    segs = rig_spec.segments(G, joints, c.chains)
    parts = []
    for mesh, key, cands in c.parts:
        if include and not include(key, cands):
            continue
        if key not in mats:
            raise KeyError("%s: material key %r missing" % (cid, key))
        hexc, kw = mats[key]
        mi = g.material("%s_%s" % (cid, key), hexc, **kw)
        mesh.joints, mesh.weights = rig_spec.weights_for(mesh.pos, cands, segs, jindex)
        parts.append((mesh, mi))
    mesh_i = g.add_mesh(cid + "_body", parts, skinned=True)
    skin = g.add_skin(cid + "_skin", [idx[n] for n in joints], ibms, idx["root"])
    g.node(cid + "_mesh", mesh=mesh_i, skin=skin, extras={"skinned": True})
    os.makedirs(os.path.dirname(path), exist_ok=True)
    size = g.write(path)
    return g.tri_count(), size


TRI_TARGET = {'character': 11500, 'hero_rider': 11500, 'npc': 5900}


def build_one(cid, cfg, path, spec_id=None, title=None, chain_ids=None, quality=0.9, kind='character'):
    entry = rig_spec.char_entry(spec_id or cid)
    props = cfg.get('props') or (entry or {}).get('proportions')
    chain_ids = chain_ids if chain_ids is not None else (entry or {}).get('secondaryChains', [])
    target = cfg.get('tri_target', TRI_TARGET.get(kind, 11500))
    Qv = 1.7
    while True:
        mesh_prims.QUALITY = Qv
        c = make_ctx(cid, cfg, props, chain_ids, 1.0, spec_id or cid)
        build_body(c)
        hair_parts.hair(c)
        hair_parts.headwear(c)
        features(c)
        n = sum(len(m.idx) for m, _, _ in c.parts)
        if n <= target or Qv < 0.3:
            break
        Qv *= max(0.8, min(0.97, (target / n) ** 0.6))
    tris, size = write_skinned(c, cid, path, title or cid, kind=kind)
    mesh_prims.QUALITY = 1.0
    print("  %-22s %6d tris  Q=%.2f %8d B  -> %s" % (cid, tris, Qv, size, os.path.relpath(path, rig_spec.ROOT)))
    return tris


def main(only=None):
    print("Building characters ->", MODELS)
    jobs = [('rider', RIDER, os.path.join(MODELS, 'rider.glb'), 'chrom', 'Hero rider (Chrom base rig, VISION Pod 3 outfit)',
             ['hair_spiky_fringe'], 'hero_rider')]
    for cid, cfg in ROSTER.items():
        jobs.append((cid, cfg, os.path.join(MODELS, 'characters', cid + '.glb'), cid, cid.title(), None, 'character'))
    for cid, cfg in NPCS.items():
        jobs.append((cid, cfg, os.path.join(MODELS, 'npcs', cid + '.glb'), cfg['spec_id'], cid, None, 'npc'))
    for cid, cfg, path, sid, title, chains, kind in jobs:
        if only and cid not in only:
            continue
        build_one(cid, cfg, path, sid, title, chains, kind=kind)
    link_game_assets()


def link_game_assets():
    """Game.cpp loads "Assets/rider.glb" relative to the run dir (code/ or code/build)."""
    for d in ("code/Assets", "code/build/Assets"):
        dst = os.path.join(rig_spec.ROOT, d)
        if not os.path.isdir(os.path.dirname(dst)):
            continue
        os.makedirs(dst, exist_ok=True)
        for name, target in (("rider.glb", "models/rider.glb"), ("characters", "models/characters")):
            p = os.path.join(dst, name)
            if os.path.islink(p):
                os.remove(p)
            if not os.path.exists(p):
                os.symlink(os.path.relpath(os.path.join(rig_spec.ROOT, target), dst), p)


if __name__ == "__main__":
    main(sys.argv[1:] or None)
