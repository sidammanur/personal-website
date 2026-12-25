"""Shared modelling helpers. Run through Blender, never on their own."""
import hashlib
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

MODELS = Path(__file__).resolve().parent.parent
BUILT = MODELS / 'scripts' / 'built.json'

# The site's colors: hex, roughness, metalness.
FINISHES = {
    'plum plastic': ('#7A4A66', 0.42, 0),
    'cream plastic': ('#EFE4D2', 0.45, 0),
    'dark plastic': ('#4A4245', 0.5, 0),
    'black rubber': ('#2B2528', 0.72, 0),
    'green board': ('#6F7F52', 0.5, 0),
    'gold metal': ('#E2BD72', 0.32, 0.85),
    'steel': ('#B9B6B1', 0.34, 0.9),
    'brick plastic': ('#B4503A', 0.42, 0),
    'battery wrap': ('#D9AE58', 0.4, 0),
    'gold cap': ('#E2BD72', 0.45, 0),
    'foam': ('#4A4245', 0.95, 0),
    'plate metal': ('#E2BD72', 0.42, 0.55),
    'tape': ('#D8C49C', 0.75, 0),
    'darker tape': ('#CBB58A', 0.75, 0),
    'inside': ('#4E3042', 0.6, 0),
    'red wire': ('#C2432F', 0.5, 0),
    'pale wood': ('#C79A66', 0.45, 0),
    'dark wood': ('#5C3A2A', 0.6, 0),
    'brown wood': ('#A8693F', 0.38, 0),
}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def refuse_if_edited(name):
    """Stop unless the .blend is missing or is exactly what this script last wrote."""
    path = MODELS / f'{name}.blend'
    built = json.loads(BUILT.read_text()) if BUILT.exists() else {}
    if path.exists() and built.get(name) != digest(path):
        print(f'STOPPED: {path.name} was edited by hand, so the script will not replace it. Run export.py instead.')
        sys.exit(1)


def save(name):
    path = MODELS / f'{name}.blend'
    scene = bpy.context.scene
    scene.render.filepath = '//'
    # A normal save also keeps Blender's window layout, with folder paths and file names from this computer. This keeps only the model.
    bpy.data.libraries.write(str(path), {scene}, path_remap='NONE', compress=True)
    built = json.loads(BUILT.read_text()) if BUILT.exists() else {}
    built[name] = digest(path)
    BUILT.write_text(json.dumps(built, indent=2) + '\n')


