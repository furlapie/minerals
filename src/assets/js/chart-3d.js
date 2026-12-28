/* What the 3D drawings of the homepage share (mohs-3d.js, tiers-3d.js and shelves-3d.js): the light, the camera,
   the labels, and finding what is under the pointer.
   Dragging moves a chart, the wheel or two fingers zoom, the right button or two fingers turn it. The shelves have
   `handling` of their own.

   A chart first draws the picture that is on the page, seen straight from the front (shape 0), and unfolds
   from there (shape 1). It is made of groups (a mineral, a tier) with pieces (its specimens). */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const FOV = 26;
const { lerp, clamp, smoothstep, degToRad } = THREE.MathUtils;
const BLACK = new THREE.Color(0x000000), WHITE = new THREE.Color(0xffffff);

/* How far a part of a chart is unfolded, at a shape from 0 to 1. The camera goes with the first ones, others come `later`. */
export const unfolded = (shape, later = 0) => smoothstep(shape * 1.5 - later, 0, 1);

export function createStage(view, { overlays = [], reduced, handling }) {
  let chart = null;   // what start() was given

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  const scene  = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 400);

  const sun = new THREE.DirectionalLight(0xffffff, 2.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.05;
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 22, bottom: -14, near: 1, far: 90 });
  scene.add(sun, sun.target, new THREE.AmbientLight(0xffffff, 1.4));
  function lightFrom(position, target) {
    sun.position.set(...position);
    sun.target.position.set(...target);
  }


  /* ---------- Pieces: many copies of one shape, with thin lines along the edges ---------- */
  function makeCopies(geometry, count, material = {}) {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({
      roughness: 0.55, flatShading: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, ...material
    }), count);
    mesh.castShadow = mesh.receiveShadow = !material.transparent;
    mesh.frustumCulled = false;

    // every line has its own color and opacity
    const outline = new THREE.InstancedBufferGeometry();
    outline.setAttribute('position', new THREE.EdgesGeometry(geometry).attributes.position);
    outline.setAttribute('place', mesh.instanceMatrix);
    outline.setAttribute('ink', new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4));
    outline.instanceCount = count;
    const lines = new THREE.LineSegments(outline, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { opacity: { value: 1 } },
      vertexShader: 'attribute mat4 place; attribute vec4 ink; varying vec4 vInk; void main() { vInk = ink; gl_Position = projectionMatrix * modelViewMatrix * place * vec4(position, 1.0); }',
      fragmentShader: 'uniform float opacity; varying vec4 vInk; void main() { gl_FragColor = vec4(vInk.rgb, vInk.a * opacity); \n#include <colorspace_fragment>\n }'
    }));
    lines.frustumCulled = false;
    lines.renderOrder = 1;
    scene.add(mesh, lines);
    return { mesh, lines, ink: outline.attributes.ink };
  }

  const place = new THREE.Matrix4();
  function putCopy({ mesh }, i, [w, h, d], [x, y, z]) {
    mesh.setMatrixAt(i, place.makeScale(w, h, d).setPosition(x, y, z));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.boundingSphere = mesh.boundingBox = null;
  }

  /* Its lines are black or white, whichever can be seen, and gold when it is pointed at. What is not lit fades away. */
  function paintCopy({ mesh, ink }, i, color, lit, on) {
    if (!lit) color.lerp(theme.surface, 0.82);
    mesh.setColorAt(i, color);
    const light = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
    const line  = on ? theme.gold : light > 0.12 ? BLACK : WHITE;
    ink.setXYZW(i, line.r, line.g, line.b, on ? 1 : lit ? 0.45 : 0.1);
    mesh.instanceColor.needsUpdate = ink.needsUpdate = true;
  }


  /* ---------- Colors, from the theme of the page ---------- */
  const theme = {};
  let marked = null, pointed = null;   // the part that is chosen in the panel, and what is under the pointer
  function paint() {
    chart.paint(marked, pointed);
    invalidate();
  }
  function readTheme() {
    const style = getComputedStyle(view);
    for (const name of ['surface', 'surface-2', 'muted', 'gold']) theme[name] = new THREE.Color(style.getPropertyValue('--' + name).trim());
    paint();
  }


  /* ---------- Labels: HTML, so they are sharp and keep their size. One is hidden when there is no room for it. ---------- */
  const tags = document.createElement('div');
  tags.className = 'chart-tags';
  view.append(renderer.domElement, tags);
  const point = new THREE.Vector3();
  let taken = [];

  /* From a position on screen to one in the view, which is smaller or larger while the page is moving */
  function toView(x, y) {
    const r = view.getBoundingClientRect(), k = view.clientWidth / r.width;
    return { x: (x - r.left) * k, y: (y - r.top) * k };
  }

  function placeLabels() {
    const w = view.clientWidth, h = view.clientHeight;
    taken = overlays.map(el => {
      const r = el.getBoundingClientRect(), a = toView(r.left, r.top), b = toView(r.right, r.bottom);
      return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
    });
    const order = pointed ? [...chart.labels].sort((a, b) => (b.group === pointed.group) - (a.group === pointed.group)) : chart.labels;
    for (const label of order) {
      if (!label.w) { label.w = label.el.offsetWidth; label.h = label.el.offsetHeight; }
      point.copy(label.at).project(camera);
      const center = (point.x + 1) / 2 * w;
      const x = clamp(center - label.w / 2, 4, w - label.w - 4), y = (1 - point.y) / 2 * h + (label.below ? 6 : -label.h - 4);
      const lit  = !label.group || !marked || chart.isIn(label.group, marked);
      const free = lit && point.z < 1 && center > 0 && center < w && y > 0 && y + label.h < h
        && !taken.some(t => x < t.x + t.w + 3 && x + label.w + 3 > t.x && y < t.y + t.h && y + label.h > t.y);
      label.el.classList.toggle('off', !free);
      label.el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
      if (free) taken.push({ x, y, w: label.w, h: label.h, group: label.group });
    }
  }


  /* ---------- Camera ---------- */
  const controls = new OrbitControls(camera, view);
  Object.assign(controls, {
    enabled: false, enableDamping: !reduced, dampingFactor: 0.12, zoomToCursor: true, zoomSpeed: 1.4, rotateSpeed: 0.6,
    minDistance: 7, minPolarAngle: 0.25, maxPolarAngle: 1.54, minAzimuthAngle: -1.4, maxAzimuthAngle: 1.4,
    mouseButtons: { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE },
    touches: { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE },
    ...handling
  });
  controls.addEventListener('change', invalidate);
  const around = new THREE.Spherical();

  /* A camera position is a target, a distance and two angles */
  function look({ target, distance, azimuth, polar }) {
    around.set(distance, polar, azimuth);
    camera.position.setFromSpherical(around).add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }
  function current() {
    around.setFromVector3(point.copy(camera.position).sub(controls.target));
    return { target: controls.target.clone(), distance: around.radius, azimuth: around.theta, polar: around.phi };
  }

  /* Straight from the front: the corner (0, 0) is at `left` and `bottom` of the view, and one unit is `unit` pixels */
  const facing = ({ left, bottom, unit }) => ({
    target: new THREE.Vector3((view.clientWidth / 2 - left) / unit, (bottom - view.clientHeight / 2) / unit, 0),
    distance: view.clientHeight / unit / 2 / Math.tan(degToRad(FOV / 2)), azimuth: 0, polar: Math.PI / 2
  });

  /* From these angles, as close as possible with all the points in the view. `free` is the space to leave at the edges. */
  const isUpright = () => view.clientWidth < view.clientHeight * 1.2;
  function fit(points, { azimuth, polar }, [top, right, bottom, left]) {
    const w = view.clientWidth, h = view.clientHeight, before = current();
    const goal = { target: new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3()), distance: 80, azimuth, polar };
    const across = new THREE.Vector3(), up = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      look(goal);
      const seen = new THREE.Box2();
      for (const p of points) {
        point.copy(p).project(camera);
        seen.expandByPoint(point.set((point.x + 1) / 2 * w, (1 - point.y) / 2 * h, 0));
      }
      const unit = 2 * goal.distance * Math.tan(degToRad(FOV / 2)) / h;
      camera.matrixWorld.extractBasis(across, up, point);
      goal.target
        .addScaledVector(across, ((seen.min.x + seen.max.x) - (left + w - right)) / 2 * unit)
        .addScaledVector(up, ((top + h - bottom) - (seen.min.y + seen.max.y)) / 2 * unit);
      goal.distance *= Math.max((seen.max.x - seen.min.x) / (w - left - right), (seen.max.y - seen.min.y) / (h - top - bottom));
    }
    look(before);
    return goal;
  }

  /* The chart can't be moved out of sight. Where a flight ends is always allowed. */
  const limits = new THREE.Box3();
  function keepInside() {
    point.copy(controls.target);
    limits.clampPoint(controls.target, controls.target);
    camera.position.add(controls.target).sub(point);
  }

  let shape = 0;
  function setShape(value) {
    shape = value;
    chart.setShape(value);
    tags.style.opacity = smoothstep(value, 0.8, 1);
    renderer.shadowMap.needsUpdate = true;
  }

  /* Moves the camera, and unfolds the chart if it isn't yet (or folds it). It can interrupt another flight.
     After a swipe it is `gliding`: already in motion, and only gets slower. */
  let flight = null, queued = false;
  function stop() {
    if (flight && flight.done) flight.done(false);
    flight = null;
    controls.enabled = false;
  }
  function fly(goal, ms, { to = 1, delay = 0, done, gliding } = {}) {
    stop();
    limits.copy(chart.space).expandByPoint(goal.target);
    flight = { from: current(), goal, start: shape, to, ms: reduced ? 0 : ms, delay, done, gliding };
    invalidate();
  }

  /* A finger pushes the drawing sideways */
  function push(x) {
    if (flight) { stop(); controls.enabled = true; }
    controls.target.x += x;
    camera.position.x += x;
    invalidate();
  }

  /* three.js sends new colors to the graphics card once per picture, but takes the picture after one with
     shadows for the same one. Without counting it here, a color changed in between would never be seen. */
  function draw() {
    const shadows = renderer.shadowMap.needsUpdate;
    renderer.render(scene, camera);
    if (shadows) renderer.info.render.frame++;
    if (chart.drawn) chart.drawn(renderer, camera);
  }
  function invalidate() {
    if (!queued) { queued = true; requestAnimationFrame(frame); }
  }
  function frame(now) {
    queued = false;
    if (flight) {
      flight.t0 = flight.t0 || now + flight.delay;   // counts from the first frame, which can take long
      const { from, goal, start, to, ms, t0, done, gliding } = flight;
      const p = ms ? clamp((now - t0) / ms, 0, 1) : 1;
      const k = to > start ? unfolded(p) : to < start ? 1 - unfolded(1 - p) : gliding ? 1 - (1 - p) ** 3 : p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
      look({
        target: controls.target.lerpVectors(from.target, goal.target, k), distance: lerp(from.distance, goal.distance, k),
        azimuth: lerp(from.azimuth, goal.azimuth, k), polar: lerp(from.polar, goal.polar, k)
      });
      if (to !== start || to !== shape) setShape(lerp(start, to, p));
      if (p < 1) invalidate();
      else {
        flight = null;
        controls.enabled = shape === 1;
        if (done) done(true);
      }
    } else if (controls.enabled) {
      controls.update();
      keepInside();
    }
    if (chart.move && chart.move(now)) {
      renderer.shadowMap.needsUpdate = true;
      invalidate();
    }
    draw();
    if (shape > 0.8) placeLabels();
  }


  /* ---------- Pointer ---------- */
  const ray = new THREE.Raycaster(), pointer = new THREE.Vector2();

  /* What the drawing has at a point of the screen: { group, piece }. The label of a group only gives the group. */
  function pick(clientX, clientY) {
    const { x, y } = toView(clientX, clientY);
    const label = taken.find(t => t.group && x > t.x && x < t.x + t.w && y > t.y && y < t.y + t.h);
    if (label) return { group: label.group };
    ray.setFromCamera(pointer.set(x / view.clientWidth * 2 - 1, 1 - y / view.clientHeight * 2), camera);
    const hit = ray.intersectObjects(chart.meshes)[0];
    return hit ? chart.found(hit.object, hit.instanceId, hit.point) : null;
  }

  function resize() {
    if (!view.clientWidth) return;
    camera.aspect = view.clientWidth / view.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(view.clientWidth, view.clientHeight, false);
    controls.maxDistance = chart.whole().distance * 1.15;
  }

  /* The drawing itself:
       labels             [{ el, at, group, below }], the most important one first
       space              a Box3 that the camera keeps looking at
       meshes, found()    what can be pointed at, and which { group, piece } the copy i of a mesh is, there
       isIn(group, part)  whether a group belongs to a part of the panel
       area(part)         a Box3 around the place of a part
       setShape(0…1), paint(marked, pointed)
       flat()             the camera position from which the chart looks like the picture on the page
       whole(), near(group), around(part)   other camera positions
       move(now)          optional: before each picture, returns whether something still moves by itself
       drawn(renderer, camera)   optional: after each picture */
  function start(drawing) {
    chart = drawing;
    for (const label of chart.labels) {
      label.el.classList.add('chart-tag');
      tags.append(label.el);
    }
    renderer.domElement.addEventListener('webglcontextrestored', () => { renderer.shadowMap.needsUpdate = true; invalidate(); });
    setShape(0);
    readTheme();
    draw();   // the first picture takes the longest: better now than during the opening
    new MutationObserver(readTheme).observe(document.documentElement, { attributeFilter: ['data-theme'] });

    return {
      /* Draws the same picture as the page. Resolves when the graphics card is done with it. */
      flat() {
        stop();
        resize();
        const from = chart.flat();
        setShape(0);
        look(from);
        controls.target.copy(from.target);
        draw();
        const gl = renderer.getContext(), sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        return new Promise(done => {
          (function check() {
            if (gl.isContextLost() || gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED) done();
            else requestAnimationFrame(check);
          })();
        });
      },
      /* Unfolds it, as soon as the page has faded it in */
      open: ms => fly(chart.whole(), ms, { delay: 250 }),
      /* Starts from what is on screen, also in the middle of the opening */
      close: ms => new Promise(done => { fly(chart.flat(), ms, { to: 0, done }); }),
      resize() { resize(); fly(chart.whole(), 0); },
      /* What is at a point of the screen: { group, piece } or null. It stays marked. */
      point(x, y) {
        const found = controls.enabled && x !== undefined ? pick(x, y) : null, before = pointed;
        pointed = found;
        if ((found && found.group) !== (before && before.group) || (found && found.piece) !== (before && before.piece)) paint();
        return found;
      },
      mark(part) { marked = part; paint(); },
      /* Whether a point of the screen is on a part: on one of its groups, or on the free place between them */
      isOn(part, x, y) {
        const found = pick(x, y);
        return found ? chart.isIn(found.group, part) : ray.ray.intersectsBox(chart.area(part));
      },
      zoom(factor) {
        const from = flight ? flight.goal : current();   // quick clicks add up
        fly({ ...from, distance: clamp(from.distance / factor, controls.minDistance, controls.maxDistance) }, 300);
      },
      reset: () => fly(chart.whole(), 600),
      /* Closer to one part, from the same side */
      show: part => fly(chart.around(part, current()), 700),
      /* A double click goes closer to a group, and back again */
      toggle(x, y) {
        const found = controls.enabled && current().distance > chart.whole().distance * 0.75 && pick(x, y);
        if (found) fly(chart.near(found.group, current()), 700); else this.reset();
      }
    };
  }

  return { scene, theme, controls, lightFrom, makeCopies, putCopy, paintCopy, facing, fit, fly, push, pick, invalidate, isUpright, isFlat: () => shape < 0.99, start };
}
