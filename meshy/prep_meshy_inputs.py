#!/usr/bin/env python3
"""
CyberSkate Meshy Image-to-3D Input Cropper.

Creates clean, isolated, full-body character crops on crisp white canvases with
~7% margin in /workspace/CyberSkate/meshy/inputs/ matching Grok Bot's
<name>_clean.png convention.

- Processes Zeno (character_12_zeno.jpg) + any of the other 6 core riders
  (jinx, razor, vex, witch, inferno, luna) found in assets/concepts/ or meshy/inputs/.
- Processes all 20 rival crew leaders (crews #1-#20) from assets/concepts/,
  removing title bars, color swatches, graffiti tags, and adjacent grunts.

Usage:
  python3 /workspace/CyberSkate/meshy/prep_meshy_inputs.py [--qa]
"""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import List, Optional, Tuple

import numpy as np
from PIL import Image, ImageDraw

WORKSPACE = Path("/workspace/CyberSkate")
CONCEPTS_DIR = WORKSPACE / "assets" / "concepts"
INPUTS_DIR = WORKSPACE / "meshy" / "inputs"

# Normalized crop specs: (out_name, src_name, (x0, y0, x1, y1), whiteouts[(wx0, wy0, wx1, wy1)])
RIVAL_SPECS: List[Tuple[str, str, Tuple[float, float, float, float], List[Tuple[float, float, float, float]]]] = [
    (
        "rival_01_neon_phantoms_leader_clean.png",
        "rival_neon_phantoms.jpg",
        (0.355, 0.02, 0.625, 0.985),
        [
            (0.355, 0.02, 0.445, 0.50),   # left grunt head/torso
            (0.355, 0.72, 0.415, 0.92),   # left grunt legs
            (0.575, 0.02, 0.625, 0.50),   # right grunt head/torso
            (0.595, 0.70, 0.625, 0.92),   # right grunt legs
        ],
    ),
    (
        "rival_02_iron_tide_leader_clean.png",
        "rival_iron_tide.jpg",
        (0.30, 0.00, 0.925, 0.99),
        [
            (0.30, 0.00, 0.60, 0.22),     # title bar
            (0.30, 0.20, 0.545, 0.68),    # grunt #3 behind board
            (0.30, 0.65, 0.45, 0.78),     # grunt #3 feet
            (0.71, 0.78, 0.925, 0.99),    # bottom-right graffiti tag
        ],
    ),
    (
        "rival_03_volt_vandals_leader_clean.png",
        "rival_volt_vandals.jpg",
        (0.265, 0.09, 0.645, 0.99),
        [
            (0.265, 0.09, 0.56, 0.145),   # title bar text
            (0.265, 0.14, 0.37, 0.46),    # left grunt upper
            (0.265, 0.44, 0.34, 0.74),    # left grunt lower
            (0.59, 0.09, 0.645, 0.34),    # right grunt head
            (0.605, 0.34, 0.645, 0.80),   # right grunt body
        ],
    ),
    (
        "rival_04_sky_reapers_leader_clean.png",
        "rival_sky_reapers.jpg",
        (0.17, 0.04, 0.59, 0.99),
        [
            (0.17, 0.04, 0.43, 0.19),     # title bar corner
            (0.525, 0.04, 0.59, 0.34),    # right grunt head/shoulder
            (0.555, 0.34, 0.59, 0.78),    # right grunt wing/leg
        ],
    ),
    (
        "rival_05_metro_ghosts_leader_clean.png",
        "rival_05_metro_ghosts.jpg",
        (0.335, 0.03, 0.60, 0.99),
        [
            (0.335, 0.03, 0.435, 0.25),   # title bar corner
            (0.585, 0.25, 0.60, 0.78),    # right grunt sleeve sliver
        ],
    ),
    (
        "rival_06_chrome_vipers_leader_clean.png",
        "rival_06_chrome_vipers.jpg",
        (0.295, 0.01, 0.645, 0.99),
        [
            (0.295, 0.01, 0.43, 0.20),    # title bar edge
            (0.295, 0.18, 0.385, 0.78),   # left grunt
            (0.595, 0.18, 0.645, 0.80),   # right grunt
        ],
    ),
    (
        "rival_07_solar_kings_leader_clean.png",
        "rival_07_solar_kings.jpg",
        (0.225, 0.02, 0.645, 0.99),
        [
            (0.225, 0.02, 0.43, 0.25),    # title bar corner
            (0.225, 0.23, 0.39, 0.54),    # left grunt upper body
            (0.225, 0.50, 0.355, 0.65),   # left grunt legs above wheel
            (0.615, 0.20, 0.645, 0.86),   # right grunt sliver
        ],
    ),
    (
        "rival_08_frost_bite_leader_clean.png",
        "rival_08_frost_bite.jpg",
        (0.405, 0.02, 0.645, 0.99),
        [
            (0.405, 0.02, 0.45, 0.22),    # title corner
            (0.405, 0.22, 0.445, 0.82),   # left grunt edge
            (0.635, 0.22, 0.645, 0.82),   # right grunt edge
        ],
    ),
    (
        "rival_09_crimson_shoguns_leader_clean.png",
        "rival_09_crimson_shoguns.jpg",
        (0.35, 0.01, 0.68, 0.99),
        [
            (0.35, 0.01, 0.43, 0.16),     # title corner
            (0.35, 0.18, 0.42, 0.88),     # left grunt
            (0.65, 0.18, 0.68, 0.88),     # right grunt
        ],
    ),
    (
        "rival_10_pixel_punkz_leader_clean.png",
        "rival_10_pixel_punkz.jpg",
        (0.28, 0.06, 0.595, 0.97),
        [
            (0.28, 0.06, 0.415, 0.27),    # title bar corner
            (0.575, 0.24, 0.595, 0.82),   # right grunt edge
        ],
    ),
    (
        "rival_11_venom_drift_leader_clean.png",
        "rival_11_venom_drift.jpg",
        (0.365, 0.01, 0.605, 0.99),
        [
            (0.365, 0.16, 0.41, 0.80),    # left grunt edge
            (0.595, 0.16, 0.605, 0.80),   # right grunt edge
        ],
    ),
    (
        "rival_12_starlight_divas_leader_clean.png",
        "rival_12_starlight_divas.jpg",
        (0.38, 0.02, 0.655, 0.99),
        [
            (0.38, 0.02, 0.468, 0.20),    # "REW" title text
            (0.38, 0.22, 0.435, 0.85),    # left grunt edge
            (0.63, 0.22, 0.655, 0.85),    # right grunt edge
        ],
    ),
    (
        "rival_13_rust_jackals_leader_clean.png",
        "rival_13_rust_jackals.jpg",
        (0.255, 0.00, 0.665, 0.99),
        [
            (0.255, 0.00, 0.48, 0.25),    # title bar + smudge
            (0.255, 0.24, 0.435, 0.68),   # left grunt
            (0.655, 0.20, 0.665, 0.85),   # right grunt edge
        ],
    ),
    (
        "rival_14_bass_breakers_leader_clean.png",
        "rival_14_bass_breakers.jpg",
        (0.34, 0.145, 0.66, 0.965),
        [
            (0.34, 0.145, 0.60, 0.175),   # title underline
            (0.34, 0.24, 0.375, 0.80),    # left grunt edge
            (0.64, 0.24, 0.66, 0.80),     # right grunt edge
        ],
    ),
    (
        "rival_15_cyber_monks_leader_clean.png",
        "rival_15_cyber_monks.jpg",
        (0.39, 0.02, 0.66, 0.99),
        [
            (0.39, 0.02, 0.44, 0.24),     # title corner
            (0.39, 0.26, 0.415, 0.80),    # left grunt edge
        ],
    ),
    (
        "rival_16_apex_predators_leader_clean.png",
        "rival_16_apex_predators.jpg",
        (0.355, 0.11, 0.60, 0.99),
        [
            (0.355, 0.11, 0.60, 0.155),   # title bar edge
            (0.355, 0.18, 0.385, 0.80),   # left grunt edge
        ],
    ),
    (
        "rival_17_glitch_witches_leader_clean.png",
        "rival_17_glitch_witches.jpg",
        (0.335, 0.00, 0.675, 0.985),
        [
            (0.335, 0.00, 0.43, 0.25),    # title bar corner
            (0.335, 0.24, 0.38, 0.80),    # left grunt edge
            (0.665, 0.24, 0.675, 0.80),   # right grunt edge
        ],
    ),
    (
        "rival_18_night_owls_leader_clean.png",
        "rival_18_night_owls.jpg",
        (0.36, 0.08, 0.67, 0.99),
        [
            (0.36, 0.08, 0.46, 0.18),     # title bar corner
            (0.36, 0.18, 0.395, 0.82),    # left grunt edge
            (0.64, 0.32, 0.67, 0.92),     # right grunt body
        ],
    ),
    (
        "rival_19_turbo_kitsune_leader_clean.png",
        "rival_19_turbo_kitsune.jpg",
        (0.355, 0.02, 0.67, 0.99),
        [
            (0.355, 0.02, 0.45, 0.21),    # title corner
            (0.355, 0.24, 0.385, 0.82),   # left grunt edge
            (0.655, 0.24, 0.67, 0.82),    # right grunt edge
        ],
    ),
    (
        "rival_20_zero_gravity_leader_clean.png",
        "rival_20_zero_gravity.jpg",
        (0.34, 0.045, 0.64, 0.99),
        [
            (0.34, 0.045, 0.44, 0.20),    # title corner
            (0.34, 0.20, 0.395, 0.82),    # left grunt edge
            (0.625, 0.20, 0.64, 0.82),    # right grunt edge
        ],
    ),
]

