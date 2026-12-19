/*!
 * CyberSkateAudio.js — CyberSkate WebAudio procedural + hybrid audio engine
 * Audio Director (Pod 2: Assets). Zero dependencies.
 *
 * Expands WebDemo/game/audio.ts (unlockAudio / tone / playFx) into a full engine:
 *  - auto-unlocking AudioContext on first user gesture
 *  - procedural synthesis of EVERY sound id (works offline, no fetches)
 *  - optional hybrid mode: preload .ogg/.wav from audio-manifest.json, fall back to synth
 *  - continuous loops: roll (board/blades), grind, wall-ride, spray, police siren
 *  - music state machine with crossfades: menu | downtown | harbor | chase
 *  - buses: master / sfx / music / ambient, setMuted()
 *  - drop-in compatibility: unlockAudio(), tone(), playFx(kind)  (same API as audio.ts)
 *
 * Usage (ES module):
 *   import CyberSkateAudio from "./CyberSkateAudio.js";
 *   const audio = CyberSkateAudio.create({ mode: "hybrid", baseUrl: "/assets/audio/" });
 *   audio.autoUnlock();           // first click/key/touch resumes the context
 *   audio.setMusic("menu");
 *   ... each frame: audio.updateFromSim(sim, dt)   // or call the hooks manually
 * Usage (script tag): window.CyberSkateAudio.create(...)
 */

const DEFAULTS = {
  // id: [bus, volume, pitchVariance, cooldownMs, loop]
  jump: ["sfx", 0.9, 0.06, 80, false],
  land: ["sfx", 0.95, 0.05, 90, false],
  grind_loop: ["sfx", 0.75, 0, 0, true],
  rail_land: ["sfx", 0.85, 0.05, 120, false],
  rail_spark: ["sfx", 0.5, 0.12, 140, false],
  wallride_loop: ["sfx", 0.7, 0, 0, true],
  bail: ["sfx", 1.0, 0.04, 400, false],
  boost: ["sfx", 0.9, 0.03, 300, false],
  graffiti_spray: ["sfx", 0.8, 0.03, 500, false],
  graffiti_spray_loop: ["sfx", 0.6, 0, 0, true],
  graffiti_tag_complete: ["sfx", 0.8, 0, 300, false],
  police_siren_loop: ["sfx", 0.6, 0, 0, true],
  police_alert: ["sfx", 0.9, 0, 1500, false],
  police_suspicious: ["sfx", 0.7, 0, 1500, false],
  police_escape: ["sfx", 0.85, 0, 2000, false],
  police_caught: ["sfx", 0.9, 0, 2000, false],
  trick_flip: ["sfx", 0.7, 0.08, 60, false],
  trick_complete: ["sfx", 0.7, 0, 60, false],
  combo_up: ["sfx", 0.6, 0, 40, false],
  combo_bank: ["sfx", 0.8, 0, 300, false],
  combo_break: ["sfx", 0.75, 0, 300, false],
  board_roll_loop: ["sfx", 0.55, 0, 0, true],
  blades_roll_loop: ["sfx", 0.5, 0, 0, true],
  push: ["sfx", 0.6, 0.1, 250, false],
  gear_switch: ["sfx", 0.7, 0, 200, false],
  ui_click: ["sfx", 0.5, 0.02, 30, false],
  ui_hover: ["sfx", 0.3, 0.02, 30, false],
  ui_confirm: ["sfx", 0.6, 0, 60, false],
  ui_back: ["sfx", 0.55, 0, 60, false],
  pause_open: ["sfx", 0.6, 0, 150, false],
  pause_close: ["sfx", 0.6, 0, 150, false],
  mission_start: ["sfx", 0.8, 0, 1000, false],
  objective_complete: ["sfx", 0.8, 0, 300, false],
  mission_complete: ["sfx", 0.9, 0, 2000, false],
  unlock: ["sfx", 0.8, 0, 1000, false],
  territory_captured: ["sfx", 0.9, 0, 2000, false],
  land_heavy: ["sfx", 1.0, 0.04, 150, false],
  grind_concrete_loop: ["sfx", 0.7, 0, 0, true],
  grind_pipeline_loop: ["sfx", 0.75, 0, 0, true],
  grind_cable_loop: ["sfx", 0.65, 0, 0, true],
  wet_roll_loop: ["sfx", 0.55, 0, 0, true],
  steam_vent: ["sfx", 0.75, 0.08, 800, false],
  air_whoosh: ["sfx", 0.7, 0.06, 400, false],
  spray_can_shake: ["sfx", 0.7, 0.05, 300, false],
  monorail_pass: ["ambient", 0.6, 0.03, 8000, false],
  vehicle_electric_hum: ["sfx", 0.55, 0, 0, true],
  cyberboard_hover_loop: ["sfx", 0.5, 0, 0, true],
  vehicle_boost_rev: ["sfx", 0.9, 0.03, 300, false],
  broomstaff_whoosh: ["sfx", 0.7, 0.06, 200, false],
  grind_shoe_spark: ["sfx", 0.6, 0.1, 150, false],
  lightning_aura_crackle: ["sfx", 0.6, 0.08, 400, false],
  flame_aura_whoosh: ["sfx", 0.65, 0.06, 400, false],
  character_select: ["sfx", 0.75, 0, 100, false],
  character_select_zeno: ["sfx", 0.9, 0, 500, false],
  theme_menu: ["music", 0.7, 0, 0, true],
  theme_downtown: ["music", 0.7, 0, 0, true],
  theme_harbor: ["music", 0.7, 0, 0, true],
  theme_chase: ["music", 0.7, 0, 0, true],
  theme_industrial: ["music", 0.7, 0, 0, true],
  theme_rooftops: ["music", 0.7, 0, 0, true],
  ambient_downtown_loop: ["ambient", 0.5, 0, 0, true],
  ambient_harbor_loop: ["ambient", 0.55, 0, 0, true],
  ambient_industrial_loop: ["ambient", 0.55, 0, 0, true],
  ambient_rooftops_loop: ["ambient", 0.5, 0, 0, true],
  ambient_nightmarket_loop: ["ambient", 0.5, 0, 0, true],
};

/** Cue names from docs/VISION_AND_SPECS.md -> canonical ids */
const CUE_ALIASES = {
  roll_loop: "board_roll_loop", jump_ollie: "jump", land_clean: "land", grind_metal_loop: "grind_loop",
  trick_flip_whoosh: "trick_flip", boost_burst: "boost", spray_hiss_loop: "graffiti_spray_loop",
  tag_complete_chime: "graffiti_tag_complete", bail_impact: "bail",
};

/** 4 core districts (+ WebDemo Night-Market start lot): music, ambient, default surfaces, prop one-shots */
const DISTRICTS = {
  downtown: { name: "Neon Downtown", music: "downtown", ambient: "ambient_downtown_loop", roll: "wet_roll_loop", rail: "grind_loop", props: [["monorail_pass", 28000]] },
  harbor: { name: "Harbor District", music: "harbor", ambient: "ambient_harbor_loop", roll: "board_roll_loop", rail: "grind_loop", props: [] },
  industrial: { name: "Industrial Zone", music: "industrial", ambient: "ambient_industrial_loop", roll: "board_roll_loop", rail: "grind_pipeline_loop", props: [["steam_vent", 9000]] },
  rooftops: { name: "Rooftops District", music: "rooftops", ambient: "ambient_rooftops_loop", roll: "board_roll_loop", rail: "grind_cable_loop", props: [] },
  nightmarket: { name: "Night-Market Lot", music: "downtown", ambient: "ambient_nightmarket_loop", roll: "board_roll_loop", rail: "grind_loop", props: [] },
};
const SURFACE_GRIND = { metal: "grind_loop", rail: "grind_loop", concrete: "grind_concrete_loop", ledge: "grind_concrete_loop",
  curb: "grind_concrete_loop", pipeline: "grind_pipeline_loop", pipe: "grind_pipeline_loop", cable: "grind_cable_loop" };
const GRIND_IDS = ["grind_loop", "grind_concrete_loop", "grind_pipeline_loop", "grind_cable_loop"];
const ROLL_IDS = ["board_roll_loop", "blades_roll_loop", "wet_roll_loop", "vehicle_electric_hum", "cyberboard_hover_loop"];
/** Gear classes (VISION_AND_SPECS.md §2B) + WebDemo sim gear ("board" | "blades") -> rolling loop */
const GEAR_LOOPS = { board: null, skateboard: null, blades: "blades_roll_loop", inline_skates: "blades_roll_loop",
  grind_shoes: "blades_roll_loop", cyber_board: "cyberboard_hover_loop", motorcycle_ebike: "vehicle_electric_hum",
  motorcycle: "vehicle_electric_hum", ebike: "vehicle_electric_hum", broomstaff: "cyberboard_hover_loop" };
const VEHICLE_GEAR = { cyber_board: 1, motorcycle_ebike: 1, motorcycle: 1, ebike: 1 };
/** 12-rider roster: per-character select stinger (Zeno = roster #12 signature). */
const CHARACTER_STINGERS = { zeno: "character_select_zeno" };

/** sim.fx / playFx(kind) aliases used by WebDemo/game/sim.ts + boot.ts */
const FX_ALIASES = {
  jump: "jump", land: "land", bail: "bail", boost: "boost", spark: "rail_spark",
  grind: "rail_land", wall: "wallride_start", trick: "trick_flip", spray: "graffiti_spray",
  tag: "graffiti_tag_complete", siren: "police_alert", combo: "combo_up",
};


/** Code-pod event contract: code/Game/Gameplay/GameplayEvents.h (Ev::*) -> audio action.
 *  string = one-shot sound id; [id, rate] = one-shot with pitch; function = engine call. */
const EVENT_MAP = {
  TRICK: "trick_complete", COMBO_START: null, COMBO_EXTEND: (E, id, v) => E.play("combo_up", { rate: Math.pow(2, Math.min(v || 1, 10) / 12), force: true }),
  COMBO_BANKED: "combo_bank", COMBO_LOST: "combo_break", BAIL: "bail", NEW_BEST: "objective_complete",
  MANUAL_START: null, MANUAL_END: null,
  GRIND_START: (E, id, v) => E.startGrind(v || 14, id), GRIND_END: (E) => E.stopGrind(),
  WALLRIDE_START: (E, id, v) => E.startWallRide(v || 18), WALLRIDE_END: (E) => E.stopWallRide(),
  AIR_START: (E, id, v) => { E.play("jump"); if ((v || 0) >= 0.8 || id === "big") E.play("air_whoosh"); },
  LAND: (E, id, v) => E.play((v || 0) >= 2.5 || id === "heavy" ? "land_heavy" : "land"), BALANCE_WARN: ["ui_hover", 0.6],
  SPRAY_START: (E) => { E.play("spray_can_shake"); E.startSpray(0.45); }, SPRAY_PROGRESS: null, SPRAY_CANCEL: (E) => E.stopSpray(false),
  SPRAY_COMPLETE: (E) => E.stopSpray(true), DECAL_PLACE: "graffiti_tag_complete", PAINT_EMPTY: ["combo_break", 1.4], PAINT_REFILL: "ui_confirm",
  TERRITORY_CHANGED: null, TERRITORY_CAPTURED: "territory_captured", TERRITORY_LOST: ["combo_break", 0.7], REP_TIER_UP: "unlock", RIVAL_RETAG: ["police_suspicious", 0.8],
  CRIME: "police_suspicious", HEAT_UP: (E, id, v) => E.setPoliceHeat(v != null ? v : E.heat + 1), HEAT_DOWN: (E, id, v) => E.setPoliceHeat(v != null ? v : E.heat - 1),
  CHASE_START: (E) => E.setPoliceHeat(Math.max(3, E.heat)), CHASE_ESCAPED: (E) => E.policeEscaped(), BUSTED: (E) => E.policeCaught(),
  PED_PANIC: null, PED_HIT: ["land", 0.8], PED_CHEER: null,
  RIVAL_RACE_START: "mission_start", RACE_CHECKPOINT: "objective_complete", RIVAL_DEFEATED: "mission_complete", RIVAL_WON: "combo_break",
  DISTRICT_ENTER: (E, id) => E.setZone(id), DISTRICT_UNLOCKED: "unlock",
  MISSION_START: "mission_start", OBJECTIVE_PROGRESS: null, OBJECTIVE_COMPLETE: "objective_complete", CHECKPOINT: "objective_complete",
  MISSION_COMPLETE: "mission_complete", MISSION_FAILED: ["police_caught", 1.1], MISSION_UNLOCKED: "unlock", TIMER_WARNING: ["ui_click", 0.8],
};

const BUS_DEFAULTS = { master: 0.9, sfx: 0.85, music: 0.55, ambient: 0.45 };
const ALERT = { None: 0, Suspicious: 1, Wanted: 2, Pursuit: 3, Citywide: 4 };

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/* ---------------------------------------------------------------- themes
 * Mirrors THEMES in generate_audio.py so procedural & rendered music match. */
