// The world map of the site, step 3 of 3: fewer points and round corners. Writes src/_data/worldmap.json, which
// src/_includes/worldmap.liquid draws. 1-countries.mjs says how to run it.
import fs from 'fs';
import { createRequire } from 'module';
import * as client from 'topojson-client';
import { topology } from 'topojson-server';
import { presimplify, simplify } from 'topojson-simplify';
const require = createRequire(import.meta.url), { WIDTH, HEIGHT } = require('../../lib/worldmap.js');

const DETAIL = 16000;   // a corner whose triangle is smaller than this goes. More: a simpler map
const RADIUS = 430;     // how round the corners are

const read = file => JSON.parse(fs.readFileSync(new URL('./work/' + file, import.meta.url)));
const { places, detail, parts } = read('rounded.json');
const area = r => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return Math.abs(a / 2); };
const inside = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };

/* ── One network of lines for all countries, so that neighbours share their border; then fewer points ── */
const features = parts.map(({ country, region, polygons }) => ({
  type: 'Feature', properties: { country, region },
  geometry: { type: 'MultiPolygon', coordinates: polygons.map(P => P.map(r => r.filter((p, i) => !i || p[0] !== r[i - 1][0] || p[1] !== r[i - 1][1])).filter(r => r.length > 3)).filter(P => P.length) }
}));
let T = presimplify(topology({ c: { type: 'FeatureCollection', features } }));
const near = (p, distance) => places.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < distance);
const zoneOf = p => { const on = detail.filter(([x0, y0, x1, y1]) => p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1); return on.length ? Math.max(...on.map(z => z[4])) : 1; };
const flatten = list => list.flatMap(a => Array.isArray(a) ? flatten(a) : a < 0 ? ~a : a);

// The smallest shape that each line belongs to: a small country or island keeps more of its corners
const smallest = T.arcs.map(() => Infinity), used = T.arcs.map(() => 0);
const pointsOf = arcs => arcs.flatMap(i => i < 0 ? T.arcs[~i].toReversed() : T.arcs[i]);
for (const g of T.objects.c.geometries) {
  for (const i of new Set(flatten(g.arcs))) used[i]++;
  for (const polygon of g.arcs) { const size = area(pointsOf(polygon[0])); for (const i of flatten(polygon)) smallest[i] = Math.min(smallest[i], size); }
}
T.arcs.forEach((a, i) => {
  const small = Math.min(40, 250000 / smallest[i]), all = smallest[i] < 60000 && near(a[0], 60);   // Elba: every corner
  for (const p of a) if (p[2] < Infinity) { const k = near(p, 60) ? 60 : near(p, 260) ? 10 : zoneOf(p); p[2] = all ? Infinity : p[2] * (k < 1 ? k : Math.max(small, k)); }
});
T = simplify(T, DETAIL);
const { arcs } = T, shapes = T.objects.c.geometries, apart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
for (const a of arcs) for (let i = 1; i < a.length - 2; i++) {   // two corners close to each other become one, for a wider bend
  const d = apart(a[i], a[i + 1]);
  if (d < 150 && d < .35 * Math.min(apart(a[i - 1], a[i]), apart(a[i + 1], a[i + 2]))) a.splice(i, 2, [0, 1].map(k => (a[i][k] + a[i + 1][k]) / 2));
}

