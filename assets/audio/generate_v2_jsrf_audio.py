#!/usr/bin/env python3
"""Deterministic CyberSkate v2.0 JSRF-depth SFX and four atmosphere beds.

Run with PYTHONDONTWRITEBYTECODE=1 python3 assets/audio/generate_v2_jsrf_audio.py
Add --mirror-unity to copy only these eighteen files into Unity StreamingAssets.
Add --ui-only to generate only the seven UI, wardrobe, and creator SFX.
"""
import argparse
import hashlib
import json
import re
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

SR = 44100
TAU = 2.0 * np.pi
ROOT = Path(__file__).resolve().parents[2]
GODOT = ROOT / "godot/assets/audio"
UNITY = ROOT / "unity/Assets/StreamingAssets/audio"
rng = np.random.default_rng(20261226)


def timeline(duration):
    return np.arange(int(round(duration * SR)), dtype=np.float64) / SR


def unit(x):
    return x / max(float(np.max(np.abs(x))), 1e-12)


def noise(n, low, high, slope=0.0):
    """Circular FFT noise, band-limited and normalized to unit RMS."""
    f = np.fft.rfftfreq(n, 1.0 / SR)
    spec = np.fft.rfft(rng.standard_normal(n))
    hp = 1.0 / np.sqrt(1.0 + (low / np.maximum(f, 1e-6)) ** 8)
    lp = 1.0 / np.sqrt(1.0 + (f / high) ** 8)
    color = (np.maximum(f, 40.0) / 500.0) ** (-slope / 2.0)
    y = np.fft.irfft(spec * hp * lp * color, n=n)
    y -= np.mean(y)
    return y / max(float(np.sqrt(np.mean(y * y))), 1e-12)


def add(dst, src, start, gain=1.0, wrap=False):
    i = int(round(start * SR))
    if wrap:
        idx = (np.arange(len(src)) + i) % len(dst)
        np.add.at(dst, idx, src * gain)
    elif i < len(dst):
        count = min(len(src), len(dst) - i)
        dst[i:i + count] += src[:count] * gain


def env(t, attack=0.003, decay=0.15):
    return np.minimum(t / attack, 1.0) * np.exp(-t / decay)


def midi(note):
    return 440.0 * 2.0 ** ((note - 69) / 12.0)


def kick(duration=0.22, low=48.0):
    t = timeline(duration)
    phase = TAU * (low * t + 115.0 * 0.025 * (1.0 - np.exp(-t / 0.025)))
    return np.sin(phase) * env(t, 0.0015, duration / 3.5)


def synth(note, duration, bright=1.0, brass=False):
    t = timeline(duration)
    f = midi(note)
    y = np.zeros_like(t)
    for detune in (-0.0035, 0.0035):
        for h in range(1, 13):
            if f * h > 16000:
                break
            if brass:
                opening = 1.5 + 7.0 * np.minimum(t / 0.045, 1.0) * np.exp(-t / 0.7)
                amp = np.exp(-(h - 1) / opening) / h ** 0.8
            else:
                amp = np.exp(-(h - 1) / (1.4 + bright * 2.8 * np.exp(-t / 0.12))) / h
            y += amp * np.sin(TAU * f * (1.0 + detune) * h * t)
    if brass:
        e = np.minimum(t / 0.018, 1.0) * (0.72 + 0.28 * np.exp(-t / 0.12))
    else:
        e = env(t, 0.002, max(0.09, duration * 0.38))
    release = min(0.06, duration * 0.3)
    e *= np.clip((duration - t) / release, 0.0, 1.0)
    return unit(y * e)


def bell(note, duration):
    t = timeline(duration)
    f = midi(note)
    y = (np.sin(TAU * f * t) + 0.35 * np.sin(TAU * f * 2.01 * t) * np.exp(-t / 0.08)
         + 0.16 * np.sin(TAU * f * 3.98 * t) * np.exp(-t / 0.04))
    return y * env(t, 0.001, duration / 3.2) * np.clip((duration - t) / 0.03, 0, 1)


def burst(duration, low, high, decay):
    t = timeline(duration)
    return unit(noise(len(t), low, high)) * env(t, 0.001, decay)


