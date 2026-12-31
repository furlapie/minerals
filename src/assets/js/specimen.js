/* Specimen page.
   1 photo, full screen · 2 composition · 3 map · 4 previous and next */
(function () {
  const root = document.getElementById('detail');
  if (!root) return;

  const page    = document.documentElement;
  const { base, photos } = root.dataset;   // of the collection (lib/catalogs.js)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $       = (selector, from = document) => from.querySelector(selector);
  const $$      = (selector, from = document) => Array.from(from.querySelectorAll(selector));
  const clamp   = (n, min, max) => Math.min(Math.max(n, min), max);


  /* ══════════════════════════════════════════════════════════════
     1. PHOTO, FULL SCREEN
     Mouse: the wheel zooms at the pointer, a click zooms in, dragging
     pans, a double click goes back.
     Touch: two fingers zoom, one finger pans, a double tap zooms in
     and out again.
     ══════════════════════════════════════════════════════════════ */
  const frame       = $('#heroFrame');
  const photo       = $('img', frame);
  const lightbox    = $('#lightbox');
  const image       = $('img', lightbox);
  const closeButton = $('.lb-close', lightbox);
  const MAX_ZOOM    = 5;

  /* The 5000 px photo is fetched once the page is done, so it is ready when the photo is opened */
  const large = new Image();
  const fetchLarge = () => { if (!large.src) large.src = frame.dataset.large; };
  window.addEventListener('load', () => setTimeout(fetchLarge, 1500), { once: true });

  let zoom = 1, x = 0, y = 0;   // x and y: how far the photo is from the middle of the screen

  function show() {
    // the photo always covers the screen, or stays in the middle where it is smaller
    const maxX = Math.max(0, (image.offsetWidth  * zoom - innerWidth)  / 2);
    const maxY = Math.max(0, (image.offsetHeight * zoom - innerHeight) / 2);
    x = zoom > 1 ? clamp(x, -maxX, maxX) : 0;
    y = zoom > 1 ? clamp(y, -maxY, maxY) : 0;
    image.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + zoom + ')';
    image.classList.toggle('is-zoomed', zoom > 1);
  }

  /* What is at (cx, cy) stays there */
  function zoomAt(cx, cy, next) {
    next = clamp(next, 1, MAX_ZOOM);
    const k = next / zoom;
    x = x * k + (1 - k) * (cx - innerWidth  / 2);
    y = y * k + (1 - k) * (cy - innerHeight / 2);
    zoom = next;
    show();
  }

  function open() {
    if (frame.classList.contains('no-img')) return;
    if (!image.src) image.src = photo.src;   // until the large one is there
    fetchLarge();
    large.decode().then(() => { image.src = large.src; }, () => {});
    zoom = 1;
    lightbox.showModal();
    show();
    page.style.overflow = 'hidden';
  }
  lightbox.addEventListener('close', () => { page.style.overflow = ''; });

  frame.addEventListener('click', open);
  frame.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    open();
  });
  closeButton.addEventListener('click', () => lightbox.close());

  lightbox.addEventListener('wheel', e => {
    e.preventDefault();
    zoomAt(e.clientX, e.clientY, zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
  }, { passive: false });
  // Chrome ignores every tap for half a second after a quick swipe, unless the swipe is cancelled
  lightbox.addEventListener('touchmove', e => e.preventDefault(), { passive: false });

  const fingers = new Map();   // also the mouse
  let drag = null, pinch = null;
  let down = {}, moved = false, lastTap = { time: 0 };

  const between = () => {
    const [a, b] = [...fingers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, size: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
  };
  const startDrag = point => {
    drag = zoom > 1 ? { fromX: point.x - x, fromY: point.y - y } : null;
    image.classList.toggle('is-dragging', !!drag);
  };

  lightbox.addEventListener('pointerdown', e => {
    if (e.button !== 0 || closeButton.contains(e.target)) return;
    const point = { x: e.clientX, y: e.clientY };
    fingers.set(e.pointerId, point);
    if (fingers.size === 1) {
      down = { ...point, time: Date.now(), target: e.target, type: e.pointerType };
      moved = false;
      startDrag(point);
    } else if (fingers.size === 2) {
      pinch = { ...between(), zoom, fromX: x, fromY: y };
      drag = null;
    }
  });

  lightbox.addEventListener('pointermove', e => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch) {
      if (fingers.size < 2) return;
      const now = between();
      zoom = clamp(pinch.zoom * now.size / pinch.size, 1, MAX_ZOOM);
      // what was between the fingers stays between them
      const k = zoom / pinch.zoom;
      x = (now.x - innerWidth  / 2) - k * (pinch.x - innerWidth  / 2 - pinch.fromX);
      y = (now.y - innerHeight / 2) - k * (pinch.y - innerHeight / 2 - pinch.fromY);
      show();
      return;
    }
    if (Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 6) moved = true;
    if (!drag) return;
    x = e.clientX - drag.fromX;
    y = e.clientY - drag.fromY;
    show();
  });

  function lift(e) {
    if (!fingers.delete(e.pointerId)) return;
    if (pinch) {
      moved = true;
      if (fingers.size > 1) return;
      pinch = null;
      if (fingers.size) startDrag([...fingers.values()][0]);   // the finger that is still down goes on panning
      return;
    }
    drag = null;
    image.classList.remove('is-dragging');
    if (e.type === 'pointercancel' || moved || down.target !== image || Date.now() - down.time > 350) return;

    if (e.pointerType === 'mouse') {
      if (zoom === 1) zoomAt(e.clientX, e.clientY, 2);
      return;
    }
    const tap = { x: e.clientX, y: e.clientY, time: Date.now() };
    if (tap.time - lastTap.time < 300 && Math.hypot(tap.x - lastTap.x, tap.y - lastTap.y) < 30) {
      zoomAt(tap.x, tap.y, zoom > 1 ? 1 : 2.5);
      tap.time = 0;
    }
    lastTap = tap;
  }
  lightbox.addEventListener('pointerup', lift);
  lightbox.addEventListener('pointercancel', lift);

  image.addEventListener('dblclick', e => { if (down.type === 'mouse') zoomAt(e.clientX, e.clientY, 1); });
  lightbox.addEventListener('click', e => { if (e.target === lightbox && !moved) lightbox.close(); });


  /* ══════════════════════════════════════════════════════════════
     2. COMPOSITION — the minerals one by one, with their crystal
     shape, and the tabs with what is known about them
     ══════════════════════════════════════════════════════════════ */
  const slides = $$('.comp-slide', root);
  const shapes = $$('.crystal > *', root);
  const dots   = $$('.comp-dots i', root);
  let current  = 0;

  $$('.comp-btn', root).forEach(button => button.addEventListener('click', () => {
    const show = on => {
      slides[current].hidden = !on;
      if (shapes.length) shapes[current].hidden = !on;
      dots[current].classList.toggle('on', on);
    };
    show(false);
    current = (current + Number(button.dataset.step) + slides.length) % slides.length;
    show(true);
  }));

  /* The same tab opens for every mineral, so that they can be compared */
  function openTab(index) {
    slides.forEach(slide => {
      $$('.panel', slide).forEach((panel, i) => { panel.hidden = i !== index; });
      $$('.tab', slide).forEach((tab, i) => {
        tab.setAttribute('aria-selected', i === index);
        tab.tabIndex = i === index ? 0 : -1;
      });
    });
  }
  slides.forEach(slide => {
    const tabs = $$('.tab', slide);
    tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => openTab(i));
      tab.addEventListener('keydown', e => {
        const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        const next = (to + tabs.length) % tabs.length;
        openTab(next);
        tabs[next].focus();
      });
    });
  });


  /* ══════════════════════════════════════════════════════════════
     3. MAP — zooms in on the region the specimen comes from, with a
     pin on the place, and closer to it under the mouse.
     A click, or dragging it, makes it a map to explore: it can be
     moved (world-map.js), all other places appear, and the region is
     divided into its countries, colored by their number of specimens.
     A click on a place or a country lists its specimens.
     ══════════════════════════════════════════════════════════════ */
  (function () {
    const map    = $('.oc-map', root), stage = $('.oc-stage', map);
    const world  = $('svg', map), pin = $('.map-pin', world);
    const text   = $('.oc-overlay', map), tip = $('.oc-tip', map), list = $('.oc-list', map);
    const region = map.dataset.region && $('#' + CSS.escape(map.dataset.region), world);
    let active = false, justOpened = false, areas = new Map(), listed = null, listedAt = 0;

    const chart = worldMap({
      stage, svg: world, here: map.dataset.origin,
      pinSize:  () => 0.8,
      canMove:  e => {   // the mouse can start with dragging. A finger still scrolls the page, until it has tapped the map
        justOpened = !active;
        if (!active && e.pointerType === 'mouse') open();
        return active;
      },
      onMove:   point,
      onChoose: e => { if (!justOpened) choose(e); }
    });
    const { FULL, make } = chart;

    /* ---- What the map shows before it is used ---- */
    const at = name => parseFloat(pin.style.getPropertyValue(name));
    const place = pin && { x: at('--x'), y: at('--y') };
    let box = { x: FULL.x, y: FULL.y, width: FULL.w, height: FULL.h }, onTop = false;
    if (region) {
      region.classList.add('active');
      // its outline is drawn again, above the neighbours
      const outline = region.cloneNode();
      outline.removeAttribute('id');
      outline.setAttribute('class', 'oc-border');
      $('.borders', world).after(outline);

      // the text goes to the corner that is farthest from the pin, or else to the side where the rest of the world is
      box = region.getBBox();
      const midX = box.x + box.width / 2, midY = box.y + box.height / 2;
      onTop = place ? place.y > midY : midY > FULL.h / 2;
      text.classList.toggle('at-right', place ? place.x < midX : midX < FULL.w / 2);
      text.classList.toggle('at-top', onTop);
    }

    /* The map moves up or down if the text would cover the pin */
    function clear(view) {
      if (!place) return view;
      const size = Math.max(view.w / map.clientWidth, view.h / map.clientHeight), free = map.clientHeight - text.offsetHeight - 32;
      const pinY = map.clientHeight / 2 + (place.y - view.y - view.h / 2) / size;
      return { ...view, y: view.y + size * (onTop ? Math.min(0, pinY - map.clientHeight + free) : Math.max(0, pinY - free)) };
    }
    const wide = () => chart.around(box, 4.8);
    const rest = () => region ? clear(chart.around(box, 1.7)) : FULL;
    function nearby() {
      const { w, h } = rest(), k = pin.classList.contains('exact') ? 4 : 2;
      return clear({ x: place.x - w / k / 2, y: place.y - h / k / 2, w: w / k, h: h / k });
    }

    let seen = reduced || !region;
    chart.flyView(seen ? rest() : wide(), 0);
    new ResizeObserver(() => { if (active) chart.placePins(); else chart.flyView(seen ? rest() : wide(), 0); }).observe(map);
    new IntersectionObserver((entries, observer) => {
      if (!entries[0].isIntersecting) return;
      observer.disconnect();
      map.classList.add('seen');
      if (seen) return;
      seen = true;
      chart.flyView(rest(), 1600);
    }, { threshold: 0.3 }).observe(map);

    map.addEventListener('pointerenter', e => {
      load();
      if (e.pointerType === 'mouse' && place && !active && !reduced) { seen = true; chart.flyView(nearby(), 1100); }
    });
    map.addEventListener('pointerleave', e => {
      if (e.pointerType === 'mouse' && place && !active && !reduced) chart.flyView(rest(), 900);
    });

    /* ---- The other places, fetched when the map is about to be used ---- */
    let loading = null;
    const load = () => loading ||= fetch(base + '/origins.json').then(r => r.json()).then(fill).catch(() => { loading = null; });
    function fill({ origins, areas: all }) {
      const listOf = numbers => numbers.flatMap(i => origins[i].specimens);
      chart.setPins(origins.filter(o => o.kind).map(o => ({ ...o, count: o.specimens.length })));
      if (region) {
        const parts = all[region.id].map(a => ({ name: a.name, d: a.d, specimens: listOf(a.origins) }));
        const most  = Math.max(1, ...parts.map(a => a.specimens.length));
        // the shapes may reach beyond the region, such as Russia, so they are cut off at its edge
        const clip = make('clipPath', { id: 'oc-clip' }), heat = make('g', { class: 'oc-heat', 'clip-path': 'url(#oc-clip)' });
        clip.append(make('path', { d: region.getAttribute('d') }));
        for (const area of parts) {
          const n = area.specimens.length, el = make('path', { d: area.d });
          area.count = n;
          if (n) {
            el.classList.add('has');
            el.style.setProperty('--level', (0.1 + 0.9 * Math.sqrt(n / most)).toFixed(3));
            areas.set(el, area);
          }
          heat.append(el);
        }
        $('.borders', world).before(clip, heat);
      }
      map.classList.add('loaded');
    }

    /* ---- Using it ---- */
    function open() {
      if (active) return;
      active = true;
      load();
      map.classList.add('active');
      stage.setAttribute('aria-expanded', 'true');
    }
    function leave() {
      if (!active) return;
      active = false;
      point();
      show(null);
      map.classList.remove('active');
      stage.setAttribute('aria-expanded', 'false');
      chart.flyView(rest(), 700);
    }
    stage.addEventListener('click', open);   // a tap: the mouse has already opened it
    stage.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      open();
    });
    $('.lens-close', map).addEventListener('click', leave);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') leave(); });
    document.addEventListener('pointerdown', e => { if (!map.contains(e.target)) leave(); });
    chart.controls({ isOpen: () => active, tools: $('.lens-tools', map), start: rest });

    const find = (px, py) => chart.pinAt(px, py) || document.elementsFromPoint(px, py).map(el => areas.get(el)).find(Boolean);

    /* The label next to the mouse */
    function point(px, py) {
      const found = active && px !== undefined && map.classList.contains('loaded') ? find(px, py) : null;
      chart.drawn().forEach(g => g.pin.classList.toggle('on', g === found));
      areas.forEach((area, el) => el.classList.toggle('on', area === found || area === listed));
      stage.classList.toggle('pointing', !!found);
      tip.hidden = !found;
      if (!found) return;
      const number = document.createElement('b');
      number.textContent = found.count;
      tip.replaceChildren(found.name, number);
      const r = map.getBoundingClientRect(), x = px - r.left, y = py - r.top, gap = 14;
      const left = x + gap + tip.offsetWidth < r.width - 6 ? x + gap : Math.max(6, x - gap - tip.offsetWidth);
      tip.style.transform = 'translate(' + left + 'px,' + clamp(y - tip.offsetHeight - 6, 6, r.height - tip.offsetHeight - 6) + 'px)';
    }

    function choose(e) {
      const found = find(e.clientX, e.clientY);
      point();
      if (chart.goCloser(found)) { show(null); return; }
      const r = map.getBoundingClientRect();
      list.classList.toggle('at-right', e.clientX < r.left + r.width / 2);
      show(found);
    }

    // the tap that opens the list must not also press what is now under the finger
    list.addEventListener('click', e => { if (performance.now() - listedAt < 400) e.preventDefault(); });

    /* The specimens of a place, or of a country */
    function show(found) {
      listed = found;
      point();
      listedAt = performance.now();
      list.hidden = !found;
      if (!found) return;
      const specimens = found.specimens && !chart.isGroup(found) ? found.specimens : found.places.flatMap(p => p.specimens);
      const head = document.createElement('p'), number = document.createElement('b');
      number.textContent = specimens.length;
      head.append(found.name, number);
      list.replaceChildren(head, ...specimens.map(([slug, name]) => {
        const own = slug === map.dataset.slug, item = document.createElement(own ? 'span' : 'a');
        const photo = new Image(), label = document.createElement('span'), locate = document.createElement('em');
        photo.loading = 'lazy';
        photo.alt = '';
        photo.onerror = () => { photo.style.visibility = 'hidden'; };
        photo.src = photos + '/thumb/' + slug.replace('-', '.') + '.jpg';
        label.textContent = name;
        locate.textContent = own ? 'this one' : '#' + slug;
        if (own) item.className = 'own'; else item.href = base + '/collection/' + slug + '/';
        item.append(photo, label, locate);
        return item;
      }));
      list.scrollTop = 0;
    }
  })();


  /* ══════════════════════════════════════════════════════════════
     4. PREVIOUS AND NEXT — the row under the mouse gets taller, and
     its thumbnail grows with it
     ══════════════════════════════════════════════════════════════ */
  const rows = new ResizeObserver(entries => entries.forEach(({ target }) => {
    target.style.setProperty('--thumb', Math.round(clamp(target.offsetHeight * 0.55, 48, 96)) + 'px');
  }));
  $$('.nav-prev, .nav-next', root).forEach(row => rows.observe(row));
})();
