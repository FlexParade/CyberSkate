#!/usr/bin/env python3
"""
CyberSkate - Meshy Hero Props & Gear Reference Prep
Generates 14 clean, isolated 1024x1024 PNGs (*_clean.png) on pure white (#FFFFFF) studio backdrop:
  - 6 hero skate gear crops isolated from official character sheets (border/text cleaned)
  - 8 crisp 3/4 cel-shaded studio renders from actual 3D GLBs (z-buffered numpy rasterizer,
    2-band JSRF/BRC cel shading, bold neon emissives, crisp ink silhouette + normal-edge outlines)
Also saves 4 concept-art landmark crops under concept_crops/ and builds props_inputs_contact_sheet.png.
"""
import json
import math
import pathlib
import struct
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

BASE = pathlib.Path("/workspace/CyberSkate")
MESHY_IN = BASE / "meshy" / "inputs"
CONCEPTS = BASE / "assets" / "concepts"
OUT_DIR = MESHY_IN / "props"
CROPS_DIR = OUT_DIR / "concept_crops"
UPG_DIR = OUT_DIR / "upgraded_glb"
ENV_GLB = BASE / "models" / "environment" / "glb"

OUT_DIR.mkdir(parents=True, exist_ok=True)
CROPS_DIR.mkdir(parents=True, exist_ok=True)


# ------------------------------------------------------------------
# Part A: Clean isolated gear crops from 1500x2250 character sheets
# ------------------------------------------------------------------
def clean_gear_crop(src_path, box_frac, mask_rects_frac=None, out_name="out.png"):
    """
    box_frac: (x0, y0, x1, y1) in [0..1] inside the character sheet.
    mask_rects_frac: list of (rx0, ry0, rx1, ry1) inside the crop to paint white (e.g. 'GEAR-' text).
    """
    im = Image.open(src_path).convert("RGB")
    W, H = im.size
    x0, y0, x1, y1 = int(box_frac[0]*W), int(box_frac[1]*H), int(box_frac[2]*W), int(box_frac[3]*H)
    crop = im.crop((x0, y0, x1, y1))
    arr = np.array(crop, dtype=np.uint8)
    ch, cw = arr.shape[:2]

    # Mask out any text label regions (like 'GEAR-')
    if mask_rects_frac:
        for rx0, ry0, rx1, ry1 in mask_rects_frac:
            arr[int(ry0*ch):int(ry1*ch), int(rx0*cw):int(rx1*cw)] = 255

    # Normalize near-white / light paper background to pure #FFFFFF
    # Paper background in character sheets has high brightness and low saturation
    r, g, b = arr[:,:,0].astype(np.int16), arr[:,:,1].astype(np.int16), arr[:,:,2].astype(np.int16)
    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    sat = maxc - minc
    lum = (r + g + b) // 3
    bg_mask = (lum > 218) & (sat < 22)
    arr[bg_mask] = 255

    # Find tight bounding box of non-white foreground
    fg = np.any(arr < 245, axis=2)
    ys, xs = np.where(fg)
    if len(xs) > 0:
        pad = 10
        fx0 = max(0, int(xs.min()) - pad)
        fy0 = max(0, int(ys.min()) - pad)
        fx1 = min(cw, int(xs.max()) + pad)
        fy1 = min(ch, int(ys.max()) + pad)
        tight = Image.fromarray(arr[fy0:fy1, fx0:fx1])
    else:
        tight = Image.fromarray(arr)

    # Fit cleanly centered into 1024x1024 pure white canvas with ~10% margin
    canvas = Image.new("RGB", (1024, 1024), (255, 255, 255))
    max_dim = 840
    scale = min(max_dim / tight.width, max_dim / tight.height)
    nw, nh = max(1, int(tight.width * scale)), max(1, int(tight.height * scale))
    resized = tight.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas.paste(resized, ((1024 - nw) // 2, (1024 - nh) // 2))
    out_path = OUT_DIR / out_name
    canvas.save(out_path, "PNG")
    return out_path


# ------------------------------------------------------------------
# Part B: Vectorized Cel-Shaded 3/4 Studio GLB Renderer (NumPy + PIL)
# ------------------------------------------------------------------
def linear_to_srgb(x):
    x = np.clip(x, 0.0, 1.0)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-8), 1.0/2.4) - 0.055)


