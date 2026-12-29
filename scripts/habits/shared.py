"""What the makers of the models share. Each of them makes one model of a habit that is not a single crystal, after the way
mineralogy describes that habit. fibroso and geodico keep the outline of an older model (outlines.json). Where a model has pieces that
could pass through each other, its maker tests that none does. How each model is drawn is in src/assets/js/habit-looks.js.
  pip install numpy scipy numba pillow trimesh embreex fast-simplification mapbox-earcut shapely scikit-image
  python botroidale.py            (and fibroso, lamellare, aciculare, dendritico, geodico, and rock and leaf, two pictures: up to four minutes each)
A number after the name of botroidale, lamellare or dendritico gives another arrangement.
There are two kinds of models:
- botroidale and fibroso are like the stone of ../stone/make.py: the triangles give the outline, a picture the fine surface as seen
  from a point inside, on the six sides of a cube. The broken front of botroidale has a picture of its own.
- lamellare, aciculare, dendritico and geodico have flat faces, and each face says how it looks: an STL file has two spare bytes for every
  triangle, where some programs keep a color, five bits each of red, green and blue.
In both, red is the shadow (1 = in full light), green lighter and darker spots (half is the plain color), and blue the place among
the colors of the specimen or the part of the model: each maker explains its own.
Most of them have a rough stone (rock.jpg), lamellare and dendritico the skin of a crystal leaf (leaf.jpg): two pictures that repeat."""
import json, struct, sys
from pathlib import Path
import fast_simplification
import numpy as np
import trimesh
from PIL import Image

here, src = Path(__file__).parent, Path(__file__).parents[2] / 'src'
sys.path.insert(0, str(here.parent / 'stone'))
from make import across, bend, hollows, noise, open_sky, side, smaller, sphere, step, unit      # noqa: the makers take these from here
old = json.loads((here / 'outlines.json').read_text())
MODELS, PICTURES = src / 'habits', src / 'assets/textures'

def hill(wide, high, deep, triangles, down):
    """The piece of rock that a model stands on: a low hill, flat below. Its top is about `high` - `down` high"""
    ball = trimesh.creation.icosphere(6); d = ball.vertices; flat = .0026 * (d[:, 0] ** 2 + d[:, 2] ** 2) + 1e-9
    r = np.minimum.reduce([1 / np.sqrt(((d / [wide, high, deep]) ** 2).sum(1)), (np.sqrt(d[:, 1] ** 2 + 2.88 * flat * high) - d[:, 1]) / (2 * flat), np.where(d[:, 1] < -.02, .68 * high / np.maximum(-d[:, 1], .02), 1e9)]); p = d * r[:, None]
    p *= (1 + .085 * noise(p, 34, 2, seed=3) + .05 * hollows(bend(p, 14, 4, 2, seed=5), 19, seed=4) + .028 * hollows(bend(p, 6, 1.6, 1, seed=6), 8, seed=7))[:, None]; p[:, 1] -= down
    points, corners = fast_simplification.simplify(p.astype('f4'), ball.faces.astype('i4'), target_count=triangles); return trimesh.Trimesh(points, corners)

