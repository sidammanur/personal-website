"""Builds keyboard.blend. One key is one unit. The space bar is on the -Y side, nearest the viewer."""
import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import kit  # noqa: E402
from kit import add, apply, bevel, box, cable, group, join, lathe, part, prism, rounded_outline  # noqa: E402
from strings import cut, loft, pill  # noqa: E402

kit.refuse_if_edited('keyboard')
kit.start()

# Key widths, from the top row to the bottom row.
ROWS = [
    [*[1] * 13, 2, 1],
    [1.5, *[1] * 12, 1.5, 1],
    [1.75, *[1] * 11, 2.25, 1],
    [2.25, *[1] * 10, 1.75, 1, 1],
    [1.25, 1.25, 1.25, 6.25, *[1] * 6],
]
KEYS = []
for number, row in enumerate(ROWS):
    left = -8
    for column, width in enumerate(row):
        accent = (number, column) in ((0, 0), (2, 12))  # escape and enter
        color = 'gold cap' if accent else 'plum plastic' if 1 < width < 6 else 'cream plastic'
        KEYS.append((left + width / 2, 2 - number, width, color))
        left += width
    assert left == 8
LONG = [(x, y, width) for x, y, width, _ in KEYS if width >= 2]
reach = lambda width: width / 2 - 0.27  # how far the stabilizers are from the middle of a key

# ---- case: a tray with rounded edges ----

shell = add(prism(rounded_outline([(-8.4, -2.94), (8.4, -2.94), (8.4, 2.94), (-8.4, 2.94)], 0.5, 8), 0, 1.72), 'case', 'plum plastic')
kit.bevel_top(shell, 0.16, 4)
kit.bevel_top(shell, 0.12, 2, sides=(-1,))
cut(shell, pill(0, 0, 16.14, 5.16, 0.16, 0, 4), 0.3, 3)
kit.modifier(shell, 'WEIGHTED_NORMAL', keep_sharp=True, weight=90)
shell.data.set_sharp_from_angle(angle=math.radians(50))
floor = add(prism(pill(0, 0, 16.1, 5.12, 0.14, 0, 4), 0.3, 0.32), 'floor', 'inside')
posts = [lathe([(0.2, 0.3), (0.17, 0.92), (0.08, 0.92), (0.08, 0.7), (0, 0.7)], 'inside', 'post', 14, at=(x, y, 0)) for x in (-7.4, 0, 7.4) for y in (-2.2, 2.2)]
case = join('case', [shell, floor, *posts])

# ---- tape: four strips along the back of the circuit board, torn by hand ----

random.seed(7)
strips = []
for i, y in enumerate((1.92, 0.64, -0.64, -1.92)):
    def torn(x, side):
        lean = random.uniform(-0.09, 0.09)
        return [(x + lean * t + random.uniform(-0.05, 0.05), y + side * 0.63 * t) for t in (k / 7 * 2 - 1 for k in range(8))]
    right = torn(7.95 + random.uniform(-0.16, 0.12), 1)
    left_end = torn(-7.95 + random.uniform(-0.12, 0.16), -1)
    strips.append(add(prism([*right, *left_end], 0.965 + 0.014 * (i % 2), 0.995 + 0.014 * (i % 2)), 'tape', 'tape' if i % 2 else 'darker tape'))
tape = join('tape mod', strips)
tape.data.shade_flat()

# ---- circuit board ----

BOARD = 1.03
board = [bevel(add(prism(pill(0, 0, 16, 5.02, 0.12, 0, 4), BOARD, BOARD + 0.11), 'board', 'green board'), 0.02, 1)]
board += [
    box(-6.2, 2.33, 0.62, 0.4, 0.05, BOARD + 0.11, 0.2, 'steel', 'port', 0.03),
    box(3.5, 0.5, 0.36, 0.36, 0.02, BOARD + 0.11, 0.06, 'dark plastic', 'chip', 0.015),
]
board = join('board', board)
# Under each switch: a hole for its middle and two gold contacts.
pad = [lathe([(0, 0), (r, 0)], m, 'pad', 10, at=(x, y, 0)) for x, y, r, m in ((0, 0, 0.13, 'black rubber'), (-0.22, 0.14, 0.055, 'gold metal'), (0.14, 0.24, 0.055, 'gold metal'))]
for thing in pad:
    thing.data.flip_normals() if thing.data.polygons[0].normal.z < 0 else None
pad = join('pads', pad)

# ---- foam and plate, with a hole for every switch and stabilizer ----


def sheet(name, material, low, high, hole):
    thing = add(prism(pill(0, 0, 16.06, 5.06, 0.12, 0, 4), low, high), name, material)
    knives = [add(prism(pill(x, y, hole, hole, 0.04, 0, 1), 0, 3), 'knife', material) for x, y, _, _ in KEYS]
    knives += [add(prism(pill(x + side * reach(width), y, 0.28, 0.5, 0.04, 0, 1), 0, 3), 'knife', material) for x, y, width in LONG for side in (-1, 1)]
    knife = join('knife', knives)
    kit.modifier(thing, 'BOOLEAN', operation='DIFFERENCE', object=knife, solver='EXACT')
    apply(thing)
    kit.bpy.data.objects.remove(knife)
    thing.data.set_sharp_from_angle(angle=math.radians(30))
    kit.modifier(thing, 'WEIGHTED_NORMAL', keep_sharp=True, weight=90)
    apply(thing)
    thing.name = thing.data.name = name
    return thing


