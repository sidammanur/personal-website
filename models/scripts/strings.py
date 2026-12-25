"""What the guitar and the bass have in common. Six centimetres is one unit. The neck points along +X, the front faces +Z,
and the low strings are on the +Y side. The strings leave the bridge at x = 0."""
import math

import bmesh
import bpy
from mathutils import Vector

import kit
from kit import add, bevel, box, cable, join, lathe, prism, rounded_outline


def fret_at(scale, number):
    """How far a fret is from the bridge. Each one shortens the string by the twelfth root of two."""
    return scale * 2 ** (-number / 12)


def cut(thing, outline, low, high):
    """Take a pocket out of a piece."""
    knife = add(prism(outline, low, high), 'knife', 'black rubber')
    kit.modifier(thing, 'BOOLEAN', operation='DIFFERENCE', object=knife, solver='EXACT')
    kit.apply(thing)
    bpy.data.objects.remove(knife)


def pill(x, y, width, depth, radius, turn=0, steps=6):
    """A rounded rectangle, as an outline."""
    corners = [(-width / 2, -depth / 2), (width / 2, -depth / 2), (width / 2, depth / 2), (-width / 2, depth / 2)]
    c, s = math.cos(turn), math.sin(turn)
    return [(x + a * c - b * s, y + a * s + b * c) for a, b in rounded_outline(corners, radius, steps)]


def body(outline, thick, material, pockets, contour, edge=0.17):
    """A solid body with rounded edges and pockets. contour says how far the front is carved down at a point."""
    thing = add(prism(outline, 0, thick), 'body', material)
    kit.bevel_top(thing, edge, 4)
    kit.bevel_top(thing, edge, 2, sides=(-1,))
    for points, floor in pockets:
        cut(thing, points, floor, thick + 1)

    def place(at):
        return Vector((at.x, at.y, at.z - contour(at.x, at.y) * max(0, at.z / thick) ** 2))

    def turn(at, normal):
        # Lean the normal with the slope of the carving.
        step = 0.05
        share = max(0, at.z / thick) ** 2
        slope = Vector((contour(at.x + step, at.y) - contour(at.x - step, at.y), contour(at.x, at.y + step) - contour(at.x, at.y - step))) * share / (2 * step)
        return Vector((normal.x + slope.x * normal.z, normal.y + slope.y * normal.z, normal.z)).normalized()

    return kit.warp(thing, 0.4, place, turn, 6)


def lining(outline, floor, deep=0.02):
    """A dark floor for a pocket."""
    return add(prism(outline, floor, floor + deep), 'floor', 'black rubber')