def spray_can_rattle():
    y = np.zeros(len(timeline(0.65)))
    for k, start in enumerate((0.015, 0.165, 0.310, 0.455)):
        for j, offset in enumerate((0.0, 0.018, 0.039)):
            t = timeline(0.11)
            metal = np.zeros_like(t)
            for h, f in enumerate((1870, 2930, 4170, 5630, 7210)):
                metal += np.sin(TAU * f * (1 + 0.012 * k) * t + h * 0.4) * np.exp(-t / (0.025 - h * 0.003)) / (1 + h * 0.45)
            metal *= np.minimum(t / 0.0007, 1.0)
            metal += 0.35 * burst(0.11, 1500, 10000, 0.012)
            add(y, metal, start + offset, (1.0, 0.55, 0.32)[j] * (1.0 - 0.06 * k))
        t = timeline(0.12)
        shake = noise(len(t), 700, 4500) * np.sin(np.pi * t / 0.12) ** 2
        add(y, unit(shake), max(0, start - 0.01), 0.18)
    return y


def pole_spiral_loop():
    d = 2.0
    t = timeline(d)
    spin = 0.5 - 0.5 * np.cos(TAU * 2.0 * t / d * 2.0)
    hum = np.zeros_like(t)
    for h, a in enumerate((1.0, 0.65, 0.42, 0.28, 0.18, 0.10), 1):
        hum += a * np.sin(TAU * 120.0 * h * t + 0.35 * np.sin(TAU * 2.0 * t))
    electric = 0.22 * np.sin(TAU * 960 * t + 1.2 * np.sin(TAU * 4 * t))
    air = 0.55 * noise(len(t), 250, 1200) + 0.35 * noise(len(t), 1200, 4200) * spin
    return 0.22 * hum * (0.75 + 0.25 * spin) + electric * (0.5 + 0.5 * spin) + 0.65 * air * (0.45 + 0.55 * spin)


def combo(step):
    duration = (0.36, 0.42, 0.78)[step - 1]
    y = np.zeros(len(timeline(duration)))
    root = (64, 71, 76)[step - 1]  # E4 -> B4 (fifth) -> E5 (octave)
    add(y, kick(0.18, 55 + step * 4), 0, 0.65)
    add(y, burst(0.07, 1800, 9000, 0.018), 0, 0.25 + 0.08 * step)
    add(y, synth(root, duration, bright=0.65 + 0.4 * step), 0, 0.65)
    add(y, synth(root - 12, duration * 0.7, bright=0.5), 0, 0.28)
    if step == 2:
        add(y, synth(root + 4, 0.30, bright=1.3), 0.065, 0.30)
        add(y, bell(root + 12, 0.28), 0.065, 0.16)
    if step == 3:
        for i, interval in enumerate((0, 4, 7, 11, 14)):
            add(y, synth(root + interval, duration - i * 0.025, bright=1.5), i * 0.025, 0.25)
        for i, interval in enumerate((12, 16, 19, 23, 24)):
            add(y, bell(root + interval, 0.36), 0.10 + i * 0.065, 0.16)
    return y


def grind_boost_burst():
    d = 0.45
    t = timeline(d)
    y = np.zeros_like(t)
    for i, start in enumerate((0.0, 0.055, 0.110)):
        add(y, burst(0.05, 2800, 11000, 0.014), start, 0.35 + 0.12 * i)
        st = timeline(0.05)
        zap = np.sin(TAU * (700 + 250 * i) * st + 2.0 * np.sin(TAU * 90 * st)) * env(st, 0.001, 0.02)
        add(y, zap, start, 0.25)
    add(y, kick(0.28, 46), 0.16, 1.0)
    st = timeline(0.29)
    phase = TAU * (180 * st + 0.5 * 1500 / 0.29 * st ** 2)
    turbo = (np.sin(phase) + 0.4 * np.sin(2 * phase)) * np.sin(np.pi * st / 0.29) ** 1.2
    air = noise(len(st), 600, 7500) * 0.35 * np.sin(np.pi * st / 0.29)
    add(y, turbo * 0.45 + air, 0.16)
    return y


