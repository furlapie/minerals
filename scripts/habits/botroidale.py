"""Botryoidal, "like a bunch of grapes": bubbles that grew from many points at once until they met, with small ones in the gaps
(malachite, chalcedony, hematite). The bubbles sit on the outline of the old model. Blue in the picture is how much of the surface
comes before this point when the colors of a specimen are spread over it from the bottom up, one color for each bubble."""
import fast_simplification, numpy as np, trimesh
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree
from PIL import Image
from shared import MODELS, across, cube_picture, noise, old, open_sky, save_picture, side, side_normals, smaller, sphere, step, told, unit

SIDE, TRIANGLES = 512, 11000
outline = np.array(old['botroidale']); known = cKDTree(sphere(len(outline))); random = np.random.default_rng(11)

# ---------------------------------------------------------------- the old outline without its bubbles
def blurred(d, width, k):
    if len(d) > 60000: return np.concatenate([blurred(q, width, k) for q in np.array_split(d, len(d) // 50000)])
    far, i = known.query(d, k=k, workers=-1); w = np.exp(-far ** 2 / (2 * width * width)); return (w * outline[i]).sum(1) / w.sum(1)
def body(d): fine = blurred(d, .075, 60); return fine + .2 * np.minimum(fine - blurred(d, .24, 400), 0)      # its dents a little deeper, the bubbles will fill them
def facing(at, d, e): a, b = across(d); return unit(np.cross(at(unit(d + e * a)) - at(unit(d - e * a)), at(unit(d + e * b)) - at(unit(d - e * b))))

# ---------------------------------------------------------------- the bubbles: where they are, and how large
def apart(p, gap):
    free = np.ones(len(p), bool); tree = cKDTree(p)
    for i in range(len(p)):
        if free[i]: near = np.array(tree.query_ball_point(p[i], gap[i])); free[near[near > i]] = False
    return free

def large(tries=30000):
    d = unit(random.normal(size=(tries, 3))); p = body(d)[:, None] * d; size = np.clip(.5 + .75 * noise(p, 70, 2, seed=5), 0, 1)
    r = 9.5 + 9 * np.clip(size + random.normal(size=tries) * .22, 0, 1.25); free = apart(p, 10 + 10 * size); d, r = d[free], r[free]
    random.random(tries)                                                                                   # not used, but the small bubbles would land elsewhere without it
    n = facing(lambda q: body(q)[:, None] * q, d, .05); lean = np.arccos(np.clip((n * d).sum(1), -1, 1)); cap = np.clip(1.43 - lean, .45, 1.05)      # flatter where the ground is steep
    r *= np.sin(1.05) / np.sin(cap) * np.where(cap < 1, .85, 1); return d * body(d)[:, None] - n * (np.cos(cap) * r)[:, None], r

def rise(d, centre, r, k=28):
    """How far the bubbles reach in each direction, and which one is the outermost there. Where two meet the crease is soft"""
    if len(d) > 200000: return tuple(np.concatenate(x) for x in zip(*(rise(q, centre, r, k) for q in np.array_split(d, len(d) // 150000))))
    i = cKDTree(unit(centre)).query(d, k=min(k, len(r)), workers=-1)[1]; c = centre[i]; along = (c * d[:, None]).sum(2); inside = r[i] ** 2 - (c ** 2).sum(2) + along * along
    out = np.where(inside > 0, along + np.sqrt(np.maximum(inside, 0)), -1e9); top = out.max(1); w = np.where(inside > 0, np.exp(np.clip((out - top[:, None]) * 1.5, -60, 0)), 0)
    return np.where(top > 0, top + np.log(np.maximum(w.sum(1), 1e-9)) / 1.5, 0), i[np.arange(len(d)), out.argmax(1)]

def small(first, tries=26000):
    """Later ones, in the gaps between the first"""
    d = unit(random.normal(size=(tries, 3))); r = rise(d, *first)[0]; p = r[:, None] * d; low = np.array([r[i].mean() for i in cKDTree(p).query_ball_point(p, 9)]) - r
    p = p[(low > .9) & (random.random(tries) < np.clip(.5 + .9 * noise(p, 60, 2, seed=8), 0, 1))]; r = random.uniform(3.2, 7.2, len(p)); free = apart(p, r * 1.25); p, r = p[free], r[free]
    level = (facing(lambda q: rise(q, *first)[0][:, None] * q, unit(p), .02) * unit(p)).sum(1) > .72; p, r = p[level], r[level]; return p - unit(p) * (r * .35)[:, None], r

first = large(); second = small(first); centre, radius = np.concatenate([first[0], second[0]]), np.concatenate([first[1], second[1]]); own = random.random((len(radius), 4))
print(len(first[1]), 'large and', len(second[1]), 'small bubbles')

def look(d):
    r, i = rise(d, centre, radius, 40); r = np.maximum(r, body(d) - 9); p = r[:, None] * d; return r + .07 * noise(p, 8, 2, seed=21) + .02 * noise(p, 2.4, 2, seed=22), i
def ball(level): b = trimesh.creation.icosphere(level); return b.vertices * look(b.vertices)[0][:, None], b.faces

# ---------------------------------------------------------------- the picture
def draw(whole, k):
    fine, more = SIDE * 2, 48; d = side(k, fine, more); r, i = look(d.reshape(-1, 3)); p = (r[:, None] * d.reshape(-1, 3)).reshape(d.shape); n = side_normals(p, d)
    hollow = ((np.stack([gaussian_filter(p[..., j], 9) for j in range(3)], -1) - p) * n).sum(-1); p, n, d, i, hollow = (x[more:-more, more:-more] for x in (p, n, d, i.reshape(d.shape[:2]), hollow))
    sky = open_sky(whole, p[4::8, 4::8].reshape(-1, 3), n[4::8, 4::8].reshape(-1, 3)).reshape(SIDE // 4, -1); sky = np.asarray(Image.fromarray(gaussian_filter(sky, .6).astype('f4')).resize((SIDE // 2,) * 2, Image.BICUBIC))
    ways, hollow = unit(smaller(n, 2)) * .5 + .5, smaller(hollow, 4); p, n, d, i = (x[2::4, 2::4] for x in (p, n, d, i)); f = lambda *a, **o: noise(p.reshape(-1, 3), *a, **o).reshape(hollow.shape)
    shade = np.clip(sky ** 1.1 * np.clip(1 - 1.1 * np.maximum(hollow, 0), .2, 1), 0, 1); top = step(.35, 1, (n * unit(centre[i])).sum(-1))
    tint = np.clip(.45 + .22 * (own[i, 0] - .5) + .13 * f(30, 3, seed=31) + .07 * f(6, 3, seed=32) + .2 * top - .12 * np.clip(hollow, 0, 1), 0, 1)
    order = (.55 * centre[i][..., 1] + .45 * p[..., 1]) / 145 + .2 * (own[i, 1] - .5) + .2 * f(70, 1, seed=33)
    g = (np.arange(SIDE // 2) + .5) / SIDE * 4 - 1; u, v = np.meshgrid(g, g); area = (1 + u * u + v * v) ** -1.5 * (p * p).sum(-1) / np.maximum((n * d).sum(-1), .2)
    return ways, shade, tint, order, area

if __name__ == '__main__':
    points, corners = ball(7); points, corners = fast_simplification.simplify(points.astype('f4'), corners.astype('i4'), target_count=TRIANGLES); mesh = trimesh.Trimesh(points, corners)
    if not mesh.is_watertight or (mesh.face_normals * unit(mesh.triangles_center)).sum(1).min() < -.01: raise SystemExit('The surface folds over itself: change TRIANGLES a little.')
    mesh.export(MODELS / 'botroidale.stl'); told(MODELS / 'botroidale.stl', TRIANGLES)
    whole = trimesh.Trimesh(*ball(8), process=False); ways, shade, tint, order, area = map(np.stack, zip(*(draw(whole, k) for k in range(6))))
    rank = np.empty(order.size); by = np.argsort(order, axis=None); rank[by] = np.cumsum(area.ravel()[by]) / area.sum()
    save_picture('botroidale.jpg', cube_picture((ways, np.stack([shade, tint, rank.reshape(order.shape)], -1))), 5, 1.6)
