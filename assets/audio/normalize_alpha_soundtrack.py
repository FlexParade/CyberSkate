#!/usr/bin/env python3
"""AD-6: normalize the user's 4 songs for the alpha soundtrack.
Two-pass EBU R128 loudnorm (I=-14 LUFS, TP=-1.5 dBTP, LRA=11) -> AAC 160k .m4a + Vorbis ~160k .ogg."""
import json, subprocess, os
A = "/home/box/agent-data/agents/16a4915e-ab5f-41e3-a5b5-bc2579a70253/attachments"
OUT = "/workspace/CyberSkate/assets/audio/music"
LN = "loudnorm=I=-14:TP=-1.5:LRA=11"
# Lossy encoders (AAC/Vorbis) can overshoot the true peak by ~0.5 dB; catch it so TP stays <= -1.5 dBTP.
LIMIT = ",alimiter=limit=0.70:attack=1:release=60:level=false:latency=true"
TRACKS = [
    ("a8b46c83f7b081c7f8af7f9b1781217b2a55f161ea861011efb3bc6616b2f61f.m4a", "alpha_01_all_i_need_is_one_night", "All I Need Is One Night"),
    ("677eac25b4fba5194ba239ca127eb575879a9c40fbd68164b9c2a43537f29a26.m4a", "alpha_02_untitled", "Untitled Track"),
    ("4e6fd5b09c7ace9f06f387494c24c139d77c0fe13e080548884ea541098d340a.m4a", "alpha_03_iceman", "Iceman"),
    ("8f08209ca74ed83a6d9bd23249ed8847af000148fc6ac9fe7d6a367f3fc088a2.m4a", "alpha_04_spankin", "Spankin"),
]
for src, name, title in TRACKS:
    s = os.path.join(A, src)
    p = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", s, "-map", "0:a:0", "-af", LN + ":print_format=json", "-f", "null", "-"],
                       capture_output=True, text=True)
    txt = p.stderr
    j = json.loads(txt[txt.rindex("{"):txt.rindex("}") + 1])
    f2 = (f"{LN}:measured_I={j['input_i']}:measured_TP={j['input_tp']}:measured_LRA={j['input_lra']}"
          f":measured_thresh={j['input_thresh']}:offset={j['target_offset']}:linear=true")
    print(f"== {name}: input I={j['input_i']} LUFS TP={j['input_tp']} dBTP LRA={j['input_lra']}")
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", s, "-map", "0:a:0", "-vn", "-sn",
                    "-af", f2 + LIMIT + ",aresample=48000", "-c:a", "aac", "-b:a", "160k", "-cutoff", "18000", "-ar", "48000", "-ac", "2",
                    "-map_metadata", "-1", "-metadata", f"title={title}", "-movflags", "+faststart", f"{OUT}/{name}.m4a"], check=True)
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", s, "-map", "0:a:0", "-vn", "-sn",
                    "-af", f2 + LIMIT + ",aresample=44100", "-c:a", "libvorbis", "-b:a", "160k", "-ar", "44100", "-ac", "2",
                    "-map_metadata", "-1", "-metadata", f"title={title}", f"{OUT}/{name}.ogg"], check=True)
