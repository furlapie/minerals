/* Homepage: the opened Mohs chart. home.js loads this file when the card is about to open.
   Dragging moves the chart, the wheel or two fingers zoom, the right button or two fingers turn it.

   Every chip is one mineral of one specimen, in its main color. The flat chart of the page and the
   3D one are made of the same chips: in the flat one the minerals of a column are stacked, in the
   3D one each mineral has a tower of its own, the most common one at the back.
   One unit is a quarter of a degree, the distance between two columns. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const RADIUS = 0.44;   // of a chip
const HEIGHT = 0.24;   // of a chip in the 3D chart
const TIP    = 0.45;   // of the point on top of a tower
const FOV    = 26;
const FRONT  = 1.5;    // from the first row to the front edge of the base

const { lerp, clamp, smoothstep, degToRad } = THREE.MathUtils;
const xOf = hardness => (hardness - 1) * 4;

export function createChart(view, data, { flatPlot, overlays, reduced }) {

  /* ---------- What is drawn ---------- */
  const towers = [], chips = [];
  for (const { at, minerals, chips: inColumn } of data.columns) {
    let first = 0;
    minerals.forEach((mineral, i) => {
      const tower = { mineral, at, x: xOf(at), z: i + 1 - minerals.length, height: mineral.count * HEIGHT, first: chips.length };
      for (let level = 0; level < mineral.count; level++) {
        chips.push({ ...inColumn[first + level], tower, level, stacked: first + level });
      }
      first += mineral.count;
      towers.push(tower);
    });
  }
  const topOf = tower => chips[tower.first + tower.mineral.count - 1];
  const depth = Math.max(...data.columns.map(c => c.minerals.length));
  const LEFT  = -1.5, RIGHT = 37.5, BACK = -depth;   // the edges of the base

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  const scene  = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 400);

  const sun = new THREE.DirectionalLight(0xffffff, 2.7);
  sun.position.set(2, 26, 20);
  sun.target.position.set(18, 0, -2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.05;
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 22, bottom: -14, near: 1, far: 90 });
  scene.add(sun, sun.target, new THREE.AmbientLight(0xffffff, 1.4));

  /* Many copies of one shape, with thin lines along the edges. A line has its own color and opacity. */
  function makeCopies(geometry, count) {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({
      roughness: 0.55, flatShading: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1
    }), count);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;

    const outline = new THREE.InstancedBufferGeometry();
    outline.setAttribute('position', new THREE.EdgesGeometry(geometry).attributes.position);
    outline.setAttribute('place', mesh.instanceMatrix);
    outline.setAttribute('ink', new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4));
    outline.instanceCount = count;
    const lines = new THREE.LineSegments(outline, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'attribute mat4 place; attribute vec4 ink; varying vec4 vInk; void main() { vInk = ink; gl_Position = projectionMatrix * modelViewMatrix * place * vec4(position, 1.0); }',
      fragmentShader: 'varying vec4 vInk; void main() { gl_FragColor = vInk; \n#include <colorspace_fragment>\n }'
    }));
    lines.frustumCulled = false;
    lines.renderOrder = 1;
    scene.add(mesh, lines);
    return { mesh, ink: outline.attributes.ink };
  }
  const stack = makeCopies(new THREE.CylinderGeometry(RADIUS, RADIUS, 1, 6).translate(0, 0.5, 0), chips.length);
  const tips  = makeCopies(new THREE.ConeGeometry(RADIUS, 1, 6).translate(0, 0.5, 0), towers.length);

  /* The base: a ruler, with a line for every degree */
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(RIGHT - LEFT, 0.5, FRONT - BACK).translate((LEFT + RIGHT) / 2, -0.25, (FRONT + BACK) / 2),
    new THREE.MeshStandardMaterial({ roughness: 0.9, transparent: true })
  );
  base.receiveShadow = true;
  const marks = [];
  for (let x = 0; x <= 36; x++) {
    const back = x % 4 ? FRONT - 0.35 : BACK + 0.4;
    marks.push(x, 0.01, FRONT - 0.1, x, 0.01, back);
  }
  const ruler = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(marks, 3)),
    new THREE.LineBasicMaterial({ transparent: true, depthWrite: false })
  );

  /* Lies on the base: the zone that is marked, or the range of the mineral that is pointed at */
  const band = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  band.visible = false;
  scene.add(base, ruler, band);


  /* A zone goes from just after the hardness of one tool to the hardness of the next */
  const isIn  = (tower, { from, upTo }) => tower.at > from && tower.at <= upTo;
  const edges = ({ from, upTo }) => [Math.max(LEFT, xOf(from) + 0.5), Math.min(RIGHT, xOf(upTo) + 0.5)];


  /* ---------- Colors ---------- */
  const theme = {};
  const color = new THREE.Color();
  let zone = null, pointed = null;

  function readTheme() {
    const style = getComputedStyle(view);
    for (const name of ['ink', 'surface', 'surface-2', 'border', 'muted', 'gold']) theme[name] = new THREE.Color(style.getPropertyValue('--' + name).trim());
    base.material.color.copy(theme['surface-2']);
    ruler.material.color.copy(theme.muted);
    band.material.color.copy(theme.gold);
    paint();
  }

  function paint() {
    const isLit  = tower => !zone || isIn(tower, zone);
    const inkFor = (copies, i, tower, chip) => {
      const lit = isLit(tower), on = pointed && pointed.tower === tower && (!pointed.chip || pointed.chip === chip);
      if (!lit) color.lerp(theme.surface, 0.82);
      copies.mesh.setColorAt(i, color);
      const light = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
      const line  = on ? theme.gold : light > 0.12 ? { r: 0, g: 0, b: 0 } : { r: 1, g: 1, b: 1 };
      copies.ink.setXYZW(i, line.r, line.g, line.b, on ? 1 : lit ? 0.45 : 0.1);
    };
    chips.forEach((chip, i) => { color.set(chip.color); inkFor(stack, i, chip.tower, chip); });
    towers.forEach((tower, i) => { color.set(topOf(tower).color); inkFor(tips, i, tower, topOf(tower)); });
    for (const copies of [stack, tips]) copies.mesh.instanceColor.needsUpdate = copies.ink.needsUpdate = true;

    const range = pointed && pointed.tower.mineral;
    band.visible = shape > 0.99 && !!(zone || (range && range.high > range.low));
    if (zone && !range) {
      const [from, to] = edges(zone);
      band.scale.set(to - from, 1, FRONT - BACK);
      band.position.set((from + to) / 2, 0.012, (FRONT + BACK) / 2);
      band.material.opacity = 0.16;
    } else if (range) {
      band.scale.set(xOf(range.high) - xOf(range.low), 1, 0.18);
      band.position.set((xOf(range.low) + xOf(range.high)) / 2, 0.014, FRONT - 0.55);
      band.material.opacity = 0.9;
    }
    invalidate();
  }


  /* ---------- From flat (0) to 3D (1): the softest minerals go first ---------- */
  const place = new THREE.Matrix4();
  let shape = 0, flatHeight = 0.2;

  function setShape(value) {
    shape = value;
    const height = lerp(flatHeight, HEIGHT, smoothstep(value, 0, 1)), gap = lerp(0, 0.16, value);
    for (const tower of towers) tower.k = smoothstep(value * 1.5 - tower.x / 36 * 0.5, 0, 1);
    chips.forEach(({ tower, level, stacked }, i) => {
      place.makeScale(1, height * (1 - gap), 1).setPosition(tower.x, lerp(stacked, level, tower.k) * height, tower.z * tower.k);
      stack.mesh.setMatrixAt(i, place);
    });
    towers.forEach((tower, i) => {
      place.makeScale(1, Math.max(TIP * tower.k, 0.001), 1)
        .setPosition(tower.x, (lerp(chips[tower.first].stacked, 0, tower.k) + tower.mineral.count) * height - gap * height, tower.z * tower.k);
      tips.mesh.setMatrixAt(i, place);
    });
    for (const { mesh } of [stack, tips]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = mesh.boundingBox = null;
    }
    base.material.opacity = ruler.material.opacity = smoothstep(value, 0.15, 0.7);
    tags.style.opacity = smoothstep(value, 0.8, 1);
    renderer.shadowMap.needsUpdate = true;
  }


  /* ---------- Labels: HTML, so they are sharp and keep their size. One is hidden when there is no room for it. ---------- */
  const tags = document.createElement('div');
  tags.className = 'mh-tags';
  view.append(renderer.domElement, tags);
  const labels = [
    ...data.scale.map(({ degree, name, owned }) => ({
      name, number: degree, kind: 'degree' + (owned ? '' : ' missing'), at: new THREE.Vector3(xOf(degree), 0, FRONT + 0.3)
    })),
    ...towers.slice().sort((a, b) => b.mineral.count - a.mineral.count).map(tower => ({
      name: tower.mineral.name, number: tower.mineral.count, tower, at: new THREE.Vector3(tower.x, tower.height + TIP, tower.z)
    }))
  ];
  for (const label of labels) {
    const number = document.createElement('b');
    number.textContent = label.number;
    label.el = document.createElement('span');
    label.el.className = 'mh-tag ' + (label.kind || '');
    label.el.append(...(label.tower ? [label.name + ' ', number] : [number, ' ' + label.name]));
    tags.append(label.el);
  }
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
    const order = pointed ? [...labels].sort((a, b) => (b.tower === pointed.tower) - (a.tower === pointed.tower)) : labels;
    for (const label of order) {
      if (!label.w) { label.w = label.el.offsetWidth; label.h = label.el.offsetHeight; }
      point.copy(label.at).project(camera);
      const center = (point.x + 1) / 2 * w;
      const x = clamp(center - label.w / 2, 4, w - label.w - 4), y = (1 - point.y) / 2 * h + (label.tower ? -label.h - 4 : 6);
      const lit  = !label.tower || !zone || isIn(label.tower, zone);
      const free = lit && point.z < 1 && center > 0 && center < w && y > 0 && y + label.h < h
        && !taken.some(t => x < t.x + t.w + 3 && x + label.w + 3 > t.x && y < t.y + t.h && y + label.h > t.y);
      label.el.classList.toggle('off', !free);
      label.el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
      if (free) taken.push({ x, y, w: label.w, h: label.h, tower: label.tower });
    }
  }


  /* ---------- Camera ---------- */
  const controls = new OrbitControls(camera, view);
  Object.assign(controls, {
    enabled: false, enableDamping: !reduced, dampingFactor: 0.12, zoomToCursor: true, zoomSpeed: 1.4, rotateSpeed: 0.6,
    minDistance: 7, minPolarAngle: 0.25, maxPolarAngle: 1.54, minAzimuthAngle: -1.4, maxAzimuthAngle: 1.4,
    mouseButtons: { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE },
    touches: { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE }
  });
  controls.addEventListener('change', invalidate);
  const around = new THREE.Spherical();

  /* A view is a target, a distance and two angles */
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

  /* The view from which the flat plot of the page is seen */
  function flatView() {
    const { left, width, bottom, height } = flatPlot(), unit = width / 36;
    flatHeight = height / data.tallest / unit;
    return {
      target: new THREE.Vector3((view.clientWidth / 2 - left) / unit, (bottom - view.clientHeight / 2) / unit, 0),
      distance: view.clientHeight / unit / 2 / Math.tan(degToRad(FOV / 2)), azimuth: 0, polar: Math.PI / 2
    };
  }

  /* The view from which a part of the base, with the towers on it, fills the space */
  const isUpright = () => view.clientWidth < view.clientHeight * 1.2;
  function fit([from, to], inside, { azimuth, polar }) {
    const w = view.clientWidth, h = view.clientHeight, before = current();
    const [top, right, bottom, left] = isUpright() ? [70, 40, 34, 20] : [40, 24, 50, 24];
    const points = [from, to].flatMap(x => [BACK, FRONT].map(z => new THREE.Vector3(x, 0, z)))
      .concat(inside.map(t => new THREE.Vector3(t.x, t.height + TIP, t.z)));
    const goal = { target: new THREE.Vector3((from + to) / 2, 2, 0), distance: 80, azimuth, polar };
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
  /* The whole chart. On an upright screen it is seen more from its soft end, so that it fills the height. */
  const home = () => fit([LEFT, RIGHT], towers, isUpright()
    ? { azimuth: degToRad(-58), polar: degToRad(56) }
    : { azimuth: degToRad(-26), polar: degToRad(68) });

  /* The chart can't be moved out of sight */
  const space = new THREE.Box3(new THREE.Vector3(LEFT, 0, BACK), new THREE.Vector3(RIGHT, Math.max(...towers.map(t => t.height)) + TIP, FRONT));
  function keepInside() {
    point.copy(controls.target);
    space.clampPoint(controls.target, controls.target);
    camera.position.add(controls.target).sub(point);
  }

  /* Moves the camera, and unfolds the chart if it isn't yet (or folds it). It can interrupt another flight. */
  let flight = null, queued = false;
  function stop() {
    if (flight && flight.done) flight.done(false);
    flight = null;
    controls.enabled = false;
  }
  function fly(goal, ms, { to = 1, delay = 0, done } = {}) {
    stop();
    flight = { from: current(), goal, start: shape, to, ms: reduced ? 0 : ms, delay, done };
    invalidate();
  }

  function invalidate() {
    if (!queued) { queued = true; requestAnimationFrame(frame); }
  }
  function frame(now) {
    queued = false;
    if (flight) {
      flight.t0 = flight.t0 || now + flight.delay;   // counts from the first frame, which can take long
      const { from, goal, start, to, ms, t0, done } = flight;
      const p = ms ? clamp((now - t0) / ms, 0, 1) : 1, k = p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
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
    renderer.render(scene, camera);
    if (shape > 0.8) placeLabels();
  }


  /* ---------- Pointer ---------- */
  const ray = new THREE.Raycaster(), pointer = new THREE.Vector2();

  /* The tower whose name is at a point of the screen, or the chip that is there */
  function pick(clientX, clientY) {
    const { x, y } = toView(clientX, clientY);
    const label = taken.find(t => t.tower && x > t.x && x < t.x + t.w && y > t.y && y < t.y + t.h);
    if (label) return { tower: label.tower };
    ray.setFromCamera(pointer.set(x / view.clientWidth * 2 - 1, 1 - y / view.clientHeight * 2), camera);
    const hit = ray.intersectObjects([stack.mesh, tips.mesh])[0];
    if (!hit) return null;
    const chip = hit.object === stack.mesh ? chips[hit.instanceId] : topOf(towers[hit.instanceId]);
    return { tower: chip.tower, chip };
  }

  function resize() {
    if (!view.clientWidth) return;
    camera.aspect = view.clientWidth / view.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(view.clientWidth, view.clientHeight, false);
    controls.maxDistance = home().distance * 1.15;
  }
  renderer.domElement.addEventListener('webglcontextrestored', () => { renderer.shadowMap.needsUpdate = true; invalidate(); });

  setShape(0);
  readTheme();
  renderer.render(scene, camera);   // the first picture takes the longest: better now than during the opening
  new MutationObserver(readTheme).observe(document.documentElement, { attributeFilter: ['data-theme'] });

  return {
    /* Draws the same picture as the flat chart of the page. Resolves when the graphics card is done with it. */
    flat() {
      stop();
      resize();
      const from = flatView();
      setShape(0);
      look(from);
      controls.target.copy(from.target);
      renderer.render(scene, camera);
      const gl = renderer.getContext(), sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      return new Promise(done => {
        (function check() {
          if (gl.isContextLost() || gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED) done();
          else requestAnimationFrame(check);
        })();
      });
    },
    /* Unfolds it, as soon as the page has faded it in */
    open: ms => fly(home(), ms, { delay: 250 }),
    /* Starts from what is on screen, also in the middle of the opening */
    close: ms => new Promise(done => { fly(flatView(), ms, { to: 0, done }); }),
    resize() { resize(); fly(home(), 0); },
    /* What is at a point of the screen: { tower, chip } or null. It stays marked. */
    point(x, y) {
      const found = controls.enabled && x !== undefined ? pick(x, y) : null, before = pointed;
      pointed = found;
      if ((found && found.tower) !== (before && before.tower) || (found && found.chip) !== (before && before.chip)) paint();
      return found;
    },
    mark(range) { zone = range; paint(); },
    zoom(factor) {
      const from = flight ? flight.goal : current();   // quick clicks add up
      fly({ ...from, distance: clamp(from.distance / factor, controls.minDistance, controls.maxDistance) }, 300);
    },
    reset: () => fly(home(), 600),
    /* Closer to one tower or to one zone, from the same side */
    showTower: tower => fly(fit([tower.x - 2, tower.x + 2], [tower], current()), 700),
    showZone: zone => fly(fit(edges(zone), towers.filter(t => isIn(t, zone)), current()), 700),
    /* A double click goes closer to a tower, and back again */
    toggle(x, y) {
      const found = controls.enabled && current().distance > home().distance * 0.75 && pick(x, y);
      if (found) this.showTower(found.tower); else this.reset();
    }
  };
}
