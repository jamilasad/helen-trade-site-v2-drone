/*
  stations-3a / -3b / -3c (RouteLights.astro). One camera for every layer: a world in metres around "your gate" (north
  up, y down, measured on the night picture's own projection so everything lines up with it), seen through
  cam = { a: world point, q: the screen point it sits at, zm: screen px per metre, phi: roll }.

  Shared opening (p in TL.open):
    the services road's last frame, held (mirrored live); street lights on (light theme: dusk falls); the drone
    climbs (zm falls on a log scale) and picks up the truck, which comes back into view up the road. The truck shrinks
    to one light; the light runs along the N1 to the Dhaka office (its distance grows with the view, so it stays a
    steady speed on screen) and leaves a trail; the drone rolls from road-aligned to north-up. The road strip slides
    with the truck (its texture re-phased so the ground stays put), so the road never runs out under it.
  Then each variant (TL.out and after): pull out to the whole country and
    follow     the four stations light up;
    corridors  four ways in (sea, air, rail, river) are drawn in turn, each lighting its station, then keep flowing;
    postcards  a tour: the camera visits each station and its photograph opens from the light, then folds to a
               thumbnail on the map; back out to the whole country.
    tour       (3d) its own opening: the scene takes over while the services truck is still in frame (engine overlap),
               from that frame exactly (frozen); the drone locks onto the truck and climbs as it drives on, the
               truck turns into the light. After the office: the light goes on to each station in turn (TOUR) while
               each one's card opens on the right and then folds into its row under "We serve you from ..."; the
               drone follows the flight into Dhaka for the last three, then pulls out; the rows become the table.
    tree       (3e) the same opening, with "We serve you from" coming up big over the light on the road (film title).
               At the office a tree of light grows out to the four stations (BRANCHES; the stations are its leaves)
               while the drone pulls out, the title settles into the heading; the four are circled and pinned (the
               rest of the night dimmed). Then the drone zooms into each station in turn (a smooth zoom-and-pan, hop),
               over the close-up night views, while its card opens on the right and folds into its row (as 3d).
  Ending: licence table and caveat; station marks become buttons that open the station card (photo and licence).
*/
import { initStage, lazyNear, smooth, span, lerp, clamp, type Frame } from './engine';
import { dprFor, onLowFps } from '../../../scripts/dpr';
import { roadCopy, baseState, svcAt, type RoadState } from './road';
import { TRUCK_MID } from '../../../scripts/handoff';
import { addStops } from '../../../scripts/steps';

type LL = [number, number];
type Pt = [number, number];
type Variant = 'follow' | 'corridors' | 'postcards' | 'tour' | 'tree';
interface Proj { lon0: number; lat0: number; kx: number; ky: number; meanLat: number }
interface Cfg { variant: Variant; S: number; PAD: number; P: Proj; gate: LL; office: LL; sites: LL[]; route: LL[]; corr: LL[][] | null; legs: LL[][] | null;
  tree: { branches: LL[][]; tiles: { name: string; n: LL; s: LL }[] } | null }
interface Stn { slug: string; name: string; short: string; place: string; kind: string; mode: string; licence: string; since: string; summary: string }
interface Cam { ax: number; ay: number; qx: number; qy: number; zm: number; phi: number }

const NEAR1_M = 7000, NEAR2_M = 24000, FAR_M = 60000;
const TL = {
  follow: { vh: 7, vhP: 6.5, open: [0.05, 0.42], out: [0.44, 0.58], head: 0.62, note: 0.72, end: 0.75 },
  corridors: { vh: 7.5, vhP: 7, open: [0.05, 0.36], out: [0.38, 0.5], head: 0.68, note: 0.77, end: 0.8 },
  postcards: { vh: 9.5, vhP: 9, open: [0.04, 0.3], out: [0.32, 0.4], head: 0.87, note: 0.93, end: 0.95 },
  tour: { vh: 12, vhP: 11.5, open: [0, 0.26], out: [0.27, 0.345], head: 0.3, note: 0.87, end: 0.9 },
  tree: { vh: 13, vhP: 12.5, open: [0, 0.26], out: [0.262, 0.37], head: 0.3, note: 0.888, end: 0.915 },
} as const;
// 3d: the services road's p when the scene takes over (its truck at the seat, just pulling away)
const TAKE = 0.93;
// 3d: legs start at T0, LG apart, travel for TR of a leg; the last card folds at E0 and the drone is out by E1
const TOUR = { T0: 0.355, LG: 0.11, TR: 0.45, E0: 0.795, E1: 0.855, FOLD: 0.032 };
const FIN = { h: [0.808, 0.828, 0.832, 0.856], r: [0.82, 0.865], l: [0.835, 0.87] };
const tStart = (i: number) => TOUR.T0 + i * TOUR.LG, tArr = (i: number) => tStart(i) + TOUR.TR * TOUR.LG;
const foldAt = (i: number) => (i < 3 ? tStart(i + 1) : TOUR.E0);
const LEG_RGB: [number, number, number][] = [[255, 196, 96], [226, 234, 255], [255, 196, 96], [255, 196, 96]];
const LEG_DASH: (number[] | undefined)[] = [undefined, [7, 7], [5, 4], undefined];
// 3e: title words from R0; the tree grows (GROW, per station) from the office, the drone holds on Dhaka until DT; the
// title docks into the heading over D0-D1; "four customs stations." at W0; circles from RING, pins from PIN0; zoom stops
// from Z0, ZL apart (flying for FLY of a stop); the last card folds at ZE0 and the drone is out by ZE1
const TREE = { R0: 0.105, DT: 0.305, D0: 0.292, D1: 0.352, W0: 0.37, RING: 0.366, PIN0: 0.372, Z0: 0.42, ZL: 0.1, FLY: 0.5, ZE0: 0.82, ZE1: 0.865, FOLD: 0.032 };
const GROW: [number, number][] = [[0.288, 0.362], [0.262, 0.302], [0.262, 0.274], [0.266, 0.298]];
const FIN_T = { h: [0.83, 0.848, 0.852, 0.874], r: [0.84, 0.882], l: [0.852, 0.886] };
const zStart = (i: number) => TREE.Z0 + i * TREE.ZL, zArr = (i: number) => zStart(i) + TREE.FLY * TREE.ZL;
const zFold = (i: number) => (i < 3 ? zStart(i + 1) : TREE.ZE0);
// pins: where each pin's point sits (px from its station) while the view is wide (Dhaka's three fan out to the left)
const MK_D: Pt[] = [[0, 0], [-6, -18], [-44, 0], [-34, 30]];
const MK_P: Pt[] = [[0, 0], [-4, -14], [-30, 0], [-24, 22]];
// close-up view widths (m) per station, wide screens and phones
const VW_D = [21000, 15000, 15000, 13000], VW_P = [12000, 8500, 8500, 7500];
// 3d: the truck's speed (m per unit of p) as the scene takes over, and once it has pulled away
const V0 = 900, VC = 2000;
const TOUR0 = 0.4, STOP = 0.11;                    // postcards: four stops from TOUR0, then back out
const C0 = 0.49, CS = 0.045, CL = 0.07;            // corridors: start, stagger, draw time
const MODE_RGB: [number, number, number][] = [[150, 200, 255], [236, 240, 255], [255, 204, 120], [110, 222, 236]];
// station button offset from its site (px) and anchor (fractions of the button), whole-country view
const TAG_D: [number, number, number, number][] = [[-34, 58, 0.7, 0], [-72, -34, 1, 0.5], [-88, 0, 1, 0.5], [-72, 34, 1, 0.5]];
const TAG_P: [number, number, number, number][] = [[-10, 22, 0.5, 0], [-38, -27, 1, 0.5], [-50, 0, 1, 0.5], [-38, 27, 1, 0.5]];

function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = (r: () => number) => { let u = 0, v = 0; while (u === 0) u = r(); while (v === 0) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

/** a polyline with cumulative lengths */
function poly(pts: Pt[]) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const len = cum[cum.length - 1];
  const at = (d: number): Pt => {
    d = clamp(d, 0, len);
    let i = 1; while (i < cum.length - 1 && cum[i] < d) i++;
    const u = (d - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
    return [lerp(pts[i - 1][0], pts[i][0], u), lerp(pts[i - 1][1], pts[i][1], u)];
  };
  /** the points from the start up to distance d */
  const upto = (d: number): Pt[] => {
    const out: Pt[] = [pts[0]];
    for (let i = 1; i < pts.length; i++) { if (cum[i] >= d) { out.push(at(d)); return out; } out.push(pts[i]); }
    return out;
  };
  const dist = (x: number, y: number) => {
    let m = Infinity;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], dx = bx - ax, dy = by - ay;
      const u = clamp(((x - ax) * dx + (y - ay) * dy) / Math.max(1e-6, dx * dx + dy * dy));
      m = Math.min(m, Math.hypot(x - ax - u * dx, y - ay - u * dy));
    }
    return m;
  };
  return { pts, cum, len, at, upto, dist };
}
type Poly = ReturnType<typeof poly>;

/** camera move from k0 to k1: zoom on a log scale; zooming in, the destination glides into place; zooming out, the
    place left behind drifts away slowly (no swing past either end) */
function fly(k0: Cam, k1: Cam, e: number): Cam {
  const zm = Math.exp(lerp(Math.log(k0.zm), Math.log(k1.zm), e));
  let ax: number, ay: number;
  if (k1.zm >= k0.zm) { const s = ((1 - e) * k0.zm) / zm; ax = k1.ax - s * (k1.ax - k0.ax); ay = k1.ay - s * (k1.ay - k0.ay); }
  else { const s = (e * k1.zm) / zm; ax = k0.ax + s * (k1.ax - k0.ax); ay = k0.ay + s * (k1.ay - k0.ay); }
  return { ax, ay, qx: lerp(k0.qx, k1.qx, e), qy: lerp(k0.qy, k1.qy, e), zm, phi: lerp(k0.phi, k1.phi, e) };
}

/** smooth zoom-and-pan from k0 to k1 (van Wijk and Nuij): over long distances it pulls out on the way and back in.
    vw: the view's width in px (the path is planned in view widths) */
