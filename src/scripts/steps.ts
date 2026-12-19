/*
  One scroll, one step (PLAN-scroll-steps.md). On the home page the scroll scenes from the partners' yard to the stations
  map rest in stops. Each scene names its own stops (addStops) as page y positions; one wheel or trackpad gesture (its
  momentum included), one swipe or one key press glides the page to the next stop, at a pace set by how far it is, and
  holds it there. A fresh gesture during a glide queues one more stop; one the other way turns the glide back.

  Above the first stop and below the last the page scrolls normally (the hero has its own one-push glide). A gesture
  that began outside (Chrome won't let a scroll's later wheel events be held) carries on natively, and when the page
  comes to rest between two stops it glides on to the next one the way it was going.

  The scenes keep their own scroll mapping and smoothing; under html.steps they switch off their own brakes, holds and
  soft stops (the glide paces them). The side rail (StepRail.astro) jumps straight to a chapter's overview stop behind a
  short fade: the 'helen-jump' event tells each scene to drop its smoothing and draw that frame at once.

  Zooming never scrolls (round 15): a pinch, and any panning while the page is magnified, is left to the browser; a new
  size (the browser's own zoom, the window, a turned phone) puts the page back on the stop it was on, with no glide.

  No flight into a scene that is not there yet (round 16): while the visitor reads, the next scene is asked to load (near.ts
  urge); if a push comes before it is ready, the scene on show keeps moving (hold.ts) and the glide starts the moment it is.

  Off with reduced motion, in lite mode and with ?nosteps.
*/
import { magnified, zooming, zoomWheel } from './zoom';
import { holdOn, holdOff } from './hold';
import { urge } from './near';
/* out: the way out of the scenes, at the top of the plain page after them. One push from the last scene glides there; but
   the page below it is the visitor's own, so a push up from further down is not caught (round 14) */
/* need: what this one stop waits for, where that is less than its whole scene */
export type Stop = { y: number; dur?: number; ch?: string; out?: boolean; need?: () => boolean };
type Found = Stop & { g: string };
/* el: the scene's section; ready: everything it shows is in; stages: what drifts while the page waits on this scene for the
   next one, and glow: the line that lights up meanwhile (hold.ts) */
export type Scene = { el?: Element | null; ready?: () => boolean; stages?: () => HTMLElement[]; glow?: () => HTMLElement | null };

const groups = new Map<string, Scene & { get: () => Stop[] }>();
/** A scene's stops: a function, called whenever they are needed (they move with the layout). */
export const addStops = (id: string, get: () => Stop[], scene: Scene = {}) => {
  groups.set(id, { ...scene, get });
  for (const s of scene.stages?.() ?? []) if (s.parentElement) s.parentElement.style.overflowX = 'clip';   // the drift never widens the page
  invalidate();
};
export const stepsOn = () => document.documentElement.classList.contains('steps');
export const JUMP = 'helen-jump';
/* true while a step's glide is running: the scenes then follow the page exactly, with no easing of their own (the glide
   is already eased, and two scenes each lagging by their own amount drift apart at a hand-over) */
export let stepGliding = (): boolean => false;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const cubic = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);
/* long glides: ease in and out over A of the time each and cruise between, so the middle is no faster than it must be */
const trap = (u: number, A = 0.3) => {
  const up = (v: number) => (v / 2 - (A / (2 * Math.PI)) * Math.sin((Math.PI * v) / A)) / (1 - A);
  if (u < A) return up(u);
  if (u > 1 - A) return 1 - up(1 - u);
  return (A / 2 + (u - A)) / (1 - A);
};

let cache: Found[] | null = null, cacheT = 0;
function invalidate() { cache = null; }
const all = (): Found[] => {
  const now = performance.now();
  if (cache && now - cacheT < 1500) return cache;
  const out: Found[] = [];
  for (const [g, { get }] of groups) {
    try { for (const s of get()) if (Number.isFinite(s.y)) out.push({ ...s, g }); } catch { /* a scene not ready yet */ }
  }
  out.sort((a, b) => a.y - b.y);
  const m: Found[] = [];
  for (const s of out) {
    const p = m[m.length - 1];
    if (p && s.y - p.y < 6) { p.dur = s.dur ?? p.dur; p.ch = p.ch ?? s.ch; p.need = p.need ?? s.need; } else m.push(s);
  }
  cache = m; cacheT = now;
  return m;
};

