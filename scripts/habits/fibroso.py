"""Fibrous: very fine parallel fibres, so close that they are one mass with a silky sheen (tiger's eye, satin spar, chrysotile).
The body follows the 27 strands of the old model, broke along its fibres at the sides and splintered at both ends. Blue in the
picture is how far the fibres lean to the right, half being upright: the sheen is a band across them.
The body is flat, so in the picture its depth is stretched three times, to give the front and the back more room."""
import fast_simplification, numpy as np, trimesh
from numba import njit, prange
from scipy.ndimage import gaussian_filter
from shared import MODELS, cube_picture, noise, old, open_sky, save_picture, side, side_normals, smaller, step, told, unit
from make import DICE, cell, wave

SIDE, TRIANGLES = 512, 9000
CENTRE_X, CENTRE_Z, STRETCH = -6., 3., np.array([1., 1., 3.])

# ---------------------------------------------------------------- how a fibre runs: from its place in the middle, -1 to 1, to its place at any height
strands = np.array(old['fibroso']); LEFT, RIGHT = -62., 30.; place = lambda a: (LEFT + RIGHT) / 2 + a * (RIGHT - LEFT) / 2
powers = lambda a, y: np.stack([a ** j * y ** k for j in range(4) for k in range(1, 6)], -1)
start = np.array([[np.interp(0, s[:, 1], s[:, 0]), np.interp(0, s[:, 1], s[:, 2])] for s in strands]); a = np.repeat((start[:, 0] - (LEFT + RIGHT) / 2) / ((RIGHT - LEFT) / 2), strands.shape[1])
known = powers(a, strands[..., 1].ravel() / 90); fit = lambda v: np.linalg.solve(known.T @ known + .05 * np.eye(20), known.T @ v.ravel())
SIDEWAYS, FORWARD = fit(strands[..., 0] - start[:, :1]), fit(strands[..., 2] - start[:, 1:])
heights, across_, a = np.linspace(-112, 112, 225), np.linspace(-130, 130, 521), np.linspace(-1.45, 1.45, 291); inner = np.clip(a, -1.1, 1.1)
WHICH, LEAN, DEPTH = np.empty((3, 225, 521))                      # for a point of the body: its fibre, how that leans, and how far it is to the front
for j, y in enumerate(np.clip(heights / 90, -1.12, 1.12)):
    row = lambda h: powers(inner, np.full_like(a, h)); x = np.maximum.accumulate(place(a) + row(y) @ SIDEWAYS + a * 1e-3); WHICH[j] = np.interp(across_, x, a)
    LEAN[j] = np.interp(WHICH[j], a, (row(y + .01) - row(y - .01)) @ SIDEWAYS / (.02 * 90)); DEPTH[j] = np.interp(WHICH[j], a, row(y) @ FORWARD)

@njit(fastmath=True)
def table(t, x, y):
    u = min(max((x + 130) / .5, 0.), 519.999); v = min(max(y + 112, 0.), 223.999); i, j = int(u), int(v); u -= i; v -= j
    return (t[j, i] * (1 - u) + t[j, i + 1] * u) * (1 - v) + (t[j + 1, i] * (1 - u) + t[j + 1, i + 1] * u) * v

@njit(fastmath=True)
def bundle(x, z, size, seed):
    """Fibres broke off in bundles: a random number for each, and how far this point is from its middle"""
    x /= size; z /= size; ix, iz = int(np.floor(x)), int(np.floor(z)); near = 1e9; k = 0
    for p in range(-1, 2):
        for q in range(-1, 2):
            h = cell(ix + p, iz + q, 3, seed); r = DICE[h]; dx, dz = x - ix - p - r[0], z - iz - q - r[2]; far = dx * dx + dz * dz
            if far < near: near = far; k = h
    return DICE[k][6], min(np.sqrt(near), 1.)

@njit(fastmath=True)
def solid(x, y, z, fine):
    """Above 0 inside the stone, and about the distance to its surface"""
    a = table(WHICH, x, y); b = z - CENTRE_Z - table(DEPTH, x, y); f, g = a * 46, b
    f += 2.2 * wave(f / 19, y / 70, g / 19, 31); g += 2.2 * wave(f / 19 + 7, y / 70, g / 19, 32)
    thick = 23.5 + 2.5 * wave(a * 1.3 + 5, y / 80, 1., 33); s = (1 - (abs(a / 1.02) ** 2.6 + abs(b / thick) ** 2.6) ** (1 / 2.6)) * thick
    s += 2.6 * wave(f / 15, y / 95, g / 15, 41) + 1.7 * wave(f / 7, y / 60, g / 7, 42) + 1.9 * (bundle(f, g + y * .012, 7.5, 43)[0] - .5) + .75 * wave(f / 3.1, y / 42, g / 3.1, 44)      # ledges and ridges along the sides
    if fine: s += .6 * wave(f / 1.5, y / 30, g / 1.5, 45) + .3 * wave(f / .8, y / 18, g / .8, 46)
    up = 1 if y > 0 else -1; end = 93. if up > 0 else 94.                                                                              # the two ends: every bundle has its own length, and a point
    for size, length, point, seed in ((13., 20., 9., 50), (5.2, 10., 10., 60), (2.3, 4., 4., 70)): k, m = bundle(f, g, size, seed + up); end -= length * k + point * m * m
    return min(s, (end - abs(y)) * .35)