def load_glb_triangles(glb_path):
    """Returns (V0, V1, V2, N_face, base_rgb, emissive_rgb, mat_ids) as numpy arrays."""
    data = pathlib.Path(glb_path).read_bytes()
    jlen, _ = struct.unpack_from("<I4s", data, 12)
    gltf = json.loads(data[20:20+jlen].decode("utf-8"))
    blen, _ = struct.unpack_from("<I4s", data, 20 + jlen)
    bin_buf = data[28+jlen:28+jlen+blen]

    def read_accessor(acc_idx):
        acc = gltf["accessors"][acc_idx]
        bv = gltf["bufferViews"][acc["bufferView"]]
        off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        comp = acc["componentType"]
        ctype = acc["type"]
        cnt = acc["count"]
        dtype_map = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}
        ncomp_map = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
        dt = dtype_map[comp]
        nc = ncomp_map[ctype]
        stride = bv.get("byteStride", 0)
        if stride and stride != nc * np.dtype(dt).itemsize:
            out = np.empty((cnt, nc), dtype=dt)
            for i in range(cnt):
                out[i] = np.frombuffer(bin_buf, dtype=dt, count=nc, offset=off + i*stride)
            return out if nc > 1 else out[:, 0]
        arr = np.frombuffer(bin_buf, dtype=dt, count=cnt * nc, offset=off)
        return arr.reshape((cnt, nc)) if nc > 1 else arr

    mats = gltf.get("materials", [])
    v0_l, v1_l, v2_l, col_l, emi_l, mid_l = [], [], [], [], [], []
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            pos = read_accessor(prim["attributes"]["POSITION"]).astype(np.float32)
            if "indices" in prim:
                idx = read_accessor(prim["indices"]).astype(np.int32).reshape(-1, 3)
            else:
                idx = np.arange(len(pos), dtype=np.int32).reshape(-1, 3)
            mi = prim.get("material", 0)
            m = mats[mi] if mi < len(mats) else {}
            pbr = m.get("pbrMetallicRoughness", {})
            bc = np.array(pbr.get("baseColorFactor", [0.6, 0.65, 0.72, 1.0])[:3], dtype=np.float32)
            em = np.array(m.get("emissiveFactor", [0.0, 0.0, 0.0])[:3], dtype=np.float32)
            bc_s = linear_to_srgb(bc)
            em_s = linear_to_srgb(em)
            n_t = len(idx)
            v0_l.append(pos[idx[:, 0]])
            v1_l.append(pos[idx[:, 1]])
            v2_l.append(pos[idx[:, 2]])
            col_l.append(np.repeat(bc_s[None, :], n_t, axis=0))
            emi_l.append(np.repeat(em_s[None, :], n_t, axis=0))
            mid_l.append(np.full(n_t, mi + 1, dtype=np.int32))

    V0 = np.concatenate(v0_l, axis=0)
    V1 = np.concatenate(v1_l, axis=0)
    V2 = np.concatenate(v2_l, axis=0)
    C = np.concatenate(col_l, axis=0)
    E = np.concatenate(emi_l, axis=0)
    M = np.concatenate(mid_l, axis=0)
    fn = np.cross(V1 - V0, V2 - V0)
    flen = np.linalg.norm(fn, axis=1, keepdims=True)
    N = np.where(flen > 1e-9, fn / np.maximum(flen, 1e-9), np.array([[0.0, 1.0, 0.0]]))
    return V0, V1, V2, N, C, E, M


