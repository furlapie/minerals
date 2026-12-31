// Shared helpers for reading the collection. Used by eleventy.config.js (as
// template filters) and by lib/catalogs.js (the figures of each collection), so
// every page counts and groups the specimens in the same way.

const fs = require("fs");
const path = require("path");
const yaml = require("js-yaml");
const { project } = require("./worldmap");

const DATA = path.join(__dirname, "..", "src", "_data");
const readFile = file => fs.readFileSync(path.join(DATA, file), "utf8");
const readJson = file => JSON.parse(readFile(file));
const readYaml = file => yaml.load(readFile(file));
const hasFile = file => fs.existsSync(path.join(DATA, file));

const palette = readJson("palette.json");
const regions = readJson("regions.json");
const worldmap = readJson("worldmap.json");
const italy = readJson("italy.json");

/* "Pirite, Quarzo" and "Pirite,Quarzo" both give ["Pirite", "Quarzo"].
   Empty places are kept, because main, habit and mohs line up by position. */
function splitList(value) {
  const text = String(value ?? "").trim();
  return text ? text.split(",").map(part => part.trim()) : [];
}

function colorName(hex) {
  const color = palette.find(c => c.hex === String(hex).toUpperCase());
  return color ? color.name : hex;
}

/* CSS background for a list of colors: one flat color, or a gradient with a flat
   part around each of them. `alpha` ("26" = 15%) makes them see-through. */
function swatch(colors, alpha = "") {
  const list = (colors || []).map(hex => hex + alpha);
  if (list.length < 2) return list[0] || "";
  const flat = Math.round(20 / list.length);
  const stops = list.map((color, i) => {
    const at = (100 * i) / (list.length - 1);
    return `${color} ${Math.max(0, at - flat)}% ${Math.min(100, at + flat)}%`;
  });
  return `linear-gradient(90deg, ${stops.join(", ")})`;
}

/* CSS background for a column made of one slice per color, from the bottom up. */
function stack(colors) {
  const edge = i => round((i / colors.length) * 100, 2);
  return `linear-gradient(to top, ${colors.map((color, i) => `${color} ${edge(i)}% ${edge(i + 1)}%`).join(", ")})`;
}

/* ── Where a specimen lies ───────────────────────────────────────────────
   A box with a number is written "B7", a box with a letter "A". A collection does not need shelves, or boxes. */
const boxName = box => (typeof box === "number" ? `B${box}` : String(box));

/* Numbers in order, before texts: 2, 10, "A", "B" */
const collator = new Intl.Collator("it", { numeric: true });
const naturalOrder = (a, b) => (typeof a === "string") - (typeof b === "string") || collator.compare(a, b);

/* What stands before the number of a specimen: "S1 · B7 ", "A " or nothing */
function placeOf({ shelf, box }) {
  const parts = [shelf && `S${shelf}`, (box || box === 0) && boxName(box)].filter(Boolean);
  return parts.length ? parts.join(" · ") + " " : "";
}

/* ── Where a specimen comes from ─────────────────────────────────────────
   from_where is free text that ends with the country ("Lago Blu, VdA, Italia"). worldmap.json knows every country by
   its names in Italian and in English, and the region it belongs to. places.yml has the point of the origin. */
const plain = text => String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const countries = new Map(worldmap.countries.flatMap(country => country.names.map(name => [plain(name), country])));
const URALS = 60;   // east of this longitude Russia is in Asia

/* { country, region: { id, name }, kind, x, y }, or null for a text that is not on the map. `kind` is "place", or "region" or
   "country" if nothing more exact is known; without a point there are no kind, x and y. */
function originOf(fromWhere, places) {
  const country = String(fromWhere ?? "").split(",").pop().trim();
  const known = countries.get(plain(country));
  const kind = Object.keys(places).find(key => places[key] && places[key][fromWhere]);
  const [latitude, longitude] = kind ? places[kind][fromWhere].split(",").map(Number) : [];

  const id = known && known.region === "EUROPE" && longitude > URALS ? "ASIA" : known && known.region;
  const region = regions.find(r => (known ? r.id === id : plain(r.name) === plain(country)));   // "Africa" alone is fine too
  if (!region && !kind) return null;

  const at = kind ? project(latitude, longitude) : {};
  return { country, region, ...(kind && { kind, x: round(at.x, 1), y: round(at.y, 1) }) };
}

/* The 3D model derive.py found for one mineral of a specimen, if any. */
function modelFile(specimen, main, habit) {
  const model = (specimen.models || []).find(m => m.main === main && m.habit === habit);
  return model ? model.file : "";
}

