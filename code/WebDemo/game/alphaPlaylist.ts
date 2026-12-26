/**
 * Alpha custom soundtrack (Audio Director, AD-6).
 *
 * The user's 4 songs are the ONLY background music in the WebDemo alpha for now:
 *   1 All I Need Is One Night -> 2 Untitled Track -> 3 Iceman -> 4 Spankin -> (loop back to 1) ...
 * They stream through one HTMLAudioElement (starts instantly, no 10-minute PCM decode) routed with
 * ctx.createMediaElementSource() into the engine's music bus, so music volume, master mute and the
 * alpha music ducking (pause / bail / police / spray / combo bank / trick complete) all apply.
 * If MediaElementSource is unavailable the element plays directly and mirrors the music bus level.
 *
 * Engine music (theme_* samples + procedural synth sequencer) is suppressed at the engine level:
 * setMusic() is neutralised, pending music is dropped, and any music voice that sneaks in is stopped.
 */
import manifest from "../../../assets/audio/audio-manifest.json";

export type PlaylistTrack = {
  order: number;
  id: string;
  title: string;
  m4a: string;
  ogg: string;
  durationSec: number;
  volume: number;
};

type AnyEngine = Record<string, any>;

const FALLBACK_TRACKS: PlaylistTrack[] = [
  { order: 1, id: "alpha_01_all_i_need_is_one_night", title: "All I Need Is One Night", m4a: "music/alpha_01_all_i_need_is_one_night.m4a", ogg: "music/alpha_01_all_i_need_is_one_night.ogg", durationSec: 209.853, volume: 1 },
  { order: 2, id: "alpha_02_untitled", title: "Untitled Track", m4a: "music/alpha_02_untitled.m4a", ogg: "music/alpha_02_untitled.ogg", durationSec: 111.593, volume: 1 },
  { order: 3, id: "alpha_03_iceman", title: "Iceman", m4a: "music/alpha_03_iceman.m4a", ogg: "music/alpha_03_iceman.ogg", durationSec: 209.201, volume: 1 },
  { order: 4, id: "alpha_04_spankin", title: "Spankin", m4a: "music/alpha_04_spankin.m4a", ogg: "music/alpha_04_spankin.ogg", durationSec: 78.401, volume: 1 },
];

const manTracks = (manifest as any)?.alphaPlaylist?.tracks;
export const ALPHA_PLAYLIST: readonly PlaylistTrack[] =
  Array.isArray(manTracks) && manTracks.length === 4 ? (manTracks as PlaylistTrack[]) : FALLBACK_TRACKS;

/** While true, only ALPHA_PLAYLIST plays as music. */
export const ALPHA_PLAYLIST_ONLY = true;

