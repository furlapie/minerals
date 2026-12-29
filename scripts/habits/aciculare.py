"""Acicular, "like needles": stiff, straight crystals as thin as hair, each ending in a point, that all grow outwards from one spot
(natrolite, mesolite, millerite). They cannot cross: each starts at the same distance from that spot, the origin, points straight away
from it, and is there already narrower than the gap to the next. They stand on a piece of rock, and those that would touch it are
left out. Green is a random number for each needle. Blue is the part: 0 rock, 1 needles."""
import fast_simplification, numpy as np, trimesh
from scipy.spatial import cKDTree
from shared import across, bend, crossings, hollows, light, noise, save_model, unit

FAR, START, APART, OPEN = 124., 24., .0415, np.radians(86)              # the longest needle, where they start, the smallest angle between two, and how far the spray opens
random = np.random.default_rng(6)

ball = trimesh.creation.icosphere(6); d = ball.vertices; flat = .0026 * (d[:, 0] ** 2 + d[:, 2] ** 2) + 1e-9
r = np.minimum.reduce([1 / np.sqrt(((d / [66, 24, 47]) ** 2).sum(1)), (np.sqrt(d[:, 1] ** 2 + 4 * flat * 17) - d[:, 1]) / (2 * flat), np.where(d[:, 1] < -.02, 15.5 / np.maximum(-d[:, 1], .02), 1e9)]); p = d * r[:, None]      # a low hill above, flat below
p *= (1 + .085 * noise(p, 34, 2, seed=3) + .05 * hollows(bend(p, 14, 4, 2, seed=5), 19, seed=4) + .028 * hollows(bend(p, 6, 1.6, 1, seed=6), 8, seed=7))[:, None]; p[:, 1] -= 19
points, corners = fast_simplification.simplify(p.astype('f4'), ball.faces.astype('i4'), target_count=1500); rock = trimesh.Trimesh(points, corners)

# ---------------------------------------------------------------- where they point: at random, but never closer together than APART
up = random.uniform(np.cos(OPEN), 1, 60000); a = random.random(60000) * 2 * np.pi; tries = np.stack([np.sqrt(1 - up * up) * np.cos(a), up, np.sqrt(1 - up * up) * np.sin(a)], 1)
near, free = cKDTree(tries).query_ball_point(tries, APART), np.ones(len(tries), bool); way = []
for i in range(len(tries)):
    if free[i]: way.append(i); free[near[i]] = False
way = tries[way]; way = way[noise(way * 60, 21, 2, seed=8) > -.55 - .5 * way[:, 1]]; gap = cKDTree(way).query(way, k=2)[0][:, 1]; half = .42 * np.minimum(START * gap, 1.5)      # from the middle of a needle to its corners

tilt = np.arccos(way[:, 1]) / OPEN; long = random.random(len(way)) < .30; swell = noise(way * 60, 40, 3, seed=11)
length = FAR * np.clip(.93 - .22 * tilt ** 2 + .17 * swell, .45, 1) * np.where(long, random.uniform(.88, 1, len(way)), random.uniform(.38, .95, len(way)))
x, y = across(way); clear = ~rock.contains(way * START)
for k in range(9):                                                                                       # its middle and eight lines around it, a little further out than its corners
    side = 0 * x if k == 8 else (np.cos(k * np.pi / 4) * x + np.sin(k * np.pi / 4) * y) * (half + .4)[:, None]
    hit, ray, _ = rock.ray.intersects_location(way * START + side, way); clear[ray[((hit - side[ray]) * way[ray]).sum(1) < length[ray] + 1]] = False
print(len(way), 'needles,', (~clear).sum(), 'left out at the rock'); way, half, length, long, x, y = [v[clear] for v in (way, half, length, long, x, y)]

def needles():
    """Three-sided. The long ones are prisms with a point, nine triangles each. The others become thinner all the way, six each, and stay just wide enough to be seen"""
    turn = random.random(len(way)) * 2 * np.pi; tip = way * length[:, None]; who = np.arange(len(way)); faces, own = [], []
    ring = lambda far, wide: [way * far[:, None] + (np.cos(turn + i * 2 * np.pi / 3)[:, None] * x + np.sin(turn + i * 2 * np.pi / 3)[:, None] * y) * (half * wide)[:, None] for i in range(3)]
    low, neck, end = ring(np.full(len(way), START), np.ones(len(way))), ring(length - 12 * half, np.full(len(way), .85)), ring(length, np.full(len(way), .24))
    for i in range(3):
        j = (i + 1) % 3; t = long; faces += [np.stack(q, 1) for q in ((low[i][t], low[j][t], neck[j][t]), (low[i][t], neck[j][t], neck[i][t]), (neck[i][t], neck[j][t], tip[t]), (low[i][~t], low[j][~t], end[j][~t]), (low[i][~t], end[j][~t], end[i][~t]))]; own += [who[t]] * 3 + [who[~t]] * 2
    return np.concatenate(faces), np.concatenate(own)

faces, own = needles(); heart = trimesh.creation.icosphere(3, START * .985); heart = heart.triangles[heart.triangles[:, :, 1].min(1) > -4]
parts = [rock.triangles, faces, heart]; met = crossings(np.concatenate(parts[:2]), np.append(np.full(len(parts[0]), -1), own)); print(len(met), 'needles go through another one or the rock')
faces = np.concatenate(parts); tint = np.concatenate([np.full(len(parts[0]), .5), random.random(len(way))[own], np.full(len(heart), .4)]); part = np.repeat([0., 1, 1], [len(q) for q in parts])
shade, seen = light(trimesh.Trimesh(faces.reshape(-1, 3), np.arange(len(faces) * 3).reshape(-1, 3), process=False), 4, 32, .12); keep = seen > 0; save_model('aciculare.stl', faces[keep], shade[keep], tint[keep], part[keep])
