// The collections of the site, called catalogs here because Eleventy already uses the word "collections".
// src/_data/catalogs.json lists them in the order in which they are swiped. The main one lives at / and its files
// have no suffix. Another one with the id "second" lives at /second/ and has these files:
//   src/_data/specimens-second.json      its specimens
//   src/_data/modelgallery-second.json   its 3D shapes, written by derive.py
//   src/_data/tiers-second.yml           why a specimen is in a tier (optional)
//   src/images/second/                   its photos
// A collection without specimens is not on the site yet.

const { readJson, readYaml, hasFile, buildHome, buildOriginMap, naturalOrder } = require("./collection");

const isSet = value => value !== undefined && value !== null && value !== "";

/* The specimens of one file in the order of their places. Box and number give the slug, if it is not written, and the
   name of the photo. A box is a number or a text, such as a letter. */
function readSpecimens(file) {
  const order = (a, b) => naturalOrder(a ?? 0, b ?? 0);
  return readJson(file)
    .map((s, i) => {
      const place = [s.box, s.number].filter(isSet);
      return { ...s, slug: s.slug || place.join("-"), file: place.join("."), models: s.models || [], cms_index: s.cms_index ?? i };
    })
    .sort((a, b) => order(a.shelf, b.shelf) || order(a.box, b.box) || order(a.number, b.number));
}

/* Every collection that has specimens, with its neighbours */
function readCatalogs() {
  const catalogs = readJson("catalogs.json").map(({ id, name, site = name, main = false, explore3d = false }) => {
    const own = file => (main ? file : file.replace(".", `-${id}.`));
    return {
      id, name, site, explore3d,
      base: main ? "" : `/${id}`,             // in front of every link: "" + /collection/, "/second" + /collection/
      photos: `/images/${id}`,
      cms: main ? "specimens" : `specimens-${id}`,   // its name in admin/config.yml
      specimens: readSpecimens(own("specimens.json")),
      models: hasFile(own("modelgallery.json")) ? readJson(own("modelgallery.json")) : [],
      tiers: hasFile(own("tiers.yml")) ? readYaml(own("tiers.yml")) : null,
    };
  }).filter(catalog => catalog.specimens.length);

  const linkTo = catalog => catalog && { name: catalog.name, base: catalog.base };
  return catalogs.map((catalog, i) => ({ ...catalog, previous: linkTo(catalogs[i - 1]), next: linkTo(catalogs[i + 1]) }));
}

/* What the homepage, the catalog and the maps of each collection show, counted once at build time.
   Somebody else's collection may have no dates, prices or sellers: `has` leaves these out everywhere. */
function buildCatalogs() {
  const types = readJson("types.json"), columns = readJson("columns.json"), places = readYaml("places.yml");
  const hardness = [readJson("mohsScale.json"), readYaml("minerali.yml"), readYaml("materiali.yaml")];

  return readCatalogs().map(catalog => {
    const { specimens, models } = catalog;
    const has = {
      dates: specimens.some(s => s.date_acquired > 0),
      prices: specimens.some(s => s.price > 0),
      sellers: specimens.some(s => s.from_who),
    };
    const lettered = specimens.some(s => typeof s.box === "string");
    const missing = { date: !has.dates, price: !has.prices, from: !has.sellers };
    return {
      ...catalog,
      has,
      columns: columns
        .filter(column => !missing[column.key])
        .map(column => (column.key === "locate" && lettered ? { ...column, hint: "e.g. A, A12, #13…" } : column)),
      home: buildHome(specimens, types, models, hardness, places),
      originMap: buildOriginMap(specimens, places),
    };
  });
}

/* One page for each specimen of each collection */
const buildEntries = () => readCatalogs().flatMap(({ id, specimens }) =>
  specimens.map((specimen, i) => ({ catalog: id, specimen, number: i + 1, previous: specimens[i - 1], next: specimens[i + 1] })));

module.exports = { buildCatalogs, buildEntries };
