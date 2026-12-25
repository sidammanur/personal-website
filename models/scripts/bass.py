"""Builds bass.blend. See strings.py for the units and which way it points."""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from mathutils import Matrix  # noqa: E402

import kit  # noqa: E402
from kit import add, bevel, box, cable, curve, join, lathe, part, prism, rounded_outline  # noqa: E402
from strings import body, fret_at, knob, lining, neck, nine_volt, pill, pot, preamp_board, round_post, screw, smooth_step, string  # noqa: E402

kit.refuse_if_edited('bass')
kit.start()

SCALE = 14.4
TOP = 0.82  # the front of the body
FACE = TOP + 0.36  # the top of the fretboard
FRETS = 20

# ---- body: longer than the guitar's, with a slanted waist and one long horn ----

OUTLINE = [tuple(p) for p in curve([
    (-2.0, 0.2), (-1.95, -1.5), (-1.05, -2.75), (0.55, -3.0), (2.0, -2.45), (3.2, -1.98), (4.5, -2.2), (5.75, -2.62), (6.3, -2.35), (6.05, -1.6), (5.62, -0.85),
    (5.55, 0), (5.65, 0.8), (6.3, 1.3), (7.35, 1.85), (8.0, 2.5), (7.7, 2.9), (6.5, 2.72), (4.9, 2.2), (3.4, 2.02), (1.9, 2.5), (0.3, 2.98), (-1.2, 2.5),
], 9)]
JOINT = 5.55
NECK_START = fret_at(SCALE, FRETS) - 0.17
CAVITY = pill(0.55, -1.85, 2.5, 0.9, 0.22)
PICKUP = 2.35


def contour(x, y):
    """Carved where the forearm rests, and along the horns."""
    arm = smooth_step((y - 1.1 - 0.3 * max(0, x)) / 1.8) * smooth_step((2.4 - x) / 2.2)
    horn = smooth_step((x - 5) / 2.5) * smooth_step((abs(y) - 1.3) / 1.2)
    return 0.34 * arm + 0.12 * horn


wood = body(OUTLINE, TOP, 'brown wood', [
    (rounded_outline([(NECK_START - 0.02, -0.56), (6.4, -0.55), (6.4, 0.55), (NECK_START - 0.02, 0.56)], 0.08, 3), 0.42),
    (CAVITY, 0.14),
    (pill(PICKUP, 0, 0.98, 1.68, 0.2), 0.42),
], contour, 0.2)
floor = lining(pill(0.55, -1.85, 2.48, 0.88, 0.21), 0.142)
strap = lathe([(0, 0.26), (0.13, 0.26), (0.15, 0.22), (0.1, 0.14), (0.07, 0.06), (0.1, 0)], 'steel', 'strap button', 14, 'X')
strap.data.transform(Matrix.Translation((-1.98, 0.2, TOP / 2)) @ Matrix.Rotation(math.pi, 4, 'Z'))
frame = join('body', [wood, floor, strap])

# ---- battery ----

cell = join('battery', nine_volt(-0.2, -1.85, 0.17))

# ---- preamp: a plate with a circuit board under it and two knobs on it ----

plate = add(prism(pill(0.55, -1.85, 2.86, 1.16, 0.3), TOP + 0.004, TOP + 0.05), 'plate', 'dark plastic')
kit.bevel_top(plate, 0.018, 1)
kit.modifier(plate, 'WEIGHTED_NORMAL', keep_sharp=True, weight=80)
circuit = preamp_board(1.18, -1.85, 0.3, 0.98, 0.72)
CONTROLS = [(-0.38, -1.85), (0.42, -1.85)]
PULLED = (1.3, -1.85)
electronics = [
    plate, *circuit,
    *[bit for x, y in [*CONTROLS, PULLED] for bit in pot(x, y, TOP, 0.2, 0.22, False)],
    *[bit for x, y in CONTROLS for bit in knob(x, y, TOP + 0.07, 0.19, 0.24, 'steel')],
    *[screw(x, y, TOP + 0.05, 0.045) for x, y in [(-0.76, -2.2), (-0.76, -1.5), (1.86, -2.2), (1.86, -1.5)]],
    cable([(-0.3, -1.98, TOP - 0.18), (0.1, -2.12, TOP - 0.3), (0.35, -1.98, TOP - 0.18)], 0.026, 'red wire', 'wire', 8, 4),
    cable([(0.5, -1.98, TOP - 0.18), (0.8, -2.12, TOP - 0.28), (1.0, -1.98, 0.36)], 0.026, 'battery wrap', 'wire', 8, 4),
]
electronics = join('preamp', electronics)

