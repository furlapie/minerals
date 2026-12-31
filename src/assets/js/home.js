/* Homepage. 1 entrance · 2 title · 3 spotlight · 4 spectrum · 5 years · 6 lens · 7 world map · 8 charts that open in 3D
             9 hardness · 10 tiers · 11 explore · 12 prices */
(function () {
  const home = document.getElementById('home');
  if (!home) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp   = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp    = (a, b, t) => a + (b - a) * t;
  const CATALOG = home.dataset.base + '/collection/';   // each collection has its own (lib/catalogs.js)

  /* A finger has no hover: on a touch screen the first tap reads, the second one opens */
  let touch = false;
  document.addEventListener('pointerdown', e => { touch = e.pointerType !== 'mouse'; }, true);


  /* ---------- 1. Entrance: each block animates, and its figures count up, when it scrolls into view ---------- */
  if (!reduced) {
    home.classList.add('animate');

    const decimals = el => (el.dataset.count.split('.')[1] || '').length;
    const easeOut  = t => t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
    home.querySelectorAll('[data-count]').forEach(el => { el.textContent = (0).toFixed(decimals(el)); });

    const countUp = (el, i) => {
      const target = parseFloat(el.dataset.count), digits = decimals(el);
      const dur = +el.dataset.dur || 1000 + ((i * 0.618) % 1) * 1800;
      const t0  = performance.now() + (+el.dataset.delay || 250 + i * 70);
      (function frame(now) {
        const p = clamp((now - t0) / dur, 0, 1);
        el.textContent = (target * easeOut(p)).toFixed(digits);
        if (p < 1) { requestAnimationFrame(frame); return; }
        const card = el.closest('.stat');
        if (card) card.classList.add('done');
      })(performance.now());
    };

    const seen = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (!e.isIntersecting) return;
        seen.unobserve(e.target);
        e.target.classList.add('in');
        e.target.querySelectorAll('[data-count]').forEach(countUp);
      });
    }, { threshold: 0.15 });
    requestAnimationFrame(() => {
      home.querySelectorAll('.stat-grid, .type-cards, .spectrum, .yr-chart, .lens').forEach(el => seen.observe(el));
    });
  }


  /* ---------- 2. Title decode ---------- */
  const h1 = home.querySelector('.collection-title');
  if (h1 && !reduced) {
    const final = h1.textContent, glyphs = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&$';
    h1.setAttribute('aria-label', final);
    const start = performance.now(), dur = 1100;
    (function tick(now) {
      const p = Math.min((now - start) / dur, 1), lock = Math.floor(p * final.length);
      h1.textContent = final.split('').map((ch, i) =>
        ch === ' ' || i < lock ? ch : glyphs[(Math.random() * glyphs.length) | 0]).join('');
      if (p < 1) requestAnimationFrame(tick); else h1.textContent = final;
    })(start);
  }


  /* ---------- 3. Cursor spotlight ---------- */
  home.querySelectorAll('.stat, .type-card').forEach(card => {
    card.addEventListener('pointermove', e => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      card.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  });


  /* ---------- 4. Spectrum: the note below names the bar under the pointer ---------- */
  const spectrum = home.querySelector('.spectrum');
  const note     = document.getElementById('spectrumNote');
  if (spectrum && note) {
    const idle = note.innerHTML;
    let shown = null;

    const link = (href, ...content) => {
      const a = document.createElement('a');
      a.href = href;
      a.append(...content);
      return a;
    };

    const show = bar => {
      if (bar === shown) return;
      if (shown) shown.classList.remove('on');
      shown = bar;
      spectrum.classList.toggle('reading', !!bar);
      note.classList.toggle('links', !!bar && touch);
      if (!bar) { note.innerHTML = idle; return; }
      bar.classList.add('on');
      const { name, hex } = bar.parentElement.dataset;
      if (!touch) { note.textContent = '▸ ' + bar.title + ' · ' + name; return; }
      const dot = document.createElement('i');
      dot.style.background = hex;
      note.replaceChildren(
        link(bar.href, bar.title + ' ›'),
        link(CATALOG + '?color=' + encodeURIComponent(hex), dot, name + ' · ' + bar.parentElement.children.length + ' ›'));
    };

    spectrum.addEventListener('pointerover',  e => { const bar = e.target.closest('a'); if (!touch && bar) show(bar); });
    spectrum.addEventListener('pointerleave', () => { if (!touch) show(null); });

    /* A bar is thinner than a finger: slide over the spectrum to read it, then open the specimen or its color below */
    const colors = Array.from(spectrum.children);
    const slide = e => {
      if (!touch) return;
      const color = colors.find(c => e.clientX < c.getBoundingClientRect().right) || colors[colors.length - 1];
      const r = color.getBoundingClientRect(), n = color.children.length;
      show(color.children[clamp(Math.floor((e.clientX - r.left) / r.width * n), 0, n - 1)]);
    };
    spectrum.addEventListener('pointerdown', slide);
    spectrum.addEventListener('pointermove', slide);
    spectrum.addEventListener('click', e => { if (touch) e.preventDefault(); });
  }


  /* ---------- 5. By year, or by box ---------- */
  const yrChart = document.getElementById('yrChart');
  if (yrChart) {
    const readout = yrChart.querySelector('.yr-readout');
    const idle    = readout.innerHTML;
    const total   = +readout.dataset.total;
    const cols    = Array.from(yrChart.querySelectorAll('.yr-col'));
    const labels  = Array.from(yrChart.querySelectorAll('.yr-labels span'));
    let shown = -1, tapped = -1;

    const show = i => {
      if (i === shown) return;
      if (shown >= 0) [cols[shown], labels[shown]].forEach(el => el.classList.remove('on'));
      shown = i;
      yrChart.classList.toggle('hov', i >= 0);
      if (i < 0) { readout.innerHTML = idle; return; }
      [cols[i], labels[i]].forEach(el => el.classList.add('on'));
      const { name, n } = cols[i].dataset;
      readout.innerHTML = '<b>' + name + '</b> · <em>' + n + '</em> ' + (n === '1' ? 'specimen' : 'specimens') +
        ' · ' + Math.round(n / total * 100) + '% of the collection' +
        (touch && n > 0 ? ' · <a href="' + cols[i].href + '">open ›</a>' : '');
    };

    cols.forEach((col, i) => {
      col.addEventListener('pointerenter', () => { if (!touch) show(i); });
      col.addEventListener('focus', () => { if (!touch) show(i); });
      col.addEventListener('blur',  () => { if (!touch) show(-1); });
      col.addEventListener('click', e => {
        if (!touch || tapped === i) return;
        e.preventDefault();
        tapped = i;
        show(i);
      });
    });
    yrChart.addEventListener('pointerleave', () => { if (!touch) show(-1); });

    // room for a value on every bar, and for the label of the average line
    const area = yrChart.querySelector('.yr-cols');
    const fit  = () => {
      const width = area.clientWidth / cols.length;
      yrChart.classList.toggle('values', width >= 20);
      yrChart.classList.toggle('wide', width >= 44);
    };
    fit();
    new ResizeObserver(fit).observe(area);
  }


  /* ══════════════════════════════════════════════════════════════
     6. LENS
     The map, the charts and Explore open in the same way. On a large screen the
     whole page is moved and enlarged until the card fills the view.
     In the one-column layout the card itself becomes a full-screen
     sheet, and the Back button closes it.
     An item is { name, root, box, opener, frame() } with optional
     onOpen, onFly, onLanded, onStep, onClose and onClosed.
     .home has .focus while a card is open, .settled once it has landed,
     .closing on the way back, and .focus-<name> all the time.
     --flown of the card goes from 0 (in its place) to 1 (landed), and
     onFly gets the same number.
     ══════════════════════════════════════════════════════════════ */
  const lens = (() => {
    const DUR    = reduced ? 0 : 1100;
    const MARGIN = 28;
    const REST   = { tx: 0, ty: 0, s: 1 };
    const small  = matchMedia('(max-width: 1000px), (max-height: 480px)');   // see home.css, 14
    const header = document.querySelector('.site-header');
    const items  = {};
    const cam    = { ...REST };
    let current = null, busy = false, closeNext = false, savedScroll = 0, lastFocus = null;

    const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    function setCam(to) {
      Object.assign(cam, to);
      home.style.transform = cam.s === 1 && !cam.tx && !cam.ty ? ''
        : 'translate3d(' + cam.tx.toFixed(2) + 'px,' + cam.ty.toFixed(2) + 'px,0) scale(' + cam.s.toFixed(4) + ')';
    }

    /* The buttons on a card keep their size when the page is enlarged. Every element of the page inherits --inv, so it
       does not change during the flight, when they cannot be seen anyway. */
    const setInv = s => home.style.setProperty('--inv', (1 / s).toFixed(4));

    function flyTo(to, ms, done) {
      const from = { ...cam }, t0 = performance.now(), { root, onFly } = current;
      home.classList.add('anim');
      if (to !== REST) setInv(to.s);
      (function step(now) {
        const p = ms ? clamp((now - t0) / ms, 0, 1) : 1, k = ease(p), flown = to === REST ? 1 - k : k;
        root.style.setProperty('--flown', flown);
        setCam(p < 1 ? { tx: lerp(from.tx, to.tx, k), ty: lerp(from.ty, to.ty, k), s: lerp(from.s, to.s, k) } : to);
        if (onFly) onFly(flown);
        if (p < 1) { requestAnimationFrame(step); return; }
        if (to === REST) setInv(1);
        home.classList.remove('anim');
        done();
      })(t0);
    }

    /* The sheet grows out of its place in the page, and shrinks back into it */
    function reveal(item, opening, ms, done) {
      const r = (item.root === item.box ? item.opener : item.root).getBoundingClientRect();
      const frames = [
        { clipPath: 'inset(' + r.top + 'px ' + (innerWidth - r.right) + 'px ' + (innerHeight - r.bottom) + 'px ' + r.left + 'px round 10px)' },
        { clipPath: 'inset(0px 0px 0px 0px round 0px)' }
      ];
      if (!opening) frames.reverse();
      item.box.animate(frames, { duration: ms, easing: 'cubic-bezier(.3,.7,.2,1)' }).onfinish = done;
    }

    function lockScroll(on) {
      const b = document.body.style;
      if (on) {
        Object.assign(b, { position: 'fixed', top: -savedScroll + 'px', left: '0', right: '0', width: '100%' });
      } else {
        b.position = b.top = b.left = b.right = b.width = '';
        window.scrollTo(0, savedScroll);
      }
    }

    /* Nothing behind an opened card can be clicked or reached with the keyboard */
    function setInert(item, on) {
      home.querySelectorAll('.collection-head, .home-left > *, .home-right > *').forEach(el => {
        el.inert = on && !el.contains(item.root);
      });
      header.inert = on && item.sheet;
    }

    /* What an opened card can use: the window below the header */
    function space() {
      const top = Math.max(0, header.getBoundingClientRect().bottom);
      return { top, width: document.documentElement.clientWidth, height: innerHeight - top };
    }

    /* The camera position for a card. Opened, it gets the shape of the window: --room is what it grows downwards (home.css, 8) */
    function fill({ root, opener: card }) {
      const share = 0.86, max = 2.6, { top, width, height } = space();
      const set = (name, value) => root.style.setProperty(name, value);
      root.classList.remove('grown');
      set('--closed', card.getBoundingClientRect().height + 'px');
      root.classList.add('grown');
      set('--room', '0px');
      set('--flown', 1);   // the flight sets it back
      const { width: w, height: h } = card.getBoundingClientRect();
      const s = clamp(Math.min(width * share / w, height * share / h), 1.15, max);
      set('--room', Math.max(0, Math.round(height * share / s - h)) + 'px');

      const r = card.getBoundingClientRect(), page = home.getBoundingClientRect();
      return {
        s,
        tx: width / 2        - page.left - s * (r.left + r.width  / 2 - page.left),
        ty: top + height / 2 - page.top  - s * (r.top  + r.height / 2 - page.top)
      };
    }

    /* The same for a panel that starts at the top left: it gets the size that fills the whole view */
    function framePanel(el) {
      const { top, width, height } = space();
      el.style.width = el.style.height = '';
      const s = Math.min((width - 2 * MARGIN) / el.offsetWidth, 2.4);
      el.style.width  = (width  - 2 * MARGIN) / s + 'px';
      el.style.height = (height - 2 * MARGIN) / s + 'px';
      const r = el.getBoundingClientRect(), page = home.getBoundingClientRect();
      return {
        s,
        tx: MARGIN       - page.left - s * (r.left - page.left),
        ty: top + MARGIN - page.top  - s * (r.top  - page.top)
      };
    }

    function open(item, instant) {
      if (current || busy) return;
      busy = true;
      current = item;
      item.sheet = small.matches;
      lastFocus = document.activeElement;
      savedScroll = instant ? history.state.y : window.scrollY;
      if (!item.sheet) home.classList.add('focus', 'focus-' + item.name);
      if (item.onOpen) item.onOpen(instant ? history.state : {});
      item.root.classList.add('open');
      item.opener.setAttribute('aria-expanded', 'true');
      setInert(item, true);
      lockScroll(true);

      const landed = () => {
        busy = false;
        if (closeNext) { closeNext = false; close(); return; }
        if (!item.sheet) home.classList.add('settled');
        if (item.onLanded) item.onLanded();
      };
      if (item.sheet) {
        if (item.root !== item.box) item.root.style.height = item.root.offsetHeight + 'px';   // keeps its place in the page
        item.box.classList.add('sheet');
        if (!instant) history.pushState({ lens: item.name, depth: 1, y: savedScroll }, '');
        reveal(item, true, instant || reduced ? 0 : 420, landed);
      } else {
        flyTo(item.frame(), instant ? 0 : DUR, landed);
      }
    }

    function close(instant) {
      if (!current || busy) return;
      const item = current;
      busy = true;
      item.root.classList.remove('open');
      item.opener.setAttribute('aria-expanded', 'false');
      if (item.onClose) item.onClose(instant);

      const done = () => {
        item.box.classList.remove('sheet');
        item.root.classList.remove('grown');
        item.root.style.height = '';
        home.classList.remove('closing', 'focus-' + item.name);
        setInert(item, false);
        lockScroll(false);
        busy = false;
        current = null;
        if (item.onClosed) item.onClosed();
        if (lastFocus) lastFocus.focus({ preventScroll: true });
      };
      if (item.sheet) {
        reveal(item, false, instant || reduced ? 0 : 320, done);
      } else {
        home.classList.remove('settled', 'focus');
        home.classList.add('closing');
        flyTo(REST, instant ? 0 : DUR, done);
      }
    }

    /* A sheet has its own steps in the browser history. Back closes it, or first goes back one level inside it. */
    function dismiss() {
      if (!current || busy) return;
      if (current.sheet) history.go(-history.state.depth); else close();
    }

    /* The page was left with a sheet open, or Forward was pressed: open it again */
    function resume() {
      const item = history.state && items[history.state.lens];
      if (item && small.matches) open(item, true);
    }

    window.addEventListener('popstate', () => {
      if (!current) { resume(); return; }
      if (!current.sheet) return;
      if (history.state && history.state.lens === current.name) { if (current.onStep) current.onStep(history.state); }
      else if (busy) closeNext = true;
      else close();
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') dismiss(); });
    document.addEventListener('pointerdown', e => {
      if (current && !current.sheet && !current.box.contains(e.target) && !header.contains(e.target)) dismiss();
    });
    window.addEventListener('resize', () => {
      if (!current || busy || current.sheet) return;
      if (small.matches) { close(true); return; }
      setCam(REST);
      setCam(current.frame());
      setInv(cam.s);
    });

    return {
      fill, framePanel, resume,
      isOpen: item => current === item && !busy,
      step: data => { if (current && current.sheet) history.pushState({ ...history.state, ...data, depth: history.state.depth + 1 }, ''); },
      add(item) {
        items[item.name] = item;
        item.opener.addEventListener('click', () => open(item));
        item.opener.addEventListener('keydown', e => {
          if (item.opener.tagName === 'BUTTON' || current || (e.key !== 'Enter' && e.key !== ' ')) return;
          e.preventDefault();
          open(item);
        });
        item.root.querySelector('.lens-close, .ex-close').addEventListener('click', dismiss);
        // Chrome ignores every tap for half a second after a quick swipe, unless the swipe is cancelled
        const stage = item.root.querySelector('.lens-stage');
        if (stage) stage.addEventListener('touchmove', e => { if (current === item) e.preventDefault(); }, { passive: false });
      }
    };
  })();

  /* A label next to the pointer: at its right or left, or above or below it, where the window has room. It never covers the
     point itself, or the tap that opened it would also press the link that is there.
     The position is in card pixels, so it also fits while the page is enlarged. */
  function placeTip(tip, stage, x, y) {
    const r = stage.getBoundingClientRect(), k = stage.offsetWidth / r.width;
    const { offsetWidth: w, offsetHeight: h } = tip, gap = 12, edge = 8;
    const right = x + gap + w < innerWidth - edge, left = x - gap - w > edge, above = y - gap - h > edge;
    const tipX = right ? x + gap : left ? x - gap - w : clamp(x - w / 2, edge, innerWidth - edge - w);
    const tipY = right || left ? clamp(y - h / 2, edge, Math.max(edge, innerHeight - edge - h)) : above ? y - gap - h : y + gap;
    tip.style.transform = 'translate(' + (tipX - r.left) * k + 'px,' + (tipY - r.top) * k + 'px) scale(' + k + ')';
  }


  /* ══════════════════════════════════════════════════════════════
     7. WORLD MAP
     Moving, zooming and the pins are in world-map.js.
     Under the pointer there can be a pin, a country and a region. The
     mouse gets the smallest of them, and a click opens the catalog with
     its specimens. A finger gets a label with a link to each of them.
     ══════════════════════════════════════════════════════════════ */
  (function () {
    const root = document.getElementById('worldmap');
    if (!root) return;
    const stage = root.querySelector('.lens-stage');
    const svg   = stage.querySelector('svg');
    const tip   = root.querySelector('.lens-tip');
    const hud   = root.querySelector('.lens-hud');
    const rows  = Array.from(hud.querySelectorAll('.lens-row'));

    const { regions, countries, pins } = JSON.parse(root.querySelector('script').textContent);
    const byId    = new Map(regions.map(r => [r.id, r]));
    const most    = Math.max(1, ...regions.map(r => r.count));
    const catalog = (key, ...names) => CATALOG + '?' + names.map(name => key + '=' + encodeURIComponent(name)).join('&');

    /* On the page the pins are smaller */
    const map = worldMap({
      stage, svg, pins,
      pinSize:  () => item.box.classList.contains('sheet') ? 0.8 : clamp(stage.getBoundingClientRect().width / 1250, 0.5, 1),
      canMove:  () => lens.isOpen(item),
      onMove:   (px, py) => point(px, py),
      onChoose: choose
    });
    const { FULL, make } = map;

    /* How many specimens a region has, from 0 to 1. The colors are in home.css. */
    const level = count => (0.2 + 0.8 * Math.sqrt(count / most)).toFixed(3);

    regions.forEach((r, i) => {
      r.el = svg.getElementById(r.id);
      r.el.style.setProperty('--k', i);
      if (!r.count) return;
      r.href = catalog('region', r.name);
      r.el.classList.add('has');
      r.el.style.setProperty('--level', level(r.count));
    });
    rows.forEach(row => row.style.setProperty('--level', level(byId.get(row.dataset.id).count)));

    /* The countries with specimens are not painted, they only catch the pointer */
    countries.forEach(c => {
      c.el = make('path', { class: 'country', d: c.d });
      c.href = catalog('country', c.name);
    });
    svg.querySelector('.borders').before(...countries.map(c => c.el));
    const areas = new Map([...regions, ...countries].map(area => [area.el, area]));

    /* ---- Highlight: drawn last, so a neighbour painted later can't cut the outline in half ---- */
    const outline = make('g', { class: 'wm-hl' });
    const glow = make('path', { class: 'wm-hl-glow' }), edge = make('path', { class: 'wm-hl-edge' });
    outline.append(glow, edge);
    map.layer.before(outline);

    let lit = null;
    function highlight(area, region) {
      rows.forEach(row => row.classList.toggle('on', !!region && row.dataset.id === region.id));
      if (area === lit) return;
      lit = area;
      outline.classList.toggle('on', !!area);
      if (!area) return;
      outline.classList.toggle('small', countries.includes(area));
      const d = area.el.getAttribute('d');
      glow.setAttribute('d', d);
      edge.setAttribute('d', d);
    }

    /* ---- What is under the pointer, the smallest first: it is marked and named ---- */
    const find = (px, py) => [map.pinAt(px, py), ...document.elementsFromPoint(px, py).map(el => areas.get(el))].filter(Boolean);
    const linkOf = found => found.kind ? catalog('origin', ...(found.places || [found]).map(p => p.name)) : found.href;

    function point(px, py, pinned = false) {
      const found = px === undefined ? [] : find(px, py), [first, ...around] = found;
      highlight(first && first.el ? first : null, found.find(f => f.id));
      map.drawn().forEach(g => g.pin.classList.toggle('on', g === first));
      stage.classList.toggle('pointing', !!first && !!linkOf(first));
      stage.classList.toggle('grouped', map.isGroup(first));
      tip.classList.toggle('pinned', pinned && !!first);
      tip.hidden = !first;
      if (!first) return;

      const lines = [first], most = 8;
      if (map.isGroup(first)) {
        lines.push(...first.places.slice(0, most));
        if (first.places.length > most) lines.push({ name: '+ ' + (first.places.length - most) + ' more', count: first.places.slice(most).reduce((sum, p) => sum + p.count, 0) });
      }
      if (pinned) lines.push(...around.filter((area, i) => area.count !== (around[i - 1] || first).count));   // not the same specimens twice
      tip.replaceChildren(...lines.map(found => {
        const { name, kind, count } = found, href = linkOf(found);
        const link = pinned && !!href, line = document.createElement(link ? 'a' : 'p'), number = document.createElement('b');
        if (link) line.href = href;
        line.textContent = name + (kind === 'region' || kind === 'country' ? ', no exact place' : '');
        number.textContent = count + (link ? ' ›' : '');
        line.append(number);
        return line;
      }));
      placeTip(tip, stage, px, py);
    }

    /* A click, or a tap */
    function choose(e) {
      const [first] = find(e.clientX, e.clientY);
      if (map.goCloser(first)) point();
      else if (touch) point(e.clientX, e.clientY, true);
      else if (first && linkOf(first)) {
        if (e.ctrlKey || e.metaKey) window.open(linkOf(first)); else location.href = linkOf(first);
      }
    }

    /* While the card opens, the world stays as it is: only the page comes closer, and there is more sea above and below */
    const item = {
      name: 'map', root, box: root.querySelector('.lens-box'), opener: stage,
      frame:  () => lens.fill(item),
      onOpen: () => point(),
      onFly:  map.placePins,
      onLanded: () => {
        map.placePins();
        // On an upright phone the whole world is a thin strip: start closer, on the region with most specimens
        const r = stage.getBoundingClientRect(), w = FULL.h * 1.05 * r.width / r.height;
        if (!item.sheet || w > FULL.w * 0.8) return;
        const b = regions[0].el.getBBox(), h = w * FULL.h / FULL.w;
        map.flyView({ x: b.x + b.width / 2 - w / 2, y: FULL.y + (FULL.h - h) / 2, w, h }, 900);
      },
      onClose: instant => { point(); map.flyView(FULL, instant ? 0 : 450); },
      onClosed: map.placePins
    };
    lens.add(item);
    map.placePins();
    new ResizeObserver(map.placePins).observe(stage);
    window.addEventListener('resize', map.placePins);   // opened, the page around the map is only enlarged
    map.controls({ isOpen: () => lens.isOpen(item), tools: root.querySelector('.lens-tools'), start: () => FULL });

    /* ---- Origins panel: the name of a region is a link, the rest of its row shows it on the map ---- */
    const rowRegion = e => { const row = e.target.closest('.lens-row'); return row ? byId.get(row.dataset.id) : null; };
    const mark = region => highlight(region, region);
    hud.addEventListener('pointerover', e => { if (!touch) mark(rowRegion(e)); });
    hud.addEventListener('pointerleave', () => { if (!touch) mark(null); });
    hud.addEventListener('click', e => {
      const region = rowRegion(e);
      if (!region || e.target.closest('a')) return;
      point();
      mark(region);
      map.flyView(map.around(region.el.getBBox()), 700);
    });
  })();


  /* ══════════════════════════════════════════════════════════════
     8. CHARTS THAT OPEN IN 3D
     The 3D chart begins as the same picture as the flat one on the page, and unfolds from there (chart-3d.js).
     `load` imports the module that draws `data`, and `plot` says where the flat chart is, in pixels of the stage.
     Every row of the panel stands for one of the `parts`. `about` gives the first line of the label, for a group: [link, text].
     ══════════════════════════════════════════════════════════════ */
  function opensIn3D(name, root, { load, data, parts, plot, about, onOpen }) {
    const stage = root.querySelector('.lens-stage');
    const view  = root.querySelector('.chart-view');
    const tip   = root.querySelector('.lens-tip');
    const rows  = Array.from(root.querySelectorAll('.lens-row'));
    const overlays = Array.from(root.querySelectorAll('.lens-title, .lens-hud, .lens-tools, .lens-close'));
    let chart = null, loading = null;

    /* The same in pixels of the view, which is as large as it is on screen */
    const flatPlot = () => {
      const k = view.clientWidth / stage.clientWidth;
      return Object.fromEntries(Object.entries(plot()).map(([key, value]) => [key, value * k]));
    };
    const create = () => {
      loading = loading || load()
        .then(module => { chart = module.createChart(view, data, { flatPlot, overlays, reduced }); })
        .catch(error => { console.error('No 3D chart:', error); });
      return loading;
    };
    // A mouse over the card, or the focus on it: it is likely to be opened. A finger also touches it to scroll past.
    stage.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && !touch) create(); });   // a tap is followed by events of a mouse
    stage.addEventListener('focus', () => { if (!touch) create(); });

    const unfold = () => {
      const isOpen = () => chart && root.classList.contains('open');
      create().then(() => isOpen() && chart.flat()).then(() => {
        if (!isOpen()) return;
        stage.classList.add('in-3d');
        chart.open(item.sheet ? 1100 : 1500);
      });
    };

    const item = {
      name, root, box: root.querySelector('.lens-box'), opener: stage,
      frame: () => lens.fill(item),
      onOpen: () => {
        if (onOpen) onOpen();
        view.style.setProperty('--k', item.sheet ? 1 : item.frame().s);
        if (item.sheet) load().catch(() => {}); else unfold();
      },
      onLanded: () => { if (item.sheet) unfold(); },   // first the sheet, then the chart: both at once would not be smooth
      onClose: instant => {
        point();
        choose(-1);
        if (chart) chart.close(instant ? 0 : item.sheet ? 300 : 600).then(flat => { if (flat) stage.classList.remove('in-3d'); });
      },
      onClosed: () => stage.classList.remove('in-3d')
    };
    lens.add(item);
    const isLive = () => chart && lens.isOpen(item);   // not while the card is still opening or closing

    window.addEventListener('resize', () => {
      if (!isLive()) return;
      point();
      view.style.setProperty('--k', item.sheet ? 1 : 1 / home.style.getPropertyValue('--inv'));
      chart.resize();
    });

    /* What is under the pointer. A click or a tap keeps its label open, and turns the lines into links. */
    let pinned = false, pressed = null;
    function point(e, pin = false) {
      const found = chart && (e && isLive() ? chart.point(e.clientX, e.clientY) : chart.point());
      pinned = pin && !!found;
      stage.classList.toggle('pointing', !!found);
      tip.classList.toggle('pinned', pinned);
      tip.hidden = !found;
      if (!found) return;
      const { group, piece } = found, lines = [about(group)];
      if (piece) lines.push([CATALOG + piece.slug + '/', piece.name]);
      tip.replaceChildren(...lines.map(([href, text]) => {
        const line = document.createElement(pinned ? 'a' : 'p');
        if (pinned) line.href = href;
        line.textContent = text + (pinned ? ' ›' : '');
        return line;
      }));
      placeTip(tip, stage, e.clientX, e.clientY);
    }
    view.addEventListener('pointermove', e => { if (!touch && !e.buttons && !pinned) point(e); });
    view.addEventListener('pointerleave', () => { if (!touch && !pinned) point(); });
    view.addEventListener('wheel', () => { if (pinned) point(); }, { passive: true });
    view.addEventListener('pointerdown', e => {
      stage.classList.add('dragging');
      pressed = e.isPrimary ? { x: e.clientX, y: e.clientY } : null;   // a second finger: not a tap
      point();
    });
    window.addEventListener('pointerup', e => {
      stage.classList.remove('dragging');
      if (pressed && e.button === 0 && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 6) {
        point(e, true);
        if (chosen >= 0 && isLive() && !chart.isOn(parts[chosen], e.clientX, e.clientY)) choose(-1);
      }
      pressed = null;
    });
    window.addEventListener('pointercancel', () => { stage.classList.remove('dragging'); pressed = null; });
    view.addEventListener('dblclick', e => { if (isLive()) { point(); chart.toggle(e.clientX, e.clientY); } });

    /* A row marks its part of the chart, and so does the text that belongs to it. A click goes there, unless it is on
       the link, and one more on the row goes back. A click next to the part gives the others their colors back. */
    let chosen = -1;
    const mark = i => {
      rows.forEach((row, j) => row.classList.toggle('on', i === j));
      if (chart) chart.mark(parts[i] || null);
    };
    const choose = i => { chosen = i; mark(i); };
    rows.forEach((row, i) => {
      const group = row.closest('.tier-group') || row;
      group.addEventListener('pointerenter', () => { if (!touch) mark(i); });
      group.addEventListener('pointerleave', () => { if (!touch) mark(chosen); });
      group.addEventListener('click', e => {
        if (!lens.isOpen(item) || e.target.closest('a') || (chosen === i && !row.contains(e.target))) return;
        point();
        choose(chosen === i ? -1 : i);
        if (!chart) return;
        if (chosen < 0) chart.reset(); else chart.show(parts[i]);
      });
    });

    root.querySelector('.lens-tools').addEventListener('click', e => {
      const btn = e.target.closest('button');
      if (!btn || !isLive()) return;
      point();
      if (btn.dataset.zoom !== 'reset') { chart.zoom(btn.dataset.zoom === 'in' ? 1.5 : 1 / 1.5); return; }
      choose(-1);
      chart.reset();
    });
  }


  /* ══════════════════════════════════════════════════════════════
     9. HARDNESS
     ══════════════════════════════════════════════════════════════ */
  (function () {
    const root = document.getElementById('hardness');
    if (!root) return;
    const stage = root.querySelector('.lens-stage');
    const plot  = root.querySelector('.mh-plot');
    const tip   = root.querySelector('.lens-tip');
    const data  = JSON.parse(root.querySelector('script').textContent);
    const { columns, tallest } = data;
    const bars  = Array.from(plot.querySelectorAll('.mh-col'));

    /* ---- The flat chart: names on the tallest columns that are mostly one mineral, where there is room ---- */
    const names = columns
      .filter(c => c.minerals[0].count > c.chips.length / 2)
      .sort((a, b) => b.chips.length - a.chips.length)
      .slice(0, 8)
      .map(c => {
        const el = document.createElement('span');
        el.className = 'mh-name';
        el.textContent = c.minerals[0].name + ' ' + c.minerals[0].count;
        el.style.setProperty('--at', c.at);
        el.style.setProperty('--h', c.chips.length / tallest);
        plot.append(el);
        return { el, at: c.at, count: c.chips.length };
      });

    function placeNames() {
      const step = plot.clientWidth / 36, height = plot.clientHeight, placed = [];
      names.forEach(({ el, at, count }) => {
        const w = el.offsetWidth, x = (at - 1) * 4 * step, y = count / tallest * height + 5;
        const free = left => left > -16 && left + w < plot.clientWidth + 16
          && !placed.some(p => left < p.right + 8 && left + w > p.left - 8 && Math.abs(p.y - y) < 14)
          && !columns.some(c => c.at !== at && Math.abs((c.at - 1) * 4 * step - left - w / 2) < w / 2 + step / 2 && c.chips.length / tallest * height > y - 3);
        const left = [x - w / 2, x - step * 0.35, x + step * 0.35 - w].find(free);
        el.style.visibility = left === undefined ? 'hidden' : '';
        if (left === undefined) return;
        el.style.transform = 'translateX(' + (left - x) + 'px)';
        placed.push({ left, right: left + w, y });
      });
    }
    new ResizeObserver(placeNames).observe(plot);

    /* What is in the column nearest to the pointer: its hardness, then its minerals with their numbers */
    function read(x, y) {
      const r = plot.getBoundingClientRect(), at = 1 + (x - r.left) / r.width * 9;
      const i = x === undefined ? -1 : columns.findIndex(c => Math.abs(c.at - at) <= 0.125);
      const column = columns[i];
      stage.classList.toggle('reading', !!column);
      bars.forEach((bar, j) => bar.classList.toggle('on', i === j));
      tip.hidden = !column;
      if (!column) return;
      const line = (text, number = '') => {
        const p = document.createElement('p'), b = document.createElement('b');
        b.textContent = number;
        p.append(text, b);
        return p;
      };
      const more = column.minerals.slice(5);
      tip.replaceChildren(line('Hardness ' + column.at), ...column.minerals.slice(0, 5).map(m => line(m.name, m.count)));
      if (more.length) tip.append(line(more.length + ' more', more.reduce((n, m) => n + m.count, 0)));
      placeTip(tip, stage, x, y);
    }
    stage.addEventListener('pointermove', e => { if (!touch && !root.classList.contains('open')) read(e.clientX, e.clientY); });
    stage.addEventListener('pointerleave', () => { if (!root.classList.contains('open')) read(); });

    opensIn3D('hardness', root, {
      load: () => import('./mohs-3d.js'),
      data, parts: data.zones,
      plot: () => ({ left: plot.offsetLeft, width: plot.clientWidth, bottom: plot.offsetTop + plot.clientHeight, height: plot.clientHeight }),
      about: ({ mineral }) => [CATALOG + '?species=' + encodeURIComponent(mineral.name), mineral.name + ' · Hardness ' + mineral.text],
      onOpen: () => read()
    });
  })();


  /* ══════════════════════════════════════════════════════════════
     10. TIERS
     ══════════════════════════════════════════════════════════════ */
  (function () {
    const root = document.getElementById('tiers');
    if (!root) return;
    const columns = Array.from(root.querySelectorAll('.tier-col'));
    const tracks  = columns.map(column => column.querySelector('.tier-track'));
    const data    = JSON.parse(root.querySelector('script').textContent)
      .map((specimens, i) => ({ tier: i + 1, column: columns[i], specimens }));

    opensIn3D('tiers', root, {
      load: () => import('./tiers-3d.js'),
      data, parts: data,
      plot: () => {
        const [first, second] = tracks;
        return {
          left: first.offsetLeft + first.clientLeft, width: first.clientWidth, step: second.offsetLeft - first.offsetLeft,
          bottom: first.offsetTop + first.clientTop + first.clientHeight, height: first.clientHeight
        };
      },
      about: ({ tier }) => [CATALOG + '?tier=' + tier, 'Tier ' + tier]
    });
  })();


  /* ══════════════════════════════════════════════════════════════
     11. EXPLORE — shelves → boxes → catalog
     The shelves as they are, in 3D (shelves-3d.js). A browser that cannot draw them, and a collection without
     `explore3d` (_data/catalogs.json), shows cards: one for each shelf, then one for each of its boxes.
     ══════════════════════════════════════════════════════════════ */
  (function () {
    const btn   = document.getElementById('exploreBtn');
    const panel = document.getElementById('exPanel');
    if (!btn || !panel) return;
    const levels = Array.from(panel.querySelectorAll('.ex-level'));   // the shelves, then the boxes of each shelf
    const sub    = panel.querySelector('.ex-sub');
    const body   = panel.querySelector('.ex-body');
    let shelves = null, loading = null;

    /* Closer to one shelf, or back to all of them */
    function name(shelf = '') { sub.textContent = levels.find(l => l.dataset.shelf === shelf).dataset.title; }
    function show(shelf = '') {
      levels.forEach(l => { l.hidden = l.dataset.shelf !== shelf; });
      name(shelf);
      body.scrollTop = 0;
    }

    const in3D = panel.dataset['3d'] !== undefined;
    if (in3D) {
      panel.classList.add('in-3d');
      levels.forEach(l => { l.hidden = false; });
    }
    const create = () => {
      loading = loading || !in3D && Promise.resolve() || import('./shelves-3d.js')
        .then(module => {
          shelves = module.createShelves(panel, {
            reduced,
            onShelf(shelf) {
              if (item.sheet) history.replaceState({ ...history.state, shelf }, '');   // for the way back from the catalog
              else name(shelf);
            }
          });
        })
        .catch(error => {
          console.error('No 3D shelves:', error);
          panel.classList.remove('in-3d');
        });
      return loading;
    };
    // the mouse is over the button, or it has the focus: Explore is likely to be opened
    btn.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && !touch) create(); });
    btn.addEventListener('focus', () => { if (!touch) create(); });

    const unfold = shelf => create().then(() => {
      if (!panel.classList.contains('open')) return;
      if (shelves) shelves.open(shelf); else show(shelf);
    });

    let first;   // the shelf to begin with
    const item = {
      name: 'explore', root: panel, box: panel, opener: btn,
      frame() {
        const to = lens.framePanel(panel);
        panel.style.setProperty('--k', to.s);
        return to;
      },
      onOpen(state) {
        first = state.shelf;
        panel.hidden = false;
        name();
        if (item.sheet) panel.style.cssText = ''; else unfold(first);
      },
      onLanded() { if (item.sheet) unfold(first); },   // first the sheet, then the drawing: both at once would not be smooth
      onStep:   state => { if (!shelves) show(state.shelf); },
      onClose:  () => { if (shelves) shelves.close(); },
      onClosed: () => { panel.hidden = true; }
    };
    lens.add(item);
    window.addEventListener('resize', () => { if (shelves && lens.isOpen(item)) shelves.resize(); });

    panel.addEventListener('click', e => {
      const card = e.target.closest('.ex-shelf'), back = e.target.closest('.ex-back');
      if (card) e.preventDefault();
      if (shelves) {
        if (card || back) shelves.go(card ? card.dataset.shelf : '');
      } else if (card) {
        show(card.dataset.shelf);
        lens.step({ shelf: card.dataset.shelf });
      } else if (back) {
        if (item.sheet) history.back(); else show();
      }
    });

    panel.addEventListener('pointermove', e => {
      const card = e.target.closest('.ex-shelf, .ex-box');
      if (!card) return;
      const r = card.getBoundingClientRect(), k = card.offsetWidth / r.width;
      card.style.setProperty('--mx', (e.clientX - r.left) * k + 'px');
      card.style.setProperty('--my', (e.clientY - r.top)  * k + 'px');
    });
  })();

  lens.resume();


  /* ---------- 12. Prices on / off (the page starts from what base.liquid read) ---------- */
  const valuesToggle = document.getElementById('valuesToggle');
  if (valuesToggle) {
    const page = document.documentElement;
    const sync = () => {
      const on = !page.classList.contains('values-hidden');
      valuesToggle.textContent = on ? 'V ON' : 'V OFF';
      valuesToggle.setAttribute('aria-pressed', on);
    };
    sync();
    valuesToggle.addEventListener('click', () => {
      const hidden = page.classList.toggle('values-hidden');
      try { localStorage.setItem('minerals-values', hidden ? 'hidden' : 'visible'); } catch (_) {}
      sync();
    });
  }
})();
