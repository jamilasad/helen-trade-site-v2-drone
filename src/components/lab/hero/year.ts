/*
  Hero lab, variant 6: "Year-lapse". A container yard seen from straight above, empty, its slots painted on the
  concrete. On load a year plays in about twelve seconds: ships call, and their boxes are lowered into the yard in
  bursts, one box for each bill of entry the desk lodged, while the camera pulls back from one block to the whole yard.
  The counter and the month ruler in the copy follow the same clock.
  Art, all existing: the ten tinted 40-foot roofs (lab/tint/roof-*), the container shadow (drone/container-sh) and the
  yard concrete (lab/yard-floor). Units are metres; one 40-foot box is 12.19 x 2.44 m.
*/
import { clamp, mix, smooth } from './scrub';

export const YEAR_BOXES = 2048;
const COLORS = ['blue', 'white', 'red', 'green', 'grey', 'navy', 'teal', 'olive', 'brown', 'amber'] as const;
const WEIGHT = [15, 12, 12, 8, 11, 10, 9, 6, 8, 9];
const MONTH_W = [8, 8, 9, 10, 9, 6, 8, 9, 9, 8, 8, 8]; // calls per month, a quieter Eid month in June
const CW = 12.19, CH = 2.44, GX = 0.9, GY = 0.4, NX = 4, NY = 8, AX = 16, AY = 12;
const BW = NX * CW + (NX - 1) * GX, BH = NY * CH + (NY - 1) * GY;
const BX = 8, BY = 8;
const YW = BX * BW + (BX - 1) * AX, YH = BY * BH + (BY - 1) * AY;
const SH = { pad: (8 / 300) * CW }; // container-sh is the 300x60 roof with an 8 px soft margin
const T_HOLD = 0.7, T_FILL = 11.5, DROP = 0.5;

type Slot = { x: number; y: number; b: number };
type Box = { s: number; c: number; t: number };

// a small seeded random, so the yard is the same on every visit
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

function buildYard() {
  const slots: Slot[] = [];
  for (let by = 0; by < BY; by++) for (let bx = 0; bx < BX; bx++) {
    const ox = -YW / 2 + bx * (BW + AX), oy = -YH / 2 + by * (BH + AY);
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) slots.push({ x: ox + i * (CW + GX), y: oy + j * (CH + GY), b: by * BX + bx });
  }
  const r = rng(1986);
  const free = new Set(slots.map((_, i) => i));
  const pickColor = () => { let k = r() * WEIGHT.reduce((a, b) => a + b, 0); for (let i = 0; i < WEIGHT.length; i++) { k -= WEIGHT[i]; if (k <= 0) return i; } return 0; };
  // calls: each lands a burst near its block, in a few line colours
  const calls = MONTH_W.reduce((a, b) => a + b, 0);
  const boxes: Box[] = [];
  const dayOfCall: number[] = [];
  MONTH_W.forEach((n, m) => { for (let k = 0; k < n; k++) dayOfCall.push((m + (k + 0.15 + r() * 0.7) / n) / 12); });
  dayOfCall.sort((a, b) => a - b);
  // the first call fills the block the camera starts on: a central one
  const startBlock = (BY / 2 - 1) * BX + BX / 2 - 1;
  for (let ci = 0; ci < calls; ci++) {
    const left = YEAR_BOXES - boxes.length; const callsLeft = calls - ci;
    if (left <= 0) break;
    const n = ci === calls - 1 ? left : Math.max(6, Math.min(left, Math.round((left / callsLeft) * (0.55 + r() * 0.9))));
    const home = ci === 0 ? startBlock : Math.floor(r() * BX * BY);
    const hs = slots.filter((_, i) => free.has(i) && slots[i].b === home);
    const seed = hs.length ? hs[Math.floor(r() * hs.length)] : slots[[...free][Math.floor(r() * free.size)]];
    const near = [...free].sort((a, b) => (slots[a].b === home ? 0 : 1) - (slots[b].b === home ? 0 : 1) || Math.hypot(slots[a].x - seed.x, (slots[a].y - seed.y) * 3) - Math.hypot(slots[b].x - seed.x, (slots[b].y - seed.y) * 3));
    const palette = [pickColor(), pickColor(), pickColor()];
    const t0 = dayOfCall[ci];
    const span = Math.min(0.03, n * 0.0007);
    for (let k = 0; k < n && k < near.length; k++) {
      const s = near[k]; free.delete(s);
      boxes.push({ s, c: r() < 0.82 ? palette[k % 2 === 0 ? 0 : r() < 0.6 ? 1 : 2] : pickColor(), t: t0 + (k / n) * span });
    }
  }
  boxes.sort((a, b) => a.t - b.t);
  return { slots, boxes, startBlock };
}

