/* Catalog page.
   1 rows and columns · 2 filters · 3 what the page shows · 4 controls
   5 views · 6 3D models · 7 pointer effects · 8 start */
(function () {
  const coll = document.getElementById('coll');
  if (!coll) return;

  const page    = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const phone   = matchMedia('(max-width: 770px)');
  const $       = (selector, from = document) => from.querySelector(selector);
  const $$      = (selector, from = document) => Array.from(from.querySelectorAll(selector));
  const press   = (button, on) => button.setAttribute('aria-pressed', on);
  const recall  = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const store   = (key, value) => { try { localStorage.setItem(key, value); } catch {} };

  /* The page appears when this script is done, also if something below goes wrong */
  requestAnimationFrame(() => requestAnimationFrame(() => page.classList.remove('coll-boot')));
  setTimeout(() => coll.classList.remove('enter'), reduced ? 0 : 1800);


  /* ══════════════════════════════════════════════════════════════
     1. ROWS AND COLUMNS
     A column is known by its key (see _data/columns.json), and every
     row is read once: its text, its numbers and its place in each
     sort order.
     ══════════════════════════════════════════════════════════════ */
  const table   = $('#specimenTable');
  const tbody   = table.tBodies[0];
  const gallery = $('#gallery');
  const cards   = $$('.g-card', gallery);
  const palette = $$('.rail .cd');

  const columns = Array.from(table.tHead.rows[0].cells, th => ({
    key:      th.dataset.col,
    name:     th.dataset.name,
    toggle:   $('.filter-toggle', th),
    popup:    $('.filter-popup', th),
    text:     $('.filter-text', th),
    operator: $('.filter-operator', th),
    number:   $('.filter-number', th)
  }));

  /* "3.5-4|2" → [{ lo: 3.5, hi: 4, mid: 3.75 }, { lo: 2, hi: 2, mid: 2 }] */
  const readRanges = value => value.split('|')
    .map(part => part.split('-').map(parseFloat))
    .filter(([lo]) => !isNaN(lo))
    .map(([lo, hi = lo]) => ({ lo, hi, mid: (lo + hi) / 2 }));
  const readList = value => (value || '').toLowerCase().split(',').map(part => part.trim());

  const pricesHidden = page.classList.contains('values-hidden');
  const colorOrder   = palette.map(b => b.dataset.color);

  const rows = Array.from(tbody.rows, (el, i) => {
    const row = { el, card: cards[i], shown: true, text: {}, ranges: {}, order: {} };
    columns.forEach(({ key }, c) => {
      const { textContent, dataset } = el.cells[c];
      row.text[key]   = textContent.trim().toLowerCase();
      row.ranges[key] = readRanges(dataset.value || '');
      row.order[key]  = dataset.value === undefined ? row.text[key] : row.ranges[key].length ? row.ranges[key][0].mid : '';
    });
    row.colors  = el.dataset.colors.split('|').filter(Boolean);
    row.habits  = readList(el.dataset.habit);
    row.species = readList(el.dataset.main);
    row.order.color  = row.colors.length ? colorOrder.indexOf(row.colors[0]) : '';
    row.order.locate = i;   // the page lists them by shelf, box and number
    row.search = columns.filter(c => c.key !== 'price' || !pricesHidden).map(c => row.text[c.key]).concat(row.species).join(' ');   // an amethyst is also found as quartz
    return row;
  });


  /* ══════════════════════════════════════════════════════════════
     2. FILTERS
     Everything that is switched on is in `state`. A control changes
     the state and calls update(), which redraws all the others.
     ══════════════════════════════════════════════════════════════ */
  const nothing = () => ({
    search: '', text: {}, number: {},                 // number: { weight: { op: 'gt', value: 100 } }
    color: '', only: false, type: '', shiny: false, wip: false,
    region: '', country: '', origin: [],              // from the world map; origin: complete texts of that column
    habit: '', species: [], shape: '', sort: ''       // sort: 'weight:desc', shape: the habit chosen in the 3D view
  });
  let state = nothing();

  /* In the Locate column S1, B7 and #13 stand for exactly that shelf, box or number: B1 does not find box 10.
     Where the boxes are letters, A is exactly that box and A12 the specimen 12 in it. */
  function isAt(place, query) {
    const parts = place.split(/\s+/);
    if (/^[a-z]+$/.test(parts[0])) {
      const [, box, number] = query.replace(/[\s,·]+/g, '').match(/^([a-z]*)#?(\d*)$/) || [];
      return box !== undefined && (!box || box === parts[0]) && (!number || '#' + number === parts[1]);
    }
    return query.split(/[\s,·]+/).every(q => /^[sb#]\d+$/.test(q) ? parts.includes(q) : place.includes(q));
  }

  const SIGN = { gt: '>', lt: '<', eq: '=' };
  const COMPARE = {
    gt: (range, n) => range.mid > n,
    lt: (range, n) => range.mid < n,
    eq: (range, n) => range.lo <= n && n <= range.hi
  };

  const same = (a, b) => a.toLowerCase() === b.toLowerCase();

  function matches(row) {
    const { search, text, number, color, only, type, shiny, wip, region, country, origin, habit, species } = state;
    if (search && !row.search.includes(search)) return false;
    for (const key in text) {
      if (!(key === 'locate' ? isAt(row.text[key], text[key]) : row.text[key].includes(text[key]))) return false;
    }
    for (const key in number) {
      if (!row.ranges[key].some(range => COMPARE[number[key].op](range, number[key].value))) return false;
    }
    if (color && (!row.colors.includes(color) || (only && row.colors.length > 1))) return false;
    if (type  && row.el.dataset.type !== type) return false;
    if (shiny && row.el.dataset.shiny === undefined) return false;
    if (wip   && row.el.dataset.wip   === undefined) return false;
    if (region  && !same(row.el.dataset.region, region))   return false;
    if (country && !same(row.el.dataset.country, country)) return false;
    if (origin.length && !origin.some(name => same(row.text.origin, name))) return false;
    if (habit || species.length) {
      // both have to be true for the same mineral of the specimen
      if (!row.species.some((name, i) => (!habit || row.habits[i] === habit) && (!species.length || species.includes(name)))) return false;
    }
    return true;
  }

  /* Rows without a value go last in both directions */
  const collator = new Intl.Collator('it', { numeric: true });
  let sorted = '';
  function sortRows() {
    if (state.sort === sorted) return;
    sorted = state.sort;
    const [key, direction] = sorted.split(':');
    const sign = direction === 'desc' ? -1 : 1;
    const list = !key ? rows : rows.slice().sort((a, b) => {
      const x = a.order[key], y = b.order[key];
      if (x === '' || y === '') return (x === '') - (y === '');
      return sign * (typeof x === 'number' ? x - y : collator.compare(x, y));
    });
    tbody.append(...list.map(row => row.el));
    gallery.append(...list.map(row => row.card));
  }


  /* ══════════════════════════════════════════════════════════════
     3. WHAT THE PAGE SHOWS
     ══════════════════════════════════════════════════════════════ */
  const search     = $('#globalSearch');
  const chips      = $('#activeChips');
  const colorName  = hex => palette[colorOrder.indexOf(hex)].getAttribute('aria-label');
  const capitalize = text => text.charAt(0).toUpperCase() + text.slice(1);

  function update() {
    rows.forEach(row => {
      row.shown = matches(row);
      row.el.hidden = row.card.hidden = !row.shown;
    });
    sortRows();
    showControls();
    showChips();
    showCount();
    showFigures();
    hidePeek();
  }

  const buttons = {
    color: $$('[data-color]'), type: $$('button[data-type]'), tier: $$('button[data-tier]'),
    flag: $$('[data-flag]'), sort: $$('[data-sort]')
  };
  const isTier = tier => !!state.number.tier && state.number.tier.op === 'eq' && state.number.tier.value === Number(tier);

  function showControls() {
    // the field that is being typed in is left alone
    const fill = (field, value) => { if (field && field !== document.activeElement) field.value = value; };
    fill(search, state.search);
    columns.forEach(({ key, toggle, text, number, operator }) => {
      const n = state.number[key];
      fill(text, state.text[key] || '');
      fill(number, n ? n.value : '');
      fill(operator, n ? n.op : 'gt');
      toggle.classList.toggle('active', !!(state.text[key] || n || state.sort.startsWith(key + ':')
        || (key === 'color' && (state.color || state.shiny)) || (key === 'type' && state.type) || (key === 'locate' && state.wip)
        || (key === 'origin' && (state.region || state.country || state.origin.length))));
    });
    buttons.color.forEach(b => {
      press(b, b.dataset.color === state.color);
      b.classList.toggle('only', b.dataset.color === state.color && state.only);
    });
    buttons.type.forEach(b => press(b, b.dataset.type === state.type));
    buttons.tier.forEach(b => press(b, isTier(b.dataset.tier)));
    buttons.flag.forEach(b => press(b, state[b.dataset.flag]));
    buttons.sort.forEach(b => press(b, b.dataset.sort === state.sort));
  }

  /* One chip for each filter that is on. Clicking it switches the filter off. */
  function showChips() {
    const list = [];
    const add = (label, clear, color) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      if (color) {
        const dot = document.createElement('span');
        dot.className = 'chip-swatch';
        dot.style.background = color;
        chip.append(dot);
      }
      const text = document.createElement('span');
      text.className = 'chip-label';
      text.textContent = label;
      chip.append(text);
      chip.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>');
      chip.addEventListener('click', () => { clear(); update(); });
      list.push(chip);
    };

    const { color, only, type, shiny, wip, region, country, origin, habit, species, sort } = state;
    const more = list => (list.length > 1 ? ' +' + (list.length - 1) : '');
    if (state.search) add('Search: ' + state.search, () => { state.search = ''; });
    columns.forEach(({ key, name }) => {
      const text = state.text[key], n = state.number[key];
      if (text) add(name + ': ' + text, () => { delete state.text[key]; });
      if (n)    add(name + ' ' + SIGN[n.op] + ' ' + n.value, () => { delete state.number[key]; });
    });
    if (color) add((only ? 'Only ' : 'Color ') + colorName(color), () => { state.color = ''; state.only = false; }, color);
    if (shiny) add('Shiny', () => { state.shiny = false; });
    if (wip)   add('Work in progress', () => { state.wip = false; });
    if (type)  add('Type: ' + type, () => { state.type = ''; });
    if (region)  add('Region: ' + region, () => { state.region = ''; });
    if (country) add('Country: ' + country, () => { state.country = ''; });
    if (origin.length) add('Origin: ' + (origin.length > 1 ? origin[0].split(',')[0] : origin[0]) + more(origin), () => { state.origin = []; });
    if (habit) add('Habit: ' + habit, () => { state.habit = ''; });
    if (species.length) add('Species: ' + capitalize(species[0]) + more(species), () => { state.species = []; });
    if (sort) {
      const [key, direction] = sort.split(':');
      add(columns.find(c => c.key === key).name + (direction === 'asc' ? ' ↑' : ' ↓'), () => { state.sort = ''; });
    }
    chips.replaceChildren(...list);
    chips.hidden = !list.length;
  }

  const resultCount = $('#resultCount'), totalCount = $('#totalCount'), emptyState = $('#emptyState');
  function showCount() {
    const inModels = coll.dataset.view === 'models';
    const shown = inModels ? showModels() : rows.filter(row => row.shown).length;
    resultCount.textContent = shown;
    totalCount.textContent  = inModels ? models.length : rows.length;
    emptyState.hidden = shown > 0;
  }

  /* Totals at the foot of the page. They count from the old figure to the new one. */
  const figures = Object.fromEntries($$('[data-figure]').map(el => [el.dataset.figure, { el, value: 0, frame: 0 }]));
  const mixes   = $$('.mix i');
  const round   = (n, digits) => (Math.round(n * 10 ** digits) / 10 ** digits).toFixed(digits);

  function count(name, to, digits = 0, unit = '') {
    const figure = figures[name], from = figure.value, t0 = performance.now();
    figure.value = to;
    cancelAnimationFrame(figure.frame);
    (function step(now) {
      const p = reduced || from === to ? 1 : Math.min(Math.max(now - t0, 0) / 550, 1);
      const k = p === 1 ? 1 : 1 - Math.pow(2, -10 * p);
      figure.el.textContent = unit + round(from + (to - from) * k, digits);
      if (p < 1) figure.frame = requestAnimationFrame(step);
    })(t0);
  }

  function showFigures() {
    const shown = rows.filter(row => row.shown);
    const sum   = key => shown.reduce((total, row) => total + (row.order[key] || 0), 0);
    const spent = sum('price');
    count('count', shown.length);
    count('pieces', sum('qty'));
    count('weight', sum('weight') / 1000, 2);
    if (figures.spent) count('spent', spent, spent % 1 ? 2 : 0, '€');
    mixes.forEach(part => {
      const { type, tier } = part.dataset;
      const n = shown.filter(row => type ? row.el.dataset.type === type : row.el.dataset.tier === tier).length;
      part.style.flexGrow = n;
      part.hidden = !n;
      part.title = (type || 'Tier ' + tier) + ': ' + n;
    });
  }


  /* ══════════════════════════════════════════════════════════════
     4. CONTROLS
     ══════════════════════════════════════════════════════════════ */
  coll.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    const { color, type, tier, flag, sort } = button.dataset;
    if (color) {
      // first press: has this color · second: only this color · third: off
      if (state.color !== color) { state.color = color; state.only = false; }
      else if (!state.only) state.only = true;
      else { state.color = ''; state.only = false; }
    }
    else if (type) state.type = state.type === type ? '' : type;
    else if (flag) state[flag] = !state[flag];
    else if (sort) state.sort = state.sort === sort ? '' : sort;
    else if (tier) { if (isTier(tier)) delete state.number.tier; else state.number.tier = { op: 'eq', value: Number(tier) }; }
    else return;
    update();
  });

  let typing = 0;
  const updateSoon = () => { clearTimeout(typing); typing = setTimeout(update, 150); };

  search.addEventListener('input', () => { state.search = search.value.trim().toLowerCase(); updateSoon(); });
  columns.forEach(({ key, text, number, operator }) => {
    if (text) text.addEventListener('input', () => {
      const value = text.value.trim().toLowerCase();
      if (value) state.text[key] = value; else delete state.text[key];
      updateSoon();
    });
    if (number) [number, operator].forEach(field => field.addEventListener('input', () => {
      const value = parseFloat(number.value);
      if (isNaN(value)) delete state.number[key]; else state.number[key] = { op: operator.value, value };
      updateSoon();
    }));
  });

  function clearAll() { state = nothing(); update(); }
  $('#clearAll').addEventListener('click', clearAll);
  $('#emptyClear').addEventListener('click', clearAll);

  /* ---- The small panel under each column title ---- */
  function openPopup(column) {
    columns.forEach(c => {
      const open = c === column;
      c.popup.classList.toggle('open', open);
      c.toggle.setAttribute('aria-expanded', open);
    });
    if (!column) return;
    // moved sideways when it would stick out of the table
    const { popup } = column;
    popup.style.translate = '';
    const box = popup.getBoundingClientRect(), frame = table.parentElement.getBoundingClientRect();
    const shift = Math.min(0, frame.right - 4 - box.right) || Math.max(0, frame.left + 4 - box.left);
    if (shift) popup.style.translate = shift + 'px';
  }
  columns.forEach(c => c.toggle.addEventListener('click', () => openPopup(c.popup.classList.contains('open') ? null : c)));
  document.addEventListener('click', e => { if (!e.target.closest('.filter-popup, .filter-toggle')) openPopup(null); });

  document.addEventListener('keydown', e => {
    if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.closest('input, textarea, select')) {
      e.preventDefault();
      search.focus();
      search.select();
    } else if (e.key === 'Escape') {
      openPopup(null);
      if (e.target !== search) return;
      search.blur();
      if (search.value) { state.search = ''; update(); }
    }
  });

  /* ---- Number of specimens of each color ---- */
  palette.forEach(b => {
    const n = rows.filter(row => row.colors.includes(b.dataset.color)).length;
    b.title = b.getAttribute('aria-label') + ' · ' + n;
    b.classList.toggle('empty', !n);
  });

  /* ---- The filters are folded away on a phone ---- */
  const rail = $('#rail'), railToggle = $('#railToggle');
  railToggle.addEventListener('click', () => railToggle.setAttribute('aria-expanded', rail.classList.toggle('open')));

  $('#backToTop').addEventListener('click', () => window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }));


  /* ══════════════════════════════════════════════════════════════
     5. VIEWS — table, gallery, 3D models
     ══════════════════════════════════════════════════════════════ */
  const viewButtons = $$('.ct-seg-btn');

  function setView(view) {
    if (view === 'models' && !models.length) view = 'table';
    if (view === 'table' && phone.matches) view = 'grid';   // a phone has no room for the table
    coll.dataset.view = view;
    viewButtons.forEach(b => press(b, b.dataset.view === view));
    showCount();
    hidePeek();
    if (view === 'models') {
      // three.js is only downloaded for this view
      import('/assets/js/collection-3d.js').then(module => module.start())
        .catch(error => {
          console.error('The 3D models could not be started:', error);
          $$('.model-thumb').forEach(el => el.classList.add('is-failed'));
        });
    }
  }
  viewButtons.forEach(b => b.addEventListener('click', () => { setView(b.dataset.view); store('coll-view', b.dataset.view); }));
  phone.addEventListener('change', () => setView(coll.dataset.view));

  const density = $('#densityToggle');
  function setDensity(compact) {
    table.classList.toggle('compact', compact);
    press(density, compact);
  }
  setDensity(recall('coll-density') === 'compact');
  density.addEventListener('click', () => {
    setDensity(!table.classList.contains('compact'));
    store('coll-density', table.classList.contains('compact') ? 'compact' : 'normal');
  });


  /* ══════════════════════════════════════════════════════════════
     6. 3D MODELS — the list around them. The drawing is in collection-3d.js.
     ══════════════════════════════════════════════════════════════ */
  const models      = $$('.model-card');
  const modelGroups = $$('.model-group');
  const crystals    = models.filter(card => card.closest('[data-kind="crystal"]'));

  function showModels() {
    let shown = 0;
    models.forEach(card => {
      const hit = card.dataset.search.includes(state.search)
        && (!state.shape || card.dataset.habit === state.shape || !crystals.includes(card));
      card.hidden = !hit;
      if (hit) shown++;
    });
    modelGroups.forEach(group => {
      const n = $$('.model-card:not([hidden])', group).length;
      group.hidden = !n;
      $('.model-group-count', group).textContent = n;
    });
    $$('.mt-chip').forEach(chip => press(chip, chip.dataset.shape === state.shape));
    return shown;
  }

  (function () {
    const counts = {};
    crystals.forEach(card => { counts[card.dataset.habit] = (counts[card.dataset.habit] || 0) + 1; });
    const habits = Object.keys(counts).sort();
    const chip = (shape, name, n, hue) => '<button type="button" class="mt-chip" data-shape="' + shape + '" aria-pressed="false">'
      + (hue === undefined ? '' : '<i style="background:hsl(' + hue + ' 60% 62%)"></i>') + name + '<em>' + n + '</em></button>';

    const tools = $('#modelTools');
    tools.innerHTML = '<div class="mt-chips">' + chip('', 'All', crystals.length)
      + habits.map((name, i) => chip(name, name, counts[name], Math.round(i * 137.5) % 360)).join('') + '</div>'
      + '<div class="mt-sort"><button type="button" data-order="name" aria-pressed="true">A–Z</button>'
      + '<button type="button" data-order="habit" aria-pressed="false">By habit</button></div>';

    // by the name of the mineral or by habit: that is the title of the cards, and the other one is below it
    const texts = new Map(crystals.map(card => [card, { name: $('.model-name', card).textContent, habit: $('.model-what', card).textContent }]));
    function sortCrystals(order) {
      const [title, below] = order === 'habit' ? ['habit', 'name'] : ['name', 'habit'];
      const compare = (a, b, what) => collator.compare(texts.get(a)[what], texts.get(b)[what]);
      crystals.sort((a, b) => compare(a, b, title) || compare(a, b, below));
      crystals.forEach(card => {
        $('.model-name', card).textContent = texts.get(card)[title];
        $('.model-what', card).textContent = texts.get(card)[below];
      });
      if (crystals.length) crystals[0].parentElement.append(...crystals);
    }
    sortCrystals('name');

    tools.addEventListener('click', e => {
      const button = e.target.closest('button');
      if (!button) return;
      const { shape, order } = button.dataset;
      if (order) {
        $$('.mt-sort button').forEach(b => press(b, b === button));
        sortCrystals(order);
      } else {
        state.shape = shape;
        showCount();
      }
    });
  })();


  /* ══════════════════════════════════════════════════════════════
     7. POINTER EFFECTS
     ══════════════════════════════════════════════════════════════ */

  /* ---- Photo of the row under the pointer ---- */
  const peek       = $('#peek');
  const peekImg    = $('img', peek);
  const peekToggle = $('#peekToggle');
  let peekOn  = recall('coll-peek') !== 'off';
  let peekRow = null, peekFrame = 0, mouseX = 0, mouseY = 0;

  function hidePeek() {
    peekRow = null;
    cancelAnimationFrame(peekFrame);
    peekFrame = 0;
    peek.classList.remove('on');
  }
  function placePeek() {
    peekFrame = 0;
    const w = peek.offsetWidth, h = peek.offsetHeight;
    const x = mouseX + 24 + w > innerWidth - 12 ? mouseX - 24 - w : mouseX + 24;
    const y = Math.max(12, Math.min(innerHeight - h - 12, mouseY - h / 2));
    peek.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
  }
  function showPeek(tr) {
    peekRow = tr;
    peek.dataset.type = tr.dataset.type;
    peek.classList.remove('noimg');
    if (peekImg.getAttribute('src') !== tr.dataset.img) {
      peekImg.removeAttribute('src');   // the last photo is not left standing while the new one loads
      peekImg.src = tr.dataset.img;
    }
    $('b', peek).textContent = $('.title-cell', tr).textContent;
    peek.classList.add('on');
  }
  peekImg.addEventListener('error', () => peek.classList.add('noimg'));

  /* ---- Nothing in a row moves until the mouse rests on it: crossing the table or scrolling it has to stay smooth ---- */
  let restRow = null, restTimer = 0, scrolledAt = -1000;
  function rest(tr) {
    if (tr === restRow) return;
    clearTimeout(restTimer);
    if (restRow) restRow.classList.remove('rest');
    restRow = tr;
    if (tr) restTimer = setTimeout(() => tr.classList.add('rest'), 90);
  }
  window.addEventListener('scroll', () => { scrolledAt = performance.now(); rest(null); hidePeek(); }, { passive: true });

  tbody.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || performance.now() - scrolledAt < 140) return;
    const tr = e.target.closest('tr');
    rest(tr);
    if (!peekOn || !tr) return;
    mouseX = e.clientX;
    mouseY = e.clientY;
    if (tr !== peekRow) showPeek(tr);
    if (!peekFrame) peekFrame = requestAnimationFrame(placePeek);
  });
  tbody.addEventListener('pointerleave', () => { rest(null); hidePeek(); });

  /* ---- The photos are fetched while the page has nothing else to do, so the first hover is not late ---- */
  let photosAsked = false;
  function fetchPhotos() {
    if (photosAsked || !peekOn || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    photosAsked = true;
    const list = rows.map(row => row.el.dataset.img);
    const later = window.requestIdleCallback ? fn => requestIdleCallback(fn, { timeout: 2000 }) : fn => setTimeout(fn, 200);
    later(function next() {
      list.splice(0, 4).forEach(src => { new Image().src = src; });
      if (list.length) later(next);
    });
  }

  press(peekToggle, peekOn);
  peekToggle.addEventListener('click', () => {
    peekOn = !peekOn;
    press(peekToggle, peekOn);
    store('coll-peek', peekOn ? 'on' : 'off');
    fetchPhotos();
  });


  /* ══════════════════════════════════════════════════════════════
     8. START — a link can open the catalog with filters on
     ?color=%23C0392B ?type=Gem ?tier=5 ?year=2021 ?shiny=1 ?wip=1
     ?locate=B7 ?habit=cubico ?species=Pirite,Galena
     ?region=Africa ?country=Marocco ?origin=Bou Azzer, Marocco (more than once: any of them)
     ?sort=weight:desc ?view=grid
     ══════════════════════════════════════════════════════════════ */
  const params = new URLSearchParams(location.search);
  const param  = name => params.get(name) || '';
  const known  = (name, list, key) => list.some(b => b.dataset[key] === param(name)) ? param(name) : '';

  state.color   = known('color', palette, 'color');
  state.type    = known('type', buttons.type, 'type');
  state.sort    = known('sort', buttons.sort, 'sort');
  state.shiny   = param('shiny') === '1';
  state.wip     = param('wip') === '1';
  state.region  = param('region');
  state.country = param('country');
  state.origin  = params.getAll('origin').filter(Boolean);
  state.habit   = param('habit').toLowerCase();
  state.species = readList(param('species')).filter(Boolean);
  if (param('locate')) state.text.locate = param('locate').toLowerCase();
  if (Number(param('tier'))) state.number.tier = { op: 'eq', value: Number(param('tier')) };
  if (Number(param('year')) && columns.some(c => c.key === 'date')) state.number.date = { op: 'eq', value: Number(param('year')) };

  const filtered = JSON.stringify(state) !== JSON.stringify(nothing());
  setView(['table', 'grid', 'models'].find(v => v === param('view')) || (!filtered && recall('coll-view')) || 'table');
  update();
  fetchPhotos();
})();
