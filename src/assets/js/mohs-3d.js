/* Homepage: the opened Mohs chart. home.js loads this file when the card is about to open.

   Every chip is one mineral of one specimen, in its main color. The flat chart of the page and the
   3D one are made of the same chips: in the flat one the minerals of a column are stacked, in the
   3D one each mineral has a tower of its own, the most common one at the back.
   One unit is a quarter of a degree, the distance between two columns. */
import * as THREE from 'three';
import { createStage, unfolded } from './chart-3d.js';

const RADIUS = 0.44;   // of a chip
const HEIGHT = 0.24;   // of a chip in the 3D chart
const TIP    = 0.45;   // of the point on top of a tower
const FRONT  = 1.5;    // from the first row to the front edge of the base

const { lerp, smoothstep, degToRad } = THREE.MathUtils;
const xOf = hardness => (hardness - 1) * 4;

export function createChart(view, data, { flatPlot, overlays, reduced }) {
  const stage = createStage(view, { overlays, reduced });
  const { scene, theme, makeCopies, putCopy, paintCopy, facing, fit, isUpright } = stage;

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

  stage.lightFrom([2, 26, 20], [18, 0, -2]);
  const stack = makeCopies(new THREE.CylinderGeometry(RADIUS, RADIUS, 1, 6).translate(0, 0.5, 0), chips.length);
  const tips  = makeCopies(new THREE.ConeGeometry(RADIUS, 1, 6).translate(0, 0.5, 0), towers.length);

  /* The base is a ruler, with a line for every degree. It and what lies on it are see-through, so their order is
     given: sorted by distance, the base would sometimes be drawn over the rest. */
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(RIGHT - LEFT, 0.5, FRONT - BACK).translate((LEFT + RIGHT) / 2, -0.25, (FRONT + BACK) / 2),
    new THREE.MeshStandardMaterial({ roughness: 0.9, transparent: true })
  );
  base.receiveShadow = true;
  base.renderOrder = -3;
  const marks = [];
  for (let x = 0; x <= 36; x++) {
    const back = x % 4 ? FRONT - 0.35 : BACK + 0.4;
    marks.push(x, 0.01, FRONT - 0.1, x, 0.01, back);
  }
  const ruler = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(marks, 3)),
    new THREE.LineBasicMaterial({ transparent: true, depthWrite: false })
  );
  ruler.renderOrder = -1;

  /* Lies on the base: the zone that is marked, or the range of the mineral that is pointed at */
  const band = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  band.renderOrder = -2;
  band.visible = false;
  scene.add(base, ruler, band);

  /* A zone goes from just after the hardness of one tool to the hardness of the next */
  const isIn  = (tower, { from, upTo }) => tower.at > from && tower.at <= upTo;
  const edges = ({ from, upTo }) => [Math.max(LEFT, xOf(from) + 0.5), Math.min(RIGHT, xOf(upTo) + 0.5)];

  const color = new THREE.Color();
  function paint(zone, pointed) {
    base.material.color.copy(theme['surface-2']);
    ruler.material.color.copy(theme.muted);
    band.material.color.copy(theme.gold);
    const paintIn = (copies, i, tower, chip) => {
      const on = pointed && pointed.group === tower && (!pointed.piece || pointed.piece === chip);
      paintCopy(copies, i, color.set(chip.color), !zone || isIn(tower, zone), on);
    };
    chips.forEach((chip, i) => paintIn(stack, i, chip.tower, chip));
    towers.forEach((tower, i) => paintIn(tips, i, tower, topOf(tower)));

    const range = pointed && pointed.group.mineral;
    band.visible = !stage.isFlat() && !!(zone || (range && range.high > range.low));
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
  }

  /* From flat (0) to 3D (1): the softest minerals go first */
  let flatHeight = 0.2;
  function setShape(value) {
    const height = lerp(flatHeight, HEIGHT, unfolded(value)), gap = lerp(0, 0.16, value);
    for (const tower of towers) tower.k = unfolded(value, tower.x / 72);
    chips.forEach(({ tower, level, stacked }, i) => {
      putCopy(stack, i, [1, height * (1 - gap), 1], [tower.x, lerp(stacked, level, tower.k) * height, tower.z * tower.k]);
    });
    towers.forEach((tower, i) => {
      const y = (lerp(chips[tower.first].stacked, 0, tower.k) + tower.mineral.count) * height - gap * height;
      putCopy(tips, i, [1, Math.max(TIP * tower.k, 0.001), 1], [tower.x, y, tower.z * tower.k]);
    });
    base.material.opacity = ruler.material.opacity = smoothstep(value, 0.15, 0.7);
  }

  /* ---------- Labels: the ten minerals of the scale, then the towers from the highest down ---------- */
  const label = (className, ...content) => {
    const el = document.createElement('span');
    el.className = className;
    el.append(...content.map(part => {
      if (typeof part === 'string') return part;
      const b = document.createElement('b');
      b.textContent = part;
      return b;
    }));
    return el;
  };
  const labels = [
    ...data.scale.map(({ degree, name, owned }) => ({
      el: label('degree' + (owned ? '' : ' missing'), degree, ' ' + name), at: new THREE.Vector3(xOf(degree), 0, FRONT + 0.3), below: true
    })),
    ...towers.slice().sort((a, b) => b.mineral.count - a.mineral.count).map(tower => ({
      el: label('', tower.mineral.name + ' ', tower.mineral.count), at: new THREE.Vector3(tower.x, tower.height + TIP, tower.z), group: tower
    }))
  ];

  /* ---------- Camera positions ---------- */
  /* A part of the base with the towers on it */
  const frame = ([from, to], inside, angles) => fit(
    [from, to].flatMap(x => [BACK, FRONT].map(z => new THREE.Vector3(x, 0, z)))
      .concat(inside.map(t => new THREE.Vector3(t.x, t.height + TIP, t.z))),
    angles, isUpright() ? [70, 40, 34, 20] : [40, 24, 50, 24]);

  return stage.start({
    labels, isIn, setShape, paint,
    space: new THREE.Box3(new THREE.Vector3(LEFT, 0, BACK), new THREE.Vector3(RIGHT, Math.max(...towers.map(t => t.height)) + TIP, FRONT)),
    area: zone => new THREE.Box3(new THREE.Vector3(edges(zone)[0], -0.5, BACK), new THREE.Vector3(edges(zone)[1], 0, FRONT)),
    meshes: [stack.mesh, tips.mesh],
    found: (mesh, i) => {
      const chip = mesh === stack.mesh ? chips[i] : topOf(towers[i]);
      return { group: chip.tower, piece: chip };
    },
    flat: () => {
      const { left, width, bottom, height } = flatPlot(), unit = width / 36;
      flatHeight = height / data.tallest / unit;
      return facing({ left, bottom, unit });
    },
    // On an upright screen it is seen more from its soft end, so that it fills the height
    whole: () => frame([LEFT, RIGHT], towers, isUpright()
      ? { azimuth: degToRad(-58), polar: degToRad(56) }
      : { azimuth: degToRad(-26), polar: degToRad(68) }),
    near: (tower, from) => frame([tower.x - 2, tower.x + 2], [tower], from),
    around: (zone, from) => frame(edges(zone), towers.filter(t => isIn(t, zone)), from)
  });
}
