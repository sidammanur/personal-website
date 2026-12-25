"""Builds guitar.blend. See strings.py for the units and which way it points."""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import kit  # noqa: E402
from kit import add, bevel, box, cable, curve, join, lathe, part, prism, rounded_outline  # noqa: E402
from strings import body, cut, fret_at, knob, lining, neck, nine_volt, pill, pot, preamp_board, round_post, screw, smooth_step, string  # noqa: E402

kit.refuse_if_edited('guitar')
kit.start()

SCALE = 10.8
TOP = 0.78  # the front of the body
FACE = TOP + 0.34  # the top of the fretboard

# ---- body ----

OUTLINE = [tuple(p) for p in curve([
    (-1.75, 0.05), (-1.62, -1.45), (-0.75, -2.5), (0.6, -2.6), (1.75, -1.98), (2.7, -1.8), (3.75, -2.2), (4.55, -2.42), (4.85, -2.0), (4.4, -1.3), (3.98, -0.72),
    (3.95, 0), (4.05, 0.72), (4.55, 1.2), (5.25, 1.75), (5.62, 2.35), (5.3, 2.66), (4.3, 2.38), (3.05, 1.92), (1.9, 1.95), (0.65, 2.5), (-0.65, 2.5), (-1.58, 1.5),
], 8)]
JOINT = 3.95
NECK_START = fret_at(SCALE, 21) - 0.17
CAVITY = pill(0.25, -1.54, 2.2, 0.88, 0.22)
PICKUPS = [(0.95, 0.1), (1.72, 0), (2.5, 0)]  # where along the strings, and how much each one is turned
pickup_shape = lambda x, turn, grow: pill(x, 0, 0.36 + grow, 1.32 + grow, 0.17 + grow / 2, turn, 7)


def contour(x, y):
    """Carved where the forearm rests, and a little along both horns."""
    arm = smooth_step((y - 0.9 - 0.35 * max(0, x)) / 1.7) * smooth_step((1.9 - x) / 1.8)
    horn = smooth_step((x - 3.4) / 2) * smooth_step((abs(y) - 1.2) / 1.2)
    return 0.3 * arm + 0.1 * horn


wood = body(OUTLINE, TOP, 'brick plastic', [
    (rounded_outline([(NECK_START - 0.02, -0.5), (4.6, -0.49), (4.6, 0.49), (NECK_START - 0.02, 0.5)], 0.08, 3), 0.4),
    (CAVITY, 0.14),
    *[(pickup_shape(x, turn, 0.08), 0.42) for x, turn in PICKUPS],
], contour)
floor = lining(pill(0.25, -1.54, 2.18, 0.86, 0.21), 0.142)
buttons = [lathe([(0, 0.26), (0.13, 0.26), (0.15, 0.22), (0.1, 0.14), (0.07, 0.06), (0.1, 0)], 'steel', 'strap button', 14, 'X', at=(0, 0, 0))]
buttons[0].data.transform(__import__('mathutils').Matrix.Translation((-1.72, 0.05, TOP / 2)) @ __import__('mathutils').Matrix.Rotation(math.pi, 4, 'Z'))
frame = join('body', [wood, floor, *buttons])

# ---- the hidden circuit: a preamp and its battery, side by side in the cavity ----

FLOOR = 0.17
cell = join('battery', nine_volt(-0.4, -1.55, FLOOR))
circuit = preamp_board(0.85, -1.54, FLOOR + 0.02, 0.86, 0.7)
leads = [cable([(0.07, -1.55 + s * 0.09, FLOOR + 0.14), (0.18, -1.55 + s * 0.2, FLOOR + 0.24), (0.32, -1.55 + s * 0.17, FLOOR + 0.2), (0.47, -1.55 + s * 0.14, FLOOR + 0.1)], 0.026, color, 'lead', 8, 4) for s, color in ((1, 'red wire'), (-1, 'black rubber'))]
circuit = join('hidden preamp', [*circuit, *leads])

# ---- pickguard ----

GUARD = [(-1.2, -1.4, 0.35), (-0.9, -2.14, 0.35), (0.6, -2.36, 0.6), (1.5, -2.02, 0.6), (1.95, -1.68, 0.6), (2.7, -1.55, 1.2), (3.75, -1.95, 0.6), (4.35, -2.02, 0.25), (4.12, -1.35, 0.5),
         (3.6, -0.62, 0.12), (NECK_START - 0.05, -0.56, 0.05), (NECK_START - 0.05, 0.56, 0.05), (3.62, 0.62, 0.12), (4.05, 1.1, 0.25), (3.3, 1.42, 0.4), (1.9, 1.2, 0.9), (0.75, 1.2, 0.3), (0.52, 0.8, 0.2), (0.52, -0.85, 0.25), (-0.75, -0.95, 0.4)]
