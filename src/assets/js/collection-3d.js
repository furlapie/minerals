/* Catalog, 3D view: every shape turns in its own card. A browser allows only a few WebGL
   canvases, so one hidden canvas draws all the shapes and each picture is copied to its card.
   A click on a card shows its shape on the whole screen: see model-show.js. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadShape, sizeTo, addLights, makeMaterial, makeEdges } from './habit-model.js';
import { addLook } from './habit-looks.js';
import { createShow } from './model-show.js';

const PEARL    = 0xfff8ec;
const FOV      = 40;
const RADIUS   = 1.8;                              // of every shape
const CAMERA   = new THREE.Vector3(0, 1.6, 6.8).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.6);
const coll     = document.getElementById('coll');
const reduced  = matchMedia('(prefers-reduced-motion: reduce)').matches;
const tiles    = [];
let renderer = null, show = null, size = 0, running = false, pausedUntil = 0, turn = 0;

/* The shape of a card is fetched once, when it is needed for the first time */
const load = tile => tile.loading ||= build(tile);

async function build(tile) {
  const { el, canvas } = tile;
  try {
    Object.assign(tile, await setScene(el.dataset.model, !!el.closest('[data-kind="macro"]')));
  } catch (error) {
    el.classList.add('is-failed');
    console.error('No 3D shape:', error);
    return;
  }
  const controls = new OrbitControls(tile.camera, canvas);
  Object.assign(controls, { enableDamping: true, enableZoom: false, enablePan: false, autoRotate: !reduced });
  canvas.style.touchAction = 'pan-y';   // a finger can still scroll the page
  controls.addEventListener('change', () => { tile.changed = true; });
  Object.assign(tile, { controls, changed: true });
  el.classList.add('is-ready');
}

/* A shape with its own light and camera, ready to be drawn. An older model of a habit is set up in the same way. */
async function setScene(url, solid) {
  const geometry = await loadShape(url), extent = extentOf(sizeTo(geometry, RADIUS));

  const scene  = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.copy(CAMERA);

  const { look } = geometry.userData, opacity = solid ? 1 : 0.55;
  let material, lines = null;
  if (look) {
    material = addLook(scene, camera, geometry, [new THREE.Color(PEARL).multiplyScalar(0.75)]);   // as bright as the shapes around it
    material.emissive.set(PEARL);
  } else {
    material = makeMaterial(solid, { color: PEARL, emissive: PEARL, opacity });
    addLights(scene);
    const edges = makeEdges(geometry, solid);
    scene.add(new THREE.Mesh(geometry, material), edges);
    lines = { material: edges.material, opacity: edges.material.opacity };
  }
  // under the mouse it is brighter
  const [glow, hoverGlow] = look ? [0, 0.18] : [0.2, 0.6];
  const shine = light => {
    material.emissiveIntensity = THREE.MathUtils.lerp(glow, hoverGlow, light);
    material.opacity = Math.min(1, opacity + 0.1 * light);
  };
  shine(0);
  return { scene, camera, extent, lines, shine };
}

/* How far a shape reaches sideways, up and down on the screen while it turns: 1 is the edge of the ball around it.
   What comes closer to the camera looks larger. */
function extentOf(geometry) {
  const { array } = geometry.attributes.position, far = CAMERA.length(), sin = CAMERA.y / far, cos = Math.sqrt(1 - sin * sin);
  const outline = {};   // its largest radius at every height
  for (let i = 0; i < array.length; i += 3) {
    const level = Math.round(array[i + 1] * 20);
    outline[level] = Math.max(outline[level] || 0, Math.hypot(array[i], array[i + 2]));
  }
  let wide = 0, up = 0, down = 0;
  for (const level in outline) {
    for (let angle = 0; angle <= Math.PI; angle += Math.PI / 16) {
      const y = level / 20, near = outline[level] * Math.cos(angle), scale = far / (far - near * cos - y * sin) / RADIUS;
      wide = Math.max(wide, outline[level] * Math.sin(angle) * scale);
      up   = Math.max(up, (y * cos - near * sin) * scale);
      down = Math.max(down, (near * sin - y * cos) * scale);
    }
  }
  return { wide, up, down };
}

