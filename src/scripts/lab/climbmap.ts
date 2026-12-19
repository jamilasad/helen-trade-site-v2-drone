/*
  Lab: the climb from the road to the station map (src/components/lab/journeymap/ClimbMap.astro).
  One scroll value p (0..1) over the pinned stage, smoothed in time. The drone's altitude h runs on a log scale from
  89 m (the journey's readout) to about 650 km, and every layer follows from it:
    the road (scale ~ h^-0.45, slower than real, the haze hides the rest) and a soft ring of haze closing in on it;
    the cloud deck at 1.5 km: the journey's cloud sprites swell past the lens below it, a short white-out, then lie
    below the drone and shrink faster than the ground (parallax);
    the satellite view (scale ~ h^-0.42), centred on your gate, until the whole country fits the screen.
  Then the container's road from Chattogram is traced, the satellite view moves into the map's own place and the
  embroidered map (RouteMap) fades in over it while its outline and rivers stitch in; its routes are sewn on cue.
  Transform and opacity only, plus RouteMap's outline dash offsets.
*/
import SP from '../../data/drone.sprites.json';
import { backAvif } from '../near';
import { roadFrame } from '../handoff';

type XY = [number, number];
type Rect = { x: number; y: number; w: number; h: number };
type It = { x: number; y: number; w: number; h: number };

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const smooth = (u: number) => { u = clamp(u); return u * u * (3 - 2 * u); };
const span = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const f2 = (n: number) => n.toFixed(2);

const H0 = 89, HC = 1500, HFIT = 650000;
const L0 = Math.log(H0), LC = Math.log(HC), LF = Math.log(HFIT);
const CLIMB = [0.05, 0.6] as const;      // the climb, 89 m to orbit
const TRACE = [0.6, 0.7] as const;       // the container's road is traced
const MERGE = [0.71, 0.84] as const;     // the satellite view moves into the map's place
const CLOTH = [0.8, 0.87] as const;      // ... the embroidery is stitched onto it (screened over the photo)
const FADE = [0.86, 0.94] as const;      // ... and the photo fades, leaving the cloth
const SEW = 0.89;                        // RouteMap's routes are sewn from here (time-driven)

/* the cloud deck: offsets from the focus and widths, in screen widths at unit scale */
const DECK = [
  { id: 'cloud-1', dx: -0.44, dy: -0.26, w: 0.62, f: false },
  { id: 'cloud-2', dx: 0.4, dy: -0.24, w: 0.5, f: false },
  { id: 'cloud-3', dx: 0.52, dy: 0.28, w: 0.42, f: false },
  { id: 'cloud-4', dx: -0.5, dy: 0.3, w: 0.42, f: false },
  { id: 'cloud-5', dx: 0.06, dy: 0.44, w: 0.4, f: false },
  { id: 'cloud-2', dx: -0.06, dy: -0.5, w: 0.46, f: true },
  { id: 'cloud-3', dx: 0.86, dy: -0.04, w: 0.38, f: true },
  { id: 'cloud-1', dx: -0.9, dy: 0.06, w: 0.52, f: true },
];

