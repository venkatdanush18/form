# Blender scene for the FORM logo: a globe cut open to show its layers.
# 1. Run shells.py first. 2. blender -b --factory-startup -P globe.py -- /full/path/brand/form-logo.png 1024 160
# It renders on the processor, which takes a few minutes.
import bpy, os, sys, math
from mathutils import Vector
out, size, samples = sys.argv[sys.argv.index('--')+1:][:3]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
view = Vector((1, -1, .82)).normalized()

def mat(name, color, metal=0, rough=.3, coat=0, bump=0, scale=8, emit=None, power=0, sss=0, vary=0, stretch=(1,1,1)):
    m = bpy.data.materials.new(name); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = next(x for x in n if x.type == 'BSDF_PRINCIPLED'); i = b.inputs
    i['Base Color'].default_value = (*color, 1); i['Metallic'].default_value = metal; i['Roughness'].default_value = rough
    i['Coat Weight'].default_value = coat; i['Coat Roughness'].default_value = .04
    if sss: i['Subsurface Weight'].default_value = sss; i['Subsurface Radius'].default_value = (.3, .12, .04)
    if emit: i['Emission Color'].default_value = (*emit, 1); i['Emission Strength'].default_value = power
    if bump or vary:
        tc = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch
        t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = scale; t.inputs['Detail'].default_value = 10; t.inputs['Roughness'].default_value = .62
        l.new(tc.outputs['Object'], mp.inputs[0]); l.new(mp.outputs[0], t.inputs['Vector'])
        if bump:
            bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = .03
            l.new(t.outputs[0], bp.inputs['Height']); l.new(bp.outputs[0], i['Normal'])
        if vary:
            r = n.new('ShaderNodeMapRange'); r.inputs[1].default_value = .3; r.inputs[2].default_value = .7; r.inputs[3].default_value = max(.03, rough-vary); r.inputs[4].default_value = rough+vary
            l.new(t.outputs[0], r.inputs[0]); l.new(r.outputs[0], i['Roughness'])
    return m

def ball(r, name):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=192, ring_count=96); o = bpy.context.object; o.name = name; return o

def shell(material):
    """Loads a shell made by shells.py and shades it smoothly without marks on the flat faces."""
    bpy.ops.wm.stl_import(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), material.name + '.stl')); o = bpy.context.object
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(25))
    w = o.modifiers.new('normals', 'WEIGHTED_NORMAL'); w.keep_sharp = True; w.weight = 100
    o.data.materials.clear(); o.data.materials.append(material)

shell(mat('blue', (.012, .19, .88), .35, .24, 1, .04, 5, vary=.08))
shell(mat('copper', (.72, .20, .07), 1, .34, 0, .35, 14, vary=.12))
shell(mat('gold', (.62, .30, .07), 1, .26, 0, .22, 20, vary=.1))
core = ball(.265, 'core'); core.location = Vector((1, -1, 1)).normalized()*.40; bpy.ops.object.shade_smooth()
m = mat('core', (.25, .08, .01), 0, .16, 1, emit=(1, .4, .06), power=2.6)
n, l = m.node_tree.nodes, m.node_tree.links; b = next(x for x in n if x.type == 'BSDF_PRINCIPLED')
t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 5; t.inputs['Detail'].default_value = 6; t.inputs['Distortion'].default_value = 1.2
c = n.new('ShaderNodeValToRGB'); c.color_ramp.elements[0].position = .36; c.color_ramp.elements[0].color = (1, .24, .01, 1)
c.color_ramp.elements[1].position = .62; c.color_ramp.elements[1].color = (1, .66, .13, 1)
tc = n.new('ShaderNodeTexCoord'); l.new(tc.outputs['Object'], t.inputs['Vector']); l.new(t.outputs[0], c.inputs[0]); l.new(c.outputs[0], b.inputs['Emission Color'])
core.data.materials.append(m)

# Wall behind the globe
wall = mat('wall', (.006, .012, .038), 0, .8, 0, .06, 60)
q = view.to_track_quat('Z', 'Y')
bpy.ops.mesh.primitive_plane_add(size=30, location=-view*2.0, rotation=q.to_euler()); bpy.context.object.data.materials.append(wall)

def area(loc, energy, s, color, target=(0,0,0)):
    d = bpy.data.lights.new('l', 'AREA'); d.energy = energy; d.size = s; d.color = color
    o = bpy.data.objects.new('l', d); sc.collection.objects.link(o)
    # positions are given as seen by the camera: right, up, toward
    p = q @ Vector(loc); o.location = p; o.rotation_euler = (Vector(target)-p).to_track_quat('-Z', 'Y').to_euler()
area((-3.0, 2.9, -.6), 420, 2.0, (1, .98, .95))   # bright window reflected on the upper left
area((3.3, -1.0, -.7), 260, 1.6, (.35, .75, 1))    # cool edge on the lower right
area((-1.6, 3.6, 3.6), 130, 1.4, (1, .97, .93))    # main light into the cut
area((2.6, .8, 4.0), 45, 2.0, (.8, .9, 1))
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
bg = next(x for x in w.node_tree.nodes if x.type == 'BACKGROUND'); bg.inputs[0].default_value = (.10, .16, .30, 1); bg.inputs[1].default_value = .35
cam = bpy.data.cameras.new('c'); cam.lens = 90; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
co.location = view*6.7; co.rotation_euler = q.to_euler()

sc.render.engine = 'CYCLES'; sc.cycles.samples = int(samples); sc.cycles.use_denoising = True
sc.cycles.device = 'CPU'; sc.render.threads_mode = 'FIXED'; sc.render.threads = 7
sc.render.resolution_x = sc.render.resolution_y = int(size); sc.view_settings.view_transform = 'AgX'; sc.view_settings.exposure = .3
try: sc.view_settings.look = 'AgX - Punchy'
except Exception as e: print(e)
sc.render.image_settings.file_format = 'PNG'; sc.render.filepath = out; bpy.ops.render.render(write_still=True)
