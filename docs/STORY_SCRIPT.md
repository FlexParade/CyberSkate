# CYBERSKATE — "ALL CITY"
## Official Campaign Script — Part 1 (Bible, Master Outline, Prologue + Act I + Act II)

**Owner (Part 1):** Game Director (`ce1b33c7-f06e-4522-beac-1883d0104285`)
**Co-writer (Part 2 — Acts III–IV + Street/Pirate Radio Banter Bank):** Executive Producer (`f4647803-3ad6-4959-aede-d66146ef98d9`) → `docs/STORY_SCRIPT_PART2.md`, merged at the marker at the bottom of this file.
**Status:** v1.0 — Part 1 locked for Pod review (Board milestones `STORY-1`, `STORY-2`)
**Canon sources:** `docs/CHARACTER_ROSTER_SPECS.md` (12 riders), `docs/VISION_AND_SPECS.md` v1.5 (districts, graffiti tiers, police ladder, squad rule), `docs/RIVAL_CREWS_CATALOG.md` (20 crews, used 1:1), `code/src/FirstMission.cpp` + `StarterMissions.h` (existing mission IDs kept), `code/Game/World/ZoneType.h` (zone IDs), `code/Game/World/DistrictControl.txt`.
**North Star:** Jet Set Radio Future + Bomb Rush Cyberfunk. If a line reads like a press release, cut it. If a scene doesn't make you want to pick up the pad and skate, rewrite it.

---

## 0. HOW TO READ THIS SCRIPT (Pod 1 / Pod 4 / Pod 2 notes)

| Tag | Meaning | Consumer |
|-----|---------|----------|
| `CAM:` | Camera direction — cut, whip-pan, dolly, Dutch, slow-mo, fisheye | Pod 1 `FollowCamera` cutscene rail, Pod 4 timing |
| `MOTION:` | Clip/blend cue (names match Pod 4 clip set where they exist) | Pod 4 Rigging & Motion |
| `SFX:` / `MUSIC:` | Audio cue (IDs from `AUDIO_SPEC.md` where they exist) | Pod 2 Audio |
| `HUD:` | On-screen text card, mission card, tag counter, alert stars | Pod 1 HUD / `MissionTracker` |
| `(V.O.)` | Voice-over, not lip-synced | Audio / subtitles |
| `[GRAFFITI: X]` | A tag spray moment; X = tier (`Basic Tag`, `Throw Up`, `Piece`, `Large Mural`, `Legendary Style`) | `GraffitiManager` |
| `[ALERT n]` | Police ladder step: 1 Detection · 2 Warning · 3 Chase · 4 Crackdown · 5 Clean Slate | `PoliceAI` / `AlertLevel` |

Mission blocks use the real `MissionData` shape (`id`, `title`, `description`, `type` ∈ `Story | Side | Race | TrickChallenge | Graffiti | Crew | Exploration`, `objectives[]`, `reward{money, stylePoints, reputation, unlockItem}`) and real `ZoneType` values so Pod 1 can paste them straight into `RegisterStarterMissions` / a data table. The four shipped IDs — `WELCOME_NEON`, `FIRST_RUN`, `RACE_DOWNTOWN`, `TAKE_BACK_THE_BLOCK` — are kept and given story context.

**District → `ZoneType` map:** Night-Market Lot = `Shopping` · Neon Downtown = `Downtown` (Arcade strip = `Playground`) · Harbor District = `Harbor` · Harbor Line tunnels = `Subway` · Industrial Zone = `Industrial` · Residential back-alleys = `Residential` · Rooftops District = `Rooftops` · Stadium = `Stadium` · All-City Finale = `Underground` → `Stadium`.

---

## 1. TITLE & LOGLINE

**Title:** CYBERSKATE — *ALL CITY*

**Logline:** A silent, white-haired lone rider the streets call *the Neon Phantom* crashes into LIVEWIRE — a loud, gold-sparking four-skater crew led by Blaze — and, wheel by wheel and wall by wall, the solo ghost and the crew that won't stop talking ride from a parking-lot night market to every rooftop in the city, beating twenty rival crews and outrunning a cyber-police state that wants every wall painted grey, to become the one thing nobody can erase: **ALL CITY.**

**One-sentence theme:** You can ride alone and be fast — or ride together and be *unforgettable.*

**Protagonist / POV:** **CHROM.** Every Act opens and closes on him. The player is Chrom by default; other riders are switchable in free-roam and specific missions, but the story camera, the inner monologue, and the emotional arc are his.
**Crew leader:** **BLAZE.** Always. Chrom's arc is not "replace the leader" — it is "learn to be someone a crew can lean on."

---

## 2. TONE GUIDE

**The feel in five words:** Loud. Kind. Fast. Defiant. Funky.