export function initClimbMap() {
  const root = document.getElementById('climb');
  const html = document.documentElement;
  if (!root || !html.classList.contains('motion') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cfg = JSON.parse(root.dataset.cfg || '{}') as { VW: number; VH: number; PAD: number; gate: XY; port: XY };
  const q = <T extends Element = HTMLElement>(s: string) => root.querySelector(s) as unknown as T;
  const body = q('.cm__body'), sticky = q('.cm__sticky'), scene = q('.cm__scene');
  const ground = q('[data-cm-ground]'), road = q('[data-cm-road]'), veil = q('[data-cm-veil]'), back = q('[data-cm-back]');
  const sat = q('[data-cm-sat]'), satSoft = q('.cm__satsoft'), satFrame = q('.cm__satframe');
  const trace = q<SVGPathElement>('[data-cm-trace]'), traceSvg = q<SVGSVGElement>('.cm__trace');
  const air = q('[data-cm-air]'), white = q('[data-cm-white]'), cloudBox = q('[data-cm-clouds]');
  const pinGate = q('[data-cm-gate]'), pinPort = q('[data-cm-port]'), dot = q('[data-cm-dot]');
  const hud = q('.cm__hud'), alt = q('[data-cm-alt]'), place = q('[data-cm-place]'), say = q('[data-cm-say]');
  const mapcol = q('[data-cm-mapcol]'), text = q('[data-cm-text]'), fig = q('.route-map'), stage = q('.rm-stage');
  const key = q('.route-map__key');
  root.classList.add('is-on');

  // pictures: fetched two screens ahead
  const near = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    root.querySelectorAll<HTMLImageElement>('img[data-src]').forEach((im) => { im.src = im.dataset.src!; im.removeAttribute('data-src'); });
    near.disconnect();
  }, { rootMargin: '200% 0px' });
  near.observe(root);

  const cache = new WeakMap<Element, string>();
  const put = (e: Element, v: string) => { if (cache.get(e) !== v) { cache.set(e, v); (e as HTMLElement).style.transform = v; } };
  const op = (e: Element, v: number) => { const s = v.toFixed(3); const el = e as HTMLElement; if (el.dataset.o !== s) { el.dataset.o = s; el.style.opacity = s; } };
  const txt = (e: Element, v: string) => { if (e.textContent !== v) e.textContent = v; };
  const vars = (e: HTMLElement, k: string, v: number) => { const s = v.toFixed(4); if (e.style.getPropertyValue(k) !== s) e.style.setProperty(k, s); };

  // clouds: the journey's sprite atlas
  const phone0 = innerWidth < 700;
  const sheet = SP.sheets.clouds, items = SP.items as unknown as Record<string, It>;
  const clouds = DECK.map((d) => {
    const e = document.createElement('i');
    backAvif(e, `/images/drone/spr-clouds${phone0 ? '-m' : ''}.webp`);
    cloudBox.appendChild(e);
    return { d, e, it: items[d.id], size: '' };
  });
  const fit = (o: (typeof clouds)[number], w: number) => {
    const v = w.toFixed(0);
    if (o.size === v) return;
    o.size = v;
    const k = w / o.it.w;
    Object.assign(o.e.style, {
      width: `${w.toFixed(1)}px`, height: `${(o.it.h * k).toFixed(1)}px`,
      backgroundSize: `${(sheet.w * k).toFixed(1)}px ${(sheet.h * k).toFixed(1)}px`,
      backgroundPosition: `${(-o.it.x * k).toFixed(1)}px ${(-o.it.y * k).toFixed(1)}px`,
    });
  };

  let W = 0, H = 0, header = 0, range = 1, phone = false;
  let rf = roadFrame(1, 1), Rc: Rect = { x: 0, y: 0, w: 1, h: 1 }, Rs: Rect = { x: 0, y: 0, w: 1, h: 1 };
  let traceLen = 1, veilD = 1;
  const measure = () => {
    W = sticky.clientWidth; H = sticky.clientHeight; phone = W < 700;
    header = parseFloat(getComputedStyle(sticky).top) || 0;
    range = Math.max(1, body.offsetHeight - H);
    rf = roadFrame(W, H);
    // the map's place in the final frame: as tall as the screen allows (desktop), as wide (phones)
    const padY = parseFloat(getComputedStyle(q('.cm__final')).paddingTop) || 24;
    const keyH = (key?.offsetHeight || 40) + 14;
    let mw: number;
    if (W >= 900) mw = Math.min(((H - 2 * padY - keyH) * cfg.VW) / cfg.VH, W * 0.5);
    else {
      const headH = text.offsetHeight + 16;
      mw = Math.min(W - 2 * (parseFloat(getComputedStyle(q('.cm__final')).paddingLeft) || 16), ((H - 2 * padY - keyH - headH) * cfg.VW) / cfg.VH);
    }
    root.style.setProperty('--cm-mapw', `${Math.max(160, mw).toFixed(1)}px`);
    const sr = scene.getBoundingClientRect(), gr = stage.getBoundingClientRect();
    Rs = { x: gr.left - sr.left, y: gr.top - sr.top, w: gr.width, h: gr.height };
    // the country at orbit: the map frame as tall as the screen, centred
    const fh = Math.min(H * 1.02, (W * 1.1 * cfg.VH) / cfg.VW), fw = (fh * cfg.VW) / cfg.VH;
    Rc = { x: (W - fw) / 2, y: (H - fh) / 2, w: fw, h: fh };
    Object.assign(sat.style, { width: `${Rc.w.toFixed(1)}px`, height: `${Rc.h.toFixed(1)}px` });
    veilD = 4 * Math.max(W, H);
    Object.assign(veil.style, { width: `${veilD.toFixed(0)}px`, height: `${veilD.toFixed(0)}px` });
    traceLen = trace.getTotalLength();
    Object.assign(back.style, { left: `${Rs.x.toFixed(1)}px`, top: `${Rs.y.toFixed(1)}px`, width: `${Rs.w.toFixed(1)}px`, height: `${Rs.h.toFixed(1)}px` });
    cache.delete(sat); cache.delete(veil);
    clouds.forEach((o) => (o.size = ''));
  };

  const fmtAlt = (h: number) => (h < 1000 ? `${Math.round(h)} m` : h < 10000 ? `${(h / 1000).toFixed(1)} km` : `${Math.round(h / 1000)} km`);
  const placeOf = (h: number) => (h < 260 ? 'On the road · your gate' : h < HC * 0.8 ? 'Climbing' : h < HC * 2.6 ? 'Through the clouds' : h < 60000 ? 'Above the clouds' : 'Bangladesh');

  let p = -1, pT = 0, last = 0, raf = 0, sewn = false;
  const target = () => clamp((header - body.getBoundingClientRect().top) / range);

  const frame = (now: number) => {
    raf = 0;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    pT = target();
    p = p < 0 ? pT : p + (pT - p) * (1 - Math.exp(-dt / 0.14));
    if (Math.abs(pT - p) < 0.0002) p = pT;
    draw(p);
    if (p !== pT) raf = requestAnimationFrame(frame);
  };

  const draw = (p: number) => {
    const uc = span(p, CLIMB[0], CLIMB[1]);
    const lh = lerp(L0, LF, 0.35 * uc + 0.65 * smooth(uc)), h = Math.exp(lh);
    const dC = lh - LC;                                              // log distance to the cloud deck

    // 1. the road, zooming out round the truck's container; a ring of haze closes in on it
    const Pt: XY = [rf.sx, rf.sy];
    const gz = rf.z * Math.pow(H0 / h, 0.45);
    const onGround = dC < 0.12;
    if (onGround) put(road, `translate3d(${f2(Pt[0])}px,${f2(Pt[1])}px,0) scale(${gz.toFixed(4)})`);
    op(ground, onGround ? 1 : 0);
    const vk = lerp(2.2, 0.36, smooth(span(lh, Math.log(H0 * 1.25), LC)));
    put(veil, `translate3d(${f2(Pt[0] - veilD / 2)}px,${f2(Pt[1] - veilD / 2)}px,0) scale(${vk.toFixed(4)})`);
    op(veil, onGround ? smooth(span(lh, Math.log(H0 * 1.1), Math.log(H0 * 2.5))) : 0);

    // 2. the satellite view: centred on the gate while the drone climbs, then the country, then the map's place
    const gx = cfg.gate[0] / cfg.VW, gy = cfg.gate[1] / cfg.VH;
    const Pc: XY = [Rc.x + gx * Rc.w, Rc.y + gy * Rc.h];
    const uF = smooth(span(lh, LC, Math.log(HFIT * 0.4)));
    const F: XY = [lerp(Pt[0], Pc[0], uF), lerp(Pt[1], Pc[1], uF)];
    const s = Math.max(1, Math.pow(HFIT / h, 0.42));
    let r: Rect = { x: F[0] - gx * Rc.w * s, y: F[1] - gy * Rc.h * s, w: Rc.w * s, h: Rc.h * s };
    const um = smooth(span(p, MERGE[0], MERGE[1]));
    if (um > 0) r = { x: lerp(r.x, Rs.x, um), y: lerp(r.y, Rs.y, um), w: lerp(r.w, Rs.w, um), h: lerp(r.h, Rs.h, um) };
    const satOn = dC > -0.2;
    if (satOn) put(sat, `translate3d(${f2(r.x)}px,${f2(r.y)}px,0) scale(${(r.w / Rc.w).toFixed(5)})`);
    const uCloth = smooth(span(p, CLOTH[0], CLOTH[1]));
    op(sat, satOn ? 1 - smooth(span(p, FADE[0], FADE[1])) : 0);
    op(back, smooth(span(p, MERGE[0] + 0.08, MERGE[1])));
    // orbit look (soft edges) to the map's frame (hard edges) as it moves into place
    op(satSoft, 1 - smooth(span(p, MERGE[0], MERGE[0] + 0.08)));
    op(satFrame, smooth(span(p, MERGE[0], MERGE[0] + 0.08)));
    // the air between: hazy just above the clouds, clear from orbit
    op(air, dC > 0 ? 0.5 * (1 - smooth(span(lh, Math.log(HC * 2.2), Math.log(HFIT * 0.12)))) : 0);

    // 3. the cloud deck
    const below = dC < 0;
    const ks = below ? 0.55 / Math.max(0.02, 1 - Math.exp(dC)) : 0.9 / Math.max(0.02, Math.exp(dC) - 1);
    const cO = below
      ? smooth(span(dC, -1.15, -0.6)) * (1 - smooth(span(ks, 3.5, 9)))
      : (1 - smooth(span(dC, 1.3, 2.1))) * (1 - smooth(span(ks, 3, 6)));
    const cF = below ? Pt : F;
    for (const o of clouds) {
      if (cO <= 0.002) { op(o.e, 0); continue; }
      const w = o.d.w * W;
      fit(o, w);
      const hh = (o.it.h / o.it.w) * w;
      const x = cF[0] + o.d.dx * W * ks, y = cF[1] + o.d.dy * W * ks;
      put(o.e, `translate3d(${f2(x - w / 2)}px,${f2(y - hh / 2)}px,0) scale(${o.d.f ? '-' : ''}${ks.toFixed(4)},${ks.toFixed(4)})`);
      op(o.e, cO * 0.95);
    }
    // the white-out, at the deck
    op(white, 0.94 * clamp((1 - Math.abs(dC) / 0.8) * 1.45));

    // 4. the container's road, Chattogram to your gate, and the pins
    const ut = smooth(span(p, TRACE[0], TRACE[1]));
    vars(traceSvg as unknown as HTMLElement, '--cm-trace', 1 - ut);
    op(traceSvg, 1 - smooth(span(p, CLOTH[0], CLOTH[0] + 0.05)));
    const toScreen = (m: XY): XY => [r.x + (m[0] / cfg.VW) * r.w, r.y + (m[1] / cfg.VH) * r.h];
    const pinOut = 1 - smooth(span(p, CLOTH[0], CLOTH[0] + 0.05));
    const g = toScreen(cfg.gate), pp = toScreen(cfg.port);
    put(pinGate, `translate3d(${f2(g[0])}px,${f2(g[1])}px,0)`);
    op(pinGate, smooth(span(lh, Math.log(9000), Math.log(40000))) * pinOut);
    put(pinPort, `translate3d(${f2(pp[0] - pinPort.offsetWidth)}px,${f2(pp[1])}px,0)`);
    op(pinPort, smooth(span(p, TRACE[0] - 0.01, TRACE[0] + 0.02)) * pinOut);
    if (ut > 0 && ut < 1) {
      const m = trace.getPointAtLength(ut * traceLen), d = toScreen([m.x, m.y]);
      put(dot, `translate3d(${f2(d[0])}px,${f2(d[1])}px,0)`);
    }
    op(dot, ut > 0 && ut < 1 ? smooth(span(ut, 0, 0.05)) * (1 - smooth(span(ut, 0.92, 1))) : 0);

    // 5. readout and caption
    txt(alt, fmtAlt(h));
    txt(place, placeOf(h));
    op(hud, 1 - smooth(span(p, MERGE[0], MERGE[0] + 0.05)));
    const sy = smooth(span(p, TRACE[0], TRACE[0] + 0.03)) * (1 - smooth(span(p, MERGE[0] + 0.02, MERGE[0] + 0.06)));
    op(say, sy);

    // 6. the embroidered map (screened onto the photo until the photo has gone) and the licences
    op(fig, uCloth);
    root.classList.toggle('is-screen', p < FADE[1] + 0.01);
    vars(root, '--cm-out', 1 - smooth(span(p, CLOTH[0], CLOTH[1] + 0.01)));
    vars(root, '--cm-riv', 1 - smooth(span(p, CLOTH[0] + 0.03, CLOTH[1] + 0.03)));
    const ux = smooth(span(p, FADE[0], FADE[1]));
    op(text, ux);
    put(text, `translate3d(0,${f2((1 - ux) * 18)}px,0)`);
    if (!sewn && p >= SEW) { sewn = true; root.classList.add('is-sew'); }
  };

  const kick = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };
  new IntersectionObserver(([e]) => { if (e.isIntersecting) kick(); }, { rootMargin: '30% 0px' }).observe(root);
  addEventListener('scroll', kick, { passive: true });
  let rt = 0;
  addEventListener('resize', () => { clearTimeout(rt); rt = window.setTimeout(() => { measure(); p = -1; kick(); }, 120); });
  document.fonts?.ready.then(() => { measure(); kick(); });
  measure();
  p = -1;
  kick();
  (window as unknown as { __cm: unknown }).__cm = () => ({ p, pT, Rc, Rs, W, H });
}
