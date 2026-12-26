// Everything the homepage shows, counted once at build time.
const { readJson, buildHome } = require("../../lib/collection");

module.exports = () => buildHome(readJson("specimens.json"), readJson("types.json"), readJson("modelgallery.json"));
