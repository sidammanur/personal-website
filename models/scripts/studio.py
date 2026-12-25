"""Lights and the site's camera, added in memory only, for stills and previews."""
import math

import bpy
from mathutils import Euler, Vector

ELEVATION = math.radians(30)


def spread(apart):
    """Move every part as the site's slider does."""
    for thing in bpy.data.objects:
        if 'apart' not in thing:
            continue
        start, end = thing.get('during', (0, 1))
        travel = max(0, min(1, (apart - start) / (end - start)))
        thing.delta_location = Vector(thing['apart']) * travel


def light(name, kind, energy, size, turn):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy, data.size = energy, size
    lamp = bpy.data.objects.new(name, data)
    lamp.location = Euler(turn).to_matrix() @ Vector((0, 0, 60))
    lamp.rotation_euler = turn
    bpy.context.scene.collection.objects.link(lamp)


def shoot(path, yaw, width, height, margin=1.08, elevation=ELEVATION):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.eevee.taa_render_samples = 48
    if hasattr(scene.eevee, 'use_raytracing'):
        scene.eevee.use_raytracing = True
    scene.render.film_transparent = True
    scene.view_settings.view_transform = 'Standard'
    scene.render.resolution_x, scene.render.resolution_y = width, height
    if 'key' not in bpy.data.lights:
        world = bpy.data.worlds.new('studio')
        world.use_nodes = True
        world.node_tree.nodes['Background'].inputs[0].default_value = (0.86, 0.84, 0.8, 1)
        world.node_tree.nodes['Background'].inputs[1].default_value = 0.55
        scene.world = world
    facing = yaw
    for name in ('key', 'fill', 'rim'):
        if name in bpy.data.objects:
            bpy.data.objects.remove(bpy.data.objects[name])
            bpy.data.lights.remove(bpy.data.lights[name])
    light('key', 'AREA', 26000, 26, (math.radians(35), math.radians(-28), facing))
    light('fill', 'AREA', 7000, 40, (math.radians(60), math.radians(40), facing))
    light('rim', 'AREA', 9000, 20, (math.radians(-60), math.radians(20), facing))
    if 'camera' not in bpy.data.objects:
        view = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
        scene.collection.objects.link(view)
        view.data.type = 'ORTHO'
        view.data.clip_end = 400
    view = bpy.data.objects['camera']
    scene.camera = view
    # The site turns the model by yaw. Turning the camera around it looks the same.
    view.rotation_euler = Euler((math.pi / 2 - elevation, 0, facing), 'XYZ')
    bpy.context.view_layer.update()
    frame = view.rotation_euler.to_matrix()
    graph = bpy.context.evaluated_depsgraph_get()
    points = [frame.transposed() @ (thing.matrix_world @ v.co) for thing in bpy.data.objects if thing.type == 'MESH' for v in thing.evaluated_get(graph).data.vertices]
    low = Vector(min(p[i] for p in points) for i in range(3))
    high = Vector(max(p[i] for p in points) for i in range(3))
    middle = (low + high) / 2
    across = max(high.x - low.x, (high.y - low.y) * width / height)
    view.data.ortho_scale = across * margin * (1 if width >= height else height / width)
    view.location = frame @ Vector((middle.x, middle.y, high.z + 80))
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