# ---- the knob that pulls up ----

shaft = lathe([(0.075, TOP + 0.05), (0.075, TOP + 0.3)], 'steel', 'shaft', 14, at=(*PULLED, 0))
pull = join('push-pull knob', [*knob(*PULLED, TOP + 0.24, 0.23, 0.27, 'gold metal', 18), shaft])

# ---- pickup: two coils side by side ----

STRINGS = 4
spread = lambda i, wide: (i - (STRINGS - 1) / 2) / (STRINGS - 1) * wide
WIDE = 1.02
cover = add(prism(pill(PICKUP, 0, 0.9, 1.6, 0.17), TOP - 0.3, TOP + 0.24), 'cover', 'dark plastic')
kit.bevel_top(cover, 0.06, 3)
kit.modifier(cover, 'WEIGHTED_NORMAL', keep_sharp=True, weight=80)
poles = [lathe([(0, TOP + 0.268), (0.07, TOP + 0.262), (0.078, TOP + 0.25), (0.078, TOP + 0.22)], 'steel', 'pole', 14, at=(PICKUP + s * 0.21, spread(i, WIDE), 0)) for s in (-1, 1) for i in range(STRINGS)]
pickup = join('pickup', [cover, *poles, *[screw(PICKUP, s * 0.7, TOP + 0.24, 0.045) for s in (-1, 1)]])

# ---- bridge ----

metal = [box(-0.32, 0, 1.0, 1.5, 0.08, TOP + 0.003, 0.08, 'steel', 'plate', 0.02), box(-0.78, 0, 0.08, 1.5, 0.02, TOP + 0.003, 0.3, 'steel', 'back', 0.025)]
for i in range(STRINGS):
    y = spread(i, WIDE)
    metal.append(lathe([(0, -0.14), (0.085, -0.14), (0.1, -0.12), (0.1, -0.03), (0.075, 0), (0.1, 0.03), (0.1, 0.12), (0.085, 0.14), (0, 0.14)], 'gold metal', 'saddle', 16, 'Y', at=(0, y, TOP + 0.2)))
    metal.append(lathe([(0, 0), (0.032, 0), (0.032, 0.7)], 'steel', 'spring screw', 8, 'X', at=(-0.76, y, TOP + 0.18)))
metal += [screw(-0.5, y, TOP + 0.085, 0.055) for y in (-0.62, 0, 0.62)]
bridge = join('bridge', metal)

# ---- neck ----

HEAD_TOP = FACE - 0.14
HEAD = [tuple(p) for p in rounded_outline([(SCALE + 0.12, -0.36, 0.1), (SCALE + 0.65, -0.62, 0.4), (SCALE + 1.6, -0.6, 1), (SCALE + 2.85, -0.68, 0.5), (SCALE + 3.3, -0.1, 0.7),
                                           (SCALE + 2.95, 0.64, 0.5), (SCALE + 1.6, 0.6, 1), (SCALE + 0.65, 0.62, 0.4), (SCALE + 0.12, 0.36, 0.1)], 0.2, 6)]
handle = join('neck and frets', neck(SCALE, FRETS, 0.44, JOINT + 0.2, 0.36, 0.53, FACE, 0.28, HEAD, HEAD_TOP, 'pale wood', 'dark wood', (3, 5, 7, 9, 12, 15, 17, 19)))

# ---- tuners and strings ----

