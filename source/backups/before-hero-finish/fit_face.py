# blender -b -P source/fit_face.py
# Fits the Meshy bust's face to the reference picture and writes source/new-bust/bust-level-face.glb.
# 1. find the camera that matches the picture, 2. warp the face so the landmarks line up,
# 3. project the picture onto the face and bake it into the model's own texture.
# Inputs in source/new-bust/: level-v1.glb, level-views/main.png, and fit-level/ (landmarks of the picture
# and of a front render of the model, plus that render's camera). Landmarks are pixels from the top left.
import bmesh, bpy, json, os
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'new-bust')
load = lambda name: json.load(open(os.path.join(HERE, 'fit-level', name)))
REF, MODEL, CAM = load('picture-landmarks.json'), load('model-landmarks.json'), load('model-camera.json')
REF_W, REF_H = 1440, 1334
PICTURE = os.path.join(HERE, 'level-views', 'main.png')
VIEW_W, VIEW_H = 1200, 1312
NAMES = sorted(REF)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, 'level-v1.glb'))
obj, = [o for o in bpy.context.scene.objects if o.type == 'MESH']
bpy.context.view_layer.update()
world = obj.matrix_world.copy()
mesh = obj.data
# The export splits the surface along texture seams and stores fixed shading directions. Join the
# seams (UVs stay per face corner) and let Blender recompute shading, so reshaped areas stay smooth.
bpy.context.view_layer.objects.active = obj
bpy.ops.mesh.customdata_custom_splitnormals_clear()
welded = bmesh.new(); welded.from_mesh(mesh)
bmesh.ops.remove_doubles(welded, verts=welded.verts, dist=1e-6)
welded.to_mesh(mesh); welded.free()
for polygon_ in mesh.polygons:
    polygon_.use_smooth = True
count = len(mesh.vertices)
co = np.empty(count * 3); mesh.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
M = np.array(world)
P = co @ M[:3, :3].T + M[:3, 3]

def tree_of(points):
    return BVHTree.FromPolygons([tuple(p) for p in points], [tuple(p.vertices) for p in mesh.polygons])

# Where on the model does each of its own landmarks sit?
tree = tree_of(P)
cam = np.array(CAM['matrix'])
points3d, target, weight = [], [], []
for name in NAMES:
    for (u, v), ref in zip(MODEL[name], REF[name]):
        ray = cam[:3, :3] @ np.array([(u - VIEW_W / 2) / CAM['focal_px'], -(v - VIEW_H / 2) / CAM['focal_px'], -1.0])
        hit = tree.ray_cast(Vector(cam[:3, 3]), Vector(ray).normalized())[0]
        if hit is not None:
            points3d.append(tuple(hit)); target.append(ref)
            weight.append(.25 if name == 'contour' else 1.0)  # the jaw outline is the least reliable
points3d, target, weight = np.array(points3d), np.array(target), np.array(weight)
centre = points3d.mean(0)
focal = CAM['focal_px']

def rotation(r):
    angle = np.linalg.norm(r)
    return np.eye(3) if angle < 1e-12 else np.array(Matrix.Rotation(angle, 3, Vector(r / angle)))

BASE = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)  # camera axes: right, down, forward

def to_camera(points, x):
    return (points - centre) @ (rotation(x[:3]) @ BASE).T + x[3:]

def project(points, x):
    c = to_camera(points, x)
    return c[:, :2] / c[:, 2:] * focal + (REF_W / 2, REF_H / 2)

residual = lambda x: ((project(points3d, x) - target) * weight[:, None]).ravel()
x = np.array([0, 0, 0, 0, 0, np.linalg.norm(cam[:3, 3] - centre)])
damping = 1.0
for _ in range(200):
    r = residual(x)
    J = np.array([(residual(x + step) - r) / 1e-5 for step in np.eye(6) * 1e-5]).T
    new = x - np.linalg.solve(J.T @ J + damping * np.diag(np.diag(J.T @ J) + 1e-9), J.T @ r)
    if np.sum(residual(new) ** 2) < np.sum(r ** 2):
        x, damping = new, damping / 3
    else:
        damping *= 5
    if damping > 1e9:
        break
