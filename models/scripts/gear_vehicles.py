"""gear_vehicles.py - cyber-motorcycles and the BMX-style e-bike on the
skeleton-spec.json `motorcycle` / `ebike` gear rigs (origin between wheel
contacts at Y=0, -Z forward). Wheels spin on wheel_front / wheel_rear.
"""
import numpy as np
import rig_spec
from mesh_prims import spline, q
from glb_builder import V, T, Rx, Rz, loft, tube, rounded_box, torus, wheel_x, cylinder, extrude
from gear_parts import GearRig
from outfit_parts import BOLT


def bike_wheel(r, name, outer, tire=0.06, spokes=0):
    p = r.P(name)
    rim = outer - tire
    r.add(name, torus(rim + tire * 0.45, tire * 0.55, 36, 12).xf(T(*p) @ Rz(np.pi / 2)), "tire")
    r.add(name, wheel_x(rim * 0.98, tire * 0.9, 24, hub=0.25).xf(T(*p)), "rim")
    r.add(name, torus(rim * 0.98, 0.009, 28, 6).xf(T(*p + V(0.032, 0, 0)) @ Rz(np.pi / 2)), "rimglow")
    r.add(name, torus(rim * 0.98, 0.009, 28, 6).xf(T(*p + V(-0.032, 0, 0)) @ Rz(np.pi / 2)), "rimglow")
    r.add(name, tube([p + V(-0.06, 0, 0), p + V(0.06, 0, 0)], 0.04, 12), "metal")
    for i in range(spokes):
        a = i * 2 * np.pi / spokes
        d = V(0, np.cos(a), np.sin(a))
        r.add(name, tube([p + d * 0.03, p + d * rim * 0.95], 0.004, 4, caps=False), "metal")


def body_loft(rows, n=14, sup=2.6):
    """Smooth fairing: spline-interpolated rows, superelliptic sections."""
    R = np.asarray(rows, float)
    R = np.array(spline(R, max(len(R), q(len(R) * 3, len(R)))))
    n = q(max(n, 20), 10)
    secs = []
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    c_, s_ = np.cos(a), np.sin(a)
    for z, cy, hw, hh in R:
        x = hw * np.sign(c_) * np.abs(c_) ** (2 / sup)
        y = cy + hh * np.sign(s_) * np.abs(s_) ** (2 / sup)
        secs.append(np.stack([x, y, np.full(n, z)], 1))
    return loft(secs)


def motorcycle(name, cfg, path):
    r = GearRig(name, "motorcycle", cfg)
    c = rig_spec.spec()["gearRigs"]["motorcycle"]["contacts"]
    for w in ("wheel_front", "wheel_rear"):
        bike_wheel(r, w, r.P(w)[1])  # outer radius = axle height -> tyre contact at Y=0
    rows = [(-0.66, 0.80, 0.07, 0.06), (-0.55, 0.78, 0.16, 0.12), (-0.3, 0.76, 0.2, 0.13), (-0.05, 0.72, 0.18, 0.12),
            (0.15, 0.74, 0.14, 0.07), (0.45, 0.8, 0.1, 0.05), (0.66, 0.84, 0.03, 0.02)]
    r.add("frame", body_loft(rows, 16), "body")
    r.add("frame", rounded_box((0.26, 0.26, 0.52), 0.05, center=V(0, 0.47, -0.08)), "dark")
    for sg in (-1, 1):
        r.add("frame", tube([V(sg * 0.19, 0.74, -0.5), V(sg * 0.2, 0.74, -0.2), V(sg * 0.17, 0.7, 0.05),
                             V(sg * 0.1, 0.8, 0.5)], 0.007, 6), "glow")
        r.add("frame", tube([V(sg * 0.135, 0.5, -0.32), V(sg * 0.135, 0.5, 0.15)], 0.006, 6), "glow")
    r.add("seat", rounded_box((0.24, 0.06, 0.44), 0.025, center=r.P("seat") + V(0, -0.015, 0.02)), "seat")
    f, wf = r.P("fork"), r.P("wheel_front")
    for sg in (-1, 1):
        r.add("fork", tube([f + V(sg * 0.085, 0.05, 0), wf + V(sg * 0.085, 0, 0)], 0.022, 10), "metal")
    hb, gl, gr = r.P("handlebar"), r.P("grip_l"), r.P("grip_r")
    r.add("handlebar", tube([gl - V(0.04, 0, 0), gl + V(0.1, -0.02, 0), hb, gr - V(0.1, 0.02, 0), gr + V(0.04, 0, 0)],
                            0.013, 8), "metal")
    for gname in ("grip_l", "grip_r"):
        p = r.P(gname)
        r.add(gname, tube([p - V(0.05, 0, 0), p + V(0.05, 0, 0)], 0.019, 10), "dark")
    r.add("fork", tube([f + V(0, 0.04, 0.02), hb + V(0, -0.01, 0)], 0.028, 10), "metal")
    r.add("fork", rounded_box((0.2, 0.05, 0.08), 0.02, center=f + V(0, 0.08, 0.0)), "body")
    r.add("fork", rounded_box((0.18, 0.08, 0.04), 0.02, center=f + V(0, 0.02, -0.12)), "headlight")
    r.add("frame", rounded_box((0.14, 0.03, 0.02), 0.01, center=V(0, 0.83, 0.66)), "tail")
    sa, wr = r.P("swingarm"), r.P("wheel_rear")
    for sg in (-1, 1):
        r.add("swingarm", tube([sa + V(sg * 0.09, 0, 0), wr + V(sg * 0.09, 0, 0)], 0.02, 8), "metal")
    for pg in ("peg_l", "peg_r"):
        p = r.P(pg)
        r.add(pg, tube([p - V(0.04, 0, 0), p + V(0.04, 0, 0)], 0.013, 8), "metal")
    k = r.P("kickstand")
    r.add("kickstand", tube([k, k + V(-0.08, -0.24, 0.05)], 0.01, 6), "metal")
    for deco in cfg.get("decals", []):
        for sg in (-1, 1):
            r.add("frame", extrude(deco, 0.003).xf(T(sg * 0.205, 0.74, -0.25) @ Rz(-sg * np.pi / 2)), "decal")
    return r.finish(path, {"gearClass": "motorcycle", "attach": "seat (socket_seat), hands grip_l/r, feet peg_l/r",
                           "origin": "between wheel contacts, Y=0", "seatHeight": c["seatHeight"],
                           "wheelRadius": c["wheelRadius"]})


