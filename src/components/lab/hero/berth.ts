/*
  Hero lab 7: the terminal around the landing, drawn live in 3D over the map (dock.ts draws the map's layers).
  It all stands on the real ground: the quays, the paved terminal, the yard's stacks and the buildings come from
  OpenStreetMap (map-near.json, made by art-src/lab/hero/map/neargen.py); the cranes, ships, trucks and yard gantries
  are placed along the real quay. Every frame each box is projected with the camera's own perspective (a 90° view
  straight down: a point h metres up sits alt / (alt - h) times further from the middle of the screen than the ground
  under it), so tall things lean out from the middle as they do under a drone, and they throw the map's sun shadows.
  Near the landing (FULL) everything leans fully; out to OUTER the lean tapers off, and past OUTER the bake has drawn
  them flat into the map, so nothing jumps where the two meet. The bake draws the first layer's flat copy of all of
  it with flat(): the same objects, seen from infinitely high.
  It aims to look real: weathered colours (each box in a stack its own colour, sun-faded and dusty by its own amount),
  walls darker toward the ground and at the foot of every box, warm sun and cool sky on the walls, a fine grime
  anchored to the ground, and the map's dark, crisp shadows.
  Drawn with WebGL: a depth buffer decides what hides what, pixel by pixel, so boxes of any size and height overlap
  correctly, and the whole terminal is a couple of draw calls (well under a millisecond a frame); the shadows are
  merged by the stencil so overlaps don't darken twice. Without WebGL (or if the context is lost) the same scene is
  drawn with Canvas 2D in painter's order, which the bake also uses.
  Your container is lowered by crane onto our truck as the descent ends; the spreader lets go and lifts, and the
  trolley runs back towards the ship, so the box stands in the open, even seen from straight above. At night the yard
  is floodlit, a share of the buildings have lit windows, the cranes carry red warning lights and the ships their own.
*/
import type { Cam } from './dock';

export type NearData = {
  frame: number[];                         // the straight quay: origin x, y (metres), along it (tx, ty), inland (nx, ny)
  full: number[]; outer: number[];         // u0, u1, v0, v1 in that frame
  yardFrames: number[][];                  // each: ox, oy, tx, ty, nx, ny
  bay: number; row: number; v0: number;
  stacks: number[][];                      // frame, bay, slot, half (0: 40 ft, 1 and 2: two 20 ft), tiers, colour
  masts: number[][];                       // x, y
  b: [number, number, number[], number][]; // height, industrial, footprint (x, y, ...), id
  trees: number[][];                       // x, y, crown radius, kind
};
type RGB = [number, number, number];
export type LiveOpts = { a: number; t: number; d: number; night: boolean; animate: boolean };

const SUN = { x: 0.5, y: 0.64 };                       // shadow offset per metre of height (the bake's sun)
const LX = -0.615, LY = -0.788;                         // where the light comes from, on the ground
const CT = 2.59, CW = 2.44, CL40 = 12.19, CL20 = 6.06;  // a container: tier height, width, lengths

const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
/* the palette: containers first (their colour numbers index into it) */
const BOXES = ['#A8483A', '#2C5675', '#3C8090', '#87949C', '#D6D3CB', '#C99B3E', '#6E3533', '#466F47', '#A9603A'];
const ROOF = ['#8A8378', '#9A948A', '#7C766C', '#A39D93', '#6F6A62', '#B0AA9F'];
const IND = ['#B8BBBB', '#A8ACAD', '#C5C7C6', '#9CA1A3'], INDB = ['#3F6D98', '#4C7CA7', '#365F88'];
const PAL: RGB[] = [];
const col = (h: string) => { PAL.push(hex(h)); return PAL.length - 1; };
BOXES.forEach(col);
const C = {
  roof: ROOF.map(col), ind: IND.map(col), indb: INDB.map(col), warm: col('#8F5639'), tin: col('#6B8392'),
  steel: col('#7693A9'), white: col('#E2E0D9'), house: col('#D3CFC5'), dark: col('#333C46'), yellow: col('#D3A13C'),
  hullA: col('#2A3743'), hullB: col('#72342D'), deck: col('#5C675D'), hatch: col('#7A4538'), fcsle: col('#C8C5BD'),
  funA: col('#B4433A'), funB: col('#212C37'), chassis: col('#3C4046'), cab: [col('#E0DED8'), col('#38719A'), col('#CD9C3D'), col('#B34939')],
  hero: col('#F2A93B'), heroCab: col('#14424A'), mast: col('#8E969C'), lamp: col('#D9D7D0'), tree: [col('#33512C'), col('#2C4729'), col('#3A5832')],
  treeHi: col('#5E7A4A'), glass: col('#26303A'),
};
const hash = (i: number, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const rng = (s: number) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* a box or a building: a footprint (metres, wound so its signed area is positive), from z0 up to z1 */
type Prism = {
  p: number[]; n: number[]; z0: number; z1: number; c: number; w: number;
  ex?: number[];              // per edge: the height a neighbour hides it up to (yard stacks)
  tier?: number; seed?: number; // a stack of boxes: each tier its own box (colour, weathering), seeded
  lit: number;                // floodlight at night, 0 to 1
};
type Line = { a: number[]; b: number[]; c: number; wd: number };
/* something that is sorted as one: its parts drawn in order */
type Obj = { parts: Prism[]; lines?: Line[]; key: number[]; f: number; x: number; y: number; r: number; h: number };

const area = (p: number[]) => { let a = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; a += p[i] * p[j + 1] - p[j] * p[i + 1]; } return a / 2; };
const wind = (p: number[]) => {
  if (area(p) >= 0) return p;
  const q: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); return q;
};
const normals = (p: number[]) => {
  const n: number[] = [];
  for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], l = Math.hypot(dx, dy) || 1; n.push(dy / l, -dx / l); }
  return n;
};
const clean = (p: number[]) => {
  const q: number[] = [];
  for (let i = 0; i < p.length; i += 2) { const n = q.length; if (n && Math.abs(q[n - 2] - p[i]) < 0.05 && Math.abs(q[n - 1] - p[i + 1]) < 0.05) continue; q.push(p[i], p[i + 1]); }
  while (q.length > 6 && Math.abs(q[0] - q[q.length - 2]) < 0.05 && Math.abs(q[1] - q[q.length - 1]) < 0.05) q.length -= 2;
  return q;
};
const prism = (p: number[], z0: number, z1: number, c: number, w = c, lit = 0): Prism => { const q = wind(clean(p)); return { p: q, n: normals(q), z0, z1, c, w, lit }; };
/* triangles for a simple polygon wound with positive area (ear clipping): vertex indices */
const earcut = (p: number[]) => {
  const n = p.length / 2, out: number[] = [];
  if (n < 3) return out;
  const idx = Array.from({ length: n }, (_, i) => i);
  const X = (i: number) => p[2 * i], Y = (i: number) => p[2 * i + 1];
  const inTri = (k: number, a: number, b: number, c: number) => {
    const d1 = (X(k) - X(b)) * (Y(a) - Y(b)) - (X(a) - X(b)) * (Y(k) - Y(b)), d2 = (X(k) - X(c)) * (Y(b) - Y(c)) - (X(b) - X(c)) * (Y(k) - Y(c)), d3 = (X(k) - X(a)) * (Y(c) - Y(a)) - (X(c) - X(a)) * (Y(k) - Y(a));
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  let guard = 0;
  while (idx.length > 3 && guard++ < 4 * n) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if ((X(b) - X(a)) * (Y(c) - Y(a)) - (Y(b) - Y(a)) * (X(c) - X(a)) <= 1e-9) continue;
      let ok = true;
      for (const k of idx) if (k !== a && k !== b && k !== c && inTri(k, a, b, c)) { ok = false; break; }
      if (!ok) continue;
      out.push(a, b, c); idx.splice(i, 1); cut = true; break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  else if (idx.length > 3) for (let i = 1; i < idx.length - 1; i++) out.push(idx[0], idx[i], idx[i + 1]);   // a twisted outline: a fan will do
  return out;
};

/* frames: u along, v across (inland positive), as in the data */
type Fr = number[];
const at = (F: Fr, u: number, v: number) => [F[0] + F[2] * u + F[4] * v, F[1] + F[3] * u + F[5] * v];
const rect = (F: Fr, u0: number, u1: number, v0: number, v1: number) => [...at(F, u0, v0), ...at(F, u1, v0), ...at(F, u1, v1), ...at(F, u0, v1)];
const box = (F: Fr, u0: number, u1: number, v0: number, v1: number, z0: number, z1: number, c: number, w = c) => prism(rect(F, u0, u1, v0, v1), z0, z1, c, w);

/* point to polygon distance (0 inside) */
const dist = (x: number, y: number, p: number[]) => {
  let inside = false, d = Infinity;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i], yi = p[i + 1], xj = p[j], yj = p[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    const vx = xj - xi, vy = yj - yi, l2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((x - xi) * vx + (y - yi) * vy) / l2));
    d = Math.min(d, Math.hypot(x - xi - t * vx, y - yi - t * vy));
  }
  return inside ? 0 : d;
};

