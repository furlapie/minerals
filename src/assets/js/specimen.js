/* Specimen page.
   1 photo, full screen · 2 composition · 3 map · 4 previous and next */
(function () {
  const root = document.getElementById('detail');
  if (!root) return;

  const page    = document.documentElement;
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
     pin on the place
     ══════════════════════════════════════════════════════════════ */
  const map    = $('.oc-map', root);
  const world  = $('svg', map);
  const region = map.dataset.region && $('#' + CSS.escape(map.dataset.region), world);

  if (region) {
    region.classList.add('active');
    // its outline is drawn again, above the neighbours
    const outline = region.cloneNode();
    outline.removeAttribute('id');
    outline.setAttribute('class', 'oc-border');
    $('.borders', world).after(outline);

    const box  = region.getBBox();
    const view = margin => [box.x - box.width * margin, box.y - box.height * margin, box.width * (1 + 2 * margin), box.height * (1 + 2 * margin)];
    const unit = ([, , w, h]) => Math.max(w / map.clientWidth, h / map.clientHeight);   // map units per pixel
    const wide = view(1.9);
    let close, zoom = reduced ? 1 : 0;

    // the text goes to the corner that is farthest from the pin, or else to the side where the rest of the world is
    const text = $('.oc-overlay', map), pin = $('.map-pin', world), at = name => parseFloat(pin.style.getPropertyValue(name));
    const midX = box.x + box.width / 2, midY = box.y + box.height / 2, { width, height } = world.viewBox.baseVal;
    const onTop = pin ? at('--y') > midY : midY > height / 2;
    text.classList.toggle('at-right', pin ? at('--x') < midX : midX < width / 2);
    text.classList.toggle('at-top', onTop);

    const look = () => {
      const now = wide.map((n, i) => n + (close[i] - n) * zoom);
      world.setAttribute('viewBox', now.join(' '));
      world.style.setProperty('--px', unit(now));
    };
    const fit = () => {
      close = view(0.35);
      if (pin) {   // the map moves up or down if the text would cover the pin
        const size = unit(close), pinY = map.clientHeight / 2 + (at('--y') - midY) / size, free = map.clientHeight - text.offsetHeight - 32;
        close[1] += size * (onTop ? Math.min(0, pinY - map.clientHeight + free) : Math.max(0, pinY - free));
      }
      look();
    };
    fit();
    new ResizeObserver(fit).observe(map);

    new IntersectionObserver((entries, observer) => {
      if (!entries[0].isIntersecting) return;
      observer.disconnect();
      map.classList.add('seen');
      if (reduced) return;
      let start = 0;
      requestAnimationFrame(function step(now) {
        start = start || now;
        const p = Math.min((now - start) / 1600, 1);
        zoom = 1 - (1 - p) ** 4;
        look();
        if (p < 1) requestAnimationFrame(step);
      });
    }, { threshold: 0.3 }).observe(map);
  }


  /* ══════════════════════════════════════════════════════════════
     4. PREVIOUS AND NEXT — the row under the mouse gets taller, and
     its thumbnail grows with it
     ══════════════════════════════════════════════════════════════ */
  const rows = new ResizeObserver(entries => entries.forEach(({ target }) => {
    target.style.setProperty('--thumb', Math.round(clamp(target.offsetHeight * 0.55, 48, 96)) + 'px');
  }));
  $$('.nav-prev, .nav-next', root).forEach(row => rows.observe(row));
})();
