"""The world map of the site, step 2 of 3: rounds the coasts, so that the map looks drawn by hand.
Fills inlets narrower than 2 x CLOSE, removes capes narrower than 2 x OPEN and islands smaller than LEAST, all in units
of the drawing (one is about 600 metres). What must not get lost: known places, the strips of land that join two larger
ones, and the seas that a narrow strait leads to. The borders stay as they are, except for crumbs of a country in another
one, and neighbours get exactly the same line. 1-countries.mjs says how to run it."""
import json
from pathlib import Path
from shapely import STRtree, coverage_union_all, dwithin, prepare, union_all
from shapely.geometry import Point, Polygon, box
from shapely.ops import polygonize, unary_union

OPEN, CLOSE, LEAST = 70, 90, 22000
SMALL = 60000            # an island below this size stays as it is if it has a known place
STRIP = 12               # added on both sides of a strip of land that joins two larger ones, such as Panama
CRUMB = 2500             # a piece of a country that is smaller than this, and inside another one, goes to the other one
JOIN = {'Brunei': 45}    # its two parts are so small and close to each other that they are drawn as one
KEEP = {'Palestine'}     # its small part is no crumb

work = Path(__file__).parent / 'work'
data = json.loads((work / 'countries.json').read_text())
places = [Point(p) for p in data['places']]
polys = lambda g: [] if g.is_empty else [g] if g.geom_type == 'Polygon' else [p for q in getattr(g, 'geoms', []) for p in polys(q)]
near = lambda g: any(g.distance(p) < 12 for p in places)
size = lambda g: g.area
def zone(r, g): return next((z for z in data['zones'] if z.get('region', r) == r and box(*z['box']).contains(g.centroid)), {})

countries, islands = [], []      # [name, region, shape], and the islands that stay as they are: (index of the country, shape)
for c in data['parts']:
    g = unary_union([Polygon(r[0], [h for h in r[1:] if len(h) > 3]).buffer(0) for r in c['polygons'] if len(r[0]) > 3])
    if g.is_empty: continue
    kept = [p for p in polys(g) if p.area < SMALL and near(p)]
    for p in kept: k = p.area ** .5 / 50; islands.append((len(countries), p.buffer(k).buffer(-2 * k).buffer(k).simplify(.15)))
    countries.append([c['country'], c['region'], unary_union([p for p in polys(g) if p not in kept])])

cut, fill, strips = [], [], []
regions = {r: unary_union([g for _, q, g in countries if q == r]) for r in dict.fromkeys(c[1] for c in countries)}
for r, g in regions.items():
    others = unary_union([h for q, h in regions.items() if q != r]); prepare(others)
    for p in polys(g):
        z = zone(r, p); shut = z.get('close', CLOSE)
        if p.area < z.get('least', LEAST): cut.append(p); continue
        closed = p.buffer(shut).buffer(-shut)
        ponds = [Polygon(h) for q in polys(closed) for h in q.interiors]
        seas = [h for h in ponds if h.area > 80000]                                  # a sea stays open, such as the Persian Gulf
        mouths = [b for b in polys(closed.difference(p)) if any(dwithin(b, h, 1) for h in seas) and any(dwithin(b, q.exterior, 1) for q in polys(closed))]
        closed = unary_union([closed, *(h for h in ponds if h.area < 80000 and others.intersection(h).area < 1)]).difference(unary_union(mouths))
        o = z.get('open', OPEN) * min(1, (p.area / 300000) ** .5)
        done = closed.buffer(-o).buffer(o)
        parts = polys(done)
        joints = [b for b in polys(closed.difference(done)) if sum(b.distance(q) < 1 for q in parts) > 1]
        if joints:
            strips += joints
            done = unary_union([done, *(b.buffer(STRIP) for b in joints)]).buffer(40).buffer(-40)
        cut += [b for b in polys(p.difference(done)) if not dwithin(others, b, 1)]      # next to another region it is a border, not a coast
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
for i, c in enumerate(countries):                                            # only pieces that are large, or next to another country
    c[2] = unary_union([p for p in polys(c[2]) if p.area > 40 and (p.area > zone(c[1], p).get('least', LEAST) or any(j != i and countries[j][1] == c[1] for j in tree.query(p, predicate='dwithin', distance=2)))])
for name, k in JOIN.items():
    c = next(c for c in countries if c[0] == name); round_ = [o for o in countries if o is not c and dwithin(o[2], c[2], 1)]
    c[2] = c[2].buffer(k).buffer(-1.5 * k).buffer(.5 * k).intersection(unary_union([c[2], *(o[2] for o in round_)]))
    for o in round_: o[2] = o[2].difference(c[2])

for i, g in islands: countries[i][2] = unary_union([countries[i][2], g])
for p in places:                                                             # a place that is off the drawn coast gets a cape
    c = min(countries, key=lambda c: c[2].distance(p)); d = c[2].distance(p)
    if d == 0: continue
    k = 1.2 * d + 2; cape = unary_union([c[2].intersection(p.buffer(6 * k)), p.buffer(k)]).buffer(2 * k).buffer(-2 * k)
    c[2] = unary_union([c[2], cape.difference(unary_union([o[2] for o in countries if o is not c and dwithin(o[2], p, 8 * k)]))])

# One net of lines for all, so that neighbours have exactly the same border. Each of its meshes belongs to one country
shapes = [unary_union(polys(c[2])) for c in countries]
meshes = list(polygonize(union_all([g.boundary for g in shapes], grid_size=.1)))
owner = dict(reversed(list(zip(*STRtree(shapes).query([m.representative_point() for m in meshes], predicate='intersects').tolist()))))
tree = STRtree(meshes)
def beside(p, skip):                                                         # {country: length of its border with p}
    lengths = {}
    for i in tree.query(p, predicate='intersects'):
        if i in owner and owner[i] != skip: lengths[owner[i]] = lengths.get(owner[i], 0) + meshes[i].boundary.intersection(p.boundary).length
    return {k: v for k, v in lengths.items() if v}
for i, m in enumerate(meshes):                                               # a gap between two countries
    if i not in owner and m.area < CRUMB and (b := beside(m, None)): owner[i] = max(b, key=b.get)
land = lambda k: coverage_union_all([meshes[i] for i, o in owner.items() if o == k])
moves = []
for k in range(len(countries)):                                              # no crumbs of a country in or at another one
    for p in sorted(polys(land(k)), key=size)[:-1]:
        if p.area > CRUMB or countries[k][0] in KEEP or sum((b := beside(p, k)).values()) < .5 * p.exterior.length: continue
        moves.append((k, max(b, key=b.get), p))
        for i in tree.query(p, predicate='contains'): owner[i] = moves[-1][1]
for k, c in enumerate(countries): c[2] = land(k)

ring = lambda h: [[round(x, 1), round(y, 1)] for x, y in h.coords]
out = [dict(country=n, region=r, polygons=[[ring(p.exterior), *(ring(h) for h in p.interiors if Polygon(h).area > 40)] for p in polys(g)]) for n, r, g in countries if not g.is_empty]
detail = [[*z['box'], z['detail']] for z in data['zones']] + [[*b.buffer(80).bounds, 4] for b in strips]
(work / 'rounded.json').write_text(json.dumps(dict(places=data['places'], detail=detail, parts=out)))
print(len(cut), 'bits cut,', len(fill), 'filled,', len(strips), 'strips kept,', len(moves), 'crumbs moved;', len(out), 'countries or parts,', sum(len(c['polygons']) for c in out), 'polygons')
for i, j, p in moves: print('  ', countries[i][0], '->', countries[j][0], round(p.area))
