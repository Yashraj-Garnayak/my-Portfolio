"""Task 5: the cables as a rope. 3 strands in an upright cylinder; each strand twists on itself and the
three wind around each other the other way. The rope turns while its tips come down.

  blender -b -P source/rope.py -- OUTDIR        motion preview: plain grey tubes with gold ends

`point(i, t, q)` is the whole shape, so render.py uses the same movement.
"""
import math
import os
import random
import sys

from mathutils import Vector

CABLES, STRANDS = 110, 3
PER_STRAND = math.ceil(CABLES / STRANDS)
AXIS_X = .22                     # right of the headline
ROPE_RADIUS, STRAND_RADIUS = .39, .31   # strand middles from the axis, and each strand's own radius
CABLE_RADIUS = .038
TOP = 3.4                        # the cables leave the picture here
START, END = 2.1, -1.15          # height of the lowest tips at the start and the end
STRAND_TWIST = math.tau / 2.6    # radians per unit of height, strands around the axis
CABLE_TWIST = -math.tau / 2.2    # cables around their strand's middle, the other way
STRAND_TURN = math.radians(390)  # how far each turns while the tips come down; the signs match the
CABLE_TURN = -math.radians(160)  # twists, so both patterns travel downward
FRAY = .75                       # length at the lower end where the cables loosen
PHASE = (.38, .74)               # the part of the scroll the rope uses; early, so the screen never empties
PHONE_FRAMES = 80

_rng = random.Random(7)
_jitter = [(_rng.random(), _rng.random()) for _ in range(CABLES)]


def tips_at(q):
    """Height of the rope's end, gently easing in and out."""
    return START + (END - START) * (q * .6 + q * q * (3 - 2 * q) * .4)


def _slot(i):
    """Which strand a cable is in, and its place in that strand's round cross-section."""
    strand, place = i % STRANDS, i // STRANDS
    return strand, STRAND_RADIUS * math.sqrt((place + .5) / PER_STRAND), place * 2.399963


def point(i, t, q):
    """Position of cable i at t (0 = top, 1 = its gold tip) when the rope is at q (0..1)."""
    strand, ring, angle = _slot(i)
    stagger, wander = _jitter[i]
    end = tips_at(q) + stagger * .42
    z = TOP + (end - TOP) * t
    loose = max(0.0, 1 - (z - end) / FRAY) ** 2          # 0 up the rope, 1 at the tip
    around = strand * math.tau / STRANDS + STRAND_TWIST * z + STRAND_TURN * q
    within = angle + CABLE_TWIST * z + CABLE_TURN * q
    reach = ROPE_RADIUS * (1 + .45 * loose)
    spread = ring * (1 + .75 * loose)
    flick = .07 * loose * math.sin(wander * math.tau + q * 5)
    return Vector((AXIS_X + math.cos(around) * reach + math.cos(within) * spread + flick,
                   math.sin(around) * reach + math.sin(within) * spread,
                   z - .05 * loose * wander))


def check():
    """The turn between two phone pictures must stay under half the gap between look-alike neighbours,
    or the rope seems to stutter or spin backwards. Phones have the fewest pictures."""
    frames = (PHASE[1] - PHASE[0]) * (PHONE_FRAMES - 1)
    strand_step = math.degrees(abs(STRAND_TURN)) / frames
    outer = sum(1 for place in range(PER_STRAND) if math.sqrt((place + .5) / PER_STRAND) > .75)
    cable_step = math.degrees(abs(CABLE_TURN)) / frames
    print(f'phone: {frames:.0f} pictures; strands turn {strand_step:.1f} deg a picture (limit {180 / STRANDS:.0f}); '
          f'cables turn {cable_step:.1f} deg (limit {180 / outer:.1f})')
    assert strand_step < 180 / STRANDS and cable_step < 180 / outer, 'the rope turns too fast between pictures'
    # cables inside one strand keep apart
    places = [_slot(i) for i in range(0, CABLES, STRANDS)]
    flat = [(r * math.cos(a), r * math.sin(a)) for _, r, a in places]
    closest = min(math.dist(a, b) for n, a in enumerate(flat) for b in flat[n + 1:])
    print(f'closest two cables in a strand: {closest:.3f} apart, cable thickness {2 * CABLE_RADIUS:.3f}')
    assert closest > 1.6 * CABLE_RADIUS, 'cables run through each other'
    assert min(point(i, 1, 0).z for i in range(CABLES)) > 2.0, 'the rope shows before it should arrive'


def preview(out, pictures=48, points=110):
    import bmesh
    import bpy

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene

    def linear(rgb):
        return tuple((c / 255) ** 2.2 for c in rgb) + (1,)

    def coloured(name, rgb):
        m = bpy.data.materials.new(name)
        m.diffuse_color = linear(rgb)
        return m

    grey, gold = coloured('grey', (176, 177, 182)), coloured('gold', (255, 186, 10))
    ball = bpy.data.meshes.new('end')
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=CABLE_RADIUS * 1.45)
    bm.to_mesh(ball)
    bm.free()
    ball.materials.append(gold)

    cables = []
    for i in range(CABLES):
        curve = bpy.data.curves.new(f'cable{i}', 'CURVE')
        curve.dimensions, curve.bevel_depth, curve.bevel_resolution = '3D', CABLE_RADIUS, 3
        spline = curve.splines.new('POLY')
        spline.points.add(points - 1)
        curve.materials.append(grey)
        tip = bpy.data.objects.new(f'tip{i}', ball)
        for obj in (bpy.data.objects.new(curve.name, curve), tip):
            scene.collection.objects.link(obj)
        cables.append((curve, spline, tip))

    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.lens, cam.data.shift_x = 66, -.085          # the same view as render.py
    cam.location, cam.rotation_euler = (0, -11.5, 0), (math.pi / 2, 0, 0)

    scene.render.engine = 'BLENDER_WORKBENCH'
    shading = scene.display.shading
    shading.light, shading.color_type = 'STUDIO', 'MATERIAL'
    shading.show_cavity, shading.show_shadows = True, True
    scene.world = bpy.data.worlds.new('w')
    scene.world.color = linear((7, 7, 10))[:3]
    scene.view_settings.view_transform = 'Standard'
    scene.render.resolution_x, scene.render.resolution_y = 800, 450
    scene.render.image_settings.file_format = 'JPEG'

    for frame in range(pictures):
        q = frame / (pictures - 1)
        for i, (curve, spline, tip) in enumerate(cables):
            path = [point(i, k / (points - 1), q) for k in range(points)]
            spline.points.foreach_set('co', [c for v in path for c in (v.x, v.y, v.z, 1)])
            curve.update_tag()
            tip.location = path[-1]
        scene.render.filepath = os.path.join(out, f'rope-{frame + 1:03d}.jpg')
        bpy.ops.render.render(write_still=True)
    print('rendered', pictures, 'rope pictures')


if __name__ == '__main__':
    check()
    preview(sys.argv[sys.argv.index('--') + 1])
