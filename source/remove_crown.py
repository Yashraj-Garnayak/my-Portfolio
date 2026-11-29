# blender -b -P source/remove_crown.py
# Takes the laurel crown off the fitted bust and rebuilds the hair under it, copying the relief and
# colour of nearby hair. Reads source/new-bust/bust-face.glb, writes source/new-bust/bust-hair.glb.
import bmesh, bpy, os
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'new-bust')

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, 'bust-face.glb'))
obj, = [o for o in bpy.context.scene.objects if o.type == 'MESH']
bpy.context.view_layer.update()
mesh = obj.data
bpy.context.view_layer.objects.active = obj
bpy.ops.mesh.customdata_custom_splitnormals_clear()
welded = bmesh.new(); welded.from_mesh(mesh)
bmesh.ops.remove_doubles(welded, verts=welded.verts, dist=1e-6)
bmesh.ops.triangulate(welded, faces=welded.faces[:])
welded.to_mesh(mesh); welded.free()
mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
mesh.update()

count = len(mesh.vertices)
co = np.empty(count * 3); mesh.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
M = np.array(obj.matrix_world)
S = np.array(Matrix.Translation((0, 0, -.12)) @ Matrix.Scale(1.6, 4)) @ M  # render.py's coordinates
inverse = np.linalg.inv(S)
P = co @ S[:3, :3].T + S[:3, 3]

edges = np.empty(len(mesh.edges) * 2, int); mesh.edges.foreach_get('vertices', edges); edges = edges.reshape(-1, 2)
ends = np.r_[edges[:, 0], edges[:, 1]]
others = np.r_[edges[:, 1], edges[:, 0]]
degree = np.maximum(np.bincount(ends, minlength=count), 1)

def neighbour_mean(values):
    return np.stack([np.bincount(ends, values[others, k], count) for k in range(values.shape[1])], 1) / degree[:, None]

corners = np.empty(len(mesh.polygons) * 3, int)
mesh.polygons.foreach_get('vertices', corners)
triangles = corners.reshape(-1, 3)

def normals_of(points):
    face = np.cross(points[triangles[:, 1]] - points[triangles[:, 0]], points[triangles[:, 2]] - points[triangles[:, 0]])
    total = np.stack([sum(np.bincount(triangles[:, c], face[:, k], count) for c in range(3)) for k in range(3)], 1)
    return total / np.maximum(np.linalg.norm(total, axis=1, keepdims=True), 1e-12)

# colour of every vertex, read from the base texture (sRGB values)
material, = [m for m in mesh.materials]
nodes, links = material.node_tree.nodes, material.node_tree.links
bsdf = next(k for k in nodes if k.type == 'BSDF_PRINCIPLED')
base = bsdf.inputs['Base Color'].links[0].from_socket
image = base.node.image
w, h = image.size
texels = np.empty(w * h * 4, np.float32); image.pixels.foreach_get(texels); texels = texels.reshape(h, w, 4)
loop_vertex = np.empty(len(mesh.loops), int); mesh.loops.foreach_get('vertex_index', loop_vertex)
uv_name = mesh.uv_layers.active.name
own_uv = np.empty(len(mesh.loops) * 2); mesh.uv_layers[uv_name].data.foreach_get('uv', own_uv)
vertex_uv = np.zeros((count, 2)); vertex_uv[loop_vertex] = own_uv.reshape(-1, 2)
colour = texels[(np.clip(vertex_uv[:, 1], 0, 1) * (h - 1)).astype(int), (np.clip(vertex_uv[:, 0], 0, 1) * (w - 1)).astype(int), :3].astype(float)

# ---------- find the crown ----------
x, z = P[:, 0] - .04, P[:, 2]
where = (z > .80) | ((np.abs(x) > .38) & (z > .46))
warm = colour[:, 0] - colour[:, 2]
gold = where & (warm > .19)
assert gold.sum() > 3000, 'the crown was not found'
seeds = KDTree(int(gold.sum()))
for n_, i in enumerate(np.where(gold)[0]):
    seeds.insert(P[i], n_)
