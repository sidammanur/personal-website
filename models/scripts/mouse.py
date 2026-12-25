"""Builds mouse.blend: one centimetre is one unit, the front points along +X and the left side along +Y."""
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
import kit  # noqa: E402
from kit import add, bevel, box, cable, curve, join, lathe, part, prism, rounded_outline  # noqa: E402

kit.refuse_if_edited('mouse')
kit.start()

# ---- the curved surface that the shell, buttons and grips all follow ----

SKIRT = 0.55
# Half the width at points along the length: a round back, a narrow waist and a slightly wider front.
SIDE = [(-6.2, 0), (-6.05, 1.05), (-5.55, 2.0), (-4.6, 2.75), (-3.2, 3.15), (-1.6, 3.08), (0.2, 2.86), (2.0, 2.84), (3.7, 2.96), (5.0, 2.86), (5.85, 2.3), (6.2, 1.2), (6.28, 0)]


PLAN = curve([(x, -y) for x, y in SIDE] + [(x, y) for x, y in SIDE[-2:0:-1]])
ANGLES = sorted((math.atan2(p.y, p.x), p.length) for p in PLAN)


def reach(angle):
    """How far the outline is from the middle in this direction."""
    angle = (angle + math.pi) % math.tau - math.pi
    wrapped = [(ANGLES[-1][0] - math.tau, ANGLES[-1][1])] + ANGLES + [(ANGLES[0][0] + math.tau, ANGLES[0][1])]
    low, high = 0, len(wrapped) - 1
    while high - low > 1:
        middle = (low + high) // 2
        if wrapped[middle][0] <= angle:
            low = middle
        else:
            high = middle
    (a, ra), (b, rb) = wrapped[low], wrapped[high]
    return ra + (rb - ra) * ((angle - a) / (b - a) if b > a else 0)


def power(x):
    """How boxy the cross section is: a full front, softer sides, a round back."""
    front = max(0, min(1, (x / 6.24 + 1) / 2))
    return 2.2 + 1.5 * front ** 2


def crest(x):
    """Height above the skirt along the middle. The hump sits a little behind centre."""
    t = (x + 1.3) / 7.6
    return 3.25 - (1.75 if t > 0 else 1.5) * t * t


def height(x, y):
    """The surface above a point seen from above."""
    n = power(x)
    return SKIRT + crest(x) * max(0, 1 - min(1, math.hypot(x, y) / reach(math.atan2(y, x))) ** n) ** (1 / n)


def surface(x, y):
    """From the flat drawing to the curved surface. Its edge becomes the bottom of the skirt."""
    distance = math.hypot(x, y)
    if distance < 1e-9:
        return Vector((0, 0, height(0, 0)))
    edge = reach(math.atan2(y, x))
    out = math.sin(min(1, distance / edge) * math.pi / 2) * edge / distance
    return Vector((x * out, y * out, height(x * out, y * out)))


def flat(x, y):
    """The other way: a point seen from above, to its place on the flat drawing."""
    angle = math.atan2(y, x)
    edge = reach(angle)
    r = math.asin(min(1, math.hypot(x, y) / edge)) / (math.pi / 2)
    return (r * edge * math.cos(angle), r * edge * math.sin(angle))


def dense(points, gap=0.2):
    """Extra points along straight runs, so they bend with the surface."""
    out = []
    for a, b in zip(points, points[1:] + points[:1]):
        count = max(1, round(math.dist(a, b) / gap))
        out += [(a[0] + (b[0] - a[0]) * i / count, a[1] + (b[1] - a[1]) * i / count) for i in range(count)]
    return out


def facing(at):
    """Which way the surface faces above a point on the flat drawing."""
    top = surface(at.x, at.y)
    # Right at the skirt the surface is upright, so look from just inside it.
    x, y = top.x * 0.985, top.y * 0.985
    step = 0.05
    return Vector((height(x - step, y) - height(x + step, y), height(x, y - step) - height(x, y + step), 2 * step)).normalized()


def bend(thing, grid):
    """Wrap a flat panel over the surface. Its z becomes the distance outwards."""
    def place(at):
        return surface(at.x, at.y) + facing(at) * at.z

    def turn(at, normal):
        out = facing(at)
        sideways = Vector((normal.x, normal.y, 0))
        if sideways.length < 1e-4:
            return out * normal.z
        step = sideways.normalized() * 0.03
        along = surface(at.x + step.x, at.y + step.y) - surface(at.x - step.x, at.y - step.y)
        along = (along - out * along.dot(out)).normalized()
        return (out * normal.z + along * sideways.length).normalized()

    return kit.warp(thing, grid, place, turn, 4)


THICK = 0.2
FINE = 0.24
SEAM = 0.045
SLOT = (2.35, 4.85, 0.5)  # the wheel's opening: back, front, half width

