/*
  Drone journey, stage 5: the drone climbs through a layer of cloud on its way to the factory. Screen-space cloud
  sprites (atlas spr-clouds.webp, cut by scripts/drone_sprites.py) sweep across the frame and swell as they pass the
  lens, a soft white-out peaks in the middle of the pass, then a few clouds stay drifting high above the fields,
  moving faster than the ground (they are closer to the camera). Transform and opacity only.
*/
import S from '../data/drone.sprites.json';
import { SKY } from '../data/drone.config';
import { backAvif } from './near';

type It = { x: number; y: number; w: number; h: number };
const sheet = S.sheets.clouds;
const items = S.items as unknown as Record<string, It>;
const sine = (u: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, u)));

/** Fly-through clouds: start/end in fractions of the frame (centre), size in frame widths, lag in t-units. */
const PASS = [
  { id: 'cloud-2', from: [1.25, 0.3], to: [-0.45, 0.15], w: 0.75, lag: 0 },
  { id: 'cloud-1', from: [1.4, 0.75], to: [-0.6, 0.9], w: 1.05, lag: 1.5 },
  { id: 'cloud-3', from: [1.2, 0.5], to: [-0.3, 0.45], w: 0.55, lag: 3 },
];
/** High drifting clouds after the pass: position in frame fractions, size in frame widths, parallax vs the ground. */
const DRIFT = [
  { id: 'cloud-4', x: 0.82, y: 0.16, w: 0.2, p: 0.35 },
  { id: 'cloud-5', x: 1.25, y: 0.86, w: 0.22, p: 0.45 },
];

export function createSky(root: HTMLElement, haze: HTMLElement, dir: string, phone: boolean) {
  const mk = (id: string) => {
    const it = items[id];
    const e = document.createElement('i');
    e.className = 'jskycloud';
    backAvif(e, `${dir}spr-clouds${phone ? '-m' : ''}.webp`);
    root.appendChild(e);
    return { e, it, size: '', last: '', lastO: '' };
  };
  const pass = PASS.map((p) => ({ p, ...mk(p.id) }));
  const drift = DRIFT.map((d) => ({ d, ...mk(d.id) }));
  let hazeO = '';

  // size the element so the atlas cell fills it, w css px wide
  const fit = (o: { e: HTMLElement; it: It; size: string }, w: number) => {
    const k = w / o.it.w, v = `${w.toFixed(0)}`;
    if (o.size === v) return;
    o.size = v;
    Object.assign(o.e.style, {
      width: `${w.toFixed(1)}px`, height: `${(o.it.h * k).toFixed(1)}px`,
      backgroundSize: `${(sheet.w * k).toFixed(1)}px ${(sheet.h * k).toFixed(1)}px`,
      backgroundPosition: `${(-o.it.x * k).toFixed(1)}px ${(-o.it.y * k).toFixed(1)}px`,
    });
  };
  const set = (o: { e: HTMLElement; last: string; lastO: string }, tr: string, op: number) => {
    if (tr !== o.last) { o.last = tr; o.e.style.transform = tr; }
    const os = op.toFixed(3);
    if (os !== o.lastO) { o.lastO = os; o.e.style.opacity = os; }
  };

  /** camX: camera centre (world px), z: zoom, so drifting clouds can move faster than the ground. */
  return function update(t: number, wall: number, W: number, H: number, camX: number, z: number) {
    const [a, peak, b] = SKY.pass;
    for (const o of pass) {
      const u = (t - a - o.p.lag) / (b - a);
      if (u <= 0 || u >= 1) { set(o, o.last, 0); continue; }
      fit(o, o.p.w * W);
      const e = sine(u);
      const x = (o.p.from[0] + (o.p.to[0] - o.p.from[0]) * e) * W;
      const y = (o.p.from[1] + (o.p.to[1] - o.p.from[1]) * e) * H;
      const sc = 0.8 + 1.6 * u * u;                       // swells as it reaches the lens
      const w = o.p.w * W, h = (o.it.h / o.it.w) * w;
      set(o, `translate3d(${(x - w / 2).toFixed(1)}px,${(y - h / 2).toFixed(1)}px,0) scale(${sc.toFixed(3)})`, Math.sin(Math.PI * u) * 0.95);
    }
    const hz = SKY.haze * Math.max(0, 1 - Math.abs(t - peak) / 5);
    const hs = hz.toFixed(3);
    if (hs !== hazeO) { hazeO = hs; haze.style.opacity = hs; }

    const [d0, d1] = SKY.drift;
    const fade = Math.min(1, Math.max(0, (t - d0) / 3)) * Math.min(1, Math.max(0, (d1 + 1 - t) / 3));
    for (const o of drift) {
      if (fade <= 0) { set(o, o.last, 0); continue; }
      const w = o.d.w * W;
      fit(o, w);
      const h = (o.it.h / o.it.w) * w;
      // the ground moves by camX * z; a cloud nearer the lens moves (1 + p) times as far, wrapping around the frame
      const span = W + w * 2;
      const x = ((((o.d.x * W - camX * z * (1 + o.d.p) + wall * 4) % span) + span) % span) - w;
      set(o, `translate3d(${x.toFixed(1)}px,${(o.d.y * H - h / 2).toFixed(1)}px,0)`, fade * 0.9);
    }
  };
}