seeds.balance()
GROW = .034  # takes in the shaded gaps, leaf edges and stem between the bright leaves
patch = np.zeros(count, bool)
for i in np.where((z > .44) & ((z > .76) | (np.abs(x) > .33)))[0]:
    patch[i] = seeds.find(P[i])[2] < GROW
for _ in range(3):  # close pinholes
    patch |= (neighbour_mean(patch[:, None].astype(float))[:, 0] > .5) & (z > .44)
print('crown vertices:', int(gold.sum()), ' area rebuilt:', int(patch.sum()), 'of', count)

# ---------- lay the crown area down onto a smooth surface between the hair around it ----------
free = np.where(patch)[0]
ring = np.zeros(count, bool); ring[others[patch[ends]]] = True
used = np.where(patch | ring)[0]
index = -np.ones(count, int); index[used] = np.arange(len(used))
inside = patch[ends]
a, b = index[ends[inside]], index[others[inside]]
per = np.maximum(np.bincount(a, minlength=len(used)), 1)
moving = patch[used]

def harmonic(values, rounds):
    """Fills the crown area from its rim by repeated neighbour averaging."""
    v = values[used].copy()
    for _ in range(rounds):
        mean = np.stack([np.bincount(a, v[b, k], len(used)) for k in range(v.shape[1])], 1) / per[:, None]
        v[moving] = mean[moving]
    out = values.copy(); out[free] = v[moving]
    return out

flat = harmonic(P, 3500)

# ---------- hair relief: how far each strand stands out from a smoothed head ----------
head_area = z > .35
smooth = flat.copy()
for _ in range(220):
    smooth[head_area] = neighbour_mean(smooth)[head_area]
relief = ((flat - smooth) * normals_of(smooth)).sum(1)

# donors: grey hair that is not part of the crown, skin or face
donor_ok = (~patch) & (z > .45) & (warm < .13) & ((z > .86) | (np.abs(x) > .40) | (P[:, 1] > .25))
donors = np.where(donor_ok)[0]
tree = KDTree(len(donors))
for n_, i in enumerate(donors):
    tree.insert(P[i], n_)
tree.balance()
centre = Vector((.04, .02, .62))
turns = [Matrix.Rotation(np.radians(angle), 3, axis) for axis, angle in
         (('X', -27), ('X', 27), ('Z', 30), ('Z', -30), ('X', -45), ('X', 45), ('Z', 55), ('Z', -55))]
source = -np.ones(count, int)
for side in (x < 0, x >= 0):
    todo = free[side[free]]
    for turn_ in turns:  # one shift for as much of a side as possible, so strands stay continuous
        for i in todo[source[todo] < 0]:
            point = centre + turn_ @ (Vector(P[i]) - centre)
            found = tree.find(point)
            if found[2] < .045:
                source[i] = donors[found[1]]
filled = source >= 0
print('vertices given nearby hair:', int(filled.sum()), 'of', len(free))

lift = np.zeros((count, 1)); lift[filled, 0] = relief[source[filled]]
for _ in range(6):
    lift[free] = neighbour_mean(lift)[free]
# fade the copied strands in from the rim, so there is no step where old and new hair meet
reached = ~patch
front = reached.copy()
distance = np.zeros(count)
for step in range(1, 15):
    nxt = np.zeros(count, bool); nxt[others[front[ends]]] = True
    nxt &= ~reached
    distance[nxt] = step
    reached |= nxt
    front = nxt
distance[~reached] = 15
weight = np.clip(distance / 12, 0, 1)
Q = P.copy()
Q[free] = flat[free] + normals_of(flat)[free] * (lift[free, 0] * weight[free] * 1.05)[:, None]
for _ in range(3):
    Q[free] = (Q[free] + neighbour_mean(Q)[free]) / 2

