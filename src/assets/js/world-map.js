/* The world map as something that can be moved: used by the homepage (home.js, 7) and by the specimen pages (specimen.js, 3).
   Zooming changes the viewBox of the drawing instead of scaling it with CSS, so the coastlines stay sharp at every size. */
window.worldMap = function ({ stage, svg, pins = [], pinSize = () => 1, here, canMove, onMove, onChoose }) {
  const clamp   = (n, min, max) => Math.min(Math.max(n, min), max);
  const lerp    = (a, b, t) => a + (b - a) * t;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const make    = (tag, attributes) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const key in attributes) el.setAttribute(key, attributes[key]);
    return el;
  };

  let touch = false;   // the last pointer was a finger
  document.addEventListener('pointerdown', e => { touch = e.pointerType !== 'mouse'; }, true);

  /* ---- The visible part of the map ---- */
  const { x: left, y: top, width, height } = svg.viewBox.baseVal;
  const FULL    = { x: left, y: top, w: width, h: height };
  const CLOSEST = 0.2;   // map units per screen pixel: about 100 metres
  const view    = { ...FULL };
  let queued = false, flight = 0;

  const draw  = () => { queued = false; placePins(); svg.setAttribute('viewBox', view.x + ' ' + view.y + ' ' + view.w + ' ' + view.h); };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
  const narrowest = () => CLOSEST * stage.getBoundingClientRect().width;

  /* Map units per screen pixel, and the map point under a screen point */
  function locate(px = 0, py = 0) {
    const r = stage.getBoundingClientRect();
    const k = Math.max(view.w / r.width, view.h / r.height);
    return {
      k,
      x: view.x + view.w / 2 + (px - r.left - r.width  / 2) * k,
      y: view.y + view.h / 2 + (py - r.top  - r.height / 2) * k
    };
  }
  function centerOn(x, y) {
    view.x = clamp(x, FULL.x, FULL.x + FULL.w) - view.w / 2;   // the map can't be dragged out of sight
    view.y = clamp(y, FULL.y, FULL.y + FULL.h) - view.h / 2;
  }
  function zoomAt(px, py, factor) {
    flight++;
    const before = locate(px, py);
    const cx = view.x + view.w / 2, cy = view.y + view.h / 2;
    view.w = clamp(view.w / factor, narrowest(), FULL.w);
    view.h = view.w * FULL.h / FULL.w;
    centerOn(cx, cy);
    const after = locate(px, py);
    centerOn(view.x + view.w / 2 + before.x - after.x, view.y + view.h / 2 + before.y - after.y);
    queue();
  }
  function flyView(to, ms) {
    if (!(to.w > 0)) return;   // the page has no size at the moment, as in a minimized window: that is not a view to go to
    const from = { ...view }, t0 = performance.now(), id = ++flight;
    (function step(now) {
      if (id !== flight) return;
      const p = ms && !reduced ? clamp((now - t0) / ms, 0, 1) : 1, k = 1 - Math.pow(1 - p, 3);
      for (const key in view) view[key] = lerp(from[key], to[key], k);
      draw();
      if (p < 1) requestAnimationFrame(step);
    })(t0);
  }

  /* The view that shows a part of the map with some space around it, as large as the card allows */
  function around({ x, y, width, height }, space = 1.5) {
    const r = stage.getBoundingClientRect(), k = space * Math.max(width / r.width, height / r.height);
    const w = Math.max(k * Math.min(r.width, r.height * FULL.w / FULL.h), narrowest()), h = w * FULL.h / FULL.w;
    return { x: x + width / 2 - w / 2, y: y + height / 2 - h / 2, w, h };
  }

  /* ---- Pins: a dot for a known place, a dashed circle if only the region or the country is known.
     Dots that would touch are one dot, until the map is closer. The place with the name `here` is marked. ---- */
  const layer = make('g', { class: 'map-pins' });
  svg.append(layer);
  let drawn = [], arrangement = '';

  /* One pixel of a pin in map units. Close to the ground the pins are larger. */
  const pinUnit = () => locate().k * Math.min(1.6, (FULL.w / view.w) ** 0.12) * pinSize();

  function placePins() {
    const unit = pinUnit(), groups = [];
    for (const pin of pins) {   // the largest first
      const near = pin.exact && groups.find(g => g.exact && Math.hypot(g.x - pin.x, g.y - pin.y) < 9 * unit);
      if (!near) { groups.push({ ...pin, places: [pin] }); continue; }
      near.places.push(pin);
      near.count += pin.count;
      near.x += (pin.x - near.x) * pin.count / near.count;
      near.y += (pin.y - near.y) * pin.count / near.count;
    }
    svg.style.setProperty('--px', unit);

    const now = groups.map(g => g.places.map(p => p.i).join('+')).join();
    if (now === arrangement) return;
    arrangement = now;
    const isHere = g => g.places.some(p => p.name === here);
    drawn = groups.sort((a, b) => a.exact - b.exact || isHere(a) - isHere(b));
    layer.replaceChildren(...drawn.map(g => {
      const size = Math.sqrt(g.count), dot = 2.1 + 0.55 * size;
      g.radius = g.exact ? dot + 3.6 : 10 + 1.5 * size;
      if (g.places.length > 1) g.name = g.places.length + ' places';
      g.pin = make('g', { class: 'map-pin ' + (g.exact ? 'exact' : 'rough') + (isHere(g) ? ' here' : ''), style: '--x: ' + g.x.toFixed(1) + 'px; --y: ' + g.y.toFixed(1) + 'px' });
      g.pin.append(make('circle', { class: 'halo', r: g.radius }));
      if (g.exact) g.pin.append(make('circle', { class: 'ring', r: dot + 1.3 }), make('circle', { class: 'dot', r: dot }));
      return g.pin;
    }));
  }
  const numbered = list => list.map((pin, i) => ({ ...pin, i, exact: pin.kind === 'place' }));
  function setPins(list) {
    pins = numbered(list);
    arrangement = '';
    placePins();
  }

  /* The nearest pin. A finger is less exact than the mouse. */
  function pinAt(px, py) {
    const { x, y } = locate(px, py), unit = pinUnit(), reach = touch ? 20 : 9;
    const away = g => Math.hypot(g.x - x, g.y - y) / unit;
    return drawn
      .filter(g => away(g) < (g.exact ? Math.max(g.radius, reach) : g.radius))
      .sort((a, b) => b.exact - a.exact || away(a) - away(b))[0];
  }

  /* A dot that stands for several places: closer, until they are apart. False if they already are, or cannot be. */
  let wentCloser = -1000;
  const busy = () => performance.now() - wentCloser < 500;   // the second half of a double click
  const isGroup = found => !!found && !!found.places && found.places.length > 1;
  function goCloser(found) {
    if (!isGroup(found) || view.w <= narrowest() * 1.01) return false;
    const xs = found.places.map(p => p.x), ys = found.places.map(p => p.y), x = Math.min(...xs), y = Math.min(...ys);
    wentCloser = performance.now();
    flyView(around({ x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }), 700);
    return true;
  }

  /* ---- One finger or the mouse moves the map, two fingers also zoom. A click or tap without moving is `onChoose`. ---- */
  const fingers = new Map();
  let moved = false;
  const middle = () => {
    const p = Array.from(fingers.values());
    return {
      x: p.reduce((s, f) => s + f.x, 0) / p.length,
      y: p.reduce((s, f) => s + f.y, 0) / p.length,
      d: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1 : 1
    };
  };

  stage.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !canMove(e)) return;
    if (!fingers.size) moved = false;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
    flight++;
    stage.setPointerCapture(e.pointerId);
    stage.classList.add('dragging');
  });
  stage.addEventListener('pointermove', e => {
    const f = fingers.get(e.pointerId);
    if (!f) { if (!touch) onMove(e.clientX, e.clientY); return; }
    if (Math.hypot(e.clientX - f.x0, e.clientY - f.y0) > 6 || fingers.size > 1) moved = true;
    if (!moved) return;
    onMove();
    const a = middle();
    f.x = e.clientX; f.y = e.clientY;
    const b = middle(), k = locate(b.x, b.y).k;
    centerOn(view.x + view.w / 2 - (b.x - a.x) * k, view.y + view.h / 2 - (b.y - a.y) * k);
    if (b.d !== a.d) zoomAt(b.x, b.y, b.d / a.d);
    queue();
  });
  const lift = e => {
    if (!fingers.delete(e.pointerId) || fingers.size) return;
    stage.classList.remove('dragging');
    if (!moved && e.type === 'pointerup' && !busy()) onChoose(e);
  };
  stage.addEventListener('pointerup', lift);
  stage.addEventListener('pointercancel', lift);
  stage.addEventListener('pointerleave', () => { if (!touch) onMove(); });

  // Chrome ignores every tap for half a second after a quick swipe, unless the swipe is cancelled
  stage.addEventListener('touchmove', e => { if (fingers.size) e.preventDefault(); }, { passive: false });

  /* The wheel, the buttons, and a double click or double tap: closer, and back again to `start` */
  function controls({ isOpen, tools, start }) {
    stage.addEventListener('wheel', e => {
      if (!isOpen()) return;
      e.preventDefault();
      onMove();
      zoomAt(e.clientX, e.clientY, Math.exp(-clamp(e.deltaY, -120, 120) * 0.0015));
    }, { passive: false });

    stage.addEventListener('dblclick', e => {
      if (!isOpen() || busy()) return;
      onMove();
      if (view.w < start().w * 0.98) flyView(start(), 450);
      else zoomAt(e.clientX, e.clientY, 2.5);
    });

    tools.addEventListener('click', e => {
      const button = e.target.closest('button');
      if (!button) return;
      onMove();
      if (button.dataset.zoom === 'reset') { flyView(start(), 450); return; }
      const r = stage.getBoundingClientRect();
      zoomAt(r.left + r.width / 2, r.top + r.height / 2, button.dataset.zoom === 'in' ? 2 : 1 / 2);
    });
  }

  pins = numbered(pins);
  return { FULL, view, make, locate, flyView, around, setPins, placePins, pinAt, isGroup, goCloser, controls, layer, drawn: () => drawn };
};
