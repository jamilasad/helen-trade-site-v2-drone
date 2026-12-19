import { dprFor } from '../../../scripts/dpr';
import { near as whenNear, breathe, calm, fileBitmap } from '../../../scripts/near';
import { addStops, JUMP } from '../../../scripts/steps';
import { ahead, paced, CLIMB } from './pace';
import { drift } from '../../../scripts/hold';
type Client = { name: string; logo: string; ink: string; tint: string; more: boolean };
type V3 = [number, number, number];
type RGB = [number, number, number];
type RGBA = [number, number, number, number];
const root = document.querySelector<HTMLElement>('[data-vz]');
const motion = document.documentElement.classList.contains('motion') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = root?.querySelector<HTMLCanvasElement>('.vz__gl');
// lite mode (weak phone or slow connection, Base.astro): the photograph and the list instead of the 3D yard, whose
// textures are about a megabyte and the heaviest set-up on the page
const lite = document.documentElement.classList.contains('lite');
const gl = lite ? null : canvas?.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: true }) ?? null;

if (root && canvas && gl) {
  root.classList.add('is-gl');
  const clients: Client[] = JSON.parse(root.dataset.clients!);
  const extra: Client[] = JSON.parse(root.dataset.extra || '[]');
  const NAMED = clients.filter((c) => !c.more).length, XT0 = clients.length;   // pins: the named first, then the extra; their faces after the clients'
  const track = root.querySelector<HTMLElement>('.vz__track')!, stage = root.querySelector<HTMLElement>('.vz__stage')!;
  const rig = root.querySelector<HTMLElement>('.vz__skyrig')!, sky = root.querySelector<HTMLImageElement>('.vz__sky')!, haze = root.querySelector<HTMLElement>('.vz__haze')!;
  const head = root.querySelector<HTMLElement>('.vz__head')!, read = root.querySelector<HTMLElement>('[data-vz-read]')!;
  const trust = root.querySelector<HTMLElement>('[data-vz-trust]')!;
  const glowEl = root.querySelector<HTMLElement>('[data-vz-glow]')!;
  const tags = [...root.querySelectorAll<HTMLElement>('[data-vz-tag]')].map((el) => ({
    el, br: el.querySelector<HTMLElement>('.vz__br')!, lead: el.querySelector<HTMLElement>('.vz__lead')!, name: el.querySelector<HTMLElement>('.vz__name')!,
    k: el.querySelector<HTMLElement>('[data-k]')!, n: el.querySelector<HTMLElement>('[data-n]')!, who: -1, nw: 0, nh: 0,
  }));
  const pinEls = [...root.querySelectorAll<HTMLElement>('.vz__pin')];
  const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const smooth = (v: number) => { v = clamp(v); return v * v * (3 - 2 * v); };
  const io = (v: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(v));
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const glerp = (a: number, b: number, t: number) => a * Math.pow(b / a, t);           // a zoom feels even on a log scale
  const span = (q: number, a: number, b: number) => clamp((q - a) / (b - a));

  /* ================================================================ the yard (world px, 24 px = 1 m) */
  const L = 292, W = 58, H = 62;                 // a 40 ft box: 12.2 x 2.44 x 2.59 m
  const A = 360, G = 28, PITCH = L + G, NB = 8;  // main aisle 15 m; bays along x, 1.2 m apart
  const LY = NB * PITCH - G;                     // yard length (x from 0 to -LY)
  const CP = W + 8, BACK = 5, AISLE2 = 300, FAR = 14;
  const Z2 = A / 2 + (BACK + 1) * CP + AISLE2;   // where the far blocks start, past the road
  const ZFAR = Z2 + FAR * CP;
  const APRON = 1100, ZQ = -(ZFAR + APRON), YW = 60;  // the quay edge, past an apron wide enough for the quay cranes
  // real yards: rust reds, blues, greys and whites, few bright ones
  const TINTS = ['amber', 'blue', 'red', 'grey', 'olive', 'navy', 'green', 'brown', 'white', 'teal'];
  const WEIGHT = [0.5, 3.5, 4, 3, 0.4, 2, 1.5, 2.5, 2.5, 1.2], WSUM = WEIGHT.reduce((s, w) => s + w, 0);
  let seed = 20261217;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  let seed2 = 4471;
  const rnd2 = () => { seed2 = (seed2 * 1664525 + 1013904223) >>> 0; return seed2 / 4294967296; };
  const tint = () => { let r = rnd() * WSUM; for (let i = 0; i < TINTS.length; i++) { r -= WEIGHT[i]; if (r < 0) return TINTS[i]; } return 'grey'; };
  /* light: a low sun ahead-left of the camera in the aisle (from -x, +z), as in the sky photo; shadows run toward
     +x and -z, SUN per unit of height */
  const LUX = { pz: 1.06, nz: 0.66, px: 0.56, nx: 0.95, top: 1 };
  const SUN = { x: 0.32, z: -0.78 };
  /* round 14: the yard's surfaces are Codex photographs now (art-src/yard, cut by scripts/yard_photo.py): ten containers
     (walls, doors, roofs), the pavement, the sky. Round 15: the containers clean (the first set was rusty and turned
     down), in a satin paint; the floor the used pavement it was. data-look="old" (the lab, ?yard=old) brings the
     earlier look back to compare (yard-boot.ts) */
  const PHOTO = root.dataset.look !== 'old';
  if (!PHOTO) { sky.width = 1920; sky.height = 823; sky.src = '/images/band-quay-wide-1920.webp'; }
  const SAT = PHOTO ? 0.94 : 0.8;                // the yard's paint, a little weathered (the partners' marks keep theirs)
  // the low sun's colour on the faces it reaches, the sky's on those it does not
  const TONE: Record<string, RGB> = PHOTO ? { pz: [1.07, 1, 0.9], nx: [1.05, 1, 0.93], nz: [0.94, 0.98, 1.07], px: [0.94, 0.98, 1.07], top: [1.03, 1, 0.95] } : { pz: [1, 1, 1], nx: [1, 1, 1], nz: [1, 1, 1], px: [1, 1, 1], top: [1, 1, 1] };
  let seed3 = 90210;                             // (a stream of its own: the layout stays as it was)
  const rnd3 = () => { seed3 = (seed3 * 1664525 + 1013904223) >>> 0; return seed3 / 4294967296; };

  /* the block the drone comes down on, in the far blocks on the quay side: columns CJ..CJ+7, bays 1-6, three tiers,
     the top one in the colours of a ship's deck cargo (DECK). PLANE: the roofs of the products' boxes on top of it */
  const CJ = 3;
  const CL = { cx: -LY / 2, cz: -(Z2 + (CJ + 3.5) * CP) - W / 2, w: 6 * PITCH - G, tiers: 3 };
  const PLANE = -(CL.tiers + 1) * H;
  const DECK = [
    ['white', 'olive', 'teal', 'grey', 'white', 'red'], ['teal', 'grey', 'white', 'red', 'navy', 'white'],
    ['grey', 'red', 'navy', 'white', 'olive', 'teal'], ['navy', 'white', 'olive', 'teal', 'grey', 'grey'],
    ['olive', 'teal', 'grey', 'grey', 'red', 'navy'], ['grey', 'grey', 'red', 'navy', 'white', 'olive'],
    ['red', 'navy', 'white', 'olive', 'teal', 'grey'], ['white', 'olive', 'teal', 'grey', 'grey', 'red'],
  ];

  /* quads, batched by group and texture: origin, width edge, height edge (the texture's x and y), colour, uv rect.
     Groups: A the yard, C the products' boxes (never dimmed, laid out again at measure time). */
  type Quad = { o: V3; u: V3; v: V3; c: RGBA; r: [number, number]; c2?: RGBA };
  type Grp = 'A' | 'C';
  type Batch = { grp: Grp; tex: string; quads: Quad[]; blend: boolean };
  let batches = new Map<string, Batch>();
  let grp: Grp = 'A';
  const quad = (tex: string, o: V3, u: V3, v: V3, lux = 1, r: [number, number] = [1, 1], blend = false, col?: RGBA, col2?: RGBA) => {
    const key = `${grp}|${tex}`;
    if (!batches.has(key)) batches.set(key, { grp, tex, quads: [], blend });
    batches.get(key)!.quads.push({ o, u, v, c: col ?? [lux, lux, lux, 1], r, c2: col2 });
  };
  /* footprints that cast a shadow (x1, z1, size x, size z, height): painted once onto one ground texture */
  const feet: [number, number, number, number, number][] = [];
  /* a closed box, four walls and (when it shows) the roof. Round 3d realism: the walls darken toward the ground (the
     sky is shut out down between the stacks), each box sits a few cm off true and its paint is a shade lighter or
     darker than its neighbour's (not the ship's load, which is rebuilt as it slides) */
  const ao = (y: number) => 1 - 0.34 * Math.exp(y / 78);               // y < 0: height above the ground
  const box = (x1: number, z1: number, t: number, n: number, sTex: string, eTex: string, rTex: string | null) => {
    if (grp === 'A') { x1 += (rnd2() - 0.5) * 5; z1 += (rnd2() - 0.5) * 3; }
    const k = grp === 'A' ? 0.93 + 0.12 * rnd2() : 1;
    const x2 = x1 + L, z2 = z1 + W, y = -(t + n) * H, h = n * H, r: [number, number] = [1, n];
    // no two boxes of a colour alike: turned end for end at random, the paint a touch warmer, cooler or more faded
    const own = PHOTO && grp === 'A', yard = own && sTex.startsWith('side-');
    const f1 = yard && rnd3() < 0.5 ? -1 : 1, f2 = yard && rnd3() < 0.5 ? -1 : 1;
    const vb = yard ? 0.9 + rnd3() * 0.16 : 1, vw = yard ? (rnd3() - 0.5) * 0.07 : 0, v: RGB = [vb * (1 + vw), vb, vb * (1 - vw)];
    const at = ao(y) * k, ab = ao(-t * H) * k;
    const cc = (f: keyof typeof LUX, a: number): RGBA => { const w = own ? TONE[f] : [1, 1, 1], l = LUX[f] * a; return [l * w[0] * v[0], l * w[1] * v[1], l * w[2] * v[2], 1]; };
    const rs: [number, number] = [f1, n];
    quad(sTex, [x1, y, z2], [L, 0, 0], [0, h, 0], 1, rs, false, cc('pz', at), cc('pz', ab));   // wall facing +z
    quad(sTex, [x2, y, z1], [-L, 0, 0], [0, h, 0], 1, rs, false, cc('nz', at), cc('nz', ab));  // wall facing -z
    quad(eTex, [x2, y, z2], [0, 0, -W], [0, h, 0], 1, r, false, cc('px', at), cc('px', ab));   // doors facing +x
    quad(eTex, [x1, y, z1], [0, 0, W], [0, h, 0], 1, r, false, cc('nx', at), cc('nx', ab));    // end facing -x
    if (rTex) quad(rTex, [x1, y, z1], [L, 0, 0], [0, 0, W], 1, [f1, f2], false, cc('top', k));
  };
  /* a stack of h boxes, each its own colour; top: a partner's box on top */
  const stack = (x1: number, z1: number, h: number, top?: number) => {
    for (let t = 0; t < h; t++) {
      if (top !== undefined && t === h - 1) box(x1, z1, t, 1, `c-side-${top}`, `c-end-${top}`, `c-roof-${top}`);
      else { const tn = tint(); box(x1, z1, t, 1, `side-${tn}`, `end-${tn}`, t === h - 1 ? `roof-${tn}` : null); }
    }
    if (h > 0) feet.push([x1, z1, L, W, h * H]);
  };
  /* plain painted steel (the cranes): y1 the top, y2 the bottom */
  const solid = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, col: RGB) => {
    const h = y2 - y1, dx = x2 - x1, dz = z2 - z1, s = (f: keyof typeof LUX): RGBA => { const k = LUX[f], w = TONE[f]; return [col[0] * k * w[0], col[1] * k * w[1], col[2] * k * w[2], 1]; };
    const st = PHOTO ? 'steel' : 'white', R = (a: number, b: number): [number, number] => (PHOTO ? [a / 260, b / 65] : [1, 1]);
    quad(st, [x1, y1, z2], [dx, 0, 0], [0, h, 0], 1, R(dx, h), false, s('pz'));
    quad(st, [x2, y1, z1], [-dx, 0, 0], [0, h, 0], 1, R(dx, h), false, s('nz'));
    quad(st, [x2, y1, z2], [0, 0, -dz], [0, h, 0], 1, R(dz, h), false, s('px'));
    quad(st, [x1, y1, z1], [0, 0, dz], [0, h, 0], 1, R(dz, h), false, s('nx'));
    quad(st, [x1, y1, z1], [dx, 0, 0], [0, 0, dz], 1, R(dx, dz), false, s('top'));
  };
  const bayX1 = (b: number, dx = 0) => dx - b * PITCH - L;
  const near = (zc: number, sZ: number) => (sZ > 0 ? zc : -zc - W);     // a column's z1, zc its distance from the aisle's centre line
  // a row of stacks keeps roughly one height, as the yard planners stack it: a few lower, the odd one higher or empty
  const stackH = (base: number) => { const r = rnd(); return r < 0.03 ? 0 : r < 0.09 ? Math.max(1, base - 2) : r < 0.25 ? base - 1 : r < 0.31 ? Math.min(5, base + 1) : base; };

  /* the aisle walls (column 0, both sides): the partners' boxes are here, one in each stack */
  const H0: Record<string, number[]> = { '1': [3, 2, 4, 3, 2, 4, 3, 3], '-1': [2, 4, 3, 3, 4, 2, 4, 3] };
  type Spot = { c: Client; i: number; bay: number; side: number; tier: number; x: number };
  const spots: Spot[] = clients.map((c, i) => {
    const b = Math.floor(i / 2), sZ = i % 2 === 0 ? 1 : -1, h = H0[String(sZ)][b];
    return { c, i, bay: b, side: sZ, tier: i % 5 === 2 && h > 2 ? h - 2 : h - 1, x: bayX1(b) + L / 2 };
  });
  for (const sZ of [1, -1]) for (let b = 0; b < NB; b++) {
    const h = H0[String(sZ)][b], x1 = bayX1(b), z1 = near(A / 2, sZ);
    const who = spots.find((s) => s.bay === b && s.side === sZ);
    for (let t = 0; t < h; t++) {
      const mine = who && who.tier === t, tn = tint(), top = t === h - 1;
      if (mine) box(x1, z1, t, 1, `c-side-${who!.i}`, `c-end-${who!.i}`, top ? `c-roof-${who!.i}` : null);
      else box(x1, z1, t, 1, `side-${tn}`, `end-${tn}`, top ? `roof-${tn}` : null);
    }
    feet.push([x1, z1, L, W, h * H]);
  }
  /* every other column of the block */
  const COLS = [...Array(BACK).keys()].map((c) => A / 2 + (c + 1) * CP).concat([...Array(FAR).keys()].map((j) => Z2 + j * CP));
  const isLoad = (sZ: number, ci: number, b: number) => sZ < 0 && ci >= BACK + CJ && ci < BACK + CJ + 8 && b >= 1 && b <= 6;
  /* each partner's box out in the block too (side, column, bay): from the air a pin with the mark stands on it */
  const PINS: [number, number, number][] = [[1, 7, 1], [1, 12, 4], [1, 16, 6], [1, 10, 7], [1, 17, 2], [1, 3, 0], [1, 1, 3], [1, 4, 5],
    [-1, 2, 2], [-1, 4, 6], [-1, 0, 4], [-1, 6, 0], [-1, 17, 3], [-1, 5, 5], [-1, 18, 7]];
  const pinAt: V3[] = [];
  COLS.forEach((zc, ci) => {
    for (const sZ of [1, -1]) {
      const base = ci < BACK ? (rnd() < 0.6 ? 4 : 3) : rnd() < 0.5 ? 4 : 3, z1 = near(zc, sZ);
      for (let b = 0; b < NB; b++) {
        if (isLoad(sZ, ci, b)) continue;
        const k = PINS.findIndex((p) => p[0] === sZ && p[1] === ci && p[2] === b);
        let h = stackH(base);
        if (k >= 0 && k < NAMED) { h = Math.max(h, 2); stack(bayX1(b), z1, h, k); pinAt[k] = [bayX1(b) + L / 2, -h * H, z1 + W / 2]; }
        else stack(bayX1(b), z1, h);
      }
    }
  });
  /* the neighbouring blocks, past the cross roads at either end (the aisle runs on through them); now and then a
     partner's box on top */
  /* round 11: and the extra importers, one box each out in these blocks, a pin with the name on it from the air:
     (block side of the yard, side of its centre line, column, bay). Their stacks are drawn with the random draws
     restored afterwards, so the rest of the yard comes out exactly as before */
  const XPINS: [number, number, number, number][] = [[-1, -1, 9, 2], [-1, 1, 3, 5], [-1, -1, 16, 5], [1, 1, 11, 2], [1, -1, 3, 4], [1, 1, 17, 6]];
  let sprinkle = 3;
  for (const dx of [-(LY + A), LY + A]) for (const sZ of [1, -1]) for (const [ci, zc] of [A / 2, ...COLS].entries()) {
    const base = rnd() < 0.55 ? 4 : 3, z1 = near(zc, sZ);
    for (let b = 0; b < NB; b++) {
      const h = stackH(base);
      const sp = h >= 2 && rnd() < 0.03;
      const j = XPINS.findIndex((p) => p[0] === Math.sign(dx) && p[1] === sZ && p[2] === ci && p[3] === b);
      if (j >= 0 && j < extra.length) {
        const s1 = seed, s2 = seed2, hh = Math.max(h, 2);
        stack(bayX1(b, dx), z1, hh, XT0 + j);
        pinAt[NAMED + j] = [bayX1(b, dx) + L / 2, -hh * H, z1 + W / 2];
        seed = s1; seed2 = s2;
        for (let t = 0; t < h; t++) { tint(); rnd2(); rnd2(); rnd2(); }   // the draws the plain stack would have made
        if (sp) sprinkle++;
      } else if (sp) stack(bayX1(b, dx), z1, h, sprinkle++ % NAMED);
      else stack(bayX1(b, dx), z1, h);
    }
  }
  /* rail-mounted gantries over the far blocks (none over the aisle's walls, so the walk stays clear) */
  const CRN: RGB = [0.9, 0.89, 0.85], TRL: RGB = [0.84, 0.62, 0.22], HT = 412;
  const gantry = (xc: number, zA: number, zB: number, zt: number, load: string | null) => {
    for (const x of [xc - 150, xc + 126]) for (const z of [zA - 12, zB - 12]) { solid(x, -HT, z, x + 24, 0, z + 24, CRN); feet.push([x, z, 24, 24, HT]); }
    for (const z of [zA, zB]) solid(xc - 172, -HT - 30, z - 16, xc + 172, -HT, z + 16, CRN);
    for (const gx of [xc - 72, xc + 48]) solid(gx, -HT - 70, zA - 16, gx + 24, -HT - 30, zB + 16, CRN);
    solid(xc - 92, -HT - 112, zt - 62, xc + 92, -HT - 70, zt + 62, TRL);
    if (load) box(xc - L / 2, zt - W / 2, 5.25, 1, `side-${load}`, `end-${load}`, `roof-${load}`);
  };
  const span2 = (sZ: number): [number, number] => (sZ > 0 ? [Z2 - 40, ZFAR + 40] : [-ZFAR - 40, -Z2 + 40]);
  gantry(bayX1(3) + L / 2, ...span2(1), 1290, 'blue');
  gantry(bayX1(7) + L / 2, ...span2(-1), -1180, null);
  gantry(bayX1(5, -(LY + A)) + L / 2, ...span2(1), 1500, null);
  gantry(bayX1(2, -(LY + A)) + L / 2, ...span2(-1), -1300, 'red');
  gantry(bayX1(1, LY + A) + L / 2, ...span2(1), 1100, null);
  gantry(bayX1(6, LY + A) + L / 2, ...span2(-1), -1600, 'white');
  /* the quay cranes: the journey's top-down crane (crane-544: its legs a seventh and half way down the sprite) on
     four legs, the boom out over the water */
  const STS = { w: 724, h: 1866, y: -1000 }, zTop = ZQ + 50 + 0.5 * STS.h;
  for (const xc of [-430, -1330, -2240, 760, -3260]) {
    // round 3f: a cut-out that writes depth (not a blended decal), so the trucks and ground shadows under its girders
    // are hidden by them instead of painted over them
    quad('crane', [xc - STS.w / 2, STS.y, zTop], [STS.w, 0, 0], [0, 0, -STS.h], 1, [1, 1], false);
    for (const fz of [0.143, 0.5]) {
      const z = zTop - fz * STS.h;
      // its legs cast long shadows across the apron, so the crane reads as tall as it is (round 3f)
      for (const fx of [0.059, 0.956]) { const x = xc - STS.w / 2 + fx * STS.w; solid(x - 15, STS.y + 4, z - 15, x + 15, 0, z + 15, CRN); feet.push([x - 15, z - 15, 30, 30, -STS.y]); }
      solid(xc - STS.w / 2 + 0.059 * STS.w, -560, z - 12, xc - STS.w / 2 + 0.956 * STS.w, -532, z + 12, CRN);
    }
  }
  /* trucks (the journey's tractor and chassis, front to the right), some with a box on */
  const TRK = { w: 401, h: 81 };
  const trucks: [number, number, 1 | -1][] = [];
  const truck = (x: number, z: number, dir: 1 | -1, load: string | null) => {
    trucks.push([x, z, dir]);
    const o: V3 = dir > 0 ? [x - TRK.w / 2, -1.2, z - TRK.h / 2] : [x + TRK.w / 2, -1.2, z + TRK.h / 2];
    quad('truck', o, [dir * TRK.w, 0, 0], [0, 0, dir * TRK.h], 1, [1, 1], true);
    if (load) {
      const x1 = dir > 0 ? x - TRK.w / 2 + 6 : x + TRK.w / 2 - 6 - L;
      box(x1, z - W / 2, 0.55, 1, `side-${load}`, `end-${load}`, `roof-${load}`);
      feet.push([x1, z - W / 2, L, W, 1.55 * H]);
    }
  };
  const lane = (sZ: number, k: number) => sZ * (A / 2 + (BACK + 1) * CP + 75 + 150 * k);
  truck(-640, lane(1, 0), -1, 'red'); truck(-2050, lane(1, 1), 1, null); truck(1650, lane(1, 0), -1, 'blue');
  truck(-1480, lane(-1, 1), 1, 'white'); truck(-3900, lane(-1, 0), -1, 'green');
  truck(-1330, ZQ + 330, -1, 'teal'); truck(-430, ZQ + 470, 1, null); truck(-2240, ZQ + 330, 1, 'grey'); truck(-2760, ZQ + 470, -1, 'brown');

  /* the block (yard, group A) */
  const LOAD = [...Array(48)].map((_, i) => {
    const b = Math.floor(i / 8), r = i % 8;
    return [...Array(CL.tiers)].map((__, t) => (t === CL.tiers - 1 ? DECK[r][b] : tint()));
  });
  const yardCell = (b: number, r: number): [number, number] => [bayX1(b + 1), -(Z2 + (CJ + 7 - r) * CP) - W];
  for (let b = 0; b < 6; b++) for (let r = 0; r < 8; r++) {
    const [x1, z1] = yardCell(b, r), tn = LOAD[b * 8 + r];
    for (let t = 0; t < CL.tiers; t++) box(x1, z1, t, 1, `side-${tn[t]}`, `end-${tn[t]}`, t === CL.tiers - 1 ? `roof-${tn[t]}` : null);
    feet.push([x1, z1, L, W, CL.tiers * H]);
  }
  /* round 8: the boxes on show in the products section (StowUnfold's tiles), group C: a tier higher on the block,
     packed as yard boxes stand (bays G apart, rows 8 px), in the tiles' grid (columns left to right, rows top to
     bottom) and their colours (each roof's grade as the page paints it, at draw time). PB: their cells (x1, z1), laid
     out again to the tiles' grid at measure time (layout) */
  const suTiles = motion ? [...document.querySelectorAll<HTMLElement>('[data-su] .su__tk')] : [];
  const PN = Math.min(suTiles.length, 48);
  const cellsFor = (cols: number[], rows: number[]): [number, number][] => {
    const C = Math.min(6, Math.max(0, ...cols) + 1), R = Math.min(8, Math.max(0, ...rows) + 1);
    const b0 = Math.floor((6 - C) / 2), r0 = Math.floor((8 - R) / 2);
    return cols.map((c, i) => yardCell(b0 + C - 1 - Math.min(c, C - 1), r0 + Math.min(rows[i], R - 1)));
  };
  let PB = cellsFor([...Array(PN)].map((_, i) => i % 6), [...Array(PN)].map((_, i) => Math.floor(i / 6)));
  const buildProducts = () => {
    grp = 'C';
    PB.forEach(([x1, z1], i) => box(x1, z1, CL.tiers, 1, `p-side-${i}`, `p-end-${i}`, `p-roof-${i}`));
    grp = 'A';
  };
  buildProducts();

  /* the ground, lane lines, rails, the quay edge and wall, the shadows, the water */
  const GX0 = -7400, GX1 = 5000, GZ1 = ZFAR + 2600;
  const FT = PHOTO ? 720 : 360;                                       // the pavement's picture covers 30 m (the earlier one 15)
  quad('floor', [GX0, 0, ZQ], [GX1 - GX0, 0, 0], [0, 0, GZ1 - ZQ], 1, [(GX1 - GX0) / FT, (GZ1 - ZQ) / FT]);
  // its far end dissolves into the photo's own ground (it used to stop at a hard edge)
  if (PHOTO) quad('floor', [GX0, 0, GZ1], [0, 0, ZQ - GZ1], [-2600, 0, 0], 1, [(GZ1 - ZQ) / FT, 2600 / FT], false, [1, 1, 1, 1], [1, 1, 1, 0]);
  if (PHOTO) quad('wear', [GX0, -0.1, ZQ], [GX1 - GX0, 0, 0], [0, 0, GZ1 - ZQ], 1, [(GX1 - GX0) / 2930, (GZ1 - ZQ) / 2930], true);
  // painted lines: worn paint over the pavement (uv: 1 to PT world px)
  const PT = 190, line = (o: V3, dx: number, dz: number, c: RGBA) => quad(PHOTO ? 'paint' : 'white', o, [dx, 0, 0], [0, 0, dz], 1, PHOTO ? [dx / PT, dz / PT] : [1, 1], true, c);
  const laneZ = [A / 2 - 30, A / 2 + (BACK + 1) * CP + 30, Z2 - 40];
  for (const z of laneZ.flatMap((z) => [z, -z])) line([GX0, -0.3, z - 4], GX1 - GX0, 8, [0.93, 0.72, 0.18, 0.85]);
  for (const sZ of [1, -1]) for (let x = GX0; x < GX1; x += 150) line([x, -0.3, sZ * (A / 2 + (BACK + 1) * CP + 150) - 3], 70, 6, [0.92, 0.92, 0.9, 0.65]);
  for (const z of [Z2 - 40, ZFAR + 40]) for (const sZ of [1, -1]) line([GX0, -0.3, sZ * z - 3], GX1 - GX0, 6, [0.2, 0.2, 0.21, 0.85]);
  for (const z of [zTop - 0.143 * STS.h, zTop - 0.5 * STS.h]) line([GX0, -0.3, z - 4], GX1 - GX0, 8, [0.22, 0.22, 0.23, 0.9]);
  line([GX0, -0.3, ZQ + 14], GX1 - GX0, 10, [0.93, 0.72, 0.18, 0.9]);
  quad('white', [GX0, -0.2, ZQ], [GX1 - GX0, 0, 0], [0, 0, 14], 1, [1, 1], true, [0.86, 0.84, 0.8, 1]);
  quad('white', [GX1, 0, ZQ], [GX0 - GX1, 0, 0], [0, YW, 0], 1, [1, 1], false, [0.32, 0.31, 0.3, 1]);
  for (let x = GX0 + 200; x < GX1; x += 420) {                         // bollards
    quad('white', [x, -26, ZQ + 26], [26, 0, 0], [0, 0, 26], 1, [1, 1], false, [0.18, 0.19, 0.2, 1]);
    quad('white', [x + 26, -26, ZQ + 26], [-26, 0, 0], [0, 26, 0], 1, [1, 1], false, [0.12, 0.12, 0.13, 1]);
  }
  /* the walk's line on the aisle floor, like road markings: three lines, nearest first, stretched along the aisle
     so they read from the drone's low angle; the far end of the texture is its top */
  const ROAD = { x0: 410, len: 840, hw: 150, bands: [170, 220, 290], gap: 80, lines: ['THE PARTNERS', 'WHO PUT THEIR', 'TRUST IN US'] };
  // the aisle's wear: the straddle carriers' tyre tracks, oil drips where they wait (under the road paint)
  quad('grime', [-LY - 300, -0.2, A / 2 - 8], [0, 0, -(A - 16)], [LY + 1500, 0, 0], 1, [1, 1], true);
  quad('road', [ROAD.x0 - ROAD.len, -0.4, ROAD.hw], [0, 0, -2 * ROAD.hw], [ROAD.len, 0, 0], 1, [1, 1], true);
  const OX0 = -5800, OX1 = 3400, OZ0 = ZQ, OZ1 = ZFAR + 500;
  quad('shade', [OX0, -0.6, OZ0], [OX1 - OX0, 0, 0], [0, 0, OZ1 - OZ0], 1, [1, 1], true);
  // (round 13: no water: the aerial is framed from the quay edge, so the sea is never seen)

  /* ================================================================ night (dark theme): the yard under its lamps
     Every lamp lights a pool on one light map over the ground (the shader samples it at each surface's x, z: walls
     and roofs near a lamp are lit as the ground under it is); the lamps themselves glow. Geometry with an 'n-'
     texture is drawn only at night, and nothing here draws from the layout's random streams (the yard stays as it is).
     x along the aisle, z across it; the cross roads run along z at x = A/2 and -LY - A/2 (and past the
     neighbouring blocks), the second aisles along x at z = +-(Z2 - AISLE2 / 2). */
  type Lamp = { x: number; z: number; r: number; i: number; col: RGB; y: number; g: number };
  const WARM: RGB = [1, 0.84, 0.6], COOL: RGB = [0.92, 0.96, 1];
  const LAMPS: Lamp[] = [];
  const MAST = 720;                                                      // high masts, 30 m
  const roadZ = Z2 - AISLE2 / 2;
  for (const x of [A / 2, -LY - A / 2, LY + A + A / 2, -2 * LY - A - A / 2]) for (const z of [-2100, -1300, -400, 400, 1300, 2100]) LAMPS.push({ x, z, r: 1150, i: 0.52, col: WARM, y: -MAST, g: 120 });
  for (const x of [-LY / 2, LY / 2 + A, -1.5 * LY - A]) { for (const z of [roadZ, -roadZ]) LAMPS.push({ x, z, r: 1150, i: 0.52, col: WARM, y: -MAST, g: 120 }); LAMPS.push({ x, z: -2300, r: 1150, i: 0.52, col: WARM, y: -MAST, g: 120 }); }
  for (let x = GX0 + 620; x < GX1; x += 840) LAMPS.push({ x, z: ZQ + 70, r: 340, i: 0.42, col: WARM, y: -190, g: 26 });   // the quay's lamp posts
  const CRANES = [-430, -1330, -2240, 760, -3260];
  for (const xc of CRANES) {                                             // the quay cranes' work lights: the apron and the berth
    LAMPS.push({ x: xc, z: zTop - 0.32 * STS.h, r: 640, i: 0.75, col: COOL, y: -566, g: 0 });
    LAMPS.push({ x: xc, z: zTop - 0.8 * STS.h, r: 560, i: 0.5, col: COOL, y: STS.y - 6, g: 0 });
  }
  const RTG: [number, number][] = [[bayX1(3) + L / 2, 1290], [bayX1(7) + L / 2, -1180], [bayX1(5, -(LY + A)) + L / 2, 1500], [bayX1(2, -(LY + A)) + L / 2, -1300], [bayX1(1, LY + A) + L / 2, 1100], [bayX1(6, LY + A) + L / 2, -1600]];
  for (const [x, z] of RTG) LAMPS.push({ x, z, r: 400, i: 0.6, col: COOL, y: -HT - 116, g: 40 });
  // the masts and lamp posts themselves (dark steel), and every lamp's glow, seen from any side and from above
  const pole = (x: number, z: number, h: number, w: number) => {
    const s2 = w / 2, cs = (k: number): RGBA => [0.36 * k, 0.37 * k, 0.4 * k, 1];
    quad('n-pole', [x - s2, -h, z + s2], [w, 0, 0], [0, h, 0], 1, [1, 1], false, cs(LUX.pz));
    quad('n-pole', [x + s2, -h, z - s2], [-w, 0, 0], [0, h, 0], 1, [1, 1], false, cs(LUX.nz));
    quad('n-pole', [x + s2, -h, z + s2], [0, 0, -w], [0, h, 0], 1, [1, 1], false, cs(LUX.px));
    quad('n-pole', [x - s2, -h, z - s2], [0, 0, w], [0, h, 0], 1, [1, 1], false, cs(LUX.nx));
  };
  const GLOWS: number[][] = [];                                          // told to scripts/yard_lights.py, for the photographs
  const glowAt = (x: number, y: number, z: number, g: number, col: RGB) => {
    GLOWS.push([x, y, z, g, col[2]]);
    const c: RGBA = [col[0], col[1], col[2], 1];
    quad('n-glow', [x - g, y, z - g], [2 * g, 0, 0], [0, 0, 2 * g], 1, [1, 1], true, c);
    quad('n-glow', [x - g, y - g, z], [2 * g, 0, 0], [0, 2 * g, 0], 1, [1, 1], true, c);
    quad('n-glow', [x, y - g, z - g], [0, 0, 2 * g], [0, 2 * g, 0], 1, [1, 1], true, c);
  };
  for (const lp of LAMPS) {
    if (lp.y === -MAST) { pole(lp.x, lp.z, MAST, 12); quad('n-pole', [lp.x - 30, -MAST - 8, lp.z - 30], [60, 0, 0], [0, 0, 60], 1, [1, 1], false, [0.3, 0.31, 0.33, 1]); }
    else if (lp.y === -190) pole(lp.x, lp.z, 190, 8);
    if (lp.g) glowAt(lp.x, lp.y + (lp.y === -MAST ? -16 : 0), lp.z, lp.g, lp.col);   // a mast's lamps ring its head: the glow round it
  }
  for (const xc of CRANES) {                                             // floodlights along the cranes' legs and booms
    for (const fz of [0.143, 0.5]) for (const fx of [0.059, 0.956]) glowAt(xc - STS.w / 2 + fx * STS.w, -566, zTop - fz * STS.h, 34, COOL);
    for (const fz of [0.62, 0.78, 0.93]) glowAt(xc, STS.y - 8, zTop - fz * STS.h, 46, COOL);
  }
  // the trucks' headlights on the ground ahead of them
  for (const [x, z, dir] of trucks) {
    const fx = x + (dir * TRK.w) / 2;
    quad('n-beam', dir > 0 ? [fx, -0.5, z - 90] : [fx, -0.5, z + 90], [dir * 420, 0, 0], [0, 0, dir * 180], 1, [1, 1], true, [1, 0.92, 0.75, 1]);
    glowAt(fx, -46, z + 24, 9, WARM); glowAt(fx, -46, z - 24, 9, WARM);
  }

  grp = 'A';

  /* ================================================================ textures */
  const POT = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(1, n)));
  const MAXT = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
  // (round 13, speed: decoded off the main thread before it is used, or the upload decodes it: the floor took 62 ms)
  const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const im = new Image(); im.decoding = 'async'; im.onload = () => void im.decode().catch(() => {}).then(() => ok(im)); im.onerror = no; im.src = src; });
  // the client logos: a viewBox-only SVG has no size of its own, so give it one before drawing it
  // round 12 (speed): start-up work waits for the page to be still (near.ts calm), unless the yard is about to show
  const soon = () => track.getBoundingClientRect().top < innerHeight * 0.6;
  const loadLogo = async (src: string) => {
    if (!src.endsWith('.svg')) return load(src);
    const txt = await (await fetch(src)).text();
    const vb = txt.match(/viewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/);
    const fixed = vb && !/<svg[^>]*\swidth=/.test(txt) ? txt.replace('<svg', `<svg width="${vb[1]}" height="${vb[2]}"`) : txt;
    return load(URL.createObjectURL(new Blob([fixed], { type: 'image/svg+xml' })));
  };
  /* the CSS filter chains of parts.ts (hue-rotate, saturate, brightness) as colour matrices (sRGB), applied to pixels */
  /* round 12 (speed): a pixel pass done in bands of about 64k pixels with a breath between, so a 1024 x 256 face is
     four short tasks instead of one 60-80 ms one on a phone */
  const pix = async (ctx: CanvasRenderingContext2D, w: number, h: number, fn: (d: Uint8ClampedArray) => void) => {
    const step = Math.max(1, Math.ceil(h / Math.max(1, Math.ceil((w * h) / 65536))));
    for (let y = 0; y < h; y += step) {
      const hh = Math.min(step, h - y), d = ctx.getImageData(0, y, w, hh);
      fn(d.data); ctx.putImageData(d, 0, y);
      if (y + step < h) await breathe();
    }
  };
  const filtMats = (f: string) => {
    const ops = [...f.matchAll(/(hue-rotate|saturate|brightness)\(([-\d.]+)(deg)?\)/g)].map((m) => [m[1], parseFloat(m[2])] as const);
    return ops.map(([op, v]) => {
      if (op === 'brightness') return [v, 0, 0, 0, v, 0, 0, 0, v];
      if (op === 'saturate') return [0.213 + 0.787 * v, 0.715 - 0.715 * v, 0.072 - 0.072 * v, 0.213 - 0.213 * v, 0.715 + 0.285 * v, 0.072 - 0.072 * v, 0.213 - 0.213 * v, 0.715 - 0.715 * v, 0.072 + 0.928 * v];
      const c = Math.cos((v * Math.PI) / 180), s = Math.sin((v * Math.PI) / 180);
      return [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928, 0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283, 0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072];
    });
  };
  const filtPx = (p: Uint8ClampedArray, mats: number[][]) => {
    for (let i = 0; i < p.length; i += 4) {
      let r = p[i] / 255, g = p[i + 1] / 255, b = p[i + 2] / 255;
      for (const m of mats) {
        const R = m[0] * r + m[1] * g + m[2] * b, Gg = m[3] * r + m[4] * g + m[5] * b, B = m[6] * r + m[7] * g + m[8] * b;
        r = clamp(R); g = clamp(Gg); b = clamp(B);
      }
      p[i] = r * 255; p[i + 1] = g * 255; p[i + 2] = b * 255;
    }
  };
  const filt = (ctx: CanvasRenderingContext2D, w: number, h: number, f: string) => {
    if (!f || f === 'none') return;
    const mats = filtMats(f), d = ctx.getImageData(0, 0, w, h);
    filtPx(d.data, mats); ctx.putImageData(d, 0, 0);
  };
  const mkCanvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  /* the container sprites are cut-outs with a clear margin round the steel: crop to the steel, or every face stops
     short of its box's edges and the boxes gape at the corners (measured from the sprites' alpha) */
  type Crop = [number, number, number, number];
  const CROP: Record<string, Crop> = { side: [0.025, 0.042, 0.975, 0.958], end: [0.025, 0.033, 0.969, 0.967], roof: [0.004, 0.017, 0.996, 0.983], roof600: [0.002, 0.009, 0.998, 0.991] };
  const drawCrop = (ctx: CanvasRenderingContext2D, im: HTMLImageElement | HTMLCanvasElement | ImageBitmap, c: Crop, w: number, h: number, x = 0, y = 0) =>
    ctx.drawImage(im, c[0] * im.width, c[1] * im.height, (c[2] - c[0]) * im.width, (c[3] - c[1]) * im.height, x, y, w, h);
  /* a client's box face: the steel, tinted, with the mark painted on (as Roof.astro does it on the roof) */
  /* round 12 (speed): the recoloured steel is the slow part (a pixel pass per face). Boxes share a handful of colours, so
     each colour is recoloured once per face kind and copied from then on (about 10 passes instead of 66) */
  const steel = new Map<string, HTMLCanvasElement>();
  const steelA = async (base: HTMLImageElement, crop: Crop, c: Client, w: number, h: number, kind: 'side' | 'roof' | 'end') => {
    const key = `${kind}|${w}x${h}|${c.tint}`;
    if (steel.has(key)) return;
    const st = mkCanvas(w, h), sx = st.getContext('2d', { willReadFrequently: true })!;
    drawCrop(sx, base, crop, w, h);
    if (c.tint && c.tint !== 'none') { const mats = filtMats(c.tint); await pix(sx, w, h, (d) => filtPx(d, mats)); }
    steel.set(key, st);
  };
  const paintA = async (base: HTMLImageElement, crop: Crop, c: Client, logo: HTMLImageElement | null, w: number, h: number, kind: 'side' | 'roof' | 'end') => {
    await steelA(base, crop, c, w, h, kind);
    return paint(base, crop, c, logo, w, h, kind);
  };
  const paint = (base: HTMLImageElement, crop: Crop, c: Client, logo: HTMLImageElement | null, w: number, h: number, kind: 'side' | 'roof' | 'end') => {
    const key = `${kind}|${w}x${h}|${c.tint}`;
    let st = steel.get(key);
    if (!st) {
      st = mkCanvas(w, h);
      const sx = st.getContext('2d', { willReadFrequently: true })!;
      drawCrop(sx, base, crop, w, h);
      filt(sx, w, h, c.tint);
      steel.set(key, st);
    }
    const cv = mkCanvas(w, h), ctx = cv.getContext('2d')!;
    ctx.drawImage(st, 0, 0);
    if (kind === 'end') return cv;
    const panel = c.ink === 'dark' || c.ink === 'plate';
    const bw = (panel ? 0.46 : kind === 'roof' ? 0.54 : 0.52) * w, bh = (panel ? 0.7 : kind === 'roof' ? 0.62 : 0.64) * h;
    const bx = (w - bw) / 2, by = (h - bh) / 2;
    if (c.ink === 'word') {
      // round 11: a company with no artwork here yet: its name stencilled across the box in capitals
      const name = c.name.toUpperCase(), font = (px: number) => `700 ${px}px "Anek Latin Variable", "Anek Latin", system-ui, sans-serif`;
      let px = Math.round(h * (kind === 'roof' ? 0.36 : 0.3));
      ctx.font = font(px);
      const mw = ctx.measureText(name).width, room = w * 0.8;
      if (mw > room) { px = Math.floor((px * room) / mw); ctx.font = font(px); }
      ctx.save(); ctx.fillStyle = 'rgba(246,242,232,.92)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 2;
      ctx.fillText(name, w / 2, h * 0.53);
      ctx.restore();
      return cv;
    }
    if (c.more) {
      ctx.fillStyle = '#16181a'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      ctx.font = `600 ${Math.round(h * 0.42)}px "IBM Plex Mono", monospace`;
      ctx.fillText(c.name.replace(' more', ''), w * 0.42, h * 0.52);
      ctx.font = `500 ${Math.round(h * 0.13)}px "IBM Plex Mono", monospace`;
      ctx.fillText('MORE IMPORTERS', w * 0.72, h * 0.54);
      return cv;
    }
    if (panel) {
      const gr = ctx.createLinearGradient(0, by, 0, by + bh); gr.addColorStop(0, '#F2EDE0'); gr.addColorStop(1, '#E2DAC6');
      ctx.fillStyle = gr; ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 1; ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
    }
    if (logo && logo.naturalWidth) {
      const pad = panel ? h * 0.08 : 0, aw = bw - 2 * pad, ah = bh - 2 * pad;
      const k = Math.min(aw / logo.naturalWidth, ah / logo.naturalHeight), lw = logo.naturalWidth * k, lh = logo.naturalHeight * k;
      ctx.save();
      if (panel) ctx.globalCompositeOperation = 'multiply';
      if (c.ink === 'light') { ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 2; }
      ctx.drawImage(logo, bx + (bw - lw) / 2, by + (bh - lh) / 2, lw, lh);
      ctx.restore();
    }
    return cv;
  };

  /* the road paint: worn white thermoplastic, thinnest in the wheel paths */
  const roadTex = () => {
    const w = 512, h = 2048, cv = mkCanvas(w, h), ctx = cv.getContext('2d')!;
    // the farther a line, the longer it is painted (as real road words are), so all three read alike from the drone
    const pxw = h / ROAD.len;
    const font = (s: number) => `700 ${s}px "Anek Latin Variable", "Anek Latin", system-ui, sans-serif`;
    ctx.font = font(100);
    const sx = Math.min(...ROAD.lines.map((l) => (w - 56) / ctx.measureText(l).width));   // cap height ~0.69 em
    ctx.fillStyle = 'rgba(242,238,228,0.94)'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    let y = h;                                                          // the texture's bottom is the near end
    ROAD.lines.forEach((l, i) => { const b = ROAD.bands[i] * pxw; ctx.setTransform(sx, 0, 0, b / 69, w / 2, y); ctx.fillText(l, 0, 0); y -= b + ROAD.gap * pxw; });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 3200; i++) {
      const r = 0.6 + rnd2() * 2.8;
      ctx.globalAlpha = 0.12 + rnd2() * 0.6;
      ctx.beginPath(); ctx.ellipse(rnd2() * w, rnd2() * h, r, r * (1 + rnd2() * 2.5), 0, 0, 7); ctx.fill();
    }
    for (const cx of [w * 0.3, w * 0.7]) {
      const g = ctx.createLinearGradient(cx - 46, 0, cx + 46, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.3; ctx.fillStyle = g; ctx.fillRect(cx - 46, 0, 92, h);
    }
    return cv;
  };
  const texs = new Map<string, WebGLTexture>();
  // a painted box face not ready yet: the plain grey steel of its kind (round 12)
  const texOf = (key: string) => { const m = /^[cpw]-(side|end|roof)-/.exec(key); return m ? texs.get(`${m[1]}-grey`) : undefined; };
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  // (round 13, speed: asked once; getParameter waits for the GPU to catch up, and it was asked on every upload)
  const ANISO = aniso ? Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number) : 1;
  /* power-of-two sizes everywhere (WebGL 1 needs them for mipmaps and repeat); size: a fixed one */
  const upload = (key: string, src: HTMLImageElement | HTMLCanvasElement | ImageBitmap, repeat: boolean | 'mirror' = false, crop?: Crop, size?: [number, number]) => {
    let img: HTMLImageElement | HTMLCanvasElement | ImageBitmap = src;
    const c = crop ?? [0, 0, 1, 1];
    const [cw, ch] = size ?? [Math.min(2048, POT((c[2] - c[0]) * src.width)), Math.min(2048, POT((c[3] - c[1]) * src.height))];
    if (crop || cw !== src.width || ch !== src.height) { const cv = mkCanvas(cw, ch); drawCrop(cv.getContext('2d')!, src, c, cw, ch); img = cv; }
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const wrap = repeat === 'mirror' ? gl.MIRRORED_REPEAT : repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, ANISO);
    texs.set(key, t);
  };
  const flatTex = (draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, w = 64, h = 64) => { const c = mkCanvas(w, h); draw(c.getContext('2d')!, w, h); return c; };
  /* every shadow and the contact shade round every footprint, on one texture over the ground: a shadow falling
     across another never darkens twice */
  /* the aisle's wear, along its length (the texture's height): two soft tyre tracks each way, drips, scuffs */
  const grimeTex = () => {
    const w = 256, h = 2048, cv = mkCanvas(w, h), ctx = cv.getContext('2d')!;
    for (const cx of [0.17, 0.39, 0.61, 0.83]) {
      for (let k = 0; k < 7; k++) {
        const x = cx * w + (rnd2() - 0.5) * 16, bw = 5 + rnd2() * 9;
        const g = ctx.createLinearGradient(x - bw, 0, x + bw, 0);
        g.addColorStop(0, 'rgba(28,24,20,0)'); g.addColorStop(0.5, `rgba(28,24,20,${(0.05 + rnd2() * 0.06).toFixed(3)})`); g.addColorStop(1, 'rgba(28,24,20,0)');
        ctx.fillStyle = g; ctx.fillRect(x - bw, 0, 2 * bw, h);
      }
    }
    // patchy: the tracks fade in and out along the aisle
    ctx.globalCompositeOperation = 'destination-out';
    for (let y = 0; y < h; y += 24) { ctx.fillStyle = `rgba(0,0,0,${(rnd2() * 0.55).toFixed(3)})`; ctx.fillRect(0, y, w, 24 + rnd2() * 30); }
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 70; i++) {
      const x = (0.12 + rnd2() * 0.76) * w, y = rnd2() * h, r = 3 + rnd2() * 12;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(20,17,14,${(0.12 + rnd2() * 0.2).toFixed(3)})`); g.addColorStop(1, 'rgba(20,17,14,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r, r * (1.5 + rnd2() * 2.5), 0, 0, 7); ctx.fill();
    }
    return cv;
  };
  const shadeTex = () => {
    const cw = 2048, ch = 1024, sx = cw / (OX1 - OX0), sz = ch / (OZ1 - OZ0);
    const X = (x: number) => (x - OX0) * sx, Z = (z: number) => (z - OZ0) * sz;
    const sh = mkCanvas(cw, ch), s = sh.getContext('2d')!, ao = mkCanvas(cw, ch), a = ao.getContext('2d')!;
    s.fillStyle = '#0b1320'; a.fillStyle = '#0b1320';
    for (const [x1, z1, lx, lz, h] of feet) {
      const dx = SUN.x * h, dz = SUN.z * h, x2 = x1 + lx, z2 = z1 + lz;
      s.beginPath(); s.moveTo(X(x1), Z(z2)); s.lineTo(X(x1), Z(z1)); s.lineTo(X(x1 + dx), Z(z1 + dz)); s.lineTo(X(x2 + dx), Z(z1 + dz));
      s.lineTo(X(x2 + dx), Z(z2 + dz)); s.lineTo(X(x2), Z(z2)); s.closePath(); s.fill();
      a.fillRect(X(x1) - 2, Z(z1) - 2, lx * sx + 4, lz * sz + 4);
    }
    const c = mkCanvas(cw, ch), ctx = c.getContext('2d')!;
    ctx.filter = 'blur(1px)'; ctx.globalAlpha = 0.34; ctx.drawImage(sh, 0, 0);
    ctx.filter = 'blur(3px)'; ctx.globalAlpha = 0.3; ctx.drawImage(ao, 0, 0);
    return c;
  };

  /* night: every lamp's pool on one map over the whole area (lit colour per texel, added) */
  const LX0 = -7600, LX1 = 5200, LZ0 = -5200, LZ1 = 4600;
  const luxTex = () => {
    const cw = 1024, ch = 1024, c = mkCanvas(cw, ch), ctx = c.getContext('2d')!, sx = cw / (LX1 - LX0), sz = ch / (LZ1 - LZ0);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cw, ch);
    ctx.globalCompositeOperation = 'lighter';
    for (const lp of LAMPS) {
      const [r, g, b] = lp.col.map((v) => Math.round(v * 255)), gr = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      for (const [t, k] of [[0, 1], [0.18, 0.82], [0.42, 0.36], [0.68, 0.08], [1, 0]]) gr.addColorStop(t, `rgba(${r},${g},${b},${(lp.i * k).toFixed(3)})`);
      ctx.save(); ctx.translate((lp.x - LX0) * sx, (lp.z - LZ0) * sz); ctx.scale(lp.r * sx, lp.r * sz);
      ctx.fillStyle = gr; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
    }
    return c;
  };
  const glowTex = () => flatTex((ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    for (const [t, a] of [[0, 1], [0.08, 0.95], [0.18, 0.5], [0.4, 0.16], [0.7, 0.04], [1, 0]]) g.addColorStop(t, `rgba(255,255,255,${a})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, 128, 128);
  const beamTex = () => {
    const w = 256, h = 128, cone = mkCanvas(w, h), k = cone.getContext('2d')!;
    const g = k.createRadialGradient(0, h / 2, 0, 0, h / 2, w);
    for (const [t, a] of [[0, 0.62], [0.35, 0.3], [0.7, 0.1], [1, 0]]) g.addColorStop(t, `rgba(255,255,255,${a})`);
    k.fillStyle = g; k.beginPath(); k.moveTo(0, h / 2 - 6); k.lineTo(w, 8); k.lineTo(w, h - 8); k.lineTo(0, h / 2 + 6); k.closePath(); k.fill();
    return flatTex((ctx) => { ctx.filter = 'blur(7px)'; ctx.drawImage(cone, 0, 0); }, w, h);
  };


  /* a picture through a CSS filter chain exactly as the browser applies it to the tiles: each function in turn, in
     sRGB, clamped after each (hue-rotate, saturate, brightness, contrast: the tints in data/site.ts) */
  const tinted = async (src: HTMLImageElement, crop: Crop, w: number, h: number, chain: string) => {
    const cv = mkCanvas(w, h), ctx = cv.getContext('2d', { willReadFrequently: true })!;
    drawCrop(ctx, src, crop, w, h);
    const fns = [...(chain || '').matchAll(/(hue-rotate|saturate|brightness|contrast)\(([-\d.]+)(deg|%)?\)/g)].map((m) => {
      const v = parseFloat(m[2]) / (m[3] === '%' ? 100 : 1);
      if (m[1] === 'brightness') return [v, 0, 0, 0, v, 0, 0, 0, v, 0];
      if (m[1] === 'contrast') return [v, 0, 0, 0, v, 0, 0, 0, v, 0.5 - 0.5 * v];
      if (m[1] === 'saturate') return [0.213 + 0.787 * v, 0.715 - 0.715 * v, 0.072 - 0.072 * v, 0.213 - 0.213 * v, 0.715 + 0.285 * v, 0.072 - 0.072 * v, 0.213 - 0.213 * v, 0.715 - 0.715 * v, 0.072 + 0.928 * v, 0];
      const c = Math.cos((v * Math.PI) / 180), sn = Math.sin((v * Math.PI) / 180);
      return [0.213 + c * 0.787 - sn * 0.213, 0.715 - c * 0.715 - sn * 0.715, 0.072 - c * 0.072 + sn * 0.928, 0.213 - c * 0.213 + sn * 0.143, 0.715 + c * 0.285 + sn * 0.14, 0.072 - c * 0.072 - sn * 0.283, 0.213 - c * 0.213 - sn * 0.787, 0.715 - c * 0.715 + sn * 0.715, 0.072 + c * 0.928 + sn * 0.072, 0];
    });
    if (!fns.length) return cv;
    const k = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
    await pix(ctx, w, h, (d) => {
      for (let i = 0; i < d.length; i += 4) {
        let r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
        for (const M of fns) { const r2 = k(M[0] * r + M[1] * g + M[2] * b + M[9]), g2 = k(M[3] * r + M[4] * g + M[5] * b + M[9]); b = k(M[6] * r + M[7] * g + M[8] * b + M[9]); r = r2; g = g2; }
        d[i] = r * 255; d[i + 1] = g * 255; d[i + 2] = b * 255;
      }
    });
    return cv;
  };
  const buildTextures = async () => {
    await calm(soon, 1200);
    const T = PHOTO ? '/images/lab/yard/' : '/images/lab/tint/', WHOLE: Crop = [0, 0, 1, 1];
    const jobs: Promise<void>[] = [];
    // round 12 (speed): one picture onto the GPU per breath (they used to land several to a frame: 65-86 ms on a phone)
    let line = Promise.resolve();
    type Src = HTMLImageElement | HTMLCanvasElement;
    /* round 13 (speed): a picture goes up as an ImageBitmap, cropped, sized and decoded off the main thread
       (near.ts fileBitmap); handing WebGL the <img> made Chrome decode it again on the spot (the yard floor: 62 ms
       on a phone) */
    const bitmap = (im: HTMLImageElement, crop?: Crop, size?: [number, number]) => {
      const c = crop ?? [0, 0, 1, 1];
      return fileBitmap(im, { crop, size: size ?? [Math.min(2048, POT((c[2] - c[0]) * im.width)), Math.min(2048, POT((c[3] - c[1]) * im.height))] });
    };
    const up = (key: string, src: Src | (() => Src), repeat: boolean | 'mirror' = false, crop?: Crop, size?: [number, number]) => {
      line = line.then(breathe).then(async () => {
        const s = typeof src === 'function' ? src() : src;
        const bm = s instanceof HTMLImageElement ? await bitmap(s, crop, size) : null;
        if (bm) { upload(key, bm, repeat); bm.close(); } else upload(key, s, repeat, crop, size);
      });
      return line;
    };
    // walls and ends repeat (a stack of one colour repeats its box up the face); roofs do not
    for (const n of TINTS) for (const p of ['side', 'end', 'roof']) jobs.push(load(`${T}${p}-${n}.webp`).then((im) => up(`${p}-${n}`, im, PHOTO || p !== 'roof', PHOTO ? undefined : CROP[p])));
    jobs.push(load(PHOTO ? `${T}ground-1024.webp` : '/images/lab/yard-floor-1024.webp').then((im) => up('floor', im, true)));
    if (PHOTO) jobs.push(load(`${T}paint-256.webp`).then((im) => up('paint', im, true)), load(`${T}wear-512.webp`).then((im) => up('wear', im, true)), load(`${T}steel-512.webp`).then((im) => up('steel', im, true)));
    jobs.push(load('/images/drone/crane-544.webp').then((im) => up('crane', im, false, undefined, [512, 1024])));
    jobs.push(load('/images/drone/truck-660.webp').then((im) => up('truck', im, false, undefined, [512, 128])));
    void up('white', () => flatTex((ctx, w, h) => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }, 4, 4));
    void up('n-pole', () => flatTex((ctx, w, h) => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }, 4, 4));
    void up('n-glow', () => glowTex(), false, undefined, [128, 128]);
    void up('n-beam', () => beamTex(), false, undefined, [256, 128]);
    void up('n-lux', () => luxTex(), false, undefined, [1024, 1024]);
    void up('shade', () => shadeTex(), false, undefined, [2048, 1024]);
    void up('grime', () => grimeTex(), false, undefined, [256, 2048]);
    // the clients' boxes (and the road paint) need the site's fonts
    await document.fonts?.ready;
    await line;
    upload('road', roadTex(), false, undefined, [512, 2048]); await breathe();
    const [bSide, bEnd, bRoof] = await Promise.all([load('/images/container-side-800.webp'), load('/images/container-end-320.webp'), load('/images/drone/container-600.webp')]);
    // the partners' boxes in the yard: the photographed steel in one clean hue, which the tints recolour
    const [cSide, cRoof] = PHOTO ? await Promise.all([load(`${T}base-side.webp`), load(`${T}base-roof.webp`)]) : [bSide, bRoof];
    // the products' boxes: the tiles' own pictures (the roof whole, as .su__roof shows it) in each tile's tint, one
    // box at a time with a breath between (the page's night grade on top is applied at draw time)
    const later: Promise<void>[] = [];
    later.push((async () => {
      // (photo look: first in the yard's own steel; the flight down turns them into the tiles' pictures, pass C)
      if (PHOTO) for (let i = 0; i < PN; i++) {
        const tn = suTiles[i].style.getPropertyValue('--tint').trim();
        upload(`w-roof-${i}`, await tinted(cRoof, WHOLE, 512, 128, tn)); upload(`w-side-${i}`, await tinted(cSide, WHOLE, 512, 128, tn)); await calm(soon, 150);
        upload(`w-end-${i}`, await tinted(bEnd, CROP.end, 128, 128, tn)); await calm(soon, 150);
      }
      for (let i = 0; i < PN; i++) {
        const tn = suTiles[i].style.getPropertyValue('--tint').trim();
        upload(`p-roof-${i}`, await tinted(bRoof, [0, 0, 1, 1], 1024, 256, tn)); await calm(soon, 150);
        upload(`p-side-${i}`, await tinted(bSide, CROP.side, 1024, 256, tn)); upload(`p-end-${i}`, await tinted(bEnd, CROP.end, 256, 256, tn)); await calm(soon, 150);
      }
    })());
    // painted one box face at a time with a breath between (each is a pixel filter pass): no long task mid-scroll
    const logos = clients.map((c) => (c.logo ? loadLogo(c.logo).catch(() => null) : Promise.resolve(null)));
    later.push((async () => {
      for (let i = 0; i < clients.length; i++) {
        const c = clients[i], logo = await logos[i];
        upload(`c-side-${i}`, await paintA(cSide, PHOTO ? WHOLE : CROP.side, c, logo, 1024, 256, 'side')); await calm(soon, 150);
        upload(`c-roof-${i}`, await paintA(cRoof, PHOTO ? WHOLE : CROP.roof600, c, logo, 1024, 204, 'roof')); await calm(soon, 150);
        upload(`c-end-${i}`, await paintA(bEnd, CROP.end, c, null, 256, 256, 'end')); await calm(soon, 150);
      }
      for (let j = 0; j < extra.length; j++) {
        const c = extra[j], i = XT0 + j, logo = c.logo ? await loadLogo(c.logo).catch(() => null) : null;
        if (c.logo && !logo) c.ink = 'word';                       // its artwork did not load: the name instead
        upload(`c-side-${i}`, await paintA(cSide, PHOTO ? WHOLE : CROP.side, c, logo, 1024, 256, 'side')); await calm(soon, 150);
        upload(`c-roof-${i}`, await paintA(cRoof, PHOTO ? WHOLE : CROP.roof600, c, logo, 1024, 204, 'roof')); upload(`c-end-${i}`, await paintA(bEnd, CROP.end, c, null, 256, 256, 'end')); await calm(soon, 150);
      }
    })());
    await Promise.all(jobs);
    // round 12 (speed): the painted boxes finish in the background, one face at a time while the page is still; until
    // then a box shows plain steel of its kind (texOf), never a hole
    void Promise.all(later).then(() => { painted = true; kick(); sizeGlow(); void air.paint([...pinEls.filter((_, k) => pinWH[k][0]), glowEl]).then(() => { primed = true; }); });
    // the light map stays on unit 1 for every draw
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texs.get('n-lux')!); gl.activeTexture(gl.TEXTURE0);
    gl.uniform4f(uLB, LX0, LZ0, 1 / (LX1 - LX0), 1 / (LZ1 - LZ0));
  };

  /* ================================================================ GL */
  // k, ky: no longer used (round 8: 1, 0). lum dims the yard round the load; e lights a partner's box; sat weathers the yard's paint
  const VS = `attribute vec3 p;attribute vec2 t;attribute vec4 c;uniform mat4 M;uniform float k;uniform float ky;varying vec2 vt;varying vec4 vc;varying float vd;varying vec3 vw;
void main(){vw=vec3(p.x,ky+(p.y-ky)*k,p.z);vec4 q=M*vec4(vw,1.);gl_Position=q;vt=t;vc=c;vd=q.w;}`;
  // night: nt lights a surface by the moon (a navy ambient) and the lamps (the light map lx at its x, z; LB its
  // bounds), the drone's own light (DL: x, z, 1/radius, strength) and, on a partner's box, its own lamp (pe).
  // Then a grade (GA, contrast GC, GH: a CSS filter chain as matrices): the products' boxes as the page paints their tiles.
  const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vt;varying vec4 vc;varying float vd;varying vec3 vw;uniform sampler2D s;uniform sampler2D lx;uniform vec3 F;uniform float fd;uniform float cut;uniform float a;uniform float lum;uniform float e;uniform float sat;
