# Blender scene for the FORM logo: a bird put together from simple metal plates, in FORM's blue and white with a gold beak.
# Large picture:  blender -b --factory-startup -P bird.py -- large /full/path/brand/form-logo.png 1024 128
# Tiny icons:     blender -b --factory-startup -P bird.py -- small /full/path/brand/form-logo-small.png 512 128
# The small one is closer, with wider gaps between the plates, so it stays clear at 16 pixels.
# It also runs without the Blender app: pip install bpy, then python bird.py -- large ...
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

# The bird: flat plates between named corners (across, up, forward), with thin gaps so that they read as separate pieces.
corners = dict(beak=(-1.28, .34, -.05), crown=(-.86, .52, -.1), throat=(-.80, .20, -.32), shoulder=(-.42, .16, -.05), chest=(-.28, -.42, -.42),
               back=(.28, -.02, -.25), belly=(.35, -.45, -.1), tail_low=(1.22, -.72, .1), tail_high=(1.12, -.18, .15),
               ridge=(-.02, .42, -.5), wing=(.72, 1.16, -.15), wing_end=(.60, .16, -.05), far_wing=(-.52, 1.18, .45), far_base=(.05, .35, .25))
plates = [('beak crown throat', 'FFB000'), ('crown shoulder throat', 'FFFFFF'), ('throat shoulder chest', 'DCEBFF'), ('shoulder back chest', '3D8BFF'),
          ('back belly chest', '1F6DFF'), ('back tail_low belly', '1A62FF'), ('back tail_high tail_low', '4A92FF'), ('shoulder wing ridge', 'EAF3FF'),
          ('ridge wing wing_end', '6CB2FF'), ('shoulder ridge back', '2C7BFF'), ('ridge back wing_end', '1F6DFF'), ('shoulder far_wing far_base', '8FC2FF')]
gap = .034 if small else .024
for i, (names, color) in enumerate(plates):
    tri = [Vector((corners[n][0], corners[n][2], corners[n][1])) for n in names.split()]
    middle = sum(tri, Vector()) / 3; tri = [middle + (p - middle) * (1 - gap / max(.2, (p - middle).length)) for p in tri]
    face = (tri[1] - tri[0]).cross(tri[2] - tri[0]).normalized(); face = face if face.y < 0 else -face
    data = bpy.data.meshes.new('plate'); data.from_pydata([p + face * .04 for p in tri] + [p - face * .05 for p in tri], [], [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)])
    data.materials.append(material(f'plate {i}', color, .35, .25, .8)[0])
    for f in data.polygons: f.use_smooth = True
    o = bpy.data.objects.new('plate', data); scene.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    b = o.modifiers.new('edge', 'BEVEL'); b.width = .018; b.segments = 3; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(35); b.harden_normals = True

# A navy wall behind, which catches the shadow but is not mirrored in the metal.
bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 1.75, 0), rotation=(pi / 2, 0, 0))
wall = bpy.context.object; wall.data.materials.append(material('wall', '040E30', 0, .6, 0)[0]); wall.visible_glossy = False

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
camera.location = (-.03, -11, .22); camera.rotation_euler = (pi / 2, 0, 0); lens.sensor_width = 36; lens.lens = 36 * 11 / (2.62 if small else 2.95)
scene.render.engine = 'CYCLES'; scene.cycles.samples = int(samples); scene.cycles.use_denoising = True; scene.cycles.max_bounces = 8
scene.render.resolution_x = scene.render.resolution_y = int(size)
scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - High Contrast'
scene.render.filepath = out; bpy.ops.render.render(write_still=True)