gear = []
wires = []
POST = 0.1
for i in range(STRINGS):
    y = spread(i, WIDE)
    side = 1 if y > 0 else -1
    along = [0, 1, 1, 0][i]
    x, py = SCALE + 0.98 + along * 1.18, side * (0.34 - along * 0.02)
    gear.append(lathe([(0.2, HEAD_TOP - 0.01), (0.19, HEAD_TOP + 0.03), (POST + 0.02, HEAD_TOP + 0.045), (POST, HEAD_TOP + 0.1), (POST, HEAD_TOP + 0.25), (POST + 0.022, HEAD_TOP + 0.29), (POST + 0.01, HEAD_TOP + 0.33), (0.045, HEAD_TOP + 0.33), (0.04, HEAD_TOP + 0.27), (0, HEAD_TOP + 0.27)], 'steel', 'post', 18, at=(x, py, 0)))
    back = HEAD_TOP - 0.25
    gear.append(box(x, py, 0.62, 0.46, 0.05, back - 0.04, 0.045, 'steel', 'base', 0.012))
    # An open gear and the worm that turns it, on the back.
    cog = []
    for k in range(18):
        a = math.tau * k / 18
        cog += [(x + r * math.cos(a + d), py + r * math.sin(a + d)) for r, d in ((0.16, 0), (0.2, 0.09), (0.2, 0.2), (0.16, 0.29))]
    gear.append(add(prism(cog, back - 0.12, back - 0.05), 'cog', 'gold metal'))
    out = py + side * 0.2
    stem = lathe([(0, 0), (0.06, 0), (0.06, 0.1), (0.04, 0.12), (0.04, 0.44), (0.07, 0.46), (0.07, 0.52)], 'steel', 'worm', 12, 'Y')
    way = Matrix.Rotation(0 if side < 0 else math.pi, 4, 'Z')
    stem.data.transform(Matrix.Translation((x + 0.23, out - side * 0.1, back - 0.1)) @ way)
    gear.append(stem)
    # A large ear to turn, wider at its end.
    ear = [(-0.08, 0), (-0.22, 0.09), (-0.27, 0.22), (-0.2, 0.34), (0, 0.38), (0.2, 0.34), (0.27, 0.22), (0.22, 0.09), (0.08, 0)]
    button = add(prism([tuple(p) for p in curve(ear, 3)], -0.04, 0.04), 'ear', 'steel')
    bevel(button, 0.03, 2, 50)
    kit.apply(button)
    button.data.transform(Matrix.Translation((x + 0.23, out + side * 0.38, back - 0.1)) @ (Matrix.Identity(4) if side > 0 else Matrix.Rotation(math.pi, 4, 'Z')))
    gear.append(button)
    ny = spread(i, 0.54)
    radius = 0.024 + 0.018 * i / 3
    path = [(-0.76, y, TOP + 0.14), (-0.25, y, TOP + 0.25), (-0.1, y, TOP + 0.29), (0, y, TOP + 0.275 + radius), (SCALE * 0.5, (y + ny) / 2, FACE + 0.09), (SCALE + 0.02, ny, FACE + 0.05 + radius), (SCALE + 0.09, ny, FACE + 0.045 + radius)]
    path += round_post((x, py), POST + radius, (SCALE + 0.09, ny), HEAD_TOP + 0.2, side, 1.3, 0.08)
    wires.append(string(path, radius, 8))
tuners = join('tuners and strings', [*gear, *wires])

# ---- how each part comes apart ----

part(frame, 'body', (0, 0, 0))
part(cell, 'battery', (0, 0, 3.7), (0.35, 1))
part(electronics, 'preamp', (0, 0, 5))
part(pull, 'push-pull knob', (0, 0, 5.9))
part(pickup, 'pickup', (0, 0, 6.2))
part(bridge, 'bridge', (0, 0, 6.4))
part(handle, 'neck and frets', (0, 0, 7.2))
part(tuners, 'tuners and strings', (0, 0, 8.8))
kit.save('bass')
kit.report()
