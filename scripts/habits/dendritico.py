"""Dendritic, "like a tree" or a fern (native silver, copper and gold, manganese in chalcedony): a crystal that grows fastest at its
corners shoots out a stem, the stem sends out arms on both sides, and those smaller ones, always at the same angle, here 60 degrees.
The arms are not alike, because they compete: one that is ahead takes the room of its neighbors, and these stay short. So a frond is
grown here step by step, tip by tip. Old arms are thick, young ones thin, and all of them are rows of blunt crystals, grown
together, that lie the same way throughout a frond. Several fronds stand on a piece of rock.
Green is lighter and darker. Blue is the part: 0 the rock, 1 the fronds."""
import sys, fast_simplification, numpy as np, trimesh
from numba import njit
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
from shared import crossings, hill, light, noise, save_model

random = np.random.default_rng(int(sys.argv[1]) if len(sys.argv) > 1 else 1); SIXTY, CELL, FUSE = np.pi / 3, .55, .16      # the side of a cell in space, and how softly crystals run into each other
rock = hill(62, 23, 48, 1500, 19)
at_, face_ = trimesh.sample.sample_surface(rock, 60000, seed=1); ground, out_ = cKDTree(at_), rock.face_normals[face_]; taken = cKDTree(np.full((1, 3), 1e9))
def blocked(p, gap):
    """In the rock, or too close to a frond that was there before"""
    i = ground.query(p)[1]; return (p - at_[i]) @ out_[i] < .6 or taken.query(p)[0] < gap

# ---------------------------------------------------------------- one frond, flat: 0 is up, along the stem
def grow(tall, wide, put):
    """Points on the arms: where, how long ago they grew, the level of the arm (0 stem, 1, 2, 3), and how far it is to the tip"""
    cells = {}; key = lambda p: (int(np.floor(p[0] / 1.8)), int(np.floor(p[1] / 1.8)))                      # which arms have been where
    turned = lambda a: np.array([np.sin(a), np.cos(a)]); STEP = .5
    class Arm:
        def __init__(self, at, angle, speed, level, mother, now): self.at, self.angle, self.speed, self.level, self.mother, self.path, self.debt, self.live = at, angle, speed, level, mother, [(at, now)], 0., True; self.next = [random.uniform(2, 6) * (1 + (level == 0)) for _ in (0, 1)]
    stem = Arm(np.zeros(2), 0., 1., 0, None, 0); arms, now = [stem], 0
    while stem.live:
        now += 1
        for arm in list(arms):
            if not arm.live: continue
            arm.debt += arm.speed
            while arm.debt >= 1 and arm.live:
                arm.debt -= 1; way = turned(arm.angle); to = arm.at + way * STEP; ahead = [to + turned(arm.angle + s) * far for far in (1.6, 3.4) for s in (-.75, -.35, 0, .35, .75)]
                if any(k not in (arm, arm.mother) for q in ahead for k in cells.get(key(q), ())) or abs(to[0]) > wide * (1.15 - to[1] / tall) ** .8 * 1.25 or arm.level and len(arm.path) % 3 == 0 and blocked(put(np.array([[*to, 0]]))[0], 4.5): arm.live = False; break
                arm.at = to; arm.path.append((to, now)); cells.setdefault(key(to), set()).add(arm); grown = len(arm.path) * STEP
                if arm.level == 0 and grown > tall: arm.live = False
                for hand in (0, 1):                                                                         # the arms it sends out itself
                    if arm.level < 3 and grown > arm.next[hand]:
                        big = [random.lognormal(0, .30) * .56, random.lognormal(0, .35) * .34, random.uniform(.10, .24)][arm.level]
                        arm.next[hand] = grown + [random.uniform(4.2, 8), random.uniform(3.6, 6.4), random.uniform(3.6, 6.5)][arm.level]
                        arms.append(Arm(to, arm.angle + (hand * 2 - 1) * SIXTY + random.normal() * .035, min(big, .9 * arm.speed + .05), arm.level + 1, arm, now))
    return [(np.array([p for p, _ in a.path]), now - np.array([t for _, t in a.path]), a.level) for a in arms if len(a.path) > 2], now

# ---------------------------------------------------------------- the crystals on the arms, melted into one body
@njit(cache=False)
def fill(grid, low, spots, sizes, frame):
    """Each crystal is a cube without its corners, in the position that all crystals of a frond share. What lies in several of them runs together"""
    for i in range(len(spots)):
        big = sizes[i].max(); reach = big * 1.5 + .8; a = np.maximum(((spots[i] - reach - low) / CELL).astype(np.int64), 0); b = np.minimum(((spots[i] + reach - low) / CELL).astype(np.int64) + 2, np.array(grid.shape))
        for x in range(a[0], b[0]):
            for y in range(a[1], b[1]):
                for z in range(a[2], b[2]):
                    px, py, pz = low[0] + x * CELL - spots[i, 0], low[1] + y * CELL - spots[i, 1], low[2] + z * CELL - spots[i, 2]
                    u, v, w = abs(px * frame[0, 0] + py * frame[0, 1] + pz * frame[0, 2]) / sizes[i, 0], abs(px * frame[1, 0] + py * frame[1, 1] + pz * frame[1, 2]) / sizes[i, 1], abs(px * frame[2, 0] + py * frame[2, 1] + pz * frame[2, 2]) / sizes[i, 2]
                    grid[x, y, z] += np.exp(-(max(max(u, v, w), (u + v + w) * .60) - 1) * big / FUSE)