/* ── Hardness on the Mohs scale ──────────────────────────────────────────
   The usual hardness of a mineral is `proprieta.durezza` in minerali.yml, that of a
   material `mohs` in materiali.yaml. A specimen can have its own in `mohs`, with one value
   for each mineral in `main`, in the same order: "6-6.5, 7" for "Pirite, Quarzo". An empty
   place takes the usual value; "?" means that it is not known. What is listed in
   materiali.yaml is not one mineral, so its hardness is approximate. */

/* From the lowest to the highest number in the text, without what is between brackets:
   "4,5–5 lungo l'asse, 6–7 in senso trasversale" gives [4.5, 7] */
function mohsRange(text) {
  const numbers = String(text || "").replace(/\([^)]*\)/g, "").match(/\d+(?:[.,]\d+)?/g) || [];
  const values = numbers.map(n => Number(n.replace(",", ".")));
  return [Math.min(...values), Math.max(...values)];
}

function hardnessOf(specimen, minerals = {}, materials = {}) {
  const own = splitList(specimen.mohs);
  return splitList(specimen.main).map((mineral, i) => {
    const usual = minerals[mineral] ? minerals[mineral].proprieta?.durezza : materials[mineral]?.mohs;
    const [low, high] = mohsRange(own[i] || usual);
    if (!(low >= 1 && high <= 10 && low <= high)) return null;   // no number: Infinity and -Infinity
    const approximate = !minerals[mineral];
    return {
      mineral,
      low,
      high,
      middle: (low + high) / 2,
      approximate,
      text: (approximate ? "≈ " : "") + (low === high ? low : `${low}–${high}`),
    };
  }).filter(Boolean);
}

/* ── Homepage figures ──────────────────────────────────────────────────── */
const sum = (list, key) => list.reduce((total, s) => total + (Number(s[key]) || 0), 0);
const round = (n, digits) => Math.round(n * 10 ** digits) / 10 ** digits;

function countSpecies(specimens) {
  const names = specimens.flatMap(s => splitList(s.main)).filter(Boolean).map(n => n.toLowerCase());
  return new Set(names).size;
}

/* `share` is this group's part of the group it belongs to, from 0 to 1. */
function figures(specimens, whole = specimens.length) {
  return {
    count: specimens.length,
    share: whole ? round(specimens.length / whole, 4) : 0,
    species: countSpecies(specimens),
    pieces: sum(specimens, "quantity"),
    kg: round(sum(specimens, "weight_g") / 1000, 2).toFixed(2),
    price: round(sum(specimens, "price"), 2),
  };
}

function groupBy(list, key) {
  const groups = new Map();
  for (const item of list) {
    if (!groups.has(item[key])) groups.set(item[key], []);
    groups.get(item[key]).push(item);
  }
  return [...groups.entries()].sort((a, b) => a[0] - b[0] || 0);   // numbers in order, names as they come
}

/* What the door of a shelf without boxes opens on in Explore: its most frequent shapes. Each is shown as the specimen
   that has this shape only, if there is one, with the highest tier and then the largest weight. */
function showcase(specimens, count = 6) {
  const fileNames = [...new Set(specimens.flatMap(s => (s.models || []).map(m => m.file)))];
  return fileNames
    .map(file => {
      const [best, ...others] = specimens
        .filter(s => s.models.some(m => m.file === file))
        .sort((a, b) => (a.models.length > 1) - (b.models.length > 1) || b.tier - a.tier || b.weight_g - a.weight_g);
      return { file, best, count: others.length + 1 };
    })
    .sort((a, b) => b.count - a.count || b.best.tier - a.best.tier || b.best.weight_g - a.best.weight_g)
    .slice(0, count)
    .map(({ file, best }) => ({ file, ...linkTo(best), habit: best.models.find(m => m.file === file).habit, colors: best.colors }));
}

/* The bar chart of the homepage. A column is { name, label, query, count }: its name in the text above the chart, its
   label below it, and the filter of the catalog that finds its specimens. */
function buildBars(columns, texts) {
  const total = columns.reduce((n, c) => n + c.count, 0), max = Math.max(...columns.map(c => c.count));
  return {
    ...texts,
    columns: columns.map(c => ({ ...c, height: round(c.count / max, 4) })),
    total,
    max,
    middle: Math.round(max / 2),
    best: columns.find(c => c.count === max).name,
    average: round(total / columns.filter(c => c.count).length, 1),
    // The label of the average line goes above the lowest column, where nothing is in its way
    lowest: columns.reduce((low, c, i) => (c.count < columns[low].count ? i : low), 0),
  };
}