/* ── Round corners. Where a border reaches the coast, the coast passes through that point in one bend ── */
const key = p => p[0] + ',' + p[1], ends = new Map(), coast = new Map();
arcs.forEach((a, i) => {
  if (key(a[0]) === key(a.at(-1))) return;
  for (const [end, next] of [[a[0], a[1]], [a.at(-1), a.at(-2)]]) {
    ends.set(key(end), (ends.get(key(end)) || 0) + 1);
    if (used[i] === 1) coast.set(key(end), [...(coast.get(key(end)) || []), next]);
  }
});
const fixed = p => ends.get(key(p)) > 2;
const step = (p, q, d) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [p[0] + (q[0] - p[0]) / l * d, p[1] + (q[1] - p[1]) / l * d]; };
function draw(points, closed) {
  let P = points.map(p => [p[0], p[1]]);
  if (closed) P = P.slice(0, -1);
  P = P.filter((p, i) => !i || key(p) !== key(P[i - 1]));
  while (closed && P.length > 1 && key(P[0]) === key(P.at(-1))) P.pop();
  const N = P.length;
  if (N < (closed ? 3 : 2)) return '';
  if (closed) { const k = P.findIndex(p => !fixed(p)); P = [...P.slice(k), ...P.slice(0, k)]; }   // start at a normal corner
  const fine = closed && area(points) < 5000 ? 10 : 1, round = p => p.map(n => Math.round(n * fine) / fine);   // small islands have decimals
  let path = '', at = null;
  const pair = p => p.map(n => String(+n.toFixed(1)).replace(/^(-?)0\./, '$1.')).join(' ');
  const go = (command, ...to) => {
    const goal = to.map(round);
    path += command === 'M' ? 'M' + pair(goal[0]) : command + goal.map(p => pair([p[0] - at[0], p[1] - at[1]])).join(' ').replace(/ -/g, '-');
    at = goal.at(-1);
  };
  const cut = (p, q) => Math.min(RADIUS, Math.hypot(q[0] - p[0], q[1] - p[1]) / 2);   // where the bend of a corner begins
  P.forEach((p, i) => {
    const before = P[(i - 1 + N) % N], after = P[(i + 1) % N];
    if (!fixed(p)) {
      if (!closed && (i === 0 || i === N - 1)) { go(at ? 'l' : 'M', p); return; }
      const start = step(p, before, cut(p, before));
      if (!at) go('M', start); else if (Math.hypot(start[0] - at[0], start[1] - at[1]) > 1.5 / fine) go('l', start);
      go('q', p, step(p, after, cut(p, after)));
      return;
    }
    const sides = coast.get(key(p)) || [];
    const bend = q => {   // from the line to q into the direction that the coast has in p
      const other = sides.find(s => key(s) !== key(q));
      if (sides.length !== 2 || !other || !sides.some(s => key(s) === key(q))) return null;   // a border
      const d = cut(p, q), from = step(p, q, d), way = step([0, 0], [q[0] - other[0], q[1] - other[1]], d * .5);
      return [from, step(from, p, d * .5), [p[0] + way[0], p[1] + way[1]]];
    };
    const come = at && bend(before), leave = (closed || i < N - 1) && bend(after);
    if (come) { if (Math.hypot(come[0][0] - at[0], come[0][1] - at[1]) > 1.5 / fine) go('l', come[0]); go('c', come[1], come[2], p); }
    else go(at ? 'l' : 'M', p);
    if (leave) go('c', leave[2], leave[1], leave[0]);
  });
  return path + (closed ? 'z' : '');
}
const drawAll = rings => rings.filter(r => area(r) > 900 || near(r[0], 60)).map(r => draw(r, true)).join('');   // without crumbs

