# Blender scene for the FORM logo: three metal blades, blue, white and gold, turning into one form.
# Large picture:  blender -b --factory-startup -P blades.py -- large /full/path/brand/form-logo.png 1024 128
# Tiny icons:     blender -b --factory-startup -P blades.py -- small /full/path/brand/form-logo-small.png 512 128
# The small one is closer, with a darker background and brighter blades, so it stays clear at 16 pixels.
# It also runs without the Blender app: pip install bpy, then python blades.py -- large ...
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
    return m

root = bpy.data.objects.new('blades', None); scene.collection.objects.link(root)

def blade(turn, mat):
    """One tapered bar with a rounded tip, swept outward along a spiral that comes forward as it turns."""
    n = 320; path = []; verts = []
    for k in range(n + 1):
        t = 1 - (1 - k / n) ** 1.6  # more steps near the tip, so its curve is smooth
        a = math.radians(190) * t + turn; r = .20 + .66 * t ** .8
        end = max(0, (t - .8) / .2)
        width = (.2 + .8 * math.sin(pi / 2 * min(1, t / .74))) * math.sqrt(max(.0004, 1 - end * end))
        path.append((Vector((r * math.cos(a), .38 - .72 * t, r * math.sin(a))), Vector((.7 * math.cos(a), -1, .7 * math.sin(a))), width))
    for k, (p, up, width) in enumerate(path):
        along = (path[min(k + 1, n)][0] - path[max(k - 1, 0)][0]).normalized()
        up = (up - along * up.dot(along)).normalized(); side = along.cross(up)
        verts += [p + side * x * .35 * width + up * y * .12 * width for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    faces = [(k*4+j, k*4+(j+1) % 4, k*4+4+(j+1) % 4, k*4+4+j) for k in range(n) for j in range(4)] + [(3, 2, 1, 0), (n*4, n*4+1, n*4+2, n*4+3)]
    data = bpy.data.meshes.new('blade'); data.from_pydata(verts, [], faces); data.materials.append(mat)
    for f in data.polygons: f.use_smooth = True
    o = bpy.data.objects.new('blade', data); scene.collection.objects.link(o); o.parent = root
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    b = o.modifiers.new('edge', 'BEVEL'); b.width = .03; b.segments = 5; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(50); b.harden_normals = True

blue = material('blue', '2E78FF' if small else '0A55FF', .45, .26, .7)
white = material('white', 'FFFFFF' if small else 'F4F6FA', 0, .28, .6)
gold = material('gold', 'FFC02E' if small else 'FFB81F', .7, .26, .4)
for i, mat in enumerate((blue, white, gold)): blade(i * 2 * pi / 3 + .5, mat)
root.rotation_euler = (math.radians(8), 0, math.radians(-8))

# A navy wall behind, which catches the shadow but is not mirrored in the metal.
bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 1.75, 0), rotation=(pi / 2, 0, 0))
wall = bpy.context.object; wall.data.materials.append(material('navy', '081D5C' if small else '0A2468', 0, .6, 0)); wall.visible_glossy = False

def lamp(where, wide, power, color=(1, 1, 1)):
    d = bpy.data.lights.new('lamp', 'AREA'); d.shape = 'DISK'; d.size = wide; d.energy = power; d.color = color
    o = bpy.data.objects.new('lamp', d); scene.collection.objects.link(o); o.location = where
    o.rotation_euler = (-Vector(where)).to_track_quat('-Z', 'Y').to_euler()
lamp((-3.5, -4, 5), 3, 480); lamp((-1.5, -9, 1.5), 5, 330); lamp((4.5, -2.5, 1.5), 2, 130, (.75, .86, 1))
lamp((0, -6, -3.5), 4, 60, (.8, .88, 1)); lamp((2.5, .9, 4), 1.2, 120, (1, .9, .78))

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
camera.location = (-.1, -11, .02); camera.rotation_euler = (pi / 2, 0, 0); lens.sensor_width = 36; lens.lens = 36 * 11 / (2.4 if small else 2.6)
scene.render.engine = 'CYCLES'; scene.cycles.samples = int(samples); scene.cycles.use_denoising = True; scene.cycles.max_bounces = 8
scene.render.resolution_x = scene.render.resolution_y = int(size)
scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - High Contrast'
scene.render.filepath = out; bpy.ops.render.render(write_still=True)
