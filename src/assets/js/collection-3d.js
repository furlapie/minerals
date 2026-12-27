/* Catalog, 3D view: every shape turns in its own card. A browser allows only a few WebGL
   canvases, so one hidden canvas draws all the shapes and each picture is copied to its card. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadShape, addLights, makeMaterial, makeEdges, addStone } from './habit-model.js';

const PEARL   = 0xfff8ec;
const coll    = document.getElementById('coll');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const tiles   = [];
let renderer = null, size = 0, running = false, pausedUntil = 0;

async function build(tile) {
  const { el, canvas } = tile;
  const solid = !!el.closest('[data-kind="macro"]');
  let geometry;
  try {
    geometry = await loadShape(el.dataset.model);
  } catch (error) {
    el.classList.add('is-failed');
    console.error('No 3D shape:', error);
    return;
  }

  geometry.computeVertexNormals();
  geometry.center();
  geometry.computeBoundingSphere();
  const scale = 1.8 / (geometry.boundingSphere.radius || 1);
  geometry.scale(scale, scale, scale);

  const scene  = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 1.6, 6.8).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.6);

  const stone = !!geometry.userData.surface;
  const glow = stone ? 0 : 0.2, hoverGlow = stone ? 0.18 : 0.6, opacity = solid ? 1 : 0.55;
  let material;
  if (stone) {
    material = addStone(scene, camera, geometry, [new THREE.Color(PEARL).multiplyScalar(0.75)]);   // as bright as the shapes around it
    material.emissive.set(PEARL);
  } else {
    material = makeMaterial(solid, { color: PEARL, emissive: PEARL, opacity });
    addLights(scene);
    scene.add(new THREE.Mesh(geometry, material), makeEdges(geometry, solid));
  }
  material.emissiveIntensity = glow;

  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, enableZoom: false, enablePan: false, autoRotate: !reduced, autoRotateSpeed: 1.2 });
  canvas.style.touchAction = 'pan-y';   // a finger can still scroll the page
  controls.addEventListener('change', () => { tile.changed = true; });

  const hover = on => {
    controls.autoRotateSpeed = on ? 4 : 1.2;
    material.emissiveIntensity = on ? hoverGlow : glow;
    material.opacity = on ? Math.min(1, opacity + 0.1) : opacity;
    tile.changed = true;
  };
  el.addEventListener('pointerenter', () => hover(true));
  el.addEventListener('pointerleave', () => hover(false));

  Object.assign(tile, { scene, camera, controls, changed: true });
  el.classList.add('is-ready');
}

const nearby = new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting }) => {
  const tile = tiles.find(t => t.el === target);
  tile.visible = isIntersecting;
  if (isIntersecting && !tile.asked) {
    tile.asked = true;
    build(tile);
  }
}), { rootMargin: '200px' });

function frame(now) {
  running = coll.dataset.view === 'models';
  if (!running) return;
  requestAnimationFrame(frame);
  if (now < pausedUntil) return;   // the page is scrolling
  for (const tile of tiles) {
    if (!tile.visible || !tile.scene || (reduced && !tile.changed)) continue;
    tile.changed = false;
    tile.controls.update();
    renderer.render(tile.scene, tile.camera);
    tile.context.clearRect(0, 0, size, size);
    tile.context.drawImage(renderer.domElement, 0, 0);
  }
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
    tiles.push({ el, canvas, context: canvas.getContext('2d'), visible: false, asked: false, scene: null });
    nearby.observe(el);
  });
  window.addEventListener('scroll', () => { pausedUntil = performance.now() + 120; }, { passive: true });
}

/* Called each time the 3D view opens */
export function start() {
  if (!renderer) setUp();
  if (running) return;
  running = true;
  requestAnimationFrame(frame);
}