def body(tall, wide, put):
    arms, now = grow(tall, wide, put); spots, sizes = [], []; scale = .72 + tall / 260
    for path, age, level in arms:
        thick = scale * [(1.15 + 2.5 * (a := age / now) ** .7), (.95 + 1.55 * a ** .6), (.85 + 1.05 * a ** .5), (.75 + .60 * a ** .5)][level]; at = 0.
        while at < len(path) - 1:
            i = int(at); r = thick[i] * random.uniform(.78, 1.22); lift = random.normal() * .16 * r; spots.append([*(path[i] + random.normal(size=2) * .14 * r), lift]); sizes.append(r * random.uniform(.82, 1.12, 3)); at += max(1, r * random.uniform(.95, 1.5) / .5)
            if level < 2 and random.random() < (.55, .22)[level]:                                          # crystals that stand out of the plane of the frond, on either side
                hand = random.choice([-1, 1]); tip = r * random.uniform(1.2, 2.6)
                for h in np.arange(.6 * r, tip, .55 * r): spots.append([*(path[i] + random.normal(size=2) * .2 * r), hand * h]); sizes.append(np.full(3, r * .78 * (1.05 - .5 * h / tip)))
    spots, sizes = np.array(spots), np.array(sizes); low = spots.min(0) - 4; grid = np.zeros(((spots.max(0) + 4 - low) / CELL).astype(int) + 1, 'f4')
    frame = np.linalg.qr(np.array([[.8, .33, .2], [-.3, .9, .35], [.1, -.4, .9]]) + random.normal(size=(3, 3)) * .15)[0]; fill(grid, low, spots, sizes, frame)
    p, corners, _, _ = marching_cubes(np.clip(FUSE * np.log(np.maximum(grid, 1e-9)), -2, 2), 0., allow_degenerate=False)
    piece = connected_components(coo_matrix((np.ones(len(corners) * 2), (corners[:, [0, 0]].ravel(), corners[:, [1, 2]].ravel())), shape=(len(p),) * 2), directed=False)[1]      # without crumbs that hang in the air
    return p * CELL + low, corners[piece[corners[:, 0]] == np.bincount(piece).argmax(), ::-1], spots

def stand(x, z, turn, lean, twist, hollow, sweep, bow):
    """How a frond stands on the rock at x, z: it leans towards `turn`. It is a little hollow, bent back, and bowed to one side"""
    turn, lean, twist = np.radians([turn, lean, twist]); out, up = np.array([np.sin(turn), 0, np.cos(turn)]), np.array([0, 1., 0]); foot = rock.ray.intersects_location([[x, 90, z]], [[0, -1, 0]])[0]; foot = foot[foot[:, 1].argmax()] - up * 2.5
    stem, top = out * np.sin(lean) + up * np.cos(lean), up * np.sin(lean) - out * np.cos(lean); normal = top * np.cos(twist) + np.cross(stem, top) * np.sin(twist); side = np.cross(stem, normal)
    def put(p): u, v, h = p.T; return foot + (u + bow * v * v)[:, None] * side + v[:, None] * stem + (h + hollow * u * u - sweep * v * v)[:, None] * normal
    return put

faces, tone, dots = [], [], []
for tall, wide, triangles, *how in (                                                                       # length, half the width, how many triangles, where on the rock, and how it stands
        (106, 44, 6000, -8, -8, 212, 5, 14, .0025, .0008, .0005), (84, 35, 4000, 20, -8, 128, 38, -66, .0030, .0014, -.0009), (72, 31, 3200, -26, 0, 300, 40, 62, .0035, .0018, .0010),
        (50, 23, 1900, 14, 20, 60, 34, 200, .005, .0026, -.0010), (44, 21, 1500, -14, 22, 350, 44, 150, .005, .0026, .0012), (46, 22, 1500, 6, -28, 190, 46, 30, .005, .003, .0010), (28, 14, 800, 40, 14, 85, 44, -140, .006, .003, 0)):
    put = stand(*how); p, corners, spots = body(tall, wide, put); full = len(corners); p, corners = fast_simplification.simplify(p.astype('f4'), corners.astype('i4'), target_count=triangles); dots.append(put(spots)); taken = cKDTree(np.concatenate(dots))
    print(tall, wide, len(spots), 'crystals,', full, 'to', len(corners)); t = p[corners]; faces.append(put(t.reshape(-1, 3).astype(float)).reshape(-1, 3, 3)); tone.append(.5 + .22 * noise(t.mean(1) + 300 * len(faces), 14, 2, seed=5) + .10 * (random.random(len(t)) - .5))
print(len(crossings(np.concatenate(faces), np.repeat(np.arange(len(faces)), [len(f) for f in faces]))), 'fronds go through another one')
faces = np.concatenate(faces); rest = len(rock.triangles); mesh = np.concatenate([rock.triangles, faces]); tint = np.concatenate([np.full(rest, .5), *tone]); part = np.arange(len(mesh)) >= rest
if (faces.min(1)[:, 1] < rock.vertices[:, 1].min()).any(): print('below the rock!')
shade, seen = light(trimesh.Trimesh(mesh.reshape(-1, 3), np.arange(len(mesh) * 3).reshape(-1, 3), process=False), 4, 32); keep = seen > 0; save_model('dendritico.stl', mesh[keep], shade[keep], tint[keep], part[keep].astype(float))
