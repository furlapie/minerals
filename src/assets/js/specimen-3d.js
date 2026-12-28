/* Specimen page: the crystal shape of the mineral that is shown, in the colors of the specimen.
   Only one shape is on screen at a time, so they all share one canvas. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadShape, sizeTo, addShape } from './habit-model.js';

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

async function build(holder) {
  const { model, solid, colors, own } = holder.el.dataset;
  const geometry = sizeTo((await fetchShape(model)).clone(), RADIUS);
  const scene  = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.set(2.8, 2, 2.8);
  addShape(scene, camera, geometry, { colors: colors.split('|').filter(Boolean), solid: solid !== undefined, own: Number(own || 0) });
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
