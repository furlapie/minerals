/* What the catalog and the specimen page share to draw a crystal shape (/habits/*.stl).
   A crystal is see-through. A massive, fibrous or geodic habit is `solid`: see _data/macroHabits.json. */
import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';

const loader = new STLLoader();
export const loadShape = url => loader.loadAsync(url);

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
