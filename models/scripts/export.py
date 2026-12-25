"""Exports a .blend as it is now to site/models, with a still image for browsers without WebGL. Never changes the .blend.

Blender -b models/mouse.blend --python models/scripts/export.py -- <opening angle in radians>
"""
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).parent))
import studio  # noqa: E402
from pack import pack  # noqa: E402

name = Path(bpy.data.filepath).stem
yaw = float(sys.argv[sys.argv.index('--') + 1])
site = Path(__file__).resolve().parents[2] / 'site' / 'models'
site.mkdir(parents=True, exist_ok=True)
missing = [thing.name for thing in bpy.data.objects if thing.type == 'MESH' and ('part' not in thing or 'apart' not in thing)]
if missing:
    sys.exit(f'These objects need "part" and "apart" custom properties: {missing}')

bpy.ops.export_scene.gltf(
    filepath=str(site / f'{name}.glb'), export_format='GLB', export_apply=True, export_extras=True, export_yup=True,
    export_animations=False, export_texcoords=False, export_tangents=False, export_image_format='NONE',
    export_materials='EXPORT', export_cameras=False, export_lights=False)
pack(site / f'{name}.glb')
bpy.context.scene.render.image_settings.file_format = 'WEBP'
bpy.context.scene.render.image_settings.color_mode = 'RGBA'
bpy.context.scene.render.image_settings.quality = 82
studio.spread(1)
studio.shoot(site / f'{name}.webp', yaw, 1000, 1000)