@njit(parallel=True, fastmath=True)
def reach(d, fine):
    out = np.empty(len(d))
    for i in prange(len(d)):
        dx, dy, dz = d[i]; high = low = 132.
        while low > 4:
            v = solid(low * dx + CENTRE_X, low * dy, low * dz + CENTRE_Z, fine)
            if v > 0: break
            high = low; low -= max(.35, min(-v * .5, 5.))
        for _ in range(9):
            m = (low + high) / 2
            if solid(m * dx + CENTRE_X, m * dy, m * dz + CENTRE_Z, fine) > 0: low = m
            else: high = m
        out[i] = low
    return out

@njit(parallel=True, fastmath=True)
def fibre(p):
    out = np.empty((len(p), 3))
    for i in prange(len(p)): x, y = p[i, 0] + CENTRE_X, p[i, 1]; out[i] = table(WHICH, x, y) * 46, p[i, 2] - table(DEPTH, x, y), table(LEAN, x, y)
    return out

def ball(level): b = trimesh.creation.icosphere(level); d = unit(b.vertices / STRETCH).astype(float); return d * reach(d, False)[:, None], b.faces

# ---------------------------------------------------------------- the picture
def draw(whole, k):
    fine, more = SIDE * 2, 32; d = unit(side(k, fine, more) / STRETCH); r = np.concatenate([reach(q, True) for q in np.array_split(d.reshape(-1, 3).astype(float), 8)]); p = (r[:, None] * d.reshape(-1, 3)).reshape(d.shape)
    n = side_normals(p, d); hollow = ((np.stack([gaussian_filter(p[..., j], 6) for j in range(3)], -1) - p) * n).sum(-1); p, n, hollow = (x[more:-more, more:-more] for x in (p, n, hollow)); hollow = smaller(np.clip(hollow, -1.5, 1.5), 4)
    broad = unit(np.stack([gaussian_filter(n[..., j], 3) for j in range(3)], -1) + 1e-9); sky = open_sky(whole, (p + 1.3 * broad)[2::4, 2::4].reshape(-1, 3), broad[2::4, 2::4].reshape(-1, 3), 48).reshape(SIDE // 2, -1)
    shade = np.clip(gaussian_filter(sky, .5) * np.clip(1 - .5 * np.maximum(hollow, 0), .3, 1) * 1.06, 0, 1); q = p[2::4, 2::4].reshape(-1, 3); f, g, lean = fibre(q).T
    along = lambda size, octaves=1, seed=0, run=14: noise(np.stack([f, q[:, 1] / run, g], 1), size, octaves, seed=seed)      # spots drawn out along the fibres
    streak = .5 * along(6, 2, 71) + .75 * along(1.9, 3, 72, 24) + .3 * along(16, 2, 73, 8); seam = step(.62, .95, along(3.4, 2, 79, 55)) * step(-.2, .5, along(30, 2, 80, 4))
    tint = np.clip(.5 + .26 * streak - .34 * seam - .08 * np.clip(hollow.ravel(), -1, 1), 0, 1)
    crinkled = .17 * noise(np.stack([f / 9 + q[:, 1] * .12, q[:, 1], g / 9], 1), 7.5, 2, seed=77) * np.clip(.6 + .8 * along(40, 1, 78), 0, 1.3)
    return unit(smaller(n, 2) + 1e-9) * .5 + .5, np.stack([shade, tint.reshape(shade.shape), np.clip(.5 + (lean + crinkled) / 2.4, 0, 1).reshape(shade.shape)], -1)

if __name__ == '__main__':
    points, corners = ball(7); points, corners = fast_simplification.simplify(points.astype('f4'), corners.astype('i4'), target_count=TRIANGLES); mesh = trimesh.Trimesh(points, corners)      # folds a little between the splinters, so it is drawn from both sides
    mesh.export(MODELS / 'fibroso.stl'); told(MODELS / 'fibroso.stl', TRIANGLES)
    whole = trimesh.Trimesh(*ball(8), process=False); save_picture('fibroso.jpg', cube_picture(list(zip(*(draw(whole, k) for k in range(6))))), 11, 3.6)