def challenge_sting():
    d = 1.4
    y = np.zeros(len(timeline(d)))
    hits = (
        (0.000, 0.13, (64, 67, 71, 74)),
        (0.180, 0.11, (67, 71, 74, 77)),
        (0.300, 0.13, (69, 73, 76, 79)),
        (0.480, 0.88, (71, 75, 78, 81, 85)),
    )
    for start, length, chord in hits:
        for note in chord:
            add(y, synth(note, length, brass=True), start, 0.22)
        add(y, synth(chord[0] - 24, min(length, 0.5), bright=0.8), start, 0.42)
        add(y, kick(0.22), start, 0.48)
        add(y, burst(0.12, 1200, 8000, 0.035), start, 0.22)
    for i, note in enumerate((83, 87, 90, 93)):
        add(y, bell(note, 0.40), 0.62 + i * 0.09, 0.10)
    return y


def periodic_pulse(t, center, width, duration):
    delta = (t - center + duration / 2) % duration - duration / 2
    return np.exp(-0.5 * (delta / width) ** 2)


def stereo(rng_channels):
    return np.stack(rng_channels, axis=1)


def broad_daylight():
    d = 12.0
    t = timeline(d)
    n = len(t)
    out = np.zeros((n, 2))
    common = noise(n, 100, 1800, 0.8)
    for c in range(2):
        breeze = 0.75 + 0.18 * np.sin(TAU * t / d + c * 0.8) + 0.07 * np.sin(TAU * 3 * t / d)
        out[:, c] = (0.55 * common + 0.45 * noise(n, 120, 2200, 0.7)) * breeze
        out[:, c] += 0.18 * noise(n, 2500, 8500) * (0.7 + 0.3 * np.sin(TAU * 2 * t / d + c))
        for f in (1568.0, 2093.0 + 1 / 12, 2637.0):
            f = round(f * d) / d
            out[:, c] += 0.035 * np.sin(TAU * f * t + c * 1.3) * (0.6 + 0.4 * np.sin(TAU * 2 * t / d + f))
    # Soft distant bird-like chirps, wrapped across the loop boundary.
    for k, start in enumerate((1.1, 1.35, 4.8, 7.6, 7.82, 10.6)):
        ct = timeline(0.16)
        f0 = 2300 + 170 * (k % 3)
        phase = TAU * (f0 * ct + 900 * ct ** 2)
        chirp = np.sin(phase) * np.sin(np.pi * ct / 0.16) ** 2
        pan = 0.3 + 0.4 * ((k % 2))
        add(out[:, 0], chirp, start, 0.10 * (1 - pan), wrap=True)
        add(out[:, 1], chirp, start, 0.10 * pan, wrap=True)
    return out


def sunset():
    d = 12.0
    t = timeline(d)
    n = len(t)
    out = np.zeros((n, 2))
    for c in range(2):
        waves = 0.55 + 0.25 * np.sin(TAU * 2 * t / d - 0.4 * c) + 0.12 * np.sin(TAU * 3 * t / d + 1.0)
        out[:, c] = 0.65 * noise(n, 70, 850, 1.0) * (0.8 + 0.15 * np.sin(TAU * t / d + c))
        out[:, c] += 0.48 * noise(n, 300, 2600, 0.8) * waves
        out[:, c] += 0.16 * noise(n, 2600, 5500) * waves ** 2
        dock = 0.16 * np.sin(TAU * 82 * t + c * 0.4) + 0.10 * np.sin(TAU * 123 * t + c)
        out[:, c] += dock * (0.65 + 0.25 * np.sin(TAU * 2 * t / d))
    for k, start in enumerate((0.8, 2.7, 3.1, 5.5, 6.9, 8.8, 11.4)):
        ct = timeline(0.35)
        f = 280 + 35 * (k % 4)
        lap = np.sin(TAU * (f * ct + 180 * ct ** 2)) * np.sin(np.pi * ct / 0.35) ** 2
        add(out[:, k % 2], lap, start, 0.13, wrap=True)
        add(out[:, 1 - k % 2], lap, start + 0.012, 0.07, wrap=True)
    return out