def finish(name):
    material = bpy.data.materials.get(name)
    if material:
        return material
    color, roughness, metalness = FINISHES[name]
    channels = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    linear = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    material.use_backface_culling = True
    shader = next(n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (*linear, 1)
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metalness
    material.diffuse_color = (*linear, 1)
    return material


def add(mesh_or_bm, name, material):
    """Turn a bmesh into a smooth object."""
    mesh = bpy.data.meshes.new(name)
    mesh_or_bm.to_mesh(mesh)
    mesh_or_bm.free()
    thing = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(thing)
    mesh.materials.append(finish(material))
    mesh.shade_smooth()
    return thing


def modifier(thing, kind, **settings):
    made = thing.modifiers.new(kind.title(), kind)
    for key, value in settings.items():
        setattr(made, key, value)
    return made


def bevel(thing, width, segments=3, angle=35):
    modifier(thing, 'BEVEL', width=width, segments=segments, limit_method='ANGLE', angle_limit=math.radians(angle), harden_normals=False)
    modifier(thing, 'WEIGHTED_NORMAL', keep_sharp=True, weight=80)
    return thing


def bevel_top(thing, width, segments=2, sides=(1,)):
    """Round only the edges around a flat top (1) or bottom (-1). The rest is out of sight."""
    apply(thing)
    bm = bmesh.new()
    bm.from_mesh(thing.data)
    bm.normal_update()
    edges = [e for e in bm.edges if len(e.link_faces) == 2 for s in sides
             if max(f.normal.z * s for f in e.link_faces) > 0.99 and min(f.normal.z * s for f in e.link_faces) < 0.5]
    bmesh.ops.bevel(bm, geom=edges, offset=width, segments=segments, profile=0.5, affect='EDGES', clamp_overlap=True)
    bm.to_mesh(thing.data)
    bm.free()
    return thing


def apply(thing):
    """Bake the modifiers into the mesh."""
    graph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(thing.evaluated_get(graph))
    old = thing.data
    thing.modifiers.clear()
    thing.data = mesh
    bpy.data.meshes.remove(old)
    return thing


def join(name, things):
    """One object from several, keeping each one's material."""
    for thing in things:
        apply(thing)
    with bpy.context.temp_override(active_object=things[0], object=things[0], selected_objects=things, selected_editable_objects=things):
        bpy.ops.object.join()
    things[0].name = things[0].data.name = name
    return things[0]


def part(thing, name, apart, during=(0, 1)):
    """Name a part, put its origin in its middle, and say how far it travels when the slider is at the end."""
    bpy.context.view_layer.update()
    corners = [Vector(c) for c in thing.bound_box]
    middle = sum(corners, Vector()) / 8
    thing.data.transform(__import__('mathutils').Matrix.Translation(-middle))
    thing.location = thing.matrix_world @ middle
    thing['part'] = name
    thing['apart'] = [float(v) for v in apart]
    thing['during'] = [float(v) for v in during]
    return thing


def group(name, apart, pieces, during=(0, 1)):
    """A part made of repeated pieces: (thing, places) pairs. Every copy shares one mesh, so the file only stores it once."""
    parent = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(parent)
    parent['part'] = name
    parent['apart'] = [float(v) for v in apart]
    parent['during'] = [float(v) for v in during]
    for thing, places in pieces:
        apply(thing)
        for index, place in enumerate(places):
            copy = thing if index == 0 else bpy.data.objects.new(thing.name, thing.data)
            if index:
                bpy.context.collection.objects.link(copy)
            copy.location = place
            copy.parent = parent
    return parent


def rounded_outline(points, radius, steps=6):
    """A polygon with its corners rounded. A point may carry its own radius as a third value."""
    out = []
    count = len(points)
    for i in range(count):
        here = Vector(points[i][:2])
        size = points[i][2] if len(points[i]) > 2 else radius
        before = Vector(points[i - 1][:2]) - here
        after = Vector(points[(i + 1) % count][:2]) - here
        half = before.angle(after) / 2
        reach = min(size / math.tan(half), before.length * 0.49, after.length * 0.49)
        size = reach * math.tan(half)
        if size < 1e-4 or half > math.pi / 2 - 0.02:
            out.append(tuple(here))
            continue
        centre = here + (before.normalized() + after.normalized()).normalized() * (size / math.sin(half))
        first = here + before.normalized() * reach - centre
        last = here + after.normalized() * reach - centre
        turn = first.angle_signed(last)
        for step in range(steps + 1):
            angle = -turn * step / steps
            c, s = math.cos(angle), math.sin(angle)
            out.append((centre.x + first.x * c - first.y * s, centre.y + first.x * s + first.y * c))
    return out


def prism(outline, low, high):
    """An outline pushed up from low to high, as a closed bmesh."""
    bm = bmesh.new()
    area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(outline, outline[1:] + outline[:1]))
    ring = outline if area > 0 else outline[::-1]
    bottom = [bm.verts.new((x, y, low)) for x, y in ring]
    top = [bm.verts.new((x, y, high)) for x, y in ring]
    bm.faces.new(bottom[::-1])
    bm.faces.new(top)
    for i in range(len(ring)):
        j = (i + 1) % len(ring)
        bm.faces.new((bottom[i], bottom[j], top[j], top[i]))
    bm.normal_update()
    return bm


def box(x, y, width, depth, radius, z, height, material, name='box', edge=0.04):
    corners = [(x - width / 2, y - depth / 2), (x + width / 2, y - depth / 2), (x + width / 2, y + depth / 2), (x - width / 2, y + depth / 2)]
    thing = add(prism(rounded_outline(corners, radius, 4 if radius > 0.1 else 2) if radius else corners, z, z + height), name, material)
    return bevel(thing, min(edge, height * 0.45), 3 if edge > 0.08 else 1) if edge else thing


def lathe(profile, material, name='lathe', sides=64, axis='Z', at=(0, 0, 0)):
    """Spin (radius, height) points around an axis."""
    bm = bmesh.new()
    rings = []
    for radius, height in profile:
        if radius < 1e-6:
            rings.append([bm.verts.new((0, 0, height))])
        else:
            rings.append([bm.verts.new((radius * math.cos(a), radius * math.sin(a), height)) for a in (i / sides * math.tau for i in range(sides))])
    for low, high in zip(rings, rings[1:]):
        for i in range(sides):
            j = (i + 1) % sides
            corners = [low[i % len(low)], low[j % len(low)], high[j % len(high)], high[i % len(high)]]
            unique = list(dict.fromkeys(corners))
            if len(unique) > 2:
                bm.faces.new(unique)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    thing = add(bm, name, material)
    if axis == 'Y':
        thing.data.transform(__import__('mathutils').Matrix.Rotation(math.pi / 2, 4, 'X'))
    if axis == 'X':
        thing.data.transform(__import__('mathutils').Matrix.Rotation(math.pi / 2, 4, 'Y'))
    thing.data.transform(__import__('mathutils').Matrix.Translation(at))
    thing.data.set_sharp_from_angle(angle=math.radians(40))
    return thing


def slice_faces(bm, grid, up, sharpest=0.99):
    """Cut the faces that look up (1) or down (-1) into a grid, so they can bend."""
    for axis in (0, 1):
        values = [v.co[axis] for v in bm.verts]
        line = math.ceil(min(values) / grid) * grid
        while line < max(values):
            normal, where = [0, 0, 0], [0, 0, 0]
            normal[axis] = 1
            where[axis] = line + 0.0137
            faces = [f for f in bm.faces if f.normal.z * up > sharpest]
            near = {e for f in faces for e in f.edges} | {v for f in faces for v in f.verts}
            bmesh.ops.bisect_plane(bm, geom=[*faces, *near], dist=1e-4, plane_co=where, plane_no=normal)
            line += grid


