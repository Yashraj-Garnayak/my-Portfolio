"""The opening animation: the glasses fall from above, land, bounce and settle. Only they move, as one
rigid piece. render.py runs this when DROP is set (DROP=check only tests the path, DROP=1 renders it)."""
import math

import bmesh
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

FPS = 24
FALL, BOUNCE, HOP, SETTLE = 18, 9, 6, 2     # frames in each part
HEIGHT, AHEAD = 2.35, .46                    # where they start: this far above and in front of the face


def smooth(low, high, value):
    t = min(1.0, max(0.0, (value - low) / (high - low)))
    return t * t * (3 - 2 * t)


def pose_at(frame):
    """(height, distance in front, nose-down tilt in degrees, roll in degrees) for one frame."""
    if frame < FALL:
        u = frame / FALL
        fall = min(1.0, u / .9) ** 2                    # gravity: slow, then fast
        back = smooth(.77, 1.0, u)                      # low down, they slide back onto the ears
        return HEIGHT * (1 - fall), AHEAD * (1 - back), 22 * (1 - smooth(.35, 1.0, u)), 12 * (1 - smooth(0, .9, u))
    for length, height, tilt, start in ((BOUNCE, .085, -5.0, FALL), (HOP, .022, 2.0, FALL + BOUNCE)):
        if frame < start + length:
            v = (frame - start) / length
            hop = 4 * v * (1 - v)
            # they hop forward a little too, so the arms don't drag through the ear cups
            return height * hop, height * .45 * hop, tilt * math.sin(math.pi * v), 0.0
    return 0.0, 0.0, 0.0, 0.0


FRAMES = FALL + BOUNCE + HOP + SETTLE


def _tree(obj, matrix):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.transform(matrix)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    return tree


def matrices(glasses, head_turn):
    """One matrix per frame, turning the glasses about their own middle."""
    turned = Matrix.Rotation(math.radians(head_turn), 3, 'Z')
    ahead, side = turned @ Vector((0, -1, 0)), turned @ Vector((1, 0, 0))
    points = [v.co for v in glasses.data.vertices]
    middle = Vector([(min(p[i] for p in points) + max(p[i] for p in points)) / 2 for i in range(3)])
    out = []
    for frame in range(FRAMES):
        height, forward, tilt, roll = pose_at(frame)
        spin = Matrix.Rotation(math.radians(tilt), 4, side) @ Matrix.Rotation(math.radians(roll), 4, ahead)
        out.append(Matrix.Translation(middle + Vector((0, 0, height)) + ahead * forward) @ spin
                   @ Matrix.Translation(-middle))
    return out


def check(scene, camera, glasses, head, headphones, moves, head_turn):
    """The glasses must start out of the picture. The front must never touch the bust. The arms rest in the
    hair and ear cups, so they may only touch them on the last short stretch home."""
    head_tree, phone_tree = _tree(head, Matrix.Identity(4)), _tree(headphones, Matrix.Identity(4))
    ahead = Matrix.Rotation(math.radians(head_turn), 3, 'Z') @ Vector((0, -1, 0))
    reach = [v.co.dot(ahead) for v in glasses.data.vertices]
    bm = bmesh.new()
    bm.from_mesh(glasses.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    is_front = [min(reach[v.index] for v in f.verts) > max(reach) - .07 for f in bm.faces]
    bm.free()
    rest_front = sum(is_front[i] for i, _ in _tree(glasses, Matrix.Identity(4)).overlap(head_tree))
    print('  at rest, front faces touching:', rest_front)
    bad = []
    for frame, move in enumerate(moves):
        height, forward = pose_at(frame)[:2]
        tree = _tree(glasses, move)
        touching = tree.overlap(head_tree)
        front = sum(is_front[i] for i, _ in touching)
        arms = len(touching) - front
        phones = len(tree.overlap(phone_tree))
        print(f'  frame {frame:2d} height {height:.2f} ahead {forward:.2f}: front {front}, arms {arms}, headphones {phones}')
        if front > rest_front or (height > .16 and (arms or phones)):
            bad.append(frame)
    lowest = min(world_to_camera_view(scene, camera, moves[0] @ v.co).y for v in glasses.data.vertices)
    print(f'drop check: {len(moves)} frames, start lowest point {lowest:.2f} (1 = top edge)')
    print('clipping frames:', bad or 'none')
    return not bad and lowest > 1
