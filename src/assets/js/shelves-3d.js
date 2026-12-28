/* Homepage: Explore, as the piece of furniture that it is about. home.js loads this file when the panel is about to open.

   Cubes in a row, closed everywhere but at the front, where bars cross. In each are its boxes, as large as there is room.
   A shelf without boxes has a door, and behind it are some of its specimens. The texts are the links of the panel: they
   lie on the front of a box, above a shelf and below a specimen.

   On a large screen all shelves are in view, and a click comes closer to one of them. On a sheet there is always one
   shelf in front, and a finger pushes the next one into its place. One unit is an eighth of a cube. */
import * as THREE from 'three';
import { createStage, unfolded } from './chart-3d.js';
import { loadShape, sizeTo, addShape } from './habit-model.js';

const SIDE  = 8;             // of a cube, from the middle of one bar to the middle of the next
const BAR   = 0.7;
const REACH = 1.5 * BAR;     // the bars stick out beyond the last one they cross
const ROOM  = SIDE - BAR;    // between two bars
const WALL  = 0.16;
const LID   = 0.17;          // of the height of a box
const SLIT  = 0.2;           // the door, when the mouse is over it
const WIDE  = 1.95;          // the door, opened
const PLACE = { radius: 1.16, height: 2.5 };   // of a specimen behind the door
const LIT   = 1.5;           // the radius that its light is made for
const PEEK  = 700;           // ms that a door on a sheet opens a little, as it cannot be pointed at there

const { lerp, clamp, smoothstep, degToRad } = THREE.MathUtils;

