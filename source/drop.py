"""The opening animation: the headphones fall onto the head and bounce, then the glasses follow, land,
bounce and settle. The glasses stay one rigid piece; the headphones open a little to pass the head.
render.py runs this when DROP is set (DROP=check only tests the path, DROP=1 renders it)."""
import math

import bmesh
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

FPS = 24
FALL, BOUNCE, HOP, SETTLE = 18, 9, 6, 2     # frames in each part
HEIGHT, AHEAD = 2.35, .46                    # where they start: this far above and in front of the face
PHONE_FALL, PHONE_BOUNCE, PHONE_SETTLE = 16, 8, 4
PHONE_HEIGHT, PHONE_WIDEN = 2.9, .36         # start height; widening while falling (under .35 the cushions cut hair)
GLASSES_START = 14                           # the glasses set off while the headphones land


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


FRAMES = GLASSES_START + FALL + BOUNCE + HOP + SETTLE
PHONES_DONE = PHONE_FALL + PHONE_BOUNCE + PHONE_SETTLE


def headphone_pose(frame):
    """(height, widening as a fraction, tilt about the ear axis in degrees) for one frame."""
    if frame < PHONE_FALL:
        u = frame / PHONE_FALL
        fall = min(1.0, u / .9) ** 2
        return PHONE_HEIGHT * (1 - fall), PHONE_WIDEN * (1 - smooth(.82, 1, u)), -10 * (1 - smooth(.35, .9, u))
    if frame < PHONE_FALL + PHONE_BOUNCE:
        v = (frame - PHONE_FALL) / PHONE_BOUNCE
        return .05 * 4 * v * (1 - v), 0.0, 0.0
    return 0.0, 0.0, 0.0


def headphone_matrices(base):
    """One world matrix per frame. base is the resting matrix: origin between the ears, X along the ear axis."""
    place, turn = base.translation, base.to_3x3().to_4x4()
    out = []
    for frame in range(FRAMES):
        height, widen, tilt = headphone_pose(frame)
        out.append(Matrix.Translation(place + Vector((0, 0, height))) @ turn
                   @ Matrix.Rotation(math.radians(tilt), 4, 'X') @ Matrix.Diagonal((1 + widen, 1, 1, 1)))
    return out


def _tree(obj, matrix):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.transform(matrix)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    return tree


def matrices(glasses, head_turn):
    """One matrix per glasses frame (counted from GLASSES_START), turning the glasses about their own middle."""
    turned = Matrix.Rotation(math.radians(head_turn), 3, 'Z')
    ahead, side = turned @ Vector((0, -1, 0)), turned @ Vector((1, 0, 0))
    points = [v.co for v in glasses.data.vertices]
    middle = Vector([(min(p[i] for p in points) + max(p[i] for p in points)) / 2 for i in range(3)])
    out = []
    for frame in range(FRAMES - GLASSES_START):
        height, forward, tilt, roll = pose_at(frame)
        spin = Matrix.Rotation(math.radians(tilt), 4, side) @ Matrix.Rotation(math.radians(roll), 4, ahead)
        out.append(Matrix.Translation(middle + Vector((0, 0, height)) + ahead * forward) @ spin
                   @ Matrix.Translation(-middle))
    return out


def check(scene, camera, glasses, head, headphones, moves, phone_moves, head_turn):
    """Both must start out of the picture. The headphones must never cut into the bust more than at rest,
    and must have settled before the glasses come close. The front of the glasses must never touch the
    bust. Their arms rest in the hair and ear cups, so may only touch them on the last short stretch home."""
    head_tree = _tree(head, Matrix.Identity(4))
    ahead = Matrix.Rotation(math.radians(head_turn), 3, 'Z') @ Vector((0, -1, 0))
    reach = [v.co.dot(ahead) for v in glasses.data.vertices]
    bm = bmesh.new()
    bm.from_mesh(glasses.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    is_front = [min(reach[v.index] for v in f.verts) > max(reach) - .07 for f in bm.faces]
    bm.free()
    rest_front = sum(is_front[i] for i, _ in _tree(glasses, Matrix.Identity(4)).overlap(head_tree))
    rest_phones = len(_tree(headphones, headphones.matrix_world).overlap(head_tree))
    print(f'  at rest, front faces touching: {rest_front}, headphones touching the head: {rest_phones}')
    bad = []
    for frame in range(FRAMES):
        local = max(0, frame - GLASSES_START)
        height, forward = pose_at(local)[:2]
        phone_height, widen = headphone_pose(frame)[:2]
        phone_tree = _tree(headphones, phone_moves[frame])
        on_head = len(phone_tree.overlap(head_tree))
        tree = _tree(glasses, moves[local])
        touching = tree.overlap(head_tree)
        front = sum(is_front[i] for i, _ in touching)
        arms = len(touching) - front
        phones = len(tree.overlap(phone_tree))
        print(f'  frame {frame:2d} headphones height {phone_height:.2f} widen {widen:.2f} head {on_head} | '
              f'glasses height {height:.2f} ahead {forward:.2f}: front {front}, arms {arms}, headphones {phones}')
        if (front > rest_front or (height > .16 and (arms or phones))
                or on_head > rest_phones or (phone_height > .16 and on_head)):
            bad.append(frame)
    settled = all(headphone_pose(f) == (0, 0, 0) for f in range(PHONES_DONE, FRAMES))
    close = next(f for f in range(GLASSES_START, FRAMES) if pose_at(f - GLASSES_START)[0] < .5)
    lowest = [min(world_to_camera_view(scene, camera, m @ v.co).y for v in obj.data.vertices)
              for obj, m in ((headphones, phone_moves[0]), (glasses, moves[0]))]
    print(f'drop check: {FRAMES} frames, start lowest point headphones {lowest[0]:.2f}, glasses {lowest[1]:.2f} '
          f'(1 = top edge); headphones settled at {PHONES_DONE}, glasses below .5 from {close}')
    print('clipping frames:', bad or 'none')
    ok = not bad and min(lowest) > 1 and settled and close > PHONES_DONE
    print('drop check:', 'PASS' if ok else 'FAIL')
    return ok
