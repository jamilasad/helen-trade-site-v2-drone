/*
  stations-1, "Four stops" (FourStops.astro). One scroll value p:
    0.00-0.03  the services road's last frame, held (mirrored live while the services frame fades out under it)
    0.03-0.20  the drone goes after the truck: the road speeds up and streaks
    stop i     whip in (from the right, blurred, decelerating), push in with the location super, whip out to the left
    0.76-0.93  the last photograph closes into the bottom band; the other three whip back into their bands; the
               heading, the rows and the caveat come in
  Transform, opacity and clip-path only.
*/
import { initStage, lazyNear, smooth, span, lerp, type Frame } from './engine';
import { roadCopy, baseState } from './road';

const IW = 1280, IH = 853;
const CHASE = [0.03, 0.17] as const, DMAX = 2600;   // road units the drone covers while it speeds up
const T0 = 0.14, STEP = 0.155, WH = 0.06;            // stop i whips in at T0 + i * STEP over WH, and out at the next one
const FIN = 0.76;
const easeOut = (u: number) => 1 - (1 - u) ** 3;
const easeIn = (u: number) => u ** 3;

export function initFourStops() {
  const root = document.querySelector<HTMLElement>('.fs');
  if (!root) return;
  lazyNear(root);
  const focus: [number, number][] = JSON.parse(root.dataset.focus || '[]');
  const road = roadCopy(root.querySelector<HTMLElement>('[data-rc]')!);
  const q = <T extends HTMLElement>(s: string) => [...root.querySelectorAll<T>(s)];
  const shots = q('[data-fs-shot]');
  const sharp = shots.map((s) => s.querySelector<HTMLElement>('.fs__img:not(.fs__img--blur)')!);
  const blurs = shots.map((s) => s.querySelector<HTMLElement>('.fs__img--blur')!);
  const supers = q('[data-fs-super]'), rows = q('[data-fs-row]');
  const links = rows.map((r) => r.querySelector<HTMLElement>('.fs__rowlink')!);
  const one = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const grade = one('[data-fs-grade]'), chip = one('[data-fs-chip]'), count = one('[data-fs-count]');
  const head = one('[data-fs-head]'), note = one('[data-fs-note]'), sticky = one('[data-st-sticky]');
  const N = shots.length;

  const cache = new WeakMap<Element, string>();
  const put = (e: HTMLElement, prop: 'transform' | 'clipPath', v: string) => { const k = `${prop}:${v}`; if (cache.get(e) !== k) { cache.set(e, k); e.style[prop] = v; } };
  const op = (e: HTMLElement, v: number) => { const s = v.toFixed(3); if (e.dataset.o !== s) { e.dataset.o = s; e.style.opacity = s; } };
  const f2 = (n: number) => n.toFixed(2);

  let bands: { top: number; h: number }[] = [];
  const measure = () => {
    const st = sticky.getBoundingClientRect();
    bands = rows.map((r) => { const b = r.getBoundingClientRect(); return { top: b.top - st.top, h: b.height }; });
  };

  let lastIdx = -1, ended = false;
  const apply = ({ p, W, H, join, phone }: Frame) => {
    // 1. the road: the services road's last frame, then the chase
    const base = baseState(join, W, H);
    const u = span(p, CHASE[0], CHASE[1]);
    const ext = Math.max(0, (p - CHASE[1]) / (CHASE[1] - CHASE[0]));
    const shift = base.shift + DMAX * (easeIn(u) + 3 * ext);
    road.set({ ...base, shift });
    road.blur(smooth(span(p, 0.08, 0.16)));
    op(road.el, 1 - smooth(span(p, T0 + 0.035, T0 + WH + 0.01)));

    // 2. the stops
    const full = (k: number, fx: number, fy: number) => {
      const s = Math.max(W / IW, H / IH) * k;
      return { s, x: (W - IW * s) * fx, y: (H - IH * s) * fy };
    };
    let idx = 0;
    shots.forEach((shot, i) => {
      const [fx, fy] = focus[i] ?? [0.5, 0.5];
      const a = T0 + i * STEP, b = a + STEP;
      const band = bands[i] ?? { top: H * (0.3 + i * 0.17), h: H * 0.16 };
      const sb = Math.max(W / IW, band.h / IH) * 1.04;
      const bx = (W - IW * sb) * fx, by = band.top + (band.h - IH * sb) * fy;
      const clipBand = `inset(${f2(band.top)}px 0px ${f2(Math.max(0, H - band.top - band.h))}px 0px)`;
      let s: number, x: number, y: number, o: number, bl: number, clip = 'none', fe = 0;
      if (i < N - 1 && p >= FIN + 0.015) {
        // back into its band (from the right, a short whip)
        const v = span(p, FIN + 0.02 + i * 0.028, FIN + 0.09 + i * 0.028);
        s = sb; x = bx + W * 0.55 * (1 - easeOut(v)); y = by; o = smooth(v * 5); bl = 1 - smooth(v * 1.25); clip = clipBand;
        fe = v > 0 && v < 1 ? 16 * (1 - v) : 0;
      } else {
        const uin = span(p, a, a + WH), uout = i < N - 1 ? span(p, b, b + WH) : 0;
        const k = 1 + 0.07 * span(p, a, b + WH);                                   // the slow push-in
        const f = full(k, fx, fy);
        const dx = W * 0.8 * (1 - easeOut(uin)) - W * 0.8 * easeIn(uout);
        s = f.s; x = f.x + dx; y = f.y;
        o = smooth(uin * 3) * (1 - smooth((uout - 0.7) / 0.3));
        fe = uin > 0 && uin < 1 ? 22 * (1 - uin) : 0;                                // a soft leading edge while it whips in
        bl = Math.max(1 - smooth(uin * 1.25), smooth(uout * 1.25));
        if (i === N - 1) {
          // the last stop closes down into the bottom band
          const c = smooth(span(p, FIN, FIN + 0.085));
          if (c > 0) {
            s = lerp(f.s, sb, c); x = lerp(f.x, bx, c); y = lerp(f.y, by, c);
            clip = `inset(${f2(band.top * c)}px 0px ${f2(Math.max(0, H - band.top - band.h) * c)}px 0px)`;
          }
        }
      }
      if (p >= a + WH * 0.5) idx = i;
      const t = `translate3d(${f2(x)}px,${f2(y)}px,0) scale(${s.toFixed(5)})`;
      put(sharp[i], 'transform', t); put(blurs[i], 'transform', t);
      op(blurs[i], bl);
      op(shot, o);
      put(shot, 'clipPath', clip);
      // the image's left edge is on screen while it whips in: feather it so the pan has no hard seam
      const edge = Math.max(0, x);
      const m = fe > 0.05 && edge > 0 ? `linear-gradient(90deg, transparent ${f2(edge)}px, #000 ${f2(edge + (fe / 100) * W)}px)` : '';
      if (shot.dataset.m !== m) { shot.dataset.m = m; shot.style.webkitMaskImage = m; shot.style.maskImage = m; }
      shot.style.visibility = o < 0.002 ? 'hidden' : '';

      // the location super (lower third)
      const sIn = smooth(span(p, a + WH * 0.75, a + WH + 0.03));
      const sOut = i < N - 1 ? smooth(span(p, b - 0.025, b + 0.008)) : smooth(span(p, FIN - 0.01, FIN + 0.03));
      op(supers[i], sIn * (1 - sOut));
      put(supers[i], 'transform', `translate3d(${f2(-sOut * 60)}px,${f2((1 - sIn) * 18)}px,0)`);
    });
    op(grade, smooth(span(p, T0 + 0.03, T0 + WH)) * (1 - smooth(span(p, FIN, FIN + 0.05))));
    op(chip, smooth(span(p, 0.02, 0.06)) * (1 - smooth(span(p, FIN - 0.02, FIN + 0.02))));
    op(count, smooth(span(p, T0 + 0.02, T0 + WH)) * (1 - smooth(span(p, FIN - 0.02, FIN + 0.02))));
    if (idx !== lastIdx) { lastIdx = idx; const bEl = count.querySelector('b'); if (bEl) bEl.textContent = String(idx + 1).padStart(2, '0'); }

    // 3. the section: heading, rows, caveat
    const h = smooth(span(p, FIN + 0.04, FIN + 0.1));
    op(head, h); put(head, 'transform', `translate3d(0,${f2((1 - h) * 14)}px,0)`);
    links.forEach((l, i) => {
      const r = smooth(span(p, FIN + 0.05 + i * 0.028, FIN + 0.1 + i * 0.028));
      op(l, r); put(l, 'transform', `translate3d(${f2((1 - r) * (phone ? 16 : 28))}px,0,0)`);
      rows[i].style.setProperty('--scrim', r.toFixed(3));
    });
    op(note, smooth(span(p, 0.88, 0.93)));
    const end = p > 0.9;
    if (end !== ended) { ended = end; root.classList.toggle('is-end', end); links.forEach((l) => l.toggleAttribute('inert', !end)); }
  };
  links.forEach((l) => l.toggleAttribute('inert', true));
  const stage = initStage(root, { vh: 7.5, vhPhone: 7, pace: 0.2, apply, measure: () => measure() });
  if (!stage) links.forEach((l) => l.removeAttribute('inert'));
}