guard = add(prism(rounded_outline(GUARD, 0.2, 4), TOP + 0.004, TOP + 0.05), 'pickguard', 'cream plastic')
for x, turn in PICKUPS:
    cut(guard, pickup_shape(x, turn, 0.03), 0, 3)
kit.bevel_top(guard, 0.018, 1)
kit.modifier(guard, 'WEIGHTED_NORMAL', keep_sharp=True, weight=80)
POTS = [(0.3, -1.56), (-0.5, -1.54)]
guard = join('pickguard', [guard, *[screw(x, y, TOP + 0.055, 0.04) for x, y in [(-1.02, -1.42), (0.5, -2.2), (1.75, -1.62), (2.75, -1.4), (4.12, -1.88), (3.2, 1.25), (1.95, 1.06), (0.72, 1.05), (3.55, -0.78), (3.75, 1.02)]]])

# ---- pots and wiring under the pickguard, and the knobs above it ----

under = [bit for x, y in POTS for bit in pot(x, y, TOP, 0.21, 0.24)]
under += [
    box(1.3, -1.52, 0.7, 0.14, 0.03, TOP - 0.2, 0.19, 'steel', 'switch', 0.02),
    cable([(0.35, -1.8, TOP - 0.1), (0.75, -1.95, TOP - 0.22), (1.05, -1.72, TOP - 0.2)], 0.024, 'battery wrap', 'wire', 8, 4),
    cable([(0.2, -1.8, TOP - 0.1), (0.0, -1.98, TOP - 0.24), (-0.3, -1.76, TOP - 0.1)], 0.024, 'cream plastic', 'wire', 8, 4),
    cable([(0.5, -1.5, TOP - 0.18), (0.8, -1.25, TOP - 0.26), (1.1, -1.42, TOP - 0.18)], 0.024, 'red wire', 'wire', 8, 4),
]
wiring = join('pots and wiring', under)
KNOB = TOP + 0.075
knobs = [bit for x, y in POTS for bit in knob(x, y, KNOB, 0.2, 0.22, 'dark plastic')]
lever = cable([(1.3, -1.52, TOP), (1.34, -1.52, TOP + 0.13), (1.42, -1.52, TOP + 0.24)], 0.03, 'steel', 'lever')
tip = lathe([(0, -0.09), (0.05, -0.08), (0.065, 0), (0.05, 0.08), (0, 0.09)], 'dark plastic', 'lever tip', 12, at=(1.43, -1.52, TOP + 0.27))
knobs = join('knobs', [*knobs, lever, tip])

# ---- pickups ----

STRINGS = 6
spread = lambda i, wide: (i - (STRINGS - 1) / 2) / (STRINGS - 1) * wide
WIDE = 0.86
coils = []
for x, turn in PICKUPS:
    cover = add(prism(pickup_shape(x, turn, 0), TOP - 0.3, TOP + 0.22), 'cover', 'dark plastic')
    kit.bevel_top(cover, 0.06, 3)
    kit.modifier(cover, 'WEIGHTED_NORMAL', keep_sharp=True, weight=80)
    coils.append(cover)
    for i in range(STRINGS):
        y = spread(i, WIDE)
        coils.append(lathe([(0, TOP + 0.245), (0.045, TOP + 0.238), (0.045, TOP + 0.21)], 'steel', 'pole', 10, at=(x - y * math.sin(turn), y, 0)))
pickups = join('pickups', coils)

# ---- bridge ----

metal = [box(-0.18, 0, 0.72, 1.26, 0.06, TOP + 0.003, 0.07, 'steel', 'plate', 0.02), box(-0.51, 0, 0.06, 1.26, 0.02, TOP + 0.003, 0.24, 'steel', 'back', 0.02)]
for i in range(STRINGS):
    y = spread(i, WIDE)
    metal.append(box(-0.08, y, 0.36, 0.145, 0.02, TOP + 0.12, 0.15, 'gold metal', 'saddle', 0.03))
    metal.append(lathe([(0, 0), (0.026, 0), (0.026, 0.3)], 'steel', 'spring screw', 8, 'X', at=(-0.52, y, TOP + 0.19)))