const DT_DRUMS = [
  { k: "x...x...x...x...", c: "....x.......x...", h: "xxxxxxxxxxxxxxxx", o: "..x...x...x...x." },
  { k: "x...x...x...x...", c: "....x.......x...", s: "....x.......x..x", h: "xxxxxxxxxxxxxxxx", o: "..x...x...x...x." },
];
const HB_DRUMS = [
  { k: "x.....x...x.....", s: "....x.......x...", g: ".......x.x....x.", h: "x.x.x.x.x.x.x.xx", m: "..............x." },
  { k: "x.x...x....x..x.", s: "....x.......x...", g: "..x....x......x.", h: "x.x.x.x.x.x.xxx.", m: "......x........." },
];
const CH_DRUMS = [
  { k: "x...x...x...x.x.", s: "....x.......x...", c: "....x.......x...", h: "xxxxxxxxxxxxxxxx", o: "..x...x...x...x." },
  { k: "x...x...x.x.x...", s: "....x.......x.xx", c: "....x.......x...", h: "xxxxxxxxxxxxxxxx", o: "..x...x...x...x." },
];
const MN_DRUMS = [
  { k: "x.........x.....", g: "....x.......x...", h: "..x...x...x...x." },
  { k: "x.........x..x..", g: "....x.......x...", h: "..x...x...x...xx" },
];
const IN_DRUMS = [
  { k: "x..x..x...x.....", s: "....x.......x...", g: ".x.....x..x..x..", h: "x.xxx.xxx.xxx.xx", m: "..x.......x....." },
  { k: "x..x..x...x..x..", s: "....x.......x..x", g: ".x.....x.....x..", h: "x.xxx.xxx.xxx.xx", m: "..x....x..x...x." },
];
const RT_DRUMS = [
  { k: "x...x...x...x...", c: "....x.......x...", h: "..x...x...x...x.", o: "..x...x...x...x." },
  { k: "x...x...x...x...", c: "....x.......x...", s: "............xxxx", h: "xxxxxxxxxxxxxxxx", o: "..x...x...x...x." },
];
const THEMES = {
  downtown: {
    id: "theme_downtown", bpm: 128, bars: 8, drums: DT_DRUMS,
    chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], roots: [33, 29, 36, 31],
    bass: "o.x.o.x.o.x.o.xo", bassType: "sawtooth", bassCut: 800, bassLen: 0.9,
    arpType: "square", arpCut: 4000, arpOct: [1, 2], arpRate: 1, arpUpDown: true, pump: 0.55, padCut: 1800,
    lead: [[0, 6, 76], [6, 2, 74], [8, 8, 72], [16, 6, 69], [22, 2, 72], [24, 8, 74], [32, 6, 72], [38, 2, 69],
      [40, 8, 67], [48, 4, 67], [52, 4, 69], [56, 8, 71], [64, 6, 76], [70, 2, 77], [72, 8, 76], [80, 6, 72],
      [86, 2, 74], [88, 8, 76], [96, 6, 79], [102, 2, 77], [104, 8, 76], [112, 4, 74], [116, 4, 71], [120, 8, 69]],
  },
  harbor: {
    id: "theme_harbor", bpm: 118, bars: 8, drums: HB_DRUMS, swing: 0.12,
    chords: [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]], roots: [29, 28, 26, 24],
    bass: "x..x..x...x..x..", bassType: "square", bassCut: 450, bassLen: 1.6,
    arpType: "triangle", arpCut: 2500, arpOct: [1], arpRate: 2, arpMask: "x.x.x...x.x...x.", pump: 0.25, padCut: 1400,
    lead: [[4, 12, 72], [36, 12, 71], [68, 12, 69], [100, 8, 67], [108, 8, 64]], foghorn: true,
  },
  industrial: {
    id: "theme_industrial", bpm: 124, bars: 8, drums: IN_DRUMS, swing: 0.05,
    chords: [[45, 48, 52], [45, 48, 51], [41, 45, 48], [43, 46, 50]], roots: [21, 21, 17, 19],
    bass: "x.xx..x.x.xx..x.", bassType: "square", bassCut: 650, bassLen: 0.8,
    arpType: "sawtooth", arpCut: 1800, arpOct: [1], arpRate: 1, arpMask: "x..x..x...x..x..", pump: 0.4, padCut: 900,
    lead: [[12, 4, 64], [28, 4, 63], [44, 4, 64], [60, 4, 67], [76, 4, 64], [92, 4, 63], [108, 4, 60], [124, 4, 62]], steam: true,
  },
  rooftops: {
    id: "theme_rooftops", bpm: 136, bars: 8, drums: RT_DRUMS,
    chords: [[50, 54, 57, 61], [47, 50, 54, 57], [43, 47, 50, 54], [45, 49, 52, 57]], roots: [26, 23, 19, 21],
    bass: ".x.x.x.x.x.x.x.x", bassType: "sawtooth", bassCut: 900, bassLen: 0.9,
    arpType: "sawtooth", arpCut: 6000, arpOct: [1, 2, 3], arpRate: 1, arpUpDown: true, pump: 0.6, padCut: 2600,
    lead: [[0, 8, 78], [8, 4, 81], [12, 4, 83], [16, 12, 85], [28, 4, 83], [32, 8, 81], [40, 8, 78], [48, 16, 76],
      [64, 8, 78], [72, 4, 81], [76, 4, 83], [80, 12, 86], [92, 4, 85], [96, 8, 83], [104, 8, 81], [112, 16, 81]],
  },
  chase: {
    id: "theme_chase", bpm: 142, bars: 8, drums: CH_DRUMS,
    chords: [[52, 55, 59], [48, 52, 55], [50, 54, 57], [47, 51, 54]], roots: [28, 24, 26, 23],
    bass: "xoxoxoxoxoxoxoxo", bassType: "sawtooth", bassCut: 1100, bassLen: 0.8,
    arpType: "sawtooth", arpCut: 5000, arpOct: [1, 2], arpRate: 1, pump: 0.45, padCut: 1800,
    lead: [[0, 2, 76], [2, 2, 79], [4, 4, 83], [8, 2, 81], [10, 2, 79], [12, 4, 76], [32, 2, 76], [34, 2, 79],
      [36, 4, 84], [40, 2, 83], [42, 2, 79], [44, 4, 76], [64, 2, 78], [66, 2, 81], [68, 4, 86], [72, 4, 85],
      [76, 4, 81], [96, 2, 75], [98, 2, 78], [100, 4, 83], [104, 4, 81], [108, 4, 78], [112, 16, 75]],
  },
  menu: {
    id: "theme_menu", bpm: 100, bars: 8, drums: MN_DRUMS,
    chords: [[60, 63, 67, 70], [56, 60, 63, 67], [51, 55, 58, 62], [58, 62, 65, 69]], roots: [36, 32, 39, 34],
    bass: "x.......x.....x.", bassType: "sawtooth", bassCut: 380, bassLen: 3.5,
    arpType: "sine", arpCut: 3000, arpOct: [1, 2], arpRate: 2, pump: 0.2, padCut: 2200,
    lead: [[8, 16, 79], [40, 16, 75], [72, 16, 74], [104, 16, 77]],
  },
};
const ZONE_MUSIC = { downtown: "downtown", harbor: "harbor", industrial: "industrial", rooftops: "rooftops", nightmarket: "downtown",
  Downtown: "downtown", Harbor: "harbor", Industrial: "industrial", Rooftops: "rooftops" };
const ZONE_AMBIENT = { downtown: "ambient_downtown_loop", harbor: "ambient_harbor_loop", industrial: "ambient_industrial_loop",
  rooftops: "ambient_rooftops_loop", nightmarket: "ambient_nightmarket_loop" };
const ZONE_ALIASES = { "neon downtown": "downtown", "harbor district": "harbor", "industrial zone": "industrial",
  "rooftops district": "rooftops", "night-market": "nightmarket", "night market": "nightmarket", shopping: "nightmarket" };

/* =================================================================== engine */
class CyberSkateAudioEngine {
  constructor(opts = {}) {
    this.opts = Object.assign({ mode: "procedural", baseUrl: "", manifestUrl: "audio-manifest.json",
      preferOgg: true, autoChase: true, crossfadeSec: 1.6 }, opts);
    this.ctx = null;
    this.buses = {};
    this.busLevels = Object.assign({}, BUS_DEFAULTS, opts.busLevels || {});
    this.muted = false;
    this.meta = {};
    for (const id in DEFAULTS) {
      const d = DEFAULTS[id];
      this.meta[id] = { id, bus: d[0], volume: d[1], pitchVariance: d[2], cooldownMs: d[3], loop: d[4] };
    }
    this.buffers = {};
    this.lastPlay = {};
    this.loops = {};
    this.music = { state: null, voice: null };
    this.ambient = { id: null, voice: null };
    this.heat = 0;
    this.prevHeat = 0;
    this.roll = { speed: 0, gear: "board" };
    this.zone = null;
    this._grindId = null;
    this._propTimers = [];
    this._noise = null;
    this._sim = null;
    this._unlockBound = null;
  }

  /* ------------------------------------------------------------ context */
  ensureContext() {
    if (this.ctx) return this.ctx;
    const Ctx = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
    if (!Ctx) return null;
    const ctx = (this.ctx = new Ctx());
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.knee.value = 8; comp.ratio.value = 4;
    comp.attack.value = 0.003; comp.release.value = 0.2;
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.busLevels.master;
    master.connect(comp); comp.connect(ctx.destination);
    this.buses.master = master;
    for (const b of ["sfx", "music", "ambient"]) {
      const g = ctx.createGain(); g.gain.value = this.busLevels[b]; g.connect(master); this.buses[b] = g;
    }
    // shared reverb send
    const verb = ctx.createConvolver(); verb.buffer = this._makeIR(2.4, 2.2);
    const verbGain = ctx.createGain(); verbGain.gain.value = 0.32; verb.connect(verbGain); verbGain.connect(master);
    this.reverb = verb;
    // noise source buffer (2 s white, reused everywhere)
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = nb.getChannelData(0);
    let seed = 1337;
    for (let i = 0; i < d.length; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; d[i] = seed / 2147483648 - 1; }
    this._noise = nb;
    return ctx;
  }

  unlock() {
    const ctx = this.ensureContext();
    if (!ctx) return Promise.resolve(false);
    const p = ctx.state === "suspended" ? ctx.resume() : Promise.resolve();
    return p.then(() => {
      if (this.opts.mode !== "procedural" && !this._manifestLoaded) this.loadManifest().catch(() => {});
      if (this._pendingMusic !== undefined) { const m = this._pendingMusic; this._pendingMusic = undefined; this.music.state = null; this.setMusic(m); }
      return true;
    });
  }

  /** Resume the context on the first pointer / key / touch (browser autoplay policy). */
  autoUnlock(target) {
    const el = target || (typeof window !== "undefined" ? window : null);
    if (!el || this._unlockBound) return;
    const evs = ["pointerdown", "touchstart", "keydown", "mousedown"];
    const h = () => {
      this.unlock().then((ok) => { if (ok && this.ctx.state === "running") evs.forEach((e) => el.removeEventListener(e, h, true)); });
    };
    this._unlockBound = h;
    evs.forEach((e) => el.addEventListener(e, h, true));
  }

  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  /* ---------------------------------------------------- manifest / hybrid */
  async loadManifest(url) {
    const u = url || this.opts.baseUrl + this.opts.manifestUrl;
    const res = await fetch(u);
    if (!res.ok) throw new Error("manifest " + res.status);
    const man = await res.json();
    this.manifest = man;
    for (const a of man.assets || []) {
      const m = this.meta[a.id] || (this.meta[a.id] = { id: a.id });
      Object.assign(m, { bus: a.bus || m.bus || "sfx", volume: a.volume, pitchVariance: a.pitchVariance,
        cooldownMs: a.cooldownMs, loop: a.loop, path: a.path, oggPath: a.oggPath });
    }
    this._manifestLoaded = true;
    if (this.opts.mode === "hybrid" || this.opts.mode === "samples") await this.preload();
    return man;
  }

  async preload(ids) {
    const ctx = this.ensureContext();
    if (!ctx || !this.manifest) return;
    const canOgg = this.opts.preferOgg && typeof Audio !== "undefined" &&
      new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== "";
    const list = (ids || Object.keys(this.meta)).filter((id) => this.meta[id] && this.meta[id].path);
    await Promise.all(list.map(async (id) => {
      const m = this.meta[id];
      const rel = canOgg && m.oggPath ? m.oggPath : m.path;
      try {
        const r = await fetch(this.opts.baseUrl + rel);
        if (!r.ok) return;
        const arr = await r.arrayBuffer();
        this.buffers[id] = await new Promise((ok, bad) => ctx.decodeAudioData(arr, ok, bad));
      } catch (e) { /* keep procedural fallback */ }
    }));
  }

  hasSample(id) { return this.opts.mode !== "procedural" && !!this.buffers[id]; }

