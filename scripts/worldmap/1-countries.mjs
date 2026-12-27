// The world map of the site, step 1 of 3: the countries of Natural Earth (public domain) as flat shapes.
//
// The map does not have to be drawn again when specimens or places change. If it ever is, from this folder:
//   npm install   and   pip install shapely
//   node 1-countries.mjs && python 2-round.py && node 3-draw.mjs
// The result is src/_data/worldmap.json. After it, 4-italy.py draws the regions of Italy again.
// The steps pass their work on in work/, which is not in the repository.
import fs from 'fs';
import { createRequire } from 'module';
import * as client from 'topojson-client';
const require = createRequire(import.meta.url);
const yaml = require('js-yaml'), { EDGE, SCALE, project } = require('../../lib/worldmap.js');
const R = Math.PI / 180;
const at = (longitude, latitude) => { const p = project(latitude, longitude); return [p.x, p.y]; };

/* ── Which region each country belongs to (geoscheme of the United Nations) ── */
const LIST = {
  AFRICA: 'Algeria|Angola|Benin|Botswana|Burkina Faso|Burundi|Cabo Verde|Cameroon|Central African Rep.|Chad|Comoros|Congo|Côte d\'Ivoire|Dem. Rep. Congo|Djibouti|Egypt|Eq. Guinea|Eritrea|Ethiopia|Gabon|Gambia|Ghana|Guinea|Guinea-Bissau|Kenya|Lesotho|Liberia|Libya|Madagascar|Malawi|Mali|Mauritania|Mauritius|Morocco|Mozambique|Namibia|Niger|Nigeria|Rwanda|S. Sudan|Saint Helena|Senegal|Seychelles|Sierra Leone|Somalia|Somaliland|South Africa|Sudan|São Tomé and Principe|Tanzania|Togo|Tunisia|Uganda|W. Sahara|Zambia|Zimbabwe|eSwatini',
  ASIA: 'Afghanistan|Armenia|Azerbaijan|Bahrain|Bangladesh|Bhutan|Brunei|Cambodia|China|Cyprus|Georgia|Hong Kong|India|Indonesia|Iran|Iraq|Israel|Japan|Jordan|Kazakhstan|Kuwait|Kyrgyzstan|Laos|Lebanon|Macao|Malaysia|Maldives|Mongolia|Myanmar|N. Cyprus|Nepal|North Korea|Oman|Pakistan|Palestine|Philippines|Qatar|Saudi Arabia|Siachen Glacier|Singapore|South Korea|Sri Lanka|Syria|Taiwan|Tajikistan|Thailand|Timor-Leste|Turkey|Turkmenistan|United Arab Emirates|Uzbekistan|Vietnam|Yemen|Br. Indian Ocean Ter.|Indian Ocean Ter.',
  EUROPE: 'Albania|Austria|Belarus|Belgium|Bosnia and Herz.|Bulgaria|Croatia|Czechia|Denmark|Estonia|Faeroe Is.|Finland|France|Germany|Greece|Guernsey|Hungary|Iceland|Ireland|Isle of Man|Jersey|Kosovo|Latvia|Lithuania|Luxembourg|Macedonia|Malta|Moldova|Monaco|Montenegro|Netherlands|Norway|Poland|Portugal|Romania|Russia|Serbia|Slovakia|Slovenia|Spain|Sweden|Switzerland|Ukraine|United Kingdom|Åland',
  IT: 'Italy|San Marino|Vatican',
  NORTH_AMERICA: 'Anguilla|Antigua and Barb.|Aruba|Bahamas|Barbados|Belize|Bermuda|British Virgin Is.|Canada|Cayman Is.|Costa Rica|Cuba|Curaçao|Dominica|Dominican Rep.|El Salvador|Greenland|Grenada|Guatemala|Haiti|Honduras|Jamaica|Mexico|Montserrat|Nicaragua|Panama|Puerto Rico|Saint Lucia|Sint Maarten|St-Barthélemy|St-Martin|St. Kitts and Nevis|St. Pierre and Miquelon|St. Vin. and Gren.|Trinidad and Tobago|Turks and Caicos Is.|U.S. Virgin Is.|United States of America',
  SOUTH_AMERICA: 'Argentina|Bolivia|Brazil|Chile|Colombia|Ecuador|Falkland Is.|Guyana|Paraguay|Peru|Suriname|Uruguay|Venezuela|S. Geo. and the Is.',
  OCEANIA: 'American Samoa|Ashmore and Cartier Is.|Australia|Cook Is.|Fiji|Fr. Polynesia|Guam|Kiribati|Marshall Is.|Micronesia|N. Mariana Is.|Nauru|New Caledonia|New Zealand|Niue|Norfolk Island|Palau|Papua New Guinea|Pitcairn Is.|Samoa|Solomon Is.|Tonga|Vanuatu|Wallis and Futuna Is.',
  ANTARTICA: 'Antarctica|Fr. S. Antarctic Lands|Heard I. and McDonald Is.' };
