"""Acicular, "like needles": stiff, straight crystals as thin as hair, each ending in a point, that grow outwards from one spot
(natrolite, mesolite, millerite). One large spray and smaller ones beside it, on a piece of rock. No needle passes through another:
- in a spray all point straight away from its spot, and each starts only where it has room between those that were there before, so the
  first ones reach down to the spot and the others fill the gaps further out
- two sprays share the room between them like crystals that grow until they meet: a needle ends where the next spray begins
Green is a random number for each needle. Blue is the part: 0 rock, then .3, .42, .54 … for the sprays. habit-looks.js needs their spots."""
import numpy as np, trimesh
from shared import across, crossings, hill, light, noise, save_model, unit

SPRAYS = [(-17, -8, 106, (-.12, 1, -.06), .0435, .47),                     # where on the rock (x, z), the longest needle, the way it opens, the smallest angle between two needles, half the width of a needle
          (50, 17, 60, (.62, .80, .25), .066, .38), (30, -32, 44, (.42, .74, -.62), .078, .33), (19, 37, 40, (.10, .72, .70), .082, .32), (-52, 28, 36, (-.55, .72, .52), .086, .31), (72, -12, 25, (.9, .6, -.25), .10, .26)]
OPEN = np.radians(84); random = np.random.default_rng(6)

rock = hill(86, 25, 56, 1700, 19)
spots = []
for x, z, far, axis, *_ in SPRAYS: hit = rock.ray.intersects_location([[x, 90, z]], [[0, -1, 0]])[0]; spots.append(hit[hit[:, 1].argmax()] - unit(np.array(axis)) * .012 * far)
spots = np.array(spots); size = np.array([s[2] for s in SPRAYS])

def directions(axis, apart):
    """Around the axis, the ones with the most room first: which way, and the angle to the nearest one that was there before"""
    x, y = across(axis[None]); up = random.uniform(np.cos(OPEN), 1, 9000); a = random.random(9000) * 2 * np.pi; out = np.sqrt(1 - up * up); tries = (out * np.cos(a))[:, None] * x + (out * np.sin(a))[:, None] * y + up[:, None] * axis
    room = np.full(len(tries), 9.); way, gap = [], []; least = .7
    while least > apart:
        for i in np.flatnonzero(room > least):
            if room[i] > least: way.append(tries[i]); gap.append(room[i]); room = np.minimum(room, np.linalg.norm(tries - tries[i], axis=1))
        least = max(least * .86, apart * .999) if least > apart * 1.001 else 0
    return np.array(way), np.array(gap)

def spray(k):
    far, axis, apart, half = SPRAYS[k][2], unit(np.array(SPRAYS[k][3], float)), *SPRAYS[k][4:]; way, gap = directions(axis, apart); spot = spots[k]; n = len(way)
    tilt = np.arccos(np.clip(way @ axis, -1, 1)) / OPEN; half = half * random.uniform(.72, 1, n); start = np.maximum(2.25 * SPRAYS[k][5] / gap, .01 * far)
    length = far * np.clip(.95 - .20 * tilt ** 2 + .16 * noise(way * 60 + 200 * k, 38, 3, seed=11), .5, 1) * np.where(random.random(n) < .34, random.uniform(.88, 1, n), random.uniform(.42, .95, n))
    step = np.linspace(0, 1, 160) * far; path = spot + way[:, None] * step[None, :, None]                 # as far as the room of the next spray
    for j in range(len(SPRAYS)):
        if j != k: over = np.linalg.norm(path - spot, axis=2) - np.linalg.norm(path - spots[j], axis=2) > .42 * (size[k] - size[j]) - 1.2; length = np.minimum(length, np.where(over.any(1), step[over.argmax(1)] - 1, 1e9) * random.uniform(.90, 1, n))
    x, y = across(way); ends, last = np.zeros(n), np.zeros(n)
    for c in range(9):                                                                                    # out of the rock at its foot, and never back into it: its middle and eight lines around it
        aside = 0 * x if c == 8 else (np.cos(c * np.pi / 4) * x + np.sin(c * np.pi / 4) * y) * (half + .25)[:, None]
        hit, ray, _ = rock.ray.intersects_location(spot + aside, way, multiple_hits=True); at = ((hit - spot) * way[ray]).sum(1); np.maximum.at(last, ray, at); c == 8 and np.maximum.at(ends, ray, at)
    start = np.maximum(start, ends - .5); keep = (last < start + 2.5) & (ends < .24 * far) & (length > start + .22 * far); return [q[keep] for q in (way, start, length, half, x, y)] + [random.random(n)[keep] < .30]

def needles(spot, way, start, length, half, x, y, long):
    """Three-sided. The long ones are prisms with a point, nine triangles each. The others become thinner all the way, six each, and stay just wide enough to be seen"""
    n = len(way); turn = random.random(n) * 2 * np.pi; tip = spot + way * length[:, None]; who = np.arange(n); faces, own = [], []
    ring = lambda far, wide: [spot + way * far[:, None] + (np.cos(turn + i * 2 * np.pi / 3)[:, None] * x + np.sin(turn + i * 2 * np.pi / 3)[:, None] * y) * (half * wide)[:, None] for i in range(3)]
    low, neck, end = ring(start, np.ones(n)), ring(length - np.minimum(12 * half, .3 * (length - start)), np.full(n, .85)), ring(length, np.full(n, .24))
    for i in range(3):
        j = (i + 1) % 3; t = long; faces += [np.stack(q, 1) for q in ((low[i][t], low[j][t], neck[j][t]), (low[i][t], neck[j][t], neck[i][t]), (neck[i][t], neck[j][t], tip[t]), (low[i][~t], low[j][~t], end[j][~t]), (low[i][~t], end[j][~t], end[i][~t]))]; own += [who[t]] * 3 + [who[~t]] * 2
    return np.concatenate(faces), np.concatenate(own)

parts, own, count = [rock.triangles], [np.full(len(rock.triangles), -1)], 0
for k in range(len(SPRAYS)): faces, who = needles(spots[k], *spray(k)); parts.append(faces); own.append(who + count); print('spray', k, who.max() + 1, 'needles'); count += who.max() + 1
own = np.concatenate(own); met = crossings(np.concatenate(parts[1:]), own[len(parts[0]):]); print(count, 'needles,', len(met), 'of them go through another one')
faces = np.concatenate(parts); tint = np.append(random.random(count), .5)[own]; part = np.repeat([0.] + [.3 + .12 * k for k in range(len(SPRAYS))], [len(q) for q in parts])
shade, seen = light(trimesh.Trimesh(faces.reshape(-1, 3), np.arange(len(faces) * 3).reshape(-1, 3), process=False), 4, 32, .12); keep = seen > 0; save_model('aciculare.stl', faces[keep], shade[keep], tint[keep], part[keep])
print('for habit-looks.js: ' + ', '.join(f'vec4({x:.1f}, {y:.1f}, {z:.1f}, {s:.1f})' for (x, y, z), s in zip(spots, size)))