  /* ---------------------------------------------------------- one-shots */
  /** Play a one-shot sound id. opts: {volume, rate, pan, force} */
  play(id, opts = {}) {
    id = CUE_ALIASES[id] || id;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return null;
    const m = this.meta[id] || { bus: "sfx", volume: 0.8, pitchVariance: 0, cooldownMs: 0 };
    const nowMs = ctx.currentTime * 1000;
    if (!opts.force && m.cooldownMs && this.lastPlay[id] !== undefined && nowMs - this.lastPlay[id] < m.cooldownMs) return null;
    this.lastPlay[id] = nowMs;
    const rate = (opts.rate || 1) * (1 + (Math.random() * 2 - 1) * (m.pitchVariance || 0));
    const out = ctx.createGain();
    out.gain.value = (opts.volume != null ? opts.volume : 1) * (m.volume != null ? m.volume : 0.8);
    let node = out;
    if (opts.pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(opts.pan, -1, 1); out.connect(p); node = p; }
    node.connect(this.buses[m.bus || "sfx"] || this.buses.sfx);
    if (this.hasSample(id)) {
      const src = ctx.createBufferSource(); src.buffer = this.buffers[id]; src.playbackRate.value = rate;
      src.connect(out); src.start(); src.onended = () => out.disconnect();
      return src;
    }
    const fn = PRESETS[id];
    if (!fn) return null;
    const dur = fn(this, out, ctx.currentTime + 0.005, rate) || 2;
    setTimeout(() => { try { out.disconnect(); } catch (e) { /* noop */ } }, (dur + 0.5) * 1000);
    return out;
  }

  /** Drop-in replacement for audio.ts playFx(kind) — accepts sim.fx values. */
  playFx(kind, opts) {
    if (!kind) return null;
    if (kind === "wallride_start") return this.play("rail_land", Object.assign({ rate: 0.7, volume: 0.5 }, opts));
    return this.play(FX_ALIASES[kind] || kind, opts);
  }

  /** Legacy audio.ts tone() */
  tone(freq, dur, type = "sine", gain = 0.05) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.buses.sfx); o.start(t); o.stop(t + dur + 0.02);
  }

  /* -------------------------------------------------------------- loops */
  /** Start (or keep) a named continuous loop. Returns handle {set(gain, rate), stop(fade)} */
  startLoop(id, gain = 1, rate = 1) {
    if (!this.ctx || this.ctx.state !== "running") return null;
    if (this.loops[id]) { this.loops[id].set(gain, rate); return this.loops[id]; }
    const ctx = this.ctx, m = this.meta[id] || { bus: "sfx", volume: 0.7 };
    const out = ctx.createGain(); out.gain.value = 0;
    out.connect(this.buses[m.bus || "sfx"]);
    let voice;
    if (this.hasSample(id)) {
      const src = ctx.createBufferSource(); src.buffer = this.buffers[id]; src.loop = true;
      src.playbackRate.value = rate; src.connect(out); src.start();
      voice = { setRate: (r) => src.playbackRate.setTargetAtTime(r, ctx.currentTime, 0.05), stop: (t) => src.stop(t) };
    } else {
      const fn = LOOPS[id];
      if (!fn) return null;
      voice = fn(this, out);
      voice.setRate(rate);
    }
    const base = m.volume != null ? m.volume : 0.7;
    const h = {
      id, out, voice,
      set: (g, r) => {
        const t = ctx.currentTime;
        out.gain.setTargetAtTime(Math.max(0, g) * base, t, 0.06);
        if (r != null) voice.setRate(r);
      },
      stop: (fade = 0.15) => {
        const t = ctx.currentTime;
        out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, fade / 3);
        voice.stop(t + fade + 0.05);
        setTimeout(() => { try { out.disconnect(); } catch (e) { /* noop */ } }, (fade + 0.3) * 1000);
        if (this.loops[id] === h) delete this.loops[id];
      },
    };
    this.loops[id] = h;
    h.set(gain, rate);
    return h;
  }

  stopLoop(id, fade) { if (this.loops[id]) this.loops[id].stop(fade); }

  /** speed in world units/s (PHYSICS.maxSpeed 22, boostSpeed 32) or 0..1 if normalized=true */
  setRollSpeed(speed, gear, normalized = false) {
    if (gear) this.roll.gear = gear;
    const s = normalized ? clamp(speed, 0, 1.5) : clamp(speed / 22, 0, 1.5);
    this.roll.speed = s;
    const d = DISTRICTS[this.zone];
    const id = GEAR_LOOPS[this.roll.gear] || (this.roll.surface || (d && d.roll) || "board_roll_loop");
    ROLL_IDS.forEach((o) => { if (o !== id && this.loops[o]) this.stopLoop(o, 0.2); });
    if (s < 0.02) { this.stopLoop(id, 0.25); return; }
    this.startLoop(id, Math.min(1, s * 1.1), 0.6 + s * 0.6);
  }
  pauseRoll() { ROLL_IDS.forEach((id) => this.stopLoop(id, 0.08)); }
  /** Override the rolling surface: "wet" | "dry" | null (district default). */
  setRollSurface(surface) { this.roll.surface = surface === "wet" ? "wet_roll_loop" : surface === "dry" ? "board_roll_loop" : null; }

  /** Rider aura VFX audio: "lightning" (Blaze, Talia, Inferno, Zeno) | "flame" (Inferno). */
  playAura(kind) { return this.play(kind === "flame" ? "flame_aura_whoosh" : "lightning_aura_crackle"); }
  /** Boost that respects gear (vehicles rev instead of the board turbo). */
  playBoost() { return this.play(VEHICLE_GEAR[this.roll.gear] ? "vehicle_boost_rev" : "boost"); }

  /** surface: "metal" | "concrete" | "pipeline" | "cable" | loop id; default = current district's rail type. */
  startGrind(speed = 14, surface) {
    const d = DISTRICTS[this.zone];
    const id = SURFACE_GRIND[surface] || (GRIND_IDS.includes(surface) ? surface : (d && d.rail) || "grind_loop");
    if (this._grindId && this._grindId !== id) this.stopLoop(this._grindId, 0.08);
    this._grindId = id;
    this.play("rail_land", { rate: id === "grind_pipeline_loop" ? 0.6 : id === "grind_cable_loop" ? 1.4 : 1 });
    if (this.roll.gear === "grind_shoes") this.play("grind_shoe_spark");
    this.startLoop(id, 1, 0.8 + clamp(speed / 22, 0, 1.5) * 0.35);
  }
  setGrindSpeed(speed) { const h = this._grindId && this.loops[this._grindId]; if (h) h.set(1, 0.8 + clamp(speed / 22, 0, 1.5) * 0.35); }
  stopGrind() { GRIND_IDS.forEach((id) => this.stopLoop(id, 0.12)); this._grindId = null; }
  startWallRide(speed = 18) { this.play("rail_land", { rate: 0.6, volume: 0.45 }); this.startLoop("wallride_loop", 1, 0.85 + clamp(speed / 22, 0, 1.5) * 0.3); }
  setWallRideSpeed(speed) { if (this.loops.wallride_loop) this.loops.wallride_loop.set(1, 0.85 + clamp(speed / 22, 0, 1.5) * 0.3); }
  stopWallRide() { this.stopLoop("wallride_loop", 0.18); }
  startSpray(delaySec = 0) {
    if (delaySec > 0) { clearTimeout(this._sprayT); this._sprayT = setTimeout(() => this.startLoop("graffiti_spray_loop", 1, 1), delaySec * 1000); return; }
    this.startLoop("graffiti_spray_loop", 1, 1);
  }
  stopSpray(completed = false) { clearTimeout(this._sprayT); this.stopLoop("graffiti_spray_loop", 0.08); if (completed) this.play("graffiti_tag_complete"); }

  /** Police heat: number 0..4 or AlertLevel name (None|Suspicious|Wanted|Pursuit|Citywide). */
  setPoliceHeat(level) {
    const h = typeof level === "string" ? (ALERT[level] != null ? ALERT[level] : 0) : clamp(Math.round(level), 0, 4);
    const prev = this.heat; this.heat = h;
    if (h === prev) return;
    if (h === 1 && prev === 0) this.play("police_suspicious");
    if (h >= 2 && prev < 2) this.play("police_alert");
    if (h >= 2) this.startLoop("police_siren_loop", 0.35 + 0.18 * (h - 2), 1 + 0.06 * (h - 2));
    else this.stopLoop("police_siren_loop", 1.2);
    if (this.opts.autoChase) {
      if (h >= 3 && this.music.state !== "chase") { this._preChase = this.music.state; this.setMusic("chase"); }
      if (h < 2 && this.music.state === "chase") this.setMusic(this._preChase || "downtown");
    }
  }
  policeEscaped() { this.setPoliceHeat(0); this.play("police_escape"); }
  policeCaught() { this.setPoliceHeat(0); this.play("police_caught"); }

  /* -------------------------------------------------------------- music */
  /** state: "menu" | "downtown" | "harbor" | "chase" | null (stop). Crossfades. */
  setMusic(state, fadeSec) {
    const ctx = this.ctx;
    const st = ZONE_MUSIC[state] || state;
    if (this.music.state === st && this.music.voice) return;
    this.music.state = st;
    const fade = fadeSec != null ? fadeSec : this.opts.crossfadeSec;
    if (!ctx || ctx.state !== "running") { this._pendingMusic = st; return; }
    const old = this.music.voice;
    if (old) old.fadeOut(fade);
    this.music.voice = null;
    if (!st || !THEMES[st]) return;
    const out = ctx.createGain(); out.gain.value = 0.0001; out.connect(this.buses.music);
    let v;
    const id = THEMES[st].id;
    if (this.hasSample(id)) {
      const src = ctx.createBufferSource(); src.buffer = this.buffers[id]; src.loop = true; src.connect(out); src.start();
      v = { stop: (t) => src.stop(t) };
    } else {
      v = new Sequencer(this, THEMES[st], out); v.start();
    }
    const vol = (this.meta[id] && this.meta[id].volume) || 0.7;
    out.gain.setValueAtTime(0.0001, ctx.currentTime);
    out.gain.exponentialRampToValueAtTime(vol, ctx.currentTime + Math.max(0.05, fade));
    this.music.voice = {
      fadeOut: (f) => {
        const t = ctx.currentTime;
        out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(Math.max(out.gain.value, 0.0001), t);
        out.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.05, f));
        setTimeout(() => { v.stop(ctx.currentTime); try { out.disconnect(); } catch (e) { /* noop */ } }, (f + 0.3) * 1000);
      },
    };
  }

  /** zone: "downtown" | "harbor" (ZoneType names accepted). Sets ambient + (unless chasing) music. */
  setZone(zone) {
    let z = (zone || "").toString().toLowerCase();
    z = ZONE_ALIASES[z] || z;
    this.zone = DISTRICTS[z] ? z : null;
    this.setAmbient(ZONE_AMBIENT[z] ? z : null);
    if (this.music.state !== "chase" && ZONE_MUSIC[z]) this.setMusic(ZONE_MUSIC[z]);
    else if (ZONE_MUSIC[z]) this._preChase = ZONE_MUSIC[z];
    // district prop one-shots (monorail pass-bys, steam vents) on a jittered scheduler
    this._propTimers.forEach((t) => clearInterval(t)); this._propTimers = [];
    const d = DISTRICTS[z];
    if (d) d.props.forEach(([id, ms]) => this._propTimers.push(setInterval(() => {
      if (Math.random() < 0.6) this.play(id, { pan: Math.random() * 1.6 - 0.8, volume: 0.6 + Math.random() * 0.4 });
    }, ms)));
    if (this._grindId) this.startGrind(14);
  }
  /** Character select: any of the 12 riders; Zeno gets his signature stinger. */
  selectCharacter(name) {
    const key = (name || "").toString().toLowerCase();
    return this.play(CHARACTER_STINGERS[key] || "character_select");
  }

  setAmbient(zone, fade = 2) {
    const id = zone ? ZONE_AMBIENT[zone] || zone : null;
    if (this.ambient.id === id) return;
    if (this.ambient.id) this.stopLoop(this.ambient.id, fade);
    this.ambient.id = id;
    if (id) { const h = this.startLoop(id, 1, 1); if (h) { h.out.gain.value = 0; h.set(1); } }
  }

  /* --------------------------------------------------------------- mix */
  setBusVolume(bus, v) {
    this.busLevels[bus] = clamp(v, 0, 1);
    const g = this.buses[bus]; if (!g) return;
    const val = bus === "master" && this.muted ? 0 : this.busLevels[bus];
    g.gain.setTargetAtTime(val, this.ctx.currentTime, 0.03);
  }
  getBusVolume(bus) { return this.busLevels[bus]; }
  setMuted(m) {
    this.muted = !!m;
    if (this.buses.master) this.buses.master.gain.setTargetAtTime(this.muted ? 0 : this.busLevels.master, this.ctx.currentTime, 0.03);
  }
  /** Pause menu duck */
  setPaused(p) {
    this.play(p ? "pause_open" : "pause_close");
    if (this.buses.music) this.buses.music.gain.setTargetAtTime(p ? this.busLevels.music * 0.35 : this.busLevels.music, this.ctx.currentTime, 0.1);
    if (p) this.pauseRoll();
    if (p) { this.stopGrind(); this.stopWallRide(); }
  }

  /** Route a GameplayEvents.h event ({type,id,value} or args). Returns true if handled. */
  handleEvent(type, id, value) {
    if (type && typeof type === "object") { id = type.id; value = type.value; type = type.type; }
    const a = EVENT_MAP[type];
    if (!a) return false;
    if (typeof a === "function") a(this, id, value);
    else if (Array.isArray(a)) this.play(a[0], { rate: a[1] });
    else this.play(a);
    return true;
  }
  handleEvents(list) { (list || []).forEach((e) => this.handleEvent(e)); }

  /* -------------------------------------------------- WebDemo sim hook */
  /**
   * Call once per frame with the WebDemo Sim (WebDemo/game/sim.ts). Derives every
   * event from state edges so no sim changes are required:
   *  mode ground/air/grind/wall, speed, boosting, gear, comboActive/multiplier/trickCount,
   *  trickName "BAIL", pending (air trick), fx ("jump"/"bail"/"spark").
   * Note: boot.ts already calls playFx(sim.fx) for jump/bail — pass {handleFx:false} if you keep that call.
   */
  updateFromSim(sim, opts = {}) {
    if (!sim || !this.ctx || this.ctx.state !== "running") return;
    if (this._pendingMusic !== undefined) { const p = this._pendingMusic; this._pendingMusic = undefined; this.music.state = null; this.setMusic(p); }
    const p = this._sim || { mode: sim.mode, boosting: false, gear: sim.gear, comboActive: false, trickCount: 0, pending: "", score: sim.score };
    if (opts.handleFx !== false && sim.fx && sim.fx !== "spark") this.playFx(sim.fx);
    if (sim.mode !== p.mode) {
      if (p.mode === "grind") this.stopGrind();
      if (p.mode === "wall") this.stopWallRide();
      if (sim.mode === "grind") this.startGrind(sim.speed);
      if (sim.mode === "wall") this.startWallRide(sim.speed);
      if (sim.mode === "air") this._airT = this.ctx.currentTime;
      if (sim.mode === "ground" && p.mode === "air" && sim.fx !== "bail") {
        const air = this.ctx.currentTime - (this._airT || this.ctx.currentTime);
        this.play(air > 1.1 || Math.abs(sim.vy || 0) > 14 ? "land_heavy" : "land", { volume: 0.7 + Math.min(0.3, Math.abs(sim.vy || 0) / 30) });
      }
    }
    if (sim.mode === "grind") this.setGrindSpeed(sim.speed);
    if (sim.mode === "wall") this.setWallRideSpeed(sim.speed);
    if (sim.mode === "ground") this.setRollSpeed(sim.speed, sim.gear); else this.pauseRoll();
    if (sim.mode === "air" && this._airT && !this._whooshed && this.ctx.currentTime - this._airT > 0.8) { this._whooshed = true; this.play("air_whoosh"); }
    if (sim.mode !== "air") this._whooshed = false;
    if (sim.gear) this.roll.gear = sim.gear;
    if (sim.boosting && !p.boosting) this.playBoost();
    if (sim.mode === "air" && p.mode !== "air" && sim.gear === "broomstaff") this.play("broomstaff_whoosh");
    if (sim.gear !== p.gear) this.play("gear_switch");
    if (sim.pending && sim.pending !== p.pending) this.play("trick_flip");
    if (sim.trickCount > p.trickCount) {
      this.play("trick_complete");
      this.play("combo_up", { rate: Math.pow(2, Math.min(sim.multiplier || 1, 10) / 12), force: true });
    }
    if (p.comboActive && !sim.comboActive) {
      if (sim.trickName === "BAIL" || sim.fx === "bail") this.play("combo_break");
      else this.play("combo_bank");
    }
    this._sim = { mode: sim.mode, boosting: sim.boosting, gear: sim.gear, comboActive: sim.comboActive,
      trickCount: sim.trickCount, pending: sim.pending, score: sim.score };
  }

  /* ------------------------------------------------------------ helpers */
  _makeIR(sec, decay) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * sec);
    const b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let lp = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.random() * 2 - 1; lp = lp * 0.55 + w * 0.45;
        d[i] = lp * Math.exp((-i / ctx.sampleRate) * 6.9 / decay) * (i < 300 ? i / 300 : 1);
      }
    }
    return b;
  }
  noiseSrc(loop = true) {
    const s = this.ctx.createBufferSource(); s.buffer = this._noise; s.loop = loop;
    s.loopStart = 0; s.loopEnd = this._noise.duration;
    return s;
  }
}

