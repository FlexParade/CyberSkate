"""glb_builder.py - pure-Python glTF 2.0 binary (.glb) writer for CyberSkate.

Features: PBR metallicRoughness + emissive (KHR_materials_emissive_strength),
multi-material meshes, rigid node hierarchies (gear sockets) and skinned
meshes (JOINTS_0/WEIGHTS_0 + inverseBindMatrices). Re-exports mesh_prims so
callers can `from glb_builder import *`.
"""
import json
import struct
import numpy as np
from mesh_prims import *  # noqa: F401,F403  (sculpted primitive API)

INK = "#07090F"
F32, U8, U16, U32 = 5126, 5121, 5123, 5125
ARRAY_BUFFER, ELEMENT_ARRAY_BUFFER = 34962, 34963


def srgb_to_linear(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def hexcol(h):
    h = h.lstrip('#')
    return srgb_to_linear([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]).tolist()


class GLB:
    def __init__(self, name, extras=None):
        self.name = name
        self.extras = extras or {}
        self.nodes, self.meshes, self.materials, self.skins = [], [], [], []
        self.accessors, self.views = [], []
        self.bin = bytearray()
        self.roots, self._mat = [], {}
        self.uses_strength = False

    # ------------------------------------------------------------ materials
    def material(self, name, color, metal=0.05, rough=0.7, emissive=None, strength=1.0,
                 double=False, outline=True):
        if name in self._mat:
            return self._mat[name]
        pbr = {"baseColorFactor": hexcol(color) + [1.0], "metallicFactor": float(metal),
               "roughnessFactor": float(rough)}
        m = {"name": name, "pbrMetallicRoughness": pbr,
             "extras": {"baseColorHex": color, "inkOutline": INK if outline else None,
                        "outlineScale": 1.055 if outline else 0.0, "celShade": True}}
        if emissive:
            m["emissiveFactor"] = hexcol(emissive)
            m["extras"]["emissiveHex"] = emissive
            if strength != 1.0:
                m.setdefault("extensions", {})["KHR_materials_emissive_strength"] = {
                    "emissiveStrength": float(strength)}
                self.uses_strength = True
        if double:
            m["doubleSided"] = True
        self.materials.append(m)
        self._mat[name] = len(self.materials) - 1
        return self._mat[name]

    # ------------------------------------------------------------ nodes
    def node(self, name, t=None, r=None, s=None, parent=None, mesh=None, skin=None, extras=None):
        n = {"name": name}
        if t is not None and np.any(np.abs(t) > 0):
            n["translation"] = [round(float(v), 6) for v in t]
        if r is not None and not np.allclose(r, (0, 0, 0, 1)):
            n["rotation"] = [float(v) for v in r]
        if s is not None and not np.allclose(s, 1):
            n["scale"] = [float(v) for v in s]
        if mesh is not None:
            n["mesh"] = mesh
        if skin is not None:
            n["skin"] = skin
        if extras:
            n["extras"] = extras
        self.nodes.append(n)
        i = len(self.nodes) - 1
        if parent is None:
            self.roots.append(i)
        else:
            self.nodes[parent].setdefault("children", []).append(i)
        return i

    # ------------------------------------------------------------ buffers
    def _view(self, data, target=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        v = {"buffer": 0, "byteOffset": len(self.bin), "byteLength": len(data)}
        if target:
            v["target"] = target
        self.bin += data
        self.views.append(v)
        return len(self.views) - 1

    def _acc(self, arr, ctype, typ, target=None, minmax=False):
        arr = np.ascontiguousarray(arr)
        a = {"bufferView": self._view(arr.tobytes(), target), "componentType": ctype,
             "count": int(arr.shape[0]), "type": typ}
        if minmax:
            a["min"] = [float(x) for x in arr.reshape(arr.shape[0], -1).min(0)]
            a["max"] = [float(x) for x in arr.reshape(arr.shape[0], -1).max(0)]
        self.accessors.append(a)
        return len(self.accessors) - 1

    def add_mesh(self, name, parts, skinned=False):
        """parts: list of (Mesh, material_index). Groups by material -> one primitive each."""
        groups = {}
        for m, mat in parts:
            if m is not None and len(m.idx):
                groups.setdefault(mat, []).append(m)
        prims = []
        for mat, ms in groups.items():
            g = merge(ms)
            if skinned:
                g.joints = np.vstack([m.joints for m in ms])
                g.weights = np.vstack([m.weights for m in ms])
            attrs = {"POSITION": self._acc(g.pos.astype(np.float32), F32, "VEC3", ARRAY_BUFFER, True),
                     "NORMAL": self._acc(g.nrm.astype(np.float32), F32, "VEC3", ARRAY_BUFFER),
                     "TEXCOORD_0": self._acc(g.uv.astype(np.float32), F32, "VEC2", ARRAY_BUFFER)}
            if skinned:
                jt = U8 if g.joints.max() < 256 else U16
                attrs["JOINTS_0"] = self._acc(g.joints.astype(np.uint8 if jt == U8 else np.uint16),
                                              jt, "VEC4", ARRAY_BUFFER)
                attrs["WEIGHTS_0"] = self._acc(g.weights.astype(np.float32), F32, "VEC4", ARRAY_BUFFER)
            big = len(g.pos) > 65535
            ind = g.idx.astype(np.uint32 if big else np.uint16).ravel()
            prims.append({"attributes": attrs, "material": mat, "mode": 4,
                          "indices": self._acc(ind, U32 if big else U16, "SCALAR", ELEMENT_ARRAY_BUFFER)})
        self.meshes.append({"name": name, "primitives": prims})
        return len(self.meshes) - 1

    def add_skin(self, name, joints, ibms, skeleton):
        acc = self._acc(np.asarray([m.T.ravel() for m in ibms], np.float32), F32, "MAT4")
        self.skins.append({"name": name, "joints": joints, "inverseBindMatrices": acc,
                           "skeleton": skeleton})
        return len(self.skins) - 1

    # ------------------------------------------------------------ output
    def tri_count(self):
        return sum(self.accessors[p["indices"]]["count"] // 3 for m in self.meshes for p in m["primitives"])

    def write(self, path):
        doc = {"asset": {"version": "2.0", "generator": "CyberSkate glb_builder.py (Pod 3 Character & Gear)",
                         "extras": self.extras},
               "scene": 0, "scenes": [{"name": self.name, "nodes": self.roots}],
               "nodes": self.nodes, "meshes": self.meshes, "materials": self.materials,
               "accessors": self.accessors, "bufferViews": self.views,
               "buffers": [{"byteLength": 0}]}
        if self.skins:
            doc["skins"] = self.skins
        if self.uses_strength:
            doc["extensionsUsed"] = ["KHR_materials_emissive_strength"]
        while len(self.bin) % 4:
            self.bin.append(0)
        doc["buffers"][0]["byteLength"] = len(self.bin)
        js = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
        js += b" " * ((4 - len(js) % 4) % 4)
        total = 12 + 8 + len(js) + 8 + len(self.bin)
        with open(path, "wb") as f:
            f.write(struct.pack("<4sII", b"glTF", 2, total))
            f.write(struct.pack("<I4s", len(js), b"JSON")); f.write(js)
            f.write(struct.pack("<I4s", len(self.bin), b"BIN\x00")); f.write(bytes(self.bin))
        return total
