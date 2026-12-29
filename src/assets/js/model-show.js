/* Catalog, 3D view: one shape on the whole screen. It flies there from its card and grows, while the others shrink
   into a strip below it. A click on one of these puts it in the middle, and the large one goes back into the strip.
   Dragging turns the shape, the wheel or two fingers come closer.

   The large shape is drawn on a canvas that covers the window (collection-3d.js calls frame()). The small ones keep
   the canvas of their card: it moves into the strip and back.

   Some habits have older models as well (_data/oldModels.json). Buttons below the text put one of them in place of
   today's, until another shape is chosen or the show is closed. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const EASE = 'cubic-bezier(.25,.75,.2,1)';
const { lerp, clamp } = THREE.MathUtils;

/* `distance` is that of the camera, `fill` the part of its picture that a shape takes up */
export function createShow({ tiles, load, setScene, draw, resize, pause, reduced, distance, fill }) {
  const show = document.getElementById('modelShow');
  const [stage, grip, strip, row, text, tip] = ['stage', 'grip', 'strip', 'row', 'text', 'tip'].map(name => show.querySelector('.show-' + name));
  const [kind, name, more, go, past] = ['kind', 'name', 'more', 'go', 'past'].map(part => text.querySelector('.show-' + part));
  const tall = matchMedia('(max-aspect-ratio: 1/1)');   // the text is below the shape, and not next to it
  const MS = reduced ? 0 : 800;

  let state = 'closed';                    // loading, opening, open, closing
  let renderer = null, controls = null;
  let width = 0, height = 0, middle = null;
  let chosen = null, listed = [];          // the large shape, and all that the filters let through
  let asked = null;                        // the shape that was clicked last: it is the large one as soon as it is ready
  let wanted = null, leave = false;        // the distance that the wheel asked for · Back was pressed while the show was opening
  let asking = null;                       // the older model that was clicked last, see goBackTo()
  const flights = new Map();               // the shapes on the large canvas, the front one last: tile → { from, home, start, distance }

  tiles.forEach(tile => {
    tile.slot = document.createElement('button');
    tile.slot.type = 'button';
    tile.slot.className = 'show-slot';
  });
  const tileOf = slot => tiles.find(tile => tile.slot === slot);
  const inStrip = new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting }) => {
    const tile = tileOf(target);
    tile.inStrip = isIntersecting;
    if (isIntersecting) load(tile).then(() => {
      target.classList.add('ready');
      if (state === 'open') resize(tile, small(tile));
    });
  }), { root: strip, rootMargin: '0px 200px' });


  /* ---------- Places: where a shape is on the screen, and how large ---------- */
  const placeOf = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, d: r.width * fill }; };
  const small   = tile => Math.min(512, Math.round(tile.canvas.offsetWidth * devicePixelRatio));

  /* Where the flight of a shape is now. k goes from 0 to 1. */
  function flightAt({ from, home, start }, now) {
    const k = MS ? 1 - (1 - clamp((now - start) / MS, 0, 1)) ** 4 : 1, to = home ? placeOf(home) : middle;
    return { k, x: lerp(from.x, to.x, k), y: lerp(from.y, to.y, k), d: lerp(from.d, to.d, k) };
  }

  /* The strip shows all shapes, in as few rows as possible. Where they would be too small, it has one row that scrolls. */
  function measure() {
    width = show.clientWidth;
    height = show.clientHeight;
    const n = listed.length, gap = 6, most = clamp(height * 0.09, 52, 104);
    let columns = n, size = Math.min(most, 64);
    for (let rows = 1; rows <= 3; rows++) {
      const fits = Math.floor((width - 48 + gap) / Math.ceil(n / rows)) - gap;
      if (fits < 54) continue;
      columns = Math.ceil(n / rows);
      size = Math.min(fits, most);
      break;
    }
    row.style.gridTemplateColumns = `repeat(${columns}, ${size}px)`;
    row.style.gridAutoRows = size + 'px';
    strip.hidden = n < 2;

    // the shape stands in the middle of the window, or of what the text leaves free, and is as large as it can be there
    const [left, top, below] = tall.matches ? [0, 40, text.offsetHeight] : [text.offsetWidth + 20, 0, 0];
    const free = height - top - below - strip.offsetHeight, { wide, up, down } = chosen.extent;
    const d = Math.min((width - left) * 0.94 / wide, free * 1.84 / (up + down), Math.min(width, free) * 1.5);
    middle = { x: Math.max(width / 2, left + d * wide / 2), y: top + free / 2 + (up - down) * d / 4, d };

    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(8e6 / (width * height)));   // never more than 8 million pixels
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    if (stage.width !== Math.floor(width * ratio) || stage.height !== Math.floor(height * ratio)) renderer.setSize(width, height, false);
  }


  /* ---------- Drawing ---------- */
  function frame(now) {
    if (!flights.size) return;
    renderer.clear();
    for (const [tile, flight] of flights) {
      const { camera, scene } = tile, at = flightAt(flight, now);
      if (at.k < 1 || flight.home) {
        camera.position.setLength(lerp(flight.distance, distance, at.k));
      } else if (wanted) {
        const length = lerp(camera.position.length(), wanted, 0.18);
        camera.position.setLength(length);
        if (Math.abs(length - wanted) < 0.002) wanted = null;
      }
      if (tile === chosen && controls) controls.update();
      camera.zoom = at.d / (height * fill);
      camera.setViewOffset(width, height, width / 2 - at.x, height / 2 - at.y, width, height);
      renderer.clearDepth();
      renderer.render(scene, camera);
      if (at.k === 1 && flight.home && state === 'open') land(tile);
    }
  }

  /* The large canvas gives a shape back to its small one */
  function land(tile) {
    flights.delete(tile);
    tile.camera.zoom = tile.camera.aspect = 1;
    tile.camera.position.setLength(distance);
    tile.camera.clearViewOffset();
    tile.large = false;
    draw(tile);
    tile.slot.classList.remove('out');
  }

  /* The large canvas takes a shape over from its small one */
  function take(tile, from) {
    const now = performance.now();
    if (chosen) putInPlace(chosen, null);
    if (controls) controls.dispose();
    controls = null;
    wanted = null;
    if (chosen && chosen !== tile) {
      flights.set(chosen, { from: flightAt(flights.get(chosen), now), home: chosen.canvas, start: now, distance: chosen.camera.position.length() });
      chosen.slot.removeAttribute('aria-current');
    }
    flights.delete(tile);   // so it is the last one, in front of the others
    chosen = asked = tile;
    measure();
    flights.set(tile, { from: from || middle, home: null, start: now, distance: tile.camera.position.length() });
    tile.large = true;
    tile.hovered = false;
    tile.slot.classList.add('out');
    tile.slot.setAttribute('aria-current', 'true');
    steer(tile);
  }

  function steer(tile) {
    controls = new OrbitControls(tile.camera, grip);
    Object.assign(controls, { enableDamping: true, enablePan: false, autoRotate: !reduced, autoRotateSpeed: 1.2, minDistance: 2.9, maxDistance: 10 });
    controls.addEventListener('start', () => { controls.autoRotate = false; wanted = null; });   // it stays the way it was turned
  }

  function describe(tile) {
    const { card } = tile, link = card.querySelector('.model-name'), n = Number(card.dataset.count);
    const crystal = card.closest('.model-group').dataset.kind === 'crystal';
    kind.textContent = crystal ? 'Crystal' : 'Non-crystalline habit';
    name.textContent = link.textContent;
    more.textContent = crystal ? card.querySelector('.model-what').textContent : card.title;
    go.firstElementChild.textContent = n === 1 ? 'See the specimen' : 'See the ' + n + ' specimens';
    for (const a of [name, more, go]) a.href = link.href;
    tile.old ||= JSON.parse(card.dataset.old || '[]');
    if (past.contains(document.activeElement)) go.focus({ preventScroll: true });   // that button goes away, and the arrow keys need a place in the show
    past.hidden = !tile.old.length;
    past.classList.remove('busy');
    asking = null;                         // one that is still on its way comes too late
    past.firstElementChild.replaceChildren(...[...tile.old, null].map((model, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = model ? i + 1 : 'Today';
      button.setAttribute('aria-label', model ? `Version ${i + 1}, ${model.date}: ${model.note}` : 'The model of today');
      button.addEventListener('click', () => goBackTo(tile, model));
      return button;
    }));
    tellVersion(tile, null);
    if (!reduced) text.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 450, delay: 180, fill: 'backwards', easing: EASE });
  }


  /* ---------- Older models of the same habit ---------- */
  function tellVersion(tile, model) {
    [...past.firstElementChild.children].forEach((button, i) => button.setAttribute('aria-pressed', String((tile.old[i] || null) === model)));
    past.lastElementChild.textContent = model ? model.date + ': ' + model.note : tile.old.length + (tile.old.length === 1 ? ' older version' : ' older versions');
  }

  /* Swaps what is drawn for this shape, seen from the same side: an older model, or with null the one of today */
  function putInPlace(tile, model) {
    if ((tile.model || null) === model) return;
    const { scene, camera, extent, lines, shine } = tile;
    tile.today ||= { scene, camera, extent, lines, shine };
    Object.assign(tile, model ? model.parts : tile.today, { model });
    tile.camera.position.copy(camera.position);
    tile.camera.quaternion.copy(camera.quaternion);
    tile.shine(tile.light);
  }

  async function goBackTo(tile, model) {
    if (tile !== chosen || state === 'closing') return;
    asking = model;
    if (model && !model.parts) {
      past.classList.add('busy');
      try {
        const parts = await setScene(`/habits/old/${model.file}.stl`, !model.crystal);
        await renderer.compileAsync(parts.scene, parts.camera);
        model.parts = parts;
      } catch (error) {
        console.error('No older model:', error);
      }
      if (asking === model) past.classList.remove('busy');
    }
    if (asking !== model || tile !== chosen || state === 'closing' || state === 'closed' || (model && !model.parts)) return;
    past.classList.remove('busy');
    const turning = controls.autoRotate;
    controls.dispose();
    putInPlace(tile, model);
    steer(tile);
    controls.autoRotate = turning;
    tellVersion(tile, model);
    measure();
    if (!reduced) stage.animate([{ opacity: 0.15 }, { opacity: 1 }], { duration: 350, easing: 'ease-out' });
  }


  /* ---------- Opening, choosing another one, closing ---------- */

  /* While they fly, the strip may not cut the shapes off. So it does not scroll then, it is moved. */
  let scrolled = 0;
  function hold(on) {
    if (on) scrolled = strip.scrollLeft;
    strip.classList.toggle('flying', on);
    row.style.transform = on && scrolled ? 'translateX(' + -scrolled + 'px)' : '';
    if (!on) strip.scrollLeft = scrolled;
  }
  const centred = slot => slot.offsetLeft - (strip.clientWidth - slot.offsetWidth) / 2;

  /* A small canvas flies between the strip, where it is, and its card. If the card is out of sight, it appears or disappears in the strip. */
  function fly(canvas, card, direction, i) {
    const here = canvas.getBoundingClientRect(), delay = MS ? Math.min(i * 5, 160) : 0;
    const seen = card && card.bottom > 0 && card.top < innerHeight;
    const there = seen ? { opacity: 1, transform: `translate(${card.left - here.left}px, ${card.top - here.top}px) scale(${card.width / here.width})` }
                       : { opacity: 0, transform: 'translate(20%, 20%) scale(.6)' };
    const steps = [there, { opacity: 1, transform: 'none' }];
    return canvas.animate(steps, { duration: MS - delay, delay, direction, fill: 'both', easing: EASE });
  }

  const rest = () => new Promise(done => setTimeout(done, MS + 30));

  async function open(tile, sudden) {
    if (state !== 'closed') return;
    state = 'loading';
    asked = tile;
    const problem = await prepare(tile).catch(error => error);
    if (state !== 'loading' || asked !== tile) return;   // Back was pressed before there was anything to see
    if (problem) {   // without it, the text of the card is still a link
      state = 'closed';
      console.error('The model could not be opened:', problem);
      location.href = tile.card.querySelector('.model-name').href;
      return;
    }
    state = 'opening';
    leave = false;
    listed = Array.from(document.querySelectorAll('.model-card:not([hidden])'), card => tiles.find(t => t.card === card));
    const places = new Map(listed.map(t => [t, t.scene && !sudden ? t.canvas.getBoundingClientRect() : null]));

    row.replaceChildren(...listed.map(t => t.slot));
    listed.forEach(t => {
      t.slot.setAttribute('aria-label', [t.card.querySelector('.model-name'), t.card.querySelector('.model-what')].map(el => el.textContent).join(', '));
      t.slot.append(t.canvas);
      inStrip.observe(t.slot);
    });
    document.documentElement.style.overflow = 'hidden';
    describe(tile);
    show.showModal();
    const from = places.get(tile);
    take(tile, from && { x: from.left + from.width / 2, y: from.top + from.height / 2, d: from.width * fill });
    strip.scrollLeft = centred(tile.slot);
    hold(true);
    pause(MS);
    listed.forEach((t, i) => { if (t !== tile && t.scene) fly(t.canvas, places.get(t), 'normal', i).finished.then(a => a.cancel()); });
    show.classList.add('on');
    if (!sudden) await rest();
    hold(false);
    listed.forEach(t => resize(t, small(t)));
    state = 'open';
    if (leave) close();
  }

  /* The large canvas is made with the first shape that is pointed at, so it is ready when that one is clicked */
  async function prepare(tile) {
    await load(tile);
    if (!tile.scene) throw new Error('no shape');
    if (!renderer) {
      renderer = new THREE.WebGLRenderer({ canvas: stage, antialias: true, alpha: true });
      renderer.autoClear = false;
    }
    await renderer.compileAsync(tile.scene, tile.camera);
  }

  async function choose(tile) {
    if (state !== 'open' || tile === asked) return;
    asked = tile;
    await prepare(tile).catch(() => {});
    if (state !== 'open' || tile !== asked || tile === chosen) return;
    if (!tile.scene) { asked = chosen; return; }
    const from = flights.has(tile) ? flightAt(flights.get(tile), performance.now()) : placeOf(tile.canvas);
    hideTip();
    describe(tile);
    take(tile, from);
    strip.scrollTo({ left: centred(tile.slot), behavior: reduced ? 'auto' : 'smooth' });
    history.replaceState({ ...history.state, model: tile.el.dataset.model }, '');
  }

  async function close() {
    if (state === 'loading') { state = 'closed'; scrollFreely(); }
    if (state === 'opening') leave = true;
    if (state !== 'open') return;
    state = 'closing';
    hideTip();
    const tile = chosen, now = performance.now(), box = tile.el.getBoundingClientRect();
    putInPlace(tile, null);
    if (box.top < 0 || box.bottom > innerHeight) tile.card.scrollIntoView({ block: 'center', behavior: 'instant' });
    hold(true);
    [...flights.keys()].forEach(t => { if (t !== tile) land(t); });
    pause(MS);
    const back = [];
    listed.forEach((t, i) => {
      if (t === tile || !t.scene) return;
      const card = t.el.getBoundingClientRect();
      if (card.bottom > 0 && card.top < innerHeight) resize(t);
      back.push(fly(t.canvas, card, 'reverse', i));
    });
    controls.dispose();
    controls = null;
    flights.set(tile, { from: flightAt(flights.get(tile), now), home: tile.el, start: now, distance: tile.camera.position.length() });
    show.classList.remove('on');
    await rest();
    finish(back);
  }

  /* Everything is back in its card */
  function finish(animations = []) {
    putInPlace(chosen, null);
    [...flights.keys()].forEach(land);
    if (controls) controls.dispose();
    controls = null;
    hold(false);
    chosen.slot.removeAttribute('aria-current');
    listed.forEach(t => {
      t.el.append(t.canvas);
      t.inStrip = false;
      resize(t);
    });
    inStrip.disconnect();
    animations.forEach(a => a.cancel());
    renderer.clear();
    renderer.setSize(1, 1, false);   // the large canvas needs no memory while it is not seen
    state = 'closed';
    show.classList.remove('on');
    show.close();
    document.documentElement.style.overflow = '';
    chosen.card.querySelector('.model-name').focus({ preventScroll: true });
    chosen = asked = null;
    scrollFreely();
  }


  /* ---------- What the visitor does ---------- */

  /* The show is a step in the history of the browser, so Back closes it. The page may not scroll by itself then: it goes to the card. */
  function enter(tile) {
    if (state !== 'closed') return;
    history.scrollRestoration = 'manual';
    history.pushState({ ...history.state, model: tile.el.dataset.model }, '');
    open(tile);
  }
  const back = () => { if (history.state?.model) history.back(); else close(); };
  const scrollFreely = () => { if (!history.state?.model) history.scrollRestoration = 'auto'; };
  window.addEventListener('popstate', () => {
    const tile = tiles.find(t => t.el.dataset.model === history.state?.model);
    if (tile) { if (state === 'closed') open(tile); else choose(tile); }
    else if (state === 'closed') scrollFreely();
    else close();
  });
  show.querySelector('.lens-close').addEventListener('click', back);
  show.addEventListener('cancel', e => { e.preventDefault(); back(); });                     // Escape
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && state === 'loading') back(); });
  show.addEventListener('close', () => { if (state === 'open') { finish(); back(); } });     // the browser closed it by itself

  show.addEventListener('keydown', e => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step || !asked) return;
    e.preventDefault();
    choose(listed[(listed.indexOf(asked) + step + listed.length) % listed.length]);
  });
  show.addEventListener('wheel', e => {
    e.preventDefault();
    e.stopPropagation();
    if (state !== 'open') return;
    const by = (e.deltaY || e.deltaX) * (e.deltaMode ? 30 : 1);
    if (strip.contains(e.target) && strip.scrollWidth > strip.clientWidth) { strip.scrollLeft += by; return; }
    controls.autoRotate = false;
    wanted = clamp((wanted || chosen.camera.position.length()) * (e.ctrlKey ? 1.01 : 1.0014) ** by, controls.minDistance, controls.maxDistance);
  }, { capture: true, passive: false });

  /* The name of the small shape under the mouse */
  function hideTip() { tip.classList.remove('on'); }
  row.addEventListener('click', e => { const slot = e.target.closest('.show-slot'); if (slot) choose(tileOf(slot)); });
  row.addEventListener('pointerover', e => {
    const slot = e.target.closest('.show-slot'), tile = slot && tileOf(slot);
    if (!tile || tile === chosen || e.pointerType !== 'mouse' || state !== 'open') return;
    const { card } = tile, box = slot.getBoundingClientRect();
    tip.firstElementChild.textContent = card.querySelector('.model-name').textContent;
    tip.lastElementChild.textContent = card.querySelector('.model-what').textContent;
    const half = tip.offsetWidth / 2 + 8;
    tip.style.left = clamp(box.left + box.width / 2, half, width - half) + 'px';
    tip.style.top = box.top - 6 + 'px';
    tip.classList.add('on');
    listed.forEach(t => { t.hovered = t === tile; });
  });
  row.addEventListener('pointerleave', () => { hideTip(); listed.forEach(t => { t.hovered = false; }); });

  new ResizeObserver(() => {
    if (state !== 'open') return;
    measure();
    flights.get(chosen).from = middle;
    listed.forEach(t => resize(t, small(t)));
  }).observe(show);

  return { open: enter, reopen: tile => open(tile, true), prepare, frame, get isOpen() { return show.open; } };
}