/* One column per year, from the first acquisition to today. */
function countYears(specimens) {
  const acquired = specimens.map(s => Number(s.date_acquired)).filter(year => year > 0);
  if (!acquired.length) return null;

  const columns = [];
  const last = Math.max(new Date().getFullYear(), ...acquired);
  for (let year = Math.min(...acquired); year <= last; year++) {
    columns.push({ name: year, label: `'${String(year).slice(2)}`, query: `year=${year}`, count: acquired.filter(y => y === year).length });
  }
  return buildBars(columns, { title: "By year", counted: "acquired", largest: "best year" });
}

/* The same chart for a collection without dates: one column per box. */
function countBoxes(boxes) {
  if (boxes.length < 2) return null;
  const columns = boxes.map(({ box, name, count }) => ({ name, label: String(box), query: `locate=${encodeURIComponent(name)}`, count }));
  return buildBars(columns, { title: "By box", counted: "specimens", largest: "largest box" });
}

/* The Mohs chart: one column for each hardness, in steps of a quarter. A range such as 3.5-4 stands at
   its middle. Each mineral of each specimen is one chip. In a column the most common mineral comes first,
   and its specimens go by color. */
function buildHardness(specimens, scale, minerals, materials) {
  const found = specimens
    .flatMap(s => hardnessOf(s, minerals, materials).map(h => ({ ...h, specimen: s, at: Math.round(h.middle * 4) / 4 })))
    .sort((a, b) => a.middle - b.middle);
  if (!found.length) return null;

  const colorRank = h => palette.findIndex(c => c.hex === (h.specimen.colors || [])[0]);
  const columns = groupBy(found, "at").map(([at, inColumn]) => {
    const groups = groupBy(inColumn, "mineral").sort((a, b) => b[1].length - a[1].length);
    return {
      at,
      minerals: groups.map(([name, [{ text, low, high }, ...others]]) => ({ name, text, low, high, count: others.length + 1 })),
      chips: groups
        .flatMap(([, list]) => list.sort((a, b) => colorRank(a) - colorRank(b)))
        .map(({ specimen: { slug, name, colors } }) => ({ slug, name, color: (colors || [])[0] || "#8C8C8C" })),
    };
  });

  const zones = scale.scratchedBy.map(({ name, upTo }, i, all) => {
    const from = i ? all[i - 1].upTo : 0;
    return { name, from, upTo, count: found.filter(h => h.at > from && h.at <= upTo).length };
  });
  const largest = Math.max(1, ...zones.map(z => z.count));

  // A real mineral is a better example of soft or hard than a rock, whose value is approximate
  const single = found.some(h => !h.approximate) ? found.filter(h => !h.approximate) : found;
  const owned = new Set(found.map(h => h.mineral));

  return {
    count: found.length,
    softest: single[0],
    hardest: single[single.length - 1],
    // what home.js and mohs-3d.js draw
    chart: {
      columns,
      tallest: Math.max(...columns.map(c => c.chips.length)),
      scale: scale.minerals.map((name, i) => ({ degree: i + 1, name, owned: owned.has(name) })),
      zones: zones.map(z => ({ ...z, share: round(z.count / largest, 4) })),
    },
  };
}

/* What the world map shows: how many specimens there are in each region and country, and one pin for each origin.
   A country that is a region by itself (Italy) is only among the regions. */
function buildMap(specimens, places) {
  const origins = groupBy(specimens, "from_where")
    .map(([name, list]) => ({ name, count: list.length, ...originOf(name, places) }))
    .sort((a, b) => b.count - a.count);
  const count = (key, value) => sum(origins.filter(o => o[key] === value), "count");

  const inRegions = regions
    .map(region => ({ ...region, count: count("region", region) }))
    .sort((a, b) => b.count - a.count);
  const names = [...new Set(origins.filter(o => o.region).map(o => o.country))];

  return {
    regions: inRegions.map(r => ({ ...r, share: round(r.count / Math.max(1, inRegions[0].count), 4) })),
    countries: names
      .map(name => ({ name, count: count("country", name), known: countries.get(plain(name)) }))
      .filter(({ known }) => known && known.d && !regions.some(r => known.names.includes(r.name)))
      .map(({ name, count, known }) => ({ name, count, d: known.d })),
    pins: origins.filter(o => o.kind).map(({ name, count, kind, x, y }) => ({ name, count, kind, x, y })),
  };
}

