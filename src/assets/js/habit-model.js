/* What the catalog, the specimen page and the shelves of the homepage share to draw a crystal shape (/habits/*.stl).
   A crystal is see-through. A massive, fibrous or geodic habit is `solid`: see _data/macroHabits.json. */
import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';

const loader = new STLLoader();

/* A massive mineral has no shape of its own, it looks like a piece of rock. The triangles of such a model only give the
   outline. Its surface is in a picture, as seen from the centre of the stone on the six sides of a cube.
   scripts/stone/make.py makes both files and explains the picture. */
const SURFACES = { '/habits/massiccio.stl': '/assets/textures/massiccio.jpg' };

async function loadSurface(url) {
  const image = await new THREE.ImageLoader().loadAsync(url);
  const cube = (size, columns, top) => {
    const sides = Array.from({ length: 6 }, (_, i) => {
      const side = document.createElement('canvas');
      side.width = side.height = size;
      side.getContext('2d').drawImage(image, -(i % columns) * size, -top - Math.floor(i / columns) * size);
      return side;
    });
    return Object.assign(new THREE.CubeTexture(sides), { anisotropy: 8, needsUpdate: true });
  };
  const size = image.width / 3;
  return { relief: cube(size, 3, 0), tones: cube(size / 2, 6, size * 2) };
}

/* The shape. That of a stone carries its `surface` in userData, and has to be drawn with addStone */
export async function loadShape(url) {
  const [geometry, surface] = await Promise.all([
    loader.loadAsync(url),
    SURFACES[url] ? loadSurface(SURFACES[url]) : null
  ]);
  if (surface) geometry.userData.surface = surface;
  return geometry;
}

/* Around its centre, and with this radius */
export function sizeTo(geometry, radius) {
  geometry.computeVertexNormals();
  geometry.center();
  geometry.computeBoundingSphere();
  const scale = radius / (geometry.boundingSphere.radius || 1);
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

/* A shape as one of the specimens has it, in its colors. The camera is where it looks from, at the shape in the middle. */
export function addShape(scene, camera, geometry, { colors, solid }) {
  const values = colors.length ? colors : ['#fff8ec'];
  if (geometry.userData.surface) { addStone(scene, camera, geometry, values); return; }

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

/* A stone in the colors of the specimen, from the bottom up. They meet in ragged borders, as in a rock, and each covers an
   equal part of the surface. The lights stay with the viewer, so the relief is well lit from all sides. */
export function addStone(scene, camera, geometry, colors) {
  const hsl = {};
  const tints = colors.map(value => {
    const color = new THREE.Color(value);
    color.getHSL(hsl, THREE.SRGBColorSpace);
    if (hsl.l > 0.9) return color.multiplyScalar(0.8);   // pure white would not be seen on a light page
    return color.setHSL(hsl.h, hsl.s, Math.max(hsl.l, 0.35), THREE.SRGBColorSpace);   // nor black on a dark one
  });
  const { relief, tones } = geometry.userData.surface;
  const material = new THREE.MeshStandardMaterial({ roughness: 0.82 });
  material.defines.TINTS = tints.length;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { relief: { value: relief }, tones: { value: tones }, tints: { value: tints } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFrom;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFrom = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vFrom;
        uniform samplerCube relief, tones;
        uniform vec3 tints[TINTS];
        uniform mat3 normalMatrix;`)
      .replace('#include <color_fragment>', `
        vec3 tone = textureCube(tones, vFrom).rgb;     // shadow in the hollows, lighter and darker spots, place among the colors
        vec3 tint = tints[0];
        for (int i = 1; i < TINTS; i++) tint = mix(tint, tints[i], smoothstep(-.05, .05, tone.b * float(TINTS) - float(i)));
        float light = tone.g * 2. - 1.;
        diffuseColor.rgb = mix(tint * (light < 0. ? 1. + light * .65 : 1. + light * .8), vec3(1.), max(light, 0.) * (.04 + .5 * luminance(tint)));`)
      .replace('#include <normal_fragment_maps>', `
        vec3 fine = textureCube(relief, vFrom).xyz * 2. - 1., broad = textureCube(relief, vFrom, 3.).xyz * 2. - 1.;
        normal = normalize(normalMatrix * fine);`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= tone.r * tone.r;')
      .replace('#include <aomap_fragment>', `
        vec3 facet = normalize(normalMatrix * (broad + (fine - broad) * 2.2));     // single grains glint while the stone turns
        float glint = pow(saturate(dot(facet, normalize(directionalLights[0].direction + geometryViewDir))), 260.);
        reflectedLight.directSpecular = (reflectedLight.directSpecular + directionalLights[0].color * glint * .15) * tone.r;
        reflectedLight.directDiffuse *= mix(1., tone.r, .7);
        reflectedLight.indirectDiffuse *= tone.r;`)
      .replace('#include <opaque_fragment>', `
        outgoingLight = min(outgoingLight, .55) + .45 * (1. - exp(-max(outgoingLight - .55, 0.) / .45));     // bright stones keep their relief
        #include <opaque_fragment>`);
  };
  const distance = camera.position.length();
  const light = (color, strength, ...place) => {
    const lamp = new THREE.DirectionalLight(color, strength);
    lamp.position.set(...place);
    lamp.target.position.set(0, 0, -distance);   // always from the same side, also when the camera comes closer
    camera.add(lamp, lamp.target);
  };
  light(0xfff6ea, 3, -5, 5.5, 0.5);     // the main light
  light(0xdfe9ff, 0.55, 6, -1, 1);      // fills the shadows
  light(0xffffff, 1.1, 3, 4, -9);       // along the rim
  scene.add(camera, new THREE.HemisphereLight(0xffffff, 0x8d8a86, 0.75), new THREE.Mesh(geometry, material));
  return material;
}
