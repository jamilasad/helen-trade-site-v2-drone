/*
  Shared stage for the services-to-stations labs (/lab/stations-1, -2, -3, 3a-3d).

  The join: the lab section follows the real services road (Services.astro / svcroad.ts) and overlaps it, the way the
  services road overlaps the journey on the home page (handoff.ts). It is pulled up so that its pinned frame arrives
  WINDOW px before the services frame lets go; for that stretch both frames are pinned and the lab's frame fades in
  on top. The lab's frame opens on a copy of the services road (RoadCopy.astro) that mirrors the services road's live
  camera, strip and truck every frame while the services frame is still on screen, so the only thing that changes
  during the fade is the services card stack dissolving. After that the copy carries on from exactly where the
  services road left it (join.shift, join.cam).

  Scroll: one value p (0..1) over the rest of the pinned stretch, time-smoothed, with a pace limit so each beat is
  seen, and the same wheel brake as the services road (fast wheels and trackpads move the page less while the scene
  lags behind; touch, keys and the scrollbar are left alone). No scroll snapping anywhere, so nothing can hold the page.

  Without html.motion (reduced motion, Save-Data) nothing here runs and each lab section is its plain final layout.
*/
import { stepsOn, JUMP } from '../../../scripts/steps';

export const WINDOW = 200;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (u: number) => { u = clamp(u); return u * u * (3 - 2 * u); };
export const span = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
export { clamp };

export interface Join {
  /** true while the services road is still on screen and being mirrored */
  live: boolean;
  /** the services road camera (screen px of the truck seat, px per road unit) as last seen */
  cam: { x: number; y: number; z: number };
  /** services strip shift (road units) and truck rig offset (road units) as last seen */
  shift: number; rigX: number; rigY: number;
  /** raw transforms, copied verbatim while live */
  camT: string; stripT: string; rigT: string;
  /** whether there is a services road to join at all */
  on: boolean;
}

export interface Frame { p: number; W: number; H: number; phone: boolean; dt: number; wall: number; join: Join; fadeIn: number }

interface Opts {
  /** pinned length in screens (desktop, phone) */
  vh: number; vhPhone?: number;
  /** most of p per second the scene may advance */
  pace?: number;
  apply: (f: Frame) => void;
  measure?: (W: number, H: number) => void;
  /** px over which the frame fades in on top of the services road (default WINDOW); p starts after it */
  fade?: number;
  /** px the frame overlaps the services road in all, given the services road's scroll range (default WINDOW). Longer
      than fade: the scene takes over while the services road still has some way to go (it stays pinned underneath) */
  overlap?: (svcRange: number) => number;
}

const nums = (s: string) => (s.replace(/translate3d|rotate[XYZ3d]*|scale[XYZ3d]*/g, '').match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);