/* The corners of a shape in italy.json, which has straight lines only: "M10 20l3 4-5 6z" */
const corners = d => d.split("M").slice(1).map(part => {
  const n = part.match(/-?\d+/g).map(Number), points = [];
  for (let i = 0, x = 0, y = 0; i < n.length; i += 2) points.push([x += n[i], y += n[i + 1]]);
  return points;
});
const isInside = ({ x, y }, points) => points.reduce((inside, [x1, y1], i) => {
  const [x0, y0] = points.at(i - 1);
  return (y0 > y) !== (y1 > y) && x < (x0 - x1) * (y - y1) / (y0 - y1) + x1 ? !inside : inside;
}, false);

/* What the map of a specimen page shows once it is used: the specimens of each origin, and for each region of the world
   the areas it is divided into, with the numbers of their origins. These are its countries that have specimens, and in
   Italy, which is a region by itself, all of its own regions. */
function buildOriginMap(specimens, places) {
  const origins = groupBy(specimens, "from_where")
    .map(([name, list]) => ({ name, list, ...originOf(name, places) }))
    .filter(o => o.region || o.kind)
    .sort((a, b) => b.list.length - a.list.length);
  const which = test => origins.flatMap((o, i) => (test(o) ? [i] : []));

  const areas = {};
  for (const { id } of regions) {
    areas[id] = id === "IT"
      ? italy.map(({ name, d }) => ({ name, d, origins: which(o => o.kind && o.region?.id === id && corners(d).some(points => isInside(o, points))) }))
      : [...new Set(origins.filter(o => o.region?.id === id).map(o => o.country))]
        .map(name => ({ name, d: countries.get(plain(name))?.d, origins: which(o => o.region?.id === id && o.country === name) }))
        .filter(area => area.d);
  }
  return {
    origins: origins.map(({ name, list, kind, x, y }) => ({ name, kind, x, y, specimens: list.map(s => [s.slug, s.name]) })),
    areas,
  };
}

const linkTo = ({ slug, name }) => ({ slug, name });

function buildHome(specimens, types, models, hardness, places) {
  const all = figures(specimens);
  const percent = share => Math.round(share * 100);

  const tiers = [1, 2, 3, 4, 5].map(tier => {
    const inTier = specimens.filter(s => s.tier === tier);
    return { tier, count: inTier.length, share: inTier.length / all.count, specimens: inTier.map(linkTo) };
  });
  const tallest = Math.max(1, ...tiers.map(t => t.count));

  // A specimen that lies on the shelf without a box has the box 0
  const boxesOf = list => groupBy(list.filter(s => s.box), "box")
    .sort((a, b) => naturalOrder(a[0], b[0]))
    .map(([box, inBox]) => ({ box, name: boxName(box), ...figures(inBox, list.length) }));

  const shelves = groupBy(specimens.filter(s => s.shelf), "shelf").map(([shelf, onShelf]) => {
    const boxes = boxesOf(onShelf);
    return { shelf, ...figures(onShelf, all.count), boxes, showcase: boxes.length ? [] : showcase(onShelf) };
  });
  const looseBoxes = shelves.length ? [] : boxesOf(specimens);   // boxes that are not on shelves

  return {
    totals: {
      specimens: all.count,
      species: all.species,
      pieces: all.pieces,
      kg: all.kg,
      spent: all.price,
      shiny: specimens.filter(s => s.shiny).length,
      wip: specimens.filter(s => s.wip).length,
      models: models.length,
      boxes: shelves.reduce((n, shelf) => n + shelf.boxes.length, looseBoxes.length),
    },
    tiers: tiers.map(t => ({ ...t, height: round((t.count / tallest) * 100, 1), percent: percent(t.share) })),
    types: types.map(name => {
      const group = figures(specimens.filter(s => s.type === name), all.count);
      return { name, ...group, percent: percent(group.share) };
    }),
    // one bar per specimen, grouped by main color in the order of the palette
    spectrum: palette
      .map(({ hex, name }) => ({
        hex,
        name,
        specimens: specimens.filter(s => (s.colors || [])[0] === hex).map(linkTo),
      }))
      .filter(color => color.specimens.length),
    bars: countYears(specimens) || countBoxes(looseBoxes),
    map: buildMap(specimens, places),
    hardness: buildHardness(specimens, ...hardness),
    shelves,
    looseBoxes,
  };
}

module.exports = {
  readJson, readYaml, hasFile, splitList, colorName, swatch, stack, naturalOrder, placeOf, originOf, modelFile, hardnessOf,
  buildHome, buildOriginMap,
};
