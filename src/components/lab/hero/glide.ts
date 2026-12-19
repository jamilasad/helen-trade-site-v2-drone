/*
  Hero lab 7: one scroll flies the whole descent. The pinned hero stays a scroll-scrubbed scene (the scroll bar, a
  reload part-way, Home and End all still work), but inside it a single push of any kind, a wheel notch or a trackpad
  flick, a swipe, or the Down, Page Down or Space key, glides the page from where it is to the landing at a steady,
  slow pace. Up, Page Up, Shift+Space or a swipe down flies it back up, faster. Past the hero the page scrolls as
  usual, by wheel and by keys alike.
  - During a glide, more input the same way is absorbed (so a trackpad's momentum doesn't fight it, nor carry the page
    on past the landing when the glide ends), and input the other way turns it round.
  - A mouse press (the scroll bar, a link) or anything else moving the page hands control back.
  - Only with motion (html.motion): without it the hero isn't pinned and the page scrolls as normal.
*/
import { motion } from './scrub';
import { magnified, zooming, zoomWheel } from '../../../scripts/zoom';
import { holdOn, holdOff } from '../../../scripts/hold';

type Opts = {
  /* the share of the pinned scroll the descent takes; past it the landed frame holds, so the glide skips it */
  land: number;
  /* seconds for the whole descent, and for the climb back */
  down: number;
  up: number;
  /* round 16: the photographs the descent starts with are in. Until then a push is held: the view drifts, the title glows */
  ready?: () => boolean;
};

const ease = (x: number) => x + (0.5 - 0.5 * Math.cos(Math.PI * x) - x) * 0.4;
const instant = 'instant' as ScrollBehavior;

