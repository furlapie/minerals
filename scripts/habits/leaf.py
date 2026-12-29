"""leaf.jpg: the skin of a crystal that grew as a leaf, a square that repeats without a seam: low steps with straight edges in three
directions, as on plates of gold and mica, fine scratches along them, and a surface that is a little wavy.
Red and green: which way the surface leans, half being flat. Blue: lighter and darker."""
import numpy as np
from scipy.ndimage import gaussian_filter
from shared import save_picture, smaller

SIDE = 1024; random = np.random.default_rng(4); y, x = np.indices((SIDE, SIDE)) + .5
waves = np.hypot(np.fft.fftfreq(SIDE)[:, None] * SIDE, np.fft.rfftfreq(SIDE)[None] * SIDE)
def clouds(first, fall): h = np.fft.irfft2(np.where(waves >= first, np.maximum(waves, 1) ** -fall, 0) * np.exp(2j * np.pi * random.random(waves.shape)), (SIDE, SIDE)); return (h - h.mean()) / h.std()

height, tone = np.zeros((SIDE, SIDE)), np.zeros((SIDE, SIDE)); wander = 5 * clouds(3, 2.2)
for size in np.sort(1024 * random.pareto(1.5, 420) * .03 + 10)[::-1].clip(10, 330):                         # triangles and cut-off triangles, the large ones first, some raised and some sunk
    u, v = [(q - c + SIDE / 2) % SIDE - SIDE / 2 for q, c in zip((x + wander, y), random.random(2) * SIDE)]; flip = random.choice([-1, 1]); cut = random.uniform(.45, 1)
    away = [flip * (u * np.sin(a) + v * np.cos(a)) for a in np.arange(3) * 2 * np.pi / 3]; edge = np.maximum.reduce([*(q - size * .5 for q in away), *(-q - size * cut for q in away)])
    inside = np.clip(.5 - edge / 3.2, 0, 1); up = random.choice([-1, 1], p=[.4, .6]) * random.uniform(.5, 1.25); height += up * inside; tone += .12 * up * inside
stripes = sum(gaussian_filter(np.repeat(random.normal(size=(1, SIDE)), SIDE, 0) if k == 0 else random.normal(size=(SIDE, SIDE)), (0, 1.2) if k == 0 else (.8, 5), mode='wrap') * w for k, w in ((0, .5), (1, .55)))
height += 5.5 * clouds(2, 2.6) + .16 * clouds(24, 1.1) + .20 * stripes
way = np.stack([(np.roll(height, 1, 1) - np.roll(height, -1, 1)) / 2, (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2, np.full_like(height, 1.)], -1)
way = smaller(way / np.linalg.norm(way, axis=-1, keepdims=True), 2); way /= np.linalg.norm(way, axis=-1, keepdims=True)
save_picture('leaf.jpg', np.concatenate([way[..., :2] * .5 + .5, smaller(np.clip(.5 + .30 * tone / tone.std() * .35 + .06 * clouds(4, 1.7) + .025 * clouds(60, .6), 0, 1), 2)[..., None]], -1), 8, 3)
