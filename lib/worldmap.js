// Where a point of the Earth is on the drawing of the world map (src/_data/worldmap.json).
// Used by lib/collection.js for the pins, and by scripts/worldmap, which made the drawing.

/* The projection is Bromley's: every country has its true share of the area, and the equator its true proportions.
   Scale and position are the ones that fit the first map of the site best, so every continent stayed where it was. */
const WIDTH = 66989, HEIGHT = 31063;
const CENTER = { x: 31478, y: 15519, longitude: 11 };
const EDGE = -169;   // the map is cut in the Bering Strait: a longitude below this one is on the right side, 360 degrees further
const SCALE = 10311, STRETCH = Math.PI ** 2 / 8;
const RADIANS = Math.PI / 180;

function project(latitude, longitude) {
  // the angle t for which 2t + sin 2t = π sin(latitude), closer with every step
  const goal = Math.PI * Math.sin(latitude * RADIANS);
  let t = latitude * RADIANS;
  if (Math.abs(latitude) > 89.99) t = Math.sign(latitude) * Math.PI / 2;
  else for (let i = 0; i < 40; i++) t -= (2 * t + Math.sin(2 * t) - goal) / (2 + 2 * Math.cos(2 * t));
  return {
    x: CENTER.x + SCALE * STRETCH * 2 * Math.SQRT2 / Math.PI * (longitude - CENTER.longitude) * RADIANS * Math.cos(t),
    y: CENTER.y - SCALE * Math.SQRT2 * Math.sin(t),
  };
}

module.exports = { WIDTH, HEIGHT, EDGE, SCALE, project };
