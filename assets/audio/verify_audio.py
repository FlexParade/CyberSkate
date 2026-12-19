#!/usr/bin/env python3
"""Verify CyberSkate audio assets + manifest + JS engine syntax. Exit 1 on any failure."""
import json, os, sys, wave, subprocess, shutil
import numpy as np
ROOT = os.path.dirname(os.path.abspath(__file__))
fails = []
man = json.load(open(os.path.join(ROOT, 'audio-manifest.json')))
rows = []
for a in man['assets']:
    p = os.path.join(ROOT, a['path'])
    if not os.path.exists(p): fails.append(f"missing {a['path']}"); continue
    with open(p, 'rb') as f: hdr = f.read(12)
    if hdr[:4] != b'RIFF' or hdr[8:12] != b'WAVE': fails.append(f"bad header {a['path']}")
    w = wave.open(p)
    if w.getsampwidth() != 2 or w.getframerate() != a['sampleRate'] or w.getnchannels() != a['channels']:
        fails.append(f"format mismatch {a['id']}")
    frames = w.getnframes()
    x = np.frombuffer(w.readframes(frames), '<i2').astype(np.float64) / 32768.0
    peak = float(np.abs(x).max()); rms = float(np.sqrt(np.mean(x ** 2)))
    clipped = int(np.sum(np.abs(x) >= 32767 / 32768.0))
    dur = frames / w.getframerate()
    if frames != a['frames'] or abs(dur - a['durationSec']) > 1e-5: fails.append(f"duration mismatch {a['id']}")
    if rms <= 1e-4: fails.append(f"silent {a['id']}")
    if peak > 1.0 or clipped: fails.append(f"clipping {a['id']}")
    if a.get('oggPath') and not os.path.exists(os.path.join(ROOT, a['oggPath'])): fails.append(f"missing {a['oggPath']}")
    rows.append((a['id'], a['category'], dur, a['channels'], 20 * np.log10(peak), 20 * np.log10(rms), os.path.getsize(p)))
for r in rows: print(f"OK {r[0]:24s} {r[1]:7s} {r[2]:7.3f}s ch={r[3]} peak={r[4]:5.2f}dBFS rms={r[5]:6.1f}dBFS {r[6]/1024:7.1f}KiB")
ids = [a['id'] for a in man['assets']]
if len(ids) != len(set(ids)): fails.append('duplicate ids')
node = shutil.which('node')
if node:
    import tempfile
    tmp = os.path.join(tempfile.mkdtemp(), 'CyberSkateAudio.mjs')
    shutil.copy(os.path.join(ROOT, 'CyberSkateAudio.js'), tmp)
    r = subprocess.run([node, '--check', tmp], capture_output=True, text=True)
    print('node --check CyberSkateAudio.js:', 'OK' if r.returncode == 0 else r.stderr)
    if r.returncode: fails.append('js syntax')
    js = open(os.path.join(ROOT, 'CyberSkateAudio.js')).read()
    for i in ids:
        if f'{i}:' not in js and f'"{i}"' not in js: fails.append(f'js missing id {i}')
print(f"{len(rows)} assets checked, manifest JSON valid, {len(fails)} failures")
for f in fails: print('FAIL', f)
sys.exit(1 if fails else 0)
