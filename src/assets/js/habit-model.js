/* What the catalog, the specimen page and the shelves of the homepage share to draw a crystal shape (/habits/*.stl).
   A crystal is see-through. A massive, fibrous or geodic habit is `solid`: see _data/macroHabits.json. */
import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { loadLook, addLook } from './habit-looks.js';

const loader = new STLLoader();

/* The shape. If its habit has a look of its own (see habit-looks.js), that is in userData, and the shape is drawn with addLook */
export async function loadShape(url) {
  const [geometry, look] = await Promise.all([loader.loadAsync(url), loadLook(url)]);
  if (look) geometry.userData.look = look;
  if (look?.ways) geometry.setAttribute('way', geometry.attributes.normal.clone());   // the file has a direction of its own for each face
  return geometry;
}

/* Around its centre, and with this radius. A look also has to know where the origin of the file went, and how large the shape was. */
export function sizeTo(geometry, radius) {
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  const from = geometry.boundingBox.getCenter(new THREE.Vector3()).negate();
  geometry.center();
  geometry.computeBoundingSphere();
  const reach = geometry.boundingSphere.radius || 1, scale = radius / reach;
  geometry.userData = { ...geometry.userData, from: from.multiplyScalar(scale), reach };
  return geometry.scale(scale, scale, scale);
}

export function addLights(scene) {
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(5, 5, 5);
  scene.add(sun, new THREE.AmbientLight(0xffffff, 0.6));
}

export function makeMaterial(solid, options) {
  return new THREE.MeshStandardMaterial({
    transparent: !solid, roughness: 0.22, metalness: 0.05, flatShading: true, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,   // keeps the faces behind their edges
    ...options
  });
}

/* Black lines along the edges. A solid shape has so many that it would turn black: the more there are, the fainter they get. */
export function makeEdges(geometry, solid) {
  const edges = new THREE.EdgesGeometry(geometry, solid ? 20 : 1);
  let opacity = 1;
  if (solid) {
    const p = edges.attributes.position;
    let length = 0;
    for (let i = 0; i < p.count; i += 2) {
      length += Math.hypot(p.getX(i) - p.getX(i + 1), p.getY(i) - p.getY(i + 1), p.getZ(i) - p.getZ(i + 1));
    }
    geometry.computeBoundingSphere();
    const ink = length / (geometry.boundingSphere.radius || 1);
    opacity = THREE.MathUtils.clamp((26 / Math.max(ink, 1e-6)) ** 0.75, 0.08, 1);
  }
  const lines = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity, depthWrite: false }));
  lines.renderOrder = 1;
  return lines;
}

/* Horizontal bands in the colors of the specimen, from the bottom up, each running into the next */
function paint(geometry, colors) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const position = geometry.attributes.position;
  const values   = new Float32Array(position.count * 3);
  const color    = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const at    = (position.getY(i) - min.y) / (max.y - min.y || 1) * colors.length;
    const band  = Math.min(Math.floor(at), colors.length - 1);
    const next  = colors[band + 1];
    color.copy(colors[band]);
    if (next && at - band > 0.75) color.lerp(next, (at - band - 0.75) * 4);
    color.toArray(values, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(values, 3));
}

/* A shape as one of the specimens has it, in its colors. The camera is where it looks from, at the shape in the middle.
   `own` is which of the colors its mineral has, if there are more. */
export function addShape(scene, camera, geometry, { colors, solid, own }) {
  const values = colors.length ? colors : ['#fff8ec'];
  if (geometry.userData.look) { addLook(scene, camera, geometry, values, own); return; }

  const hsl = {};
  const tints = values.map(value => {   // dark colors are lightened, or the edges would not be seen
    const color = new THREE.Color(value);
    color.getHSL(hsl);
    return color.setHSL(hsl.h, hsl.s, Math.max(hsl.l, 0.55));
  });
  paint(geometry, tints);
  const average = tints.reduce((sum, color) => sum.add(color), new THREE.Color(0, 0, 0)).multiplyScalar(1 / tints.length);
  addLights(scene);
  scene.add(
    new THREE.Mesh(geometry, makeMaterial(solid, { vertexColors: true, opacity: solid ? 1 : 0.65, emissive: average, emissiveIntensity: solid ? 0.12 : 0.2 })),
    makeEdges(geometry, solid)
  );
}