def night_time():
    d = 12.0
    t = timeline(d)
    n = len(t)
    out = np.zeros((n, 2))
    passing = periodic_pulse(t, 6.0, 1.8, d)
    for c in range(2):
        hum = (0.20 * np.sin(TAU * 120 * t + c * 0.2)
               + 0.12 * np.sin(TAU * 180 * t + c * 0.5)
               + 0.08 * np.sin(TAU * 240 * t)
               + 0.035 * np.sin(TAU * 360 * t + c))
        hum *= 0.85 + 0.15 * np.sin(TAU * 3 * t / d + c)
        out[:, c] = hum + 0.55 * noise(n, 60, 700, 1.0)
        out[:, c] += 0.38 * noise(n, 1200, 6500, 0.4) * (0.85 + 0.1 * np.sin(TAU * 2 * t / d + c))
        side = 0.5 + (0.35 if c else -0.35) * np.tanh(((t - 6.0) / 2.0))
        # Keep the moving monorail envelope periodic; the pulse itself vanishes at the seam.
        monorail = noise(n, 150, 1100, 0.6) * 0.55 + 0.15 * np.sin(TAU * 220 * t)
        out[:, c] += monorail * passing * side
    return out


def nightclub():
    d = 12.0  # 24 beats at 120 BPM
    t = timeline(d)
    n = len(t)
    out = np.zeros((n, 2))
    pulse = np.zeros(n)
    for beat in range(24):
        kt = timeline(0.48)
        # Muffled sub kick; both ends of each pulse are tapered.
        phase = TAU * (48 * kt + 28 * 0.035 * (1 - np.exp(-kt / 0.035)))
        p = np.sin(phase) * np.sin(np.pi * np.minimum(kt / 0.48, 1.0)) ** 0.7 * np.exp(-kt / 0.20)
        add(pulse, p, beat * 0.5, 1.0 if beat % 4 == 0 else 0.78, wrap=True)
        if beat % 2 == 1:
            add(pulse, 0.12 * burst(0.18, 180, 650, 0.045) * np.sin(np.pi * timeline(0.18) / 0.18), beat * 0.5, wrap=True)
    for c in range(2):
        room = 0.38 * noise(n, 80, 550, 1.0) + 0.10 * noise(n, 550, 1600)
        room *= 0.85 + 0.12 * np.sin(TAU * 2 * t / d + c)
        neon = 0.07 * np.sin(TAU * 120 * t + c * 0.7) + 0.035 * np.sin(TAU * 240 * t + c)
        out[:, c] = 0.65 * pulse + room + neon
    return out


def db(x):
    return float(20 * np.log10(max(float(x), 1e-12)))


def decode(path):
    p = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-acodec", "pcm_f32le", "-"],
                       check=True, stdout=subprocess.PIPE)
    return np.frombuffer(p.stdout, dtype="<f4").astype(np.float64)


def loudness(path):
    p = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af",
                        "ebur128=peak=true", "-f", "null", "-"],
                       check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    values = re.findall(r"I:\s*(-?[\d.]+) LUFS", p.stderr)
    if not values:
        raise RuntimeError("Could not measure loudness: " + str(path))
    return float(values[-1])


def write_wav(path, y):
    y = np.asarray(y)
    channels = 1 if y.ndim == 1 else y.shape[1]
    pcm = np.rint(np.clip(y, -1, 1) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def encode_ogg(path, y):
    raw = np.asarray(y, dtype="<f4").tobytes()
    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "pipe:0",
        "-c:a", "libvorbis", "-q:a", "5", "-fflags", "+bitexact",
        "-flags:a", "+bitexact", "-map_metadata", "-1", str(path),
    ], input=raw, check=True)


def finish_sfx(y, looping=False):
    y = np.asarray(y, dtype=np.float64).copy()
    y -= np.mean(y)
    if not looping:
        a = int(0.001 * SR)
        b = int(0.025 * SR)
        y[:a] *= np.linspace(0, 1, a)
        y[-b:] *= np.linspace(1, 0, b)
    y = unit(y)
    return y * 10 ** (-1.25 / 20)