# ---- shell ----

BUTTON_BACK, BUTTON_FRONT = 0.75, 5.95
# The outer edge of the left button, from back to front.
EDGE = [(0.74, 1.05), (1.0, 1.82), (1.65, 2.2), (2.7, 2.36), (3.85, 2.38), (4.8, 2.22), (5.42, 1.8), (5.8, 1.05)]


def button_area(grow, steps=8):
    """The outline around both buttons, made larger by this much."""
    loop = curve([(BUTTON_BACK, 0), *EDGE, (BUTTON_FRONT, 0), *[(x, -y) for x, y in EDGE[::-1]]], steps)
    out = []
    for before, here, after in zip([loop[-1], *loop], loop, [*loop[1:], loop[0]]):
        way = (after - before).normalized()
        out.append((here.x - way.y * grow, here.y + way.x * grow))
    return out


def button(side):
    back, front, half = SLOT
    edge = [p for p in button_area(0) if p[1] > 0.15]
    # Around the wheel's opening, then along the outside. The third value rounds that corner.
    inside = [
        (BUTTON_BACK, SEAM / 2, 0.02), (back - 0.02, SEAM / 2, 0.02), (back, half, 0.34), (front, half, 0.34), (front + 0.02, SEAM / 2, 0.02),
        (BUTTON_FRONT, SEAM / 2, 0.02),
    ]
    points = rounded_outline([*inside, *[(x, y, 0) for x, y in edge[::-1]]], 0.3, 10)
    panel = add(prism([flat(x, y * side) for x, y in dense(points)], -THICK, 0), f'button {side}', 'plum plastic')
    kit.bevel_top(panel, 0.05)
    return bend(panel, FINE)


def lining():
    """A dark sheet just under the buttons, so nothing inside shows through the seams."""
    sheet = add(prism([flat(x, y) for x, y in dense(button_area(0.22, 4), 0.5)], -THICK - 0.09, -THICK - 0.03), 'lining', 'black rubber')
    back, front, half = SLOT
    slot = add(prism([flat(x, y) for x, y in dense(rounded_outline([(back, half), (front, half), (front, -half), (back, -half)], 0.34, 3), 0.4)], -1, 1), 'slot', 'black rubber')
    kit.modifier(sheet, 'BOOLEAN', operation='DIFFERENCE', object=slot, solver='EXACT')
    bend(sheet, 0.6)
    bpy.data.objects.remove(slot)
    return sheet


def shell():
    rim = [(p.x * 0.999, p.y * 0.999) for p in PLAN[::2]]
    body = add(prism(rim, -THICK, 0), 'shell', 'plum plastic')
    opening = dense(button_area(SEAM * 1.3))
    cutter = add(prism([flat(x, y) for x, y in opening], -1, 1), 'cutter', 'plum plastic')
    kit.modifier(body, 'BOOLEAN', operation='DIFFERENCE', object=cutter, solver='EXACT')
    kit.bevel_top(body, 0.05)
    bend(body, FINE)
    bpy.data.objects.remove(cutter)
    return body


def on_side(x, down, side):
    """A place on the side of the shell: along the length, and from 0 at the crest to 1 at the skirt."""
    run = [p for p in PLAN if p.y * side > 0]
    a, b = next((a, b) for a, b in zip(run, run[1:]) if min(a.x, b.x) <= x <= max(a.x, b.x))
    t = (x - a.x) / (b.x - a.x)
    return (x * down, (a.y + (b.y - a.y) * t) * down)


def side_panel(name, points, side, low, high, material, radius, edge, grid=0.4, corner=3):
    outline = dense(rounded_outline([(x, d * 4) for x, d in points], radius, corner), grid)
    panel = add(prism([on_side(x, d / 4, side) for x, d in outline], low, high), name, material)
    kit.bevel_top(panel, edge, 1 if edge < 0.04 else 2)
    return bend(panel, grid)


thumb = [
    side_panel('front thumb button', [(0.75, 0.63), (2.75, 0.665), (2.85, 0.745), (0.8, 0.715)], 1, -0.05, 0.13, 'black rubber', 0.14, 0.05, 0.4, 5),
    side_panel('back thumb button', [(-1.75, 0.62), (0.5, 0.622), (0.55, 0.71), (-1.7, 0.715)], 1, -0.05, 0.13, 'black rubber', 0.14, 0.05, 0.4, 5),
]
top = join('top shell', [shell(), button(1), button(-1), lining(), *thumb])

# ---- grips ----