metal += [screw(x, y, TOP + 0.08, 0.05) for x in (0.1,) for y in (-0.54, 0.54)]
bridge = join('bridge', metal)

# ---- neck ----

HEAD_TOP = FACE - 0.13
HEAD = [tuple(p) for p in rounded_outline([(SCALE + 0.12, -0.36, 0.1), (SCALE + 0.55, -0.6, 0.35), (SCALE + 1.1, -0.66, 1), (SCALE + 2.6, -0.76, 0.55), (SCALE + 2.92, -0.1, 0.8),
                                           (SCALE + 2.62, 0.74, 0.45), (SCALE + 1.1, 0.66, 1), (SCALE + 0.55, 0.6, 0.35), (SCALE + 0.12, 0.36, 0.1)], 0.2, 6)]
handle = join('neck and frets', neck(SCALE, 21, 0.42, JOINT + 0.2, 0.36, 0.475, FACE, 0.25, HEAD, HEAD_TOP, 'pale wood', 'dark wood', (3, 5, 7, 9, 12, 15, 17, 19)))

# ---- tuners and strings ----

gear = []
wires = []
POST = 0.055
for i in range(STRINGS):
    y = spread(i, WIDE)
    side = 1 if y > 0 else -1
    # The outside strings go to the nearest tuners, and the middle ones to the furthest.
    along = [0, 1, 2, 2, 1, 0][i]
    post = (SCALE + 0.78 + along * 0.72, side * (0.46 - along * 0.05))
    x, py = post
    gear.append(lathe([(0.12, HEAD_TOP - 0.01), (0.11, HEAD_TOP + 0.03), (POST + 0.012, HEAD_TOP + 0.04), (POST, HEAD_TOP + 0.1), (POST + 0.012, HEAD_TOP + 0.23), (POST, HEAD_TOP + 0.26), (0, HEAD_TOP + 0.26)], 'steel', 'post', 12, at=(x, py, 0)))
    back = HEAD_TOP - 0.25
    gear.append(box(x, py + side * 0.06, 0.3, 0.42, 0.08, back - 0.16, 0.165, 'steel', 'housing', 0.035))
    out = py + side * 0.27
    stem = lathe([(0, 0), (0.035, 0), (0.035, 0.24), (0.06, 0.26), (0.06, 0.3)], 'steel', 'stem', 10, 'Y', at=(0, 0, 0))
    turn = __import__('mathutils').Matrix.Rotation(0 if side < 0 else math.pi, 4, 'Z')
    stem.data.transform(__import__('mathutils').Matrix.Translation((x, out, back - 0.08)) @ turn)
    gear.append(stem)
    button = add(prism(pill(0, 0, 0.26, 0.3, 0.12, 0, 4), -0.05, 0.05), 'button', 'cream plastic')
    bevel(button, 0.04, 2, 50)
    kit.apply(button)
    button.data.transform(__import__('mathutils').Matrix.Translation((x, out + side * 0.42, back - 0.08)))
    gear.append(button)
    ny = spread(i, 0.58)
    low = HEAD_TOP + 0.15
    radius = 0.0125 + 0.0125 * i / 5
    path = [(-0.46, y, TOP + 0.1), (-0.2, y, TOP + 0.24), (-0.09, y, TOP + 0.29), (0.0, y, TOP + 0.3), (SCALE * 0.5, (y + ny) / 2, FACE + 0.075), (SCALE + 0.02, ny, FACE + 0.055), (SCALE + 0.09, ny, FACE + 0.05)]
    path += round_post(post, POST + radius, (SCALE + 0.09, ny), low, side)
    wires.append(string(path, radius))
tuners = join('tuners and strings', [*gear, *wires])

# ---- how each part comes apart ----

LATE = (0.35, 1)  # the pickguard has to be out of the way first
part(frame, 'body', (0, 0, 0))
part(cell, 'battery', (0, 0, 3.4), LATE)
part(circuit, 'hidden preamp', (0, 0, 3.4), LATE)
part(wiring, 'pots and wiring', (0, 0, 4.7))
part(guard, 'pickguard', (0, 0, 5.6))
part(knobs, 'pots and wiring', (0, 0, 6.3))
part(pickups, 'pickups', (0, 0, 7))
part(bridge, 'bridge', (0, 0, 7.4))
part(handle, 'neck and frets', (0, 0, 7.7))
part(tuners, 'tuners and strings', (0, 0, 9.1))
kit.save('guitar')
kit.report()
