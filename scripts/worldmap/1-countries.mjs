// The world map of the site, step 1 of 3: the countries of Natural Earth (public domain) as flat shapes.
//
// The map does not have to be drawn again when specimens or places change. If it ever is, from this folder:
//   npm install   and   pip install shapely
//   node 1-countries.mjs && python 2-round.py && node 3-draw.mjs
// The result is src/_data/worldmap.json. The steps pass their work on in work/, which is not in the repository.
import fs from 'fs';
import { createRequire } from 'module';
import * as client from 'topojson-client';
const require = createRequire(import.meta.url);
const yaml = require('js-yaml'), { EDGE, project } = require('../../lib/worldmap.js');
const R = Math.PI / 180;
const at = (longitude, latitude) => { const p = project(latitude, longitude); return [p.x, p.y]; };

/* ── Which region each country belongs to (geoscheme of the United Nations) ── */
const LIST = {
  AFRICA: 'Algeria|Angola|Benin|Botswana|Burkina Faso|Burundi|Cabo Verde|Cameroon|Central African Rep.|Chad|Comoros|Congo|Côte d\'Ivoire|Dem. Rep. Congo|Djibouti|Egypt|Eq. Guinea|Eritrea|Ethiopia|Gabon|Gambia|Ghana|Guinea|Guinea-Bissau|Kenya|Lesotho|Liberia|Libya|Madagascar|Malawi|Mali|Mauritania|Mauritius|Morocco|Mozambique|Namibia|Niger|Nigeria|Rwanda|S. Sudan|Saint Helena|Senegal|Seychelles|Sierra Leone|Somalia|Somaliland|South Africa|Sudan|São Tomé and Principe|Tanzania|Togo|Tunisia|Uganda|W. Sahara|Zambia|Zimbabwe|eSwatini',
  ASIA: 'Afghanistan|Armenia|Azerbaijan|Bahrain|Bangladesh|Bhutan|Brunei|Cambodia|China|Cyprus|Georgia|Hong Kong|India|Indonesia|Iran|Iraq|Israel|Japan|Jordan|Kazakhstan|Kuwait|Kyrgyzstan|Laos|Lebanon|Macao|Malaysia|Maldives|Mongolia|Myanmar|N. Cyprus|Nepal|North Korea|Oman|Pakistan|Palestine|Philippines|Qatar|Saudi Arabia|Siachen Glacier|Singapore|South Korea|Sri Lanka|Syria|Taiwan|Tajikistan|Thailand|Timor-Leste|Turkey|Turkmenistan|United Arab Emirates|Uzbekistan|Vietnam|Yemen|Br. Indian Ocean Ter.|Indian Ocean Ter.',
  EUROPE: 'Albania|Andorra|Austria|Belarus|Belgium|Bosnia and Herz.|Bulgaria|Croatia|Czechia|Denmark|Estonia|Faeroe Is.|Finland|France|Germany|Greece|Guernsey|Hungary|Iceland|Ireland|Isle of Man|Jersey|Kosovo|Latvia|Liechtenstein|Lithuania|Luxembourg|Macedonia|Malta|Moldova|Monaco|Montenegro|Netherlands|Norway|Poland|Portugal|Romania|Russia|Serbia|Slovakia|Slovenia|Spain|Sweden|Switzerland|Ukraine|United Kingdom|Åland',
  IT: 'Italy|San Marino|Vatican',
  NORTH_AMERICA: 'Anguilla|Antigua and Barb.|Aruba|Bahamas|Barbados|Belize|Bermuda|British Virgin Is.|Canada|Cayman Is.|Costa Rica|Cuba|Curaçao|Dominica|Dominican Rep.|El Salvador|Greenland|Grenada|Guatemala|Haiti|Honduras|Jamaica|Mexico|Montserrat|Nicaragua|Panama|Puerto Rico|Saint Lucia|Sint Maarten|St-Barthélemy|St-Martin|St. Kitts and Nevis|St. Pierre and Miquelon|St. Vin. and Gren.|Trinidad and Tobago|Turks and Caicos Is.|U.S. Virgin Is.|United States of America',
  SOUTH_AMERICA: 'Argentina|Bolivia|Brazil|Chile|Colombia|Ecuador|Falkland Is.|Guyana|Paraguay|Peru|Suriname|Uruguay|Venezuela|S. Geo. and the Is.',
  OCEANIA: 'American Samoa|Ashmore and Cartier Is.|Australia|Cook Is.|Fiji|Fr. Polynesia|Guam|Kiribati|Marshall Is.|Micronesia|N. Mariana Is.|Nauru|New Caledonia|New Zealand|Niue|Norfolk Island|Palau|Papua New Guinea|Pitcairn Is.|Samoa|Solomon Is.|Tonga|Vanuatu|Wallis and Futuna Is.',
  ANTARTICA: 'Antarctica|Fr. S. Antarctic Lands|Heard I. and McDonald Is.' };