# --- v2.0 UI, wardrobe, and creator SFX (§7C–§7E) ----------------------------
# Generated after the original eleven assets with an independent random seed.

def latch(duration=0.045, base=1250.0):
    t = timeline(duration)
    metal = np.zeros_like(t)
    for h, (ratio, amp) in enumerate(((1.0, 1.0), (1.73, 0.65), (2.61, 0.42), (3.87, 0.23))):
        metal += amp * np.sin(TAU * base * ratio * t) * np.exp(-t / (0.012 - h * 0.0018))
    metal *= np.minimum(t / 0.0006, 1.0)
    return unit(metal + 0.65 * burst(duration, 1200, 10000, 0.008))


def ui_equip():
    y = np.zeros(len(timeline(0.32)))
    add(y, latch(0.045, 980), 0.0, 0.65)
    add(y, latch(0.045, 1560), 0.032, 0.85)
    add(y, kick(0.08, 110), 0.030, 0.35)
    add(y, synth(76, 0.13, bright=1.1), 0.048, 0.48)
    add(y, synth(79, 0.13, bright=1.1), 0.095, 0.43)
    add(y, synth(84, 0.178, bright=1.3), 0.142, 0.58)
    add(y, synth(88, 0.178, bright=0.8), 0.142, 0.22)
    add(y, bell(91, 0.15), 0.155, 0.13)
    return y


def ui_swatch():
    d = 0.16
    t = timeline(d)
    phase = TAU * (1046.5 * t + 520.0 * 0.012 * (1.0 - np.exp(-t / 0.012)))
    pop = np.sin(phase) * env(t, 0.001, 0.032)
    sheen = (0.32 * np.sin(2.0 * phase) + 0.20 * np.sin(3.0 * phase)
             + 0.12 * np.sin(4.0 * phase)) * env(t, 0.0015, 0.045)
    y = pop + sheen
    add(y, burst(0.025, 3000, 11000, 0.005), 0.0, 0.30)
    return y


def ui_dialogue_blip():
    d = 0.09
    t = timeline(d)
    # A rounded, vowel-like syllable; the fundamental stays near E5 for pitch variation.
    f0 = midi(76)
    phase = TAU * (f0 * t + 65.0 * 0.018 * (1.0 - np.exp(-t / 0.018)))
    y = np.zeros_like(t)
    for h in range(1, 9):
        f = f0 * h
        formant = (0.30 / h
                   + 0.85 * np.exp(-0.5 * ((f - 750.0) / 320.0) ** 2)
                   + 0.55 * np.exp(-0.5 * ((f - 1900.0) / 550.0) ** 2))
        y += formant * np.sin(h * phase) / (1.0 + 0.12 * h)
    e = np.minimum(t / 0.005, 1.0) * np.clip((d - t) / 0.025, 0.0, 1.0)
    return y * e * (0.85 + 0.15 * np.exp(-t / 0.025))


def crew_recruit_fanfare():
    d = 1.65
    y = np.zeros(len(timeline(d)))
    # Syncopated C major arpeggio, with offbeat brass chord answers.
    arp = (
        (0.000, 72), (0.105, 76), (0.210, 79), (0.315, 84),
        (0.420, 81), (0.525, 84), (0.630, 86),
    )
    for start, note in arp:
        add(y, synth(note, 0.15, brass=True), start, 0.43)
        add(y, synth(note - 12, 0.12, bright=0.8), start, 0.16)
    for start, length, chord in (
        (0.000, 0.10, (60, 64, 67, 71)),
        (0.265, 0.12, (65, 69, 72, 76)),
        (0.475, 0.10, (67, 71, 74, 77)),
        (0.760, 0.89, (60, 64, 67, 71, 74, 79, 84)),
    ):
        for note in chord:
            add(y, synth(note, length, brass=True), start, 0.16)
    for start, note, length in (
        (0.000, 48, 0.20), (0.265, 53, 0.18),
        (0.475, 55, 0.20), (0.760, 48, 0.65),
    ):
        add(y, synth(note, length, bright=0.8), start, 0.40)
        add(y, kick(0.20, 52), start, 0.42)
    for i in range(8):
        add(y, burst(0.045, 4500, 12000, 0.012), i * 0.105, 0.10 if i % 2 else 0.06)
    for start in (0.315, 0.760):
        add(y, burst(0.16, 1000, 8500, 0.045), start, 0.24)
    for i, note in enumerate((84, 88, 91, 95, 96)):
        start = 0.79 + i * 0.105
        add(y, bell(note, d - start), start, 0.17)
    # Let the final chord settle naturally.
    t = timeline(d)
    y *= np.where(t > 1.05, np.exp(-(t - 1.05) / 0.38), 1.0)
    return y


