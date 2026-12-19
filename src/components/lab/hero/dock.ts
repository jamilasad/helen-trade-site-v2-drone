/*
  Hero lab, variants 7 to 9: "Descent to the dock". One straight-down camera falls from high over the coast to a
  hundred-odd metres over a berth at the container terminal, through a stack of aligned photographs, each about three
  or four times closer than the one under it. Each closer photograph fades in, with feathered edges, as the one under
  it runs out of detail, so the zoom stays sharp all the way down to the quay. The camera hovers a little once landed.
  Three stacks:
    ESTUARY  (8 Survey, 9 Reveal) the first take: an estuary, a terminal, a berth (2.9 m per world px).
    MAP      (7 Touchdown) the same Chattogram as COAST, real rather than painted: four layers (5.2 m per world px)
             baked from OpenStreetMap, by day blended with Copernicus Sentinel-2 imagery (15 Nov 2025): the opening
             layer is the satellite view sharpened by the render, the closer ones the render in the satellite's colours;
             at night the same layers relit (moonlit ground, the night bake's lamps, windows and floodlights),
             with the terminal around the landing drawn live in 3D over it (berth.ts, through `live`). `art` can swap
             in drawn ships and clouds; 7 no longer does (they looked like toys) and flies with hero-1's photographs.
    COAST    (kept, unused) Chattogram as it really lies, photographed from real map data: the Bay of Bengal, the mangrove coast,
             the export zone, the city, and the container terminal on the Karnaphuli's bend (5.2 m per world px); then
             the terminal, two berths, and the first take's berth close-up, each guided by the one under it.
  A stack's first photograph defines the WORLD units (its pixels). The variants add their own layer on top (HUD
  readouts, annotations, the pitch-up) through `onFrame`, using toScreen() to pin things to the photographs.
  `sea` brings hero-1's life over the water: ships at anchor with their shadows, a ship under way with its wake, and
  clouds at their own heights, drawn in perspective so the camera falls past them, with their shadows on the ground.
  Night (dark theme, where the stack has night layers: MAP's night bake, COAST's night photographs): the same views at night, each aligned
  onto its day twin, so the city's street lights, the floodlit terminal and the river's reflections are real light,
  not a darkened day. The ships go dark with their deck lights, bridge windows and anchor or navigation lights on;
  the clouds turn moonlit blue-grey; the first photograph swaps before it loads (an inline script in HeroDock) and on
  a theme switch the old scene holds until the new one has arrived.
*/
import { run, motion, clamp, smooth, mix } from './scrub';
import { dprFor } from '../../../scripts/dpr';

const D2R = Math.PI / 180;

/* world = (x, y) + R(rot) * s * (image px) */
export type Layer = { src: string; night?: string; w: number; h: number; x: number; y: number; s: number; rot: number; fade: [number, number]; feather: number };
export type Stack = {
  mpp: number; layers: Layer[]; start: { x: number; y: number }; startPhone?: { x: number; y: number };
  /* optional drawn clouds and ships in place of the photographed ones (built for a stylized MAP; unused now) */
  art?: { clouds: string; cloudsSh: string; ship: ShipArt };
};
/* a ship drawn at sea: in her own metres (bow along +x), onto a context already placed and turned */
export type ShipArt = (g: CanvasRenderingContext2D, o: { len: number; heading: number; night: boolean; way: boolean; wake: number; unit: number; seed: number }) => void;

/* the first take. L1 and L2 placements come from art-src/lab/hero/dock-align.json (written by the alignment step) */
export const ESTUARY: Stack = {
  mpp: 2.9,
  start: { x: 780, y: 470 },
  layers: [
    { src: '', w: 1536, h: 1024, x: 0, y: 0, s: 1, rot: 0, fade: [0, 0], feather: 0 },
    { src: '/images/lab/hero/dock-l1-1536.webp', w: 1536, h: 1024, x: 577.964, y: 66.893, s: 0.249959, rot: -0.000189, fade: [1.7, 2.7], feather: 0.09 },
    { src: '/images/lab/hero/dock-l2-1536.webp', w: 1536, h: 1024, x: 806.332, y: 220.341, s: 0.062494, rot: 2.486634, fade: [7, 10.5], feather: 0.05 },
  ],
};

/* Chattogram. Placements from art-src/lab/hero/coast-align.json. L3, the landing, is Codex's realistic photograph of the
   first take's berth close-up (coast-l3b, fitted by coast-land.py): matched in tone to L2 and pasted into L2's centre at
   its resolution (coast-l2b), so the long cross-fade into it only sharpens.
   The night photographs share the day placements (each is warped onto its day twin). L0's two versions are in the
   page's <picture> (HeroDock), the closer ones here. */