CORE_RIDER_NAMES = ["zeno", "jinx", "razor", "vex", "witch", "inferno", "luna"]


def find_core_rider_source(name: str) -> Optional[Path]:
    candidates = [
        CONCEPTS_DIR / f"character_12_{name}.jpg",
        CONCEPTS_DIR / f"character_{name}.jpg",
        CONCEPTS_DIR / f"{name}.jpg",
        CONCEPTS_DIR / f"{name}.png",
        INPUTS_DIR / f"{name}.jpg",
        INPUTS_DIR / f"{name}.png",
    ]
    for p in candidates:
        if p.exists():
            return p
    for p in sorted(CONCEPTS_DIR.glob(f"*{name}*.jpg")) + sorted(CONCEPTS_DIR.glob(f"*{name}*.png")):
        if not p.name.startswith("rival_"):
            return p
    return None


def whiten_paper_bg(im: Image.Image) -> Image.Image:
    """Turn off-white paper/sketch background cleanly into pure white so whiteout masks are seamless."""
    arr = np.array(im.convert("RGB"), dtype=np.int16)
    cmax = arr.max(axis=2)
    cmin = arr.min(axis=2)
    sat = cmax - cmin
    near_white = (cmin >= 224) & (sat <= 18)
    arr[near_white] = 255
    return Image.fromarray(arr.astype(np.uint8), mode="RGB")


