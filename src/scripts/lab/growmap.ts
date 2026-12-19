/*
  Lab: the journey's minimap grows into the station map (src/components/lab/journeymap/GrowMap.astro).
  One scroll value p (0..1) over the pinned stage, smoothed in time. Beats:
    LIFT   the card, the chip and the bar fade; the minimap rises out of the bar and widens into a band across the
           screen; the frame behind it goes to night (and the drone pulls back a little).
    BEND   the band turns into the outline of Bangladesh. The map behind it starts heading-up, as the strip is (the
           journey ran east): turned 130° so its Chattogram → gate road lies exactly along the strip's route line, and
           scaled so the two are the same length. It turns north-up and shrinks into its place in the Stations layout
           (log-scale zoom), while the window's shape goes from the strip's rectangle to the outline (each outline
           point paired with the point of the rectangle on the same ray from the outline's centroid), the route line
           bends into the road, and the container marker rides the road's end to the gate. Inside the window the strip
           photo gives way to the satellite view of the country (journey-map-1's picture, the map's own projection).
    CLOTH  the kantha map is screened onto the photo (a black panel under it fades in with it, so the cloth ends exactly
           as itself), the container's road is sewn in RouteMap's own stitch with a needle leading, the rivers stitch
           in, the photo fades, the licence table arrives; then the cloth sews its own routes and blooms (time-driven).
  Transform and opacity for the pictures; the window's clip-path and the screen-space strokes are rebuilt per frame.
*/
import SP from '../../data/drone.sprites.json';
import { backAvif } from '../near';

type XY = [number, number];
type Rect = { x: number; y: number; w: number; h: number };
type It = { x: number; y: number; w: number; h: number };
type Cfg = {
  VW: number; VH: number; PAD: number; gate: XY; port: XY; ring: number[]; route: number[]; gFrac: number;
  mini: { from: number; to: number; y: number; box: XY; view: [number, number, number, number] };
  cam: { x: number; y: number; v: number }; zmax: { cinema: number; phone: number }; span: number; world: { w: number; h: number };
};

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const smooth = (u: number) => { u = clamp(u); return u * u * (3 - 2 * u); };
const span = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const f2 = (n: number) => n.toFixed(2);
const f1 = (n: number) => n.toFixed(1);

const LIFT = [0.04, 0.18] as const;    // the minimap leaves the bar and widens into a band
const BEND = [0.19, 0.42] as const;    // the band becomes the country, the map turns north-up and lands
const CLOTH = [0.42, 0.5] as const;    // the cloth is screened onto the photo
const SEWR = [0.45, 0.54] as const;    // the container's road is sewn, Chattogram to the gate
const RIV = [0.46, 0.56] as const;     // RouteMap's rivers stitch in
const FADE = [0.52, 0.6] as const;     // the photo fades, leaving the cloth
const TEXT = [0.58, 0.68] as const;    // the heading and the licence table
const SEW = 0.62;                      // RouteMap's routes are sewn and its stations bloom (time-driven)

/* the journey's clouds over the factory at t = 158 (screen fractions: centre x, centre y, width; sprite; opacity) */
const SKY: [number, number, number, string, number][] = [[0.06, 0.17, 0.17, 'cloud-1', 0.95], [0.18, 0.84, 0.15, 'cloud-4', 0.9], [1.0, 0.47, 0.13, 'cloud-2', 0.5]];