/* ---------- the scene ---------- */
export function makeNear(D: NearData, mpp: number) {
  const F0: Fr = D.frame;
  const uvOf = (x: number, y: number) => { const dx = x - F0[0], dy = y - F0[1]; return [dx * F0[2] + dy * F0[3], dx * F0[4] + dy * F0[5]]; };
  // lean: 1 inside FULL, tapering to 0 at OUTER
  const lean = (x: number, y: number) => {
    const [u, v] = uvOf(x, y), [a0, a1, b0, b1] = D.full, [o0, o1, p0, p1] = D.outer;
    const tu = u < a0 ? (u - o0) / (a0 - o0) : u > a1 ? (o1 - u) / (o1 - a1) : 1;
    const tv = v < b0 ? (v - p0) / (b0 - p0) : v > b1 ? (p1 - v) / (p1 - b1) : 1;
    return smooth(0, 1, Math.min(tu, tv));
  };
  // floodlight from the yard's masts
  const flood = (x: number, y: number) => { let s = 0; for (const [mx, my] of D.masts) { const d2 = (x - mx) ** 2 + (y - my) ** 2; if (d2 < 22500) s += Math.exp(-d2 / 3200); } return Math.min(1, s * 0.9); };

  // where the quay's edge really runs, across the straight frame (it bows by a few metres)
  const qe: number[][] = [];
  for (let i = 0; i < D.quays[0].length; i += 2) qe.push(uvOf(D.quays[0][i], D.quays[0][i + 1]));
  const edgeV = (u: number) => {
    for (let i = 1; i < qe.length; i++) if (qe[i][0] >= u) { const [u0, v0] = qe[i - 1], [u1, v1] = qe[i]; return v0 + ((v1 - v0) * (u - u0)) / (u1 - u0); }
    return qe[qe.length - 1][1];
  };

  const objs: Obj[] = [];
  const add = (parts: Prism[], lines?: Line[], key?: number[]) => {
    const k = key ?? parts[0].p;
    let x = 0, y = 0; for (let i = 0; i < k.length; i += 2) { x += k[i]; y += k[i + 1]; } x /= k.length / 2; y /= k.length / 2;
    let r = 0, h = 0;
    for (const pr of parts) { h = Math.max(h, pr.z1); for (let i = 0; i < pr.p.length; i += 2) r = Math.max(r, Math.hypot(pr.p[i] - x, pr.p[i + 1] - y)); }
    const o: Obj = { parts, lines, key: k, f: lean(x, y), x, y, r, h };
    for (const pr of parts) if (!pr.lit) pr.lit = flood(x, y);
    objs.push(o);
    return o;
  };

  // the yard: every stack, each hiding its neighbours' walls up to its own top
  const grid = new Map<string, number>();
  const sk = (fi: number, j: number, r: number, hf: number) => `${fi},${j},${r},${hf}`;
  for (const [fi, j, r, hf, tiers] of D.stacks) grid.set(sk(fi, j, r, hf), tiers);
  const get = (fi: number, j: number, r: number, hf: number) => grid.get(sk(fi, j, r, hf));
  // the neighbour's height across a long side (the next row) or an end (the next bay, or the other half of this one)
  const side = (fi: number, j: number, r: number, hf: number) => {
    const a = get(fi, j, r, hf) ?? get(fi, j, r, 0);
    if (a !== undefined) return a;
    if (hf === 0) { const x = get(fi, j, r, 1), y = get(fi, j, r, 2); return x === undefined || y === undefined ? -1 : Math.min(x, y); }
    return -1;
  };
  const endUp = (fi: number, j: number, r: number, hf: number) => hf === 1 ? get(fi, j, r, 2) ?? -1 : get(fi, j + 1, r, 0) ?? get(fi, j + 1, r, 1) ?? -1;
  const endDown = (fi: number, j: number, r: number, hf: number) => hf === 2 ? get(fi, j, r, 1) ?? -1 : get(fi, j - 1, r, 0) ?? get(fi, j - 1, r, 2) ?? -1;
  const slot = (fi: number, j: number, r: number, hf: number) => {
    const F = D.yardFrames[fi], blk = Math.floor(r / 9), row = r % 9;
    const v = D.v0 + blk * 9 * D.row + row * D.row, u = j * D.bay + 0.3;
    const [u0, u1] = hf === 0 ? [u, u + CL40] : hf === 1 ? [u, u + CL20] : [u + CL40 - CL20, u + CL40];
    return { F, u0, u1, v0: v, v1: v + CW };
  };
  for (const [fi, j, r, hf, tiers, c] of D.stacks) {
    if (tiers <= 0) continue;
    const s = slot(fi, j, r, hf), z1 = tiers * CT;
    const pr = box(s.F, s.u0, s.u1, s.v0, s.v1, 0, z1, c);
    // which neighbour sits across each edge (rect order: -v side, +u end, +v side, -u end; winding may reverse it)
    const nb = [r % 9 > 0 ? side(fi, j, r - 1, hf) : -1, endUp(fi, j, r, hf), r % 9 < 6 ? side(fi, j, r + 1, hf) : -1, endDown(fi, j, r, hf)];
    // wind() reverses a rect wound the other way: its edges then run +v side, +u end, -v side, -u end
    const order = area(rect(s.F, s.u0, s.u1, s.v0, s.v1)) < 0 ? [2, 1, 0, 3] : [0, 1, 2, 3];
    // rows sit 0.31 m apart and bays 0.6 m: a neighbour that close hides the wall up to its own top
    pr.ex = order.map((k) => Math.max(0, nb[k]) * CT);
    pr.tier = CT; pr.seed = fi * 100003 + j * 1009 + r * 17 + hf;
    add([pr]);
  }

  // buildings
  for (const [h, ind, f, id] of D.b) {
    const u = hash(id, 1);
    const c = ind ? (u < 0.32 ? C.indb[(hash(id, 2) * 3) | 0] : C.ind[(hash(id, 2) * C.ind.length) | 0]) : u < 0.05 ? C.warm : u < 0.12 ? C.tin : C.roof[(hash(id, 3) * C.roof.length) | 0];
    add([prism(f, 0, h, c)]);
  }

  // light masts
  const masts: number[][] = [];
  for (const [x, y] of D.masts) {
    const s = 0.45;
    add([prism([x - s, y - s, x + s, y - s, x + s, y + s, x - s, y + s], 0, 31, C.mast), prism([x - 1.8, y - 0.6, x + 1.8, y - 0.6, x + 1.8, y + 0.6, x - 1.8, y + 0.6], 30.2, 31.6, C.lamp, C.mast)]);
    masts.push([x, y]);
  }

  /* ---- along the straight quay: the ship alongside, the cranes over her, the trucks ---- */
  const R = rng(17);
  const pick = () => (R() * BOXES.length) | 0;
  type Ship = { F: Fr; u0: number; len: number; beam: number; dir: number; hull: number; fun: number };
  const ships: Ship[] = [];
  const hulls: Obj[] = [];
  const shipLights: number[][] = [];
  const addShip = (F: Fr, u0: number, len: number, beam: number, dir: number, hull: number, fun: number) => {
    let v0 = -5.5;
    if (F === D.frame || F === D.yardFrames[1]) { let e = -1e9; for (let k = 0; k <= 8; k++) e = Math.max(e, edgeV(u0 + (len * k) / 8)); v0 += e; }
    // ship coords: x from the stern (0) to the bow (len), y across; dir: +1 if her bow points along +u
    const S = (x: number, y: number) => at(F, dir > 0 ? u0 + x : u0 + len - x, v0 - beam / 2 + y * dir * -1);
    const B = beam / 2;
    const out = [[0, -B + 2.5], [1.2, -B + 0.6], [3, -B], [len - 36, -B], [len - 22, -B * 0.86], [len - 10, -B * 0.5], [len, 0], [len - 10, B * 0.5], [len - 22, B * 0.86], [len - 36, B], [3, B], [1.2, B - 0.6], [0, B - 2.5]];
    const hp: number[] = []; for (const [x, y] of out) hp.push(...S(x, y));
    const hullP = prism(hp, 0, 7.5, C.deck, hull);
    const sbox = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: number, w = c) => prism([...S(x0, y0), ...S(x1, y0), ...S(x1, y1), ...S(x0, y1)], z0, z1, c, w);
    // the hull, the forecastle and the hatch covers go down first, as one (what stands on deck is sorted with the rest)
    const deck = [hullP, prism([...S(len - 20, -B * 0.8), ...S(len - 10, -B * 0.46), ...S(len - 1.5, 0), ...S(len - 10, B * 0.46), ...S(len - 20, B * 0.8)], 7.5, 9.6, C.fcsle)];
    const rows = Math.floor((beam - 1.6) / 2.55), y0 = -(rows * 2.55) / 2;
    for (let x = 31; x + 12.4 < len - 21; x += 12.95) deck.push(sbox(x, x + 12.4, -B + 1, B - 1, 7.5, 8.4, C.hatch));
    const h = add(deck, undefined, hp); hulls.push(h); objs.pop();
    for (let x = 31; x + 12.4 < len - 21; x += 12.95) {
      const bayH = 2 + ((R() * 3.6) | 0);
      for (let k = 0; k < rows; k++) {
        const edge = Math.min(k, rows - 1 - k);
        const tiers = Math.max(0, Math.min(6, bayH - (edge === 0 ? 1 : 0) + (R() < 0.25 ? -1 : 0)));
        if (!tiers) continue;
        const st = sbox(x + 0.1, x + 12.29, y0 + k * 2.55 + 0.05, y0 + k * 2.55 + 2.49, 8.4, 8.4 + tiers * CT, pick());
        st.tier = CT; st.seed = Math.round(u0 * 31 + x * 7 + k * 131); add([st]);
      }
    }
    // the accommodation, the bridge and its wings, the funnel
    add([sbox(13, 26, -B + 3.5, B - 3.5, 7.5, 24, C.white, C.house)]);
    // a row of windows round each deck of the accommodation, and the bridge's wide windows
    for (let z = 10.2; z < 23; z += 2.8) add([sbox(12.94, 26.06, -B + 3.44, B - 3.44, z, z + 0.85, C.glass)]);
    add([sbox(21.5, 26.5, -B, B, 24, 27.2, C.white, C.house)]);
    add([sbox(21.44, 26.56, -B - 0.06, B + 0.06, 25.1, 26.5, C.glass)]);
    add([sbox(6.5, 12.5, -3.4, 3.4, 7.5, 30.5, fun, C.funB)]);
    ships.push({ F, u0, len, beam, dir, hull, fun });
    shipLights.push([...S(24, 0), 27], [...S(len - 2, 0), 12], [...S(1, 0), 9], [...S(len * 0.45, 0), 20], [...S(len * 0.7, 0), 20]);
  };

  type Crane = { F: Fr; u: number; vb: number; obj: Obj; legs: Prism[]; upper: Prism[]; trolley: Prism; lines: Line[]; hang?: Hang; hero?: boolean; f: number };
  /* a load on a spreader: where the spreader is (v across the quay, z the box's underside), and, once it is set down,
     where the box was left */
  type Hang = { v: number; z: number; c: number; box?: { v: number; z: number } };
  const cranes: Crane[] = [];
  const addCrane = (F0c: Fr, u: number, hang?: { v: number; z: number; c: number }, hero = false) => {
    const legs: Prism[] = [], upper: Prism[] = [], lines: Line[] = [];
    // stand it on the real edge: shift the frame inland by the edge's offset here
    const vb = F0c === D.yardFrames[1] ? edgeV(u) : 0;
    const F: Fr = [F0c[0] + F0c[4] * vb, F0c[1] + F0c[5] * vb, F0c[2], F0c[3], F0c[4], F0c[5]];
    for (const du of [-9, 9]) for (const v of [3, 33]) legs.push(box(F, u + du - 1.1, u + du + 1.1, v - 1.1, v + 1.1, 0, 46, C.steel));
    for (const du of [-9, 9]) legs.push(box(F, u + du - 0.8, u + du + 0.8, 3, 33, 11.5, 13.6, C.steel));
    for (const v of [3, 33]) upper.push(box(F, u - 10.2, u + 10.2, v - 1.3, v + 1.3, 43, 46.6, C.steel));
    for (const du of [-3.2, 3.2]) upper.push(box(F, u + du - 0.7, u + du + 0.7, -52, 56, 46.6, 49.6, C.white, C.house));
    const trolley = box(F, u - 4, u + 4, -2.6, 2.6, 49.6, 51.8, C.dark); // the trolley: placed each frame
    upper.push(trolley);
    upper.push(box(F, u - 5, u + 5, 38, 50, 49.6, 55.2, C.white, C.house)); // the machinery house
    for (const du of [-7, 7]) upper.push(box(F, u + du - 0.7, u + du + 0.7, 4.3, 5.7, 46.6, 74, C.steel));
    upper.push(box(F, u - 7.7, u + 7.7, 4.2, 5.8, 72.6, 74.6, C.steel));
    for (const du of [-7, 7]) {
      const top = [...at(F, u + du, 5), 74], dg = du < 0 ? -3.2 : 3.2;
      lines.push({ a: top, b: [...at(F, u + dg, -50), 49.6], c: C.steel, wd: 0.45 }, { a: top, b: [...at(F, u + dg, 42), 49.6], c: C.steel, wd: 0.45 });
    }
    const obj = add([...legs, ...upper], lines, rect(F, u - 10.2, u + 10.2, -52, 56));
    objs.pop();
    cranes.push({ F, u, vb, obj, legs, upper, trolley, lines, hang, hero, f: obj.f });
  };

  type Truck = { F: Fr; u: number; v: number; dir: number; load: number; cab: number; speed: number; span?: [number, number]; hero?: boolean; obj?: Obj };
  const trucks: Truck[] = [];
  const truckParts = (F: Fr, u: number, v: number, dir: number, load: number, cab: number) => {
    const parts = [box(F, u - 6.25, u + 6.25, v - 1.25, v + 1.25, 0.9, 1.4, C.chassis)];
    if (load >= 0) parts.push(box(F, u - 6.1, u + 6.1, v - 1.22, v + 1.22, 1.4, 1.4 + CT, load));
    const cx = u + dir * 8.1;
    parts.push(box(F, cx - 1.7, cx + 1.7, v - 1.25, v + 1.25, 0.6, 3.3, cab));
    return parts;
  };

  const FS = D.yardFrames[1];                              // the straight quay
  const HERO_U = 160;
  addShip(FS, 30, 192, 30, -1, C.hullA, C.funA);
  addShip(FS, 352, 176, 27, 1, C.hullB, C.funB);
  for (const u of [20, 92, HERO_U, 232]) addCrane(FS, u, u === 92 ? { v: -14, z: 24, c: pick() } : u === HERO_U ? { v: -18, z: 36, c: C.hero } : undefined, u === HERO_U);
  for (const u of [392, 466]) addCrane(FS, u, u === 392 ? { v: 20, z: 16, c: pick() } : undefined);
  for (const u of [540, 610]) addCrane(FS, u);
  // the cranes along the other quay (beyond the near zone: the bake draws them)
  const FN = D.yardFrames[4], FM = D.yardFrames[3];
  for (const u of [120, 190, 260]) addCrane(FN, u);
  for (const u of [460, 530]) addCrane(FN, u);
  for (const u of [240, 320]) addCrane(FM, u);
  addShip(FN, 95, 186, 30, 1, C.hullB, C.funA);
  addShip(FN, 440, 150, 25, -1, C.hullA, C.funB);
  addShip(FM, 220, 160, 26, 1, C.hullA, C.funA);
  // trucks: one waiting under each crane, ours under the hero crane, and the rest running along the apron
  trucks.push({ F: FS, u: HERO_U, v: 17.5, dir: 1, load: -1, cab: C.heroCab, speed: 0, hero: true });
  for (const [u, v, dir, ld] of [[20, 23.5, -1, 1], [92, 11.5, 1, -1], [232, 17.5, -1, 1], [392, 23.5, 1, -1], [466, 17.5, -1, 1], [300, 23.5, 1, 1], [40, 52, 1, 1], [124, 52, 1, -1]])
    trucks.push({ F: FS, u, v, dir, load: ld > 0 ? pick() : -1, cab: C.cab[(R() * 4) | 0], speed: 0 });
  for (let i = 0; i < 9; i++) {
    const lane = i % 2;
    trucks.push({ F: FS, u: -380 + i * 117 + R() * 30, v: lane ? 46.5 : 40.5, dir: lane ? -1 : 1, load: R() < 0.6 ? pick() : -1, cab: C.cab[(R() * 4) | 0], speed: 5 + R() * 2, span: [-420, 700] });
  }
  // gantries over the yard blocks
  const rtgs: { F: Fr; u: number; blk: number; obj?: Obj }[] = [[60, 0], [182, 1], [286, 0], [118, 2], [-60, 1], [400, 1]].map(([u, blk]) => ({ F: FS, u, blk }));
  for (const g of rtgs) {
    const F = g.F, va = D.v0 + g.blk * 9 * D.row - 1.6, vb = D.v0 + g.blk * 9 * D.row + 7 * D.row + 1.4, u = g.u;
    const parts: Prism[] = [];
    for (const du of [-3.4, 3.4]) for (const v of [va, vb]) parts.push(box(F, u + du - 0.65, u + du + 0.65, v - 0.65, v + 0.65, 0, 18.5, C.yellow));
    for (const v of [va, vb]) parts.push(box(F, u - 4.1, u + 4.1, v - 0.7, v + 0.7, 0.4, 1.8, C.yellow));
    for (const du of [-3.4, 3.4]) parts.push(box(F, u + du - 0.65, u + du + 0.65, va - 0.8, vb + 0.8, 18.5, 20.4, C.yellow));
    const vt = (va + vb) / 2 + (hash(g.u, 4) - 0.5) * 10;
    parts.push(box(F, u - 3.8, u + 3.8, vt - 2, vt + 2, 20.4, 22.2, C.white, C.house));
    g.obj = add(parts, undefined, rect(F, u - 4.1, u + 4.1, va - 0.8, vb + 0.8));
  }

  /* ---------- drawing ---------- */
  // the frame's camera
  let c = 1, s = 0, zm = 1, gx = 0, gy = 0, W2 = 0, H2 = 0, alt = 1e9, ortho = false;
  const X = new Float64Array(64), Y = new Float64Array(64);
  const pj = (x: number, y: number, h: number, f: number, i: number) => {
    if (ortho) { X[i] = x; Y[i] = y; return; }
    const dx = x - gx, dy = y - gy, k = h > 0 ? 1 + (alt / Math.max(alt - h, 8) - 1) * f : 1;
    X[i] = W2 + zm * (c * dx - s * dy) * k; Y[i] = H2 + zm * (s * dx + c * dy) * k;
  };
  let pX = 0, pY = 0;
  const pt = (x: number, y: number, h: number, f: number) => { pj(x, y, h, f, 63); pX = X[63]; pY = Y[63]; };

  // colours, cached per light and shade
  let night = false;
  const cache = new Map<number, string>();
  const style = (ci: number, shade: number, lit: number) => {
    const q = Math.round(shade * 20), l = Math.round(lit * 6), key = ((ci * 32 + q) * 8 + l) * 2 + (night ? 1 : 0);
    let v = cache.get(key);
    if (v) return v;
    const [r, g, b] = PAL[ci], sh = q / 20;
    let o: number[];
    if (!night) o = [r * sh, g * sh, b * sh];
    else {
      const L = l / 6, m = [0.13 + 0.82 * L, 0.15 + 0.74 * L, 0.22 + 0.58 * L];
      o = [r * m[0] * sh + 4, g * m[1] * sh + 6, b * m[2] * sh + 12];
    }
    v = `rgb(${o.map((x) => Math.max(0, Math.min(255, Math.round(x)))).join(',')})`;
    cache.set(key, v);
    return v;
  };
  const shadeOf = (nx: number, ny: number) => 0.68 + 0.24 * Math.max(0, nx * LX + ny * LY) - 0.05 * Math.max(0, -(nx * LX + ny * LY));

  // fills, merging runs of the same colour into one path
  let g: CanvasRenderingContext2D = null!, cur = '';
  const flush = () => { if (cur) { g.fillStyle = cur; g.fill(); cur = ''; } };
  const begin = (st: string) => { if (st !== cur) { flush(); cur = st; g.beginPath(); } };
  const poly = (n: number) => { g.moveTo(X[0], Y[0]); for (let i = 1; i < n; i++) g.lineTo(X[i], Y[i]); g.closePath(); };

  const drawPrism = (pr: Prism, f: number, walls: boolean) => {
    const p = pr.p, n = p.length / 2;
    if (walls && f > 0 && !ortho) {
      for (let i = 0; i < n; i++) {
        const nx = pr.n[2 * i], ny = pr.n[2 * i + 1], x0 = p[2 * i], y0 = p[2 * i + 1];
        if ((gx - x0) * nx + (gy - y0) * ny <= 0) continue;
        const lo = Math.max(pr.z0, pr.ex ? pr.ex[i] : 0);
        if (lo >= pr.z1 - 0.05) continue;
        const j = (i + 1) % n, x1 = p[2 * j], y1 = p[2 * j + 1];
        pj(x0, y0, lo, f, 0); pj(x1, y1, lo, f, 1); pj(x1, y1, pr.z1, f, 2); pj(x0, y0, pr.z1, f, 3);
        begin(style(pr.w, shadeOf(nx, ny) * (night ? 0.85 : 1), pr.lit * 0.55));
        poly(4);
      }
    }
    for (let i = 0; i < n; i++) pj(p[2 * i], p[2 * i + 1], pr.z1, f, i);
    begin(style(pr.c, 1, pr.lit));
    poly(n);
  };
  const drawLines = (ls: Line[], f: number) => {
    flush();
    for (const L of ls) {
      pt(L.a[0], L.a[1], L.a[2], f); const ax = pX, ay = pY;
      pt(L.b[0], L.b[1], L.b[2], f);
      g.beginPath(); g.moveTo(ax, ay); g.lineTo(pX, pY);
      g.strokeStyle = style(L.c, 0.85, 0.3); g.lineWidth = Math.max(0.6, L.wd * (ortho ? 1 : zm)); g.stroke();
    }
  };

  // shadows: one path, every part's sweep from its foot to its top along the sun
  const shadowOf = (pr: Prism) => {
    const p = pr.p, n = p.length / 2, ax = SUN.x * pr.z0, ay = SUN.y * pr.z0, bx = SUN.x * pr.z1, by = SUN.y * pr.z1;
    if (n === 4) {
      // a box: its sweep is one convex outline
      const out: number[] = [];
      for (let i = 0; i < 4; i++) {
        const pv = (i + 3) % 4, fPrev = pr.n[2 * pv] * SUN.x + pr.n[2 * pv + 1] * SUN.y > 0, fNext = pr.n[2 * i] * SUN.x + pr.n[2 * i + 1] * SUN.y > 0;
        const x = p[2 * i], y = p[2 * i + 1];
        if (!fPrev && fNext) out.push(x + ax, y + ay, x + bx, y + by);
        else if (fPrev && !fNext) out.push(x + bx, y + by, x + ax, y + ay);
        else if (fPrev) out.push(x + bx, y + by);
        else out.push(x + ax, y + ay);
      }
      for (let i = 0; i < out.length / 2; i++) pj(out[2 * i], out[2 * i + 1], 0, 0, i);
      poly(out.length / 2);
      return;
    }
    for (let i = 0; i < n; i++) pj(p[2 * i] + bx, p[2 * i + 1] + by, 0, 0, i);
    poly(n);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, q = [p[2 * i] + ax, p[2 * i + 1] + ay, p[2 * j] + ax, p[2 * j + 1] + ay, p[2 * j] + bx, p[2 * j + 1] + by, p[2 * i] + bx, p[2 * i + 1] + by];
      const w = wind(q);
      for (let k = 0; k < 4; k++) pj(w[2 * k], w[2 * k + 1], 0, 0, k);
      poly(4);
    }
  };

  // what moves: the trolleys and your container (with the descent), the trucks (with time)
  let hero: { pts: number[]; z: number } | null = null;
  const pose = (o: LiveOpts) => {
    const d = o.animate ? o.d : 1, t = o.animate ? o.t : 0;
    for (const cr of cranes) {
      let hv = cr.hang?.v ?? -20, hz = cr.hang?.z ?? 30;
      let box: Hang['box'];
      if (cr.hero) {
        // across from over the ship to over our truck, down onto it; then the spreader lets go and lifts, and the
        // trolley runs back towards the ship, so the box stands in the open on the truck, seen from straight above
        const across = smooth(0.7, 0.82, d), down = smooth(0.82, 0.93, d), lift = smooth(0.93, 0.975, d), back = smooth(0.95, 1, d);
        hv = -18 + (17.5 + 18) * across - (17.5 + 6) * back;
        hz = 36 + (1.4 - 36) * down;
        if (lift > 0) { box = { v: 17.5, z: 1.4 }; hz = 1.4 + 22 * lift; }
      }
      const tro = cr.trolley;
      const q = rect(cr.F, cr.u - 4, cr.u + 4, hv - 2.6, hv + 2.6); tro.p = wind(q); tro.n = normals(tro.p);
      cr.hang = cr.hang ? { ...cr.hang, v: hv, z: hz, box } : undefined;
    }
    for (const tr of trucks) {
      let u = tr.u;
      if (tr.speed && tr.span) { const L = tr.span[1] - tr.span[0]; u = tr.span[0] + ((((tr.u - tr.span[0]) + tr.dir * tr.speed * t) % L) + L) % L; }
      const parts = truckParts(tr.F, u, tr.v + (tr.F === FS ? edgeV(u) : 0), tr.dir, tr.load, tr.cab);
      if (tr.obj) { tr.obj.parts = parts; tr.obj.key = parts[0].p; }
      else { tr.obj = add(parts); objs.pop(); }
      const o2 = tr.obj; let x = 0, y = 0; for (let i = 0; i < 8; i += 2) { x += o2.key[i]; y += o2.key[i + 1]; } o2.x = x / 4; o2.y = y / 4; o2.f = lean(o2.x, o2.y);
    }
  };
  const hangParts = (cr: Crane) => {
    if (!cr.hang) return null;
    const { v, z, c: hc } = cr.hang, F = cr.F, u = cr.u, bv = cr.hang.box?.v ?? v, bz = cr.hang.box?.z ?? z;
    const parts = [box(F, u - 6.1, u + 6.1, bv - 1.22, bv + 1.22, bz, bz + CT, hc), box(F, u - 6.25, u + 6.25, v - 1.3, v + 1.3, z + CT, z + CT + 0.5, C.yellow, C.dark)];
    const lines: Line[] = [];
    for (const du of [-1.6, 1.6]) for (const dv of [-0.9, 0.9]) lines.push({ a: [...at(F, u + du, v + dv), 49.6], b: [...at(F, u + du * 1.8, v + dv), z + CT + 0.5], c: C.dark, wd: 0.12 });
    if (cr.hero) { parts[0].lit = 1; hero = { pts: parts[0].p, z: bz + CT }; }   // ours stands in the floodlight at night
    return { parts, lines };
  };

  const onScreen = (o: Obj, Wd: number, Hd: number) => {
    if (ortho) return true;
    pt(o.x, o.y, o.h * 0.5, o.f);
    const k = 1 + (alt / Math.max(alt - o.h, 8) - 1) * o.f, rr = (o.r * k + o.h * 0.6 * o.f) * zm + 4;
    return pX > -rr && pX < Wd + rr && pY > -rr && pY < Hd + rr;
  };

  const drawTrees = (list: number[][], f0: (x: number, y: number) => number) => {
    // crowns: shadow is in the shadow pass; here each crown at its height, then its lit side
    for (let kind = 0; kind < 3; kind++) {
      g.beginPath();
      for (const [x, y, r, kd] of list) {
        if (kd !== kind) continue;
        const f = f0(x, y); pt(x, y, r * 1.4, f);
        const k = ortho ? 1 : 1 + (alt / Math.max(alt - r * 1.4, 8) - 1) * f, R2 = r * k * (ortho ? 1 : zm);
        g.moveTo(pX + R2, pY); g.arc(pX, pY, R2, 0, 6.2832);
      }
      g.fillStyle = style(C.tree[kind], 1, 0.25); g.fill();
    }
    g.beginPath();
    for (const [x, y, r] of list) {
      const f = f0(x, y); pt(x - r * 0.3, y - r * 0.34, r * 1.4, f);
      const k = ortho ? 1 : 1 + (alt / Math.max(alt - r * 1.4, 8) - 1) * f, R2 = r * 0.5 * k * (ortho ? 1 : zm);
      g.moveTo(pX + R2, pY); g.arc(pX, pY, R2, 0, 6.2832);
    }
    g.fillStyle = night ? 'rgba(120,150,170,0.12)' : 'rgba(220,234,184,0.5)'; g.fill();
  };

  const treeLean = (x: number, y: number) => lean(x, y);

  /* the whole scene, for objects that pass `keep` (by their lean) */
  const scene = (walls: boolean, keep: (f: number) => boolean, Wd: number, Hd: number, o: LiveOpts | null, shadowA: number, aoPx = 0) => {
    const vis = objs.filter((ob) => keep(ob.f) && onScreen(ob, Wd, Hd));
    const crs = cranes.filter((cr) => keep(cr.f) && onScreen(cr.obj, Wd, Hd));
    const trs = trucks.map((t) => t.obj!).filter((ob) => ob && keep(ob.f) && onScreen(ob, Wd, Hd));
    const hl = hulls.filter((ob) => keep(ob.f) && onScreen(ob, Wd, Hd));
    const tl = D.trees.filter(([x, y]) => keep(treeLean(x, y)));
    const hangs = crs.map((cr) => hangParts(cr));
    // shadows
    g.beginPath();
    for (const ob of [...hl, ...vis, ...trs]) for (const pr of ob.parts) shadowOf(pr);
    crs.forEach((cr, i) => { for (const pr of [...cr.legs, ...cr.upper]) shadowOf(pr); for (const pr of hangs[i]?.parts ?? []) shadowOf(pr); });
    for (const [x, y, r] of tl) { const sx = x + r * 1.4 * SUN.x, sy = y + r * 1.4 * SUN.y; pt(sx, sy, 0, 0); const R2 = r * 0.95 * (ortho ? 1 : zm); g.moveTo(pX + R2, pY); g.arc(pX, pY, R2, 0, 6.2832); }
    // the bake adds the map's soft contact shade under everything (too dear to blur every frame)
    if (aoPx) { g.filter = `blur(${aoPx}px)`; g.fillStyle = 'rgba(14,18,22,0.3)'; g.fill(); g.filter = 'none'; }
    g.fillStyle = `rgba(14,18,22,${shadowA})`; g.fill();
    // hulls, trees, then everything else far to near, the cranes last
    cur = '';
    for (const ob of hl) for (const pr of ob.parts) drawPrism(pr, ob.f, walls);
    flush();
    drawTrees(tl, treeLean);
    const all = [...vis, ...trs];
    if (walls && !ortho) {
      const key = all.map((ob) => dist(gx, gy, ob.key));
      const idx = all.map((_, i) => i).sort((a, b) => key[b] - key[a]);
      for (const i of idx) { const ob = all[i]; for (const pr of ob.parts) drawPrism(pr, ob.f, true); }
    } else {
      // seen from high up: tops only, lower first
      const tops: [Prism, number][] = [];
      for (const ob of all) for (const pr of ob.parts) tops.push([pr, ob.f]);
      tops.sort((a, b) => a[0].z1 - b[0].z1 || a[0].c - b[0].c);
      for (const [pr, f] of tops) drawPrism(pr, f, false);
    }
    flush();
    const ci = crs.map((_, i) => i).sort((a, b) => (ortho ? 0 : dist(gx, gy, crs[b].obj.key) - dist(gx, gy, crs[a].obj.key)));
    for (const i of ci) {
      const cr = crs[i], f = cr.f;
      const legs = walls && !ortho ? cr.legs.slice().sort((a, b) => dist(gx, gy, b.p) - dist(gx, gy, a.p)) : cr.legs;
      for (const pr of legs) drawPrism(pr, f, walls);
      const hp = hangs[i];
      if (hp) { for (const pr of hp.parts) drawPrism(pr, f, walls); drawLines(hp.lines, f); }
      for (const pr of cr.upper) drawPrism(pr, f, walls);
      flush();
      drawLines(cr.lines, f);
    }
    flush();
    // lights
    if (night && o) lights(crs, trs, o, keep);
  };

  const glow = (x: number, y: number, h: number, f: number, R: number, rgb: string, a: number) => {
    pt(x, y, h, f);
    const r = Math.max(1.5, R), gr = g.createRadialGradient(pX, pY, 0, pX, pY, r);
    gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(0.3, `rgba(${rgb},${a * 0.42})`); gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr; g.fillRect(pX - r, pY - r, 2 * r, 2 * r);
  };
  const lights = (crs: Crane[], trs: Obj[], o: LiveOpts, keep: (f: number) => boolean) => {
    g.globalCompositeOperation = 'lighter';
    const u = ortho ? 1 : zm, blink = o.animate ? (Math.sin(o.t * 3.2) > 0.2 ? 1 : 0.25) : 1;
    for (const [x, y] of masts) { const f = lean(x, y); if (keep(f)) glow(x, y, 31, f, Math.max(5, 9 * u), '255,226,180', 0.85); }
    for (const cr of crs) {
      for (const v of [-34, -8, 22]) glow(...(at(cr.F, cr.u, v) as [number, number]), 46, cr.f, Math.max(3, 6 * u), '235,240,255', 0.7);
      for (const du of [-7, 7]) glow(...(at(cr.F, cr.u + du, 5) as [number, number]), 74.6, cr.f, Math.max(2.5, 3.2 * u), '255,60,50', 0.95 * blink);
      glow(...(at(cr.F, cr.u, -52) as [number, number]), 49.6, cr.f, Math.max(2.2, 2.6 * u), '255,60,50', 0.9 * blink);
    }
    for (const [x, y, h] of shipLights) { const f = lean(x, y); if (keep(f)) glow(x, y, h, f, Math.max(2.5, 4 * u), '255,214,160', 0.85); }
    for (const tr of trucks) {
      const ob = tr.obj; if (!ob || !trs.includes(ob)) continue;
      // headlights at the cab's nose, tail lights at the back of the chassis
      const pr = ob.parts[ob.parts.length - 1], q = pr.p;
      const nose = tr.dir > 0 ? [q[2], q[3], q[4], q[5]] : [q[0], q[1], q[6], q[7]];
      glow((nose[0] + nose[2]) / 2, (nose[1] + nose[3]) / 2, 1.6, ob.f, Math.max(2.5, 3.5 * u), '255,244,220', 0.9);
      const ch = ob.parts[0].p, tail = tr.dir > 0 ? [ch[0], ch[1], ch[6], ch[7]] : [ch[2], ch[3], ch[4], ch[5]];
      glow((tail[0] + tail[2]) / 2, (tail[1] + tail[3]) / 2, 1.2, ob.f, Math.max(1.8, 2.2 * u), '255,50,40', 0.8);
    }
    g.globalCompositeOperation = 'source-over';
  };

  /* ---------- WebGL: the live view. A depth buffer decides what hides what, pixel by pixel, so boxes of any size and
     height overlap correctly (no painter's order), and the whole terminal is one draw call. ---------- */
  const VS = `attribute vec3 aP; attribute float aF; attribute vec3 aC; attribute vec2 aSL;
uniform vec2 uG; uniform vec2 uCS; uniform float uZm; uniform vec2 uHalf; uniform float uAlt; uniform vec2 uAB; uniform float uNight;
varying vec3 vC; varying vec2 vN;
void main() {
  vN = aP.xy + vec2(aP.z * 0.6, aP.z * -0.35);
  vec2 d = aP.xy - uG;
  vec2 s = vec2(uCS.x * d.x - uCS.y * d.y, uCS.y * d.x + uCS.x * d.y) * uZm;
  float ze = max(uAlt - aP.z * aF, 1.0);
  gl_Position = vec4(s.x / uHalf.x, -s.y / uHalf.y, (uAB.x * ze + uAB.y) / uAlt, ze / uAlt);
  float sh = aSL.x;
  vec3 m = vec3(0.13, 0.15, 0.22) + aSL.y * vec3(0.82, 0.74, 0.58);
  vec3 nite = aC * m * (sh < 0.99 ? sh * 0.85 : sh) + vec3(0.016, 0.024, 0.047);
  // day: tops in the sun a touch warm; walls cool in shade, warm where the sun reaches them
  float t = clamp((sh - 0.55) / 0.4, 0.0, 1.0);
  vec3 day = sh > 0.995 ? aC * vec3(1.03, 1.0, 0.95) : aC * sh * mix(vec3(0.86, 0.92, 1.06), vec3(1.06, 1.0, 0.92), t);
  vC = mix(day, nite, uNight);
}`;
  const FSH = `precision mediump float; uniform sampler2D uT; varying vec3 vC; varying vec2 vN;
void main() { float n = texture2D(uT, vN / 110.0).r * 0.4 + texture2D(uT, vN / 26.0).g * 0.6; gl_FragColor = vec4(vC * (0.95 + 0.1 * n), 1.0); }`;
  const SVS = `attribute vec2 aP; uniform vec2 uG; uniform vec2 uCS; uniform float uZm; uniform vec2 uHalf;
void main() { vec2 d = aP - uG; vec2 s = vec2(uCS.x * d.x - uCS.y * d.y, uCS.y * d.x + uCS.x * d.y) * uZm; gl_Position = vec4(s.x / uHalf.x, -s.y / uHalf.y, 0.0, 1.0); }`;
  const SFS = `precision mediump float; uniform vec4 uC; void main() { gl_FragColor = uC; }`;
  const WVS = `attribute vec3 aP; attribute float aF; uniform vec2 uG; uniform vec2 uCS; uniform float uZm; uniform vec2 uHalf; uniform float uAlt; uniform vec2 uAB; uniform float uPS;
void main() { vec2 d = aP.xy - uG; vec2 s = vec2(uCS.x * d.x - uCS.y * d.y, uCS.y * d.x + uCS.x * d.y) * uZm; float ze = max(uAlt - aP.z * aF, 1.0);
  gl_Position = vec4(s.x / uHalf.x, -s.y / uHalf.y, (uAB.x * ze + uAB.y) / uAlt, ze / uAlt); gl_PointSize = uPS; }`;
  const WFS = `precision mediump float; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.2, r) * 0.9; gl_FragColor = vec4(vec3(1.0, 0.81, 0.55) * a, a); }`;
  const ox = F0[0], oy = F0[1];
  // geometry: 9 floats a vertex (x, y, h relative to the frame's origin; lean; rgb; shade; floodlight)
  const vtx = (A: number[], x: number, y: number, h: number, f: number, rgb: number[], sh: number, lit: number) => A.push(x - ox, y - oy, h, f, rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, sh, lit);
  const DUST = [134, 124, 108];
  // sun-faded (a little greyer) and dusty, each by its own amount, and a little lighter or darker
  const weather = (rgb: number[], sd: number, amt: number) => {
    const k = 1 + (hash(sd, 5) - 0.5) * 0.26 * amt, d = (0.06 + 0.16 * hash(sd, 6)) * amt, gy = (rgb[0] + rgb[1] + rgb[2]) / 3, fd = 0.14 * amt;
    return [0, 1, 2].map((i) => ((rgb[i] * (1 - fd) + gy * fd) * (1 - d) + DUST[i] * d) * k);
  };
  const aoz = (z: number) => 0.6 + 0.4 * smooth(0, 4.5, z);
  const quad = (A: number[], x0: number, y0: number, x1: number, y1: number, a: number, b: number, f: number, rgb: number[], sa: number, sb: number, l: number) => {
    vtx(A, x0, y0, a, f, rgb, sa, l); vtx(A, x1, y1, a, f, rgb, sa, l); vtx(A, x1, y1, b, f, rgb, sb, l);
    vtx(A, x0, y0, a, f, rgb, sa, l); vtx(A, x1, y1, b, f, rgb, sb, l); vtx(A, x0, y0, b, f, rgb, sb, l);
  };
  // a wall, darker toward the ground (a tall one is split, so only its foot darkens); foot: darker still at its base
  const wall = (A: number[], x0: number, y0: number, x1: number, y1: number, lo: number, hi: number, f: number, rgb: number[], sh: number, l: number, foot = 1) => {
    if (lo < 4.5 && hi - lo > 5) { quad(A, x0, y0, x1, y1, lo, 4.5, f, rgb, sh * aoz(lo) * foot, sh, l); quad(A, x0, y0, x1, y1, 4.5, hi, f, rgb, sh, sh, l); }
    else quad(A, x0, y0, x1, y1, lo, hi, f, rgb, sh * aoz(lo) * foot, sh * aoz(hi), l);
  };
  const glPrism = (A: number[], pr: Prism, f: number) => {
    const p = pr.p, n = p.length / 2;
    const tri = n === 4 ? [0, 1, 2, 0, 2, 3] : earcut(p);
    if (pr.tier && pr.seed !== undefined) {
      // a stack: each box its own colour (often the stack's own), its own wear, and a shadowed seam under it
      const nt = Math.max(1, Math.round((pr.z1 - pr.z0) / pr.tier)), cols: number[][] = [];
      for (let t = 0; t < nt; t++) { const sd = pr.seed + t * 7919, ci = hash(sd, 3) < 0.4 ? pr.c : (hash(sd, 4) * BOXES.length) | 0; cols.push(weather(PAL[ci], sd, 1)); }
      for (let i = 0; i < n; i++) {
        const lo0 = Math.max(pr.z0, pr.ex ? pr.ex[i] : 0);
        if (lo0 >= pr.z1 - 0.05) continue;
        const j = (i + 1) % n, x0 = p[2 * i], y0 = p[2 * i + 1], x1 = p[2 * j], y1 = p[2 * j + 1];
        const sh = shadeOf(pr.n[2 * i], pr.n[2 * i + 1]), l = pr.lit * 0.55;
        for (let t = 0; t < nt; t++) {
          const a = Math.max(lo0, pr.z0 + t * pr.tier), b = pr.z0 + (t + 1) * pr.tier;
          if (b - a > 0.05) wall(A, x0, y0, x1, y1, a, b, f, cols[t], sh, l, 0.84);
        }
      }
      const top = cols[nt - 1].map((v, k) => v * 0.88 + DUST[k] * 0.12);   // roofs gather the most dust
      for (const k of tri) vtx(A, p[2 * k], p[2 * k + 1], pr.z1, f, top, 1, pr.lit);
      return;
    }
    const sd = Math.round(p[0] * 7.3 + p[1] * 3.1), rgbW = weather(PAL[pr.w], sd, 0.5), rgbT = weather(PAL[pr.c], sd, 0.5);
    for (let i = 0; i < n; i++) {
      const lo = Math.max(pr.z0, pr.ex ? pr.ex[i] : 0);
      if (lo >= pr.z1 - 0.05) continue;
      const j = (i + 1) % n, x0 = p[2 * i], y0 = p[2 * i + 1], x1 = p[2 * j], y1 = p[2 * j + 1];
      wall(A, x0, y0, x1, y1, lo, pr.z1, f, rgbW, shadeOf(pr.n[2 * i], pr.n[2 * i + 1]), pr.lit * 0.55);
    }
    for (const k of tri) vtx(A, p[2 * k], p[2 * k + 1], pr.z1, f, rgbT, 1, pr.lit);
  };
  const glDisc = (A: number[], x: number, y: number, h: number, r: number, f: number, rgb: number[], lit: number) => {
    for (let k = 0; k < 10; k++) {
      const a0 = (k / 10) * 6.2832, a1 = ((k + 1) / 10) * 6.2832;
      vtx(A, x, y, h, f, rgb, 1, lit); vtx(A, x + Math.cos(a0) * r, y + Math.sin(a0) * r, h, f, rgb, 1, lit); vtx(A, x + Math.cos(a1) * r, y + Math.sin(a1) * r, h, f, rgb, 1, lit);
    }
  };
  // a slanting stay: a flat ribbon, seen from above
  const glRibbon = (A: number[], L: Line, f: number) => {
    const dx = L.b[0] - L.a[0], dy = L.b[1] - L.a[1], l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * L.wd * 0.5, ny = (dx / l) * L.wd * 0.5, rgb = PAL[L.c];
    const q = [[L.a[0] - nx, L.a[1] - ny, L.a[2]], [L.b[0] - nx, L.b[1] - ny, L.b[2]], [L.b[0] + nx, L.b[1] + ny, L.b[2]], [L.a[0] + nx, L.a[1] + ny, L.a[2]]];
    for (const k of [0, 1, 2, 0, 2, 3]) vtx(A, q[k][0], q[k][1], q[k][2], f, rgb, 0.85, 0.3);
  };
  // a cable: a thin upright box from one height to another
  const glCable = (A: number[], L: Line, f: number) => {
    const w = L.wd, x = (L.a[0] + L.b[0]) / 2, y = (L.a[1] + L.b[1]) / 2;
    glPrism(A, prism([x - w, y - w, x + w, y - w, x + w, y + w, x - w, y + w], Math.min(L.a[2], L.b[2]), Math.max(L.a[2], L.b[2]), L.c), f);
  };
  // shadows on the ground: triangles (x, y), merged into one shade by the stencil
  const glShadow = (S: number[], pr: Prism) => {
    const p = pr.p, n = p.length / 2, ax = SUN.x * pr.z0, ay = SUN.y * pr.z0, bx = SUN.x * pr.z1, by = SUN.y * pr.z1;
    const P = (x: number, y: number) => S.push(x - ox, y - oy);
    for (const k of n === 4 ? [0, 1, 2, 0, 2, 3] : earcut(p)) P(p[2 * k] + bx, p[2 * k + 1] + by);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, x0 = p[2 * i], y0 = p[2 * i + 1], x1 = p[2 * j], y1 = p[2 * j + 1];
      P(x0 + ax, y0 + ay); P(x1 + ax, y1 + ay); P(x1 + bx, y1 + by); P(x0 + ax, y0 + ay); P(x1 + bx, y1 + by); P(x0 + bx, y0 + by);
    }
  };
  const glShadowDisc = (S: number[], x: number, y: number, r: number) => {
    for (let k = 0; k < 10; k++) { const a0 = (k / 10) * 6.2832, a1 = ((k + 1) / 10) * 6.2832; S.push(x - ox, y - oy, x + Math.cos(a0) * r - ox, y + Math.sin(a0) * r - oy, x + Math.cos(a1) * r - ox, y + Math.sin(a1) * r - oy); }
  };

  type GLS = {
    gl: WebGLRenderingContext; cv: HTMLCanvasElement; P: WebGLProgram; S: WebGLProgram;
    stat: WebGLBuffer; nStat: number; shad: WebGLBuffer; nShad: number; dyn: WebGLBuffer; dsh: WebGLBuffer; tex: WebGLTexture;
    Wp: WebGLProgram; win: WebGLBuffer; nWin: number; wu: Record<string, WebGLUniformLocation | null>; wa: Record<string, number>;
    u: Record<string, WebGLUniformLocation | null>; su: Record<string, WebGLUniformLocation | null>; a: Record<string, number>; sa: number;
  };
  let G: GLS | null | undefined;
  const live = (f: number) => f > 0;
  const initGL = (): GLS | null => {
    const cv = document.createElement('canvas');
    const gl = cv.getContext('webgl', { antialias: true, stencil: true, depth: true, alpha: true, premultipliedAlpha: true }) as WebGLRenderingContext | null;
    if (!gl) return null;
    const prog = (vs: string, fs: string) => {
      const pr = gl.createProgram()!;
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as [number, string][]) {
        const sh = gl.createShader(type)!; gl.shaderSource(sh, src); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader');
        gl.attachShader(pr, sh);
      }
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr) ?? 'link');
      return pr;
    };
    let P: WebGLProgram, S: WebGLProgram, Wp: WebGLProgram;
    try { P = prog(VS, FSH); S = prog(SVS, SFS); Wp = prog(WVS, WFS); } catch { return null; }
    // lit windows (night): a share of the buildings, as the bake does for the rest of the city
    const WIN: number[] = [];
    for (const [h, ind, f, id] of D.b) {
      if (hash(id, 7) > (ind ? 0.2 : 0.38)) continue;
      let x = 0, y = 0; const n = f.length / 2; for (let i = 0; i < f.length; i += 2) { x += f[i]; y += f[i + 1]; }
      x /= n; y /= n; const fl = lean(x, y); if (live(fl)) WIN.push(x - ox, y - oy, h + 0.3, fl);
    }
    // everything that stands still
    const A: number[] = [], SH: number[] = [];
    for (const ob of [...hulls, ...objs]) if (live(ob.f)) for (const pr of ob.parts) { glPrism(A, pr, ob.f); glShadow(SH, pr); }
    for (const cr of cranes) if (live(cr.f)) {
      for (const pr of [...cr.legs, ...cr.upper]) if (pr !== cr.trolley) { glPrism(A, pr, cr.f); glShadow(SH, pr); }
      for (const L of cr.lines) glRibbon(A, L, cr.f);
    }
    for (const [x, y, r, kd] of D.trees) {
      const f = lean(x, y); if (!live(f)) continue;
      const crown = PAL[C.tree[kd]], hi = [crown[0] * 1.3 + 10, crown[1] * 1.28 + 12, crown[2] * 1.15 + 4];
      glDisc(A, x, y, r * 1.4, r, f, crown, 0.25); glDisc(A, x - r * 0.3, y - r * 0.34, r * 1.4 + 0.3, r * 0.5, f, hi, 0.25);
      glShadowDisc(SH, x + r * 1.4 * SUN.x, y + r * 1.4 * SUN.y, r * 0.95);
    }
    // grime: two channels of random values; linear filtering makes it value noise, mipmaps keep it calm far away
    const tex = gl.createTexture()!, TN = 128, td = new Uint8Array(TN * TN * 4), tr = rng(77);
    for (let i = 0; i < td.length; i++) td[i] = (tr() * 255) | 0;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, TN, TN, 0, gl.RGBA, gl.UNSIGNED_BYTE, td);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const buf = (data: number[]) => { const b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); return b; };
    const names = ['uG', 'uCS', 'uZm', 'uHalf', 'uAlt', 'uAB', 'uNight', 'uT'];
    const u = Object.fromEntries(names.map((k) => [k, gl.getUniformLocation(P, k)]));
    const su = Object.fromEntries(['uG', 'uCS', 'uZm', 'uHalf', 'uC'].map((k) => [k, gl.getUniformLocation(S, k)]));
    const a = Object.fromEntries(['aP', 'aF', 'aC', 'aSL'].map((k) => [k, gl.getAttribLocation(P, k)]));
    cv.addEventListener('webglcontextlost', () => { G = null; });
    const wu = Object.fromEntries(['uG', 'uCS', 'uZm', 'uHalf', 'uAlt', 'uAB', 'uPS'].map((k) => [k, gl.getUniformLocation(Wp, k)]));
    const wa = Object.fromEntries(['aP', 'aF'].map((k) => [k, gl.getAttribLocation(Wp, k)]));
    return { gl, cv, P, S, stat: buf(A), nStat: A.length / 9, shad: buf(SH), nShad: SH.length / 2, dyn: gl.createBuffer()!, dsh: gl.createBuffer()!, tex, u, su, a, sa: gl.getAttribLocation(S, 'aP'), Wp, win: buf(WIN), nWin: WIN.length / 4, wu, wa };
  };
  const renderGL = (cam: Cam, dpr: number) => {
    const { gl, cv, P, S, u, su, a } = G!;
    const Wd = Math.round(cam.W * dpr), Hd = Math.round(cam.H * dpr);
    if (cv.width !== Wd || cv.height !== Hd) { cv.width = Wd; cv.height = Hd; }
    gl.viewport(0, 0, Wd, Hd);
    gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clearStencil(0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    // what moves this frame: the trucks, the trolleys, the boxes on the spreaders
    const A: number[] = [], SH: number[] = [];
    for (const tr of trucks) { const ob = tr.obj!; if (live(ob.f)) for (const pr of ob.parts) { glPrism(A, pr, ob.f); glShadow(SH, pr); } }
    for (const cr of cranes) if (live(cr.f)) {
      glPrism(A, cr.trolley, cr.f); glShadow(SH, cr.trolley);
      const hp = hangParts(cr);
      if (hp) { for (const pr of hp.parts) { glPrism(A, pr, cr.f); glShadow(SH, pr); } for (const L of hp.lines) glCable(A, L, cr.f); }
    }
    const G2 = [gx - ox, gy - oy];
    // shadows: each pixel darkened once, however many shadows cross it
    gl.useProgram(S);
    gl.uniform2f(su.uG, G2[0], G2[1]); gl.uniform2f(su.uCS, c, s); gl.uniform1f(su.uZm, zm); gl.uniform2f(su.uHalf, W2, H2);
    const sa = night ? 0.14 : 0.5;
    gl.uniform4f(su.uC, (14 / 255) * sa, (18 / 255) * sa, (22 / 255) * sa, sa);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enableVertexAttribArray(G!.sa);
    const drawS = (b: WebGLBuffer, n: number) => { if (!n) return; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.vertexAttribPointer(G!.sa, 2, gl.FLOAT, false, 8, 0); gl.drawArrays(gl.TRIANGLES, 0, n); };
    drawS(G!.shad, G!.nShad);
    gl.bindBuffer(gl.ARRAY_BUFFER, G!.dsh); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(SH), gl.DYNAMIC_DRAW); drawS(G!.dsh, SH.length / 2);
    gl.disableVertexAttribArray(G!.sa);
    gl.disable(gl.STENCIL_TEST); gl.disable(gl.BLEND);
    // the boxes
    gl.useProgram(P);
    const near = Math.max(0.5, alt - 92), far = alt + 2;
    gl.uniform2f(u.uG, G2[0], G2[1]); gl.uniform2f(u.uCS, c, s); gl.uniform1f(u.uZm, zm); gl.uniform2f(u.uHalf, W2, H2);
    gl.uniform1f(u.uAlt, alt); gl.uniform2f(u.uAB, (far + near) / (far - near), (-2 * far * near) / (far - near)); gl.uniform1f(u.uNight, night ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G!.tex); gl.uniform1i(u.uT, 0);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS);
    for (const k of ['aP', 'aF', 'aC', 'aSL']) gl.enableVertexAttribArray(a[k]);
    const drawO = (b: WebGLBuffer, n: number) => {
      if (!n) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.vertexAttribPointer(a.aP, 3, gl.FLOAT, false, 36, 0); gl.vertexAttribPointer(a.aF, 1, gl.FLOAT, false, 36, 12);
      gl.vertexAttribPointer(a.aC, 3, gl.FLOAT, false, 36, 16); gl.vertexAttribPointer(a.aSL, 2, gl.FLOAT, false, 36, 28);
      gl.drawArrays(gl.TRIANGLES, 0, n);
    };
    drawO(G!.stat, G!.nStat);
    gl.bindBuffer(gl.ARRAY_BUFFER, G!.dyn); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(A), gl.DYNAMIC_DRAW); drawO(G!.dyn, A.length / 9);
    for (const k of ['aP', 'aF', 'aC', 'aSL']) gl.disableVertexAttribArray(a[k]);
    if (night && G!.nWin) {
      const { Wp, wu, wa } = G!;
      gl.useProgram(Wp);
      gl.uniform2f(wu.uG, G2[0], G2[1]); gl.uniform2f(wu.uCS, c, s); gl.uniform1f(wu.uZm, zm); gl.uniform2f(wu.uHalf, W2, H2);
      gl.uniform1f(wu.uAlt, alt); gl.uniform2f(wu.uAB, (far + near) / (far - near), (-2 * far * near) / (far - near));
      gl.uniform1f(wu.uPS, Math.max(2, Math.min(7, 1.4 * zm)) * dpr);
      gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindBuffer(gl.ARRAY_BUFFER, G!.win);
      gl.enableVertexAttribArray(wa.aP); gl.enableVertexAttribArray(wa.aF);
      gl.vertexAttribPointer(wa.aP, 3, gl.FLOAT, false, 16, 0); gl.vertexAttribPointer(wa.aF, 1, gl.FLOAT, false, 16, 12);
      gl.drawArrays(gl.POINTS, 0, G!.nWin);
      gl.disableVertexAttribArray(wa.aP); gl.disableVertexAttribArray(wa.aF);
      gl.depthMask(true); gl.disable(gl.BLEND); gl.depthFunc(gl.LESS);
    }
  };

  /* live: over the map, in the camera's perspective */
  let off: HTMLCanvasElement | null = null;
  const draw = (ctx: CanvasRenderingContext2D, cam: Cam, dpr: number, o: LiveOpts) => {
    if (o.a <= 0.003) return;
    night = o.night; ortho = false;
    c = Math.cos(cam.th); s = Math.sin(cam.th); zm = cam.z / mpp; gx = cam.cx * mpp; gy = cam.cy * mpp; W2 = cam.W / 2; H2 = cam.H / 2; alt = cam.alt;
    pose(o);
    if (G === undefined) G = initGL();
    if (G) {
      renderGL(cam, dpr);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = o.a; ctx.drawImage(G.cv, 0, 0); ctx.restore();
      if (night) {
        g = ctx; ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = o.a;
        lights(cranes.filter((cr) => live(cr.f)), trucks.map((t) => t.obj!).filter((ob) => live(ob.f)), o, live);
        ctx.restore();
      }
      return;
    }
    let target = ctx;
    if (o.a < 0.995) {
      off ??= document.createElement('canvas');
      if (off.width !== ctx.canvas.width || off.height !== ctx.canvas.height) { off.width = ctx.canvas.width; off.height = ctx.canvas.height; }
      target = off.getContext('2d')!;
      target.setTransform(1, 0, 0, 1, 0, 0); target.clearRect(0, 0, off.width, off.height);
    }
    g = target;
    g.save();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.lineCap = 'round';
    scene(cam.z >= 3, (f) => f > 0, cam.W, cam.H, o, night ? 0.14 : 0.5);
    g.restore();
    if (target !== ctx) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = o.a; ctx.drawImage(off!, 0, 0); ctx.restore(); }
  };

  /* the bake: flat, straight down; ctx maps metres to the canvas. which: 'all' (the first layer) or 'far' (only what
     the page does not draw live) */
  const flat = (ctx: CanvasRenderingContext2D, which: 'all' | 'far', isNight: boolean, pxPerM: number) => {
    night = isNight; ortho = true; zm = 1;
    pose({ a: 1, t: 0, d: 1, night: isNight, animate: false });
    g = ctx;
    g.lineCap = 'round';
    scene(false, which === 'all' ? () => true : (f) => f <= 0, 0, 0, isNight ? { a: 1, t: 0, d: 1, night: true, animate: false } : null, isNight ? 0.12 : 0.5, Math.max(0.8, Math.min(10, 2.5 * pxPerM)));
  };

  /* your container's top, on the screen (css px), for the brackets */
  const heroBox = (cam: Cam) => {
    if (!hero) return null;
    c = Math.cos(cam.th); s = Math.sin(cam.th); zm = cam.z / mpp; gx = cam.cx * mpp; gy = cam.cy * mpp; W2 = cam.W / 2; H2 = cam.H / 2; alt = cam.alt; ortho = false;
    const p = hero.pts; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < p.length; i += 2) for (const h of [hero.z - CT, hero.z]) { pt(p[i], p[i + 1], h, lean(p[i], p[i + 1])); x0 = Math.min(x0, pX); x1 = Math.max(x1, pX); y0 = Math.min(y0, pY); y1 = Math.max(y1, pY); }
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
  };

  return { draw, flat, heroBox, lean, uvOf, ships, cranes, masts, frame: F0 };
}
export type Near = ReturnType<typeof makeNear>;