/* ======================================================= synth primitives */
function env(g, t, a, peak, d, sustain = 0, hold = 0, r = 0.05) {
  g.setValueAtTime(0.0001, t);
  g.linearRampToValueAtTime(peak, t + a);
  if (sustain > 0) {
    g.setTargetAtTime(peak * sustain, t + a, d / 3);
    g.setValueAtTime(peak * sustain, t + a + hold);
    g.exponentialRampToValueAtTime(0.0001, t + a + hold + r);
    return a + hold + r;
  }
  g.exponentialRampToValueAtTime(0.0001, t + a + d);
  return a + d;
}
/** oscillator sweep with envelope */
function osc(E, dest, t, { type = "sine", f0 = 440, f1 = null, sweep = 0.1, a = 0.002, d = 0.2, peak = 0.5, sus = 0, hold = 0, r = 0.05, detune = 0, rate = 1 }) {
  const ctx = E.ctx, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.detune.value = detune;
  o.frequency.setValueAtTime(f0 * rate, t);
  if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1 * rate), t + sweep);
  const len = env(g.gain, t, a, peak, d, sus, hold, r);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + len + 0.05);
  return { o, g, len };
}
/** filtered noise burst with optional filter sweep */
function nz(E, dest, t, { type = "bandpass", f0 = 2000, f1 = null, sweep = 0.1, q = 1, a = 0.001, d = 0.1, peak = 0.5, sus = 0, hold = 0, r = 0.05, rate = 1 }) {
  const ctx = E.ctx, s = E.noiseSrc(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0 * rate, t);
  if (f1) f.frequency.exponentialRampToValueAtTime(f1 * rate, t + sweep);
  const len = env(g.gain, t, a, peak, d, sus, hold, r);
  s.connect(f); f.connect(g); g.connect(dest);
  s.start(t, Math.random() * 1.5); s.stop(t + len + 0.05);
  return { s, f, g, len };
}
function chimeSeq(E, dest, t, notes, gap = 0.06, decay = 0.35, peak = 0.25, rate = 1) {
  notes.forEach((m, i) => {
    const f = mtof(m), tt = t + i * gap;
    osc(E, dest, tt, { type: "sine", f0: f, d: decay, peak, rate });
    osc(E, dest, tt, { type: "sine", f0: f * 2, d: decay * 0.6, peak: peak * 0.3, rate });
    osc(E, dest, tt, { type: "square", f0: f, d: decay * 0.4, peak: peak * 0.08, rate });
  });
  if (E.reverb) { const s = E.ctx.createGain(); s.gain.value = 0.3; dest.connect(s); s.connect(E.reverb); }
  return notes.length * gap + decay + 0.1;
}
function metal(E, dest, t, base = 600, peak = 0.2, decay = 0.3, rate = 1) {
  [1, 2.76, 5.4, 8.93].forEach((m, i) => osc(E, dest, t, { f0: base * m, d: decay / (1 + i * 0.6), peak: peak / (1 + i), rate }));
  nz(E, dest, t, { type: "highpass", f0: 3000, d: 0.02, peak: peak * 0.6, rate });
  return decay + 0.05;
}
function kickV(E, dest, t, f0 = 150, f1 = 45, peak = 0.9) {
  osc(E, dest, t, { f0, f1, sweep: 0.08, d: 0.35, peak });
  nz(E, dest, t, { type: "highpass", f0: 2500, d: 0.01, peak: peak * 0.25 });
}

/* ===================================================== procedural one-shots
 * fn(E, out, t, rate) -> duration seconds. Mirrors generate_audio.py designs. */
