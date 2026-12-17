/*
  stations-2, "First light" (FirstLight.astro). One scroll value p:
    0.00-0.04  the services road's last frame, held (mirrored live)
    0.04-0.44  the gimbal pitches up: the road plane tilts back in 3D (rotateX about the frame's bottom edge, CSS
               perspective) and the road slides out of the bottom; the horizon comes down from the top to its final
               line, where the dawn photograph's horizon is placed on the plane's vanishing line; mist hides the join
               between the tilted ground's far edge and the photograph's far land. Night lifts towards dawn.
    0.42-0.58  four lights on the horizon, pillars of light rising from them
    0.50-0.70  heading, the four licence columns at the tops of the pillars (phones: rows), caveat
  Geometry: perspective P with its origin at (50%, O). A plane point d px above the pivot (the frame's bottom, y = H)
  rotated by th projects to y' = O + (H - d cos th - O) P / (P + d sin th); its vanishing line is O - P cot th.
*/
import { initStage, lazyNear, smooth, span, lerp, type Frame } from './engine';
import { roadCopy, baseState } from './road';

const TILT = [0.04, 0.44] as const, THF = 72, PERSP = 1000;
const IW = 1536, IH = 1024, HROW = 676;          // the dawn photograph and its horizon row
const NORTH = 2561;                               // road units from the lane centre to the north edge of the extended ground

