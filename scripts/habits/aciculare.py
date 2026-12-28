"""Acicular, "like needles": stiff crystals as thin as hair, each ending in a point, that grow out of one spot in bunches (natrolite,
mesolite, okenite, crocoite). One large spray as wide as the needles of the old model, three small ones beside it, and the piece of
rock they grow on. Green is a random number for each needle. Blue is the part: 0 rock, half the small sprays, 1 the large one."""
import fast_simplification, numpy as np, trimesh
from shared import across, bend, hollows, light, noise, save_model, unit

FAR, HALF, COUNT = 124., .47, 1500                                    # length and half the width of the longest needles, and how many
random = np.random.default_rng(6)

ball = trimesh.creation.icosphere(6); d = ball.vertices; cap = lambda high, up: np.where(up > .02, high / np.maximum(up, .02), 1e9)
r = np.minimum.reduce([1 / np.sqrt(((d / [63, 21, 43]) ** 2).sum(1)), cap(17, d[:, 1]), cap(15.5, -d[:, 1])]); p = d * r[:, None]                 # flat above and below
p *= (1 + .085 * noise(p, 34, 2, seed=3) + .05 * hollows(bend(p, 14, 4, 2, seed=5), 19, seed=4) + .028 * hollows(bend(p, 6, 1.6, 1, seed=6), 8, seed=7))[:, None]; p[:, 1] -= 17 + .07 * p[:, 0]
whole = trimesh.Trimesh(p, ball.faces, process=False); points, corners = fast_simplification.simplify(p.astype('f4'), ball.faces.astype('i4'), target_count=1500); rock = trimesh.Trimesh(points, corners).triangles

def needles(start, way, length, half):
    """Three-sided. The long ones are prisms with a point, nine triangles each. The short ones become thinner all the way, three each"""
    x, y = across(way); turn = random.random(len(start)) * 2 * np.pi; tip = start + way * length[:, None]; long = length > np.quantile(length, .62); who = np.arange(len(start)); faces, own = [], []
    ring = lambda at, wide: [at + (np.cos(turn + i * 2 * np.pi / 3)[:, None] * x + np.sin(turn + i * 2 * np.pi / 3)[:, None] * y) * (half * wide)[:, None] for i in range(3)]
    low, neck = ring(start, np.where(long, 1, 1.25)), ring(start + way * (length - np.minimum(length * .22, 16 * half))[:, None], np.where(long, .7, 0))
    for i in range(3):
        j = (i + 1) % 3; t = long; faces += [np.stack(q, 1) for q in ((low[i][t], low[j][t], neck[j][t]), (low[i][t], neck[j][t], neck[i][t]), (neck[i][t], neck[j][t], tip[t]), (low[i][~t], low[j][~t], tip[~t]))]; own += [who[t]] * 3 + [who[~t]]
    return np.concatenate(faces), np.concatenate(own)

def spray(count, bunches, centre, far, axis, open_, half, spread):
    k = np.arange(bunches) + .5; up = 1 - (1 - np.cos(open_)) * k / bunches; a = np.pi * (1 + 5 ** .5) * k; out = np.sqrt(1 - up * up); axis = np.array([axis], float); x, y = across(axis)
    main = (out * np.cos(a))[:, None] * x + (out * np.sin(a))[:, None] * y + up[:, None] * axis; main = unit(main + random.normal(size=main.shape) * .10); own = random.integers(bunches, size=count); size = random.uniform(.62, 1, bunches)
    way = unit(main[own] + random.normal(size=(count, 3)) * np.radians(random.uniform(*spread, bunches))[own][:, None]); keep = np.arccos(np.clip(way @ axis[0], -1, 1)) < open_ + .05; way, own = way[keep], own[keep]; n = len(way)
    length = far * size[own] * np.where(random.random(n) < .36, random.uniform(.88, 1, n), random.uniform(.3, .92, n)); scale = far / 124
    start = centre + random.normal(size=(n, 3)) * np.array([2.6, 1, 2.6]) * scale + way * random.uniform(0, 5, n)[:, None] * scale
    faces, who = needles(start, way, length, half * random.uniform(.65, 1.25, n)); return faces, random.random(n)[who]

parts = [spray(COUNT, 70, np.zeros(3), FAR, (0, 1, 0), np.radians(82), HALF, (1.5, 7))]
for x, z, far, axis, count in ((41, 14, 44, (.62, .7, .35), 150), (-41, -10, 39, (-.6, .72, -.3), 130), (-14, 28, 33, (-.2, .62, .75), 110)):
    top = whole.ray.intersects_location([[x, 60, z]], [[0, -1, 0]])[0][:, 1].max(); parts.append(spray(count, 12, np.array([x, top - 1.5, z]), far, unit(np.array(axis)), np.radians(70), HALF * .8, (3, 9)))
faces = np.concatenate([rock] + [q[0] for q in parts]); tint = np.concatenate([np.full(len(rock), .5)] + [q[1] for q in parts]); part = np.concatenate([np.full(len(q), v) for q, v in zip([rock] + [q[0] for q in parts], (0, 1, .5, .5, .5))])
shade, seen = light(trimesh.Trimesh(faces.reshape(-1, 3), np.arange(len(faces) * 3).reshape(-1, 3), process=False), 4, 32, .12); keep = (part > 0) | (seen > 0); save_model('aciculare.stl', faces[keep], shade[keep], tint[keep], part[keep])