const regionOf = Object.fromEntries(Object.entries(LIST).flatMap(([id, t]) => t.split('|').map(n => [n, id])));
const SAME = { 'San Marino': 'Italy', Vatican: 'Italy', Monaco: 'France', Andorra: 'Spain', Liechtenstein: 'Switzerland', 'N. Cyprus': 'Cyprus', Somaliland: 'Somalia', 'Hong Kong': 'China', Macao: 'China', 'Siachen Glacier': 'India', Åland: 'Finland' };   // tiny or disputed parts: one shape

/* ── Countries as flat polygons ── */
const atlas = scale => JSON.parse(fs.readFileSync(new URL('./node_modules/world-atlas/countries-' + scale + '.json', import.meta.url)));
const W = atlas('50m');
const unwrap = r => { let k = 0; return r.map(([x, y], i) => { if (i) { const d = x - r[i - 1][0]; if (d > 180) k -= 360; else if (d < -180) k += 360; } return [x + k, y]; }); };   // a country on both sides of 180°
const flat = ring => { const o = []; for (const p of ring) { const q = at(...p).map(Math.round), l = o.at(-1); if (!l || l[0] !== q[0] || l[1] !== q[1]) o.push(q); } return o; };
const parts = new Map(), add = (country, region, P) => { const k = country + '|' + region; if (!parts.has(k)) parts.set(k, { country, region, polygons: [] }); parts.get(k).polygons.push(P); };
// The Urals, from the Kara Sea to the border with Kazakhstan: Russia is drawn in two continents, as now
const URALS = [[66.2, 68.3], [64.4, 66.7], [60.1, 65.0], [59.2, 63.4], [59.4, 61.8], [59.4, 60.2], [59.3, 58.8], [60.0, 56.9], [59.9, 55.3], [58.8, 54.3], [59.0, 53.0]];
function splitRussia(ring) {
  const near = (lon, lat) => { let b = 0, d = 1e9; ring.forEach(([x, y], i) => { const k = ((x - lon) * Math.cos(lat * R)) ** 2 + (y - lat) ** 2; if (k < d) { d = k; b = i; } }); return b; };
  let a = near(66.9, 69.0), b = near(58.6, 51.05); const open = ring.slice(0, -1), [i, j] = a < b ? [a, b] : [b, a], cut = a < b ? URALS : [...URALS].reverse();
  const one = [...open.slice(i, j + 1), ...[...cut].reverse(), open[i]], two = [...open.slice(j), ...open.slice(0, i + 1), ...cut, open[j]];
  const mean = r => r.reduce((s, p) => s + (p[0] < -90 ? p[0] + 360 : p[0]), 0) / r.length; return mean(one) < mean(two) ? [one, two] : [two, one];
}

// Natural Earth draws who controls a territory. Crimea and Western Sahara have the borders of the United Nations here
const half = (ring, parallel, north) => ring.flatMap((p, i) => {   // the part of a shape on one side of a parallel
  const q = ring[(i + 1) % ring.length], [a, b] = [p, q].map(([, y]) => north ? y >= parallel : y <= parallel);
  return [...(a ? [p] : []), ...(a !== b ? [[p[0] + (q[0] - p[0]) * (parallel - p[1]) / (q[1] - p[1]), parallel]] : [])];
}).concat([ring.find(([, y]) => north ? y >= parallel : y <= parallel)]);