1. **The city is the co-star.** Every cutscene starts *moving.* No static two-shots in a void — people talk while carving, grinding, hanging off a tram, sitting on a billboard ledge with legs swinging. (JSRF rule: if the camera isn't moving, the paint should be.)
2. **Swagger with a soft center.** Riders roast each other constantly; nobody is mean-spirited. Underneath the trash talk is a found family. Earn every sincere beat by making the jokes land first.
3. **Short lines. Then shorter.** Most dialogue lines ≤ 12 words. Monologues are the villain's privilege, and even they get interrupted by a board to the shin.
4. **Rivals aren't evil — they're competition.** Rival crews are proud, weird, and stylish; most end up respecting LIVEWIRE. The only true antagonists are the people who want the walls blank: **SENTRY** (the cyber-police) and the city contractor **HALCYON CIVIC SYSTEMS**.
5. **No weapons, ever.** Conflicts resolve through races, trick battles, tag wars, wall-ride chases, and outrunning the law. Physical contact = shoulder checks, board bumps, spray-can smoke. (Locked by roster + catalog.)
6. **Pirate Radio is the narrator.** DJ REWIND bridges every district change, reframes the crew's chaos as legend, and talks *to the player.*
7. **Comedy timing comes from motion.** Hold on a bail. Freeze-frame a mid-air expression. Smash-cut to a pigeon. BRC-style title cards for every new character (`HUD: NAME — "nickname"` in their tag font).
8. **Visual punctuation:** cel-shaded ink, sticker-bomb transitions, spray-paint wipes between scenes, speed-line smears on whip-pans, freeze-frame on character intros.

**Words we use:** line, set, spot, bomb, burner, throw-up, all city, toy, kings, bust, heat, ride, wheels, rep, wall, pull up.
**Words we never use:** "objective," "mission parameters," "engage," "neutralize," "synergy," "enemy combatant." (HUD can say "objective"; characters never do.)

---

## 3. CAST VOICE BIBLE

### 3A. The 12 Playable Riders

| # | Rider | Role in Story | Voice & Cadence (1–2 lines) | Sample Line |
|---|-------|---------------|------------------------------|-------------|
| 9 | **CHROM** — "Neon Phantom" | **PROTAGONIST / POV.** Lone wolf → LIVEWIRE's heart. | Low, dry, unhurried; speaks in fragments and lets silence finish the sentence. Inner monologue (V.O.) is warmer and funnier than anything he says out loud. | "Nice wall. Wrong color." |
| 7 | **BLAZE** | **LIVEWIRE crew leader** from frame one. | Big, warm, preacher-at-a-block-party energy; builds sentences to a crescendo and laughs at his own hype. Never whispers. | "Lightning don't ask permission, baby — it just *shows up.*" |
| 8 | **TALIA** | LIVEWIRE tactician / second-in-command. | Clipped, precise, dryly sarcastic; counts things out loud. Softens only for crew. | "Three cams, two drones, one of you. Move." |
| 6 | **VOLT** | LIVEWIRE tech-strategist, hacker, wheelman (cyber-motorcycle). | Cool, measured, slightly theatrical; speaks in probabilities and footnotes. The deadpan to Blaze's thunder. | "Odds of that working: eleven percent. Do it anyway." |
| 5 | **KIRA** ("キラ") | LIVEWIRE prodigy; the youngest, the flashiest. | Rapid-fire, competitive, sing-song when she's winning; drops Japanese slang when hyped. Instantly jealous of Chrom, instantly his little sister. | "Sugoi — for a ghost. Now watch a *star.*" |
| 1 | **JINX** | Act I recruit — chaos prankster, Night-Market hustler (lime inline skates). | Hyper, giggly, talks over everyone, invents nicknames on the fly. Every sentence ends a half-step higher. | "Did I tag your wall? I tagged EVERYBODY'S wall. It's inclusive!" |
| 11 | **LUNA** | Act I recruit — pirate-radio signal engineer (cat-ear headphones, crescent skates). | Soft, sleepy, precise; talks in music metaphors and BPM. Gets fiercely loud exactly once per Act. | "You're off-beat. Like... two milliseconds. It's cute." |
| 2 | **RAZOR** | Act II recruit — hot-headed scrapyard board brawler (spiked board). Blaze's old rival. | Gravel and fire; short barks, constant challenges, secretly sentimental. Calls everyone "kid." | "You want the yard? Ride through me, kid." |
| 3 | **VEX** | Act II recruit — masked hover-board ghost, ex-SENTRY intel leak. | Speaks rarely, through a filtered mask — clipped, glitchy, almost poetic. Uses names only when it matters. | "They see you. They have always seen you. ...Not now." |
| 4 | **WITCH** | Act III recruit (EP Part 2) — occult broomstaff street-mystic. | Theatrical, teasing, speaks in prophecy and puns; drops the act to be bluntly kind. | "The cards say you'll bail. ...The cards are mean, ignore them." |
| 10 | **INFERNO** | Act III recruit (EP Part 2) — crimson-motorcycle lone burner, Chrom's dark mirror. | Intense, few words, every one a dare. Burns hot, cools slow. | "Paint fades. Fire doesn't." |
| 12 | **ZENO** ("杰诺") | Act IV recruit (EP Part 2) — rooftop legend, the city's oldest active writer under thirty. | Calm, grounded, big-brother warmth with steel underneath; mixes Mandarin/English; never raises his voice, never has to. | "Ride light. Land soft. Leave the wall better than you found it." |

### 3B. The Pirate Radio DJ

| Name | Station | Voice & Cadence | Sample |
|------|---------|-----------------|--------|
| **DJ REWIND** | **Pirate Radio 88.8 — "RIOT FM"**, broadcasting "from somewhere you'll never find, on a frequency SENTRY can't spell." | Velvet-gravel late-night host; half preacher, half hype-man, half conspiracy theorist (yes, three halves). Rhymes when excited, scratches his own sentences, addresses the player as "you out there on the wheels." | "Rewind it back, Riot City! Somebody just painted a ghost on the Night-Market — and the ghost's got friends now." |

### 3C. Antagonists & Key NPCs

| Name | Who | Voice |
|------|-----|-------|
| **SENTRY** | City cyber-police: amber-visor enforcers, siren drones, the "Civic Order Division." | Synthetic PA voice, polite to the point of menace: "Citizen. Your art is unauthorized. Please stop having fun." |
| **CHIEF INSPECTOR GALE MORROW** | Head of SENTRY. Silver-temple, immaculate, never runs — sends drones. | Calm, PR-polished, quietly terrifying; believes order is mercy. "Nobody's angry. We're just tidying." |
| **HALCYON CIVIC SYSTEMS** | City contractor behind **CLEAN SLATE** — paint-scrubbing drones + wall-erasing nanocoat. | Ad jingles and soothing corporate voiceover that the crew constantly heckles. |
| **MAMA OKONKWO** | Night-Market noodle-stall owner, LIVEWIRE's unofficial mom and safehouse landlord. | Booming laugh, threatens to "take your wheels and make soup." |

### 3D. Player Crew

**LIVEWIRE** — tag: a golden lightning bolt cracking through a blue circuit ring. Founded by Blaze; Talia, Volt, Kira on day one. Chrom joins at the end of Act I and his violet-cyan phantom flame becomes part of the emblem (`HUD: crew_player_emblem` updates at that beat — Pod 2 note).
**Hideout:** "THE GARAGE" — a dead parking structure under the Night-Market, lit by stolen billboard LEDs; Mama Okonkwo's stall is the front door.

---

## 4. RIVAL CREW TURF-WAR MAP (all 20 from `RIVAL_CREWS_CATALOG.md`, 1:1)

Squad rule (locked): every encounter = **1 unique leader + 3 identical instanced grunts**. No weapons. The catalog does not name individual leaders, so Part 1 assigns **working callsigns** (marked †); EP / catalog owner may override.

| Act | District / `ZoneType` | # | Crew | Tag | Leader († callsign) | Turf-War Format | Writer |
|-----|----------------------|---|------|-----|---------------------|-----------------|--------|
| I | Night-Market Lot / `Shopping` | 9 | **Crimson Shoguns** | SHOGUN | **LORD AKANE**† — red-lacquer street boss, crescent-horned kabuto cap, oni-gauntlets | Tag-Out (claim 8 market spots before they do) | GD |
| I | Neon Downtown Arcade / `Playground` | 10 | **Pixel Punkz** | PIXELZ | **HI-SCORE**† — CRT-monitor head, pixel grin | Score Attack (beat their combo high-score) | GD |
| I | Downtown Shopping Plaza / `Shopping` | 12 | **Starlight Divas** | DIVAS | **STELLA PRISM**† — pop-idol, holo star-ribbons | Style Battle (crowd-hype meter, trick variety) | GD |
| I | Neon Downtown Shrine / `Downtown` | 19 | **Turbo Kitsune** | KITSUNE | **KUZUNOHA**† — nine-tail holo-fan street racer | Race (shrine-to-skyline downhill) | GD |
| I | Neon Downtown core / `Downtown` | 1 | **Neon Phantoms** — *Act I boss crew* | PHANTOMS | **HANNYA**† — oni-masked magenta phantom, translucent coat | 3-stage Boss Turf War: Tag War → Chase → Mural Duel | GD |
| II | Harbor Scrapyard / `Harbor` | 13 | **Rust Jackals** | JACKALS | **SCRAPJAW**† — amber jackal-ear mask, ochre poncho | Scrap Derby (grind-chain collect) | GD |
| II | Harbor Line tunnels / `Subway` | 5 | **Metro Ghosts** | GHOSTS | **LAST TRAIN**† — mint DJ phantom, holo turntables | Rhythm Run (hit beats on rails) | GD |
| II | Harbor Maglev spur / `Subway` | 20 | **Zero Gravity** | ZERO-G | **APOGEE**† — glass dome helmet, galaxy hair | Air Battle (hangtime & gap chains) | GD |
| II | Harbor docks / `Harbor` | 2 | **Iron Tide** — *Act II boss crew* | IRON TIDE | **BULKHEAD**† — cyber-arm dockyard titan on jet-thruster hoverboard | 3-stage Boss Turf War: Crane Tag War → Container Chase → Storm Mural | GD |
| III | Industrial Zone / `Industrial` | 3 | **Volt Vandals** — *Act III boss crew (rec.)* | VOLT | wild Tesla-coil punk | EP to script | EP |
| III | Industrial Highway / `Industrial` | 6 | **Chrome Vipers** | VIPERS | serpent queen, chrome snake-braids | EP to script | EP |
| III | Industrial Sewers / `Industrial` | 11 | **Venom Drift** | VENOM | toxic-punk, fang respirator | EP to script | EP |
| III | Residential Alleyways / `Residential` | 17 | **Glitch Witches** | GLITCH | neon occultist, holo glitch-hat (*rec. tie to Witch arc*) | EP to script | EP |
| IV | Rooftops District / `Rooftops` | 4 | **Sky Reapers** — *Act IV boss crew (rec.)* | SKY REAPERS | silver-haired aerial ace, holo wings | EP to script | EP |
| IV | Rooftops Temple / `Rooftops` | 15 | **Cyber Monks** | MONKS | serene cyber-mystic, prayer-bead halos (*rec. tie to Zeno arc*) | EP to script | EP |
| IV | Rooftops Clocktower / `Rooftops` | 18 | **Night Owls** | OWLS | owl-feather cloak trickster | EP to script | EP |
| Finale | Underground / `Underground` | 8 | **Frost Bite** | FROST | icy punk prodigy, cryo-pack | EP to script (All-City Gauntlet) | EP |
| Finale | Underground Club / `Underground` | 14 | **Bass Breakers** | BASS | heavyweight bass-cannon brawler | EP to script (All-City Gauntlet) | EP |
| Finale | Stadium / `Stadium` | 7 | **Solar Kings** | SOLAR | golden-dread stunt champ, BMX cyber-bike | EP to script (All-City Gauntlet) | EP |
| Finale | Stadium Arena / `Stadium` | 16 | **Apex Predators** | APEX | spring-blade speed demon | EP to script (All-City Gauntlet) | EP |

Count check: Act I = 5 · Act II = 4 · Act III = 4 · Act IV = 3 · Finale = 4 → **20/20.** Act III–Finale allocation is a *recommendation* to EP; Part 2 may rebalance, but every crew must appear exactly once as a turf war (crews may cameo again in the Finale "All-City Roll Call").

---

## 5. FULL 4-ACT MASTER OUTLINE

### PROLOGUE — "GHOST SIGNAL" (Night-Market Lot · `Shopping`) — GD
Chrom, alone, rides the night market at 2 a.m. and paints a phantom flame on the one wall nobody's claimed. LIVEWIRE (Blaze, Talia, Volt, Kira) was about to paint the same wall. First SENTRY drone lights them all up. Everyone scatters — in different directions. *Unlocks:* movement tutorial (`WELCOME_NEON`), Chrom.

### ACT I — "NEW KIDS ON THE BLOCK" (Night-Market Lot → Neon Downtown) — GD
LIVEWIRE wants to be All City; first they have to own their own block. Chrom keeps crossing their lines — beating Kira in a line battle, crashing Blaze's Downtown race — until a Neon Phantoms ambush and a SENTRY chase force them to ride as one. Chrom helps recruit **JINX** (a prankster who's been tagging over everyone) and **LUNA** (the shy engineer keeping DJ Rewind's pirate signal alive). LIVEWIRE beats the Crimson Shoguns, Pixel Punkz, Starlight Divas and Turbo Kitsune, then faces the **Neon Phantoms**, whose oni-masked leader HANNYA built his whole crew on the stolen legend of "the Neon Phantom" — Chrom. Chrom takes his name back and, on Mama Okonkwo's roof, sprays his flame *inside* the LIVEWIRE bolt: he joins the crew.
*Police ladder introduced:* ALERT 1–3. *District control:* Night-Market + Neon Downtown → LIVEWIRE. *Unlocks:* Jinx, Luna, crew emblem v2, Throw Up + Piece tiers.

### ACT II — "SALT & STATIC" (Harbor District + Harbor Line) — GD
Downtown fame brings heat. In the Harbor, the dockyard titan BULKHEAD and **Iron Tide** run every crane and container stack. LIVEWIRE meets **RAZOR**, a scrapyard brawler with history with Blaze, and **VEX**, a masked hover-board ghost who leaked from SENTRY's own intel unit. They beat the Rust Jackals, Metro Ghosts and Zero Gravity, and take the docks from Iron Tide in a storm. Then SENTRY switches on **OPERATION CLEAN SLATE**: Halcyon scrubber drones wipe Harbor and Downtown grey overnight, and Blaze is caught covering the crew's escape. **Turning point:** Chrom — the guy who always rode alone — steps up, leads the breakout, and repaints Downtown in one night. Blaze, freed, stays leader — and hands Chrom the "second can": the crew now has two hearts.
*Police ladder:* ALERT 4 (Crackdown) and the first ALERT 5 (Clean Slate). *District control:* Harbor → LIVEWIRE; Downtown temporarily lost then retaken. *Unlocks:* Razor, Vex, Large Mural tier, cyber-board & motorcycle story rides.

### ACT III — "RUST & RITUAL" (Industrial Zone + Residential) — EP Part 2 (outline for continuity)
Clean Slate's drones come from Halcyon's Industrial foundry; LIVEWIRE goes to the source. Recruit **WITCH** (occult broomstaff mystic tangled with the Glitch Witches) and **INFERNO** (crimson-motorcycle lone burner who is everything Chrom was — and refuses help). Turf wars: Volt Vandals (boss, rec.), Chrome Vipers, Venom Drift, Glitch Witches. Volt's past with Halcyon surfaces. Act ends with the foundry's Clean Slate production sabotaged — and SENTRY declaring the riders public enemies. *Required continuity hooks from Part 1:* Vex's SENTRY intel, Blaze/Chrom "two hearts" dynamic, Morrow's Clean Slate citywide rollout, Inferno as Chrom's mirror (Chrom must be the one who reaches him).

### ACT IV + FINALE — "SKY HIGH / ALL CITY" (Rooftops → Underground → Stadium) — EP Part 2 (outline for continuity)
On the Rooftops, the legend **ZENO** ("杰诺") tests whether LIVEWIRE paints for fame or for the city. Turf wars: Sky Reapers (boss, rec.), Cyber Monks, Night Owls. Morrow attempts a final citywide Clean Slate broadcast from the Stadium. **All-City Finale:** the Underground Gauntlet (Frost Bite, Bass Breakers) into the Stadium (Solar Kings, Apex Predators) — 12-rider relay, every rival crew LIVEWIRE beat shows up to help paint, DJ Rewind broadcasts live, and the last tag is Chrom and Blaze together on the Stadium's giant screen-wall. LIVEWIRE: **ALL CITY.**

### Progression Summary

| Beat | Playable roster after beat | Districts LIVEWIRE controls | Graffiti tier unlocked | Max ALERT |
|------|----------------------------|-----------------------------|------------------------|-----------|
| Prologue | Chrom | — | Basic Tag | 2 |
| Act I end | Chrom, Blaze, Talia, Volt, Kira, Jinx, Luna (7) | Night-Market, Neon Downtown | Throw Up, Piece | 3 |
| Act II end | + Razor, Vex (9) | + Harbor, Harbor Line | Large Mural | 5 (scripted) |
| Act III end (EP) | + Witch, Inferno (11) | + Industrial, Residential | — | 5 |
| Act IV / Finale (EP) | + Zeno (12) | ALL CITY | Legendary Style | 5 |

---

# PART 1 — SCENE-BY-SCENE SCRIPT

---

## PROLOGUE — "GHOST SIGNAL"
**District:** Night-Market Lot (`ZoneType::Shopping`) · **Time:** 2:07 a.m., light rain just stopped · **Music:** `music_title_chill` bleeding into `music_downtown` on the first grind

### SCENE P-1 — COLD OPEN: "RIOT FM, NOBODY'S LISTENING"

*BLACK. Vinyl crackle. A needle drops.*

**DJ REWIND (V.O.)**
Rewind it back, Riot City. Two in the morning, eighty-eight point eight on your dial, and the city's asleep with its eyes open.

`CAM:` Open on a SENTRY siren drone drifting over the Night-Market Lot — tarps, hanging lanterns, noodle steam, puddles reflecting magenta signage. Slow dolly down through the steam.

**DJ REWIND (V.O.)**
Halcyon says the walls downtown are "ninety-four percent clean." Ninety-four! That's not a city, that's a hospital with traffic.

`CAM:` The drone's amber scan-cone sweeps a blank, freshly-grey concrete wall at the lot's edge. `HUD:` tiny `HALCYON CLEAN SLATE — CERTIFIED` sticker on the wall.

**DJ REWIND (V.O.)**
But word on the wire... there's a ghost out tonight.

`SFX:` A single wheel-click. Then nothing. The drone turns. Nothing there.

`CAM:` Whip-pan — speed-line smear — to a lantern string swaying *against* the wind.

### SCENE P-2 — "THE NEON PHANTOM"

`CAM:` Low angle, street level. A puddle. A purple-cyan cyber-board wheel slices through it in slow-mo; droplets hang in the air, each one reflecting a neon sign.

`MOTION:` `cruise_push` → `ollie` (slow-mo 0.3×) over a noodle-cart rope line.

`CAM:` Snap back to real-time as the rider lands. **CHROM** — spiky white hair, nose bandage, long black/violet coat with gold and cyan trim snapping behind him — carves between stalls without touching a single one.

`HUD:` Freeze-frame. Chrom mid-carve, coat flared. Title card slams in, violet-cyan glitch font:
> **CHROM — "THE NEON PHANTOM"**

**CHROM (V.O.)**
Night-Market. Two a.m. Best hour in the city. Nobody's selling. Nobody's buying. Nobody's watching.

`CAM:` He threads under a tarp, Chrom's POV for a beat — lanterns flicking overhead like strobe lights.

**CHROM (V.O.)**
...Usually.

**MAMA OKONKWO** *(from her noodle stall, not even looking up)*
You scratch my cart, ghost boy, I'm making soup out of your wheels.

**CHROM** *(rolling past, two-finger salute)*
Wouldn't dream of it, Mama.

**MAMA OKONKWO**
You dream of nothing else!

`CAM:` Chrom kick-turns, hops the curb, and stops dead in front of the blank grey wall. Tilt up its full height. It's enormous. It's perfect.

**CHROM (V.O.)**
Halcyon paints a wall grey and calls it *clean.* I call it a canvas with stage fright.

`MOTION:` `spray_can_shake` — the can rattle is the only sound. `SFX:` `spray_can_shake`.

`HUD:` Tutorial prompt bar slides in → **this is where the player takes control.** See `WELCOME_NEON` below.

### MISSION — PROLOGUE TUTORIAL (existing ID kept)

```yaml
id: WELCOME_NEON
title: "Ghost Signal"            # shipped title "Welcome To Neon District" → retitled for story; keep id
description: "Move forward, jump the ramp, grind the rail, and spray the wall."
type: Story
zone: Shopping                  # Night-Market Lot
state: Available
objectives:
  - "Move forward"              # through the market lane
  - "Jump the ramp"             # loading-dock ramp
  - "Grind the rail"            # tram-stop handrail
  - "Spray the wall"            # the Halcyon wall — [GRAFFITI: Basic Tag]
reward: { stylePoints: 500, unlockItem: "Tag: CHROM (Phantom Flame)" }
```

**INTRO CARD** — `HUD:` *"GHOST SIGNAL — Nobody's watching. Make them."*
**INTRO VO — CHROM:** "Lane, ramp, rail, wall. Same as always."
**OBJECTIVE BARKS (Chrom, low):** Move → "Easy." · Ramp → "Up." · Rail → *(exhale)* "There it is." · Spray → "Hold still, beautiful."
**OUTRO** → flows directly into Scene P-3 (no results screen; results card shown after P-3).

### SCENE P-3 — "SAME WALL, WRONG CREW"

`CAM:` Over Chrom's shoulder as the last stroke finishes — `[GRAFFITI: Basic Tag]` — a violet phantom flame with cyan drips and **CHROM** in sharp glowing letters. He steps back. Satisfied.

`SFX:` Four sets of wheels, *loud*, coming in hot. And a motorcycle. And a guy singing.

**BLAZE** *(O.S., singing badly)*
♪ Grey wall, grey wall, who's gonna paint the grey wall— ♪

`CAM:` Whip-pan. **LIVEWIRE** crests the loading-dock ramp in a four-way formation, silhouetted against a pink billboard:
- **BLAZE** center on the black/gold BMX e-bike, golden lightning crackling off his fingers, white puffer jacket glowing.
- **TALIA** on grind shoes, already grinding the dock rail, blue lightning crawling up her braids.
- **VOLT** on the cyber-motorcycle, circuit-lined trench coat lighting up cyan, no hands, typing on a wrist screen.
- **KIRA** mid-air off the ramp, board flipping under her — "キラ" katakana flashing on the grip — coat-tails split like a comet tail.

`HUD:` Rapid-fire freeze-frame title cards, one per beat of the music, each in their tag style:
> **BLAZE — "THE STORM"** · **TALIA — "THE BLUE LINE"** · **VOLT — "THE CIRCUIT"** · **KIRA — "キラ / THE STAR"**

`MOTION:` All four land in a fanned powerslide; Blaze's bike skids to a stop exactly at Chrom's heels.

`CAM:` They all look up at the wall. Chrom's tag is drying. A long beat.

**BLAZE** *(the song dying in his mouth)*
—who... painted... the grey wall.

**KIRA**
Oh, *come ON.*

**TALIA** *(checking her watch)*
Four minutes. We were four minutes late. Volt.

**VOLT**
I said "arrive at two." I didn't say "two-oh-seven." That's on Blaze's singing.

**BLAZE** *(hopping off the bike, circling Chrom, genuinely delighted)*
Nah, nah, nah — look at this. Look at the *drips.* That's intentional drip. You see that, Kira? That's a man with *patience.*

**KIRA**
That's a man who stole our wall.

**CHROM**
Didn't see your name on it.

**KIRA**
'Cause you painted over where it was GONNA go!

**BLAZE** *(extending a hand, golden sparks popping)*
Blaze. LIVEWIRE. We're about to be the biggest crew in Riot City.

**CHROM** *(not taking the hand; looking at the sparks)*
You're about to be the brightest thing on that drone's camera.

`CAM:` Smash-zoom up. The SENTRY drone has been hovering directly above them the entire time. Its amber eye irises open.

**SENTRY DRONE (PA)**
Citizens. Unauthorized expression detected. Please remain still and stop having fun.

`HUD:` `[ALERT 1 — DETECTION]` — one amber star blinks on.

**VOLT** *(not looking up)*
Ah. Yes. That.

**TALIA**
Scatter on three. One—

`SFX:` `police_siren_loop` kicks in.

**TALIA**
—fine, scatter on one.

`CAM:` Overhead God-shot: five riders explode in five directions like a firework. Chrom goes *up* — wall-jump off a stall pole onto the tarp roofs. LIVEWIRE goes *down* — into a storm drain ramp, together.

**BLAZE** *(shouting up after him as they vanish)*
Hey! Ghost! This ain't over! Your drips are BEAUTIFUL!

**CHROM (V.O.)** *(running the tarps, alone, smiling despite himself)*
Loud crew. Bright crew. ...Gonna get themselves caught.

`[ALERT 2 — WARNING]` — gameplay: 45-second rooftop-tarp escape (`ESCAPE_TUTORIAL` sub-objective: break line of sight 3×). On success:

**CHROM (V.O.)**
Not my problem.

`CAM:` Chrom lands on a water tower, the city skyline glittering. Hold. Then, faint, from far below, Blaze is still singing. Chrom shakes his head.

`HUD:` **PROLOGUE COMPLETE** — Results card (style score, tag tier, escape time). Spray-paint wipe to:
> **ACT I — NEW KIDS ON THE BLOCK**

---

## ACT I — "NEW KIDS ON THE BLOCK"
**Districts:** Night-Market Lot (`Shopping`) → Neon Downtown (`Downtown`, `Playground`, Shrine)
**Rival Crews:** Crimson Shoguns (#9), Pixel Punkz (#10), Starlight Divas (#12), Turbo Kitsune (#19), **Neon Phantoms (#1, boss)**
**Recruits:** JINX (Ch. 3), LUNA (Ch. 4) · **Turning point:** CHROM JOINS LIVEWIRE (Ch. 7)
**Music bed:** `music_downtown` + `music_police_chase` layer on ALERT 3

### BROADCAST A1-0 — "RIOT FM: GHOST STORIES" (load-screen / district intro)

**DJ REWIND (V.O.)**
Morning, Riot City — and by morning I mean the sun's thinking about it. Big night at the Night-Market. Somebody painted a flame on Halcyon's fresh grey, and SENTRY chased five kids and caught *zero.* Zero! Somebody frame that number.
Now, my sources say one of those five rides solo. Calls himself nothing. City calls him the Neon Phantom. And the other four? Calling themselves LIVEWIRE. Loud. Golden. Bad singers.
Ghost, crew — you're both on my frequency now. Don't make me pick a favorite.

---

### CHAPTER 1 — "FIRST RUN"
**Zone:** Night-Market Lot → Downtown edge · **Mission:** `FIRST_RUN` (existing)

#### SCENE 1-1 — "THE GARAGE"
`CAM:` Dolly through Mama Okonkwo's stall, past the bubbling pots, through a bead curtain, down a ramp into **THE GARAGE** — a dead parking structure glowing with stolen billboard LEDs, half-pipes built from road barriers, LIVEWIRE tags everywhere. LIVEWIRE's planning wall: a giant city map with only one sticker on it: their own block.

**BLAZE** *(spinning on a stool, a can in each hand like microphones)*
Okay okay okay. Crew meeting. Agenda item one: that ghost had style.

**KIRA**
Agenda item one is that ghost had *OUR WALL.*

**TALIA**
Agenda item one is that we got made by a drone on night one. Again.

**VOLT** *(projecting a grainy drone still: Chrom, mid-air)*
Agenda item one, actually, is this. Our ghost isn't in any crew registry, any SENTRY file, any tag archive older than six months. He showed up out of nowhere and he's been painting the spots nobody else can reach.

**BLAZE**
So he's good.

**VOLT**
He's *annoyingly* good. Fifty-one confirmed tags. Zero confirmed friends.

**BLAZE** *(standing, sparks crackling)*
Then we go find him, and we show him what he's missing. Kira — go show him a *line.*

**KIRA** *(already gone, board under her arm, coat-tails flapping)*
Already there!

#### SCENE 1-2 — "LINE BATTLE" (Chrom POV)
`CAM:` Chrom grinding a tram wire alone at sunrise over the Downtown edge. A whistle from below. Kira on a bus-stop roof, board resting on her shoulder.

**KIRA**
Hey! Phantom! You owe me a wall.

**CHROM**
Don't remember borrowing one.

**KIRA**
Here's the deal. Line battle. Market gate to the Downtown fountain. You win, the wall's yours. I win, you cross out your tag and write "KIRA IS BETTER" under it.

**CHROM**
In your handwriting or mine?

**KIRA** *(beat, genuinely offended)*
...*MINE,* obviously, mine is *gorgeous—*

`CAM:` Chrom drops off the wire past her. Starts the run. She shrieks and chases.

```yaml
id: FIRST_RUN
title: "First Run"
description: "Learn the city and prove your style."   # shipped
type: Story
zone: Shopping → Downtown
objectives:
  - "Perform 5 tricks"                  # shipped objective (count 5)
  - "Beat Kira's line score"            # new: rival ghost score, Kira AI
reward: { money: 500, stylePoints: 750, unlockItem: "Kira ghost-line rival" }
```
**INTRO CARD:** *"FIRST RUN — Market gate to the fountain. Five tricks. Make the star look slow."*
**MID-RUN BARKS — KIRA:** "That's it? I've seen pigeons with better air!" · (if player leads) "Okay that grind was — *no!* Shut up, brain!" · (if Kira leads) "Ja ne, Phantom!"
**OUTRO (win):**
`CAM:` Fountain. Chrom lands; Kira lands a half-second later, slides into the fountain lip, gets soaked.
**KIRA** *(dripping)* ...Best two out of three.
**CHROM** Best out of one already happened.
**KIRA** *(pointing, furious, smiling)* I'm telling Blaze you're *mean* and *good.* That's the worst combo!
**OUTRO (lose — soft fail, story continues):** **KIRA:** "KIRA IS BETTER — two Rs? No. One R. Write it pretty!" *(Chrom doesn't write it. Story continues identically; Kira brings it up forever.)*

---

### CHAPTER 2 — "DOWNTOWN RUN"
**Zone:** Neon Downtown (`Downtown`) · **Mission:** `RACE_DOWNTOWN` (existing)

#### SCENE 2-1 — "THE INVITE"
`CAM:` Neon Downtown at dusk — holo-billboards, elevated tram loops, glass towers with Halcyon's grey band crawling up from street level like a tide line. Blaze sits on the hood of a parked SENTRY cruiser, eating a churro.

**BLAZE**
Phantom! Heard you smoked my little sister.

**KIRA** *(O.S.)*
I'M NOT YOUR SISTER AND HE DIDN'T SMOKE ME, I GOT WET—

**BLAZE**
Downtown Run. Tonight. It's tradition — every crew that wants the city runs it once. Fountain to the Tower plaza, any line you want. LIVEWIRE's running it. Run it with us.

**CHROM**
With you, or against you?

**BLAZE** *(grinning)*
Depends on how fast you are.

**TALIA** *(gliding past on grind shoes)*
You're sitting on a police car.

**BLAZE**
It's comfy.

`SFX:` The cruiser's siren chirps. Blaze falls off.

#### MISSION — `RACE_DOWNTOWN`
```yaml
id: RACE_DOWNTOWN
title: "Downtown Run"
type: Race
zone: Downtown
objectives:
  - "Reach the finish line"          # shipped
  - "(Bonus) Finish ahead of Blaze"  # optional, +rep
reward: { money: 750, reputation: 300, unlockItem: "Downtown tram-wire shortcuts" }
```
**INTRO CARD:** *"DOWNTOWN RUN — Every crew runs it once. Make yours the one they talk about."*
**RACE BARKS:** **BLAZE:** "Lightning don't ask permission!" · **TALIA:** "Tram in four... three... *cut left!*" · **VOLT** *(on the motorcycle, alongside)*: "Statistically, you're drafting me. Rude." · **KIRA:** "Ghost on my left! GHOST ON MY LEFT!"

#### SCENE 2-2 — "PHANTOMS IN THE PLAZA" (Rival ambush → first shared escape)
`CAM:` Tower plaza, finish line in sight. Chrom and Blaze neck-and-neck. Suddenly the plaza's holo-billboards all glitch to magenta — a grinning oni mask fills every screen.

`SFX:` Distorted laugh through every speaker.

`CAM:` Four figures drop from the billboards on inline skates: three identical black/cyan visor-helmet hoodies — **Neon Phantoms grunts** — and, gliding down slower than gravity allows, **HANNYA**, the oni-masked leader in a long translucent coat lit hot-magenta from within.

`HUD:` Freeze-frame title card, magenta glitch:
> **HANNYA — LEADER, NEON PHANTOMS** · *crew tag: PHANTOMS*

**HANNYA**
Downtown Run. How sweet. Tradition says the winners get the plaza.
*(spreads his coat — the inside lining is covered in phantom flames. Chrom's flames. Copied.)*
And the Phantoms always win.

**KIRA**
Is that... your tag? On his *coat?*

**CHROM** *(very quiet)*
...Yeah.

**HANNYA**
*Our* tag. A ghost doesn't own his own shadow, little ghost. We've been riding your legend for a year. Thanks for the free advertising.

**BLAZE** *(stepping between them, sparks flaring)*
Hey. Mask. Nobody bites a writer's style in front of me.

**HANNYA**
Then don't stand in front of me.

`CAM:` Hannya snaps his fingers. The three grunts spray magenta smoke across the finish line — and every SENTRY drone downtown swivels toward the plaza.

`HUD:` `[ALERT 3 — CHASE]` — three stars, `music_police_chase` slams in.

**SENTRY (PA)**
Large gathering of unauthorized fun. Initiating correction.

**HANNYA** *(already gliding away up a billboard)*
Good luck, LIVEWIRE. Good luck, ghost. Try not to get erased.

**TALIA**
They set us up.

**VOLT**
Every exit's closing. Except — *(looks at Chrom)* — the ones he uses.

`CAM:` Beat. Everyone looks at Chrom. He looks at the drones, at the crew, at the drones again. Exhales.

**CHROM**
...Keep up.

#### MISSION — `ESCAPE_THE_PLAZA` (new)
```yaml
id: ESCAPE_THE_PLAZA
title: "Keep Up"
description: "Lead LIVEWIRE out of the plaza through the Phantom's lines."
type: Story
zone: Downtown
objectives:
  - "Wall-ride the Tower facade"
  - "Grind the tram loop with the crew in tow (0/4 riders following)"
  - "Break line of sight with SENTRY drones (0/3)"
  - "Escape Police"
reward: { reputation: 500, stylePoints: 1000, unlockItem: "Crew-Follow chain bonus" }
```
**INTRO CARD:** *"KEEP UP — You know the ghost lines. Show them."*
**ESCAPE BARKS:** **BLAZE:** "Ohhh he's taking us UP the building, he's taking us up the BUILDING!" · **KIRA:** "I hate this, I love this, I hate this—" · **TALIA:** "Drone six o'clock. ...Never mind, he lost it. How did he lose it?" · **VOLT:** "I'm on a motorcycle. On a wall. This is fine."
**OUTRO SCENE 2-3 — "NOT CREW"**
`CAM:` Top of a dead water-billboard, all five sitting on the edge, panting, sirens fading below. Blaze laughing so hard he can't breathe.
**BLAZE** That — that was the best night of my LIFE—
**TALIA** You say that every night.
**BLAZE** And I'm right every night!
*(beat; turns to Chrom)* Ride with us.
**CHROM** *(standing, board up)* I ride alone.
**BLAZE** You just rode with four people up a skyscraper.
**CHROM** ...You were following me. That's different.
`CAM:` He drops off the edge. Gone. Kira leans over to look.
**KIRA** He's kinda cool.
**VOLT** He's *extremely* cool. It's a problem.
**BLAZE** *(smiling, watching the dark)* He'll be back. Ghosts always haunt the same house.

---

### CHAPTER 3 — "JINX IN THE MACHINE" (Recruit Arc: JINX)
**Zone:** Night-Market Lot (`Shopping`) · **Rival:** Crimson Shoguns (#9)

#### SCENE 3-1 — "SOMEBODY'S TAGGING EVERYBODY"
`CAM:` Morning. Chrom rolls up to the Night-Market — and stops. His phantom flame from the prologue now has a lime-and-purple smiley face sprayed over it, sticking its tongue out. Every tag in the market has one: LIVEWIRE's bolt, the Crimson Shoguns' SHOGUN kanji-style tag, even Halcyon's certification sticker.

**CHROM (V.O.)**
Somebody's tagging *over* everybody. That's not graffiti. That's a declaration of war on the entire concept.

**MAMA OKONKWO** *(pointing a ladle up at the market canopy)*
Little lime devil. Up there. She stole three dumplings and paid in stickers.

`CAM:` Crane up. On the canopy cables: **JINX** — spiky black twin tails with lime tips, neon visor glasses, cropped purple hoodie with a smiley patch — hanging upside-down by her knees from a lantern wire, eating a dumpling, lime wheels glowing on her black/purple inline skates.

`HUD:` Freeze-frame card, lime drips:
> **JINX — "THE GLITCH IN THE GOOD TIME"**

**JINX**
Heyyyyy! You're the ghost! Ghosty! Casper! *Spooky Boy!* Love the flame. I improved it.

**CHROM**
You put a face on it.

**JINX**
It looked lonely! Now it's *happy!*

`SFX:` Heavy, synchronized wheel-stomps. Everyone turns.

`CAM:` Into the market lane glide four riders in black and red: three identical black-and-red kasa-hat visor grunts on crimson inline skates, and at their center **LORD AKANE** — red-lacquer street-boss armor-jacket, crescent-horned kabuto cap, mechanical oni-gauntlets, crimson/gold haori sweeping behind.

`HUD:` > **LORD AKANE — LEADER, CRIMSON SHOGUNS** · *tag: SHOGUN*

**LORD AKANE**
The Night-Market is Shogun land. Every wall, every lantern, every dumpling.
*(points a gauntlet at Jinx)* That one put a smiley face on my *crest.*

**JINX**
It was a really good smiley face!

**LORD AKANE**
For this insult — a Tag-Out. Every spot in the market, before the lanterns go dark. If the Shoguns win, the lime one leaves the market forever.

**JINX** *(small, for the first time)*
...I live in the market.

`CAM:` Beat. Chrom looks at Jinx. Looks at Akane. Sighs through his nose.

**CHROM**
She's with me.

**JINX** *(gasping, delighted)*
I'M WITH HIM.

**LORD AKANE**
Then you both lose.

**BLAZE** *(O.S., rolling in on the e-bike with Talia, Volt, Kira)*
Make it a party! LIVEWIRE's in!

**CHROM** *(not turning around)*
...How long have you been there?

**TALIA**
Since "she's with me." It was very sweet.

#### MISSION — `SHOGUN_TAG_OUT` (Turf War · Crimson Shoguns)
```yaml
id: TURF_CRIMSON_SHOGUNS
title: "Lanterns Out"
description: "Tag-Out vs. the Crimson Shoguns: claim the Night-Market's spots before the lanterns go dark."
type: Crew
zone: Shopping
rival: { crew: "Crimson Shoguns", catalogNo: 9, leader: "Lord Akane", grunts: 3, tag: "SHOGUN" }
objectives:
  - "Tag 8 market spots before the Shoguns (0/8)"
  - "Cross out 3 SHOGUN tags with Jinx's combo-tag"
  - "Beat Rival Score"
reward: { reputation: 800, stylePoints: 1200, unlockItem: "JINX (playable) + Throw Up tier" }
```
**INTRO CARD:** *"LANTERNS OUT — Eight walls. Four Shoguns. One very loud lime gremlin."*
**INTRO VO — LORD AKANE:** "Honor on the wheels, children. The lanterns are the clock."
**MID BARKS — JINX:** "Smiley! Smiley! SMILEY!" · "Shogun-san, your helmet has a *hat!*" · **AKANE GRUNTS (synced, deadpan):** "For the crest." ×3
**OUTRO (win):**
`CAM:` The last lantern goes dark — and the market is lime, purple, gold and violet. Akane removes his kabuto cap. Bows, just slightly.
**LORD AKANE** You ride without honor... but with *joy.* That is its own kind of discipline. The market is yours. For now.
**JINX** *(hugging him; he does not know what to do)* You're my favorite enemy!
**LORD AKANE** ...Release me.

#### SCENE 3-2 — "JINX JOINS UP"
`CAM:` The Garage. Jinx has already put stickers on Volt's motorcycle, Talia's watch, and the back of Blaze's head.

**JINX**
So! How does joining work? Is there a test? Is there a *ceremony?* Do I get a jacket?

**BLAZE** *(spinning a can, then tossing it to her)*
You paint the bolt.

`CAM:` Jinx sprays the LIVEWIRE bolt on the Garage wall — `[GRAFFITI: Throw Up]` — and puts a tiny smiley inside it.

**BLAZE**
Welcome to LIVEWIRE.

**JINX** *(spinning to Chrom)*
I joined faster than you and I've been here for TWO MINUTES.

**CHROM**
I'm not joining.

**JINX**
You're in the clubhouse.

**CHROM**
...It has good ramps.

`HUD:` **JINX UNLOCKED** — lime inline skates · tag "JINX" · special: *Sticker Bomb* (combo-tag that overwrites rival tags).

---

### CHAPTER 4 — "MOON FREQUENCY" (Recruit Arc: LUNA)
**Zone:** Neon Downtown → Arcade strip (`Playground`) & Downtown Shopping Plaza (`Shopping`) · **Rivals:** Pixel Punkz (#10), Starlight Divas (#12)

#### SCENE 4-1 — "DEAD AIR"
`SFX:` Static. Riot FM cutting in and out.

**DJ REWIND (V.O.)** *(fragmented)*
—ewind it back, Riot— —omebody's jamming the— —don't let them turn the city qui—

`CAM:` The Garage. Volt's wrist screen shows the pirate signal map collapsing.

**VOLT**
Halcyon's jamming Riot FM. They're using the arcade's billboard network as a damping grid. Every screen on the strip is eating the signal.

**BLAZE**
No Rewind? No Riot FM? Man, I'd rather lose my *legs.*

**TALIA**
Rewind's relays are on the old antenna masts. Someone's been keeping them alive by hand. Every night. For two years.

**VOLT**
Someone with very good taste and very bad sleep habits.

#### SCENE 4-2 — "THE GIRL ON THE MAST" (Chrom POV)
`CAM:` Night. Chrom alone, grinding an antenna-mast guy-wire to the top of an arcade tower. At the top, sitting cross-legged in the glow of a hacked relay box: **LUNA** — short wavy lavender hair, glowing cat-ear headphones with heart LEDs, oversized indigo crescent-moon hoodie, crescent-decal skates with lavender wheels. She's soldering. Humming. Doesn't look up.

`HUD:` > **LUNA — "THE MOON FREQUENCY"**

**LUNA**
You're the ghost. You land at ninety-two BPM. Everyone else lands at a hundred-twenty. It's how I know when you're nearby.

**CHROM**
...That's unsettling.

**LUNA**
It's *nice.* It's a slow song. *(finally looks up)* Are you here to break my relay?

**CHROM**
I'm here because the radio stopped.

**LUNA** *(beat — and a tiny smile)*
...You listen to Rewind?

**CHROM**
Every night. Don't tell anybody.

`CAM:` Below, the arcade strip's screens flash pink and yellow. A CRT-headed figure rides a pixel-trail skateboard up the tower side, three LED-goggle grunts behind him.

**HI-SCORE** *(his CRT face displaying a pixel grin)*
PLAYER TWO HAS ENTERED THE GAME! Sorry, Moon Girl — Halcyon's paying in tokens. Unlimited continues! This arcade's going *silent mode.*

`HUD:` > **HI-SCORE — LEADER, PIXEL PUNKZ** · *tag: PIXELZ*

**LUNA** *(hands shaking on the soldering iron)*
They're going to rip the last relay.

**CHROM** *(dropping his board, rolling his neck)*
Then I'll keep them busy.

**LUNA**
You can't beat Pixel Punkz alone. Their combo high-score is *insane.*

**CHROM** *(beat. He does not want to say it.)*
...I know some loud people.

`CAM:` Cut to the Garage — Blaze's phone buzzes. A text from an unknown number: one violet flame emoji. Blaze stands up so fast his stool flies.

**BLAZE**
HE TEXTED. THE GHOST TEXTED! EVERYBODY UP!

#### MISSION — `TURF_PIXEL_PUNKZ` (Turf War · Pixel Punkz)
```yaml
id: TURF_PIXEL_PUNKZ
title: "Insert Coin"
description: "Score Attack vs. the Pixel Punkz while Luna restores Riot FM relay #1."
type: Crew
zone: Playground
rival: { crew: "Pixel Punkz", catalogNo: 10, leader: "Hi-Score", grunts: 3, tag: "PIXELZ" }
objectives:
  - "Beat Hi-Score's combo record (450,000) in 3 minutes"
  - "Tag the 4 jammer billboards (0/4)"
  - "Protect the relay — Luna's repair meter to 100%"
reward: { reputation: 900, stylePoints: 1500, unlockItem: "Riot FM relay #1 (radio restored in Downtown)" }
```
**INTRO CARD:** *"INSERT COIN — High score's 450K. You've got one credit."*
**INTRO VO — HI-SCORE:** "READY? ...FIGHT! Wait, no — SKATE!"
**MID BARKS — HI-SCORE:** "COMBO BREAKER!" · "NEW CHALLENGER — ugh, it's the loud one." · **LUNA:** "Hold that manual... *there,* on the downbeat." · **BLAZE:** "Ghost called US! Ghost called US, y'all!"
**OUTRO (win):** Hi-Score's CRT face displays `GAME OVER` then, slowly, `GG`.
**HI-SCORE** Respect. Your crew's got... *frame data.* We'll unplug the jammers. Pixel Punkz never cheat twice. *(beat)* Okay, three times. Never four.

#### MISSION — `TURF_STARLIGHT_DIVAS` (Turf War · Starlight Divas)
`SCENE 4-3 — "STAGE PRESENCE"`
`CAM:` Downtown Shopping Plaza. Relay #2 sits atop a giant idol-concert stage. On it: **STELLA PRISM** — pop-idol cyber-skater, iridescent cropped idol jacket, twin giant holo magenta/gold star-ribbons — and three pastel-pink star-visor backup skaters in perfect choreography.

`HUD:` > **STELLA PRISM — LEADER, STARLIGHT DIVAS** · *tag: DIVAS*

**STELLA PRISM** *(into a headset mic, beaming)*
Halcyon sponsored my world tour, darlings! And a sponsor gets *exclusive airtime.* No pirates on my stage.

**JINX** *(whispering)*
I love her. I want to defeat her. I want her autograph.

**LUNA** *(quiet, staring at the stage — then, louder than anyone's heard her)*
That's MY relay. Under YOUR stage.

`CAM:` Everyone turns. Luna's headphones' heart LEDs go from pink to red.

**KIRA**
...Oh she's *scary.* I love her.

```yaml
id: TURF_STARLIGHT_DIVAS
title: "Encore"
description: "Style Battle vs. the Starlight Divas: win the crowd, win the stage, win relay #2."
type: Crew
zone: Shopping
rival: { crew: "Starlight Divas", catalogNo: 12, leader: "Stella Prism", grunts: 3, tag: "DIVAS" }
objectives:
  - "Fill the Crowd Hype meter — no repeated trick may score twice in a row"
  - "Wall-ride the 3 stage LED towers"
  - "Tag the stage backdrop [GRAFFITI: Piece]"
reward: { reputation: 900, stylePoints: 1500, unlockItem: "LUNA (playable) + Piece tier + Riot FM relay #2" }
```
**INTRO CARD:** *"ENCORE — The crowd decides. Don't repeat yourself."*
**INTRO VO — STELLA:** "Smile for the drones, darlings! Five, six, seven, eight!"
**MID BARKS — STELLA:** "Ooh, sloppy landing! The camera *saw* that." · **DIVAS GRUNTS (synced):** "Sparkle! Sparkle! Sparkle!" · **LUNA:** "Switch it up — they're bored of the grind." · **CHROM:** *(after a clean 3-trick chain, deadpan)* "Encore."
**OUTRO SCENE 4-4 — "ON AIR"**
`CAM:` Stage lights blow out in sequence. Luna, center stage, plugs relay #2 back in. Static clears.
**DJ REWIND (V.O., crystal clear, full volume through every speaker in the plaza)**
—AND WE'RE BACK, RIOT CITY! Did you miss me? Don't answer, I could feel it. Shout-out to the Moon Girl on the masts — two years keeping this signal alive and nobody knew your name. Well — *now* they do.
`CAM:` Luna freezes. Covers her face with her hoodie sleeves. Peeks out. Jinx is already bouncing toward her.
**STELLA PRISM** *(walking past, ribbons drooping, handing Luna a signed star-pin)* You have *stage presence,* sweetie. Never waste it on cables.
**BLAZE** Luna. The relays. You're the reason Riot FM still breathes. *(holds out a can)* Ride with LIVEWIRE, and you'll never fix a mast alone again.
**LUNA** *(takes the can. Small voice)* ...Can I paint the moon in the bolt?
**BLAZE** You can paint the *sun* in the bolt.
`CAM:` `[GRAFFITI: Piece]` — Luna's crescent moon wraps the LIVEWIRE bolt. Jinx adds a smiley. Kira adds a star. Chrom, on the edge of the frame, watches. Doesn't add anything. Yet.
`HUD:` **LUNA UNLOCKED** — crescent inline skates · tag "Luna" · special: *Beat Sync* (landing on the music downbeat boosts combo multiplier).

---

### CHAPTER 5 — "TAKE BACK THE BLOCK"
**Zone:** Neon Downtown (`Downtown`) · **Mission:** `TAKE_BACK_THE_BLOCK` (existing) · **Rival:** Turbo Kitsune (#19)

#### SCENE 5-1 — "MAP DAY"
`CAM:` The Garage map wall. The Night-Market sticker is now joined by Arcade + Plaza. Downtown core is still magenta — PHANTOMS — and the Shrine district is vermilion — KITSUNE.

**VOLT**
District control, Downtown: thirty-eight percent LIVEWIRE, forty-one Phantoms, twenty-one Kitsune. We need the block. Then the Shrine. Then the Phantoms come to us.

**TALIA**
And SENTRY's patrols downtown doubled since the plaza.

**BLAZE**
Which means the city's *watching.* Good. Let's give 'em something to watch.
*(turns)* Ghost. You in?

**CHROM** *(leaning on a pillar in the shadows, where he's apparently been for an hour)*
...Phantoms are on my name.

**BLAZE**
That a yes?

**CHROM**
It's a "the Phantoms are on my name."

**KIRA** *(stage whisper)*
That's a yes in ghost.

```yaml
id: TAKE_BACK_THE_BLOCK
title: "Take Back The Block"
description: "Tag the block, beat the rival score, and escape the police."   # shipped
type: Graffiti
zone: Downtown
state: Locked → Available (after TURF_STARLIGHT_DIVAS)
objectives:
  - "Tag 5 Locations"            # shipped (count 5)
  - "Beat Rival Score"           # shipped — Neon Phantoms grunt squad score
  - "Escape Police"              # shipped — [ALERT 3]
reward: { reputation: 1000, unlockItem: "New Graffiti Style" }   # shipped; style = "Phantom Flame v2"
```
**INTRO CARD:** *"TAKE BACK THE BLOCK — Five walls. One crew. Zero permission."*
**INTRO VO — BLAZE:** "Downtown's watching. Let's make it a *show.*"
**MID BARKS — CHROM:** "That's my flame. *Was* my flame." *(on crossing a PHANTOMS tag)* · **TALIA:** "Patrol rotation in twenty. Paint faster." · **JINX:** "Phantoms more like... Phan-*toms*... I'm still working on it!"
**OUTRO:** District meter Downtown → 61% LIVEWIRE. `CAM:` Every PHANTOMS tag on the block now has a violet line through it — Chrom's — and a real phantom flame next to it.
**DJ REWIND (V.O.):** "Downtown's turning gold and violet, Riot City. Somebody tell the Phantoms the *real* ghost came home."

#### SCENE 5-2 — "NINE TAILS"
`CAM:` Neon Downtown Shrine — vermilion torii gates under holo-billboards, steep stairs dropping straight toward the skyline. **KUZUNOHA** sits on a torii beam, holo nine-tail energy fan spreading from her belt, fox-ear headphones, white/vermilion drift jacket. Three white-and-vermilion fox-mask grunts lounge on the stairs.

`HUD:` > **KUZUNOHA — LEADER, TURBO KITSUNE** · *tag: KITSUNE*

**KUZUNOHA**
LIVEWIRE. The Phantoms owe me a race, but they never show up. You'll do.
Shrine to skyline. Downhill. Nine gates. Lose, and you never paint above the shrine.

**KIRA** *(stepping up, eyes sparkling)*
*Finally.* Someone who talks MY language. I'm racing.

**KUZUNOHA** *(glancing at Chrom)*
Not you. Him. The fast one.

**KIRA**
I AM the fast one!

**CHROM** *(beat; tosses Kira his board — no, catches himself, and tosses her the start flag instead)*
...She's the fast one. I'll draft.

`CAM:` Kira stares at him. Huge slow grin.

```yaml
id: TURF_TURBO_KITSUNE
title: "Nine Gates"
description: "Downhill race vs. Turbo Kitsune, shrine to skyline. Kira leads, Chrom drafts."
type: Race
zone: Downtown
rival: { crew: "Turbo Kitsune", catalogNo: 19, leader: "Kuzunoha", grunts: 3, tag: "KITSUNE" }
playable: [Kira, Chrom]   # tag-team: player switches rider at gates 3 and 6 (character-switch tutorial)
objectives:
  - "Pass all 9 torii gates"
  - "Character-switch at gates 3 and 6 without losing speed"
  - "Finish ahead of Kuzunoha"
reward: { reputation: 900, stylePoints: 1400, unlockItem: "Character-Switch (free-roam) + Shrine district" }
```
**INTRO CARD:** *"NINE GATES — Two riders. One line. Don't touch the brakes."*
**INTRO VO — KUZUNOHA:** "Foxes don't run. We *vanish.*"
**SWITCH CALLOUTS:** Gate 3 — **KIRA:** "Tag! You're it, ghost!" · Gate 6 — **CHROM:** "Bring it home, star." · **KUZUNOHA:** "Two of you?! That's — clever. I hate clever."
**OUTRO:**
`CAM:` Bottom of the hill. Kira crosses the line, skids into a full 540 powerslide, arms up.
**KUZUNOHA** *(laughing, fanning her holo tails)* Okay, little star. The shrine's yours. But the Phantoms are moving tonight — they hate you more than they hate me now. Congratulations.
**KIRA** *(to Chrom, quiet, sincere)* ...Why'd you let me race?
**CHROM** You wanted it more.
**KIRA** *(beat; punching his arm)* Ugh. You're gonna make me *like* you. Stop it.

---

### CHAPTER 6 — "PHANTOM PAIN" (Act I Boss Turf War · NEON PHANTOMS)
**Zone:** Neon Downtown core (`Downtown`) · **Rival:** Neon Phantoms (#1) · **Police:** `[ALERT 3]` throughout

#### SCENE 6-1 — "THE INVITATION"
`CAM:` Night. Every holo-billboard in Downtown switches to the oni mask. Then to a slideshow: Chrom's real tags, from a year ago. Then each one being sprayed over with PHANTOMS.

**HANNYA (V.O., through every screen)**
Little ghost. Before you came back, the city loved a legend called the Neon Phantom. Nobody knew his face. So I *gave* him one.
*(the mask grins)*
Midnight. Halcyon Tower. Three rounds. Whoever's flame is on the Tower at dawn — *that's* the Neon Phantom. Forever.
Come alone. Ghosts always do.

`CAM:` The Garage. Everyone turns to Chrom. He's already rolling toward the door.

**BLAZE**
Ghost.

**CHROM** *(not stopping)*
He said alone.

**BLAZE**
He said ghosts come alone. *(stands)* Are you a ghost?

`CAM:` Chrom stops at the top of the ramp. Doesn't turn around. Long beat. `MUSIC:` drops to just a hi-hat.

**CHROM**
...I don't know anymore.

`CAM:` He goes. Blaze watches him leave, then turns to the crew, and the sparks come back to his fingers.

**BLAZE**
Okay. Nobody follow him.
*(beat)*
...*Visibly.*

**TALIA** *(already lacing up)*
Already routed. Volt, drones?

**VOLT** *(cracking his knuckles, trench coat circuits lighting up)*
I've been waiting all chapter to say this: *I'm in.*

**JINX**
Wait, what's a chapter?

#### MISSION — `BOSS_NEON_PHANTOMS` (3 stages)
```yaml
id: BOSS_NEON_PHANTOMS
title: "Phantom Pain"
description: "Three rounds vs. Hannya and the Neon Phantoms for the right to the name. Whoever's flame is on Halcyon Tower at dawn owns it."
type: Crew
zone: Downtown
rival: { crew: "Neon Phantoms", catalogNo: 1, leader: "Hannya", grunts: 3, tag: "PHANTOMS" }
stages:
  - stage: 1  # TAG WAR
    title: "Round One — Shadow Tags"
    objectives:
      - "Out-tag the Phantoms across 6 Downtown blocks (0/6)"
      - "Overwrite 3 fake phantom flames with your real one"
  - stage: 2  # CHASE
    title: "Round Two — Catch a Ghost"
    objectives:
      - "Chase Hannya across the tram loop and billboard catwalks"
      - "Stay within 20 m for 30 s"
      - "Survive [ALERT 3] — SENTRY joins mid-chase"
  - stage: 3  # MURAL DUEL
    title: "Round Three — The Tower"
    objectives:
      - "Wall-ride up Halcyon Tower (3 linked wall-rides, no bail)"
      - "Paint the Tower crown before Hannya [GRAFFITI: Large Mural — scripted single use]"
reward: { reputation: 2500, stylePoints: 3000, money: 2000, unlockItem: "Neon Downtown control + 'Neon Phantom' title restored" }
```
**INTRO CARD:** *"PHANTOM PAIN — Three rounds. One name."*
**STAGE 1 INTRO — HANNYA:** "Let's see whose shadow is longer, little ghost."
**STAGE 1 BARKS — HANNYA:** "Copy, paste, copy, paste—" · **CHROM (V.O.):** "He's fast. But he's never had to *invent* anything."
**STAGE 2 TWIST** — `[ALERT 3]` SENTRY drones swarm both of them; Chrom's escape lane closes. `CAM:` Slow-mo — Talia slides out of nowhere on grind shoes and blue-lightning-zaps a drone's optic; Volt's motorcycle tears through the gap; Jinx sticker-bombs a drone's lens.
**TALIA:** "You're welcome. Don't make it weird."
**VOLT:** "Odds you were going to make that alone: four percent."
**CHROM:** "...I thought nobody was following me."
**BLAZE (O.S., on the e-bike, upside-down on a wall-ride):** "*VISIBLY!*"
**STAGE 3 INTRO — HANNYA (on the tower, coat lit magenta):** "Your friends can't climb this. Up here, it's just you and me. Like always — *alone.*"
**STAGE 3 BARKS — CHROM (V.O., climbing):** "Alone. ...Yeah. I used to like that word."
**OUTRO (Stage 3 win) → Scene 6-2.**

#### SCENE 6-2 — "DAWN ON THE TOWER"
`CAM:` Crown of Halcyon Tower. Sunrise breaking gold across the skyline. Chrom's phantom flame — enormous, violet, cyan drips — covers the Halcyon logo. Hannya kneels, breathing hard. He slowly removes his oni mask. Underneath: a kid, nineteen at most, exhausted.

**HANNYA**
...Everyone loved the Neon Phantom. Nobody ever looked at *me.* So I borrowed you.

**CHROM** *(sitting down next to him, legs over the edge)*
Nobody looked at me either. That was the point.
*(beat)*
Wasn't as great as you'd think.

**HANNYA**
...Your crew came for you.

**CHROM**
They're not my crew.

`CAM:` Pull wide. Far below, on the plaza, LIVEWIRE are all waving up at him like idiots — Blaze waving both arms, Jinx on Blaze's shoulders, Kira spelling something with her board, Luna holding up a sign that says `92 BPM ♥`.

**HANNYA** *(putting the mask back on, a little smile under it)*
Could've fooled me, ghost.

`SFX:` Sirens. `[ALERT 3]` re-triggers — SENTRY has noticed the Tower.

**HANNYA** *(standing, gliding off the edge)*
Name's yours. Don't waste it.

`HUD:` **NEON DOWNTOWN — LIVEWIRE CONTROL 100%** · Neon Phantoms crew → *Respect* status (cameo in Finale).

---

### CHAPTER 7 — "ROOF OATH" (TURNING POINT · CHROM JOINS LIVEWIRE)
**Zone:** Night-Market Lot — Mama Okonkwo's roof · **Type:** Cutscene + free-roam epilogue

#### SCENE 7-1 — "NOT A GHOST"
`CAM:` Late evening, after the escape. Mama Okonkwo's roof — strings of lanterns, a busted couch, the whole city glittering. LIVEWIRE eats noodles. Riot FM plays low.

**DJ REWIND (V.O., on the radio)**
...the Halcyon Tower's wearing a phantom flame this morning, and Halcyon PR says it's "an artistic projection error." Sure. Sure it is. Meanwhile, Riot City, my question for the night is simple: is a ghost still a ghost if everybody can see him?

`CAM:` Chrom arrives up the fire escape. Everyone goes quiet. Blaze doesn't get up.

**BLAZE**
Hey, ghost.

**CHROM**
...Hey.

`CAM:` Chrom walks to the roof's water-tank wall — where the LIVEWIRE bolt is painted, with Jinx's smiley, Luna's moon, and Kira's star tucked into it.

**CHROM**
I've been riding alone since I was fourteen. Nobody to slow me down. Nobody to lose.
*(beat)*
Tonight, on the Tower... I didn't want to be up there alone. First time.

**KIRA** *(small)*
...Ghost.

**CHROM**
And that scared me more than the drones.

`CAM:` Blaze finally stands. Walks over. Doesn't offer a hand this time. Offers a can — gold.

**BLAZE**
I don't recruit people 'cause they're good, Chrom. Good's easy. I recruit people 'cause when they fall, they let us catch 'em.
*(holds the can out)*
You let us catch you tonight.

`CAM:` Chrom looks at the gold can. Then reaches into his coat and pulls out his own — violet-cyan.

**CHROM**
Keep yours. I've got mine.

`MUSIC:` `music_downtown` main hook drops in — full volume.

`CAM:` 360° orbit around Chrom as he paints. `[GRAFFITI: Piece]` — the **phantom flame wraps around the LIVEWIRE bolt**: gold lightning running *through* violet fire. `HUD:` LIVEWIRE crew emblem updates (`crew_player_emblem` v2).

**CHROM**
...Phantom's a good name for a lone wolf. Not for a crew.

**BLAZE** *(grinning so hard it hurts)*
So what do we call you?

**CHROM**
Chrom.

**BLAZE** *(to the city, arms out, golden lightning crackling up into the sky)*
LIVEWIRE'S GOT A GHOST, RIOT CITY!

**TALIA**
He literally just said he's not a ghost.

**BLAZE**
LIVEWIRE'S GOT A *CHROM*, RIOT CITY!

**JINX**
I've been here longer than him! Seniority!

**VOLT** *(quietly raising a noodle cup)*
To odds that don't matter.

**LUNA** *(to Chrom, smiling)*
Your BPM went up. You're at a hundred-twenty now.

**CHROM**
...Is that bad?

**LUNA**
It's the same tempo as everybody else.

`CAM:` Pull out from the roof, up past the lanterns, up over the Night-Market, over Downtown — the map dissolves into the Garage planning wall: Night-Market and Downtown now gold-violet. Far to the east, the Harbor district is lit in hazard-yellow and crimson. An IRON TIDE emblem. Push in on it.

**DJ REWIND (V.O.)**
And that's a wrap on the block, Riot City. LIVEWIRE runs Downtown now — seven deep and singing badly. But down by the water, the cranes are moving... and the Tide don't like visitors.

`HUD:` **ACT I COMPLETE** · Roster 7/12 · Districts: Night-Market ✔ · Neon Downtown ✔ · Unlocks: Throw Up + Piece tiers, Character-Switch, LIVEWIRE emblem v2
> Spray-paint wipe → **ACT II — SALT & STATIC**

---
