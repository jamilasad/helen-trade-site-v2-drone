/*
  Services road (src/components/Services.astro): our truck drives on along a country road while the five services
  come along the roadside from the right, one at a time, and dock in a stack on the left. Each arrives full size;
  as the next one comes it folds down to its title row and shrinks into the list. The road stops (a dwell curve with
  zero speed) as each one docks.

  Desktop: the hand-off (handoff.ts). The journey's tail has already zoomed onto the truck, so this section starts on
  exactly that frame: it is pulled up so its pinned frame arrives WINDOW px before the journey lets go, fades in over
  the journey's final frame copying its live camera, then carries on from there.
  Phone (and if the journey failed): no overlap; this section's own first phase does what the journey's tail does
  on desktop: from the journey's last frame the drone drops onto the truck, which drives off the factory and east onto
  the country road laid on after the map; the road layer then takes over on an identical frame.

  One scroll value p (0..1). Road units: 10 = 1 m, origin at the truck's container seat. Transform and opacity only.
*/
import { zoomWheel } from './zoom';
import gen from '../data/drone.gen.json';
import { WINDOW, roadFrame, journeyCam, roadIdle, TRUCK_LEN, DOCK_X, LANE_Y, DRIVE, STRIP, STRIP_PHASE } from './handoff';
import { addStops, stepsOn, JUMP } from './steps';
import { onUrge } from './near';

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const smooth = (u: number) => { u = clamp(u); return u * u * (3 - 2 * u); };
const span = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const f2 = (n: number) => n.toFixed(2);
const dwell = (t: number) => { const k = Math.floor(t), u = t - k; return k + u - Math.sin(2 * Math.PI * u) / (2 * Math.PI); };

const END_CAM = { x: DOCK_X + 30, y: 470, v: 860 };          // the journey's final story camera (drone.config TRACKS at t = 160)
const ZMAX_CINEMA = 1.35, ZMAX_PHONE = 1.15;                 // drone.config ZMAX
const TQ0 = -1;                                              // card clock at the start: the truck stands (dwell speed 0)
const PACE = 0.2;                                            // most of p per second (about a second for each service)
// the last card docks at CARDS_END and holds until the stack leaves (STACK_OUT); the tail from 0.92 (the truck pulls away)
// is fixed: the stations scene copies this road at its takeover (lab/stations/road.ts, svcAt)
const CARDS_END = 0.8, STACK_OUT = [0.84, 0.89];
// one gesture, one step: a wheel gesture ends after GAP ms without events; each step plays at least STEP_MIN s
const GAP = 220, STEP_MIN = 0.9, STEP_MAX = 1.6;
// the fastest the cards may move, in p a second, whatever the scroll does: Chrome only lets the brake hold the first
// wheel event of a gesture, so a trackpad fling can cross the last card's whole arrival in a frame or two; at this
// speed it still visibly slides in and docks (about a tenth of a second) instead of jumping
const VMAX = 1.4;
/* round 12: the road never stands still: on top of the scroll's distance the truck drives on at IDLE road units a second
   (10 = 1 m: about 55 km/h) from the heading until it pulls away at the end (0.9). Back up into the hand-off, the extra
   distance eases to a whole number of road strips, so the journey's last frame still matches exactly. */
const IDLE = 150;