// Elba after a satellite picture, because the data has neither its gulfs nor its southern capes
const ELBA = `
  10.101 42.786, 10.099 42.773, 10.103 42.756, 10.128 42.735, 10.145 42.731, 10.15 42.724, 10.157 42.725, 10.161 42.732, 10.179 42.735, 10.204 42.733,
  10.224 42.729, 10.239 42.724, 10.244 42.727, 10.239 42.737, 10.242 42.747, 10.251 42.749, 10.272 42.742, 10.278 42.734, 10.287 42.733, 10.292 42.739,
  10.292 42.749, 10.302 42.755, 10.311 42.754, 10.316 42.748, 10.316 42.737, 10.321 42.732, 10.327 42.735, 10.329 42.745, 10.327 42.755, 10.337 42.762,
  10.352 42.761, 10.367 42.753, 10.37 42.738, 10.38 42.723, 10.39 42.712, 10.406 42.709, 10.42 42.711, 10.428 42.705, 10.436 42.71, 10.441 42.724,
  10.432 42.733, 10.427 42.743, 10.402 42.754, 10.398 42.76, 10.426 42.772, 10.44 42.774, 10.443 42.8, 10.436 42.81, 10.434 42.821, 10.444 42.847,
  10.441 42.857, 10.423 42.876, 10.416 42.876, 10.41 42.869, 10.398 42.862, 10.382 42.828, 10.368 42.816, 10.362 42.805, 10.353 42.8, 10.339 42.798,
  10.329 42.801, 10.326 42.808, 10.338 42.813, 10.339 42.819, 10.33 42.824, 10.298 42.821, 10.284 42.824, 10.272 42.83, 10.264 42.828, 10.272 42.809,
  10.267 42.8, 10.252 42.797, 10.246 42.79, 10.236 42.789, 10.224 42.793, 10.202 42.808, 10.154 42.811, 10.136 42.809, 10.12 42.802, 10.108 42.795`.split(',').map(p => p.trim().split(' ').map(Number));

// The known places, and the small islands that some of them are on. These come from the more detailed data, with the
// proportions that they really have: the projection makes everything in Italy a third wider than it is
const places = Object.values(yaml.load(fs.readFileSync(new URL('../../src/_data/places.yml', import.meta.url), 'utf8')).place).map(text => text.split(', ').map(Number));
const shoelace = r => Math.abs(r.reduce((a, [x, y], i) => a + r.at(i - 1)[0] * y - x * r.at(i - 1)[1], 0) / 2);
const inside = ([x, y], r) => r.reduce((c, [x1, y1], i) => { const [x0, y0] = r.at(i - 1); return (y1 > y) !== (y0 > y) && x < (x0 - x1) * (y - y1) / (y0 - y1) + x1 ? !c : c; }, false);
const fine = client.feature(atlas('10m'), atlas('10m').objects.countries).features
  .flatMap(f => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map(([ring]) => ({ country: f.properties.name, ring, size: shoelace(ring.map(p => at(...p))) })));
const islands = places.map(([latitude, longitude]) => {
  const here = [longitude, latitude], away = r => Math.min(...r.map(([x, y]) => Math.hypot((x - longitude) * Math.cos(latitude * R), y - latitude)));
  if (fine.some(f => f.size > 60000 && inside(here, f.ring))) return null;
  const { country, ring } = fine.filter(f => f.size < 60000).sort((a, b) => away(a.ring) - away(b.ring))[0], [x0, y0] = at(...here);
  const box = [0, 1].flatMap(k => [Math.min, Math.max].map(f => f(...ring.map(p => p[k]))));
  return { country, box, ring: (inside(here, ELBA) ? [...ELBA, ELBA[0]] : ring).map(([x, y]) => [x0 + (x - longitude) * Math.cos(latitude * R) * R * SCALE, y0 - (y - latitude) * R * SCALE].map(n => Math.round(n * 10) / 10)) };
}).filter(Boolean);
const isIsland = (country, ring) => islands.some(({ country: c, box: [x0, x1, y0, y1] }) => c === country && ring.every(([x, y]) => x > x0 - .1 && x < x1 + .1 && y > y0 - .1 && y < y1 + .1));