export const loadNear = (src: string, mpp: number) => fetch(src).then((r) => r.json()).then((d: NearData) => makeNear(d, mpp));

/* a ship at sea, drawn in the map's style (dock.ts's ShipArt): her own metres, bow along +x, seen straight down */
export const seaShip = (g: CanvasRenderingContext2D, o: { len: number; heading: number; night: boolean; way: boolean; wake: number; unit: number; seed: number }) => {
  const L = o.len, B = L * 0.16, x0 = -L / 2, R = rng(o.seed), n = o.night;
  // the sun's shadow offset, turned into her frame
  const ch = Math.cos(-o.heading), sh = Math.sin(-o.heading), sx = SUN.x * ch - SUN.y * sh, sy = SUN.x * sh + SUN.y * ch;
  const hullPts = (k: number, dx = 0, dy = 0) => {
    const b = (B / 2) * k, pts: number[][] = [[x0 + 1, -b + 1.5], [x0 + 2.5, -b], [x0 + L - 34, -b], [x0 + L - 18, -b * 0.82], [x0 + L - 7, -b * 0.42], [x0 + L, 0], [x0 + L - 7, b * 0.42], [x0 + L - 18, b * 0.82], [x0 + L - 34, b], [x0 + 2.5, b], [x0 + 1, b - 1.5]];
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy))); g.closePath();
  };
  const rgb = (h: string, k = 1) => { const [r, gg, b] = hex(h); return n ? `rgb(${Math.round(r * 0.16 * k + 4)},${Math.round(gg * 0.18 * k + 7)},${Math.round(b * 0.24 * k + 14)})` : `rgb(${Math.round(r * k)},${Math.round(gg * k)},${Math.round(b * k)})`; };
  const hulls = ['#34495E', '#8C3B32', '#2F5A4C', '#3B3F4A'];
  const hullC = hulls[(R() * hulls.length) | 0];
  // her wake: a soft wedge of white behind the stern, widening and fading
  if (o.wake > 0.01) {
    const len = L * 2.6, gr = g.createLinearGradient(x0, 0, x0 - len, 0);
    gr.addColorStop(0, `rgba(255,255,255,${(n ? 0.12 : 0.55) * o.wake})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(x0 + 6, -B * 0.42); g.lineTo(x0 - len, -B * 2.6); g.lineTo(x0 - len, B * 2.6); g.lineTo(x0 + 6, B * 0.42); g.closePath(); g.fill();
    const g2 = g.createLinearGradient(x0, 0, x0 - len * 0.6, 0);
    g2.addColorStop(0, `rgba(255,255,255,${(n ? 0.18 : 0.7) * o.wake})`); g2.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = g2; g.beginPath(); g.moveTo(x0 + 2, -B * 0.3); g.lineTo(x0 - len * 0.6, -B * 0.55); g.lineTo(x0 - len * 0.6, B * 0.55); g.lineTo(x0 + 2, B * 0.3); g.closePath(); g.fill();
  }
  if (!n) { hullPts(1, sx * 9, sy * 9); g.fillStyle = 'rgba(16,44,52,0.3)'; g.fill(); }
  hullPts(1); g.fillStyle = rgb(hullC); g.fill();
  hullPts(0.86); g.fillStyle = rgb('#6F7C70'); g.fill();
  // the containers on deck, bay by bay
  const rows = Math.max(3, Math.floor((B * 0.84) / 2.55)), y0 = -(rows * 2.55) / 2;
  for (let x = x0 + L * 0.2; x + 12.4 < x0 + L - 22; x += 12.95) {
    const full = R();
    for (let k = 0; k < rows; k++) {
      if (full < 0.12 || R() < 0.06) continue;
      g.fillStyle = rgb(BOXES[(R() * BOXES.length) | 0], 0.92 + R() * 0.12);
      g.fillRect(x, y0 + k * 2.55 + 0.06, 12.3, 2.43);
    }
  }
  // the accommodation and bridge, with its shadow across the deck
  const ax = x0 + L * 0.055, aw = L * 0.085;
  if (!n) { g.fillStyle = 'rgba(20,30,40,0.25)'; g.fillRect(ax + sx * 16, -B * 0.45 + sy * 16, aw, B * 0.9); }
  g.fillStyle = rgb('#F3F2EE'); g.fillRect(ax, -B * 0.45, aw, B * 0.9);
  g.fillStyle = rgb('#E6E2D8'); g.fillRect(ax + aw * 0.62, -B / 2, aw * 0.38, B);
  g.fillStyle = rgb(R() < 0.5 ? '#C8463C' : '#24323F'); g.fillRect(ax - 7, -3, 5, 6);
  if (n) {
    // her lights, a few pixels across whatever the height
    g.globalCompositeOperation = 'lighter';
    const glow = (x: number, y: number, Rpx: number, c: string, a: number) => {
      const r = Rpx / o.unit, gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(${c},${a})`); gr.addColorStop(0.35, `rgba(${c},${a * 0.45})`); gr.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    };
    glow(x0 + L * 0.3, 0, 13, '255,190,120', 0.12); glow(x0 + L * 0.7, 0, 13, '255,190,120', 0.12);
    glow(ax + aw * 0.8, 0, 4.2, '255,214,150', 1);
    for (const f of [0.3, 0.52, 0.74]) glow(x0 + L * f, 0, 2.6, '236,240,255', 0.5);
    glow(x0 + 0.5, 0, 1.7, '255,255,255', 0.8);
    glow(x0 + L - 4, 0, 2.3, '255,255,255', 0.95);
    if (o.way) { glow(x0 + L * 0.8, -B / 2, 1.5, '255,70,60', 0.9); glow(x0 + L * 0.8, B / 2, 1.5, '60,255,140', 0.9); }
    g.globalCompositeOperation = 'source-over';
  }
};