export function createShelves(panel, { reduced, onShelf }) {
  const view  = panel.querySelector('.ex-body');
  const list  = panel.querySelector('.ex-shelves');
  const tabs  = Array.from(panel.querySelectorAll('.ex-tabs button'));
  const stage = createStage(view, {
    reduced,
    handling: {
      mouseButtons: { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN },
      touches: { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE },
      minPolarAngle: 0.9, maxPolarAngle: 1.6, minAzimuthAngle: -0.95, maxAzimuthAngle: 0.95   // the back is never seen
    }
  });
  const { scene, theme, controls, makeCopies, putCopy, paintCopy, fit, fly, invalidate } = stage;
  const isSheet = () => panel.classList.contains('sheet');
  const isLow   = matchMedia('(max-height: 480px)');   // a phone on its side: the texts are next to the shelf (home.css, 15)

  /* ---------- What is drawn ---------- */
  const shelves = Array.from(panel.querySelectorAll('.ex-shelf'), (el, i) => {
    const level = panel.querySelector('.ex-boxes[data-shelf="' + el.dataset.shelf + '"]');
    const links = Array.from(level.querySelectorAll('.ex-box'), el => ({ el })), isPiece = ({ el }) => !!el.dataset.model;
    return { el, level, tab: tabs[i], left: i * SIDE, boxes: links.filter(link => !isPiece(link)), pieces: links.filter(isPiece) };
  });
  const end = shelves.length * SIDE, posts = Array.from({ length: shelves.length + 1 }, (_, i) => i * SIDE);
  stage.lightFrom([end * 0.2, 26, 30], [end / 2, SIDE / 2, -SIDE / 2]);

  const furniture = new THREE.Group();
  scene.add(furniture);
  const add = copies => { furniture.add(copies.mesh, copies.lines); return copies; };
  const block = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, -0.5);   // its place is the corner at the front, at the bottom left

  /* The bars at the front and at the back, in one piece each */
  const frame = add(makeCopies(frameGeometry(posts), 2));
  putCopy(frame, 0, [1, 1, 1], [0, 0, 0]);
  putCopy(frame, 1, [1, 1, 1], [0, 0, -SIDE]);

  const parts = [
    ...posts.flatMap(x => [0, SIDE].map(y => [[BAR, BAR, SIDE - BAR], [x - BAR / 2, y - BAR / 2, -BAR]])),       // bars to the back
    ...posts.map(x => [[WALL, ROOM, SIDE - BAR], [x - WALL / 2, BAR / 2, -BAR]]),                                // walls
    ...shelves.flatMap(({ left }) => [0, SIDE].map(y => [[ROOM, WALL, SIDE - BAR], [left + BAR / 2, y - WALL / 2, -BAR]])),
    ...shelves.map(({ left }) => [[ROOM, ROOM, WALL], [left + BAR / 2, BAR / 2, -SIDE - BAR / 2]])
  ];
  const walls = add(makeCopies(block, parts.length));
  parts.forEach(([size, place], i) => putCopy(walls, i, size, place));

  /* Up to six boxes are on top of each other, more of them in two columns: they always fill the shelf */
  const boxes = shelves.flatMap(shelf => {
    const { boxes, left } = shelf, columns = Math.ceil(boxes.length / 6), rows = Math.ceil(boxes.length / columns), gap = 0.07;
    return boxes.map((box, n) => {
      const row = Math.floor(n / columns), inRow = Math.min(columns, boxes.length - row * columns);
      return Object.assign(box, {
        shelf, out: 0, later: 0.12 + 0.36 * n / boxes.length,
        w: ROOM / inRow - gap, h: ROOM / rows - gap,
        x: left + BAR / 2 + (n % columns) * ROOM / inRow + gap / 2, y: BAR / 2 + (rows - 1 - row) * ROOM / rows + gap / 2
      });
    });
  });
  const cardboard = add(makeCopies(block, boxes.length * 2));   // first the boxes, then their lids

  const doors = shelves.filter(shelf => !shelf.boxes.length).map(makeDoor);

  function makeDoor(shelf) {
    const geometry = doorGeometry(), hinge = new THREE.Group(), { left } = shelf;
    const mesh  = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ roughness: 0.5, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    const lines = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 30), new THREE.LineBasicMaterial({ transparent: true, opacity: 0.5 }));
    mesh.castShadow = mesh.receiveShadow = true;
    hinge.position.x = left + SIDE;
    hinge.add(mesh, lines);

    // behind it: a glass plate in the middle, a lamp, and the specimens in two rows
    const plate = add(makeCopies(block, 1, { transparent: true, depthWrite: false, roughness: 0.1, opacity: 0.22 })), height = SIDE / 2;
    putCopy(plate, 0, [ROOM, 0.1, SIDE - 2 * BAR], [left + BAR / 2, height, -BAR]);
    const lamp = new THREE.SpotLight(0xffeedd, 0, 0, 1.35, 1, 1);
    lamp.position.set(left + SIDE / 2, SIDE - 0.5, -0.8);
    lamp.target.position.set(left + SIDE / 2, 1.5, -SIDE * 0.85);
    // the sun does not shine in, it would leave hard shadows
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(SIDE, SIDE), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
    shade.position.set(left + SIDE / 2, SIDE / 2, -BAR);
    shade.castShadow = true;
    furniture.add(hinge, lamp, lamp.target, shade);

    const { pieces } = shelf, columns = Math.ceil(pieces.length / 2);
    pieces.forEach((piece, n) => {
      const floor = n < columns ? height + 0.1 : BAR / 2;
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: softSpot(), transparent: true, depthWrite: false, opacity: 0 }));
      const place = new THREE.Vector3(left + BAR / 2 + (n % columns + 0.5) * ROOM / columns, floor, -2.6);
      shadow.position.copy(place).setY(floor + 0.02);
      furniture.add(shadow);
      Object.assign(piece, { shelf, place, shadow, size: 0, turn: n * 1.3 });
    });
    return Object.assign(shelf, { door: { mesh, lines, hinge, plate, lamp, open: false, angle: 0, peek: 0 } });
  }

  /* The specimens are drawn like on their own page, each with its own light, into the picture of the shelves */
  let fetched = false;
  function fetchPieces() {
    if (fetched) return;
    fetched = true;
    shelves.flatMap(shelf => shelf.pieces).forEach(async piece => {
      const { model, solid, colors } = piece.el.dataset;
      try {
        const geometry = sizeTo(await loadShape(model), LIT);
        const own = new THREE.Scene(), eye = new THREE.PerspectiveCamera(), body = new THREE.Group();
        eye.position.set(2.8, 2, 2.8);
        addShape(own, eye, geometry, { colors: colors.split('|').filter(Boolean), solid: solid !== undefined });
        body.add(...own.children.filter(child => child.isMesh || child.isLine));
        own.add(body);
        geometry.computeBoundingBox();
        // as large as there is room while it turns
        const { min, max } = geometry.boundingBox, { array } = geometry.attributes.position;
        let round = 0;
        for (let i = 0; i < array.length; i += 3) round = Math.max(round, Math.hypot(array[i], array[i + 2]));
        Object.assign(piece, { own, eye, body, foot: -min.y, scale: Math.max(round / PLACE.radius, (max.y - min.y) / PLACE.height), height: max.y - min.y });
        invalidate();
      } catch (error) { console.error('No 3D shape:', error); }
    });
  }


  /* ---------- State ---------- */
  let current = null;    // the shelf that is close
  let hovered = null;    // { shelf, piece }: under the mouse, or with the focus of the keyboard
  let shape = 0, visible = false;

  const same = (a, b) => (a && a.shelf) === (b && b.shelf) && (a && a.piece) === (b && b.piece);
  function hover(found) {
    if (same(found, hovered)) return;
    hovered = found;
    view.classList.toggle('pointing', !!found && (found.shelf !== current || !!found.piece || isHandle(found)));
    if (found && found.shelf.door) fetchPieces();
    repaint();
  }
  const isHandle = ({ shelf, isDoor }) => !!shelf.door && (isDoor || !shelf.door.open);   // a click there moves the door
  const isOn = link => !!hovered && hovered.piece === link;

  function repaint() {
    paint();
    shelves.forEach(shelf => {
      shelf.el.classList.toggle('on', !!hovered && hovered.shelf === shelf && shelf !== current);
      [...shelf.boxes, ...shelf.pieces].forEach(link => link.el.classList.toggle('on', isOn(link)));
    });
    invalidate();
  }

  const color = new THREE.Color(), grey = new THREE.Color(0xd9d9d9), shade = new THREE.Color(0xb4b4b4), WHITE = new THREE.Color(0xffffff);
  function paint() {
    const line = (copies, i, strength) => copies.ink.setXYZW(i, 0, 0, 0, strength);
    [0, 1].forEach(i => { paintCopy(frame, i, color.copy(grey), true, false); line(frame, i, 0.35); });
    parts.forEach((_, i) => { paintCopy(walls, i, color.copy(i < posts.length * 2 ? grey : shade), true, false); line(walls, i, 0.25); });
    shelves.forEach(shelf => { shelf.color = new THREE.Color(getComputedStyle(shelf.el).getPropertyValue('--c').trim()); });
    boxes.forEach((box, i) => {
      const lit = !current || current === box.shelf || isSheet();
      [0, 1].forEach(lid => {
        color.copy(box.shelf.color).lerp(WHITE, lid ? 0.14 : 0);
        if (!lit) color.lerp(theme.surface, 0.55);
        paintCopy(cardboard, i + lid * boxes.length, color, true, isOn(box));
        if (!isOn(box)) line(cardboard, i + lid * boxes.length, lit ? 0.5 : 0.3);
      });
    });
    doors.forEach(shelf => {
      const { mesh, lines, plate } = shelf.door, on = !!hovered && hovered.shelf === shelf && !hovered.piece;
      mesh.material.color.set(0x14386c);
      if (current && current !== shelf && !isSheet()) mesh.material.color.lerp(theme.surface, 0.4);
      lines.material.color.copy(on ? theme.gold : WHITE);
      lines.material.opacity = on ? 1 : 0.22;
      paintCopy(plate, 0, color.copy(WHITE), true, false);
      plate.ink.setXYZW(0, 1, 1, 1, 0.7);
    });
  }

  /* A box: from the front into the shelf while the drawing unfolds, and a little out of it when it is pointed at */
  function putBox(box, i) {
    const { x, y, w, h, later, out } = box, k = unfolded(shape, later), size = smoothstep(k, 0, 0.35);
    const front = lerp(SIDE * 1.6, -0.12, k) + out * 0.85, depth = SIDE - BAR - 0.1, lid = h * LID, rim = 0.05;
    putCopy(cardboard, i, [w * size, (h - lid) * size, depth * size], [x + w / 2 * (1 - size), y, front]);
    putCopy(cardboard, i + boxes.length, [w * size, lid * size, (depth + rim) * size], [x + w / 2 * (1 - size), y + (h - lid) * size, front + rim]);
    box.front = front;
  }

  /* From flat (0) to 3D (1) */
  function setShape(value) {
    shape = value;
    furniture.scale.z = Math.max(0.002, unfolded(value));
    boxes.forEach(putBox);
    view.style.setProperty('--shown', smoothstep(value, 0.75, 1));
  }

  /* What moves by itself: a box that is pointed at, the door, and the specimens behind it */
  let last = 0;
  function move(now) {
    const passed = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!visible) return false;
    const towards = (value, goal, speed) => reduced || Math.abs(goal - value) < 0.002 ? goal : goal + (value - goal) * Math.exp(-speed * passed);
    let moved = false;

    boxes.forEach((box, i) => {
      const out = towards(box.out, isOn(box) ? 1 : !current && !isSheet() && hovered && hovered.shelf === box.shelf ? 0.3 : 0, 14);
      if (out === box.out) return;
      box.out = out;
      putBox(box, i);
      moved = true;
    });

    doors.forEach(shelf => {
      const { door, pieces, level } = shelf, { hinge, lamp } = door;
      const ajar = isSheet() ? now < door.peek : hovered && hovered.shelf === shelf;
      const angle = towards(door.angle, door.open ? WIDE : ajar ? SLIT : 0, door.open ? 4.5 : 7);
      if (now < door.peek) moved = true;
      if (angle !== door.angle) {
        door.angle = hinge.rotation.y = angle;
        lamp.intensity = 40 * smoothstep(angle, 0, 1.2);
        level.classList.toggle('open', angle > 1);
        moved = true;
      }
      pieces.forEach((piece, n) => {
        if (!piece.own) return;
        const size = towards(piece.size, angle < 0.02 ? 0 : isOn(piece) ? 1.13 : angle > 0.12 + n * 0.09 ? 1 : 0, 9);
        if (size !== piece.size) moved = true;
        piece.size = size;
        piece.shadow.scale.setScalar(Math.max(0.01, 2.9 * size));
        piece.shadow.material.opacity = 0.5 * Math.min(1, size);
        if (size && !reduced) {
          piece.turn += passed * (isOn(piece) ? 0.9 : 0.35);
          invalidate();
        }
      });
    });
    return moved;
  }


  /* ---------- After each picture: the specimens, and the texts on what is seen ---------- */
  const onScreen = new THREE.Matrix4(), point = new THREE.Vector3();

  function drawn(renderer, camera) {
    if (!visible) return;
    renderer.autoClear = false;
    shelves.flatMap(shelf => shelf.pieces).forEach(piece => {
      const { own, eye, body, place, foot, size, turn } = piece;
      if (!own || size < 0.02) return;
      // the same view, but in the size that the light of a specimen is made for: the depth in the picture is the same then
      const k = piece.scale / size;
      eye.position.copy(camera.position).sub(place).multiplyScalar(k).setY((camera.position.y - place.y) * k - foot);
      eye.quaternion.copy(camera.quaternion);
      Object.assign(eye, { fov: camera.fov, aspect: camera.aspect, near: camera.near * k, far: camera.far * k });
      eye.updateProjectionMatrix();
      body.rotation.y = turn;
      renderer.render(own, eye);
    });
    renderer.autoClear = true;
    placeTexts(camera);
  }

  /* Lays a text of w × h pixels on a rectangle that looks to the front, with its top left corner at x, y, z */
  function lay(el, w, h, { x, y, z, width, height }) {
    const e = onScreen.elements, W = view.clientWidth / 2, H = view.clientHeight / 2;
    const row = (i, by) => [(e[i] + e[i + 3]) * W * by, (e[i + 3] - e[i + 1]) * H * by, e[i + 3] * by];
    const right = row(0, width / w), down = row(4, -height / h);
    const corner = [0, 1, 2].map(n => row(0, x)[n] + row(4, y)[n] + row(8, z)[n] + row(12, 1)[n]);
    const [a, b, c] = [right, down, corner].map(list => list.map(n => (n / corner[2]).toPrecision(8)));
    el.style.transform = `matrix3d(${a[0]},${a[1]},0,${a[2]},${b[0]},${b[1]},0,${b[2]},0,0,1,0,${c[0]},${c[1]},0,1)`;
  }

  function placeTexts(camera) {
    onScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const at = (x, y, z) => {
      point.set(x, y, z).applyMatrix4(onScreen);
      return [(point.x + 1) / 2 * view.clientWidth, (1 - point.y) / 2 * view.clientHeight];
    };
    boxes.forEach(box => {
      const { el, x, y, w, h, front } = box;
      lay(el, el.clientWidth, el.clientHeight, { x, y: y + h * (1 - LID), z: front * furniture.scale.z, width: w, height: h * (1 - LID) });
    });
    placeNames(at);
    shelves.forEach(({ pieces }) => {
      pieces.forEach(piece => {
        const { place, el, scale = 1, height = 0 } = piece, [x, y] = at(place.x, place.y, 0.2 - BAR);   // on the edge that it stands on
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, 2px)`;
        // it is hit from its top down to its name
        const [middle, top] = at(place.x, place.y + height / scale, place.z), half = el.offsetWidth / 2;
        const side = Math.abs(at(place.x + PLACE.radius, place.y, place.z)[0] - middle);
        piece.area = { middle, left: Math.min(middle - side, x - half), right: Math.max(middle + side, x + half), top: top - 10, bottom: y + el.offsetHeight + 2 };
      });
    });
  }

  /* Above the ends of the bars around its shelf, and above everything else that is in the way */
  function placeNames(at) {
    if (isSheet() && isLow.matches) { shelves.forEach(({ el }) => { el.style.transform = ''; }); return; }
    const ends = posts.map(x => [at(x, SIDE + REACH, 0), at(x, SIDE + REACH, -SIDE)]), placed = [];
    shelves
      .map((shelf, i) => {
        const { el, left } = shelf, w = el.offsetWidth, h = el.offsetHeight;
        const x = at(left + SIDE / 2, SIDE, isSheet() ? 0 : -SIDE * 0.3)[0];
        const near = ends.flatMap((pair, j) => pair.filter(end => j === i || j === i + 1 || Math.abs(end[0] - x) < w / 2 + 30));
        return { el, x, y: Math.min(...near.map(end => end[1])), w, h };
      })
      .filter(({ el }) => !current || el === current.el)
      .sort((a, b) => b.y - a.y)
      .forEach(({ el, x, y, w, h }) => {
        placed.forEach(other => { if (Math.abs(other.x - x) < (other.w + w) / 2 + 16) y = Math.min(y, other.y - other.h); });
        y -= 12;
        placed.push({ x, y, w, h });
        el.style.transform = `translate(${(x - w / 2).toFixed(1)}px, ${(y - h).toFixed(1)}px)`;
      });
  }

  /* On the front of a box a text has the size that it has on screen when its shelf is close */
  function sizeTexts() {
    const unit = unitAt(near(shelves[0]).distance);
    boxes.forEach(({ el, w, h }) => {
      el.style.width = Math.round(w * unit) + 'px';
      el.style.height = Math.round(h * (1 - LID) * unit) + 'px';
    });
  }


  /* ---------- Camera positions ---------- */
  const corners = (from, to) => [from - REACH, to + REACH].flatMap(x => [-REACH, SIDE + REACH].flatMap(y => [0, -SIDE].map(z => new THREE.Vector3(x, y, z))));

  /* The space that the texts need at the edges, in pixels: [top, right, bottom, left] */
  function edges(shelf) {
    const text = (shelf || shelves[0]).el;
    if (!isSheet()) return shelf ? [text.offsetHeight + 44, 60, 76, 60] : [text.offsetHeight + 70, 60, 56, 60];
    const box = view.getBoundingClientRect(), row = tabs[0].getBoundingClientRect();
    return isLow.matches ? [8, 10, 8, text.offsetLeft + text.offsetWidth + 24] : [text.offsetHeight + 80, 8, box.bottom - row.top + 16, 8];
  }
  const all  = () => fit(corners(0, end), { azimuth: -0.3, polar: 1.38 }, edges());
  const near = shelf => fit(corners(shelf.left, shelf.left + SIDE).filter(p => !p.z), { azimuth: -0.17, polar: shelf.door ? 1.36 : 1.43 }, edges(shelf));
  const unitAt = distance => view.clientHeight / (2 * distance * Math.tan(degToRad(13)));   // pixels, at the front
  const goal = () => current ? near(current) : all();

  const chart = stage.start({
    labels: [],
    space: new THREE.Box3(new THREE.Vector3(0, 0, -SIDE), new THREE.Vector3(end, SIDE, 0)),
    meshes: [cardboard.mesh, frame.mesh, walls.mesh, ...doors.map(shelf => shelf.door.mesh)],
    found(mesh, i, { x }) {
      if (mesh === cardboard.mesh) { const box = boxes[i % boxes.length]; return { shelf: box.shelf, piece: box }; }
      const door = doors.find(shelf => shelf.door.mesh === mesh);
      return { shelf: door || shelves[clamp(Math.floor(x / SIDE), 0, shelves.length - 1)], isDoor: !!door };
    },
    flat: () => ({ ...goal(), azimuth: 0, polar: Math.PI / 2 }),
    whole: goal,
    setShape, paint, move, drawn
  });


  /* ---------- From one shelf to another ---------- */
  function sync() {
    const sheet = isSheet();
    panel.classList.toggle('near', !!current);
    list.inert = !!current;
    shelves.forEach(shelf => {
      const on = shelf === current;
      shelf.el.classList.toggle('near', on);
      shelf.level.classList.toggle('near', on || sheet);
      shelf.level.classList.toggle('current', on);
      shelf.level.inert = !on;
      if (shelf.tab) shelf.tab.setAttribute('aria-current', on);
      if (shelf.door && !on) shelf.door.open = false;
    });
    // on a sheet one finger, or the mouse, pushes the shelves instead of turning them
    controls.touches.ONE = sheet ? null : THREE.TOUCH.ROTATE;
    controls.mouseButtons.LEFT = sheet ? null : THREE.MOUSE.ROTATE;
    hovered = null;
    view.classList.remove('pointing');
    repaint();
  }

  function go(shelf, gliding) {
    const changed = shelf !== current, door = shelf && shelf.door;
    current = shelf;
    sync();
    if (door) {
      fetchPieces();
      if (!isSheet()) door.open = true;
    }
    controls.maxDistance = (isSheet() ? near(shelf) : all()).distance * 1.4;
    fly(goal(), gliding ? 420 : 850, {
      gliding,
      done: landed => { if (landed && changed && door && !door.open) { door.peek = performance.now() + PEEK; invalidate(); } }
    });
    if (changed) onShelf(shelf ? shelf.el.dataset.shelf : '');
  }
  const byName = name => shelves.find(shelf => shelf.el.dataset.shelf === String(name));

  /* The same with the keyboard: the link that had the focus is behind the camera now */
  function goByKey(shelf) {
    const from = current || shelves[0];
    go(shelf);
    const links = shelf ? [...shelf.level.querySelectorAll('.ex-back, .ex-all')] : [from.el];
    links.find(el => el.offsetWidth)?.focus({ preventScroll: true });
  }


  /* ---------- Pointer and keyboard ---------- */
  const isIn = (area, x, y) => !!area && x > area.left && x < area.right && y > area.top && y < area.bottom;

  function find(x, y) {
    const label = !current && shelves.find(({ el }) => isIn(el.getBoundingClientRect(), x, y));
    if (label) return { shelf: label };
    if (current && current.door && current.door.open) {
      const { left, top, width } = view.getBoundingClientRect(), k = view.clientWidth / width, atX = (x - left) * k, atY = (y - top) * k;
      const away = ({ area }) => Math.abs(area.middle - atX);
      const [piece] = current.pieces.filter(({ area }) => isIn(area, atX, atY)).sort((a, b) => away(a) - away(b));
      if (piece) return { shelf: current, piece };
    }
    const found = stage.pick(x, y);
    if (!found || (current && found.shelf === current) || isSheet()) return found;
    return { ...found, piece: undefined };   // from afar, a box stands for its shelf
  }

  function choose(found, e) {
    if (!found) { if (current && !isSheet()) go(null); return; }
    const { shelf, piece } = found;
    if (shelf !== current) go(shelf);
    else if (piece) {
      if (e.ctrlKey || e.metaKey) window.open(piece.el.href); else location.href = piece.el.href;
    } else if (isHandle(found)) {
      shelf.door.open = !shelf.door.open;
      invalidate();
    }
  }

  const fingers = new Set();
  let pressed = null;   // { x, y, at, by }: where and when it began, and how far it has pushed the shelves
  const isMouse = e => e.pointerType === 'mouse';

  view.addEventListener('pointermove', e => {
    if (!pressed) {
      if (isMouse(e) && !e.buttons && visible && controls.enabled) hover(e.target.closest('.ex-box-toolbar') ? null : find(e.clientX, e.clientY));
      return;
    }
    const by = e.clientX - pressed.x;
    if (Math.hypot(by, e.clientY - pressed.y) > 6) pressed.moved = true;
    if (!pressed.moved || !isSheet() || fingers.size > 1) return;
    // beyond the first and the last shelf it gets harder to push
    const i = shelves.indexOf(current), stuck = (by > 0 && !i) || (by < 0 && i === shelves.length - 1);
    const pushed = by * (stuck ? 0.25 : 1);
    stage.push((pressed.by - pushed) / pressed.unit);
    pressed.by = pushed;
  });
  view.addEventListener('pointerleave', () => hover(null));
  view.addEventListener('pointerdown', e => {
    fingers.add(e.pointerId);
    if (!visible) return;
    if (!isMouse(e) || !controls.enabled) hover(null);
    pressed = fingers.size > 1 ? null : { x: e.clientX, y: e.clientY, at: e.timeStamp, by: 0, unit: unitAt(near(current || shelves[0]).distance) };
    view.classList.add('dragging');
  });
  function release(e) {
    if (!fingers.delete(e.pointerId) || fingers.size) return;
    view.classList.remove('dragging');
    const was = pressed;
    pressed = null;
    if (!was || !visible) return;
    if (was.moved && isSheet()) {
      const by = e.clientX - was.x, quick = Math.abs(by) / (e.timeStamp - was.at) > 0.35;
      const i = shelves.indexOf(current) - (Math.abs(by) > (quick ? 24 : view.clientWidth * 0.3) ? Math.sign(by) : 0);
      go(shelves[clamp(i, 0, shelves.length - 1)], true);
    } else if (!was.moved && e.type === 'pointerup' && e.button === 0) {
      choose(find(e.clientX, e.clientY), e);
    }
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  view.addEventListener('touchmove', e => e.preventDefault(), { passive: false });   // or Chrome ignores a tap after a quick swipe
  view.querySelectorAll('.ex-box-toolbar').forEach(bar => bar.addEventListener('pointerdown', e => e.stopPropagation()));   // its buttons do not turn the shelves
  tabs.forEach((tab, i) => tab.addEventListener('click', () => go(shelves[i])));

  view.addEventListener('focusin', e => {
    if (!e.target.matches(':focus-visible')) return;
    const shelf = shelves.find(s => s.el === e.target || s.level.contains(e.target));
    if (!shelf) return;
    const piece = [...shelf.boxes, ...shelf.pieces].find(link => link.el === e.target);
    if (piece && shelf.door) shelf.door.open = true;
    hover(piece || e.target === shelf.el ? { shelf, piece } : null);
  });
  view.addEventListener('focusout', () => hover(null));
  document.addEventListener('keydown', e => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key], next = visible && step && current && shelves[shelves.indexOf(current) + step];
    if (next) goByKey(next);
  });

  return {
    /* The panel is open: draws the shelves flat, and unfolds them */
    async open(name) {
      visible = true;
      panel.classList.remove('drawn');
      current = byName(name) || (isSheet() ? shelves[0] : null);
      doors.forEach(({ door }) => { door.open = false; });
      sync();
      await chart.flat();
      if (!visible) return;
      sizeTexts();
      panel.classList.add('drawn');
      chart.open(1500);
    },
    close() { visible = false; hover(null); },
    go: name => goByKey(byName(name) || null),
    resize() {
      if (!visible) return;
      if (isSheet() && !current) current = shelves[0];
      sync();
      chart.resize();
      sizeTexts();
    }
  };
}


/* The bars seen from the front: where they cross they are one, and they stick out at every end */
function frameGeometry(posts) {
  const half = BAR / 2, end = posts[posts.length - 1], points = [];
  const add = (...list) => points.push(...list.map(([x, y]) => new THREE.Vector2(x, y)));
  add([-REACH, half], [-REACH, -half]);
  posts.forEach(x => add([x - half, -half], [x - half, -REACH], [x + half, -REACH], [x + half, -half]));
  add([end + REACH, -half], [end + REACH, half], [end + half, half], [end + half, SIDE - half], [end + REACH, SIDE - half], [end + REACH, SIDE + half]);
  [...posts].reverse().forEach(x => add([x + half, SIDE + half], [x + half, SIDE + REACH], [x - half, SIDE + REACH], [x - half, SIDE + half]));
  add([-REACH, SIDE + half], [-REACH, SIDE - half], [-half, SIDE - half], [-half, half]);
  const outline = new THREE.Shape(points);
  posts.slice(0, -1).forEach(x => outline.holes.push(new THREE.Path(
    [[half, half], [half, SIDE - half], [SIDE - half, SIDE - half], [SIDE - half, half]].map(([dx, y]) => new THREE.Vector2(x + dx, y))
  )));
  return new THREE.ExtrudeGeometry(outline, { depth: BAR, bevelEnabled: false }).translate(0, 0, -BAR);
}

/* From the hinge to the left. It covers half of the bars around the shelf. */
function doorGeometry() {
  const r = 0.46, shape = new THREE.Shape(), corner = (x, y, from) => shape.absarc(x, y, r, from, from + Math.PI / 2, false);
  corner(-r, SIDE - r, 0);
  corner(r - SIDE, SIDE - r, Math.PI / 2);
  corner(r - SIDE, r, Math.PI);
  corner(-r, r, Math.PI * 1.5);
  return new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelThickness: 0.05, bevelSize: 0.05, bevelOffset: -0.05, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, 0.06);
}

/* A shadow without edges, below a specimen */
let spot = null;
function softSpot() {
  if (spot) return spot;
  const canvas = document.createElement('canvas'), size = canvas.width = canvas.height = 128, context = canvas.getContext('2d');
  const fade = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  fade.addColorStop(0, 'rgba(0,0,0,1)');
  fade.addColorStop(0.35, 'rgba(0,0,0,.75)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = fade;
  context.fillRect(0, 0, size, size);
  return spot = new THREE.CanvasTexture(canvas);
}