foam = sheet('foam', 'foam', 1.15, 1.27, 0.6)
plate = sheet('plate', 'plate metal', 1.28, 1.36, 0.56)

# ---- stabilizers ----

ON = 1.365  # the top of the plate
housing = join('housing', [
    box(0, 0, 0.34, 0.62, 0.05, ON, 0.26, 'cream plastic', 'housing', 0.03),
    box(0, 0.02, 0.2, 0.34, 0.03, ON + 0.26, 0.05, 'dark plastic', 'slot', 0.01),
    box(0, 0.02, 0.07, 0.22, 0.01, ON + 0.3, 0.13, 'brick plastic', 'stem', 0.01),
    box(0, 0.02, 0.18, 0.07, 0.01, ON + 0.3, 0.13, 'brick plastic', 'stem', 0.01),
])
pieces = [(housing, [(x + side * reach(width), y, 0) for x, y, width in LONG for side in (-1, 1)])]
for width in sorted({w for _, _, w in LONG}):
    # The wire runs along the front and turns back into each housing.
    r = reach(width) + 0.12
    near, low = -0.4, ON + 0.09
    bend = 0.09
    points = [(-r, 0.05, low), (-r, near + bend, low), (-r + bend * 0.3, near + bend * 0.3, low), (-r + bend, near, low), (r - bend, near, low), (r - bend * 0.3, near + bend * 0.3, low), (r, near + bend, low), (r, 0.05, low)]
    pieces.append((cable(points, 0.034, 'steel', 'wire', 8, 2), [(x, y, 0) for x, y, w in LONG if w == width]))

# ---- one switch, used under every key ----

lower = box(0, 0, 0.55, 0.55, 0.03, 1.14, 0.23, 'dark plastic', 'lower', 0)
rim = box(0, 0, 0.7, 0.7, 0.05, ON, 0.06, 'dark plastic', 'rim', 0.015)
square = lambda size, z: [(x, y, z) for x, y in pill(0, 0, size, size, 0.05, 0, 2)]
upper = loft([square(0.66, ON + 0.06), square(0.64, ON + 0.1), square(0.52, ON + 0.27), square(0.48, ON + 0.29)], 'black rubber', 'upper')
collar = lathe([(0.17, ON + 0.28), (0.16, ON + 0.33), (0, ON + 0.33)], 'brick plastic', 'collar', 14)
stem = [box(0, 0, a, b, 0, ON + 0.32, 0.15, 'brick plastic', 'stem', 0.012) for a, b in ((0.27, 0.085), (0.085, 0.27))]
pins = [box(x, y, 0.05, 0.02, 0, 0.98, 0.17, 'gold metal', 'pin', 0) for x, y in ((-0.22, 0.14), (0.14, 0.24))]
switch = join('switch', [lower, rim, upper, collar, *stem, *pins])

# ---- keycaps: one mesh for each width and color ----


def keycap(width, material):
    """Soft edges, sides that lean in, and a slight dip on top."""
    w, d, base, high = width - 0.09, 0.91, 1.74, 0.5
    # How far in from the edge, and how high.
    steps = [(0.012, 0), (0, 0.02), (0.02, 0.18), (0.05, 0.36), (0.07, 0.43), (0.098, 0.475), (0.135, high - 0.003), (0.175, high), (0.22, high - 0.014), (0.29, high - 0.032), (0.37, high - 0.044), (0.43, high - 0.047)]
    rings = [[(x, y, base + z) for x, y in pill(0, 0, w - inset * 2, d - inset * 2, max(0.02, 0.13 - inset * 0.2) if inset < 0.3 else 0.02, 0, 4)] for inset, z in steps]
    return loft(rings, material, 'keycap')


caps = []
for width, color in dict.fromkeys((w, c) for _, _, w, c in KEYS):
    caps.append((keycap(width, color), [(x, y, 0) for x, y, w, c in KEYS if (w, c) == (width, color)]))

# ---- how each part comes apart ----

part(case, 'case', (0, 0, 0))
part(tape, 'tape mod', (0, 0, 2.1))
group('circuit board', (0, 0, 3.2), [(board, [(0, 0, 0)]), (pad, [(x, y, BOARD + 0.113) for x, y, _, _ in KEYS])])
part(foam, 'foam', (0, 0, 4.3))
part(plate, 'plate', (0, 0, 5.4))
group('stabilizers', (0, 0, 7.4), pieces)
group('switches', (0, 0, 9.7), [(switch, [(x, y, 0) for x, y, _, _ in KEYS])])
group('keycaps', (0, 0, 11.7), caps)
kit.save('keyboard')
kit.report()
