"""Renders the hero frame sequence. The scene is built from code, so it can always be re-rendered.

  TABLE=1 blender -b -P source/render.py -- d    picks the scroll positions to render, into frames/d/index.json
  blender -b -P source/render.py -- d            all landscape frames in that table into frames/d/
  blender -b -P source/render.py -- m            all portrait frames into frames/m/
  blender -b -P source/render.py -- d OUT 0 .5 1  test stills at those progress values
  DROP=1 blender -b -P source/render.py -- d     opening pictures into frames/intro/d/ (DROP=check: path test only)
  LOOP=1 blender -b -P source/render.py -- d     the sphere's endless loop into frames/loop/d/
With DROP=1 or LOOP=1, numbers after OUT pick single pictures. Q sets the WebP quality (default 74).
RESUME=1 skips pictures that already exist. TARGET_PX sets how far things may move between two table entries.
"""
import json
import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index('--') + 1:]
KEY = args[0]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.append(os.path.join(ROOT, 'source'))
sys.dont_write_bytecode = True
from accessories import EAR_LEFT, EAR_RIGHT, headphones, pixel_glasses  # noqa: E402
SET = 'intro' if os.environ.get('DROP') else 'loop' if os.environ.get('LOOP') else ''
OUT = args[1] if len(args) > 1 else os.path.join(ROOT, 'public', 'frames', SET, KEY)
STILLS = [float(a) for a in args[2:]]
DONE = .88  # the sphere is finished here: the last scroll picture, which is also loop picture 0001
TARGET_PX = float(os.environ.get('TARGET_PX', 12))  # pixels of the picture; 10 made the download too big
SIZE = {'d': (1600, 900), 'm': (720, 1280)}[KEY]

STRANDS, POINTS, VOXELS = 110, 48, 420
LOOP_COUNT = 72  # must match LOOP in lib/hero-engine.js
ALPHA_UNTIL = .36  # scroll pictures up to here are transparent, so the name shows behind the bust
TAU = math.tau
SPHERE_RADIUS = .038  # cable thickness in the finished sphere
random.seed(7)


def clamp(v):
    return min(1.0, max(0.0, v))


def span(p, a, b):
    t = clamp((p - a) / (b - a))
    return t * t * (3 - 2 * t)


def linear(rgb):
    return tuple((c / 255 / 12.92) if c / 255 <= .04045 else ((c / 255 + .055) / 1.055) ** 2.4 for c in rgb) + (1,)


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def link(obj):
    scene.collection.objects.link(obj)
    return obj