def graffiti_stamp():
    y = np.zeros(len(timeline(0.55)))
    add(y, kick(0.24, 62), 0.0, 1.0)
    t = timeline(0.13)
    body = np.sin(TAU * 185 * t) * env(t, 0.001, 0.035)
    add(y, body, 0.0, 0.45)
    add(y, burst(0.10, 350, 4500, 0.022), 0.0, 0.65)
    st = timeline(0.19)
    aerosol = noise(len(st), 2200, 11500)
    aerosol = unit(aerosol) * np.minimum(st / 0.012, 1.0) * np.clip((0.19 - st) / 0.07, 0.0, 1.0)
    aerosol *= 0.85 + 0.15 * np.sin(TAU * 38 * st)
    add(y, aerosol, 0.055, 0.43)
    add(y, bell(88, 0.34), 0.205, 0.40)
    add(y, bell(95, 0.29), 0.255, 0.30)
    add(y, synth(91, 0.25, bright=1.2), 0.205, 0.16)
    return y


def stage_snap():
    y = np.zeros(len(timeline(0.22)))
    for i, start in enumerate((0.0, 0.022, 0.041)):
        add(y, latch(0.025, 1800 + 220 * i), start, 0.25 + 0.10 * i)
    t = timeline(0.158)
    # Magnetic pull rises into the final lock.
    phase = TAU * (180.0 * t + 0.5 * (900.0 / 0.158) * t ** 2)
    magnet = np.sin(phase) * np.sin(np.pi * t / 0.158) ** 2
    add(y, magnet[:int(0.062 * SR)], 0.0, 0.22)
    add(y, latch(0.06, 1120), 0.060, 0.90)
    lt = timeline(0.16)
    resonance = (np.sin(TAU * 1320 * lt) + 0.45 * np.sin(TAU * 2640 * lt)
                 + 0.22 * np.sin(TAU * 3960 * lt)) * env(lt, 0.001, 0.043)
    add(y, resonance, 0.060, 0.48)
    add(y, kick(0.10, 125), 0.060, 0.35)
    return y


def stage_delete():
    d = 0.34
    t = timeline(d)
    u = t / d
    # A quick swell, followed by a descending digital sweep and a tight cutoff.
    bands = (
        (noise(len(t), 300, 1100), 0.15),
        (noise(len(t), 1000, 2800), 0.42),
        (noise(len(t), 2600, 6500), 0.68),
        (noise(len(t), 6000, 12000), 0.90),
    )
    y = np.zeros_like(t)
    center = 0.95 - 0.80 * u
    for band, c in bands:
        y += 0.30 * band * np.exp(-0.5 * ((center - c) / 0.23) ** 2)
    # Integrated exponential frequency sweep from 1800 Hz down to 180 Hz.
    f_start, f_end = 1800.0, 180.0
    k = np.log(f_end / f_start)
    phase = TAU * f_start * d / k * (np.exp(k * u) - 1.0)
    tone = np.sin(phase + 1.1 * np.sin(TAU * 73.0 * t)) + 0.25 * np.sin(2.0 * phase)
    swell = np.sin(np.pi * np.minimum(u / 0.30, 1.0) * 0.5) ** 2
    tail = np.clip((1.0 - u) / 0.70, 0.0, 1.0) ** 1.5
    gate = 0.82 + 0.18 * np.cos(TAU * 48.0 * t)
    y = (y + 0.42 * tone) * swell * tail * gate
    add(y, burst(0.035, 1800, 9000, 0.008), 0.0, 0.18)
    return y