const PRESETS = {
  jump(E, o, t, r) {
    nz(E, o, t, { f0: 3500, q: 0.8, d: 0.03, peak: 0.8, rate: r });
    osc(E, o, t, { f0: 880, d: 0.06, peak: 0.35, rate: r });
    osc(E, o, t, { f0: 220, f1: 60, sweep: 0.06, d: 0.12, peak: 0.6, rate: r });
    osc(E, o, t, { type: "square", f0: 380, f1: 1220, sweep: 0.12, a: 0.005, d: 0.16, peak: 0.08, rate: r });
    nz(E, o, t, { f0: 600, f1: 3500, sweep: 0.4, q: 1.2, a: 0.04, d: 0.35, peak: 0.15, rate: r });
    return 0.45;
  },
  land(E, o, t, r) {
    nz(E, o, t, { type: "lowpass", f0: 2200, d: 0.05, peak: 0.7, rate: r });
    osc(E, o, t, { f0: 125, f1: 55, sweep: 0.05, d: 0.25, peak: 0.9, rate: r });
    osc(E, o, t, { f0: 340, d: 0.1, peak: 0.35, rate: r });
    osc(E, o, t, { f0: 810, d: 0.07, peak: 0.18, rate: r });
    metal(E, o, t, 1150, 0.06, 0.1, r);
    nz(E, o, t, { type: "lowpass", f0: 380, a: 0.03, d: 0.1, sus: 0.6, hold: 0.15, r: 0.3, peak: 0.6, rate: r });
    return 0.7;
  },
  land_heavy(E, o, t, r) {
    PRESETS.land(E, o, t, r * 0.85);
    osc(E, o, t, { f0: 132, f1: 42, sweep: 0.08, d: 0.6, peak: 1.0, rate: r });
    nz(E, o, t, { type: "lowpass", f0: 900, d: 0.15, peak: 0.6, rate: r });
    metal(E, o, t, 520, 0.08, 0.2, r);
    return 1.0;
  },
  steam_vent(E, o, t, r) {
    osc(E, o, t, { f0: 120, f1: 70, sweep: 0.05, d: 0.2, peak: 0.6, rate: r }); metal(E, o, t, 260, 0.08, 0.6, r);
    const h = nz(E, o, t, { f0: 6000, q: 0.35, a: 0.03, d: 0.2, sus: 0.7, hold: 1.2, r: 0.8, peak: 0.45, rate: r });
    const lfo = E.ctx.createOscillator(), lg = E.ctx.createGain(); lfo.frequency.value = 13; lg.gain.value = 0.06; lfo.connect(lg); lg.connect(h.g.gain); lfo.start(t); lfo.stop(t + 2.3);
    nz(E, o, t, { type: "lowpass", f0: 600, a: 0.02, d: 0.3, sus: 0.5, hold: 1.1, r: 0.8, peak: 0.35, rate: r });
    return 2.2;
  },
  air_whoosh(E, o, t, r) {
    nz(E, o, t, { f0: 250, f1: 2600, sweep: 0.65, q: 0.9, a: 0.5, d: 0.2, sus: 0.6, hold: 0.1, r: 0.5, peak: 0.55, rate: r });
    nz(E, o, t, { type: "lowpass", f0: 250, a: 0.5, d: 0.2, sus: 0.6, hold: 0.1, r: 0.5, peak: 0.4, rate: r });
    return 1.3;
  },
  spray_can_shake(E, o, t, r) {
    [0, 0.12, 0.23, 0.35, 0.46].forEach((d, i) => { nz(E, o, t + d, { f0: 3000, q: 1, d: 0.03, peak: i % 2 ? 0.35 : 0.5, rate: r }); osc(E, o, t + d, { f0: 2650 + 90 * (i % 2), d: 0.06, peak: 0.2, rate: r }); osc(E, o, t + d, { f0: 4100, d: 0.04, peak: 0.08, rate: r }); });
    return 0.7;
  },
  monorail_pass(E, o, t, r) {
    const ctx = E.ctx, pn = ctx.createStereoPanner ? ctx.createStereoPanner() : null, dst = pn || o;
    if (pn) { pn.pan.setValueAtTime(-0.9, t); pn.pan.linearRampToValueAtTime(0.9, t + 4); pn.connect(o); }
    [160, 240].forEach((f) => osc(E, dst, t, { type: "sawtooth", f0: f * 1.04, f1: f * 0.96, sweep: 4, a: 1.8, d: 0.2, sus: 0.9, hold: 0.1, r: 1.8, peak: 0.06, rate: r }));
    nz(E, dst, t, { f0: 1200, q: 0.4, a: 1.8, d: 0.2, sus: 0.9, hold: 0.1, r: 1.8, peak: 0.25, rate: r });
    return 4.0;
  },
  vehicle_boost_rev(E, o, t, r) {
    const f = E.ctx.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 2; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(5400, t + 0.9); f.connect(o);
    osc(E, f, t, { type: "sawtooth", f0: 180, f1: 1080, sweep: 0.9, a: 0.05, d: 0.2, sus: 0.85, hold: 0.95, r: 0.45, peak: 0.25, rate: r });
    osc(E, f, t, { type: "square", f0: 90, f1: 540, sweep: 0.9, a: 0.05, d: 0.2, sus: 0.85, hold: 0.95, r: 0.45, peak: 0.12, rate: r });
    osc(E, o, t, { f0: 130, f1: 50, sweep: 0.1, d: 0.4, peak: 0.7, rate: r });
    nz(E, o, t, { f0: 500, f1: 8000, sweep: 1.2, q: 1, a: 0.2, d: 0.2, sus: 0.7, hold: 0.8, r: 0.4, peak: 0.3, rate: r });
    return 1.5;
  },
  broomstaff_whoosh(E, o, t, r) { nz(E, o, t, { f0: 400, f1: 3500, sweep: 0.6, q: 1.4, a: 0.3, d: 0.2, sus: 0.5, hold: 0.1, r: 0.3, peak: 0.5, rate: r }); chimeSeq(E, o, t + 0.1, [79, 86, 91], 0.08, 0.3, 0.06, r); return 0.9; },
  grind_shoe_spark(E, o, t, r) { PRESETS.rail_spark(E, o, t, r); nz(E, o, t, { f0: 4000, q: 0.6, d: 0.15, peak: 0.3, rate: r }); metal(E, o, t, 2300, 0.08, 0.1, r); return 0.45; },
  lightning_aura_crackle(E, o, t, r) {
    for (let i = 0; i < 16; i++) { const tt = t + Math.random() * 1.0; osc(E, o, tt, { type: "sawtooth", f0: 800 + Math.random() * 3200, f1: 400, sweep: 0.04, d: 0.03, peak: 0.1, rate: r }); nz(E, o, tt, { type: "highpass", f0: 2500, d: 0.015, peak: 0.25, rate: r }); }
    osc(E, o, t, { f0: 120, a: 0.05, d: 0.2, sus: 0.7, hold: 0.6, r: 0.4, peak: 0.1, rate: r });
    return 1.2;
  },
  flame_aura_whoosh(E, o, t, r) {
    nz(E, o, t, { type: "lowpass", f0: 900, a: 0.15, d: 0.3, sus: 0.7, hold: 0.75, r: 0.5, peak: 0.6, rate: r });
    nz(E, o, t, { f0: 300, f1: 2500, sweep: 1.0, q: 1, a: 0.1, d: 0.3, sus: 0.6, hold: 0.75, r: 0.5, peak: 0.3, rate: r });
    for (let i = 0; i < 20; i++) nz(E, o, t + Math.random() * 1.1, { type: "highpass", f0: 3000, d: 0.004, peak: 0.2 + Math.random() * 0.3, rate: r });
    return 1.3;
  },
  character_select(E, o, t, r) { chimeSeq(E, o, t, [76, 83], 0.05, 0.25, 0.18, r); nz(E, o, t, { f0: 600, f1: 5000, sweep: 0.4, q: 1.5, a: 0.02, d: 0.4, peak: 0.15, rate: r }); osc(E, o, t, { f0: 105, f1: 55, sweep: 0.05, d: 0.2, peak: 0.5, rate: r }); return 0.8; },
  character_select_zeno(E, o, t, r) {
    for (let k = 0; k < 6; k++) { const tt = t + 0.02 + 0.05 * k; osc(E, o, tt, { type: "sawtooth", f0: 3000 * (0.8 + Math.random() * 0.5), f1: 1200, sweep: 0.08, d: 0.05, peak: 0.12, rate: r }); nz(E, o, tt, { type: "highpass", f0: 3000, d: 0.04, peak: 0.25, rate: r }); }
    const f = E.ctx.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 2.2; f.frequency.setValueAtTime(4750, t + 0.35); f.frequency.exponentialRampToValueAtTime(250, t + 1.6); f.connect(o);
    [38, 45, 50, 53].forEach((m) => { osc(E, f, t + 0.35, { type: "sawtooth", f0: mtof(m), a: 0.005, d: 0.3, sus: 0.6, hold: 0.5, r: 0.8, peak: 0.1, rate: r }); osc(E, f, t + 0.35, { type: "sawtooth", f0: mtof(m) * 1.008, a: 0.005, d: 0.3, sus: 0.6, hold: 0.5, r: 0.8, peak: 0.08, rate: r }); });
    osc(E, o, t + 0.35, { f0: 116, f1: 36, sweep: 0.12, d: 1.2, peak: 0.9, rate: r });
    chimeSeq(E, o, t + 0.35, [86, 93, 98], 0.07, 0.6, 0.14, r);
    return 2.0;
  },
  rail_land(E, o, t, r) { metal(E, o, t, 610, 0.35, 0.5, r); osc(E, o, t, { f0: 140, f1: 80, sweep: 0.05, d: 0.15, peak: 0.5, rate: r }); nz(E, o, t, { type: "lowpass", f0: 3000, d: 0.03, peak: 0.5, rate: r }); return 0.6; },
  rail_spark(E, o, t, r) {
    for (let i = 0; i < 10; i++) { const tt = t + Math.random() * 0.2; nz(E, o, tt, { type: "highpass", f0: 4000, d: 0.012, peak: 0.3 + Math.random() * 0.4, rate: r }); osc(E, o, tt, { type: "square", f0: 5000 + Math.random() * 4000, d: 0.01, peak: 0.08, rate: r }); }
    return 0.35;
  },
  bail(E, o, t, r) {
    [[0, 1], [0.13, 0.7], [0.31, 0.55], [0.52, 0.35]].forEach(([d, g], i) => {
      nz(E, o, t + d, { type: "lowpass", f0: 3000 - i * 400, d: 0.1, peak: 0.8 * g, rate: r });
      osc(E, o, t + d, { f0: 130, f1: 70, sweep: 0.05, d: 0.3, peak: 0.9 * g, rate: r });
      metal(E, o, t + d, 700 + 260 * i, 0.1 * g, 0.15, r);
    });
    nz(E, o, t, { f0: 1200, q: 0.5, a: 0.05, d: 0.2, sus: 0.5, hold: 0.6, r: 0.4, peak: 0.25, rate: r });
    const ctx = E.ctx, s = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    s.type = "sawtooth"; s.frequency.setValueAtTime(900 * r, t + 0.08); s.frequency.exponentialRampToValueAtTime(40, t + 1.2);
    f.type = "lowpass"; f.Q.value = 3; f.frequency.setValueAtTime(3500, t); f.frequency.exponentialRampToValueAtTime(150, t + 1.2);
    lfo.type = "square"; lfo.frequency.value = 28; lg.gain.value = 0.15; lfo.connect(lg); lg.connect(g.gain);
    env(g.gain, t + 0.08, 0.08, 0.25, 0.1, 0.8, 1.0, 0.35);
    s.connect(f); f.connect(g); g.connect(o); s.start(t); lfo.start(t); s.stop(t + 1.6); lfo.stop(t + 1.6);
    return 1.5;
  },
  boost(E, o, t, r) {
    nz(E, o, t, { type: "lowpass", f0: 1800, d: 0.12, peak: 0.7, rate: r });
    osc(E, o, t, { f0: 140, f1: 48, sweep: 0.1, d: 0.5, peak: 0.8, rate: r });
    const ctx = E.ctx, f = ctx.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 2.5;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(7300, t + 0.9); f.connect(o);
    osc(E, f, t, { type: "sawtooth", f0: 140, f1: 1120, sweep: 1.0, a: 0.12, d: 0.2, sus: 0.8, hold: 0.85, r: 0.35, peak: 0.25, rate: r });
    osc(E, f, t, { type: "sawtooth", f0: 141.7, f1: 1133, sweep: 1.0, a: 0.12, d: 0.2, sus: 0.8, hold: 0.85, r: 0.35, peak: 0.2, rate: r });
    nz(E, o, t, { f0: 300, f1: 6500, sweep: 1.3, q: 1, a: 0.1, d: 0.3, sus: 0.8, hold: 0.85, r: 0.4, peak: 0.45, rate: r });
    chimeSeq(E, o, t + 0.85, [84, 91], 0.05, 0.25, 0.08, r);
    return 1.4;
  },
  graffiti_spray(E, o, t, r) {
    [0, 0.11, 0.21, 0.3].forEach((d, i) => { nz(E, o, t + d, { f0: 3000, q: 1, d: 0.03, peak: 0.5 - i * 0.05, rate: r }); osc(E, o, t + d, { f0: 2650 + 120 * i, d: 0.05, peak: 0.2, rate: r }); });
    const h = nz(E, o, t + 0.42, { f0: 7000, q: 0.45, a: 0.04, d: 0.1, sus: 0.85, hold: 0.9, r: 0.12, peak: 0.45, rate: r });
    const ctx = E.ctx, lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 9; lg.gain.value = 0.05;
    lfo.connect(lg); lg.connect(h.g.gain); lfo.start(t); lfo.stop(t + 1.5);
    chimeSeq(E, o, t + 1.38, [88, 95, 100], 0.06, 0.3, 0.15, r);
    return 1.9;
  },
  graffiti_tag_complete(E, o, t, r) {
    chimeSeq(E, o, t, [76, 83, 88, 95], 0.07, 0.4, 0.22, r);
    for (let i = 0; i < 14; i++) osc(E, o, t + 0.1 + Math.random() * 0.8, { f0: 5000 + Math.random() * 6000, d: 0.03, peak: 0.06, rate: r });
    return 1.4;
  },
  police_alert(E, o, t, r) {
    nz(E, o, t, { f0: 1200, q: 0.6, d: 0.12, peak: 0.25, rate: r });
    osc(E, o, t + 0.03, { type: "square", f0: 1400, f1: 2300, sweep: 0.07, d: 0.07, peak: 0.15, rate: r });
    osc(E, o, t + 0.12, { type: "square", f0: 2300, f1: 1400, sweep: 0.07, d: 0.07, peak: 0.15, rate: r });
    const ctx = E.ctx, f = ctx.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 1.8;
    f.frequency.setValueAtTime(5300, t + 0.3); f.frequency.exponentialRampToValueAtTime(300, t + 1.3); f.connect(o);
    [50, 51, 57, 62, 63].forEach((m) => { osc(E, f, t + 0.3, { type: "sawtooth", f0: mtof(m), a: 0.005, d: 0.2, sus: 0.6, hold: 0.7, r: 0.5, peak: 0.12, rate: r }); osc(E, f, t + 0.3, { type: "sawtooth", f0: mtof(m) * 1.006, a: 0.005, d: 0.2, sus: 0.6, hold: 0.7, r: 0.5, peak: 0.1, rate: r }); });
    osc(E, o, t + 0.3, { f0: 118, f1: 38, sweep: 0.12, d: 1.0, peak: 0.8, rate: r });
    return 1.7;
  },
  police_suspicious(E, o, t, r) {
    nz(E, o, t, { f0: 1200, q: 0.6, d: 0.08, peak: 0.2, rate: r });
    [0.04, 0.2].forEach((d) => osc(E, o, t + d, { type: "square", f0: 1180, a: 0.004, d: 0.02, sus: 0.8, hold: 0.06, r: 0.03, peak: 0.12, rate: r }));
    return 0.6;
  },
  police_escape(E, o, t, r) {
    osc(E, o, t, { type: "square", f0: 900, f1: 315, sweep: 1.4, a: 0.01, d: 0.2, sus: 0.7, hold: 0.9, r: 0.6, peak: 0.1, rate: r });
    [57, 64, 69, 73].forEach((m) => osc(E, o, t + 0.6, { type: "sawtooth", f0: mtof(m), a: 0.05, d: 0.3, sus: 0.8, hold: 0.6, r: 0.8, peak: 0.05, rate: r }));
    chimeSeq(E, o, t + 0.65, [81, 85, 88], 0.08, 0.4, 0.12, r);
    return 2.2;
  },
  police_caught(E, o, t, r) {
    [40, 46, 52, 53].forEach((m) => osc(E, o, t, { type: "sawtooth", f0: mtof(m), d: 1.2, peak: 0.12, rate: r }));
    osc(E, o, t, { f0: 95, f1: 35, sweep: 0.15, d: 1.2, peak: 0.8, rate: r });
    metal(E, o, t + 0.25, 1600, 0.15, 0.2, r); metal(E, o, t + 0.33, 1600, 0.15, 0.2, r);
    return 1.6;
  },
  trick_flip(E, o, t, r) { nz(E, o, t, { f0: 900, f1: 4500, sweep: 0.4, q: 1.5, a: 0.05, d: 0.3, peak: 0.5, rate: r }); osc(E, o, t, { f0: 1200, f1: 1800, sweep: 0.3, d: 0.1, peak: 0.08, rate: r }); return 0.4; },
  trick_complete(E, o, t, r) { return chimeSeq(E, o, t, [81, 88], 0.07, 0.18, 0.25, r); },
  combo_up(E, o, t, r) { osc(E, o, t, { type: "square", f0: 700, f1: 2800, sweep: 0.24, a: 0.003, d: 0.05, sus: 0.5, hold: 0.12, r: 0.12, peak: 0.12, rate: r }); osc(E, o, t, { f0: 1400, f1: 5600, sweep: 0.24, d: 0.25, peak: 0.1, rate: r }); return 0.3; },
  combo_bank(E, o, t, r) { chimeSeq(E, o, t, [69, 73, 76, 81, 85], 0.05, 0.3, 0.18, r); chimeSeq(E, o, t + 0.25, [95, 100], 0.08, 0.15, 0.12, r); osc(E, o, t, { f0: 55, d: 0.6, peak: 0.4, rate: r }); return 1.1; },
  combo_break(E, o, t, r) { osc(E, o, t, { type: "sawtooth", f0: 420, f1: 105, sweep: 0.5, a: 0.005, d: 0.1, sus: 0.7, hold: 0.35, r: 0.25, peak: 0.2, rate: r }); osc(E, o, t, { type: "square", f0: 210, f1: 52, sweep: 0.5, a: 0.005, d: 0.1, sus: 0.7, hold: 0.35, r: 0.25, peak: 0.12, rate: r }); return 0.7; },
  push(E, o, t, r) { nz(E, o, t, { f0: 1100, q: 0.6, a: 0.03, d: 0.1, sus: 0.5, hold: 0.1, r: 0.15, peak: 0.35, rate: r }); osc(E, o, t, { f0: 90, d: 0.1, peak: 0.3, rate: r }); return 0.4; },
  gear_switch(E, o, t, r) { metal(E, o, t, 1300, 0.15, 0.12, r); osc(E, o, t + 0.05, { type: "square", f0: 400, f1: 1800, sweep: 0.18, a: 0.005, d: 0.2, peak: 0.06, rate: r }); metal(E, o, t + 0.26, 1700, 0.15, 0.1, r); return 0.5; },
  ui_click(E, o, t, r) { osc(E, o, t, { f0: 2200, d: 0.03, peak: 0.4, rate: r }); nz(E, o, t, { type: "highpass", f0: 5000, d: 0.006, peak: 0.15, rate: r }); return 0.06; },
  ui_hover(E, o, t, r) { osc(E, o, t, { f0: 1500, f1: 1950, sweep: 0.08, d: 0.06, peak: 0.25, rate: r }); return 0.08; },
  ui_confirm(E, o, t, r) { return chimeSeq(E, o, t, [84, 91], 0.05, 0.12, 0.25, r); },
  ui_back(E, o, t, r) { return chimeSeq(E, o, t, [84, 77], 0.05, 0.1, 0.25, r); },
  pause_open(E, o, t, r) { osc(E, o, t, { type: "sawtooth", f0: 600, f1: 1700, sweep: 0.4, a: 0.01, d: 0.1, sus: 0.5, hold: 0.2, r: 0.2, peak: 0.12, rate: r }); return 0.45; },
  pause_close(E, o, t, r) { osc(E, o, t, { type: "sawtooth", f0: 600, f1: 212, sweep: 0.4, a: 0.01, d: 0.1, sus: 0.5, hold: 0.2, r: 0.2, peak: 0.12, rate: r }); return 0.45; },
  mission_start(E, o, t, r) { chimeSeq(E, o, t, [64, 71, 76], 0.12, 0.3, 0.2, r); [52, 59, 64].forEach((m) => osc(E, o, t, { type: "sawtooth", f0: mtof(m), a: 0.02, d: 0.3, sus: 0.8, hold: 0.6, r: 0.6, peak: 0.05, rate: r })); return 1.3; },
  objective_complete(E, o, t, r) { return chimeSeq(E, o, t, [76, 80, 83, 88], 0.06, 0.25, 0.22, r); },
  mission_complete(E, o, t, r) {
    [[0, 69], [0.15, 73], [0.3, 76], [0.45, 81]].forEach(([d, m]) => osc(E, o, t + d, { type: "sawtooth", f0: mtof(m), a: 0.01, d: 0.1, sus: 0.7, hold: 0.1, r: 0.08, peak: 0.12, rate: r }));
    osc(E, o, t + 0.62, { type: "sawtooth", f0: mtof(85), a: 0.01, d: 0.1, sus: 0.7, hold: 0.9, r: 0.3, peak: 0.13, rate: r });
    [57, 61, 64, 69].forEach((m) => osc(E, o, t + 0.6, { type: "sawtooth", f0: mtof(m), a: 0.05, d: 0.3, sus: 0.85, hold: 1.1, r: 1.0, peak: 0.05, rate: r }));
    kickV(E, o, t + 0.6); chimeSeq(E, o, t + 0.62, [93, 97, 100], 0.05, 0.5, 0.1, r);
    return 2.8;
  },
  unlock(E, o, t, r) { nz(E, o, t, { f0: 1000, f1: 9000, sweep: 1.0, q: 2, a: 0.4, d: 0.1, sus: 0.6, hold: 0.2, r: 0.6, peak: 0.3, rate: r }); chimeSeq(E, o, t + 0.55, [79, 83, 86, 91, 95], 0.05, 0.35, 0.18, r); return 1.6; },
  territory_captured(E, o, t, r) {
    nz(E, o, t, { f0: 200, f1: 6000, sweep: 0.9, q: 1.2, a: 0.8, d: 0.1, sus: 0.8, hold: 0.1, r: 0.4, peak: 0.3, rate: r });
    [40, 47, 52, 59].forEach((m) => { osc(E, o, t + 0.9, { type: "sawtooth", f0: mtof(m), a: 0.005, d: 0.3, sus: 0.6, hold: 0.4, r: 0.7, peak: 0.09, rate: r }); osc(E, o, t + 0.9, { type: "sawtooth", f0: mtof(m) * 1.007, a: 0.005, d: 0.3, sus: 0.6, hold: 0.4, r: 0.7, peak: 0.08, rate: r }); });
    kickV(E, o, t + 0.9, 150, 41, 1);
    return 2.4;
  },
};