def render_glb_cel_studio(glb_path, out_name, yaw_deg=35.0, pitch_deg=22.0, size=1024):
    """Render a crisp cel-shaded 3/4 studio image with ink outlines on pure #FFFFFF backdrop."""
    V0, V1, V2, N, C, E, M = load_glb_triangles(glb_path)
    all_v = np.concatenate([V0, V1, V2], axis=0)
    bmin = all_v.min(axis=0)
    bmax = all_v.max(axis=0)
    center = 0.5 * (bmin + bmax)
    ext = bmax - bmin
    radius = float(np.linalg.norm(ext)) * 0.5 + 1e-5

    # Camera basis looking at center
    yaw = math.radians(yaw_deg)
    pitch = math.radians(pitch_deg)
    cam_dir = np.array([
        math.sin(yaw) * math.cos(pitch),
        math.sin(pitch),
        -math.cos(yaw) * math.cos(pitch),  # -Z is front!
    ], dtype=np.float32)
    cam_pos = center + cam_dir * (radius * 2.85)
    fwd = (center - cam_pos)
    fwd /= np.linalg.norm(fwd)
    right = np.cross(fwd, np.array([0.0, 1.0, 0.0], dtype=np.float32))
    right /= np.linalg.norm(right)
    up = np.cross(right, fwd)

    def project(V):
        rel = V - cam_pos[None, :]
        cx = rel @ right
        cy = rel @ up
        cz = rel @ fwd
        return cx, cy, cz

    # Project all vertices to determine tight 2D perspective framing
    x0, y0, z0 = project(V0)
    x1, y1, z1 = project(V1)
    x2, y2, z2 = project(V2)
    px_all = np.concatenate([x0 / z0, x1 / z1, x2 / z2])
    py_all = np.concatenate([y0 / z0, y1 / z1, y2 / z2])
    xmin, xmax = float(px_all.min()), float(px_all.max())
    ymin, ymax = float(py_all.min()), float(py_all.max())
    span = max(xmax - xmin, ymax - ymin, 1e-5)
    xc, yc = 0.5 * (xmin + xmax), 0.5 * (ymin + ymax)

    # Render at 1024x1024 directly (fast & crisp)
    W = H = size
    margin = 0.80  # object fills 80% of canvas
    scale = (W * margin) / span

    def to_screen(x, y, z):
        sx = (x / z - xc) * scale + W * 0.5
        sy = H * 0.5 - (y / z - yc) * scale
        return sx, sy

    sx0, sy0 = to_screen(x0, y0, z0)
    sx1, sy1 = to_screen(x1, y1, z1)
    sx2, sy2 = to_screen(x2, y2, z2)

    # Cel-shading lighting (JSRF/BRC 2-band + rim + emissive boost)
    light_dir = np.array([0.45, 0.78, -0.43], dtype=np.float32)
    light_dir /= np.linalg.norm(light_dir)
    ndotl = np.clip(N @ light_dir, -1.0, 1.0)
    # 3-step cel ramp: bright lit, midtone, crisp cool shadow
    shade = np.where(ndotl > 0.35, 1.08, np.where(ndotl > -0.10, 0.80, 0.54))
    em_mag = np.max(E, axis=1)
    is_em = em_mag > 0.08
    # Boost saturation slightly for JSRF pop
    tri_rgb = np.where(
        is_em[:, None],
        np.clip(C * 0.35 + E * 0.95, 0.0, 1.0),
        np.clip(C * shade[:, None], 0.0, 1.0),
    )

    # Software Z-buffer + material/normal ID buffer for crisp ink outlines
    zbuf = np.full((H, W), 1e9, dtype=np.float32)
    colbuf = np.full((H, W, 3), 255, dtype=np.uint8)
    maskbuf = np.zeros((H, W), dtype=np.uint8)
    nrmbuf = np.zeros((H, W, 3), dtype=np.float32)

    for i in range(len(V0)):
        ax, ay, az = sx0[i], sy0[i], z0[i]
        bx, by, bz = sx1[i], sy1[i], z1[i]
        cx_, cy_, cz_ = sx2[i], sy2[i], z2[i]
        area = (bx - ax) * (cy_ - ay) - (by - ay) * (cx_ - ax)
        if abs(area) < 0.25:
            continue
        minx = max(0, int(math.floor(min(ax, bx, cx_))))
        maxx = min(W - 1, int(math.ceil(max(ax, bx, cx_))))
        miny = max(0, int(math.floor(min(ay, by, cy_))))
        maxy = min(H - 1, int(math.ceil(max(ay, by, cy_))))
        if minx > maxx or miny > maxy:
            continue
        xs = np.arange(minx, maxx + 1, dtype=np.float32) + 0.5
        ys = np.arange(miny, maxy + 1, dtype=np.float32) + 0.5
        gx, gy = np.meshgrid(xs, ys)
        w0 = ((bx - ax) * (gy - ay) - (by - ay) * (gx - ax)) / area
        w1 = ((cx_ - bx) * (gy - by) - (cy_ - by) * (gx - bx)) / area
        w2 = 1.0 - w0 - w1
        inside = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
        if not np.any(inside):
            continue
        # Barycentric depth (w0 opposite C, w1 opposite A, w2 opposite B)
        z_interp = w1 * az + w2 * bz + w0 * cz_
        sub_z = zbuf[miny:maxy+1, minx:maxx+1]
        hit = inside & (z_interp < sub_z)
        if not np.any(hit):
            continue
        sub_z[hit] = z_interp[hit]
        sub_c = colbuf[miny:maxy+1, minx:maxx+1]
        sub_c[hit] = (tri_rgb[i] * 255.0).astype(np.uint8)
        maskbuf[miny:maxy+1, minx:maxx+1][hit] = 255
        nrmbuf[miny:maxy+1, minx:maxx+1][hit] = N[i]

    # Add crisp JSRF/BRC ink outlines (silhouette + hard normal crease edges)
    # 1) Silhouette edge via 3px dilation of mask minus mask
    mask_im = Image.fromarray(maskbuf)
    dil = np.array(mask_im.filter(ImageFilter.MaxFilter(5)))
    sil_edge = (dil > 0) & (maskbuf == 0)

    # 2) Internal crease edges where normal dot product drops sharply
    dnx = np.sum(nrmbuf[:, :-1] * nrmbuf[:, 1:], axis=2)
    dny = np.sum(nrmbuf[:-1, :] * nrmbuf[1:, :], axis=2)
    crease = np.zeros((H, W), dtype=bool)
    crease[:, 1:] |= (maskbuf[:, :-1] > 0) & (maskbuf[:, 1:] > 0) & (dnx < 0.55)
    crease[1:, :] |= (maskbuf[:-1, :] > 0) & (maskbuf[1:, :] > 0) & (dny < 0.55)

    # Apply subtle ground shadow ellipse under object bottom
    ys_m, xs_m = np.where(maskbuf > 0)
    if len(ys_m) > 0:
        bot_y = int(ys_m.max())
        cx_s = int(0.5 * (xs_m.min() + xs_m.max()))
        rx_s = max(40, int((xs_m.max() - xs_m.min()) * 0.42))
        ry_s = max(14, int(rx_s * 0.14))
        yy, xx = np.ogrid[:H, :W]
        dist2 = ((xx - cx_s) / float(rx_s))**2 + ((yy - (bot_y + 4)) / float(ry_s))**2
        sh = (dist2 < 1.0) & (maskbuf == 0) & (~sil_edge)
        alpha = np.clip((1.0 - dist2[sh]) * 0.14, 0.0, 0.14)
        colbuf[sh] = (colbuf[sh].astype(np.float32) * (1.0 - alpha[:, None])).astype(np.uint8)

    colbuf[crease] = np.array([22, 24, 34], dtype=np.uint8)
    colbuf[sil_edge] = np.array([16, 18, 28], dtype=np.uint8)

    out_path = OUT_DIR / out_name
    Image.fromarray(colbuf).save(out_path, "PNG")
    return out_path