export const COAST: Stack = {
  mpp: 5.2,
  start: { x: 768, y: 500 }, startPhone: { x: 420, y: 470 },          // phones open over the bay
  layers: [
    { src: '', w: 1536, h: 1024, x: 0, y: 0, s: 1, rot: 0, fade: [0, 0], feather: 0 },
    { src: '/images/lab/hero/coast-l1-1536.webp', night: '/images/lab/hero/coast-l1n-1536.webp', w: 1536, h: 1024, x: 974.135, y: 493.6, s: 0.299874, rot: 0.000104, fade: [1.5, 2.4], feather: 0.09 },
    { src: '/images/lab/hero/coast-l2b-1536.webp', night: '/images/lab/hero/coast-l2bn-1536.webp', w: 1536, h: 1024, x: 1260.17, y: 564.258, s: 0.114205, rot: 1.669783, fade: [4, 6.2], feather: 0.07 },
    { src: '/images/lab/hero/coast-l3b-1536.webp', night: '/images/lab/hero/coast-l3bn-1536.webp', w: 1536, h: 1024, x: 1218.867, y: 614.622, s: 0.043627, rot: 1.670552, fade: [7, 15], feather: 0.05 },
  ],
};

/* Chattogram, drawn: the same ground as COAST, from OpenStreetMap (art-src/lab/hero/map/). Straight down, so every
   layer lines up exactly; the closer layers carry only the ground, and the terminal around the landing (its stacks,
   cranes, ships, trucks and buildings) is drawn live in 3D by berth.ts. L1 to L3 are 2048 px wide. */
export const MAP: Stack = {
  mpp: 5.2,
  start: { x: 768, y: 500 }, startPhone: { x: 420, y: 470 },
  layers: [
    { src: '', w: 1536, h: 1024, x: 0, y: 0, s: 1, rot: 0, fade: [0, 0], feather: 0 },
    { src: '/images/lab/hero/map-l1.webp', night: '/images/lab/hero/map-l1n.webp', w: 1536, h: 1024, x: 971.56, y: 366.04, s: 0.33, rot: 0, fade: [1.36, 2.18], feather: 0.09 },
    { src: '/images/lab/hero/map-l2.webp', night: '/images/lab/hero/map-l2n.webp', w: 1536, h: 1024, x: 1282.256, y: 446.316, s: 0.114205, rot: 1.780819, fade: [4, 6.2], feather: 0.07 },
    { src: '/images/lab/hero/map-l3.webp', night: '/images/lab/hero/map-l3n.webp', w: 1536, h: 1024, x: 1235.945, y: 490.883, s: 0.043627, rot: 1.780819, fade: [12, 18], feather: 0.05 },
  ],
};

export type Cam = { z: number; th: number; cx: number; cy: number; W: number; H: number; phone: boolean; alt: number; mpp: number };

/* world px -> screen css px */
export const toScreen = (cam: Cam, wx: number, wy: number) => {
  const c = Math.cos(cam.th), s = Math.sin(cam.th), dx = wx - cam.cx, dy = wy - cam.cy;
  return { x: cam.W / 2 + cam.z * (c * dx - s * dy), y: cam.H / 2 + cam.z * (s * dx + c * dy) };
};
/* image px of layer i -> world px */
export const layerToWorld = (st: Stack, i: number, ix: number, iy: number) => {
  const L = st.layers[i], c = Math.cos(L.rot), s = Math.sin(L.rot);
  return { x: L.x + L.s * (c * ix - s * iy), y: L.y + L.s * (s * ix + c * iy) };
};

