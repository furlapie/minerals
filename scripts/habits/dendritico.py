"""Dendritic, "like a tree" or a fern (native silver, copper and gold, manganese in chalcedony): a crystal that grows fastest at its
corners shoots out a stem, the stem sends out arms on both sides, and those smaller ones, always at the same angle, here 60 degrees,
so that all arms of one side are parallel, like the ribs of a feather. Each arm is a row of small crystals that ends in a point.
Here several such fronds grow out of one stone, each in a plane of its own. An arm ends before it meets another frond or the stone,
so nothing passes through anything. Green is lighter and darker. Blue is the part: 0 the stone, 1 the fronds."""
import sys, fast_simplification, numpy as np, trimesh
from scipy.spatial import cKDTree
from shared import across, bend, crossings, hollows, light, noise, save_model, unit

random = np.random.default_rng(int(sys.argv[1]) if len(sys.argv) > 1 else 1); SIXTY = np.pi / 3

# ---------------------------------------------------------------- the stone they stand on
ball = trimesh.creation.icosphere(6); d = ball.vertices; r = np.minimum(1 / np.sqrt(((d / [46, 17, 38]) ** 2).sum(1)), np.where(d[:, 1] < -.05, 10 / np.maximum(-d[:, 1], .05), 1e9)); p = d * r[:, None]
p *= (1 + .10 * noise(p, 34, 2, seed=3) - .11 * hollows(bend(p, 10, 3, 2, seed=5), 17, seed=4) + .035 * hollows(bend(p, 5, 1.4, 1, seed=6), 7, seed=7))[:, None]
points, corners = fast_simplification.simplify(p.astype('f4'), ball.faces.astype('i4'), target_count=1500); stone = trimesh.Trimesh(points, corners)

# ---------------------------------------------------------------- one frond, flat. An arm: where it starts, its direction, length and thickness, its level, the arm it grows on and where
def turned(a): return np.array([np.sin(a), np.cos(a)])                                                       # 0 is up, along the stem
def room(at, way, arms, far):
    """How far an arm can grow from here before it meets another"""
    a = np.array([q[0] for q in arms]); b = np.array([q[1] * q[2] for q in arms]); c = a - at; s = way[0] * b[:, 1] - way[1] * b[:, 0]; s = np.where(np.abs(s) < 1e-6, 1e-6, s)
    t, u = (c[:, 0] * b[:, 1] - c[:, 1] * b[:, 0]) / s, (c[:, 0] * way[1] - c[:, 1] * way[0]) / s; hit = t[(t > .5) & (u > 0) & (u < 1.05)]; return min(far, hit.min()) if len(hit) else far

def grow(tall, wide):
    thick = 1.3 + tall * .013; arms = [(np.zeros(2), turned(0), tall, thick, 0, -1, 0.)]
    for hand in (-1, 1):
        at, wait = tall * .04, random.integers(2, 7)
        while at < tall * .95:
            t = at / tall; wait -= 1; ahead = wait == 0; long = (wide * min(1, .42 + t / .30) * (1 - t) ** .72 + 1.5) * random.uniform(.80, 1.06) * (random.uniform(1.25, 1.6) if ahead else 1)
            if ahead: wait = random.integers(4, 8)
            big = 1.75 * (.52 + .48 * (1 - t)); arms.append((np.array([0, at]), turned(hand * SIXTY), long, big * (1.12 if ahead else 1), 1, 0, at)); at += big * random.uniform(2.35, 2.7)
    for level in (2, 3):                                                                                    # smaller ones, wherever there is room
        now, before = [(k, q) for k, q in enumerate(arms) if q[4] == level - 1 and q[2] > 5], list(arms)
        for k, (start, way, long, big, _, _, _) in now:
            for turn in (-1, 1):
                go = turned(np.arctan2(*way) + turn * SIXTY); s = 1.5
                while s < long * .92:
                    free = room(start + way * s, go, before, 60); most = min(.47 * free, (long - s) * .75, 13 if level == 2 else 4) * random.uniform(.8, 1)
                    if most > 2.4: arms.append((start + way * s, go, most, big * .72, level, k, s)); s += big * random.uniform(1.75, 2.1)
                    else: s += 1
    return arms

# ---------------------------------------------------------------- all of them in space
def stand(foot, turn, lean, twist, hollow, sweep, bow):
    """How a frond stands: it leans towards `turn` and, if it is not twisted, looks up like the leaf of a palm. It is a little hollow, bent back, and bowed to one side"""
    turn, lean, twist = np.radians([turn, lean, twist]); out, up = np.array([np.sin(turn), 0, np.cos(turn)]), np.array([0, 1., 0]); foot = out * foot + up
    stem, top = out * np.sin(lean) + up * np.cos(lean), up * np.sin(lean) - out * np.cos(lean); normal = top * np.cos(twist) + np.cross(stem, top) * np.sin(twist); side = np.cross(stem, normal)
    return lambda u, v, h: foot + (u + bow * v * v)[..., None] * side + v[..., None] * stem + (h + hollow * u * u - sweep * v * v)[..., None] * normal