function hop(k0: Cam, k1: Cam, e: number, vw: number): Cam {
  const w0 = vw / k0.zm, w1 = vw / k1.zm, dx = k1.ax - k0.ax, dy = k1.ay - k0.ay, d = Math.hypot(dx, dy), R = Math.SQRT2;
  let u: number, w: number;
  if (d < 1e-3) { u = e; w = w0 * Math.exp(e * Math.log(w1 / w0)); }
  else {
    const b0 = (w1 * w1 - w0 * w0 + 4 * d * d) / (4 * w0 * d), b1 = (w1 * w1 - w0 * w0 - 4 * d * d) / (4 * w1 * d);
    const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1), s = (e * (r1 - r0)) / R, ch = Math.cosh(r0);
    u = (w0 / (2 * d)) * (ch * Math.tanh(R * s + r0) - Math.sinh(r0));
    w = (w0 * ch) / Math.cosh(R * s + r0);
  }
  return { ax: k0.ax + u * dx, ay: k0.ay + u * dy, qx: lerp(k0.qx, k1.qx, e), qy: lerp(k0.qy, k1.qy, e), zm: vw / w, phi: lerp(k0.phi, k1.phi, e) };
}
const invSmooth = (y: number) => { let a = 0, b = 1; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (smooth(m) < y) a = m; else b = m; } return (a + b) / 2; };
const backOut = (x: number) => { const c = 1.6; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };

