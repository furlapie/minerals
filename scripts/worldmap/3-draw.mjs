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
const { places, parts } = read('rounded.json');
const area = r => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return Math.abs(a / 2); };
const inside = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };

/* ── One network of lines for all countries, so that neighbours share their border; then fewer points ── */
const features = parts.map(({ country, region, polygons }) => ({
  type: 'Feature', properties: { country, region },
  geometry: { type: 'MultiPolygon', coordinates: polygons.map(P => P.map(r => r.filter((p, i) => !i || p[0] !== r[i - 1][0] || p[1] !== r[i - 1][1])).filter(r => r.length > 3)).filter(P => P.length) }
}));
let T = presimplify(topology({ c: { type: 'FeatureCollection', features } }));
const near = (p, distance) => places.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < distance);
const italy = p => p[0] > 32300 - 2000 && p[0] < 33900 && p[1] > 6300 && p[1] < 9000;
for (const a of T.arcs) {
  const loop = a[0][0] === a.at(-1)[0] && a[0][1] === a.at(-1)[1];
  const island = loop ? Math.max(1, Math.min(40, 90000 / area(a))) : 1;   // a small island keeps its shape
  for (const p of a) if (p[2] < Infinity) p[2] *= island * (near(p, 60) ? 60 : near(p, 260) ? 10 : italy(p) ? 7 : 1);
}
T = simplify(T, DETAIL);
const { arcs } = T, shapes = T.objects.c.geometries;

/* ── Round corners, but not where three lines meet ── */
const key = p => p[0] + ',' + p[1], ends = new Map();
for (const a of arcs) { const s = key(a[0]), e = key(a.at(-1)); if (s !== e) for (const k of [s, e]) ends.set(k, (ends.get(k) || 0) + 1); }
const fixed = p => ends.get(key(p)) > 2;
const pair = (x, y) => Math.round(x) + (Math.round(y) < 0 ? '' : ' ') + Math.round(y);
function draw(points, closed) {
  let P = points.map(p => [p[0], p[1]]);
  if (closed) P = P.slice(0, -1);
  P = P.filter((p, i) => !i || key(p) !== key(P[i - 1]));
  while (closed && P.length > 1 && key(P[0]) === key(P.at(-1))) P.pop();
  const N = P.length;
  if (N < (closed ? 3 : 2)) return '';
  let path = '', at = null;
  const go = (command, ...to) => {
    if (command === 'M') path += 'M' + pair(...to[0]);
    else path += command + to.map(p => pair(Math.round(p[0]) - at[0], Math.round(p[1]) - at[1])).join(' ').replace(/ -/g, '-');
    at = to.at(-1).map(Math.round);
  };
  const towards = (p, q) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); return [d, t => [p[0] + (q[0] - p[0]) / d * t, p[1] + (q[1] - p[1]) / d * t]]; };
  P.forEach((p, i) => {
    if (fixed(p) || (!closed && (i === 0 || i === N - 1))) { go(at ? 'l' : 'M', p); return; }
    const [da, a] = towards(p, P[(i - 1 + N) % N]), [db, b] = towards(p, P[(i + 1) % N]), t = Math.min(RADIUS, da / 2, db / 2), start = a(t);
    if (!at) go('M', start); else if (Math.hypot(start[0] - at[0], start[1] - at[1]) > 1.5) go('l', start);
    go('q', p, b(t));
  });
  return path + (closed ? 'z' : '');
}
const drawAll = rings => rings.filter(r => area(r) > 1500 || near(r[0], 60)).map(r => draw(r, true)).join('');   // without crumbs