export function initFirstLight() {
  const root = document.querySelector<HTMLElement>('.fl');
  if (!root) return;
  lazyNear(root);
  const one = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const all = <T extends HTMLElement>(s: string) => [...root.querySelectorAll<T>(s)];
  const road = roadCopy(one('[data-rc]'));
  const sky = one('[data-fl-sky]'), skyNight = one('[data-fl-skynight]'), landNight = one('[data-fl-landnight]');
  const persp = one('[data-fl-persp]'), plane = one('[data-fl-plane]'), haze = one('[data-fl-haze]'), vig = one('[data-fl-vig]');
  const beacons = all('[data-fl-beacon]'), cols = all('[data-fl-col]');
  const hud = one('[data-fl-hud]'), say = one('[data-fl-say]'), pitch = one('[data-fl-pitch]');
  const head = one('[data-fl-head]'), note = one('[data-fl-note]'), sticky = one('[data-st-sticky]');
  const links = all('.fl__final a');

  const cache = new WeakMap<Element, string>();
  const put = (e: HTMLElement, v: string) => { if (cache.get(e) !== v) { cache.set(e, v); e.style.transform = v; } };
  const op = (e: HTMLElement, v: number) => { const s = v.toFixed(3); if (e.dataset.o !== s) { e.dataset.o = s; e.style.opacity = s; e.style.visibility = v < 0.002 ? 'hidden' : 'visible'; } };
  const f2 = (n: number) => n.toFixed(2);

  let colH: number[] = [], headBottom = 0, O = 0, yhF = 0;
  const measure = (W: number, H: number) => {
    const phone = W < 900;
    yhF = H * (phone ? 0.7 : 0.62);
    O = yhF + PERSP / Math.tan((THF * Math.PI) / 180);
    persp.style.perspectiveOrigin = `50% ${O.toFixed(1)}px`;
    root.style.setProperty('--colw', `${Math.min(W * 0.22, 290).toFixed(0)}px`);
    colH = cols.map((c) => c.offsetHeight);
    const st = sticky.getBoundingClientRect();
    headBottom = head.getBoundingClientRect().bottom - st.top;
  };

  let lastSay = '', lastPitch = '', ended = false;
  const apply = ({ p, W, H, join }: Frame) => {
    const phone = W < 900;
    const dark = document.documentElement.dataset.theme === 'dark';
    const base = baseState(join, W, H);
    const u = smooth(span(p, TILT[0], TILT[1]));
    const th = THF * u, rad = (th * Math.PI) / 180;

    // the ground: the drone creeps on a little, the road slides down out of the frame, a touch of zoom-out
    const slide = smooth(span(p, 0.08, TILT[1] + 0.02));
    const z = base.z * lerp(1, 0.82, u);
    const camY = base.y + H * 0.55 * slide;
    road.set({ x: base.x, y: camY, z, shift: base.shift + 140 * u, rigX: base.rigX, rigY: base.rigY });
    put(plane, th > 0.01 ? `rotateX(${th.toFixed(3)}deg)` : 'none');

    // the horizon: the plane's vanishing line; the far edge of the ground sits a little below it
    const yh = th > 0.5 ? O - PERSP / Math.tan(rad) : -1e5;
    const d = H - (camY - NORTH * z);
    const yFar = O + (H - d * Math.cos(rad) - O) * PERSP / (PERSP + d * Math.sin(rad));
    const s = Math.max(W / IW, (yhF + 40) / HROW);
    const sx = (W - IW * s) * (phone ? 0.62 : 0.5);
    const skyTop = yh - HROW * s;
    const skyOn = yh + (IH - HROW) * s > 0;
    sky.style.visibility = skyOn ? 'visible' : 'hidden';
    if (skyOn) put(sky, `translate3d(${f2(sx)}px,${f2(skyTop)}px,0) scale(${s.toFixed(5)})`);
    // the mist band: densest on the ground's far edge
    put(haze, `translate3d(0,${f2(Math.max(yh - 40, yFar - 0.34 * 260))}px,0)`);
    op(haze, smooth(span(th, 22, 46)));
    // night to first light
    const dawn = smooth(span(p, 0.22, 0.62));
    op(skyNight, dark ? lerp(0.96, 0.12, dawn) : lerp(0.6, 0, dawn));
    op(landNight, dark ? lerp(0.85, 0.5, dawn) : lerp(0.3, 0.05, dawn));
    op(vig, 1 - smooth(span(p, 0.04, 0.2)));

    op(hud, smooth(span(p, 0.04, 0.08)) * (1 - smooth(span(p, 0.44, 0.5))));
    const pt = `${Math.round(th - 90)}°`.replace('-', '−');
    if (pt !== lastPitch) { lastPitch = pt; pitch.textContent = pt; }
    const sy = th < 40 ? 'Gimbal up' : phone ? 'First light' : 'First light · looking north';
    if (sy !== lastSay) { lastSay = sy; say.textContent = sy; }

    // four lights on the horizon, pillars up to their columns
    const xs = phone ? [0.16, 0.39, 0.62, 0.85] : [0.14, 0.38, 0.62, 0.86];
    const gapAbove = phone ? 0 : 96;
    beacons.forEach((b, i) => {
      const o = smooth(span(p, 0.42 + i * 0.03, 0.46 + i * 0.03));
      op(b, o);
      const bx = W * xs[i], by = Math.max(yh, -100) + 5;
      put(b, `translate3d(${f2(bx)}px,${f2(by)}px,0)`);
      const top = by - gapAbove;
      b.style.setProperty('--pillar', `${f2(Math.max(0, by - top) * smooth(span(p, 0.45 + i * 0.03, 0.53 + i * 0.03)))}px`);
      // the column at the top of the pillar (desktop) / a row under the heading (phones)
      const c = cols[i];
      const r = smooth(span(p, 0.52 + i * 0.03, 0.57 + i * 0.03));
      op(c, r);
      if (phone) put(c, `translate3d(0,${f2(headBottom + 14 + colH.slice(0, i).reduce((a, h) => a + h, 0) + (1 - r) * 10)}px,0)`);
      else put(c, `translate3d(${f2(bx)}px,${f2(top - (colH[i] ?? 140) - 14 + (1 - r) * 12)}px,0) translate(-50%,0)`);
    });

    const h = smooth(span(p, 0.5, 0.58));
    root.style.setProperty('--fl-read', h.toFixed(3));
    op(head, h); put(head, `translate3d(0,${f2((1 - h) * 14)}px,0)`);
    op(note, smooth(span(p, 0.64, 0.7)));
    const end = p > 0.68;
    if (end !== ended) { ended = end; root.classList.toggle('is-end', end); links.forEach((l) => l.toggleAttribute('inert', !end)); }
  };
  links.forEach((l) => l.toggleAttribute('inert', true));
  const stage = initStage(root, { vh: 6, vhPhone: 5.5, pace: 0.2, apply, measure });
  if (!stage) links.forEach((l) => l.removeAttribute('inert'));
}
