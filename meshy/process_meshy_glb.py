#!/usr/bin/env python3
"""
CyberSkate Meshy Image-to-3D GLB Post-Processing & Validation Pipeline.

Validates incoming Meshy glTF 2.0 (.glb) exports, normalizes world-space scale
and pivot (Y-up, feet at Y=0, centered X/Z, height matched to skeleton-spec.json),
verifies PBR/cel-shading material & embedded texture compatibility, strips metadata
bloat, checks triangle budgets, backs up procedural meshes once, writes normalized
GLBs into /workspace/CyberSkate/models/, and atomically updates manifests.

Usage:
  python3 /workspace/CyberSkate/meshy/process_meshy_glb.py [options]
  python3 /workspace/CyberSkate/meshy/process_meshy_glb.py --input /workspace/CyberSkate/meshy/outputs/
  python3 /workspace/CyberSkate/meshy/process_meshy_glb.py --file /path/to/chrom.glb --dry-run
"""

from __future__ import annotations

import argparse
import base64
import datetime
import io
import json
import math
import os
import re
import shutil
import struct
import sys
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from PIL import Image

WORKSPACE_ROOT = Path("/workspace/CyberSkate")
DEFAULT_INPUT_DIR = WORKSPACE_ROOT / "meshy" / "outputs"
MODELS_ROOT = WORKSPACE_ROOT / "models"
BACKUP_ROOT = MODELS_ROOT / "_procedural_backup"
SKELETON_SPEC_PATH = WORKSPACE_ROOT / "rigging-motion" / "skeleton-spec.json"
CG_MANIFEST_PATH = MODELS_ROOT / "character_gear_manifest.json"
MODEL_MANIFEST_PATH = MODELS_ROOT / "model_manifest.json"

GLB_MAGIC = b"glTF"
CHUNK_JSON = 0x4E4F534A
CHUNK_BIN = 0x004E4942

CORE_RIDERS = {
    "chrom", "jinx", "razor", "vex", "witch", "kira",
    "volt", "blaze", "talia", "inferno", "luna", "zeno",
}

RIVAL_CREW_SLUGS = {
    "neon_phantoms", "iron_tide", "volt_vandals", "sky_reapers",
    "metro_ghosts", "chrome_vipers", "solar_kings", "frost_bite",
    "crimson_shoguns", "pixel_punkz", "venom_drift", "starlight_divas",
    "rust_jackals", "bass_breakers", "cyber_monks", "apex_predators",
    "glitch_witches", "night_owls", "turbo_kitsune", "zero_gravity",
}

RIVAL_HEIGHT_OVERRIDES = {
    "iron_tide": 1.92,       # Dockyard cyber-arm titan
    "apex_predators": 1.84,
    "solar_kings": 1.82,
    "crimson_shoguns": 1.82,
    "rust_jackals": 1.80,
    "bass_breakers": 1.80,
    "starlight_divas": 1.70,
    "glitch_witches": 1.68,
    "turbo_kitsune": 1.68,
    "pixel_punkz": 1.70,
}

COMPONENT_DTYPE = {
    5120: np.int8,
    5121: np.uint8,
    5122: np.int16,
    5123: np.uint16,
    5125: np.uint32,
    5126: np.float32,
}

TYPE_COMPONENTS = {
    "SCALAR": 1,
    "VEC2": 2,
    "VEC3": 3,
    "VEC4": 4,
    "MAT2": 4,
    "MAT3": 9,
    "MAT4": 16,
}


def load_skeleton_heights() -> Dict[str, float]:
    heights: Dict[str, float] = {}
    if SKELETON_SPEC_PATH.exists():
        try:
            spec = json.loads(SKELETON_SPEC_PATH.read_text(encoding="utf-8"))
            for ch in spec.get("characters", []):
                cid = str(ch.get("id", "")).lower()
                h = ch.get("proportions", {}).get("heightM")
                if cid and isinstance(h, (int, float)):
                    heights[cid] = float(h)
        except Exception as exc:
            print(f"[WARN] Could not parse {SKELETON_SPEC_PATH}: {exc}", file=sys.stderr)
    return heights


def classify_asset(filepath: Path, skel_heights: Dict[str, float]) -> Dict[str, Any]:
    """Map an incoming Meshy GLB filename to its CyberSkate asset metadata."""
    stem = filepath.stem.lower()
    # Strip common Meshy/crop suffixes
    clean = re.sub(r"(_clean|_meshy|_v\d+|_raw|_textured|_rigged)$", "", stem)
    clean = re.sub(r"^(npc_rival_|rival_\d+_|rival_)", "", clean)

    if clean in CORE_RIDERS or stem in CORE_RIDERS:
        cid = clean if clean in CORE_RIDERS else stem
        return {
            "id": cid,
            "kind": "character",
            "category": "character",
            "pod": "pod3-character-gear",
            "target_height_m": skel_heights.get(cid, 1.75),
            "budget_soft": 12000,
            "budget_hard": 25000,
            "rel_path": f"characters/{cid}.glb",
            "update_cg_manifest": True,
        }

    # Check rival crew leader / member
    role = "leader"
    slug = clean
    if slug.endswith("_leader"):
        role = "leader"
        slug = slug[:-len("_leader")]
    elif slug.endswith("_member") or slug.endswith("_grunt"):
        role = "member"
        slug = re.sub(r"_(member|grunt)$", "", slug)

    if slug in RIVAL_CREW_SLUGS:
        aid = f"npc_rival_{slug}_{role}"
        target_h = RIVAL_HEIGHT_OVERRIDES.get(slug, 1.78) if role == "leader" else 1.75
        budget = 6000 if role == "leader" else 4000
        return {
            "id": aid,
            "faction": slug,
            "role": role,
            "kind": "rival_npc",
            "category": f"rival_{role}",
            "pod": "pod3-characters-rivals",
            "target_height_m": target_h,
            "budget_soft": budget,
            "budget_hard": budget,
            "rel_path": f"npcs/{aid}.glb",
            "update_cg_manifest": False,
        }

    # Fallback generic character/prop
    return {
        "id": clean or stem,
        "kind": "unknown",
        "category": "character",
        "pod": "pod3-character-gear",
        "target_height_m": 1.75,
        "budget_soft": 12000,
        "budget_hard": 25000,
        "rel_path": f"characters/{clean or stem}.glb",
        "update_cg_manifest": False,
    }


def parse_glb(data: bytes) -> Tuple[Dict[str, Any], bytes, List[str]]:
    """Parse and strictly validate a glTF 2.0 binary (.glb)."""
    errors: List[str] = []
    if len(data) < 12:
        raise ValueError(f"File too short ({len(data)} bytes) to be a valid GLB")

    magic, version, total_length = struct.unpack_from("<4sII", data, 0)
    if magic != GLB_MAGIC:
        raise ValueError(f"Invalid GLB magic: {magic!r} (expected b'glTF')")
    if version != 2:
        raise ValueError(f"Unsupported glTF version: {version} (expected 2)")
    if total_length != len(data):
        errors.append(f"Header length {total_length} != actual file size {len(data)}")
    if total_length % 4 != 0:
        errors.append(f"Total GLB length {total_length} is not 4-byte aligned")

    offset = 12
    gltf: Optional[Dict[str, Any]] = None
    bin_chunk = b""
    chunk_idx = 0

    while offset < len(data):
        if offset + 8 > len(data):
            raise ValueError(f"Truncated chunk header at byte {offset}")
        chunk_len, chunk_type = struct.unpack_from("<II", data, offset)
        offset += 8
        if chunk_len % 4 != 0:
            errors.append(f"Chunk {chunk_idx} length {chunk_len} is not 4-byte aligned")
        if offset + chunk_len > len(data):
            raise ValueError(f"Chunk {chunk_idx} overflows file bounds")
        chunk_bytes = data[offset:offset + chunk_len]
        offset += chunk_len

        if chunk_idx == 0:
            if chunk_type != CHUNK_JSON:
                raise ValueError(f"First chunk must be JSON (0x4E4F534A), got 0x{chunk_type:08X}")
            gltf = json.loads(chunk_bytes.decode("utf-8"))
        elif chunk_type == CHUNK_BIN:
            bin_chunk = chunk_bytes
        chunk_idx += 1

    if gltf is None:
        raise ValueError("Missing JSON chunk in GLB")

    asset_ver = str(gltf.get("asset", {}).get("version", ""))
    if not asset_ver.startswith("2."):
        errors.append(f"Unexpected asset.version: {asset_ver!r}")

    return gltf, bin_chunk, errors


