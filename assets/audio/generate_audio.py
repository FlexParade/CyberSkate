#!/usr/bin/env python3
"""
CyberSkate audio asset generator (Audio Director, Pod 2: Assets).

Deterministic, dependency-light (numpy only) synthesizer that renders every
CyberSkate SFX, music theme and ambient bed to 16-bit PCM WAV (44.1 kHz),
peak-normalised to -1 dBFS.  Loops are rendered *circularly* (circular FFT
filtering, wrapped note tails, integer-cycle oscillators, circular reverb) so
they are sample-accurate seamless loops.  If ffmpeg+libvorbis is present an
.ogg (q5) is written beside every .wav for the web build.

Usage:  python3 generate_audio.py [--no-ogg] [--only id1,id2]
Re-running produces bit-identical WAVs (fixed seeds per asset id).
"""
import json, os, subprocess, sys, wave, zlib, shutil
import numpy as np

SR = 44100
PEAK_DBFS = -1.0
PEAK = 10 ** (PEAK_DBFS / 20.0)
ROOT = os.path.dirname(os.path.abspath(__file__))

# ----------------------------------------------------------------- utilities
def rng_for(name):
    return np.random.default_rng(zlib.crc32(name.encode()))

def n_of(sec):
    return int(round(sec * SR))

def tvec(n):
    return np.arange(n) / SR

def mtof(m):
    return 440.0 * 2 ** ((m - 69) / 12.0)