def ebike(name, cfg, path):
    r = GearRig(name, "ebike", cfg)
    for w in ("wheel_front", "wheel_rear"):
        bike_wheel(r, w, r.P(w)[1], tire=0.05, spokes=8)
    hb, f, seat, crank, wr, wf = (r.P(n) for n in ("handlebar", "fork", "seat", "crank", "wheel_rear", "wheel_front"))
    head_top, head_bot = f + V(0, 0.04, 0.0), f + V(0, -0.1, 0.03)
    seat_c = seat + V(0, -0.08, 0.02)
    tubes = [(head_top, seat_c, 0.022), (head_bot, crank, 0.03), (crank, seat_c, 0.02), (head_top, head_bot, 0.028)]
    for a, b, rr in tubes:
        r.add("frame", tube([a, b], rr, 10), "body")
    for sg in (-1, 1):
        r.add("frame", tube([crank + V(sg * 0.04, 0, 0), wr + V(sg * 0.06, 0, 0)], 0.012, 8), "body")
        r.add("frame", tube([seat_c + V(sg * 0.02, 0, 0), wr + V(sg * 0.06, 0, 0)], 0.011, 8), "body")
        r.add("fork", tube([f + V(sg * 0.05, -0.05, 0), wf + V(sg * 0.06, 0, 0)], 0.014, 8), "body")
    mid = (head_bot + crank) / 2
    d = crank - head_bot
    ang = np.arctan2(-d[1], d[2])
    r.add("frame", rounded_box((0.09, 0.08, 0.3), 0.02).xf(T(*(mid + V(0, 0.05, 0))) @ Rx(ang)), "battery")
    r.add("frame", rounded_box((0.094, 0.012, 0.22), 0.005).xf(T(*(mid + V(0, 0.095, 0))) @ Rx(ang)), "glow")
    r.add("seat", rounded_box((0.12, 0.04, 0.22), 0.015, center=seat), "seat")
    r.add("frame", tube([seat_c, seat + V(0, -0.01, 0)], 0.014, 8), "metal")
    gl, gr = r.P("grip_l"), r.P("grip_r")
    r.add("handlebar", tube([gl, gl + V(0.12, -0.04, -0.01), hb + V(0, -0.06, 0), gr + V(-0.12, -0.04, -0.01), gr], 0.012, 8), "metal")
    r.add("fork", tube([f, hb + V(0, -0.06, 0)], 0.016, 8), "metal")
    for gname in ("grip_l", "grip_r"):
        p = r.P(gname)
        r.add(gname, tube([p - V(0.045, 0, 0), p + V(0.045, 0, 0)], 0.017, 8), "dark")
    r.add("crank", cylinder(0.07, 0.07, 0.012, 18).xf(T(*crank) @ Rz(np.pi / 2) @ T(0, -0.006, 0)), "gold")
    for pd in ("pedal_l", "pedal_r"):
        p = r.P(pd)
        r.add("crank", tube([crank + V(np.sign(p[0]) * 0.03, 0, 0), p], 0.01, 6), "metal")
        r.add(pd, rounded_box((0.09, 0.02, 0.08), 0.006, center=p + V(np.sign(p[0]) * 0.04, 0, 0)), "dark")
    for pg in ("peg_l", "peg_r"):
        p = r.P(pg)
        r.add(pg, tube([p - V(0.05, 0, 0), p + V(0.05, 0, 0)], 0.018, 8), "gold")
    r.add("fork", rounded_box((0.08, 0.05, 0.03), 0.01, center=head_top + V(0, -0.03, -0.05)), "headlight")
    for sg in (-1, 1):
        r.add("frame", extrude(BOLT * [0.05, 0.1], 0.003).xf(T(*(mid + V(sg * 0.047, 0.05, 0))) @ Rz(-sg * np.pi / 2)), "decal")
    k = r.P("kickstand")
    r.add("kickstand", tube([k, k + V(-0.06, -0.18, 0.04)], 0.008, 6), "metal")
    return r.finish(path, {"gearClass": "ebike", "variantOf": "motorcycle", "attach": "seat (socket_seat), pedals/pegs",
                           "origin": "between wheel contacts, Y=0",
                           "note": "tyre outer radius = axle height per wheel (front 0.31, rear 0.29) for Y=0 contact"})
