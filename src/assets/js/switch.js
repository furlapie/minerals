/* From one collection to another on the homepage. A finger pushes the page aside, and the next collection comes in from
   there: base.liquid reads `swiped` and base.css moves it. The arrows (_includes/switch.liquid) do the same.
   A finger that begins on the spectrum, on an opened card or at the edge of the screen has something else in mind. */
(function () {
  const home = document.getElementById('home');
  const nav  = document.querySelector('.switch');
  if (!home || !nav) return;

  const main    = document.querySelector('main');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const links   = { previous: nav.querySelector('a.switch-previous'), next: nav.querySelector('a.switch-next') };
  const EDGE = 24;   // Back and Forward of the phone begin there

  function go(side) {
    try { sessionStorage.setItem('swiped', side); } catch {}
    const leave = () => { location.href = links[side].href; };
    if (reduced) { leave(); return; }
    document.body.classList.add('swiping');
    main.style.transition = 'transform .2s ease-in';
    main.style.transform = 'translateX(' + (side === 'next' ? -100 : 100) + '%)';
    setTimeout(leave, 180);
  }

  function rest() {
    moving = false;
    main.style.transition = main.style.transform = '';
    document.body.classList.remove('swiping');
    name.remove();
  }
  window.addEventListener('pageshow', e => { if (e.persisted) rest(); });   // Back shows the page as it was left: pushed aside

  nav.addEventListener('click', e => {
    const side = Object.keys(links).find(side => links[side] && links[side].contains(e.target));
    if (!side || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(side);
  });


  /* ---------- The finger ---------- */
  const name = document.createElement('span');
  name.className = 'swipe-name';
  name.setAttribute('aria-hidden', 'true');

  let finger = null;   // { id, x, y, time } from where it touched the page
  let moving = false;
  const sideOf  = dx => (dx < 0 ? 'next' : 'previous');
  const reaches = dx => !!links[sideOf(dx)] && Math.abs(dx) > Math.min(120, innerWidth * 0.28);

  home.classList.add('can-swipe');
  home.addEventListener('pointerdown', e => {
    if (!e.isPrimary) { stop(); return; }   // a second finger: zoom
    moving = false;
    finger = null;
    if (e.pointerType === 'mouse' || home.querySelector('.sheet') || home.matches('.focus, .anim') || e.target.closest('.spectrum')) return;
    if (e.clientX < EDGE || e.clientX > innerWidth - EDGE) return;
    finger = { id: e.pointerId, x: e.clientX, y: e.clientY, time: performance.now() };
  });

  home.addEventListener('pointermove', e => {
    if (!finger || e.pointerId !== finger.id) return;
    const dx = e.clientX - finger.x, dy = e.clientY - finger.y;
    if (!moving) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { finger = null; return; }   // it scrolls
      if (Math.abs(dx) < 12) return;
      moving = true;
      home.setPointerCapture(e.pointerId);
      document.body.classList.add('swiping');
      document.body.append(name);
      main.style.transition = 'none';
    }
    const side = sideOf(dx), link = links[side];
    main.style.transform = 'translateX(' + (link ? dx : dx / 5) + 'px)';   // beyond the last collection it is harder to push
    name.textContent = link ? link.title : '';
    name.style.cssText = (side === 'next' ? 'right' : 'left') + ':14px;opacity:' + Math.min(1, Math.abs(dx) / 70);
    name.classList.toggle('ready', reaches(dx));
  });

  home.addEventListener('pointerup', e => {
    if (!finger || e.pointerId !== finger.id) return;
    const dx = e.clientX - finger.x, speed = Math.abs(dx) / (performance.now() - finger.time);
    if (moving && (reaches(dx) || (speed > 0.5 && Math.abs(dx) > 40 && links[sideOf(dx)]))) {
      finger = null;
      name.classList.add('ready');
      go(sideOf(dx));
    } else stop();
  });
  home.addEventListener('pointercancel', stop);

  /* Back into its place */
  function stop() {
    finger = null;
    if (!moving) return;
    main.style.transition = reduced ? 'none' : 'transform .3s cubic-bezier(.2, .8, .2, 1)';
    main.style.transform = '';
    name.remove();
    setTimeout(() => { if (!finger) rest(); }, 300);
  }

  // what is under the finger at the end of a swipe is not pressed
  home.addEventListener('click', e => {
    if (!moving) return;
    moving = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
})();