error = lambda pts: float(np.sqrt(np.mean(np.sum((project(pts, x) - target) ** 2, 1))))
before = error(points3d)
print(f'camera fitted; landmark error before warp: {before:.1f} px')

# Thin-plate warp in the picture plane. Zero-movement anchors on an ellipse keep it local to the face.
source = project(points3d, x)
shift = target - source
middle = source.mean(0)
spread = np.abs(source - middle).max(0)
angles = np.linspace(0, 2 * np.pi, 24, endpoint=False)
anchors = middle + np.c_[np.cos(angles), np.sin(angles)] * spread * 1.75
knots = np.vstack([source, anchors])
values = np.vstack([shift, np.zeros((len(anchors), 2))])

def kernel(a, b):
    d2 = ((a[:, None, :] - b[None, :, :]) ** 2).sum(-1) / 100.0 ** 2
    return .5 * d2 * np.log(d2 + 1e-12)

n = len(knots)
smooth = np.r_[.02 / weight, np.full(len(anchors), .02)]
A = np.zeros((n + 3, n + 3))
A[:n, :n] = kernel(knots, knots) + np.diag(smooth)
A[:n, n:] = np.c_[np.ones(n), knots / 100]
A[n:, :n] = A[:n, n:].T
coef = np.linalg.solve(A, np.vstack([values, np.zeros((3, 2))]))

