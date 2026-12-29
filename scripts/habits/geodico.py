"""Half a geode, as it is sawn open: a rough shell, bands of agate on the cut face, and quartz crystals that point to the hollow in
the middle. The outline is the one of the old model. Green is a random number for each crystal. Blue is the part: 0 shell, half the
cut face, 1 crystals. geodico.jpg is the cut face seen from the front, 192 units wide, with the middle of the file in its middle."""
import fast_simplification, numpy as np, trimesh
from scipy.optimize import linprog
from scipy.spatial import HalfspaceIntersection
from shapely import make_valid, union_all
from shapely.geometry import LineString, Point, Polygon
from shared import across, bend, hollows, light, noise, old, save_model, save_picture, unit

WIDE, DEEP, HOLE, SAW, PICTURE = 96., 47., .69, .04, 1024                      # half the picture, the depth of the hollow, its share of the width, how far the crystals end below the cut face
random = np.random.default_rng(12)

# ---------------------------------------------------------------- the outline, by angle, and by how far below the cut face
table = np.array(old['geodico']); ANGLES, STEPS = table.shape
def radius(d):
    a = np.arctan2(d[:, 1], d[:, 0]) / (2 * np.pi) * ANGLES % ANGLES; b = np.arcsin(np.clip(np.abs(d[:, 2]), 0, 1)) / (np.pi / 2) * (STEPS - 1); i, j = np.floor(a).astype(int) % ANGLES, np.minimum(b.astype(int), STEPS - 2)
    u, v = [x * x * (3 - 2 * x) for x in (a - np.floor(a), b - j)]; k = (i + 1) % ANGLES; return (table[i, j] * (1 - u) + table[k, j] * u) * (1 - v) + (table[i, j + 1] * (1 - u) + table[k, j + 1] * u) * v
circle = np.linspace(0, 2 * np.pi, 721)[:-1]; rim = radius(np.stack([np.cos(circle), np.sin(circle), 0 * circle], 1)); rounder = lambda r, much: np.fft.irfft(np.fft.rfft(r) * np.exp(-(np.arange(361) / much) ** 2), 720)
wall_ = rounder(rim, 3.2) * HOLE * (1 + .035 * np.sin(circle * 3 + 1) + .03 * np.sin(circle * 5 + 2.2) + .02 * np.sin(circle * 8)); at = lambda r, a: np.interp(a % (2 * np.pi), np.append(circle, 2 * np.pi), np.append(r, r[0]))
def bowl(a, t): w = at(wall_, a); return np.stack([w * np.sin(t) * np.cos(a), w * np.sin(t) * np.sin(a), -DEEP * np.cos(t)], 1)

# ---------------------------------------------------------------- the shell
ball = trimesh.creation.icosphere(6); d = ball.vertices; r = radius(d); p = d * r[:, None]
relief = 2.4 * noise(bend(p, 12, 4, 2, seed=5), 26, 2, seed=3) - 3.2 * hollows(bend(p, 9, 2.5, 2, seed=6), 15, seed=4) + 1.5 * hollows(bend(p, 5, 1.2, 1, seed=7), 6.5, seed=8)
p = d * (r + (relief - relief.mean()) * (.45 + .55 * np.clip(np.abs(d[:, 2]) * 5, 0, 1)))[:, None]; points, corners = fast_simplification.simplify(p.astype('f4'), ball.faces.astype('i4'), target_count=3400)
shell = trimesh.intersections.slice_mesh_plane(trimesh.Trimesh(points, corners), [0, 0, -1], [0, 0, 0]).triangles