/* ---- life over the water (hero-1's sprites) ---- */
export type Sea = {
  /* ships at anchor: world px, size (1 = 158 m), heading in degrees (all swung the same way by the tide) */
  anchored: { x: number; y: number; s: number; h: number }[];
  /* ships under way: as above, plus speed in world px per second; each eases to a stop, so none can run ashore */
  underway?: { x: number; y: number; s: number; h: number; v: number }[];
  /* clouds (spr-clouds items): world centre, width in world px, height above the ground in metres, drift in world px
     over one cycle (fading in at one end and out at the other), and where in its cycle it starts */
  clouds: { i: number; x: number; y: number; w: number; alt: number; dx: number; ph: number }[];
};
const SPR = { w: 1416, h: 250, stern: 9, bow: 1406, cy: 124.5 };     // drone/ship-1416.webp
const SHIP_LEN_M = 157.8;
const WAKE = { x: -1424, y: -900, w: 3072, h: 2048 };                   // lab/wake-1024.webp, in sprite px
const SH_PAD = 49.7 / 1.12963;                                         // drone/ship-sh.webp: the hull plus a 5 m pad
const CLOUD_ITEMS = [
  { x: 18.6, y: 23.4, w: 496.8, h: 328.2, sx: 7.8, sy: 9.8 },
  { x: 533.4, y: 80.4, w: 363.0, h: 247.8, sx: 222.2, sy: 33.5 },
  { x: 630.0, y: 387.6, w: 267.6, h: 183.6, sx: 262.5, sy: 161.5 },
  { x: 22.2, y: 397.8, w: 253.8, h: 179.4, sx: 9.2, sy: 165.8 },
  { x: 327.6, y: 400.2, w: 246.6, h: 171.0, sx: 136.5, sy: 166.8 },
];
const CLOUD_SHEET = { w: 922, shW: 384 };
const SUN = { x: 0.11, y: 0.14 };                                      // shadows fall to the lower right
const CYCLE = 300;                                                     // seconds for a cloud to cross its drift

/* soft cloud shadows for the first take, which has no clouds of its own: world centre, width, drift speed */
const SHADOWS = [
  { i: 0, x: 520, y: 640, w: 360, v: 1.6, ph: 0.1 },
  { i: 1, x: 1180, y: 560, w: 300, v: 1.2, ph: 0.55 },
  { i: 2, x: 860, y: 860, w: 260, v: 1.9, ph: 0.8 },
  { i: 1, x: 300, y: 860, w: 240, v: 1.4, ph: 0.35 },
];

type Img = HTMLImageElement & { ok?: boolean };
const load = (src: string): Img => {
  const im = new Image() as Img;
  im.decoding = 'async';
  im.src = src;
  im.decode().then(() => { im.ok = true; }).catch(() => { im.ok = im.complete && im.naturalWidth > 0; });
  return im;
};

/* an image with its edges faded to transparent, so a closer photograph has no visible border over the one under it */
const feathered = (im: HTMLImageElement, w: number, h: number, f: number) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.drawImage(im, 0, 0, w, h);
  g.globalCompositeOperation = 'destination-out';
  const fx = w * f, fy = h * f;
  const edge = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number) => {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(rx, ry, rw, rh);
  };
  edge(0, 0, fx, 0, 0, 0, fx, h);
  edge(w, 0, w - fx, 0, w - fx, 0, fx, h);
  edge(0, 0, 0, fy, 0, 0, w, fy);
  edge(0, h, 0, h - fy, 0, h - fy, w, fy);
  return c;
};

/* ---- night versions of hero-1's sprites ---- */
/* a ship with her lights on: the hull and deck go dark, and the deck lamps along the hatch rows and the bridge reveal
   the true colours under them */
const nightShip = (im: HTMLImageElement) => {
  const mk = () => { const c = document.createElement('canvas'); c.width = SPR.w; c.height = SPR.h; return c; };
  const dark = mk(), lit = mk(), g = dark.getContext('2d')!, l = lit.getContext('2d')!;
  g.drawImage(im, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = 'rgba(5, 10, 22, 0.78)';
  g.fillRect(0, 0, SPR.w, SPR.h);
  l.drawImage(im, 0, 0);
  l.globalCompositeOperation = 'destination-in';
  // destination-in keeps only what the last fill covers, so the pools go on one mask canvas first
  const mask = mk(), m = mask.getContext('2d')!;
  const mpool = (x: number, y: number, r: number, a: number) => {
    const gr = m.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    m.fillStyle = gr; m.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  mpool(125, 124, 120, 0.85);                                          // the bridge and accommodation
  for (const x of [212, 362, 515, 668, 818, 970, 1120]) { mpool(x, 22, 80, 0.6); mpool(x, 228, 80, 0.6); }
  mpool(1290, 124, 90, 0.4);                                           // the foredeck
  l.drawImage(mask, 0, 0);
  g.globalCompositeOperation = 'source-over';
  g.drawImage(lit, 0, 0);
  return dark;
};
/* moonlit clouds: blue-grey, their tops a little brighter (dim: drawn `art` clouds, which are whiter to begin with) */
const nightClouds = (im: HTMLImageElement, dim = false) => {
  const c = document.createElement('canvas');
  c.width = im.naturalWidth; c.height = im.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3]) continue;
    const t = Math.pow((0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]) / 255, 1.6);
    if (dim) { px[i] = 18 + 96 * t; px[i + 1] = 26 + 106 * t; px[i + 2] = 42 + 124 * t; px[i + 3] *= 0.8; }
    else { px[i] = 16 + 170 * t; px[i + 1] = 22 + 178 * t; px[i + 2] = 36 + 190 * t; px[i + 3] *= 0.88; }
  }
  g.putImageData(d, 0, 0);
  return c;
};

