/*
  Hero lab: shared scroll scrubbing for the pinned hero variants.
  - progress(): how far the page has scrolled through a pinned section, 0 at its top, 1 when its sticky stage is about
    to scroll away (section height minus one screen).
  - run(): one requestAnimationFrame loop per hero that only ticks while the hero is on screen and the tab is visible.
    The scroll value glides toward the real scroll (time constant tau), like the journey's SMOOTH_TAU, so wheel
    notches read as a camera move rather than a jump.
  Motion is decided by the site's mode classes (Base.astro): html.motion (any motion), html.cinema (desktop motion).
*/

export const motion = () => document.documentElement.classList.contains('motion');
export const cinema = () => document.documentElement.classList.contains('cinema');

export function progress(section: HTMLElement): number {
  const r = section.getBoundingClientRect();
  const span = section.offsetHeight - innerHeight;
  if (span <= 0) return 0;
  return Math.min(1, Math.max(0, -r.top / span));
}

export type Frame = { p: number; raw: number; dt: number; t: number };

/**
 * Calls draw(frame) every animation frame while `section` is on screen.
 * `idle` = true keeps ticking when the scroll is at rest (for ambient life); false ticks only until the glide settles.
 */
export function run(section: HTMLElement, draw: (f: Frame) => void, opts: { tau?: number; idle?: boolean } = {}) {
  const tau = opts.tau ?? 0.35;
  const idle = opts.idle ?? true;
  let p = progress(section);
  let visible = true;
  let raf = 0;
  let last = performance.now();
  const t0 = last;

  const tick = (now: number) => {
    raf = 0;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const raw = progress(section);
    const k = 1 - Math.exp(-dt / tau);
    p += (raw - p) * k;
    if (Math.abs(raw - p) < 0.0015) p = raw;
    draw({ p, raw, dt, t: (now - t0) / 1000 });
    if (visible && !document.hidden && (idle || p !== raw)) raf = requestAnimationFrame(tick);
  };
  const wake = () => {
    if (!raf && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); }
  };

  new IntersectionObserver((es) => {
    visible = es[0].isIntersecting;
    section.classList.toggle('is-off', !visible);
    if (visible) wake();
  }).observe(section);
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', wake);
  document.addEventListener('visibilitychange', wake);
  wake();
  return { wake, jump: () => { p = progress(section); wake(); } };
}

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (a: number, b: number, v: number) => { const x = clamp((v - a) / (b - a)); return x * x * (3 - 2 * x); };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