def material(name, color, rough=.5, metal=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = linear(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = linear(emit)
        b.inputs['Emission Strength'].default_value = strength
    return m




def braided_sheath():
    """Woven off-white fabric: two crossing thread directions, driven by the cable's UVs (U runs along it)."""
    m = bpy.data.materials.new('cable')
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')

    def op(kind, a, b=None):
        n = nt.nodes.new('ShaderNodeMath')
        n.operation = kind
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            elif v is not None:
                nt.links.new(v, n.inputs[i])
        return n.outputs[0]

    def remap(value, low, high):
        n = nt.nodes.new('ShaderNodeMapRange')
        n.inputs['To Min'].default_value, n.inputs['To Max'].default_value = low, high
        nt.links.new(value, n.inputs['Value'])
        return n.outputs[0]

    uv = nt.nodes.new('ShaderNodeTexCoord')
    xyz = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(uv.outputs['UV'], xyz.inputs[0])
    along = op('MULTIPLY', xyz.outputs['X'], 80.0)
    around = op('MULTIPLY', xyz.outputs['Y'], 8.0)  # whole number, so the seam is invisible
    threads = [op('ABSOLUTE', op('SINE', op('MULTIPLY', op(kind, along, around), math.pi))) for kind in ('ADD', 'SUBTRACT')]
    weave = op('MULTIPLY', threads[0], op('ADD', .35, op('MULTIPLY', threads[1], .65)))

    fibre = nt.nodes.new('ShaderNodeTexNoise')
    fibre.inputs['Scale'].default_value = 55
    nt.links.new(uv.outputs['Object'], fibre.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    stops = ramp.color_ramp.elements
    stops[0].position, stops[0].color = 0.0, linear((92, 94, 102))
    stops[1].position, stops[1].color = .75, linear((190, 192, 200))
    nt.links.new(op('ADD', weave, op('MULTIPLY', op('SUBTRACT', fibre.outputs[0], .5), .5)), ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bsdf.inputs['Base Color'])

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Distance'].default_value = .012
    bump.inputs['Strength'].default_value = .8
    nt.links.new(op('ADD', weave, op('MULTIPLY', fibre.outputs[0], .25)), bump.inputs['Height'])
    nt.links.new(bump.outputs[0], bsdf.inputs['Normal'])
    nt.links.new(remap(weave, .78, .5), bsdf.inputs['Roughness'])
    bsdf.inputs['Sheen Weight'].default_value = .35
    bsdf.inputs['Sheen Roughness'].default_value = .4
    return m


def metal(name, color, rough):
    """Machined metal with uneven polish, so reflections break up like a real part."""
    m = material(name, color, rough, 1.0)
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    coord = nt.nodes.new('ShaderNodeTexCoord')
    stretch = nt.nodes.new('ShaderNodeMapping')
    stretch.inputs['Scale'].default_value = (3, 3, 38)  # brushed rings around the part
    grain = nt.nodes.new('ShaderNodeTexNoise')
    grain.inputs['Scale'].default_value = 1.4
    grain.inputs['Detail'].default_value = 5
    spread = nt.nodes.new('ShaderNodeMapRange')
    spread.inputs['From Min'].default_value, spread.inputs['From Max'].default_value = .3, .7
    spread.inputs['To Min'].default_value, spread.inputs['To Max'].default_value = rough * .55, rough * 1.9
    nt.links.new(coord.outputs['Object'], stretch.inputs['Vector'])
    nt.links.new(stretch.outputs[0], grain.inputs['Vector'])
    nt.links.new(grain.outputs[0], spread.inputs['Value'])
    nt.links.new(spread.outputs[0], bsdf.inputs['Roughness'])
    return m


# One accent drives everything that is coloured in the scene. The owner's choice is vibrant golden yellow;
# the others are Apple's dark-mode system colours, rendered with ACCENT=orange, blue or yellow.
ACCENT = {'blue': (0, 145, 255), 'orange': (255, 146, 48), 'yellow': (255, 214, 0),
          'gold': (255, 186, 10)}[os.environ.get('ACCENT', 'gold')]


def shade(k):
    return tuple(round(c * k) for c in ACCENT)


def tint(white):
    return tuple(round(c + (255 - c) * white) for c in ACCENT)


cable_mat = braided_sheath()
tip_mat = metal('accent metal', tint(.2), .24)
neon_mat = material('neon', ACCENT, .35, 0, shade(.9), 1.9)  # lit sleeve on each tip
lens_mat = material('lens', ACCENT, .3, 0, shade(.92), 2.4)
MARBLE_GRAY = (196, 197, 202)  # whitish gray stone
voxel_mat = material('voxel', MARBLE_GRAY, .4)
bokeh_mat = material('bokeh', ACCENT, 1, 0, ACCENT, 1.8)


# ---------- the bust (Meshy model from source/new-bust/level-views, face fitted by source/fit_face.py) ----------
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'source', 'new-bust', 'bust-level-face.glb'))
head = next(o for o in scene.collection.all_objects if o.type == 'MESH')
# bake size and position into the mesh, so object coordinates match the scene. It faces -Y, toward the camera.
# The top of the hair sits at BUST_TOP; the lower body runs past the bottom of the picture, with no stand.
BUST_SCALE, BUST_TOP = 1.86, 1.30  # low enough for the headband to clear the page menu
head.data.transform(Matrix.Translation((0, 0, BUST_TOP - .951 * BUST_SCALE)) @ Matrix.Scale(BUST_SCALE, 4) @ head.matrix_world)
head.parent = None
head.matrix_world = Matrix.Identity(4)
assert abs(max(v.co.z for v in head.data.vertices) - BUST_TOP) < .02, 'the top of the hair moved'
assert min(v.co.z for v in head.data.vertices) < -1.95, 'the body must reach past the bottom of the picture'

HEAD_TURN = -30.0                  # degrees; negative turns the face toward the left of the picture
NECK_AXIS = (.02, -.08)            # the upright line the head turns around, measured on the neck
LOWERED = BUST_TOP - 1.40          # the neck and hair heights below were measured with the top at 1.40


def turn_head(obj, degrees):
    """Turns the head on the neck. The twist fades out down the neck; shoulders and toga stay put."""
    # The file splits the surface along texture seams and stores fixed shading directions. Join the
    # seams (texture coordinates stay per face corner) so the twisted neck shades smoothly.
    bpy.context.view_layer.objects.active = obj
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
    welded = bmesh.new()
    welded.from_mesh(obj.data)
    bmesh.ops.remove_doubles(welded, verts=welded.verts, dist=1e-6)
    welded.to_mesh(obj.data)
    welded.free()
    mesh = obj.data
    mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
    co = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)

    def smooth(low, high, value):
        t = np.clip((value - low) / (high - low), 0, 1)
        return t * t * (3 - 2 * t)

    x, y, z = co[:, 0] - NECK_AXIS[0], co[:, 1] - NECK_AXIS[1], co[:, 2] - LOWERED
    height = smooth(-.80, -.37, z)                     # all of the turn at the chin, none at the neck's base
    allowed = .60 + .62 * smooth(-.40, -.27, z)        # wide enough for the beard, too narrow for the toga
    amount = height * (1 - smooth(allowed, allowed + .2, np.hypot(x, y)) * (1 - smooth(-.24, -.14, z)))
    angle = np.radians(degrees) * amount
    turned = co.copy()
    turned[:, 0] = NECK_AXIS[0] + x * np.cos(angle) - y * np.sin(angle)
    turned[:, 1] = NECK_AXIS[1] + x * np.sin(angle) + y * np.cos(angle)
    assert np.abs(turned - co)[z < -.82].max() < 1e-6, 'the shoulders and brooch must not move'
    assert (amount[z > -.1] > .999).all(), 'the whole head must turn together'
    mesh.vertices.foreach_set('co', turned.ravel())
    mesh.update()


def satin_gold(name, color, rough, metal_amount):
    m = material(name, color, rough, metal_amount)
    next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Specular IOR Level'].default_value = .12
    return m


# Accessories, fitted while the head faces forward. They keep their colour while the bust breaks up.
def knitted(m):
    """Adds the fine woven bumps of the ear cushions and mesh headband."""
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    coord = nt.nodes.new('ShaderNodeTexCoord')
    weave = nt.nodes.new('ShaderNodeTexVoronoi')
    weave.inputs['Scale'].default_value = 120
    nt.links.new(coord.outputs['Object'], weave.inputs['Vector'])
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Distance'].default_value, bump.inputs['Strength'].default_value = .007, .9
    nt.links.new(weave.outputs['Distance'], bump.inputs['Height'])
    nt.links.new(bump.outputs[0], bsdf.inputs['Normal'])
    return m


