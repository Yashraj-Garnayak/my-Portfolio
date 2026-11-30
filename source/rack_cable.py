"""Renders the Journey rack's cable pictures: the same braided silver sheath and glowing gold ferrule as the hero cables.

Usage: blender -b -P source/rack_cable.py -- <out dir>
Writes <out dir>/cable-body.png (64x512, a seamless vertical tile) and <out dir>/cable-tip.png (128x128, ferrule and
neon sleeve, nose pointing down), both transparent. public/rack/*.webp are these two, converted to webp.

Scale: 256 px per world unit (2x retina of 128 px/unit). The tile is 2 units tall; the cable is .06 units in radius,
which is what lib/rack.js uses. The tip is drawn at the hero's proportions (ferrule radius 1.25x the cable's).

shortcut: the helpers below (linear, material, metal, braided_sheath, lathe, FERRULE, light values) are copied from
render.py, because render.py builds its whole scene when imported. Extract them to a shared module after the hero re-render.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '.'
os.makedirs(OUT, exist_ok=True)
TAU = math.tau
PX = 256               # pixels per world unit
CABLE_R = .06          # same as lib/rack.js
TILE_UNITS = 2.0       # tile height; 80 weave periods fit in it (a whole number, so the tile repeats)
PITCH = .025           # weave period along the cable, world units (about the hero's ratio to the cable width)
ACCENT = (255, 186, 10)


def linear(rgb):
    return tuple((c / 255 / 12.92) if c / 255 <= .04045 else ((c / 255 + .055) / 1.055) ** 2.4 for c in rgb) + (1,)


def shade(k):
    return tuple(round(c * k) for c in ACCENT)


def tint(white):
    return tuple(round(c + (255 - c) * white) for c in ACCENT)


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


def braided_sheath(along_count):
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
    along = op('MULTIPLY', xyz.outputs['X'], along_count)  # render.py: 80 along the whole cable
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


tip_mat = metal('accent metal', tint(.2), .24)
neon_mat = material('neon', ACCENT, .35, 0, shade(.9), 1.9)  # lit sleeve on each tip
lens_mat = material('lens', ACCENT, .3, 0, shade(.92), 2.4)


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

# ---------- lights: the hero's key, side and rim suns and the studio ambient ----------


def sun(rot, energy, color):
    light = bpy.data.lights.new('sun', 'SUN')
    light.energy, light.color, light.angle = energy, color, math.radians(40)
    o = link(bpy.data.objects.new('sun', light))
    o.rotation_euler = rot
    return light


suns = [sun((math.radians(52), 0, math.radians(-38)), 2.1, (1, .99, .975)),
        sun((math.radians(70), 0, math.radians(65)), .35, (.9, .93, 1)),
        sun((math.radians(-55), 0, math.radians(20)), 2.4, linear(tint(.2))[:3])]
suns_energy = [s.energy for s in suns]

world = bpy.data.worlds.new('w')
scene.world = world
world.use_nodes = True
nt = world.node_tree
nt.nodes.clear()
ambient = nt.nodes.new('ShaderNodeBackground')
studio = nt.nodes.new('ShaderNodeTexEnvironment')
studio.image = bpy.data.images.load(os.path.join(bpy.utils.system_resource('DATAFILES'), 'studiolights', 'world', 'studio.exr'))
grey = nt.nodes.new('ShaderNodeHueSaturation')
grey.inputs['Saturation'].default_value = .15
warm = nt.nodes.new('ShaderNodeVectorMath')
warm.operation = 'MULTIPLY'
warm.inputs[1].default_value = (.98, .99, 1.03)
out_node = nt.nodes.new('ShaderNodeOutputWorld')
nt.links.new(studio.outputs[0], grey.inputs['Color'])
nt.links.new(grey.outputs[0], warm.inputs[0])
nt.links.new(warm.outputs[0], ambient.inputs['Color'])
nt.links.new(ambient.outputs[0], out_node.inputs['Surface'])
ambient.inputs['Strength'].default_value = .55

scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 64
scene.cycles.use_denoising = True
scene.cycles.denoiser = 'OPENIMAGEDENOISE'
scene.view_settings.view_transform = 'Standard'
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.color_depth = '8'

cam_data = bpy.data.cameras.new('cam')
cam_data.type = 'ORTHO'
cam = link(bpy.data.objects.new('cam', cam_data))
cam.rotation_euler = (math.pi / 2, 0, 0)  # looks along +Y with Z up, from the front like the hero
scene.camera = cam


def frame(width, height, centre_z):
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.resolution_percentage = 100
    cam_data.ortho_scale = max(width, height) / PX
    cam.location = (0, -10, centre_z)


def render(name):
    path = os.path.join(OUT, name)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path


def load(path):
    """Straight RGBA floats (h, w, 4), top row first, exactly as stored in the PNG."""
    img = bpy.data.images.load(path)
    img.alpha_mode = 'CHANNEL_PACKED'
    img.colorspace_settings.name = 'Non-Color'
    w, h = img.size
    a = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1]
    bpy.data.images.remove(img)
    return a


def save(a, path):
    h, w = a.shape[:2]
    img = bpy.data.images.new('out', w, h, alpha=True)
    img.alpha_mode = 'CHANNEL_PACKED'
    img.colorspace_settings.name = 'Non-Color'
    img.pixels = np.clip(a[::-1], 0, 1).astype(np.float32).ravel().tolist()
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()


def blur(a, sigma):
    r = int(sigma * 3)
    k = np.exp(-(np.arange(-r, r + 1) ** 2) / (2 * sigma * sigma))
    k /= k.sum()
    for axis in (0, 1):
        a = np.apply_along_axis(lambda v: np.convolve(np.pad(v, r, mode='edge'), k, mode='valid'), axis, a)
    return a


# ---------- body: render two tiles' worth, then fade the second over the first so the noise tiles too ----------
tile = int(TILE_UNITS * PX)               # 512
total = 5 * PX                            # 1280 rows = 5 units; rows 128.. are used (whole weave periods above)
curve = bpy.data.curves.new('cable', 'CURVE')
curve.dimensions = '3D'
curve.bevel_depth = CABLE_R
curve.bevel_resolution = 5
curve.use_fill_caps = True
spline = curve.splines.new('POLY')
spline.points.add(10)
for i, p in enumerate(spline.points):
    p.co = (0, 0, -2.5 + 5 * i / 10, 1)
cable_mat = braided_sheath(5 / PITCH)
curve.materials.append(cable_mat)
body = link(bpy.data.objects.new('cable', curve))
frame(64, total, 0)
r = load(render('_body.png'))[128:128 + 2 * tile]
w = (np.arange(tile) / tile)[:, None, None]
tilea = r[:tile] * (1 - w) + r[tile:] * w
tilea[..., :3] = np.where(tilea[..., 3:] < .004, (.55, .56, .6), tilea[..., :3])  # no black under clear pixels, or mips get dark fringes
save(tilea, os.path.join(OUT, 'cable-body.png'))
bpy.data.objects.remove(body)

# ---------- tip: ferrule with its glowing sleeve, nose pointing down; a second pass of emission only feeds the bloom ----------
S = 128
ferrule = link(bpy.data.objects.new('tip', tip_mesh))
ferrule.scale = (CABLE_R * 1.12, CABLE_R * 1.12, .25)  # render.py: radius * 1.12 around, .25 long
ferrule.rotation_euler = (math.pi, 0, 0)
frame(S, S, -.045)
beauty = load(render('_tip.png'))

for s in suns:
    s.energy = 0
ambient.inputs['Strength'].default_value = 0
tip_mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0, 0, 0, 1)
tip_mat.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 0
tip_mat.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = 0
emit = load(render('_tip_emit.png'))
e = emit[..., :3] * emit[..., 3:]
glow = .9 * blur(e, 4) + .55 * blur(e, 11)
p = beauty[..., :3] * beauty[..., 3:]
p = p + glow
a = np.clip(beauty[..., 3:] + glow.max(axis=2, keepdims=True), 0, 1)
tipa = np.concatenate([np.clip(p / np.maximum(a, 1e-4), 0, 1), a], axis=2)
tipa[..., :3] = np.where(a < .004, (.95, .65, .06), tipa[..., :3])
save(tipa, os.path.join(OUT, 'cable-tip.png'))
for f in ('_body.png', '_tip.png', '_tip_emit.png'):
    os.remove(os.path.join(OUT, f))
print('rack cable pictures written to', OUT, flush=True)