/* ── What a country is called in the dataset: its name in Italian, in English, and other ways to write it ── */
const CODE = {   // the abbreviated names of Natural Earth
  'United States of America': 'US', Turkey: 'TR', 'S. Sudan': 'SS', 'W. Sahara': 'EH', Macedonia: 'MK', Palestine: 'PS', 'Eq. Guinea': 'GQ',
  'Dominican Rep.': 'DO', 'Dem. Rep. Congo': 'CD', Congo: 'CG', 'Central African Rep.': 'CF', Myanmar: 'MM', 'Bosnia and Herz.': 'BA',
  'Cabo Verde': 'CV', 'Saint Helena': 'SH', 'Faeroe Is.': 'FO', 'Falkland Is.': 'FK', 'S. Geo. and the Is.': 'GS', 'Antigua and Barb.': 'AG',
  'British Virgin Is.': 'VG', 'U.S. Virgin Is.': 'VI', 'Cayman Is.': 'KY', 'Turks and Caicos Is.': 'TC', 'Saint Lucia': 'LC', 'St-Martin': 'MF',
  'St-Barthélemy': 'BL', 'St. Vin. and Gren.': 'VC', 'Marshall Is.': 'MH', 'N. Mariana Is.': 'MP', 'Solomon Is.': 'SB', 'Cook Is.': 'CK',
  'Pitcairn Is.': 'PN', 'Wallis and Futuna Is.': 'WF', 'Fr. Polynesia': 'PF', 'Fr. S. Antarctic Lands': 'TF', 'Heard I. and McDonald Is.': 'HM',
  'Br. Indian Ocean Ter.': 'IO'
};
const ALSO = { US: ['U.S.A.', 'USA', 'U.S.'], CD: ['RD Congo', 'Repubblica Democratica del Congo'], CG: ['Congo', 'Repubblica del Congo', 'Republic of the Congo'], DO: ['Repubblica Domenicana', 'Repubblica Dominicana'], MM: ['Myanmar', 'Birmania', 'Burma'], GB: ['Inghilterra', 'England', 'Scozia', 'Scotland', 'Galles', 'Wales'], CZ: ['Repubblica Ceca', 'Czech Republic'], NL: ['Olanda', 'Holland'], TH: ['Tailandia'], MY: ['Malesia'], KR: ['Corea', 'Korea'], AE: ['Emirati Arabi', 'Emirati', 'UAE'], AQ: ['Antartica'], TR: ['Turkey'] };
const italian = new Intl.DisplayNames('it', { type: 'region' }), english = new Intl.DisplayNames('en', { type: 'region' });
const plain = text => text.normalize('NFD').replace(/[\u0300-\u036f.'’]/g, '').replace(/&/g, 'and').toLowerCase(), codes = {};
for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) { const code = String.fromCharCode(a, b), name = english.of(code); if (name !== code && !['DD', 'CS', 'RH', 'YD', 'VD'].includes(code)) codes[plain(name)] ??= code; }
const names = country => { const code = CODE[country] || codes[plain(country)]; return code ? [...new Set([italian.of(code), english.of(code), ...(ALSO[code] || [])])] : []; };

const IDS = ['SOUTH_AMERICA', 'NORTH_AMERICA', 'OCEANIA', 'ANTARTICA', 'AFRICA', 'ASIA', 'EUROPE', 'IT'];   // like in regions.json
const merged = Object.fromEntries(IDS.map(id => [id, client.merge(T, shapes.filter(g => g.properties.region === id)).coordinates]));
const lines = client.mesh(T, T.objects.c, (a, b) => a !== b && a.properties.region === b.properties.region).coordinates;
const map = {
  width: WIDTH, height: HEIGHT,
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
fs.writeFileSync(new URL('../../src/_data/worldmap.json', import.meta.url), `{\n  "width": ${WIDTH},\n  "height": ${HEIGHT},\n  "regions": ${list(map.regions)},\n  "borders": ${JSON.stringify(map.borders)},\n  "countries": ${list(map.countries)}\n}\n`);

const size = text => Math.round(text.length / 1024) + ' KB', off = places.filter(p => !Object.values(merged).some(m => m.some(P => inside(p, P[0]))));
console.log(`the map ${size(map.regions.map(r => r.d).join('') + map.borders)}, ${map.countries.filter(c => c.d).length} of ${map.countries.length} countries ${size(map.countries.map(c => c.d).join(''))}; places that are not on land: ${off.length}`, off);
