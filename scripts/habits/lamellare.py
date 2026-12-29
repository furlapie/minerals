"""Lamellar, "in thin leaves": crystals made of thin parallel sheets, like the pages of a book (micas, and gold where it grew as leaves).
In a book no two sheets are alike: some end earlier, so that the broad faces have steps, some have a broken corner, and the outer ones
come loose. Several such books stand on a piece of rock, each at an angle of its own. The large ones come first, and each of the others
looks for a place where it fits whole: none is cut off, and none passes through another. In the end all of them are bent a little (`bent`, which
habit-looks.js has to know too). Green is a random number for each sheet. Blue is the part: 0 the rock, 1 the sheets.
In place of its own direction each face of a sheet has the one across the book in the file."""
import sys, numpy as np, trimesh
from scipy.ndimage import map_coordinates
from shapely.geometry import Polygon
from shapely.ops import unary_union
from shared import crossings, hill, light, save_model, unit

random = np.random.default_rng(int(sys.argv[1]) if len(sys.argv) > 1 else 3); FLOOR = -14        # below it, deep in the rock, books end
rock = hill(68, 22, 50, 1500, 19)
grid = np.stack(np.meshgrid(np.arange(-70, 71, 2.), np.arange(-52, 53, 2.), indexing='ij'), -1); tops = np.full(grid.shape[:2], -19.); hits, rays, _ = rock.ray.intersects_location(np.insert(grid.reshape(-1, 2), 1, 90, axis=1), np.tile([0, -1., 0], (grid[..., 0].size, 1))); np.maximum.at(tops.reshape(-1), rays, hits[:, 1])
def height(x, z): return map_coordinates(tops, [[(x + 70) / 2], [(z + 52) / 2]], order=1, mode='nearest')[0]

def bent(p):
    x, y, z = p.T; s = np.sin
    return p + 1.5 * np.stack([s(.061 * y + .043 * z + 1), s(.052 * x - .047 * z + 2), s(.057 * x + .049 * y + .5)], 1) + .45 * np.stack([s(.13 * z - .11 * y), s(.14 * x + .10 * z + 1), s(.12 * y + .13 * x + 2)], 1)

def halves(shape, planes):
    """What is left of a flat convex shape on the inner side of all the lines (a, b, c): a x + b y + c < 0"""
    for a, b, c in planes:
        out = []
        for p, q in zip(shape, np.roll(shape, -1, 0)):
            dp, dq = a * p[0] + b * p[1] + c, a * q[0] + b * q[1] + c
            if dp <= 0: out.append(p)
            if dp * dq < 0: out.append(p + (q - p) * dp / (dp - dq))
        shape = np.array(out)
        if len(shape) < 3: return None
    return shape
SQUARE = np.array([[-1, -1], [1, -1], [1, 1], [-1, 1]]) * 300.

def ragged(shape):
    """The edge of a sheet: straight by and large, but chipped and a little uneven"""
    line = np.array(shape.exterior.coords)[:-1]; out = []
    for p, q in zip(line, np.roll(line, -1, 0)):
        long = np.linalg.norm(q - p); side = np.array([q[1] - p[1], p[0] - q[0]]) / max(long, 1e-9); n = max(1, int(long / random.uniform(5, 9))); t = np.sort(np.append(0, (np.arange(1, n) + random.uniform(-.35, .35, n - 1)) / n))
        off = np.where((t > 0) & (random.random(n) < .75), random.normal(size=n) * .28 - .1, 0) - (random.random(n) < .08) * (t > 0) * random.uniform(.8, 2.4); out.append(p + (q - p) * t[:, None] + side * off[:, None])
    good = Polygon(np.concatenate(out)).buffer(0); return max(getattr(good, 'geoms', [good]), key=lambda g: g.area)

def apart(one, two):
    """Is there room between two books? Each is given as its corners, the ways its sides look, and the ways its edges run"""
    ways = np.concatenate([one[1], two[1], np.cross(one[2][:, None], two[2][None]).reshape(-1, 3)]); ways = ways[(ways ** 2).sum(1) > 1e-6]; a, b = ways @ one[0].T, ways @ two[0].T
    return bool(((a.max(1) < b.min(1)) | (b.max(1) < a.min(1))).any())