# ------------------------------------------------------------------
# Part C: Environment Concept Art Landmark Crops (reference)
# ------------------------------------------------------------------
def save_concept_crop(src_path, box_frac, out_name):
    im = Image.open(src_path).convert("RGB")
    W, H = im.size
    crop = im.crop((int(box_frac[0]*W), int(box_frac[1]*H), int(box_frac[2]*W), int(box_frac[3]*H)))
    # Fit on 1024x1024 dark-slate studio mat
    canvas = Image.new("RGB", (1024, 1024), (18, 20, 32))
    scale = min(960 / crop.width, 960 / crop.height)
    nw, nh = int(crop.width * scale), int(crop.height * scale)
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas.paste(resized, ((1024 - nw) // 2, (1024 - nh) // 2))
    p = CROPS_DIR / out_name
    canvas.save(p, "PNG")
    return p


def main():
    generated = []

    # 1-6: Hero Skate Gear clean isolated crops from character sheets
    gear_jobs = [
        ("chrom.jpg", (0.578, 0.102, 0.958, 0.312), None, "board_chrom_hover_clean.png"),
        ("blaze.jpg", (0.568, 0.312, 0.966, 0.446), [(0.0, 0.0, 0.34, 0.34)], "board_blaze_lightning_clean.png"),
        ("talia.jpg", (0.566, 0.282, 0.966, 0.415), [(0.0, 0.0, 0.36, 0.34)], "board_talia_storm_clean.png"),
        ("volt.jpg",  (0.566, 0.088, 0.966, 0.295), None, "inline_skates_volt_clean.png"),
        ("volt.jpg",  (0.566, 0.312, 0.966, 0.446), [(0.0, 0.0, 0.34, 0.34)], "board_volt_circuit_clean.png"),
        ("kira.jpg",  (0.566, 0.088, 0.966, 0.348), None, "board_kira_katakana_clean.png"),
    ]
    for src, box, masks, outn in gear_jobs:
        p = clean_gear_crop(MESHY_IN / src, box, masks, outn)
        generated.append((outn, p))
        print(f"  [CROP]   {outn}")

    # 7-14: Clutter-free 3/4 cel-shaded studio renders from 3D GLBs
    render_jobs = [
        (UPG_DIR / "prop_spray_can_hero.glb",           "spray_can_pickup_clean.png",            28.0, 18.0),
        (UPG_DIR / "boost_pad_hero.glb",                "boost_pad_clean.png",                   32.0, 34.0),
        (UPG_DIR / "prop_vending_pair_hero.glb",        "prop_vending_machine_pair_clean.png",   24.0, 14.0),
        (UPG_DIR / "harbor_pier07_sign_hero.glb",       "harbor_pier07_sign_clean.png",          24.0, 12.0),
        (ENV_GLB / "harbor_gantry_crane.glb",           "harbor_gantry_crane_clean.png",         42.0, 16.0),
        (ENV_GLB / "industrial_floodlight_tower.glb",   "industrial_floodlight_tower_clean.png", 30.0, 14.0),
        (UPG_DIR / "industrial_pipeline_rail_hero.glb", "industrial_pipeline_rail_clean.png",    58.0, 24.0),
        (UPG_DIR / "rooftop_water_tower_hero.glb",      "rooftop_water_tower_clean.png",         28.0, 15.0),
    ]
    for glb, outn, yaw, pitch in render_jobs:
        p = render_glb_cel_studio(glb, outn, yaw_deg=yaw, pitch_deg=pitch, size=1024)
        generated.append((outn, p))
        print(f"  [RENDER] {outn}")

    # Concept art reference crops (4 core districts)
    concept_jobs = [
        ("env_neon_downtown.jpg",     (0.21, 0.42, 0.37, 0.62), "crop_vending_pair_downtown.png"),
        ("env_harbor_district.jpg",   (0.40, 0.27, 0.50, 0.56), "crop_pier07_sign_harbor.png"),
        ("env_harbor_district.jpg",   (0.55, 0.02, 0.97, 0.44), "crop_gantry_crane_harbor.png"),
        ("env_rooftops_district.jpg", (0.04, 0.22, 0.19, 0.52), "crop_water_tower_rooftops.png"),
    ]
    for src, box, outn in concept_jobs:
        save_concept_crop(CONCEPTS / src, box, outn)
        print(f"  [REF]    concept_crops/{outn}")

    # Build 4x4 labeled contact sheet of all 14 *_clean.png inputs
    cols, rows = 4, 4
    cell = 340
    header = 56
    sheet = Image.new("RGB", (cols * cell, header + rows * cell), (22, 25, 36))
    draw = ImageDraw.Draw(sheet)
    draw.text((20, 16), "CyberSkate Meshy Hero Gear & Props Inputs (14 x 1024x1024 Pure-White Studio)", fill=(0, 240, 255))
    for idx, (name, path) in enumerate(generated):
        r, c = divmod(idx, cols)
        x0, y0 = c * cell, header + r * cell
        im = Image.open(path).resize((cell - 20, cell - 46), Image.Resampling.LANCZOS)
        sheet.paste(im, (x0 + 10, y0 + 10))
        draw.rectangle([x0 + 10, y0 + 10, x0 + cell - 11, y0 + cell - 37], outline=(60, 72, 96), width=2)
        label = name.replace("_clean.png", "")
        draw.text((x0 + 14, y0 + cell - 28), f"{idx+1:02d}. {label}", fill=(235, 240, 250))

    cs_path = OUT_DIR / "props_inputs_contact_sheet.png"
    sheet.save(cs_path, "PNG")
    print(f"\nSaved contact sheet: {cs_path} ({sheet.size})")


if __name__ == "__main__":
    main()