def pack_glb(gltf: Dict[str, Any], bin_chunk: bytes) -> bytes:
    """Serialize glTF JSON + BIN buffer into a strictly 4-byte aligned GLB."""
    json_bytes = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    json_pad = (4 - (len(json_bytes) % 4)) % 4
    json_bytes += b" " * json_pad

    has_bin = len(bin_chunk) > 0
    if has_bin:
        bin_pad = (4 - (len(bin_chunk) % 4)) % 4
        bin_padded = bin_chunk + (b"\x00" * bin_pad)
    else:
        bin_padded = b""

    total_len = 12 + 8 + len(json_bytes) + (8 + len(bin_padded) if has_bin else 0)
    out = bytearray()
    out += struct.pack("<4sII", GLB_MAGIC, 2, total_len)
    out += struct.pack("<II", len(json_bytes), CHUNK_JSON)
    out += json_bytes
    if has_bin:
        out += struct.pack("<II", len(bin_padded), CHUNK_BIN)
        out += bin_padded
    return bytes(out)


def read_accessor(gltf: Dict[str, Any], bin_chunk: bytes, acc_idx: int) -> np.ndarray:
    """Decode a glTF accessor into a numpy array of shape (count, num_components) or (count,)."""
    acc = gltf["accessors"][acc_idx]
    count = int(acc["count"])
    comp_type = int(acc["componentType"])
    dtype = np.dtype(COMPONENT_DTYPE[comp_type]).newbyteorder("<")
    ncomp = TYPE_COMPONENTS[acc["type"]]

    if "bufferView" not in acc:
        arr = np.zeros((count, ncomp), dtype=dtype)
        return arr[:, 0] if ncomp == 1 else arr

    bv = gltf["bufferViews"][acc["bufferView"]]
    bv_offset = int(bv.get("byteOffset", 0))
    acc_offset = int(acc.get("byteOffset", 0))
    start = bv_offset + acc_offset
    elem_bytes = dtype.itemsize * ncomp
    stride = int(bv.get("byteStride", 0)) or elem_bytes

    if stride == elem_bytes:
        arr = np.frombuffer(bin_chunk, dtype=dtype, count=count * ncomp, offset=start).reshape(count, ncomp)
    else:
        raw = np.frombuffer(bin_chunk, dtype=np.uint8, count=stride * (count - 1) + elem_bytes, offset=start)
        rows = np.lib.stride_tricks.as_strided(raw, shape=(count, elem_bytes), strides=(stride, 1))
        arr = np.ascontiguousarray(rows).view(dtype).reshape(count, ncomp)

    return arr[:, 0] if ncomp == 1 else arr


def node_local_matrix(node: Dict[str, Any]) -> np.ndarray:
    """Compute 4x4 column-major-compatible transform matrix (applied as M @ v) for a glTF node."""
    if "matrix" in node:
        # glTF stores matrices in column-major order
        return np.array(node["matrix"], dtype=np.float64).reshape(4, 4, order="F")

    t = np.array(node.get("translation", [0.0, 0.0, 0.0]), dtype=np.float64)
    q = np.array(node.get("rotation", [0.0, 0.0, 0.0, 1.0]), dtype=np.float64)  # x, y, z, w
    s = np.array(node.get("scale", [1.0, 1.0, 1.0]), dtype=np.float64)

    x, y, z, w = q
    n = math.sqrt(x * x + y * y + z * z + w * w)
    if n > 0:
        x, y, z, w = x / n, y / n, z / n, w / n

    rot = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w),     2 * (x * z + y * w),     0.0],
        [2 * (x * y + z * w),     1 - 2 * (x * x + z * z), 2 * (y * z - x * w),     0.0],
        [2 * (x * z - y * w),     2 * (y * z + x * w),     1 - 2 * (x * x + y * y), 0.0],
        [0.0,                     0.0,                     0.0,                     1.0],
    ], dtype=np.float64)

    scale_m = np.diag([s[0], s[1], s[2], 1.0])
    trans_m = np.eye(4, dtype=np.float64)
    trans_m[:3, 3] = t
    return trans_m @ rot @ scale_m


def compute_scene_geometry_stats(gltf: Dict[str, Any], bin_chunk: bytes) -> Dict[str, Any]:
    """Traverse active scene, validate vertices/normals for NaN/Inf, count tris, and compute world bbox."""
    nodes = gltf.get("nodes", [])
    meshes = gltf.get("meshes", [])
    scenes = gltf.get("scenes", [])
    scene_idx = int(gltf.get("scene", 0)) if scenes else -1
    root_nodes = scenes[scene_idx].get("nodes", []) if (0 <= scene_idx < len(scenes)) else list(range(len(nodes)))

    world_min = np.array([np.inf, np.inf, np.inf], dtype=np.float64)
    world_max = np.array([-np.inf, -np.inf, -np.inf], dtype=np.float64)
    total_verts = 0
    total_tris = 0
    nan_inf_count = 0
    mesh_instances = 0

    def visit(n_idx: int, parent_m: np.ndarray) -> None:
        nonlocal world_min, world_max, total_verts, total_tris, nan_inf_count, mesh_instances
        node = nodes[n_idx]
        m = parent_m @ node_local_matrix(node)
        if "mesh" in node:
            mesh_instances += 1
            mesh = meshes[node["mesh"]]
            for prim in mesh.get("primitives", []):
                attrs = prim.get("attributes", {})
                if "POSITION" not in attrs:
                    continue
                pos = read_accessor(gltf, bin_chunk, attrs["POSITION"]).astype(np.float64)
                if not np.all(np.isfinite(pos)):
                    nan_inf_count += int(np.sum(~np.isfinite(pos)))
                total_verts += len(pos)

                if "NORMAL" in attrs:
                    nrm = read_accessor(gltf, bin_chunk, attrs["NORMAL"]).astype(np.float64)
                    if not np.all(np.isfinite(nrm)):
                        nan_inf_count += int(np.sum(~np.isfinite(nrm)))

                mode = int(prim.get("mode", 4))
                if "indices" in prim:
                    idx_count = int(gltf["accessors"][prim["indices"]]["count"])
                else:
                    idx_count = len(pos)

                if mode == 4:
                    total_tris += idx_count // 3
                elif mode in (5, 6):
                    total_tris += max(0, idx_count - 2)

                # Transform positions to world space: (M[:3,:3] @ pos.T).T + M[:3,3]
                finite_pos = pos[np.all(np.isfinite(pos), axis=1)]
                if len(finite_pos) > 0:
                    wpos = finite_pos @ m[:3, :3].T + m[:3, 3]
                    world_min = np.minimum(world_min, wpos.min(axis=0))
                    world_max = np.maximum(world_max, wpos.max(axis=0))

        for child in node.get("children", []):
            visit(child, m)

    ident = np.eye(4, dtype=np.float64)
    for rn in root_nodes:
        visit(rn, ident)

    if not np.all(np.isfinite(world_min)):
        world_min = np.zeros(3, dtype=np.float64)
        world_max = np.zeros(3, dtype=np.float64)

    return {
        "vertices": total_verts,
        "triangles": total_tris,
        "mesh_instances": mesh_instances,
        "nan_inf_values": nan_inf_count,
        "bbox_min": world_min,
        "bbox_max": world_max,
        "bbox_size": world_max - world_min,
        "skinned": len(gltf.get("skins", [])) > 0,
        "skin_count": len(gltf.get("skins", [])),
        "animation_count": len(gltf.get("animations", [])),
    }