books, faces, ways, own, tint = [], [], [], [], []
def book(x, z, turn, lean, spin, size, slim, thick, sheets, loose):
    """One book: where its foot is, which way it leans, how it is turned around itself, how large, how narrow and how thick it is, and how many of its outer sheets are loose"""
    angles = np.radians(np.arange(6) * 60 + 30 + random.normal(size=6) * 3); far = size * .62 * np.where(np.abs(np.sin(angles)) > .8, 1, slim) * random.uniform(.88, 1.12, 6)                       # six sides at 120 degrees, more or less
    outline = lambda r: halves(SQUARE, np.stack([np.cos(angles), np.sin(angles), -r], 1))
    layer = np.exp(random.normal(size=sheets) * .7) + .25; edge = np.append(0, np.cumsum(layer)); edge = edge / edge[-1] * thick - thick / 2; stack = []; drift = random.normal(size=(sheets, 6)).cumsum(0); drift = (drift - drift.mean(0)) / max(drift.std(), 1e-9)
    for k in range(sheets):
        t = (edge[k] + edge[k + 1]) / thick; shape = Polygon(outline(far * (1 + .045 * drift[k] - .13 * t * t * random.uniform(.3, 1.4, 6))))
        if random.random() < .16 + .34 * abs(t):                                                             # a broken one: only a part of it is left
            c = random.uniform(-.2, 1.1) * np.pi; far_ = size * random.uniform(.02, .42); line = np.array([[np.cos(c), np.sin(c), -far_]]); piece = halves(np.array(shape.exterior.coords)[:-1], line); shape = Polygon(piece) if piece is not None and len(piece) > 2 else shape
        stack.append([edge[k], edge[k + 1], shape, 0.])
    for hand in (-1, 1):                                                                                      # the loose ones: thin, at a distance, a little tilted
        at = hand * thick / 2; tilt = 0
        for _ in range(loose[(hand + 1) // 2]): at += hand * random.uniform(.7, 1.5); tilt += hand * random.uniform(.010, .045); thin = random.uniform(.32, .5); stack.append([*sorted((at, at + hand * thin)), Polygon(outline(far * random.uniform(.70, .98, 6))), tilt]); at += hand * (thin + abs(tilt) * size * .35)
    low, high = min(s[0] - abs(s[3]) * size * .5 for s in stack) - .8, max(s[1] + abs(s[3]) * size * .5 for s in stack) + .8; hull = unary_union([s[2] for s in stack]).convex_hull.buffer(1.2, join_style=2); hull = np.array(hull.simplify(1.).exterior.coords)[:-1]

    def stand(x, z, turn, lean, spin):
        turn, lean, spin = np.radians([turn, lean, spin]); out, up = np.array([np.sin(turn), 0, np.cos(turn)]), np.array([0, 1., 0]); foot = np.array([x, height(x, z), z]); stem = out * np.sin(lean) + up * np.cos(lean); b = np.cross(stem, np.cross(up, out))
        axis = np.cos(spin) * b + np.sin(spin) * np.cross(up, out); wide = np.cross(stem, axis); return stem, axis, wide, foot + stem * size * .40
    def root(axis, wide, rise, middle): return -wide[1], -rise[1], FLOOR - middle[1] - max(low * axis[1], high * axis[1])        # the line in a sheet where the floor is reached
    def body(stem, axis, wide, middle):
        rise = np.cross(axis, wide); rise *= np.sign(rise @ stem); keep = halves(hull, [root(axis, wide, rise, middle)]); flat = keep[:, :1] * wide + keep[:, 1:] * rise; run = np.roll(flat, -1, 0) - flat; run /= np.linalg.norm(run, axis=1)[:, None]
        return middle + np.concatenate([flat + low * axis, flat + high * axis]), np.concatenate([[axis], np.cross(run, axis)]), np.concatenate([[axis], run])
    def free(one):                                                                                            # it does not hang over the rim of the rock, and has room between the others
        deep = one[0][one[0][:, 1] < -9]; return bool((((deep[:, [0, 2]] / [68, 50]) ** 2).sum(1) < 1).all()) and all(apart(one, other) for other in books)
    wish, reach = np.array([x, z, turn, lean, spin], float), np.array([16, 13, 45, 14, 60]); near = wish + random.normal(size=(1500, 5)) * np.linspace(0, 1, 1500)[:, None] * reach; near = near[np.argsort((((near - wish) / reach) ** 2).sum(1))]
    a, r = random.uniform(0, 2 * np.pi, 3000), np.sqrt(random.random(3000)); any_ = np.stack([58 * r * np.sin(a), 41 * r * np.cos(a), np.degrees(a) + random.normal(size=3000) * 25, 12 + 40 * r + random.normal(size=3000) * 8, random.uniform(-90, 90, 3000)], 1)
    place = next((t for t in np.concatenate([near, any_]) if (t[0] / 62) ** 2 + (t[1] / 44) ** 2 < 1 and t[3] < 66 and free(body(*stand(*t)))), None)      # the wanted place, or the nearest one that is free, or any other
    if place is None: print('no room for a book of', size); return
    stem, axis, wide, middle = stand(*place); books.append(body(stem, axis, wide, middle)); done = []; print(size, 'moved by', np.round(place - wish).astype(int).tolist())
    for h0, h1, shape, tilt in stack:
        way = unit(axis - stem * tilt); rise = np.cross(way, wide); rise *= np.sign(rise @ stem); shape = Polygon(halves(np.array(shape.exterior.coords)[:-1], [root(axis, wide, rise, middle)])); done.append((ragged(shape).simplify(.05), way, rise, middle + axis * (h0 + h1) / 2, (h1 - h0) / 2))
    top = lambda k, hand: done[k + hand][0] if 0 <= k + hand < sheets and k < sheets else None  # what covers a sheet of the book on this side
    for k, sheet in enumerate(done):
        shape, way, rise, base, half = sheet; put = lambda q, h: base + q[:, :1] * wide + q[:, 1:2] * rise + h * way; mark = random.random(); mine = []
        for hand in (-1, 1):
            cover = top(k, hand); bare = shape.difference(cover.buffer(-.02)) if cover is not None else shape
            for piece in getattr(bare, 'geoms', [bare]):
                if piece.geom_type != 'Polygon' or piece.area < .05: continue
                q, corners = trimesh.creation.triangulate_polygon(piece, engine='earcut'); t = put(q, hand * half)[corners]; wrong = (np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]) @ way) * hand < 0; t[wrong] = t[wrong][:, ::-1]; mine.append(t)
        for line in [shape.exterior, *shape.interiors]:
            q = np.array(line.coords); q = q if line.is_ccw else q[::-1]; a_, b_ = put(q, -half), put(q, half); mine += [np.stack([a_[:-1], a_[1:], b_[1:]], 1), np.stack([a_[:-1], b_[1:], b_[:-1]], 1)]
        mine = np.concatenate(mine); flip = np.cross(wide, rise) @ way < 0; count = len(mine)
        if flip: walls = slice(count - sum(2 * (len(l.coords) - 1) for l in [shape.exterior, *shape.interiors]), count); mine[walls] = mine[walls][:, ::-1]
        faces.append(mine); ways.append(np.tile(way, (count, 1))); own.append(np.full(count, len(books))); tint.append(np.full(count, mark))