export function initServiceRoad() {
  const root = document.getElementById('services');
  const html = document.documentElement;
  if (!root || !html.classList.contains('motion')) return;
  // fetch the road picture two screens ahead of the section (the journey's hand-off has it cached by then anyway)
  const near = new IntersectionObserver((es) => {
    if (es.some((e) => e.isIntersecting)) begin();
  }, { rootMargin: '200% 0px' });
  let roadIn = false;                                                    // the road picture is in (round 16: the steps wait for it)
  const begin = () => {
    if (root.classList.contains('is-near')) return;
    root.classList.add('is-near'); near.disconnect();
    const im = new Image(), done = () => { roadIn = true; };
    im.onload = () => void im.decode().catch(() => {}).then(done);
    im.onerror = () => { if (im.src.endsWith('.avif')) im.src = `${STRIP.base}.webp`; else done(); };
    im.src = `${STRIP.base}.avif`;
  };
  near.observe(root);
  onUrge(root, begin);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.classList.add('is-road');
  const q = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const body = q('.svr__body'), sticky = q('.svr__sticky'), scene = q('.svr__scene');
  const mapLayer = q('.svr__map'), roadLayer = q('.svr__road');
  const mapCam = q('[data-svr-map]'), roadCam = q('[data-svr-road]'), strip = q('[data-svr-strip]'), rig = q('[data-svr-rig]');
  const mapTruck = q('[data-svr-maptruck]');
  const paint = q('[data-svr-paint]'), head = q('[data-svr-head]'), count = q('[data-svr-count]');
  const cards = [...root.querySelectorAll<HTMLElement>('[data-svr-card]')];
  const links = cards.map((c) => c.querySelector<HTMLElement>('a')!);
  const bots = cards.map((c) => c.querySelector<HTMLElement>('.svr__bot')!);
  const N = cards.length;

  const cache = new WeakMap<Element, string>();
  const put = (e: HTMLElement, v: string) => { if (cache.get(e) !== v) { cache.set(e, v); e.style.transform = v; } };
  const op = (e: HTMLElement, v: number) => { const s = v.toFixed(3); if (e.dataset.o !== s) { e.dataset.o = s; e.style.opacity = s; } };

  let W = 0, H = 0, headerPx = 0, range = 1, gutter = 24, sizes: number[][] = [];
  let handoff = false;
  let journey = root.previousElementSibling as HTMLElement | null;
  while (journey && journey.tagName !== 'SECTION') journey = journey.previousElementSibling as HTMLElement | null;

  // Desktop hand-off: pull this section up so its pinned frame starts WINDOW px before the journey's lets go.
  const placeSection = () => {
    root.style.marginTop = '';
    const jb = journey?.querySelector<HTMLElement>('.journey__body'), js = journey?.querySelector<HTMLElement>('.journey__sticky');
    handoff = !!(jb && js && journey!.classList.contains('journey') && !journey!.classList.contains('is-failed') &&
      html.classList.contains('motion') && getComputedStyle(js).position === 'sticky');
    root.classList.toggle('is-handoff', handoff);
    // the map layer (the drive off the factory) is only needed when the journey can't hand over: load it then
    if (!handoff) root.querySelectorAll<HTMLImageElement>('img[data-src]').forEach((i) => { i.src = i.dataset.src!; i.removeAttribute('data-src'); });
    body.style.setProperty('--svr-vh', handoff ? '6' : '7');
    if (!handoff) return;
    const mt = jb!.getBoundingClientRect().bottom - js!.offsetHeight - journey!.getBoundingClientRect().bottom - WINDOW;
    root.style.marginTop = `${Math.min(0, mt).toFixed(1)}px`;
  };
  const measure = () => {
    placeSection();
    const r = scene.getBoundingClientRect();
    W = r.width; H = r.height;
    const cs = getComputedStyle(html).getPropertyValue('--header-h').trim();
    headerPx = parseFloat(cs) * (cs.endsWith('rem') ? parseFloat(getComputedStyle(html).fontSize) || 16 : 1) || 0;
    range = Math.max(1, body.offsetHeight - sticky.offsetHeight);
    gutter = parseFloat(getComputedStyle(head).paddingLeft) || 24;
    // [width, full height, folded height (to the bottom of the title row)], all unscaled
    sizes = cards.map((c, i) => {
      const top = c.querySelector<HTMLElement>('.svr__top')!;
      return [c.offsetWidth, c.offsetHeight, top.offsetTop + top.offsetHeight + (parseFloat(getComputedStyle(links[i]).paddingBottom) || 16)];
    });
  };

  // scroll: px into the pinned stretch; on desktop the first WINDOW px are the hand-off (p stays 0)
  let target = 0, shown = 0, scrolled = 0, visible = false, last = performance.now();
  const onScroll = () => {
    scrolled = headerPx - body.getBoundingClientRect().top;
    const lead = handoff ? WINDOW : 0;
    target = clamp((scrolled - lead) / Math.max(1, range - lead));
    if (handoff) {
      op(sticky, smooth(scrolled / WINDOW));
      sticky.style.visibility = scrolled <= 0 ? 'hidden' : '';
    } else if (sticky.dataset.o) { sticky.style.opacity = ''; sticky.style.visibility = ''; delete sticky.dataset.o; }
  };
  addEventListener('scroll', onScroll, { passive: true });
  const ro = new ResizeObserver(() => { measure(); onScroll(); });
  ro.observe(scene); cards.forEach((c) => ro.observe(c));

  // while the road fades in it copies the journey's live camera; afterwards that offset ("carry") eases away
  const carry = { dz: 0, dx: 0, dy: 0 };
  const follow = (dt: number) => {
    const rf = roadFrame(W, H);
    const live = handoff && scrolled < WINDOW && performance.now() - journeyCam.at < 250;
    if (live) {
      carry.dz = Math.log(journeyCam.z / rf.z); carry.dx = journeyCam.sx - rf.sx; carry.dy = journeyCam.sy - rf.sy;
    } else {
      const k = Math.exp(-dt / 0.3);
      carry.dz *= k; carry.dx *= k; carry.dy *= k;
    }
  };

  // phases (fractions of p): the drive off the factory only exists without the hand-off
  // (the cards start just after the heading is in, so the heading is a resting state of its own: S0)
  const phases = () => handoff
    ? { headIn: [0, 0.05], headOut: [0.1, 0.15], cards: [0.08, CARDS_END], s0: 0.06 }
    : { headIn: [0.22, 0.28], headOut: [0.33, 0.38], cards: [0.3, CARDS_END], s0: 0.3 };
  // the card clock: card i comes in over tq i - 0.8 .. i and is docked at tq = i
  const tqAt = (p: number) => { const c = phases().cards; return lerp(TQ0, N - 1, span(p, c[0], c[1])) + span(p, 0.92, 1) * 0.9; };
  const pAt = (tq: number) => { const c = phases().cards; return lerp(c[0], c[1], (tq - TQ0) / (N - 1 - TQ0)); };

  let lastIdx = -1, ended = false;
  const apply = (p: number, wall: number) => {
    const phone = W < 700;
    const rf = roadFrame(W, H);
    const ph = phases();

    // 1. (phone) from the journey's last frame (its camera, clamped to the world as drone.ts does) the drone drops onto
    //    the truck, which pulls away and drives east onto the country road; the camera ends on the road frame
    if (!handoff) {
      const z0 = Math.min(Math.max(H / END_CAM.v, H / gen.world.h, W / gen.world.w), phone ? ZMAX_PHONE : ZMAX_CINEMA);
      const tx0 = Math.min(0, Math.max(W - gen.world.w * z0, W / 2 - END_CAM.x * z0));
      const ty0 = Math.min(0, Math.max(H - gen.world.h * z0, H / 2 - END_CAM.y * z0));
      const hu = smooth(span(p, 0, 0.1));
      const truckX = DOCK_X + DRIVE * smooth(span(p, 0.025, 0.24));
      const zm = Math.exp(lerp(Math.log(z0), Math.log(rf.z), hu));
      const sx = lerp(tx0 + truckX * z0, rf.sx, hu), sy = lerp(ty0 + LANE_Y * z0, rf.sy, hu);
      const mtx = sx - truckX * zm, mty = sy - LANE_Y * zm;
      const swap = smooth(span(p, 0.24, 0.26));                    // identical frames: the road layer takes over
      if (swap < 1) {
        put(mapCam, `translate3d(${f2(mtx)}px,${f2(mty)}px,0) scale(${zm.toFixed(4)})`);
        put(mapTruck, `translate3d(${f2(truckX)}px,${LANE_Y}px,0)`);
      }
      op(mapLayer, 1 - swap); op(roadLayer, swap);
    } else { op(mapLayer, 0); op(roadLayer, 1); }

    // 2. the road camera: the road frame (desktop: plus the carried offset from the journey's live camera)
    const z = rf.z * Math.exp(carry.dz), seatX = rf.sx + carry.dx, seatY = rf.sy + carry.dy;
    const out = smooth(span(p, 0.92, 1)) * (W * 0.75 + TRUCK_LEN * z);       // the truck leaves at the end
    put(roadCam, `translate3d(${f2(seatX)}px,${f2(seatY)}px,0) scale(${z.toFixed(4)})`);

    // 3. distance driven: the road stops as each card docks
    const S = (W * (phone ? 1.05 : 0.62)) / rf.z;
    const tq = tqAt(p);
    const D = S * dwell(tq) + roadIdle.d, D0 = S * dwell(TQ0);
    // the strip repeats every STRIP.w; at the start its pattern continues the copies laid on after the map exactly
    const shift = ((((D - D0 + STRIP_PHASE) % STRIP.w) + STRIP.w) % STRIP.w);
    put(strip, `translate3d(${f2(-shift)}px,0,0)`);
    put(rig, `translate3d(${f2(out / z)}px,${f2(Math.sin(wall * 9) * 0.25)}px,0)`);
    put(paint, `translate3d(${f2(260 - (D - D0))}px,0,0)`);         // painted ahead, out of frame at the start; moves with the road

    // 4. heading and counter
    op(head, smooth(span(p, ph.headIn[0], ph.headIn[1])) * (1 - smooth(span(p, ph.headOut[0], ph.headOut[1]))));
    put(head, `translate3d(0,${f2(-smooth(span(p, ph.headOut[0], ph.headOut[1])) * 30)}px,0)`);
    const exit = smooth(span(p, STACK_OUT[0], STACK_OUT[1]));          // the stack leaves before the stations scene comes
    op(count, smooth(span(p, ph.headOut[0], ph.headOut[1] + 0.02)) * (1 - exit));

    // 5. the stack: top left, growing down. A card comes along the roadside from the right edge at full size, lifts
    //    into its slot, and folds to its title row (and shrinks) while the next one comes.
    const roadTop = seatY - 42 * z;                                  // outer edge of the near footpath on screen
    const intro = handoff ? 1 : smooth(span(p, 0.24, 0.3));
    const foldScale = phone ? 0.86 : 0.74;
    const top0 = phone ? 14 : 22, gapY = phone ? 8 : 10;
    let y = top0, idx = 0;
    cards.forEach((c, i) => {
      const [, full, fold] = sizes[i] ?? [0, 0, 0];
      const ux = smooth(span(tq, i - 0.8, i - 0.12)), uy = smooth(span(tq, i - 0.42, i));
      const f = i < N - 1 ? smooth(span(tq, i + 0.3, i + 0.8)) : 0;
      const sc = lerp(1, foldScale, f);
      const hClip = lerp(full, fold, f);
      const x = lerp(W + 30, gutter, ux) - exit * (gutter + (sizes[i]?.[0] ?? W) + 40);
      const yy = lerp(roadTop - (phone ? 16 : 26) - full, y, uy);
      put(c, `translate3d(${f2(x)}px,${f2(yy)}px,0) scale(${sc.toFixed(4)})`);
      const cp = `inset(0 0 ${Math.max(0, full - hClip).toFixed(1)}px 0 round 16px)`;
      if (links[i].dataset.cp !== cp) { links[i].dataset.cp = cp; links[i].style.clipPath = cp; }
      op(bots[i], 1 - smooth(span(f, 0, 0.6)));
      const o = smooth(span(tq, i - 0.8, i - 0.6)) * intro * (1 - exit);
      op(c, o);
      c.toggleAttribute('inert', o < 0.5);
      if (ux > 0.5) idx = i;
      y += lerp(0, hClip * sc + gapY, uy);
    });
    if (idx !== lastIdx) { lastIdx = idx; const b = count.querySelector('b'); if (b) b.textContent = String(idx + 1).padStart(2, '0'); }
    const end = p > 0.9;
    if (end !== ended) { ended = end; root.classList.toggle('is-end', end); }
  };

  const vio = new IntersectionObserver((es) => {
    visible = es.some((e) => e.isIntersecting);
    if (visible) { last = performance.now(); requestAnimationFrame(frame); }
  });
  vio.observe(sticky);
  const frame = (now: number) => {
    if (!visible) return;
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    // pacing for fast scrollers: never faster than PACE of the road a second, so each service is seen as it docks;
    // caught up with the scroll before the frame lets go (and back at the start, for the hand-off)
    let ns = shown + (target - shown) * (1 - Math.exp(-dt / 0.35));
    ns = Math.max(shown - PACE * 1.5 * dt, Math.min(shown + PACE * dt, ns));
    ns = Math.max(ns, target - 0.9 * Math.max(0, 1 - target));
    ns = Math.min(ns, target + 0.9 * target);
    ns = clamp(ns, shown - VMAX * dt, shown + VMAX * dt);
    shown = Math.abs(target - ns) < 0.0005 ? target : ns;
    const lo = handoff ? 0.02 : 0.27;
    if (shown >= lo && shown < 0.9) roadIdle.d += IDLE * dt;
    else if (shown < lo) {
      // whole strips look the same, so once there the count resets: the road paint is back ahead for the next visit
      const k = Math.round(roadIdle.d / STRIP.w) * STRIP.w;
      roadIdle.d = k + (roadIdle.d - k) * Math.exp(-dt / 0.25);
      if (Math.abs(roadIdle.d - k) < 0.5) roadIdle.d = 0;
    }
    follow(dt);
    apply(shown, now / 1000);
    requestAnimationFrame(frame);
  };

  /* ---------------------------------------------------------------- one gesture, one step
     The road rests in states: the heading (S0), then each service docked in turn, then the hand-over to the stations
     scene. One wheel or trackpad gesture (its momentum included), one swipe or one key press moves one state, played at
     the road's own pace and then held, so nothing is ever left half-arrived. Above the heading (the journey) and once the
     stations scene has taken over, the page scrolls normally. A gesture that began outside (Chrome won't let its later
     wheel events be held) carries on natively, and when the page comes to rest it glides on to the next state the way
     it was going. */
  const yAt = (p: number) => {
    const lead = handoff ? WINDOW : 0;
    return scrollY + body.getBoundingClientRect().top - headerPx + lead + p * Math.max(1, range - lead);
  };
  let next = root.nextElementSibling as HTMLElement | null;
  while (next && next.tagName !== 'SECTION') next = next.nextElementSibling as HTMLElement | null;
  const entryY = () => yAt(0) - (handoff ? WINDOW : 0);         // this frame starts fading in over the journey
  // the stations scene has fully faded in over this road (its frame pins WINDOW px into its overlap), or the road ends
  const exitY = () => Math.min(yAt(1), next ? scrollY + next.getBoundingClientRect().top - headerPx + WINDOW : Infinity);
  const states = () => [phases().s0, ...cards.map((_, k) => pAt(k))].map(yAt);
  // where one step from y goes (null: the page scrolls normally there)
  const stepFrom = (y: number, d: number): number | null => {
    const ys = states(), e0 = entryY(), ex = exitY();
    if (d > 0) {
      if (y < e0 - 2 || y >= ex - 2) return null;
      for (const s of ys) if (s > y + 2) return s;
      return ex;
    }
    if (y <= e0 + 2 || y > ex + 2) return null;
    for (let k = ys.length - 1; k >= 0; k--) if (ys[k] < y - 2) return ys[k];
    return e0 - 1;                                                   // back over the journey's last frame
  };
  let tween: { from: number; to: number; t0: number; dur: number } | null = null, queued = 0;
  const jump = (y: number) => scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
  const tick = (now: number) => {
    if (!tween) return;
    const u = clamp((now - tween.t0) / tween.dur), e = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
    jump(tween.from + (tween.to - tween.from) * e);
    if (u < 1) { requestAnimationFrame(tick); return; }
    tween = null;
    if (queued) { const d = queued; queued = 0; step(d); }
  };
  const glideTo = (to: number) => {
    const from = scrollY;
    if (Math.abs(to - from) < 1) return;
    const dp = Math.abs(to - from) / Math.max(1, range);
    tween = { from, to, t0: performance.now(), dur: 1000 * clamp(dp / PACE, STEP_MIN, STEP_MAX) };
    requestAnimationFrame(tick);
  };
  const step = (d: number) => {
    if (tween) { queued = d; return; }
    const to = stepFrom(scrollY, d);
    if (to !== null) glideTo(to);
  };

  // wheel and trackpad: the first event of a gesture decides; the rest of it (momentum too) is held, so it is one step
  // A trackpad swipe speeds up while the fingers move (deltas rising), then coasts (momentum, deltas falling) for a second
  // or two. All of that is one gesture. A new one is: a pause (GAP), a change of direction, or a fresh push while the old
  // one coasts, i.e. the deltas had fallen below half their peak and then jump back up well clear of that low.
  let gLast = 0, gDir = 0, gSum = 0, gOwn = false, gPeak = 0, gLow = 0, gT0 = 0;
  addEventListener('wheel', (e) => {
    if (stepsOn() || zoomWheel(e) || !e.deltaY) return;                // the page's own steps (steps.ts) run the road there
    const now = performance.now(), d = Math.sign(e.deltaY);
    const abs = Math.abs(e.deltaY) * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    // a new gesture: a pause, a change of direction, or a fresh push while the last one's momentum dies away
    const coasting = gLow < gPeak * 0.45;
    const fresh = now - gLast > GAP || d !== gDir || (coasting && now - gT0 > 350 && abs > gLow * 2.5 + 8 && abs > 16);
    gLast = now; gDir = d;
    if (fresh) { gSum = 0; gOwn = false; gPeak = gLow = abs; gT0 = now; }
    else if (abs > gPeak && !coasting) gPeak = gLow = abs;           // still speeding up
    else gLow = Math.min(gLow, abs);
    if (!e.cancelable || (!visible && !tween && !gOwn)) return;
    if (gOwn) {                                                     // this gesture already made its step
      e.preventDefault();
      if (fresh && tween) queued = d;
      return;
    }
    if (stepFrom(scrollY, d) === null && !tween) return;
    e.preventDefault();
    gSum += abs;
    if (gSum < 10) return;                                          // a graze of the trackpad is not a step
    gOwn = true;
    step(d);
  }, { passive: false });

  // keys: down, page down and space step on; up, page up and shift-space step back
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || stepsOn()) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest?.('input, textarea, select, [contenteditable], button, summary')) return;
    const d = e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey) ? 1
      : e.key === 'ArrowUp' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey) ? -1 : 0;
    if (!d || (!visible && !tween) || (stepFrom(scrollY, d) === null && !tween)) return;
    e.preventDefault();
    step(d);
  });

  // touch: one swipe, one step (it steps as soon as the finger has clearly moved, and the page holds still under it)
  let tY = 0, tOn = false, tOwn = false, touching = false;
  addEventListener('touchstart', (e) => {
    touching = true; armed = performance.now();
    tOn = e.touches.length === 1 && (visible || !!tween) && !stepsOn(); tOwn = false;
    if (tOn) tY = e.touches[0].clientY;
  }, { passive: true });
  addEventListener('touchmove', (e) => {
    if (!tOn) return;
    if (e.touches.length !== 1) { tOn = false; return; }
    const dy = tY - e.touches[0].clientY, d = Math.sign(dy);
    if (!d) return;
    if (!tOwn && stepFrom(scrollY, d) === null && !tween) { tOn = false; return; }   // the page scrolls normally
    if (e.cancelable) e.preventDefault();
    if (!tOwn && Math.abs(dy) > 24) { tOwn = true; step(d); }
  }, { passive: false });
  for (const ev of ['touchend', 'touchcancel'] as const) addEventListener(ev, () => {
    touching = false; tOn = false; armed = performance.now(); clearTimeout(restT); restT = window.setTimeout(rest, 160);
  }, { passive: true });

  /* never left between states: when the page comes to rest inside the road after a native scroll (a gesture that began
     outside, the scrollbar, a key the browser handled), it glides on the way it was going to the next state */
  let lastY = scrollY, dir = 0, restT = 0, armed = -1e9;
  const rest = () => {
    if (tween || touching || !dir || performance.now() - armed > 3000 || stepsOn()) return;
    const y = scrollY, ys = states();
    if (y <= entryY() + 2 || y >= exitY() - 2 || ys.some((s) => Math.abs(s - y) <= 3)) return;
    const to = stepFrom(y, dir);
    if (to !== null) glideTo(to);
  };
  addEventListener('scroll', () => {
    const y = scrollY;
    if (Math.abs(y - lastY) > 0.5) dir = Math.sign(y - lastY);
    lastY = y;
    clearTimeout(restT);
    if (!tween) restT = window.setTimeout(rest, 160);
  }, { passive: true });
  const yours = () => { armed = performance.now(); };
  for (const ev of ['wheel', 'keydown', 'pointerdown'] as const) addEventListener(ev, yours, { passive: true });

  // the page's steps: the heading, then each service docked (the last, all five in the stack, is the chapter's overview)
  addStops('services', () => states().map((y, k, a) => (k === a.length - 1 ? { y, ch: 'services' } : { y })), {
    el: root, ready: () => roadIn, stages: () => [mapLayer, roadLayer],
  });
  addEventListener(JUMP, () => { onScroll(); shown = target; apply(shown, performance.now() / 1000); });

  measure(); onScroll(); shown = target;
  apply(shown, performance.now() / 1000);
  // review: window.__svr(p) jumps straight to p
  (window as unknown as { __svrSteps?: () => object }).__svrSteps = () => ({ e0: entryY(), ex: exitY(), ys: states(), y: scrollY, p: target });
  (window as unknown as { __svr?: (p: number) => void }).__svr = (pp: number) => {
    target = shown = clamp(pp); carry.dz = carry.dx = carry.dy = 0; apply(shown, performance.now() / 1000);
  };
}
