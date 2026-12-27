"""The world map of the site, step 4: the regions of Italy, which the specimen pages show when their map is used.
It needs the finished src/_data/worldmap.json and, from Natural Earth (public domain), this file (40 MB):
  https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson
  python 4-italy.py <that file>
The result is src/_data/italy.json. The shapes reach beyond the coast on purpose: the page cuts them off at the Italy of
the world map, so both always have the same coast."""
import json, math, re, sys
from collections import Counter
from pathlib import Path
from shapely import coverage_union_all, line_merge, transform, union_all
from shapely.geometry import LineString, Point, Polygon, shape
from shapely.ops import polygonize, unary_union

SIMPLER = 8     # in units of the drawing, one is about 600 metres
BEYOND = 50     # how far the shapes reach into the sea
CRUMB = 400     # smaller pieces go
SMALL = {'San Marino': 'Marche', 'Vatican': 'Lazio'}
NAMES = {'Apulia': 'Puglia', 'Sicily': 'Sicilia', 'Friuli-Venezia Giulia': 'Friuli Venezia Giulia'}

root = Path(__file__).parents[2]
source = (root / 'lib/worldmap.js').read_text()
number = lambda name: float(re.search(name + r'\s*[=:]\s*(-?[\d.]+)', source)[1])
SCALE, X, Y, MIDDLE = number('SCALE'), number(r'CENTER = \{ x'), number(', y'), number('longitude')

def project(longitude, latitude):                                 # the same as in lib/worldmap.js
    goal, t = math.pi * math.sin(math.radians(latitude)), math.radians(latitude)
    for _ in range(40): t -= (2 * t + math.sin(2 * t) - goal) / (2 + 2 * math.cos(2 * t))
    return X + SCALE * math.pi ** 2 / 8 * 2 * math.sqrt(2) / math.pi * math.radians(longitude - MIDDLE) * math.cos(t), Y - SCALE * math.sqrt(2) * math.sin(t)

def outline(d):                                                   # a path of the map, with its bends as single points
    rings, at = [], (0, 0)
    for command, text in re.findall(r'([Mlqcz])([^Mlqcz]*)', d):
        n = [float(v) for v in re.findall(r'-?\d*\.?\d+', text)]
        if command == 'M': at = (n[0], n[1]); rings.append([at]); n = n[2:]
        step = {'l': 2, 'M': 2, 'q': 4, 'c': 6}.get(command, 2)
        for i in range(0, len(n), step):
            if step == 4: rings[-1].append((at[0] + n[i] * .5 + n[i + 2] * .25, at[1] + n[i + 1] * .5 + n[i + 3] * .25))
            at = (at[0] + n[i + step - 2], at[1] + n[i + step - 1]); rings[-1].append(at)
    return unary_union([Polygon(r).buffer(0) for r in rings if len(r) > 3])

groups = {}
for f in json.loads(Path(sys.argv[1]).read_text())['features']:
    p = f['properties']
    if p.get('admin') in ('Italy', *SMALL): groups.setdefault(SMALL.get(p['admin']) or NAMES.get(p['region'], p['region']), []).append(transform(shape(f['geometry']), lambda points: [project(*q) for q in points]))
real = {name: coverage_union_all(parts) for name, parts in groups.items()}
land = json.loads((root / 'src/_data/worldmap.json').read_text())
italy = outline(next(r['d'] for r in land['regions'] if r['id'] == 'IT'))

# The borders between two regions, from one meeting point to the next: fewer points and round corners.
# An end on the coast goes on into the sea
names = list(real)
shared = [real[a].boundary.intersection(real[b].boundary) for i, a in enumerate(names) for b in names[i + 1:]]
pieces = [l for g in shared for m in [line_merge(union_all([p for p in getattr(g, 'geoms', [g]) if p.length]))] for l in getattr(m, 'geoms', [m]) if l.length > 1]
key = lambda q: (round(q[0], 1), round(q[1], 1))
ends = Counter(key(l.coords[i]) for l in pieces for i in (0, -1))

def longer(points):                                               # the shortest way to the sea, and on
    a = Point(points[0]); b = italy.boundary.interpolate(italy.boundary.project(a)); k = 2 * BEYOND / max(1, a.distance(b))
    k = 1 + k if italy.contains(a) else -k
    return [(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k), *points]
lines = []
for l in pieces:
    points = list(l.simplify(SIMPLER).coords)
    for _ in range(2):
        points = [points[0], *(q for a, b in zip(points, points[1:]) for q in (tuple(.75 * m + .25 * n for m, n in zip(a, b)), tuple(.25 * m + .75 * n for m, n in zip(a, b)))), points[-1]]
    if ends[key(points[0])] == 1: points = longer(points)
    if ends[key(points[-1])] == 1: points = longer(points[::-1])
    lines.append(LineString(points))

cells, islands = {}, list(italy.geoms)
for island in islands:                                            # one by one, or Calabria and Sicily would be one shape
    others = unary_union([o for o in islands if o is not island])
    frame = island.buffer(BEYOND).simplify(8).difference(others.buffer(1))
    for mesh in polygonize(union_all([frame.boundary, *lines], grid_size=.1)):
        if not frame.contains(mesh.representative_point()): continue
        name = max(names, key=lambda n: (real[n].intersection(mesh).area, -real[n].distance(mesh)))
        if mesh.area > CRUMB: cells.setdefault(name, []).append(mesh)

def path(ring):
    points = [(round(x), round(y)) for x, y in ring.coords[:-1]]; points = [p for i, p in enumerate(points) if p != points[i - 1]]
    return f'M{points[0][0]} {points[0][1]}l' + ' '.join(f'{q[0] - p[0]} {q[1] - p[1]}' for p, q in zip(points, points[1:])).replace(' -', '-') + 'z'
result = [{'name': n, 'd': ''.join(path(p.exterior) for p in getattr(g, 'geoms', [g]))} for n in sorted(cells) for g in [unary_union(cells[n])]]
(root / 'src/_data/italy.json').write_text('[\n' + ',\n'.join('  ' + json.dumps(r, ensure_ascii=False) for r in result) + '\n]\n')
print(len(result), 'regions,', len(pieces), 'borders,', round(sum(len(r['d']) for r in result) / 1024), 'KB; land without a region:', round(italy.difference(unary_union([g for c in cells.values() for g in c])).area))
for n in names: print('  ', n, 'as drawn / real:', round(unary_union(cells.get(n, [])).intersection(italy).area / real[n].area, 2))
