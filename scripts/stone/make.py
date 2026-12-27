"""The stone of the habit "massiccio": src/habits/massiccio.stl and src/assets/textures/massiccio.jpg.
Its shape is the one of the model that the site had before. shape.json holds the 14 big faces of that model as planes (direction
and distance from the centre) and how far its real surface was from them in 2500 directions. Everything smaller is calculated
here, in the way a stone breaks: large and small flakes, chipped ridges, steps, cracks and grain.
  pip install numpy scipy numba pillow trimesh embreex fast-simplification
  python make.py            (two or three minutes)
- massiccio.stl has only as many triangles as the outline needs.
- massiccio.jpg shows the fine surface as seen from the centre of the stone, on the six sides of a cube (+x -x +y / -y +z -z, turned
  as WebGL wants them). The two large rows hold the direction in which each point faces, as red, green and blue. The small row holds
  the tones: red is the shadow in the hollows, green the lighter and darker spots (half is the plain color), and blue how much of
  the surface comes before this point when the colors of a specimen are spread over the stone from the bottom up."""
import json
from pathlib import Path
import fast_simplification, numpy as np, scipy.sparse as sparse, trimesh
from numba import njit, prange
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

SIDE, TRIANGLES, QUALITY = 512, 8000, 52
FARTHEST = 97.5             # the corner farthest from the centre, as in the old model, so that the stone is drawn in the same size
GROW = 1.6                  # what the flakes take away on average
ROUGH = np.array([.35, 1, .7, .9, .45, .8, 1, .55, .85, .4, 1, .7, .95, .6])      # each big face broke in its own way

here, src = Path(__file__).parent, Path(__file__).parents[2] / 'src'
MODEL, PICTURE = src / 'habits/massiccio.stl', src / 'assets/textures/massiccio.jpg'
shape = json.loads((here / 'shape.json').read_text())
planes, offsets = np.array(shape['planes']), np.array(shape['offsets'])
unit = lambda v: v / np.linalg.norm(v, axis=-1, keepdims=True)
faces, distance = unit(planes[:, :3]), planes[:, 3]

# ---------------------------------------------------------------- noise: smooth random numbers in space, about -1 to 1
random = np.random.default_rng(20240607)
MIX = np.tile(random.permutation(256), 2)
SLOPES = unit(random.normal(size=(256, 3)))
DICE = random.random((256, 8))

@njit(fastmath=True)
def cell(x, y, z, seed): return MIX[(MIX[(MIX[(x + seed) & 255] + y) & 255] + z) & 255]

@njit(fastmath=True)
def wave(x, y, z, seed):
    ix, iy, iz = int(np.floor(x)), int(np.floor(y)), int(np.floor(z)); fx, fy, fz = x - ix, y - iy, z - iz; total = 0.
    u, v, w = [f * f * f * (f * (f * 6 - 15) + 10) for f in (fx, fy, fz)]
    for a in range(2):
        for b in range(2):
            for c in range(2):
                s = SLOPES[cell(ix + a, iy + b, iz + c, seed)]
                total += (s[0] * (fx - a) + s[1] * (fy - b) + s[2] * (fz - c)) * (u if a else 1 - u) * (v if b else 1 - v) * (w if c else 1 - w)
    return total * 1.7

@njit(parallel=True, fastmath=True)
def noise(p, size, octaves=1, gain=.5, seed=0):
    out = np.empty(len(p))
    for i in prange(len(p)):
        total, weight, square, f = 0., 1., 0., 1 / size
        for o in range(octaves):
            k = seed * 37 + o * 17
            total += weight * wave(p[i, 0] * f + k * .37, p[i, 1] * f + k * .71, p[i, 2] * f - k * .53, k & 255)
            square += weight * weight; weight *= gain; f *= 2.03
        out[i] = total / np.sqrt(square)
    return out

def bend(p, size, amount, octaves=1, seed=0): return p + amount * np.stack([noise(p, size, octaves, .5, seed + k) for k in (1, 2, 3)], 1)

@njit(parallel=True, fastmath=True)
def hollows(p, size, seed=0):
    """Many tilted bowls next to each other, with sharp ridges in between"""
    out = np.empty(len(p))
    for i in prange(len(p)):
        x, y, z = p[i] / size; ix, iy, iz = int(np.floor(x)), int(np.floor(y)), int(np.floor(z)); least = 1e9
        for a in range(-1, 2):
            for b in range(-1, 2):
                for c in range(-1, 2):
                    r = DICE[cell(ix + a, iy + b, iz + c, seed)]; dx, dy, dz = x - ix - a - r[0], y - iy - b - r[1], z - iz - c - r[2]
                    least = min(least, (dx * dx + dy * dy + dz * dz) * 2 + 1.5 * ((r[3] - .5) * dx + (r[4] - .5) * dy + (r[5] - .5) * dz) + (r[6] - .5) * .6)
        out[i] = least - .45
    return out

