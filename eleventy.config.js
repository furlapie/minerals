const yaml = require("js-yaml");
const { splitList, colorName, swatch, stack, placeOf, originOf, modelFile, hardnessOf } = require("./lib/collection");

module.exports = function (eleventyConfig) {

  eleventyConfig.addDataExtension("yaml, yml", contents => yaml.load(contents));

  eleventyConfig.addPassthroughCopy("src/images");
  eleventyConfig.addPassthroughCopy("src/habits/*.stl");   // the .glb and .svg sources stay in the repository
  eleventyConfig.addPassthroughCopy("src/habits/old");     // older models, see _data/oldModels.json
  eleventyConfig.addPassthroughCopy("src/admin");
  eleventyConfig.addPassthroughCopy("src/assets");
  eleventyConfig.addPassthroughCopy("src/_headers");

  // The figures in _data/shown.js are counted from these files
  eleventyConfig.addWatchTarget("lib/");

  eleventyConfig.addFilter("list", splitList);        // "Pirite, Quarzo" -> ["Pirite", "Quarzo"]
  eleventyConfig.addFilter("colorName", colorName);   // "#2FA8A0" -> "Teal"
  eleventyConfig.addFilter("swatch", swatch);         // ["#2FA8A0", "#1A1A1A"] -> CSS gradient
  eleventyConfig.addFilter("stack", stack);           // ["#2FA8A0", "#1A1A1A"] -> the same with flat slices, from the bottom up
  eleventyConfig.addFilter("place", placeOf);         // specimen -> "S1 · B7 ", or "A " in a collection with lettered boxes
  eleventyConfig.addFilter("origin", originOf);       // from_where | origin: places -> { country, region: { id, name }, kind, x, y }
  eleventyConfig.addFilter("modelFile", modelFile);   // specimen | modelFile: "Pirite", "cubico" -> "cubico"
  eleventyConfig.addFilter("hardness", hardnessOf);   // specimen | hardness: minerali, materiali -> [{ mineral, low, high, text, … }]

  // A random selection, for "More … specimens"
  eleventyConfig.addFilter("pickRandom", function (arr, n) {
    if (!Array.isArray(arr) || arr.length === 0) return [];
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, n);
  });

  return {
    dir: {
      input: "src",
      includes: "_includes",
      data: "_data",
      output: "_site",
    },
    markdownTemplateEngine: "liquid",
    htmlTemplateEngine: "liquid",
  };
};