def normalize_scene_root(
    gltf: Dict[str, Any],
    bbox_min: np.ndarray,
    bbox_max: np.ndarray,
    target_height_m: float,
    flip_z: bool = False,
) -> Dict[str, Any]:
    """
    Wrap active scene root nodes under a clean 'MeshyNormalizedRoot' node so that:
      - Total height == target_height_m
      - Feet rest at Y = 0.0
      - X and Z bounding-box center is at (0, 0)
      - Optionally rotated 180 deg around Y if flip_z is True (to face -Z)
    Preserves all embedded skinning, joints, animations, and UVs.
    """
    cur_h = float(bbox_max[1] - bbox_min[1])
    if cur_h <= 1e-6:
        raise ValueError(f"Degenerate mesh height ({cur_h}); cannot normalize scale")

    scale = target_height_m / cur_h
    cx = float(0.5 * (bbox_min[0] + bbox_max[0]))
    cz = float(0.5 * (bbox_min[2] + bbox_max[2]))
    min_y = float(bbox_min[1])

    if flip_z:
        # 180 deg around Y maps (x, y, z) -> (-x, y, -z)
        rotation = [0.0, 1.0, 0.0, 0.0]
        translation = [round(cx * scale, 6), round(-min_y * scale, 6), round(cz * scale, 6)]
    else:
        rotation = [0.0, 0.0, 0.0, 1.0]
        translation = [round(-cx * scale, 6), round(-min_y * scale, 6), round(-cz * scale, 6)]

    # Check if already normalized within 0.5mm and no flip needed
    already_norm = (
        not flip_z
        and abs(cur_h - target_height_m) < 0.0005
        and abs(min_y) < 0.0005
        and abs(cx) < 0.0005
        and abs(cz) < 0.0005
    )

    if already_norm:
        return {
            "applied": False,
            "scale_factor": 1.0,
            "translation": [0.0, 0.0, 0.0],
            "rotation": [0.0, 0.0, 0.0, 1.0],
        }

    scenes = gltf.setdefault("scenes", [{"nodes": []}])
    scene_idx = int(gltf.get("scene", 0))
    scene = scenes[scene_idx]
    existing_roots = list(scene.get("nodes", []))
    nodes = gltf.setdefault("nodes", [])

    norm_node: Dict[str, Any] = {
        "name": "MeshyNormalizedRoot",
        "children": existing_roots,
        "translation": translation,
        "scale": [round(scale, 6), round(scale, 6), round(scale, 6)],
    }
    if flip_z:
        norm_node["rotation"] = rotation

    new_idx = len(nodes)
    nodes.append(norm_node)
    scene["nodes"] = [new_idx]

    return {
        "applied": True,
        "scale_factor": round(scale, 6),
        "translation": translation,
        "rotation": rotation,
    }


def inspect_and_fix_materials_textures(gltf: Dict[str, Any], bin_chunk: bytes) -> Dict[str, Any]:
    """Verify PBR / cel-shading compatibility, clamp safe defaults, and report embedded textures."""
    warnings: List[str] = []
    mat_summaries: List[Dict[str, Any]] = []
    materials = gltf.get("materials", [])

    for i, mat in enumerate(materials):
        name = mat.get("name") or f"material_{i}"
        pbr = mat.setdefault("pbrMetallicRoughness", {})

        has_base_tex = "baseColorTexture" in pbr
        has_mr_tex = "metallicRoughnessTexture" in pbr
        has_norm_tex = "normalTexture" in mat
        has_emissive_tex = "emissiveTexture" in mat

        if not has_base_tex and "baseColorFactor" not in pbr:
            pbr["baseColorFactor"] = [1.0, 1.0, 1.0, 1.0]
            warnings.append(f"Material '{name}': missing baseColorTexture and baseColorFactor; defaulted to white")
        elif not has_base_tex:
            warnings.append(f"Material '{name}': no baseColorTexture (flat factor only)")

        if "metallicFactor" not in pbr:
            pbr["metallicFactor"] = 1.0 if has_mr_tex else 0.0
        else:
            pbr["metallicFactor"] = float(max(0.0, min(1.0, pbr["metallicFactor"])))

        if "roughnessFactor" not in pbr:
            pbr["roughnessFactor"] = 1.0 if has_mr_tex else 0.85
        else:
            pbr["roughnessFactor"] = float(max(0.0, min(1.0, pbr["roughnessFactor"])))

        if not has_mr_tex and pbr["roughnessFactor"] < 0.25:
            warnings.append(
                f"Material '{name}': overly glossy (roughnessFactor={pbr['roughnessFactor']:.2f}) for cel-shaded aesthetic"
            )

        mat_summaries.append({
            "name": name,
            "baseColorTexture": has_base_tex,
            "metallicRoughnessTexture": has_mr_tex,
            "normalTexture": has_norm_tex,
            "emissiveTexture": has_emissive_tex,
            "metallicFactor": round(pbr["metallicFactor"], 3),
            "roughnessFactor": round(pbr["roughnessFactor"], 3),
            "alphaMode": mat.get("alphaMode", "OPAQUE"),
            "doubleSided": bool(mat.get("doubleSided", False)),
        })

    # Inspect embedded images
    tex_reports: List[Dict[str, Any]] = []
    total_tex_bytes = 0
    for i, img_def in enumerate(gltf.get("images", [])):
        raw_bytes = b""
        mime = img_def.get("mimeType", "unknown")
        if "bufferView" in img_def:
            bv = gltf["bufferViews"][img_def["bufferView"]]
            off = int(bv.get("byteOffset", 0))
            length = int(bv["byteLength"])
            raw_bytes = bin_chunk[off:off + length]
        elif "uri" in img_def and str(img_def["uri"]).startswith("data:"):
            header, b64 = str(img_def["uri"]).split(",", 1)
            mime = header.split(";")[0].replace("data:", "")
            raw_bytes = base64.b64decode(b64)

        total_tex_bytes += len(raw_bytes)
        w, h, fmt = 0, 0, mime
        if raw_bytes:
            try:
                with Image.open(io.BytesIO(raw_bytes)) as pil_im:
                    w, h = pil_im.size
                    fmt = pil_im.format or mime
            except Exception as exc:
                warnings.append(f"Image {i}: failed to decode ({exc})")
        tex_reports.append({
            "index": i,
            "name": img_def.get("name") or f"image_{i}",
            "format": fmt,
            "width": w,
            "height": h,
            "bytes": len(raw_bytes),
        })

    return {
        "material_count": len(materials),
        "materials": mat_summaries,
        "texture_count": len(tex_reports),
        "textures": tex_reports,
        "total_texture_bytes": total_tex_bytes,
        "warnings": warnings,
    }


# ---------------------------------------------------------------------------
# v2: high-poly decimation (meshoptimizer simplifyWithAttributes via Node worker),
#     texture resizing, buffer compaction, rig:meshy handoff
# ---------------------------------------------------------------------------
MESHY_DIR = WORKSPACE_ROOT / "meshy"
PROCESSED_DIR = MESHY_DIR / "processed"
RIGGING_DIR = WORKSPACE_ROOT / "rigging-motion"
MESHOPT_WORKER = MESHY_DIR / "tools" / "meshopt_simplify.mjs"
GLTF_VALIDATOR_DIR = RIGGING_DIR / "node_modules" / "gltf-validator"


def _decode_accessor_float(gltf, bin_chunk, acc_idx):
    """Decode any accessor (incl. normalized integer UVs/colors) to float32 (count, ncomp)."""
    acc = gltf["accessors"][acc_idx]
    raw = read_accessor(gltf, bin_chunk, acc_idx)
    if raw.ndim == 1:
        raw = raw[:, None]
    arr = raw.astype(np.float32)
    if acc.get("normalized"):
        ct = acc["componentType"]
        if ct == 5121:
            arr = arr / 255.0
        elif ct == 5123:
            arr = arr / 65535.0
        elif ct == 5120:
            arr = np.maximum(arr / 127.0, -1.0)
        elif ct == 5122:
            arr = np.maximum(arr / 32767.0, -1.0)
    return arr