@njit(parallel=True, fastmath=True)
def grains(p, size, seed=0):
    """Every point belongs to a grain. For each: how near its border is, the height on its tilted face, and a random number of the grain"""
    out = np.empty((len(p), 3))
    for i in prange(len(p)):
        x, y, z = p[i] / size; ix, iy, iz = int(np.floor(x)), int(np.floor(y)), int(np.floor(z)); near = after = 1e9; k = 0; sx = sy = sz = 0.
        for a in range(-1, 2):
            for b in range(-1, 2):
                for c in range(-1, 2):
                    h = cell(ix + a, iy + b, iz + c, seed); r = DICE[h]; dx, dy, dz = x - ix - a - r[0], y - iy - b - r[1], z - iz - c - r[2]
                    far = dx * dx + dy * dy + dz * dz
                    if far < near: near, after, k, sx, sy, sz = far, near, h, dx, dy, dz
                    elif far < after: after = far
        r = DICE[k]; out[i] = np.sqrt(after) - np.sqrt(near), ((r[3] - .5) * sx + (r[4] - .5) * sy + (r[5] - .5) * sz) * size, r[6]
    return out

def step(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

# ---------------------------------------------------------------- the stone: how far its surface is from the centre in any direction
def sphere(n): i = np.arange(n) + .5; y = 1 - 2 * i / n; a = np.pi * (1 + 5 ** .5) * i; r = np.sqrt(1 - y * y); return np.stack([r * np.cos(a), y, r * np.sin(a)], 1)
def across(d): a = unit(np.cross(d, np.where(np.abs(d[:, 1:2]) < .9, [[0, 1., 0]], [[1., 0, 0]]))); return a, np.cross(d, a)
def reach(cosine, height): return np.where(cosine > .05, height / np.maximum(cosine, .05), 1e9)
known = sphere(len(offsets)); known *= reach(known @ faces.T, distance).min(1)[:, None]; nearest = cKDTree(known)

@njit(parallel=True, fastmath=True)
def strike(p, d, centre, r, uneven, at, towards, depth, width):
    """Flakes: each takes away what stands out of a shallow bowl"""
    out = r.copy()
    for i in prange(len(p)):
        for j in range(len(at)):
            q = ((p[i, 0] - at[j, 0]) ** 2 + (p[i, 1] - at[j, 1]) ** 2 + (p[i, 2] - at[j, 2]) ** 2) / width[j] ** 2
            if q > 6: continue
            cosine = towards[j, 0] * d[i, 0] + towards[j, 1] * d[i, 1] + towards[j, 2] * d[i, 2]
            if cosine < .4: continue
            level = towards[j, 0] * (at[j, 0] - centre[0]) + towards[j, 1] * (at[j, 1] - centre[1]) + towards[j, 2] * (at[j, 2] - centre[2])
            bowl = depth[j] * (q - 1 + uneven[i]) + (.05 * width[j] * (q - 1) ** 2 if q > 1 else 0.)
            out[i] = min(out[i], max((level + bowl) / cosine, r[i] - 1.5 * depth[j] / cosine))
    return out

class Stone:
    def __init__(self, centre):
        self.centre, self.random, self.layers = np.array(centre, float), np.random.default_rng(3), []
        self.layers += [self.character, self.waves]
        self.flakes(4000, 24, .75, (1.2, 2.8), (13, 22), .09, .25)
        self.chips(9000, 9, .7, 6, .7, .14, 3.4)
        self.chips(30000, 4.2, .6, 3, .3, .18, 1.6)
        self.flakes(12000, 11.5, .8, (.6, 1.7), (6.5, 11), .10, .3, lambda s: np.clip(s['rough'] * 1.15 - .1, 0, 1))
        self.steps(5); self.layers.append(self.small); self.cracks(6); self.layers.append(self.grain)

    def look(self, d, layers=None):
        cosine = d @ faces.T; r = reach(cosine, distance + GROW - faces @ self.centre); first = r.min(1); w = np.exp((first[:, None] - r) / .9); total = w.sum(1)
        s = dict(d=d, r=first - .9 * np.log(total), n=unit(w @ faces), rough=w @ ROUGH / total)                        # planes with worn edges
        far, ix = nearest.query(self.points(s), k=9, workers=-1); w = np.exp(-far ** 2 / 13.5) + 1e-9; s['r'] += (w * offsets[ix]).sum(1) / w.sum(1)
        for layer in self.layers[:layers]: layer(s)
        return s
    def points(self, s): return self.centre + s['r'][:, None] * s['d']
    def at(self, d, layers=None): return self.points(self.look(d, layers))
    def raise_by(self, s, height): s['r'] += height / np.maximum((s['n'] * s['d']).sum(1), .4)
    def spots(self, tries, apart):
        """Random points on the surface so far, at least so far apart"""
        d = unit(self.random.normal(size=(tries, 3))); p = self.at(d, len(self.layers)); free = np.ones(len(p), bool); tree = cKDTree(p)
        for i in range(len(p)):
            if free[i]:
                near = np.array(tree.query_ball_point(p[i], apart)); free[near[near > i]] = False
        return d[free], p[free]
    def around(self, d, p, size):
        """Which way the surface looks at these points, and how far they stand out above the ones around them"""
        a, b = across(d); r = np.linalg.norm(p - self.centre, axis=1)[:, None]
        ring = [self.at(unit(d + (np.cos(t) * a + np.sin(t) * b) * size / r), len(self.layers)) for t in np.arange(8) * np.pi / 4]
        n = unit(sum(np.cross(ring[i] - p, ring[(i + 2) % 8] - p) for i in range(8))); return n, ((p - sum(ring) / 8) * n).sum(1)

    # ---- layers, from the largest to the smallest
    def character(self, s): s['rough'] = np.clip(s['rough'] + .55 * noise(self.points(s), 34, 2, seed=11), .12, 1.15)
    def waves(self, s): p = self.points(s); self.raise_by(s, noise(p, 48, 2, seed=12) + .55 * noise(bend(p, 20, 5, seed=13), 19, 2, seed=14))
    def flakes(self, tries, apart, share, depth, width, tilt, ragged, where=lambda s: 1):
        d, p = self.spots(tries, apart); keep = self.random.random(len(p)) < share; d, p = d[keep], p[keep]
        n = unit(self.around(d, p, 3)[0] + self.random.normal(size=p.shape) * tilt); depth, width = self.random.uniform(*depth, len(p)), self.random.uniform(*width, len(p))
        def layer(s):
            q = self.points(s); uneven = ragged * noise(q, apart * .35, 2, seed=int(apart * 7) % 89)
            s['r'] += (strike(bend(q, apart * .7, apart * .24, 3, seed=int(apart * 10) % 97), s['d'], self.centre, s['r'], uneven, p, n, depth, width) - s['r']) * where(s)
        self.layers.append(layer)
    def chips(self, tries, apart, share, size, least, tilt, most):
        d, p = self.spots(tries, apart); n, out = self.around(d, p, size); keep = (out > least) & (self.random.random(len(p)) < share); p, n, out = p[keep], n[keep], out[keep]
        n = unit(n + self.random.normal(size=n.shape) * tilt); width = apart * self.random.uniform(.9, 1.9, len(p))
        depth = np.minimum(out * self.random.uniform(.5, 1.5, len(p)), most) * np.where(np.linalg.norm(p, axis=1) > 84, .35, 1)           # the sharp corner stays
        def layer(s): q = self.points(s); s['r'] = strike(bend(q, apart * .6, apart * .2, 2, seed=33), s['d'], self.centre, s['r'], .35 * noise(q, apart * .4, 2, seed=31), p, n, depth, width)
        self.layers.append(layer)
    def steps(self, count):
        p = self.spots(3000, 45)[1]; p = p[self.random.permutation(len(p))[:count]]; ways = unit(np.cross(unit(p), self.random.normal(size=p.shape)))
        def layer(s):
            q, height = self.points(s), 0
            for i, (centre, way) in enumerate(zip(p, ways)):
                x = q @ way / 11 + .9 * noise(q, 26, 2, seed=40 + i) + .22 * noise(q, 6, 2, seed=50 + i); x -= np.floor(x)
                here = step(34, 14, np.linalg.norm(q - centre, axis=1) + 7 * noise(q, 16, 2, seed=60 + i)) * np.clip(.5 + 1.1 * noise(q, 11, 2, seed=65 + i), 0, 1.2)
                height += here * (x - step(.85, 1, x) - .42) * 1.1
            self.raise_by(s, height)
        self.layers.append(layer)
    def small(self, s):
        p = self.points(s); some = np.clip(.55 + .8 * noise(p, 15, 2, seed=71), .1, 1.2)
        self.raise_by(s, s['rough'] * (.62 * hollows(bend(p, 4, 1, 2, seed=70), 7.5, 72) + .34 * some * hollows(bend(p, 2.4, .6, 1, seed=73), 3.5, 74) + .1 * noise(p, 2.6, 3, .6, seed=75)))
    def cracks(self, count):
        p = self.spots(3000, 38)[1]; p = p[self.random.permutation(len(p))[:count]]; n = unit(p); ways = unit(np.cross(n, self.random.normal(size=n.shape)) + .35 * n * self.random.normal(size=(len(n), 1)))
        def layer(s):
            q, height = self.points(s), 0
            for i, (centre, way) in enumerate(zip(p, ways)):
                x = (q - centre) @ way + 2.6 * noise(q, 17, 2, seed=80 + i) + .7 * noise(q, 4, 2, seed=90 + i); side = np.abs(x)
                here = step(30, 12, np.linalg.norm(q - centre, axis=1) + 6 * noise(q, 12, 2, seed=100 + i)); width = np.maximum(.24 + .22 * noise(q, 9, 2, seed=110 + i), .08)
                height += here * (.38 * np.sign(x) * np.exp(-side / 9) * (1 - np.exp(-side / .25)) - 1.3 * np.exp(-(side / width) ** 1.6))      # one side stands a little higher
            self.raise_by(s, height)
        self.layers.append(layer)
    def grain(self, s):
        p = self.points(s); border, face, s['grain'] = grains(bend(p, 1.5, .25, 1, seed=120), 1.45, 121).T; s['border'] = border
        self.raise_by(s, (.35 + .65 * np.clip(s['rough'], 0, 1)) * (.42 * face - .05 * np.exp(-border / .1) + .3 * grains(p, .8, 122)[:, 1]) + .045 * noise(p, 1.1, 2, .6, seed=123))

# ---------------------------------------------------------------- the picture
def side(k, n, more=0):
    """The directions of the pixels on one side of the cube"""
    g = (np.arange(-more, n + more) + .5) / n * 2 - 1; s, t = np.meshgrid(g, g); o = np.ones_like(s)
    return unit(np.stack([(o, -t, -s), (-o, -t, s), (s, o, t), (s, -o, -t), (s, -t, o), (-s, -t, -o)][k], -1))
def smaller(x, by): n = x.shape[0] // by; return x.reshape(n, by, n, by, -1).mean((1, 3)).squeeze()
def open_sky(body, p, n, rays=64):
    """How much of the sky a point sees: 1 on a ridge, less in a hollow"""
    i = np.arange(rays) + .5; r, a = np.sqrt(i / rays), i * np.pi * (3 - 5 ** .5); rng = np.random.default_rng(5); out = []
    for q, k in zip(np.array_split(p, 24), np.array_split(n, 24)):
        x, y = across(k); turn = rng.random(len(q))[:, None] * 2 * np.pi; x, y = np.cos(turn) * x + np.sin(turn) * y, np.cos(turn) * y - np.sin(turn) * x
        rayed = (r * np.cos(a))[:, None] * x[:, None] + (r * np.sin(a))[:, None] * y[:, None] + np.sqrt(1 - r * r)[:, None] * k[:, None]
        out.append(1 - body.ray.intersects_any(np.repeat(q + k * .12, rays, 0), rayed.reshape(-1, 3)).reshape(-1, rays).mean(1))
    return np.concatenate(out)

def draw_side(stone, body, k):
    fine, more = SIDE * 2, 48; d = side(k, fine, more); s = stone.look(d.reshape(-1, 3)); cut = lambda x: x.reshape(*d.shape[:2], -1)[more:-more, more:-more].squeeze()
    p = stone.points(s).reshape(d.shape); n = np.zeros_like(p); n[1:-1, 1:-1] = np.cross(p[1:-1, 2:] - p[1:-1, :-2], p[2:, 1:-1] - p[:-2, 1:-1]); n[1:-1, 1:-1] = unit(n[1:-1, 1:-1]); n *= np.sign((n * d).sum(-1, keepdims=True))
    hollow = [((np.stack([gaussian_filter(p[..., i], b) for i in range(3)], -1) - p) * n).sum(-1) for b in (4.4, 14)]
    p, n = cut(p), cut(n); sky = open_sky(body, p[4::8, 4::8].reshape(-1, 3) - stone.centre, n[4::8, 4::8].reshape(-1, 3)).reshape(SIDE // 4, -1)
    sky = np.asarray(Image.fromarray(gaussian_filter(sky, .7).astype('f4')).resize((SIDE // 2, SIDE // 2), Image.BICUBIC)); near, wide = [smaller(cut(h), 4) for h in hollow]
    shade = np.clip(sky ** 1.25 * np.clip(1 - 1.5 * np.maximum(near, 0) - .42 * np.maximum(wide, 0), .15, 1) / .93, 0, 1)
    q = p[2::4, 2::4].reshape(-1, 3); f = lambda *a, **o: noise(q, *a, **o).reshape(shade.shape); grain, border = smaller(cut(s['grain']), 4), smaller(cut(s['border']), 4)
    patches = noise(bend(q, 9, 3.5, 3, seed=203), 30, 5, .55, seed=210).reshape(shade.shape); spots = noise(bend(q, 5, 1.6, 2, seed=220), 11, 4, .62, seed=221).reshape(shade.shape)
    bruised = np.clip(-wide - .1, 0, .55) / .55 * np.clip(.65 + .9 * f(6, 2, seed=240), 0, 1.3)
    vein = np.exp(-(np.abs(noise(bend(q, 28, 8, 3, seed=251), 62, 2, seed=250).reshape(shade.shape)) / .022) ** 1.5) * np.clip(.2 + 1.3 * f(50, 2, seed=255), 0, 1)
    dark = step(.8, .86, grain) * step(.05, .35, f(9, 2, seed=260)) * np.clip(border / .1, 0, 1)
    tint = np.clip(.485 + .17 * patches + .17 * spots + .05 * f(1.7, 3, .7, seed=230) + .11 * (2 * grain - 1) + .28 * bruised + .3 * vein - .3 * dark, 0, 1)
    order = p[2::4, 2::4, 1] / 118 + .4 * patches + .12 * spots + .1 * grain
    g = (np.arange(SIDE // 2) + .5) / SIDE * 4 - 1; u, v = np.meshgrid(g, g); r = np.linalg.norm(p[2::4, 2::4] - stone.centre, axis=-1)
    area = (1 + u * u + v * v) ** -1.5 * r * r / np.maximum((n[2::4, 2::4] * cut(d)[2::4, 2::4]).sum(-1), .2)
    return unit(smaller(n, 2)) * .5 + .5, shade, tint, order, area

def outline(stone):
    """The stone with few triangles. Without the grain, which is too fine for them"""
    ball = trimesh.creation.icosphere(7); r = np.linalg.norm(stone.at(ball.vertices, -1) - stone.centre, axis=1); e, n = ball.edges_unique, len(r)
    links = sparse.coo_matrix((np.ones(2 * len(e)), (e.ravel(), e[:, ::-1].ravel())), shape=(n, n)).tocsr(); links = sparse.diags(1 / np.asarray(links.sum(1)).ravel()) @ links
    for _ in range(2): r = (r + links @ r) / 2
    points, corners = fast_simplification.simplify((ball.vertices * r[:, None]).astype('f4'), ball.faces.astype('i4'), target_count=TRIANGLES); return trimesh.Trimesh(points, corners)

if __name__ == '__main__':
    ball, centre = trimesh.creation.icosphere(7), np.zeros(3)
    for _ in range(3): p = Stone(centre).at(ball.vertices); centre = (p.min(0) + p.max(0)) / 2                        # the pages turn the stone around this point
    stone = Stone(centre); mesh = outline(stone); mesh.vertices -= mesh.bounds.mean(0); mesh.vertices *= FARTHEST / np.linalg.norm(mesh.vertices, axis=1).max()
    if not mesh.is_watertight or (mesh.face_normals * unit(mesh.triangles_center)).sum(1).min() < .02: raise SystemExit('The surface folds over itself: change TRIANGLES a little.')
    ball = trimesh.creation.icosphere(8); body = trimesh.Trimesh(stone.at(ball.vertices) - centre, ball.faces, process=False)
    faces_, shade, tint, order, area = map(np.stack, zip(*(draw_side(stone, body, k) for k in range(6))))
    rank = np.empty(order.size); by = np.argsort(order, axis=None); rank[by] = np.cumsum(area.ravel()[by]) / area.sum(); tones = np.stack([shade, tint, rank.reshape(order.shape)], -1)
    picture = np.concatenate([np.concatenate(faces_[:3], 1), np.concatenate(faces_[3:], 1), np.concatenate(tones, 1)])
    Image.fromarray(np.round(picture * 255).astype('u1')).save(PICTURE, quality=QUALITY, subsampling=0, optimize=True, progressive=True)
    mesh.export(MODEL)
    print(len(mesh.faces), 'triangles,', *(f"{f.name} {f.stat().st_size // 1024} KB" for f in (MODEL, PICTURE)))
