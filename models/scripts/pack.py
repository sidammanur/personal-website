"""Makes a .glb smaller by storing positions as 16-bit and normals as 8-bit integers (KHR_mesh_quantization).

Browsers read these directly, so there is nothing to decode and no WebAssembly.
"""
import json
import struct
from array import array


def pack(path):
    data = path.read_bytes()
    size = struct.unpack('<I', data[12:16])[0]
    gltf = json.loads(data[20:20 + size])
    blob = data[20 + size + 8:]

    def read(index, kind, width):
        accessor = gltf['accessors'][index]
        view = gltf['bufferViews'][accessor['bufferView']]
        start = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
        values = array(kind)
        values.frombytes(blob[start:start + accessor['count'] * width * values.itemsize])
        return values

    out = bytearray()
    views, accessors = [], []

    def write(raw, count, target, **accessor):
        while len(out) % 4:
            out.append(0)
        view = {'buffer': 0, 'byteOffset': len(out), 'byteLength': len(raw), 'target': target}
        if target == 34962:
            view['byteStride'] = len(raw) // count
        views.append(view)
        accessors.append({'bufferView': len(views) - 1, 'count': count, **accessor})
        out.extend(raw)
        return len(accessors) - 1

    scales = []
    for mesh in gltf['meshes']:
        primitives = mesh['primitives']
        points = [read(p['attributes']['POSITION'], 'f', 3) for p in primitives]
        # One scale for the whole part, the same on every axis, so its normals stay right.
        scale = max(abs(v) for values in points for v in values)
        scales.append(scale)
        for primitive, values in zip(primitives, points):
            whole = [round(v / scale * 32767) for v in values]
            corner = [[pick(whole[axis::3]) for axis in range(3)] for pick in (min, max)]
            normals = read(primitive['attributes']['NORMAL'], 'f', 3)
            facing = [round(max(-1, min(1, n)) * 127) for n in normals]
            # Vertices that became the same are stored once. Triangles that became a line are dropped.
            places, order = {}, []
            for i in range(0, len(whole), 3):
                order.append(places.setdefault((*whole[i:i + 3], *facing[i:i + 3]), len(places)))
            old = read(primitive['indices'], 'I' if gltf['accessors'][primitive['indices']]['componentType'] == 5125 else 'H', 1)
            corners = [[order[v] for v in old[i:i + 3]] for i in range(0, len(old), 3)]
            points_only = [vertex[:3] for vertex in places]
            corners = [t for t in corners if len({points_only[v] for v in t}) == 3]
            count = len(places)
            position = b''.join(struct.pack('<4h', *vertex[:3], 0) for vertex in places)
            normal = b''.join(struct.pack('<4b', *vertex[3:], 0) for vertex in places)
            wide = count > 65535
            indices = array('I' if wide else 'H', [v for t in corners for v in t])
            primitive['attributes'] = {
                'POSITION': write(position, count, 34962, componentType=5122, normalized=True, type='VEC3', min=corner[0], max=corner[1]),
                'NORMAL': write(normal, count, 34962, componentType=5120, normalized=True, type='VEC3'),
            }
            primitive['indices'] = write(indices.tobytes(), len(indices), 34963, componentType=5125 if wide else 5123, type='SCALAR')

    top = set(gltf['scenes'][0]['nodes'])
    for index, node in enumerate(gltf['nodes']):
        if index not in top:
            node.pop('name', None)
        if 'mesh' in node:
            node['scale'] = [round(scales[node['mesh']], 6)] * 3
        node['translation'] = [round(v, 4) for v in node.get('translation', (0, 0, 0))]
    gltf.update(bufferViews=views, accessors=accessors, buffers=[{'byteLength': len(out)}],
                extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'])
    text = json.dumps(gltf, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    out += b'\0' * (-len(out) % 4)
    path.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(out)) + struct.pack('<I4s', len(text), b'JSON') + text
                     + struct.pack('<I4s', len(out), b'BIN\0') + bytes(out))
    triangles = sum(a['count'] for a in accessors if a['type'] == 'SCALAR') // 3
    print(f'PACKED {path.name}: {path.stat().st_size / 1000:.0f} KB, {triangles} triangles')