def _triangulate(indices: np.ndarray, mode: int) -> np.ndarray:
    if mode == 4:
        return indices[: (len(indices) // 3) * 3]
    out = []
    if mode == 5:  # triangle strip
        for i in range(len(indices) - 2):
            a, b, c = indices[i], indices[i + 1], indices[i + 2]
            out.append((a, b, c) if i % 2 == 0 else (b, a, c))
    elif mode == 6:  # triangle fan
        for i in range(1, len(indices) - 1):
            out.append((indices[0], indices[i], indices[i + 1]))
    return np.array(out, dtype=np.int64).reshape(-1) if out else np.zeros(0, np.int64)


def _weld_exact(pos: np.ndarray, cols: List[np.ndarray]) -> Tuple[np.ndarray, np.ndarray]:
    """Merge vertices bit-identical in position AND every attribute. Returns (first_index_per_group, old->new)."""
    key = np.concatenate([pos.astype(np.float32)] + [c.astype(np.float32) for c in cols], axis=1)
    key = np.ascontiguousarray(key)
    view = key.view([("", key.dtype)] * key.shape[1]).reshape(-1)
    _, first, inv = np.unique(view, return_index=True, return_inverse=True)
    return first, inv.reshape(-1)


def decimate_meshes(
    gltf: Dict[str, Any],
    bin_chunk: bytes,
    target_tris: int,
    weld: bool = True,
    uv_weight: float = 0.5,
    normal_weight: float = 0.2,
    allow_sloppy: bool = True,
) -> Tuple[Optional[Dict[Tuple[int, int], Dict[str, Any]]], Dict[str, Any]]:
    """
    Compute decimated geometry for all triangle primitives so the asset has <= target_tris triangles.

    Engine: meshoptimizer (meshoptimizer.js 1.3, WASM) simplifyWithAttributes, driven with
    NORMAL + TEXCOORD_0/1 (+TANGENT/COLOR_0) so UV seams and shading are respected. The simplifier
    only deletes triangles and unreferenced vertices; surviving vertices keep their exact original
    UV / normal / tangent / colour values, so the embedded PBR textures map identically.

    Returns (new_geom dict keyed by (mesh, prim) or None if nothing to do, info).
    """
    import subprocess

    prims = []
    total_tris = 0
    for mi, mesh in enumerate(gltf.get("meshes", [])):
        for pi, prim in enumerate(mesh.get("primitives", [])):
            attrs = prim.get("attributes", {})
            if "POSITION" not in attrs:
                continue
            if "KHR_draco_mesh_compression" in prim.get("extensions", {}):
                raise ValueError("KHR_draco_mesh_compression input is not supported; export an uncompressed GLB from Meshy")
            mode = int(prim.get("mode", 4))
            if mode not in (4, 5, 6):
                continue
            if "indices" in prim:
                n = int(gltf["accessors"][prim["indices"]]["count"])
            else:
                n = int(gltf["accessors"][attrs["POSITION"]]["count"])
            tris = n // 3 if mode == 4 else max(0, n - 2)
            prims.append((mi, pi, prim, tris))
            total_tris += tris

    info: Dict[str, Any] = {
        "engine": "meshoptimizer 1.3 simplifyWithAttributes (Node.js/WASM)",
        "triangles_before": total_tris,
        "target_tris": target_tris,
        "primitives": [],
        "applied": False,
    }
    if not prims:
        info["reason"] = "no triangle primitives"
        return None, info
    if total_tris <= target_tris:
        info["reason"] = "already within budget"
        info["triangles_after"] = total_tris
        return None, info

    new_geom: Dict[Tuple[int, int], Dict[str, Any]] = {}
    tmpdir = tempfile.mkdtemp(prefix="cs_meshopt_")
    try:
        job: Dict[str, Any] = {"primitives": []}
        decoded = []
        for k, (mi, pi, prim, tris) in enumerate(prims):
            attrs = prim["attributes"]
            pos = _decode_accessor_float(gltf, bin_chunk, attrs["POSITION"]).reshape(-1, 3)
            vcount = len(pos)
            if "indices" in prim:
                idx = read_accessor(gltf, bin_chunk, prim["indices"]).astype(np.int64).reshape(-1)
            else:
                idx = np.arange(vcount, dtype=np.int64)
            idx = _triangulate(idx, int(prim.get("mode", 4)))

            carry: Dict[str, np.ndarray] = {}
            for name, aidx in attrs.items():
                if name != "POSITION":
                    carry[name] = read_accessor(gltf, bin_chunk, aidx)

            simp_cols: List[np.ndarray] = []
            weights: List[float] = []
            if "NORMAL" in attrs:
                simp_cols.append(_decode_accessor_float(gltf, bin_chunk, attrs["NORMAL"]).reshape(vcount, -1)[:, :3])
                weights += [normal_weight] * 3
            for uvn in ("TEXCOORD_0", "TEXCOORD_1"):
                if uvn in attrs:
                    simp_cols.append(_decode_accessor_float(gltf, bin_chunk, attrs[uvn]).reshape(vcount, -1)[:, :2])
                    weights += [uv_weight] * 2
            if "TANGENT" in attrs:
                simp_cols.append(_decode_accessor_float(gltf, bin_chunk, attrs["TANGENT"]).reshape(vcount, -1)[:, :3])
                weights += [0.05] * 3
            if "COLOR_0" in attrs:
                cl = _decode_accessor_float(gltf, bin_chunk, attrs["COLOR_0"]).reshape(vcount, -1)
                simp_cols.append(cl)
                weights += [0.3] * cl.shape[1]

            welded = 0
            if weld and vcount:
                ident_cols = [(a if a.ndim == 2 else a[:, None]) for a in carry.values()]
                first, inv = _weld_exact(pos, ident_cols)
                if len(first) < vcount:
                    welded = int(vcount - len(first))
                    pos = pos[first]
                    carry = {n: a[first] for n, a in carry.items()}
                    simp_cols = [c[first] for c in simp_cols]
                    idx = inv[idx]
                    vcount = len(first)
            tri = idx.reshape(-1, 3)
            good = (tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])
            idx = tri[good].reshape(-1)

            tgt_tris = max(4, int(round(target_tris * (tris / total_tris))))
            posf = np.ascontiguousarray(pos, dtype="<f4")
            idxu = np.ascontiguousarray(idx, dtype="<u4")
            pp = os.path.join(tmpdir, f"p{k}.pos")
            ip = os.path.join(tmpdir, f"p{k}.idx")
            op = os.path.join(tmpdir, f"p{k}.out")
            posf.tofile(pp)
            idxu.tofile(ip)
            entry: Dict[str, Any] = {"pos": pp, "idx": ip, "outIdx": op, "targetIndices": tgt_tris * 3,
                                     "targetError": 1.0, "allowSloppy": bool(allow_sloppy)}
            if simp_cols:
                at = np.ascontiguousarray(np.concatenate(simp_cols, axis=1), dtype="<f4")
                ap = os.path.join(tmpdir, f"p{k}.attr")
                at.tofile(ap)
                entry.update({"attr": ap, "attrStride": int(at.shape[1]), "weights": weights})
            job["primitives"].append(entry)
            decoded.append({"mi": mi, "pi": pi, "prim": prim, "pos": posf, "carry": carry, "welded": welded,
                            "tris_in": int(len(idx) // 3), "target_tris": tgt_tris, "vcount_in": int(vcount), "op": op})

        job_path = os.path.join(tmpdir, "job.json")
        Path(job_path).write_text(json.dumps(job), encoding="utf-8")
        proc = subprocess.run(["node", str(MESHOPT_WORKER), job_path], capture_output=True, text=True)
        if proc.returncode != 0:
            raise RuntimeError(f"meshoptimizer worker failed: {proc.stderr.strip()[:800]}")
        res = json.loads(proc.stdout.strip().splitlines()[-1])["results"]

        for k, d in enumerate(decoded):
            out_idx = np.fromfile(d["op"], dtype="<u4")
            used, remap = np.unique(out_idx, return_inverse=True)
            new_geom[(d["mi"], d["pi"])] = {
                "pos": d["pos"][used],
                "carry": {n: a[used] for n, a in d["carry"].items()},
                "idx": remap.reshape(-1).astype(np.uint32),
            }
            info["primitives"].append({
                "mesh": d["mi"], "primitive": d["pi"],
                "tris_before": d["tris_in"], "tris_target": d["target_tris"], "tris_after": int(len(out_idx) // 3),
                "verts_before": d["vcount_in"], "verts_after": int(len(used)),
                "exact_welded_duplicates": d["welded"], "method": res[k]["method"],
                "relative_error": round(float(res[k]["error"]), 6), "ms": res[k]["ms"],
            })
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)

    info["applied"] = True
    info["triangles_after"] = sum(p["tris_after"] for p in info["primitives"])
    return new_geom, info


def resize_embedded_images(gltf: Dict[str, Any], bin_chunk: bytes, max_size: int) -> Tuple[Dict[int, bytes], List[Dict[str, Any]]]:
    """Downscale embedded images whose largest side exceeds max_size (keeps aspect, re-encodes PNG)."""
    replacements: Dict[int, bytes] = {}
    log: List[Dict[str, Any]] = []
    for i, img in enumerate(gltf.get("images", [])):
        if "bufferView" in img:
            bv = gltf["bufferViews"][img["bufferView"]]
            off = int(bv.get("byteOffset", 0))
            data = bin_chunk[off: off + int(bv["byteLength"])]
        elif str(img.get("uri", "")).startswith("data:"):
            data = base64.b64decode(str(img["uri"]).split(",", 1)[1])
        else:
            continue
        if not data:
            continue
        try:
            with Image.open(io.BytesIO(data)) as im:
                w, h = im.size
                if max(w, h) <= max_size:
                    continue
                scale = max_size / max(w, h)
                nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
                im2 = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB").resize((nw, nh), Image.LANCZOS)
                b = io.BytesIO()
                im2.save(b, "PNG", optimize=True)
                replacements[i] = b.getvalue()
                img["mimeType"] = "image/png"
                if "uri" in img:
                    del img["uri"]
                log.append({"image": i, "from": [w, h], "to": [nw, nh]})
        except Exception as exc:
            log.append({"image": i, "error": str(exc)})
    return replacements, log


def rebuild_binary(
    gltf: Dict[str, Any],
    bin_chunk: bytes,
    new_geom: Optional[Dict[Tuple[int, int], Dict[str, Any]]] = None,
    new_images: Optional[Dict[int, bytes]] = None,
) -> bytes:
    """
    Rebuild the BIN chunk compactly:
      - decimated primitives get fresh POSITION / attribute / index accessors (survivors copied bit-exact)
      - every other referenced accessor is copied tightly packed (interleaved data is de-strided)
      - images are copied (or replaced by resized bytes)
    Unreferenced bufferViews / orphaned high-poly data are dropped.
    """
    new_geom = new_geom or {}
    new_images = new_images or {}
    old_views = gltf.get("bufferViews", [])
    accessors = gltf.setdefault("accessors", [])
    out = bytearray()
    views: List[Dict[str, Any]] = []

    def add_view(data: bytes, target: Optional[int] = None, extra: Optional[Dict[str, Any]] = None) -> int:
        pad = (4 - (len(out) % 4)) % 4
        out.extend(b"\x00" * pad)
        v: Dict[str, Any] = {"buffer": 0, "byteOffset": len(out), "byteLength": len(data)}
        if target is not None:
            v["target"] = target
        if extra:
            v.update(extra)
        out.extend(data)
        views.append(v)
        return len(views) - 1

    rewritten: set = set()
    for mi, mesh in enumerate(gltf.get("meshes", [])):
        for pi, prim in enumerate(mesh.get("primitives", [])):
            g = new_geom.get((mi, pi))
            if g is None:
                continue
            attrs = prim["attributes"]
            pos = np.ascontiguousarray(g["pos"], dtype="<f4")
            vi = add_view(pos.tobytes(), 34962)
            accessors[attrs["POSITION"]] = {
                "bufferView": vi, "componentType": 5126, "count": int(len(pos)), "type": "VEC3",
                "min": [float(x) for x in pos.min(axis=0)], "max": [float(x) for x in pos.max(axis=0)],
            }
            rewritten.add(attrs["POSITION"])
            for name, arr in g["carry"].items():
                aidx = attrs[name]
                src = accessors[aidx]
                a = np.ascontiguousarray(arr)
                vi = add_view(a.tobytes(), 34962)
                na: Dict[str, Any] = {"bufferView": vi, "componentType": src["componentType"], "count": int(len(a)), "type": src["type"]}
                if src.get("normalized"):
                    na["normalized"] = True
                accessors[aidx] = na
                rewritten.add(aidx)
            idx = g["idx"]
            if len(pos) <= 65535:
                ib, ct = np.ascontiguousarray(idx, dtype="<u2"), 5123
            else:
                ib, ct = np.ascontiguousarray(idx, dtype="<u4"), 5125
            vi = add_view(ib.tobytes(), 34963)
            new_acc = {"bufferView": vi, "componentType": ct, "count": int(len(ib)), "type": "SCALAR"}
            if "indices" in prim:
                accessors[prim["indices"]] = new_acc
                rewritten.add(prim["indices"])
            else:
                accessors.append(new_acc)
                prim["indices"] = len(accessors) - 1
                rewritten.add(prim["indices"])
            prim["mode"] = 4

    # Remaining accessors: copy tightly packed, sharing identical source accessors
    acc_view_cache: Dict[int, int] = {}
    for ai, acc in enumerate(accessors):
        if ai in rewritten or "bufferView" not in acc:
            continue
        if acc.get("sparse"):
            raise ValueError("Sparse accessors are not supported")
        src_bv = old_views[acc["bufferView"]]
        if "EXT_meshopt_compression" in src_bv.get("extensions", {}):
            raise ValueError("EXT_meshopt_compression bufferViews are not supported; export an uncompressed GLB")
        old_target = src_bv.get("target")
        data = _accessor_packed_bytes(gltf, bin_chunk, ai)
        vi = add_view(data, old_target)
        acc["bufferView"] = vi
        acc["byteOffset"] = 0
        acc_view_cache[ai] = vi

    # Images
    for ii, img in enumerate(gltf.get("images", [])):
        if ii in new_images:
            data = new_images[ii]
            img["bufferView"] = add_view(data)
            img.pop("uri", None)
        elif "bufferView" in img:
            bv = old_views[img["bufferView"]]
            off = int(bv.get("byteOffset", 0))
            data = bin_chunk[off: off + int(bv["byteLength"])]
            img["bufferView"] = add_view(data)

    gltf["bufferViews"] = views
    pad = (4 - (len(out) % 4)) % 4
    out.extend(b"\x00" * pad)
    gltf["buffers"] = [{"byteLength": len(out)}]
    return bytes(out)


def _accessor_packed_bytes(gltf, bin_chunk, acc_idx) -> bytes:
    acc = gltf["accessors"][acc_idx]
    arr = read_accessor(gltf, bin_chunk, acc_idx)
    dt = np.dtype(COMPONENT_DTYPE[acc["componentType"]]).newbyteorder("<")
    return np.ascontiguousarray(arr, dtype=dt).tobytes()


def khronos_validate(glb_bytes: bytes) -> Optional[Dict[str, Any]]:
    """Run Khronos gltf-validator (from rigging-motion/node_modules) if Node is available."""
    import subprocess
    if not GLTF_VALIDATOR_DIR.exists() or shutil.which("node") is None:
        return None
    with tempfile.NamedTemporaryFile(suffix=".glb", delete=False) as tf:
        tf.write(glb_bytes)
        tmp = tf.name
    js = (
        "import(process.argv[1] + '/module.mjs').then(async v => {"
        " const fs = await import('node:fs');"
        " const r = await v.validateBytes(new Uint8Array(fs.readFileSync(process.argv[2])), {maxIssues: 50});"
        " const m = r.issues.messages.filter(x => x.severity <= 1).slice(0, 10).map(x => x.code + ': ' + x.message);"
        " console.log(JSON.stringify({errors: r.issues.numErrors, warnings: r.issues.numWarnings, infos: r.issues.numInfos, messages: m}));"
        "}).catch(e => { console.error(e); process.exit(2); })"
    )
    try:
        proc = subprocess.run(["node", "-e", js, str(GLTF_VALIDATOR_DIR), tmp], capture_output=True, text=True, timeout=300)
        if proc.returncode != 0:
            return {"errors": -1, "detail": proc.stderr.strip()[:400]}
        return json.loads(proc.stdout.strip().splitlines()[-1])
    except Exception as exc:
        return {"errors": -1, "detail": str(exc)}
    finally:
        os.unlink(tmp)


def strip_bloat(gltf: Dict[str, Any]) -> Dict[str, int]:
    """Strip unused extras and redundant metadata without breaking indices."""
    stripped_extras = 0

    def drop_extras(obj: Any) -> None:
        nonlocal stripped_extras
        if isinstance(obj, dict):
            if "extras" in obj:
                del obj["extras"]
                stripped_extras += 1
            for v in obj.values():
                drop_extras(v)
        elif isinstance(obj, list):
            for item in obj:
                drop_extras(item)

    drop_extras(gltf)

    for key in ("extensionsUsed", "extensionsRequired"):
        if key in gltf and not gltf[key]:
            del gltf[key]

    # Mark clean CyberSkate pipeline generator note
    asset = gltf.setdefault("asset", {"version": "2.0"})
    orig_gen = asset.get("generator", "")
    if "CyberSkate-MeshyPipeline" not in orig_gen:
        asset["generator"] = f"{orig_gen} | CyberSkate-MeshyPipeline/1.0".strip(" |")

    return {"stripped_extras": stripped_extras}


def evaluate_budget(tri_count: int, soft: int, hard: int) -> str:
    if tri_count <= soft:
        return "PASS"
    if tri_count <= hard:
        return "PASS_HIGH_POLY"
    return "NEEDS_DECIMATION"


def atomic_write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=path.name + ".", suffix=".tmp", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)
            f.write("\n")
        os.replace(tmp_name, path)
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise


def update_manifests(asset_info: Dict[str, Any], report: Dict[str, Any]) -> None:
    now_iso = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    aid = asset_info["id"]
    rel_path = asset_info["rel_path"]
    bbox_min = [round(float(x), 4) for x in report["post_bbox_min"]]
    bbox_max = [round(float(x), 4) for x in report["post_bbox_max"]]
    bbox_size = [round(float(x), 4) for x in report["post_bbox_size"]]
    mat_names = [m["name"] for m in report["materials"]["materials"]]

    # 1. Update character_gear_manifest.json (for core riders)
    if asset_info.get("update_cg_manifest") and CG_MANIFEST_PATH.exists():
        cg = json.loads(CG_MANIFEST_PATH.read_text(encoding="utf-8"))
        updated = False
        for entry in cg.get("assets", []):
            if entry.get("id") == aid or entry.get("path") == rel_path:
                entry["source"] = "meshy-image-to-3d"
                entry["tri_count"] = report["triangles"]
                entry["vertex_count"] = report["vertices"]
                entry["bytes"] = report["output_bytes"]
                entry["bbox_min_m"] = bbox_min
                entry["bbox_max_m"] = bbox_max
                entry["bbox_size_m"] = bbox_size
                entry["normalized_height_m"] = round(float(report["post_bbox_size"][1]), 4)
                entry["materials"] = mat_names
                entry["material_count"] = len(mat_names)
                entry["texture_count"] = report["materials"]["texture_count"]
                entry["texture_bytes"] = report["materials"]["total_texture_bytes"]
                entry["budget_status"] = report["budget_status"]
                entry["budget"] = {
                    "class": asset_info["category"],
                    "max": asset_info["budget_soft"],
                    "within": report["triangles"] <= asset_info["budget_soft"],
                }
                entry["valid"] = report["valid"]
                entry["meshy_processed_at"] = now_iso
                updated = True
                break
        if not updated:
            cg.setdefault("assets", []).append({
                "id": aid,
                "pod": asset_info["pod"],
                "owner": "3D Character & Gear Modeler",
                "type": "character",
                "category": asset_info["category"],
                "title": aid.replace("_", " ").title(),
                "path": rel_path,
                "source": "meshy-image-to-3d",
                "tri_count": report["triangles"],
                "vertex_count": report["vertices"],
                "bytes": report["output_bytes"],
                "bbox_min_m": bbox_min,
                "bbox_max_m": bbox_max,
                "bbox_size_m": bbox_size,
                "normalized_height_m": round(float(report["post_bbox_size"][1]), 4),
                "materials": mat_names,
                "material_count": len(mat_names),
                "texture_count": report["materials"]["texture_count"],
                "texture_bytes": report["materials"]["total_texture_bytes"],
                "budget_status": report["budget_status"],
                "valid": report["valid"],
                "meshy_processed_at": now_iso,
            })
            cg["count"] = len(cg["assets"])
        atomic_write_json(CG_MANIFEST_PATH, cg)

    # 2. Update model_manifest.json (for both core riders & rival leaders)
    if MODEL_MANIFEST_PATH.exists():
        mm = json.loads(MODEL_MANIFEST_PATH.read_text(encoding="utf-8"))
        updated = False
        for entry in mm.get("assets", []):
            if entry.get("id") == aid or entry.get("path") == rel_path:
                entry["source"] = "meshy-image-to-3d"
                entry["tri_count"] = report["triangles"]
                entry["vertex_count"] = report["vertices"]
                entry["bytes"] = report["output_bytes"]
                entry["size_bytes"] = report["output_bytes"]
                entry["bbox_min_m"] = bbox_min
                entry["bbox_max_m"] = bbox_max
                entry["bbox_size_m"] = bbox_size
                entry["bbox_m"] = bbox_size
                entry["normalized_height_m"] = round(float(report["post_bbox_size"][1]), 4)
                entry["material_count"] = len(mat_names)
                entry["texture_count"] = report["materials"]["texture_count"]
                entry["texture_bytes"] = report["materials"]["total_texture_bytes"]
                entry["budget_status"] = report["budget_status"]
                entry["validated"] = report["valid"]
                entry["valid"] = report["valid"]
                entry["meshy_processed_at"] = now_iso
                updated = True
                break
        if not updated:
            new_entry: Dict[str, Any] = {
                "id": aid,
                "pod": asset_info["pod"],
                "owner": "3D Character & Gear Modeler",
                "type": "npc_rival" if asset_info["kind"] == "rival_npc" else "character",
                "path": rel_path,
                "source": "meshy-image-to-3d",
                "tri_count": report["triangles"],
                "vertex_count": report["vertices"],
                "bytes": report["output_bytes"],
                "size_bytes": report["output_bytes"],
                "bbox_min_m": bbox_min,
                "bbox_max_m": bbox_max,
                "bbox_size_m": bbox_size,
                "normalized_height_m": round(float(report["post_bbox_size"][1]), 4),
                "material_count": len(mat_names),
                "texture_count": report["materials"]["texture_count"],
                "texture_bytes": report["materials"]["total_texture_bytes"],
                "budget_status": report["budget_status"],
                "validated": report["valid"],
                "valid": report["valid"],
                "meshy_processed_at": now_iso,
            }
            if asset_info["kind"] == "rival_npc":
                new_entry["faction"] = asset_info["faction"]
                new_entry["role"] = asset_info["role"]
                new_entry["budget_tris"] = asset_info["budget_soft"]
            mm.setdefault("assets", []).append(new_entry)
        atomic_write_json(MODEL_MANIFEST_PATH, mm)


def atomic_write_bytes(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=path.name + ".", suffix=".tmp", dir=str(path.parent))
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        os.chmod(tmp_name, 0o644)
        os.replace(tmp_name, path)
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise


def process_one(
    filepath: Path,
    skel_heights: Dict[str, float],
    dry_run: bool = False,
    flip_z: bool = False,
    facing_mode: str = "auto",
    no_backup: bool = False,
    output_dir: Optional[Path] = None,
    target_tris: Optional[int] = None,
    no_decimate: bool = False,
    max_tex_size: Optional[int] = None,
    handoff: str = "rig",
    processed_dir: Path = PROCESSED_DIR,
    weld: bool = True,
    validate: bool = True,
) -> Dict[str, Any]:
    t_start = time.perf_counter()
    raw = filepath.read_bytes()
    gltf, bin_chunk, parse_errors = parse_glb(raw)
    asset_info = classify_asset(filepath, skel_heights)

    pre_stats = compute_scene_geometry_stats(gltf, bin_chunk)
    if pre_stats["nan_inf_values"] > 0:
        parse_errors.append(f"Found {pre_stats['nan_inf_values']} NaN/Inf values in geometry")

    # ---- 1. Decimation to runtime triangle budget -------------------------------
    budget = int(target_tris) if target_tris else int(asset_info["budget_soft"])
    t0 = time.perf_counter()
    if no_decimate:
        new_geom, dec_info = None, {"applied": False, "reason": "--no-decimate", "triangles_before": pre_stats["triangles"],
                                    "triangles_after": pre_stats["triangles"], "target_tris": budget}
    else:
        new_geom, dec_info = decimate_meshes(gltf, bin_chunk, budget, weld=weld)
    dec_info["seconds"] = round(time.perf_counter() - t0, 3)

    # ---- 2. Optional texture downscale ------------------------------------------
    new_images: Dict[int, bytes] = {}
    tex_log: List[Dict[str, Any]] = []
    if max_tex_size:
        new_images, tex_log = resize_embedded_images(gltf, bin_chunk, int(max_tex_size))

    if new_geom is not None or new_images or dec_info.get("applied"):
        bin_chunk = rebuild_binary(gltf, bin_chunk, new_geom, new_images)
    elif True:
        # still compact (drops orphan bufferViews) so output is clean
        bin_chunk = rebuild_binary(gltf, bin_chunk, None, None)

    mat_report = inspect_and_fix_materials_textures(gltf, bin_chunk)
    bloat_report = strip_bloat(gltf)
    asset = gltf.setdefault("asset", {"version": "2.0"})
    gen = asset.get("generator", "")
    if "CyberSkate-MeshyPipeline/1.0" in gen:
        gen = gen.replace("CyberSkate-MeshyPipeline/1.0", "CyberSkate-MeshyPipeline/2.0")
    elif "CyberSkate-MeshyPipeline/2.0" not in gen:
        gen = f"{gen} | CyberSkate-MeshyPipeline/2.0".strip(" |")
    asset["generator"] = gen

    # ---- 3. Normalize scale / ground / center (+ orientation) -------------------
    # Orientation policy (auto):
    #   * core riders handed to rig:meshy stay +Z forward (Meshy default); rig:meshy rotates +Z -> -Z itself.
    #   * anything installed straight into models/ (rival NPCs, or --handoff models) never passes through
    #     rig:meshy, so bake the 180 deg Y rotation here to match CyberSkate's canonical -Z forward.
    is_core_pre = asset_info["kind"] == "character" and asset_info["id"] in CORE_RIDERS
    goes_to_rig = handoff == "rig" and is_core_pre and output_dir is None
    if facing_mode == "keep":
        do_flip = False
    elif facing_mode == "flip" or flip_z:
        do_flip = True
    else:
        # --output-dir is a staging write (tests / manual review): keep source facing unless asked.
        do_flip = (not goes_to_rig) and output_dir is None
    flip_z = do_flip
    mid_stats = compute_scene_geometry_stats(gltf, bin_chunk)
    norm_info = normalize_scene_root(
        gltf, mid_stats["bbox_min"], mid_stats["bbox_max"], asset_info["target_height_m"], flip_z=flip_z,
    )
    forward = "-Z" if flip_z else "+Z"
    asset.setdefault("extras", {})
    asset["extras"]["cyberskateMeshyPost"] = {
        "assetId": asset_info["id"],
        "forward": forward,
        "rigMeshyFacing": "-z" if flip_z else "+z",
        "trianglesBefore": pre_stats["triangles"],
        "targetTris": budget,
        "pipeline": "CyberSkate-MeshyPipeline/2.0",
    }

    out_bytes = pack_glb(gltf, bin_chunk)

    # ---- 4. Verify output ---------------------------------------------------------
    v_gltf, v_bin, v_errors = parse_glb(out_bytes)
    post_stats = compute_scene_geometry_stats(v_gltf, v_bin)
    all_errors = parse_errors + v_errors
    khronos = khronos_validate(out_bytes) if validate else None
    if khronos and khronos.get("errors", 0) > 0:
        all_errors.append(f"Khronos gltf-validator: {khronos.get('errors')} errors {khronos.get('messages', khronos.get('detail'))}")

    # attribute preservation summary
    attr_summary = []
    for mesh in v_gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            attr_summary.append(sorted(prim.get("attributes", {}).keys()))

    budget_status = evaluate_budget(post_stats["triangles"], asset_info["budget_soft"], asset_info["budget_hard"])
    valid = len(all_errors) == 0 and post_stats["nan_inf_values"] == 0 and post_stats["triangles"] > 0

    is_core = asset_info["kind"] == "character" and asset_info["id"] in CORE_RIDERS
    report = {
        "input_file": str(filepath),
        "asset_id": asset_info["id"],
        "kind": asset_info["kind"],
        "rel_path": asset_info["rel_path"],
        "valid": valid,
        "errors": all_errors,
        "khronos_validator": khronos,
        "vertices_before": pre_stats["vertices"],
        "triangles_before": pre_stats["triangles"],
        "vertices": post_stats["vertices"],
        "triangles": post_stats["triangles"],
        "decimation": dec_info,
        "texture_resize": tex_log,
        "primitive_attributes": attr_summary,
        "forward": forward,
        "skinned": post_stats["skinned"],
        "input_bytes": len(raw),
        "output_bytes": len(out_bytes),
        "target_height_m": asset_info["target_height_m"],
        "pre_bbox_size": [round(float(x), 4) for x in pre_stats["bbox_size"]],
        "post_bbox_min": [round(float(x), 4) for x in post_stats["bbox_min"]],
        "post_bbox_max": [round(float(x), 4) for x in post_stats["bbox_max"]],
        "post_bbox_size": [round(float(x), 4) for x in post_stats["bbox_size"]],
        "normalization": norm_info,
        "materials": mat_report,
        "bloat": bloat_report,
        "budget_soft": asset_info["budget_soft"],
        "budget_hard": asset_info["budget_hard"],
        "budget_status": budget_status,
        "written_to": None,
        "rig_handoff_file": None,
        "backup_path": None,
    }

    if not dry_run and valid:
        if output_dir is not None:
            dest = output_dir / (f"{asset_info['id']}.glb")
            atomic_write_bytes(dest, out_bytes)
            report["written_to"] = str(dest)
        elif handoff == "rig":
            if is_core:
                # Rig-ready handoff: rig:meshy reads <processed-dir>/<id>.glb and writes models/characters/<id>.glb itself
                dest = processed_dir / f"{asset_info['id']}.glb"
                atomic_write_bytes(dest, out_bytes)
                report["written_to"] = str(dest)
                report["rig_handoff_file"] = str(dest)
            else:
                # rig:meshy only handles the 12 roster riders; rivals/others are installed into models/ directly
                dest = MODELS_ROOT / asset_info["rel_path"]
                _install_to_models(dest, out_bytes, asset_info, no_backup, report)
                report["written_to"] = str(dest)
                update_manifests(asset_info, report)
        else:  # handoff == "models": legacy v1 behaviour
            dest = MODELS_ROOT / asset_info["rel_path"]
            _install_to_models(dest, out_bytes, asset_info, no_backup, report)
            report["written_to"] = str(dest)
            update_manifests(asset_info, report)

    report["seconds_total"] = round(time.perf_counter() - t_start, 3)
    return report


def _install_to_models(dest: Path, out_bytes: bytes, asset_info: Dict[str, Any], no_backup: bool, report: Dict[str, Any]) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and not no_backup:
        bkp = BACKUP_ROOT / asset_info["rel_path"]
        if not bkp.exists():
            bkp.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(dest, bkp)
            report["backup_path"] = str(bkp)
    atomic_write_bytes(dest, out_bytes)


def run_rig_meshy(reports: List[Dict[str, Any]], processed_dir: Path, single: Optional[str], extra: List[str]) -> int:
    """Invoke the Rigging & Skeleton Lead pipeline on the processed handoff files."""
    import subprocess
    core = [r for r in reports if r.get("rig_handoff_file")]
    if not core:
        print("[rig] No processed core-rider handoff files to rig.")
        return 0
    facing_set = {r["forward"] for r in core}
    cmd = ["npm", "run", "rig:meshy", "--"]
    if single:
        r = next((x for x in core if x["asset_id"] == single), None)
        if r is None:
            print(f"[rig] --rig-single {single}: no processed handoff for that character in this run.")
            return 1
        cmd += ["--character", single, "--in", str(Path(r["rig_handoff_file"]).resolve())]
        facing = "-z" if r["forward"] == "-Z" else "+z"
    else:
        cmd += ["--all", "--meshy-dir", str(Path(processed_dir).resolve())]
        if len(facing_set) > 1:
            print("[rig] Mixed orientations in processed dir; rig each with --rig-single.")
            return 1
        facing = "-z" if "-Z" in facing_set else "+z"
    cmd += ["--facing", facing] + extra
    print(f"[rig] cd {RIGGING_DIR} && {' '.join(cmd)}")
    proc = subprocess.run(cmd, cwd=str(RIGGING_DIR))
    return proc.returncode


def print_report(r: Dict[str, Any]) -> None:
    status = "VALID" if r["valid"] else "INVALID"
    print(f"=== {r['asset_id']} ({Path(r['input_file']).name}) [{status} | {r['budget_status']}] ===")
    print(f"  Target: {r['rel_path']}  (target H={r['target_height_m']:.2f}m, forward={r['forward']})")
    d = r["decimation"]
    print(f"  Mesh:   {r['triangles_before']:,} tris -> {r['triangles']:,} tris | {r['vertices_before']:,} -> {r['vertices']:,} verts"
          f" (budget <= {r['budget_soft']:,}; decimation={'yes' if d.get('applied') else 'no: ' + str(d.get('reason'))}, {d.get('seconds')}s)")
    for p in d.get("primitives", []):
        print(f"          prim {p['mesh']}/{p['primitive']}: {p['tris_before']:,} -> {p['tris_after']:,} tris via {p['method']}, relErr={p['relative_error']}, {p['ms']} ms")
    print(f"  BBox:   pre={r['pre_bbox_size']} -> post_size={r['post_bbox_size']} min={r['post_bbox_min']} max={r['post_bbox_max']}")
    print(f"  Size:   {r['input_bytes']:,} B -> {r['output_bytes']:,} B")
    mats = r["materials"]
    tex_desc = ", ".join(f"{t['width']}x{t['height']} {t['format']}" for t in mats["textures"]) or "none"
    print(f"  PBR:    {mats['material_count']} materials | {mats['texture_count']} textures ({mats['total_texture_bytes']:,} B: {tex_desc})")
    print(f"  Attrs:  {r['primitive_attributes']}")
    if r["texture_resize"]:
        print(f"  TexResize: {r['texture_resize']}")
    k = r.get("khronos_validator")
    if k is not None:
        print(f"  Khronos: errors={k.get('errors')} warnings={k.get('warnings')} infos={k.get('infos')}")
    for w in mats["warnings"]:
        print(f"  [WARN]  {w}")
    for e in r["errors"]:
        print(f"  [ERR]   {e}")
    if r["written_to"]:
        print(f"  Saved:  {r['written_to']}" + (f" (backup: {r['backup_path']})" if r["backup_path"] else ""))
    print(f"  Time:   {r['seconds_total']}s")


def main() -> int:
    ap = argparse.ArgumentParser(
        description="CyberSkate Meshy GLB Post-Processor v2: decimate (~1.67M-face Meshy 7.5 PBR) -> normalize -> rig:meshy handoff",
        epilog=(
            "One-command workflow:  python3 /workspace/CyberSkate/meshy/process_meshy_glb.py --run-rig\n"
            "  reads meshy/outputs/*.glb, decimates + normalizes, writes rig-ready meshy/processed/<id>.glb,\n"
            "  then runs: (cd rigging-motion && npm run rig:meshy -- --all --meshy-dir .../meshy/processed --facing +z)"
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    ap.add_argument("--input", type=Path, default=DEFAULT_INPUT_DIR, help="Directory of raw Meshy .glb exports (default meshy/outputs)")
    ap.add_argument("--file", type=Path, default=None, help="Process a single .glb file")
    ap.add_argument("--dry-run", action="store_true", help="Validate & report without writing outputs/models/manifests")
    ap.add_argument("--facing", choices=["auto", "keep", "flip"], default="auto",
                    help="auto (default): keep +Z for rig:meshy handoff files, bake +Z->-Z for files installed straight into models/; keep: never rotate; flip: always bake +Z->-Z")
    ap.add_argument("--flip-z", action="store_true", help="Bake a 180 deg Y rotation (+Z -> -Z). NOT for rig:meshy handoff (rig rotates +Z itself); rig is then called with --facing -z")
    ap.add_argument("--no-backup", action="store_true", help="Skip backing up existing procedural GLB when installing into models/")
    ap.add_argument("--output-dir", type=Path, default=None, help="Write processed GLB(s) here instead of the handoff/models locations (no manifest update)")
    ap.add_argument("--json-report", type=Path, default=None, help="Optional path to save full JSON report")
    ap.add_argument("--target-tris", type=int, default=None, help="Override triangle budget (default: 12000 core riders, 6000 rival leaders, 4000 rival members)")
    ap.add_argument("--no-decimate", action="store_true", help="Keep original triangle count")
    ap.add_argument("--no-weld", action="store_true", help="Do not weld bit-identical duplicate vertices before simplification")
    ap.add_argument("--max-tex-size", type=int, default=None, help="Downscale embedded textures whose largest side exceeds this (e.g. 1024, 2048)")
    ap.add_argument("--handoff", choices=["rig", "models"], default="rig",
                    help="rig (default): core riders -> meshy/processed/<id>.glb for rig:meshy, rivals -> models/npcs; models: legacy v1 install into models/")
    ap.add_argument("--processed-dir", type=Path, default=PROCESSED_DIR, help="Rig handoff directory (default meshy/processed)")
    ap.add_argument("--run-rig", action="store_true", help="After processing, run: npm run rig:meshy -- --all --meshy-dir <processed-dir>")
    ap.add_argument("--rig-single", type=str, default=None, help="After processing, run rig:meshy for just this character id")
    ap.add_argument("--rig-arg", action="append", default=[], help="Extra arg passed through to rig:meshy (repeatable), e.g. --rig-arg=--no-backup")
    ap.add_argument("--skip-validate", action="store_true", help="Skip Khronos gltf-validator check")
    args = ap.parse_args()

    skel_heights = load_skeleton_heights()

    if args.file:
        files = [args.file]
    else:
        if not args.input.exists():
            print(f"[INFO] Input directory does not exist yet: {args.input}")
            return 0
        files = sorted(args.input.glob("*.glb"))

    if not files:
        print(f"[INFO] No .glb files found in {args.input}")
        return 0

    reports = []
    any_invalid = False
    for fp in files:
        try:
            rep = process_one(
                fp,
                skel_heights=skel_heights,
                dry_run=args.dry_run,
                flip_z=args.flip_z,
                facing_mode=args.facing,
                no_backup=args.no_backup,
                output_dir=args.output_dir,
                target_tris=args.target_tris,
                no_decimate=args.no_decimate,
                max_tex_size=args.max_tex_size,
                handoff=args.handoff,
                processed_dir=args.processed_dir,
                weld=not args.no_weld,
                validate=not args.skip_validate,
            )
            print_report(rep)
            reports.append(rep)
            if not rep["valid"]:
                any_invalid = True
        except Exception as exc:
            any_invalid = True
            import traceback
            traceback.print_exc()
            print(f"[ERROR] Failed processing {fp}: {exc}", file=sys.stderr)

    if args.json_report:
        atomic_write_json(args.json_report, reports)

    rc = 1 if any_invalid else 0
    if (args.run_rig or args.rig_single) and not args.dry_run and not any_invalid:
        rc = run_rig_meshy(reports, args.processed_dir, args.rig_single.lower() if args.rig_single else None, args.rig_arg) or rc
    elif (args.run_rig or args.rig_single) and args.dry_run:
        print("[rig] --dry-run: rig:meshy not invoked.")
    return rc


if __name__ == "__main__":
    sys.exit(main())