mesh.vertices.foreach_set('co', (Q @ inverse[:3, :3].T + inverse[:3, 3]).ravel())
mesh.update()

# ---------- colour and normal map: copy hair colour, and drop the leaf detail ----------
blend_colour = harmonic(colour ** 2.2, 900)
copied = blend_colour.copy()
copied[filled] = colour[source[filled]] ** 2.2
mixing = (weight * filled)[:, None]
new_colour = blend_colour * (1 - mixing) + copied * mixing
luminance = np.array((.2126, .7152, .0722))
hair_tint = (colour[donors] ** 2.2).mean(0)
new_colour[free] = (new_colour[free] @ luminance)[:, None] * (hair_tint / (hair_tint @ luminance))  # no gold left
left = np.clip(new_colour[free], 0, 1) ** (1 / 2.2)
assert (left[:, 0] - left[:, 2]).max() < .19, 'crown colour is left in the rebuilt hair'

soft = patch.astype(float)
paint_values = new_colour.copy()
rim_tree = KDTree(len(free))
for n_, i in enumerate(free):
    rim_tree.insert(P[i], n_)
rim_tree.balance()
near = np.zeros(count, bool); near[others[patch[ends]]] = True
near &= ~patch
for i in np.where(near)[0]:
    soft[i] = .6
    paint_values[i] = new_colour[free[rim_tree.find(P[i])[1]]]
mark = mesh.attributes.new('patch', 'FLOAT', 'POINT')
mark.data.foreach_set('value', soft.astype(np.float32))
paint = mesh.attributes.new('paint', 'FLOAT_VECTOR', 'POINT')
paint.data.foreach_set('vector', paint_values.astype(np.float32).ravel())

surface = next(k for k in nodes if k.type == 'OUTPUT_MATERIAL').inputs['Surface']

def attribute(name):
    node = nodes.new('ShaderNodeAttribute'); node.attribute_name = name
    return node

def mix(factor, first, second):
    node = nodes.new('ShaderNodeMix'); node.data_type = 'RGBA'
    sockets = [s for s in node.inputs if s.type == 'RGBA']
    links.new(factor, node.inputs[0])
    links.new(first, sockets[0])
    if isinstance(second, tuple):
        sockets[1].default_value = second
    else:
        links.new(second, sockets[1])
    return next(s for s in node.outputs if s.type == 'RGBA')

mark_node, paint_node = attribute('patch'), attribute('paint')
emission = nodes.new('ShaderNodeEmission')
links.new(emission.outputs[0], surface)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'; scene.cycles.samples = 1
bpy.ops.object.select_all(action='DESELECT'); obj.select_set(True)

def bake(name, size, socket, data=False):
    links.new(socket, emission.inputs['Color'])
    target = bpy.data.images.new(name, size, size, alpha=False)
    if data:
        target.colorspace_settings.name = 'Non-Color'
    node = nodes.new('ShaderNodeTexImage'); node.image = target
    nodes.active = node
    bpy.ops.object.bake(type='EMIT', margin=8)
    target.pack()
    return node

colour_node = bake('base_without_crown', 4096, mix(mark_node.outputs['Fac'], base, paint_node.outputs['Vector']))
bumps = bsdf.inputs['Normal'].links[0].from_node
assert bumps.type == 'NORMAL_MAP'
normal_source = bumps.inputs['Color'].links[0].from_socket
normal_node = bake('normals_without_crown', 2048, mix(mark_node.outputs['Fac'], normal_source, (.5, .5, 1, 1)), data=True)

links.new(colour_node.outputs['Color'], bsdf.inputs['Base Color'])
links.new(normal_node.outputs['Color'], bumps.inputs['Color'])
links.new(bsdf.outputs[0], surface)
for name in ('patch', 'paint'):
    mesh.attributes.remove(mesh.attributes[name])
out = os.path.join(HERE, 'bust-hair.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB')
print('saved', out)