export function initRouteLights() {
  const root = document.querySelector<HTMLElement>('.rl');
  if (!root) return;
  lazyNear(root);
  const cfg: Cfg = JSON.parse(root.dataset.cfg || '{}');
  const ST: Stn[] = JSON.parse(root.dataset.stations || '[]');
  const V = cfg.variant, tl = TL[V];
  const P = cfg.P;

  // ---- the world: metres around the gate on the night picture's projection ----
  const px = (lat: number, lon: number): Pt => [(lon - P.lon0) * P.kx * cfg.S, ((P.lat0 - lat) * P.ky + cfg.PAD) * cfg.S];
  const [gx, gy] = px(...cfg.gate);
  const M = ((111320 * Math.cos((P.meanLat * Math.PI) / 180)) / (P.kx * cfg.S) + 110900 / (P.ky * cfg.S)) / 2;   // metres per picture px
  const wm = (lat: number, lon: number): Pt => { const [x, y] = px(lat, lon); return [(x - gx) * M, (y - gy) * M]; };
  const fromPx = (x: number, y: number): Pt => [(x - gx) * M, (y - gy) * M];
  const route = poly(cfg.route.map((l) => wm(...l)));
  const office = wm(...cfg.office);
  const sites = cfg.sites.map((l) => wm(...l));
  // the services road at your gate runs along the route's first stretch; the truck drives right, towards Dhaka
  const [r0, r1] = route.pts;
  const RL = Math.hypot(r1[0] - r0[0], r1[1] - r0[1]);
  const DX = (r1[0] - r0[0]) / RL, DY = (r1[1] - r0[1]) / RL;
  const PHI0 = -Math.atan2(DY, DX);
  // country bounds on the picture (bd-map bbox: lon 88.022..92.643, lat 20.739..26.624)
  const [bx0, by0] = px(26.624, 88.022), [bx1, by1] = px(20.739, 92.643);
  const countryC = fromPx((bx0 + bx1) / 2, (by0 + by1) / 2);
  const BW = bx1 - bx0, BH = by1 - by0;
  // 3b: corridors in world metres (the air route is an arc through its middle point)
  const corridors: Poly[] = (cfg.corr ?? []).map((c, i) => {
    const w = c.map((l) => wm(...l));
    if (i !== 1) return poly(w);
    const [a, m, b] = w, pts: Pt[] = [];
    for (let k = 0; k <= 48; k++) { const t = k / 48, u = 1 - t; pts.push([u * u * a[0] + 2 * u * t * m[0] + t * t * b[0], u * u * a[1] + 2 * u * t * m[1] + t * t * b[1]]); }
    return poly(pts);
  });

  // 3d: the tour's legs in world metres (the flight is an arc through its middle point)
  const legs: Poly[] = (cfg.legs ?? []).map((c, i) => {
    const w = c.map((l) => wm(...l));
    if (i !== 1) return poly(w);
    const [a, m, b] = w, pts: Pt[] = [];
    for (let k = 0; k <= 48; k++) { const t = k / 48, u = 1 - t; pts.push([u * u * a[0] + 2 * u * t * m[0] + t * t * b[0], u * u * a[1] + 2 * u * t * m[1] + t * t * b[1]]); }
    return poly(pts);
  });
  const tourAt = (p: number): Pt => {
    let k = 0; for (let i = 1; i < 4; i++) if (p >= tStart(i)) k = i;
    return legs[k].at(smooth(span(p, tStart(k), tArr(k))) * legs[k].len);
  };
  const TM = TRUCK_MID / 10;          // m: the truck's centre ahead of its seat
  // 3e: the tree's branches (smoothed, a little sway) and their twigs; the close-up tiles' corners in world metres
  interface Twig { pl: Poly; w: number; t0: number; dur: number }
  interface Br { pl: Poly; w0: number; twigs: Twig[]; g: [number, number] }
  const chaikin = (pts: Pt[], n: number) => {
    let q = pts;
    for (let k = 0; k < n; k++) {
      const b: Pt[] = [q[0]];
      for (let i = 0; i < q.length - 1; i++) { const [x0, y0] = q[i], [x1, y1] = q[i + 1]; b.push([0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1], [0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1]); }
      b.push(q[q.length - 1]); q = b;
    }
    return q;
  };
  const curve = (a: Pt, dir: number, L: number, bend: number): Poly => {
    const ex = a[0] + Math.cos(dir) * L, ey = a[1] + Math.sin(dir) * L;
    const cx = a[0] + Math.cos(dir) * L * 0.5 - Math.sin(dir) * L * bend, cy = a[1] + Math.sin(dir) * L * 0.5 + Math.cos(dir) * L * bend;
    const pts: Pt[] = [];
    for (let k = 0; k <= 12; k++) { const t = k / 12, v = 1 - t; pts.push([v * v * a[0] + 2 * v * t * cx + t * t * ex, v * v * a[1] + 2 * v * t * cy + t * t * ey]); }
    return poly(pts);
  };
  const branches: Br[] = (cfg.tree?.branches ?? []).map((b, i) => {
    const sm = poly(chaikin(b.map((l) => wm(...l)), 3));
    const n = Math.max(8, Math.min(160, Math.round(sm.len / 400))), r = rng(41 + i * 7);
    const amp = sm.len > 3000 ? Math.min(1600, sm.len * 0.012) : 0, ph = r() * 6, per = 2 + r();
    const pts: Pt[] = [];
    for (let k = 0; k <= n; k++) {
      const s = (k / n) * sm.len, [x, y] = sm.at(s), [x2, y2] = sm.at(Math.min(sm.len, s + 50)), [x1, y1] = sm.at(Math.max(0, s - 50));
      const L = Math.hypot(x2 - x1, y2 - y1) || 1, o = amp * Math.sin((2 * Math.PI * per * s) / sm.len + ph) * Math.sin((Math.PI * s) / sm.len);
      pts.push([x - ((y2 - y1) / L) * o, y + ((x2 - x1) / L) * o]);
    }
    const pl = poly(pts), g = GROW[i];
    const twigs: Twig[] = [];
    const nt = i === 0 ? 15 : i === 2 ? 0 : i === 1 ? 5 : 4;
    const ts = Array.from({ length: nt }, () => 0.14 + r() * 0.72).sort((x, y) => x - y);
    ts.forEach((t, k) => {
      const s = t * pl.len, a0 = pl.at(s), a1 = pl.at(Math.min(pl.len, s + 80));
      const side = k % 2 ? 1 : -1, dir = Math.atan2(a1[1] - a0[1], a1[0] - a0[0]) + side * (0.45 + r() * 0.35);
      const L = pl.len * (i === 0 ? 0.05 + r() * 0.08 : 0.18 + r() * 0.16);
      const tw = curve(a0, dir, L, side * (0.1 + r() * 0.12));
      const t0 = g[0] + (g[1] - g[0]) * invSmooth(t);
      twigs.push({ pl: tw, w: 0.55 * (1 - 0.5 * t), t0, dur: 0.016 });
      if ((i === 0 && L > 9000) || (i !== 0 && L > 2200)) {
        const s2 = tw.len * (0.45 + r() * 0.2), b0 = tw.at(s2), b1 = tw.at(s2 + 50), d2 = Math.atan2(b1[1] - b0[1], b1[0] - b0[0]) - side * (0.5 + r() * 0.3);
        twigs.push({ pl: curve(b0, d2, L * (0.32 + r() * 0.15), -side * 0.12), w: 0.3, t0: t0 + 0.016 * (s2 / tw.len), dur: 0.012 });
      }
    });
    return { pl, w0: i === 0 ? 2.3 : 1.7, twigs, g };
  });
  const tilesW = (cfg.tree?.tiles ?? []).map((t) => { const a = wm(...t.n), b = wm(...t.s); return { a, w: b[0] - a[0] }; });
  const pull = (p: number) => { const a = 0.05, x = clamp(p / a); return V0 * p + (VC - V0) * (a * (x * x * x - (x * x * x * x) / 2) + Math.max(0, p - a)); };

  // ---- elements ----
  const one = <T extends Element = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const all = <T extends Element = HTMLElement>(s: string) => [...root.querySelectorAll<T>(s)];
  const road = roadCopy(one('[data-rc]'));
  const rcRoot = one('[data-rc]'), lampsEl = one('[data-rl-lamps]'), rigEl = one('[data-rc-rig]');
  const roadWrap = one('[data-rl-road]'), dusk = one('[data-rl-dusk]'), vig = one('[data-rl-vig]');
  const sat = one('[data-rl-sat]');
  const near1 = one<HTMLCanvasElement>('[data-rl-near1]'), near2 = one<HTMLCanvasElement>('[data-rl-near2]'), far = one<HTMLCanvasElement>('[data-rl-far]');
  const fx = one<HTMLCanvasElement>('[data-rl-fx]'), g = fx.getContext('2d')!;
  const gateEl = one('[data-rl-gate]'), officeEl = one('[data-rl-office]'), lightEl = one('[data-rl-light]');
  const hud = one('[data-rl-hud]'), altEl = one('[data-rl-alt]'), placeEl = one('[data-rl-place]');
  const pins = all('[data-rl-pin]'), tags = all('[data-rl-tag]'), pcs = all('[data-rl-pc]');
  const leads = all<SVGLineElement>('[data-rl-leads] line');
  const tableEl = one('[data-rl-table]');
  const text = one('.rl__text'), head = one('[data-rl-head]'), note = one('[data-rl-note]'), rows = all('[data-rl-row]');
  const gated = [...all('.rl__text a'), ...tags];
  const sticky = one('[data-st-sticky]');
  const h2El = one('#rl-title'), hfin = root.querySelector<HTMLElement>('[data-rl-hfin]'), htour = root.querySelector<HTMLElement>('[data-rl-htour]');
  const words = all('[data-rl-w]'), lede = one('[data-rl-lede]'), thead = one('[data-rl-thead]');
  const scs = all('[data-rl-sc]'), stack = root.querySelector<HTMLElement>('.rl__stack'), linkEl = root.querySelector<SVGLineElement>('[data-rl-link]');
  // decode the close-up pictures as soon as they load, not on the frame they first show
  all<HTMLImageElement>('[data-rl-tile] img').forEach((im) => im.addEventListener('load', () => { im.decode?.().catch(() => {}); }, { once: true }));
  const tileEls = all('[data-rl-tile]'), spot = root.querySelector<HTMLCanvasElement>('[data-rl-spot]'), sg = spot?.getContext('2d') ?? null;
  const stems = all<SVGLineElement>('[data-rl-stem]'), ccs = all('[data-rl-cc]'), mks = all('[data-rl-mk]');
  const rveb = root.querySelector<HTMLElement>('[data-rl-rveb]'), rvin = root.querySelector<HTMLElement>('[data-rl-rvin]'), rvws = all('[data-rl-rvw]');
  const rvhalo = root.querySelector<HTMLElement>('[data-rl-rvhalo]');
  const rvrule = root.querySelector<HTMLElement>('[data-rl-rvrule]'), hat = root.querySelector<HTMLElement>('[data-rl-hat]');
  const SEQ = V === 'tour' || V === 'tree', isTree = V === 'tree';
  // the card sequence (3d tour, 3e tree): when each station's card opens and folds, and the ending's timings
  const sArr = (i: number) => (isTree ? zArr(i) : tArr(i)), sFold = (i: number) => (isTree ? zFold(i) : foldAt(i));
  const FX = isTree ? FIN_T : FIN, FOLD = isTree ? TREE.FOLD : TOUR.FOLD;

  const cache = new WeakMap<Element, string>();
  const put = (e: Element, v: string) => { if (cache.get(e) !== v) { cache.set(e, v); (e as HTMLElement).style.transform = v; } };
  const op = (e: HTMLElement | SVGElement, v: number) => {
    const s = v.toFixed(3); const d = (e as HTMLElement).dataset;
    if (d.o !== s) { d.o = s; e.style.opacity = s; e.style.visibility = v < 0.002 ? 'hidden' : 'visible'; }
  };
  const vars = (e: HTMLElement, o: Record<string, number>) => { for (const k in o) { const v = o[k].toFixed(3); if (e.dataset[k] !== v) { e.dataset[k] = v; e.style.setProperty(`--${k}`, v); } } };
  const f2 = (n: number) => n.toFixed(2);

  // ---- the light canvases (drawn once per size class) ----
  let drawnFor = 0;
  const near1C = route.at(2500), near2C: Pt = [(Math.min(...route.pts.map((q) => q[0])) + Math.max(...route.pts.map((q) => q[0]))) / 2, (Math.min(...route.pts.map((q) => q[1])) + Math.max(...route.pts.map((q) => q[1]))) / 2];
  const draw = (narrow: boolean) => {
    const N = narrow ? 1536 : 2048;
    if (drawnFor === N) return;
    drawnFor = N;
    const dot = (c: CanvasRenderingContext2D, x: number, y: number, r: number, a: number, warm: number) => {
      const col = warm > 0.5 ? `255,${190 + Math.round(30 * (1 - warm))},${110 + Math.round(40 * (1 - warm))}` : '255,240,220';
      c.fillStyle = `rgba(${col},${(a * 0.22).toFixed(3)})`; c.beginPath(); c.arc(x, y, r * 3.2, 0, 7); c.fill();
      c.fillStyle = `rgba(${col},${a.toFixed(3)})`; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    };
    const setup = (cv: HTMLCanvasElement, size: number, ctr: Pt) => {
      // (round 19: 1536 and 1024 px instead of 2048 and 1536, shown at the same size: soft dots of light lose nothing, and the
      // three take 27 and 12 MB of graphics memory instead of 48 and 27)
      const R = narrow ? 1024 : 1536;
      cv.width = cv.height = R; cv.style.width = cv.style.height = `${N}px`;
      const c = cv.getContext('2d')!; c.scale(R / N, R / N); c.globalCompositeOperation = 'lighter';
      const k = N / size;
      return { c, k, X: (m: number) => (m - ctr[0] + size / 2) * k, Y: (m: number) => (m - ctr[1] + size / 2) * k };
    };
    // lamps along a polyline: both edges, every `step` metres
    const edge = (c: CanvasRenderingContext2D, X: (m: number) => number, Y: (m: number) => number, pl: Poly, step: number, off: number, r: number, a: number) => {
      for (let s = 0, i = 0; s < pl.len; s += step, i++) {
        const [x, y] = pl.at(s), [x2, y2] = pl.at(s + 1);
        const L = Math.hypot(x2 - x, y2 - y) || 1, nx = -(y2 - y) / L, ny = (x2 - x) / L, o = i & 1 ? off : -off * 0.7;
        dot(c, X(x + nx * o), Y(y + ny * o), r, a, 0.9);
      }
    };
    const city = (c: CanvasRenderingContext2D, X: (m: number) => number, Y: (m: number) => number, rad: (m: number) => number, r: () => number, ll: LL, n: number, sp: number, a: number) => {
      const [cx, cy] = wm(...ll);
      const clumps = Math.max(5, Math.round(n / 180));
      for (let q = 0; q < clumps; q++) {
        const g0 = Math.abs(gauss(r)) * 0.9, t0 = r() * 7;
        const qx = cx + Math.cos(t0) * g0 * sp, qy = cy + Math.sin(t0) * g0 * sp * 0.85, qs = sp * (0.12 + r() * 0.22);
        const m = Math.round((n / clumps) * (0.5 + r()));
        for (let i = 0; i < m; i++) dot(c, X(qx + gauss(r) * qs), Y(qy + gauss(r) * qs), rad(14 + r() * 16), a * (0.3 + r() * 0.5) * Math.max(0.2, 1 - g0 / 2.6), 0.55 + r() * 0.45);
      }
    };
    // near 1: 7 km along the road from your gate
    {
      const { c, k, X, Y } = setup(near1, NEAR1_M, near1C);
      const r = rng(7), R = 2.9 * k;
      edge(c, X, Y, route, 34, 8.5, 1.1 * R, 0.85);
      for (let s = 0; s < route.len; s += 3) if (r() < 0.01) { const [x, y] = route.at(s); dot(c, X(x + (r() - 0.5) * 6), Y(y + (r() - 0.5) * 6), 0.9 * R, 0.85, 0.2); }
      // the factory behind your gate: a grid of white yard lights
      for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) if (r() < 0.8) { const lx = 40 + i * 38 + gauss(r) * 5, ly = -80 - j * 42 + gauss(r) * 5; dot(c, X(lx * DX - ly * DY), Y(lx * DY + ly * DX), 1.0 * R, 0.8, 0.1); }
      for (let v = 0; v < 40; v++) {
        const cx = near1C[0] + (r() - 0.5) * NEAR1_M * 0.95, cy = near1C[1] + (r() - 0.5) * NEAR1_M * 0.95;
        if (route.dist(cx, cy) < 150) continue;
        const n = 12 + Math.floor(r() * 50), sp = 40 + r() * 110;
        for (let i = 0; i < n; i++) dot(c, X(cx + gauss(r) * sp), Y(cy + gauss(r) * sp * 0.8), (0.55 + r() * 0.45) * R, 0.35 + r() * 0.55, 0.6 + r() * 0.4);
      }
      for (let i = 0; i < 800; i++) dot(c, X(near1C[0] + (r() - 0.5) * NEAR1_M), Y(near1C[1] + (r() - 0.5) * NEAR1_M), 0.8 * R, 0.2 + r() * 0.4, 0.8);
    }
    // near 2: 24 km over the whole drive into Dhaka
    {
      const { c, k, X, Y } = setup(near2, NEAR2_M, near2C);
      const r = rng(23), rad = (m: number) => Math.max(0.6, m * k);
      edge(c, X, Y, route, 60, 9, rad(10), 0.55);
      const n1e = poly([wm(23.64, 90.58), wm(23.6, 90.65), wm(23.56, 90.72)]);
      edge(c, X, Y, n1e, 70, 9, rad(10), 0.45);
      const side = [poly([wm(23.712, 90.437), wm(23.66, 90.44), wm(23.6, 90.46)]), poly([wm(23.7, 90.48), wm(23.73, 90.5), wm(23.77, 90.52)]), poly([wm(23.668, 90.535), wm(23.62, 90.52), wm(23.6, 90.5)])];
      side.forEach((s) => edge(c, X, Y, s, 90, 7, rad(9), 0.32));
      city(c, X, Y, rad, r, [23.74, 90.41], 5200, 2600, 0.62);     // Motijheel and old Dhaka, at the corner
      city(c, X, Y, rad, r, [23.71, 90.435], 1200, 900, 0.6);      // Jatrabari
      city(c, X, Y, rad, r, [23.62, 90.5], 1300, 1500, 0.55);      // Narayanganj
      city(c, X, Y, rad, r, [23.72, 90.49], 700, 900, 0.5);        // Demra
      city(c, X, Y, rad, r, [23.7, 90.52], 500, 700, 0.5);         // Kanchpur
      for (let v = 0; v < 260; v++) {
        const cx = near2C[0] + (r() - 0.5) * NEAR2_M, cy = near2C[1] + (r() - 0.5) * NEAR2_M;
        if (route.dist(cx, cy) < 260) continue;
        const n = 4 + Math.floor(r() * 22), sp = 60 + r() * 180;
        for (let i = 0; i < n; i++) dot(c, X(cx + gauss(r) * sp), Y(cy + gauss(r) * sp), rad(12), 0.3 + r() * 0.45, 0.75);
      }
    }
    // far: 60 km round your gate
    {
      const { c, k, X, Y } = setup(far, FAR_M, [0, 0]);
      const r = rng(11), rad = (m: number) => Math.max(0.55, m * k);
      const line = (ll: LL[], a: number) => {
        const pl = poly(ll.map((q) => wm(...q)));
        for (let d = 0; d < pl.len; d += 45) { const [x, y] = pl.at(d); dot(c, X(x), Y(y), rad(14), a * (0.7 + r() * 0.3), 0.9); }
      };
      line([[22.8, 91.55], [23.01, 91.4], [23.22, 91.27], [23.45, 91.18], [23.52, 90.93], [23.56, 90.72], [23.64, 90.58], [23.7, 90.48], [23.712, 90.437], [23.73, 90.42]], 0.6);
      line([[23.78, 90.4], [23.95, 90.75], [24.05, 91.1]], 0.42);
      line([[23.62, 90.5], [23.45, 90.6], [23.23, 90.65]], 0.32);
      line([[23.73, 90.42], [23.81, 90.41], [23.89, 90.4], [24.0, 90.42]], 0.4);
      city(c, X, Y, rad, r, [23.76, 90.39], 9000, 5200, 0.7);      // Dhaka
      city(c, X, Y, rad, r, [23.62, 90.5], 1400, 1700, 0.6);       // Narayanganj
      city(c, X, Y, rad, r, [23.7, 90.52], 500, 900, 0.55);        // Kanchpur, Demra
      city(c, X, Y, rad, r, [23.86, 90.27], 1500, 1800, 0.6);      // Savar
      city(c, X, Y, rad, r, [23.97, 90.4], 1800, 2600, 0.6);       // Tongi, Gazipur's edge
      for (let v = 0; v < 950; v++) {
        const cx = (r() - 0.5) * FAR_M, cy = (r() - 0.5) * FAR_M, n = 3 + Math.floor(r() * 18), sp = 120 + r() * 300;
        for (let i = 0; i < n; i++) dot(c, X(cx + gauss(r) * sp), Y(cy + gauss(r) * sp), rad(16), 0.3 + r() * 0.45, 0.8);
      }
    }
  };

  // ---- framing (per size) ----
  let pcSize: Pt[] = [];
  // 3d layout (text-column px): rows' final and stacked tops, card tops and height; tour cameras
  let yF: number[] = [], yC: number[] = [], cardY: number[] = [], cardH = 400, scX = 0, rowC = 52, txo: Pt = [0, 0];
  let camTr: Cam = { ax: 0, ay: 0, qx: 0, qy: 0, zm: 1, phi: 0 }, camD: Cam = camTr, qT: Pt = [0, 0];
  let camDT: Cam = camTr, keys: Cam[] = [], hopW = 700, dock = { tx: 0, ty: 0, s: 1 };
  const measureTour = (W: number, H: number) => {
    rows.forEach((r) => { r.style.transform = ''; cache.delete(r); });
    const sr = sticky.getBoundingClientRect(), tr = text.getBoundingClientRect(), tb = tableEl.getBoundingClientRect();
    txo = [tr.left - sr.left, tr.top - sr.top];
    yF = rows.map((r) => r.getBoundingClientRect().top - tr.top);
    scX = tb.left - tr.left;
    stack?.style.setProperty('--scw', `${tb.width.toFixed(1)}px`);
    if (!narrow) {
      // rows stack under the heading (name line only), the open card below them; sized for the fourth
      const a = rows[0].querySelector('a')!.getBoundingClientRect();
      rowC = Math.round(a.height + 24);
      const r0 = h2El.getBoundingClientRect().bottom - tr.top + 26;
      yC = rows.map((_, i) => r0 + i * rowC);
      cardY = yC.map((y) => y + 8);
      cardH = clamp(H - 18 - txo[1] - cardY[3], 300, 560);
      scs.forEach((c) => { const b = c.querySelector<HTMLElement>('.rl__scbody')!.offsetHeight; c.style.setProperty('--ph', `${Math.max(110, Math.round(cardH - b - 2))}px`); });
    } else {
      // phones: the rows are already short; the card sits just above the table and drops into its row
      yC = yF.slice();
      rowC = yF[1] - yF[0];
      cardH = scs[0]?.offsetHeight ?? 124;
      const top = tb.top - tr.top - cardH - 12;
      cardY = rows.map(() => top);
    }
    void W;
  };
  let narrow = false, dpr = 1, camC: Cam = { ax: 0, ay: 0, qx: 0, qy: 0, zm: 1, phi: 0 }, zmO = 1, qO: Pt = [0, 0], zmStop: number[] = [], qStop: Pt = [0, 0];
  const aO: Pt = isTree ? [office[0], office[1]] : [(office[0]) / 2, (office[1]) / 2];
  const measure = (W: number, H: number) => {
    narrow = W < 900;
    dpr = dprFor(W < 700);
    fx.width = Math.round(W * dpr); fx.height = Math.round(H * dpr);
    let k: number, q: Pt;
    if (narrow) {
      // between the heading and the table (layout positions: transforms don't count)
      const hb = head.offsetTop + head.offsetHeight, tb = tableEl.offsetTop;
      text.style.setProperty('--hb', `${hb}px`); text.style.setProperty('--tb', `${tb}px`);
      const y0 = hb + 10, y1 = Math.max(y0 + 200, tb - 14);
      k = Math.min((W - 24) / BW, (y1 - y0) / BH);
      q = [W / 2, (y0 + y1) / 2];
    } else {
      const x0 = Math.max(24, W * 0.03), x1 = W * 0.52 - 30, y0 = 18, y1 = H - 18;
      k = Math.min((x1 - x0) / BW, (y1 - y0) / BH);
      q = [(x0 + x1) / 2, (y0 + y1) / 2];
    }
    camC = { ax: countryC[0], ay: countryC[1], qx: q[0], qy: q[1], zm: k / M, phi: 0 };
    zmO = W / (narrow ? 21000 : 30000);
    qO = isTree ? [W / 2, H * (narrow ? 0.62 : 0.6)] : [W / 2, H * (narrow ? 0.46 : 0.5)];
    // postcards: each station seen a little closer than the whole country (the night picture stays sharp)
    const zS = camC.zm * (narrow ? 2.3 : 2.7);
    zmStop = [zS, zS, zS, zS];
    qStop = narrow ? [W / 2, H * 0.27] : [W * 0.34, H * 0.52];
    pcSize = pcs.map((e) => [e.offsetWidth, e.offsetHeight]);
    if (SEQ) {
      measureTour(W, H);
      let x0: number, x1: number, y0: number, y1: number;
      if (narrow) { x0 = 12; x1 = W - 12; y0 = head.offsetTop + head.offsetHeight + 8; y1 = Math.max(y0 + 160, txo[1] + cardY[0] - 10); }
      else { x0 = Math.max(24, W * 0.03); x1 = W * 0.52 - 30; y0 = 18; y1 = H - 18; }
      const fit = (cx: number, cy: number, bw: number, bh: number): Cam => ({ ax: cx, ay: cy, qx: (x0 + x1) / 2, qy: (y0 + y1) / 2, zm: Math.min((x1 - x0) / bw, (y1 - y0) / bh), phi: 0 });
      camTr = narrow ? fit(countryC[0], countryC[1], BW * M, BH * M) : camC;
      const cl = [sites[1], sites[2], sites[3], office];
      const xs = cl.map((q) => q[0]), ys = cl.map((q) => q[1]);
      const mnx = Math.min(...xs), mxx = Math.max(...xs), mny = Math.min(...ys), mxy = Math.max(...ys);
      camD = fit((mnx + mxx) / 2, (mny + mxy) / 2, (mxx - mnx) / 0.45, (mxy - mny) / 0.48);
      qT = narrow ? [W * 0.5, H * 0.6] : [W * 0.62, H * 0.6];
      if (isTree) {
        camDT = fit((mnx + mxx) / 2, (mny + mxy) / 2, (mxx - mnx) / 0.5, (mxy - mny) / 0.62);
        const vw = narrow ? VW_P : VW_D;
        // Pangaon sits low in its view (the close-up picture ends a few km south of it)
        keys = sites.map((q, i) => ({ ax: q[0], ay: q[1], qx: (x0 + x1) / 2, qy: lerp(y0, y1, i === 3 ? 0.6 : 0.5), zm: (x1 - x0) / vw[i], phi: 0 }));
        hopW = x1 - x0;
        if (spot) { spot.width = Math.round(W * dpr); spot.height = Math.round(H * dpr); }
        // the film title docks onto the heading's first line: measured untransformed
        if (rvin && hat) {
          rvin.style.transform = ''; cache.delete(rvin);
          const ra = rvin.getBoundingClientRect(), rb = hat.getBoundingClientRect();
          dock = { tx: rb.left - ra.left, ty: rb.top - ra.top, s: parseFloat(getComputedStyle(hat).fontSize) / parseFloat(getComputedStyle(rvin).fontSize) };
        }
      }
    }
  };

  // invert smoothstep (for the moment the light arrives)
  const unsmooth = (y: number) => { let a = 0, b = 1; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (smooth(m) < y) a = m; else b = m; } return (a + b) / 2; };

  // ---- the station card ----
  const wrap = one('[data-rl-cardwrap]'), card = one('#rl-card');
  const cq = <T extends HTMLElement = HTMLElement>(s: string) => card.querySelector<T>(s)!;
  const openers = all('[data-rl-open]');
  let cur = -1, opener: HTMLElement | null = null, y0 = 0;
  const fill = (i: number) => {
    const s = ST[i];
    cq('[data-rl-card-no]').textContent = String(i + 1).padStart(2, '0');
    cq('[data-rl-card-kind]').textContent = `${s.kind}${V === 'corridors' ? ` · by ${s.mode.toLowerCase()}` : ''}`;
    cq('[data-rl-card-name]').textContent = s.name;
    cq('[data-rl-card-place]').textContent = s.place;
    cq('[data-rl-card-lic]').textContent = s.licence;
    cq('[data-rl-card-since]').textContent = s.since;
    cq('[data-rl-card-sum]').textContent = s.summary;
    cq('[data-rl-card-of]').textContent = `${i + 1} / ${ST.length}`;
    cq<HTMLAnchorElement>('[data-rl-card-link]').href = `/where-we-work/${s.slug}/`;
    const b = `/images/stn-${s.slug}`;
    cq('[data-rl-card-avif]').setAttribute('srcset', `${b}-640.avif 640w, ${b}-960.avif 960w`);
    const img = cq<HTMLImageElement>('[data-rl-card-img]');
    img.srcset = `${b}-640.webp 640w, ${b}-960.webp 960w`; img.src = `${b}-960.webp`;
    img.alt = `${s.name}, ${s.place} (illustrative image)`;
  };
  const mark = (i: number) => {
    openers.forEach((o) => o.setAttribute('aria-expanded', String(Number(o.dataset.rlOpen) === i)));
    pins.forEach((p, j) => p.classList.toggle('is-sel', j === i));
  };
  const openCard = (i: number, from: HTMLElement | null) => {
    i = (i + ST.length) % ST.length;
    fill(i); mark(i);
    if (from) opener = from;
    const was = cur >= 0;
    cur = i; y0 = scrollY;
    wrap.hidden = false;
    requestAnimationFrame(() => wrap.classList.add('is-open'));
    if (!was) cq<HTMLButtonElement>('.rl__cardx').focus({ preventScroll: true });
  };
  const closeCard = (refocus = true) => {
    if (cur < 0) return;
    cur = -1; mark(-1);
    wrap.classList.remove('is-open');
    setTimeout(() => { if (cur < 0) wrap.hidden = true; }, 300);
    if (refocus && opener && !opener.hasAttribute('inert')) opener.focus({ preventScroll: true });
  };
  openers.forEach((o) => o.addEventListener('click', () => { const i = Number(o.dataset.rlOpen); if (cur === i) closeCard(); else openCard(i, o); }));
  all('[data-rl-close]').forEach((b) => b.addEventListener('click', () => closeCard()));
  all('[data-rl-step]').forEach((b) => b.addEventListener('click', () => openCard(cur + Number(b.dataset.rlStep), null)));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && cur >= 0) closeCard(); });
  addEventListener('scroll', () => { if (cur >= 0 && Math.abs(scrollY - y0) > 90) closeCard(false); }, { passive: true });
  document.addEventListener('pointerdown', (e) => {
    if (cur < 0) return;
    const t = e.target as Element;
    if (card.contains(t) || t.closest('[data-rl-open]')) return;
    closeCard(false);
  });

  // ---- 3d: the text column during the tour ----
  const tourText = (p: number, W: number) => {
    const [c0, c1] = tl.out;
    text.style.setProperty('--scrim', (isTree ? smooth(span(p, TREE.D0 + 0.01, TREE.D1)) : smooth(span(p, c0, c1))).toFixed(3));
    // the tree: the heading comes up only once the film title has landed on it (they match there to the pixel), so the
    // title never shows twice or jumps the last few px (it used to fade in while the title was still ~50 px short)
    const hT = (isTree ? smooth(span(p, TREE.D1 - 0.001, TREE.D1 + 0.006)) : smooth(span(p, c0 + 0.015, c1))) * (1 - smooth(span(p, FX.h[0], FX.h[1]))), hF = smooth(span(p, FX.h[2], FX.h[3]));
    if (htour) op(htour, hT);
    if (hfin) { op(hfin, hF); put(hfin, `translate3d(0,${f2((1 - hF) * 10)}px,0)`); }
    const wAt = [isTree ? TREE.W0 : c0, sArr(0), sArr(1), sArr(2), sArr(3)];
    words.forEach((w, k) => {
      const wi = k === 0 && !isTree ? 1 : smooth(span(p, wAt[k], wAt[k] + 0.02)), wo = k < 4 ? smooth(span(p, wAt[k + 1], wAt[k + 1] + 0.02)) : 0;
      op(w, wi * (1 - wo));
      put(w, `translate3d(0,${((1 - wi) * 0.6 - wo * 0.6).toFixed(3)}em,0)`);
    });
    const fin = smooth(span(p, FX.r[0], FX.r[1]));
    { const v = fin.toFixed(3); if (text.dataset.fin !== v) { text.dataset.fin = v; text.style.setProperty('--fin', v); } }
    op(lede, smooth(span(p, FX.l[0], FX.l[1])));
    op(thead, smooth(span(p, FX.r[1] - 0.01, FX.r[1] + 0.015)));     // once the rows have settled under it
    op(note, smooth(span(p, tl.note, tl.note + 0.03)));
    rows.forEach((row, i) => {
      const fold = smooth(span(p, sFold(i), sFold(i) + FOLD));
      op(row, smooth(span(fold, 0.35, 0.95)));
      put(row, `translate3d(0,${f2((yC[i] - yF[i]) * (1 - fin))}px,0)`);
    });
    scs.forEach((c, i) => {
      const open = smooth(span(p, sArr(i), sArr(i) + 0.022)), fold = smooth(span(p, sFold(i), sFold(i) + FOLD));
      const o = open * (1 - smooth(span(fold, 0.45, 0.95)));
      op(c, o);
      if (o < 0.002) return;
      if (!narrow) {
        // in from the right; folds up into its row (cut from the bottom) and fades as the row comes
        put(c, `translate3d(${f2(scX + (1 - open) * 28)}px,${f2(cardY[i] + (1 - open) * 10 - fold * 8)}px,0) scale(${(0.97 + 0.03 * open).toFixed(4)})`);
        const cut = (fold * (cardH - rowC)).toFixed(1);
        if (c.dataset.cut !== cut) { c.dataset.cut = cut; c.style.clipPath = `inset(0 0 ${cut}px 0 round 14px)`; }
      } else {
        put(c, `translate3d(${f2(scX)}px,${f2(lerp(cardY[i] + (1 - open) * 14, yC[i] - 8, fold))}px,0) scale(${(lerp(0.97 + 0.03 * open, 0.9, fold)).toFixed(4)})`);
      }
    });
    void W;
  };

  // ---- 3e: the tree of light (fx canvas, screen-blended) ----
  const TREE_RGB = '255,198,108', CORE_RGB = '255,242,212';
  const drawTree = (scr: (x: number, y: number) => Pt, p: number, wall: number) => {
    const k = narrow ? 0.8 : 1;
    const tA = 1 - 0.3 * smooth(span(p, TREE.Z0, TREE.Z0 + 0.03)) + 0.15 * smooth(span(p, TREE.ZE0, TREE.ZE1));
    const run = (pts: Pt[], w: number, a: number) => {
      if (pts.length < 2 || a < 0.003) return;
      g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.strokeStyle = `rgba(${TREE_RGB},${(a * 0.08).toFixed(3)})`; g.lineWidth = w * 5.5; g.stroke();
      g.strokeStyle = `rgba(${TREE_RGB},${(a * 0.26).toFixed(3)})`; g.lineWidth = w * 2.3; g.stroke();
      g.strokeStyle = `rgba(${CORE_RGB},${(a * 0.92).toFixed(3)})`; g.lineWidth = w; g.stroke();
    };
    const part = (pl: Poly, s0: number, s1: number): Pt[] => {
      const out: Pt[] = [scr(...pl.at(s0))];
      for (let i = 1; i < pl.pts.length; i++) if (pl.cum[i] > s0 && pl.cum[i] < s1) out.push(scr(pl.pts[i][0], pl.pts[i][1]));
      out.push(scr(...pl.at(s1)));
      return out;
    };
    let any = false;
    branches.forEach((b) => {
      const e = smooth(span(p, b.g[0], b.g[1]));
      if (e <= 0) return;
      any = true;
      const L = b.pl.len, hd = e * L, w0 = b.w0 * k, CH = 7;
      for (let c = 0; c < CH; c++) {
        const s0 = (c / CH) * L, s1 = Math.min(hd, ((c + 1) / CH) * L);
        if (s0 >= hd) break;
        run(part(b.pl, s0, s1), w0 * (1 - 0.55 * ((c + 0.5) / CH)), tA);
      }
      b.twigs.forEach((t) => {
        const te = smooth(span(p, t.t0, t.t0 + t.dur));
        if (te > 0) run(part(t.pl, 0, te * t.pl.len), Math.max(0.55, w0 * t.w), tA * 0.78);
      });
      if (e < 1) { const [x, y] = scr(...b.pl.at(hd)); glow(x, y, 12 * k, [255, 200, 110], 0.95); }
      else {
        // light keeps flowing out along the grown branch, root to leaf
        const sp = part(b.pl, 0, L);
        let S = 0; const cum = [0];
        for (let i = 1; i < sp.length; i++) { S += Math.hypot(sp[i][0] - sp[i - 1][0], sp[i][1] - sp[i - 1][1]); cum.push(S); }
        if (S > 40) {
          const gap = 90, off = (wall * 38) % gap;
          for (let s = off, i = 1; s < S; s += gap) {
            while (i < cum.length - 1 && cum[i] < s) i++;
            const u = (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
            glow(lerp(sp[i - 1][0], sp[i][0], u), lerp(sp[i - 1][1], sp[i][1], u), 4 * k, [255, 210, 130], 0.5 * tA);
          }
        }
      }
    });
    if (any) { const [x, y] = scr(office[0], office[1]); glow(x, y, 16 * k, [255, 205, 120], 0.55 * tA); }
  };
  let glow: (x: number, y: number, r: number, rgb: [number, number, number], a: number) => void = () => {};

  // ---- 3e: the film title over the climb, then it settles into the heading ----
  const revealText = (p: number) => {
    if (!rvin) return;
    const R = TREE;
    if (rveb) op(rveb, smooth(span(p, R.R0 - 0.012, R.R0 + 0.02)) * (1 - smooth(span(p, R.D0, R.D0 + 0.025))));
    rvws.forEach((w, k) => {
      const e = smooth(span(p, R.R0 + k * 0.017, R.R0 + k * 0.017 + 0.042));
      op(w, e);
      put(w, `translate3d(0,${((1 - e) * 0.3).toFixed(3)}em,0) scale(${(1 + (1 - e) * 0.16).toFixed(4)})`);
      const b = ((1 - e) * 16).toFixed(1);
      if (w.dataset.b !== b) { w.dataset.b = b; w.style.filter = +b > 0.05 ? `blur(${b}px)` : 'none'; }
    });
    if (rvrule) {
      const ru = smooth(span(p, R.R0 + 0.065, R.R0 + 0.115));
      op(rvrule, ru * (1 - smooth(span(p, R.D0, R.D0 + 0.025))));
      put(rvrule, `scaleX(${ru.toFixed(3)})`);
    }
    const e = smooth(span(p, R.D0, R.D1));
    if (rvhalo) op(rvhalo, smooth(span(p, R.R0, R.R0 + 0.05)) * (1 - smooth(span(p, R.D0, R.D0 + 0.03))));
    put(rvin, `translate3d(${f2(dock.tx * e)}px,${f2(dock.ty * e)}px,0) scale(${(1 + (dock.s - 1) * e).toFixed(4)})`);
    op(rvin, 1 - smooth(span(p, R.D1 + 0.005, R.D1 + 0.012)));                // gone once the heading is fully up under it
  };

  // ---- per frame ----
  let lastPlace = '', lastAlt = '', ended = false;
  let frozen: (RoadState & { W: number; H: number }) | null = null;
  const apply = ({ p, W, H, join, wall }: Frame) => {
    draw(narrow);
    let base = baseState(join, W, H);
    if (SEQ) {
      // the services frame as it was when the scene took over (or as it would be), held from then on
      if (p <= 0.0004 && join.on && join.live) frozen = { ...base, W, H };
      else if (!frozen || frozen.W !== W || frozen.H !== H) frozen = { ...svcAt(W, H, TAKE), W, H };
      base = frozen;
    }
    const dark = document.documentElement.dataset.theme === 'dark';
    const zm0 = base.z * 10, d0 = base.rigX / 10;
    const rO = zm0 / zmO;
    const [o0, o1] = tl.open, [c0, c1] = tl.out;

    // opening: climb, pick up the truck, follow the light to the office
    const uo = smooth(span(p, o0, o1));
    const zmA = Math.exp(lerp(Math.log(zm0), Math.log(zmO), uo));
    const rA = zm0 / zmA;
    const gArr = 0.9 * rO;
    const pArrive = o0 + (o1 - o0) * unsmooth(Math.log(gArr) / Math.log(rO));
    const phiA = PHI0 * (1 - smooth(span(Math.log(rA), Math.log(30), Math.log(rO * 0.7))));
    let d: number, lw: Pt, cam: Cam;
    if (SEQ) {
      // the truck keeps driving from the frame it was taken over in; the drone is locked on from the first frame (the
      // truck holds its place on screen and the road streams by) and drifts it to the middle as it climbs
      const dP = pull(p);
      d = d0 + dP + (route.len - d0 - dP) * Math.pow(clamp((rA - 1) / (gArr - 1)), 1.15);
      lw = route.at(Math.min(route.len, d + TM * (1 - smooth(span(Math.log(rA), Math.log(10), Math.log(30))))));
      const qs0: Pt = [base.x + (base.rigX + TRUCK_MID) * base.z, base.y + base.rigY * base.z];
      const e1 = smooth(span(p, 0, 0.075)), e2 = smooth(span(p, 0.07, 0.17)), fS = smooth(span(p, o1 - 0.1, o1));
      const qx = lerp(lerp(qs0[0], qT[0], e1), qO[0], e2), qy = lerp(lerp(qs0[1], qT[1], e1), qO[1], e2);
      cam = { ax: lerp(lw[0], aO[0], fS), ay: lerp(lw[1], aO[1], fS), qx, qy, zm: zmA, phi: phiA };
    } else {
      const gq = Math.pow(clamp((rA - 1) / (gArr - 1)), 1.3);
      d = d0 + (route.len - d0) * gq;
      lw = route.at(d);
      const fF = smooth(span(p, o0 + 0.01, o0 + 0.13)), fS = smooth(span(p, o1 - 0.12, o1));
      const ax = lerp(lerp(0, lw[0], fF), aO[0], fS), ay = lerp(lerp(0, lw[1], fF), aO[1], fS);
      cam = { ax, ay, qx: lerp(base.x, qO[0], fF), qy: lerp(base.y, qO[1], fF), zm: zmA, phi: phiA };
    }
    const camO: Cam = { ax: aO[0], ay: aO[1], qx: qO[0], qy: qO[1], zm: zmO, phi: 0 };
    if (p > c0) cam = fly(camO, V === 'tour' ? camTr : camC, smooth(span(p, c0, c1)));
    // 3d: the country for the first leg, into Dhaka with the flight, back out at the end
    if (V === 'tour' && p > c1) {
      if (p < tStart(1)) cam = camTr;
      else if (p < TOUR.E0) cam = fly(camTr, camD, smooth(span(p, tStart(1), tArr(1) + 0.012)));
      else cam = fly(camD, camC, smooth(span(p, TOUR.E0, TOUR.E1)));
    }
    // 3e: hold on Dhaka while its three branches grow, out to the country with the long one, then each station close up
    let stop = -1;
    if (isTree && p > c0) {
      if (p < TREE.DT) cam = fly(camO, camDT, smooth(span(p, c0, TREE.DT)));
      else if (p < TREE.Z0) cam = fly(camDT, camTr, smooth(span(p, TREE.DT, c1)));
      else if (p < TREE.ZE0) {
        stop = Math.min(3, Math.floor((p - TREE.Z0) / TREE.ZL));
        cam = hop(stop ? keys[stop - 1] : camTr, keys[stop], smooth(span(p, zStart(stop), zArr(stop))), hopW);
      } else cam = hop(keys[3], camTr, smooth(span(p, TREE.ZE0, TREE.ZE1)), hopW);
    }
    // postcards: the tour
    let tourI = -1;
    if (V === 'postcards' && p > TOUR0) {
      const key = (i: number): Cam => (i < 0 || i > 3 ? camC : { ax: sites[i][0], ay: sites[i][1], qx: qStop[0], qy: qStop[1], zm: zmStop[i], phi: 0 });
      const end = TOUR0 + 4 * STOP;
      if (p < end) {
        const i = Math.min(3, Math.floor((p - TOUR0) / STOP)), w0 = TOUR0 + i * STOP;
        cam = fly(key(i - 1), key(i), smooth(span(p, w0, w0 + 0.42 * STOP)));
        tourI = i;
      } else cam = fly(key(3), camC, smooth(span(p, end, end + 0.06)));
    }
    const { zm, phi } = cam;
    const ratio = zm0 / zm, lr = Math.log(ratio);
    const lin = (a: number, b: number) => smooth(span(lr, Math.log(a), Math.log(b)));
    const cs = Math.cos(phi), sn = Math.sin(phi), rot = ((phi * 180) / Math.PI).toFixed(3);
    const scr = (wx: number, wy: number): Pt => { const dx = wx - cam.ax, dy = wy - cam.ay; return [cam.qx + zm * (dx * cs - dy * sn), cam.qy + zm * (dx * sn + dy * cs)]; };
    const opening = V === 'postcards' ? 1 - smooth(span(p, c1, c1 + 0.03)) : 1;    // the drive's canvases only until the tour

    // the road: its strip slides with the truck, re-phased so the ground stays put; lamps re-phased the same way
    const roadOp = 1 - lin(12, 60);
    if (roadOp > 0.002) {
      const s = Math.max(0, d - d0);
      const [ox, oy] = scr(s * DX, s * DY);
      road.set({ x: ox, y: oy, z: zm / 10, shift: base.shift + s * 10, rigX: base.rigX, rigY: base.rigY }, ((phi - PHI0) * 180) / Math.PI);
      put(lampsEl, `translate3d(${f2(-((s * 10) % 760))}px,0,0)`);
    }
    op(roadWrap, roadOp);
    const T3 = V === 'tour';
    rcRoot.style.setProperty('--lamp', ((SEQ ? lin(1.3, 4) : smooth(span(p, 0.015, 0.09))) * (1 - lin(30, 90))).toFixed(3));
    op(dusk, (SEQ ? lin(1.4, 16) : smooth(span(p, 0.01, 0.12))) * (dark ? 0.35 : 0.72));
    const truckOn = 1 - (SEQ ? lin(10, 24) : lin(10, 22));
    { const v = truckOn.toFixed(3); if (rigEl.dataset.o !== v) { rigEl.dataset.o = v; rigEl.style.opacity = v; } }

    // the light canvases and the night picture, all from the same camera
    const place = (cv: HTMLCanvasElement, size: number, ctr: Pt, o: number) => {
      if (o > 0.002) { const [x, y] = scr(ctr[0], ctr[1]), n = drawnFor, s = (zm * size) / n; put(cv, `translate3d(${f2(x)}px,${f2(y)}px,0) rotate(${rot}deg) scale(${s.toPrecision(5)}) translate(${-n / 2}px,${-n / 2}px)`); }
      op(cv, o);
    };
    place(near1, NEAR1_M, near1C, lin(14, 36) * (1 - lin(80, 140)) * opening);
    place(near2, NEAR2_M, near2C, lin(80, 140) * (1 - lin(330, 800)) * opening);
    place(far, FAR_M, [0, 0], lin(200, 480) * (1 - lin(3600, 9000)));
    // 3e: zoomed well in, the close-up pictures take over from the night picture
    const lnz = Math.log(zm / camTr.zm);
    const tileO = isTree ? smooth(span(lnz, Math.log(2.6), Math.log(6))) * smooth(span(p, c0 - 0.012, c0 + 0.02)) : 0;
    let sO = Math.max(lin(1500, 5200), T3 && p > tStart(1) ? 0.12 * smooth(span(p, tStart(1), tArr(1))) : 0);
    if (isTree && p > c0) sO = Math.max(sO, 1 - smooth(span(lnz, Math.log(2.2), Math.log(5))));
    tileEls.forEach((el, k) => {
      const tw = tilesW[k];
      if (tileO > 0.002 && tw) { const [x, y] = scr(tw.a[0], tw.a[1]); put(el, `translate3d(${f2(x)}px,${f2(y)}px,0) rotate(${rot}deg) scale(${((zm * tw.w) / 1024).toPrecision(5)})`); }
      op(el, tileO);
    });
    vars(sat, { border: lin(5000, 12000) });
    if (sO > 0.002) { const [x, y] = scr(0, 0); put(sat, `translate3d(${f2(x)}px,${f2(y)}px,0) rotate(${rot}deg) scale(${(zm * M).toPrecision(5)}) translate(${-gx}px,${-gy}px)`); }
    op(sat, sO);
    op(vig, lin(6, 30) * (1 - 0.6 * smooth(span(p, c0, c1))));

    // fx: the trail behind the light, and (3b) the corridors
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'round'; g.lineJoin = 'round';
    const stroke = (pts: Pt[], rgb: [number, number, number], a: number, w: number, dash?: number[]) => {
      if (pts.length < 2 || a < 0.003) return;
      g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.setLineDash(dash ?? []);
      [[w * 5, 0.1], [w * 2.2, 0.28], [w, 0.95]].forEach(([lw, la]) => { g.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${(a * la).toFixed(3)})`; g.lineWidth = lw; g.stroke(); });
      g.setLineDash([]);
    };
    const glowF = (x: number, y: number, r: number, rgb: [number, number, number], a: number) => {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(255,252,240,${a.toFixed(3)})`); gr.addColorStop(0.25, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${(a * 0.6).toFixed(3)})`); gr.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    };
    glow = glowF;
    const trailA = lin(9, 20) * (V === 'postcards' ? 1 - 0.5 * smooth(span(p, TOUR0, TOUR0 + 0.05)) : T3 ? 1 - 0.35 * smooth(span(p, TOUR.T0, TOUR.T0 + 0.05)) : isTree ? 1 - 0.85 * smooth(span(p, c0 + 0.02, c0 + 0.08)) : 1);
    stroke(route.upto(d).map(([x, y]) => scr(x, y)), [255, 196, 96], trailA, narrow ? 1.4 : 1.7);
    // 3d: the legs travelled so far
    if (T3 && p > TOUR.T0) {
      for (let k = 0; k < 4 && p > tStart(k); k++) {
        const e = smooth(span(p, tStart(k), tArr(k)));
        stroke(legs[k].upto(e * legs[k].len).map(([x, y]) => scr(x, y)), LEG_RGB[k], 0.8, narrow ? 1.3 : 1.6, LEG_DASH[k]);
      }
    }

    // 3e: the tree of light, out from the office
    if (isTree) drawTree(scr, p, wall);

    // the light itself, which settles into the office mark when it arrives
    let lightO = (SEQ ? lin(5, 15) : lin(8, 18)) * (1 - smooth(span(p, pArrive, pArrive + 0.04)));
    let lp = lw;
    if (T3 && p > TOUR.T0 - 0.015) {
      lp = tourAt(p);
      lightO = Math.max(lightO, smooth(span(p, TOUR.T0 - 0.015, TOUR.T0)) * (1 - smooth(span(p, tArr(3) + 0.01, tArr(3) + 0.035))));
    }
    { const [x, y] = scr(lp[0], lp[1]); put(lightEl, `translate3d(${f2(x)}px,${f2(y)}px,0)`); op(lightEl, lightO); }
    // 3d: the truck's lights swell as it turns into the light, then settle
    if (SEQ) vars(lightEl, { ls: 0.6 + 0.8 * lin(5, 15) - 0.4 * lin(15, 45) });
    const arr = span(p, pArrive - 0.005, pArrive + 0.06);
    { const [x, y] = scr(office[0], office[1]); put(officeEl, `translate3d(${f2(x)}px,${f2(y)}px,0)`); op(officeEl, smooth(span(p, pArrive - 0.01, pArrive + 0.02)) * (V === 'postcards' ? 1 - 0.6 * smooth(span(p, TOUR0, TOUR0 + 0.04)) : T3 ? 1 - 0.5 * smooth(span(p, tStart(1), tArr(1))) : isTree ? 1 - 0.35 * smooth(span(p, TREE.D0, TREE.D1)) : 1)); vars(officeEl, { ring: 1 + 4 * arr, ringo: arr > 0 && arr < 1 ? 1 - arr : 0, lbl: isTree ? 1 - smooth(span(p, c0 + 0.03, c0 + 0.06)) : 1 }); }
    { const [x, y] = scr(0, 0); put(gateEl, `translate3d(${f2(x)}px,${f2(y)}px,0)`); op(gateEl, (SEQ ? lin(3, 6) : smooth(span(p, 0.1, 0.16))) * (1 - smooth(span(p, o1 - 0.06, o1)))); }

    // stations: when each lights up (and its button shows)
    const lit: number[] = [], tagO: number[] = [];
    if (V === 'follow') {
      const i0 = c1 - 0.03;
      for (let i = 0; i < 4; i++) { lit.push(span(p, i0 + i * 0.025, i0 + 0.045 + i * 0.025)); tagO.push(smooth(span(p, i0 + 0.02 + i * 0.025, i0 + 0.05 + i * 0.025))); }
    } else if (V === 'corridors') {
      corridors.forEach((cp, i) => {
        const a0 = C0 + i * CS, h = smooth(span(p, a0, a0 + CL));
        const arrive = a0 + CL;
        lit.push(span(p, arrive - 0.005, arrive + 0.04)); tagO.push(smooth(span(p, arrive, arrive + 0.03)));
        if (h <= 0) return;
        const hd = cp.len * h, sp = cp.upto(hd).map(([x, y]) => scr(x, y));
        const rgb = MODE_RGB[i];
        stroke(sp, rgb, 0.55, narrow ? 1 : 1.2, i === 2 ? [5, 4] : undefined);
        // packets flowing towards the station along the drawn part (screen spacing, slow)
        let L = 0; const seg: number[] = [0];
        for (let k = 1; k < sp.length; k++) { L += Math.hypot(sp[k][0] - sp[k - 1][0], sp[k][1] - sp[k - 1][1]); seg.push(L); }
        const gap = 30, off = (wall * (i === 1 ? 46 : 24)) % gap;
        for (let s = off, k = 1; s < L; s += gap) {
          while (k < seg.length - 1 && seg[k] < s) k++;
          const u = (s - seg[k - 1]) / Math.max(1e-6, seg[k] - seg[k - 1]);
          glow(lerp(sp[k - 1][0], sp[k][0], u), lerp(sp[k - 1][1], sp[k][1], u), narrow ? 4 : 5, rgb, 0.55);
        }
        if (h < 1) { const [x, y] = sp[sp.length - 1]; glow(x, y, narrow ? 12 : 16, rgb, 0.95); }
      });
    } else if (isTree) {
      for (let i = 0; i < 4; i++) {
        lit.push(span(p, GROW[i][1] - 0.004, GROW[i][1] + 0.04));
        tagO.push(smooth(span(p, TREE.ZE1 - 0.015 + i * 0.008, TREE.ZE1 + 0.015 + i * 0.008)));
      }
    } else if (T3) {
      for (let i = 0; i < 4; i++) {
        lit.push(span(p, tArr(i) - 0.004, tArr(i) + 0.04));
        tagO.push(smooth(span(p, TOUR.E1 - 0.015 + i * 0.008, TOUR.E1 + 0.015 + i * 0.008)));
      }
    } else {
      for (let i = 0; i < 4; i++) {
        const w0 = TOUR0 + i * STOP;
        lit.push(smooth(span(p, c1 - 0.02, c1 + 0.02)) * 0.85 + 0.15 * span(p, w0 + 0.2 * STOP, w0 + 0.4 * STOP));
        tagO.push(smooth(span(p, w0 + 0.9 * STOP, w0 + 1.06 * STOP)));
      }
    }
    const T = narrow ? TAG_P : TAG_D;
    const tourTags = V === 'postcards' && p < TOUR0 + 4 * STOP;
    pins.forEach((pin, i) => {
      const [x, y] = scr(sites[i][0], sites[i][1]);
      const l = lit[i];
      op(pin, Math.max(smooth(clamp(l * 3)), T3 ? 0.3 * smooth(span(p, c1 - 0.03, c1)) : 0));
      put(pin, `translate3d(${f2(x)}px,${f2(y)}px,0)`);
      vars(pin, { flare: V === 'postcards' ? 1 : 1 + 1.6 * Math.sin(Math.PI * clamp(l)), ring: 1 + 4.5 * l, ringo: l > 0 && l < 1 ? (1 - l) * 0.9 : 0 });
      const [ox, oy, axn, ayn] = T[i];
      const to = tagO[i];
      // during the tour, a folded postcard's button sits by its site; at the end they all fan out as in 3a
      op(tags[i], to);
      put(tags[i], `translate3d(${f2(x + ox)}px,${f2(y + oy)}px,0) translate(${-axn * 100}%,${-ayn * 100}%)`);
      const ln = leads[i];
      if (ln) {
        const v = `${f2(x)},${f2(y)},${f2(x + ox * 0.9)},${f2(y + oy * 0.9)}`;
        if (ln.dataset.v !== v) { ln.dataset.v = v; const [a1, b1, a2, b2] = v.split(','); ln.setAttribute('x1', a1); ln.setAttribute('y1', b1); ln.setAttribute('x2', a2); ln.setAttribute('y2', b2); }
        op(ln, to * (tourTags && i === tourI ? 0 : 1));
      }
      // postcards open from the light, then fold back to the site
      const pc = pcs[i];
      if (pc) {
        const w0 = TOUR0 + i * STOP;
        const o = smooth(span(p, w0 + 0.24 * STOP, w0 + 0.4 * STOP)) * (1 - smooth(span(p, w0 + 0.84 * STOP, w0 + 1.0 * STOP)));
        op(pc, o);
        if (o > 0.002) {
          const [cw, ch] = pcSize[i] ?? [280, 260];
          let lx: number, ly: number;
          if (narrow) { lx = clamp(x - cw / 2, 12, W - cw - 12); ly = y + 30; }
          else { lx = x + 54; ly = y - ch * 0.55; }
          pc.style.transformOrigin = `${f2(x - lx)}px ${f2(y - ly)}px`;
          put(pc, `translate3d(${f2(lx)}px,${f2(ly)}px,0) scale(${(0.25 + 0.75 * o).toFixed(3)})`);
        }
      }
    });

    // 3e: the four circled and pinned; the rest of the night dimmed so they stand out
    if (isTree) {
      const fan = 1 - smooth(span(lnz, Math.log(1.8), Math.log(5))), MK = narrow ? MK_P : MK_D;
      const zf = smooth(span(lnz, Math.log(5), Math.log(14)));
      const gone = 1 - smooth(span(p, TREE.ZE1 - 0.01, TREE.ZE1 + 0.015));
      const holes: [number, number, number][] = [];
      for (let i = 0; i < 4; i++) {
        const [x, y] = scr(sites[i][0], sites[i][1]);
        const cur = stop === i || (stop < 0 && p > TREE.ZE0 && i === 3 && zf > 0.5);
        const emph = stop >= 0 || (p > TREE.ZE0 && zf > 0.02) ? (cur ? 1 : 0) : 0.5;
        // circle: drawn round the station, smaller while Dhaka's three sit close together
        const ce = smooth(span(p, TREE.RING + i * 0.005, TREE.RING + i * 0.005 + 0.024));
        const cc = ccs[i];
        if (cc) {
          op(cc, ce * (stop >= 0 && !cur ? 0.55 : 1));
          put(cc, `translate3d(${f2(x)}px,${f2(y)}px,0)`);
          vars(cc, { cd: 100 * (1 - ce), cs: (i > 0 ? lerp(0.62, 1, 1 - fan) : 1) * (1 + 0.35 * zf * (cur ? 1 : 0)) * (1 + 0.04 * Math.sin(wall * 2.1 + i)) });
        }
        // pin: drops in, its point on the station (or at the end of a short stem while the view is wide)
        const de = span(p, TREE.PIN0 + i * 0.006, TREE.PIN0 + i * 0.006 + 0.022);
        const [ox, oy] = MK[i], tx = x + ox * fan, ty = y + oy * fan;
        const mo = smooth(de) * gone * (stop >= 0 && !cur ? 0.6 : 1);
        const mk = mks[i];
        if (mk) {
          op(mk, mo);
          put(mk, `translate3d(${f2(tx)}px,${f2(ty - (1 - backOut(clamp(de))) * 30)}px,0)`);
          vars(mk, { ms: (narrow ? 0.82 : 1) * (stop >= 0 ? (cur ? 1.15 : 0.85) : 1) });
        }
        const st = stems[i];
        if (st) {
          const v = `${f2(x)},${f2(y)},${f2(tx)},${f2(ty)}`;
          if (st.dataset.v !== v) { st.dataset.v = v; const [a1, b1, a2, b2] = v.split(','); st.setAttribute('x1', a1); st.setAttribute('y1', b1); st.setAttribute('x2', a2); st.setAttribute('y2', b2); }
          op(st, mo * fan * (i > 0 ? 1 : 0));
        }
        holes.push([x, y, lerp(narrow ? 26 : 36, narrow ? 120 : 190, zf) * (0.5 + 0.5 * Math.max(emph, 1 - zf))]);
      }
      const dimA = 0.42 * smooth(span(p, TREE.RING - 0.004, TREE.RING + 0.026)) * (1 - 0.4 * smooth(span(p, TREE.Z0, TREE.Z0 + 0.03)));
      if (sg && spot) {
        sg.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (dimA > 0.003 || spot.dataset.on === '1') { sg.globalCompositeOperation = 'source-over'; sg.clearRect(0, 0, W, H); spot.dataset.on = '0'; }
        if (dimA > 0.003) {
          spot.dataset.on = '1';
          sg.fillStyle = `rgba(1,3,6,${dimA.toFixed(3)})`; sg.fillRect(0, 0, W, H);
          sg.globalCompositeOperation = 'destination-out';
          holes.forEach(([x, y, r]) => {
            const gr = sg.createRadialGradient(x, y, 0, x, y, r);
            gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.8)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
            sg.fillStyle = gr; sg.beginPath(); sg.arc(x, y, r, 0, 7); sg.fill();
          });
          sg.globalCompositeOperation = 'source-over';
        }
      }
    }

    // HUD
    op(hud, smooth(span(p, 0.035, 0.08)) * (1 - smooth(span(p, tl.head - 0.04, tl.head))));
    const altM = 89 * Math.pow(ratio, 0.93);
    const a = altM < 1000 ? `${Math.round(altM)} m` : altM < 10000 ? `${(altM / 1000).toFixed(1)} km` : `${Math.round(altM / 1000)} km`;
    if (a !== lastAlt) { lastAlt = a; altEl.textContent = a; }
    let pl: string;
    if (tourI >= 0) pl = ST[tourI].short;
    else if (p > c0 + 0.02) pl = 'Bangladesh at night';
    else if (p > pArrive - 0.005) pl = narrow ? 'Dhaka office' : 'Dhaka office · South Kamalapur';
    else pl = rA < 8 ? 'On the road · your gate' : rA < 140 ? 'N1 · Kanchpur' : 'Jatrabari · Dhaka';
    if (pl !== lastPlace) { lastPlace = pl; placeEl.textContent = pl; }

    if (SEQ) { tourText(p, W); if (isTree) revealText(p); }
    else {
    // the table over the dark
    const sc = smooth(span(p, tl.head - 0.04, tl.head + 0.04));
    text.style.setProperty('--scrim', sc.toFixed(3));
    const h = smooth(span(p, tl.head - 0.02, tl.head + 0.04));
    op(head, h); put(head, `translate3d(0,${f2((1 - h) * 14)}px,0)`);
    rows.forEach((row, i) => { const r = smooth(span(p, tl.head + 0.01 + i * 0.02, tl.head + 0.06 + i * 0.02)); op(row, r); put(row, `translate3d(0,${f2((1 - r) * 10)}px,0)`); });
    op(note, smooth(span(p, tl.note, tl.note + 0.04)));
    }
    // 3d: a line from the station just reached to its card (wide screens)
    if (linkEl) {
      let k = -1, lo = 0;
      for (let i = 0; i < 4; i++) { const o = smooth(span(p, sArr(i) + 0.01, sArr(i) + 0.03)) * (1 - smooth(span(p, sFold(i), sFold(i) + 0.012))); if (o > lo) { lo = o; k = i; } }
      if (k >= 0 && !narrow) {
        const [x, y] = scr(sites[k][0], sites[k][1]), cx = txo[0] + scX - 6, cy = txo[1] + cardY[k] + cardH * 0.3;
        const L = Math.hypot(cx - x, cy - y) || 1, x1 = x + ((cx - x) / L) * 14, y1 = y + ((cy - y) / L) * 14;
        linkEl.setAttribute('x1', f2(x1)); linkEl.setAttribute('y1', f2(y1)); linkEl.setAttribute('x2', f2(cx)); linkEl.setAttribute('y2', f2(cy));
      }
      op(linkEl, narrow ? 0 : lo * 0.9);
    }
    const end = p > tl.end;
    if (end !== ended) {
      ended = end;
      root.classList.toggle('is-end', end);
      gated.forEach((el) => el.toggleAttribute('inert', !end));
      if (!end) closeCard(false);
    }
  };
  gated.forEach((el) => el.toggleAttribute('inert', true));
  const stage = initStage(root, { vh: tl.vh, vhPhone: tl.vhP, pace: 0.2, apply, measure,
    ...(SEQ ? { fade: 200, overlap: (r: number) => 200 + (1 - TAKE) * r } : {}) });
  if (!stage) gated.forEach((el) => el.removeAttribute('inert'));
  else { document.fonts?.ready.then(() => stage.remeasure()); onLowFps(() => stage.remeasure()); }
  /* the page's steps (steps.ts), the light tree only: from the services road's last card one long glide climbs to the
     Dhaka glow and the film title (S4); then the country with its four stations (S5); then each station's card in
     turn (mid-hold, after its flight); then all four with the table, the chapter's overview.
     Round 14: the overview rests at the very end of the pinned stretch (the scene is done at 0.915). It used to rest at
     0.925, and the 870 px left over scrolled by with nothing moving: the page felt stuck. And one push from there
     glides on to the next section, like every other step */
  if (stage && isTree) addStops('stations', () => [
    { y: stage.yAt(0.258), dur: 4.4 },
    { y: stage.yAt(0.405), dur: 2.4 },
    ...[0, 1, 2, 3].map((i) => ({ y: stage.yAt(zArr(i) + 0.028) })),
    { y: stage.yAt(1) - 1, ch: 'stations', dur: 2.6 },
  ], { el: root, ready: () => root.classList.contains('is-near') && all<HTMLImageElement>('.rl__satimg, .rl__tile img').every((im) => im.complete) });
  if (stage && isTree) addStops('after', () => {
    const hd = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0, st = root.querySelector<HTMLElement>('.rl__sticky');
    const top = st ? parseFloat(getComputedStyle(st).top) || 0 : hd;
    return [{ y: scrollY + root.getBoundingClientRect().bottom - top, dur: 1.5, out: true }];
  });
}