export function initYear(root: HTMLElement, opts: { animate: boolean }) {
  const cv = root.querySelector<HTMLCanvasElement>('canvas')!;
  const ctx = cv.getContext('2d')!;
  const count = root.querySelector<HTMLElement>('[data-yl-count]');
  const month = root.querySelector<HTMLElement>('[data-yl-month]');
  const replay = root.querySelector<HTMLButtonElement>('[data-yl-replay]');
  const ticks = [...root.querySelectorAll<HTMLElement>('.yl__months li')];
  const { slots, boxes, startBlock } = buildYard();

  const load = (src: string) => new Promise<HTMLImageElement>((res) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => res(i); i.src = src; });
  const imgs: HTMLImageElement[] = [];
  let floor: HTMLImageElement, shadow: HTMLImageElement, floorPat: CanvasPattern | null = null;

  let W = 0, H = 0, dpr = 1, phone = false, zFit = 1, z0 = 1, rot = 0;
  const layout = () => {
    const r = cv.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height); phone = W < 700;
    dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    // phones turn the yard on its side, so its long axis runs down the screen
    rot = (phone ? -81 : -9) * (Math.PI / 180);
    const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
    const bw = YW * c + YH * s, bh = YW * s + YH * c;
    // phones end on a dense crop of the yard above the words (the whole yard would make each box a grain)
    zFit = phone ? (W * 1.15) / bw : Math.min((W * 0.97) / bw, (H * 0.9) / bh);
    z0 = (phone ? 120 : 175) / CW;
    floorPat = null;
  };

  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let lastShown = -1, lastMonth = -1;
  const hud = (n: number, m: number) => {
    if (count && n !== lastShown) { lastShown = n; count.textContent = n >= YEAR_BOXES ? '2,000+' : n.toLocaleString('en-US'); }
    if (month && m !== lastMonth) {
      lastMonth = m; month.textContent = MON[m];
      ticks.forEach((li, i) => li.classList.toggle('is-on', i <= m));
    }
  };

  const draw = (time: number) => {
    // time in seconds since the year started playing; Infinity = finished
    const yearT = clamp((time - T_HOLD) / T_FILL); // 0..1 across the year
    const u = smooth(0.02, 0.86, yearT);
    const z = Math.exp(mix(Math.log(z0), Math.log(zFit), u));
    const sb = slots[slots.findIndex((s) => s.b === startBlock) + (NX * NY) / 2 - 2];
    const fcx = (phone ? 0 : -YW * 0.03), fcy = 0;
    const cx = mix(sb.x + CW, fcx, u), cy = mix(sb.y, fcy, u);
    // screen anchor of the camera centre: desktop leaves the left for the words, so the yard sits right of centre
    const ax = phone ? W * 0.5 : mix(W * 0.62, W * 0.56, u), ay = phone ? mix(H * 0.27, H * 0.32, u) : H * 0.5;
    const cos = Math.cos(rot) * z * dpr, sin = Math.sin(rot) * z * dpr;
    const tx = ax * dpr - (cos * cx - sin * cy), ty = ay * dpr - (sin * cx + cos * cy);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#5f6164'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.setTransform(cos, sin, -sin, cos, tx, ty);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';

    // ground: concrete slabs, one tile = 16 m, a little darker outside the yard
    if (!floorPat && floor.width) floorPat = ctx.createPattern(floor, 'repeat');
    const reach = Math.max(W, H) / z;
    if (floorPat) {
      const tile = 16 / floor.width;
      floorPat.setTransform(new DOMMatrix([tile, 0, 0, tile, 0, 0]));
      ctx.fillStyle = floorPat; ctx.fillRect(cx - reach * 1.5, cy - reach * 1.5, reach * 3, reach * 3);
    }
    ctx.fillStyle = 'rgb(20 24 26 / 0.28)'; ctx.fillRect(cx - reach * 1.5, cy - reach * 1.5, reach * 3, reach * 3);
    ctx.fillStyle = 'rgb(235 230 215 / 0.12)'; ctx.fillRect(-YW / 2 - 6, -YH / 2 - 6, YW + 12, YH + 12);

    // painted markings: the slots of every block, and dashed lane lines in the aisles
    const px = 1 / z; // one CSS pixel in metres
    ctx.lineWidth = Math.max(0.08, 0.9 * px);
    ctx.strokeStyle = `rgb(250 248 240 / ${mix(0.55, 0.32, u)})`;
    ctx.beginPath();
    for (const s of slots) ctx.rect(s.x - 0.15, s.y - 0.12, CW + 0.3, CH + 0.24);
    ctx.stroke();
    ctx.strokeStyle = 'rgb(240 190 40 / 0.55)'; ctx.lineWidth = Math.max(0.15, 1.2 * px);
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    for (let bx = 1; bx < BX; bx++) { const x = -YW / 2 + bx * (BW + AX) - AX / 2; ctx.moveTo(x, -YH / 2 - 8); ctx.lineTo(x, YH / 2 + 8); }
    for (let by = 1; by < BY; by++) { const y = -YH / 2 + by * (BH + AY) - AY / 2; ctx.moveTo(-YW / 2 - 8, y); ctx.lineTo(YW / 2 + 8, y); }
    ctx.stroke(); ctx.setLineDash([]);

    // boxes: shadow first (sun upper left), then the roof; a box being lowered is bigger and its shadow further off
    const tNow = yearT * 1; // in year fractions
    const dropY = DROP / T_FILL; // the drop, in year fractions
    let landed = 0;
    for (const b of boxes) {
      if (b.t > tNow) break;
      const e = clamp((tNow - b.t) / dropY);
      if (e >= 1) landed++;
      const k = 1 - e;
      const sc = 1 + 0.42 * k * k;
      const s = slots[b.s];
      const w = CW * sc, h = CH * sc;
      const x = s.x + (CW - w) / 2, y = s.y + (CH - h) / 2;
      const d = 0.35 + 2.4 * k;
      ctx.globalAlpha = 0.5 * (0.35 + 0.65 * e);
      ctx.drawImage(shadow, x - SH.pad * sc + d, y - SH.pad * sc + d * 0.8, w + 2 * SH.pad * sc, h + 2 * SH.pad * sc);
      ctx.globalAlpha = Math.min(1, e * 3);
      ctx.drawImage(imgs[b.c], x, y, w, h);
    }
    ctx.globalAlpha = 1;
    const m = Math.min(11, Math.floor(clamp(tNow) * 12));
    hud(yearT >= 1 ? YEAR_BOXES : Math.round(landed), m);
  };

  let t = 0, raf = 0, last = 0, playing = false, visible = true, ready = false;
  const frame = (now: number) => {
    raf = 0;
    // real time, so slow frames drop rather than stretch the year (a long gap, like a background tab, is capped)
    const dt = Math.min(0.5, (now - last) / 1000); last = now;
    t += dt;
    draw(t);
    if (t >= T_HOLD + T_FILL + DROP) { playing = false; root.classList.add('is-done'); return; }
    if (playing && visible && !document.hidden) raf = requestAnimationFrame(frame);
  };
  const go = () => { if (!raf && playing && visible && !document.hidden && ready) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  const still = () => { if (ready) draw(playing ? t : 1e6); };

  new IntersectionObserver((es) => { visible = es[0].isIntersecting; root.classList.toggle('is-off', !visible); go(); }).observe(root);
  document.addEventListener('visibilitychange', go);
  new ResizeObserver(() => { layout(); still(); }).observe(cv);
  replay?.addEventListener('click', () => { if (!opts.animate) return; t = 0; playing = true; root.classList.remove('is-done'); lastShown = -1; lastMonth = -1; go(); });

  layout();
  Promise.all([
    ...COLORS.map((c) => load(`/images/lab/tint/roof-${c}.webp`)),
    load('/images/lab/yard-floor-512.webp'),
    load('/images/drone/container-sh.webp'),
  ]).then((all) => {
    imgs.push(...all.slice(0, COLORS.length));
    floor = all[COLORS.length]; shadow = all[COLORS.length + 1];
    ready = true;
    root.classList.add('is-ready');
    if (opts.animate) { playing = true; go(); } else { still(); root.classList.add('is-done'); }
  });
}