def light(mesh, points=6, rays=40, gap=.05):
    """How much of the sky each face sees, where it is not covered, and how much of the face can be seen: at random points and at its corners"""
    rng = np.random.default_rng(1); t, n = mesh.triangles, mesh.face_normals; count = len(t); sky = np.zeros((count, points + 3))
    i = np.arange(rays) + .5; r, a = np.sqrt(i / rays), i * np.pi * (3 - 5 ** .5)
    for k in range(points + 3):
        u, v = rng.random((2, count)) if k < points else np.tile([[(.01, .98, .01)[k - points]], [(.01, .01, .98)[k - points]]], count); over = u + v > 1; u[over], v[over] = 1 - u[over], 1 - v[over]
        p = t[:, 0] + u[:, None] * (t[:, 1] - t[:, 0]) + v[:, None] * (t[:, 2] - t[:, 0]) + n * gap
        x, y = across(n); w = rng.random(count)[:, None] * 2 * np.pi; x, y = np.cos(w) * x + np.sin(w) * y, np.cos(w) * y - np.sin(w) * x
        d = (r * np.cos(a))[:, None] * x[:, None] + (r * np.sin(a))[:, None] * y[:, None] + np.sqrt(1 - r * r)[:, None] * n[:, None]
        hit = [mesh.ray.intersects_any(o, e) for o, e in zip(np.array_split(np.repeat(p, rays, 0), 20), np.array_split(d.reshape(-1, 3), 20))]
        sky[:, k] = 1 - np.concatenate(hit).reshape(count, rays).mean(1)
    seen = sky > .02; weight = seen * np.append(np.ones(points), np.full(3, 1e-3))                         # the corners count for the light only if nothing else is seen
    return (sky * weight).sum(1) / np.maximum(weight.sum(1), 1e-9), seen.mean(1)

def crossings(triangles, own):
    """Pairs of pieces that pass through each other: an edge of the one goes through a face of the other. `own` = the piece of each face"""
    a = triangles.reshape(-1, 3); way = np.roll(triangles, -1, 1).reshape(-1, 3) - a; long = np.linalg.norm(way, axis=1); way = way / np.maximum(long, 1e-9)[:, None]; whose = np.repeat(own, 3)
    hit, ray, face = trimesh.Trimesh(a, np.arange(len(a)).reshape(-1, 3), process=False).ray.intersects_location(a, way, multiple_hits=True); at = ((hit - a[ray]) * way[ray]).sum(1)
    through = (at > .02) & (at < long[ray] - .02) & (own[face] != whose[ray]); return np.unique(np.sort(np.stack([own[face[through]], whose[ray[through]]], 1), 1), axis=0)

def save_model(name, triangles, shade, tint, place, way=None):
    """`way` is a direction that each face has to know, in place of the one it looks in, which the site works out itself"""
    def code(v): v = np.clip(v, 0, 1); return np.round(31 * np.where(v <= .0031308, v * 12.92, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - .055)).astype('u2')      # three.js reads them as sRGB
    n = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0]); n /= np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]
    a = np.zeros(len(triangles), np.dtype([('n', '<f4', 3), ('v', '<f4', (3, 3)), ('c', '<u2')])); a['n'], a['v'], a['c'] = n if way is None else way, triangles, code(shade) | code(tint) << 5 | code(place) << 10
    (MODELS / name).write_bytes(b'COLOR=\xff\xff\xff\xff'.ljust(80, b' ') + struct.pack('<I', len(a)) + a.tobytes()); told(MODELS / name, len(a))

def save_picture(name, picture, first, more):
    """As JPG. `first` and `more` say how coarse: the same for all three channels, because blue is no color here"""
    table = [int(v) for v in np.clip(np.round(first + np.add.outer(np.arange(8), np.arange(8)) * more), 1, 255).ravel()]
    Image.fromarray(np.round(np.clip(picture, 0, 1) * 255).astype('u1')).save(PICTURES / name, qtables=[table, table], subsampling=0, optimize=True, progressive=True); told(PICTURES / name)

def told(file, triangles=None): print(file.name, f'{triangles} triangles,' if triangles else '', file.stat().st_size // 1024, 'KB')

def side_normals(p, d):
    """Which way the surface looks at every pixel of one side of the cube, away from the point inside"""
    n = np.zeros_like(p); n[1:-1, 1:-1] = unit(np.cross(p[1:-1, 2:] - p[1:-1, :-2], p[2:, 1:-1] - p[:-2, 1:-1]) + 1e-12); return n * np.sign((n * d).sum(-1, keepdims=True) + 1e-9)

def cube_picture(sides):
    """The six sides: two rows with the directions, one row with the tones, in half the size"""
    ways, tones = sides; return np.concatenate([np.concatenate(ways[:3], 1), np.concatenate(ways[3:], 1), np.concatenate(tones, 1)])
