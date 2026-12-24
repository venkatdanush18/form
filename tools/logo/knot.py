# Blender scene for the FORM logo: one glossy metal tube tied in a knot, its colour flowing from blue through pink to gold.
# Large picture:  blender -b --factory-startup -P knot.py -- large /full/path/brand/form-logo.png 1024 128
# Tiny icons:     blender -b --factory-startup -P knot.py -- small /full/path/brand/form-logo-small.png 512 128
# The small one is closer and brighter, with bigger holes and a darker wall, so it stays clear at 16 pixels.
# It also runs without the Blender app: pip install bpy, then python knot.py -- large ...
import bpy, math, sys
from mathutils import Vector
kind, out, size, samples = sys.argv[sys.argv.index('--') + 1:][:4]
small = kind == 'small'; pi = math.pi
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def linear(code):
    parts = [int(code[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return (*(c / 12.92 if c < .04045 else ((c + .055) / 1.055) ** 2.4 for c in parts), 1)

def material(name, color, metal, rough, coat):
    m = bpy.data.materials.new(name); m.use_nodes = True
    i = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs
    i['Base Color'].default_value = linear(color); i['Metallic'].default_value = metal; i['Roughness'].default_value = rough
    i['Coat Weight'].default_value = coat; i['Coat Roughness'].default_value = .05
    return m, i

# The knot: a tube of `sides` corners swept once along a closed trefoil line.
steps, sides, thick = 900, 72, (.225 if small else .262)
line = []
for k in range(steps):
    t = 2 * pi * k / steps
    line.append(Vector((math.sin(t) + 2 * math.sin(2*t), -.95 * math.sin(3*t), math.cos(t) - 2 * math.cos(2*t))) * .33)
colors = [linear(c) for c in (('2E6BFF', '9A45FF', 'FF3D8C', 'FF8A2A', 'FFC93A', 'FF5E70', 'A345F5') if small else ('1450FF', '7A2BF0', 'F0307A', 'FF7A1A', 'FFB81F', 'FF4E60', '8A2BE2'))]
verts, paint = [], []
for k, p in enumerate(line):
    along = (line[(k + 1) % steps] - line[k - 1]).normalized()
    up = Vector((0, 1, 0)); up = (up - along * up.dot(along)).normalized(); side = along.cross(up)
    at = k / steps * len(colors); a, b = colors[int(at) % len(colors)], colors[(int(at) + 1) % len(colors)]
    mix = (1 - math.cos(pi * (at % 1))) / 2
    for j in range(sides):
        turn = 2 * pi * j / sides
        verts.append(p + (up * math.cos(turn) + side * math.sin(turn)) * thick); paint.append([a[c] * (1 - mix) + b[c] * mix for c in range(4)])
faces = [(k*sides+j, k*sides+(j+1) % sides, (k+1) % steps*sides+(j+1) % sides, (k+1) % steps*sides+j) for k in range(steps) for j in range(sides)]
data = bpy.data.meshes.new('knot'); data.from_pydata(verts, [], faces)
for f in data.polygons: f.use_smooth = True
flow = data.color_attributes.new('flow', 'FLOAT_COLOR', 'POINT')
for i, c in enumerate(paint): flow.data[i].color = c
metal, inputs = material('metal', 'FFFFFF', .75, .2, .8); data.materials.append(metal)
read = metal.node_tree.nodes.new('ShaderNodeVertexColor'); read.layer_name = 'flow'
metal.node_tree.links.new(read.outputs[0], inputs['Base Color'])
knot = bpy.data.objects.new('knot', data); scene.collection.objects.link(knot)
bpy.context.view_layer.objects.active = knot; knot.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')

# A dark wall behind, which catches the shadow but is not mirrored in the metal.
bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 1.75, 0), rotation=(pi / 2, 0, 0))
wall = bpy.context.object; wall.data.materials.append(material('wall', '05061A' if small else '0A0820', 0, .6, 0)[0]); wall.visible_glossy = False

def lamp(where, wide, power, color=(1, 1, 1)):
    d = bpy.data.lights.new('lamp', 'AREA'); d.shape = 'DISK'; d.size = wide; d.energy = power; d.color = color
    o = bpy.data.objects.new('lamp', d); scene.collection.objects.link(o); o.location = where
    o.rotation_euler = (-Vector(where)).to_track_quat('-Z', 'Y').to_euler()
lamp((-3.5, -4, 5), 3, 480); lamp((-1.5, -9, 1.5), 5, 330); lamp((4.5, -2.5, 1.5), 2, 130, (.75, .86, 1))
lamp((0, -6, -3.5), 4, 90, (1, .92, .85)); lamp((2.5, .9, 4), 1.2, 120, (1, .9, .78))

# The room the metal mirrors: bright above and in front, dark below and behind, so the edges stay crisp.
world = bpy.data.worlds.new('room'); scene.world = world; world.use_nodes = True
nodes = world.node_tree.nodes; link = world.node_tree.links.new
back = next(n for n in nodes if n.type == 'BACKGROUND'); back.inputs[1].default_value = .55
where, split, ramp, scale, front = (nodes.new('ShaderNode' + n) for n in ('TexCoord', 'SeparateXYZ', 'ValToRGB', 'MapRange', 'Math'))
front.operation = 'MULTIPLY_ADD'; front.inputs[1].default_value = -.75; scale.inputs[1].default_value = -1
link(where.outputs['Generated'], split.inputs[0]); link(split.outputs[1], front.inputs[0]); link(split.outputs[2], front.inputs[2])
link(front.outputs[0], scale.inputs[0]); link(scale.outputs[0], ramp.inputs[0]); link(ramp.outputs[0], back.inputs[0])
stops = ramp.color_ramp.elements; stops[0].color = (.02, .04, .1, 1); stops[1].color = (1, 1, 1, 1)
stops.new(.5).color = (.10, .16, .3, 1); stops.new(.56).color = (.45, .55, .8, 1)

lens = bpy.data.cameras.new('camera'); camera = bpy.data.objects.new('camera', lens); scene.collection.objects.link(camera); scene.camera = camera
camera.location = (0, -11, -.15); camera.rotation_euler = (pi / 2, 0, 0); lens.sensor_width = 36; lens.lens = 36 * 11 / (2.55 if small else 2.85)
scene.render.engine = 'CYCLES'; scene.cycles.samples = int(samples); scene.cycles.use_denoising = True; scene.cycles.max_bounces = 8
scene.render.resolution_x = scene.render.resolution_y = int(size)
scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - High Contrast'
scene.render.filepath = out; bpy.ops.render.render(write_still=True)