/* ======================================================= procedural loops
 * fn(E, out) -> { setRate(r), stop(t) } ; rate ~ speed modulation (1 = nominal) */
function loopBase(E) {
  const nodes = [], timers = [];
  return {
    nodes, timers,
    add(n) { nodes.push(n); return n; },
    stop(t) {
      timers.forEach((id) => clearInterval(id));
      nodes.forEach((n) => { try { n.stop(t); } catch (e) { /* noop */ } });
    },
  };
}
const LOOPS = {
  grind_loop(E, out) {
    const ctx = E.ctx, L = loopBase(E), src = L.add(E.noiseSrc());
    const modes = [612, 1287, 2140, 3390, 4875];
    const filters = modes.map((f, i) => { const b = ctx.createBiquadFilter(); b.type = "bandpass"; b.frequency.value = f; b.Q.value = 28; const g = ctx.createGain(); g.gain.value = 1.6 / (1 + i * 0.4); src.connect(b); b.connect(g); g.connect(out); return b; });
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1800; const hg = ctx.createGain(); hg.gain.value = 0.12; src.connect(hp); hp.connect(hg); hg.connect(out);
    const hum = L.add(ctx.createOscillator()); hum.type = "sawtooth"; hum.frequency.value = 120; const hl = ctx.createBiquadFilter(); hl.type = "lowpass"; hl.frequency.value = 900; const hmg = ctx.createGain(); hmg.gain.value = 0.05; hum.connect(hl); hl.connect(hmg); hmg.connect(out);
    const am = L.add(ctx.createOscillator()); am.frequency.value = 7; const amg = ctx.createGain(); amg.gain.value = 0.25; am.connect(amg); amg.connect(hg.gain);
    src.start(); hum.start(); am.start();
    let rate = 1;
    L.timers.push(setInterval(() => { if (Math.random() < 0.5 * rate) { const t = ctx.currentTime + Math.random() * 0.05; nz(E, out, t, { type: "highpass", f0: 4500, d: 0.012, peak: 0.25 }); osc(E, out, t, { type: "square", f0: 5000 + Math.random() * 4000, d: 0.01, peak: 0.04 }); } }, 45));
    return { setRate(r) { rate = r; filters.forEach((b, i) => b.frequency.setTargetAtTime(modes[i] * (0.85 + 0.15 * r), ctx.currentTime, 0.05)); }, stop: (t) => L.stop(t) };
  },
  wallride_loop(E, out) {
    const ctx = E.ctx, L = loopBase(E), src = L.add(E.noiseSrc());
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2500; const bp = ctx.createBiquadFilter(); bp.type = "highpass"; bp.frequency.value = 120;
    const g = ctx.createGain(); g.gain.value = 0.5; src.connect(bp); bp.connect(lp); lp.connect(g); g.connect(out);
    const sub = L.add(ctx.createOscillator()); sub.frequency.value = 55; const sg = ctx.createGain(); sg.gain.value = 0.35; sub.connect(sg); sg.connect(out);
    const pad = L.add(ctx.createOscillator()); pad.type = "sawtooth"; pad.frequency.value = 220; const pl = ctx.createBiquadFilter(); pl.type = "lowpass"; pl.frequency.value = 700; const pg = ctx.createGain(); pg.gain.value = 0.06; pad.connect(pl); pl.connect(pg); pg.connect(out);
    const lfo = L.add(ctx.createOscillator()); lfo.frequency.value = 4; const lg = ctx.createGain(); lg.gain.value = 0.1; lfo.connect(lg); lg.connect(g.gain);
    [src, sub, pad, lfo].forEach((n) => n.start());
    return { setRate(r) { const t = ctx.currentTime; lp.frequency.setTargetAtTime(1500 + 1500 * r, t, 0.05); sub.frequency.setTargetAtTime(50 + 8 * r, t, 0.1); pad.frequency.setTargetAtTime(200 + 30 * r, t, 0.1); }, stop: (t) => L.stop(t) };
  },
  board_roll_loop(E, out) { return rollLoop(E, out, false); },
  wet_roll_loop(E, out) {
    const base = rollLoop(E, out, false), ctx = E.ctx, L = loopBase(E), src = L.add(E.noiseSrc());
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 4000; bp.Q.value = 0.5; const g = ctx.createGain(); g.gain.value = 0.18;
    src.connect(bp); bp.connect(g); g.connect(out); src.start();
    let rate = 1;
    L.timers.push(setInterval(() => { if (Math.random() < 0.5 * rate) osc(E, out, ctx.currentTime, { f0: 1200 + Math.random() * 2300, f1: 4000, sweep: 0.02, d: 0.015, peak: 0.04 }); }, 50));
    return { setRate(r) { rate = r; base.setRate(r); g.gain.setTargetAtTime(0.1 + 0.1 * r, ctx.currentTime, 0.05); }, stop: (t) => { base.stop(t); L.stop(t); } };
  },
  vehicle_electric_hum(E, out) {
    const ctx = E.ctx, L = loopBase(E);
    const m = L.add(ctx.createOscillator()); m.type = "sawtooth"; m.frequency.value = 220;
    const m2 = L.add(ctx.createOscillator()); m2.frequency.value = 440;
    const ml = ctx.createBiquadFilter(); ml.type = "lowpass"; ml.frequency.value = 3000; const mg = ctx.createGain(); mg.gain.value = 0.12;
    m.connect(ml); m2.connect(ml); ml.connect(mg); mg.connect(out);
    const inv = L.add(ctx.createOscillator()); inv.type = "square"; inv.frequency.value = 55; const il = ctx.createBiquadFilter(); il.type = "lowpass"; il.frequency.value = 600; const ig = ctx.createGain(); ig.gain.value = 0.06; inv.connect(il); il.connect(ig); ig.connect(out);
    const src = L.add(E.noiseSrc()); const tl = ctx.createBiquadFilter(); tl.type = "lowpass"; tl.frequency.value = 400; const tg = ctx.createGain(); tg.gain.value = 0.4; src.connect(tl); tl.connect(tg); tg.connect(out);
    [m, m2, inv, src].forEach((n) => n.start());
    return { setRate(r) { const t = ctx.currentTime; m.frequency.setTargetAtTime(220 * r, t, 0.08); m2.frequency.setTargetAtTime(440 * r, t, 0.08); inv.frequency.setTargetAtTime(55 * r, t, 0.08); }, stop: (t) => L.stop(t) };
  },
  cyberboard_hover_loop(E, out) {
    const ctx = E.ctx, L = loopBase(E);
    const h = L.add(ctx.createOscillator()); h.frequency.value = 110; const hg = ctx.createGain(); hg.gain.value = 0.2; h.connect(hg); hg.connect(out);
    const h2 = L.add(ctx.createOscillator()); h2.type = "sawtooth"; h2.frequency.value = 330; const hl = ctx.createBiquadFilter(); hl.type = "lowpass"; hl.frequency.value = 1200; const h2g = ctx.createGain(); h2g.gain.value = 0.05; h2.connect(hl); hl.connect(h2g); h2g.connect(out);
    const src = L.add(E.noiseSrc()); const jb = ctx.createBiquadFilter(); jb.type = "bandpass"; jb.frequency.value = 3500; jb.Q.value = 0.6; const jg = ctx.createGain(); jg.gain.value = 0.15; src.connect(jb); jb.connect(jg); jg.connect(out);
    const lfo = L.add(ctx.createOscillator()); lfo.frequency.value = 4; const lg = ctx.createGain(); lg.gain.value = 0.04; lfo.connect(lg); lg.connect(hg.gain);
    [h, h2, src, lfo].forEach((n) => n.start());
    return { setRate(r) { const t = ctx.currentTime; h.frequency.setTargetAtTime(100 + 20 * r, t, 0.08); h2.frequency.setTargetAtTime(300 + 60 * r, t, 0.08); jb.frequency.setTargetAtTime(2500 + 2000 * r, t, 0.08); }, stop: (t) => L.stop(t) };
  },
  grind_concrete_loop(E, out) {
    const ctx = E.ctx, L = loopBase(E), src = L.add(E.noiseSrc());
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 900; bp.Q.value = 0.5; const g = ctx.createGain(); g.gain.value = 0.5;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 150; const lg = ctx.createGain(); lg.gain.value = 0.6;
    src.connect(bp); bp.connect(g); g.connect(out); src.connect(lp); lp.connect(lg); lg.connect(out); src.start();
    let rate = 1;
    L.timers.push(setInterval(() => { for (let i = 0; i < 3; i++) if (Math.random() < 0.6 * rate) nz(E, out, ctx.currentTime + Math.random() * 0.04, { f0: 2500, q: 1, d: 0.004, peak: 0.2 + Math.random() * 0.3 }); }, 40));
    return { setRate(r) { rate = r; bp.frequency.setTargetAtTime(700 + 400 * r, ctx.currentTime, 0.05); }, stop: (t) => L.stop(t) };
  },
  grind_pipeline_loop(E, out) {
    const ctx = E.ctx, L = loopBase(E), src = L.add(E.noiseSrc());
    const modes = [96, 231, 418, 655, 1120];
    const fl = modes.map((f, i) => { const b = ctx.createBiquadFilter(); b.type = "bandpass"; b.frequency.value = f; b.Q.value = 35; const g = ctx.createGain(); g.gain.value = 3 / (1 + i * 0.4); src.connect(b); b.connect(g); g.connect(out); return b; });
    const hs = ctx.createBiquadFilter(); hs.type = "highpass"; hs.frequency.value = 5000; const hg = ctx.createGain(); hg.gain.value = 0.06; src.connect(hs); hs.connect(hg); hg.connect(out);
    const sub = L.add(ctx.createOscillator()); sub.frequency.value = 48; const sg = ctx.createGain(); sg.gain.value = 0.2; sub.connect(sg); sg.connect(out);
    src.start(); sub.start();
    let rate = 1, next = 0;
    L.timers.push(setInterval(() => { const t = ctx.currentTime; if (t < next) return; next = t + 0.5 / Math.max(0.4, rate); metal(E, out, t, 180, 0.12, 0.4); }, 40));
    return { setRate(r) { rate = r; fl.forEach((b, i) => b.frequency.setTargetAtTime(modes[i] * (0.9 + 0.1 * r), ctx.currentTime, 0.05)); }, stop: (t) => L.stop(t) };
  },
  grind_cable_loop(E, out) {
    const ctx = E.ctx, L = loopBase(E), src = L.add(E.noiseSrc());
    const modes = [1480, 2960, 4440];
    const fl = modes.map((f, i) => { const b = ctx.createBiquadFilter(); b.type = "bandpass"; b.frequency.value = f; b.Q.value = 60; const g = ctx.createGain(); g.gain.value = 2.5 / (1 + i * 0.6); src.connect(b); b.connect(g); g.connect(out); return b; });
    const z = ctx.createBiquadFilter(); z.type = "bandpass"; z.frequency.value = 6000; z.Q.value = 0.4; const zg = ctx.createGain(); zg.gain.value = 0.12; src.connect(z); z.connect(zg); zg.connect(out);
    const tone = L.add(ctx.createOscillator()); tone.frequency.value = 740; const tg = ctx.createGain(); tg.gain.value = 0.03; tone.connect(tg); tg.connect(out);
    const vib = L.add(ctx.createOscillator()); vib.frequency.value = 6; const vg = ctx.createGain(); vg.gain.value = 8; vib.connect(vg); vg.connect(tone.frequency);
    [src, tone, vib].forEach((n) => n.start());
    return { setRate(r) { fl.forEach((b, i) => b.frequency.setTargetAtTime(modes[i] * (0.9 + 0.12 * r), ctx.currentTime, 0.05)); tone.frequency.setTargetAtTime(740 * (0.9 + 0.12 * r), ctx.currentTime, 0.05); }, stop: (t) => L.stop(t) };
  },
  blades_roll_loop(E, out) { return rollLoop(E, out, true); },
  graffiti_spray_loop(E, out) {
    const ctx = E.ctx, L = loopBase(E), src = L.add(E.noiseSrc());
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 7000; bp.Q.value = 0.45;
    const g = ctx.createGain(); g.gain.value = 0.6; src.connect(bp); bp.connect(g); g.connect(out);
    const lfo = L.add(ctx.createOscillator()); lfo.frequency.value = 9; const lg = ctx.createGain(); lg.gain.value = 0.07; lfo.connect(lg); lg.connect(g.gain);
    src.start(); lfo.start();
    return { setRate(r) { bp.frequency.setTargetAtTime(7000 * r, ctx.currentTime, 0.05); }, stop: (t) => L.stop(t) };
  },
  police_siren_loop(E, out) {
    const ctx = E.ctx, L = loopBase(E);
    const tone = L.add(ctx.createOscillator()); tone.type = "square"; tone.frequency.value = 840;
    const step = L.add(ctx.createOscillator()); step.type = "square"; step.frequency.value = 1;   // hi/lo every 0.5 s
    const smooth = ctx.createBiquadFilter(); smooth.type = "lowpass"; smooth.frequency.value = 12;
    const depth = ctx.createGain(); depth.gain.value = 120; step.connect(smooth); smooth.connect(depth); depth.connect(tone.frequency);
    const tl = ctx.createBiquadFilter(); tl.type = "lowpass"; tl.frequency.value = 4500; const tg = ctx.createGain(); tg.gain.value = 0.16;
    tone.connect(tl); tl.connect(tg); tg.connect(out);
    const wail = L.add(ctx.createOscillator()); wail.type = "triangle"; wail.frequency.value = 810;
    const wl = L.add(ctx.createOscillator()); wl.frequency.value = 0.5; const wd = ctx.createGain(); wd.gain.value = 190; wl.connect(wd); wd.connect(wail.frequency);
    const wg = ctx.createGain(); wg.gain.value = 0.22; wail.connect(wg); wg.connect(out);
    if (E.reverb) { const s = ctx.createGain(); s.gain.value = 0.25; out.connect(s); s.connect(E.reverb); }
    [tone, step, wail, wl].forEach((n) => n.start());
    return { setRate(r) { const t = ctx.currentTime; step.frequency.setTargetAtTime(r, t, 0.1); wl.frequency.setTargetAtTime(0.5 * r, t, 0.1); }, stop: (t) => L.stop(t) };
  },
  ambient_downtown_loop(E, out) {
    const ctx = E.ctx, L = loopBase(E), src = L.add(E.noiseSrc());
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900; const g = ctx.createGain(); g.gain.value = 0.35; src.connect(lp); lp.connect(g); g.connect(out);
    const w = ctx.createBiquadFilter(); w.type = "bandpass"; w.frequency.value = 1100; w.Q.value = 2; const wg = ctx.createGain(); wg.gain.value = 0.08; src.connect(w); w.connect(wg); wg.connect(out);
    const wl = L.add(ctx.createOscillator()); wl.frequency.value = 0.08; const wd = ctx.createGain(); wd.gain.value = 500; wl.connect(wd); wd.connect(w.frequency);
    const hum = L.add(ctx.createOscillator()); hum.type = "sawtooth"; hum.frequency.value = 120; const hl = ctx.createBiquadFilter(); hl.type = "lowpass"; hl.frequency.value = 500; const hg = ctx.createGain(); hg.gain.value = 0.025; hum.connect(hl); hl.connect(hg); hg.connect(out);
    const h60 = L.add(ctx.createOscillator()); h60.frequency.value = 60; const h6g = ctx.createGain(); h6g.gain.value = 0.04; h60.connect(h6g); h6g.connect(out);
    const rain = ctx.createBiquadFilter(); rain.type = "highpass"; rain.frequency.value = 1800; const rg = ctx.createGain(); rg.gain.value = 0.1; src.connect(rain); rain.connect(rg); rg.connect(out);
    L.timers.push(setInterval(() => { if (Math.random() < 0.7) osc(E, out, ctx.currentTime + Math.random() * 0.1, { f0: 1500 + Math.random() * 3000, d: 0.01, peak: 0.02 }); }, 70));
    [src, wl, hum, h60].forEach((n) => n.start());
    L.timers.push(setInterval(() => { if (Math.random() < 0.3) { const t = ctx.currentTime; osc(E, out, t, { type: "sawtooth", f0: 150, f1: 95, sweep: 3, a: 1.4, d: 0.2, sus: 0.8, hold: 0.2, r: 1.4, peak: 0.03 }); } }, 3000));
    return { setRate() {}, stop: (t) => L.stop(t) };
  },
  ambient_industrial_loop(E, out) {
    const ctx = E.ctx, L = loopBase(E), src = L.add(E.noiseSrc());
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 300; const g = ctx.createGain(); g.gain.value = 0.5; src.connect(lp); lp.connect(g); g.connect(out);
    const th = L.add(ctx.createOscillator()); th.frequency.value = 2; const tg = ctx.createGain(); tg.gain.value = 0.2; th.connect(tg); tg.connect(g.gain);
    const h50 = L.add(ctx.createOscillator()); h50.frequency.value = 50; const hg = ctx.createGain(); hg.gain.value = 0.06; h50.connect(hg); hg.connect(out);
    const h100 = L.add(ctx.createOscillator()); h100.type = "sawtooth"; h100.frequency.value = 100; const hl = ctx.createBiquadFilter(); hl.type = "lowpass"; hl.frequency.value = 400; const h1g = ctx.createGain(); h1g.gain.value = 0.025; h100.connect(hl); hl.connect(h1g); h1g.connect(out);
    [src, th, h50, h100].forEach((n) => n.start());
    L.timers.push(setInterval(() => { if (Math.random() < 0.4) metal(E, out, ctx.currentTime, 150 + Math.random() * 150, 0.05, 1.2); }, 3500));
    return { setRate() {}, stop: (t) => L.stop(t) };
  },
  ambient_rooftops_loop(E, out) {
    const ctx = E.ctx, L = loopBase(E), src = L.add(E.noiseSrc());
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 700; const g = ctx.createGain(); g.gain.value = 0.5; src.connect(lp); lp.connect(g); g.connect(out);
    const gust = L.add(ctx.createOscillator()); gust.frequency.value = 1 / 12; const gg = ctx.createGain(); gg.gain.value = 0.25; gust.connect(gg); gg.connect(g.gain);
    const sweep = L.add(ctx.createOscillator()); sweep.frequency.value = 1 / 7; const sw = ctx.createGain(); sw.gain.value = 300; sweep.connect(sw); sw.connect(lp.frequency);
    const wh = L.add(ctx.createOscillator()); wh.frequency.value = 1180; const whg = ctx.createGain(); whg.gain.value = 0.006; wh.connect(whg); whg.connect(out);
    const bl = L.add(ctx.createOscillator()); bl.type = "sawtooth"; bl.frequency.value = 55; const bl2 = L.add(ctx.createOscillator()); bl2.type = "sawtooth"; bl2.frequency.value = 55.4;
    const bf = ctx.createBiquadFilter(); bf.type = "lowpass"; bf.frequency.value = 300; const bg = ctx.createGain(); bg.gain.value = 0.04; bl.connect(bf); bl2.connect(bf); bf.connect(bg); bg.connect(out);
    [src, gust, sweep, wh, bl, bl2].forEach((n) => n.start());
    return { setRate() {}, stop: (t) => L.stop(t) };
  },
  ambient_nightmarket_loop(E, out) {
    const ctx = E.ctx, L = loopBase(E), src = L.add(E.noiseSrc());
    [450, 800, 1250].forEach((f, i) => {
      const b = ctx.createBiquadFilter(); b.type = "bandpass"; b.frequency.value = f; b.Q.value = 3; const g = ctx.createGain(); g.gain.value = 0.12;
      const am = L.add(ctx.createOscillator()); am.frequency.value = 2.3 + i * 1.1; const ag = ctx.createGain(); ag.gain.value = 0.08; am.connect(ag); ag.connect(g.gain); am.start();
      src.connect(b); b.connect(g); g.connect(out);
    });
    const hs = ctx.createBiquadFilter(); hs.type = "highpass"; hs.frequency.value = 4000; const hg = ctx.createGain(); hg.gain.value = 0.02; src.connect(hs); hs.connect(hg); hg.connect(out);
    const hum = L.add(ctx.createOscillator()); hum.frequency.value = 60; const hug = ctx.createGain(); hug.gain.value = 0.03; hum.connect(hug); hug.connect(out);
    src.start(); hum.start();
    return { setRate() {}, stop: (t) => L.stop(t) };
  },
  ambient_harbor_loop(E, out) {
    const ctx = E.ctx, L = loopBase(E), src = L.add(E.noiseSrc());
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 450; bp.Q.value = 0.5; const g = ctx.createGain(); g.gain.value = 0.3; src.connect(bp); bp.connect(g); g.connect(out);
    const wave = L.add(ctx.createOscillator()); wave.frequency.value = 1 / 3; const wvg = ctx.createGain(); wvg.gain.value = 0.15; wave.connect(wvg); wvg.connect(g.gain);
    const wind = ctx.createBiquadFilter(); wind.type = "lowpass"; wind.frequency.value = 500; const wig = ctx.createGain(); wig.gain.value = 0.35; src.connect(wind); wind.connect(wig); wig.connect(out);
    const dr = L.add(ctx.createOscillator()); dr.type = "sawtooth"; dr.frequency.value = 36.7; const dr2 = L.add(ctx.createOscillator()); dr2.type = "sawtooth"; dr2.frequency.value = 36.9;
    const dl = ctx.createBiquadFilter(); dl.type = "lowpass"; dl.frequency.value = 220; const dg = ctx.createGain(); dg.gain.value = 0.08; dr.connect(dl); dr2.connect(dl); dl.connect(dg); dg.connect(out);
    [src, wave, dr, dr2].forEach((n) => n.start());
    const horn = () => { const t = ctx.currentTime; [mtof(34), mtof(34) * 1.003].forEach((f) => { const f1 = ctx.createBiquadFilter(); f1.type = "lowpass"; f1.frequency.value = 350; f1.connect(out); osc(E, f1, t, { type: "sawtooth", f0: f, a: 0.7, d: 0.3, sus: 0.8, hold: 1.4, r: 1.6, peak: 0.12 }); }); };
    L.timers.push(setInterval(horn, 12000)); setTimeout(horn, 2000);
    return { setRate() {}, stop: (t) => L.stop(t) };
  },
};
function rollLoop(E, out, blades) {
  const ctx = E.ctx, L = loopBase(E), src = L.add(E.noiseSrc());
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = blades ? 600 : 260; lp.Q.value = 0.9;
  const g = ctx.createGain(); g.gain.value = blades ? 0.6 : 0.9; src.connect(lp); lp.connect(g); g.connect(out);
  const tx = ctx.createBiquadFilter(); tx.type = "bandpass"; tx.frequency.value = 1200; tx.Q.value = 0.7; const txg = ctx.createGain(); txg.gain.value = 0.06; src.connect(tx); tx.connect(txg); txg.connect(out);
  const whir = L.add(ctx.createOscillator()); whir.frequency.value = blades ? 1850 : 920; const wg = ctx.createGain(); wg.gain.value = 0.012; whir.connect(wg); wg.connect(out);
  src.start(); whir.start();
  let rate = 1, next = 0;
  L.timers.push(setInterval(() => {
    const t = ctx.currentTime; if (t < next) return;
    const period = (blades ? 0.25 : 1.0) / Math.max(0.3, rate);
    next = t + period;
    nz(E, out, t, { type: blades ? "bandpass" : "lowpass", f0: blades ? 2000 : 1800, d: 0.02, peak: blades ? 0.06 : 0.25 });
    if (!blades) { osc(E, out, t, { f0: 180, d: 0.05, peak: 0.15 }); nz(E, out, t + 0.11 / Math.max(0.3, rate), { type: "lowpass", f0: 1800, d: 0.02, peak: 0.2 }); }
  }, 40));
  return { setRate(r) { rate = r; const t = ctx.currentTime; lp.frequency.setTargetAtTime((blades ? 600 : 260) * (0.7 + 0.5 * r), t, 0.05); whir.frequency.setTargetAtTime((blades ? 1850 : 920) * r, t, 0.05); }, stop: (t) => L.stop(t) };
}

