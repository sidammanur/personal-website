"""Builds pencil.blend. It lies along X with the tip at the low end. One unit is about 6 millimetres."""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import bmesh  # noqa: E402
from mathutils import Vector  # noqa: E402

import kit  # noqa: E402
from kit import add, curve, join, lathe, part, ribbon  # noqa: E402
from strings import loft  # noqa: E402

kit.refuse_if_edited('pencil')
kit.start()

MIDDLE = 0.95  # how high the middle of the barrel is
FORWARD = 0.85  # how far the spring holds the tip out from the grip
turned = lambda profile, material, name, sides=40, x=0: lathe([(r, x) for x, r in profile], material, name, sides, 'X', at=(x, 0, MIDDLE))


def rounded(start, end, bulge=1, steps=6):
    """Points along a quarter of an ellipse between two (x, radius) points. It leaves the first one along X."""
    (x0, r0), (x1, r1) = start, end
    turns = [math.pi / 2 * i / steps for i in range(steps + 1)]
    if bulge > 0:
        return [(x0 + (x1 - x0) * math.sin(t), r1 + (r0 - r1) * math.cos(t)) for t in turns]
    return [(x1 + (x0 - x1) * math.cos(t), r0 + (r1 - r0) * math.sin(t)) for t in turns]


# ---- tip: a tapered cone, a thin sleeve and a little lead ----

lead = turned([(-1.12, 0), (-1.1, 0.02), (-1.04, 0.034), (-0.6, 0.034)], 'black rubber', 'lead', 12, -FORWARD)
sleeve = turned([(-0.74, 0.036), (-0.76, 0.06), (-0.74, 0.075), (-0.1, 0.075)], 'steel', 'sleeve', 20, -FORWARD)
cone = turned([(-0.16, 0.076), (-0.17, 0.12), (-0.14, 0.145), (0.02, 0.185), (0.06, 0.215), (0.55, 0.37), (1.0, 0.5), (1.1, 0.535), *rounded((1.12, 0.545), (1.18, 0.615), -1, 4), *rounded((1.32, 0.615), (1.38, 0.555), 1, 4), (1.38, 0.3), (3.05, 0.3), (3.1, 0.26), (3.1, 0)], 'steel', 'cone', 48, -FORWARD)
tip = join('tip', [lead, sleeve, cone])

# ---- the spring: round wire with even coils ----

FRONT, BACK, TURNS, COIL, WIRE = 0.59, 2.45, 7, 0.42, 0.052
path = []
steps = 18
for i in range(TURNS * steps + 1):
    a = math.tau * i / steps
    path.append((FRONT + (BACK - FRONT) * i / (TURNS * steps), COIL * math.cos(a), MIDDLE + COIL * math.sin(a)))
# Each end has a flat coil to push against.
for end, x, way in ((0, FRONT, -1), (-1, BACK, 1)):
    flat = [(x + way * 0.012 * k / steps, COIL * math.cos(way * math.tau * k / steps), MIDDLE + COIL * math.sin(way * math.tau * k / steps)) for k in range(1, steps + 1)]
    path = flat[::-1] + path if end == 0 else path + flat


def coil(points, radius, sides=7):
    """Round wire along a spring. Its cross section always points away from the middle, so it never twists."""
    rings = []
    points = [Vector(p) for p in points]
    for i, point in enumerate(points):
        way = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        out = (point - Vector((point.x, 0, MIDDLE))).normalized()
        across = way.cross(out).normalized()
        rings.append([point + (out * math.cos(a) + across * math.sin(a)) * radius for a in (math.tau * k / sides for k in range(sides))])
    return loft(rings, 'steel', 'spring')


spring = coil(path, WIRE)
spring.data.set_sharp_from_angle(angle=math.radians(80))

# ---- grip: raised diamonds between two smooth rings ----


def knurled(start, end, radius, around, material):
    """Fine diamonds: each one is a low pyramid between two sets of crossing grooves."""
    bm = bmesh.new()
    rows = round((end - start) / (math.tau * radius / around)) * 2
    at = lambda x, turn, r: bm.verts.new((x, r * math.cos(turn), MIDDLE + r * math.sin(turn)))
    valley = [[at(start + (end - start) * j / rows, math.tau * (i + (j % 2) / 2) / around, radius - 0.03) for i in range(around)] for j in range(rows + 1)]
    for j in range(rows - 1):
        shift = j % 2
        for i in range(around):
            # Odd rows sit half a diamond further round, so the neighbours to each side have different numbers.
            before, after = valley[j][i], valley[j + 2][i]
            low, high = valley[j + 1][i - 1 + shift], valley[j + 1][(i + shift) % around]
            peak = at(start + (end - start) * (j + 1) / rows, math.tau * (i + shift / 2) / around, radius + 0.018)
            for a, b in ((before, low), (low, after), (after, high), (high, before)):
                bm.faces.new((a, b, peak))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    thing = add(bm, 'knurl', material)
    thing.data.shade_flat()
    return thing


