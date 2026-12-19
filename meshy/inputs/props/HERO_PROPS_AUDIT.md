# CyberSkate Hero Gear, Landmarks & Props Audit (Meshy Upgrade Pass)

**Owner:** 3D Environment & Prop Modeler (Pod 3)  
**Target Directory:** `/workspace/CyberSkate/meshy/inputs/props/`  
**Alignment:** `VISION_AND_SPECS.md` v1.3 §2D (60 FPS modular budgets & instancing) & v1.4/v1.5 (JSRF / Bomb Rush Cyberfunk cel-shaded silhouette punch, Y-up, `-Z` forward, `1 unit = 1 m`, bottom-center `Y=0` pivot).

---

## 1. Pipeline Strategy: Meshy Image-to-3D vs. Upgraded Procedural Cel-Shaded GLBs

As the 5 lead playable riders (`chrom`, `blaze`, `talia`, `volt`, `kira`) move to higher-detail Meshy Image-to-3D silhouettes, surrounding hero gear and landmark props need matching visual fidelity **without** breaking WebDemo `sim.ts` physics colliders, grind splines, or v1.3 §2D draw-call/poly budgets.

| Pipeline | Best For | Why |
| :--- | :--- | :--- |
| **Meshy Image-to-3D (`meshy_image_to_3d`)** | Hero skateboards, inline blades, sculptural pickups, and signature district landmarks (vending kiosk, Pier 07 sign, gantry crane, floodlight tower, water tower) | Captures bespoke hard-surface bevels, organic/sculptural deck contours, wheel housings, graffiti graphics, and painted cel-shaded albedo that match the upgraded Meshy characters. |
| **Upgraded Procedural Cel-Shaded GLB (`upgraded_procedural_glb`)** | Exact-collider & snap-grid skate surfaces (grind rails, ramps, kickers, vert ramps, boost pads, monorail segments, street tiles) | Guarantees exact grind spline alignment (`0.46 m / 1.05 m / 3.2 m` tiered rail heights, `1.35 m` snap radius), flush `Y=0` floor contact, crisp 2-material GPU instancing, and strict ≤ 1,500-tri budgets. |

> **Immediate Unblock Pack:** 6 upgraded parametric cel-shaded hero GLBs have already been built and validated under `/workspace/CyberSkate/meshy/inputs/props/upgraded_glb/` so Pod 1 can drop them in immediately while Meshy batch jobs run.

---

## 2. Hero Skate Gear & Gameplay Pickups Audit (P0)

| ID | Character / Role | Current Manifest GLB (Tris) | Reference Source | Recommended Pipeline | Target Budget | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `board_chrom_hover` | Chrom hoverboard | `gear/board_chrom_hover.glb` (2,894) | `chrom.jpg` top-right gear panel | **Meshy Image-to-3D** | ≤ 3,500 tris | Sleek purple/black sculpted hover deck with 5 glowing cyan underside thrusters. Clean isolated crop prepped. |
| `board_blaze_lightning` | Blaze lightning board | `gear/board_blaze_lightning.glb` (2,514) | `blaze.jpg` middle-right gear panel | **Meshy Image-to-3D** | ≤ 3,000 tris | Black street deck with bold gold lightning bolt graphic and gold-rimmed wheels. `GEAR-` label removed. |
| `board_talia_storm` | Talia storm board | `gear/board_talia_storm.glb` (2,534) | `talia.jpg` 2nd right gear panel | **Meshy Image-to-3D** | ≤ 3,000 tris | Electric-blue storm-arc deck with glowing cyan wheel hubs. `GEAR--` label removed. |
| `inline_skates_volt` | Volt inline blades | `gear/skates/inline_skates_volt.glb` (4,776 pair) | `volt.jpg` top-right gear panel | **Meshy Image-to-3D** | ≤ 3,500 tris (per boot, mirrored pair) | High-top cyber boot with cyan circuit straps & 4 glowing cyan wheels. Clean single-boot studio crop prepped. |
| `board_volt_circuit` | Volt circuit board | `gear/board_volt_circuit.glb` (2,662) | `volt.jpg` 2nd right gear panel | **Meshy Image-to-3D** | ≤ 3,000 tris | Matte-black board with cyan circuit emblem & neon wheel rims. `GEAR-` label removed. |
| `board_kira_katakana` | Kira katakana board | `gear/board_kira_katakana.glb` (2,590) | `kira.jpg` top-right gear panel | **Meshy Image-to-3D** | ≤ 3,000 tris | Cream/charcoal deck with gold katakana calligraphy, teal splash, and turquoise wheels. |
| `spray_can_pickup` | Core graffiti pickup | `props/glb/spray_can_pickup.glb` (1,104) | Upgraded hero GLB studio render | **Meshy Image-to-3D** (or `prop_spray_can_hero.glb`, 1,764 tris) | ≤ 2,000 tris | High-visibility collectible; upgraded cel-shaded GLB ready now, Meshy pass optional for organic spray-nozzle detail. |
| `boost_pad` | Flush speed pad | `props/glb/boost_pad.glb` (248) | Upgraded hero GLB studio render | **Upgraded Procedural GLB** (`boost_pad_hero.glb`, 320 tris) | ≤ 1,500 tris | Must stay flush (`2.0 × 0.108 × 3.0 m`) for exact skater wheel clearance & GPU instancing. |