def loft(sections, material, name):
    """Join up cross sections, each a ring of the same number of points."""
    bm = bmesh.new()
    rings = [[bm.verts.new(p) for p in ring] for ring in sections]
    count = len(rings[0])
    for low, high in zip(rings, rings[1:]):
        for i in range(count):
            j = (i + 1) % count
            bm.faces.new((low[i], low[j], high[j], high[i]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    thing = add(bm, name, material)
    thing.data.set_sharp_from_angle(angle=math.radians(45))
    return thing


def smooth_step(value):
    value = max(0, min(1, value))
    return value * value * (3 - 2 * value)


CROWN = 0.035  # how much higher the middle of the fretboard is than its edges


def neck(scale, frets, heel, joint, half_nut, half_heel, top, depth, head, head_top, wood, board_wood, marks):
    """A rounded neck, a curved fretboard, round frets, dots and a headstock."""
    end = fret_at(scale, frets) - 0.17
    start = end
    half = lambda x: half_heel + (half_nut - half_heel) * (x - start) / (scale - start)
    board = 0.11
    under = top - board
    pieces = []

    sections = []
    for x in [start, start + 0.02, *[start + (joint - start) * t for t in (0.5, 0.9, 1)], *[joint + (scale - joint) * t for t in (0.06, 0.12, 0.2, 0.35, 0.5, 0.65, 0.8, 0.9, 0.96, 1)], scale + 0.25, scale + 0.5]:
        w = half(min(x, scale)) * (1 if x <= scale else 1 + (x - scale) * 0.5)
        blend = smooth_step((x - joint) / 1.1)
        # A square heel in the pocket, a round back along the neck, and thinner again behind the nut.
        low = heel + (under - depth - heel) * blend
        low += (head_top - 0.25 - low) * smooth_step((x - scale + 0.15) / 0.65)
        roof = under + (head_top - 0.01 - under) * smooth_step((x - scale) / 0.12)
        power = 6 + (2.1 - 6) * blend
        ring = [(x, w, roof)]
        for k in range(17):
            a = math.pi * k / 16
            c, s = math.cos(a), math.sin(a)
            ring.append((x, w * math.copysign(abs(c) ** (2 / power), c), roof - 0.03 - (roof - 0.03 - low) * abs(s) ** (2 / power)))
        ring.append((x, -w, roof))
        sections.append(ring)
    pieces.append(loft(sections, wood, 'neck'))

    def crown(y, w):
        return top - CROWN * (y / w) ** 2

    sections = []
    for i in range(9):
        x = start + (scale - start) * i / 8
        w = half(x)
        across = [w * (k / 5 - 1) for k in range(11)]
        sections.append([(x, -w, under), *[(x, y, crown(y, w)) for y in across], (x, w, under)])
    pieces.append(loft(sections, board_wood, 'fretboard'))

    for number in range(1, frets + 1):
        x = fret_at(scale, number)
        w = half(x) * 0.985
        ring = []
        for k in range(7):
            y = w * (k / 3 - 1)
            z = crown(y, w)
            ring.append([(x - 0.028, y, z - 0.02), (x - 0.014, y, z + 0.032), (x + 0.014, y, z + 0.032), (x + 0.028, y, z - 0.02)])
        pieces.append(loft(ring, 'steel', 'fret'))

    for number in marks:
        x = (fret_at(scale, number) + fret_at(scale, number - 1)) / 2
        for y in ((-0.2, 0.2) if number == 12 else (0,)):
            pieces.append(lathe([(0, crown(y, half(x)) + 0.006), (0.068, crown(y, half(x)) - 0.004)], 'cream plastic', 'dot', 12, at=(x, y, 0)))

    plate = add(prism(head, head_top - 0.25, head_top), 'headstock', wood)
    kit.bevel_top(plate, 0.045, 2)
    kit.bevel_top(plate, 0.045, 1, sides=(-1,))
    kit.modifier(plate, 'WEIGHTED_NORMAL', keep_sharp=True, weight=80)
    pieces.append(plate)
    w = half(scale)
    pieces.append(box(scale + 0.045, 0, 0.09, w * 2, 0, under, top + 0.05 - under, 'cream plastic', 'nut', 0.02))
    return pieces


def string(path, radius, sides=6):
    """A thin round string through the points, straight between them."""
    points = [Vector(p) for p in path]
    sections = []
    for i, point in enumerate(points):
        way = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        side = way.cross(Vector((0, 0, 1))).normalized()
        up = side.cross(way)
        sections.append([point + (side * math.cos(a) + up * math.sin(a)) * radius for a in (math.tau * k / sides for k in range(sides))])
    thing = loft(sections, 'steel', 'string')
    thing.data.set_sharp_from_angle(angle=math.radians(80))
    return thing


def round_post(post, radius, start, height, side, turns=1.25, drop=0.05):
    """The end of a string: from the nut to a tuner's post, then around it."""
    away = Vector((post[0] - start[0], post[1] - start[1]))
    distance = away.length
    heading = math.atan2(away.y, away.x)
    # Where a straight line from the nut just touches the post.
    touch = heading + side * (math.pi / 2 + math.asin(radius / distance))
    path = []
    steps = round(turns * 8)
    for i in range(steps + 1):
        a = touch - side * i / 8 * math.tau
        path.append((post[0] + radius * math.cos(a), post[1] + radius * math.sin(a), height - drop * i / steps))
    return path


def screw(x, y, z, radius=0.045):
    return lathe([(0, z + 0.022), (radius * 0.75, z + 0.018), (radius, z)], 'steel', 'screw', 9, at=(x, y, 0))


def knob(x, y, z, radius, height, material, grooves=15):
    """A knob with grooves around its side and a line on top."""
    bm = bmesh.new()
    sides = grooves * 4
    rings = []
    for r, h, deep in ((radius * 1.02, 0, 1), (radius * 0.98, height * 0.8, 1), (radius * 0.9, height * 0.95, 0.3), (radius * 0.78, height, 0)):
        rings.append([(r - deep * radius * 0.06 * (k % 4 < 2)) for k in range(sides)])
        rings[-1] = [bm.verts.new((x + v * math.cos(math.tau * k / sides), y + v * math.sin(math.tau * k / sides), z + h)) for k, v in enumerate(rings[-1])]
    for low, high in zip(rings, rings[1:]):
        for k in range(sides):
            j = (k + 1) % sides
            bm.faces.new((low[k], low[j], high[j], high[k]))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    thing = add(bm, 'knob', material)
    thing.data.set_sharp_from_angle(angle=math.radians(40))
    line = box(x + radius * 0.45, y, radius * 0.5, radius * 0.12, 0, z + height - 0.01, 0.02, 'black rubber', 'line', 0)
    return [thing, line]


def pot(x, y, top, radius=0.2, shaft=0.3, legs=True):
    """A potentiometer hanging below a plate, with its legs."""
    bits = [lathe([(0, top - 0.24), (radius * 0.92, top - 0.24), (radius, top - 0.21), (radius, top - 0.05), (0.09, top - 0.05), (0.09, top + 0.02), (0.055, top + 0.02), (0.055, top + shaft), (0, top + shaft)], 'steel', 'pot', 20, at=(x, y, 0))]
    if legs:
        bits.append(box(x, y - radius * 1.05, radius * 1.5, 0.14, 0, top - 0.14, 0.04, 'green board', 'legs', 0))
    return bits


def nine_volt(x, y, z):
    """A 9V battery lying down, with its snap connector on the +X end."""
    long, wide, tall = 0.8, 0.44, 0.28
    bits = [
        box(x - 0.1, y, long - 0.2, wide, 0.03, z, tall, 'battery wrap', 'wrap', 0.03),
        box(x + long / 2 - 0.1, y, 0.2, wide * 0.99, 0.03, z + 0.002, tall * 0.99, 'dark plastic', 'end', 0.03),
        box(x + long / 2 + 0.03, y, 0.06, wide * 0.8, 0.02, z + 0.04, tall * 0.72, 'black rubber', 'snap', 0.02),
    ]
    return bits


def preamp_board(x, y, z, width, depth):
    """A small circuit board with parts on it."""
    t = z + 0.05
    bits = [bevel(add(prism(pill(x, y, width, depth, 0.05), z, t), 'board', 'green board'), 0.012, 1)]
    place = lambda a, b: (x + a * width / 2, y + b * depth / 2)
    bits.append(box(*place(-0.05, 0.05), 0.26, 0.18, 0.01, t, 0.07, 'black rubber', 'chip', 0.012))
    bits += [box(place(-0.05, 0.05)[0] + (i - 1.5) * 0.06, place(-0.05, 0.05)[1] + s * 0.105, 0.025, 0.04, 0, t, 0.03, 'steel', 'leg', 0) for s in (-1, 1) for i in range(4)]
    for a, b, r, h in ((0.55, 0.45, 0.075, 0.17), (0.62, -0.42, 0.06, 0.14), (-0.62, 0.5, 0.06, 0.14)):
        cx, cy = place(a, b)
        bits.append(lathe([(r, t), (r, t + h - 0.015), (r - 0.015, t + h), (0, t + h)], 'plum plastic', 'capacitor', 12, at=(cx, cy, 0)))
        bits.append(lathe([(r * 0.7, t + h + 0.004), (0, t + h + 0.004)], 'steel', 'cap top', 9, at=(cx, cy, 0)))
    cx, cy = place(-0.6, -0.45)
    bits.append(box(cx, cy, 0.15, 0.15, 0.01, t, 0.09, 'battery wrap', 'trimmer', 0.012))
    bits.append(lathe([(0.045, t + 0.1), (0, t + 0.1)], 'gold metal', 'trimmer screw', 10, at=(cx, cy, 0)))
    bits += [box(*place(a, -0.6), 0.09, 0.045, 0, t, 0.03, 'cream plastic', 'resistor', 0.008) for a in (-0.2, 0.05, 0.3)]
    return bits
