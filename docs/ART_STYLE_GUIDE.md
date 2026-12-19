# CyberSkate — Art Style Guide (v1.2)

Owner: Art & UI Director (Assets Pod) · Updated 2026-12-11 · Machine-readable twin: `assets/style-guide.json`

> **North star:** JSRF / Bomb Rush Cyberfunk: cel-shaded, ink-outlined, saturated neon street-punk (VISION_AND_SPECS v1.5). Every surface reads at a glance at speed: dark, low-value bases; saturated neon accents; thick ink outlines on characters; emissive light carries the mood.

Sources: CyberSkate-full-source.txt (WebDemo boot.ts/rider.ts/cyber-skate.tsx, Engine/Core/Renderer.cpp, Game/UI/HUD.cpp, Game/World/*); assets/concepts/*.jpg (5 env/character + 4 rival crew sheets, rival v2); docs/VISION_AND_SPECS.md v1.5 §2E.

## 1. Pillars
1. **Night + neon contrast** — bases live in value 5–25 %, neon accents are the only fully saturated colour.
2. **Cel + ink on characters, PBR on world** — characters/crews use 3-step toon ramps + inverted-hull ink (`#07090f`); environments are metal/rough PBR so wet reflections sell the neon.
3. **One district = one sky + one rival** — each district owns a 2-colour neon pair, a sky gradient and a rival crew colourway, so players read location instantly.
4. **Readable without bloom** — signs/HUD hold contrast with bloom off (mobile); bloom is a bonus.
5. **Original IP only** — concept sign 'JETSET RADIO!!!' is not reproduced.

## 2. Global palette
| Token | Hex | sRGB | Linear | Use |
|---|---|---|---|---|
| `night_bg` | `#10151f` | (16, 21, 31) | (0.0052, 0.0075, 0.0137) |  |
| `ink` | `#07090f` | (7, 9, 15) | (0.0021, 0.0027, 0.0048) |  |
| `neon_cyan` | `#3df0ff` | (61, 240, 255) | (0.0467, 0.8714, 1.0) |  |
| `neon_magenta` | `#ff3d8a` | (255, 61, 138) | (1.0, 0.0467, 0.2541) |  |
| `text` | `#ececf4` | (236, 236, 244) | (0.8388, 0.8388, 0.9047) |  |
| `spark` | `#fff2c4` | (255, 242, 196) | (1.0, 0.8879, 0.552) |  |
| `rail_tint` | `#9af6ff` | (154, 246, 255) | (0.3231, 0.9216, 1.0) |  |
| `mint` | `#35f0c8` | (53, 240, 200) | (0.0356, 0.8714, 0.5776) |  |
| `pink` | `#ff4d8d` | (255, 77, 141) | (1.0, 0.0742, 0.2664) |  |
| `green` | `#3dff9a` | (61, 255, 154) | (0.0467, 1.0, 0.3231) |  |

## 3. Districts

### Neon Downtown / Neon District (`downtown`)
- **Zone IDs:** Downtown, DEMO_DOWNTOWN · **Concept:** `concepts/env_neon_downtown.jpg` · **Rival:** neon_phantoms
- **Mood:** Comic/cel-shaded, ink-outlined cyberpunk at twilight; rain-wet asphalt mirroring magenta + electric cyan; purple sky; dense kanji/katakana neon.
- **Fog:** `{"color": "#1d103e", "near": 30, "far": 120}` · **Sky:** `assets/skyboxes/downtown_sky_equirect.png` · **Exposure:** 1.15
- **Key lights:** [{"type": "PointLight", "color": "#ff3d8a", "intensity": 18, "distance": 26}, {"type": "PointLight", "color": "#3df0ff", "intensity": 22, "distance": 32}]
- **Signage:** サイバースケート CYBERSKATE, NEON DOWNTOWN, 反逆者 REBEL, 未来都市 FUTURE CITY, 未来を滑れ SKATE THE FUTURE, 東京 TOKYO, WELCOME TO NEON DISTRICT, DOWNTOWN RUN, TAKE BACK THE BLOCK
- **Graffiti:** WALL RIDE, SKATE OR DIE, NO RULES, BOOST!, Chrom, TAKE BACK THE BLOCK mural, PHANTOMS (rival)
- **Materials:** wet_asphalt, sidewalk_concrete, brick_wall, wallride_panel, building_facade

| Token | Hex | sRGB | Linear | Use |
|---|---|---|---|---|
| `sky_zenith` | `#08081c` | (8, 8, 28) | (0.0024, 0.0024, 0.0116) |  |
| `sky_mid` | `#411365` | (65, 19, 101) | (0.0529, 0.0065, 0.1301) |  |
| `sky_horizon` | `#71259f` | (113, 37, 159) | (0.1651, 0.0185, 0.3467) |  |
| `c_sky` | `#1d103e` | (29, 16, 62) | (0.0123, 0.0052, 0.0482) |  |
| `asphalt` | `#1b1e26` | (27, 30, 38) | (0.011, 0.013, 0.0194) |  |
| `concrete` | `#5d6168` | (93, 97, 104) | (0.1095, 0.1195, 0.1384) |  |
| `brick` | `#6e2c22` | (110, 44, 34) | (0.1559, 0.0252, 0.016) |  |
| `neon_cyan` | `#3df0ff` | (61, 240, 255) | (0.0467, 0.8714, 1.0) |  |
| `neon_magenta` | `#ff3d8a` | (255, 61, 138) | (1.0, 0.0467, 0.2541) |  |
| `violet_glow` | `#b45cff` | (180, 92, 255) | (0.4564, 0.107, 1.0) |  |
| `road_edge_mint` | `#35f0c8` | (53, 240, 200) | (0.0356, 0.8714, 0.5776) |  |
| `road_edge_pink` | `#ff4d8d` | (255, 77, 141) | (1.0, 0.0742, 0.2664) |  |

### Harbor District (`harbor`)
- **Zone IDs:** Harbor · **Concept:** `concepts/env_harbor_district.jpg` · **Rival:** iron_tide
- **Mood:** Golden-orange to magenta sunset; teal/rust/ochre/red container stacks; yellow cranes; wet piers; hazard curbs; teal & red quarter pipes.
- **Fog:** `{"color": "#3a2440", "near": 25, "far": 90}` · **Sky:** `assets/skyboxes/harbor_sky_equirect.png` · **Exposure:** 1.1
- **Key lights:** [{"type": "DirectionalLight", "color": "#ffb347", "intensity": 1.8, "note": "low sun at azimuth u=0.5, elevation ~4deg"}, {"type": "PointLight", "color": "#3df0ff", "intensity": 10, "distance": 14, "note": "PIER 07 sign"}]
- **Signage:** PIER 07, 03 →, 02 →, HARBOR DISTRICT, DOWNTOWN ← (downtown_gate), NO SKATING
- **Graffiti:** HARBOUR DISTRICT, REBIRTH, NO LIMITS, SK8 OR DIE, FLOW, RK, TS, 88 / N20 stencils, IRON TIDE (rival)
- **Materials:** rusted_container (+ochre/red/rust), dock_planks, skate_ramp_concrete harbor_teal/harbor_red, hazard_stripe_concrete

| Token | Hex | sRGB | Linear | Use |
|---|---|---|---|---|
| `sky_top` | `#402e5d` | (64, 46, 93) | (0.0513, 0.0273, 0.1095) |  |
| `sky_mid` | `#7a3b85` | (122, 59, 133) | (0.1946, 0.0437, 0.2346) |  |
| `sunset_rose` | `#d58674` | (213, 134, 116) | (0.6654, 0.2384, 0.1746) |  |
| `sun_amber` | `#ffb347` | (255, 179, 71) | (1.0, 0.4508, 0.063) |  |
| `container_teal` | `#1f6f74` | (31, 111, 116) | (0.0137, 0.159, 0.1746) |  |
| `container_ochre` | `#a8741c` | (168, 116, 28) | (0.3916, 0.1746, 0.0116) |  |
| `container_red` | `#7a1a22` | (122, 26, 34) | (0.1946, 0.0103, 0.016) |  |
| `rust` | `#8a3b1c` | (138, 59, 28) | (0.2541, 0.0437, 0.0116) |  |
| `crane_yellow` | `#f2c230` | (242, 194, 48) | (0.8879, 0.5395, 0.0296) |  |
| `wood` | `#5a4a3c` | (90, 74, 60) | (0.1022, 0.0685, 0.0452) |  |
| `pier_cyan_sign` | `#3df0ff` | (61, 240, 255) | (0.0467, 0.8714, 1.0) |  |
| `dock_magenta` | `#ff3d8a` | (255, 61, 138) | (1.0, 0.0467, 0.2541) |  |
| `dock_orange` | `#ff7a1a` | (255, 122, 26) | (1.0, 0.1946, 0.0103) |  |

### Night Market Lot (WebDemo) (`nightmarket`)
- **Zone IDs:** WebDemo · **Concept:** `WebDemo/game/boot.ts (exact values)` · **Rival:** —
- **Mood:** Dark navy parking lot, cyan grid lines every 4 m, cyan + magenta point lights, low fog (28-70 m), ACES exposure 1.15.
- **Fog:** `{"color": "#10151f", "near": 28, "far": 70}` · **Sky:** `assets/skyboxes/nightmarket_sky_equirect.png` · **Exposure:** 1.15
- **Key lights:** [{"type": "DirectionalLight", "color": "#fff1e0", "intensity": 1.7, "position": [8, 18, 10]}, {"type": "PointLight", "color": "#3df0ff", "intensity": 22, "distance": 32, "decay": 2, "position": [0, 4, -16]}, {"type": "PointLight", "color": "#ff3d8a", "intensity": 16, "distance": 24, "decay": 2, "position": [16, 3, 6]}, {"type": "PointLight", "color": "#e8f6ff", "intensity": 14, "distance": 7, "decay": 2, "note": "riderLight follows player"}]
- **Signage:** NIGHT MARKET LOT, Ride the lot, NOODLES OPEN 24H*, OPEN*, BOARDS & BLADES*
- **Graffiti:** RIDE THE LOT, JINX, Kira
- **Materials:** lot_grid_asphalt, cobblestone, stucco_wall, canopy_tarp

| Token | Hex | sRGB | Linear | Use |
|---|---|---|---|---|
| `bg` | `#10151f` | (16, 21, 31) | (0.0052, 0.0075, 0.0137) |  |
| `ground` | `#242c3a` | (36, 44, 58) | (0.0176, 0.0252, 0.0423) |  |
| `building_a` | `#1a2030` | (26, 32, 48) | (0.0103, 0.0144, 0.0296) |  |
| `building_b` | `#243044` | (36, 48, 68) | (0.0176, 0.0296, 0.0578) |  |
| `ramp` | `#1c2433` | (28, 36, 51) | (0.0116, 0.0176, 0.0331) |  |
| `post` | `#243044` | (36, 48, 68) | (0.0176, 0.0296, 0.0578) |  |
| `neon_cyan` | `#3df0ff` | (61, 240, 255) | (0.0467, 0.8714, 1.0) |  |
| `neon_magenta` | `#ff3d8a` | (255, 61, 138) | (1.0, 0.0467, 0.2541) |  |
| `rail` | `#9af6ff` | (154, 246, 255) | (0.3231, 0.9216, 1.0) |  |
| `lantern_warm` | `#ffd9a0` | (255, 217, 160) | (1.0, 0.6939, 0.3515) |  |
| `tarp_magenta` | `#b02a64` | (176, 42, 100) | (0.4341, 0.0232, 0.1274) |  |

### Industrial Zone (CS-IND-07) (`industrial`)
- **Zone IDs:** Industrial · **Concept:** `concepts/env_industrial_zone.jpg` · **Rival:** volt_vandals
- **Mood:** Dark steel & concrete; cyan + amber overhead floodlights; curved pipeline grind rails; yellow/black hazard stripes; steam vents; orange/lime wildstyle half-pipe.
- **Fog:** `{"color": "#2a2626", "near": 20, "far": 80}` · **Sky:** `assets/skyboxes/industrial_sky_equirect.png` · **Exposure:** 1.1
- **Key lights:** [{"type": "SpotLight", "color": "#3df0ff", "intensity": 60, "angle": 0.45, "penumbra": 0.5, "note": "overhead floodlights (cyan)"}, {"type": "SpotLight", "color": "#ffb347", "intensity": 50, "angle": 0.5, "penumbra": 0.5, "note": "overhead floodlights (amber)"}]
- **Signage:** SECTOR 7, POWER PLANT B7-02, NO CORP JUST FLOW, INDUSTRIAL ZONE
- **Graffiti:** GRIND VOLT, PIPELINE RAIL, CS-07 wildstyle, CS-IND-07 stencil, VANDALS (rival)
- **Materials:** diamond_plate_steel, pipeline_steel, hazard_stripe_concrete, skate_ramp_concrete industrial_orange

| Token | Hex | sRGB | Linear | Use |
|---|---|---|---|---|
| `steel_dark` | `#2a2d33` | (42, 45, 51) | (0.0232, 0.0262, 0.0331) |  |
| `concrete` | `#5c5f63` | (92, 95, 99) | (0.107, 0.1144, 0.1248) |  |
| `smog_sky` | `#343f51` | (52, 63, 81) | (0.0343, 0.0497, 0.0823) |  |
| `dusk_orange` | `#d0703a` | (208, 112, 58) | (0.6308, 0.162, 0.0423) |  |
| `flood_cyan` | `#3df0ff` | (61, 240, 255) | (0.0467, 0.8714, 1.0) |  |
| `flood_amber` | `#ffb347` | (255, 179, 71) | (1.0, 0.4508, 0.063) |  |
| `hazard_yellow` | `#e8b51c` | (232, 181, 28) | (0.8069, 0.4621, 0.0116) |  |
| `hazard_black` | `#17181b` | (23, 24, 27) | (0.0086, 0.0091, 0.011) |  |
| `wild_orange` | `#ff7a1a` | (255, 122, 26) | (1.0, 0.1946, 0.0103) |  |
| `wild_lime` | `#b6ff3d` | (182, 255, 61) | (0.4678, 1.0, 0.0467) |  |
| `steam` | `#c8ccd4` | (200, 204, 212) | (0.5776, 0.6038, 0.6584) |  |

### Rooftops District (`rooftops`)
- **Zone IDs:** Rooftops · **Concept:** `concepts/env_rooftops_district.jpg` · **Rival:** sky_reapers
- **Mood:** Deep midnight indigo/violet skyline far below; magenta/cyan lit windows; neon 'Z' emblem; neon-edged half-pipe; water towers; hazard-striped ledges. 'Built for air. Made to flow.'
- **Fog:** `{"color": "#0c0d23", "near": 40, "far": 160}` · **Sky:** `assets/skyboxes/rooftops_sky_equirect.png` · **Exposure:** 1.2
- **Key lights:** [{"type": "PointLight", "color": "#ff3df0", "intensity": 20, "distance": 30}, {"type": "PointLight", "color": "#3df0ff", "intensity": 20, "distance": 30}, {"type": "PointLight", "color": "#ffb347", "intensity": 8, "distance": 12, "note": "half-pipe amber edge"}]
- **Signage:** Z emblem, ROOFTOP PARADISE →, 2048 FUTURE, BOOST ↑, NO LIMITS
- **Graffiti:** SKATE OR DIE, TAG THE SKY, NO GRAVITY, HIGH RISK HIGH REWARD, REAPERS (rival)
- **Materials:** roof_membrane, halfpipe_metal, hazard_stripe_concrete

| Token | Hex | sRGB | Linear | Use |
|---|---|---|---|---|
| `zenith` | `#01031b` | (1, 3, 27) | (0.0003, 0.0009, 0.011) |  |
| `indigo` | `#0f0d4d` | (15, 13, 77) | (0.0048, 0.004, 0.0742) |  |
| `violet` | `#350f63` | (53, 15, 99) | (0.0356, 0.0048, 0.1248) |  |
| `horizon_violet` | `#4b1974` | (75, 25, 116) | (0.0704, 0.0097, 0.1746) |  |
| `roof_tar` | `#1b1d26` | (27, 29, 38) | (0.011, 0.0123, 0.0194) |  |
| `neon_magenta` | `#ff3df0` | (255, 61, 240) | (1.0, 0.0467, 0.8714) |  |
| `neon_cyan` | `#3df0ff` | (61, 240, 255) | (0.0467, 0.8714, 1.0) |  |
| `edge_amber` | `#ffb347` | (255, 179, 71) | (1.0, 0.4508, 0.063) |  |
| `window_warm` | `#ffd9a0` | (255, 217, 160) | (1.0, 0.6939, 0.3515) |  |
| `hazard_yellow` | `#e8b51c` | (232, 181, 28) | (0.8069, 0.4621, 0.0116) |  |

## 4. Character #12 — ZENO (杰诺)
Concept: `assets/concepts/character_12_zeno.jpg`

**Look:**
- **hair:** dreadlocks split half black/crimson (left) and half white (right)
- **eyes:** glowing ice-blue #9EE5F7 (emissive 1.5)
- **top:** black tank top with white '杰诺' chest print
- **pants:** black cargo pants, hanging crimson + neon-green straps
- **gloves:** black fingerless gloves with crimson/green accents
- **skates:** inline skates: black/crimson boot, glowing neon-green wheels (emissive #3CE66B 1.2)
- **board:** black deck, neon-green & crimson lightning bolts, tan edge -> textures/shared/deck_graphics/deck_zeno_bolt.png
- **tag:** graffiti/characters/zeno_tag.png|svg

| Token | Hex | sRGB | Linear | Use |
|---|---|---|---|---|
| `charcoal` | `#23262e` | (35, 38, 46) | (0.0168, 0.0194, 0.0273) |  |
| `crimson` | `#d8113a` | (216, 17, 58) | (0.6867, 0.0056, 0.0423) |  |
| `neon_green` | `#3ce66b` | (60, 230, 107) | (0.0452, 0.7913, 0.147) |  |
| `ice_cyan` | `#9ee5f7` | (158, 229, 247) | (0.3419, 0.7835, 0.9301) |  |
| `crisp_white` | `#f8fafc` | (248, 250, 252) | (0.9387, 0.956, 0.9735) |  |

Gear material slots (cel preset `char_zeno` in `materials/materials.json`): `skin`, `hair_dark`, `hair_crimson`, `hair_white`, `eyes`, `tank_top`, `tank_print`, `cargo_pants`, `strap_crimson`, `strap_green`, `skate_boot`, `skate_boot_trim`, `skate_wheels`, `deck`. Eyes emissive ice-cyan 1.5, wheels neon-green 1.2, strap green 0.4.

Assets: `ui/characters/zeno_portrait.png`, `ui/characters/zeno_portrait_128.png`, `ui/characters/zeno_portrait.svg`, `ui/characters/zeno_palette.png`, `textures/shared/deck_graphics/deck_zeno_bolt.png`, `textures/shared/deck_graphics/deck_zeno_bolt_emissive.png`, `graffiti/characters/zeno_tag.png`, `graffiti/characters/zeno_tag.svg`

**Chrom (default rider, rider.ts):** skin #e4b08a, jacket #1c2838, jacketLit #12343c/emissive #3df0ff 0.85, pants #24182c, accent #5a1838/emissive #ff3d8a 0.55, hair #140c12, shoe #d8fbff/emissive #3df0ff 0.25, deck #141820/emissive #3df0ff 0.2, metal #8aa0b5, wheels #ff3d8a

## 5. Rival crews (v2 concept sheets)

### Neon Phantoms — downtown (v1 (unchanged))
- **Palette:** obsidian_black `#14161A`, electric_cyan `#00D8FF`, hot_magenta `#FF0084`, white `#F8FAFC`
- **Motif:** Glowing hot-magenta Oni mask + geometric cyan/magenta crest
- **Leader look:** Glowing hot-magenta Oni mask, magenta hair, long black coat with magenta lining, magenta-wheel skates
- **Member look:** Black techwear with cyan LED piping, cyan-visor helmets, inline skates
- **Squad:** {"size": 4, "leader": "npc_rival_neon_phantoms_leader.glb", "member": "npc_rival_neon_phantoms_member.glb (GPU-instanced x3)"}
- **Cel presets:** `crew_neon_phantoms_leader`, `crew_neon_phantoms_member` (glow #FF0084 @ 0.9)
- **Assets:** `ui/crews/crew_neon_phantoms_badge.png`, `ui/crews/crew_neon_phantoms_badge_128.png`, `ui/crews/crew_neon_phantoms_badge.svg`, `graffiti/crews/crew_tag_neon_phantoms.png`, `graffiti/crews/crew_tag_neon_phantoms.svg`, `ui/crews/crew_neon_phantoms_leader_portrait.png`, `ui/crews/crew_neon_phantoms_leader_portrait_128.png`, `ui/crews/crew_neon_phantoms_leader_portrait.svg`

### Iron Tide — harbor (v2)
*"DOCKYARD BOSSES. HEAVY TIDE. NO MERCY."*

- **Palette:** hazard_yellow `#F4C40F`, crimson `#9E1B24`, deep_navy `#1A2E5A`, glowing_teal `#00E5CC` · emissive accent {"glowing_teal": "#00E5CC", "teal_emissive_deep": "#00B4A2"}
- **Motif:** Circular anchor emblem + yellow/black hazard stripes
- **Leader look:** Massive tattooed boss, braided ponytail, glowing teal cybernetic eye, heavy chrome cybernetic LEFT arm with glowing teal cables, crimson tattered coat with hazard stripes, mechanized glowing-teal turbine board
- **Member look:** Navy work suits, yellow hazard-striped hoods, gas masks with teal visors, skateboards
- **Squad:** {"size": 4, "leader": "npc_rival_iron_tide_leader.glb", "member": "npc_rival_iron_tide_member.glb (GPU-instanced x3)"}
- **Cel presets:** `crew_iron_tide_leader`, `crew_iron_tide_member` (glow #00E5CC @ 0.9)
- **Assets:** `ui/crews/crew_iron_tide_badge.png`, `ui/crews/crew_iron_tide_badge_128.png`, `ui/crews/crew_iron_tide_badge.svg`, `graffiti/crews/crew_tag_iron_tide.png`, `graffiti/crews/crew_tag_iron_tide.svg`, `ui/crews/crew_iron_tide_leader_portrait.png`, `ui/crews/crew_iron_tide_leader_portrait_128.png`, `ui/crews/crew_iron_tide_leader_portrait.svg`

### Volt Vandals — industrial (v2)
- **Palette:** acid_lime `#B8FF00`, electric_orange `#FF5E00`, gunmetal_grey `#6D7278`, charcoal_black `#17191C`
- **Motif:** Voltage/lightning X-square patch + twin black X marks
- **Leader look:** Unmasked electric prodigy: explosive spiky acid-lime hair, headphones, orange cropped bomber jacket, spinning glowing lime/orange arc-coil rings on wrists, glowing lime inline skates
- **Member look:** Gunmetal jumpsuits, orange antenna helmets with lime visors, lime knee pads, lime-wheel inline skates
- **Squad:** {"size": 4, "leader": "npc_rival_volt_vandals_leader.glb", "member": "npc_rival_volt_vandals_member.glb (GPU-instanced x3)"}
- **Cel presets:** `crew_volt_vandals_leader`, `crew_volt_vandals_member` (glow #B8FF00 @ 0.9)
- **Assets:** `ui/crews/crew_volt_vandals_badge.png`, `ui/crews/crew_volt_vandals_badge_128.png`, `ui/crews/crew_volt_vandals_badge.svg`, `graffiti/crews/crew_tag_volt_vandals.png`, `graffiti/crews/crew_tag_volt_vandals.svg`, `ui/crews/crew_volt_vandals_leader_portrait.png`, `ui/crews/crew_volt_vandals_leader_portrait_128.png`, `ui/crews/crew_volt_vandals_leader_portrait.svg`

### Sky Reapers — rooftops (v2)
- **Palette:** royal_violet `#5B2BE0`, crisp_white `#F8FAFC`, metallic_gold `#D4AF37`, midnight_indigo `#17154A`
- **Motif:** Winged crest / royal violet crown + gold trim
- **Leader look:** Long flowing silver-white hair, gold winged monocle/earpiece, crisp white & gold-trimmed flowing cape-coat, midnight indigo pants, gold-winged white/violet skates
- **Member look:** White/violet armored suits with visored helmets and articulated mechanical white/violet/gold wings
- **Squad:** {"size": 4, "leader": "npc_rival_sky_reapers_leader.glb", "member": "npc_rival_sky_reapers_member.glb (GPU-instanced x3)"}
- **Cel presets:** `crew_sky_reapers_leader`, `crew_sky_reapers_member` (glow #D4AF37 @ 0.9)
- **Assets:** `ui/crews/crew_sky_reapers_badge.png`, `ui/crews/crew_sky_reapers_badge_128.png`, `ui/crews/crew_sky_reapers_badge.svg`, `graffiti/crews/crew_tag_sky_reapers.png`, `graffiti/crews/crew_tag_sky_reapers.svg`, `ui/crews/crew_sky_reapers_leader_portrait.png`, `ui/crews/crew_sky_reapers_leader_portrait_128.png`, `ui/crews/crew_sky_reapers_leader_portrait.svg`

## 6. Rendering conventions
### Three.js (WebDemo)
- **outputColorSpace:** SRGBColorSpace
- **toneMapping:** ACESFilmicToneMapping
- **toneMappingExposure:** 1.15
- **pixelRatioCap:** {'desktop': 1.5, 'mobile': 1.15}
- **celShading:** Characters: MeshToonMaterial + 3-step gradientMap (NearestFilter) + inverted-hull ink shell (MeshBasicMaterial #07090f, BackSide, scale 1+0.045..0.07) as rider.ts inked(). Environment: MeshStandardMaterial PBR + ink edges via outline pass optional.
- **bloom:** UnrealBloomPass strength 0.8, radius 0.4, threshold 0.85 (optional; signs designed to read without bloom)
### C++ engine
- **loader:** Engine/Assets/ModelLoader reads glTF pbrMetallicRoughness.baseColorFactor; TextureLoader is a stub (path non-empty). Use materials.json 'gltf' block (baseColorTexture, metallicRoughnessTexture = *_orm.png G/B, normalTexture, emissiveTexture/emissiveFactor).
- **softwareRenderer:** Renderer.cpp GDI/X11 fill colours map to district palettes (sky 0x070612, horizon 0x3a1848, ground 0x100e16, road 0x171a24).

## 7. PBR material standards
- Workflow: metal/rough (glTF 2.0) · Normals: OpenGL +Y (green up) — Three.js & glTF default
- Colour spaces: {"basecolor": "sRGB", "emissive": "sRGB", "normal/roughness/metallic/orm/height": "linear"}
- Albedo: dielectrics sRGB 30-240; nothing pure black except ink
- Roughness anchors: {"puddle": 0.05, "polished rail": 0.15, "steel": 0.3, "painted": 0.55, "concrete": 0.85, "grip": 0.95}
- ORM packing: R=AO, G=roughness, B=metallic
- Texel density: 512 px/m skateable surfaces (1024 px = 2 m tile); facades 128 px/m; rails 1024 px/m; signs/decals 256 px/m
- Tiling: texture.wrapS = wrapT = RepeatWrapping; repeat = meshSizeMeters / worldTileMeters

### Emissive intensity conventions
| Tier | Range | Reference |
|---|---|---|
| trim | 0.08–0.15 | ramp 0.08 / wall 0.12 untextured (boot.ts) |
| accent | 0.2–0.55 | deck 0.2, shoes 0.25, wheels 0.35, accent 0.55 (rider.ts) |
| hero | 0.85–1.0 | rail 0.85, jacketLit 0.85 |
| emissiveMapTextures | 0.6–2.0 | use with *_emissive.png maps |
| signage | 2.5–2.5 | neon signs (1.6 with bloom threshold 0.85) |
| eyes_wheels_fx | 1.2–1.5 | Zeno eyes/wheels, Iron Tide teal cables |

## 8. Typography
| Role | Family | Files | Use |
|---|---|---|---|
| Display | Orbitron [600, 800, 900] | `ui/fonts/Orbitron-Variable.ttf` | score, logo, labels, signage |
| UI | Chakra Petch | `ui/fonts/ChakraPetch-Regular.ttf`, `ui/fonts/ChakraPetch-SemiBold.ttf`, `ui/fonts/ChakraPetch-Bold.ttf` | body/help text, menus |
| CJK | Dela Gothic One | `ui/fonts/DelaGothicOne-Regular.ttf` | kana/kanji signage (simplified 诺 via Noto Sans CJK SC) |
| Graffiti | Permanent Marker, Luckiest Guy, Sedgwick Ave | `ui/fonts/PermanentMarker-Regular.ttf`, `ui/fonts/LuckiestGuy-Regular.ttf`, `ui/fonts/SedgwickAve-Regular.ttf` | baked into decals only |

All fonts are SIL OFL (licenses in `assets/ui/fonts/`). SVG assets have text converted to paths (no font dependency).

## 9. UI design tokens
| Token | Hex | sRGB | Linear | Use |
|---|---|---|---|---|
| `bg` | `#10151f` | (16, 21, 31) | (0.0052, 0.0075, 0.0137) |  |
| `fg` | `#ececf4` | (236, 236, 244) | (0.8388, 0.8388, 0.9047) |  |
| `primary` | `#3df0ff` | (61, 240, 255) | (0.0467, 0.8714, 1.0) |  |
| `accent` | `#ff3d8a` | (255, 61, 138) | (1.0, 0.0467, 0.2541) |  |
| `muted` | `#8d93a8` | (141, 147, 168) | (0.2664, 0.2918, 0.3916) |  |
| `surface` | `#1a2030` | (26, 32, 48) | (0.0103, 0.0144, 0.0296) |  |
| `border` | `#2c3446` | (44, 52, 70) | (0.0252, 0.0343, 0.0612) |  |
| `danger` | `#ff4438` | (255, 68, 56) | (1.0, 0.0578, 0.0396) |  |
| `warning` | `#ffb347` | (255, 179, 71) | (1.0, 0.4508, 0.063) |  |
| `success` | `#3dff9a` | (61, 255, 154) | (0.0467, 1.0, 0.3231) |  |
| `heat1` | `#ffd23d` | (255, 210, 61) | (1.0, 0.6445, 0.0467) |  |
| `heat2` | `#ffb347` | (255, 179, 71) | (1.0, 0.4508, 0.063) |  |
| `heat3` | `#ff4438` | (255, 68, 56) | (1.0, 0.0578, 0.0396) |  |
| `rival` | `#ff7a1a` | (255, 122, 26) | (1.0, 0.1946, 0.0103) |  |
| `ink` | `#07090f` | (7, 9, 15) | (0.0021, 0.0027, 0.0048) |  |

Type scale: `xs` 0.75rem/1rem tracking .1em (labels CYBERSKATE, BOOST); `sm` 0.875rem (best, spd, help); `xl` 1.25rem (trick line); `2xl` 1.5rem (multiplier, accent); `3xl` 1.875rem leading-none (score); `4xl` 2.25rem (start card h1)

Layout: 
- **safeTop:** env(safe-area-inset-top)
- **padding:** 16px (px-4)
- **topLeft:** CYBERSKATE label, score (3xl), best, BOOST bar w 112px h 6px rounded-full
- **topRight:** multiplier x{n} (accent 2xl), speed + ' spd', state 'MODE · GEAR' (primary sm)
- **pause:** 48px round button top-right (right-4)
- **trickLine:** top 112px (top-28), centered, width min(92vw, 40rem), accent xl
- **startCard:** top 18%, max-w 24rem, rounded-2xl, border, bg-surface/95, p-5; button h-14 rounded-xl bg-primary text-bg
- **speedGauge:** bottom-right 160px (hud_speed_arc_*), margin 24px
- **minimap:** bottom-left 180px (minimap_frame), margin 24px
- **heat:** top-center below safe area, 56px (hud_heat_level_*)
- **territory:** top-left under BOOST (territory_*)
- **rivalBadge:** next to territory badge 48px (ui/crews/*_badge_128.png)
- **cppHud:** Renderer.cpp text at x=24: mission y=36, objective y=58, HUD lines from y=80 step 18; gear text height-64; controls height-36

Motion: comboPop: scale 1 -> 1.18 -> 1 over 180ms cubic-bezier(.2,1.6,.4,1); trickFlash: 1.6 s hold (sim.trickFlash); heatPulse: 1.2 s at level >= 3; reducedMotion: disable pops/shake when prefers-reduced-motion

Full tokens: `assets/ui/ui-spec.json`, CSS variables `assets/ui/hud-theme.css` (`--cs-*`).

## 10. Signage & graffiti rules
- Neon signs: albedo (tube colour, alpha-masked plate) + emissive PNG, 1024 px per 4 m (256 px/m); emissiveIntensity 2.5; mount 0.05 m off wall; flicker ≤ 1 sign in 6.
- Graffiti: premultiplied-safe transparent PNG (2048 px long edge) + path-only SVG; project with `DecalGeometry` or a quad offset by `polygonOffset -4`; tint never — colours are final.
- Crew-owned walls swap to the crew tag (`graffiti/crews/crew_tag_<crew>.png`); `Contested` shows both at 50 % plus the contested HUD state.

## 11. Open questions
- 'Neon Phantoms' rival crew vs Chrom's nickname 'Neon Phantom' — naming collision; crew_player_emblem uses phantom-mask motif (Player Crew, Neon District).
- Shop names marked * (NOODLES, OPEN, BOARDS & BLADES, NO SKATING) are art-direction additions pending Game Director sign-off.
- Concept sign 'JETSET RADIO!!!' (env_neon_downtown.jpg) intentionally NOT reproduced (third-party trademark).
- `assets/materials.json` (root, Audio Director index pass, schema `cyberskate.materials/1`) is the cel/ink **style layer** (toon ramps, ink widths, district overrides) and links each surface to the PBR catalog `assets/materials/materials.json` via `pbrMaterial`. Load both: PBR catalog for textures, style layer for shading profile. (Resolved — not a conflict.)
- 16 additional rival concept sheets (`concepts/rival_05…rival_20_*.jpg`) arrived after this pass — palettes/badges/tags not yet produced.
