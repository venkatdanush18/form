# Blender scene for the FORM logo: a glass bulb with a brass gear inside, on blue paper.
# Large picture:  blender -b --factory-startup -P bulb.py -- large /full/path/brand/form-logo.png 1024 256
# Tiny icons:     blender -b --factory-startup -P bulb.py -- small /full/path/brand/form-logo-small.png 512 256
# The small one has a bigger, simpler gear and a white back inside the glass, so it stays clear at 16 pixels.
import bmesh, bpy, math, os, sys
from mathutils import Euler, Matrix, Vector
kind, out, size, samples = sys.argv[sys.argv.index('--') + 1:][:4]
small = kind == 'small'; pi = math.pi
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def material(name, color, metal=0, rough=.3, glass=0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    i = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs
    i['Base Color'].default_value = (*color, 1); i['Metallic'].default_value = metal; i['Roughness'].default_value = rough
    i['Transmission Weight'].default_value = glass; i['IOR'].default_value = 1.45
    return m

def mesh(name, verts, faces, mat, smooth):
    data = bpy.data.meshes.new(name); data.from_pydata(verts, [], faces); data.update()
    o = bpy.data.objects.new(name, data); scene.collection.objects.link(o); data.materials.append(mat)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=.0004); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth)); return o

def lathe(name, outline, mat, smooth=40, n=192):
    """Turns a (radius, height) outline round the upright axis."""
    k = len(outline); verts = [(max(r, 1e-4)*math.cos(2*pi*i/n), max(r, 1e-4)*math.sin(2*pi*i/n), z) for i in range(n) for r, z in outline]
    return mesh(name, verts, [(i*k+j, (i+1) % n*k+j, (i+1) % n*k+j+1, i*k+j+1) for i in range(n) for j in range(k-1)], mat, smooth)