# ---------------------------------------------------------------- the crystals: large ones first, small ones in the gaps
n = 400000; q = unit(random.normal(size=(n, 3))); a = np.arctan2(q[:, 1], q[:, 0]); spot = bowl(a, np.arccos(np.abs(q[:, 2]))); w = at(wall_, a); inward = -unit(spot / np.stack([w, w, np.full(n, DEEP)], 1) ** 2)
foot, chosen, size, first = np.zeros((0, 3)), [], np.zeros(0), 0
for s0, tries, most in ((8.4, 1500, 16), (6.6, 3000, 60), (5.2, 6000, 130), (4.1, 9000, 170), (3.2, 12000, 150)):
    here = 0
    for i in range(first, first + tries):
        s = s0 * random.uniform(.88, 1.12)
        if here >= most: break
        if len(foot) and (np.linalg.norm(foot - spot[i], axis=1) < (size + s) * .74).any(): continue
        chosen.append(i); foot = np.vstack([foot, spot[i]]); size = np.append(size, s); here += 1
    first += tries
axis = unit(inward[chosen] + unit(-foot) * .35 + random.normal(size=foot.shape) * .17); x, y = across(axis); turn = random.random(len(foot))[:, None] * np.pi; x, y = np.cos(turn) * x + np.sin(turn) * y, np.cos(turn) * y - np.sin(turn) * x
tall = size * random.uniform(1.7, 2.9, len(foot)); TILT = np.radians(51.8)                                 # between the axis of quartz and the way its end faces look

def quartz(i):
    """The faces of one crystal: six sides, a point of three larger and three smaller faces, and the cut of the saw, a hair below height 0.
    Two more planes only end it inside the rock, so they are not drawn: below its foot, and under the ring"""
    planes, way = [], np.arctan2(foot[i, 1], foot[i, 0])
    for k in range(6):
        m = np.cos(k * np.pi / 3) * x[i] + np.sin(k * np.pi / 3) * y[i]; planes.append([*m, -(m @ foot[i] + size[i] * random.uniform(.82, 1.08))])
        e = np.cos(TILT) * axis[i] + np.sin(TILT) * m; planes.append([*e, -(e @ (foot[i] + axis[i] * tall[i]) + size[i] * (random.uniform(0, .10) if k % 2 else random.uniform(.06, .42)))])
    planes = np.array(planes + [[0, 0, 1, SAW], [*-axis[i], axis[i] @ foot[i] - size[i] * .9], [np.cos(way), np.sin(way), 0, -.95 * at(wall_, way)]])
    inside = linprog([0, 0, 0, -1], A_ub=np.column_stack([planes[:, :3], np.linalg.norm(planes[:, :3], axis=1)]), b_ub=-planes[:, 3], bounds=[(None, None)] * 3 + [(0, None)])
    if inside.status or inside.x[3] < .25: return
    corners = HalfspaceIntersection(planes, inside.x[:3]).intersections
    for j, plane in enumerate(planes):
        on = corners[np.abs(corners @ plane[:3] + plane[3]) < 1e-6]; on = on[np.unique(np.round(on, 5), axis=0, return_index=True)[1]]
        if len(on) < 3 or j > 12: continue
        u, v = across(plane[None, :3]); from_middle = on - on.mean(0); on = on[np.argsort(np.arctan2(from_middle @ v[0], from_middle @ u[0]))]; fan = np.stack([np.repeat(on[:1], len(on) - 2, 0), on[1:-1], on[2:]], 1)
        yield j == 12, fan if np.cross(fan[0, 1] - fan[0, 0], fan[0, 2] - fan[0, 0]) @ plane[:3] > 0 else fan[:, ::-1]
crystals = [(i, cut, fan) for i in range(len(foot)) for cut, fan in quartz(i)]