def crystals(start, way, long, big, level):
    """The small crystals an arm is made of, one behind the other and smaller towards its end: each has four corners in the middle and a point at both ends"""
    side = np.array([way[1], -way[0]]); at, out = 0., []
    while at < long - .3:
        t = at / long; size = big * (1 - .55 * t) * random.uniform(.84, 1.14); most = size * random.uniform(3.8, 4.7); most = most if long - at - .76 * most > 2.6 * size else long - at; lean = side * random.uniform(-.10, .10) * size
        a, b, m = start + way * max(at - size * .5, 0), start + way * (at + most) + lean * (at + most < long), start + way * (at + most * random.uniform(.46, .58)); high = .92 * size
        ring = [(*(m + side * size), 0.), (*m, high), (*(m - side * size), 0.), (*m, -high)]; out.append([(ring[i], ring[(i + 1) % 4], (*b, 0.)) for i in range(4)] + [(ring[(i + 1) % 4], ring[i], (*a, 0.)) for i in range(4)]); at += most if at + most >= long else .76 * most
    return out

taken, faces, own, tone = np.zeros((0, 4)), [], [], []
def place(tall, wide, *how):
    """Lets a frond grow until it meets the stone or one of the others"""
    global taken
    put, arms, kept, dots = stand(38 - .32 * tall, *how), grow(tall, wide), {}, []; tree = cKDTree(taken[:, :3]) if len(taken) else None
    for k, (start, way, long, thick, level, parent, s) in enumerate(arms):
        if level and (parent not in kept or s > kept[parent][2] * .97): continue
        t = np.arange(0, long + .8, .8); q = put(*(start + way * t[:, None]).T, 0 * t); hidden = stone.contains(q); near = 0 * hidden
        if tree is not None: far, i = tree.query(q, k=6); near = (far - taken[i, 3]).min(1) < thick + .7
        bad = near | hidden if level else near & ~hidden                                                    # the stems start inside the stone
        if bad.any(): long = t[bad.argmax()] - 1.6
        if long < (1.1 if level else tall * .4): continue
        kept[k] = (start, way, long, thick, level); dots.append(np.column_stack([q, np.full(len(t), thick)])[t <= long + .4])
    print(f'{sum(q[2] for q in kept.values()) / sum(q[2] for q in arms):.0%} of a frond', end=', ')
    if not kept: return
    taken = np.concatenate([taken] + dots); flat = [(f, .42 + .05 * q[4]) for q in kept.values() for f in crystals(*q)]
    q = np.array([face for f, _ in flat for face in f]); p = put(q[..., 0], q[..., 1], q[..., 2]); piece = np.repeat(np.arange(len(flat)), [len(f) for f, _ in flat]); middle = np.stack([np.bincount(piece, p[:, :, k].mean(1)) / np.bincount(piece) for k in range(3)], 1)[piece]
    back = (np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]) * (p.mean(1) - middle)).sum(1) < 0; p[back] = p[back][:, ::-1]
    faces.append(p); own.append(np.full(len(p), len(own))); tone.append((np.array([c for _, c in flat]) + .26 * (random.random(len(flat)) - .5))[piece])

for frond in (                                                                                             # length and half the width, then how it stands
        (100, 33, 286, 20, -52, .0040, .0016, .0006), (92, 29, 138, 36, 62, .0045, .0020, -.0011), (84, 27, 214, 32, -120, .006, .0026, .0008), (56, 20, 44, 10, 24, .008, .0022, .0010),
        (66, 22, 336, 40, 133, .008, .0024, -.0012), (68, 23, 176, 44, 123, .007, .0024, -.0010), (64, 22, 252, 46, -122, .007, .0024, .0012), (58, 20, 92, 44, 107, .008, .0022, -.0012), (44, 16, 8, 38, -128, .008, .0020, .0010)): place(*frond)
faces, own, tone = map(np.concatenate, (faces, own, tone)); print('\n', np.bincount(own), 'triangles; fronds that cross:', crossings(faces, own).tolist(), 'through the stone:', stone.contains(faces.reshape(-1, 3)).mean().round(3))
rest = len(stone.triangles); faces = np.concatenate([stone.triangles, faces]); part = np.arange(len(faces)) >= rest; tint = np.concatenate([np.full(rest, .5), np.clip(tone, 0, 1)])
shade, seen = light(trimesh.Trimesh(faces.reshape(-1, 3), np.arange(len(faces) * 3).reshape(-1, 3), process=False), 4, 32); keep = seen > 0; save_model('dendritico.stl', faces[keep], shade[keep], tint[keep], part[keep].astype(float))