for (const f of client.feature(W, W.objects.countries).features) {
  const name = SAME[f.properties.name] || f.properties.name, region = regionOf[name]; if (!region) { console.log('no region:', name); continue; } if (name === 'Antarctica') continue;
  for (const P of (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map(P => P.map(unwrap))) {
    const lons = P[0].map(p => p[0]), mean = (Math.min(...lons) + Math.max(...lons)) / 2, lat = P[0].reduce((s, p) => s + p[1], 0) / P[0].length;
    const shift = r => mean < EDGE ? r.map(([x, y]) => [x + 360, y]) : r;   // east of the Bering Strait
    if (isIsland(name, P[0])) continue;
    let id = region; if (name === 'France' && lat < 10) id = mean < -40 ? 'SOUTH_AMERICA' : 'AFRICA'; else if (name === 'France' && mean < -40) id = 'NORTH_AMERICA'; else if (name === 'Netherlands' && mean < -40) id = 'NORTH_AMERICA';
    if (name === 'Russia') {
      if (P[0].length > 2000) { const [west, east] = splitRussia(P[0]); add(name, 'EUROPE', [west, ...P.slice(1)].map(flat)); add(name, 'ASIA', [east].map(flat)); continue; }
      id = mean > 0 && (mean < 60 || (lat > 70 && mean < 64)) ? 'EUROPE' : 'ASIA';
      if (mean > 32 && mean < 37 && lat > 44 && lat < 47) { add('Ukraine', 'EUROPE', P.map(flat)); continue; }   // Crimea
    }
    if (name === 'Morocco') { add(name, id, [flat(half(P[0], 27.667, true))]); add('W. Sahara', id, [flat(half(P[0], 27.667, false))]); continue; }
    add(name, id, P.map(shift).map(flat));
  }
}
// Antarctica: Natural Earth closes it along 180° and the pole. Here it is closed along the edge of the map
{ const f = client.feature(W, W.objects.countries).features.find(f => f.properties.name === 'Antarctica');
  for (const P of f.geometry.coordinates) { if (P.length < 2) { add('Antarctica', 'ANTARTICA', P.map(unwrap).map(flat)); continue; }
    let coast = P[1].slice(0, -1); const i = coast.findLastIndex((p, k) => p[0] < EDGE && k < coast.length / 2) + 1; coast = [...coast.slice(i), ...coast.slice(0, i).map(([x, y]) => [x + 360, y])];   // from west to east
    const edge = []; for (let la = coast.at(-1)[1]; la > -90; la -= 1.5) edge.push([EDGE + 360, la]); for (let la = -90; la < coast[0][1]; la += 1.5) edge.push([EDGE, la]);
    add('Antarctica', 'ANTARTICA', [flat([...coast, ...edge, coast[0]])]); } }

for (const { country, ring } of islands) add(country, regionOf[country], [ring]);
for (const [name, neighbour] of Object.entries(SAME)) parts.set(name, { country: name, region: regionOf[neighbour], polygons: [] });   // no shape of its own, but a name and a region
add('Brazil', 'SOUTH_AMERICA', [flat([[-51.2, -.6], [-49.4, -.9], [-49.4, -1.9], [-51.2, -1.9], [-51.2, -.6]])]);   // Marajó, in the mouth of the Amazon, is drawn with the coast

/* ── Where the map has more detail than elsewhere: from latitude and longitude, to latitude and longitude ── */
const zone = (la0, lo0, la1, lo1, rest) => { const c = [at(lo0, la0), at(lo1, la0), at(lo0, la1), at(lo1, la1)], x = c.map(p => p[0]), y = c.map(p => p[1]); return { box: [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)].map(Math.round), ...rest }; };
const zones = [
  zone(41.3, 8.4, 43.1, 9.7, { region: 'EUROPE', open: 4, close: 12, detail: 110 }),   // Corsica, with its long cape in the north
  zone(38.8, 7.9, 41.3, 9.9, { region: 'IT', open: 12, close: 18, detail: 40 }),       // Sardinia
  zone(63, -25, 67, -13, { region: 'EUROPE', open: 14, close: 16, detail: 14 }),       // Iceland, with its fjords in the west
  zone(17.4, -74.8, 20.2, -68.1, { region: 'NORTH_AMERICA', open: 16, close: 30, detail: 12 }),   // Haiti and the Dominican Republic
  zone(36, 6.4, 47.2, 18.6, { region: 'IT', open: 30, close: 90, detail: 7 }),   // most specimens come from there: its boot stays complete
  zone(49.5, -11, 61, 2.2, { open: 24, close: 34, detail: 9 }),                  // the British Isles are all capes and bays
  zone(34, -12, 72, 42, { region: 'EUROPE', open: 45, close: 45, detail: 2.5 }),
  zone(38.5, 68.5, 42, 74.5, { detail: .3 }),                                    // the tangle of borders in the Fergana valley
];

fs.mkdirSync(new URL('./work/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('./work/countries.json', import.meta.url), JSON.stringify({ places: places.map(([latitude, longitude]) => at(longitude, latitude)), zones, parts: [...parts.values()] }));
console.log(parts.size, 'countries or parts', [...parts.values()].reduce((n, p) => n + p.polygons.length, 0), 'polygons; small islands with a place:', islands.length);