grips = []
for side in (1, -1):
    pad = side_panel(f'grip {side}', [(-3.9, 0.76), (-1.6, 0.735), (0.9, 0.73), (3.4, 0.755), (3.7, 0.94), (0.6, 0.955), (-3.6, 0.95)], side, 0.005, 0.12, 'dark plastic', 0.3, 0.05)
    # Raised ribs, so it reads as rubber.
    ribs = [side_panel('rib', [(x, 0.785), (x + 0.14, 0.785), (x + 0.02, 0.92), (x - 0.12, 0.92)], side, 0.1, 0.17, 'black rubber', 0.05, 0.03, 0.9, 1) for x in [-3.1 + i * 0.52 for i in range(12)]]
    grips.append(join('grip left' if side > 0 else 'grip right', [pad, *ribs]))

# ---- bottom shell: a tray with a lip ----


def rings(levels, material, name, count=52):
    """Loft scaled copies of the outline. Each level is (inset, z)."""
    bm = bmesh.new()
    loops = []
    for inset, z in levels:
        loop = []
        # Points follow the outline, which has more of them where it turns sharply.
        for p in PLAN[::len(PLAN) // count]:
            a = math.atan2(p.y, p.x)
            r = max(0.05, p.length - inset)
            loop.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
        loops.append(loop)
    for low, high in zip(loops, loops[1:]):
        for i in range(count):
            j = (i + 1) % count
            bm.faces.new((low[i], low[j], high[j], high[i]))
    bm.faces.new(loops[0][::-1])
    bm.faces.new(loops[-1])
    thing = add(bm, name, material)
    thing.data.set_sharp_from_angle(angle=math.radians(40))
    return thing


tray = rings([(0.42, 0.1), (0.3, 0.12), (0.12, 0.24), (0.05, 0.38), (0.05, 0.5), (0.08, 0.54), (0.2, 0.54), (0.23, 0.51), (0.25, 0.26)], 'dark plastic', 'tray')
posts = [lathe([(0, 0.26), (0.24, 0.26), (0.2, 0.62), (0.1, 0.62), (0.1, 0.45), (0, 0.45)], 'dark plastic', 'post', 10, at=(x, y, 0)) for x, y in [(-4.4, 1.5), (-4.4, -1.5), (4.6, 1.7), (4.6, -1.7)]]
ribs = [box(-2.3, y, 3.3, 0.12, 0, 0.26, 0.24, 'dark plastic') for y in (-1.15, 1.15)]
bottom = join('bottom shell', [tray, *posts, *ribs])

# ---- skates ----

PAD = 0.55  # half the width of a pad


def pad(middle):
    """A flat pad of even width along a line, with fully rounded ends."""
    points = [Vector(p) for p in middle]
    ways = [(points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized() for i in range(len(points))]
    left = [p + Vector((-w.y, w.x)) * PAD for p, w in zip(points, ways)]
    right = [p - Vector((-w.y, w.x)) * PAD for p, w in zip(points, ways)]

    def end(centre, way):
        across = Vector((-way.y, way.x))
        return [centre + (across * math.cos(a) + way * math.sin(a)) * PAD for a in (math.pi * k / 12 for k in range(1, 12))]

    outline = left + end(points[-1], ways[-1]) + right[::-1] + end(points[0], -ways[0])
    return bevel(add(prism([tuple(p) for p in outline], 0, 0.1), 'skate', 'cream plastic'), 0.03, 1, 60)


front_line = [(4.75 - 0.05 * y * y, y) for y in (-1.7 + 0.34 * i for i in range(11))]
back_line = [(-4.75 + 0.05 * y * y, y) for y in (-1.6 + 0.32 * i for i in range(11))]
skates = join('skates', [pad(front_line), pad(back_line)])

# ---- battery ----

cell = box(-2.3, 0, 3.0, 2.0, 0.22, 0.32, 0.62, 'battery wrap', 'cell', 0.16)
band = box(-0.98, 0, 0.42, 2.04, 0.1, 0.31, 0.64, 'dark plastic', 'band', 0.1)


wires = [cable([(-0.8, y, 0.7), (-0.35, y * 1.2, 0.82), (0.05, y * 0.8, 0.72), (0.35, y, 0.72)], 0.05, m, sides=6) for y, m in ((0.25, 'brick plastic'), (0.45, 'black rubber'))]
battery = join('battery', [cell, band, *wires])

# ---- board ----

LEVEL = 1.05
plate = rounded_outline([(-3.9, -1.3), (-0.2, -1.35), (0.4, -2.0), (4.7, -2.0), (4.7, -0.62), (2.2, -0.62), (2.2, 0.62), (4.7, 0.62), (4.7, 2.0), (0.4, 2.0), (-0.2, 1.35), (-3.9, 1.3)], 0.22)
bits = [bevel(add(prism(plate, LEVEL, LEVEL + 0.16), 'board', 'green board'), 0.03, 2)]
T = LEVEL + 0.16
bits += [
    box(-0.1, 0, 1.5, 1.35, 0.1, T, 0.3, 'dark plastic', 'sensor', 0.05),
    lathe([(0, T + 0.38), (0.24, T + 0.38), (0.3, T + 0.33), (0.3, T + 0.28)], 'gold metal', 'lens', 20, at=(-0.1, 0, 0)),
    box(-2.4, 0.35, 1.0, 1.0, 0.04, T, 0.14, 'dark plastic', 'chip', 0.03),
    box(-3.4, -0.6, 0.45, 0.8, 0.04, T, 0.12, 'steel', 'crystal', 0.04),
    box(1.5, 1.35, 0.7, 0.5, 0.04, T, 0.12, 'dark plastic', 'chip', 0.03),
    box(1.5, -1.35, 0.7, 0.5, 0.04, T, 0.12, 'dark plastic', 'chip', 0.03),
]
bits += [box(x, y, 0.16, 0.26, 0, T, 0.1, 'cream plastic', 'part', 0.02) for x, y in [(-1.4, -0.9), (-1.15, -0.9), (-0.9, 1.0), (-1.2, 1.0), (0.95, 0.9), (0.95, -0.9), (2.35, 1.0), (2.35, -1.0)]]
bits += [box(-2.4 + s * 0.6, -0.05 + i * 0.2, 0.2, 0.09, 0, T, 0.05, 'steel', 'leg', 0) for s in (-1, 1) for i in range(5)]
board = join('board', bits)

# ---- wheel ----

WHEEL = (3.6, 0, 2.42)
R = 1.05
half = 0.36


def tyre():
    """A rounded tyre with slanted grooves."""
    bm = bmesh.new()
    around, across = 100, 6
    grid = []
    for i in range(around):
        ring = []
        for j in range(across + 1):
            t = j / across * 2 - 1
            angle = i / around * math.tau
            wave = math.sin(angle * 20 + t * 2.6)
            groove = 0.045 * max(0, min(1, wave * 1.6 + 0.35)) * (1 - abs(t) ** 6)
            r = R - 0.13 * abs(t) ** 3.2 - groove
            ring.append(bm.verts.new((r * math.cos(angle), t * half, r * math.sin(angle))))
        grid.append(ring)
    for i in range(around):
        for j in range(across):
            k = (i + 1) % around
            bm.faces.new((grid[i][j], grid[i][j + 1], grid[k][j + 1], grid[k][j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add(bm, 'tyre', 'black rubber')


wheel_bits = [tyre()]
wheel_bits.append(lathe([(0.0, -0.4), (0.3, -0.4), (0.34, -0.36), (0.36, -0.3), (0.78, -0.3), (0.86, -0.37), (R - 0.12, -half), (R - 0.12, half), (0.86, 0.37), (0.78, 0.3), (0.36, 0.3), (0.34, 0.36), (0.3, 0.4), (0, 0.4)], 'gold metal', 'hub', 26, 'Y'))
wheel_bits.append(lathe([(0, -1.05), (0.1, -1.05), (0.13, -1.02), (0.13, 1.02), (0.1, 1.05), (0, 1.05)], 'steel', 'axle', 12, 'Y'))
wheel = join('scroll wheel', wheel_bits)
wheel.data.transform(__import__('mathutils').Matrix.Translation(WHEEL))

# ---- switches ----

pair = []
for y in (1.35, -1.35):
    z = T
    pair += [
        box(3.7, y, 1.28, 0.62, 0.05, z + 0.12, 0.34, 'dark plastic', 'base', 0.03),
        box(3.7, y, 1.24, 0.58, 0.05, z + 0.46, 0.36, 'brick plastic', 'lid', 0.05),
        box(4.0, y, 0.2, 0.34, 0.05, z + 0.8, 0.14, 'cream plastic', 'plunger', 0.04),
        *[box(3.7 + dx, y, 0.09, 0.2, 0, z - 0.12, 0.26, 'steel', 'pin', 0.01) for dx in (-0.48, 0, 0.48)],
    ]
switches = join('switches', pair)

# ---- how each part comes apart ----

SIDEWAYS = 8
part(skates, 'skates', (0, 0, 0))
part(bottom, 'bottom shell', (0, 0, 2.6))
part(battery, 'battery', (0, 0, 4))
part(board, 'board', (0, 0, 5.4))
part(switches, 'switches', (0, 0, 6.6))
part(wheel, 'scroll wheel', (0, 0, 8.2))
part(grips[0], 'grips', (0, SIDEWAYS, 0))
part(grips[1], 'grips', (0, -SIDEWAYS, 0))
part(top, 'top shell', (0, 0, 13.8))
kit.save('mouse')
kit.report()