---

## 3. Key District Landmarks & Hero Props Audit (P1 / P2)

### Neon Downtown
- **`prop_vending_machine_pair` / `prop_holo_kiosk`** (Current: 120 / 96 tris): Signature cyan + magenta glowing street kiosk pair visible in `env_neon_downtown.jpg`. **Recommended:** `meshy_image_to_3d` for hero close-up polish (≤ 2,000 tris) with immediate fallback `upgraded_glb/prop_vending_pair_hero.glb` (1,332 tris, illuminated drink bays + 3 shelves of neon cans).
- **`downtown_neon_arch` / `prop_neon_sign_frame` / `prop_vertical_neon_sign`** (Current: 1,068 / 148 / 176 tris): Snap-grid (`4 m` / `1 m`) modular framing; **Recommended:** `upgraded_procedural_glb` with Pod 2 signage atlas to keep draw calls batched.
- **`downtown_monorail_segment`** (Current: 168 tris): Tiled elevated track (`16 m` snap); **Recommended:** `upgraded_procedural_glb` (instanced kit).

### Harbor District
- **`harbor_pier07_sign`** (Current: 228 tris): Iconic glowing cyan `PIER 07` truss sign tower in `env_harbor_district.jpg`. **Recommended:** `meshy_image_to_3d` (≤ 2,000 tris) or drop-in `upgraded_glb/harbor_pier07_sign_hero.glb` (524 tris, double-sided `07` neon border & steel cross-bracing).
- **`harbor_gantry_crane`** (Current: 656 tris): Huge `17.6 × 29.6 × 40.0 m` yellow skyline landmark. **Recommended:** `meshy_image_to_3d` (≤ 4,000 tris LOD0; retain procedural LOD1/LOD2 for distance).
- **`harbor_container_quarter_pipe` / `harbor_container_40ft`** (Current: 1,384 / 1,260 tris): Exact skateable transition curve + wall-ride surface. **Recommended:** `upgraded_procedural_glb` (collider & ramp normal locked).

### Industrial Zone
- **`industrial_pipeline_rail`** (Current: 1,268 tris): Curved `19.0 × 1.45 × 7.38 m` grindable S-pipe in `env_industrial_zone.jpg`. **Recommended:** `upgraded_procedural_glb` (`upgraded_glb/industrial_pipeline_rail_hero.glb`, 1,008 tris, bolted hazard collars + concrete saddle stanchions + exact grind spine).
- **`industrial_floodlight_tower`** (Current: 824 tris): Tall `15.2 m` truss spotlight tower. **Recommended:** `meshy_image_to_3d` (≤ 2,000 tris) for crisper lamp bank & truss silhouettes.

### Rooftops District
- **`rooftop_water_tower`** (Current: 1,372 tris): Iconic `TAG THE SKY` cylindrical rooftop water tower in `env_rooftops_district.jpg`. **Recommended:** `meshy_image_to_3d` (≤ 2,000 tris) or drop-in `upgraded_glb/rooftop_water_tower_hero.glb` (1,684 tris, X-braced legs, wrap-around catwalk, tension hoops, neon graffiti panel).
- **`rooftop_steel_kicker` & `rooftop_neon_vert_ramp`** (Current: 328 / 936 tris): Exact launch angle & vert curve physics surfaces. **Recommended:** `upgraded_procedural_glb` (collider & launch normal locked).

---

## 4. Upgraded Cel-Shaded Hero GLB Validation Summary

All 6 GLBs in `/workspace/CyberSkate/meshy/inputs/props/upgraded_glb/` were validated for glTF 2.0 binary header (`glTF` v2), finite vertices, unit-length normals, exact `Y=0.0` bottom-center pivot, and v1.3 §2D poly budgets:

| File | Triangles / Budget | Materials | Dimensions (W × H × D m) | Pivot `min_y` | Status |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `prop_spray_can_hero.glb` | 1,764 / 2,000 | 9 | `0.736 × 0.808 × 0.736` | `0.000` | **PASS** |
| `prop_vending_pair_hero.glb` | 1,332 / 2,000 | 11 | `2.040 × 1.930 × 0.830` | `0.000` | **PASS** |
| `rooftop_water_tower_hero.glb` | 1,684 / 2,000 | 8 | `6.900 × 10.620 × 6.900` | `0.000` | **PASS** |
| `harbor_pier07_sign_hero.glb` | 524 / 2,000 | 8 | `2.400 × 4.430 × 0.720` | `0.000` | **PASS** |
| `industrial_pipeline_rail_hero.glb` | 1,008 / 1,500 | 5 | `19.807 × 1.530 × 7.218` | `0.000` | **PASS** |
| `boost_pad_hero.glb` | 320 / 1,500 | 6 | `2.000 × 0.108 × 3.000` | `0.000` | **PASS** |
