"""Lamellar: thin parallel sheets like the pages of a book, which split off one by one (mica). Most lie flat on each other, with frayed
edges and nicks; at the top a few pages lift. Blue is the place in the pile, so the colors of a specimen follow each other from
sheet to sheet: up to .8 for the flat ones, .9 for the pages that lift. Only what can be seen of a sheet is in the model: its edge,
and the rims that stick out above or below its neighbors."""
import mapbox_earcut as earcut, numpy as np, trimesh
from shared import light, noise, save_model

POINTS, HEIGHT, LIFTED = 60, 80., [(26, -2), (20, 5), (14.5, 11), (10, 17), (6, 23), (2.8, 29)]      # how far each page lifts, from the top down, and where the bend starts
random = np.random.default_rng(4)      # the numbers that are drawn but not used keep the pile as it is
angle = np.arange(POINTS) / POINTS * 2 * np.pi; WAY = np.array([np.cos(-.55), np.sin(-.55)])
def hexagon(grow): turn = np.cos(angle[:, None] - np.arange(6) * np.pi / 3); return np.where(turn > .05, (np.array([80, 71, 77, 82, 69, 76]) + grow) / np.maximum(turn, .05), 1e9).min(1)
def rough(level, seed, size): return noise(np.stack([np.cos(angle) * 70, np.sin(angle) * 70, np.full(POINTS, float(level))], 1), size, 3, .6, seed=seed)

# ---------------------------------------------------------------- the pile: height, thickness and outline of each sheet
sheets, z, pack = [], -HEIGHT / 2, None
while z < HEIGHT / 2:
    if pack is None or random.random() < .3:                                                               # some broke off together
        pack = dict(seed=int(random.integers(200)), grow=random.normal() * 2.4, way=random.random() * 2 * np.pi, cut=random.uniform(3, 17) * (random.random() < .6)); random.random(2)
    thick = random.choice([.9, 1.3, 1.9, 2.8, 3.8], p=[.22, .3, .24, .16, .08])
    r = hexagon(pack['grow'] + random.normal() * .8) + 2.6 * rough(z / 6, pack['seed'], 22) + 1.3 * rough(z, 3, 7); s = np.cos(angle - pack['way'])
    r = np.minimum(r, np.where(s > .1, (76 - pack['cut'] + 4 * rough(z / 9, pack['seed'] + 1, 16)) / np.maximum(s, .1), 1e9))      # where a piece is missing
    if random.random() < .4: w = random.random() * 2 * np.pi; r = r - random.uniform(1.5, 7) * np.exp(-((angle - w + np.pi) % (2 * np.pi) - np.pi) ** 2 / random.uniform(.03, .2))      # a nick
    if sheets: r = np.where(np.abs(r - sheets[-1][2]) < 1.3, sheets[-1][2], r)                              # steps are wide enough to be seen, or not there
    sheets.append((z, thick, r)); z += thick; random.random()
count = len(sheets); lifts = {count - 1 - i: v for i, v in enumerate(LIFTED)}

def bent(p, lift=None):
    x, y, h = p.T.copy(); h += 1.7 * np.sin(x / 52 + .6) * np.cos(y / 60 - .4)
    if lift:
        tall, start = lift; t = np.clip((x * WAY[0] + y * WAY[1] - start) / 60, 0, 1.6); h += tall * t ** 1.75 * (1 + .10 * np.sin((y * WAY[0] - x * WAY[1]) / 23))
        back = (np.sqrt(1 + (tall * 1.75 * t ** .75 / 60) ** 2) - 1) * t * 22; x -= WAY[0] * back; y -= WAY[1] * back
    return np.stack([x, y, h], 1)
def ring(r, z): return bent(np.stack([np.cos(angle) * r, np.sin(angle) * r, np.full(POINTS, z)], 1))
def band(a, b): c, d = np.roll(a, -1, 0), np.roll(b, -1, 0); return np.concatenate([np.stack([a, c, d], 1), np.stack([a, d, b], 1)])

