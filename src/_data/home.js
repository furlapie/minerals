// Everything the homepage shows, counted once at build time.
const { readJson, readYaml, buildHome } = require("../../lib/collection");

module.exports = () => buildHome(
  readJson("specimens.json"),
  readJson("types.json"),
  readJson("modelgallery.json"),
  [readJson("mohsScale.json"), readYaml("minerali.yml"), readYaml("materiali.yaml")],
  readYaml("places.yml")
);