def smoothstep(lo, hi, t):
    t = np.clip((t - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)

def warp(points):
    out = points.copy()
    radius = np.linalg.norm(points3d - centre, axis=1).max()
    near = np.where(np.linalg.norm(points - centre, axis=1) < radius * 1.7)[0]
    back = (rotation(x[:3]) @ BASE)  # world -> camera
    for chunk in np.array_split(near, len(near) // 40000 + 1):
        pts = points[chunk]
        q = project(pts, x)
        move = kernel(q, knots) @ coef[:n] + np.c_[np.ones(len(q)), q / 100] @ coef[n:]
        fade = 1 - smoothstep(radius * 1.05, radius * 1.7, np.linalg.norm(pts - centre, axis=1))
        depth = to_camera(pts, x)[:, 2]
        delta = np.c_[move * (depth * fade / focal)[:, None], np.zeros(len(q))]
        out[chunk] = pts + delta @ back  # delta @ back == back.T applied to each row
    return out

moved = warp(P)
after = error(warp(points3d))
print(f'landmark error after warp: {after:.1f} px')
assert after < before * .5, 'the warp should at least halve the landmark error'

edges = np.empty(len(mesh.edges) * 2, int); mesh.edges.foreach_get('vertices', edges); edges = edges.reshape(-1, 2)
inverse = np.linalg.inv(M)
mesh.vertices.foreach_set('co', (moved @ inverse[:3, :3].T + inverse[:3, 3]).ravel())
mesh.update()

# How strongly each vertex takes its colour from the picture.
jaw = np.array(REF['contour'], float)
if jaw[0, 0] > jaw[-1, 0]:
    jaw = jaw[::-1]  # left to right along the chin
nose = np.array(REF['nose'], float).mean(0)
chin = jaw[:, 1] > np.array(REF['outerLips'], float)[:, 1].max()
jaw[chin] = nose + (jaw[chin] - nose) * 1.09  # the beard reaches below the jaw outline
forehead = [(940, 372), (912, 316), (876, 276), (824, 252), (762, 256), (702, 266), (652, 290), (616, 326), (592, 380)]  # just under the hairline
polygon = np.vstack([jaw, forehead])

def inside_distance(q):
    """Signed distance in pixels to the face outline, positive inside."""
    a, b = polygon, np.roll(polygon, -1, axis=0)
    inside = np.zeros(len(q), bool)
    nearest = np.full(len(q), np.inf)
    for p0, p1 in zip(a, b):
        edge = p1 - p0
        t = np.clip((q - p0) @ edge / (edge @ edge), 0, 1)
        nearest = np.minimum(nearest, np.linalg.norm(q - p0 - t[:, None] * edge, axis=1))
        crosses = (p0[1] > q[:, 1]) != (p1[1] > q[:, 1])
        with np.errstate(divide='ignore', invalid='ignore'):
            inside ^= crosses & (q[:, 0] < p0[0] + (q[:, 1] - p0[1]) / edge[1] * edge[0])
    return np.where(inside, nearest, -nearest)

uv = project(moved, x)
amount = smoothstep(-14, 30, inside_distance(uv))
normals = np.empty(count * 3); mesh.vertex_normals.foreach_get('vector', normals)
normals = normals.reshape(-1, 3) @ inverse[:3, :3]
normals /= np.linalg.norm(normals, axis=1, keepdims=True)
back = rotation(x[:3]) @ BASE
eye = centre - x[3:] @ back
toward = eye - moved
toward /= np.linalg.norm(toward, axis=1, keepdims=True)
amount *= smoothstep(.05, .42, (normals * toward).sum(1))
tree = tree_of(moved)
for i in np.where(amount > 0)[0]:  # hidden surfaces (inside nostrils, behind hair) keep their own colour
    if tree.ray_cast(Vector(moved[i] + toward[i] * .006), Vector(toward[i]))[0] is not None:
        amount[i] = 0
degree = np.bincount(edges.ravel(), minlength=count)
for _ in range(10):  # soften the hard edges left by the hidden-surface test
    total = np.bincount(edges[:, 0], amount[edges[:, 1]], count) + np.bincount(edges[:, 1], amount[edges[:, 0]], count)
    amount = (amount + total) / (degree + 1)
print('vertices coloured from the picture:', int((amount > .01).sum()))

original_uv = mesh.uv_layers.active.name
loop_vertex = np.empty(len(mesh.loops), int); mesh.loops.foreach_get('vertex_index', loop_vertex)
material, = [m for m in mesh.materials]
nodes, links = material.node_tree.nodes, material.node_tree.links
bsdf = next(k for k in nodes if k.type == 'BSDF_PRINCIPLED')
base = bsdf.inputs['Base Color'].links[0].from_socket

# Parts of the face the picture cannot see keep the model's colour, which is paler. Tint them to
# match their neighbours: learn picture/model colour where both exist, then spread it nearby.
def pixels(image):
    w, h = image.size
    data = np.empty(w * h * 4, np.float32); image.pixels.foreach_get(data)
    return data.reshape(h, w, 4)

def sample(data, uvs):
    h, w = data.shape[:2]
    return data[(np.clip(uvs[:, 1], 0, 1) * (h - 1)).astype(int), (np.clip(uvs[:, 0], 0, 1) * (w - 1)).astype(int)]

own_uv = np.empty(len(mesh.loops) * 2); mesh.uv_layers[original_uv].data.foreach_get('uv', own_uv)
vertex_uv = np.zeros((count, 2)); vertex_uv[loop_vertex] = own_uv.reshape(-1, 2)
cutout = bpy.data.images.load(PICTURE)
seen_colour = sample(pixels(cutout), np.c_[uv[:, 0] / REF_W, 1 - uv[:, 1] / REF_H])
own_colour = sample(pixels(base.node.image), vertex_uv)
sure = np.where((amount > .85) & (seen_colour[:, 3] > .99))[0]
ratio = np.clip((seen_colour[sure, :3] ** 2.2 + .02) / (own_colour[sure, :3] ** 2.2 + .02), .35, 1.8)
nearby = KDTree(len(sure))
for k, i in enumerate(sure):
    nearby.insert(moved[i], k)
nearby.balance()
gain = np.ones((count, 3))
reach = np.linalg.norm(points3d - centre, axis=1).max()
for i in np.where((amount < .99) & (np.linalg.norm(moved - centre, axis=1) < reach * 1.6))[0]:
    found = nearby.find_n(moved[i], 48)
    distance = np.array([f[2] for f in found])
    w = np.exp(-(distance - distance[0]) / .03)
    local = w @ ratio[[f[1] for f in found]] / w.sum()
    fade = 1 - smoothstep(.04, .2, distance[0])
    gain[i] = 1 + (local - 1) * fade
# Only skin-coloured, unsaturated surfaces are tinted, so the gold leaves stay as they are.
gold = (own_colour[:, 0] - own_colour[:, 2]) > .22
gain[gold] = 1
tint = mesh.attributes.new('gain', 'FLOAT_VECTOR', 'POINT')
tint.data.foreach_set('vector', gain.astype(np.float32).ravel())

mesh.uv_layers.new(name='picture')
flat = np.c_[uv[:, 0] / REF_W, 1 - uv[:, 1] / REF_H][loop_vertex]
mesh.uv_layers['picture'].data.foreach_set('uv', flat.ravel())
mesh.uv_layers.active = mesh.uv_layers[original_uv]
mesh.uv_layers[original_uv].active_render = True
attribute = mesh.attributes.new('amount', 'FLOAT', 'POINT')
attribute.data.foreach_set('value', amount.astype(np.float32))

surface = next(k for k in nodes if k.type == 'OUTPUT_MATERIAL').inputs['Surface']
tinted = nodes.new('ShaderNodeVectorMath'); tinted.operation = 'MULTIPLY'
gain_in = nodes.new('ShaderNodeAttribute'); gain_in.attribute_name = 'gain'
links.new(base, tinted.inputs[0])
links.new(gain_in.outputs['Vector'], tinted.inputs[1])
picture = nodes.new('ShaderNodeTexImage')
picture.image = cutout
picture.extension = 'EXTEND'
mapping = nodes.new('ShaderNodeUVMap'); mapping.uv_map = 'picture'
links.new(mapping.outputs[0], picture.inputs['Vector'])
factor = nodes.new('ShaderNodeAttribute'); factor.attribute_name = 'amount'
mix = nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'
colour_in = [s for s in mix.inputs if s.type == 'RGBA']
links.new(factor.outputs['Fac'], mix.inputs[0])
links.new(tinted.outputs[0], colour_in[0])
links.new(picture.outputs['Color'], colour_in[1])
assert all(socket.is_linked for socket in colour_in[:2]), 'the face would be baked blank'
emission = nodes.new('ShaderNodeEmission')
links.new(next(s for s in mix.outputs if s.type == 'RGBA'), emission.inputs['Color'])
links.new(emission.outputs[0], surface)

baked = bpy.data.images.new('base_with_face', 4096, 4096, alpha=False)
goal = nodes.new('ShaderNodeTexImage'); goal.image = baked
nodes.active = goal
scene = bpy.context.scene
scene.render.engine = 'CYCLES'; scene.cycles.samples = 1
bpy.ops.object.select_all(action='DESELECT'); obj.select_set(True); bpy.context.view_layer.objects.active = obj
bpy.ops.object.bake(type='EMIT', margin=8)
baked.pack()


links.new(goal.outputs['Color'], bsdf.inputs['Base Color'])
links.new(bsdf.outputs[0], surface)
for node in (tinted, gain_in, picture, mapping, factor, mix, emission):
    nodes.remove(node)
mesh.uv_layers.remove(mesh.uv_layers['picture'])
for name in ('amount', 'gain'):
    mesh.attributes.remove(mesh.attributes[name])
out = os.path.join(HERE, 'bust-level-face.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB')
print('saved', out)
