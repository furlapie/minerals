"""rock.jpg: rough rock, a square that repeats without a seam, for the ground of the needles and the shell of the geode.
Red and green: which way the surface leans, half being flat. Blue: lighter and darker."""
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from shared import save_picture, smaller

SIDE = 768; random = np.random.default_rng(9); waves = np.hypot(np.fft.fftfreq(SIDE)[:, None] * SIDE, np.fft.rfftfreq(SIDE)[None] * SIDE)

def clouds(first, fall, last=1e9):
    h = np.fft.irfft2(np.where((waves >= first) & (waves < last), np.maximum(waves, 1) ** -fall, 0) * np.exp(2j * np.pi * random.random(waves.shape)), (SIDE, SIDE)); return (h - h.mean()) / h.std()
def bent(h, amount): a, b = clouds(3, 2.2), clouds(3, 2.2); y, x = np.indices(h.shape); return map_coordinates(h, [(y + a * amount) % SIDE, (x + b * amount) % SIDE], order=1, mode='wrap')
def bowls(count):
    """Tilted bowls next to each other, with sharp ridges in between"""
    middle = random.random((count, 2)) * SIDE; tilt = random.normal(size=(count, 2)) * .5; up = random.random(count); size = SIDE / np.sqrt(count)
    around = np.concatenate([middle + [i * SIDE, j * SIDE] for i in (-1, 0, 1) for j in (-1, 0, 1)]); p = np.stack([q.ravel() for q in np.indices((SIDE, SIDE))], 1).astype(float); far, i = cKDTree(around).query(p, k=5, workers=-1)
    return ((far / size) ** 2 * 2 + ((p[:, None] - around[i]) / size * tilt[i % count]).sum(2) * 1.5 + (up[i % count] - .5) * .6).min(1).reshape(SIDE, SIDE)

height = 2.2 * clouds(3, 2.1, 60) + 9 * bent(bowls(130), 9) + 4.2 * bent(bowls(900), 4) + .55 * clouds(40, 1.2) + 1.1 * np.minimum(bent(bowls(5200), 2), .6)
way = np.stack([(np.roll(height, 1, 1) - np.roll(height, -1, 1)) / 2, (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2, np.ones_like(height)], -1); way = smaller(way / np.linalg.norm(way, axis=-1, keepdims=True), 2); way /= np.linalg.norm(way, axis=-1, keepdims=True)
near, wide = [(q := height - gaussian_filter(height, b, mode='wrap')) / q.std() for b in (7, 26)]
tone = .5 + .085 * clouds(4, 1.9) + .030 * clouds(60, .8) + .055 * np.clip(near, -2.8, .7) + .040 * np.clip(wide, -2, 1)
save_picture('rock.jpg', np.concatenate([way[..., :2] * .5 + .5, smaller(tone, 2)[..., None]], -1), 10, 4)