export function installAlphaPlaylist(engine: AnyEngine, baseUrl: string, getMusicTarget: () => number) {
  const base = baseUrl.endsWith("/") ? baseUrl : baseUrl + "/";
  const st = {
    index: 0,
    started: false,
    format: "m4a" as "m4a" | "ogg",
    routed: false,
    loops: 0,
    advances: 0,
    errors: [] as string[],
    suppressedEngineMusic: 0,
    blocked: false,
  };
  let el: HTMLAudioElement | null = null;
  let srcNode: MediaElementAudioSourceNode | null = null;
  let trackGain: GainNode | null = null;
  let triedOgg = false;
  let gestureRetryBound = false;

  /* ------------------------------------------------ engine music suppression */
  function killEngineVoice() {
    const v = engine.music?.voice;
    if (v) {
      try { v.fadeOut(0.05); } catch { /* noop */ }
      engine.music.voice = null;
      st.suppressedEngineMusic++;
    }
    if (engine._pendingMusic !== undefined) {
      engine._pendingMusic = undefined;
      st.suppressedEngineMusic++;
    }
  }
  if (ALPHA_PLAYLIST_ONLY && typeof engine.setMusic === "function") {
    engine.setMusic = (state: string | null) => {
      // Remember the requested state for debugging, but never start theme_* / synth music.
      if (engine.music) engine.music.state = state ? "alpha_playlist" : null;
      killEngineVoice();
    };
  }
  if (ALPHA_PLAYLIST_ONLY && engine.opts) engine.opts.autoChase = false;

  /* ------------------------------------------------ element + routing */
  function makeElement(): HTMLAudioElement | null {
    if (typeof Audio === "undefined") return null;
    const a = new Audio();
    a.preload = "auto";
    a.loop = false;
    (a as any).playsInline = true;
    a.addEventListener("ended", () => {
      st.advances++;
      const next = (st.index + 1) % ALPHA_PLAYLIST.length;
      if (next === 0) st.loops++;
      loadTrack(next, true);
    });
    a.addEventListener("error", () => onMediaError());
    a.addEventListener("playing", () => { st.blocked = false; });
    return a;
  }

  function routeIntoMusicBus() {
    const ctx: AudioContext | null = engine.ctx;
    if (!el || !ctx || srcNode) return;
    try {
      if (typeof ctx.createMediaElementSource !== "function" || !engine.buses?.music) throw new Error("no MediaElementSource");
      srcNode = ctx.createMediaElementSource(el);
      trackGain = ctx.createGain();
      trackGain.gain.value = ALPHA_PLAYLIST[st.index]?.volume ?? 1;
      srcNode.connect(trackGain);
      trackGain.connect(engine.buses.music);
      el.volume = 1;
      st.routed = true;
    } catch (e) {
      srcNode = null;
      st.routed = false;
      syncFallbackVolume();
    }
  }

  /** Direct-playback fallback: mirror music bus level x master x mute on the element itself. */
  function syncFallbackVolume() {
    if (!el || st.routed) return;
    const master = engine.muted ? 0 : (engine.busLevels?.master ?? 0.9);
    const tv = ALPHA_PLAYLIST[st.index]?.volume ?? 1;
    el.volume = Math.max(0, Math.min(1, getMusicTarget() * master * tv));
  }

  function urlFor(i: number, fmt: "m4a" | "ogg") {
    const t = ALPHA_PLAYLIST[i];
    return base + (fmt === "ogg" ? t.ogg : t.m4a);
  }

  function tryPlay() {
    if (!el) return;
    try {
      const p = el.play();
      if (p && typeof (p as Promise<void>).catch === "function") {
        (p as Promise<void>).then(() => { st.blocked = false; }).catch(() => {
          st.blocked = true;
          bindGestureRetry();
        });
      }
    } catch {
      st.blocked = true;
      bindGestureRetry();
    }
  }

  function bindGestureRetry() {
    if (gestureRetryBound || typeof window === "undefined") return;
    gestureRetryBound = true;
    const h = () => {
      if (!st.blocked) {
        ["pointerdown", "keydown", "touchstart"].forEach((e) => window.removeEventListener(e, h, true));
        gestureRetryBound = false;
        return;
      }
      tryPlay();
    };
    ["pointerdown", "keydown", "touchstart"].forEach((e) => window.addEventListener(e, h, true));
  }

  function loadTrack(i: number, autoplay: boolean) {
    const n = ALPHA_PLAYLIST.length;
    st.index = ((i % n) + n) % n;
    triedOgg = false;
    st.format = "m4a";
    if (!el) el = makeElement();
    if (!el) return; // no HTMLAudioElement (SSR / Node without mock)
    routeIntoMusicBus();
    if (trackGain) trackGain.gain.value = ALPHA_PLAYLIST[st.index].volume ?? 1;
    el.src = urlFor(st.index, "m4a");
    try { el.load?.(); } catch { /* noop */ }
    syncFallbackVolume();
    if (autoplay) tryPlay();
  }

  function onMediaError() {
    if (!el) return;
    if (!triedOgg) {
      triedOgg = true;
      st.format = "ogg";
      st.errors.push(ALPHA_PLAYLIST[st.index].id + ": m4a failed, falling back to ogg");
      el.src = urlFor(st.index, "ogg");
      try { el.load?.(); } catch { /* noop */ }
      tryPlay();
      return;
    }
    st.errors.push(ALPHA_PLAYLIST[st.index].id + ": ogg failed, skipping to next track");
    // Avoid a tight error loop: skip ahead after a short delay.
    const next = (st.index + 1) % ALPHA_PLAYLIST.length;
    setTimeout(() => loadTrack(next, true), 500);
  }

  /* ------------------------------------------------ public API */
  /** Called after audio unlock; starts track 1 once. */
  function start() {
    killEngineVoice();
    if (st.started) {
      if (el && el.paused && !st.blocked) tryPlay();
      return;
    }
    st.started = true;
    loadTrack(0, true);
  }
  function playTrack(i: number) {
    st.started = true;
    killEngineVoice();
    loadTrack(i, true);
  }
  function nextTrack() { playTrack(st.index + 1); return getPlaylistState(); }
  function prevTrack() { playTrack(st.index - 1); return getPlaylistState(); }
  /** Per-frame upkeep: stop any engine music voice and keep fallback volume in sync. */
  function tick() {
    if (!ALPHA_PLAYLIST_ONLY) return;
    killEngineVoice();
    syncFallbackVolume();
  }
  function getPlaylistState() {
    return {
      enabled: ALPHA_PLAYLIST_ONLY,
      started: st.started,
      index: st.index,
      track: ALPHA_PLAYLIST[st.index]?.id ?? null,
      title: ALPHA_PLAYLIST[st.index]?.title ?? null,
      order: ALPHA_PLAYLIST.map((t) => t.id),
      format: st.format,
      src: el?.src ?? null,
      playing: !!el && !el.paused,
      currentTime: el?.currentTime ?? 0,
      routedThroughMusicBus: st.routed,
      elementVolume: el?.volume ?? null,
      loopsCompleted: st.loops,
      advances: st.advances,
      autoplayBlocked: st.blocked,
      engineMusicVoiceActive: !!engine.music?.voice,
      suppressedEngineMusic: st.suppressedEngineMusic,
      errors: [...st.errors],
      element: el,
    };
  }
  return { start, tick, playTrack, nextTrack, prevTrack, getPlaylistState };
}
