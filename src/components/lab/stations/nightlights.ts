/*
  stations-3, "Night lights" (NightLights.astro). One camera for every layer: C = screen point of "your gate" (the
  road's origin, where the truck's seat was), zm = screen px per metre. Every layer is placed from (C, zm) in metres
  around the gate, north up, so the road, the two light canvases and the night satellite line up as they cross-fade.
    0.00-0.04  the services road's last frame, held (mirrored live)
    0.02-0.10  the street lights come on (light theme: dusk falls)
    0.06-0.52  the climb: zm falls about 13,000 times on a log scale; road -> near lights -> far lights -> satellite
    0.50-0.62  the container's road from Chattogram is traced; the four stations light up
    0.60-0.76  heading, licence table and caveat settle in over the dark
*/
import { initStage, lazyNear, smooth, span, lerp, clamp, type Frame } from './engine';
import { roadCopy, baseState } from './road';

const NEAR_M = 6000, FAR_M = 60000;          // the two light canvases: metres across
const CLIMB = [0.06, 0.52] as const;

type LL = [number, number];
interface Cfg { gate: [number, number]; gateLL: LL; pts: [number, number][]; S: number; PAD: number; P: { lon0: number; lat0: number; kx: number; ky: number; meanLat: number } }

function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = (r: () => number) => { let u = 0, v = 0; while (u === 0) u = r(); while (v === 0) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

export function initNightLights() {
  const root = document.querySelector<HTMLElement>('.nl');
  if (!root) return;
  lazyNear(root);
  const cfg: Cfg = JSON.parse(root.dataset.cfg || '{}');
  const P = cfg.P;
  const MX = (111320 * Math.cos((P.meanLat * Math.PI) / 180)) / (P.kx * cfg.S);   // metres per satellite px, x
  const MY = 110900 / (P.ky * cfg.S);                                               // and y
  const [gx, gy] = cfg.gate;
  const llm = (lat: number, lon: number): [number, number] => [(lon - cfg.gateLL[1]) * 111320 * Math.cos((P.meanLat * Math.PI) / 180), -(lat - cfg.gateLL[0]) * 110900];

  // the services road runs along N1 at your gate: its direction in the world (metres, north up, y down) and the
  // camera roll that lines the world up with the road on screen at the start
  const [ax0, ay0] = llm(23.56, 90.72), [ax1, ay1] = llm(23.7, 90.48);
  const RL = Math.hypot(ax0 - ax1, ay0 - ay1);
  const DX = (ax0 - ax1) / RL, DY = (ay0 - ay1) / RL;               // towards Chattogram (the truck drives right)
  const PHI0 = -Math.atan2(DY, DX);                                   // radians: world -> screen roll at the start
  const local = (x: number, y: number): [number, number] => [x * DX - y * DY, x * DY + y * DX];   // road-local metres -> world

  const one = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const all = <T extends Element>(s: string) => [...root.querySelectorAll<T>(s)];
  const road = roadCopy(one('[data-rc]'));
  const roadWrap = one('[data-nl-road]'), dusk = one('[data-nl-dusk]'), vig = one('[data-nl-vig]');
  const sat = one('[data-nl-sat]'), near = one<HTMLCanvasElement>('[data-nl-near]'), far = one<HTMLCanvasElement>('[data-nl-far]');
  const routes = all<SVGPathElement>('[data-nl-route]');
  const gate = one('[data-nl-gate]'), hud = one('[data-nl-hud]'), alt = one('[data-nl-alt]'), place = one('[data-nl-place]');
  const pins = all<HTMLElement>('[data-nl-pin]'), tags = pins.map((p) => p.querySelector<HTMLElement>('.nl__tag')!);
  const leads = all<SVGLineElement>('[data-nl-leads] line');
  const text = one('.nl__text'), head = one('[data-nl-head]'), note = one('[data-nl-note]'), rows = all<HTMLElement>('[data-nl-row]');
  const links = all<HTMLElement>('.nl__text a');
  const lamps = one('[data-rc]');

  const cache = new WeakMap<Element, string>();
  const put = (e: Element, v: string) => { if (cache.get(e) !== v) { cache.set(e, v); (e as HTMLElement).style.transform = v; } };
  const op = (e: HTMLElement | SVGElement, v: number) => {
    const s = v.toFixed(3); const d = (e as HTMLElement).dataset;
    if (d.o !== s) { d.o = s; e.style.opacity = s; e.style.visibility = v < 0.002 ? 'hidden' : 'visible'; }
  };
  const f2 = (n: number) => n.toFixed(2);

  // ---- the light canvases (drawn once, per size class) ----
  let drawnFor = 0;
  const draw = (phone: boolean) => {
    const N = phone ? 1024 : 2048;
    if (drawnFor === N) return;
    drawnFor = N;
    const dot = (c: CanvasRenderingContext2D, x: number, y: number, r: number, a: number, warm: number) => {
      const g = warm > 0.5 ? `255,${190 + Math.round(30 * (1 - warm))},${110 + Math.round(40 * (1 - warm))}` : '255,240,220';
      c.fillStyle = `rgba(${g},${(a * 0.22).toFixed(3)})`; c.beginPath(); c.arc(x, y, r * 3.2, 0, 7); c.fill();
      c.fillStyle = `rgba(${g},${a.toFixed(3)})`; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    };
    // near: 6 km around the gate
    {
      near.width = near.height = N; near.style.width = near.style.height = `${N}px`;
      const c = near.getContext('2d')!; c.globalCompositeOperation = 'lighter';
      const r = rng(7), k = N / NEAR_M, X = (m: number) => (m + NEAR_M / 2) * k;
      const L = (x: number, y: number) => { const [wx, wy] = local(x, y); return [X(wx), X(wy)] as const; };
      for (let x = -4200; x <= 4200; x += 34) { const [a, b] = L(x, (Math.round(x / 34) & 1) ? 8 : -5.2); dot(c, a, b, 1.1 * k * 2.9, 0.95, 0.9); }
      for (let x = -4200; x <= 4200; x += 3) if (r() < 0.012) { const [a, b] = L(x, r() < 0.5 ? -1.5 : 3.5); dot(c, a, b, 0.9 * k * 2.9, 0.9, 0.2); }   // headlights
      // the factory behind your gate: a grid of white yard lights
      for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) if (r() < 0.8) { const [a, b] = L(40 + i * 38 + gauss(r) * 5, -80 - j * 42 + gauss(r) * 5); dot(c, a, b, 1.0 * k * 2.9, 0.8, 0.1); }
      for (let v = 0; v < 34; v++) {
        let cx = (r() - 0.5) * NEAR_M * 0.95, cy = (r() - 0.5) * NEAR_M * 0.95;
        const off = -cx * DY + cy * DX;                                  // keep villages off the road itself
        if (Math.abs(off) < 120) { const sh = off < 0 ? -160 : 160; cx += -DY * sh; cy += DX * sh; }
        const n = 12 + Math.floor(r() * 50), sp = 40 + r() * 110;
        for (let i = 0; i < n; i++) dot(c, X(cx + gauss(r) * sp), X(cy + gauss(r) * sp * 0.8), (0.55 + r() * 0.45) * k * 2.9, 0.35 + r() * 0.55, 0.6 + r() * 0.4);
      }
      for (let i = 0; i < 700; i++) dot(c, X((r() - 0.5) * NEAR_M), X((r() - 0.5) * NEAR_M), 0.8 * k * 2.9, 0.2 + r() * 0.4, 0.8);
    }
    // far: 60 km around the gate
    {
      far.width = far.height = N; far.style.width = far.style.height = `${N}px`;
      const c = far.getContext('2d')!; c.globalCompositeOperation = 'lighter';
      const r = rng(11), k = N / FAR_M, X = (m: number) => (m + FAR_M / 2) * k;
      const rad = (m: number) => Math.max(0.55, m * k);
      const line = (pts: LL[], a: number) => {
        const ms = pts.map(([la, lo]) => llm(la, lo));
        for (let s = 0; s < ms.length - 1; s++) {
          const [x0, y0] = ms[s], [x1, y1] = ms[s + 1], L = Math.hypot(x1 - x0, y1 - y0);
          for (let d = 0; d < L; d += 45) dot(c, X(x0 + ((x1 - x0) * d) / L), X(y0 + ((y1 - y0) * d) / L), rad(14), a * (0.7 + r() * 0.3), 0.9);
        }
      };
      line([[22.8, 91.55], [23.01, 91.4], [23.22, 91.27], [23.45, 91.18], [23.52, 90.93], [23.56, 90.72], [23.64, 90.58], [23.7, 90.48], [23.73, 90.43]], 0.75);   // N1 through your gate
      line([[23.78, 90.4], [23.95, 90.75], [24.05, 91.1]], 0.45);
      line([[23.62, 90.5], [23.45, 90.6], [23.23, 90.65]], 0.35);
      const city = (lat: number, lon: number, n: number, sp: number, a: number) => {
        // a sprawl of clumps (neighbourhoods) rather than one smooth ball: bright dense core, ragged edges
        const [cx, cy] = llm(lat, lon);
        const clumps = Math.max(6, Math.round(n / 180));
        for (let q = 0; q < clumps; q++) {
          const g0 = Math.abs(gauss(r)) * 0.9, t0 = r() * 7;
          const qx = cx + Math.cos(t0) * g0 * sp, qy = cy + Math.sin(t0) * g0 * sp * 0.85, qs = sp * (0.12 + r() * 0.22);
          const m = Math.round((n / clumps) * (0.5 + r()));
          for (let i = 0; i < m; i++) dot(c, X(qx + gauss(r) * qs), X(qy + gauss(r) * qs), rad(14 + r() * 16), a * (0.3 + r() * 0.5) * Math.max(0.2, 1 - g0 / 2.6), 0.55 + r() * 0.45);
        }
      };
      city(23.76, 90.39, 9000, 5200, 0.7);      // Dhaka
      city(23.62, 90.5, 1400, 1700, 0.6);       // Narayanganj
      city(23.66, 90.56, 500, 900, 0.55);       // Kanchpur, Demra
      city(23.86, 90.27, 1500, 1800, 0.6);      // Savar
      city(23.97, 90.4, 1800, 2600, 0.6);       // Tongi, Gazipur's edge
      for (let v = 0; v < 950; v++) {
        const cx = (r() - 0.5) * FAR_M, cy = (r() - 0.5) * FAR_M, n = 3 + Math.floor(r() * 18), sp = 120 + r() * 300;
        for (let i = 0; i < n; i++) dot(c, X(cx + gauss(r) * sp), X(cy + gauss(r) * sp), rad(16), 0.3 + r() * 0.45, 0.8);
      }
    }
  };

  const phoneOf = (W: number) => W < 700;
  const finalFrame = (W: number, H: number) => {
    const phone = phoneOf(W);
    const D: [number, number] = [(90.4 - P.lon0) * P.kx * cfg.S, ((P.lat0 - 23.78) * P.ky + cfg.PAD) * cfg.S];
    const k = phone ? Math.min(W / 560, H / 1150) : Math.min(H / 880, W / 1250);
    const at = phone ? [W * 0.42, H * 0.29] : [W * 0.29, H * 0.46];
    return { k, zm: k / ((MX + MY) / 2), C: [at[0] + k * (gx - D[0]), at[1] + k * (gy - D[1])] };
  };
  // tag placement: offset from the pin (px) and anchor (fractions of the tag's own size)
  const TAG_D: [number, number, number, number][] = [[-30, 64, 0.6, 0], [-150, -50, 1, 0.5], [-180, 2, 1, 0.5], [-150, 54, 1, 0.5]];
  const TAG_P: [number, number, number, number][] = [[-18, 26, 0.5, 0], [-46, -30, 1, 0.5], [-62, 0, 1, 0.5], [-46, 30, 1, 0.5]];

  let lastPlace = '', lastAlt = '', ended = false;
  const apply = ({ p, W, H, join }: Frame) => {
    const phone = phoneOf(W);
    draw(phone);
    const base = baseState(join, W, H);
    const fin = finalFrame(W, H);
    const zm0 = base.z * 10;
    const u = smooth(span(p, CLIMB[0], CLIMB[1]));
    const zm = Math.exp(lerp(Math.log(zm0), Math.log(fin.zm), u));
    const ratio = zm0 / zm, lr = Math.log(ratio);
    const cx = lerp(base.x, fin.C[0], u), cy = lerp(base.y, fin.C[1], u);
    const lin = (a: number, b: number) => smooth(span(lr, Math.log(a), Math.log(b)));
    const phi = PHI0 * (1 - lin(40, 3000));                             // the drone rolls to north-up as it climbs
    const deg = (phi * 180) / Math.PI, cs = Math.cos(phi), sn = Math.sin(phi);
    const rot = deg.toFixed(3);
    const dark = document.documentElement.dataset.theme === 'dark';

    // the road (and its lamps)
    const roadOp = 1 - lin(12, 60);
    if (roadOp > 0.002) road.set({ x: cx, y: cy, z: zm / 10, shift: base.shift, rigX: base.rigX, rigY: base.rigY }, deg - (PHI0 * 180) / Math.PI);
    op(roadWrap, roadOp);
    lamps.style.setProperty('--lamp', (smooth(span(p, 0.015, 0.09)) * (1 - lin(30, 90))).toFixed(3));
    op(dusk, smooth(span(p, 0.01, 0.12)) * (dark ? 0.35 : 0.72));

    // the lights and the night satellite, all from the same camera
    const nO = lin(16, 42) * (1 - lin(240, 700));
    if (nO > 0.002) { const s = (zm * NEAR_M) / near.width; put(near, `translate3d(${f2(cx)}px,${f2(cy)}px,0) rotate(${rot}deg) scale(${s.toPrecision(5)}) translate(${-near.width / 2}px,${-near.width / 2}px)`); }
    op(near, nO);
    const fO = lin(150, 420) * (1 - lin(2200, 6000));
    if (fO > 0.002) { const s = (zm * FAR_M) / far.width; put(far, `translate3d(${f2(cx)}px,${f2(cy)}px,0) rotate(${rot}deg) scale(${s.toPrecision(5)}) translate(${-far.width / 2}px,${-far.width / 2}px)`); }
    op(far, fO);
    const sO = lin(700, 3200);
    const ks = zm * ((MX + MY) / 2);                                    // screen px per satellite px
    if (sO > 0.002) put(sat, `translate3d(${f2(cx)}px,${f2(cy)}px,0) rotate(${rot}deg) scale(${ks.toPrecision(5)}) translate(${-gx}px,${-gy}px)`);
    op(sat, sO);
    op(vig, lin(6, 30) * (1 - 0.6 * smooth(span(p, 0.5, 0.62))));
    const tr = 1 - smooth(span(p, 0.5, 0.6));
    routes.forEach((r) => { const v = tr.toFixed(4); if (r.dataset.d !== v) { r.dataset.d = v; r.style.strokeDashoffset = v; } });

    // markers in screen space
    const scr = (ix: number, iy: number): [number, number] => { const dx = ks * (ix - gx), dy = ks * (iy - gy); return [cx + dx * cs - dy * sn, cy + dx * sn + dy * cs]; };
    op(gate, smooth(span(p, 0.1, 0.16)) * (1 - smooth(span(p, 0.5, 0.56))));
    put(gate, `translate3d(${f2(cx)}px,${f2(cy)}px,0)`);
    op(hud, smooth(span(p, 0.035, 0.08)) * (1 - smooth(span(p, 0.55, 0.6))));
    const altM = 89 * Math.pow(ratio, 0.93);
    const a = altM < 1000 ? `${Math.round(altM)} m` : altM < 10000 ? `${(altM / 1000).toFixed(1)} km` : `${Math.round(altM / 1000)} km`;
    if (a !== lastAlt) { lastAlt = a; alt.textContent = a; }
    const pl = ratio < 8 ? 'On the road · your gate' : ratio < 250 ? 'Kanchpur · Narayanganj' : ratio < 2500 ? 'Dhaka division' : 'Bangladesh at night';
    if (pl !== lastPlace) { lastPlace = pl; place.textContent = pl; }
    const T = phone ? TAG_P : TAG_D;
    const sc = smooth(span(p, 0.58, 0.66));
    const handover = phone ? 1 - smooth(span(p, 0.6, 0.68)) : 1;
    pins.forEach((pin, i) => {
      const [x, y] = scr(cfg.pts[i][0], cfg.pts[i][1]);
      const o = smooth(span(p, 0.52 + i * 0.03, 0.56 + i * 0.03));
      op(pin, o * (phone ? 1 - 0.55 * sc : 1));
      { const v = handover.toFixed(3); if (tags[i].dataset.o !== v) { tags[i].dataset.o = v; tags[i].style.opacity = v; } } // opacity only: visibility follows the pin
      put(pin, `translate3d(${f2(x)}px,${f2(y)}px,0)`);
      const [ox, oy, ax, ay] = T[i];
      put(tags[i], `translate3d(${ox}px,${oy}px,0) translate(${-ax * 100}%,${-ay * 100}%)`);
      const l = leads[i];
      if (l) {
        const v = `${f2(x)},${f2(y)},${f2(x + ox * 0.92)},${f2(y + oy * 0.92)}`;
        if (l.dataset.v !== v) { l.dataset.v = v; const [a1, b1, a2, b2] = v.split(','); l.setAttribute('x1', a1); l.setAttribute('y1', b1); l.setAttribute('x2', a2); l.setAttribute('y2', b2); }
        op(l, o * handover);
      }
    });

    // the table over the dark
    text.style.setProperty('--scrim', sc.toFixed(3));
    const h = smooth(span(p, 0.6, 0.66));
    op(head, h); put(head, `translate3d(0,${f2((1 - h) * 14)}px,0)`);
    rows.forEach((row, i) => { const r = smooth(span(p, 0.63 + i * 0.025, 0.68 + i * 0.025)); op(row, r); put(row, `translate3d(0,${f2((1 - r) * 10)}px,0)`); });
    op(note, smooth(span(p, 0.72, 0.77)));
    const end = p > 0.74;
    if (end !== ended) { ended = end; root.classList.toggle('is-end', end); links.forEach((ln) => ln.toggleAttribute('inert', !end)); }
    void clamp;
  };
  links.forEach((l) => l.toggleAttribute('inert', true));
  const stage = initStage(root, { vh: 6.5, vhPhone: 6, pace: 0.2, apply });
  if (!stage) links.forEach((l) => l.removeAttribute('inert'));
}
