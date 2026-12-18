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
import gen from '../data/drone.gen.json';
import { WINDOW, roadFrame, journeyCam, TRUCK_LEN, DOCK_X, LANE_Y, DRIVE, STRIP, STRIP_PHASE } from './handoff';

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
// a brake for very fast wheels and trackpads: once the road lags LAG0 of p behind the scroll, the wheel moves the page
// less (down to a tenth at LAG1) until it catches up. Touch, keys and the scrollbar are left alone.
const LAG0 = 0.06, LAG1 = 0.2;
// the fastest the cards may move, in p a second, whatever the scroll does: Chrome only lets the brake hold the first
// wheel event of a gesture, so a trackpad fling can cross the last card's whole arrival in a frame or two; at this
// speed it still visibly slides in and docks (about a tenth of a second) instead of jumping
const VMAX = 1.4;

export function initServiceRoad() {
  const root = document.getElementById('services');
  const html = document.documentElement;
  if (!root || !html.classList.contains('motion')) return;
  // fetch the road picture two screens ahead of the section (the journey's hand-off has it cached by then anyway)
  const near = new IntersectionObserver((es) => {
    if (es.some((e) => e.isIntersecting)) { root.classList.add('is-near'); near.disconnect(); }
  }, { rootMargin: '200% 0px' });
  near.observe(root);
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
  const phases = () => handoff
    ? { headIn: [0, 0.05], headOut: [0.1, 0.15], cards: [0, 0.92] }
    : { headIn: [0.22, 0.28], headOut: [0.33, 0.38], cards: [0.26, 0.92] };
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
    const D = S * dwell(tq), D0 = S * dwell(TQ0);
    // the strip repeats every STRIP.w; at the start its pattern continues the copies laid on after the map exactly
    const shift = ((((D - D0 + STRIP_PHASE) % STRIP.w) + STRIP.w) % STRIP.w);
    put(strip, `translate3d(${f2(-shift)}px,0,0)`);
    put(rig, `translate3d(${f2(out / z)}px,${f2(Math.sin(wall * 9) * 0.25)}px,0)`);
    put(paint, `translate3d(${f2(260 - (D - D0))}px,0,0)`);         // painted ahead, out of frame at the start; moves with the road

    // 4. heading and counter
    op(head, smooth(span(p, ph.headIn[0], ph.headIn[1])) * (1 - smooth(span(p, ph.headOut[0], ph.headOut[1]))));
    put(head, `translate3d(0,${f2(-smooth(span(p, ph.headOut[0], ph.headOut[1])) * 30)}px,0)`);
    op(count, smooth(span(p, ph.headOut[0], ph.headOut[1] + 0.02)) * (1 - smooth(span(p, 0.95, 1))));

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
      const x = lerp(W + 30, gutter, ux);
      const yy = lerp(roadTop - (phone ? 16 : 26) - full, y, uy);
      put(c, `translate3d(${f2(x)}px,${f2(yy)}px,0) scale(${sc.toFixed(4)})`);
      const cp = `inset(0 0 ${Math.max(0, full - hClip).toFixed(1)}px 0 round 16px)`;
      if (links[i].dataset.cp !== cp) { links[i].dataset.cp = cp; links[i].style.clipPath = cp; }
      op(bots[i], 1 - smooth(span(f, 0, 0.6)));
      const o = smooth(span(tq, i - 0.8, i - 0.6)) * intro;
      op(c, o);
      c.toggleAttribute('inert', o < 0.5);
      if (ux > 0.5) idx = i;
      y += lerp(0, hClip * sc + gapY, uy);
    });
    if (idx !== lastIdx) { lastIdx = idx; const b = count.querySelector('b'); if (b) b.textContent = String(idx + 1).padStart(2, '0'); }
    const end = p > 0.9;
    if (end !== ended) { ended = end; root.classList.toggle('is-end', end); }
  };

  const brake = (e: WheelEvent) => {
    if (e.ctrlKey || !e.cancelable || !e.deltaY) return;
    const lag = (target - shown) * Math.sign(e.deltaY);
    if (lag <= LAG0 || target <= 0 || target >= 1) return;
    e.preventDefault();
    const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    scrollBy(0, d * (1 - 0.9 * smooth((lag - LAG0) / (LAG1 - LAG0))));
  };
  const vio = new IntersectionObserver((es) => {
    visible = es.some((e) => e.isIntersecting);
    if (visible) { last = performance.now(); requestAnimationFrame(frame); addEventListener('wheel', brake, { passive: false }); }
    else removeEventListener('wheel', brake);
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
    follow(dt);
    apply(shown, now / 1000);
    requestAnimationFrame(frame);
  };
  /* never left half-arrived: when the page comes to rest (after a scroll of yours) with a card part way along the
     roadside, it glides on in the direction you were going, onto that card's dock (or back to before it came), as
     the journey's stops do. Never against your scroll, never while the page moves or under a finger. */
  let lastY = scrollY, dir = 0, restT = 0, gliding = false, touching = false, armed = -1e9;
  const yAt = (p: number) => {
    const lead = handoff ? WINDOW : 0;
    return scrollY + body.getBoundingClientRect().top - headerPx + lead + p * Math.max(1, range - lead);
  };
  const rest = () => {
    if (!dir || touching || !visible || performance.now() - armed > 3000 || target <= 0 || target >= 1) return;
    const tq = tqAt(target);
    for (let k = 0; k < N; k++) {
      if (tq <= k - 0.8 + 0.01 || tq >= k - 0.005) continue;           // card k is on its way in
      const to = dir > 0 ? pAt(k) : pAt(k - 0.8) - 0.002;
      gliding = true;
      scrollTo({ top: yAt(to), behavior: 'smooth' });
      return;
    }
  };
  addEventListener('scroll', () => {
    const y = scrollY;
    if (Math.abs(y - lastY) > 0.5) dir = Math.sign(y - lastY);
    lastY = y;
    clearTimeout(restT);
    if (gliding) { restT = window.setTimeout(() => { gliding = false; }, 160); return; }
    restT = window.setTimeout(rest, 160);
  }, { passive: true });
  const yours = () => { gliding = false; armed = performance.now(); };
  for (const ev of ['wheel', 'keydown', 'pointerdown'] as const) addEventListener(ev, yours, { passive: true });
  addEventListener('touchstart', () => { yours(); touching = true; }, { passive: true });
  for (const ev of ['touchend', 'touchcancel'] as const) addEventListener(ev, () => { touching = false; armed = performance.now(); clearTimeout(restT); restT = window.setTimeout(rest, 160); }, { passive: true });

  measure(); onScroll(); shown = target;
  apply(shown, performance.now() / 1000);
  // review: window.__svr(p) jumps straight to p
  (window as unknown as { __svr?: (p: number) => void }).__svr = (pp: number) => {
    target = shown = clamp(pp); carry.dz = carry.dx = carry.dy = 0; apply(shown, performance.now() / 1000);
  };
}
