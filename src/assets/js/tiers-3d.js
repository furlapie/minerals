/* Homepage: the opened tiers. home.js loads this file when the card is about to open.

   Every tier is a glass box with one cube for each of its specimens. The flat column of the page is made of the
   same cubes, without any depth and without gaps: it first gets its depth, and then comes apart.
   One unit is the side of a cube and its gap. */
import * as THREE from 'three';
import { createStage, unfolded } from './chart-3d.js';

const SIZE  = 0.88;   // of a cube
const GLASS = 0.12;   // from the cubes to the glass
const SPACE = 1.5;    // between two boxes

const { lerp, smoothstep, degToRad } = THREE.MathUtils;
const WHITE = new THREE.Color(0xffffff);

export function createChart(view, data, { flatPlot, overlays, reduced }) {
  const stage = createStage(view, { overlays, reduced });
  const { theme, makeCopies, putCopy, paintCopy, facing, fit, isUpright } = stage;

  /* ---------- What is drawn ---------- */
  const tallest = Math.max(...data.map(t => t.specimens.length));
  const side    = Math.max(2, Math.round(Math.cbrt(tallest / 2.5)));   // cubes next to each other, and behind each other
  const height  = Math.ceil(tallest / side ** 2);
  const WIDTH   = data.length * (side + SPACE) - SPACE;                // of the five boxes

  const cubes = [];
  const boxes = data.map(({ tier, column, specimens }, i) => {
    const count = specimens.length;
    const box = { tier, column, count, left: i * (side + SPACE), layers: Math.ceil(count / side ** 2) };
    // Every layer begins at the back right, so where the top one is not full, the gap is at the front left
    specimens.forEach((piece, n) => {
      const right = n % side;
      cubes.push({ box, piece, right, behind: side - 1 - Math.floor(n / side) % side, layer: Math.floor(n / side ** 2), inRow: Math.min(side, count - n + right) });
    });
    return box;
  });

  stage.lightFrom([WIDTH * 0.1, height * 2 + 8, 16], [WIDTH / 2, 0, -side / 2]);
  const unit  = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const solid = makeCopies(unit, cubes.length);
  const glass = makeCopies(unit, boxes.length, { transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.2 });

  const color = new THREE.Color();
  function paint(marked, pointed) {
    for (const box of boxes) {
      const style = getComputedStyle(box.column);
      box.color = new THREE.Color(style.getPropertyValue('--t').trim());
      box.glass = new THREE.Color(style.getPropertyValue('--glass').trim());
      box.fade  = Number(style.getPropertyValue('--fade'));
    }
    const isLit = box => !marked || box.tier === marked.tier;

    cubes.forEach(({ box, piece, layer }, i) => {
      const isGroup = !!pointed && pointed.group === box, isPiece = isGroup && pointed.piece === piece;
      // Lighter towards the top, mixed like the gradient of the flat column
      color.copy(box.color).convertLinearToSRGB().lerp(WHITE, box.fade * layer / Math.max(1, box.layers - 1)).convertSRGBToLinear();
      if (isPiece) color.copy(theme.gold);
      paintCopy(solid, i, color, isLit(box), isGroup && !pointed.piece);
    });
    boxes.forEach((box, i) => {
      const on = (marked && isLit(box)) || (pointed && pointed.group === box);
      paintCopy(glass, i, box.glass, true, false);
      const line = on ? theme.gold : theme.muted;
      glass.ink.setXYZW(i, line.r, line.g, line.b, on ? 1 : isLit(box) ? 0.8 : 0.25);
    });
  }

  /* From flat (0) to 3D (1): the first tier goes first */
  let flat = { step: side, height: 1 };
  function setShape(value) {
    const apart = lerp(1, SIZE, smoothstep(value, 0.45, 1));
    boxes.forEach((box, i) => {
      const k = box.k = unfolded(value, i * 0.07), rim = GLASS * k;
      box.x = lerp(i * flat.step, box.left, k);
      box.rise = lerp(flat.height * box.count / tallest / Math.max(1, box.layers), 1, k);   // of one layer
      putCopy(glass, i,
        [side + 2 * rim, lerp(flat.height, height, k) + rim, side * k + 2 * rim + 0.001],
        [box.x + side / 2, 0, -side / 2 * k - lerp(0.01, 0, k)]);
    });
    cubes.forEach(({ box: { k, x, rise }, right, behind, layer, inRow }, i) => {
      const wide = lerp(side / inRow, 1, k);   // seen flat, every row fills the whole width
      putCopy(solid, i,
        [wide * apart, rise * apart, Math.max(k * apart, 0.001)],
        [x + side - (right + 0.5) * wide, (layer + (1 - apart) / 2) * rise, -(behind + 0.5) * k]);
    });
    solid.lines.material.uniforms.opacity.value = smoothstep(value, 0.3, 1);
    glass.mesh.material.opacity = 0.07 * smoothstep(value, 0.3, 1);
  }

  /* ---------- Labels: the tag of a tier below its box, and the number of specimens above its back edge ---------- */
  const label = (box, content) => {
    const el = document.createElement('span');
    el.dataset.tier = box.tier;
    el.append(content);
    return el;
  };
  const labels = boxes.flatMap(box => [
    { el: label(box, box.column.querySelector('.tier-tag').cloneNode(true)), at: new THREE.Vector3(box.left + side / 2, 0, 0.6), group: box, below: true },
    { el: label(box, box.count), at: new THREE.Vector3(box.left + side / 2, height + GLASS, -side), group: box }
  ]);

  /* ---------- Camera positions ---------- */
  const corners = (from, to) => [from, to].flatMap(x => [0, height].flatMap(y => [-side, 0].map(z => new THREE.Vector3(x, y, z))));
  const panel = overlays.find(el => el.classList.contains('lens-hud'));   // lies on the drawing, except on a sheet
  const frame = (from, to, angles) => fit(corners(from, to), angles,
    isUpright() ? [64, 24, 44, 24] : [44, 70, 56, panel.closest('.sheet') ? 24 : panel.offsetLeft + panel.offsetWidth + 34]);
  const near = (box, from) => frame(box.left - 1, box.left + side + 1, from);
  const boxOf = part => boxes.find(box => box.tier === part.tier);

  return stage.start({
    labels, setShape, paint,
    isIn: (box, part) => box.tier === part.tier,
    space: new THREE.Box3(new THREE.Vector3(0, 0, -side), new THREE.Vector3(WIDTH, height, 0)),
    area: part => new THREE.Box3(new THREE.Vector3(boxOf(part).left, 0, -side), new THREE.Vector3(boxOf(part).left + side, height, 0)).expandByScalar(GLASS),
    meshes: [solid.mesh],
    found: (mesh, i) => ({ group: cubes[i].box, piece: cubes[i].piece }),
    flat: () => {
      const { left, width, step, bottom, height: pixels } = flatPlot(), unit = width / side;
      flat = { step: step / unit, height: pixels / unit };
      return facing({ left, bottom, unit });
    },
    whole: () => frame(0, WIDTH, isUpright()
      ? { azimuth: degToRad(-42), polar: degToRad(62) }
      : { azimuth: degToRad(-33), polar: degToRad(66) }),
    near,
    around: (part, from) => near(boxOf(part), from)
  });
}
