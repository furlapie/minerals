"""Lamellar: thin plates. The sheets that split off one crystal (a "book" of mica) are parallel and have much the same outline. A
lamellar piece, though, is a group of such books or of single leaves (gold) that grew out of one base in different directions, each
leaf with an outline of its own. Here no two leaves are alike, those of a book come apart and bend, and none passes through another:
a leaf that grew later ends where it meets one that was there before. Green is lighter and darker. Blue is the place of the leaf
among the colors of the specimen, from 0 to half on its faces and from half to 1 along its edge."""
import sys, numpy as np, shapely, trimesh
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import Delaunay, cKDTree
from shapely.geometry import Polygon
from shared import across, crossings, light, noise, save_model, unit

random = np.random.default_rng(int(sys.argv[1]) if len(sys.argv) > 1 else 11); leaves = []

def lay(o, q, h=0.):
    """From a leaf to space: u across, v from its foot to its tip, along which it is bent, h above it"""
    k, u, v = o['k'], q[:, 0], q[:, 1]; s, c = np.sin(k * v), np.cos(k * v)
    return o['foot'] + u[:, None] * o['x'] + (s / k - h * s)[:, None] * o['y'] + ((1 - c) / k + h * c)[:, None] * o['n']
def above(o, p):
    """And back: u, v and the height above it"""
    k = o['k']; r, d = 1 / abs(k), np.sign(k); q = p - o['foot']; b, c = q @ o['y'], q @ o['n'] * d
    return q @ o['x'], np.arctan2(b, r - c) * r, (r - np.hypot(b, r - c)) * d
def largest(q): return max((g for g in getattr(q, 'geoms', [q]) if g.geom_type == 'Polygon'), key=lambda g: g.area, default=Polygon())

def beyond(o, e, q, side, reach):
    """The part of the plane of leaf `o` that lies on one side of leaf `e`, and at least `reach` away from it"""
    c = np.array(q.centroid.coords[0]); far = 260.; h = lambda p: side * above(e, lay(o, p))[2] - reach
    g = unit(np.array([h((c + [1, 0])[None]) - h((c - [1, 0])[None]), h((c + [0, 1])[None]) - h((c - [0, 1])[None])]).T)[0]; along, out = np.arange(-120, 121, 5.), np.linspace(-120, 120, 81)
    f = h((c + along[:, None, None] * np.array([-g[1], g[0]]) + out[None, :, None] * g).reshape(-1, 2)).reshape(len(along), -1); last = np.where((f < 0).any(1), 81 - (f < 0)[:, ::-1].argmax(1), 0); i = np.clip(last, 1, 80); low, high = f[np.arange(len(along)), i - 1], f[np.arange(len(along)), i]
    cut = np.where(last == 0, -far, np.where(last == 81, far, out[i - 1] + 3 * np.clip(low / np.where(low == high, 1, low - high), 0, 1))); line = c + along[:, None] * np.array([-g[1], g[0]]) + cut[:, None] * g
    return Polygon(np.concatenate([line, [line[-1] + g * 3 * far, line[0] + g * 3 * far]])).buffer(0)

def outline(size, six, own):
    """A hexagon of its own, with sides at different distances, broken corners and a frayed edge, that stands on v = 0"""
    a = np.arange(220) / 220 * 2 * np.pi; way = np.stack([np.cos(a), np.sin(a)], 1); turn = np.cos(a[:, None] - six); r = np.where(turn > .05, own / np.maximum(turn, .05), 1e9).min(1)
    for _ in range(random.integers(1, 4)):
        w, wide = random.random() * 2 * np.pi, random.uniform(.12, .5); r -= size * random.uniform(.05, .34) * np.exp(-(((a - w + np.pi) % (2 * np.pi) - np.pi) / wide) ** 2)
    level = random.random() * 900; r += size * .020 * noise(np.column_stack([way * size, np.full(220, level)]), 8, 3, .6) + size * .035 * noise(np.column_stack([way * size, np.full(220, level + 50)]), 30, 2)
    q = way * np.maximum(r, size * .25)[:, None] + [0, size]; return largest(Polygon(q).buffer(0).intersection(shapely.box(-400, 0, 400, 400)))