export type DockOpts = {
  stack?: Stack;
  /* the photograph the descent ends on (default: the closest); the ones past it are not loaded */
  upto?: number;
  /* extra turn of the final view, in degrees, on desktop and on phones (the last photograph is shot square to the
     desktop view: the ship across the top, the yard along the bottom; a quarter turn puts the ship down a phone) */
  turn: { desktop: number; phone: number };
  /* end higher than the berth (metres) */
  endAlt?: number;
  /* without motion: the opening view, or the final one (drawn once every photograph has arrived) */
  still?: 'start' | 'end';
  /* the share of the pinned scroll the descent takes; the rest holds the last frame (or runs the variant's own move) */
  span: number;
  /* the final view inside the last photograph, as a fraction of its width and height (before the phone's turn) */
  focus: { x: number; y: number }; focusPhone?: { x: number; y: number };
  sea?: Sea;
  onFrame?: (cam: Cam, d: number, p: number, t: number) => void;
  onReady?: () => void;
  /* drawn over the map, under the clouds (the drawn terminal); a: how present it is (it comes in with the second layer) */
  live?: (ctx: CanvasRenderingContext2D, cam: Cam, dpr: number, o: { a: number; t: number; d: number; night: boolean; animate: boolean }) => void;
};

export function initDock(root: HTMLElement, opts: DockOpts) {
  const st = opts.stack ?? ESTUARY;
  const LAY = st.layers;
  const last = opts.upto ?? LAY.length - 1;
  const canvas = root.querySelector<HTMLCanvasElement>('canvas')!;
  const photo = root.querySelector<HTMLImageElement>('picture img')!;
  const white = root.querySelector<HTMLElement>('.dk__white');
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const animate = motion();
  const sea = opts.sea;

  const l0 = photo as Img;
  const l0ok = () => l0.complete && l0.naturalWidth > 0;
  const feath: (HTMLCanvasElement | null)[] = LAY.map(() => null);
  let cloudSh: Img | null = null;
  const spr: Record<string, Img> = {};
  // night: where the page carries a night first photograph and the theme is dark
  const hasNight = photo.hasAttribute('data-src-night');
  const litNow = () => (hasNight && document.documentElement.dataset.theme === 'dark' ? 'night' : 'day');
  let lit = litNow();
  const night = () => lit === 'night';
  /* round 19 (speed): the pictures that also come as AVIF (scripts/lab_avif.py), where the browser took the first photograph as one */
  const best = (src: string) => (/\.avif(\?|$)/.test(photo.currentSrc) ? src.replace(/(coast-l\d\w*-1536|\/ship-1416|wake-1024|spr-clouds)\.webp$/, '$1.avif') : src);
  const srcOf = (L: Layer) => best((night() && L.night) || L.src);
  const nspr: { ship?: HTMLCanvasElement; clouds?: HTMLCanvasElement } = {};

  let W = 0, H = 0, dpr = 1, phone = false;
  const resize = () => {
    W = canvas.clientWidth; H = canvas.clientHeight;
    phone = W < 700;
    dpr = dprFor(phone);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  };
  resize();

  /* the final camera: the last photograph square to the screen (turned on phones), covering it, near the focus point */
  const endCam = () => {
    const L = LAY[last];
    const deg = phone ? opts.turn.phone : opts.turn.desktop;
    const turn = Math.abs(deg) % 180 === 90;
    const th = -L.rot + deg * D2R;
    const iw = turn ? L.h : L.w, ih = turn ? L.w : L.h;        // image px across and down the screen
    let zi = Math.max(W / iw, H / ih) * 1.03;                  // screen px per image px
    if (opts.endAlt) zi = Math.min(zi, (Math.max(W, H) * st.mpp) / 2 / opts.endAlt * L.s);
    const z = zi / L.s;
    const f = (phone && opts.focusPhone) || opts.focus;
    // keep the screen inside the photograph
    const hx = W / 2 / zi, hy = H / 2 / zi;
    let fx = f.x * L.w, fy = f.y * L.h;
    if (!opts.endAlt) {
      if (turn) {
        // across the screen runs the image's y axis, down the screen its x axis
        fx = clamp(fx, hy, L.w - hy); fy = clamp(fy, hx, L.h - hx);
      } else {
        fx = clamp(fx, hx, L.w - hx); fy = clamp(fy, hy, L.h - hy);
      }
    }
    const c = layerToWorld(st, last, fx, fy);
    return { z, th, cx: c.x, cy: c.y };
  };

  /* camera for descent fraction d (0..1) */
  const camera = (d: number, t: number): Cam => {
    const L0 = LAY[0];
    const zc = Math.max(W / L0.w, H / L0.h);
    const z0 = zc * 1.02;
    const hw = W / 2 / z0, hh = H / 2 / z0;
    const s0 = (phone && st.startPhone) || st.start;
    const start = { x: clamp(s0.x, hw, L0.w - hw), y: clamp(s0.y, hh, L0.h - hh) };
    const end = endCam();
    // zoom: constant speed in log space, eased at both ends
    const e = mix(d, smooth(0, 1, d), 0.55);
    const z = Math.exp(mix(Math.log(z0), Math.log(end.z), e));
    // turn: only once the photograph reaches well past every edge
    let th = end.th * smooth(0.3, 0.9, d);
    // the target (the final view's centre) dives from where it sits in the opening frame to the screen's centre
    const p0x = W / 2 + z0 * (end.cx - start.x), p0y = H / 2 + z0 * (end.cy - start.y);
    const k = smooth(0.08, 0.97, d);
    let px = mix(p0x, W / 2, k), py = mix(p0y, H / 2, k);
    // landed: a slow hover, a few pixels and a fraction of a degree
    const hover = animate ? smooth(0.85, 1, d) : 0;
    if (hover) {
      px += Math.sin(t * 0.31) * 4 * hover; py += Math.cos(t * 0.23) * 3 * hover;
      th += Math.sin(t * 0.17) * 0.25 * D2R * hover;
    }
    const c = Math.cos(-th), s = Math.sin(-th);
    const ox = (px - W / 2) / z, oy = (py - H / 2) / z;
    const cx = end.cx - (c * ox - s * oy), cy = end.cy - (s * ox + c * oy);
    const alt = (Math.max(W, H) / z) * st.mpp / 2;              // metres: half the ground span across the long side
    return { z, th, cx, cy, W, H, phone, alt, mpp: st.mpp };
  };

  const setWorld = (cam: Cam) => {
    const c = Math.cos(cam.th) * cam.z * dpr, s = Math.sin(cam.th) * cam.z * dpr;
    ctx.setTransform(c, s, -s, c, (W / 2) * dpr - (c * cam.cx - s * cam.cy), (H / 2) * dpr - (s * cam.cx + c * cam.cy));
  };

  const drawLayer = (i: number, src: CanvasImageSource, alpha: number) => {
    const L = LAY[i];
    ctx.save();
    ctx.translate(L.x, L.y); ctx.rotate(L.rot); ctx.scale(L.s, L.s);
    ctx.globalAlpha = alpha;
    ctx.drawImage(src, 0, 0, L.w, L.h);
    ctx.restore();
  };

  /* does layer i, as placed, cover the whole screen? (then nothing under it needs drawing) */
  const covers = (i: number, cam: Cam) => {
    const L = LAY[i];
    const pts = [[0, 0], [W, 0], [0, H], [W, H]];
    const c = Math.cos(-cam.th), s = Math.sin(-cam.th);
    const lc = Math.cos(-L.rot), ls = Math.sin(-L.rot);
    const m = Math.max(0.06, L.feather * 0.75);               // inside the feathered margin
    return pts.every(([x, y]) => {
      const ox = (x - W / 2) / cam.z, oy = (y - H / 2) / cam.z;
      const wx = cam.cx + c * ox - s * oy - L.x, wy = cam.cy + s * ox + c * oy - L.y;
      const ix = (lc * wx - ls * wy) / L.s, iy = (ls * wx + lc * wy) / L.s;
      return ix > L.w * m && ix < L.w * (1 - m) && iy > L.h * m && iy < L.h * (1 - m);
    });
  };

  /* ---- sea life ---- */
  const shipS = SHIP_LEN_M / st.mpp / (SPR.bow - SPR.stern);    // world px per sprite px
  const drawShip = (x: number, y: number, h: number, s: number, wakeA: number, z: number, way: boolean) => {
    if (st.art) {
      ctx.save();
      ctx.translate(x, y); ctx.rotate(h * D2R); ctx.scale(1 / st.mpp, 1 / st.mpp);
      st.art.ship(ctx, { len: SHIP_LEN_M * s, heading: h * D2R, night: night(), way, wake: wakeA, unit: z / st.mpp, seed: Math.round(x * 7 + y * 13) });
      ctx.restore();
      return;
    }
    const ship = spr.ship, sh = spr.shipSh, wake = spr.wake;
    if (!ship?.ok) return;
    const n = night();
    if (n && !nspr.ship) nspr.ship = nightShip(ship);
    ctx.save();
    ctx.translate(x, y); ctx.rotate(h * D2R); ctx.scale(shipS * s, shipS * s);
    ctx.translate(-(SPR.stern + SPR.bow) / 2, -SPR.cy);
    if (wakeA > 0.01 && wake?.ok) { ctx.globalAlpha = wakeA * (n ? 0.3 : 1); ctx.drawImage(wake, WAKE.x, WAKE.y, WAKE.w, WAKE.h); }
    if (sh?.ok && !n) { ctx.globalAlpha = 0.5; ctx.drawImage(sh, -SH_PAD + 40, -SH_PAD + 52, SPR.w + 2 * SH_PAD, SPR.h + 2 * SH_PAD); }
    ctx.globalAlpha = 1;
    ctx.drawImage(n ? nspr.ship! : ship, 0, 0, SPR.w, SPR.h);
    if (n) {
      // her lights, sized on the screen (a few pixels) rather than in metres, so they read from any height
      const unit = z * shipS * s;                                // screen px per sprite px
      ctx.globalCompositeOperation = 'lighter';
      const glow = (gx: number, gy: number, R: number, rgb: string, a: number) => {
        const r = R / unit, gr = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
        gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(0.35, `rgba(${rgb},${a * 0.45})`); gr.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = gr; ctx.fillRect(gx - r, gy - r, 2 * r, 2 * r);
      };
      glow(420, 124, 13, '255,190,120', 0.12); glow(1000, 124, 13, '255,190,120', 0.12);   // her light on the water
      glow(125, 124, 4.2, '255,214,150', 1);                     // the bridge windows
      for (const x of [360, 668, 970]) glow(x, 124, 2.6, '236,240,255', 0.5);   // deck lamps along the hatches
      glow(10, 124, 1.7, '255,255,255', 0.8);                    // stern light
      glow(1362, 124, 2.3, '255,255,255', 0.95);                 // anchor light, or masthead light under way
      if (way) { glow(1150, 14, 1.5, '255,70,60', 0.9); glow(1150, 236, 1.5, '60,255,140', 0.9); }   // port, starboard
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
  };
  /* where a cloud is at time t, and how present it is (it fades in at the start of its cycle and out at the end) */
  const cloudAt = (cl: Sea['clouds'][number], t: number) => {
    const cyc = animate ? ((t / CYCLE + cl.ph) % 1) : cl.ph;
    return { x: cl.x + (cyc - 0.5) * cl.dx, a: smooth(0, 0.12, cyc) * (1 - smooth(0.88, 1, cyc)) };
  };
  const drawSeaLife = (cam: Cam, t: number) => {
    if (!sea || cam.alt < 260) return;
    for (const a of sea.anchored) drawShip(a.x, a.y, a.h, a.s, 0, cam.z, false);
    const tt = animate ? t : 0;
    for (const u of sea.underway ?? []) {
      const way = Math.exp(-tt / 60);                           // eases to a stop: about a minute of way in all
      const run = u.v * 60 * (1 - way);
      const x = u.x + Math.cos(u.h * D2R) * run, y = u.y + Math.sin(u.h * D2R) * run;
      drawShip(x, y, u.h, u.s, 0.25 + 0.6 * way, cam.z, true);
    }
  };
  const drawCloudShadows = (cam: Cam, t: number) => {
    if (!sea || !cloudSh?.ok || cam.alt < 420) return;
    const ga = smooth(420, 900, cam.alt);
    const f = CLOUD_SHEET.shW / CLOUD_SHEET.w;
    for (const cl of sea.clouds) {
      const it = CLOUD_ITEMS[cl.i], at = cloudAt(cl, t);
      const w = cl.w, h = (cl.w * it.h) / it.w;
      const x = at.x + (SUN.x * cl.alt * 0.5) / st.mpp, y = cl.y + (SUN.y * cl.alt * 0.5) / st.mpp;
      ctx.globalAlpha = (night() ? 0.16 : 0.3) * ga * at.a;
      ctx.drawImage(cloudSh, it.sx, it.sy, it.w * f, it.h * f, x - w / 2, y - h / 2, w, h);
    }
    ctx.globalAlpha = 1;
  };
  /* clouds in perspective: one at height h is camAlt / (camAlt - h) times closer than the ground */
  const drawClouds = (cam: Cam, t: number) => {
    let wh = 0;
    if (!sea || !spr.clouds?.ok) return wh;
    if (night() && !nspr.clouds) nspr.clouds = nightClouds(spr.clouds, !!st.art);
    const clouds: CanvasImageSource = night() ? nspr.clouds! : spr.clouds;
    const cc = Math.cos(cam.th), cs = Math.sin(cam.th);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const cl of sea.clouds) {
      const gap = cam.alt - cl.alt;
      if (gap < 30) continue;
      const zc = cam.z * (cam.alt / gap);
      const it = CLOUD_ITEMS[cl.i], at = cloudAt(cl, t);
      const wx = at.x - cam.cx, wy = cl.y - cam.cy;
      const sx = W / 2 + zc * (cc * wx - cs * wy), sy = H / 2 + zc * (cs * wx + cc * wy);
      const w = cl.w * zc, h = (cl.w * it.h / it.w) * zc;
      // it fades as it nears the camera, and as it grows past the screen (the sprite would only get soft)
      const a = smooth(30, 420, gap) * at.a * (1 - smooth(1, 2, w / W));
      if (a <= 0.01) continue;
      // falling past it: whiteness when its body covers the middle of the screen
      if (Math.hypot(sx - W / 2, sy - H / 2) < w * 0.3) wh = Math.max(wh, (1 - smooth(30, 300, gap)) * 0.85 * at.a);
      if (sx + w / 2 < -50 || sx - w / 2 > W + 50 || sy + h / 2 < -50 || sy - h / 2 > H + 50) continue;
      ctx.save();
      ctx.translate(sx * dpr, sy * dpr); ctx.rotate(cam.th);
      ctx.globalAlpha = a;
      ctx.drawImage(clouds, it.x, it.y, it.w, it.h, (-w / 2) * dpr, (-h / 2) * dpr, w * dpr, h * dpr);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    return wh;
  };

  let lastP = 0, lastT = 0, cam: Cam | null = null, hold = false;
  const draw = (p: number, t: number) => {
    if (!l0ok() && !hold) return;
    const d = clamp(p / opts.span);
    const c = camera(d, animate ? t : 0);
    cam = c;
    // a theme switch: the old scene holds until the new photographs have arrived (the readouts carry on)
    if (hold) { opts.onFrame?.(c, d, p, t); return; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = night() ? '#040b12' : '#0b4247';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setWorld(c);
    // each photograph's presence; nothing under a photograph that covers the screen needs drawing
    const a = LAY.map((L, i) => (i === 0 ? 1 : i <= last && feath[i] ? smooth(L.fade[0], L.fade[1], c.z) : 0));
    let from = 0;
    for (let i = last; i > 0; i--) if (a[i] >= 1 && covers(i, c)) { from = i; break; }
    if (from === 0) {
      drawLayer(0, l0, 1);
      drawSeaLife(c, t);
      // the first take's drifting shadows, while high: each crosses and fades in and out on its own cycle
      if (!sea && cloudSh?.ok && c.alt > 500) {
        const ca = smooth(500, 1100, c.alt);
        const f = CLOUD_SHEET.shW / CLOUD_SHEET.w;
        for (const sh of SHADOWS) {
          const it = CLOUD_ITEMS[sh.i];
          const cyc = animate ? ((t * sh.v) / 400 + sh.ph) % 1 : sh.ph;
          const x = sh.x + (cyc - 0.5) * 400, w = sh.w, h = (w * it.h) / it.w;
          ctx.globalAlpha = 0.3 * ca * Math.sin(Math.PI * cyc);
          ctx.drawImage(cloudSh, it.sx, it.sy, it.w * f, it.h * f, x - w / 2, sh.y - h / 2, w, h);
        }
        ctx.globalAlpha = 1;
      }
    }
    for (let i = Math.max(1, from); i <= last; i++) if (a[i] > 0 && feath[i]) drawLayer(i, feath[i]!, a[i]);
    if (opts.live) opts.live(ctx, c, dpr, { a: smooth(0, 0.5, a[1] ?? 0), t, d, night: night(), animate });
    const wh = drawClouds(c, t);
    if (white) white.style.opacity = wh.toFixed(3);
    opts.onFrame?.(c, d, p, t);
  };

  const endStill = !animate && opts.still === 'end';
  if (endStill) lastP = 1;
  const redraw = () => draw(lastP, lastT);
  let isReady = false;
  const came: boolean[] = [];                                         // which of the closer photographs are in (or failed)
  const ready = () => { isReady = true; root.classList.add('is-ready'); redraw(); opts.onReady?.(); };
  // the closer photographs, for the current light; a newer call (a theme switch) makes an older one's arrivals stale
  let gen = 0;
  let moved = false;
  const firstMove = new Promise<void>((ok) => {
    const go = () => { moved = true; ['scroll', 'touchstart', 'keydown', 'wheel'].forEach((e) => removeEventListener(e, go)); ok(); };
    ['scroll', 'touchstart', 'keydown', 'wheel'].forEach((e) => addEventListener(e, go, { passive: true }));
    if (scrollY > 0) go();
  });
  const loadMore = (into: (HTMLCanvasElement | null)[]) => {
    const g = ++gen;
    return LAY.slice(1, last + 1).map((L, j) => {
      // the closest photograph is only seen at the end of the descent: it waits for the first scroll, touch or key
      // (PERFORMANCE-options.md, A1), so a visitor who only reads the first screen doesn't download it
      const im = j + 1 >= 3 && !moved && !endStill ? null : load(srcOf(L));
      if (!im) return firstMove.then(() => { if (g === gen) return loadOne(L, j, g, into); });
      return settle(im, j, g, into);
    });
  };
  const loadOne = (L: Layer, j: number, g: number, into: (HTMLCanvasElement | null)[]) => settle(load(srcOf(L)), j, g, into);
  const settle = (im: Img, j: number, g: number, into: (HTMLCanvasElement | null)[]) => {
      const L = LAY[j + 1];
      return im.decode().then(() => {
        if (g !== gen) return;
        (hold ? into : feath)[j + 1] = feathered(im, im.naturalWidth || L.w, im.naturalHeight || L.h, L.feather);   // late arrivals go straight in
        if (isReady && !hold) redraw();
      }).catch(() => {}).then(() => { if (g === gen) came[j + 1] = true; });
  };
  (l0ok() ? Promise.resolve() : l0.decode().catch(() => {})).then(() => {
    if (!endStill) ready();
    // the closer photographs load after the first one has painted, nearest first
    const more = loadMore(feath);
    if (endStill) Promise.all(more).then(ready);
    cloudSh = load(st.art?.cloudsSh ?? '/images/drone/spr-clouds-sh.webp');
    cloudSh.decode().then(redraw).catch(() => {});
    if (sea && !endStill) {
      if (!st.art) {
        spr.ship = load(best('/images/drone/ship-1416.webp'));
        spr.shipSh = load('/images/drone/ship-sh.webp');
        spr.wake = load(best('/images/lab/wake-1024.webp'));
      }
      spr.clouds = load(st.art?.clouds ?? best('/images/drone/spr-clouds.webp'));
      Object.values(spr).forEach((im) => im.decode().then(redraw).catch(() => {}));
    }
  });

  addEventListener('resize', () => { resize(); redraw(); });
  /* a theme switch: swap the first photograph's sources (the page's <picture> carries both) and reload the closer
     ones; the old scene holds until they are in (or 2.5 s have passed) */
  addEventListener('helen-theme', () => {
    const m = litNow();
    if (m === lit) { redraw(); return; }
    lit = m;
    hold = true;
    root.querySelectorAll<HTMLElement>('.dk__photo source, .dk__photo img').forEach((e) => {
      const ss = e.getAttribute(`data-srcset-${m}`), sr = e.getAttribute(`data-src-${m}`);
      if (ss) e.setAttribute('srcset', ss);
      if (sr) e.setAttribute('src', sr);
    });
    root.querySelector('.dk__photo')?.setAttribute('data-lit', m);
    const next: (HTMLCanvasElement | null)[] = LAY.map(() => null);
    const l0in = l0.decode().catch(() => {});
    const done = () => { if (!hold) return; hold = false; next.forEach((c, i) => { if (i) feath[i] = c; }); redraw(); };
    Promise.all([l0in, ...loadMore(next)]).then(done);
    setTimeout(done, 2500);
  });
  // the descent can start: the first photograph and the next two (the closest is fetched at the first move, and is seen last)
  const set = () => isReady && LAY.slice(1, last + 1).every((_, j) => j + 1 >= 3 || came[j + 1]);
  const api = { redraw, cam: () => cam, set };
  if (!animate) return api;
  run(root, (f) => { lastP = f.p; lastT = f.t; draw(f.p, f.t); }, { tau: 0.32, idle: true });
  return api;
}