export function initGrowMap() {
  const root = document.getElementById('growmap');
  const html = document.documentElement;
  if (!root || !html.classList.contains('motion') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cfg = JSON.parse(root.dataset.cfg || '{}') as Cfg;
  const q = <T extends Element = HTMLElement>(s: string) => root.querySelector(s) as unknown as T;
  const body = q('.gm__body'), sticky = q('.gm__sticky'), final = q('.gm__final');
  const camEl = q('[data-gm-cam]'), cloudBox = q('[data-gm-clouds]'), veil = q('[data-gm-veil]'), back = q('[data-gm-back]');
  const card = q('[data-gm-card]'), bar = q('[data-gm-bar]'), slot = q('[data-gm-slot]'), hud = q('[data-gm-hud]'), say = q('[data-gm-say]');
  const alt = q('[data-gm-alt]'), scaleBar = q('[data-gm-scale]');
  const win = q('[data-gm-win]'), strip = q('[data-gm-strip]'), view = q('[data-gm-view]'), sat = q('[data-gm-sat]');
  const ringP = q('[data-gm-ring]'), stitchP = q('[data-gm-stitch]'), lineP = q('[data-gm-line]'), glowP = q('[data-gm-glow]');
  const mark = q('[data-gm-mark]'), pinPort = q('[data-gm-port]'), pinYou = q('[data-gm-you]');
  const mapcol = q('[data-gm-mapcol]'), text = q('[data-gm-text]'), stage = q('.rm-stage'), key = q('.route-map__key');
  const sewSvg = q('[data-gm-sew]'), sewMask = q('[data-gm-sewmask]'), needle = q('[data-gm-needle]');
  const probe = q<SVGPathElement>('[data-gm-probe]');
  root.classList.add('is-on');
  root.style.setProperty('--gm-out', '0');      // the outline is drawn by the window's edge; the cloth brings its own, drawn

  const NR = cfg.ring.length / 2, NL = cfg.route.length / 2;
  const ring: XY[] = Array.from({ length: NR }, (_, i) => [cfg.ring[2 * i], cfg.ring[2 * i + 1]]);
  const route: XY[] = Array.from({ length: NL }, (_, i) => [cfg.route[2 * i], cfg.route[2 * i + 1]]);
  /* the strip-to-country pairing is made on a blurred copy of the outline (a moving average along it), which has no deep
     inlets: its rays from the centroid are in order, so the estuary's inlets grow in from the edge instead of opening
     as wedges while the shape changes */
  const blob: XY[] = ring.map((_, i) => {
    let x = 0, y = 0;
    for (let k = -24; k <= 24; k++) { const q = ring[(i + k + NR) % NR]; x += q[0]; y += q[1]; }
    return [x / 49, y / 49];
  });
  const cen: XY = (() => {
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < NR; i++) {
      const [x0, y0] = blob[i], [x1, y1] = blob[(i + 1) % NR], c = x0 * y1 - x1 * y0;
      a += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c;
    }
    return [cx / (3 * a), cy / (3 * a)];
  })();
  const blobS: XY[] = blob.map(() => [0, 0] as XY);
  const G = cfg.gate, PT = cfg.port;
  const vRoad: XY = [PT[0] - G[0], PT[1] - G[1]], lRoad = Math.hypot(vRoad[0], vRoad[1]);
  const PHI0 = Math.PI - Math.atan2(vRoad[1], vRoad[0]);   // turns the road port → gate into a left-to-right line
  const sewLen = probe.getTotalLength();

  // pictures: fetched two screens ahead (tiles at the size the journey uses here)
  const near = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    const small = innerWidth < 700;
    root.querySelectorAll<HTMLImageElement>('img[data-src]').forEach((im) => {
      im.src = (small && im.dataset.srcM) || im.dataset.src!; im.removeAttribute('data-src');
    });
    near.disconnect();
  }, { rootMargin: '200% 0px' });
  near.observe(root);

  const cache = new WeakMap<Element, string>();
  const put = (e: Element, v: string) => { if (cache.get(e) !== v) { cache.set(e, v); (e as HTMLElement).style.transform = v; } };
  const op = (e: Element, v: number) => { const s = v.toFixed(3); const el = e as HTMLElement; if (el.dataset.o !== s) { el.dataset.o = s; el.style.opacity = s; } };
  const attr = (e: Element, k: string, v: string) => { if (e.getAttribute(k) !== v) e.setAttribute(k, v); };
  const vars = (e: HTMLElement, k: string, v: number) => { const s = v.toFixed(4); if (e.style.getPropertyValue(k) !== s) e.style.setProperty(k, s); };

  // clouds: the journey's sprite atlas
  const sheet = SP.sheets.clouds, items = SP.items as unknown as Record<string, It>;
  const clouds = SKY.map(([cx, cy, w, id, o]) => {
    const e = document.createElement('i');
    backAvif(e, `/images/drone/spr-clouds${innerWidth < 700 ? '-m' : ''}.webp`);
    e.style.opacity = String(o);
    cloudBox.appendChild(e);
    return { e, cx, cy, w, it: items[id] };
  });

  let W = 0, H = 0, header = 0, range = 1, phone = false;
  let base = { z: 1, tx: 0, ty: 0 };
  let M: Rect = { x: 0, y: 0, w: 1, h: 1 }, Bm: Rect = { x: 0, y: 0, w: 1, h: 1 }, Rs: Rect = { x: 0, y: 0, w: 1, h: 1 };
  let ks = 1, k0 = 1, Q0: XY = [0, 0], Qs: XY = [0, 0];
  const measure = () => {
    W = sticky.clientWidth; H = sticky.clientHeight; phone = W < 700;
    header = parseFloat(getComputedStyle(sticky).top) || 0;
    range = Math.max(1, body.offsetHeight - H);
    const sr = sticky.getBoundingClientRect();
    const rel = (e: Element): Rect => { const r = e.getBoundingClientRect(); return { x: r.left - sr.left, y: r.top - sr.top, w: r.width, h: r.height }; };

    // the journey's camera at its last frame (drone.ts baseCam: the view span sets the zoom, never past the map)
    const zmin = Math.max(H / cfg.world.h, W / cfg.world.w);
    const z = clamp(H / (cfg.cam.v * (phone ? cfg.span : 1)), zmin, phone ? cfg.zmax.phone : cfg.zmax.cinema);
    base = {
      z,
      tx: Math.min(0, Math.max(W - cfg.world.w * z, W / 2 - cfg.cam.x * z)),
      ty: Math.min(0, Math.max(H - cfg.world.h * z, H / 2 - cfg.cam.y * z)),
    };
    alt.textContent = String(Math.round((H / z / 10) * 0.87));
    scaleBar.style.width = `${f1(50 * z)}px`;
    for (const c of clouds) {
      const w = c.w * W, k = w / c.it.w, h = c.it.h * k;
      Object.assign(c.e.style, {
        width: `${f1(w)}px`, height: `${f1(h)}px`, transform: `translate3d(${f1(c.cx * W - w / 2)}px,${f1(c.cy * H - h / 2)}px,0)`,
        backgroundSize: `${f1(sheet.w * k)}px ${f1(sheet.h * k)}px`, backgroundPosition: `${f1(-c.it.x * k)}px ${f1(-c.it.y * k)}px`,
      });
    }

    // the bar's minimap slot: where the strip starts
    M = rel(slot);
    Object.assign(strip.style, { width: `${f2(M.w)}px`, height: `${f2(M.h)}px` });
    // card 05 on its cloud: left, centred in the band between the chip and the bar (drone.ts placeCards)
    if (getComputedStyle(card).display !== 'none') {
      const top = rel(hud).y + rel(hud).h + 14.4, bottom = rel(bar).y - 14.4;
      Object.assign(card.style, { left: '60px', top: `${f1(Math.max(top, (top + bottom) / 2 - card.offsetHeight / 2))}px` });
    }

    // the final frame: the map as tall as the screen allows (desktop), as wide (phones)
    const fs = getComputedStyle(final), padY = parseFloat(fs.paddingTop) || 24;
    const keyH = (key?.offsetHeight || 40) + 14;
    let mw: number;
    if (W >= 900) mw = Math.min(((H - 2 * padY - keyH) * cfg.VW) / cfg.VH, W * 0.5);
    else mw = Math.min(W - 2 * (parseFloat(fs.paddingLeft) || 16), ((H - 2 * padY - keyH - text.offsetHeight - 16) * cfg.VW) / cfg.VH);
    root.style.setProperty('--gm-mapw', `${Math.max(160, mw).toFixed(1)}px`);
    Rs = rel(stage);
    ks = Rs.w / cfg.VW;
    const mc = rel(mapcol);
    Object.assign(sewSvg.style, { left: `${f2(Rs.x - mc.x)}px`, top: `${f2(Rs.y - mc.y)}px`, width: `${f2(Rs.w)}px`, height: `${f2(Rs.h)}px` });
    Object.assign(back.style, { left: `${f1(Rs.x)}px`, top: `${f1(Rs.y)}px`, width: `${f1(Rs.w)}px`, height: `${f1(Rs.h)}px` });
    Object.assign(sat.style, { width: `${f2(Rs.w)}px`, height: `${f2((cfg.VH + 2 * cfg.PAD) * ks)}px` });

    // the band at the end of the lift
    const bw = phone ? W - 32 : W < 900 ? W - 64 : Math.min(W * 0.8, 1180), bh = (bw * 128) / 960;
    Bm = { x: (W - bw) / 2, y: H * (phone ? 0.42 : 0.46) - bh / 2, w: bw, h: bh };
    // the map at the start of the bend: heading-up, its road from the port to the gate along the strip's route line
    k0 = ((cfg.mini.to - cfg.mini.from) * Bm.w) / lRoad;
    Q0 = [Bm.x + cfg.mini.to * Bm.w, Bm.y + cfg.mini.y * Bm.h];
    Qs = [Rs.x + G[0] * ks, Rs.y + G[1] * ks];
    cache.delete(strip); cache.delete(sat); cache.delete(camEl);
  };

  /* the map camera during the bend: map units → screen (turn, zoom, and the gate's screen place) */
  type Cam = { k: number; c: number; s: number; Q: XY };
  const camAt = (u: number): Cam => {
    const ur = smooth(span(u, 0, 0.88)), uz = smooth(u);
    const phi = PHI0 * (1 - ur), k = Math.exp(lerp(Math.log(k0), Math.log(ks), uz));
    return { k, c: Math.cos(phi), s: Math.sin(phi), Q: [lerp(Q0[0], Qs[0], uz), lerp(Q0[1], Qs[1], uz)] };
  };
  const toScreen = (m: XY, T: Cam): XY => {
    const dx = (m[0] - G[0]) * T.k, dy = (m[1] - G[1]) * T.k;
    return [T.Q[0] + dx * T.c - dy * T.s, T.Q[1] + dx * T.s + dy * T.c];
  };
  /* a point of the rectangle r: the radial projection of n (normalised to the outline's box) from the pole c, its
     corners rounded with radius rad */
  const onRect = (n: XY, c: XY, r: Rect, rad: number): XY => {
    const dx = n[0] - c[0], dy = n[1] - c[1];
    let t = Infinity;
    if (dx > 1e-9) t = Math.min(t, (1 - c[0]) / dx); else if (dx < -1e-9) t = Math.min(t, -c[0] / dx);
    if (dy > 1e-9) t = Math.min(t, (1 - c[1]) / dy); else if (dy < -1e-9) t = Math.min(t, -c[1] / dy);
    if (!isFinite(t)) t = 0;
    let x = r.x + (c[0] + dx * t) * r.w, y = r.y + (c[1] + dy * t) * r.h;
    if (rad > 0.2) {
      const cx = clamp(x, r.x + rad, r.x + r.w - rad), cy = clamp(y, r.y + rad, r.y + r.h - rad);
      if (cx !== x && cy !== y) { const ex = x - cx, ey = y - cy, el = Math.hypot(ex, ey) || 1; x = cx + (ex / el) * rad; y = cy + (ey / el) * rad; }
    }
    return [x, y];
  };
  const roundRect = (r: Rect, rad: number) => {
    const x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.h, a = Math.min(rad, r.h / 2);
    return `M${f1(x0 + a)} ${f1(y0)}H${f1(x1 - a)}A${f1(a)} ${f1(a)} 0 0 1 ${f1(x1)} ${f1(y0 + a)}V${f1(y1 - a)}A${f1(a)} ${f1(a)} 0 0 1 ${f1(x1 - a)} ${f1(y1)}H${f1(x0 + a)}A${f1(a)} ${f1(a)} 0 0 1 ${f1(x0)} ${f1(y1 - a)}V${f1(y0 + a)}A${f1(a)} ${f1(a)} 0 0 1 ${f1(x0 + a)} ${f1(y0)}Z`;
  };
  const poly = (pts: XY[], closed: boolean) => {
    let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
    for (let i = 1; i < pts.length; i++) d += `L${f1(pts[i][0])} ${f1(pts[i][1])}`;
    return closed ? `${d}Z` : d;
  };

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

  const shape: XY[] = Array.from({ length: NR }, () => [0, 0] as XY);
  const line: XY[] = Array.from({ length: NL }, () => [0, 0] as XY);
  const draw = (p: number) => {
    // 1. the last frame: the card, the chip and the bar go; the frame goes to night and the drone pulls back a little
    const uO = smooth(span(p, 0.04, 0.09));
    op(card, 1 - uO); put(card, `translate3d(${f2(-24 * uO)}px,0,0)`);
    op(hud, 1 - smooth(span(p, 0.04, 0.08)));
    op(bar, 1 - smooth(span(p, 0.05, 0.12)));
    op(veil, smooth(span(p, 0.05, 0.32)));
    // (about the centre, but never past the map's edges: the journey's camera is already against its east end)
    const g = 1 - 0.06 * smooth(span(p, 0.04, 0.32)), cx = W / 2, cy = H / 2, zg = Math.max(base.z * g, H / cfg.world.h, W / cfg.world.w);
    const gx = clamp(cx + (zg / base.z) * (base.tx - cx), W - cfg.world.w * zg, 0), gy = clamp(cy + (zg / base.z) * (base.ty - cy), H - cfg.world.h * zg, 0);
    put(camEl, `translate3d(${f2(gx)}px,${f2(gy)}px,0) scale(${zg.toFixed(5)})`);
    put(cloudBox, `translate3d(${f2(cx * (1 - g * g))}px,${f2(cy * (1 - g * g))}px,0) scale(${(g * g).toFixed(4)})`);
    op(say, smooth(span(p, 0.1, 0.14)) * (1 - smooth(span(p, 0.4, 0.44))));

    // 2. the minimap: the band B (lift), then the country (bend)
    const uL = smooth(span(p, LIFT[0], LIFT[1]));
    const B: Rect = { x: lerp(M.x, Bm.x, uL), y: lerp(M.y, Bm.y, uL), w: lerp(M.w, Bm.w, uL), h: lerp(M.h, Bm.h, uL) };
    const sB = B.w / M.w;
    const uRaw = span(p, BEND[0], BEND[1]);
    const bending = uRaw > 0;
    const T = camAt(uRaw);
    const e = smooth(span(uRaw, 0.04, 0.92)), eL = smooth(span(uRaw, 0, 0.86));
    const rad = 6 * sB * (1 - e);
    let d: string;
    if (!bending) d = roundRect(B, 6 * sB);
    else {
      // the outline where the map camera has it; each point paired with the band's point on the ray of its blurred twin
      // (the blurred outline normalised to its own box, from its centroid)
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < NR; i++) {
        const s = toScreen(ring[i], T); shape[i][0] = s[0]; shape[i][1] = s[1];
        const b = toScreen(blob[i], T); blobS[i][0] = b[0]; blobS[i][1] = b[1];
        if (b[0] < x0) x0 = b[0]; if (b[0] > x1) x1 = b[0]; if (b[1] < y0) y0 = b[1]; if (b[1] > y1) y1 = b[1];
      }
      const bw = Math.max(1, x1 - x0), bh = Math.max(1, y1 - y0), sc = toScreen(cen, T), c: XY = [(sc[0] - x0) / bw, (sc[1] - y0) / bh];
      for (let i = 0; i < NR; i++) {
        const o = shape[i], b = blobS[i], r = onRect([(b[0] - x0) / bw, (b[1] - y0) / bh], c, B, rad);
        o[0] = lerp(r[0], o[0], e); o[1] = lerp(r[1], o[1], e);
      }
      d = poly(shape, true);
    }
    const clip = `path("${d}")`;
    if (cache.get(win) !== clip) { cache.set(win, clip); win.style.clipPath = clip; }
    attr(ringP, 'd', d); attr(stitchP, 'd', d);
    // the strip's thin ring goes as soon as the shape leaves the rectangle; the running stitch comes as it nears the outline
    const uS = smooth(span(uRaw, 0.58, 0.9));
    op(ringP, 1 - smooth(span(uRaw, 0, 0.1)));
    op(stitchP, uS * (1 - smooth(span(p, CLOTH[0] + 0.02, CLOTH[1]))));
    attr(stitchP, 'stroke-width', f2(Math.max(1.2, 1.7 * ks)));
    attr(stitchP, 'stroke-dasharray', `${f2(4.2 * Math.max(0.8, ks))} ${f2(2.6 * Math.max(0.8, ks))}`);

    // the strip photo and its view window (the band), then the satellite view of the country (the map camera)
    put(strip, `translate3d(${f2(B.x)}px,${f2(B.y)}px,0) scale(${sB.toFixed(5)})`);
    op(strip, 1 - smooth(span(uRaw, 0.06, 0.36)));
    const v = cfg.mini.view;
    Object.assign(view.style, { left: `${f1(B.x + v[0] * B.w)}px`, top: `${f1(B.y + v[1] * B.h)}px`, width: `${f1(v[2] * B.w)}px`, height: `${f1(v[3] * B.h)}px` });
    op(view, 1 - smooth(span(p, 0.1, 0.17)));
    const phi = Math.atan2(T.s, T.c);
    put(sat, `translate3d(${f2(T.Q[0])}px,${f2(T.Q[1])}px,0) rotate(${phi.toFixed(5)}rad) scale(${(T.k / ks).toFixed(5)}) translate3d(${f2(-G[0] * ks)}px,${f2(-(G[1] + cfg.PAD) * ks)}px,0)`);
    op(sat, bending ? smooth(span(uRaw, 0.02, 0.3)) * (1 - smooth(span(p, FADE[0], FADE[1]))) : 0);

    // the route line: straight in the strip, then bending into the road where the map camera has it
    const ax = B.x + cfg.mini.from * B.w, bx = B.x + cfg.mini.to * B.w, ly = B.y + cfg.mini.y * B.h;
    for (let j = 0; j < NL; j++) {
      const s = j / (NL - 1);
      let x = lerp(ax, bx, s), y = ly;
      if (bending) { const gp = toScreen(route[j], T); x = lerp(x, gp[0], eL); y = lerp(y, gp[1], eL); }
      line[j][0] = x; line[j][1] = y;
    }
    // as the road is sewn on the cloth, the line gives way behind the needle
    const us = smooth(span(p, SEWR[0], SEWR[1]));
    let pts = line;
    if (us > 0) {
      const f = us * (NL - 1), j0 = Math.min(NL - 2, Math.floor(f)), t = f - j0;
      pts = [[lerp(line[j0][0], line[j0 + 1][0], t), lerp(line[j0][1], line[j0 + 1][1], t)], ...line.slice(j0 + 1)];
    }
    const ld = poly(pts, false);
    attr(lineP, 'd', ld); attr(glowP, 'd', ld);
    const lw = bending ? lerp(2 * sB, 2.5 * ks, eL) : 2 * sB;
    attr(lineP, 'stroke-width', f2(lw)); attr(glowP, 'stroke-width', f2(lw * 3));
    op(lineP, 1 - smooth(span(us, 0.9, 1)));
    op(glowP, smooth(span(uRaw, 0.1, 0.4)) * (1 - us));

    // the container marker: on the dock in the strip, then the road's end, landing on the gate
    const bxm = B.x + cfg.mini.box[0] * B.w, bym = B.y + cfg.mini.box[1] * B.h, end = line[NL - 1];
    const mx = bending ? lerp(bxm, end[0], eL) : bxm, my = bending ? lerp(bym, end[1], eL) : bym;
    const msc = bending ? lerp(sB, 1.5, eL) : sB;
    put(mark, `translate3d(${f2(mx)}px,${f2(my)}px,0) scale(${msc.toFixed(4)})`);
    root.classList.toggle('is-landed', uRaw >= 1);
    // labels stay on screen (phones): the container's to the upper right of the marker, the port's to the left of the
    // line's start or, where there is no room, under it
    put(pinYou, `translate3d(${f2(clamp(mx + 6 + 5 * msc, 8, W - pinYou.offsetWidth - 8))}px,${f2(my - 30)}px,0)`);
    op(pinYou, smooth(span(p, 0.12, 0.17)) * (1 - smooth(span(p, TEXT[0] + 0.03, TEXT[0] + 0.07))));
    const st = line[0];
    const pw = pinPort.offsetWidth, left = st[0] - pw - 10 >= 8;
    put(pinPort, left ? `translate3d(${f2(st[0] - pw - 10)}px,${f2(st[1] - 12)}px,0)` : `translate3d(${f2(clamp(st[0] - pw * 0.3, 8, W - pw - 8))}px,${f2(st[1] + 12)}px,0)`);
    op(pinPort, smooth(span(p, 0.12, 0.17)) * (1 - smooth(span(p, CLOTH[0], CLOTH[0] + 0.04))));

    // 3. the cloth, screened onto the photo with a black panel fading in under it, then on its own
    const uC = smooth(span(p, CLOTH[0], CLOTH[1]));
    op(stage, uC); op(key, uC);
    const screen = p < FADE[1] + 0.01;
    root.classList.toggle('is-screen', screen);
    op(back, screen ? uC : 0);
    vars(root, '--gm-riv', 1 - smooth(span(p, RIV[0], RIV[1])));
    // the container's road: our stitches up to the gate, the needle leading
    const so = (1 - cfg.gFrac * us).toFixed(4);
    if (sewMask.style.strokeDashoffset !== so) sewMask.style.strokeDashoffset = so;
    if (us > 0 && us < 1) {
      const l = us * cfg.gFrac * sewLen, a = probe.getPointAtLength(l), b = probe.getPointAtLength(Math.min(sewLen, l + 0.6));
      attr(needle, 'transform', `translate(${f2(a.x)} ${f2(a.y)}) rotate(${((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI).toFixed(1)})`);
    }
    op(needle, us > 0 && us < 1 ? smooth(span(us, 0, 0.06)) * (1 - smooth(span(us, 0.92, 1))) : 0);

    // 4. the licences
    const ux = smooth(span(p, TEXT[0], TEXT[1]));
    op(text, ux);
    put(text, `translate3d(0,${f2((1 - ux) * 18)}px,0)`);
    if (!sewn && p >= SEW) { sewn = true; root.classList.add('is-sew'); }
  };

  const kick = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };
  new IntersectionObserver(([en]) => { if (en.isIntersecting) kick(); }, { rootMargin: '30% 0px' }).observe(root);
  addEventListener('scroll', kick, { passive: true });
  let rt = 0;
  addEventListener('resize', () => { clearTimeout(rt); rt = window.setTimeout(() => { measure(); p = -1; kick(); }, 120); });
  document.fonts?.ready.then(() => { measure(); p = -1; kick(); });
  measure();
  p = -1;
  kick();
  (window as unknown as { __gm: unknown }).__gm = () => ({ p, pT, M, Bm, Rs, W, H, k0, ks });
}