def corner_normals(bm, sharp=50):
    """The direction each face corner should be lit from while the piece is still flat: straight up or down on its
    flat sides, and an average around its bevels. It doesn't depend on how the faces are cut up, so it leaves no dents."""
    bm.normal_update()
    found = {}
    for vert in bm.verts:
        left = set(vert.link_faces)
        while left:
            group, queue = [], [left.pop()]
            while queue:
                face = queue.pop()
                group.append(face)
                for edge in face.edges:
                    if vert in edge.verts and len(edge.link_faces) == 2 and edge.calc_face_angle(math.pi) < math.radians(sharp):
                        for other in edge.link_faces:
                            if other in left:
                                left.remove(other)
                                queue.append(other)
            tilt = max((f.normal.z for f in group), key=abs)
            if abs(tilt) > 0.9999:
                normal = Vector((0, 0, math.copysign(1, tilt)))
            else:
                normal = Vector()
                for face in group:
                    corner = next(loop for loop in face.loops if loop.vert == vert)
                    normal += face.normal * corner.calc_angle()
                normal.normalize()
            for face in group:
                found[face, vert] = normal
    return [found[face, loop.vert] for face in bm.faces for loop in face.loops]


def warp(thing, grid, place, turn, under=2.5):
    """Bend a flat piece. place moves a point, and turn says which way a normal at that point ends up facing."""
    apply(thing)
    bm = bmesh.new()
    bm.from_mesh(thing.data)
    bm.normal_update()
    slice_faces(bm, grid, 1)
    # The underside is hardly ever seen, so it gets a coarser grid.
    slice_faces(bm, grid * under, -1)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-4)
    normals = corner_normals(bm)
    corners = [loop.vert.co.copy() for face in bm.faces for loop in face.loops]
    known = {}
    for i, (at, normal) in enumerate(zip(corners, normals)):
        key = (*at, *normal)
        if key not in known:
            known[key] = turn(at, normal)
        normals[i] = known[key]
    for vert in bm.verts:
        vert.co = place(vert.co.copy())
    bm.to_mesh(thing.data)
    bm.free()
    thing.data.shade_smooth()
    thing.data.normals_split_custom_set(normals)
    return thing


def cable(points, radius, material, name='wire', sides=8, steps=3):
    """A round wire through the points."""
    line = bpy.data.curves.new(name, 'CURVE')
    line.dimensions = '3D'
    line.bevel_depth = radius
    line.bevel_resolution = max(0, sides // 2 - 2)
    line.resolution_u = steps
    line.use_fill_caps = True
    spline = line.splines.new('BEZIER')
    spline.bezier_points.add(len(points) - 1)
    for point, at in zip(spline.bezier_points, points):
        point.co = at
        point.handle_left_type = point.handle_right_type = 'AUTO'
    line.materials.append(finish(material))
    curve_object = bpy.data.objects.new(name, line)
    bpy.context.collection.objects.link(curve_object)
    graph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(curve_object.evaluated_get(graph))
    bpy.data.objects.remove(curve_object)
    thing = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(thing)
    mesh.shade_smooth()
    return thing


def curve(points, steps=16):
    """Catmull-Rom through a closed loop of points."""
    out = []
    n = len(points)
    for i in range(n):
        a, b, c, d = (Vector(points[(i + k) % n]) for k in (-1, 0, 1, 2))
        for step in range(steps):
            t = step / steps
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out


def start():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def report():
    for thing in bpy.data.objects:
        if thing.type != 'MESH' or (thing.data.users > 1 and thing != next(o for o in bpy.data.objects if o.data == thing.data)):
            continue
        print('PART', thing.name, sum(len(p.vertices) - 2 for p in thing.data.polygons), [round(v, 2) for v in thing.location], [round(v, 2) for v in thing.dimensions])


def ribbon(path, wide, thick, material, name='ribbon'):
    """A bent metal strip along points in the X-Z plane, as wide as asked across Y."""
    bm = bmesh.new()
    points = [Vector(p) for p in path]
    corner = min(thick, wide) * 0.35
    shape = rounded_outline([(-wide / 2, -thick / 2), (wide / 2, -thick / 2), (wide / 2, thick / 2), (-wide / 2, thick / 2)], corner, 2)
    rings = []
    for i, point in enumerate(points):
        way = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        out = Vector((-way.y, way.x))
        rings.append([bm.verts.new((point.x + out.x * b, a, point.y + out.y * b)) for a, b in shape])
    count = len(shape)
    for low, high in zip(rings, rings[1:]):
        for i in range(count):
            bm.faces.new((low[i], low[(i + 1) % count], high[(i + 1) % count], high[i]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    thing = add(bm, name, material)
    thing.data.set_sharp_from_angle(angle=math.radians(50))
    return thing
