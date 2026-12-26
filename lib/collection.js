// Shared helpers for reading the collection. Used by eleventy.config.js (as
// template filters) and by src/_data/home.js (the homepage figures), so every
// page counts and groups the specimens in the same way.

const fs = require("fs");
const path = require("path");

const DATA = path.join(__dirname, "..", "src", "_data");
const readJson = file => JSON.parse(fs.readFileSync(path.join(DATA, file), "utf8"));

const palette = readJson("palette.json");
const regions = readJson("regions.json");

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

/* ── Where a specimen comes from ─────────────────────────────────────────
   from_where is free text ("Lago Blu, VdA, Italia"). Each region in
   regions.json has a list of keywords, compared as whole words so that "Siracusa"
   is not read as "USA". The country is written last, so the last match wins. */
const fold = text => String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const regionPatterns = regions.map(({ id, name, keywords }) => ({
  id,
  name,
  pattern: new RegExp("(?<!\\p{L})(?:" + keywords.map(k => escapeRegExp(fold(k))).join("|") + ")(?!\\p{L})", "gu"),
}));

function regionOf(fromWhere) {
  const text = fold(fromWhere);
  let found = null, foundAt = -1;
  for (const { id, name, pattern } of regionPatterns) {
    for (const match of text.matchAll(pattern)) {
      if (match.index > foundAt) { found = { id, name }; foundAt = match.index; }
    }
  }
  return found;
}

/* The 3D model derive.py found for one mineral of a specimen, if any. */
function modelFile(specimen, main, habit) {
  const model = (specimen.models || []).find(m => m.main === main && m.habit === habit);
  return model ? model.file : "";
}

/* ── Hardness on the Mohs scale ──────────────────────────────────────────
   `mohs` has one value for each mineral in `main`, in the same order: "6-6.5, 7"
   for "Pirite, Quarzo". An empty place takes the usual value of the mineral, from
   minerali.yml or materiali.yaml; "?" means that it is not known. What is listed in
   materiali.yaml is not one mineral, so its hardness is approximate. */
function hardnessOf(specimen, minerals = {}, materials = {}) {
  const own = splitList(specimen.mohs);
  return splitList(specimen.main).map((mineral, i) => {
    const usual = (minerals[mineral] || materials[mineral] || {}).mohs;
    const [low, high = low] = String(own[i] || usual || "").split("-").map(Number);
    if (!(low >= 1 && high <= 10 && low <= high)) return null;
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

function groupBy(specimens, key) {
  const groups = new Map();
  for (const s of specimens) {
    if (!groups.has(s[key])) groups.set(s[key], []);
    groups.get(s[key]).push(s);
  }
  return [...groups.entries()].sort((a, b) => a[0] - b[0]);
}

/* One column per year, from the first acquisition to today. */
function countYears(specimens) {
  const acquired = specimens.map(s => Number(s.date_acquired)).filter(year => year > 0);
  if (!acquired.length) return null;

  const columns = [];
  const last = Math.max(new Date().getFullYear(), ...acquired);
  for (let year = Math.min(...acquired); year <= last; year++) {
    columns.push({ year, count: acquired.filter(y => y === year).length });
  }

  const max = Math.max(...columns.map(c => c.count));
  const average = round(acquired.length / columns.filter(c => c.count).length, 1);
  for (const c of columns) c.height = round(c.count / max, 4);

  return {
    columns,
    total: acquired.length,
    max,
    middle: Math.round(max / 2),
    best: columns.find(c => c.count === max).year,
    average,
    // The label of the average line goes above the lowest column, where nothing is in its way
    lowest: columns.reduce((low, c, i) => (c.count < columns[low].count ? i : low), 0),
  };
}

function buildHome(specimens, types, models) {
  const all = figures(specimens);
  const percent = share => Math.round(share * 100);

  const tiers = [1, 2, 3, 4, 5].map(tier => ({ tier, ...figures(specimens.filter(s => s.tier === tier), all.count) }));
  const tallest = Math.max(1, ...tiers.map(t => t.count));

  const regionCounts = Object.fromEntries(regions.map(r => [r.id, 0]));
  for (const s of specimens) {
    const region = regionOf(s.from_where);
    if (region) regionCounts[region.id]++;
  }
  const busiest = Math.max(1, ...Object.values(regionCounts));

  const shelves = groupBy(specimens, "shelf").map(([shelf, onShelf]) => ({
    shelf,
    ...figures(onShelf, all.count),
    boxes: groupBy(onShelf, "box").map(([box, inBox]) => ({ box, ...figures(inBox, onShelf.length) })),
  }));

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
      boxes: shelves.reduce((n, shelf) => n + shelf.boxes.length, 0),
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
        specimens: specimens.filter(s => (s.colors || [])[0] === hex).map(s => ({ slug: s.slug, name: s.name })),
      }))
      .filter(color => color.specimens.length),
    years: countYears(specimens),
    regions: regions
      .map(r => ({ id: r.id, name: r.name, count: regionCounts[r.id], share: round(regionCounts[r.id] / busiest, 4) }))
      .sort((a, b) => b.count - a.count),
    shelves,
  };
}

module.exports = { readJson, splitList, colorName, swatch, regionOf, modelFile, hardnessOf, buildHome };