def plant(foot, up, normal, size, count, fan, bend, more, book, least=.4, small=.25):
    """A book. Several leaves lie close together, then there is a gap: the next ones lean by up to `fan` degrees more, and are bent more.
    The ones in the middle are the largest"""
    normal = unit(normal - (normal @ up) * up); side = np.cross(up, normal); six = random.random() * np.pi / 3 + np.arange(6) * np.pi / 3; most = size; made = []; a, k, half = -np.radians(fan) * count * .16, bend, 0.; shape = random.uniform(.80, 1.12, 6)
    for j in range(count):
        if j > 4 and len(made) < j * .5: return 0                                                            # no room here
        size = most * (1 - small * abs(2 * j / max(count - 1, 1) - 1) ** 1.5) * random.uniform(.86, 1.04); far = size * shape; before, half = half, random.choice([.35, .5, .7, 1.], p=[.35, .35, .2, .1]); y, n = np.cos(a) * up + np.sin(a) * normal, np.cos(a) * normal - np.sin(a) * up
        close = random.random() < .62; step = before + half + (random.uniform(.10, .35) + 9 * abs(k) if close else random.uniform(.8, 2.2)); foot = foot + n * step; k = k / (1 - step * k)      # parallel to the one before
        if not close: a += np.radians(fan) * random.uniform(.3, 1); k += more * random.uniform(.3, 1) * (k < .012); y, n = np.cos(a) * up + np.sin(a) * normal, np.cos(a) * normal - np.sin(a) * up
        o = dict(foot=foot, x=side, y=y, n=n, k=k if abs(k) > 2e-4 else 2e-4, half=half, book=book)
        q = outline(size, six + random.normal(size=6) * .04, far * random.uniform(.60, 1.08, 6)); whole = q.area
        for e in leaves:                                                                                    # it ends where it meets an older one
            if e['book'] == book or q.is_empty or np.linalg.norm(lay(o, np.array([[0, size]]))[0] - e['middle']) > size * 1.5 + e['far']: continue
            x0, y0, x1, y1 = q.bounds; g = np.stack(np.meshgrid(np.arange(x0, x1 + 3, 3.), np.arange(y0, y1 + 3, 3.), indexing='ij'), -1).reshape(-1, 2); g = g[shapely.contains_xy(q, *g.T)]
            if not len(g): break
            u, v, h = above(e, lay(o, g)); both = shapely.contains_xy(e['wide'], u, v); reach = e['half'] + half + .35
            if both.any() and h[both].min() < reach + 1.2 and h[both].max() > -reach - 1.2: q = largest(q.intersection(beyond(o, e, q, 1 if (h > 0).mean() > .5 else -1, reach)))
        if q.is_empty or q.area < least * whole or q.area < 90: continue
        ring = lay(o, np.array(q.exterior.coords)); o.update(shape=q, wide=q.buffer(2.5), middle=ring.mean(0)); o['far'] = np.linalg.norm(ring - o['middle'], axis=1).max(); made.append(o)
    leaves.extend(made); return len(made)

plant(np.array([4., -8, 0]), unit(np.array([-.10, .86, -.50])), np.array([.09, .5, .86]), 48, 24, 6, -.0030, .0014, 0, small=.55)      # the largest book stands in the middle
book = 1; tries = 0
while book < 19 and tries < 160:
    tries += 1; a = book * 2.39996 + random.normal() * .5; tilt = np.radians(random.uniform(22, 90)); d = np.array([np.sin(tilt) * np.cos(a), np.cos(tilt), np.sin(tilt) * np.sin(a)])
    x, y = across(d[None]); w = random.random() * np.pi * 2; n = np.cos(w) * x[0] + np.sin(w) * y[0]; size = (33 - book) * random.uniform(.75, 1.1) * (1.12 - .3 * np.sin(tilt)); before = len(leaves); count = int(random.integers(6, 14))
    got = plant(d * random.uniform(2, 18) + random.normal(size=3) * [5, 3, 5], d, n, size, count, random.uniform(3, 8), random.normal() * .005, random.uniform(.001, .004), book)
    if got < max(3, count * .55): del leaves[before:]
    else: book += 1