export function glide(section: HTMLElement, o: Opts) {
  if (!motion()) return;
  const html = document.documentElement;
  const geo = () => {
    const top = section.getBoundingClientRect().top + scrollY;
    const range = Math.max(1, section.offsetHeight - innerHeight);
    // the climb back ends at the very top of the page when the hero opens it (above it there is only the banner)
    return { top, range, end: top + range, land: top + o.land * range, home: top < innerHeight * 0.3 ? 0 : top };
  };
  // can a push this way start a glide from here?
  const takes = (k: number) => {
    const g = geo();
    return k > 0 ? scrollY >= g.home - 2 && scrollY < g.end - 2 : scrollY > g.home + 2 && scrollY <= g.end + 2;
  };

  let dir = 0, y0 = 0, y1 = 0, T = 1, el = 0, last = 0, setY = 0, raf = 0;
  const put = (y: number) => { setY = Math.round(y); scrollTo({ top: setY, behavior: instant }); };
  const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; dir = 0; section.classList.remove('is-gliding'); };
  const step = (now: number) => {
    raf = 0;
    if (!dir) return;
    if (Math.abs(scrollY - setY) > 3) { stop(); return; }      // something else moved the page: it has the controls
    el += Math.min(0.1, (now - last) / 1000);
    last = now;
    const x = Math.min(1, el / T);
    if (x >= 1) { put(dir > 0 ? geo().end : y1); stop(); return; }
    put(y0 + (y1 - y0) * ease(x));
    raf = requestAnimationFrame(step);
  };
  let held = 0;
  const go = (k: number) => {
    if (held && k < 0) { clearTimeout(held); held = 0; section.classList.remove('is-waiting'); holdOff(500); return; }
    if (held) return;
    if (k > 0 && !dir && o.ready && !o.ready()) {
      const t0 = performance.now(), y = scrollY, scene = section.querySelector<HTMLElement>('.dk__scene');
      section.classList.add('is-waiting');
      holdOn({ stages: scene ? [scene] : [], glow: section.querySelector<HTMLElement>('h1') });
      const look = () => {
        if (Math.abs(scrollY - y) > 4) { held = 0; section.classList.remove('is-waiting'); holdOff(500); return; }
        if (!o.ready!() && performance.now() - t0 < 5000) { held = window.setTimeout(look, 50); return; }
        held = 0; section.classList.remove('is-waiting'); holdOff(1400); fly(1);
      };
      held = window.setTimeout(look, 40);
      return;
    }
    fly(k);
  };
  const fly = (k: number) => {
    const g = geo();
    // down: to the landing (the held frames after it are skipped at the end); up: from the landing to the top
    y0 = k > 0 ? scrollY : Math.min(scrollY, g.land);
    y1 = k > 0 ? g.land : g.home;
    if (k > 0 && y0 >= y1) { put(g.end); stop(); return; }
    T = Math.max(0.6, ((k > 0 ? o.down : o.up) * Math.abs(y1 - y0)) / (g.land - g.top));
    el = 0; dir = k; last = performance.now();
    put(y0);
    section.classList.add('is-gliding');
    if (!raf) raf = requestAnimationFrame(step);
  };

  /* wheel and trackpad */
  let wheelT = -1e9, wheelK = 0, mine = 0, acc = 0, accT = -1e9;
  addEventListener('wheel', (e) => {
    if (zoomWheel(e) || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;   // a pinch or a magnified page (zoom.ts), sideways
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    if (!dy) return;
    const k = Math.sign(dy), now = performance.now();
    const stream = k === wheelK && now - wheelT < 220;                  // the same flick (a trackpad's momentum)
    wheelT = now; wheelK = k;
    if (dir) {
      e.preventDefault();
      if (k !== dir && Math.abs(dy) >= 4) { mine = k; go(k); }
      return;
    }
    if (stream && mine === k) { e.preventDefault(); return; }         // the tail of the flick that ran a glide
    mine = 0;
    if (!takes(k)) return;
    e.preventDefault();
    // a deliberate push, not a trackpad's twitch
    acc = now - accT < 250 && Math.sign(acc) === k ? acc + dy : dy;
    accT = now;
    if (Math.abs(acc) < 12) return;
    acc = 0; mine = k; go(k);
  }, { passive: false });

  /* keys: Down, Page Down, Space; Up, Page Up, Shift+Space. Home and End stay the browser's. */
  let keyHeld = 0;
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || magnified()) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
    const space = e.key === ' ' || e.key === 'Spacebar';
    if (space && t?.closest?.('button, summary, [role="button"]')) return;  // Space presses those
    const k = e.key === 'ArrowDown' || e.key === 'PageDown' || (space && !e.shiftKey) ? 1
      : e.key === 'ArrowUp' || e.key === 'PageUp' || (space && e.shiftKey) ? -1 : 0;
    if (!k) return;
    if (dir) { e.preventDefault(); if (k !== dir) { keyHeld = k; go(k); } return; }
    if (e.repeat && keyHeld === k) { e.preventDefault(); return; }      // a key held down through the glide
    keyHeld = 0;
    if (!takes(k)) return;
    e.preventDefault();
    keyHeld = k; go(k);
  });
  addEventListener('keyup', () => { keyHeld = 0; });

  /* touch: the first move of a swipe decides; a swipe the hero takes never scrolls the page itself */
  let tx = 0, ty = 0, live = false, tk = 0;
  addEventListener('touchstart', (e) => {
    live = e.touches.length === 1 && !zooming(); tk = 0;
    if (live) { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }
  }, { passive: true });
  addEventListener('touchmove', (e) => {
    if (!live) return;
    if (e.touches.length !== 1) { live = false; return; }
    const dx = tx - e.touches[0].clientX, dy = ty - e.touches[0].clientY;   // dy > 0: the finger went up (page down)
    if (!tk) {
      if (!dy && !dx) return;
      const k = Math.sign(dy);
      if (Math.abs(dx) > Math.abs(dy) || (!dir && !takes(k))) { live = false; return; }
      tk = k;
    }
    if (e.cancelable) e.preventDefault();
    if (Math.abs(dy) < 14) return;
    const k = Math.sign(dy);
    if (dir !== k) go(k);
    ty = e.touches[0].clientY;        // the next swipe this way must travel again before it counts
  }, { passive: false });
  addEventListener('touchend', () => { live = false; tk = 0; }, { passive: true });

  /* a mouse press (the scroll bar, a link, a drag) hands the page back */
  addEventListener('pointerdown', (e) => { if (dir && e.pointerType === 'mouse') stop(); }, { passive: true });
  /* a new size mid-glide (the browser's zoom): go on from here, to the landing's new place (at rest, steps.ts keeps the place) */
  let w = innerWidth;
  addEventListener('resize', () => { if (innerWidth === w) return; w = innerWidth; if (dir) { const k = dir; stop(); requestAnimationFrame(() => requestAnimationFrame(() => go(k))); } }, { passive: true });
}