def place_on_clean_canvas(crop: Image.Image, target_h: int = 1024, margin_frac: float = 0.07) -> Image.Image:
    """
    Trim pure-white border around crop, scale cleanly, and center on a crisp
    white canvas with comfortable ~7% margin for Meshy Image-to-3D.
    """
    crop = whiten_paper_bg(crop)
    arr = np.array(crop)
    fg = np.any(arr < 245, axis=2)
    ys, xs = np.where(fg)
    if len(xs) > 0:
        x0, x1 = int(xs.min()), int(xs.max()) + 1
        y0, y1 = int(ys.min()), int(ys.max()) + 1
        crop = crop.crop((x0, y0, x1, y1))

    cw, ch = crop.size
    inner_h = int(round(target_h * (1.0 - 2 * margin_frac)))
    scale = inner_h / max(1, ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)

    pad_x = max(int(round(target_h * margin_frac)), int(round(nw * margin_frac)))
    pad_y = int(round(target_h * margin_frac))
    out_w = max(nw + 2 * pad_x, int(round(target_h * 0.56)))
    out_h = nh + 2 * pad_y

    canvas = Image.new("RGB", (out_w, out_h), (255, 255, 255))
    ox = (out_w - nw) // 2
    oy = (out_h - nh) // 2
    canvas.paste(resized, (ox, oy))
    return canvas


def crop_with_whiteouts(
    src_path: Path,
    crop_box: Tuple[float, float, float, float],
    whiteouts: List[Tuple[float, float, float, float]],
    target_h: int = 1024,
) -> Image.Image:
    im = Image.open(src_path).convert("RGB")
    w, h = im.size
    draw = ImageDraw.Draw(im)
    for wx0, wy0, wx1, wy1 in whiteouts:
        draw.rectangle(
            [int(round(wx0 * w)), int(round(wy0 * h)), int(round(wx1 * w)), int(round(wy1 * h))],
            fill=(255, 255, 255),
        )
    x0, y0, x1, y1 = crop_box
    cropped = im.crop((
        int(round(x0 * w)),
        int(round(y0 * h)),
        int(round(x1 * w)),
        int(round(y1 * h)),
    ))
    return place_on_clean_canvas(cropped, target_h=target_h)