def sheet(o):
    """The triangles of a leaf: its two faces, and its edge"""
    fine = min(1, (.004 / abs(o['k'])) ** .5)
    for step in (12, 8, 5, 3):                                                                              # closer points along the edge, if a face would come out with a hole
        ring = np.array(shapely.segmentize(o['shape'].simplify(.45), step * fine).exterior.coords[:-1]); area = Polygon(ring); x0, y0, x1, y1 = area.bounds; inner = area.buffer(-3.5)
        g = np.stack(np.meshgrid(np.arange(x0 + 6, x1, 14), np.arange(y0 + 5, y1, 10 * fine), indexing='ij'), -1).reshape(-1, 2); p = np.concatenate([ring, g[shapely.contains_xy(inner, *g.T)]])
        t = Delaunay(p).simplices; t = t[shapely.contains_xy(area, *p[t].mean(1).T)]; e, f = p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]; s = e[:, 0] * f[:, 1] - e[:, 1] * f[:, 0]; t[s < 0] = t[s < 0][:, ::-1]
        if abs(np.abs(s).sum() / 2 / area.area - 1) < .002: break
    if not area.exterior.is_ccw: ring = ring[::-1]
    top, low = lay(o, p, o['half'])[t], lay(o, p, -o['half'])[t][:, ::-1]; a, b = lay(o, ring, -o['half']), lay(o, ring, o['half']); c, d = np.roll(a, -1, 0), np.roll(b, -1, 0); q = np.concatenate([top, low, np.stack([a, c, d], 1), np.stack([a, d, b], 1)])
    edge = np.arange(len(q)) >= 2 * len(t); real = np.linalg.norm(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]), axis=1) > 1e-4; q = q if np.cross(o['x'], o['y']) @ o['n'] > 0 else q[:, ::-1]; return q[real], edge[real]
def spots(o):
    """Points all over a leaf, 2 apart"""
    x0, y0, x1, y1 = o['shape'].bounds; g = np.stack(np.meshgrid(np.arange(x0, x1, 2.), np.arange(y0, y1, 2.)), -1).reshape(-1, 2); return lay(o, np.concatenate([np.array(shapely.segmentize(o['shape'], 2).exterior.coords), g[shapely.contains_xy(o['shape'], *g.T)]]))

sheets = [sheet(o) for o in leaves]; pairs = crossings(np.concatenate([q for q, _ in sheets]), np.repeat(np.arange(len(sheets)), [len(q) for q, _ in sheets])); kept = np.setdiff1d(np.arange(len(sheets)), pairs[:, 1])      # of two that still cross the later one goes
dots = [spots(leaves[i]) for i in kept]; near = cKDTree(np.concatenate(dots)).query_pairs(5, output_type='ndarray'); who = np.repeat(np.arange(len(dots)), [len(d) for d in dots])
group = connected_components(coo_matrix((np.ones(len(near)), who[near].T), (len(dots),) * 2))[1]; kept = kept[group == np.bincount(group).argmax()]                                                                       # and what touches nothing
print(len(kept), 'leaves in', book, 'books,', tries, 'tries;', len(pairs), 'left out because they cross,', (group != np.bincount(group).argmax()).sum(), 'because they touch nothing')

faces = np.concatenate([sheets[i][0] for i in kept]); edge = np.concatenate([sheets[i][1] for i in kept]); own = np.repeat(np.arange(len(kept)), [len(sheets[i][0]) for i in kept])
shade, seen = light(trimesh.Trimesh(faces.reshape(-1, 3), np.arange(len(faces) * 3).reshape(-1, 3), process=False), 6, 32); keep = seen > 0
tint = .5 + .20 * (random.random(len(kept))[own] - .5) + .10 * edge; place = (random.random(len(kept))[own] * .96 + edge) / 2
save_model('lamellare.stl', faces[keep], shade[keep] ** .8, tint[keep], place[keep])