nose = turned([(2.7, 0.7), (2.7, 0.5), (2.1, 0.5), (2.07, 0.53), *rounded((2.07, 0.6), (2.36, 0.785), -1, 8), (2.46, 0.785), (2.48, 0.735), (4.5, 0.735)], 'gold metal', 'nose', 48)
back = turned([(4.4, 0.45), (4.4, 0.735), (4.5, 0.735), (4.52, 0.785), (4.76, 0.785), (4.79, 0.76), (4.79, 0.56), (5.15, 0.56), (5.15, 0.45), (4.4, 0.45)], 'gold metal', 'back', 48)
grip = join('grip', [nose, knurled(2.5, 4.5, 0.77, 28, 'gold metal'), back])

# ---- lead tube ----

tube = join('lead tube', [
    turned([(5.35, 0), (5.35, 0.2), (5.38, 0.24), (5.55, 0.3), (8.1, 0.3), (8.12, 0.28), (8.12, 0)], 'cream plastic', 'tube', 32),
    turned([(8.1, 0.36), (8.12, 0.39), (8.44, 0.39), (8.47, 0.36), (8.47, 0.24), (8.3, 0.22), (8.3, 0)], 'brick plastic', 'collar', 32),
    turned([(5.2, 0), (5.2, 0.034), (5.4, 0.034)], 'black rubber', 'lead', 10),
])

# ---- barrel: smooth and round, and hollow at the front ----

barrel = join('barrel', [
    turned([(5.4, 0.6), (4.83, 0.6), (4.81, 0.63), (4.81, 0.75), (4.84, 0.785), (4.95, 0.8), (9.85, 0.8), (9.95, 0.785), (9.98, 0.75), (9.98, 0.5)], 'plum plastic', 'barrel', 64),
    turned([(5.4, 0.6), (5.4, 0)], 'inside', 'inside', 32),
    turned([(9.96, 0.5), (10.2, 0.5), (10.22, 0.47), (10.22, 0.4)], 'steel', 'ferrule', 40),
])

# ---- clip: one strip of bent metal, held on by a band ----

band = turned([(9.24, 0.795), (9.24, 0.83), (9.27, 0.845), (9.65, 0.845), (9.68, 0.83), (9.68, 0.795), (9.24, 0.795)], 'steel', 'band', 48)
rise = MIDDLE + 0.83
line = [(9.62, rise - 0.03), (9.66, rise + 0.07), (9.62, rise + 0.17), (9.5, rise + 0.225), (9.3, rise + 0.235), (8.6, rise + 0.21), (7.8, rise + 0.17), (7.1, rise + 0.115), (6.72, rise + 0.06), (6.55, rise + 0.022), (6.42, rise + 0.012), (6.28, rise + 0.04), (6.16, rise + 0.11), (6.08, rise + 0.19)]
smooth = [tuple(p) for p in curve([line[0], *line, line[-1]], 3)[3:3 * len(line) + 1]]
clip = join('clip', [band, ribbon(smooth, 0.32, 0.055, 'steel', 'strip')])

# ---- eraser, and the cap over it ----

eraser = turned([(10.05, 0), (10.05, 0.4), (10.62, 0.4), (10.69, 0.385), (10.74, 0.34), (10.75, 0)], 'cream plastic', 'eraser', 32)
cap = join('cap', [
    turned([(11.3, 0.52), (10.04, 0.52), (10.02, 0.55), (10.02, 0.64), (10.05, 0.67), (10.14, 0.67), (10.16, 0.645), (10.24, 0.645), (10.26, 0.67), *rounded((11.08, 0.67), (11.51, 0.2), 1, 9), (11.51, 0)], 'gold metal', 'cap', 48),
    turned([(11.3, 0.52), (11.3, 0)], 'inside', 'inside', 24),
])

# ---- how each part comes apart, and how far it sinks when the tip is pressed ----

SINK = 0.42
part(tip, 'tip', (-3.0, 0, 0))
part(spring, 'push-point nib', (-1.0, 0, 0))
part(grip, 'grip', (0, 0, 0))
part(tube, 'lead tube', (0.35, 0, 0))
part(barrel, 'barrel', (4.4, 0, 0))
part(clip, 'clip', (4.4, 0, 1.5))
part(eraser, 'cap', (5.3, 0, 0))
part(cap, 'cap', (6.8, 0, 0))
tip['press'] = [SINK, 0.0]
length = BACK - FRONT
spring['press'] = [SINK / 2, SINK / length]
kit.save('pencil')
kit.report()