/* ========================================================= music sequencer */
class Sequencer {
  constructor(E, theme, out) {
    this.E = E; this.th = theme; this.out = out; this.step = 0; this.timer = null;
    this.spb = 60 / theme.bpm; this.stepDur = this.spb / 4;
    const ctx = E.ctx;
    this.drumBus = ctx.createGain(); this.drumBus.gain.value = 0.9; this.drumBus.connect(out);
    this.synBus = ctx.createGain(); this.synBus.gain.value = 0.8; this.synBus.connect(out);
    this.send = ctx.createGain(); this.send.gain.value = 0.45; this.synBus.connect(this.send);
    if (E.reverb) this.send.connect(E.reverb);
    this.delay = ctx.createDelay(2); this.delay.delayTime.value = this.spb * 0.75;
    this.fb = ctx.createGain(); this.fb.gain.value = 0.38; this.dw = ctx.createGain(); this.dw.gain.value = 0.3;
    this.delay.connect(this.fb); this.fb.connect(this.delay); this.delay.connect(this.dw); this.dw.connect(out);
    this.arpBus = ctx.createGain(); this.arpBus.gain.value = 1; this.arpBus.connect(this.synBus); this.arpBus.connect(this.delay);
    this.leadMap = {}; for (const l of theme.lead || []) this.leadMap[l[0]] = l;
  }
  start() {
    this.nextTime = this.E.ctx.currentTime + 0.06;
    this.timer = setInterval(() => this.tick(), 25);
    this.tick();
  }
  stop() { clearInterval(this.timer); this.timer = null; }
  tick() {
    const ctx = this.E.ctx;
    while (this.nextTime < ctx.currentTime + 0.12) { this.schedule(this.step, this.nextTime); this.nextTime += this.stepDur; this.step = (this.step + 1) % (this.th.bars * 16); }
  }
  schedule(gi, t) {
    const E = this.E, th = this.th, bar = Math.floor(gi / 16), i = gi % 16;
    const chord = th.chords[Math.floor(bar / 2) % th.chords.length];
    const root = th.roots[Math.floor(bar / 2) % th.roots.length];
    const sw = th.swing && i % 2 === 1 ? th.swing * this.stepDur : 0;
    const tt = t + sw, d = this.drumBus;
    const pat = th.drums[bar % th.drums.length];
    const on = (k) => pat[k] && pat[k][i] === "x";
    // drums
    if (on("k")) { kickV(E, d, tt, th.bpm < 110 ? 110 : th.bpm > 135 ? 170 : 150, 45, 0.9); this.pump(tt); }
    if (on("s")) { nz(E, d, tt, { f0: 2500, q: 0.6, d: 0.14, peak: 0.45 }); osc(E, d, tt, { f0: 190, d: 0.06, peak: 0.25 }); }
    if (on("c")) { [0, 0.011, 0.022].forEach((o) => nz(E, d, tt + o, { f0: 1800, q: 0.8, d: 0.01, peak: 0.25 })); nz(E, d, tt + 0.034, { f0: 1800, q: 0.8, d: 0.14, peak: 0.25 }); }
    if (on("g")) nz(E, d, tt, { f0: 2500, q: 0.6, d: 0.06, peak: 0.12 });
    if (on("h")) nz(E, d, tt, { type: "highpass", f0: 7500, d: 0.03, peak: i % 4 === 0 ? 0.14 : 0.09 });
    if (on("o")) nz(E, d, tt, { type: "highpass", f0: 7000, d: 0.2, peak: 0.1 });
    if (on("m")) metal(E, d, tt, 330, 0.08, 0.5);
    // bass
    const bc = th.bass[i];
    if (bc === "x" || bc === "o") {
      const f = mtof(root + (bc === "o" ? 12 : 0)), len = this.stepDur * (th.bassLen || 0.9);
      const flt = E.ctx.createBiquadFilter(); flt.type = "lowpass"; flt.Q.value = 4;
      flt.frequency.setValueAtTime(th.bassCut * 4, tt); flt.frequency.setTargetAtTime(th.bassCut, tt, 0.03); flt.connect(this.synBus);
      osc(E, flt, tt, { type: th.bassType, f0: f, a: 0.004, d: 0.08, sus: 0.7, hold: len, r: 0.03, peak: 0.22 });
      osc(E, this.synBus, tt, { f0: f > 70 ? f / 2 : f, a: 0.004, d: 0.08, sus: 0.8, hold: len, r: 0.03, peak: 0.22 });
    }
    // pad every 2 bars
    if (i === 0 && bar % 2 === 0) {
      const len = this.spb * 8;
      const flt = E.ctx.createBiquadFilter(); flt.type = "lowpass"; flt.frequency.value = th.padCut; flt.connect(this.synBus);
      chord.forEach((m) => [-12, 0, 11].forEach((dt) => osc(E, flt, t, { type: "sawtooth", f0: mtof(m), detune: dt, a: 0.35, d: 0.3, sus: 0.85, hold: len - 0.3, r: 0.6, peak: 0.035 })));
      this.padFlt = flt;
    }
    // arp
    const rate = th.arpRate || 1;
    if (i % rate === 0 && (!th.arpMask || th.arpMask[i] === "x")) {
      let tones = []; (th.arpOct || [1]).forEach((o) => chord.forEach((m) => tones.push(m + 12 * o)));
      if (th.arpUpDown) tones = tones.concat(tones.slice(1, -1).reverse());
      const j = bar * (16 / rate) + i / rate, m = tones[j % tones.length];
      const flt = E.ctx.createBiquadFilter(); flt.type = "lowpass"; flt.frequency.value = th.arpCut; flt.connect(this.arpBus);
      osc(E, flt, tt, { type: th.arpType, f0: mtof(m), d: this.stepDur * rate * 1.6, peak: th.arpType === "sine" ? 0.12 : 0.07 });
    }
    // lead
    const ld = this.leadMap[gi];
    if (ld) {
      const len = ld[1] * this.stepDur, f = mtof(ld[2]);
      const flt = E.ctx.createBiquadFilter(); flt.type = "lowpass"; flt.frequency.value = 4200; flt.connect(this.arpBus);
      const a = osc(E, flt, tt, { type: "sawtooth", f0: f, a: 0.01, d: 0.1, sus: 0.7, hold: len, r: 0.08, peak: 0.06 });
      osc(E, flt, tt, { type: "sawtooth", f0: f, detune: 12, a: 0.01, d: 0.1, sus: 0.7, hold: len, r: 0.08, peak: 0.04 });
      if (len > 0.3) { const v = E.ctx.createOscillator(), vg = E.ctx.createGain(); v.frequency.value = 5.5; vg.gain.value = f * 0.006; v.connect(vg); vg.connect(a.o.frequency); v.start(tt + 0.2); v.stop(tt + len + 0.1); }
    }
    if (th.steam && (gi === 30 || gi === 94)) nz(E, this.synBus, tt, { f0: 6000, q: 0.35, a: 0.02, d: 0.2, sus: 0.6, hold: 0.4, r: 0.4, peak: 0.12 });
    if (th.steam && (gi === 0 || gi === 64)) metal(E, d, tt, 140, 0.12, 1.6);
    if (th.foghorn && gi === 64) { const flt = E.ctx.createBiquadFilter(); flt.type = "lowpass"; flt.frequency.value = 400; flt.connect(this.synBus); osc(E, flt, tt, { type: "sawtooth", f0: mtof(38), a: 0.6, d: 0.2, sus: 0.8, hold: 1.0, r: 0.9, peak: 0.12 }); }
  }
  pump(t) {
    const p = this.th.pump || 0; if (!p) return;
    const g = this.synBus.gain;
    g.setValueAtTime(0.8 * (1 - p), t); g.setTargetAtTime(0.8, t + 0.01, this.spb * 0.25);
  }
}

/* ============================================================ exports */
let _default = null;
const CyberSkateAudio = {
  Engine: CyberSkateAudioEngine,
  THEMES, DEFAULTS, FX_ALIASES, EVENT_MAP, ALERT, DISTRICTS, CUE_ALIASES, CHARACTER_STINGERS, GEAR_LOOPS,
  /** Create (and remember) the shared engine instance. */
  create(opts) { _default = new CyberSkateAudioEngine(opts); return _default; },
  get instance() { return _default || (_default = new CyberSkateAudioEngine()); },
  /* audio.ts drop-in API */
  unlockAudio() { return CyberSkateAudio.instance.unlock(); },
  tone(freq, dur, type, gain) { return CyberSkateAudio.instance.tone(freq, dur, type, gain); },
  playFx(kind) { return CyberSkateAudio.instance.playFx(kind); },
};
if (typeof window !== "undefined") window.CyberSkateAudio = CyberSkateAudio;

export const unlockAudio = CyberSkateAudio.unlockAudio;
export const tone = CyberSkateAudio.tone;
export const playFx = CyberSkateAudio.playFx;
export { CyberSkateAudioEngine };
export default CyberSkateAudio;
