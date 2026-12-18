/*
  Drives a RoadCopy.astro: either mirrors the live services road (engine.ts Join) or sets it from numbers.
  svcEnd() is the services road's own last frame (svcroad.ts at p = 1, no carried offset), so a lab section that is
  scrolled to directly, or whose services road has gone, still starts from the right place.
*/
import { roadFrame, roadIdle, STRIP, STRIP_PHASE, TRUCK_LEN } from '../../../scripts/handoff';
import { smooth, span, type Join } from './engine';

const dwell = (t: number) => { const k = Math.floor(t), u = t - k; return k + u - Math.sin(2 * Math.PI * u) / (2 * Math.PI); };
const N = 5;

export interface RoadState { x: number; y: number; z: number; shift: number; rigX: number; rigY: number }

/** The services road at p (0.92..1, svcroad.ts): camera on the road frame, the last card docked, the truck at its seat
    at 0.92 and driven out right by 1 (no carried offset). */
export function svcAt(W: number, H: number, p: number): RoadState {
  const rf = roadFrame(W, H);
  const S = (W * (W < 700 ? 1.05 : 0.62)) / rf.z;
  const d = S * (dwell(N - 1 + span(p, 0.92, 1) * 0.9) - dwell(-1));
  const shift = (((d + roadIdle.d + STRIP_PHASE) % STRIP.w) + STRIP.w) % STRIP.w;   // (round 12: and its own drive)
  const out = smooth(span(p, 0.92, 1)) * (W * 0.75 + TRUCK_LEN * rf.z);
  return { x: rf.sx, y: rf.sy, z: rf.z, shift, rigX: out / rf.z, rigY: 0 };
}
/** The services road at p = 1: strip shift after all five dwells, truck driven out right. */
export const svcEnd = (W: number, H: number): RoadState => svcAt(W, H, 1);

/** The base state a section starts from: the live services road while it is mirrored, else its last frame. */
export function baseState(j: Join, W: number, H: number): RoadState {
  if (j.on && j.live) return { x: j.cam.x, y: j.cam.y, z: j.cam.z, shift: j.shift, rigX: j.rigX, rigY: j.rigY };
  return svcEnd(W, H);
}

const f2 = (n: number) => n.toFixed(2);

export function roadCopy(root: HTMLElement) {
  const q = <T extends HTMLElement>(s: string) => root.querySelector<T>(s);
  const cam = q('[data-rc-cam]')!, strip = q('[data-rc-strip]')!, rig = q('[data-rc-rig]')!, blur = q('[data-rc-blur]');
  const ups = [...root.querySelectorAll<HTMLElement>('[data-rc-strip-x]')];
  const cache = new WeakMap<Element, string>();
  const put = (e: HTMLElement, v: string) => { if (cache.get(e) !== v) { cache.set(e, v); e.style.transform = v; } };
  const stripAt = (shift: number) => {
    const s = ((shift % STRIP.w) + STRIP.w) % STRIP.w;
    const t = `translate3d(${f2(-s)}px,0,0)`;
    put(strip, t);
    if (blur) put(blur, t);
    ups.forEach((u) => put(u, u.classList.contains('rc__strip--up') ? `${t} scaleY(-1)` : t));
  };
  return {
    /** set the road from numbers; rot (deg) turns the road about the truck seat's screen point */
    set(s: RoadState, rot = 0) {
      put(cam, `translate3d(${f2(s.x)}px,${f2(s.y)}px,0)${rot ? ` rotate(${rot.toFixed(3)}deg)` : ''} scale(${s.z.toFixed(5)})`);
      stripAt(s.shift);
      put(rig, `translate3d(${f2(s.rigX)}px,${f2(s.rigY)}px,0)`);
    },
    blur(o: number) { if (blur) { const v = o.toFixed(3); if (blur.dataset.o !== v) { blur.dataset.o = v; blur.style.opacity = v; } } },
    el: root,
  };
}