# ---------------------------------------------------------------- the wall behind them, and the cut face around them
a = np.linspace(0, 2 * np.pi, 49)[:-1]; rows = [bowl(a, np.full(48, h)) * 1.02 - [0, 0, .5] for h in np.linspace(np.pi / 2, .02, 7)]; wall = []
for low, high in zip(rows, rows[1:]): c, e = np.roll(low, -1, 0), np.roll(high, -1, 0); wall += [np.stack([low, high, c], 1), np.stack([c, high, e], 1)]
wall = np.concatenate(wall); inwards = (np.cross(wall[:, 1] - wall[:, 0], wall[:, 2] - wall[:, 0]) * (np.array([0, 0, -10.]) - wall.mean(1))).sum(1) > 0; wall = wall if inwards.mean() > .5 else wall[:, ::-1]
edge = shell.reshape(-1, 3); edge = np.unique(np.round(edge[np.abs(edge[:, 2]) < 1e-5], 4), axis=0); edge = edge[np.argsort(np.arctan2(edge[:, 1], edge[:, 0]))][:, :2]
sawn = [make_valid(Polygon(np.vstack([fan[0, :2], fan[1:, 1], fan[-1:, 2]])[:, :2])) for _, cut, fan in crystals if cut]
face = union_all([Polygon(edge, [(bowl(a, np.full(48, np.pi / 2)) * .90)[:, :2]])] + sawn).buffer(.1, join_style='mitre').buffer(-.1, join_style='mitre').simplify(.02)       # one flat face: the ring, and the crystals that the saw went through
ring = []
for piece in getattr(face, 'geoms', [face]): points, corners = trimesh.creation.triangulate_polygon(piece, engine='earcut'); ring.append(np.column_stack([points, 0 * points[:, 0]])[corners])
ring = np.concatenate(ring); down = np.cross(ring[:, 1] - ring[:, 0], ring[:, 2] - ring[:, 0])[:, 2] < 0; ring[down] = ring[down][:, ::-1]
covered = face.buffer(-.4, join_style='mitre')

def below(fan):
    """Where the side of a crystal ends under the cut face, it ends deeper down, or its edge would shine through as a thin line"""
    shorter = lambda p, to: p + (to - p) * min(1, 1.2 / max(p[2] - to[2], 1e-9))
    for t in fan:
        top = np.flatnonzero(t[:, 2] > -SAW - 1e-4)
        if len(top) == 0: yield t
        if len(top) == 1:
            p, q, r = np.roll(t, -top[0], 0)
            if covered.contains(Point(p[:2])): a_, b_ = shorter(p, q), shorter(p, r); yield from ([a_, q, r], [a_, r, b_])
            else: yield t
        if len(top) == 2:
            k = ({0, 1, 2} - set(top)).pop(); p, q, r = np.roll(t, -k, 0); line = LineString([q[:2], r[:2]]); under = line.intersection(covered)
            ends = sorted({0., line.length} | {line.project(Point(c)) for piece in getattr(under, 'geoms', [under]) for c in piece.coords})
            for e0, e1 in zip(ends, ends[1:]):
                a_, b_ = q + (r - q) * e0 / line.length, q + (r - q) * e1 / line.length
                if e1 - e0 > 1e-3: yield [p, shorter(a_, p), shorter(b_, p)] if covered.contains(line.interpolate((e0 + e1) / 2)) else [p, a_, b_]
crystals = [(i, cut, np.array(list(below(fan)))) for i, cut, fan in crystals if not cut]

faces = np.concatenate([shell, ring, wall] + [fan for _, _, fan in crystals]); rest = len(shell) + len(ring) + len(wall)
part = np.concatenate([np.zeros(len(shell)), np.full(len(ring), .5), np.ones(len(wall))] + [np.ones(len(fan)) for _, _, fan in crystals])
own = np.concatenate([np.full(rest, -1)] + [np.full(len(fan), i) for i, _, fan in crystals]); facet = np.concatenate([np.arange(rest)] + [np.full(len(fan), rest + k) for k, (_, _, fan) in enumerate(crystals)])
mesh = trimesh.Trimesh(faces.reshape(-1, 3), np.arange(len(faces) * 3).reshape(-1, 3), process=False); shade, seen = light(mesh, 8, 48, .06)
weight = mesh.area_faces * seen; total = np.bincount(facet, weight); shade = np.where(own >= 0, (np.bincount(facet, weight * shade) / np.maximum(total, 1e-9))[facet], shade)      # one light for a whole face of a crystal
keep = (own < 0) & (part < 1) | (seen > 0) & ((own < 0) | (total[facet] > .35)); tint = np.append(random.random(len(foot)), .5)[own]
save_model('geodico.stl', faces[keep], np.where(part == .5, 1, shade)[keep], tint[keep], part[keep])