const nearby = new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting }) => {
  const tile = tiles.find(t => t.el === target);
  tile.visible = isIntersecting;
  if (isIntersecting) load(tile);
}), { rootMargin: '200px' });

/* A canvas can be smaller than the one that draws: then only the lower left corner of that one is used.
   A line is always one pixel wide, so in a very small picture the lines are fainter, or they would turn it black. */
function draw(tile) {
  const { scene, camera, canvas, context, lines } = tile, pixels = canvas.width;
  tile.changed = false;
  renderer.setViewport(0, 0, pixels, pixels);
  if (lines) lines.material.opacity = lines.opacity * Math.min(1, pixels / 250 + 0.15);
  renderer.render(scene, camera);
  if (lines) lines.material.opacity = lines.opacity;
  context.clearRect(0, 0, pixels, pixels);
  context.drawImage(renderer.domElement, 0, size - pixels, pixels, pixels, 0, 0, pixels, pixels);
}
function resize(tile, pixels = size) {
  if (tile.canvas.width === pixels) return;
  tile.canvas.width = tile.canvas.height = pixels;   // this empties it
  if (tile.scene && !tile.large) draw(tile);
}

function lightUp(tile) {
  const goal = tile.hovered ? 1 : 0;
  if (tile.light === goal || !tile.scene) return;
  tile.light = reduced || Math.abs(goal - tile.light) < 0.02 ? goal : THREE.MathUtils.lerp(tile.light, goal, 0.15);
  tile.shine(tile.light);
  tile.controls.autoRotateSpeed = 1.2 + 2.8 * tile.light;
  tile.changed = true;
}

function frame(now) {
  running = coll.dataset.view === 'models';
  if (!running) return;
  requestAnimationFrame(frame);
  tiles.forEach(lightUp);
  show.frame(now);
  if (now < pausedUntil) return;   // the page is scrolling, or the shapes are on their way
  turn++;
  tiles.forEach((tile, i) => {
    if (!tile.scene || tile.large || !(show.isOpen ? tile.inStrip : tile.visible)) return;
    tile.controls.update();
    if (reduced && !tile.changed) return;
    if (show.isOpen && (i + turn) % 2) return;   // the small ones below the large shape take turns
    draw(tile);
  });
}

function setUp() {
  const thumbs = document.querySelectorAll('.model-thumb');
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  size = Math.min(512, Math.round(Math.max(thumbs[0].clientWidth, 260) * devicePixelRatio));
  renderer.setSize(size, size, false);
  thumbs.forEach(el => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    el.append(canvas);
    const tile = { card: el.closest('.model-card'), el, canvas, context: canvas.getContext('2d'), light: 0 };
    tiles.push(tile);
    nearby.observe(el);
    el.addEventListener('pointerenter', e => {
      tile.hovered = true;
      if (e.pointerType === 'mouse') show.prepare(tile).catch(() => {});
    });
    el.addEventListener('pointerleave', () => { tile.hovered = false; });
  });
  window.addEventListener('scroll', () => { pausedUntil = performance.now() + 120; }, { passive: true });

  show = createShow({
    tiles, load, setScene, draw, resize, reduced,
    pause: ms => { pausedUntil = performance.now() + ms; },
    distance: CAMERA.length(),
    fill: RADIUS / CAMERA.length() / Math.tan(THREE.MathUtils.degToRad(FOV / 2))
  });

  /* A click opens the shape, but not at the end of turning it. With Ctrl or ⌘ the text is a link, as always. */
  const grid = document.getElementById('modelsGrid');
  let down = { x: 0, y: 0 };
  grid.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; }, true);
  grid.addEventListener('click', e => {
    const tile = tiles.find(t => t.card.contains(e.target));
    if (!tile || tile.el.classList.contains('is-failed') || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (!e.detail || Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) show.open(tile);
  });

  // back from the table, or after a reload: the shape that was open is open again
  const last = tiles.find(t => t.el.dataset.model === history.state?.model);
  if (last) show.reopen(last);
}

/* Called each time the 3D view opens */
export function start() {
  if (!renderer) setUp();
  if (running) return;
  running = true;
  requestAnimationFrame(frame);
}
