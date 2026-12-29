"""Botryoidal, "like a bunch of grapes" (malachite, chalcedony, hematite): needles too fine to see grow out of many points on a rock,
equally far in all directions, so that each point becomes half a ball, until the balls meet and grow on as one crust. Here the front
is broken off. It shows the inside: the needles spread like a fan from each point, the bands are the layers of the growth, all
equally far below the surface, and a dark seam runs where two balls met. botroidale.jpg is the outside as seen from a point inside
(see shared.py), botroidale-cut.jpg the break as seen from the front, 176 units wide. Blue in both: 0 the rock, from .2 to 1 the
place among the colors of the specimen. In the picture of the break red is no shadow, but how each bundle of needles leans. In the
model blue is 1 for the break."""
import sys, fast_simplification, numpy as np, shapely, trimesh
from PIL import Image
from scipy.ndimage import binary_dilation, gaussian_filter, label
from scipy.spatial import cKDTree, Delaunay
from shapely.geometry import Polygon
from shared import across, bend, cube_picture, hollows, noise, open_sky, save_model, save_picture, side, side_normals, smaller, step, unit

SIDE, TRIANGLES, PICTURE, WIDE, LEVEL = 512, 10500, 1024, 176., 42.                                    # LEVEL: how far the break is from the middle
random = np.random.default_rng(int(sys.argv[1]) if len(sys.argv) > 1 else 5); turn, rise_ = np.radians(40), np.radians(12)
AHEAD = np.array([np.cos(rise_) * np.sin(turn), np.sin(rise_), np.cos(rise_) * np.cos(turn)]); RIGHT = unit(np.cross([0, 1., 0], AHEAD)); UP = np.cross(AHEAD, RIGHT)
print('RIGHT', RIGHT.round(4), 'UP', UP.round(4))

# ---------------------------------------------------------------- the rock, and the points where the growth starts
def rock(d, fine=1):
    """How far the rock reaches in each direction. `fine` = 0 leaves out what the triangles need not show"""
    low = np.array([0, -24., 0]); size = np.array([62., 40, 56]); a, b = d / size, low / size; k = (a * a).sum(1); m = (a * b).sum(1); r = (m + np.sqrt(m * m + k * (1 - (b * b).sum()))) / k      # an egg, below the middle
    p = r[:, None] * d; below = step(-.05, -.5, d[:, 1]); r = np.minimum(r, np.where(d[:, 1] < -.1, 52 / np.maximum(-d[:, 1], .1), 1e9)); p = r[:, None] * d
    return r + 3.5 * noise(p, 45, 2, seed=1) + below * (2.2 * noise(bend(p, 12, 4, 2, seed=5), 24, 2, seed=3) - 4 * hollows(bend(p, 9, 2.5, 2, seed=6), 17, seed=4) + fine * 1.6 * hollows(bend(p, 5, 1.2, 1, seed=7), 7, seed=8))
def facing(at, d, e): a, b = across(d); return unit(np.cross(at(unit(d + e * a)) - at(unit(d - e * a)), at(unit(d + e * b)) - at(unit(d - e * b))))
def depth(u, v): p = np.stack([u, v, 0 * u], 1); return LEVEL + 5.5 * noise(p, 75, 1, seed=61) + 1.6 * noise(p, 24, 2, seed=62)      # the break is not quite even
def onto(u, v): return u[:, None] * RIGHT + v[:, None] * UP + depth(u, v)[:, None] * AHEAD

a = np.radians(np.linspace(-6, 186, 2400)); ray = np.stack([np.cos(a), np.sin(a)], 1); r = np.full(len(a), 20.); start = np.array([0, -26.])
for _ in range(60): p = onto(*(start + ray * r[:, None]).T); r = np.clip(r + .5 * (rock(unit(p)) - np.linalg.norm(p, axis=1)), 2, 90)      # where the break meets the top of the rock
line = onto(*(start + ray * r[:, None]).T); far = np.append(0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))); core, size, at = [], [], 4.
for s in np.tile(random.permutation([25., 34, 22, 37, 28, 20, 31]), 3):
    if at > far[-1] - 6: break
    core.append(line[np.searchsorted(far, at)]); size.append(s * random.uniform(.93, 1.07)); at += s * random.uniform(.95, 1.15)