# ---------------------------------------------------------------- the picture of the cut face: agate in bands that follow the wall, quartz inside, the crust outside
n = PICTURE * 2; v, u = np.indices((n, n)); x, y = (u + .5) / n * 2 * WIDE - WIDE, WIDE - (v + .5) / n * 2 * WIDE; r, a = np.hypot(x, y), np.arctan2(y, x); flat = np.stack([x.ravel(), y.ravel(), np.zeros(x.size)], 1)
cloud = lambda size, seed, octaves=2: noise(flat, size, octaves, seed=seed).reshape(x.shape); inner = at(wall_, a); t = (r - inner) / (at(rounder(rim, 40), a) - inner)              # 0 at the wall of the hollow, 1 at the outline
s = np.where(t < 0, t, t + np.clip(4 * t * (1 - t), 0, 1) * (.075 * cloud(38, 1, 1) + .030 * cloud(14, 2, 1) + .009 * cloud(5, 3, 1)))
START, STOP, BANDS = .13, .90, 34; wide = np.maximum(np.exp(random.normal(size=BANDS) * .75), .5); line = START + (STOP - START) * np.append(0, np.cumsum(wide) / wide.sum()); odd = np.arange(BANDS) % 2 == 1
bright = np.where(odd, random.uniform(.60, .92, BANDS), random.uniform(.16, .44, BANDS)); color = np.clip(1 - np.arange(BANDS) / BANDS + np.where(odd, .75, -.75) * random.uniform(.3, 1, BANDS) * .62, .02, .98)
k = np.clip(np.searchsorted(line, s) - 1, 0, BANDS - 1); after = np.minimum(k + 1, BANDS - 1); soft = np.clip((np.clip((s - line[k]) / (line[k + 1] - line[k]), 0, 1) - .55) / .45, 0, 1) ** 2; mix = lambda q: q[k] * (1 - soft) + q[after] * soft
hair = np.interp(s * 620, np.arange(700), random.normal(size=700)); tone, place = mix(bright) + .050 * hair, mix(color)
column = a % (2 * np.pi) * inner * .42 + 1.6 * cloud(9, 11, 1); c = np.floor(column).astype(int); ridge = np.clip(np.abs(column - c - .5) * 2 - .82, 0, 1) / .18                                               # quartz in columns that stand on the last band
quartz_ = .50 + .30 * np.exp(-np.clip(START - s, 0, 9) / .22) + .18 * (random.random(400)[c % 400] - .5) + .09 * cloud(7, 12) - .16 * ridge
hollow = 1 / (1 + np.exp((s - START + .012 * np.sin(column * np.pi)) / .006)); crust = 1 / (1 + np.exp(-(s - STOP + .02 * cloud(4, 13)) / .007))
tone = tone * (1 - hollow) + quartz_ * hollow; tone = tone * (1 - crust) + (.34 + .16 * cloud(3.2, 14, 3) + .05 * cloud(12, 15, 1)) * crust; place = (place * (1 - hollow) + hollow) * (1 - crust) + .02 * crust
shade = 1 - .30 * crust * np.clip(cloud(5, 16), 0, 1) - .25 * np.exp(-np.abs(s - START) / .012)
save_picture('geodico.jpg', np.stack([q.reshape(PICTURE, 2, PICTURE, 2).mean((1, 3)) for q in (shade, tone, place)], -1), 9, 4)