def prism(name, rings, depth, mat, bevel):
    """Extrudes an outline, with holes given as more rings, and rounds its edges."""
    bm = bmesh.new()
    for ring in rings:
        vs = [bm.verts.new((x, y, -depth)) for x, y in ring]
        for a, b in zip(vs, vs[1:] + vs[:1]): bm.edges.new((a, b))
    bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=True, edges=bm.edges[:])
    ex = bmesh.ops.extrude_face_region(bm, geom=bm.faces[:])
    bmesh.ops.translate(bm, vec=(0, 0, depth*2), verts=[v for v in ex['geom'] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    data = bpy.data.meshes.new(name); bm.to_mesh(data); o = bpy.data.objects.new(name, data); scene.collection.objects.link(o); data.materials.append(mat)
    b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 3; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(50)
    for p in data.polygons: p.use_smooth = True
    o.modifiers.new('w', 'WEIGHTED_NORMAL').weight = 100; return o

def wire(points, radius, mat):
    c = bpy.data.curves.new('wire', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = radius; c.bevel_resolution = 8; c.use_fill_caps = True
    s = c.splines.new('BEZIER'); s.bezier_points.add(len(points)-1)
    for b, p in zip(s.bezier_points, points): b.co = p; b.handle_left_type = b.handle_right_type = 'AUTO'
    c.materials.append(mat); scene.collection.objects.link(bpy.data.objects.new('wire', c))

circle = lambda r, n=96: [(r*math.cos(2*pi*i/n), r*math.sin(2*pi*i/n)) for i in range(n)]
def gear(teeth, m, phase):
    r = teeth*m/2; p = 2*pi/teeth
    return [(rad*math.cos(phase+i*p+off*p), rad*math.sin(phase+i*p+off*p)) for i in range(teeth) for off, rad in ((-.32, r-1.2*m), (-.13, r+.95*m), (.13, r+.95*m), (.32, r-1.2*m))]

brass = material('brass', (.80, .28, .025) if small else (.95, .58, .18), 1, .3 if small else .17); steel = material('steel', (.72, .74, .77), 1, .15)
glass = material('glass', (1, 1, 1), 0, 0, .975)

# Glass
outline = [(.30, .58), (.30, .66)]; dome = [(.78*math.cos(a), 1.62+.78*math.sin(a)) for a in [-1.02+(pi/2+1.02)*i/60 for i in range(1, 61)]]
x, z = dome[0]; outline += [(.30+(x-.30)*(k/8)**1.6, .66+(z-.66)*(k/8)**.8) for k in range(1, 8)] + dome
o = lathe('glass', outline, glass, 80); s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = .02; s.offset = -1
if small:   # the back half of the bulb, just inside the glass
    ring = [(r-.035, z) for r, z in outline[1:] if r > .04]; k = len(ring)
    mesh('back', [(q*math.cos(pi*i/64), q*math.sin(pi*i/64), z) for i in range(65) for q, z in ring], [(i*k+j, (i+1)*k+j, (i+1)*k+j+1, i*k+j+1) for i in range(64) for j in range(k-1)], white := material('back', (.9, .95, 1), 0, .8), 80)
    i = next(n for n in white.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs; i['Emission Color'].default_value = (.9, .95, 1, 1); i['Emission Strength'].default_value = .8   # keeps it white in the shade
else: lathe('stem', [(0, .60), (.13, .60), (.10, .78), (.05, .95), (0, .98)], glass)
# Screw base, with fewer and deeper threads in the tiny icon
turns, deep = (2.5, .05) if small else (4, .028)
lathe('base', [(0, 0), (.12, 0), (.16, .05), (.27, .13)] + [(.315+deep*math.sin(2*pi*turns*k/80), .14+.46*k/80) for k in range(81)] + [(.32, .64), (.29, .67)], brass)
lathe('tip', [(0, -.08), (.08, -.05), (.11, .02), (0, .03)], material('tip', (.03, .03, .035), 0, .3))
# Gear held by two wires
if small: parts = [prism('gear', [gear(8, .115, .2), circle(.17)], .07, brass, .02)]
else:
    arm = lambda a: [(u*math.cos(a)-v*math.sin(a), u*math.sin(a)+v*math.cos(a)) for u, v in ((.09, -.03), (.23, -.03), (.23, .03), (.09, .03))]
    parts = [prism('gear', [gear(14, .062, .2), circle(.2)], .055, brass, .012), prism('hub', [circle(.115), circle(.06)], .07, brass, .01)] + [prism('arm', [arm(pi/2+2*pi*k/3)], .045, brass, .006) for k in range(3)]
for p in parts: p.matrix_world = Matrix.Translation((0, 0, 1.60)) @ Euler((pi/2, 0, math.radians(-24))).to_matrix().to_4x4()
for side in (-1, 1): wire([(side*.05, 0, .8), (side*.10, 0, 1.0), (side*.25, 0, 1.24)], .026 if small else .013, steel)

# Studio: one sheet of blue paper that curves up behind the bulb, and soft lights
profile = [(-2.3, 0), (2.2, 0)] + [(2.2+2.2*math.sin(pi/40*k), 2.2-2.2*math.cos(pi/40*k)) for k in range(1, 21)] + [(4.4, 14)]
mesh('paper', [(w, y, z) for y, z in profile for w in (-14, 14)], [(2*i, 2*i+1, 2*i+3, 2*i+2) for i in range(len(profile)-1)], material('paper', (.003, .075, .56), 0, .85), 60)
def light(at, energy, width, height, color=(1, .98, .95)):
    d = bpy.data.lights.new('light', 'AREA'); d.energy = energy; d.shape = 'RECTANGLE'; d.size = width; d.size_y = height; d.color = color
    o = bpy.data.objects.new('light', d); scene.collection.objects.link(o); o.location = at; o.rotation_euler = (Vector((0, 0, 1))-Vector(at)).to_track_quat('-Z', 'Y').to_euler()
light((-4, -3.2, 4.6), 520, 2.4, 3.2, (1, .97, .92)); light((4.6, -2.5, 2.4), 90, 2.5, 3.5, (.9, .95, 1)); light((2.6, 2.6, 4.6), 260, 1.6, 1.6)
light((0, -7, 5), 70, 3, 3); light((0, -11.5, 4.5), 330, 7, 6); light((0, -4.6, -.9), 300, 11, 4.2)   # the last one lights the brass from below
world = bpy.data.worlds.new('world'); scene.world = world; world.use_nodes = True; nodes = world.node_tree.nodes
bg = next(n for n in nodes if n.type == 'BACKGROUND'); env = nodes.new('ShaderNodeTexEnvironment'); bg.inputs[1].default_value = .42
env.image = bpy.data.images.load(os.path.join(bpy.utils.resource_path('LOCAL'), 'datafiles/studiolights/world/studio.exr')); world.node_tree.links.new(env.outputs[0], bg.inputs[0])

cam = bpy.data.cameras.new('camera'); cam.lens = 124 if small else 118; c = bpy.data.objects.new('camera', cam); scene.collection.objects.link(c); scene.camera = c
c.location = (0, -9, 3); c.rotation_euler = (Vector((0, 0, 1.19))-c.location).to_track_quat('-Z', 'Y').to_euler()
r = scene.render; r.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = int(samples); scene.cycles.use_denoising = True; scene.cycles.max_bounces = 14
r.threads_mode = 'FIXED'; r.threads = 5; r.resolution_x = r.resolution_y = int(size)
scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Punchy'; scene.view_settings.exposure = .1
r.image_settings.file_format = 'PNG'; r.filepath = out; bpy.ops.render.render(write_still=True)
