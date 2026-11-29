"""Things the bust wears, built from code in the bust's own coordinates. Imported by render.py."""
import math

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

# Ear centres, measured from straight-on views of bust-level-face.glb with the top of the hair at 1.30.
# render.py builds these on the head while it faces forward, then turns them together with the head.
HEAD_TOP = 1.30
EAR_RIGHT = Vector((-.445, -.37, .13))  # the wearer's right ear, on the left of the picture
EAR_LEFT = Vector((.615, -.37, .125))
# AirPods Max shape, traced from source/new-bust/airpods-max-reference.webp (no logo).
CUP_TALL, CUP_DEEP = .300, .234         # half height and half front-to-back size of an ear cup
CUP_CORNERS = 3.1                       # 2 would be an oval, larger numbers a squarer cup
FRAME_ROUND, RAIL_ROUND = .037, .025    # radius of the headband tube, and of each rail where it splits
RAIL_APART = .098                       # half the distance between the two rails over the top
BAND_LEAN = .17                         # how far the band leans back as it rises
BAND_GAP = .012                         # space between the mesh canopy and the typical curl


def _mesh_object(name, bm, material):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
    mesh.set_sharp_from_angle(angle=math.radians(38))
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _loft(name, rings, material, flat=False):
    """A closed solid through a list of rings of equal length."""
    bm = bmesh.new()
    verts = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(rings[0])
    for low, high in zip(verts, verts[1:]):
        for k in range(n):
            bm.faces.new((low[k], low[(k + 1) % n], high[(k + 1) % n], high[k]))
    bm.faces.new(list(reversed(verts[0])))
    bm.faces.new(verts[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = _mesh_object(name, bm, material)
    if flat:
        obj.data.polygons.foreach_set('use_smooth', [False] * len(obj.data.polygons))
    return obj


def _tube(name, path, radius, material, sides=24, ridges=0.0, flat=False):
    """A round bar along a path. radius is a number or one number per point; ridges knurls its surface."""
    radii = radius if isinstance(radius, list) else [radius] * len(path)
    rings, normal = [], None
    for i, point in enumerate(path):
        along = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        if normal is None:
            normal = along.orthogonal()
        normal = (normal - along * normal.dot(along)).normalized()
        other = along.cross(normal)
        rings.append([point + (normal * math.cos(k / sides * math.tau) + other * math.sin(k / sides * math.tau))
                      * radii[i] * (1 - ridges * (k % 2)) for k in range(sides)])
    return _loft(name, rings, material, flat)


def _cup(name, base, out, up, profile, material, sides=96):
    """Stacks (size, distance outward) rounded-rectangle outlines. Size 1 is the full cup outline."""
    out = out.normalized()
    up = (up - out * up.dot(out)).normalized()
    front = out.cross(up)

    def corner(value):
        return math.copysign(abs(value) ** (2 / CUP_CORNERS), value)

    return _loft(name, [[base + out * depth + front * (corner(math.cos(k / sides * math.tau)) * CUP_DEEP * size)
                         + up * (corner(math.sin(k / sides * math.tau)) * CUP_TALL * size) for k in range(sides)]
                        for size, depth in profile], material)


def _join(parts, name):
    bpy.ops.object.select_all(action='DESELECT')
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    parts[0].name = name
    return parts[0]


def _tree(obj):
    return BVHTree.FromPolygons([v.co.copy() for v in obj.data.vertices], [tuple(p.vertices) for p in obj.data.polygons])


def headphones(head, shell, fabric, steel):
    """AirPods Max style headphones fitted to the bust. Returns one object in the head's coordinates."""
    top_of_hair = max(v.co.z for v in head.data.vertices)
    assert abs(top_of_hair - HEAD_TOP) < .02, f'the head moved (top of hair {top_of_hair:.2f}); measure the ears again'
    tree = _tree(head)
    axis = (EAR_LEFT - EAR_RIGHT).normalized()
    middle = (EAR_LEFT + EAR_RIGHT) / 2
    up = Vector((0, BAND_LEAN, 1))
    up = (up - axis * up.dot(axis)).normalized()
    lean = axis.cross(up).normalized()
    ahead = Vector((0, -1, 0))  # the face looks this way while the accessories are built

    def reach(origin, direction, reach_from=2.0):
        """How far the bust sticks out from origin along direction (0 if the ray misses it)."""
        hit = tree.ray_cast(origin + direction * reach_from, -direction, reach_from)[0]
        return (hit - origin).dot(direction) if hit else 0.0

    parts, tops = [], []
    for ear, out, wearers_right in ((EAR_RIGHT, -axis, True), (EAR_LEFT, axis, False)):
        # sit the cushion just outside the ear and most of the hair around it
        samples = sorted(reach(ear + up * (CUP_TALL * a) + lean * (CUP_DEEP * b), out, .9)
                         for a in (-.7, -.35, 0, .35, .7) for b in (-.7, -.35, 0, .35, .7))
        seat = max(samples[int(len(samples) * .8)], .02)
        base = ear + out * (seat - .045)
        parts.append(_cup('cushion', base, out, up,
                          [(.50, .064), (.57, .020), (.70, -.004), (.86, -.008), (.97, .014), (1.0, .050),
                           (.965, .093), (.86, .108), (.55, .109)], fabric))
        parts.append(_cup('shell', base, out, up,
                          [(.90, .104), (.90, .118), (.985, .120), (1.022, .138), (1.034, .170), (1.020, .212),
                           (.985, .238), (.92, .256), (.80, .267), (.55, .275), (.28, .279), (.02, .280)], shell))
        crown_of_cup = base + out * .172 + up * (CUP_TALL * .975)
        tops.append((crown_of_cup, out))
        # thin steel stem with two collars
        parts.append(_tube('stem', [crown_of_cup - up * .02, crown_of_cup + up * .135], .019, steel))
        parts.append(_tube('collar', [crown_of_cup + up * .006, crown_of_cup + up * .028], .032, steel))
        parts.append(_tube('collar', [crown_of_cup + up * .104, crown_of_cup + up * .142], .041, steel))
        if wearers_right:  # the ridged dial toward the back, and the long button toward the front
            dial = base + out * .182 + up * (CUP_TALL * .965) - ahead * .105
            parts.append(_tube('dial', [dial, dial + up * .046], .039, steel, sides=56, ridges=.09, flat=True))
            parts.append(_tube('dial face', [dial + up * .045, dial + up * .052], .027, shell))
        button = base + out * .182 + up * (CUP_TALL * .975)
        along = [button + ahead * (.058 + .072 * i / 8) + up * .008 for i in range(9)]
        parts.append(_tube('button', along, [.008] + [.017] * 7 + [.008], steel, sides=16))
        print(f'headphone cup seated {seat:.3f} from the ear centre')

    # One smooth curve from stem to stem: the roundest, lowest shape that still clears the hair.
    starts = [top + up * .13 for top, _ in tops]
    apex_hair = max(reach(middle + lean * (RAIL_APART * w), up) for w in (-1, -.5, 0, .5, 1))

    def band(height, full, count=60):
        apex = middle + up * height
        halves = []
        for start, (_, out) in zip(starts, tops):
            tall, wide = (apex - start).dot(up), (start - apex).dot(out)
            a, b = start + up * (tall * full), apex + out * (wide * full)
            halves.append([start * (1 - t) ** 3 + a * 3 * (1 - t) ** 2 * t + b * 3 * (1 - t) * t * t + apex * t ** 3
                           for t in (i / count for i in range(count + 1))])
        return halves[0] + halves[1][::-1][1:]

    def clears(path):
        for point in path:
            d = point - middle
            d -= lean * d.dot(lean)
            if d.normalized().dot(up) < math.cos(math.radians(50)):
                continue  # below this the band is outside the hair, next to the cups
            hair = sorted(reach(middle + lean * (RAIL_APART * w), d.normalized()) for w in (-1, -.5, 0, .5, 1))[2]
            if d.length < hair + BAND_GAP:
                return False
        return True

    height, full, arc = next((h, f, band(h, f)) for h, f in
                             ((apex_hair + BAND_GAP + .006 * i, f) for i in range(30) for f in (.54, .60, .66, .72))
                             if clears(band(h, f)))
    print(f'headband apex {height:.3f}, fullness {full}')
    steps = len(arc)
    split_from, split_to = int(steps * .27), int(steps * .73)  # between these the tube forks into two rails
    for path in (arc[:split_from + 5], arc[split_to - 4:][::-1]):
        slimming = [max(0.0, (k - len(path) + 13) / 12) for k in range(len(path))]  # narrows into the rails
        parts.append(_tube('frame', path, [FRAME_ROUND + (RAIL_ROUND - FRAME_ROUND) * f for f in slimming], shell, sides=32))

    def spread(i):
        def ease(v):
            v = min(1.0, max(0.0, v))
            return v * v * (3 - 2 * v)
        return RAIL_APART * ease((i - split_from) / 16) * ease((split_to - i) / 16)

    def outward_at(i):
        d = arc[i] - middle
        return (d - lean * d.dot(lean)).normalized()

    rails = {}
    for side in (-1, 1):
        rails[side] = [arc[i] + lean * (side * spread(i)) for i in range(split_from, split_to + 1)]
        parts.append(_tube('rail', rails[side], RAIL_ROUND, shell, sides=24))
    # the knitted mesh canopy stretched between the rails, sagging a little toward the hair
    across = 14
    outer, inner = [], []
    for n, i in enumerate(range(split_from, split_to + 1)):
        row_out, row_in = [], []
        for j in range(across + 1):
            f = j / across
            point = rails[-1][n].lerp(rails[1][n], f) - outward_at(i) * (.016 * math.sin(math.pi * f))
            row_out.append(point + outward_at(i) * .006)
            row_in.append(point - outward_at(i) * .006)
        outer.append(row_out)
        inner.append(row_in)
    parts.append(_loft('canopy', [o + list(reversed(n)) for o, n in zip(outer, inner)], fabric))

    return _join(parts, 'headphones')


# ---------- glasses ----------
GLASSES_WIDTH = .84     # across the front, about as wide as the earlier wayfarers
GLASSES_TOP = .395      # height of the top bar; the eyes are measured at .29
# The front is rigid and flat, exactly as modelled. Only where it sits and how it is tilted are fitted.
SKIN_GAP = .006         # closest the back of the front comes to the skin


def _block_sweep(name, path, upward, tall, thick, material):
    """A square-edged bar along a path, matching the blocky pixel style."""
    bm = bmesh.new()
    rings = []
    for i, point in enumerate(path):
        along = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        high = (upward - along * upward.dot(along)).normalized()
        wide = along.cross(high).normalized()
        rings.append([bm.verts.new(point + high * a * tall / 2 + wide * b * thick / 2)
                      for a, b in ((1, 1), (-1, 1), (-1, -1), (1, -1))])
    for low, top_ in zip(rings, rings[1:]):
        for k in range(4):
            bm.faces.new((low[k], low[(k + 1) % 4], top_[(k + 1) % 4], top_[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = _mesh_object(name, bm, material)
    obj.data.polygons.foreach_set('use_smooth', [False] * len(obj.data.polygons))
    return obj


# Measurements of ThugLife.blend: its front plate spans these depths, the arms run back from it.
MODEL_FRONT_BACK, MODEL_TOP, MODEL_MIDDLE_X, MODEL_WIDTH, MODEL_BAR = -.0352, .189, -.01, 1.99, .086


def pixel_glasses(head, frame, glint, model):
    """The owner's pixel glasses (model is the .blend file), kept flat and rigid. Returns one object."""
    tree = _tree(head)
    right = (EAR_LEFT - EAR_RIGHT)
    right.z = 0
    right.normalize()                       # toward the wearer's left, the picture's right
    ahead = Vector((right.y, -right.x, 0))  # the way the face looks
    up = Vector((0, 0, 1))
    middle = (EAR_LEFT + EAR_RIGHT) / 2
    nose_x = .07                            # the bridge of the nose, from the straight-on view
    size = GLASSES_WIDTH / MODEL_WIDTH

    # Only the 3D object is taken from the file; nothing in it is run.
    with bpy.data.libraries.load(model, link=False) as (_, wanted):
        wanted.objects = ['Cube']
    source = wanted.objects[0]
    plate = bmesh.new()
    plate.from_mesh(source.data)
    plate.transform(source.matrix_basis)  # the object carries its own scale
    bmesh.ops.delete(plate, geom=[f for f in plate.faces if any(v.co.y > MODEL_FRONT_BACK + .004 for v in f.verts)],
                     context='FACES')
    assert plate.faces, 'the front of the glasses model was not found'
    across = max(v.co.x for v in plate.verts) - min(v.co.x for v in plate.verts)
    assert abs(across - MODEL_WIDTH) < .03, f'unexpected size of the glasses model ({across:.2f} wide)'
    def surface_depth(x, z):
        origin = Vector((nose_x, middle.y, z)) + right * x
        hit = tree.ray_cast(origin + ahead * 2.0, -ahead, 2.0)[0]
        return (hit - origin).dot(ahead) if hit else None

    def local(co):
        """Model point -> (sideways from the nose, height above the middle of the front, forward from its back)."""
        return Vector(((co.x - MODEL_MIDDLE_X) * size, (co.z - MODEL_TOP) * size + height / 2,
                       (MODEL_FRONT_BACK - co.y) * size))

    low = min(v.co.z for v in plate.verts)
    height = (MODEL_TOP - low) * size
    centre_z = GLASSES_TOP - height / 2

    def tilted(point, pitch, turn):
        """Rigid tilt of a (sideways, up, forward) point: pitch leans the top forward, turn swings one side forward."""
        x, y, d = point
        y, d = y * math.cos(pitch) - d * math.sin(pitch), y * math.sin(pitch) + d * math.cos(pitch)
        x, d = x * math.cos(turn) - d * math.sin(turn), x * math.sin(turn) + d * math.cos(turn)
        return x, y, d

    # sample the back of the flat front finely, only for measuring
    probe = plate.copy()
    for _ in range(8):
        long_edges = [e for e in probe.edges if e.calc_length() > .05]
        if not long_edges:
            break
        bmesh.ops.subdivide_edges(probe, edges=long_edges, cuts=1, use_grid_fill=True)
    measure = [q for q in (local(v.co) for v in probe.verts) if q.z < .003]
    probe.free()

    def rest(pitch, turn, points):
        """How far forward the flat front must stand at this tilt, and the gaps that leaves."""
        found = []
        for q in points:
            x, y, d = tilted(q, pitch, turn)
            f = surface_depth(x, centre_z + y)
            if f is not None:
                found.append(f - d)
        stand = max(found) + SKIN_GAP
        return stand, sorted(stand - need for need in found)

    thin = measure[::4]
    options = ((math.radians(p_), math.radians(t_)) for p_ in range(-14, 23, 2) for t_ in range(-4, 5, 2))
    pitch, turn = min(options, key=lambda o: sum(rest(*o, thin)[1]))
    stand, gaps = rest(pitch, turn, measure)

    def place(x, y, d):
        x, y, d = tilted((x, y, d), pitch, turn)
        return Vector((nose_x, middle.y, centre_z + y)) + right * x + ahead * (stand + d)

    flat_front = [local(v.co) for v in plate.verts]
    edges_before = [(local(e.verts[0].co) - local(e.verts[1].co)).length for e in plate.edges]
    for v, q in zip(plate.verts, flat_front):
        v.co = place(*q)
    assert all(abs(e.calc_length() - n) < 1e-5 for e, n in zip(plate.edges, edges_before)), 'the glasses were bent or stretched'
    bmesh.ops.recalc_face_normals(plate, faces=plate.faces)
    mesh = bpy.data.meshes.new('pixel front')
    plate.to_mesh(mesh)
    plate.free()
    mesh.materials.append(frame)   # the model's black becomes the headphones' yellow
    mesh.materials.append(glint)   # its white pixel highlights stay white
    for polygon in mesh.polygons:
        polygon.material_index = 1 if source.material_slots[polygon.material_index].name != 'Material.003' else 0
        polygon.use_smooth = False
    front = bpy.data.objects.new('pixel front', mesh)
    bpy.context.scene.collection.objects.link(front)
    bpy.data.objects.remove(source)
    assert any(p.material_index == 1 for p in mesh.polygons), 'the white pixels were lost'
    touching = len(tree.overlap(_tree(front)))
    assert not touching, f'the glasses cut into the face ({touching} places)'
    print(f'flat pixel glasses: tilt {math.degrees(pitch):.0f} degrees, turn {math.degrees(turn):.0f}; '
          f'gap to skin closest {gaps[0]:.3f}, typical {gaps[len(gaps) // 2]:.3f}')
    parts = [front]
    bar = MODEL_BAR * size
    for side in (-1, 1):  # the model's straight arms, re-routed along the temples into the ear cups
        ear = EAR_LEFT if side > 0 else EAR_RIGHT
        out = right * side
        corner = side * (MODEL_WIDTH / 2 - MODEL_BAR / 2) * size
        hinge = place(corner, height / 2 - bar / 2, .004)
        tuck = ear + up * .06 + out * .05
        first_bend = hinge - ahead * .15 + out * .03
        second_bend = tuck + ahead * .18 + up * .03 + out * .02
        path = []
        for i in range(33):
            t = i / 32
            u = 1 - t
            point = hinge * u**3 + first_bend * 3 * u * u * t + second_bend * 3 * u * t * t + tuck * t**3
            if .03 < t < .9:
                level = point - out * (point - middle).dot(out)
                hit = tree.ray_cast(level + out * 1.5, -out, 1.5)[0]
                if hit:
                    sideways = (point - level).dot(out)
                    resting = min((hit - level).dot(out) + bar / 2 + .004, sideways + .03)
                    hold = min(1.0, (t - .03) / .12, (.9 - t) / .2)
                    point = level + out * (sideways + (resting - sideways) * hold)
            path.append(point)
        for _ in range(4):
            path = [path[0]] + [(path[i - 1] + path[i] * 2 + path[i + 1]) / 4 for i in range(1, len(path) - 1)] + [path[-1]]
        parts.append(_block_sweep('arm', path, up, bar * 1.25, bar, frame))
    return _join(parts, 'glasses')
