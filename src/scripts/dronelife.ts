/*
  Drone journey: the life around the hero objects (src/data/drone.life.ts). Each actor is one sprite from a texture
  atlas plus its own soft shadow cell; boats under way trail a foam wake. Only transform and opacity change per frame.

  Depth: a nadir drone camera sees anything with height pushed away from the centre of the frame (relief
  displacement): a point h metres up at ground offset d from the frame centre appears at d * A / (A - h), A being the
  camera's altitude. Sprites are lifted by their mean height; their shadows stay on the ground, so as the camera moves
  the objects slide over their shadows and read as solid.
*/
import S from '../data/drone.sprites.json';
import { ACTORS, CLOUDS, GATE_STOP, type Actor, type Key } from '../data/drone.life';

type Sheet = { w: number; h: number; shW: number; shH: number; pad: number; shDown: number };
type Item = { sheet: string; x: number; y: number; w: number; h: number; sx: number; sy: number };
const SHEETS = S.sheets as Record<string, Sheet>;
const ITEMS = S.items as Record<string, Item>;

const sine = (u: number) => 0.5 - 0.5 * Math.cos(Math.PI * u);
const f2 = (n: number) => n.toFixed(2);
const D2R = Math.PI / 180;

function keyAt(k: Key[], t: number): [number, number, number] {
  if (t <= k[0][0]) return [k[0][1], k[0][2], k[0][3]];
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i][0]) {
      const a = k[i - 1], b = k[i], u = sine((t - a[0]) / (b[0] - a[0]));
      return [a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u];
    }
  }
  const z = k[k.length - 1];
  return [z[1], z[2], z[3]];
}

export interface LifeCtx {
  shipLeft: (t: number) => number;
  truckAt: (t: number) => number;
  /** Frame centre (world px) and camera altitude (world px); `relief` scales the displacement (1 = true optics). */
  cam: { x: number; y: number; alt: number; relief: number; vx0: number; vx1: number };
}

/** Where an actor is at time t (ignoring wall-clock motion). */
/** Queue slots at the gate (centre x) for the westbound traffic, in the order it arrives (by tp). */
const QUEUE = new Map<Actor, number>();
{
  let front = GATE_STOP;
  for (const a of ACTORS.filter((x) => x.drive).sort((p, q) => p.drive!.tp - q.drive!.tp)) {
    QUEUE.set(a, front + a.len / 2);
    front += a.len + 14;
  }
}

function pathAt(a: Actor, t: number, ctx: LifeCtx): [number, number, number] | null {
  if (a.drive) return [Math.max(QUEUE.get(a)!, ctx.truckAt(a.drive.tp) - a.drive.v * (t - a.drive.tp)), a.drive.y, a.drive.rot];
  if (a.follow && t <= a.follow.until) return [ctx.shipLeft(t) + a.follow.dx, a.follow.y, a.follow.rot];
  if (a.keys) {
    const keys = a.follow ? [[a.follow.until, ctx.shipLeft(a.follow.until) + a.follow.dx, a.follow.y, a.follow.rot] as Key, ...a.keys] : a.keys;
    return keyAt(keys, t);
  }
  return null;
}

/* Gulls never start frozen in mid-air: each one flies in from outside the frame the first time its scene is on screen
   and running, then joins its circling. The arrival is shared by every life on the page (the products berth and the
   journey both draw these gulls), so the hand-over between them stays seamless. Until it arrives a gull is hidden, so a
   still frame (reduced motion, a paused tab) never shows one hanging in the air. */
type Arrival = { t0: number; dx: number; dy: number; dur: number };
const ARRIVE = new Map<Actor, Arrival>();
function circling(a: Actor, wall: number): [number, number] {
  const o = a.orbit!, ang = o.ph + wall * o.w;
  return [o.cx + Math.cos(ang) * o.r + Math.sin(wall * 0.21 + o.ph) * 40, o.cy + Math.sin(ang) * o.r * 0.75];
}
function gullAt(a: Actor, wall: number): [number, number] | null {
  const arr = ARRIVE.get(a);
  if (!arr) return null;
  const [x, y] = circling(a, wall);
  const u = Math.min(1, Math.max(0, (wall - arr.t0) / arr.dur)), k = (1 - u) * (1 - u);   // eases in: glides, then circles
  return [x + arr.dx * k, y + arr.dy * k];
}
/** Start a gull's arrival: it comes in from behind along its own heading, from just outside the frame. */
function arrive(a: Actor, wall: number, cam: LifeCtx['cam']) {
  const [x, y] = circling(a, wall), [px, py] = circling(a, wall - 0.05);
  const tl = Math.hypot(x - px, y - py) || 1, dx = -(x - px) / tl, dy = -(y - py) / tl;   // back along the heading
  const hw = (cam.vx1 - cam.vx0) / 2, hh = hw * (innerHeight / Math.max(1, innerWidth));
  // distance along (dx, dy) from the gull to the frame's edge
  const ex = dx > 1e-6 ? (cam.x + hw - x) / dx : dx < -1e-6 ? (cam.x - hw - x) / dx : Infinity;
  const ey = dy > 1e-6 ? (cam.y + hh - y) / dy : dy < -1e-6 ? (cam.y - hh - y) / dy : Infinity;
  const L = Math.max(0, Math.min(ex, ey)) + a.len * 3 + 160;
  ARRIVE.set(a, { t0: wall, dx: dx * L, dy: dy * L, dur: Math.min(8, Math.max(3.5, L / 260)) });
}