UI_CREATOR_SFX = {
    "ui_equip": ui_equip,
    "ui_swatch": ui_swatch,
    "ui_dialogue_blip": ui_dialogue_blip,
    "crew_recruit_fanfare": crew_recruit_fanfare,
    "graffiti_stamp": graffiti_stamp,
    "stage_snap": stage_snap,
    "stage_delete": stage_delete,
}


def generate_ui_creator():
    global rng
    previous = rng
    rng = np.random.default_rng(2026122609)
    files = []
    try:
        for name, fn in UI_CREATOR_SFX.items():
            y = np.asarray(fn(), dtype=np.float64).copy()
            y -= np.mean(y)
            a = int(0.001 * SR)
            b = int(min(0.025, len(y) / SR * 0.12) * SR)
            y[:a] *= np.linspace(0, 1, a)
            y[-b:] *= np.linspace(1, 0, b)
            y = unit(y) * 10 ** (-1.25 / 20)
            path = GODOT / "sfx" / (name + ".wav")
            write_wav(path, y)
            files.append(path)
    finally:
        rng = previous
    return files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mirror-unity", action="store_true")
    parser.add_argument("--ui-only", action="store_true", help="generate only the seven UI, wardrobe, and creator SFX")
    args = parser.parse_args()
    (GODOT / "sfx").mkdir(parents=True, exist_ok=True)
    (GODOT / "ambient").mkdir(parents=True, exist_ok=True)
    sfx = {
        "spray_can_rattle": spray_can_rattle,
        "pole_spiral_loop": pole_spiral_loop,
        "trick_combo_hit_1": lambda: combo(1),
        "trick_combo_hit_2": lambda: combo(2),
        "trick_combo_hit_3": lambda: combo(3),
        "grind_boost_burst": grind_boost_burst,
        "challenge_sting": challenge_sting,
    }
    ambient = {
        "amb_broad_daylight": broad_daylight,
        "amb_sunset": sunset,
        "amb_night_time": night_time,
        "amb_nightclub": nightclub,
    }
    files = []
    if args.ui_only:
        sfx = {}
        ambient = {}
    for name, fn in sfx.items():
        path = GODOT / "sfx" / (name + ".wav")
        write_wav(path, finish_sfx(fn(), looping=name == "pole_spiral_loop"))
        files.append(path)
    for name, fn in ambient.items():
        path = GODOT / "ambient" / (name + ".ogg")
        y = fn()
        y -= np.mean(y, axis=0)
        y = unit(y)
        # Limit crest factor gently while retaining a natural, periodic waveform.
        crest = db(np.max(np.abs(y))) - db(np.sqrt(np.mean(y ** 2)))
        if crest > 10.5:
            drive = 1.6
            y = unit(np.tanh(y * drive * 2.0))
        with tempfile.TemporaryDirectory(prefix="cyberskate-v2-") as tmp:
            probe = Path(tmp) / "probe.wav"
            write_wav(probe, y * 0.25)
            measured = loudness(probe)
        gain = 0.25 * 10 ** ((-16.0 - measured) / 20)
        y *= gain
        if np.max(np.abs(y)) > 10 ** (-6.0 / 20):
            # Soft ceiling only for occasional peaks.
            ceiling = 10 ** (-6.2 / 20)
            knee = ceiling * 0.8
            mag = np.abs(y)
            over = mag > knee
            y[over] = np.sign(y[over]) * (knee + (ceiling - knee) * np.tanh((mag[over] - knee) / (ceiling - knee)))
        encode_ogg(path, y)
        files.append(path)

    files.extend(generate_ui_creator())

    report = []
    for path in files:
        rel = path.relative_to(GODOT)
        if args.mirror_unity:
            dest = UNITY / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, dest)
        x = decode(path)
        item = {
            "path": str(rel),
            "peak_dbfs": round(db(np.max(np.abs(x))), 2),
            "rms_dbfs": round(db(np.sqrt(np.mean(x ** 2))), 2),
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        }
        if path.suffix == ".ogg":
            item["lufs"] = loudness(path)
        report.append(item)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