def strips(loop, cuts):
    """A flat sheet, cut into strips across the way in which it bends"""
    out = []
    for low, high in zip([-1e9, *cuts], [*cuts, 1e9]):
        q = loop
        for limit, sign in ((low, 1), (high, -1)):
            s, keep = sign * (q @ WAY - limit), []; s[np.abs(s) < 1e-3] = 0                               # the corners that the edge already has there
            for i in range(len(q)):
                j = (i + 1) % len(q)
                if s[i] >= 0: keep.append(q[i])
                if (s[i] >= 0) != (s[j] >= 0): keep.append(q[i] + (q[j] - q[i]) * s[i] / (s[i] - s[j]))
            q = np.array(keep)
            if len(q) < 3: break
        if len(q) >= 3: q = np.round(q, 4); out.append(q[earcut.triangulate_float64(q, np.array([len(q)], dtype=np.uint32)).reshape(-1, 3)])      # rounded, so that neighbors meet exactly
    t = np.concatenate(out); u, v = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]; area = u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]
    return np.where(area[:, None, None] < 0, t[:, ::-1], t)[np.abs(area) > 1e-5]

def rim(r, cover, z):
    """What sticks out beyond the neighbor, in two rings where it is wide"""
    inner = np.minimum(cover - .6, r); wide = r - inner; first = np.where(wide < 9, wide, 4.5); rings = [ring(r, z), ring(r - first * .999, z), ring(inner, z)]
    return np.concatenate([band(rings[k], rings[k + 1])[np.tile(np.maximum(w, np.roll(w, -1)) > .6, 2)] for k, w in enumerate((first, wide - first))])

parts = []
for i, (z, thick, r) in enumerate(sheets):
    lift = lifts.get(i); loop = np.stack([np.cos(angle), np.sin(angle)], 1) * r[:, None]
    lay = lambda t, h: bent(np.column_stack([t.reshape(-1, 2), np.full(t.size // 2, h)]), lift).reshape(-1, 3, 3)
    if lift:
        thick = min(thick, 1.1); cuts = lift[1] + np.array([0, 9, 17, 25, 33, 41, 49, 57, 65, 74.]); s = loop @ WAY; more = []
        near = s[np.abs(s[:, None] - cuts).argmin(0)]; cuts = np.where(np.abs(near - cuts) < 1.5, near, cuts)      # through a corner rather than just beside it
        for a in range(POINTS):                                                                            # the edge needs corners where the strips meet
            b = (a + 1) % POINTS; more.append(loop[a]); more += [loop[a] + (loop[b] - loop[a]) * u for u in sorted((c - s[a]) / (s[b] - s[a]) for c in cuts if (s[a] - c) * (s[b] - c) < 0)]
        loop = np.round(more, 4); flat = strips(loop, cuts); low, high = [bent(np.column_stack([loop, np.full(len(loop), h)]), lift) for h in (z, z + thick)]
        parts += [(i, lay(flat, z + thick)), (i, lay(flat[:, ::-1], z)), (i, band(low, high))]
    else:
        parts += [(i, band(ring(r, z), ring(r, z + thick))), (i, rim(r, sheets[i + 1][2] if i + 1 not in lifts else r * .12, z + thick))]
        parts.append((i, rim(r, sheets[i - 1][2], z)[:, ::-1]) if i else (i, lay(strips(loop, [])[:, ::-1], z)))
own, faces = np.concatenate([np.full(len(q), i) for i, q in parts]), np.concatenate([q for i, q in parts])

turn = trimesh.transformations.rotation_matrix; way = turn(np.radians(-150), [0, 1, 0]) @ turn(np.radians(18), [1, 0, 0]) @ turn(np.radians(24), [0, 0, 1]) @ turn(np.radians(-90), [1, 0, 0])
faces = trimesh.transform_points(faces.reshape(-1, 3), way).reshape(-1, 3, 3); real = np.linalg.norm(np.cross(faces[:, 1] - faces[:, 0], faces[:, 2] - faces[:, 0]), axis=1) > 1e-4; faces, own = faces[real], own[real]
mesh = trimesh.Trimesh(faces.reshape(-1, 3), np.arange(len(faces) * 3).reshape(-1, 3), process=False); shade, seen = light(mesh, 16, 32); keep = seen > 0
edge = np.abs(mesh.face_normals @ way[:3, 2]) < .5; lifted = np.isin(own, list(lifts))
tint = .5 + .2 * (random.random(count)[own] - .5) + .06 * edge + .08 * lifted; place = np.where(lifted, .9, (own + .5) / (count - len(lifts)) * .8)
print(count, 'sheets; AXIS in habit-looks.js:', way[:3, 2].round(3)); save_model('lamellare.stl', faces[keep], shade[keep] ** .8, tint[keep], place[keep])
