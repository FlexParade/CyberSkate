"""rig_spec.py - reads rigging-motion/skeleton-spec.json and produces per-character
bind skeletons (bones, secondary chains, sockets), glTF skin data and skin weights.
Shared by build_characters.py, build_gear.py and validate_models.py so the meshes
and the validator use one source of truth.
"""
import json
import os
import numpy as np

ROOT = "/workspace/CyberSkate"
SPEC_PATH = os.path.join(ROOT, "rigging-motion/skeleton-spec.json")
_SPEC = None
LEG = ("thighL", "shinL", "shoeL", "thighR", "shinR", "shoeR")
ARM = ("forearmL", "handL", "forearmR", "handR", "forearmTwistL", "forearmTwistR",
       "fingersL", "thumbL", "fingersR", "thumbR")
HEAD_KIDS = {"head"}
BASE_PROPS = {"heightM": 1.75, "shoulderWidth": 1, "hipWidth": 1, "armLength": 1, "legLength": 1, "headScale": 1}
# Segment tail per bone, used for distance-based skin weighting.
TAIL = {"hips": "chest", "chest": "head", "armL": "forearmL", "forearmL": "handL", "handL": "fingersL",
        "armR": "forearmR", "forearmR": "handR", "handR": "fingersR", "thighL": "shinL", "shinL": "shoeL",
        "shoeL": "toeL", "thighR": "shinR", "shinR": "shoeR", "shoeR": "toeR"}


def spec():
    global _SPEC
    if _SPEC is None:
        with open(SPEC_PATH) as f:
            _SPEC = json.load(f)
    return _SPEC


def char_entry(cid):
    for c in spec()["characters"] + spec()["npcVariants"]:
        if c["id"] == cid:
            return c
    return None


# ---------------------------------------------------------------- quaternion math
def qmat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def trs(t, q=(0, 0, 0, 1)):
    M = np.eye(4)
    M[:3, :3] = qmat(q)
    M[:3, 3] = t
    return M


# ---------------------------------------------------------------- skeleton
def scale_factor(p):
    hips_y = 0.06 + 0.02 + (0.385 + 0.355) * p["legLength"]
    raw = hips_y + 0.13 + 0.46 + 0.34 * p["headScale"]
    return p["heightM"] / raw


def scaled_translation(name, t, p, s):
    t = np.array(t, float)
    if name == "hips":
        t[1] = 0.06 + 0.02 + (0.385 + 0.355) * p["legLength"]
    elif name in ("shinL", "shinR", "shoeL", "shoeR"):
        t[1] *= p["legLength"]
    elif name in ("armL", "armR"):
        t[0] *= p["shoulderWidth"]
    elif name in ("thighL", "thighR"):
        t[0] *= p["hipWidth"]
    elif name in ARM:
        t *= p["armLength"]
    return t * s


def skeleton(props=None):
    """Return dict with ordered bones [(name,parent,t,r)], globals {name: 4x4}, s, hs."""
    p = dict(BASE_PROPS, **(props or {}))
    s = scale_factor(p)
    bones, G = [], {}
    for b in spec()["bones"]:
        t = scaled_translation(b["name"], b["translation"], p, s)
        bones.append((b["name"], b["parent"], t, list(b["rotation"])))
        L = trs(t, b["rotation"])
        G[b["name"]] = L if b["parent"] is None else G[b["parent"]] @ L
    return {"props": p, "s": s, "hs": p["headScale"], "bones": bones, "G": G}


def pos(sk, name):
    return sk["G"][name][:3, 3].copy()


def socket_scale(sk, parent):
    return sk["s"] * (sk["hs"] if parent == "head" else 1.0)


def sockets(sk, names=None):
    out = []
    for so in spec()["sockets"]:
        if names is None or so["name"] in names:
            t = np.array(so["translation"], float) * socket_scale(sk, so["parent"])
            out.append((so["name"], so["parent"], t, so.get("rotation", [0, 0, 0, 1])))
    return out


