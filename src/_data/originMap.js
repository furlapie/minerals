// What the map of a specimen page shows once it is used, counted once at build time.
const { readJson, readYaml, buildOriginMap } = require("../../lib/collection");

module.exports = () => buildOriginMap(readJson("specimens.json"), readYaml("places.yml"));