#     x    z   turn lean spin size slim thick sheets loose
for one in ((-6, -8, 215, 10, 28, 88, .82, 13, 14, (2, 2)), (24, -4, 120, 30, -52, 66, .85, 10, 12, (1, 2)), (-32, 2, 292, 32, 44, 62, .9, 9, 11, (2, 1)), (8, 20, 40, 24, 118, 46, .95, 7, 10, (2, 1)),
            (36, 16, 75, 44, 24, 42, .9, 6, 8, (1, 1)), (-20, 26, 335, 40, -48, 42, .9, 6, 9, (1, 1)), (4, -30, 185, 40, -20, 52, .9, 8, 9, (1, 1)), (-44, -14, 255, 50, -40, 36, 1, 5, 7, (0, 1)), (44, -18, 110, 52, 50, 34, 1, 5, 6, (1, 0)),
            (20, 36, 30, 50, -150, 30, 1, 4, 6, (0, 1)), (-4, 38, 350, 52, 60, 24, 1, 4, 5, (0, 0)), (-46, 14, 285, 58, 10, 26, 1, 4, 5, (0, 0)), (56, 4, 90, 58, -10, 24, 1, 4, 5, (0, 0)), (10, 30, 20, 45, 40, 21, 1, 3.5, 5, (0, 0)), (-30, -26, 230, 45, 0, 20, 1, 3.5, 5, (0, 0)),
            (30, 24, 60, 50, 80, 18, 1, 3, 4, (0, 0)), (-14, 34, 340, 50, -60, 17, 1, 3, 4, (0, 0)), (48, -8, 100, 50, 20, 16, 1, 3, 4, (0, 0)), (0, 40, 0, 50, 30, 15, 1, 2.5, 4, (0, 0))): book(*one)
faces, ways, own, tint = map(np.concatenate, (faces, ways, own, tint)); print(len(books), 'books,', len(np.unique(tint)), 'sheets')
p, corners, index = trimesh.remesh.subdivide_to_size(faces.reshape(-1, 3), np.arange(len(faces) * 3).reshape(-1, 3), 17, return_index=True); faces, ways, own, tint = bent(p)[corners], ways[index], own[index], tint[index]
met = crossings(faces, own); print(len(faces), 'triangles; books that go through another one:', met.tolist())
rest = len(rock.triangles); mesh = np.concatenate([rock.triangles, faces]); part = np.arange(len(mesh)) >= rest; shade, seen = light(trimesh.Trimesh(mesh.reshape(-1, 3), np.arange(len(mesh) * 3).reshape(-1, 3), process=False), 5, 40); keep = seen > 0
save_model('lamellare.stl', mesh[keep], shade[keep], np.concatenate([np.full(rest, .5), tint])[keep], part[keep].astype(float), np.concatenate([rock.face_normals, ways])[keep])
