import { calm } from '../../../scripts/near';
/* what the two yards (stills.ts, the photographs; visit.ts, the 3D one) share of the climb to the view from the air */
/* monotone cubic through points (Fritsch-Carlson): smooth, never overshoots. end: the slope at either end */
export const mono = (q: number, xs: number[], ys: number[], end = 0) => {
  const n = xs.length;
  if (q <= xs[0]) return ys[0];
  if (q >= xs[n - 1]) return ys[n - 1];
  const d = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / (x - xs[i]));
  const m = ys.map((_, i) => (i === 0 || i === n - 1 ? end : d[i - 1] * d[i] <= 0 ? 0 : (3 * (xs[i + 1] - xs[i - 1])) / ((2 * xs[i + 1] - xs[i] - xs[i - 1]) / d[i - 1] + (xs[i + 1] + xs[i] - 2 * xs[i - 1]) / d[i])));
  let i = 0; while (q > xs[i + 1]) i++;
  const h = xs[i + 1] - xs[i], t = (q - xs[i]) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
};
/* round 20: the yard's climb, from the last stop in the aisle (0.39 of the flight) to the one in the air (0.585), both yards. Its swing,
   rise and zoom are each eased, and together they squeezed nearly all the movement into the middle half of the step (from 120 to 2,000 px
   a second within a third of one), the last second almost still. These places on the page's way through it spread the movement: the
   picture's own speed rises, holds and falls once (worked out from the cameras) */
const PAGE = [0.39, 0.4095, 0.429, 0.4485, 0.468, 0.4875, 0.507, 0.5265, 0.546, 0.5655, 0.585], FLY = [0.39, 0.4062, 0.4233, 0.4382, 0.4518, 0.4656, 0.4818, 0.5038, 0.5267, 0.5482, 0.585];
export const paced = (v: number) => (v <= PAGE[0] || v >= PAGE[10] ? v : mono(v, PAGE, FLY, 1));
export const CLIMB = 3.4;                                              // seconds for that step (2.8 before)

/* the pins and the glowing line came up all at once as the climb ended, and their first painting stopped a weak phone for most of a
   second. Each is painted beforehand, one at a time while nothing moves, and then left too faint to see (at nothing at all the browser
   puts off painting it) */
export const ahead = () => {
  const FAINT = '0.002', faint = new Set<HTMLElement>();
  return {
    gone: (el: HTMLElement) => { const v = faint.has(el) ? FAINT : '0'; if (el.style.opacity !== v) el.style.opacity = v; if (el.dataset.faint !== v) { el.dataset.faint = v; el.style.visibility = v === '0' ? 'hidden' : 'visible'; } },
    paint: async (els: HTMLElement[], stop: () => boolean = () => false) => {
      for (const el of els) {
        const im = el.querySelector('img');
        if (im) { im.loading = 'eager'; await im.decode().catch(() => {}); }
        await calm();
        if (stop()) return false;
        faint.add(el);
        if (!(+el.style.opacity > 0)) { el.dataset.faint = el.style.opacity = FAINT; el.style.visibility = 'visible'; }
      }
      return true;
    },
  };
};