def chains(sk, template_ids):
    """Secondary chain joints: list of (name, parent, local_t, global_pos, prefix)."""
    tmpl = {t["id"]: t for t in spec()["secondaryChainTemplates"]}
    out, seen = [], set()
    for tid in template_ids:
        for c in tmpl.get(tid, {"chains": []})["chains"]:
            if c["prefix"] in seen:
                continue
            seen.add(c["prefix"])
            k = socket_scale(sk, c["parent"])
            d = np.array(c["dir"], float); d /= np.linalg.norm(d)
            step = d * c["segmentLength"] * k
            par, g = c["parent"], pos(sk, c["parent"]) + np.array(c["start"]) * k
            for i in range(c["count"]):
                name = "%s%02d" % (c["prefix"], i + 1)
                lt = np.array(c["start"]) * k if i == 0 else step
                if i > 0:
                    g = g + step
                out.append((name, par, lt, g.copy(), c["prefix"], step))
                par = name
    return out


def chain_points(chain_list, prefix, extra=1):
    pts = [c[3] for c in chain_list if c[4] == prefix]
    step = [c[5] for c in chain_list if c[4] == prefix]
    for _ in range(extra):
        pts.append(pts[-1] + step[-1])
    return np.array(pts)


def add_skeleton(glb, sk, chain_list, socket_list):
    """Create bone/chain/socket nodes. Returns (name->node, joint_names, ibms)."""
    idx = {}
    for name, parent, t, r in sk["bones"]:
        idx[name] = glb.node(name, t, r, parent=None if parent is None else idx[parent],
                             extras={"bone": True})
    G = dict(sk["G"])
    for name, parent, lt, g, prefix, _ in chain_list:
        idx[name] = glb.node(name, lt, parent=idx[parent], extras={"secondaryChain": prefix})
        G[name] = G[parent] @ trs(lt)
    for name, parent, t, r in socket_list:
        idx[name] = glb.node(name, t, r, parent=idx[parent], extras={"socket": True})
    joint_names = [b[0] for b in sk["bones"]] + [c[0] for c in chain_list]
    ibms = [np.linalg.inv(G[n]) for n in joint_names]
    return idx, joint_names, ibms, G


# ---------------------------------------------------------------- skin weights
def segments(G, names, chain_list=()):
    segs = {}
    for n in names:
        if n in TAIL and TAIL[n] in G:
            segs[n] = (G[n][:3, 3], G[TAIL[n]][:3, 3])
        elif n == "head":
            a = G[n][:3, 3]; segs[n] = (a, a + (0, 0.3, 0))
        elif n == "root":
            continue
        else:
            ch = [c for c in chain_list if c[0] == n]
            if ch:
                a = ch[0][3]; segs[n] = (a, a + ch[0][5])
            elif n in G:
                a = G[n][:3, 3]; segs[n] = (a, a + (0, 0.01, 0))
    return segs


def weights_for(verts, cand, segs, joint_index, power=5.0, eps=1e-3):
    names = [c for c in cand if c in segs]
    A = np.array([segs[n][0] for n in names]); B = np.array([segs[n][1] for n in names])
    ab = B - A
    t = np.einsum('vsk,sk->vs', verts[:, None] - A[None], ab) / np.maximum((ab * ab).sum(1), 1e-12)
    t = np.clip(t, 0, 1)
    d = np.linalg.norm(verts[:, None] - (A[None] + t[..., None] * ab[None]), axis=2)
    k = min(4, len(names))
    order = np.argsort(d, axis=1)[:, :k]
    dd = np.take_along_axis(d, order, 1)
    w = 1.0 / (dd + 0.004) ** power
    w /= w.sum(1, keepdims=True)
    w[w < eps * 10] = 0.0
    w /= w.sum(1, keepdims=True)
    J = np.zeros((len(verts), 4), np.int64); W = np.zeros((len(verts), 4))
    lut = np.array([joint_index[n] for n in names])
    J[:, :k] = lut[order]; W[:, :k] = w
    W[W == 0] = 0.0
    J[W == 0] = 0
    return J, W