NOTE = {'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6,
        'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11}

def nm(s):
    """'A3' -> midi"""
    name, octv = (s[:-1], int(s[-1]))
    return 12 * (octv + 1) + NOTE[name]

def _nextpow2(n):
    return 1 << (int(n - 1).bit_length())

def spectral(x, mask_fn, circular=False):
    """Zero-phase FFT filter.  circular=True keeps loop wrap continuity."""
    x = np.asarray(x, dtype=np.float64)
    n = len(x)
    if circular:
        X = np.fft.rfft(x)
        f = np.fft.rfftfreq(n, 1 / SR)
        return np.fft.irfft(X * mask_fn(f), n)
    pad = _nextpow2(n + n_of(0.25))
    X = np.fft.rfft(x, pad)
    f = np.fft.rfftfreq(pad, 1 / SR)
    return np.fft.irfft(X * mask_fn(f), pad)[:n]

def lp_mask(fc, order=2):
    return lambda f: 1.0 / np.sqrt(1.0 + (f / fc) ** (2 * order))

def hp_mask(fc, order=2):
    return lambda f: 1.0 / np.sqrt(1.0 + (fc / np.maximum(f, 1e-3)) ** (2 * order))

def bp_mask(lo, hi, order=2):
    a, b = hp_mask(lo, order), lp_mask(hi, order)
    return lambda f: a(f) * b(f)

def peaks_mask(freqs, width, gains=None):
    gains = gains if gains is not None else [1.0] * len(freqs)
    def m(f):
        out = np.zeros_like(f)
        for fr, g in zip(freqs, gains):
            out += g * np.exp(-0.5 * ((f - fr) / (width * fr)) ** 2)
        return out
    return m

def lp(x, fc, order=2, circ=False): return spectral(x, lp_mask(fc, order), circ)
def hp(x, fc, order=2, circ=False): return spectral(x, hp_mask(fc, order), circ)
def bp(x, lo, hi, order=2, circ=False): return spectral(x, bp_mask(lo, hi, order), circ)

def svf(x, fc, q=0.7, mode='lp'):
    """Time-varying Chamberlin state-variable filter (for sweeps on short SFX)."""
    fc = np.broadcast_to(np.asarray(fc, dtype=np.float64), x.shape)
    f = 2.0 * np.sin(np.pi * np.clip(fc, 20, SR / 6.5) / SR)
    damp = 1.0 / q
    low = band = 0.0
    out = np.empty_like(x)
    for i in range(len(x)):
        low += f[i] * band
        high = x[i] - low - damp * band
        band += f[i] * high
        out[i] = low if mode == 'lp' else (band if mode == 'bp' else high)
    return out

def phase_of(freq, n):
    freq = np.broadcast_to(np.asarray(freq, dtype=np.float64), (n,))
    p = np.cumsum(freq) / SR
    return p - p[0], freq / SR   # start exactly at phase 0 (loop-safe BLEP)

def loop_freq(freq, n):
    """Scale a (time-varying) frequency so the oscillator completes an integer
    number of cycles in n samples -> click-free loop."""
    freq = np.broadcast_to(np.asarray(freq, dtype=np.float64), (n,)).copy()
    cyc = freq.sum() / SR
    target = max(1, round(cyc))
    return freq * (target / cyc)

def sine(freq, n, ph0=0.0):
    p, _ = phase_of(freq, n)
    return np.sin(2 * np.pi * (p + ph0))

def _blep(p, dt):
    out = np.zeros_like(p)
    m = p < dt
    t = p[m] / dt[m]
    out[m] = t + t - t * t - 1
    m = p > 1 - dt
    t = (p[m] - 1) / dt[m]
    out[m] = t * t + t + t + 1
    return out

def saw(freq, n, ph0=0.0):
    p, dt = phase_of(freq, n)
    dt = np.broadcast_to(dt, (n,))
    p = (p + ph0) % 1.0
    return 2 * p - 1 - _blep(p, dt)

def square(freq, n, ph0=0.0, pw=0.5):
    p, dt = phase_of(freq, n)
    dt = np.broadcast_to(dt, (n,))
    p1 = (p + ph0) % 1.0
    p2 = (p + ph0 + pw) % 1.0
    return ((2 * p1 - 1 - _blep(p1, dt)) - (2 * p2 - 1 - _blep(p2, dt))) * 0.5

def tri(freq, n, ph0=0.0):
    p, _ = phase_of(freq, n)
    p = (p + ph0) % 1.0
    return 4 * np.abs(p - 0.5) - 1

def noise(rng, n):
    return rng.standard_normal(n)

def env_exp(n, tau, attack=0.002):
    t = tvec(n)
    a = np.clip(t / max(attack, 1e-5), 0, 1)
    return a * np.exp(-t / tau)

def env_adsr(n, a, d, s, r, hold=None):
    t = tvec(n)
    dur = n / SR
    hold = dur - r if hold is None else hold
    e = np.where(t < a, t / max(a, 1e-6),
         np.where(t < a + d, 1 - (1 - s) * (t - a) / max(d, 1e-6), s))
    rel = np.clip((t - hold) / max(r, 1e-6), 0, 1)
    return e * (1 - rel) ** 2

def fade(x, fin=0.002, fout=0.01):
    x = x.copy()
    a, b = n_of(fin), n_of(fout)
    ra, rb = np.linspace(0, 1, a), np.linspace(1, 0, b) ** 2
    if x.ndim == 2: ra, rb = ra[:, None], rb[:, None]
    if a: x[:a] *= ra
    if b: x[-b:] *= rb
    return x

def place(buf, sig, start, gain=1.0, wrap=False):
    """Add sig into buf at sample start (buf: (n,) or (n,2); sig same channels)."""
    n = buf.shape[0]
    start = int(start)
    L = len(sig)
    if wrap:
        idx = (np.arange(L) + start) % n
        np.add.at(buf, idx, sig * gain)
    else:
        if start >= n: return
        e = min(n, start + L)
        buf[start:e] += sig[:e - start] * gain

def pan(sig, p):
    """p in [-1,1] constant-power."""
    a = (p + 1) * np.pi / 4
    return np.stack([sig * np.cos(a), sig * np.sin(a)], axis=1)

def reverb_ir(rng, sec, decay, bright=6000, stereo=True):
    n = n_of(sec)
    t = tvec(n)
    chans = []
    for _ in range(2 if stereo else 1):
        ir = noise(rng, n) * np.exp(-t * 6.9 / decay)
        ir = lp(ir, bright, 1)
        ir[:n_of(0.008)] *= np.linspace(0, 1, n_of(0.008))
        chans.append(ir / np.sqrt(np.sum(ir ** 2)))
    return np.stack(chans, axis=1) if stereo else chans[0]

def convolve(x, ir, circular=False):
    """x mono or stereo, ir same channel count (or mono). Returns same length."""
    n = len(x)
    x2 = x if x.ndim == 2 else x[:, None]
    ir2 = ir if ir.ndim == 2 else ir[:, None]
    if x2.shape[1] == 1 and ir2.shape[1] == 2:
        x2 = np.repeat(x2, 2, axis=1)
    m = len(ir2)
    size = _nextpow2(n + m)
    out = np.empty((n, x2.shape[1]))
    for c in range(x2.shape[1]):
        y = np.fft.irfft(np.fft.rfft(x2[:, c], size) * np.fft.rfft(ir2[:, min(c, ir2.shape[1] - 1)], size), size)
        if circular:
            full = y[:n + m - 1].copy()
            body = full[:n]
            tail = full[n:]
            while len(tail):
                k = min(n, len(tail))
                body[:k] += tail[:k]
                tail = tail[k:]
            out[:, c] = body
        else:
            out[:, c] = y[:n]
    return out if x.ndim == 2 or ir2.shape[1] == 2 else out[:, 0]

def delay_circ(x, sec, fb=0.4, taps=4, pingpong=True):
    n = len(x)
    d = n_of(sec)
    out = np.zeros_like(x)
    g = 1.0
    for k in range(1, taps + 1):
        g *= fb
        y = np.roll(x, d * k, axis=0) * g
        if pingpong and x.ndim == 2 and k % 2 == 1:
            y = y[:, ::-1]
        out += y
    return out

def softclip(x, drive=1.0):
    return np.tanh(x * drive) / np.tanh(drive)

def bitcrush(x, bits=6, hold=4):
    q = 2 ** (bits - 1)
    y = np.round(x * q) / q
    idx = (np.arange(len(y)) // hold) * hold
    return y[np.minimum(idx, len(y) - 1)]

def crossfade_loop(x, xf_sec):
    """Render x with extra tail of xf_sec, return seamless loop of len(x)-xf."""
    f = n_of(xf_sec)
    L = len(x) - f
    y = x[:L].copy()
    r = np.linspace(0, 1, f)
    r = np.sin(r * np.pi / 2) ** 2
    if x.ndim == 2: r = r[:, None]
    y[:f] = x[:f] * r + x[L:L + f] * (1 - r)
    return y

def normalize(x, peak=PEAK):
    m = np.max(np.abs(x))
    return x * (peak / m) if m > 0 else x

def write_wav(path, x):
    x = normalize(np.asarray(x, dtype=np.float64))
    x = np.clip(x, -1, 1)
    pcm = np.round(x * 32767).astype('<i2')
    ch = 1 if pcm.ndim == 1 else pcm.shape[1]
    with wave.open(path, 'wb') as w:
        w.setnchannels(ch); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    return pcm.shape[0], ch

# ------------------------------------------------------- reusable elements
def kick(rng, dur=0.45, f0=150, f1=45, punch=0.9):
    n = n_of(dur); t = tvec(n)
    f = f1 + (f0 - f1) * np.exp(-t / 0.035)
    body = sine(f, n) * env_exp(n, 0.16, 0.001)
    click = hp(noise(rng, n), 2500) * env_exp(n, 0.004, 0.0003) * 0.4
    return softclip((body + click) * punch, 1.5)

def snare(rng, dur=0.35, tone=190, bright=7000, mix=0.6):
    n = n_of(dur)
    t1 = (sine(tone, n) + 0.5 * sine(tone * 1.6, n)) * env_exp(n, 0.05)
    nz = bp(noise(rng, n), 900, bright) * env_exp(n, 0.11)
    return t1 * (1 - mix) + nz * mix * 0.8

def clap(rng, dur=0.4):
    n = n_of(dur)
    e = np.zeros(n)
    for k, d in enumerate([0, 0.011, 0.022, 0.034]):
        s = n_of(d)
        e[s:] += env_exp(n - s, 0.008 if k < 3 else 0.12) * (1 if k < 3 else 0.9)
    return bp(noise(rng, n), 900, 5000) * e

def hat(rng, dur=0.08, open_=False):
    n = n_of(0.35 if open_ else dur)
    metal = sum(square(f, n) for f in [3240, 4170, 5210, 6370, 7390, 8130])
    s = hp(metal * 0.3 + noise(rng, n), 7000, 3)
    return s * env_exp(n, 0.14 if open_ else 0.022, 0.0005)

def clang(rng, dur=0.9, base=420):
    n = n_of(dur)
    modes = [1, 2.76, 5.4, 8.93, 13.34]
    s = sum(sine(base * m * (1 + 0.003 * rng.standard_normal()), n) * env_exp(n, 0.35 / (1 + i * 0.6)) / (1 + i)
            for i, m in enumerate(modes))
    s += hp(noise(rng, n), 3000) * env_exp(n, 0.01) * 0.6
    return s

def pluck_synth(f, dur, kind='saw', cutoff=3000, decay=0.18, rng=None):
    n = n_of(dur)
    osc = {'saw': saw, 'square': square, 'tri': tri, 'sine': sine}[kind]
    s = osc(f, n) + 0.5 * osc(f * 1.005, n, 0.3)
    s = lp(s, cutoff, 2)
    return s * env_exp(n, decay, 0.003)

def pad_chord(freqs, dur, cutoff=1800, rng=None, attack=0.4, release=0.6):
    n = n_of(dur)
    s = np.zeros((n, 2))
    for i, f in enumerate(freqs):
        for det, p in [(-0.12, -0.7), (0.0, 0.0), (0.11, 0.7)]:
            ff = f * 2 ** (det / 12)
            s += pan(saw(ff, n, rng.random() if rng is not None else 0), p)
    s = np.stack([lp(s[:, 0], cutoff, 2), lp(s[:, 1], cutoff, 2)], 1)
    e = env_adsr(n, attack, 0.3, 0.85, release)
    return s * e[:, None] / (len(freqs) * 3)

def bass_note(f, dur, kind='saw', cutoff=600, sub=0.6):
    n = n_of(dur)
    osc = {'saw': saw, 'square': square}[kind]
    s = osc(f, n) * 0.7 + sine(f / 2 if f > 70 else f, n) * sub
    s = svf(s, cutoff * (1 + 3 * np.exp(-tvec(n) / 0.05)), 1.4) if n < n_of(0.6) else lp(s, cutoff)
    return softclip(s * env_adsr(n, 0.004, 0.08, 0.7, 0.03), 1.2)

def lead_note(f, dur, vib=0.0):
    n = n_of(dur); t = tvec(n)
    fm = f * (1 + vib * np.sin(2 * np.pi * 5.5 * t) * np.clip(t / 0.25, 0, 1))
    s = saw(fm, n) * 0.6 + square(fm * 2.0, n) * 0.15 + saw(fm * 1.007, n) * 0.4
    s = lp(s, 4200, 2)
    return s * env_adsr(n, 0.01, 0.1, 0.7, 0.08)

def whoosh(rng, dur, f_lo, f_hi, q=1.5, rise=True):
    n = n_of(dur)
    k = np.linspace(0, 1, n)
    cur = f_lo * (f_hi / f_lo) ** (k if rise else 1 - k)
    return svf(noise(rng, n), cur, q, 'bp')

def chime(freqs, dur, gap=0.06, decay=0.35, bell=True):
    n = n_of(dur)
    out = np.zeros(n)
    for i, f in enumerate(freqs):
        m = n - n_of(i * gap)
        s = sine(f, m) + 0.35 * sine(f * 2.0, m) + (0.2 * sine(f * 3.01, m) if bell else 0)
        s += 0.15 * square(f, m)
        place(out, s * env_exp(m, decay, 0.002), n_of(i * gap))
    return out

# ======================================================================= SFX
def sfx_jump(rng):
    n = n_of(0.45)
    tail = bp(noise(rng, n), 1500, 7000) * env_exp(n, 0.012, 0.0005)
    knock = (sine(880, n) + 0.6 * sine(1430, n)) * env_exp(n, 0.03)
    thud = sine(120 * (1 + np.exp(-tvec(n) / 0.02)), n) * env_exp(n, 0.06)
    kickc = sine(60 + 160 * np.exp(-tvec(n) / 0.03), n) * env_exp(n, 0.09) * 0.7
    blip_f = 380 * (3.2 ** np.clip(tvec(n) / 0.12, 0, 1))
    blip = square(blip_f, n) * env_adsr(n, 0.005, 0.05, 0.3, 0.06, hold=0.11) * 0.18
    blip = lp(blip, 5000)
    air = whoosh(rng, 0.45, 600, 3500, 1.2) * env_adsr(n, 0.04, 0.1, 0.4, 0.2) * 0.25
    return fade(tail * 1.2 + knock * 0.6 + thud * 0.8 + kickc + blip + air)

def sfx_land(rng):
    n = n_of(0.7); t = tvec(n)
    smack = lp(noise(rng, n), 2200, 1) * env_exp(n, 0.02, 0.0005)
    thump = sine(55 + 70 * np.exp(-t / 0.03), n) * env_exp(n, 0.12) * 1.2
    wood = (sine(340, n) * 0.8 + sine(810, n) * 0.4 + sine(1630, n) * 0.2) * env_exp(n, 0.045)
    truck = clang(rng, 0.7, 1150) * env_exp(n, 0.05) * 0.25
    roll = lp(noise(rng, n), 380, 2) * env_adsr(n, 0.03, 0.1, 0.6, 0.35) * 0.9
    return fade(smack * 0.9 + thump + wood * 0.7 + truck + roll)

def loop_grind(rng, sec=2.0):
    n = n_of(sec); t = tvec(n)
    nz = noise(rng, n)
    modes = [612, 1287, 2140, 3390, 4875, 6630]
    ring = spectral(nz, peaks_mask(modes, 0.012, [1, .8, .7, .5, .4, .3]), True) * 3.0
    scrape = bp(noise(rng, n), 1800, 9000, 2, True)
    am = 0.75 + 0.25 * np.sin(2 * np.pi * 7 * t / sec * sec) * np.sin(2 * np.pi * 3 * t)  # periodic (integer Hz)
    grit = np.zeros(n)
    for _ in range(140):
        s = int(rng.integers(0, n))
        g = hp(noise(rng, n_of(0.006)), 3000) * env_exp(n_of(0.006), 0.0015) * rng.uniform(0.3, 1)
        place(grit, g, s, wrap=True)
    sparks = np.zeros(n)
    for _ in range(26):
        s = int(rng.integers(0, n)); m = n_of(0.04)
        f = rng.uniform(4500, 9000)
        zap = (square(f * (1 - 0.5 * tvec(m) / 0.04), m) + noise(rng, m) * 0.5) * env_exp(m, 0.008)
        place(sparks, zap * rng.uniform(0.3, 0.8), s, wrap=True)
    hum = lp(saw(loop_freq(120, n), n), 900, 2, True) * 0.35 + sine(loop_freq(60, n), n) * 0.3
    x = ring * am + scrape * 0.5 * am + grit * 0.9 + sparks * 0.55 + hum
    return x

def loop_wallride(rng, sec=2.0):
    n = n_of(sec); t = tvec(n)
    fr = lp(bp(noise(rng, n), 120, 4500, 2, True), 2500, 1, True)
    am = 0.8 + 0.2 * np.sin(2 * np.pi * 4 * t) + 0.08 * np.sin(2 * np.pi * 11 * t)
    rumble = lp(noise(rng, n), 180, 3, True) * 2.0
    grit = np.zeros(n)
    for _ in range(90):
        s = int(rng.integers(0, n)); m = n_of(0.01)
        place(grit, bp(noise(rng, m), 1500, 6000) * env_exp(m, 0.003) * rng.uniform(0.2, 1), s, wrap=True)
    sub = sine(loop_freq(55, n), n) * 0.6 + sine(loop_freq(110.5, n), n) * 0.25
    vib = loop_freq(220 * (1 + 0.01 * np.sin(2 * np.pi * 2 * t)), n)
    pad = lp(saw(vib, n) + saw(loop_freq(221.3, n), n), 700, 2, True) * 0.18
    wind = bp(noise(rng, n), 600, 2500, 1, True) * (0.6 + 0.4 * np.sin(2 * np.pi * 1 * t)) * 0.4
    return fr * am + rumble + grit * 0.5 + sub + pad + wind

def sfx_bail(rng):
    n = n_of(1.5); t = tvec(n)
    out = np.zeros(n)
    for i, (d, g) in enumerate([(0.0, 1.0), (0.13, 0.7), (0.31, 0.55), (0.52, 0.35)]):
        m = n_of(0.5)
        hit = lp(noise(rng, m), 3000 - i * 400, 1) * env_exp(m, 0.03, 0.0005)
        hit += sine(70 + 60 * np.exp(-tvec(m) / 0.03), m) * env_exp(m, 0.12) * 1.3
        hit += clang(rng, 0.5, 700 + 260 * i) * env_exp(m, 0.06) * 0.35
        place(out, hit * g, n_of(d))
    slide = bp(noise(rng, n), 300, 4000) * env_adsr(n, 0.05, 0.2, 0.5, 0.4, hold=0.6) * 0.35
    f = 900 * (40 / 900) ** np.clip((t - 0.08) / 1.1, 0, 1)
    g = saw(f, n) + square(f * 0.5, n) * 0.5
    g = bitcrush(g, 5, 6)
    g = svf(g, 3500 * (0.03 ** np.clip(t / 1.2, 0, 1)) + 150, 3.0)
    stut = (np.floor(t * 28) % 3 != 1).astype(float) * 0.8 + 0.2
    glitch = g * stut * env_adsr(n, 0.08, 0.1, 0.8, 0.35, hold=1.1) * 0.5
    return fade(softclip(out + slide + glitch, 1.3))

def sfx_boost(rng):
    n = n_of(1.4); t = tvec(n)
    ign = lp(noise(rng, n), 1800, 1) * env_exp(n, 0.04, 0.001) * 1.2
    ign += sine(48 + 90 * np.exp(-t / 0.04), n) * env_exp(n, 0.18) * 1.3
    f = 140 * (8.0 ** np.clip(t / 1.0, 0, 1))
    whine = saw(f, n) * 0.5 + saw(f * 1.012, n) * 0.4 + square(f * 2, n) * 0.15
    whine = svf(whine, 300 + 7000 * np.clip(t / 0.9, 0, 1) ** 1.5, 2.5)
    whine *= env_adsr(n, 0.12, 0.2, 0.8, 0.35, hold=1.0) * 0.45
    ws = whoosh(rng, 1.4, 300, 6500, 1.0) * env_adsr(n, 0.1, 0.3, 0.8, 0.4, hold=0.95) * 0.9
    zap = chime([mtof(84), mtof(91)], 1.4, 0.05, 0.25) * 0.12
    return fade(softclip(ign + whine + ws + np.roll(zap, n_of(0.85)) * (t > 0.85), 1.2))

def sfx_graffiti_spray(rng):
    n = n_of(1.9); t = tvec(n)
    out = np.zeros(n)
    for i, d in enumerate([0.0, 0.11, 0.21, 0.30]):
        m = n_of(0.08)
        rat = bp(noise(rng, m), 1500, 6000) * env_exp(m, 0.008) + sine(2650 + 120 * i, m) * env_exp(m, 0.02) * 0.6
        place(out, rat * (0.9 - i * 0.1), n_of(d))
    hiss = bp(noise(rng, n), 2800, 13000, 2)
    flutter = 1 + 0.12 * np.sin(2 * np.pi * 9 * t) + 0.05 * noise(rng, n)
    hiss = lp(hiss * flutter, 12000) * env_adsr(n, 0.04, 0.1, 0.85, 0.12, hold=1.22) * (t > 0.42)
    out += hiss * 0.7
    ch = chime([mtof(88), mtof(95), mtof(100)], 1.9, 0.06, 0.3) * 0.35
    shim = hp(noise(rng, n), 9000) * env_exp(n, 0.15) * 0.2
    out += np.concatenate([np.zeros(n_of(1.38)), (ch + shim)[:n - n_of(1.38)]])
    return fade(out)

def loop_graffiti_spray(rng, sec=2.0):
    n = n_of(sec); t = tvec(n)
    hiss = bp(noise(rng, n), 2800, 13000, 2, True)
    fl = 1 + 0.1 * np.sin(2 * np.pi * 9 * t) + 0.04 * np.sin(2 * np.pi * 23 * t)
    return hiss * fl + lp(noise(rng, n), 600, 2, True) * 0.15

def sfx_graffiti_tag_complete(rng):
    n = n_of(1.4)
    ch = chime([mtof(76), mtof(83), mtof(88), mtof(95)], 1.4, 0.07, 0.4)
    sparkle = np.zeros(n)
    for _ in range(30):
        s = int(rng.integers(n_of(0.1), n_of(0.9))); m = n_of(0.05)
        place(sparkle, sine(rng.uniform(5000, 11000), m) * env_exp(m, 0.012) * 0.25, s)
    return fade(ch + sparkle)

def loop_police_siren(rng, sec=4.0):
    n = n_of(sec); t = tvec(n)
    # dual tone hi/lo every 0.5 s with glide, plus slow wail layer (period 2 s)
    step = (np.floor(t / 0.5) % 2)
    tgt = np.where(step == 0, 960.0, 720.0)
    k = np.exp(-1 / (0.025 * SR))
    gl = np.empty(n); y = tgt[-1]
    for i in range(n):
        y = tgt[i] + (y - tgt[i]) * k; gl[i] = y
    f1 = loop_freq(gl, n)
    tone = square(f1, n, pw=0.35) * 0.5 + saw(loop_freq(gl * 1.004, n), n) * 0.3
    tone = lp(tone, 4500, 2, True)
    wail_f = loop_freq(620 + 380 * (0.5 - 0.5 * np.cos(2 * np.pi * t / 2.0)), n)
    wail = (tri(wail_f, n) + 0.3 * sine(loop_freq(wail_f * 2, n), n)) * 0.35
    cyber = sine(loop_freq(gl * 0.5, n), n) * 0.2 * (0.5 + 0.5 * np.sin(2 * np.pi * 16 * t))
    mono = tone + wail + cyber
    st = np.stack([mono * (0.85 + 0.15 * np.sin(2 * np.pi * t / 2)), mono * (0.85 - 0.15 * np.sin(2 * np.pi * t / 2))], 1)
    return st + convolve(st, reverb_ir(rng, 1.2, 1.0, 5000), True) * 0.25

def sfx_police_alert(rng):
    n = n_of(1.7); t = tvec(n)
    sq = bp(noise(rng, n), 400, 3200) * env_exp(n, 0.05) * 0.5
    chirp = np.zeros(n)
    for i, d in enumerate([0.03, 0.12]):
        m = n_of(0.07)
        f = 1400 + 900 * (tvec(m) / 0.07) * (1 if i == 0 else -1)
        place(chirp, square(f, m) * env_adsr(m, 0.003, 0.02, 0.8, 0.02), n_of(d))
    chirp = bp(chirp, 350, 3500) * 0.5
    m = n - n_of(0.3)
    stab = np.zeros(m)
    for f in [mtof(50), mtof(51), mtof(57), mtof(62), mtof(63)]:
        stab += saw(f, m) + saw(f * 1.006, m)
    stab = svf(stab / 10, 300 + 5000 * np.exp(-tvec(m) / 0.25), 1.8) * env_adsr(m, 0.005, 0.2, 0.6, 0.5, hold=0.75)
    boom = sine(38 + 80 * np.exp(-tvec(m) / 0.05), m) * env_exp(m, 0.4) * 1.1
    out = sq + chirp
    place(out, softclip(stab * 1.4 + boom, 1.4), n_of(0.3))
    return fade(out)

def sfx_police_suspicious(rng):
    n = n_of(0.6)
    out = bp(noise(rng, n), 500, 3000) * env_exp(n, 0.03) * 0.4
    for d, f in [(0.04, 1180), (0.2, 1180)]:
        m = n_of(0.1)
        place(out, bp(square(f, m), 400, 3500) * env_adsr(m, 0.004, 0.02, 0.8, 0.03) * 0.6, n_of(d))
    return fade(out)

def sfx_police_escape(rng):
    n = n_of(2.2); t = tvec(n)
    f = 900 * (0.35 ** np.clip(t / 1.4, 0, 1)) * (1 + 0.08 * np.sin(2 * np.pi * 3 * t))
    siren = lp(square(f, n, pw=0.35), 3500) * env_adsr(n, 0.01, 0.2, 0.7, 0.6, hold=1.0) * 0.35
    out = siren
    pad = pad_chord([mtof(n_) for n_ in [57, 64, 69, 73]], 1.6, 2500, rng, 0.05, 0.8)[:, 0]
    place(out, pad * 1.4, n_of(0.6))
    place(out, chime([mtof(81), mtof(85), mtof(88)], 1.4, 0.08, 0.4) * 0.3, n_of(0.65))
    return fade(out)

def sfx_police_caught(rng):
    n = n_of(1.6); t = tvec(n)
    out = np.zeros(n)
    m = n
    stab = sum(saw(f, m) for f in [mtof(40), mtof(46), mtof(52), mtof(53)]) / 4
    stab = svf(stab, 200 + 3000 * np.exp(-t / 0.3), 2.0) * env_exp(m, 0.5, 0.003)
    boom = sine(35 + 60 * np.exp(-t / 0.06), n) * env_exp(n, 0.5)
    lock = np.zeros(n)
    for d in [0.25, 0.33]:
        place(lock, clang(rng, 0.4, 1600) * env_exp(n_of(0.4), 0.04), n_of(d))
    return fade(softclip(stab * 1.2 + boom + lock * 0.4, 1.3))

def sfx_trick_flip(rng):
    n = n_of(0.4)
    w = whoosh(rng, 0.4, 900, 4500, 1.5) * env_adsr(n, 0.05, 0.1, 0.6, 0.2) * 0.9
    p = sine(1200 * (1 + 0.5 * tvec(n) / 0.4), n) * env_exp(n, 0.05) * 0.2
    return fade(w + p)

def sfx_trick_complete(rng):
    return fade(chime([mtof(81), mtof(88)], 0.6, 0.07, 0.18) + hp(noise(rng, n_of(0.6)), 8000) * env_exp(n_of(0.6), 0.04) * 0.1)

def sfx_combo_up(rng):
    n = n_of(0.28)
    f = 700 * (2 ** (tvec(n) / 0.12))
    s = square(f, n, pw=0.25) * 0.5 + sine(f * 2, n) * 0.4
    return fade(lp(s, 7000) * env_adsr(n, 0.003, 0.05, 0.5, 0.12))

def sfx_combo_bank(rng):
    n = n_of(1.1)
    arp = chime([mtof(x) for x in [69, 73, 76, 81, 85]], 1.1, 0.05, 0.3) * 0.6
    coin = np.zeros(n)
    for d in [0.0, 0.08]:
        m = n_of(0.3)
        place(coin, (square(mtof(95), m, pw=0.3) * 0.3 + sine(mtof(100), m) * 0.5) * env_exp(m, 0.08), n_of(d + 0.25))
    sub = sine(55, n) * env_exp(n, 0.25) * 0.5
    return fade(arp + coin + sub)

def sfx_combo_break(rng):
    n = n_of(0.7); t = tvec(n)
    f = 420 * (0.25 ** np.clip(t / 0.5, 0, 1))
    s = saw(f, n) + saw(f * 1.03, n) + square(f * 0.5, n) * 0.6
    s = bitcrush(lp(s, 2500), 4, 8) * env_adsr(n, 0.005, 0.1, 0.7, 0.25)
    return fade(s * 0.6)

def sfx_rail_spark(rng):
    n = n_of(0.35)
    out = np.zeros(n)
    for _ in range(14):
        s = int(rng.integers(0, n_of(0.2))); m = n_of(0.03)
        z = (hp(noise(rng, m), 4000) + square(rng.uniform(5000, 9000), m) * 0.4) * env_exp(m, 0.006)
        place(out, z * rng.uniform(0.3, 1), s)
    out += clang(rng, 0.35, 1900) * env_exp(n, 0.05) * 0.3
    return fade(out)

def sfx_rail_land(rng):
    n = n_of(0.6)
    c = clang(rng, 0.6, 610) * 0.8 + lp(noise(rng, n), 3000) * env_exp(n, 0.015) * 0.8
    c += sine(80 + 60 * np.exp(-tvec(n) / 0.03), n) * env_exp(n, 0.08)
    return fade(c)

def loop_roll(rng, sec=2.0, blades=False):
    n = n_of(sec); t = tvec(n)
    rum = lp(noise(rng, n), 260 if not blades else 600, 3, True) * (2.5 if not blades else 1.4)
    tex = bp(noise(rng, n), 500, 2500, 2, True) * (0.25 if not blades else 0.35)
    whir = (sine(loop_freq(1850 if blades else 920, n), n) * 0.04 + sine(loop_freq(2770 if blades else 1390, n), n) * 0.02)
    clacks = np.zeros(n)
    if not blades:
        for d in [0.0, 0.11, 1.0, 1.11]:    # sidewalk seams: front+back trucks
            m = n_of(0.12)
            place(clacks, (lp(noise(rng, m), 1800) * env_exp(m, 0.008) + sine(180, m) * env_exp(m, 0.03)) * 0.9, n_of(d), wrap=True)
    else:
        for d in np.arange(0, sec, 0.25):
            m = n_of(0.05)
            place(clacks, bp(noise(rng, m), 800, 4000) * env_exp(m, 0.006) * 0.25, n_of(d + 0.03 * rng.random()), wrap=True)
    am = 1 + 0.1 * np.sin(2 * np.pi * 3 * t)
    return (rum + tex) * am + whir + clacks

def sfx_push(rng):
    n = n_of(0.4)
    sc = bp(noise(rng, n), 300, 3500) * env_adsr(n, 0.03, 0.1, 0.5, 0.15) * 0.7
    st = lp(noise(rng, n), 700) * env_exp(n, 0.02) * 0.8 + sine(90, n) * env_exp(n, 0.05) * 0.5
    return fade(sc + st)

def sfx_gear_switch(rng):
    n = n_of(0.5); t = tvec(n)
    cl = clang(rng, 0.5, 1300) * env_exp(n, 0.04) * 0.6
    servo = square(400 + 1400 * np.clip((t - 0.05) / 0.18, 0, 1), n, pw=0.3) * ((t > 0.05) & (t < 0.25)) * 0.15
    cl2 = np.zeros(n)
    place(cl2, clang(rng, 0.25, 1700) * env_exp(n_of(0.25), 0.03) * 0.6, n_of(0.26))
    return fade(cl + lp(servo, 5000) + cl2)

def sfx_ui_click(rng):
    n = n_of(0.06)
    return fade(sine(2200, n) * env_exp(n, 0.008) + hp(noise(rng, n), 5000) * env_exp(n, 0.002) * 0.3, 0.0005, 0.005)

def sfx_ui_hover(rng):
    n = n_of(0.08)
    return fade(sine(1500 * (1 + 0.3 * tvec(n) / 0.08), n) * env_exp(n, 0.02) * 0.6, 0.001, 0.01)

def sfx_ui_confirm(rng):
    return fade(chime([mtof(84), mtof(91)], 0.35, 0.05, 0.1))

def sfx_ui_back(rng):
    return fade(chime([mtof(84), mtof(77)], 0.3, 0.05, 0.08))

def sfx_pause(rng, opening=True):
    n = n_of(0.45); t = tvec(n)
    f = 600 * (2.0 ** ((t / 0.3) if opening else -(t / 0.3)))
    s = lp(saw(f, n) + saw(f * 1.01, n), 2500) * env_adsr(n, 0.01, 0.1, 0.5, 0.2) * 0.5
    return fade(s + sine(f, n) * env_adsr(n, 0.01, 0.1, 0.5, 0.2) * 0.3)

def sfx_mission_start(rng):
    n = n_of(1.3)
    out = chime([mtof(x) for x in [64, 71, 76]], 1.3, 0.12, 0.3) * 0.6
    out += pad_chord([mtof(52), mtof(59), mtof(64)], 1.3, 2000, rng, 0.02, 0.6)[:, 0] * 1.5
    return fade(out)

def sfx_objective_complete(rng):
    n = n_of(0.9)
    return fade(chime([mtof(x) for x in [76, 80, 83, 88]], 0.9, 0.06, 0.25) * 0.8)

def sfx_mission_complete(rng):
    n = n_of(2.8)
    out = np.zeros(n)
    mel = [(0.0, 69), (0.15, 73), (0.30, 76), (0.45, 81)]
    for d, m in mel:
        place(out, lead_note(mtof(m), 0.18) * 0.5, n_of(d))
    place(out, lead_note(mtof(85), 1.0, 0.01) * 0.55, n_of(0.62))
    pad = pad_chord([mtof(x) for x in [57, 61, 64, 69]], 2.1, 3000, rng, 0.05, 1.0)[:, 0] * 1.8
    place(out, pad, n_of(0.6))
    place(out, kick(rng) * 0.8, n_of(0.6))
    place(out, chime([mtof(93), mtof(97), mtof(100)], 1.5, 0.05, 0.5) * 0.25, n_of(0.62))
    return fade(out)

def sfx_unlock(rng):
    n = n_of(1.6); t = tvec(n)
    rise = whoosh(rng, 1.6, 1000, 9000, 2.0) * env_adsr(n, 0.4, 0.1, 0.6, 0.6, hold=0.6) * 0.4
    out = rise
    place(out, chime([mtof(x) for x in [79, 83, 86, 91, 95]], 1.0, 0.05, 0.35) * 0.6, n_of(0.55))
    return fade(out)

def sfx_territory_captured(rng):
    n = n_of(2.4); t = tvec(n)
    rise = whoosh(rng, 2.4, 200, 6000, 1.2) * env_adsr(n, 0.8, 0.1, 0.8, 0.4, hold=0.9) * 0.4
    out = rise.copy()
    m = n_of(1.4)
    pc = sum(saw(mtof(x), m) + saw(mtof(x) * 1.007, m) for x in [40, 47, 52, 59]) / 8
    pc = softclip(lp(pc, 3000) * 2.0, 2.0) * env_adsr(m, 0.005, 0.3, 0.6, 0.7)
    place(out, pc + sine(41, m) * env_exp(m, 0.5) * 0.8, n_of(0.9))
    place(out, kick(rng, 0.6) * 0.9, n_of(0.9))
    place(out, hp(noise(rng, m), 6000) * env_exp(m, 0.3) * 0.15, n_of(0.9))
    return fade(out)

# ===================================================================== MUSIC
def music_theme(rng, spec):
    bpm, bars = spec['bpm'], spec['bars']
    spb = 60.0 / bpm
    step = spb / 4
    L = n_of(bars * 4 * spb)
    mix = {k: np.zeros((L, 2)) for k in ['drums', 'bass', 'arp', 'pad', 'lead', 'fx']}
    S = lambda i: n_of(i * step)   # step index -> sample

    k_s = kick(rng, 0.5, spec.get('kick_f0', 150), spec.get('kick_f1', 45))
    sn = snare(rng, 0.35, spec.get('snare_tone', 190))
    cp = clap(rng)
    hh = hat(rng); oh = hat(rng, open_=True)
    cl = clang(rng, 1.2, spec.get('clang', 380))
    chords = spec['chords']                 # one chord (list of midi) per 2 bars
    bass_root = spec['bass_roots']
    # --- drums
    for bar in range(bars):
        pat = spec['drums'][bar % len(spec['drums'])]
        for i in range(16):
            gi = bar * 16 + i
            for lane, smp, g, p in [('k', k_s, 1.0, 0), ('s', sn, 0.7, 0.05), ('c', cp, 0.5, -0.1),
                                    ('h', hh, 0.22, 0.35), ('o', oh, 0.2, -0.3), ('g', sn, 0.18, 0.1),
                                    ('m', cl, 0.25, 0.5)]:
                if pat.get(lane, '.' * 16)[i] == 'x':
                    vel = 1.0 if lane != 'h' else (1.0 if i % 4 == 0 else 0.65 + 0.2 * rng.random())
                    swing = n_of(spec.get('swing', 0.0) * step) if i % 2 == 1 else 0
                    place(mix['drums'], pan(smp, p) * g * vel, S(gi) + swing, wrap=True)
    # --- bass
    bpat = spec['bass_pat']
    for bar in range(bars):
        root = bass_root[(bar // 2) % len(bass_root)]
        for i, ch in enumerate(bpat):
            if ch in 'xo':
                f = mtof(root + (12 if ch == 'o' else 0))
                dur = step * spec.get('bass_len', 0.9)
                place(mix['bass'], pan(bass_note(f, dur, spec.get('bass_kind', 'saw'), spec.get('bass_cut', 700)), 0) * 0.5,
                      S(bar * 16 + i), wrap=True)
    # --- pads (2 bars each)
    for c in range(bars // 2):
        chord = chords[c % len(chords)]
        pd = pad_chord([mtof(m) for m in chord], 2 * 4 * spb + 0.6, spec.get('pad_cut', 1800), rng, 0.35, 0.6)
        place(mix['pad'], pd * 0.9, S(c * 32), wrap=True)
    # --- arp
    arp_rate = spec.get('arp_rate', 1)    # steps per note
    for bar in range(bars):
        chord = chords[(bar // 2) % len(chords)]
        tones = [m + 12 * o for o in spec.get('arp_oct', [1, 2]) for m in chord]
        if spec.get('arp_updown'): tones = tones + tones[-2:0:-1]
        for j, i in enumerate(range(0, 16, arp_rate)):
            if spec.get('arp_mask') and spec['arp_mask'][i] != 'x': continue
            m = tones[(bar * (16 // arp_rate) + j) % len(tones)]
            nt = pluck_synth(mtof(m), step * arp_rate * 1.8, spec.get('arp_kind', 'square'), spec.get('arp_cut', 3500), spec.get('arp_decay', 0.12))
            place(mix['arp'], pan(nt, 0.4 * np.sin(j * 0.7)) * 0.32, S(bar * 16 + i), wrap=True)
    # --- lead
    for (st, dur_steps, m) in spec.get('lead', []):
        nt = lead_note(mtof(m), dur_steps * step, spec.get('lead_vib', 0.006))
        place(mix['lead'], pan(nt, -0.1) * 0.28, S(st), wrap=True)
    # --- optional fx layer callback
    if 'fx' in spec: spec['fx'](rng, mix['fx'], L, S)
    # --- sidechain pump on pad/arp/bass
    if spec.get('pump', 0) > 0:
        t = tvec(L)
        ph = (t % spb) / spb
        duck = 1 - spec['pump'] * np.exp(-ph * 9)
        for k in ['pad', 'arp', 'bass']: mix[k] *= duck[:, None]
    # --- space: circular reverb + delay
    ir = reverb_ir(rng, spec.get('verb_len', 2.2), spec.get('verb_len', 2.2) * 0.9, 6000)
    send = mix['pad'] * 0.6 + mix['arp'] * 0.5 + mix['lead'] * 0.45 + mix['drums'] * 0.12 + mix['fx'] * 0.5
    wet = convolve(send, ir, True) * spec.get('verb', 0.35)
    dly = delay_circ(mix['arp'] * 0.5 + mix['lead'] * 0.4, spb * 0.75, 0.42, 4)
    bus = sum(mix.values()) + wet + dly * 0.45
    for c in range(2): bus[:, c] = hp(bus[:, c], 28, 2, True)
    return softclip(normalize(bus, 1.0) * 1.15, 1.3)

def _bars(pat_dict, n=1): return [pat_dict] * n

DT_DRUMS = [
    {'k': 'x...x...x...x...', 'c': '....x.......x...', 'h': 'xxxxxxxxxxxxxxxx', 'o': '..x...x...x...x.'},
    {'k': 'x...x...x...x...', 'c': '....x.......x...', 's': '....x.......x..x', 'h': 'xxxxxxxxxxxxxxxx', 'o': '..x...x...x...x.'},
]
HB_DRUMS = [
    {'k': 'x.....x...x.....', 's': '....x.......x...', 'g': '.......x.x....x.', 'h': 'x.x.x.x.x.x.x.xx', 'm': '..............x.'},
    {'k': 'x.x...x....x..x.', 's': '....x.......x...', 'g': '..x....x......x.', 'h': 'x.x.x.x.x.x.xxx.', 'm': '......x.........'},
]
CH_DRUMS = [
    {'k': 'x...x...x...x.x.', 's': '....x.......x...', 'c': '....x.......x...', 'h': 'xxxxxxxxxxxxxxxx', 'o': '..x...x...x...x.'},
    {'k': 'x...x...x.x.x...', 's': '....x.......x.xx', 'c': '....x.......x...', 'h': 'xxxxxxxxxxxxxxxx', 'o': '..x...x...x...x.'},
]
MN_DRUMS = [
    {'k': 'x.........x.....', 'g': '....x.......x...', 'h': '..x...x...x...x.'},
    {'k': 'x.........x..x..', 'g': '....x.......x...', 'h': '..x...x...x...xx'},
]

IN_DRUMS = [
    {'k': 'x..x..x...x.....', 's': '....x.......x...', 'g': '.x.....x..x..x..', 'h': 'x.xxx.xxx.xxx.xx', 'm': '..x.......x.....'},
    {'k': 'x..x..x...x..x..', 's': '....x.......x..x', 'g': '.x.....x.....x..', 'h': 'x.xxx.xxx.xxx.xx', 'm': '..x....x..x...x.'},
]
RT_DRUMS = [
    {'k': 'x...x...x...x...', 'c': '....x.......x...', 'h': '..x...x...x...x.', 'o': '..x...x...x...x.'},
    {'k': 'x...x...x...x...', 'c': '....x.......x...', 's': '............xxxx', 'h': 'xxxxxxxxxxxxxxxx', 'o': '..x...x...x...x.'},
]

def _industrial_fx(rng, buf, L, S):
    # steam-vent bursts + heavy metallic resonance hits
    for st, p in [(30, -0.6), (94, 0.6)]:
        m = n_of(1.0)
        vent = bp(noise(rng, m), 1500, 12000, 2) * env_adsr(m, 0.02, 0.2, 0.6, 0.4) * 0.18
        place(buf, pan(vent, p), S(st), wrap=True)
    for st in [0, 64]:
        m = n_of(2.0)
        place(buf, pan(clang(rng, 2.0, 140) * env_exp(m, 0.7) * 0.18, 0.0), S(st), wrap=True)

def _harbor_fx(rng, buf, L, S):
    # distant foghorn swell + crane chains in the groove
    n = n_of(2.5)
    fh = (saw(mtof(38), n) + saw(mtof(38) * 1.004, n)) * 0.5
    fh = lp(fh, 400) * env_adsr(n, 0.6, 0.2, 0.8, 0.9)
    place(buf, pan(fh, -0.6) * 0.25, S(64), wrap=True)
    for st in [28, 92]:
        m = n_of(0.6)
        place(buf, pan(clang(rng, 0.6, 1250) * env_exp(m, 0.12), 0.6) * 0.12, S(st), wrap=True)

def _chase_fx(rng, buf, L, S):
    n = n_of(0.9)
    t = tvec(n)
    f = 700 + 300 * np.sin(2 * np.pi * 1.2 * t)
    s = lp(square(f, n, pw=0.35), 3000) * env_adsr(n, 0.05, 0.1, 0.8, 0.3) * 0.18
    for st in [56, 120]:
        place(buf, pan(s, 0.7 if st == 56 else -0.7), S(st), wrap=True)

THEMES = {
    'theme_downtown': dict(bpm=128, bars=8, chords=[[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
        bass_roots=[33, 29, 36, 31], bass_pat='o.x.o.x.o.x.o.xo', bass_kind='saw', bass_cut=800,
        drums=DT_DRUMS, arp_kind='square', arp_cut=4000, arp_oct=[1, 2], arp_updown=True, pump=0.55,
        lead=[(0, 6, 76), (6, 2, 74), (8, 8, 72), (16, 6, 69), (22, 2, 72), (24, 8, 74),
              (32, 6, 72), (38, 2, 69), (40, 8, 67), (48, 4, 67), (52, 4, 69), (56, 8, 71),
              (64, 6, 76), (70, 2, 77), (72, 8, 76), (80, 6, 72), (86, 2, 74), (88, 8, 76),
              (96, 6, 79), (102, 2, 77), (104, 8, 76), (112, 4, 74), (116, 4, 71), (120, 8, 69)],
        verb=0.32),
    'theme_harbor': dict(bpm=118, bars=8, chords=[[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]],
        bass_roots=[29, 28, 26, 24], bass_pat='x..x..x...x..x..', bass_kind='square', bass_cut=450, bass_len=1.6,
        drums=HB_DRUMS, swing=0.12, arp_kind='tri', arp_cut=2500, arp_oct=[1], arp_rate=2,
        arp_mask='x.x.x...x.x...x.', arp_decay=0.2, pump=0.25, pad_cut=1400, clang=330, kick_f0=120, kick_f1=40,
        lead=[(4, 12, 72), (36, 12, 71), (68, 12, 69), (100, 8, 67), (108, 8, 64)], lead_vib=0.01,
        fx=_harbor_fx, verb=0.45, verb_len=2.8),
    'theme_industrial': dict(bpm=124, bars=8, chords=[[45, 48, 52], [45, 48, 51], [41, 45, 48], [43, 46, 50]],
        bass_roots=[21, 21, 17, 19], bass_pat='x.xx..x.x.xx..x.', bass_kind='square', bass_cut=650, bass_len=0.8,
        drums=IN_DRUMS, swing=0.05, arp_kind='saw', arp_cut=1800, arp_oct=[1], arp_rate=1,
        arp_mask='x..x..x...x..x..', arp_decay=0.09, pump=0.4, pad_cut=900, clang=210, kick_f0=140, kick_f1=38,
        lead=[(12, 4, 64), (28, 4, 63), (44, 4, 64), (60, 4, 67), (76, 4, 64), (92, 4, 63), (108, 4, 60), (124, 4, 62)],
        lead_vib=0.004, fx=_industrial_fx, verb=0.35, verb_len=2.4),
    'theme_rooftops': dict(bpm=136, bars=8, chords=[[50, 54, 57, 61], [47, 50, 54, 57], [43, 47, 50, 54], [45, 49, 52, 57]],
        bass_roots=[26, 23, 19, 21], bass_pat='.x.x.x.x.x.x.x.x', bass_kind='saw', bass_cut=900, bass_len=0.9,
        drums=RT_DRUMS, arp_kind='saw', arp_cut=6000, arp_oct=[1, 2, 3], arp_rate=1, arp_updown=True, arp_decay=0.1,
        pump=0.6, pad_cut=2600,
        lead=[(0, 8, 78), (8, 4, 81), (12, 4, 83), (16, 12, 85), (28, 4, 83), (32, 8, 81), (40, 8, 78), (48, 16, 76),
              (64, 8, 78), (72, 4, 81), (76, 4, 83), (80, 12, 86), (92, 4, 85), (96, 8, 83), (104, 8, 81), (112, 16, 81)],
        lead_vib=0.008, verb=0.45, verb_len=3.0),
    'theme_chase': dict(bpm=142, bars=8, chords=[[52, 55, 59], [48, 52, 55], [50, 54, 57], [47, 51, 54]],
        bass_roots=[28, 24, 26, 23], bass_pat='xoxoxoxoxoxoxoxo', bass_kind='saw', bass_cut=1100, bass_len=0.8,
        drums=CH_DRUMS, arp_kind='saw', arp_cut=5000, arp_oct=[1, 2], pump=0.45, kick_f0=170, snare_tone=210,
        lead=[(0, 2, 76), (2, 2, 79), (4, 4, 83), (8, 2, 81), (10, 2, 79), (12, 4, 76),
              (32, 2, 76), (34, 2, 79), (36, 4, 84), (40, 2, 83), (42, 2, 79), (44, 4, 76),
              (64, 2, 78), (66, 2, 81), (68, 4, 86), (72, 4, 85), (76, 4, 81),
              (96, 2, 75), (98, 2, 78), (100, 4, 83), (104, 4, 81), (108, 4, 78), (112, 16, 75)],
        fx=_chase_fx, verb=0.28, verb_len=1.6),
    'theme_menu': dict(bpm=100, bars=8, chords=[[60, 63, 67, 70], [56, 60, 63, 67], [51, 55, 58, 62], [58, 62, 65, 69]],
        bass_roots=[36, 32, 39, 34], bass_pat='x.......x.....x.', bass_kind='saw', bass_cut=380, bass_len=3.5,
        drums=MN_DRUMS, arp_kind='sine', arp_cut=3000, arp_oct=[1, 2], arp_rate=2, arp_decay=0.35,
        pump=0.2, pad_cut=2200, kick_f0=110, kick_f1=42, lead=[(8, 16, 79), (40, 16, 75), (72, 16, 74), (104, 16, 77)],
        lead_vib=0.008, verb=0.55, verb_len=3.2),
}

# =================================================================== AMBIENT
def amb_downtown(rng, sec=12.0):
    n = n_of(sec); t = tvec(n)
    wash = np.stack([lp(bp(noise(rng, n), 60, 1800, 1, True), 900, 1, True) for _ in range(2)], 1) * 0.9
    hum = sine(loop_freq(60, n), n) * 0.08 + lp(saw(loop_freq(120, n), n), 600, 2, True) * 0.05 + sine(loop_freq(180, n), n) * 0.03
    flick = 1 + 0.25 * (np.sin(2 * np.pi * 0.25 * t) > 0.97)
    wind = np.stack([svf(noise(rng, n), 900 + 600 * np.sin(2 * np.pi * t / sec * (2 + c)), 2.0, 'bp') for c in range(2)], 1) * 0.25
    wind = np.stack([crossfade_loop(np.concatenate([wind[:, c], wind[:n_of(0.5), c]]), 0.5) for c in range(2)], 1) \
        if False else wind
    out = wash + pan(hum * flick, 0.2) + wind
    # distant traffic passes / hover-car doppler blips, wrapped
    for _ in range(5):
        st = int(rng.integers(0, n)); m = n_of(3.0)
        f = 140 * (0.7 ** (tvec(m) / 3.0))
        car = lp(saw(f, m) + noise(rng, m) * 0.6, 900) * np.sin(np.pi * tvec(m) / 3.0) ** 2 * 0.12
        p = rng.uniform(-0.8, 0.8)
        place(out, pan(car, p), st, wrap=True)
    for _ in range(4):
        st = int(rng.integers(0, n)); m = n_of(0.3)
        place(out, pan(chime([rng.uniform(1500, 2500)], 0.3, 0, 0.05) * 0.03, rng.uniform(-1, 1)), st, wrap=True)
    # rain-slicked Neon Downtown: steady rain bed + droplets on neon signs
    rain = np.stack([hp(lp(noise(rng, n), 9000, 1, True), 1800, 2, True) for _ in range(2)], 1) * 0.35
    for _ in range(160):
        m = n_of(0.015)
        place(out, pan(sine(rng.uniform(1500, 4500), m) * env_exp(m, 0.004) * rng.uniform(0.02, 0.08), rng.uniform(-1, 1)), int(rng.integers(0, n)), wrap=True)
    out = out + rain
    return out + convolve(out, reverb_ir(rng, 2.0, 2.0, 4000), True) * 0.3

def amb_harbor(rng, sec=12.0):
    n = n_of(sec); t = tvec(n)
    water = np.stack([bp(noise(rng, n), 120, 1400, 1, True) for _ in range(2)], 1)
    lap = (0.6 + 0.4 * np.sin(2 * np.pi * t / 3.0) ** 2)[:, None] * np.stack([
        (0.7 + 0.3 * np.sin(2 * np.pi * t / 2.0 + c)) for c in range(2)], 1)
    water = water * lap * 0.8
    wind = np.stack([lp(noise(rng, n), 500, 2, True) for _ in range(2)], 1) * (0.7 + 0.3 * np.sin(2 * np.pi * t / sec))[:, None] * 1.4
    drone = (saw(loop_freq(36.7, n), n) + saw(loop_freq(36.9, n), n)) * 0.5
    drone = lp(drone, 220, 2, True) * (0.6 + 0.4 * np.sin(2 * np.pi * t / sec * 2) ** 2) * 0.35
    out = water + wind + pan(drone, -0.2)
    m = n_of(4.0)
    horn = lp(saw(mtof(34), m) + saw(mtof(34) * 1.003, m) + square(mtof(46), m) * 0.3, 350) * env_adsr(m, 0.7, 0.3, 0.8, 1.6) * 0.3
    place(out, pan(horn, -0.5), n_of(2.0), wrap=True)
    for st in [7.0, 9.4]:
        mm = n_of(0.8)
        place(out, pan(clang(rng, 0.8, 900) * env_exp(mm, 0.15) * 0.05, 0.7), n_of(st), wrap=True)
    for _ in range(10):   # buoy bell / gull-ish chirps far away
        st = int(rng.integers(0, n)); mm = n_of(0.12)
        place(out, pan(bp(noise(rng, mm), 3000, 6000) * env_exp(mm, 0.02) * 0.04, rng.uniform(-1, 1)), st, wrap=True)
    return out + convolve(out, reverb_ir(rng, 3.0, 3.0, 3000), True) * 0.35


# ============================================ DISTRICT / SURFACE / ROSTER SFX
def sfx_land_heavy(rng):
    n = n_of(1.0); t = tvec(n)
    x = sfx_land(rng)
    out = np.zeros(n); place(out, x * 0.8, 0)
    out += sine(42 + 90 * np.exp(-t / 0.04), n) * env_exp(n, 0.25) * 1.2
    out += lp(noise(rng, n), 900, 2) * env_exp(n, 0.06) * 0.8
    out += clang(rng, 1.0, 520) * env_exp(n, 0.08) * 0.3
    return fade(softclip(out, 1.4))

def loop_grind_concrete(rng, sec=2.0):
    n = n_of(sec); t = tvec(n)
    sc = bp(noise(rng, n), 200, 3500, 2, True) * (0.8 + 0.2 * np.sin(2 * np.pi * 5 * t))
    grit = np.zeros(n)
    for _ in range(220):
        m = n_of(0.008)
        place(grit, bp(noise(rng, m), 600, 5000) * env_exp(m, 0.002) * rng.uniform(0.2, 1), int(rng.integers(0, n)), wrap=True)
    rum = lp(noise(rng, n), 150, 3, True) * 2.0
    return sc + grit * 0.8 + rum

def loop_grind_pipeline(rng, sec=2.0):
    """Industrial Zone: huge hollow steel pipe — low booming resonance + steam-pipe hiss."""
    n = n_of(sec); t = tvec(n)
    modes = [96, 231, 418, 655, 1120, 1730]
    ring = spectral(noise(rng, n), peaks_mask(modes, 0.01, [1, .9, .7, .5, .35, .25]), True) * 4.0
    scrape = bp(noise(rng, n), 900, 6000, 2, True) * 0.35
    am = 0.8 + 0.2 * np.sin(2 * np.pi * 4 * t)
    hiss = hp(noise(rng, n), 5000, 2, True) * (0.12 + 0.08 * np.sin(2 * np.pi * 1 * t) ** 2)
    knocks = np.zeros(n)
    for d in [0.0, 0.5, 1.0, 1.5]:     # pipe-joint welds
        place(knocks, clang(rng, 0.5, 180) * env_exp(n_of(0.5), 0.1) * 0.5, n_of(d), wrap=True)
    sub = sine(loop_freq(48, n), n) * 0.35
    return (ring + scrape) * am + hiss + knocks + sub

def loop_grind_cable(rng, sec=2.0):
    """Rooftops: suspension cable — taut singing wire, zippy, airy."""
    n = n_of(sec); t = tvec(n)
    modes = [1480, 2960, 4440, 5920, 7400]
    sing = spectral(noise(rng, n), peaks_mask(modes, 0.004, [1, .6, .4, .3, .2]), True) * 4.0
    vib = 1 + 0.15 * np.sin(2 * np.pi * 6 * t)
    zip_ = bp(noise(rng, n), 2500, 11000, 2, True) * 0.3
    wind = bp(noise(rng, n), 400, 2200, 1, True) * (0.6 + 0.4 * np.sin(2 * np.pi * 1 * t)) * 0.35
    tone = sine(loop_freq(740, n), n) * 0.06 + sine(loop_freq(1480.5, n), n) * 0.04
    return sing * vib + zip_ + wind + tone

def loop_wet_roll(rng, sec=2.0):
    """Neon Downtown rain-slicked streets: hissy splashy wheel roll."""
    n = n_of(sec); t = tvec(n)
    base = loop_roll(rng, sec)
    spray = bp(noise(rng, n), 1500, 9000, 2, True) * (0.5 + 0.15 * np.sin(2 * np.pi * 3 * t))
    drops = np.zeros(n)
    for _ in range(60):
        m = n_of(0.02)
        f = rng.uniform(1200, 3500)
        place(drops, sine(f * (1 + 2 * tvec(m) / 0.02), m) * env_exp(m, 0.005) * rng.uniform(0.1, 0.35), int(rng.integers(0, n)), wrap=True)
    return base * 0.8 + spray * 0.5 + drops

def sfx_steam_vent(rng):
    n = n_of(2.2); t = tvec(n)
    burst = bp(noise(rng, n), 1500, 14000, 2) * env_adsr(n, 0.03, 0.2, 0.7, 0.8, hold=1.2)
    flutter = 1 + 0.15 * np.sin(2 * np.pi * 13 * t) + 0.1 * noise(rng, n) * 0.3
    body = lp(noise(rng, n), 600, 2) * env_adsr(n, 0.02, 0.3, 0.5, 0.8, hold=1.1) * 0.8
    thunk = sine(70 + 50 * np.exp(-t / 0.03), n) * env_exp(n, 0.08) + clang(rng, 2.2, 260) * env_exp(n, 0.2) * 0.25
    return fade(burst * flutter * 0.8 + body + thunk)

def sfx_air_whoosh(rng):
    n = n_of(1.3); t = tvec(n)
    w = whoosh(rng, 1.3, 250, 2600, 0.9) * np.sin(np.pi * np.clip(t / 1.3, 0, 1)) ** 1.5
    w2 = whoosh(rng, 1.3, 3000, 700, 2.0, rise=False) * np.sin(np.pi * np.clip(t / 1.3, 0, 1)) ** 2 * 0.4
    lowp = lp(noise(rng, n), 250, 2) * np.sin(np.pi * t / 1.3) ** 2 * 0.8
    return fade(w + w2 + lowp, 0.02, 0.05)

def sfx_spray_can_shake(rng):
    n = n_of(0.7)
    out = np.zeros(n)
    for i, d in enumerate([0.0, 0.12, 0.23, 0.35, 0.46]):
        m = n_of(0.09)
        rat = bp(noise(rng, m), 1500, 6000) * env_exp(m, 0.008) + (sine(2650 + 90 * (i % 2), m) + 0.5 * sine(4100, m)) * env_exp(m, 0.025) * 0.6
        place(out, rat * (1.0 if i % 2 == 0 else 0.75), n_of(d))
    return fade(out)

def sfx_monorail_pass(rng):
    n = n_of(4.0); t = tvec(n)
    env = np.exp(-((t - 2.0) / 0.9) ** 2)
    hum = (saw(160 * (1 + 0.04 * np.tanh((2.0 - t) * 2)), n) + saw(240 * (1 + 0.04 * np.tanh((2.0 - t) * 2)), n)) * 0.3
    hum = lp(hum, 1200) * env
    rush = bp(noise(rng, n), 200, 5000) * env * 0.8
    clk = np.zeros(n)
    for d in np.arange(1.2, 2.8, 0.18):
        place(clk, clang(rng, 0.2, 900) * env_exp(n_of(0.2), 0.03) * 0.15, n_of(d))
    m = hum + rush + clk * env
    return fade(np.stack([m * (0.5 + 0.5 * np.clip((2 - t) / 2, 0, 1)), m * (0.5 + 0.5 * np.clip((t - 2) / 2, 0, 1))], 1) * 1.4, 0.05, 0.3)

def sfx_character_select(rng):
    n = n_of(0.8)
    out = chime([mtof(76), mtof(83)], 0.8, 0.05, 0.25) * 0.6
    out += whoosh(rng, 0.8, 600, 5000, 1.5) * env_adsr(n, 0.02, 0.1, 0.4, 0.3) * 0.3
    out += sine(55 + 50 * np.exp(-tvec(n) / 0.04), n) * env_exp(n, 0.15) * 0.6
    return fade(out)

def sfx_character_select_zeno(rng):
    """Zeno (roster #12) signature stinger: crimson/neon-green lightning zap -> ice-blue chime, heavy sub."""
    n = n_of(2.0); t = tvec(n)
    zap = np.zeros(n)
    for k in range(6):   # lightning crackle sequence
        m = n_of(0.08); s0 = n_of(0.02 + 0.05 * k)
        f = 3000 * (0.4 ** (tvec(m) / 0.08)) * rng.uniform(0.8, 1.3)
        place(zap, (bitcrush(saw(f, m), 4, 3) * 0.6 + hp(noise(rng, m), 3000)) * env_exp(m, 0.02), s0)
    m = n - n_of(0.35)
    stab = sum(saw(mtof(x), m) + saw(mtof(x) * 1.008, m) for x in [38, 45, 50, 53]) / 8
    stab = svf(stab, 250 + 4500 * np.exp(-tvec(m) / 0.3), 2.2) * env_adsr(m, 0.005, 0.3, 0.6, 0.8, hold=0.6)
    boom = sine(36 + 80 * np.exp(-tvec(m) / 0.05), m) * env_exp(m, 0.5)
    ice = chime([mtof(86), mtof(93), mtof(98)], m / SR, 0.07, 0.6) * 0.3
    out = zap * 0.7
    place(out, softclip(stab * 1.5 + boom, 1.4) + ice, n_of(0.35))
    return fade(out)


# ------------------------------------------------- v1.1 gear / VFX cues (roster gear classes)
def loop_vehicle_electric_hum(rng, sec=2.0):
    """motorcycle_ebike: electric motor whine + inverter buzz (rate = speed)."""
    n = n_of(sec); t = tvec(n)
    m1 = saw(loop_freq(220, n), n) * 0.3 + sine(loop_freq(440, n), n) * 0.4 + sine(loop_freq(1320, n), n) * 0.12
    m1 = lp(m1, 3000, 2, True)
    inv = lp(square(loop_freq(55, n), n, pw=0.3), 600, 2, True) * 0.25
    tire = lp(noise(rng, n), 400, 2, True) * 1.2
    wob = 1 + 0.06 * np.sin(2 * np.pi * 3 * t)
    return m1 * wob + inv + tire

def loop_cyberboard_hover(rng, sec=2.0):
    """cyber_board: hover-thruster hum + airy jet."""
    n = n_of(sec); t = tvec(n)
    hum = sine(loop_freq(110, n), n) * 0.4 + sine(loop_freq(165.5, n), n) * 0.2 + lp(saw(loop_freq(330, n), n), 1200, 2, True) * 0.12
    jet = bp(noise(rng, n), 1500, 7000, 2, True) * (0.35 + 0.08 * np.sin(2 * np.pi * 6 * t))
    return hum * (1 + 0.1 * np.sin(2 * np.pi * 4 * t)) + jet

def sfx_vehicle_boost_rev(rng):
    n = n_of(1.5); t = tvec(n)
    f = 180 * (6 ** np.clip(t / 0.9, 0, 1) ** 0.7)
    whine = svf(saw(f, n) + saw(f * 1.01, n) + square(f * 0.5, n) * 0.5, 400 + 5000 * np.clip(t / 0.9, 0, 1), 2.0)
    whine *= env_adsr(n, 0.05, 0.2, 0.85, 0.45, hold=1.0) * 0.4
    thump = sine(50 + 80 * np.exp(-t / 0.05), n) * env_exp(n, 0.2)
    jet = whoosh(rng, 1.5, 500, 8000, 1.0) * env_adsr(n, 0.2, 0.2, 0.7, 0.4, hold=1.0) * 0.5
    return fade(softclip(whine + thump + jet, 1.2))

def sfx_broomstaff_whoosh(rng):
    n = n_of(0.9); t = tvec(n)
    w = whoosh(rng, 0.9, 400, 3500, 1.4) * np.sin(np.pi * t / 0.9) ** 1.5
    runes = chime([mtof(79), mtof(86), mtof(91)], 0.9, 0.08, 0.3) * 0.15   # emerald rune shimmer
    return fade(w + runes)

def sfx_grind_shoe_spark(rng):
    n = n_of(0.45)
    out = sfx_rail_spark(rng)
    o2 = np.zeros(n); place(o2, out, 0)
    o2 += bp(noise(rng, n), 2000, 8000) * env_exp(n, 0.08) * 0.5    # sole-plate scrape
    o2 += clang(rng, 0.45, 2300) * env_exp(n, 0.04) * 0.3
    return fade(o2)

def sfx_lightning_aura_crackle(rng):
    n = n_of(1.2); t = tvec(n)
    out = np.zeros(n)
    for _ in range(22):
        m = n_of(rng.uniform(0.01, 0.05)); s0 = int(rng.integers(0, n - m))
        z = bitcrush(saw(rng.uniform(800, 4000) * (0.5 ** (tvec(m) / 0.05)), m), 4, 3) * 0.5 + hp(noise(rng, m), 2500)
        place(out, z * env_exp(m, 0.01) * rng.uniform(0.3, 1), s0)
    hum = sine(120, n) * 0.15 + lp(saw(240, n), 2000) * 0.1
    return fade(out + hum * env_adsr(n, 0.05, 0.2, 0.7, 0.4))

def sfx_flame_aura_whoosh(rng):
    n = n_of(1.3); t = tvec(n)
    roar = lp(noise(rng, n), 900, 2) * (1 + 0.3 * np.sin(2 * np.pi * 11 * t) * noise(rng, n) * 0.3) * 1.2
    roar *= env_adsr(n, 0.15, 0.3, 0.7, 0.5, hold=0.75)
    w = whoosh(rng, 1.3, 300, 2500, 1.0) * env_adsr(n, 0.1, 0.3, 0.6, 0.5, hold=0.75) * 0.5
    crackle = np.zeros(n)
    for _ in range(40):
        m = n_of(0.006)
        place(crackle, hp(noise(rng, m), 3000) * env_exp(m, 0.0015) * rng.uniform(0.2, 0.8), int(rng.integers(0, n - m)))
    return fade(roar + w + crackle * 0.6)

# ---------------------------------------------------------- district ambient
def amb_industrial(rng, sec=12.0):
    n = n_of(sec); t = tvec(n)
    hum = sine(loop_freq(50, n), n) * 0.12 + lp(saw(loop_freq(100, n), n), 400, 2, True) * 0.08 + sine(loop_freq(150, n), n) * 0.04
    mach = np.stack([lp(noise(rng, n), 300, 3, True) for _ in range(2)], 1) * 1.6
    throb = (0.75 + 0.25 * np.sin(2 * np.pi * t * 2 / 1.0)) ** 2
    out = mach * throb[:, None] + pan(hum, 0)
    for st, ln, p in [(1.0, 1.8, -0.6), (6.5, 2.4, 0.5), (10.2, 1.2, 0.1)]:   # steam vents
        m = n_of(ln)
        vent = bp(noise(rng, m), 1500, 12000, 2) * env_adsr(m, 0.05, 0.2, 0.7, 0.6) * 0.35
        place(out, pan(vent, p), n_of(st), wrap=True)
    for st in [3.2, 4.1, 8.8]:
        m = n_of(1.5)
        place(out, pan(clang(rng, 1.5, rng.uniform(150, 300)) * env_exp(m, 0.4) * 0.12, rng.uniform(-0.8, 0.8)), n_of(st), wrap=True)
    return out + convolve(out, reverb_ir(rng, 3.0, 2.8, 3500), True) * 0.4

def amb_rooftops(rng, sec=12.0):
    n = n_of(sec); t = tvec(n)
    gust = 0.6 + 0.4 * np.sin(2 * np.pi * t / sec) ** 2
    wind = np.stack([lp(noise(rng, n), 700, 2, True) * 1.6 + bp(noise(rng, n), 800, 3000, 1, True) * 0.25 for _ in range(2)], 1) * gust[:, None]
    whistle = sine(loop_freq(1180 + 60 * np.sin(2 * np.pi * t / 6.0), n), n) * 0.015 * gust
    blimp = (saw(loop_freq(55, n), n) + saw(loop_freq(55.4, n), n) + sine(loop_freq(110, n), n)) * 0.5
    blimp = lp(blimp, 300, 2, True) * (0.5 + 0.5 * np.sin(np.pi * t / sec) ** 2) * 0.25
    city = np.stack([bp(noise(rng, n), 80, 600, 1, True) for _ in range(2)], 1) * 0.3
    out = wind + city + pan(whistle, 0.4) + pan(blimp, -0.3)
    return out + convolve(out, reverb_ir(rng, 2.0, 2.0, 5000), True) * 0.2

def amb_nightmarket(rng, sec=12.0):
    n = n_of(sec); t = tvec(n)
    crowd = np.zeros((n, 2))
    for v in range(14):   # murmuring voices: formant-filtered noise with syllable AM
        f = rng.uniform(350, 1400); rate = rng.uniform(2, 5)
        syl = np.clip(np.sin(2 * np.pi * (round(rate * sec) / sec) * t + rng.random() * 6), 0, 1) ** 2
        vo = spectral(noise(rng, n), peaks_mask([f, f * 2.3], 0.08), True) * syl
        crowd += pan(vo, rng.uniform(-0.9, 0.9)) * 0.25
    hum = pan(sine(loop_freq(60, n), n) * 0.05 + lp(saw(loop_freq(120, n), n), 500, 2, True) * 0.03, 0.3)
    sizzle = np.stack([hp(noise(rng, n), 4000, 2, True) for _ in range(2)], 1) * 0.04
    out = crowd + hum + sizzle
    return out + convolve(out, reverb_ir(rng, 1.5, 1.2, 4000), True) * 0.25

# ================================================================== REGISTRY
# id: (folder, renderer, loop, channels-note, manifest extras)
SFX = {
    'jump':                 (sfx_jump, False, dict(volume=0.9, pitchVariance=0.06, cooldownMs=80)),
    'land':                 (sfx_land, False, dict(volume=0.95, pitchVariance=0.05, cooldownMs=90)),
    'grind_loop':           (lambda r: loop_grind(r), True, dict(volume=0.75, pitchVariance=0.0, cooldownMs=0)),
    'rail_land':            (sfx_rail_land, False, dict(volume=0.85, pitchVariance=0.05, cooldownMs=120)),
    'rail_spark':           (sfx_rail_spark, False, dict(volume=0.5, pitchVariance=0.12, cooldownMs=140)),
    'wallride_loop':        (lambda r: loop_wallride(r), True, dict(volume=0.7, pitchVariance=0.0, cooldownMs=0)),
    'bail':                 (sfx_bail, False, dict(volume=1.0, pitchVariance=0.04, cooldownMs=400)),
    'boost':                (sfx_boost, False, dict(volume=0.9, pitchVariance=0.03, cooldownMs=300)),
    'graffiti_spray':       (sfx_graffiti_spray, False, dict(volume=0.8, pitchVariance=0.03, cooldownMs=500)),
    'graffiti_spray_loop':  (lambda r: loop_graffiti_spray(r), True, dict(volume=0.6, pitchVariance=0.0, cooldownMs=0)),
    'graffiti_tag_complete':(sfx_graffiti_tag_complete, False, dict(volume=0.8, pitchVariance=0.0, cooldownMs=300)),
    'police_siren_loop':    (lambda r: loop_police_siren(r), True, dict(volume=0.6, pitchVariance=0.0, cooldownMs=0)),
    'police_alert':         (sfx_police_alert, False, dict(volume=0.9, pitchVariance=0.0, cooldownMs=1500)),
    'police_suspicious':    (sfx_police_suspicious, False, dict(volume=0.7, pitchVariance=0.0, cooldownMs=1500)),
    'police_escape':        (sfx_police_escape, False, dict(volume=0.85, pitchVariance=0.0, cooldownMs=2000)),
    'police_caught':        (sfx_police_caught, False, dict(volume=0.9, pitchVariance=0.0, cooldownMs=2000)),
    'trick_flip':           (sfx_trick_flip, False, dict(volume=0.7, pitchVariance=0.08, cooldownMs=60)),
    'trick_complete':       (sfx_trick_complete, False, dict(volume=0.7, pitchVariance=0.0, cooldownMs=60)),
    'combo_up':             (sfx_combo_up, False, dict(volume=0.6, pitchVariance=0.0, cooldownMs=40)),
    'combo_bank':           (sfx_combo_bank, False, dict(volume=0.8, pitchVariance=0.0, cooldownMs=300)),
    'combo_break':          (sfx_combo_break, False, dict(volume=0.75, pitchVariance=0.0, cooldownMs=300)),
    'board_roll_loop':      (lambda r: loop_roll(r), True, dict(volume=0.55, pitchVariance=0.0, cooldownMs=0)),
    'blades_roll_loop':     (lambda r: loop_roll(r, blades=True), True, dict(volume=0.5, pitchVariance=0.0, cooldownMs=0)),
    'push':                 (sfx_push, False, dict(volume=0.6, pitchVariance=0.1, cooldownMs=250)),
    'gear_switch':          (sfx_gear_switch, False, dict(volume=0.7, pitchVariance=0.0, cooldownMs=200)),
    'ui_click':             (sfx_ui_click, False, dict(volume=0.5, pitchVariance=0.02, cooldownMs=30)),
    'ui_hover':             (sfx_ui_hover, False, dict(volume=0.3, pitchVariance=0.02, cooldownMs=30)),
    'ui_confirm':           (sfx_ui_confirm, False, dict(volume=0.6, pitchVariance=0.0, cooldownMs=60)),
    'ui_back':              (sfx_ui_back, False, dict(volume=0.55, pitchVariance=0.0, cooldownMs=60)),
    'pause_open':           (lambda r: sfx_pause(r, True), False, dict(volume=0.6, pitchVariance=0.0, cooldownMs=150)),
    'pause_close':          (lambda r: sfx_pause(r, False), False, dict(volume=0.6, pitchVariance=0.0, cooldownMs=150)),
    'mission_start':        (sfx_mission_start, False, dict(volume=0.8, pitchVariance=0.0, cooldownMs=1000)),
    'objective_complete':   (sfx_objective_complete, False, dict(volume=0.8, pitchVariance=0.0, cooldownMs=300)),
    'mission_complete':     (sfx_mission_complete, False, dict(volume=0.9, pitchVariance=0.0, cooldownMs=2000)),
    'unlock':               (sfx_unlock, False, dict(volume=0.8, pitchVariance=0.0, cooldownMs=1000)),
    'territory_captured':   (sfx_territory_captured, False, dict(volume=0.9, pitchVariance=0.0, cooldownMs=2000)),
    # --- district / surface variants (4 core districts)
    'land_heavy':           (sfx_land_heavy, False, dict(volume=1.0, pitchVariance=0.04, cooldownMs=150)),
    'grind_concrete_loop':  (lambda r: loop_grind_concrete(r), True, dict(volume=0.7, pitchVariance=0.0, cooldownMs=0)),
    'grind_pipeline_loop':  (lambda r: loop_grind_pipeline(r), True, dict(volume=0.75, pitchVariance=0.0, cooldownMs=0)),
    'grind_cable_loop':     (lambda r: loop_grind_cable(r), True, dict(volume=0.65, pitchVariance=0.0, cooldownMs=0)),
    'wet_roll_loop':        (lambda r: loop_wet_roll(r), True, dict(volume=0.55, pitchVariance=0.0, cooldownMs=0)),
    'steam_vent':           (sfx_steam_vent, False, dict(volume=0.75, pitchVariance=0.08, cooldownMs=800)),
    'air_whoosh':           (sfx_air_whoosh, False, dict(volume=0.7, pitchVariance=0.06, cooldownMs=400)),
    'spray_can_shake':      (sfx_spray_can_shake, False, dict(volume=0.7, pitchVariance=0.05, cooldownMs=300)),
    'monorail_pass':        (sfx_monorail_pass, False, dict(volume=0.6, pitchVariance=0.03, cooldownMs=8000)),
    # --- v1.1 gear / VFX cues (VISION_AND_SPECS.md roster gear classes)
    'vehicle_electric_hum': (lambda r: loop_vehicle_electric_hum(r), True, dict(volume=0.55, pitchVariance=0.0, cooldownMs=0)),
    'cyberboard_hover_loop':(lambda r: loop_cyberboard_hover(r), True, dict(volume=0.5, pitchVariance=0.0, cooldownMs=0)),
    'vehicle_boost_rev':    (sfx_vehicle_boost_rev, False, dict(volume=0.9, pitchVariance=0.03, cooldownMs=300)),
    'broomstaff_whoosh':    (sfx_broomstaff_whoosh, False, dict(volume=0.7, pitchVariance=0.06, cooldownMs=200)),
    'grind_shoe_spark':     (sfx_grind_shoe_spark, False, dict(volume=0.6, pitchVariance=0.1, cooldownMs=150)),
    'lightning_aura_crackle':(sfx_lightning_aura_crackle, False, dict(volume=0.6, pitchVariance=0.08, cooldownMs=400)),
    'flame_aura_whoosh':    (sfx_flame_aura_whoosh, False, dict(volume=0.65, pitchVariance=0.06, cooldownMs=400)),
    # --- roster (12 characters incl. Zeno)
    'character_select':     (sfx_character_select, False, dict(volume=0.75, pitchVariance=0.0, cooldownMs=100)),
    'character_select_zeno':(sfx_character_select_zeno, False, dict(volume=0.9, pitchVariance=0.0, cooldownMs=500)),
}
AMBIENT = {
    'ambient_downtown_loop': (amb_downtown, dict(volume=0.5)),
    'ambient_harbor_loop':   (amb_harbor, dict(volume=0.55)),
    'ambient_industrial_loop': (amb_industrial, dict(volume=0.55)),
    'ambient_rooftops_loop': (amb_rooftops, dict(volume=0.5)),
    'ambient_nightmarket_loop': (amb_nightmarket, dict(volume=0.5)),
}


# ================================================================ MANIFEST
# Trigger hooks grounded in CyberSkate-full-source.txt (WebDemo sim.ts/boot.ts/audio.ts + C++ Game/*)
HOOKS = {
    'jump': ['WebDemo sim.ts sim.fx="jump" -> boot.ts playFx(sim.fx)', 'C++ StreetDemo::Jumped() / Application::Step checkJump'],
    'land': ['WebDemo audio.ts playFx("land") (sim mode air->ground edge)', 'C++ Player::ConsumeLanded() / demo.Landed() / LandingSystem'],
    'grind_loop': ['WebDemo sim.mode==="grind" (sim.fx="spark" each frame)', 'C++ Player::ConsumeGrind() start; RiderPhysics grind state; GrindPhysics.h'],
    'rail_land': ['WebDemo sim.mode enters "grind"/"wall"', 'C++ Player::ConsumeGrind() / RailCollider contact'],
    'rail_spark': ['WebDemo sim.fx==="spark" (optional, rate-limited by cooldown)', 'C++ GrindPhysics sparks / particle burst'],
    'wallride_loop': ['WebDemo sim.mode==="wall"', 'C++ Player::ConsumeWall() / WallRideDetector'],
    'bail': ['WebDemo sim.ts bailCombo() sets sim.fx="bail"', 'C++ PlayerHealth damage / PlayerState crash ("crash"/"fall" clips)'],
    'boost': ['WebDemo sim.boosting rising edge (audio.ts playFx("boost"))', 'C++ StaminaSystem boost / PHYSICS.boostSpeed'],
    'graffiti_spray': ['C++ SprayFlow: Hold Spray -> Aim -> Confirm Tag -> Graffiti Placed (one-shot full tag)', 'GraffitiManager / SprayTool.h'],
    'graffiti_spray_loop': ['C++ SprayTool while spray button held (PaintTank drains)'],
    'graffiti_tag_complete': ['C++ GraffitiManager tag placed (GraffitiState -> PlayerOwned)', 'Mission objective "Spray the wall"'],
    'police_siren_loop': ['C++ PoliceAI::BeginChase() / AlertLevel >= Wanted', 'PoliceResponse.txt: Chase Begins'],
    'police_alert': ['C++ PoliceAI::DetectPlayer()/IncreaseAlert() -> Wanted', 'Player::TaggedRestrictedArea()'],
    'police_suspicious': ['C++ AlertLevel::Suspicious (PoliceResponse.txt: Warning)'],
    'police_escape': ['C++ PoliceAI::EndChase() escape branch (PoliceResponse.txt: Escape -> Reward)', 'Mission "Escape Police"'],
    'police_caught': ['C++ PoliceResponse.txt: Caught -> Penalty'],
    'trick_flip': ['WebDemo sim.pending set (OLLIE/KICKFLIP/HEELFLIP/SHUVIT/LASER FLIP)', 'C++ TrickManager / TrickInputBuffer'],
    'trick_complete': ['WebDemo linkTrick() (trickCount++)', 'C++ ComboSystem::AddTrick()'],
    'combo_up': ['WebDemo linkTrick() multiplier++ (pitch = 2^(mult/12))', 'C++ ComboSystem::GetMultiplier() increase / HUD::SetCombo'],
    'combo_bank': ['WebDemo endCombo() (comboTimer expired, combo banked)', 'C++ ComboSystem::Reset() after landing'],
    'combo_break': ['WebDemo bailCombo() (trickName "BAIL")'],
    'board_roll_loop': ['WebDemo sim.mode==="ground" && gear==="board", gain/rate from sim.speed', 'C++ Player::GetSpeed()'],
    'blades_roll_loop': ['WebDemo sim.mode==="ground" && gear==="blades"'],
    'push': ['WebDemo sim.pushing rising edge', 'C++ PlayerMovement push'],
    'gear_switch': ['WebDemo ControlState.gear change (board <-> blades)', 'C++ EquipmentSlots / EquipmentType'],
    'ui_click': ['C++ MainMenu / PauseMenu button press', 'WebDemo UI buttons'],
    'ui_hover': ['Menu focus change'],
    'ui_confirm': ['C++ MainMenu::StartGame() / OpenSettings confirm', 'WebDemo begin()'],
    'ui_back': ['Settings/Pause back'],
    'pause_open': ['C++ PauseMenu::Open()', 'WebDemo Pause button'],
    'pause_close': ['C++ PauseMenu::Close()', 'WebDemo Play button'],
    'mission_start': ['C++ MissionManager start (e.g. "First Run", "Welcome To Neon District")'],
    'objective_complete': ['C++ Application::CompleteNamed("Move forward"|"Jump the ramp"|"Grind the rail"|...)'],
    'mission_complete': ['C++ MissionManager mission complete / Application rewarded=true ("Reach the finish line")'],
    'unlock': ['C++ UnlockManager (UnlockFlow.txt) e.g. reward "New Graffiti Style"', 'CharacterUnlockData'],
    'territory_captured': ['C++ Territory / DistrictControl / CrewReputation ("Take Back The Block")'],
    'theme_menu': ['C++ MainMenu::Show() / WebDemo phase "menu"'],
    'theme_downtown': ['C++ ZoneManager ZoneType::Downtown / WebDemo phase "play"'],
    'theme_harbor': ['C++ ZoneManager ZoneType::Harbor'],
    'theme_chase': ['C++ PoliceAI::BeginChase() / AlertLevel >= Pursuit (auto crossfade)'],
    'ambient_downtown_loop': ['C++ ZoneType::Downtown'],
    'ambient_harbor_loop': ['C++ ZoneType::Harbor (Harbor District: sunset dockyards, Pier 07, cranes)'],
    'ambient_industrial_loop': ['C++ ZoneType::Industrial (Industrial Zone: Power Plant B7-02, steam vents)'],
    'ambient_rooftops_loop': ['C++ ZoneType::Rooftops (Rooftops District: skyline wind, blimp)'],
    'ambient_nightmarket_loop': ['WebDemo start area (Night-Market Lot, VISION_AND_SPECS.md) / ZoneType::Shopping'],
    'theme_industrial': ['C++ ZoneManager ZoneType::Industrial / GameplayEvents DISTRICT_ENTER id="industrial"'],
    'theme_rooftops': ['C++ ZoneManager ZoneType::Rooftops / GameplayEvents DISTRICT_ENTER id="rooftops"'],
    'land_heavy': ['LAND event with value (landing height) >= 2.5 m; C++ Player::LandingHeight() / LandingBonus'],
    'grind_concrete_loop': ['GRIND_START on ledge/curb (surface="concrete")'],
    'grind_pipeline_loop': ['GRIND_START on Industrial overhead pipeline rails (surface="pipeline")'],
    'grind_cable_loop': ['GRIND_START on Rooftops suspension cable rails (surface="cable")'],
    'wet_roll_loop': ['Rolling in Neon Downtown rain-slicked streets (zone downtown, surface="wet")'],
    'steam_vent': ['Industrial Zone steam-vent props (TriggerVolume) / ambient engine random scheduler'],
    'air_whoosh': ['AIR_START with big air (Rooftops neon mega-ramps) / airtime > 0.8 s'],
    'spray_can_shake': ['SPRAY_START (before hiss loop) - SprayFlow "Hold Spray Button"'],
    'monorail_pass': ['Neon Downtown overhead monorail (ambient engine random scheduler, stereo pass-by)'],
    'character_select': ['C++ CharacterSelect / CharacterRoster: cycle/select any of the 12 riders'],
    'character_select_zeno': ['C++ CharacterSelect select "Zeno" (roster #12) signature stinger'],
    'vehicle_electric_hum': ['gear motorcycle_ebike (Volt, Blaze, Talia, Chrom, Inferno) rolling loop, rate = speed'],
    'cyberboard_hover_loop': ['gear cyber_board (Vex, Chrom) rolling/hover loop, rate = speed'],
    'vehicle_boost_rev': ['boost while on motorcycle_ebike / cyber_board'],
    'broomstaff_whoosh': ['gear broomstaff (Witch) jump / air glide'],
    'grind_shoe_spark': ['GRIND_START with gear grind_shoes (Talia)'],
    'lightning_aura_crackle': ['VFX socket lightning aura (Blaze, Talia, Inferno, Zeno) activation / signature trick'],
    'flame_aura_whoosh': ['VFX socket flame aura (Inferno) activation / signature trick'],
}

def write_manifest(report):
    assets = []
    order = list(SFX) + list(THEMES) + list(AMBIENT)
    for k in order:
        r = report.get(k)
        if not r: continue
        a = dict(id=k, category=r['category'], bus='sfx' if r['category'] == 'sfx' else r['category'],
                 path=r['wav'], oggPath=r.get('ogg'), loop=r['loop'], volume=r.get('volume', 0.8),
                 pitchVariance=r.get('pitchVariance', 0.0), cooldownMs=r.get('cooldownMs', 0),
                 durationSec=r['durationSec'], frames=r['frames'], sampleRate=r['sampleRate'], channels=r['channels'],
                 bitDepth=16, proceduralPreset=k, triggers=HOOKS.get(k, []))
        if 'bpm' in r: a.update(bpm=r['bpm'], bars=r['bars'], musicState=k.replace('theme_', ''))
        a['bytesWav'] = os.path.getsize(os.path.join(ROOT, r['wav']))
        if r.get('ogg'): a['bytesOgg'] = os.path.getsize(os.path.join(ROOT, r['ogg']))
        assets.append(a)
    man = dict(name='CyberSkate Audio Manifest', version='1.0.0', owner='Audio Director (Pod 2: Assets)',
               generator='assets/audio/generate_audio.py', engine='assets/audio/CyberSkateAudio.js',
               basePath='assets/audio/', format=dict(container='wav', codec='pcm_s16le', sampleRate=SR,
               peakDbfs=PEAK_DBFS, webAlt='ogg/vorbis q5'),
               buses=dict(master=0.9, sfx=0.85, music=0.55, ambient=0.45),
               musicStates=dict(menu='theme_menu', downtown='theme_downtown', harbor='theme_harbor',
                                industrial='theme_industrial', rooftops='theme_rooftops', chase='theme_chase'),
               districts=dict(
                   downtown=dict(name='Neon Downtown', music='theme_downtown', ambient='ambient_downtown_loop', rollSurface='wet_roll_loop', railSurface='grind_loop', props=['monorail_pass']),
                   harbor=dict(name='Harbor District', music='theme_harbor', ambient='ambient_harbor_loop', rollSurface='board_roll_loop', railSurface='grind_loop', props=[]),
                   industrial=dict(name='Industrial Zone', music='theme_industrial', ambient='ambient_industrial_loop', rollSurface='board_roll_loop', railSurface='grind_pipeline_loop', props=['steam_vent']),
                   rooftops=dict(name='Rooftops District', music='theme_rooftops', ambient='ambient_rooftops_loop', rollSurface='board_roll_loop', railSurface='grind_cable_loop', props=['air_whoosh']),
                   nightmarket=dict(name='Night-Market Lot (WebDemo start)', music='theme_downtown', ambient='ambient_nightmarket_loop', rollSurface='board_roll_loop', railSurface='grind_loop', props=[])),
               characterStingers=dict(default='character_select', zeno='character_select_zeno'),
               gearLoops=dict(skateboard='board_roll_loop', inline_skates='blades_roll_loop', grind_shoes='blades_roll_loop',
                   cyber_board='cyberboard_hover_loop', motorcycle_ebike='vehicle_electric_hum', broomstaff='cyberboard_hover_loop'),
               cueAliases=dict(roll_loop='board_roll_loop', jump_ollie='jump', land_clean='land', land_heavy='land_heavy',
                   grind_metal_loop='grind_loop', grind_concrete_loop='grind_concrete_loop', trick_flip_whoosh='trick_flip',
                   boost_burst='boost', spray_can_shake='spray_can_shake', spray_hiss_loop='graffiti_spray_loop',
                   tag_complete_chime='graffiti_tag_complete', bail_impact='bail'),
               eventSource='code/Game/Gameplay/GameplayEvents.h (Ev::*) -> CyberSkateAudio.EVENT_MAP / AUDIO_SPEC.md',
               fxAliases=dict(jump='jump', land='land', bail='bail', boost='boost', spark='rail_spark'),
               assets=assets)
    with open(os.path.join(ROOT, 'audio-manifest.json'), 'w') as f:
        json.dump(man, f, indent=2)
    return man

def ffmpeg_ogg(wav_path):
    ogg = wav_path[:-4] + '.ogg'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav_path, '-c:a', 'libvorbis', '-q:a', '5', ogg], check=True)
    return ogg

def main():
    args = sys.argv[1:]
    make_ogg = '--no-ogg' not in args and shutil.which('ffmpeg') is not None
    only = None
    if '--only' in args: only = set(args[args.index('--only') + 1].split(','))
    jobs = []
    for k, (fn, loop, extra) in SFX.items(): jobs.append((k, 'sfx', lambda r, fn=fn: fn(r), loop, extra))
    for k, spec in THEMES.items(): jobs.append((k, 'music', lambda r, s=spec: music_theme(r, s), True, dict(volume=0.7, bpm=spec['bpm'], bars=spec['bars'])))
    for k, (fn, extra) in AMBIENT.items(): jobs.append((k, 'ambient', fn, True, extra))
    rp = os.path.join(ROOT, '_render_report.json')
    report = json.load(open(rp)) if (only and os.path.exists(rp)) else {}
    for k, cat, fn, loop, extra in jobs:
        if only and k not in only: continue
        rng = rng_for(k)
        x = fn(rng)
        path = os.path.join(ROOT, cat, k + '.wav')
        frames, ch = write_wav(path, x)
        rec = dict(id=k, category=cat, loop=loop, frames=frames, channels=ch, sampleRate=SR,
                   durationSec=round(frames / SR, 6), wav=os.path.relpath(path, ROOT), **extra)
        if make_ogg: rec['ogg'] = os.path.relpath(ffmpeg_ogg(path), ROOT)
        report[k] = rec
        print(f"{cat:8s} {k:24s} {frames/SR:7.3f}s ch={ch}")
    with open(rp, 'w') as f:
        json.dump(report, f, indent=1)
    man = write_manifest(report)
    print(f"manifest: {len(man['assets'])} assets -> audio-manifest.json")

if __name__ == '__main__':
    main()