uniform float nt;uniform vec4 LB;uniform vec4 DL;uniform float pe;uniform mat3 GA;uniform float GC;uniform mat3 GH;
void main(){vec4 x=texture2D(s,vt);if(x.a<cut)discard;vec3 c=x.rgb*vc.rgb;c=mix(vec3(dot(c,vec3(.299,.587,.114))),c,sat);
if(nt>0.){vec3 Lm=texture2D(lx,(vw.xz-LB.xy)*LB.zw).rgb*mix(1.,.42,smoothstep(-430.,-560.,vw.y));vec2 dd=(vw.xz-DL.xy)*DL.z;
vec3 lit=vec3(.045,.06,.105)+Lm*1.7+DL.w*exp(-dot(dd,dd))*vec3(.9,.94,1.)+pe*vec3(1.,.86,.62)+smoothstep(600.,3600.,vd)*fd*2380.*vec3(.62,.5,.36);c=mix(c,c*lit,nt);}
c=c*lum*(1.+.42*e)+e*vec3(.14,.09,.03);
c=clamp(GA*c,0.,1.);c=clamp((c-.5)*GC+.5,0.,1.);c=GH*c;
float f=clamp(1.-exp(-vd*fd),0.,mix(.94,.62,step(.001,nt)));gl_FragColor=vec4(mix(c,F,f),x.a*vc.a*a);}`;
  const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { root.classList.remove('is-gl'); }
  gl.useProgram(prog);
  const aP = gl.getAttribLocation(prog, 'p'), aT = gl.getAttribLocation(prog, 't'), aC = gl.getAttribLocation(prog, 'c');
  const U = (n: string) => gl.getUniformLocation(prog, n);
  const uM = U('M'), uF = U('F'), uFd = U('fd'), uCut = U('cut'), uA = U('a'), uK = U('k'), uKY = U('ky'), uLum = U('lum'), uE = U('e'), uSat = U('sat');
  const uNt = U('nt'), uLB = U('LB'), uDL = U('DL'), uPe = U('pe'), uGA = U('GA'), uGC = U('GC'), uGH = U('GH');
  gl.uniform1i(U('s'), 0); gl.uniform1i(U('lx'), 1);
  /* a grade: a CSS filter chain (brightness, saturate, contrast, hue-rotate, in that order) */
  type Grade = { b: number; s: number; c: number; h: number };
  const NOGRADE: Grade = { b: 1, s: 1, c: 1, h: 0 };
  const gradeOf = (f: string, g: Grade = { ...NOGRADE }) => {
    for (const m of (f || '').matchAll(/(brightness|saturate|contrast|hue-rotate)\(([-\d.]+)(%|deg|rad|turn)?\)/g)) {
      let v = parseFloat(m[2]); if (m[3] === '%') v /= 100;
      if (m[1] === 'hue-rotate') g.h += m[3] === 'rad' ? (v * 180) / Math.PI : m[3] === 'turn' ? v * 360 : v;
      else if (m[1] === 'brightness') g.b *= v; else if (m[1] === 'saturate') g.s *= v; else g.c *= v;
    }
    return g;
  };
  // column-major for uniformMatrix3fv: brightness then saturate (the CSS matrix), and the CSS hue-rotate matrix
  const setGrade = (g: Grade) => {
    const v = g.s, b = g.b;
    const S = [0.213 + 0.787 * v, 0.715 - 0.715 * v, 0.072 - 0.072 * v, 0.213 - 0.213 * v, 0.715 + 0.285 * v, 0.072 - 0.072 * v, 0.213 - 0.213 * v, 0.715 - 0.715 * v, 0.072 + 0.928 * v];
    gl.uniformMatrix3fv(uGA, false, new Float32Array([S[0] * b, S[3] * b, S[6] * b, S[1] * b, S[4] * b, S[7] * b, S[2] * b, S[5] * b, S[8] * b]));
    gl.uniform1f(uGC, g.c);
    const c = Math.cos((g.h * Math.PI) / 180), s2 = Math.sin((g.h * Math.PI) / 180);
    const R = [0.213 + c * 0.787 - s2 * 0.213, 0.715 - c * 0.715 - s2 * 0.715, 0.072 - c * 0.072 + s2 * 0.928, 0.213 - c * 0.213 + s2 * 0.143, 0.715 + c * 0.285 + s2 * 0.14, 0.072 - c * 0.072 - s2 * 0.283, 0.213 - c * 0.213 - s2 * 0.787, 0.715 - c * 0.715 + s2 * 0.715, 0.072 + c * 0.928 + s2 * 0.072];
    gl.uniformMatrix3fv(uGH, false, new Float32Array([R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]]));
  };
  setGrade(NOGRADE);
  // one interleaved buffer: p(3) t(2) c(4), two triangles per quad; opaque batches first
  type Draw = { grp: Grp; tex: string; first: number; count: number; blend: boolean; who: number; pi: number; yard: boolean; night: boolean; emit: boolean };
  const draws: Draw[] = [];
  const encode = (quads: Quad[], out: Float32Array, n: number) => {
    for (const { o, u, v, c, r, c2 } of quads) {
      const P1: V3 = [o[0] + u[0], o[1] + u[1], o[2] + u[2]], P2: V3 = [P1[0] + v[0], P1[1] + v[1], P1[2] + v[2]], P3: V3 = [o[0] + v[0], o[1] + v[1], o[2] + v[2]];
      const cb = c2 ?? c;                                              // the far edge along v (a wall's foot)
      for (const [Pp, s, t, k] of [[o, 0, 0, c], [P1, r[0], 0, c], [P2, r[0], r[1], cb], [o, 0, 0, c], [P2, r[0], r[1], cb], [P3, 0, r[1], cb]] as [V3, number, number, RGBA][]) {
        out[n++] = Pp[0]; out[n++] = Pp[1]; out[n++] = Pp[2]; out[n++] = s; out[n++] = t; out[n++] = k[0]; out[n++] = k[1]; out[n++] = k[2]; out[n++] = k[3];
      }
    }
    return n;
  };
  {
    const order = [...batches.values()].sort((a, b) => Number(a.blend) - Number(b.blend));
    const all = new Float32Array(order.reduce((s, b) => s + b.quads.length, 0) * 54);
    let n = 0;
    for (const { grp: g, tex, quads, blend } of order) {
      const first = n / 9;
      n = encode(quads, all, n);
      const m = tex.match(/^c-\w+-(\d+)$/), pm = tex.match(/^p-\w+-(\d+)$/);
      draws.push({ grp: g, tex, first, count: n / 9 - first, blend, who: m ? +m[1] : -1, pi: pm ? +pm[1] : -1, yard: /^(side|end|roof)-/.test(tex), night: tex.startsWith('n-'), emit: tex === 'n-glow' || tex === 'n-beam' });
    }
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, all, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(aT); gl.vertexAttribPointer(aT, 2, gl.FLOAT, false, 36, 12);
    gl.enableVertexAttribArray(aC); gl.vertexAttribPointer(aC, 4, gl.FLOAT, false, 36, 20);
  }
  /* the products' boxes laid out again (layout): rebuild their quads and write them over their own range of the buffer */
  const pbKey = () => PB.map((c) => c.join(',')).join(';');
  let pbDone = pbKey();
  const setProducts = () => {
    if (pbKey() === pbDone) return;
    pbDone = pbKey();
    const keep = batches; batches = new Map();
    buildProducts();
    for (const d of draws) {
      if (d.grp !== 'C') continue;
      const b = batches.get(`C|${d.tex}`)!, arr = new Float32Array(b.quads.length * 54);
      encode(b.quads, arr, 0);
      gl.bufferSubData(gl.ARRAY_BUFFER, d.first * 36, arr);
    }
    batches = keep;
  };

  /* camera matrices in the CSS convention (y down, the camera looks along -z): rotateZ(roll) rotateX(-pitch) rotateY(yaw) translate(-cam) */
  type M4 = Float32Array;
  const mul = (a: M4, b: M4) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
  const rx = (d: number) => { const a = (d * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
  const ry = (d: number) => { const a = (d * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
  const rz = (d: number) => { const a = (d * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); };
  const tr = (x: number, y: number, z: number) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  // perspective with CSS's P (px from the eye to the screen); y flipped (CSS y is down)
  const persp = (P: number, w: number, h: number, n = 20, f = 80000) => { const fy = (2 * P) / h, fx = (2 * P) / w; return new Float32Array([fx, 0, 0, 0, 0, -fy, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]); };

  let P = 900, sw = 1, sh2 = 1, dpr = 1, fog: [number, number, number] = [0.9, 0.78, 0.68], ready = false, painted = false;   // painted: the partners' boxes too
  // night: the haze as the night sky has it at the waterline; the drone's light (x, z, strength); the grades
  let fogN: [number, number, number] = [0.07, 0.085, 0.12], droneL: [number, number, number] = [0, 0, 0];
  const NIGHT_SKY = 'brightness(0.36) saturate(0.5) hue-rotate(-14deg)';             // = the .vz__sky rule (CSS)
  const html = document.documentElement;
  let night = html.dataset.theme === 'dark', lastGrade: Grade | null = null;
  // the products' boxes: each one's grade (its tile's roof on the page) and, at night, how far into the drone's light
  let pGrade: Grade[] = [], pLit = 0, pClean = 0;   // pClean (photo look): how far the yard's steel on them has given way to the tiles' own pictures
  type Cam = { x: number; y: number; z: number; pitch: number; yaw: number; roll: number; zoom?: number };
  /* dim darkens the yard round the products' boxes */
  type Mix = { dim: number };
  const SOLID: Mix = { dim: 0 };
  const HORIZON = PHOTO ? 0.884 : 0.8, SKY_AR = PHOTO ? 1840 / 724 : 1920 / 823;           // the horizon in the sky photo, its shape
  const glow = new Float32Array(clients.length);                                        // how lit each partner's boxes are
  let MVP: M4 = new Float32Array(16), aisle = 0;                                       // aisle: how much the yard's own boxes step back
  const pass = (g: Grp, blend: boolean, alpha: number, mx: Mix, worn = false) => {
    // night: the yard under its lamps. The products' boxes: as the page paints their tiles (their grade, not
    // weathered); at night they come into the drone's light as it comes down, so its last frame is the tiles' own
    gl.uniform1f(uK, 1); gl.uniform1f(uKY, 0);
    gl.uniform1f(uCut, blend ? 0.004 : 0.5);
    const lum = g === 'A' ? 1 - mx.dim : 1;
    for (const d of draws) {
      if (d.grp !== g || d.blend !== blend || (d.night && !night)) continue;
      if (g === 'C' && alpha < 1 && !texs.has(d.tex)) continue;              // (the tile's own picture not painted yet)
      const t = texs.get(worn ? `w${d.tex.slice(1)}` : d.tex) ?? texOf(d.tex); if (!t) continue;
      gl.uniform1f(uA, night && d.tex === 'shade' ? alpha * 0.45 : alpha);   // no sun at night: only the contact shade
      gl.uniform1f(uNt, night && !d.emit ? (d.pi >= 0 ? 1 - pLit : 1) : 0);
      gl.uniform1f(uPe, night && d.who >= 0 ? 0.6 : 0);
      const gr = d.pi >= 0 ? pGrade[d.pi] ?? NOGRADE : NOGRADE;
      if (gr !== lastGrade) { setGrade(gr); lastGrade = gr; }
      gl.uniform1f(uLum, lum - (g === 'A' && d.yard ? aisle : 0));
      gl.uniform1f(uE, d.who >= 0 ? (glow[d.who] ?? 0) * (PHOTO ? 0.7 : 1) : 0);   // (the yard's extra boxes have no glow)
      gl.uniform1f(uSat, d.who >= 0 || d.pi >= 0 ? 1 : SAT);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.drawArrays(gl.TRIANGLES, d.first, d.count);
    }
  };
  const render = (c: Cam, mx: Mix = SOLID) => {
    if (!ready) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const view = mul(rz(c.roll), mul(rx(-c.pitch), mul(ry(c.yaw), tr(-c.x, -c.y, -c.z))));
    // high up and looking straight down, push the near plane out: the depth buffer then keeps the decals apart
    const nearP = 20 + Math.max(0, 0.5 * (-c.y - 1100) - 20) * smooth((c.pitch - 80) / 10);
    MVP = mul(persp(P * (c.zoom ?? 1), sw, sh2, nearP), view);
    gl.uniformMatrix4fv(uM, false, MVP);
    gl.uniform3fv(uF, night ? fogN : fog);
    gl.uniform4f(uDL, droneL[0], droneL[1], 1 / 460, night ? droneL[2] : 0);
    // haze over distance, only while the horizon is in view
    gl.uniform1f(uFd, 0.00042 * (1 - smooth((c.pitch - 15) / 40)));
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    pass('A', false, 1, mx);
    if (PHOTO && pClean < 1) pass('C', false, 1, mx, true);
    if (!PHOTO || pClean > 0) pass('C', false, PHOTO ? pClean : 1, mx);
    gl.depthMask(false);
    pass('A', true, 1, mx);
    gl.depthMask(true);
    // the sky is at infinity: it only turns with the camera; its waterline sits on the horizon
    const show = 1 - smooth((c.pitch - 28) / 30);
    rig.style.opacity = show.toFixed(3);
    if (show > 0) {
      const hy = sh2 / 2 - P * Math.tan((c.pitch * Math.PI) / 180), yawRel = clamp(c.yaw + 90, -40, 40);
      const hs = Math.max(sh2 * 1.15, (hy + 40) / HORIZON, (sw + 520) / SKY_AR), ws = hs * SKY_AR;
      sky.style.width = `${ws.toFixed(0)}px`; sky.style.height = `${hs.toFixed(0)}px`;
      sky.style.transform = `translate(${(sw / 2 - ws / 2 - P * Math.tan((yawRel * Math.PI) / 180)).toFixed(1)}px,${(hy - HORIZON * hs).toFixed(1)}px)`;
      haze.style.transform = `translateY(${hy.toFixed(1)}px)`;
      rig.style.transform = `rotate(${c.roll.toFixed(3)}deg)`;
    }
  };
  /* a world point on the stage (CSS px), from the last frame's matrix; null behind the camera */
  const project = (x: number, y: number, z: number): [number, number] | null => {
    const m = MVP, w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (w < 1) return null;
    return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) * 0.5 * sw, (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5 * sh2];
  };

  /* ================================================================ the flight */
  const LEN = 6, LEAD = 270, WIN = 150 + LEAD;                  // screens of flight; px of hand-in (LEAD, round 16: the products wait under the yard's slower fade)
  // the glide down the aisle and the climb; after the climb the camera follows one smooth curve (KEY: the whole
  // area, the block, down onto the products' boxes) and holds there for the hand-in
  const Q = { glide: [0.04, 0.4], rise: [0.4, 0.56], top: 0.56, drift: 0.61, focus: 0.74, end: 0.96 };
  const Q_AIR = 0.585;                                                                  // the yard from the air, held (steps)
  const GL0 = { x0: 760, x1: -1750, h0: 122, h1: 150, p0: 3, p1: 9 };
  const mixAt = (q: number): Mix => ({ dim: 0.45 * smooth(span(q, Q.drift + 0.01, Q.focus - 0.01)) });
  /* from the air, a longer lens (a real aerial shot: the stacks barely lean), kept to the end: the boxes' walls
     barely show when the flat tiles take over */
  const ZM = 2.1;
  const zoomAt = (q: number) => 1 + (ZM - 1) * smooth(span(q, Q.rise[0] + 0.8 * (Q.rise[1] - Q.rise[0]), Q.top + 0.004));
  const dolly = (alt: number, zm: number) => -PLANE + (alt + PLANE) * zm;               // the same view of the boxes' roofs, zm times as far
  /* round 13: half the stage's height in ground units (y 0) seen straight down from alt with the aerial lens, and how
     far inside the quay edge the frame's top sits (past the bollards: no water at all) */
  const halfZ = (alt: number) => (sh2 / 2) * (-PLANE + (alt + PLANE) * ZM) / (P * ZM);
  const QIN = 34;

  /* the hand-in: the products section after this one (StowUnfold), pulled up so its stage pins WIN px before this
     one lets go; this stage then fades out over it. The flight ends straight above the products' boxes, each exactly
     on its tile (layout). StowUnfold's script runs after this one, so its state (is-pin) is read at measure time. */
  const su = motion ? document.querySelector<HTMLElement>('[data-su]') : null;
  const suTrack = su?.querySelector<HTMLElement>('.su__track') ?? null, suStage = su?.querySelector<HTMLElement>('.su__stage') ?? null;
  const suSection = su?.closest<HTMLElement>('section') ?? null;
  const suSlots = su ? [...su.querySelectorAll<HTMLElement>('.su__slot')] : [], suRoofs = su ? [...su.querySelectorAll<HTMLElement>('.su__roof')] : [];
  let handin = false;
  type Key = { q: number; x: number; z: number; alt: number };
  type SRect = { x: number; y: number; w: number; h: number };
  let KEY: Key[] = [], TOP = { x: -LY / 2, z: 0, alt: 1750 };
  let END = { x: CL.cx, z: CL.cz, alt: 2000, s: 1 }, GC = { x: CL.cx, z: CL.cz };
  // a grid's column (or row) index for each position: positions closer than tol are one column
  const gridOf = (v: number[], tol: number) => {
    const u: number[] = [];
    for (const x of [...v].sort((a, b) => a - b)) if (!u.length || x - u[u.length - 1] > tol) u.push(x);
    return v.map((x) => { let k = 0; while (k + 1 < u.length && x > u[k + 1] - tol) k++; return k; });
  };
  /* the products' boxes in the tiles' grid, and the end of the flight: straight down on them, at the height that
     makes each box exactly its tile's width, the group's middle on the tiles'. Each tile is told where it stands at
     first (data-yx, data-yy: from its slot, css px), packed as its box stands in the yard; StowUnfold eases them
     apart. rs: the tiles' slots in the products stage (null: no hand-in, the boxes framed in the middle) */
  const layout = (rs: SRect[] | null) => {
    if (!PN) { const s = (0.92 * sw) / CL.w; END = { x: CL.cx, z: CL.cz, alt: -PLANE + P / s, s }; GC = { x: CL.cx, z: CL.cz }; return; }
    const fit = !!rs && rs.length === PN;
    if (fit) PB = cellsFor(gridOf(rs!.map((r) => r.x), rs![0].w / 2), gridOf(rs!.map((r) => r.y), rs![0].h / 2));
    setProducts();
    const xs = PB.map((c) => c[0]), zs = PB.map((c) => c[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs) + L, z0 = Math.min(...zs), z1 = Math.max(...zs) + W;
    GC = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
    let s: number, cx: number, cy: number;
    if (fit) {
      const r = rs!;
      s = r[0].w / L;
      cx = (Math.min(...r.map((t) => t.x)) + Math.max(...r.map((t) => t.x + t.w))) / 2;
      cy = (Math.min(...r.map((t) => t.y)) + Math.max(...r.map((t) => t.y + t.h))) / 2;
      suTiles.forEach((el, i) => {
        el.dataset.yx = (cx + (PB[i][0] + L / 2 - GC.x) * s - (r[i].x + r[i].w / 2)).toFixed(1);
        el.dataset.yy = (cy + (PB[i][1] + W / 2 - GC.z) * s - (r[i].y + r[i].h / 2)).toFixed(1);
      });
    } else { s = Math.min((0.8 * sw) / (x1 - x0), (0.5 * sh2) / (z1 - z0)); cx = sw / 2; cy = sh2 * 0.45; }
    END = { x: GC.x - (cx - sw / 2) / s, z: GC.z - (cy - sh2 / 2) / s, alt: -PLANE + P / s, s };
  };
  const keys = () => {
    // the whole area: the yard, the apron and the quay cranes, fitted to the stage. Round 13: framed from the quay
    // edge down (the sea is cut off at the top of the frame, the cranes' booms with it): the frame's top edge on the
    // ground is held at the edge whichever way the stage fits (a wide stage shows more yard below, not water above)
    const X0 = -LY - 150, X1 = 150, Z0 = ZQ + QIN, Z1 = ZFAR + 100;
    const alt = P * Math.max((X1 - X0) / sw, (Z1 - Z0) / sh2);
    TOP = { x: (X0 + X1) / 2, z: Z0 + halfZ(alt), alt };
    // over the block, the products' boxes in the middle: it fills the width (on a phone, a quarter of the end's
    // closeness at least); then down onto them
    const sFocus = Math.min(END.s / 1.5, Math.max((0.92 * sw) / CL.w, END.s / 4));
    KEY = [
      { q: Q.top, x: TOP.x, z: TOP.z, alt: TOP.alt },
      { q: Q.drift, x: TOP.x - 60, z: Math.max(TOP.z - 90, ZQ + QIN + halfZ(TOP.alt * 0.92)), alt: TOP.alt * 0.92 },
      { q: Q.focus, x: GC.x, z: GC.z, alt: -PLANE + P / sFocus },
      { q: Q.end, x: END.x, z: END.z, alt: END.alt },
    ];
  };
  /* monotone cubic through the keys (Fritsch-Carlson): smooth, never overshoots, eases in at the first key and into
     the last; it turns round where a value peaks (the closest point) */
  const curve = (q: number, ks: Key[], get: (k: Key) => number) => {
    const n = ks.length, xs = ks.map((k) => k.q), ys = ks.map(get);
    if (q <= xs[0]) return ys[0];
    if (q >= xs[n - 1]) return ys[n - 1];
    const d = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / (x - xs[i]));
    const m = ys.map((_, i) => (i === 0 || i === n - 1 ? 0 : d[i - 1] * d[i] <= 0 ? 0 : (3 * (xs[i + 1] - xs[i - 1])) / ((2 * xs[i + 1] - xs[i] - xs[i - 1]) / d[i - 1] + (xs[i + 1] + xs[i] - 2 * xs[i - 1]) / d[i])));
    let i = 0; while (q > xs[i + 1]) i++;
    const hh = xs[i + 1] - xs[i], t = (q - xs[i]) / hh, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * hh * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * hh * m[i + 1];
  };
  /* the products' boxes as their tiles are graded on the page above their tint (every CSS filter from the box up to
     the section: at night, the tile's own): the flight's last frame is the tiles' colour */
  let suRead = 0;
  const chainGrade = (el: Element | null) => {
    let g: Grade = { ...NOGRADE };
    for (let e = el; e && su && su.contains(e); e = e.parentElement) g = gradeOf(getComputedStyle(e).filter, g);
    return g;
  };
  const readSu = () => { suRead = performance.now(); pGrade = suRoofs.map((el) => chainGrade(el.parentElement)); };
  const pinWH = pinEls.map(() => [0, 0]), air = ahead();
  let primed = false;
  const sizeGlow = () => {
    const fs = clamp(sw * 0.036, 30, 54), gy = fs * (sw < 700 ? 1.25 : 0.8) + 16, t = `${fs.toFixed(0)}|${gy.toFixed(0)}`;
    if (glowEl.dataset.v !== t) { glowEl.dataset.v = t; glowEl.style.setProperty('--gs', `${fs.toFixed(0)}px`); glowEl.style.setProperty('--gy', `${gy.toFixed(0)}px`); }
  };
  const measure = () => {
    readSu();
    sw = stage.clientWidth; sh2 = stage.clientHeight;
    dpr = dprFor(sw < 700);
    canvas.width = Math.round(sw * dpr); canvas.height = Math.round(sh2 * dpr);
    P = Math.max(0.62 * sw, 0.42 * sh2);                                              // the same horizontal field of view at every width
    handin = false;
    let rs: SRect[] | null = null;
    if (suSection && suTrack && suStage && suSlots.length && su!.classList.contains('is-pin')) {
      suSection.style.marginTop = '';
      const mt = track.getBoundingClientRect().bottom - stage.offsetHeight - WIN - suTrack.getBoundingClientRect().top;
      suSection.style.marginTop = `${mt.toFixed(1)}px`;
      const sr = suStage.getBoundingClientRect();
      rs = suSlots.map((el) => { const r = el.getBoundingClientRect(); return { x: r.left - sr.left, y: r.top - sr.top, w: r.width, h: r.height }; });
      handin = rs[0].w > 10;
    }
    // StowUnfold starts its tiles packed and shut only with a hand-in from here (data-yard)
    if (su) { if (handin) { su.dataset.yard = String(WIN - LEAD); su.dataset.lead = String(LEAD); } else { delete su.dataset.yard; delete su.dataset.lead; for (const el of suTiles) { delete el.dataset.yx; delete el.dataset.yy; } } }
    layout(handin ? rs : null);
    pinEls.forEach((el, k) => { pinWH[k] = [el.offsetWidth, el.offsetHeight]; });
    for (const tg of tags) tg.who = -1;
    keys();
  };
  /* round 3d: a drone on a steady line down the aisle rather than a head turning: a slow drift across it, a touch of
     bank into the drift, the gimbal's small corrections; and hovering, it never quite holds still (hv: seconds) */
  let hv = 0;
  const camAt = (q: number): Cam => {
    const YAW = sw < 700 ? 7 : 4;
    if (q <= Q.rise[0]) {
      const u = span(q, Q.glide[0], Q.glide[1]), e = io(u), env = smooth(u / 0.12) * (1 - smooth((u - 0.88) / 0.12));
      const d = Math.sin(u * Math.PI * 2 + 0.6) * env, d2 = Math.sin(u * Math.PI * 5.3 + 1.7) * env;
      const hk = 1 - smooth(span(q, Q.rise[0] - 0.04, Q.rise[0]));                     // the hover settles before the climb
      const w = (a: number, f: number, ph: number) => a * hk * Math.sin(hv * f + ph);
      return { x: lerp(GL0.x0, GL0.x1, e) + w(3, 0.37, 0), y: -lerp(GL0.h0, GL0.h1, u) + w(2.5, 0.83, 1), z: -18 * d - 4 * d2 + w(4, 0.51, 2),
        pitch: lerp(GL0.p0, GL0.p1, u) + w(0.3, 0.61, 0.5), yaw: -90 + YAW * d + 0.7 * d2 + w(0.4, 0.43, 3), roll: -1.1 * d + w(0.25, 0.71, 4) };
    }
    const zm = zoomAt(q);
    if (q <= Q.top) {
      const u = span(q, Q.rise[0], Q.rise[1]), e = io(u);
      return { x: lerp(GL0.x1, TOP.x, e), y: -dolly(glerp(GL0.h1, TOP.alt, smooth(u)), zm), z: lerp(0, TOP.z, e), pitch: lerp(GL0.p1, 90, smooth(u * 1.15)), yaw: lerp(-90, 0, io(u)), roll: 0, zoom: zm };
    }
    return { x: curve(q, KEY, (k) => k.x), y: -dolly(Math.exp(curve(q, KEY, (k) => Math.log(k.alt))), zm), z: curve(q, KEY, (k) => k.z), pitch: 90, yaw: 0, roll: 0, zoom: zm };
  };
  const still: Cam = { x: 720, y: -150, z: 0, pitch: 5, yaw: -88, roll: 0 };          // in the aisle: the road's words, the first marks
  const sampleFog = () => {
    // the haze colour: the sky photo just above its waterline
    try {
      const c = mkCanvas(64, 28), ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(sky, 0, 0, 64, 28);
      const row = Math.round(28 * (HORIZON - 0.05)), d = ctx.getImageData(0, row, 64, 1).data;
      let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      fog = [r / 64 / 255, g / 64 / 255, b / 64 / 255];
      // and at night, through the sky's own night filter
      ctx.filter = NIGHT_SKY; ctx.clearRect(0, 0, 64, 28); ctx.drawImage(sky, 0, 0, 64, 28); ctx.filter = 'none';
      const n = ctx.getImageData(0, row, 64, 1).data;
      r = 0; g = 0; b = 0; for (let i = 0; i < n.length; i += 4) { r += n[i]; g += n[i + 1]; b += n[i + 2]; }
      fogN = [r / 64 / 255, g / 64 / 255, b / 64 / 255];
    } catch { /* keep the default */ }
  };

  /* the partners in the aisle: the box beside the drone on each side is lit, framed in focus brackets, its name up */
  type Rect = [number, number, number, number];
  const tagOn = (tg: (typeof tags)[number], s: Spot | null, a: number, avoid: Rect | null = null): Rect | null => {
    const hide = () => { if (tg.el.style.opacity !== '0') tg.el.style.opacity = '0'; return null; };
    if (!s || a < 0.01) return hide();
    const zf = s.side * (A / 2 - 1), yt = -(s.tier + 1) * H;
    const pts = [[-0.28, 0.14], [0.28, 0.14], [-0.28, 0.86], [0.28, 0.86]].map(([fx, fy]) => project(s.x + fx * L, yt + fy * H, zf));
    if (pts.some((p) => !p)) return hide();
    const xs = pts.map((p) => p![0]), ys = pts.map((p) => p![1]);
    const x0 = Math.min(...xs) - 8, x1 = Math.max(...xs) + 8, y0 = Math.min(...ys) - 8, y1 = Math.max(...ys) + 8;
    if (x1 < 0 || x0 > sw || y1 < 0 || y0 > sh2) return hide();
    if (tg.who !== s.i) {
      tg.who = s.i;
      tg.k.textContent = s.c.more ? 'And' : `Partner · Bay ${String(s.bay + 1).padStart(2, '0')}`;
      tg.n.textContent = s.c.more ? `${s.c.name} importers` : s.c.name;
      tg.nw = tg.name.offsetWidth; tg.nh = tg.name.offsetHeight;
      tg.el.classList.remove('is-in'); void tg.el.offsetWidth; tg.el.classList.add('is-in');
    }
    tg.br.style.transform = `translate(${x0.toFixed(1)}px,${y0.toFixed(1)}px)`;
    tg.br.style.width = `${(x1 - x0).toFixed(1)}px`; tg.br.style.height = `${(y1 - y0).toFixed(1)}px`;
    const cx = (x0 + x1) / 2, above = y0 - tg.nh - 26 >= 12, fit = (x: number) => clamp(x, 12, Math.max(12, sw - tg.nw - 12));
    let nx = fit(cx - tg.nw / 2), ny = above ? y0 - tg.nh - 26 : Math.min(sh2 - tg.nh - 12, y1 + 26);
    // the other side's name already there (a narrow screen): step aside, or else stack clear of it
    const hit = () => !!avoid && nx < avoid[0] + avoid[2] + 8 && nx + tg.nw + 8 > avoid[0] && ny < avoid[1] + avoid[3] + 8 && ny + tg.nh + 8 > avoid[1];
    if (hit()) { nx = fit(cx > avoid![0] + avoid![2] / 2 ? avoid![0] + avoid![2] + 8 : avoid![0] - tg.nw - 8); }
    if (hit()) ny = above ? avoid![1] - tg.nh - 8 : avoid![1] + avoid![3] + 8;
    tg.name.style.transform = `translate(${nx.toFixed(1)}px,${ny.toFixed(1)}px)`;
    const lx = clamp(cx, nx + 14, nx + tg.nw - 14), la = above ? ny + tg.nh : y1, lb = above ? y0 : ny;
    tg.lead.style.transform = `translate(${lx.toFixed(1)}px,${la.toFixed(1)}px)`;
    tg.lead.style.height = `${Math.max(0, lb - la).toFixed(1)}px`;
    tg.el.style.opacity = a.toFixed(3);
    return a > 0.15 ? [nx, ny, tg.nw, tg.nh] : null;
  };

  let q = 0, qT = 0, o = 0, raf = 0, on = 0, drawn = -1, lastTxt = '', inView = false;
  const label = (qq: number) => {
    if (qq < Q.glide[0]) return 'Block H · Chattogram · scroll to walk the yard';
    if (qq < Q.rise[0] + 0.02) return 'Block H · Chattogram · the partners’ aisle';
    if (qq < Q.drift + 0.02) return 'From the air · our partners’ boxes across the yard';
    if (qq < Q.focus + 0.06) return 'Block H · the cargo we clear, waiting for the ship';
    return 'What we clear · ready to open';
  };
  const frame = () => {
    raf = 0;
    if (!motion) { droneL = [still.x - 440, still.z, 0.5]; render(still); return; }
    // (round 19: 0.14 of the way each 60th of a second, by the clock: a phone drawing 10 a second fell a second behind the page)
    const now = performance.now(), dt = on ? Math.min(250, now - on) : 1000 / 60;
    on = now;
    q += (qT - q) * (1 - Math.exp(-dt * 0.00905));
    if (Math.abs(qT - q) < 0.00002) q = qT;                                             // a tenth of a px of scroll (at 2 px, starts went in steps and stops ended with a snap)
    hv = now / 1000;
    const c = camAt(q), mx = mixAt(q);
    pLit = smooth(span(q, Q.focus, Q.end - 0.02)); pClean = smooth(span(q, Q.drift + 0.02, Q.focus + 0.08));
    // the partners: lit as the drone passes them in the aisle; all of them, softly, from the air
    const gA = smooth(span(q, Q.glide[0], Q.glide[0] + 0.025)) * (1 - smooth(span(q, Q.rise[0], Q.rise[0] + 0.03)));
    const gT = smooth(span(q, Q.top - 0.035, Q.top - 0.005)) * (1 - smooth(span(q, Q.drift + 0.025, Q.focus - 0.03)));
    const fx = c.x - 640, best: Record<string, [Spot, number] | null> = { '1': null, '-1': null };
    for (const s of spots) {
      const f = gA * (1 - smooth(Math.abs(s.x - fx) / 340));
      glow[s.i] = Math.max(f, 0.6 * gT);
      if (f > (best[String(s.side)]?.[1] ?? 0)) best[String(s.side)] = [s, f];
    }
    aisle = 0.15 * gA;
    droneL = [c.x - 440, c.z, 0.5 * (1 - smooth(span(q, Q.rise[0], Q.rise[0] + 0.08)))];
    if (q > 0.6 && performance.now() - suRead > 300) readSu();
    // (round 19: at the flight's end the picture stands still while it fades over the ship: drawn once, then only shown)
    if (!(q >= Q.end && drawn >= Q.end)) { render(c, mx); drawn = q; }
    const tagIn = smooth(span(q, 0.05, 0.075));                                         // once the heading has gone
    const r0 = tagOn(tags[0], best['1']?.[0] ?? null, (best['1']?.[1] ?? 0) * tagIn);
    tagOn(tags[1], best['-1']?.[0] ?? null, (best['-1']?.[1] ?? 0) * tagIn, r0);
    // from the air, a pin with each partner's mark on one of their boxes, one after another
    pinEls.forEach((el, k) => {
      const a = gT * smooth(span(q, Q.top - 0.035 + 0.0022 * k, Q.top - 0.012 + 0.0022 * k)), p = pinAt[k];
      const pt = a > 0.01 && p ? project(p[0], p[1] - 2, p[2]) : null;
      if (!pt || !pinWH[k][0]) { air.gone(el); return; }
      el.style.transform = `translate(${(pt[0] - pinWH[k][0] / 2).toFixed(1)}px,${(pt[1] - pinWH[k][1] - 16).toFixed(1)}px)`;
      el.style.opacity = a.toFixed(3); el.style.visibility = 'visible'; delete el.dataset.faint;
    });
    // the yard from the air: the claim glows across the top of the frame, over the quay apron (round 13: there is no
    // band of water any more)
    const ga = gT * smooth(span(q, Q.top - 0.012, Q.top + 0.01));
    if (ga > 0.01) { sizeGlow(); glowEl.style.opacity = ga.toFixed(3); glowEl.style.visibility = 'visible'; delete glowEl.dataset.faint; } else air.gone(glowEl);
    const tw = smooth(span(q, 0.05, 0.085)) * (1 - smooth(span(q, Q.rise[0] + 0.005, Q.rise[0] + 0.035)));
    trust.style.opacity = tw.toFixed(3); trust.style.visibility = tw > 0.01 ? 'visible' : 'hidden';
    head.style.opacity = (1 - smooth((q - 0.02) / 0.06)).toFixed(3);
    head.style.visibility = q > 0.08 ? 'hidden' : '';
    // fade only once the drone is over the boxes (a fast scroll can outrun the easing)
    const left = 1 - smooth(o) * smooth((q - 0.93) / 0.03);
    stage.style.opacity = left.toFixed(3); stage.style.visibility = left < 0.002 ? 'hidden' : '';
    root.classList.toggle('is-out', o > 0.02);
    const t = label(q);
    if (t !== lastTxt) { lastTxt = t; read.textContent = t; }
    // in the aisle the drone hovers: keep drawing while it is on screen (not on a hidden tab: no frames come)
    if (q !== qT || (inView && q < Q.rise[0])) raf = requestAnimationFrame(frame); else on = 0;
  };
  const readScroll = () => {
    const past = (parseFloat(getComputedStyle(stage).top) || 0) - track.getBoundingClientRect().top, len = LEN * innerHeight;
    qT = paced(clamp(past / len)); o = clamp((past - len) / WIN);
  };
  /* the page's steps (steps.ts): the heading; the first two pairs of partners' boxes, each beside the drone; the last
     pair (Index Agro and the 440 more) at the end of the aisle; then the yard from the air, every partner's mark on
     one of their boxes (the chapter's overview). A bay is beside the drone when the camera is 640 px short of it. */
  const qAtX = (x: number) => { const e = clamp((GL0.x0 - x) / (GL0.x0 - GL0.x1)); return Q.glide[0] + (Math.acos(1 - 2 * e) / Math.PI) * (Q.glide[1] - Q.glide[0]); };
  const bayQ = (b: number) => qAtX(640 + bayX1(b) + L / 2);
  const stopsAt = () => {
    const base = scrollY + track.getBoundingClientRect().top - (parseFloat(getComputedStyle(stage).top) || 0), len = LEN * innerHeight;
    const at = (qq: number) => base + qq * len;
    return [{ y: at(0), need: () => true }, { y: at(bayQ(0)), dur: 1.5 }, { y: at(bayQ(1)), dur: 1.3 },
      { y: at(Math.min(bayQ(NB - 1), Q.rise[0] - 0.01)), dur: 3.7 }, { y: at(Q_AIR), ch: 'partners', dur: CLIMB }];
  };
  // (round 16: nobody flies into the aisle before the boxes stand there with the partners' marks on)
  if (motion) addStops('partners', stopsAt, { el: root, ready: () => ready && painted, stages: () => [stage], glow: () => (q > Q.top - 0.02 ? glowEl : q < 0.05 ? head.querySelector<HTMLElement>('h2') : null) });
  addEventListener(JUMP, () => { if (motion && ready && inView) { readScroll(); q = qT; kick(); } });
  // asleep off screen (PERFORMANCE-options.md, B3): nothing is drawn until the track is in view again
  const kick = (still = false) => { if (!still) drawn = -1; if (!inView) return; if (motion) readScroll(); if (!raf) raf = requestAnimationFrame(frame); };

  if (motion) root.classList.add('is-live');
  new MutationObserver(() => { const n = html.dataset.theme === 'dark'; if (n !== night) { night = n; readSu(); kick(); } }).observe(html, { attributes: true, attributeFilter: ['data-theme'] });
  new IntersectionObserver((es) => {
    inView = es[0].isIntersecting;
    if (inView) { if (motion && ready) { readScroll(); q = qT; } kick(); }                  // back in view: where it is, no flight to catch up
  }).observe(track);
  measure();
  // a page opened (or restored) part-way down starts where it is, not with a flight to catch up on
  // (round 12, speed: the sky photo is decoded off the main thread before its colour is read: it was a 60 ms task)
  const fogIn = () => sky.decode().catch(() => {}).then(() => { sampleFog(); kick(); });
  /* round 14: the yard gets ready while the visitor is still on the hero (its own pictures first: after the page's load
     event). Round 12 held the work back until the page was still or the yard was already coming into view, so after the
     hero's descent it showed its sky and no boxes for about 3 s. The work is in slices of a few ms, so it may also run
     on through the descent (calm's short caps). On a data saver or a 2G line: only from one screen away, as before. */
  const nc = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  const slowNet = !!nc?.saveData || /2g/.test(nc?.effectiveType ?? '');
  const loaded = new Promise<void>((ok) => { if (document.readyState === 'complete') ok(); else addEventListener('load', () => ok(), { once: true }); });
  const early = slowNet ? whenNear(track, 1) : Promise.race([whenNear(track, 1), whenNear(track, 4).then(() => loaded)]);
  // until then its first photograph (option 2's, a small copy of it) stands in, the drone already drifting
  const first = root.querySelector<HTMLImageElement>('.vz__first'), calmFirst = motion && first ? drift(first, 1.035, 1.08, 6000) : null;
  early.then(buildTextures).then(() => { if (sky.complete) void fogIn(); ready = true; root.classList.add('is-ready'); calmFirst?.(600); if (motion) { readScroll(); q = qT; } kick(); });
  sky.addEventListener('load', () => { void calm(soon).then(fogIn); });   // (a pixel read: when still)
  addEventListener('scroll', () => kick(true), { passive: true });
  let rt = 0;
  addEventListener('resize', () => { cancelAnimationFrame(rt); rt = requestAnimationFrame(() => { measure(); kick(); }); });
  // fonts and images moving the page: keep the hand-in honest (StowUnfold re-measures on resize)
  let lastMt = '';
  new ResizeObserver(() => {
    measure();
    const mt = suSection?.style.marginTop ?? '';
    if (mt !== lastMt) { lastMt = mt; dispatchEvent(new Event('resize')); }
    kick();
  }).observe(document.body);
  // again once every module script on the page has run (StowUnfold's pins its section), and once the logos are in
  addEventListener('DOMContentLoaded', () => { measure(); kick(); }, { once: true });
  addEventListener('load', () => { measure(); kick(); }, { once: true });
  requestAnimationFrame(() => { measure(); kick(); });
  // review hooks: one camera (and mix) drawn as is; the state
  (window as unknown as { __vzShow: unknown }).__vzShow = (c: Cam, mx?: Mix) => render(c, mx);
  (window as unknown as { __vzAt: unknown }).__vzAt = (v: number) => render(camAt(v), mixAt(v));
  (window as unknown as { __vz: unknown }).__vz = () => ({ q, qT, o, P, handin, ready, primed, cam: camAt(q), mix: mixAt(q), keys: KEY, quads: draws.reduce((s, d) => s + d.count / 6, 0), night, pGrade, PB, END, GC, lights: { lamps: LAMPS, glows: GLOWS, trucks: trucks.map(([x, z, d]) => [x + (d * TRK.w) / 2, z, d]) } });
}