export interface Chapter { id: string; label: string; el?: string }

export function startSteps(chapters: Chapter[]) {
  const html = document.documentElement;
  const lite = html.classList.contains('lite') || !html.classList.contains('motion');
  if (lite || matchMedia('(prefers-reduced-motion: reduce)').matches || /[?&]nosteps\b/.test(location.search)) return null;
  html.classList.add('steps');
  new ResizeObserver(invalidate).observe(document.body);
  addEventListener('resize', invalidate, { passive: true });

  const vh = () => innerHeight;
  const CATCH = () => 0.9 * vh();                 // how far outside the stops a push still glides onto the nearest end
  // where one step from y goes (null: the page scrolls normally there)
  const stepFrom = (y: number, d: number): Found | null => {
    const ys = all();
    if (!ys.length) return null;
    const first = ys[0].y, last = ys[ys.length - 1].y;
    if (d > 0) {
      if (y >= last - 2 || y < first - CATCH()) return null;
      for (const s of ys) if (s.y > y + 2) return s;
      return null;
    }
    if (y <= first + 2 || y > last + (ys[ys.length - 1].out ? 2 : CATCH())) return null;
    for (let k = ys.length - 1; k >= 0; k--) if (ys[k].y < y - 2) return ys[k];
    return null;
  };
  const inside = (y: number) => { const ys = all(); return ys.length > 0 && y >= ys[0].y - 2 && y <= ys[ys.length - 1].y + 2; };
  const atStop = (y: number) => all().some((s) => Math.abs(s.y - y) <= 3);

  /* ---- the glide ---- */
  let tw: { from: number; to: number; t0: number; dur: number; d: number; back: number; long: boolean; at: number; on: number } | null = null, pace = 16;
  stepGliding = () => !!tw;
  let queued = 0, setY = 0, twEnd = -1e9;
  const put = (y: number) => { setY = y; scrollTo({ top: y, behavior: 'instant' as ScrollBehavior }); };
  const tick = (now: number) => {
    if (!tw) return;
    // something else moved the page (the scrollbar, find in page): let it
    if (Math.abs(scrollY - setY) > 4 && Math.abs(scrollY - setY) < 1e5 && now - tw.t0 > 40) { tw = null; twEnd = now; return; }
    // round 19 (a Redmi Note 13): the glide runs on the pictures the phone really draws. One that comes late (over 50 ms) moves
    // the story on by no more than that, and where they all come late, by 0.6 of the time: a weak phone or a hitch plays the
    // scene slower, and nothing is jumped over
    const dt = Math.max(0, now - tw.at);
    pace += (Math.min(dt, 400) - pace) * 0.12;
    tw.at = now;
    tw.on += Math.min(dt, Math.max(50, 0.6 * pace));
    const u = clamp(tw.on / tw.dur), e = tw.long ? trap(u) : cubic(u);
    put(tw.from + (tw.to - tw.from) * e);
    if (u < 1) { requestAnimationFrame(tick); return; }
    tw = null; twEnd = now;
    rail?.sync();
    if (queued) { const d = queued; queued = 0; step(d); }
  };
  // how long a step takes: the stop's own length if it names one (going down: the stop arrived at; up: the one left),
  // otherwise by distance
  const durFor = (from: number, to: Found, d: number) => {
    const screens = Math.abs(to.y - from) / vh();
    let named = d > 0 ? to.dur : undefined;
    if (d < 0) { const ys = all(); for (const s of ys) if (s.y > to.y + 2) { named = s.dur; break; } }
    const s = named ?? clamp(0.7 + 0.8 * screens, 0.95, 5);
    return 1000 * (d < 0 ? Math.max(0.9, s * 0.85) : s);
  };
  const glide = (to: Found, d: number, back?: number) => {
    const from = scrollY;
    if (Math.abs(to.y - from) < 1) return;
    const dur = durFor(from, to, d);
    tw = { from, to: to.y, t0: performance.now(), dur, d, back: back ?? from, long: dur > 1900, at: performance.now(), on: 0 };
    setY = from;
    note(to.y);
    requestAnimationFrame(tick);
  };
  /* ---- the next scene not in yet: hold on this one, moving, and go the moment it is (or after HOLD ms, as it is) ---- */
  const HOLD = 9000, PRETEND = /[?&]wait\b/.test(location.search) ? 2800 : 0;     // ?wait: show the waiting on a fast line too
  let held: { to: Found; d: number; t0: number; y: number; from: string } | null = null, heldMs = 0;
  const groupAt = (y: number) => { let g = ''; for (const s of all()) if (s.y <= y + 3) g = s.g; return g; };
  const missing = (to: Found) => { const r = to.need ?? groups.get(to.g)?.ready; return !!r && !r(); };
  const waits = (to: Found, from: string, since = 0) => missing(to) || (since < PRETEND && to.g !== from && !to.out);
  const hold = (to: Found, d: number) => {
    const from = groupAt(scrollY), s = groups.get(from);
    held = { to, d, t0: performance.now(), y: scrollY, from };
    urge(groups.get(to.g)?.el);
    holdOn({ stages: s?.stages?.(), glow: s?.glow?.(), next: to.g === from ? undefined : chapters.find((c) => c.id === to.g)?.label });
    setTimeout(look, 40);
  };
  const look = () => {
    if (!held) return;
    const { to, d, t0, from } = held, t = performance.now() - t0;
    if (waits(to, from, t) && t < HOLD) { setTimeout(look, 50); return; }
    heldMs = t; held = null;
    const next = stepFrom(scrollY, d);                                // (the layout may have settled meanwhile)
    holdOff(next ? Math.min(1400, 0.45 * durFor(scrollY, next, d)) : 500);
    if (next) glide(next, d);
  };
  const drop = () => { if (held) { held = null; holdOff(500); } };
  const step = (d: number) => {
    if (tw) { want(d); return; }
    if (held) { if (d === held.d) return; drop(); }
    const to = stepFrom(scrollY, d);
    if (!to) return;
    if (waits(to, groupAt(scrollY))) hold(to, d); else glide(to, d);
  };
  /* ---- the scene after this one starts loading once this one has everything (its heavy work waits for a still page: near.ts calm) ---- */
  const asked = new Set<string>();
  const ahead = setInterval(() => {
    if (document.hidden) return;
    const at = groupAt(scrollY), gs = [...new Set(all().map((s) => s.g))], k = gs.indexOf(at), off = (g: string) => (groups.get(g)?.ready?.() ?? true) === false;
    if (k < 0 || off(at)) return;
    // round 19: the one before it as well, for who jumps down the page (the rail, a link) and walks back up: first the one on
    // the way they are going, then the other
    asked.add(at);
    for (const n of dir < 0 ? [gs[k - 1], gs[k + 1]] : [gs[k + 1], gs[k - 1]]) {
      if (!n) continue;
      if (!asked.has(n)) { asked.add(n); urge(groups.get(n)?.el); return; }
      if (off(n)) return;
    }
    if (gs.every((g) => asked.has(g))) clearInterval(ahead);
  }, 400);
  // a fresh push while gliding: on the same way, one more stop after this one; the other way, back where it came from
  const want = (d: number) => {
    if (!tw) { step(d); return; }
    if (d === tw.d) { queued = d; return; }
    queued = 0;
    const back = all().find((s) => Math.abs(s.y - tw!.back) <= 3) ?? stepFrom(scrollY, d);
    if (back) glide(back, d);
  };

  /* ---- a new size: every scene's length changes, so the same scroll position is another place. The place is kept as a stop
     (or so far between two), outside the scenes as a share of the section at the top of the window ---- */
  let mark: (() => number) | null = null, sized = -1e9, sizes = `${innerWidth}|${devicePixelRatio}`, later: number[] = [];
  const note = (y = scrollY) => {
    const ys = all(), n = ys.length;
    if (n && y >= ys[0].y - 2 && y <= ys[n - 1].y + 2) {
      let k = 0; while (k + 1 < n && ys[k + 1].y <= y + 3) k++;
      const a = ys[k], b = ys[k + 1], f = b && y - a.y > 3 ? (y - a.y) / (b.y - a.y) : 0;
      mark = () => { const zs = all(), p = zs[Math.min(k, zs.length - 1)], r = zs[k + 1]; return p ? p.y + (r ? (r.y - p.y) * f : 0) : scrollY; };
      return;
    }
    if (y < 2) { mark = () => 0; return; }
    for (const el of document.querySelectorAll<HTMLElement>('main > *')) {
      const r = el.getBoundingClientRect(), top = r.top + scrollY;
      if (r.height < 1 || top > y || top + r.height <= y) continue;
      const f = (y - top) / r.height;
      mark = () => { const q = el.getBoundingClientRect(); return q.top + scrollY + q.height * f; };
      return;
    }
    mark = null;
  };
  const place = () => {
    if (!mark) return;
    invalidate();
    const y = mark();
    if (Math.abs(y - scrollY) > 1) put(y);
    lastY = scrollY;
    dispatchEvent(new CustomEvent(JUMP));
    rail?.sync();
  };
  const yours = () => { later.forEach(clearTimeout); later = []; sized = -1e9; };    // the visitor moves on: no more putting back
  addEventListener('resize', () => {
    const now = `${innerWidth}|${devicePixelRatio}`;
    if (now === sizes) return;                                       // a phone's address bar, or a scene asking for a re-measure
    sizes = now; sized = performance.now();
    drop(); tw = null; queued = 0; clearTimeout(restT);              // (a glide under way: note() has where it was going)
    later.forEach(clearTimeout);
    later = [0, 60, 250, 600].map((t) => window.setTimeout(() => requestAnimationFrame(place), t));   // as the scenes re-measure
  }, { passive: true });

  /* ---- what may scroll on its own: a panel under the pointer that can still scroll that way, an open menu ---- */
  const free = (t: EventTarget | null, d: number) => {
    if (getComputedStyle(document.body).overflow === 'hidden' || html.style.overflow === 'hidden') return true;
    for (let el = t instanceof Element ? t : null; el && el !== document.body && el !== html; el = el.parentElement) {
      if (el.closest('[data-steps-free]')) return true;
      if (el.scrollHeight <= el.clientHeight + 1) continue;
      const oy = getComputedStyle(el).overflowY;
      if (oy !== 'auto' && oy !== 'scroll') continue;
      if (d > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true;
    }
    return false;
  };

  /* ---- wheel and trackpad: the first event of a gesture decides; the rest of it (momentum too) is held ----
     A trackpad swipe speeds up while the fingers move, then coasts for a second or two: one gesture. A new one is a pause
     (GAP), a change of direction, or a fresh push while the old one coasts. A mouse wheel's notches keep coming without
     a pause: a notch once the step has played is a new push. */
  const GAP = 220;
  let gLast = 0, gDir = 0, gSum = 0, gOwn = false, gPeak = 0, gLow = 0, gT0 = 0, armed = -1e9;
  addEventListener('wheel', (e) => {
    if (zoomWheel(e)) { gOwn = false; gLast = -1e9; return; }           // a pinch, or looking round a magnified page
    if (!e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    armed = performance.now(); yours();
    if (e.defaultPrevented) return;                                  // the hero's own glide took it
    const now = performance.now(), d = Math.sign(e.deltaY);
    const abs = Math.abs(e.deltaY) * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? vh() : 1);
    const coasting = gLow < gPeak * 0.45;
    let fresh = now - gLast > GAP || d !== gDir || (coasting && now - gT0 > 350 && abs > gLow * 2.5 + 8 && abs > 16);
    if (!fresh && gOwn && !tw && now - twEnd > 150 && abs >= 40 && !coasting) fresh = true;
    gLast = now; gDir = d;
    if (fresh) { gSum = 0; gOwn = false; gPeak = gLow = abs; gT0 = now; }
    else if (abs > gPeak && !coasting) gPeak = gLow = abs;
    else gLow = Math.min(gLow, abs);
    if (!e.cancelable) return;
    if (gOwn) { e.preventDefault(); return; }
    if (!tw && (!stepFrom(scrollY, d) || free(e.target, d))) return;
    e.preventDefault();
    gSum += abs;
    if (gSum < 10) return;                                           // a graze of the trackpad is not a step
    gOwn = true;
    step(d);
  }, { passive: false });

  /* ---- keys: down, page down and space step on; up, page up and shift-space step back ---- */
  addEventListener('keydown', (e) => {
    armed = performance.now();
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || magnified()) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
    const space = e.key === ' ' || e.key === 'Spacebar';
    if (space && t?.closest?.('button, summary, [role="button"], a')) return;
    const d = e.key === 'ArrowDown' || e.key === 'PageDown' || (space && !e.shiftKey) ? 1
      : e.key === 'ArrowUp' || e.key === 'PageUp' || (space && e.shiftKey) ? -1 : 0;
    if (!d || (!tw && !stepFrom(scrollY, d))) return;
    e.preventDefault();
    if (e.repeat && tw) return;                                      // a key held down: one step at a time
    step(d);
  });

  /* ---- touch: one swipe, one step (as soon as the finger has clearly moved; the page holds still under it) ---- */
  let tX = 0, tY = 0, tOn = false, tOwn = false, tAxis = false, touching = false;
  addEventListener('touchstart', (e) => {
    touching = true; armed = performance.now();
    tOn = e.touches.length === 1 && !zooming(); tOwn = false; tAxis = false;
    if (tOn) { tX = e.touches[0].clientX; tY = e.touches[0].clientY; }
  }, { passive: true });
  addEventListener('touchmove', (e) => {
    if (!tOn) return;
    if (e.touches.length !== 1) { tOn = false; return; }
    const dx = tX - e.touches[0].clientX, dy = tY - e.touches[0].clientY, d = Math.sign(dy);
    if (!tAxis) {
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 4) { tOn = false; return; }   // sideways: a carousel's
      if (Math.abs(dy) < 4) return;
      tAxis = true;
      if (!tw && (!stepFrom(scrollY, d) || free(e.target, d))) { tOn = false; return; }   // the page scrolls normally
    }
    if (e.cancelable) e.preventDefault();
    if (!tOwn && Math.abs(dy) > 24) { tOwn = true; step(d); }
  }, { passive: false });
  for (const ev of ['touchend', 'touchcancel'] as const) addEventListener(ev, () => {
    touching = false; tOn = false; armed = performance.now(); clearTimeout(restT); restT = window.setTimeout(rest, 160);
  }, { passive: true });

  /* ---- never left between stops: when the page comes to rest inside after a native scroll (a gesture that began
     outside, the scrollbar, a key the browser handled), it glides on the way it was going ---- */
  let lastY = scrollY, dir = 0, restT = 0, dragging = false;
  addEventListener('pointerdown', (e) => {
    armed = performance.now();
    if (e.clientX >= html.clientWidth) dragging = true;              // the page's scrollbar
  }, { passive: true });
  addEventListener('pointerup', () => { if (dragging) { dragging = false; clearTimeout(restT); restT = window.setTimeout(rest, 160); } }, { passive: true });
  const rest = () => {
    if (!tw && !jumping && performance.now() - sized > 900) note();
    if (tw || held || touching || dragging || jumping || !dir || zooming() || performance.now() - armed > 3000) return;
    const y = scrollY;
    if (!inside(y) || atStop(y)) return;
    const to = stepFrom(y, dir);
    if (to) glide(to, dir);
  };
  addEventListener('scroll', () => {
    const y = scrollY;
    if (held && Math.abs(y - held.y) > 4) drop();                    // the scrollbar, find in page: no waiting any more
    if (performance.now() - sized < 900) { lastY = y; dir = 0; return; }   // the browser keeping its place in the new size, or place()
    if (Math.abs(y - lastY) > 0.5) dir = Math.sign(y - lastY);
    lastY = y;
    rail?.sync();
    clearTimeout(restT);
    if (!tw) restT = window.setTimeout(rest, 160);
  }, { passive: true });

  /* ---- jumps (the rail, and in-page links into the scenes): a short fade over the cut ---- */
  const veil = document.createElement('div');
  veil.className = 'sveil'; veil.setAttribute('aria-hidden', 'true');
  document.body.appendChild(veil);
  let jumping = false;
  const jumpTo = (y: number) => {
    if (jumping) return;
    drop(); tw = null; queued = 0;
    if (Math.abs(scrollY - y) < 2) return;
    jumping = true;
    veil.classList.add('is-on');
    setTimeout(() => {
      put(y);
      dispatchEvent(new CustomEvent(JUMP));
      // into a scene that has not loaded: its name glows on the dark until it has (4 s at most)
      const s = all().find((v) => Math.abs(v.y - scrollY) < 4), t0 = performance.now(), scene = s && groups.get(s.g);
      urge(scene?.el);
      const cold = !!scene?.ready && !scene.ready();
      if (cold) holdOn({ next: chapters.find((c) => c.id === s!.g)?.label });
      const lift = () => {
        if (cold && !scene!.ready!() && performance.now() - t0 < 4000) { setTimeout(lift, 60); return; }
        if (cold) holdOff(500);
        dispatchEvent(new CustomEvent(JUMP));                        // and once more, after the scenes' own scroll handlers
        setTimeout(() => { veil.classList.remove('is-on'); jumping = false; rail?.sync(); }, 140);
      };
      requestAnimationFrame(() => requestAnimationFrame(lift));
    }, 240);
  };

  if (document.readyState === 'complete') note(); else addEventListener('load', () => setTimeout(note, 400), { once: true });

  /* ---- chapters: each scene's stops, the stop it names as its overview (ch), or a plain section ---- */
  const chY = (c: Chapter): number | null => {
    const ys = all(), o = ys.find((s) => s.ch === c.id);
    if (o) return o.y;
    const el = c.el ? document.querySelector<HTMLElement>(c.el) : null;
    if (!el) return null;
    const hd = parseFloat(getComputedStyle(html).scrollPaddingTop) || 0;
    return Math.max(0, el.getBoundingClientRect().top + scrollY - hd);
  };
  const where = () => {
    const ys = all(), y = scrollY;
    // the chapter is the group of the last stop at or above the page (or a plain section above it)
    let at = -1;
    const starts = chapters.map((c) => {
      const own = ys.filter((s) => s.g === c.id);
      return own.length ? own[0].y - 0.5 * vh() : chY(c) ?? Infinity;
    });
    starts.forEach((s, i) => { if (y >= s - 2) at = i; });
    const own = at >= 0 ? ys.filter((s) => s.g === chapters[at].id) : [];
    let k = -1;
    own.forEach((s, i) => { if (y >= s.y - 3) k = i; });
    return { at, own, k };
  };

  let rail: { sync: () => void } | null = null;
  const api = {
    chapters, all, chY, where, jumpTo,
    stopsOf: (id: string) => all().filter((s) => s.g === id),
    bindRail: (r: { sync: () => void }) => { rail = r; r.sync(); },
  };
  // review: window.__steps() lists the stops and where the page is
  (window as unknown as { __steps?: () => object }).__steps = () => ({ y: scrollY, stops: all().map((s) => ({ g: s.g, y: Math.round(s.y), ch: s.ch, dur: s.dur, ready: !missing(s) })), tw, wait: held ? Math.round(performance.now() - held.t0) : 0, held: Math.round(heldMs), where: where() });
  return api;
}
export type Steps = NonNullable<ReturnType<typeof startSteps>>;