d = unit(random.normal(size=(24000, 3))); p = rock(d)[:, None] * d; wide = np.clip(.5 + .8 * noise(p, 65, 2, seed=9), 0, 1); s = 16 + 20 * np.clip(wide + random.normal(size=len(d)) * .2, 0, 1); high = p[:, 1] > -14 + 16 * noise(p, 50, 2, seed=10)
for i in np.flatnonzero(high):
    if (np.linalg.norm(np.array(core) - p[i], axis=1) > .60 * (np.array(size) + s[i])).all(): core.append(p[i]); size.append(s[i])
core, size = np.array(core), np.array(size); first = len(size)

STEEP = 2.6                                                                                                 # no ball hangs over: from where its side gets steeper than this it goes on as a cone
def crust(d, core, size, k=26):
    """How far the balls reach in each direction, 0 where there is none, and which is the outermost. Where two meet the crease is soft"""
    if len(d) > 200000: return tuple(np.concatenate(x) for x in zip(*(crust(q, core, size, k) for q in np.array_split(d, len(d) // 150000))))
    i = cKDTree(unit(core)).query(d, k=min(k, len(size)), workers=-1)[1]; far = np.linalg.norm(core, axis=1); turned = np.arccos(np.clip((unit(core)[i] * d[:, None]).sum(2), -1, 1)); slope = np.sqrt(1 + STEEP ** 2)
    last = np.arcsin(np.clip(size / far * STEEP / slope, 0, .999)); end = far * np.cos(last) + size / slope; back = far[i] * np.sin(turned)
    out = np.where(turned < last[i], far[i] * np.cos(turned) + np.sqrt(np.maximum(size[i] ** 2 - back ** 2, 0)), end[i] * np.exp(-STEEP * (turned - last[i]))); top = out.max(1); w = np.exp(np.clip((out - top[:, None]) * 1.4, -60, 0))
    return top + np.log(w.sum(1)) / 1.4, i[np.arange(len(d)), out.argmax(1)]

# later points: small balls in the gaps between the large ones
d = unit(random.normal(size=(26000, 3))); r, i = crust(d, core, size); r = np.maximum(r, rock(d)); p = r[:, None] * d; gap = np.array([r[j].mean() for j in cKDTree(p).query_ball_point(p, 9)]) - r; extra, small = [], []
level = (facing(lambda q: crust(q, core, size)[0][:, None] * q, d, .03) * d).sum(1)
for j in np.flatnonzero((gap > .8) & (level > .76) & (p[:, 1] > -20) & (noise(p, 50, 2, seed=12) > -.45)):
    s = random.uniform(5, 12.5)
    if (np.linalg.norm(core - p[j], axis=1) < .55 * s + .45 * size).any() or extra and (np.linalg.norm(np.array(extra) - p[j], axis=1) < .72 * (np.array(small) + s)).any(): continue
    extra.append(p[j] - d[j] * s * .3); small.append(s)
core, size = np.concatenate([core, extra]), np.concatenate([size, small]); own = random.random((len(size), 4)); print(first, 'large and', len(small), 'small balls')

def look(d, fine=1):
    """How far the piece reaches in each direction before it broke, which ball is there, and whether it is rock"""
    r, i = crust(d, core, size); low = rock(d, fine); p = r[:, None] * d; r = r + .5 * noise(p, 15, 1, seed=20) + fine * (.10 * noise(p, 7, 2, seed=21) + .02 * noise(p, 2.4, 2, seed=22)); return np.maximum(r, low), i, low > r - 1      # where the crust is as thin as a skin the rock shows
def ball(level, fine=1): b = trimesh.creation.icosphere(level); return b.vertices * look(b.vertices, fine)[0][:, None], b.faces

# ---------------------------------------------------------------- the break: everything ahead of it is taken away
def cut(points, corners):
    """What stays of the outside"""
    u, v = points @ RIGHT, points @ UP; flat = points - (depth(u, v) - LEVEL)[:, None] * AHEAD                       # even out the break, cut, and bend it back
    left = trimesh.intersections.slice_mesh_plane(trimesh.Trimesh(flat, corners, process=False), -AHEAD, LEVEL * AHEAD); left.merge_vertices(digits_vertex=5); p = left.vertices; return p + (depth(p @ RIGHT, p @ UP) - LEVEL)[:, None] * AHEAD, left.faces
def rim(p, corners):
    """The outline of the break, as points on it: along the edges that belong to one triangle only"""
    edges = trimesh.Trimesh(p, corners, process=False).edges; once = edges[trimesh.grouping.group_rows(np.sort(edges, 1), require_count=1)]; after = dict(once); ring = [once[0, 0]]
    while after[ring[-1]] != ring[0]: ring.append(after[ring[-1]])
    assert len(ring) == len(once), 'the break has more than one outline'; return np.stack([p @ RIGHT, p @ UP], 1)[ring]

def inside(u, v):
    """The break: what lies at these places of it"""
    p = onto(u, v); far = np.stack([size[k] - np.linalg.norm(p - core[k], axis=1) for k in np.flatnonzero(np.abs((core - onto(core @ RIGHT, core @ UP)) @ AHEAD) < size)], 1); which = np.flatnonzero(np.abs((core - onto(core @ RIGHT, core @ UP)) @ AHEAD) < size)
    two = np.argsort(-far, 1)[:, :2]; n = np.arange(len(p)); below = far[n, two[:, 0]]; seam = (below - far[n, two[:, 1]]) / 2; i = which[two[:, 0]]; way = p - core[i]; out = np.linalg.norm(way, axis=1); way /= np.maximum(out, 1e-6)[:, None]
    d = unit(p); low = rock(d); solid = np.linalg.norm(p, axis=1) - low; k = np.flatnonzero((solid > 0) & (below < 3)); solid[k] = np.minimum(solid[k], crust(d[k], core, size)[0] - 1 - low[k]); return p, below, seam, i, way, out, solid

def draw_break():
    n = PICTURE * 2; g = ((np.arange(n) + .5) / n - .5) * WIDE; u, v = [q.ravel() for q in np.meshgrid(g, -g)]; p, below, seam, i, way, out, solid = inside(u, v); q = way + own[i, :3] * 9; f = lambda k, s: noise(q, 1 / k, 1, seed=s)
    swell = below + .55 * noise(p, 16, 2, seed=71) + .16 * noise(p, 5, 2, seed=72); seam = seam + 3 * np.maximum(-below, 0)      # the layers are not quite even; the last one also fills the gaps
    thin = gaussian_filter(np.random.default_rng(7).normal(size=240), 1.1); thin = np.interp(swell, np.linspace(0, 40, 240), thin / thin.std())      # finer lines within the layers
    BANDS = 26; wide = np.exp(np.random.default_rng(5).normal(size=BANDS) * .7); line = 40 * np.append(0, np.cumsum(wide)) / wide.sum(); odd = np.arange(BANDS) % 2 == 1; dice = np.random.default_rng(6)
    bright = np.where(odd, dice.uniform(.60, .86, BANDS), dice.uniform(.22, .46, BANDS)); bright[0] = .40; color = np.clip(.12 + .55 * np.arange(BANDS) / BANDS + np.where(odd, .5, -.25) * dice.uniform(.3, 1, BANDS), .02, .98); color[0] = .1
    k = np.clip(np.searchsorted(line, swell) - 1, 0, BANDS - 1); after = np.minimum(k + 1, BANDS - 1); soft = np.clip((np.clip((swell - line[k]) / (line[k + 1] - line[k]), 0, 1) - .6) / .4, 0, 1) ** 2; mix = lambda t: t[k] * (1 - soft) + t[after] * soft
    grow = np.clip(np.log2(np.maximum(out, 1.5) / 4), 0, 3); hair = sum(np.clip(1 - np.abs(grow - j), 0, 1) * f(14 * 2 ** j, 80 + j) for j in range(4))        # as fine at the rim as near the middle: the needles branch
    bundle = .7 * f(5, 90) + .3 * f(11, 91); tone = mix(bright) + .045 * thin + .16 * hair + .12 * bundle - .30 * np.exp(-seam / .35) - .10 * np.exp(-seam / 1.6) + .10 * np.exp(-out / 1.8)
    base = .5 + .13 * noise(p, 7, 3, seed=73); edge = solid + .5 * noise(p, 4, 2, seed=74); spots = label((edge > 0).reshape(n, n))[0]; few = np.bincount(spots.ravel()) < 2e4; few[0] = False; edge[binary_dilation(few[spots], iterations=9).ravel()] = -9      # no crumbs of the crust below the rock
    is_rock = 1 / (1 + np.exp(np.clip((edge - .1) / .10, -50, 50))); tone = tone * (1 - is_rock) + base * is_rock - .22 * np.exp(-np.abs(edge) / .5)
    lean = np.clip(.5 + .33 * bundle + .20 * (own[i, 3] - .5) + .12 * hair, 0, 1) * (1 - is_rock) + .5 * is_rock; place = (.2 + .8 * mix(color)) * (1 - is_rock)
    return np.stack([smaller(np.clip(q, 0, 1).reshape(n, n), 2) for q in (lean, tone, place)], -1)

# ---------------------------------------------------------------- the outside
def draw(whole, k):
    fine, more = SIDE * 2, 48; d = side(k, fine, more); r, i, bare = look(d.reshape(-1, 3)); p = (r[:, None] * d.reshape(-1, 3)).reshape(d.shape); n = side_normals(p, d); i, bare = i.reshape(d.shape[:2]), bare.reshape(d.shape[:2])
    hollow = ((np.stack([gaussian_filter(p[..., j], 9) for j in range(3)], -1) - p) * n).sum(-1); p, n, d, i, bare, hollow = (x[more:-more, more:-more] for x in (p, n, d, i, bare, hollow))
    sky = open_sky(whole, p[4::8, 4::8].reshape(-1, 3), n[4::8, 4::8].reshape(-1, 3)).reshape(SIDE // 4, -1); sky = np.asarray(Image.fromarray(gaussian_filter(sky, .6).astype('f4')).resize((SIDE // 2,) * 2, Image.BICUBIC))
    ways, hollow, bare = unit(smaller(n, 2)) * .5 + .5, smaller(hollow, 4), smaller(bare.astype(float), 4); p, n, i = (x[2::4, 2::4] for x in (p, n, i)); f = lambda *a, **o: noise(p.reshape(-1, 3), *a, **o).reshape(hollow.shape)
    shade = np.clip(sky ** 1.1 * np.clip(1 - 1.1 * np.maximum(hollow, 0), .2, 1), 0, 1); top = step(.35, 1, (n * unit(core[i])).sum(-1))
    tint = np.clip(.45 + .22 * (own[i, 0] - .5) + .13 * f(30, 3, seed=31) + .07 * f(6, 3, seed=32) + .2 * top - .12 * np.clip(hollow, 0, 1), 0, 1) * (1 - bare) + .5 * bare
    place = np.clip(.10 + .55 * step(.72, 1, top) * step(.35, .75, own[i, 1] + .25 * f(9, 2, seed=33)) + .25 * step(.8, 1, own[i, 2]) + .06 * f(12, 2, seed=34), 0, 1)
    return ways, np.stack([shade, tint, (.2 + .8 * place) * (1 - bare)], -1)

if __name__ == '__main__':
    points, corners = ball(7, 0); points, corners = fast_simplification.simplify(points.astype('f4'), corners.astype('i4'), target_count=TRIANGLES); mesh = trimesh.Trimesh(points, corners)
    back = (mesh.face_normals * unit(mesh.triangles_center)).sum(1) < -.02; print('closed' if mesh.is_watertight else 'NOT CLOSED', back.sum(), 'triangles look inwards, of the surface', (mesh.area_faces[back].sum() / mesh.area).round(5))
    p, t = cut(np.asarray(mesh.vertices, float), mesh.faces); ring = rim(p, t); area = Polygon(ring); x0, y0, x1, y1 = area.bounds; g = np.stack(np.meshgrid(np.arange(x0, x1, 9.), np.arange(y0, y1, 9.)), -1).reshape(-1, 2); q = np.concatenate([ring, g[shapely.contains_xy(area.buffer(-5), *g.T)]])
    s = Delaunay(q).simplices; s = s[shapely.contains_xy(area, *q[s].mean(1).T)]; front = onto(*q.T)[s]; flip = (np.cross(front[:, 1] - front[:, 0], front[:, 2] - front[:, 0]) @ AHEAD) < 0; front[flip] = front[flip][:, ::-1]
    e, f = q[s[:, 1]] - q[s[:, 0]], q[s[:, 2]] - q[s[:, 0]]; print('break from', np.round([x0, x1, y0, y1]), 'area off by', round(np.abs(e[:, 0] * f[:, 1] - e[:, 1] * f[:, 0]).sum() / 2 / area.area - 1, 4))
    faces = np.concatenate([p[t], front]); ahead = np.arange(len(faces)) >= len(t); save_model('botroidale.stl', faces, np.ones(len(faces)), np.full(len(faces), .5), ahead.astype(float))
    save_picture('botroidale-cut.jpg', draw_break(), 7, 2.5)
    if 'draft' in sys.argv: raise SystemExit
    whole = trimesh.Trimesh(*cut(*ball(8)), process=False); ways, tones = zip(*(draw(whole, k) for k in range(6))); save_picture('botroidale.jpg', cube_picture((ways, tones)), 5, 1.6)