def build_contact_sheet(paths: List[Path], out_path: Path, cols: int = 5, cell_w: int = 260, cell_h: int = 360) -> None:
    if not paths:
        return
    rows = (len(paths) + cols - 1) // cols
    canvas = Image.new("RGB", (cols * cell_w, rows * cell_h), (24, 26, 32))
    draw = ImageDraw.Draw(canvas)
    for idx, p in enumerate(paths):
        im = Image.open(p).convert("RGB")
        tw, th = cell_w - 16, cell_h - 32
        scale = min(tw / im.width, th / im.height)
        nw, nh = int(im.width * scale), int(im.height * scale)
        thumb = im.resize((nw, nh), Image.Resampling.LANCZOS)
        r_i, c_i = divmod(idx, cols)
        ox = c_i * cell_w + (cell_w - nw) // 2
        oy = r_i * cell_h + 24 + (th - nh) // 2
        canvas.paste(thumb, (ox, oy))
        draw.rectangle([ox, oy, ox + nw, oy + nh], outline=(90, 95, 110), width=1)
        label = p.stem.replace("_leader_clean", "").replace("_clean", "")
        draw.text((c_i * cell_w + 8, r_i * cell_h + 6), label, fill=(240, 244, 255))
    canvas.save(out_path)


def main() -> int:
    ap = argparse.ArgumentParser(description="Prep isolated Meshy character crops")
    ap.add_argument("--qa", action="store_true", help="Also generate QA contact sheets in /tmp/")
    args = ap.parse_args()

    INPUTS_DIR.mkdir(parents=True, exist_ok=True)
    rider_outputs: List[Path] = []
    missing_riders: List[str] = []

    # 1. Core riders
    for name in CORE_RIDER_NAMES:
        src = find_core_rider_source(name)
        if src is None:
            missing_riders.append(name)
            continue
        if name == "zeno":
            # character_12_zeno.jpg layout (864x1152): left half full body, swatches x>=0.45, top rule y<0.115
            out_im = crop_with_whiteouts(
                src,
                crop_box=(0.015, 0.115, 0.505, 0.99),
                whiteouts=[
                    (0.455, 0.115, 0.505, 0.36),   # color swatches column (clear of right bicep)
                ],
                target_h=1200,
            )
        else:
            # Standard portrait character sheet (matching chrom.jpg/blaze.jpg 1500x2250): left ~54% full body
            out_im = crop_with_whiteouts(
                src,
                crop_box=(0.01, 0.09, 0.54, 0.99),
                whiteouts=[
                    (0.46, 0.09, 0.54, 0.36),
                ],
                target_h=1200,
            )
        out_path = INPUTS_DIR / f"{name}_clean.png"
        out_im.save(out_path, optimize=True)
        rider_outputs.append(out_path)
        print(f"[OK] {out_path.name} ({out_im.size[0]}x{out_im.size[1]}) <- {src.name}")

    if missing_riders:
        print(f"[MISSING SOURCE CONCEPTS] Core riders not on disk yet: {', '.join(missing_riders)}")

    # 2. All 20 Rival Crew leaders
    rival_outputs: List[Path] = []
    for out_name, src_name, box, whiteouts in RIVAL_SPECS:
        src = CONCEPTS_DIR / src_name
        if not src.exists():
            print(f"[WARN] Missing rival sheet: {src}")
            continue
        out_im = crop_with_whiteouts(src, box, whiteouts, target_h=1024)
        out_path = INPUTS_DIR / out_name
        out_im.save(out_path, optimize=True)
        rival_outputs.append(out_path)
        print(f"[OK] {out_path.name} ({out_im.size[0]}x{out_im.size[1]}) <- {src_name}")

    if args.qa:
        if rider_outputs:
            build_contact_sheet(rider_outputs, Path("/tmp/qa_riders.png"), cols=max(1, min(4, len(rider_outputs))), cell_w=320, cell_h=460)
            print("Saved /tmp/qa_riders.png")
        if rival_outputs:
            build_contact_sheet(rival_outputs, Path("/tmp/qa_rivals_20.png"), cols=5, cell_w=260, cell_h=360)
            print("Saved /tmp/qa_rivals_20.png")

    print(f"Summary: {len(rider_outputs)} core rider crop(s), {len(rival_outputs)} rival leader crop(s) written.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