export function createLife(ground: HTMLElement, under: HTMLElement, over: HTMLElement, phone: boolean, dir: string, lamps?: HTMLElement, mid?: HTMLElement) {
  const mk = (cls: string, css: string) => { const e = document.createElement('i'); e.className = cls; e.style.cssText = css; return e; };
  const actors = ACTORS.filter((a) => ITEMS[a.sprite]).map((a: Actor, n) => {
    const it = ITEMS[a.sprite], sh = SHEETS[it.sheet];
    const k = a.len / it.w;                 // world px per atlas px
    const w = a.len, h = it.h * k;
    const e = mk('jspr', `width:${f2(w)}px;height:${f2(h)}px;background-image:url(${dir}spr-${it.sheet}${phone ? '-m' : ''}.webp);` +
      `background-size:${f2(sh.w * k)}px ${f2(sh.h * k)}px;background-position:${f2(-it.x * k)}px ${f2(-it.y * k)}px`);
    // shadow cell: the object's own alpha at 1/shDown resolution, padded by `pad` on every side
    const ks = sh.shDown * k, padW = sh.pad * ks;
    let s: HTMLElement | null = null;
    if (a.shadow) {
      s = mk('jspr jspr--sh', `width:${f2(w + 2 * padW)}px;height:${f2(h + 2 * padW)}px;background-image:url(${dir}spr-${it.sheet}-sh.webp);` +
        `background-size:${f2(sh.shW * ks)}px ${f2(sh.shH * ks)}px;background-position:${f2(-it.sx * ks)}px ${f2(-it.sy * ks)}px`);
    }
    // gulls fly high: at night (no sun) they cast no shadow
    if (s && a.orbit) s.classList.add('jspr--air');
    // headlights: a small cone ahead of every moving vehicle, in the lamp layer so it glows over the night grade
    let beam: HTMLElement | null = null;
    const bl = Math.max(44, a.len * 0.85), bw = bl * 0.43;
    if (a.lights && lamps) {
      beam = mk('jbeams jvbeam', `width:${f2(bl)}px;height:${f2(bw)}px`);
      lamps.appendChild(beam);
    }
    let wake: HTMLElement | null = null;
    if (a.wake) {
      wake = mk('jspr jspr--wake', `width:${f2(a.len * 2.6)}px;height:${f2(a.len * 1.2)}px;background-image:url(${dir}boatwake.webp)`);
    }
    const layer = a.layer === 'over' ? over : a.layer === 'ground' ? ground : a.layer === 'mid' && mid ? mid : under;
    if (wake) layer.append(wake);
    if (s) layer.append(s);
    layer.append(e);
    // gulls stay hidden until they arrive (see ARRIVE)
    if (a.orbit) for (const el of [e, s]) if (el) el.style.visibility = 'hidden';
    return { a, e, s, wake, beam, bw, w, h, padW, seed: n * 1.7, last: '', lastO: '', lastW: '', lastB: '', off: !!a.orbit };
  });
  // on screen? (the gulls only set off once their scene is actually in view)
  let live = false;
  let host: HTMLElement | null = over;
  while (host && host !== document.body && getComputedStyle(host).position !== 'sticky') host = host.parentElement;
  const watch = host && host !== document.body ? host : over.closest('section');
  if (watch && 'IntersectionObserver' in window) {
    new IntersectionObserver((es) => { live = es.some((e) => e.isIntersecting && e.intersectionRatio >= 0.25); }, { threshold: [0, 0.25, 0.5] }).observe(watch);
  } else live = true;
  const clouds = CLOUDS.map((c) => {
    const e = mk('jcloud', `width:${c.w}px;height:${c.h}px`);
    over.prepend(e);
    return { c, e, last: '' };
  });

  /** Out-of-view actors drop to a flat 2D transform, so only what is on screen holds a GPU layer (phones run out of
   *  tile memory with every boat, car and shadow composited). */
  const flat = (v: string) => v.replace(/translate3d\(([^,]+),([^,]+),0\)/, 'translate($1,$2)');
  const park = (o: (typeof actors)[number]) => {
    o.off = true;
    for (const e of [o.e, o.s, o.wake, o.beam]) if (e) { e.style.transform = flat(e.style.transform); e.style.visibility = 'hidden'; }
    o.last = ''; o.lastW = ''; o.lastB = '';
  };
  return function update(t: number, wall: number, ctx: LifeCtx) {
    const { cam } = ctx;
    const m = 400;
    const night = document.documentElement.dataset.theme === 'dark';
    for (const o of actors) {
      const a = o.a;
      let x: number, y: number, r: number;
      let speed = 0;
      if (a.orbit) {
        if (!ARRIVE.has(a) && live && (!a.show || t < a.show[1])) arrive(a, wall, cam);
        const g = gullAt(a, wall);
        if (!g) { if (!o.off) park(o); continue; }
        const g0 = gullAt(a, wall - 0.04)!;
        [x, y] = g;
        r = Math.atan2(y - g0[1], x - g0[0]) / D2R;                                   // heading from its actual motion
      } else {
        const p = pathAt(a, t, ctx);
        if (!p) continue;
        [x, y, r] = p;
        if (o.wake) {
          const q = pathAt(a, t - 0.8, ctx)!;
          speed = Math.hypot(x - q[0], y - q[1]) / 0.8;
        }
      }
      if (x < cam.vx0 - m - o.a.len || x > cam.vx1 + m + o.a.len) { if (!o.off) park(o); continue; }
      if (o.off) { o.off = false; for (const e of [o.e, o.s, o.wake, o.beam]) if (e) e.style.visibility = ''; }
      if (o.beam && night) {
        // on the ground ahead of the bumper (before the bob and relief, which only move the body)
        const bw = o.bw, fx = x + Math.cos(r * D2R) * a.len / 2, fy = y + Math.sin(r * D2R) * a.len / 2;
        const bt = `translate3d(${f2(fx)}px,${f2(fy - bw / 2)}px,0) rotate(${r.toFixed(2)}deg)`;
        if (bt !== o.lastB) { o.lastB = bt; o.beam.style.transform = bt; }
      }
      if (a.bob) {
        r += Math.sin(wall * 0.9 + o.seed) * a.bob;
        x += Math.sin(wall * 0.5 + o.seed) * 1.5; y += Math.cos(wall * 0.6 + o.seed) * 1.5;
      }
      let op = 1;
      if (a.show) op = Math.min(1, a.orbit ? 1 : Math.max(0, (t - a.show[0]) / 2), Math.max(0, (a.show[1] - t) / 2));
      // relief displacement of the sprite (its shadow and wake stay on the ground)
      const hgt = (a.hgt ?? 0) * 10;
      const f = hgt > 0 ? (hgt / Math.max(cam.alt - hgt, 40)) * cam.relief : 0;
      const lx = x + (x - cam.x) * f, ly = y + (y - cam.y) * f;
      const fl = a.flap ? ` scaleY(${(0.62 + 0.38 * Math.sin(wall * 10 + o.seed)).toFixed(3)})` : '';
      const sc = f > 0 ? ` scale(${(1 + f).toFixed(4)})` : '';
      const tr = `translate3d(${f2(lx - o.w / 2)}px,${f2(ly - o.h / 2)}px,0) rotate(${r.toFixed(2)}deg)${sc}${fl}`;
      if (tr !== o.last) {
        o.last = tr;
        o.e.style.transform = tr;
        if (o.s) o.s.style.transform = `translate3d(${f2(x - o.w / 2 - o.padW + a.shadow![0])}px,${f2(y - o.h / 2 - o.padW + a.shadow![1])}px,0) rotate(${r.toFixed(2)}deg)${fl}`;
      }
      if (o.wake) {
        // the wake's apex sits at the stern and trails behind along the heading
        const sx = x - Math.cos(r * D2R) * a.len * 0.48, sy = y - Math.sin(r * D2R) * a.len * 0.48;
        const ww = a.len * 2.6, wh = a.len * 1.2;
        const wt = `translate3d(${f2(sx - ww)}px,${f2(sy - wh / 2)}px,0) rotate(${r.toFixed(2)}deg)`;
        const wo = (Math.min(1, speed / 30) * 0.8 * op).toFixed(2);
        if (wt !== o.lastW) { o.lastW = wt; o.wake.style.transform = wt; }
        if (o.wake.dataset.o !== wo) { o.wake.dataset.o = wo; o.wake.style.opacity = wo; }
      }
      const os = op.toFixed(2);
      if (o.beam) { const bo = night ? os : ''; if (o.beam.style.opacity !== bo) o.beam.style.opacity = bo; }
      if (os !== o.lastO) {
        o.lastO = os; o.e.style.opacity = os;
        if (o.s) o.s.style.opacity = (op * (a.orbit ? 0.3 : 0.42)).toFixed(2);
      }
    }
    for (const c of clouds) {
      const span = 900;
      const d = ((wall * c.c.v + t * 3) % span + span) % span - span / 2;
      const tr = `translate3d(${f2(c.c.x + d - c.c.w / 2)}px,${f2(c.c.y - c.c.h / 2)}px,0)`;
      if (tr !== c.last) {
        c.last = tr;
        c.e.style.transform = tr;
        c.e.style.opacity = Math.sin(Math.PI * (d + span / 2) / span).toFixed(2);   // fade in and out so the wrap never shows
      }
    }
  };
}