export function initStage(root: HTMLElement, o: Opts) {
  const html = document.documentElement;
  if (!html.classList.contains('motion')) return null;
  root.classList.add('is-pinned');
  const body = root.querySelector<HTMLElement>('[data-st-body]')!;
  const sticky = root.querySelector<HTMLElement>('[data-st-sticky]')!;

  let prev = root.previousElementSibling as HTMLElement | null;
  while (prev && prev.tagName !== 'SECTION') prev = prev.previousElementSibling as HTMLElement | null;
  const svc = prev && prev.id === 'services' ? prev : null;
  const sq = <T extends HTMLElement>(s: string) => svc?.querySelector<T>(s) ?? null;
  const svcSticky = sq('.svr__sticky'), svcCam = sq('[data-svr-road]'), svcStrip = sq('[data-svr-strip]'), svcRig = sq('[data-svr-rig]');

  const join: Join = { live: false, cam: { x: 0, y: 0, z: 1 }, shift: 0, rigX: 0, rigY: 0, camT: '', stripT: '', rigT: '', on: false };
  let W = 0, H = 0, headerPx = 0, range = 1;
  const FADE = o.fade ?? WINDOW;

  const place = () => {
    root.style.marginTop = '';
    join.on = !!(svc && svcSticky && svc.classList.contains('is-road') && getComputedStyle(svcSticky).position === 'sticky');
    root.classList.toggle('is-joined', join.on);
    const phone = innerWidth < 700;
    body.style.setProperty('--st-vh', String(phone ? o.vhPhone ?? o.vh : o.vh));
    if (!join.on) return;
    // pull up: our pinned frame arrives WINDOW px before the services frame lets go
    const sb = svc!.getBoundingClientRect().bottom, ssb = svcSticky!.getBoundingClientRect().bottom;
    const svcBody = sq('.svr__body')!;
    const bodyBottom = svcBody.getBoundingClientRect().bottom;
    const svcRange = Math.max(1, svcBody.offsetHeight - svcSticky!.offsetHeight);
    const lap = o.overlap ? Math.max(FADE, o.overlap(svcRange)) : WINDOW;
    const mt = -(svcSticky!.offsetHeight + lap + (sb - bodyBottom));
    void ssb;
    root.style.marginTop = `${mt.toFixed(1)}px`;
  };
  const measure = () => {
    place();
    const r = sticky.getBoundingClientRect();
    W = r.width; H = r.height;
    const cs = getComputedStyle(html).getPropertyValue('--header-h').trim();
    headerPx = parseFloat(cs) * (cs.endsWith('rem') ? parseFloat(getComputedStyle(html).fontSize) || 16 : 1) || 0;
    range = Math.max(1, body.offsetHeight - sticky.offsetHeight);
    o.measure?.(W, H);
  };

  let target = 0, shown = 0, scrolled = 0, visible = false, last = performance.now(), fadeIn = 1;
  const onScroll = () => {
    scrolled = headerPx - body.getBoundingClientRect().top;
    const lead = join.on ? FADE : 0;
    target = clamp((scrolled - lead) / Math.max(1, range - lead));
    if (join.on) {
      fadeIn = smooth(scrolled / FADE);
      sticky.style.opacity = fadeIn.toFixed(3);
      sticky.style.visibility = scrolled <= 0 ? 'hidden' : '';
    } else { fadeIn = 1; sticky.style.opacity = ''; sticky.style.visibility = ''; }
  };
  addEventListener('scroll', onScroll, { passive: true });
  const ro = new ResizeObserver(() => { measure(); onScroll(); });
  ro.observe(sticky);
  if (svcSticky) ro.observe(svcSticky);

  // mirror the services road while its frame is on screen
  const mirror = () => {
    if (!join.on || !svcSticky || !svcCam || !svcStrip || !svcRig) { join.live = false; return; }
    const b = svcSticky.getBoundingClientRect();
    join.live = b.bottom > headerPx + 2 && b.top < innerHeight;
    if (!join.live) return;
    join.camT = svcCam.style.transform; join.stripT = svcStrip.style.transform; join.rigT = svcRig.style.transform;
    const c = nums(join.camT); if (c.length >= 4) { join.cam.x = c[0]; join.cam.y = c[1]; join.cam.z = c[c.length - 1]; }
    const s = nums(join.stripT); if (s.length) join.shift = -s[0];
    const g = nums(join.rigT); if (g.length >= 2) { join.rigX = g[0]; join.rigY = g[1]; }
  };

  const LAG0 = 0.06, LAG1 = 0.2, PACE = o.pace ?? 0.22;
  const brake = (e: WheelEvent) => {
    if (e.ctrlKey || !e.cancelable || !e.deltaY || stepsOn()) return;   // the page's steps pace it there
    const lag = (target - shown) * Math.sign(e.deltaY);
    if (lag <= LAG0 || target <= 0 || target >= 1) return;
    e.preventDefault();
    const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    scrollBy(0, d * (1 - 0.9 * smooth((lag - LAG0) / (LAG1 - LAG0))));
  };
  const frame = (now: number) => {
    if (!visible) return;
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    let ns = shown + (target - shown) * (1 - Math.exp(-dt / 0.3));
    ns = Math.max(shown - PACE * 1.6 * dt, Math.min(shown + PACE * dt, ns));
    // caught up before the frame lets go at either end
    ns = Math.max(ns, target - 0.9 * Math.max(0, 1 - target));
    ns = Math.min(ns, target + 0.9 * target);
    shown = Math.abs(target - ns) < 0.0004 ? target : ns;
    mirror();
    o.apply({ p: shown, W, H, phone: W < 700, dt, wall: now / 1000, join, fadeIn });
    requestAnimationFrame(frame);
  };
  const vio = new IntersectionObserver((es) => {
    visible = es.some((e) => e.isIntersecting);
    if (visible) { last = performance.now(); requestAnimationFrame(frame); addEventListener('wheel', brake, { passive: false }); }
    else removeEventListener('wheel', brake);
  });
  vio.observe(sticky);

  measure(); onScroll(); shown = target; mirror();
  o.apply({ p: shown, W, H, phone: W < 700, dt: 0, wall: performance.now() / 1000, join, fadeIn });
  // review hook: window.__st(p) jumps straight to p; window.__st() reads it
  (window as unknown as { __st?: (p?: number) => unknown }).__st = (pp?: number) => {
    if (pp === undefined) return { p: shown, target, scrolled, range, join: { ...join } };
    target = shown = clamp(pp);
    o.apply({ p: shown, W, H, phone: W < 700, dt: 0, wall: performance.now() / 1000, join, fadeIn });
    return shown;
  };
  addEventListener(JUMP, () => { onScroll(); shown = target; mirror(); o.apply({ p: shown, W, H, phone: W < 700, dt: 0, wall: performance.now() / 1000, join, fadeIn }); });
  /** the page y at which p is reached (the page's steps, steps.ts) */
  const yAt = (p: number) => {
    const lead = join.on ? FADE : 0;
    return scrollY + body.getBoundingClientRect().top - headerPx + lead + clamp(p) * Math.max(1, range - lead);
  };
  return { remeasure: () => { measure(); onScroll(); }, yAt };
}

/** Load images marked data-src once the section is within two screens. */
export function lazyNear(root: HTMLElement) {
  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    root.querySelectorAll<HTMLImageElement>('img[data-src]').forEach((i) => { i.src = i.dataset.src!; i.removeAttribute('data-src'); });
    root.querySelectorAll<HTMLSourceElement>('source[data-srcset]').forEach((s) => { s.srcset = s.dataset.srcset!; s.removeAttribute('data-srcset'); });
    root.classList.add('is-near');
  }, { rootMargin: '200% 0px' });
  io.observe(root);
}