const regionOf = Object.fromEntries(Object.entries(LIST).flatMap(([id, t]) => t.split('|').map(n => [n, id])));
const SAME = { 'San Marino': 'Italy', Vatican: 'Italy', Monaco: 'France', 'N. Cyprus': 'Cyprus', Somaliland: 'Somalia', 'Hong Kong': 'China', Macao: 'China', 'Siachen Glacier': 'India', Åland: 'Finland' };   // tiny or disputed parts: one shape

/* ── Countries as flat polygons ── */
const W = JSON.parse(fs.readFileSync(new URL('./node_modules/world-atlas/countries-50m.json', import.meta.url)));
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
for (const f of client.feature(W, W.objects.countries).features) {
  const name = SAME[f.properties.name] || f.properties.name, region = regionOf[name]; if (!region) { console.log('no region:', name); continue; } if (name === 'Antarctica') continue;
  for (const P of (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map(P => P.map(unwrap))) {
    const lons = P[0].map(p => p[0]), mean = (Math.min(...lons) + Math.max(...lons)) / 2, lat = P[0].reduce((s, p) => s + p[1], 0) / P[0].length;
    const shift = r => mean < EDGE ? r.map(([x, y]) => [x + 360, y]) : r;   // east of the Bering Strait
    let id = region; if (name === 'France' && lat < 10) id = mean < -40 ? 'SOUTH_AMERICA' : 'AFRICA'; else if (name === 'France' && mean < -40) id = 'NORTH_AMERICA'; else if (name === 'Netherlands' && mean < -40) id = 'NORTH_AMERICA';
    if (name === 'Russia') {
      if (P[0].length > 2000) { const [west, east] = splitRussia(P[0]); add(name, 'EUROPE', [west, ...P.slice(1)].map(flat)); add(name, 'ASIA', [east].map(flat)); continue; }
      id = mean > 0 && (mean < 60 || (lat > 70 && mean < 64)) ? 'EUROPE' : 'ASIA';
    }
    add(name, id, P.map(shift).map(flat));
  }
}
// Antarctica: Natural Earth closes it along 180° and the pole. Here it is closed along the edge of the map
{ const f = client.feature(W, W.objects.countries).features.find(f => f.properties.name === 'Antarctica');
  for (const P of f.geometry.coordinates) { if (P.length < 2) { add('Antarctica', 'ANTARTICA', P.map(unwrap).map(flat)); continue; }
    let coast = P[1].slice(0, -1); const i = coast.findLastIndex((p, k) => p[0] < EDGE && k < coast.length / 2) + 1; coast = [...coast.slice(i), ...coast.slice(0, i).map(([x, y]) => [x + 360, y])];   // from west to east
    const edge = []; for (let la = coast.at(-1)[1]; la > -90; la -= 1.5) edge.push([EDGE + 360, la]); for (let la = -90; la < coast[0][1]; la += 1.5) edge.push([EDGE, la]);
    add('Antarctica', 'ANTARTICA', [flat([...coast, ...edge, coast[0]])]); } }

// The known places: the coast next to them stays exact in the next steps
const places = Object.values(yaml.load(fs.readFileSync(new URL('../../src/_data/places.yml', import.meta.url), 'utf8')).place)
  .map(text => { const [latitude, longitude] = text.split(', ').map(Number); return at(longitude, latitude); });

fs.mkdirSync(new URL('./work/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('./work/countries.json', import.meta.url), JSON.stringify({ places, parts: [...parts.values()] }));
console.log(parts.size, 'countries or parts', [...parts.values()].reduce((n, p) => n + p.polygons.length, 0), 'polygons');