# One accent for everything worn. Most of the colour is the material's own glow, so flat glasses and
# rounded cups look the same wherever the lights fall; the darker surface stops highlights washing out.
SILVER = (204, 207, 212)  # headphones: Apple AirPods Max in silver, no glow
accent_mat = material('accent', SILVER, .30, .88)
# The lens front is one flat plane, so for a few scroll frames it mirrors a lamp all at once and turns
# pale. Its own copy of the colour has no shine and takes less lamp light, with more of its own glow.
glasses_mat = material('accent flat', (14, 14, 16), .7)  # the glasses are matte black
next(n for n in glasses_mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Specular IOR Level'].default_value = 0
worn = [headphones(head, accent_mat, knitted(material('accent knit', (220, 222, 227), .9)),
                   metal('accent steel', (199, 202, 209), .2)),
        # the same colour as the headphones; the pixel highlights stay white
        pixel_glasses(head, glasses_mat, material('pixel white', (246, 242, 232), .4),
                      os.path.join(ROOT, 'source', 'new-bust', 'glasses-model', 'ThugLife.blend'))]

turn_head(head, HEAD_TURN)
# they sit on the part of the head that turns as one piece, so they get the same turn about the same line
swing_with_head = (Matrix.Translation((*NECK_AXIS, 0)) @ Matrix.Rotation(math.radians(HEAD_TURN), 4, 'Z')
                   @ Matrix.Translation((-NECK_AXIS[0], -NECK_AXIS[1], 0)))
for part in worn:
    part.data.transform(swing_with_head @ part.matrix_world)
    part.matrix_world = Matrix.Identity(4)

# surface samples for the voxels and cable roots, taken before the bust moves
surface = [(v.co.copy(), v.normal.copy()) for v in head.data.vertices]


SKIN_TONE = .40                 # linear brightness of the painted skin, which becomes plain stone
MARBLE_DETAIL = .44             # 0 = one flat stone colour, 1 = all the painted light and dark


def add_dissolve(m):
    """Keeps the marble textures, then spreads white contour lines over them as 'dissolve' rises."""
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')

    def node(kind, **inputs):
        n = nt.nodes.new(kind)
        for k, v in inputs.items():
            n.inputs[k].default_value = v
        return n

    def math_node(op, a, b=None):
        n = nt.nodes.new('ShaderNodeMath')
        n.operation = op
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            elif v is not None:
                nt.links.new(v, n.inputs[i])
        return n.outputs[0]

    coord = nt.nodes.new('ShaderNodeTexCoord')
    warp = node('ShaderNodeTexNoise', Scale=1.6, Detail=1.0)
    nt.links.new(coord.outputs['Object'], warp.inputs['Vector'])
    xyz = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(coord.outputs['Object'], xyz.inputs[0])
    phase = math_node('ADD', xyz.outputs['Z'], math_node('MULTIPLY', warp.outputs[0], .75))
    lines = math_node('GREATER_THAN', math_node('SINE', math_node('MULTIPLY', phase, 118.0)), .1)

    amount = nt.nodes.new('ShaderNodeValue')
    amount.name = 'dissolve'
    patches = node('ShaderNodeTexNoise', Scale=2.3, Detail=3.0)
    nt.links.new(coord.outputs['Object'], patches.inputs['Vector'])
    reach = math_node('ADD', patches.outputs[0], math_node('MULTIPLY', xyz.outputs['X'], .12))
    mask = nt.nodes.new('ShaderNodeMapRange')
    mask.inputs['From Min'].default_value = 0
    mask.inputs['From Max'].default_value = .05
    nt.links.new(math_node('SUBTRACT', amount.outputs[0], math_node('SUBTRACT', reach, .15)), mask.inputs['Value'])

    def mix(factor, a, b):
        n = nt.nodes.new('ShaderNodeMix')
        n.data_type = 'RGBA'
        nt.links.new(factor, n.inputs['Factor'])
        for name, v in (('A', a), ('B', b)):
            sock = next(s for s in n.inputs if s.name == name and s.type == 'RGBA')
            if isinstance(v, tuple):
                sock.default_value = v
            else:
                nt.links.new(v, sock)
        return next(s for s in n.outputs if s.type == 'RGBA')

    striped = mix(lines, linear((58, 60, 68)), linear((205, 207, 214)))
    base = bsdf.inputs['Base Color']
    lift = node('ShaderNodeGamma', Gamma=.97)
    nt.links.new(base.links[0].from_socket, lift.inputs['Color'])
    # Gray statuary marble. The painted colours become one stone; only a trace of
    # their light and dark stays, so brows, eyes and beard still read.
    lum = node('ShaderNodeRGBToBW')
    nt.links.new(lift.outputs[0], lum.inputs[0])
    tone = math_node('POWER', math_node('MINIMUM', math_node('DIVIDE', lum.outputs[0], SKIN_TONE), 1.15), MARBLE_DETAIL)
    clouds = node('ShaderNodeTexNoise', Scale=1.7, Detail=7.0, Distortion=1.6)
    nt.links.new(coord.outputs['Object'], clouds.inputs['Vector'])
    vein = math_node('SUBTRACT', 1.0, math_node('MULTIPLY', math_node('ABSOLUTE', math_node('SUBTRACT', clouds.outputs[0], .5)), 38.0))
    vein = math_node('MULTIPLY', math_node('MAXIMUM', vein, 0.0), .09)  # faint grey veins
    stone = nt.nodes.new('ShaderNodeVectorMath')
    stone.operation = 'SCALE'
    stone.inputs[0].default_value = linear(MARBLE_GRAY)[:3]
    nt.links.new(math_node('MULTIPLY', tone, math_node('SUBTRACT', 1.0, vein)), stone.inputs['Scale'])
    gray_part = mix(mask.outputs[0], stone.outputs[0], striped)
    nt.links.new(gray_part, base.node.inputs['Base Color'])
    contour = mask.outputs[0]
    bump = node('ShaderNodeBump', Distance=.02)
    nt.links.new(math_node('MULTIPLY', lines, contour), bump.inputs['Height'])
    normal = bsdf.inputs['Normal']
    carve = node('ShaderNodeBump', Distance=.016, Strength=.75)  # painted strands become carved ones
    nt.links.new(lum.outputs[0], carve.inputs['Height'])
    if normal.is_linked:
        nt.links.new(normal.links[0].from_socket, carve.inputs['Normal'])
    nt.links.new(carve.outputs[0], bump.inputs['Normal'])
    nt.links.new(bump.outputs[0], normal)
    return amount.outputs[0]


dissolve = add_dissolve(head.data.materials[0])
# softer shine than the export, so the studio lights don't wash the face out
skin = next(n for n in head.data.materials[0].node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
for link_ in list(skin.inputs['Metallic'].links):
    head.data.materials[0].node_tree.links.remove(link_)
skin.inputs['Metallic'].default_value = 0
skin.inputs['Specular IOR Level'].default_value = .22
for link_ in list(skin.inputs['Roughness'].links):
    head.data.materials[0].node_tree.links.remove(link_)
skin.inputs['Roughness'].default_value = .52
for n in head.data.materials[0].node_tree.nodes:
    if n.type == 'NORMAL_MAP':
        n.inputs['Strength'].default_value = .5  # softens painted-on pores and cracks
skin.inputs['Subsurface Weight'].default_value = .12  # light sinks slightly into marble
skin.inputs['Subsurface Scale'].default_value = .03


def new_mesh(kind, mat, **kw):
    getattr(bpy.ops.mesh, kind)(**kw)
    o = bpy.context.object
    bpy.ops.object.shade_smooth()
    o.data.materials.append(mat)
    mesh = o.data
    bpy.data.objects.remove(o)
    return mesh




def lathe(profile, glow_from, sides=24):
    """Spins (radius, height) pairs around Z. Faces from index glow_from onward use the glowing material."""
    bm = bmesh.new()
    rings = [[bm.verts.new((r * math.cos(k * TAU / sides), r * math.sin(k * TAU / sides), z)) for k in range(sides)]
             for r, z in profile]
    for j, (low, high) in enumerate(zip(rings, rings[1:])):
        for k in range(sides):
            face = bm.faces.new((low[k], low[(k + 1) % sides], high[(k + 1) % sides], high[k]))
            face.material_index = 1 if j >= glow_from else 2 if 7 <= j <= 12 else 0
            face.smooth = True
    mesh = bpy.data.meshes.new('ferrule')
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(tip_mat)
    mesh.materials.append(lens_mat)
    mesh.materials.append(neon_mat)
    mesh.set_sharp_from_angle(angle=math.radians(35))
    return mesh


# rings 7 to 12 are the front half of the sleeve, which glows too
FERRULE = [(.01, -.5), (1.02, -.5), (1.12, -.47), (1.12, -.36), (.94, -.34), (.94, -.29), (1.12, -.27),
           (1.12, .08), (.92, .10), (.92, .15), (1.12, .17), (1.12, .29), (.98, .33), (.74, .35),
           (.72, .41), (.56, .47), (.30, .50), (.01, .51)]
tip_mesh = lathe(FERRULE, 13)
cube_mesh = new_mesh('primitive_cube_add', voxel_mat, size=1)
cube_mesh.polygons.foreach_set('use_smooth', [False] * len(cube_mesh.polygons))
dot_mesh = new_mesh('primitive_ico_sphere_add', bokeh_mat, radius=1, subdivisions=2)

# ---------- cables ----------
strands = []
def on_hair(point):
    height = point.z - LOWERED
    return height > .05 and abs(point.x) < .95 and (height > .95 or abs(point.x) > .52 or point.y > .1)


roots = random.sample([s for s in surface if on_hair(s[0])], STRANDS)
for i in range(STRANDS):
    curve = bpy.data.curves.new(f'cable{i}', 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_resolution = 5
    curve.use_fill_caps = True
    spline = curve.splines.new('POLY')
    spline.points.add(POINTS - 1)
    curve.materials.append(cable_mat)
    obj = link(bpy.data.objects.new(curve.name, curve))
    tip = link(bpy.data.objects.new(f'tip{i}', tip_mesh))
    strands.append(dict(
        obj=obj, spline=spline, tip=tip, root=roots[i],
        a=random.random(), b=random.random(), c=random.random(), d=random.random(),
    ))

bands = []
for i in range(0, STRANDS, 3):
    o = link(bpy.data.objects.new(f'band{i}', tip_mesh))
    bands.append(dict(obj=o, strand=i, at=int(POINTS * random.uniform(.3, .8))))

voxels = []
for pos, normal in random.sample([s for s in surface if s[0].x < -.5 or s[0].y > .15 or s[0].z < -1.0], VOXELS):
    o = link(bpy.data.objects.new('voxel', cube_mesh))
    voxels.append(dict(obj=o, pos=pos, normal=normal, a=random.random(), b=random.random(), c=random.random()))

dots = []
for i in range(60):
    o = link(bpy.data.objects.new('dot', dot_mesh))
    x, z = random.uniform(-5, 5), random.uniform(-3, 3)
    dots.append(dict(obj=o, pos=Vector((x, random.uniform(-2.5, 4), z)), size=random.uniform(.006, .022)))


def bezier(p0, p1, p2, p3, t):
    u = 1 - t
    return p0 * u**3 + p1 * 3 * u * u * t + p2 * 3 * u * t * t + p3 * t**3


def shape_burst(s, t, turn, grow):
    """Cables sprouting out of the head and drooping."""
    pos, normal = s['root']
    start = turn @ pos
    out = turn.to_3x3() @ normal
    length = (1.1 + 1.5 * s['a']) * grow
    wob = Vector((math.sin(t * 5 + s['b'] * TAU), math.cos(t * 4 + s['c'] * TAU), 0)) * .09 * t
    return start + out * length * t + Vector((0, 0, -.9 * t * t * grow * (.4 + s['d']))) + wob * grow


def shape_bundle(s, t, travel):
    """A loose bundle running from the top right to a cluster of tips."""
    ang, rad = s['a'] * TAU, math.sqrt(s['b'])
    spread = Vector((math.cos(ang) * rad, math.sin(ang) * rad * .6, math.sin(ang * 2 + s['c'] * 3) * rad * .5))
    end = Vector((-1.05 + s['c'] * .9, 0, -.55 - s['d'] * .55)) + spread * .75
    p = bezier(Vector((5.2, .8, 2.4)) + spread * .45,
               Vector((2.4, .2, 2.0)) + spread * .3,
               Vector((.6, 0, .5)) + spread * .55,
               end, t)
    return p + Vector((travel * .5, 0, travel * -.25))


def shape_sphere(s, i, t, wave, spin, phase):
    """Cables spiralling over a ball, from the glowing core out to the rim."""
    around = i * 2.399963 + spin  # golden angle spreads the strands evenly
    start = .09 + .5 * s['b'] ** 2
    theta = start + (2.15 - start) * t * (.72 + .28 * s['c'])
    phi = around + 1.05 * (1 - t) ** 1.6
    radius = 1.34 * (.9 + .13 * s['d']) * (.62 + .38 * min(1, t * 3))
    phi += wave * .045 * math.sin(t * 26 + s['a'] * TAU + phase)
    radius += wave * .032 * math.sin(t * 19 + s['b'] * TAU + phase)
    ring = math.sin(theta) * radius
    # tips sit at the outer end, so t = 1 is the rim
    return Vector((ring * math.cos(phi), -math.cos(theta) * radius, ring * math.sin(phi)))


# ---------- camera, lights, background ----------
cam_data = bpy.data.cameras.new('cam')
cam_data.lens = 66
cam_data.shift_x = -.085  # subject sits right of the headline, with the bare shoulder clear of it
cam = link(bpy.data.objects.new('cam', cam_data))
cam.location = (0, -11.5, 0)
cam.rotation_euler = (math.pi / 2, 0, 0)
cam_data.dof.use_dof = True
cam_data.dof.focus_distance = 10.5
cam_data.dof.aperture_fstop = .55
scene.camera = cam
if KEY == 'm':
    cam_data.lens = 62
    cam_data.shift_x = 0
    cam_data.shift_y = -.12  # lifts the subject, leaving room for text underneath


def sun(rot, energy, color):
    light = bpy.data.lights.new('sun', 'SUN')
    light.energy, light.color, light.angle = energy, color, math.radians(40)
    o = link(bpy.data.objects.new('sun', light))
    o.rotation_euler = rot
    light['object'] = o.name
    return light


key = sun((math.radians(52), 0, math.radians(-38)), 2.1, (1, .99, .975))
key_object = bpy.data.objects[key['object']]
# soft light from the front and slightly below, so the face reads like the reference picture
fill = sun((math.radians(104), 0, math.radians(8)), 0, (1, .97, .93))
sun((math.radians(70), 0, math.radians(65)), .35, (.9, .93, 1))
sun((math.radians(-55), 0, math.radians(20)), 2.4, linear(tint(.2))[:3])  # rim light in the accent colour
core_light = bpy.data.lights.new('core', 'POINT')
core_light.color = linear(ACCENT)[:3]
core_light.shadow_soft_size = .3
core_lamp = link(bpy.data.objects.new('core', core_light))


def glow_plane(name, color):
    """A soft additive disc that always faces the camera."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    coord = nt.nodes.new('ShaderNodeTexCoord')
    length = nt.nodes.new('ShaderNodeVectorMath')
    length.operation = 'LENGTH'
    nt.links.new(coord.outputs['Object'], length.inputs[0])
    fall = nt.nodes.new('ShaderNodeMapRange')
    fall.inputs['From Min'].default_value = 1
    fall.inputs['From Max'].default_value = 0
    nt.links.new(length.outputs['Value'], fall.inputs['Value'])
    power = nt.nodes.new('ShaderNodeMath')
    power.operation = 'POWER'
    power.inputs[1].default_value = 2.4
    nt.links.new(fall.outputs[0], power.inputs[0])
    gain = nt.nodes.new('ShaderNodeMath')
    gain.operation = 'MULTIPLY'
    gain.name = 'gain'
    nt.links.new(power.outputs[0], gain.inputs[0])
    emission = nt.nodes.new('ShaderNodeEmission')
    emission.inputs['Color'].default_value = linear(color)
    clear = nt.nodes.new('ShaderNodeBsdfTransparent')
    blend = nt.nodes.new('ShaderNodeMixShader')
    emission.inputs['Strength'].default_value = 1.15
    nt.links.new(gain.outputs[0], blend.inputs[0])
    nt.links.new(clear.outputs[0], blend.inputs[1])
    nt.links.new(emission.outputs[0], blend.inputs[2])
    outn = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(blend.outputs[0], outn.inputs['Surface'])
    bpy.ops.mesh.primitive_circle_add(radius=1, fill_type='NGON', rotation=(math.pi / 2, 0, 0))
    o = bpy.context.object
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    o.data.materials.append(m)
    o.visible_shadow = o.visible_diffuse = o.visible_glossy = False
    return o, nt.nodes['gain'].inputs[1]


core_glow, core_gain = glow_plane('coreglow', ACCENT)
hot_glow, hot_gain = glow_plane('hotglow', tint(.55))

world = bpy.data.worlds.new('w')
scene.world = world
world.use_nodes = True
nt = world.node_tree
nt.nodes.clear()
path = nt.nodes.new('ShaderNodeLightPath')
backdrop = nt.nodes.new('ShaderNodeBackground')   # what the camera sees: the page colour
ambient = nt.nodes.new('ShaderNodeBackground')    # what lights the objects
studio = nt.nodes.new('ShaderNodeTexEnvironment')
studio.image = bpy.data.images.load(os.path.join(bpy.utils.system_resource('DATAFILES'), 'studiolights', 'world', 'studio.exr'))
# keep the studio's light shapes but drop most of its colour, then warm it to match the page
grey = nt.nodes.new('ShaderNodeHueSaturation')
grey.inputs['Saturation'].default_value = .15
warm = nt.nodes.new('ShaderNodeVectorMath')
warm.operation = 'MULTIPLY'
warm.inputs[1].default_value = (.98, .99, 1.03)
nt.links.new(studio.outputs[0], grey.inputs['Color'])
nt.links.new(grey.outputs[0], warm.inputs[0])
nt.links.new(warm.outputs[0], ambient.inputs['Color'])
ambient.inputs['Strength'].default_value = .55
switch = nt.nodes.new('ShaderNodeMixShader')
out_node = nt.nodes.new('ShaderNodeOutputWorld')
nt.links.new(path.outputs['Is Camera Ray'], switch.inputs[0])
nt.links.new(ambient.outputs[0], switch.inputs[1])
nt.links.new(backdrop.outputs[0], switch.inputs[2])
nt.links.new(switch.outputs[0], out_node.inputs['Surface'])

scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'METAL'
prefs.get_devices()
for device in prefs.devices:
    device.use = device.type == 'METAL'
scene.cycles.device = 'GPU'
scene.cycles.samples = 32
scene.cycles.adaptive_threshold = .02
scene.cycles.use_denoising = True
scene.cycles.denoiser = 'OPENIMAGEDENOISE'
scene.cycles.transparent_max_bounces = 16
scene.render.use_persistent_data = True

# bloom around anything brighter than white
comp = bpy.data.node_groups.new('bloom', 'CompositorNodeTree')
comp.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
layers = comp.nodes.new('CompositorNodeRLayers')
glare = comp.nodes.new('CompositorNodeGlare')
glare.inputs['Type'].default_value = 'Bloom'
glare.inputs['Threshold'].default_value = 1.25  # the backdrop stays below this, so the page colour is untouched
glare.inputs['Strength'].default_value = .7
glare.inputs['Size'].default_value = .35
comp_out = comp.nodes.new('NodeGroupOutput')
comp.links.new(layers.outputs['Image'], glare.inputs['Image'])
comp.links.new(glare.outputs['Image'], comp_out.inputs[0])
scene.compositing_node_group = comp
scene.view_settings.view_transform = 'Standard'  # keeps the backdrop the same colour as the page
scene.render.resolution_x, scene.render.resolution_y = SIZE
scene.render.image_settings.file_format = 'WEBP'
scene.render.image_settings.quality = int(os.environ.get('Q', 74))
scene.render.dither_intensity = .6


def pose(p, phase=None):
    """The scene at scroll progress p. phase (0..TAU) moves the finished sphere by itself, as a seamless loop.
    Without it the scroll drives the swirl while the sphere forms, ending on phase TAU, which is loop picture 1."""
    if phase is None:
        phase = TAU * span(p, .68, DONE)
    backdrop.inputs['Color'].default_value = linear((7, 7, 10))  # midnight black, same as --bg in styles.css

    face = 1 - span(p, .14, .34)  # portrait lighting while the face is whole
    key.energy = 2.1 + .75 * face
    key.angle = math.radians(40 - 22 * face)  # a smaller light gives crisper shadows
    key_object.rotation_euler = (math.radians(52 + 6 * face), 0, math.radians(-38 - 14 * face))
    fill.energy = .14 * face
    ambient.inputs['Strength'].default_value = .55 - .37 * face  # deeper shadows, so the white stone keeps its shape
    cam_data.dof.focus_distance = 10.5 + .2 * face  # the eyes sit a little behind the old focus point

    turning = span(p, .12, .40)
    leave = span(p, .38, .54)
    turn = (Matrix.Translation((0, 0, leave * 5.9))
            @ Matrix.Rotation(turning * math.radians(132), 4, 'Z')
            @ Matrix.Rotation(math.sin(turning * math.pi) * math.radians(-24), 4, 'X'))
    for part in [head] + worn:
        part.matrix_world = turn
        part.hide_render = leave >= 1
    dissolve.default_value = -.12 + 1.0 * span(p, .13, .34)

    burst_grow = span(p, .23, .40)
    to_bundle = span(p, .38, .56)
    to_sphere = span(p, .69, DONE)
    wave = span(p, .78, DONE)
    travel = span(p, .52, .72) * (1 - to_sphere)
    spin = .055 + (min(p, DONE) - DONE) * .55 + .06 * math.sin(phase)
    swing = Matrix.Translation((0, 0, -.35 * span(p, .6, .76))) @ Matrix.Rotation(-span(p, .6, .76) * math.radians(38), 4, 'Y')
    breathe = 1 + .12 * math.sin(phase)

    for i, s in enumerate(strands):
        lag = clamp(to_sphere * 1.25 - .25 * s['a'])
        coords = []
        for k in range(POINTS):
            t = k / (POINTS - 1)
            v = shape_burst(s, t, turn, burst_grow)
            if to_bundle > 0:
                v = v.lerp(swing @ shape_bundle(s, t, travel), to_bundle)
            if lag > 0:
                v = v.lerp(shape_sphere(s, i, t, wave, spin, phase), lag)
            coords.append(v)
        shown = burst_grow > .02
        s['obj'].hide_render = s['tip'].hide_render = not shown
        radius = (.035 + .012 * s['c']) * min(1, burst_grow * 2.5)
        radius = (radius + (SPHERE_RADIUS - radius) * to_sphere) * (1 + .3 * to_sphere)
        s['obj'].data.bevel_depth = radius
        flat = [c for v in coords for c in (v.x, v.y, v.z, 1)]
        s['spline'].points.foreach_set('co', flat)
        s['obj'].data.update_tag()
        direction = (coords[-1] - coords[-3]).normalized()
        tip = s['tip']
        tip.location = coords[-1] + direction * .11
        tip.rotation_mode = 'QUATERNION'
        tip.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(direction)
        tip.scale = (radius * 1.12, radius * 1.12, .25)
        if i % 3 == 0:
            band = bands[i // 3]
            o, k = band['obj'], band['at']
            o.hide_render = to_sphere < .35
            o.location = coords[k]
            o.rotation_mode = 'QUATERNION'
            o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference((coords[k + 1] - coords[k - 1]).normalized())
            grown = span(to_sphere, .35, 1)
            o.scale = (radius * 1.1 * grown, radius * 1.1 * grown, .2)

    scatter = span(p, .15, .62)
    life = span(p, .13, .24) * (1 - span(p, .5, .66))
    for v in voxels:
        o = v['obj']
        o.hide_render = life <= 0 or v['a'] > life * 1.1
        if o.hide_render:
            continue
        drift = scatter * (.1 + 2.1 * v['b'] ** 2)
        o.location = turn @ (v['pos'] + v['normal'] * drift) + Vector((drift * .45, 0, drift * (v['c'] - .6) * .8 - leave * 3.4))
        size = (.022 + .05 * v['c']) * min(1, life * 2)
        o.scale = (size, size, size)
        o.rotation_euler = (v['a'] * drift * 3, v['b'] * drift * 3, v['c'] * drift * 2)

    sparkle = span(p, .38, .5) * (1 - span(p, .72, .86))
    for d in dots:
        d['obj'].hide_render = sparkle <= 0
        d['obj'].location = d['pos'] + Vector((travel * 1.2, 0, travel * .5))
        d['obj'].scale = (d['size'] * sparkle,) * 3

    core = span(p, .74, DONE)
    core_light.energy = 220 * core
    core_lamp.location = (0, -.55, 0)
    core_glow.location = (0, -1.55, 0)
    core_glow.scale = (1.15,) * 3
    core_gain.default_value = .95 * core * breathe
    hot_glow.location = (0, -1.6, 0)
    hot_glow.scale = (.42,) * 3
    hot_gain.default_value = span(p, .80, DONE) * breathe
    core_glow.hide_render = core <= 0
    hot_glow.hide_render = hot_gain.default_value <= 0


os.makedirs(OUT, exist_ok=True)


def render(name, transparent):
    scene.render.film_transparent = transparent
    scene.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    scene.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)
    print('rendered', name, flush=True)


def measure(path):
    """Prints where the bust stands in the picture, for CIRCLE in main.js."""
    image = bpy.data.images.load(path, check_existing=False)
    width, height = image.size
    solid = np.array(image.pixels[:]).reshape(height, width, 4)[::-1, :, 3] > .5  # top row first
    third = solid[:, width // 3:2 * width // 3]
    print(f'measure: x={(np.nonzero(solid)[1].mean() + .5) / width:.3f} '
          f'floor={(np.nonzero(third)[0].max() + 1) / height:.3f}')
    bpy.data.images.remove(image)


def render_drop(rehearsal):
    """Opening animation: headphones, then glasses. The page then shows scroll picture 0001."""
    import drop
    pose(0)
    headphones_obj, glasses = worn
    bpy.context.view_layer.update()
    # Move the headphones' origin between the ears with local X along the ear axis, so that
    # widening them is a plain scale.x, which keyframes (needed for motion blur) can hold.
    base = swing_with_head @ Matrix.Translation((EAR_LEFT + EAR_RIGHT) / 2)
    headphones_obj.data.transform(base.inverted())
    headphones_obj.matrix_world = base
    phone_moves = drop.headphone_matrices(base)
    moves = drop.matrices(glasses, HEAD_TURN)
    assert drop.check(scene, cam, glasses, head, headphones_obj, moves, phone_moves, HEAD_TURN) or rehearsal, \
        'the falling accessories clip'
    if rehearsal:
        return
    if os.environ.get('DROP_PREVIEW'):  # half size and fewer samples, only for judging the movement
        scene.render.resolution_percentage = 50
        scene.cycles.samples = max(16, scene.cycles.samples // 3)
    rest = glasses.matrix_world.copy()
    for frame in range(drop.FRAMES):
        glasses.matrix_world = rest @ moves[max(0, frame - drop.GLASSES_START)]
        headphones_obj.matrix_world = phone_moves[frame]
        for obj, paths in ((glasses, ('location', 'rotation_euler')),
                           (headphones_obj, ('location', 'rotation_euler', 'scale'))):
            for path in paths:
                obj.keyframe_insert(path, frame=frame)
    scene.render.motion_blur_shutter = .45
    for number in [int(n) for n in STILLS] or range(1, drop.FRAMES + 1):
        scene.frame_set(number - 1)
        # nothing moves in the last picture; without blur it renders like scroll picture 0001
        scene.render.use_motion_blur = number < drop.FRAMES
        # and rendered without data kept from earlier pictures, as scroll picture 0001 is
        scene.render.use_persistent_data = number < drop.FRAMES
        render(f'{number:04d}.webp', True)


if os.environ.get('DROP'):
    render_drop(os.environ['DROP'] == 'check')
    raise SystemExit

def strand_points(*at):
    pose(*at)
    return [c for s in strands for point in s['spline'].points for c in point.co]


def on_screen():
    """Where everything that moves lands in the picture, in pixels: one (points, N x 2) array per group.
    A point that is hidden is NaN."""
    def project(points):
        out = np.full((len(points), 2), np.nan)
        for i, v in enumerate(points):
            if v is not None:
                at = world_to_camera_view(scene, cam, v)
                out[i] = at.x * SIZE[0], at.y * SIZE[1]
        return out

    cables = [None if s['obj'].hide_render else Vector(point.co[:3]) for s in strands for point in s['spline'].points]
    bust = [None if head.hide_render else head.matrix_world @ v for v, _ in surface[::40]]
    cubes = [None if v['obj'].hide_render else v['obj'].location.copy() for v in voxels]
    return [project(cables), project(bust), project(cubes)]


def moved(before, after):
    """How far the picture moves between two poses: the 90th percentile of each group, the largest of those."""
    worst = 0.0
    for a, b in zip(before, after):
        inside = lambda q: (q[:, 0] >= 0) & (q[:, 0] <= SIZE[0]) & (q[:, 1] >= 0) & (q[:, 1] <= SIZE[1])
        seen = (inside(a) | inside(b)) & ~np.isnan(a[:, 0]) & ~np.isnan(b[:, 0])
        if seen.sum() >= 20:
            worst = max(worst, float(np.percentile(np.linalg.norm(a[seen] - b[seen], axis=1), 90)))
    return worst


def make_table():
    """Scroll positions from 0 to DONE, close enough that nothing moves more than TARGET_PX between two."""
    bpy.context.view_layer.update()

    def view(p):
        pose(p)
        return on_screen()

    table, here = [0.0], view(0.0)
    while table[-1] < DONE:
        low, high = table[-1], min(table[-1] + .008, DONE)
        there = view(high)
        if moved(here, there) > TARGET_PX:
            for _ in range(10):
                middle = (low + high) / 2
                if moved(here, view(middle)) > TARGET_PX:
                    high = middle
                else:
                    low = middle
            high = max(low, table[-1] + .0002)
            there = view(high)
        table.append(DONE if DONE - high < 1e-5 else round(high, 5))
        here = there
    alpha_last = max(i for i, p in enumerate(table) if p <= ALPHA_UNTIL)
    with open(os.path.join(OUT, 'index.json'), 'w') as f:
        json.dump({'p': table, 'alphaLast': alpha_last, 'done': DONE}, f, separators=(',', ':'))
    print(f'table: {len(table)} pictures, alphaLast {alpha_last}, target {TARGET_PX} px', flush=True)


if os.environ.get('TABLE'):
    make_table()
    raise SystemExit

if os.environ.get('LOOP'):
    done = strand_points(DONE)
    start = strand_points(1.0, 0.0)
    assert max(abs(a - b) for a, b in zip(done, start)) < 1e-5, 'the last scroll picture is not loop picture 1'
    assert max(abs(a - b) for a, b in zip(start, strand_points(1.0, TAU))) < 1e-5, 'the loop does not close'
    assert max(abs(a - b) for a, b in zip(start, strand_points(1.0, TAU / 4))) > .01, 'the sphere does not move'
    jobs = [(f'{j:04d}.webp', 1.0, TAU * (j - 1) / LOOP_COUNT)
            for j in [int(n) for n in STILLS] or range(1, LOOP_COUNT + 1)]
else:
    jobs = [(f'still-{p:.2f}.webp', p, None) for p in STILLS]
    if not jobs:
        with open(os.path.join(OUT, 'index.json')) as f:
            jobs = [(f'{i + 1:04d}.webp', p, None) for i, p in enumerate(json.load(f)['p'])]
    if os.environ.get('ONLY'):  # ONLY=59-144 renders just those scroll pictures
        first, last = map(int, os.environ['ONLY'].split('-'))
        jobs = jobs[first - 1:last]
for name, p, phase in jobs:
    if os.environ.get('RESUME') and os.path.exists(os.path.join(OUT, name)):
        continue
    pose(p, phase)
    # Data kept from earlier frames visibly changes a picture's grain and shading. The finished sphere is
    # rendered fresh, so loop picture 0001 matches the last scroll picture.
    scene.render.use_persistent_data = p < DONE
    render(name, p <= ALPHA_UNTIL)
    if p == 0:
        measure(os.path.join(OUT, name))