/* ── What a country is called in the dataset: its name in Italian, in English, and other ways to write it ── */
const CODE = {   // the abbreviated names of Natural Earth
  'United States of America': 'US', Turkey: 'TR', 'S. Sudan': 'SS', 'W. Sahara': 'EH', Macedonia: 'MK', Palestine: 'PS', 'Eq. Guinea': 'GQ',
  'Dominican Rep.': 'DO', 'Dem. Rep. Congo': 'CD', Congo: 'CG', 'Central African Rep.': 'CF', Myanmar: 'MM', 'Bosnia and Herz.': 'BA',
  'Cabo Verde': 'CV', 'Saint Helena': 'SH', 'Faeroe Is.': 'FO', 'Falkland Is.': 'FK', 'S. Geo. and the Is.': 'GS', 'Antigua and Barb.': 'AG',
  'British Virgin Is.': 'VG', 'U.S. Virgin Is.': 'VI', 'Cayman Is.': 'KY', 'Turks and Caicos Is.': 'TC', 'Saint Lucia': 'LC', 'St-Martin': 'MF',
  'St-Barthélemy': 'BL', 'St. Vin. and Gren.': 'VC', 'Marshall Is.': 'MH', 'N. Mariana Is.': 'MP', 'Solomon Is.': 'SB', 'Cook Is.': 'CK',
  'Pitcairn Is.': 'PN', 'Wallis and Futuna Is.': 'WF', 'Fr. Polynesia': 'PF', 'Fr. S. Antarctic Lands': 'TF', 'Heard I. and McDonald Is.': 'HM',
  'Br. Indian Ocean Ter.': 'IO', 'Hong Kong': 'HK', Macao: 'MO', Vatican: 'VA'
};
const ALSO = { US: ['U.S.A.', 'USA', 'U.S.'], CD: ['RD Congo', 'Repubblica Democratica del Congo'], CG: ['Congo', 'Repubblica del Congo', 'Republic of the Congo'], DO: ['Repubblica Domenicana', 'Repubblica Dominicana'], MM: ['Myanmar', 'Birmania', 'Burma'], GB: ['Inghilterra', 'England', 'Scozia', 'Scotland', 'Galles', 'Wales'], CZ: ['Repubblica Ceca', 'Czech Republic'], NL: ['Olanda', 'Holland'], TH: ['Tailandia'], MY: ['Malesia'], KR: ['Corea', 'Korea'], AE: ['Emirati Arabi', 'Emirati', 'UAE'], AQ: ['Antartica'], TR: ['Turkey'], HK: ['Hong Kong'], MO: ['Macao', 'Macau'], VA: ['Vaticano'] };
const italian = new Intl.DisplayNames('it', { type: 'region' }), english = new Intl.DisplayNames('en', { type: 'region' });
const plain = text => text.normalize('NFD').replace(/[\u0300-\u036f.'’]/g, '').replace(/&/g, 'and').toLowerCase(), codes = {};
for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) { const code = String.fromCharCode(a, b), name = english.of(code); if (name !== code && !['DD', 'CS', 'RH', 'YD', 'VD'].includes(code)) codes[plain(name)] ??= code; }
const names = country => { const code = CODE[country] || codes[plain(country)]; return code ? [...new Set([italian.of(code), english.of(code), ...(ALSO[code] || [])])] : []; };

const IDS = ['SOUTH_AMERICA', 'NORTH_AMERICA', 'OCEANIA', 'ANTARTICA', 'AFRICA', 'ASIA', 'EUROPE', 'IT'];   // like in regions.json
const merged = Object.fromEntries(IDS.map(id => [id, client.merge(T, shapes.filter(g => g.properties.region === id)).coordinates]));
const lines = client.mesh(T, T.objects.c, (a, b) => a !== b && a.properties.region === b.properties.region).coordinates;
const large = Object.values(merged).flat().map(([ring]) => ring).filter(ring => area(ring) > 100000).flat();
const [x0, y0, x1, y1] = [Math.min, Math.max].flatMap(f => [0, 1].map(k => Math.round(f(...large.map(p => p[k])))));
const map = {
  width: WIDTH, height: HEIGHT,
  land: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },   // without the small islands far out, such as Hawaii
  regions: IDS.map(id => ({ id, d: drawAll(merged[id].flat()) })),
  borders: lines.map(l => draw(l, key(l[0]) === key(l.at(-1)))).join(''),
  // also the countries that are too small for this map: they have no shape, but a region
  countries: [...Map.groupBy(read('countries.json').parts, c => c.country)].map(([country, parts]) => {
    const regions = parts.map(c => c.region);   // Russia is in two, and French Guiana is part of France
    return {
      names: names(country),
      region: regions.includes('EUROPE') ? 'EUROPE' : regions[0],
      d: drawAll(client.merge(T, shapes.filter(g => g.properties.country === country)).coordinates.flat()),
    };
  }).filter(c => c.names.length).sort((a, b) => a.names[0].localeCompare(b.names[0], 'it')),   // two groups of rocks have no name
};
const list = a => '[\n' + a.map(x => '    ' + JSON.stringify(x)).join(',\n') + '\n  ]';
fs.writeFileSync(new URL('../../src/_data/worldmap.json', import.meta.url), `{\n  "width": ${WIDTH},\n  "height": ${HEIGHT},\n  "land": ${JSON.stringify(map.land)},\n  "regions": ${list(map.regions)},\n  "borders": ${JSON.stringify(map.borders)},\n  "countries": ${list(map.countries)}\n}\n`);

const size = text => Math.round(text.length / 1024) + ' KB', off = places.filter(p => !Object.values(merged).some(m => m.some(P => inside(p, P[0]))));
console.log(`the map ${size(map.regions.map(r => r.d).join('') + map.borders)}, ${map.countries.filter(c => c.d).length} of ${map.countries.length} countries ${size(map.countries.map(c => c.d).join(''))}; places that are not on land: ${off.length}`, off);
