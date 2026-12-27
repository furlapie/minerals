"""The world map of the site, step 2 of 3: rounds the coasts, so that the map looks drawn by hand. The borders are not touched.
Fills inlets narrower than 2 x CLOSE, removes capes narrower than 2 x OPEN and islands smaller than LEAST, all in units
of the drawing (one is about half a kilometre). What is next to a known place is kept. 1-countries.mjs says how to run it."""
import json
from pathlib import Path
from shapely import STRtree
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union

OPEN, CLOSE, LEAST = 70, 90, 22000
OPEN_ITALY = 30          # most specimens come from there: its boot stays complete
ISLET, DISC = 4000, 26   # a place on a smaller island, or off the drawn coast, gets a round piece of land

work = Path(__file__).parent / 'work'
data = json.loads((work / 'countries.json').read_text())
places = [Point(p) for p in data['places']]
polys = lambda g: [] if g.is_empty else [g] if g.geom_type == 'Polygon' else [p for q in getattr(g, 'geoms', []) for p in polys(q)]
near = lambda g: any(g.distance(p) < 12 for p in places)

countries = []           # [name, region, shape]
for c in data['parts']:
    g = unary_union([Polygon(r[0], [h for h in r[1:] if len(h) > 3]).buffer(0) for r in c['polygons'] if len(r[0]) > 3])
    if not g.is_empty: countries.append([c['country'], c['region'], g])

cut, fill = [], []
regions = {r: unary_union([g for _, q, g in countries if q == r]) for r in dict.fromkeys(c[1] for c in countries)}
for r, g in regions.items():
    others = unary_union([h for q, h in regions.items() if q != r])
    for p in polys(g):
        if p.area < 60000 and near(p): continue                              # Elba, Zante…: as they are
        if p.area < LEAST: cut.append(p); continue
        closed = p.buffer(CLOSE).buffer(-CLOSE)
        ponds = [Polygon(h) for q in polys(closed) for h in q.interiors]
        closed = unary_union([closed, *(h for h in ponds if h.area < 80000 and others.intersection(h).area < 1)])
        o = (OPEN_ITALY if r == 'IT' else OPEN) * min(1, (p.area / 300000) ** .5)
        done = closed.buffer(-o).buffer(o)
        cut += [b for b in polys(p.difference(done)) if b.distance(others) > 1]      # next to another region it is a border, not a coast
        around = others.intersection(p.buffer(CLOSE * 3).envelope)
        fill += [(r, b) for b in polys(done.difference(p).difference(around).difference(g)) if b.area > 40]

tree = STRtree(cut)
for c in countries:
    hit = [cut[i] for i in tree.query(c[2], predicate='intersects')]
    if hit: c[2] = c[2].difference(unary_union(hit))
tree, got = STRtree([c[2] for c in countries]), {}                           # new land goes to the country with the longest coast on it
for r, b in fill:
    edge = b.buffer(1); on = [i for i in tree.query(edge, predicate='intersects') if countries[i][1] == r]
    if on: got.setdefault(max(on, key=lambda i: countries[i][2].intersection(edge).area) if len(on) > 1 else on[0], []).append(b)
for i, bits in got.items(): countries[i][2] = unary_union([countries[i][2], *bits])

tree = STRtree([c[2] for c in countries])
for i, c in enumerate(countries):                                            # only pieces that are large, near a place, or next to another country
    c[2] = unary_union([p for p in polys(c[2]) if p.area > 40 and (p.area > LEAST or near(p) or any(j != i and countries[j][1] == c[1] for j in tree.query(p, predicate='dwithin', distance=2)))])
for p in places:
    c = min(countries, key=lambda c: c[2].distance(p)); home = [q for q in polys(c[2]) if q.contains(p)]
    if not home or home[0].area < ISLET: c[2] = c[2].union(p.buffer(DISC, quad_segs=6).difference(unary_union([o[2] for o in countries if o is not c and o[2].distance(p) < DISC])))

ring = lambda h: [[round(x), round(y)] for x, y in h.coords]
out = [dict(country=n, region=r, polygons=[[ring(p.exterior), *(ring(h) for h in p.interiors if Polygon(h).area > 40)] for p in polys(g)]) for n, r, g in countries if not g.is_empty]
(work / 'rounded.json').write_text(json.dumps(dict(places=data['places'], parts=out)))
print(len(cut), 'bits cut,', len(fill), 'filled;', len(out), 'countries or parts,', sum(len(c['polygons']) for c in out), 'polygons')
