/* Specimen page: the crystal shape of the mineral that is shown, in the colors of the specimen.
   Only one shape is on screen at a time, so they all share one canvas. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadShape, addLights, makeMaterial, makeEdges, addStone } from './habit-model.js';

const PEARL   = '#fff8ec';   // a specimen without colors
const RADIUS  = 1.5;
const FOV     = 45;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const holders = Array.from(document.querySelectorAll('.comp-3d'), el => ({ el, visible: false, view: null }));
const files   = new Map();
let renderer = null, current = null, changed = false, running = false;

function fetchShape(url) {
  if (!files.has(url)) files.set(url, loadShape(url));
  return files.get(url);
}

/* Horizontal bands in the colors of the specimen, from the bottom up, each running into the next.
   Dark colors are lightened, or the edges would not be seen. */
function paint(geometry, colors) {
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

function addCrystal(scene, geometry, solid, values) {
  const hsl = {};
  const colors = values.map(value => {
    const color = new THREE.Color(value);
    color.getHSL(hsl);
    return color.setHSL(hsl.h, hsl.s, Math.max(hsl.l, 0.55));
  });
  paint(geometry, colors);
  const average = colors.reduce((sum, color) => sum.add(color), new THREE.Color(0, 0, 0)).multiplyScalar(1 / colors.length);
  addLights(scene);
  scene.add(
    new THREE.Mesh(geometry, makeMaterial(solid, { vertexColors: true, opacity: solid ? 1 : 0.65, emissive: average, emissiveIntensity: solid ? 0.12 : 0.2 })),
    makeEdges(geometry, solid)
  );
}

async function build(holder) {
  const { model, solid, colors } = holder.el.dataset;
  const geometry = (await fetchShape(model)).clone();
  geometry.computeVertexNormals();
  geometry.center();
  geometry.computeBoundingSphere();
  const scale = RADIUS / (geometry.boundingSphere.radius || 1);
  geometry.scale(scale, scale, scale);
  geometry.computeBoundingBox();

  const scene  = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  const values = colors.split('|').filter(Boolean);
  if (!values.length) values.push(PEARL);
  if (geometry.userData.surface) addStone(scene, camera, geometry, values);
  else addCrystal(scene, geometry, solid !== undefined, values);

  camera.position.set(2.8, 2, 2.8);
  const controls = new OrbitControls(camera, holder.el);
  Object.assign(controls, { enableDamping: true, enableZoom: false, enablePan: false, autoRotate: !reduced, autoRotateSpeed: 2 });
  holder.el.style.touchAction = 'pan-y';   // a finger can still scroll the page
  controls.addEventListener('change', () => { changed = true; });
  return { scene, camera, controls };
}

/* The canvas fills its box. In a narrow one the camera sees more, so the shape is never cut off. */
function fit() {
  const { clientWidth: width, clientHeight: height } = current.el;
  if (!width || !height) return;
  const { camera } = current.view, half = THREE.MathUtils.degToRad(FOV / 2);
  camera.aspect = width / height;
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(half) / Math.min(1, camera.aspect)));
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
  renderer.render(current.view.scene, camera);   // a new size empties the canvas
}

function frame() {
  running = !!current;
  if (!running) return;
  requestAnimationFrame(frame);
  current.view.controls.update();
  if (reduced && !changed) return;
  changed = false;
  renderer.render(current.view.scene, current.view.camera);
}

async function showCurrent() {
  const holder = holders.find(h => h.visible);
  if (!holder) { current = null; return; }
  try {
    if (!renderer) {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    }
    if (!holder.view) holder.view = await build(holder);
  } catch (error) {
    console.error('No 3D shape:', error);
    holder.el.remove();
    return;
  }
  if (!holder.visible) return;   // the page was turned while the shape was loading
  holder.el.append(renderer.domElement);
  current = holder;
  fit();
  if (!running) frame();
}

const observer = new IntersectionObserver(entries => {
  entries.forEach(entry => { holders.find(h => h.el === entry.target).visible = entry.isIntersecting; });
  showCurrent();
});
const sizes = new ResizeObserver(() => { if (current) fit(); });
holders.forEach(({ el }) => { observer.observe(el); sizes.observe(el); });

/* The shapes of the other minerals are fetched when the page has nothing else to do */
window.addEventListener('load', () => setTimeout(() => holders.forEach(({ el }) => fetchShape(el.dataset.model).catch(() => {})), 800), { once: true });
