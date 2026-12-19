/*
  Drone journey: one continuous top-down shot over one stitched overhead map (src/data/drone.config.ts).
  Same core as the side-view engine: the pinned section's scroll position sets a target time t on one timeline, the
  shown time eases toward it (SMOOTH_TAU), and every actor is a keyframe track. Only transform and opacity are written
  per frame. The camera is a drone: it pans, and it climbs (wider view) or descends (closer view), never cuts.
  Nothing loads until the section is one viewport away.
*/
import * as C from '../data/drone.config';
import { dprFor, onLowFps } from './dpr';
import type { DroneSea } from './seadrone';
import { createLife } from './dronelife';
import { TRUCK_LIGHTS, TRUCK_LIGHTS_BG } from './trucklights';
import { TAIL, ZOOM, DRIVE_T, DRIVE, STRIP, ROAD_START, ROAD_COPIES, ROAD_SUN, roadFrame, journeyCam } from './handoff';
import { createSky } from './dronesky';
import { addStops, stepsOn, stepGliding, JUMP } from './steps';
import { onUrge } from './near';
import { calm } from './near';

type Kf = C.Kf;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x: number) => { x = clamp(x); return x * x * (3 - 2 * x); };
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const EASE: Record<string, (x: number) => number> = {
  lin: (x) => x,
  sine: (x) => (1 - Math.cos(Math.PI * x)) / 2,
  out: (x) => 1 - Math.pow(1 - x, 2.2),
  in: (x) => Math.pow(x, 2.2),
};

function track(t: number, k: Kf[]): number {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i][0]) {
      const a = k[i - 1], b = k[i];
      const u = (t - a[0]) / (b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * EASE[b[2] || 'lin'](u);
    }
  }
  return k[k.length - 1][1];
}
const rate = (t: number, k: Kf[], d = 0.4) => (track(t + d, k) - track(t - d, k)) / (2 * d);

const T = C.TRACKS;
const P = C.PARTS;
let SHIP_X = T.shipX;                                         // phones use T.shipXPhone (set in initDrone)

/** Everything that moves, as a function of the timeline time t. */
function evaluate(t: number) {
  const slotX = track(t, SHIP_X);
  const shipV = Math.abs(rate(t, SHIP_X));
  const truckX = track(t, T.truckX);
  const truckV = Math.abs(rate(t, T.truckX));
  const spY = track(t, T.spreaderY);
  const spH = track(t, T.spreaderH);
  let cx: number, cy: number, ch: number, carried = false;
  if (t < C.LOCK_T) { cx = slotX; cy = C.SHIP_SLOT_Y; ch = C.HEIGHTS.onShip; }
  else if (t < C.RELEASE_T) { cx = C.CRANE_X; cy = spY; ch = spH - C.HEIGHTS.container; carried = true; }
  else { cx = truckX; cy = C.LANE_Y; ch = C.HEIGHTS.onTrailer; }
  return {
    camX: track(t, T.camX), camY: track(t, T.camY), camV: track(t, T.camV),
    slotX, shipV, truckX, truckV, spY, spH, cx, cy, ch, carried,
    barrier: track(t, T.barrier),
    scan: clamp((t - C.SCAN.from) / (C.SCAN.to - C.SCAN.from)),
    cue: smooth((t - C.SCAN.cueIn) / 1.2) * (1 - smooth((t - C.SCAN.cueOut + 1.2) / 1.2)),
  };
}

/** The drone's framing: zoom from the view span, never past the map, never closer than the art allows (apply() and
 *  shipAtStart() share it). Hv = visible height of the frame from its top. */
function baseCam(s: { camX: number; camY: number; camV: number }, W: number, Hv: number) {
  const WORLD = C.GEN.world;
  const zmin = Math.max(Hv / WORLD.h, W / WORLD.w);
  const z = clamp(Hv / s.camV, zmin, W < 700 ? C.ZMAX.phone : C.ZMAX.cinema);
  const tx = Math.min(0, Math.max(W - WORLD.w * z, W / 2 - s.camX * z));
  const ty = Math.min(0, Math.max(Hv - WORLD.h * z, Hv / 2 - s.camY * z));
  return { z, tx, ty };
}

/** Round 5 hand-in (the products section before <Journey handin />): the ship's box in the journey's first frame
 *  (t = 0) as laid out now, css px from the top-left of .journey__sticky. Works before start(); null without layout. */
export function shipAtStart(root: HTMLElement) {
  const sticky = root.querySelector<HTMLElement>('.journey__sticky'), scene = root.querySelector<HTMLElement>('.jscene');
  if (!sticky || !scene) return null;
  const sr = scene.getBoundingClientRect(), kr = sticky.getBoundingClientRect();
  if (!sr.width || !sr.height) return null;
  const cinema = document.documentElement.classList.contains('cinema');
  const pn = root.querySelector<HTMLElement>('.jpanel');
  const Hv = cinema || !pn ? sr.height : clamp(pn.offsetTop - scene.offsetTop, 60, sr.height);   // exactly as measure()
  const { z, tx, ty } = baseCam({ camX: track(0, T.camX), camY: track(0, T.camY), camV: track(0, T.camV) }, sr.width, Hv);
  const x = track(0, cinema ? T.shipX : T.shipXPhone) - P.ship.slot.cx, y = C.SHIP_SLOT_Y - P.ship.slot.cy;
  return { x: sr.left - kr.left + tx + x * z, y: sr.top - kr.top + ty + y * z, w: P.ship.world.w * z, h: P.ship.world.h * z };
}

/** Illustrative elapsed time since the ship arrived, e.g. "Day 2 · 15:40". */
function clockAt(t: number): string {
  const K = C.CLOCK;
  let m = K[K.length - 1][1];
  for (let i = 0; i < K.length - 1; i++) if (t < K[i + 1][0]) { const [a, ma] = K[i], [b, mb] = K[i + 1]; m = ma + (mb - ma) * Math.max(0, (t - a) / (b - a)); break; }
  m = Math.round(m / 10) * 10;
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mi = m % 60;
  return `Day ${d} · ${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
}

function stageOf(t: number): number {
  for (let i = C.STAGE_T.length - 2; i >= 0; i--) if (t >= C.STAGE_T[i]) return i;
  return 0;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, css = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (css) e.style.cssText = css;
  return e;
}

/** <picture> with AVIF first, WebP fallback. `base` has no extension; `avif` false for WebP-only files. */
function pic(base: string, cls: string, css = '', avif = true, prio?: 'high' | 'low') {
  const p = el('picture', cls, css);
  if (avif) {
    const s = document.createElement('source');
    s.type = 'image/avif';
    s.srcset = `${base}.avif`;
    p.appendChild(s);
  }
  const img = document.createElement('img');
  if (prio) img.fetchPriority = prio;     // before src, so the request goes out with it
  img.src = `${base}.webp`;
  img.alt = '';
  img.decoding = 'async';
  img.draggable = false;
  p.appendChild(img);
  return { p, img };
}

const decoded = (img: HTMLImageElement) =>
  Promise.race([img.decode().catch(() => {}), new Promise((r) => setTimeout(r, C.DECODE_TIMEOUT_MS))]);
const box = (w: number, h: number) => `width:${w.toFixed(2)}px;height:${h.toFixed(2)}px`;
const D = '/images/drone/';

export function initDrone() {
  const root = document.getElementById('journey');
  if (!root) return;
  const html = document.documentElement;
  if (!html.classList.contains('motion')) return;            // static version: the markup is all there is
  const cinema = html.classList.contains('cinema');
  if (!cinema) SHIP_X = T.shipXPhone;
  const body = root.querySelector<HTMLElement>('.journey__body')!;
  const sticky = root.querySelector<HTMLElement>('.journey__sticky')!;
  const scene = root.querySelector<HTMLElement>('.jscene')!;
  const cards = [...root.querySelectorAll<HTMLElement>('.journey__stages .stage')];
  const railLinks = [...root.querySelectorAll<HTMLAnchorElement>('[data-rail]')];
  const bar = root.querySelector<HTMLElement>('.journey__progress span')!;
  const railFill = root.querySelector<HTMLElement>('[data-rail-fill]');
  const q = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const clockEl = q('[data-clock]');
  const hud = { place: q('[data-hud-place]'), alt: q('[data-hud-alt]'), scale: q('[data-hud-scale]'), status: q('[data-status]') };
  const mini = { view: q('[data-mini-view]'), box: q('[data-mini-box]'), done: q('[data-mini-done]'), path: q('.jmini__path') };
  // the story runs to T_END, then the hand-off tail drives the truck off onto the services road (handoff.ts)
  const TOTAL = C.T_END + TAIL;
  body.style.setProperty('--jvh', String((C.SECTION_VH * TOTAL) / C.T_END));

  /* the page's steps (steps.ts): one stop per stage card. Registered here, measured from the layout alone (the same
     sums as yAt in start()), so the steps and the rail know the journey before its scene has loaded. The first is
     reached in one long glide from the products' second box (the stowing, the berth and the hand-in on the way), so it
     names its own length. The last stop is the chapter's overview: the whole route behind it. */
  const stopY = (tt: number) => {
    const cs = getComputedStyle(root).getPropertyValue('--header-h').trim();
    const hp = parseFloat(cs) * (cs.endsWith('rem') ? parseFloat(getComputedStyle(html).fontSize) || 16 : 1) || 0;
    const ld = parseFloat(body.dataset.lead || '') || 0, rg = Math.max(1, body.offsetHeight - sticky.offsetHeight - ld);
    return scrollY + body.getBoundingClientRect().top - hp + ld + (tt / TOTAL) * rg;
  };
  addStops('journey', () => C.STOPS.map((tt, i) => ({ y: stopY(tt), ...(i === 0 ? { dur: 4.6 } : {}), ...(i === C.STOPS.length - 1 ? { ch: 'journey' } : {}) })), {
    el: root, ready: () => root.classList.contains('is-ready') || root.classList.contains('is-failed'),
    stages: () => [...scene.querySelectorAll<HTMLElement>('.jgrade, .jlamps')], glow: () => root.querySelector<HTMLElement>('.stage.is-active h3'),
  });

  let started = false;
  /* warm the cache: once the page has loaded and gone quiet, fetch the first view's pictures at low priority, so the
     journey is ready the moment it is reached. Network only: nothing is laid out or drawn until start(). Skipped
     when the visitor asked to save data or is on a 2G connection. */
  const warmed: HTMLImageElement[] = [];
  const warm = () => {
    if (started || warmed.length) return;
    const nc = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (nc?.saveData || /2g/.test(nc?.effectiveType ?? '')) return;
    const res = cinema ? 1536 : 1024, use = cinema ? 'cinema' : 'phone';
    for (const s of C.GEN.slices.slice(0, 2)) warmed.push(pic(`${D}map-${s.i}-${res}`, '', '', true, 'low').img);
    for (const n of ['ship', 'truck', 'crane'] as const) warmed.push(pic(`${D}${n}-${P[n].use[use]}`, '', '', true, 'low').img);
    for (const f of [cinema ? 'sea.webp' : '', `spr-boats${cinema ? '' : '-m'}.webp`].filter(Boolean)) {
      const i = new Image(); i.fetchPriority = 'low'; i.src = D + f; warmed.push(i);
    }
  };
  const idle = (f: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 1500));
  // (PERFORMANCE-options.md, A1: no longer with the page itself, but once the visitor is within five screens of it)
  const nearIO = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    nearIO.disconnect();
    if (document.readyState === 'complete') idle(warm); else addEventListener('load', () => idle(warm), { once: true });
  }, { rootMargin: '500% 0px' });
  nearIO.observe(root);
  /* round 12 (speed): building the scene is one long task (70-120 ms on a phone), so it now starts four screens ahead
     at the first moment the page is still (between steps, while the visitor reads), and only at the last moment
     (PRELOAD_MARGIN, two screens) whatever the page is doing */
  const urgent = () => root.getBoundingClientRect().top < innerHeight * (1 + parseFloat(C.PRELOAD_MARGIN) / 100);
  const io = new IntersectionObserver((es) => {
    if (es.some((e) => e.isIntersecting)) begin();
  }, { rootMargin: '400% 0px' });
  let begun = false;
  const begin = () => {
    if (begun) return;
    begun = true; io.disconnect();
    void calm(urgent).then(() => { if (!started) { started = true; start().catch(fail); } });
  };
  io.observe(root);
  onUrge(root, () => { warm(); begin(); });                             // (round 16) asked for by the steps
  const fail = (e: unknown) => { console.warn('journey failed, showing the static version', e); root.classList.add('is-failed'); };

  async function start() {
    const grade = scene.querySelector<HTMLElement>('.jgrade')!;
    const ground = scene.querySelector<HTMLElement>('.jcam')!;
    const objs = scene.querySelector<HTMLElement>('.jcam2')!;
    const lampCam = scene.querySelector<HTMLElement>('.jlampcam')!;
    const res = cinema ? 1536 : 1024;

    /* the map */
    const sliceImgs: HTMLImageElement[] = [];
    C.GEN.slices.forEach((s, k) => {
      const { p, img } = pic(`${D}map-${s.i}-${res}`, 'jslice', `left:${s.x}px;top:0;${box(s.w, s.h)}`, true, k < 2 ? 'high' : 'low');
      ground.appendChild(p);
      sliceImgs.push(img);
    });

    /* sea: WebGL on desktop (screen-space canvas between the ground and the objects), ripple layers otherwise */
    const sea = C.GEN.sea;
    let gl: DroneSea | null = null;
    let canvas: HTMLCanvasElement | null = null;
    if (cinema) {
      try {
        const [{ createDroneSea }, seaImg] = await Promise.all([
          import('./seadrone'),
          new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = `${D}sea.webp`; }),
        ]);
        canvas = el('canvas', 'jsea__gl');
        gl = createDroneSea(canvas, seaImg, sea);
        if (gl) grade.insertBefore(canvas, objs); else canvas = null;
      } catch { gl = null; canvas = null; }
    }
    if (!gl) scene.classList.add('no-gl');
    // desktop without WebGL: masked ripple layers over the painted sea. Not on phones: at 3x the masked, blended
    // group is wider than a phone GPU texture (iOS Safari drops it) and it is the most expensive thing in the frame.
    if (!gl && cinema) {
      const wrap = el('div', 'jsea', `left:${sea.x}px;top:${sea.y}px;${box(sea.w, sea.h)};` +
        `-webkit-mask-image:url(${D}sea-mask.png);mask-image:url(${D}sea-mask.png)`);
      C.RIPPLES.forEach((r, i) => wrap.appendChild(el('div', 'jripple',
        `background-image:url(${D}ripple.webp);background-size:${r.size}px;--dx:${r.dx}px;--dy:${r.dy}px;--s:${r.s}s;opacity:${r.o};animation-delay:${-i * 3.1}s`)));
      ground.appendChild(wrap);
    }

    /* objects, bottom to top */
    const part = (name: keyof typeof P, cls: string) => {
      const q = P[name];
      const w = q.world.w, h = q.world.h;
      // phones: a sprite wider than 1200 world px (the ship) is laid out at its image's own size and scaled up on the
      // GPU, so its layer stays inside a phone's texture limit at 3x (iOS Safari drops bigger transformed layers)
      const k = !cinema && w > 1200 ? w / q.use.phone : 1;
      const org = k !== 1 ? ';transform-origin:0 0' : '';
      const sh = el('div', `jshadow jsh-${name}`, `${box((w + 2 * q.shadowPadW) / k, (h + 2 * q.shadowPadW) / k)};background-image:url(${D}${name}-sh.webp)${org}`);
      const im = pic(`${D}${name}-${q.use[cinema ? 'cinema' : 'phone']}`, `jobj ${cls}`, box(w / k, h / k) + org, true, 'high');
      return { sh, ...im, w, h, pad: q.shadowPadW, k };
    };
    const wake = el('div', 'jwake', `${box(C.WAKE.len, C.WAKE.wid)};background-image:url(${D}wake.webp)`);
    if (!gl) objs.appendChild(wake);
    const ship = part('ship', 'jship');
    const truck = part('truck', 'jtruck');
    const cont = part('container', 'jcont');
    const spread = part('spreader', 'jspread');
    // life around the journey: boats, yard machines, traffic below the hero objects; gulls and cloud shadows above
    const skyEl = scene.querySelector<HTMLElement>('.jsky')!;
    const sky = createSky(skyEl, skyEl.querySelector<HTMLElement>('.jsky__haze')!, D, !cinema);
    const lifeGround = el('div', 'jlife'), lifeUnder = el('div', 'jlife'), lifeOver = el('div', 'jlife'), lifeMid = el('div', 'jlife');
    const life = createLife(lifeGround, lifeUnder, lifeOver, !cinema, D, lampCam, lifeMid);
    objs.prepend(lifeGround);
    objs.append(lifeUnder, ship.sh, ship.p, lifeMid, cont.sh, truck.sh, truck.p);
    // the tractor's cab: walls and a lifted copy of its roof, like the container's, so the cab stands up as much as its load
    const CAB = { x: 142.4, y: 4.8, w: 21.6, h: 22.4 };   // world px within the truck sprite (white cab, mirrors excluded)
    const tq = `${D}truck-${P.truck.use[cinema ? 'cinema' : 'phone']}`;
    const cabSides = Array.from({ length: 4 }, () => el('div', 'jcabside', box(CAB.w, CAB.h)));
    const cabRoof = el('div', 'jcabroof', `${box(CAB.w, CAB.h)};background-image:image-set(url(${tq}.avif) type('image/avif'),url(${tq}.webp) type('image/webp'));` +
      `background-size:${P.truck.world.w}px ${P.truck.world.h}px;background-position:${-CAB.x}px ${-CAB.y}px`);
    objs.append(...cabSides, cabRoof);
    // tyre treads: short strips over the visible tyres; their stripes slide back as the truck rolls
    const treads: HTMLElement[] = [];
    for (const ty of P.truck.tyres) {
      const tr = el('i', 'jtread', `left:${ty.x - ty.w / 2}px;top:${ty.y - ty.h / 2}px;${box(ty.w, ty.h)}`);
      const inner = el('b', 'jtread__in');
      tr.appendChild(inner);
      truck.p.appendChild(tr);
      treads.push(inner);
    }
    const cranes = C.CRANES.map((c) => ({ c, ...part('crane', 'jcrane') }));
    for (const k of cranes) objs.appendChild(k.sh);
    // the container's walls: slices between its floor and its roof, seen when relief displacement pulls the roof away
    const sides = Array.from({ length: C.RELIEF.slices }, () => el('div', 'jcside', box(cont.w, cont.h)));
    objs.append(...sides, cont.p, spread.sh, spread.p);
    const roofs = Object.entries(C.GEN.roofs).map(([name, r]) =>
      pic(`${D}${name}-roof`, 'jobj jroof', `left:${r.x}px;top:${r.y}px;${box(r.w, r.h)}`, false));
    for (const r of roofs) objs.appendChild(r.p);
    const scanGlow = el('div', 'jscanglow', `left:${C.GEN.roofs.scanner.x}px;top:${C.GEN.roofs.scanner.y}px;${box(C.GEN.roofs.scanner.w, C.GEN.roofs.scanner.h)}`);
    objs.appendChild(scanGlow);
    const barrier = el('i', 'jbarrier', `left:${C.BARRIER.x - 1.6}px;top:${C.BARRIER.y}px;${box(3.2, C.BARRIER.len)}`);
    objs.appendChild(barrier);  // hangs from the gate post Codex drew in tile 3
    for (const k of cranes) objs.appendChild(k.p);
    const trolleys = cranes.map(() => el('div', 'jtrolley', box(C.TROLLEY.w, C.TROLLEY.h)));
    objs.append(...trolleys);
    for (const k of cranes) {
      const q = P.crane;
      const x = k.c.x - q.anchor.x, y = q.anchor.yWorld - q.anchor.y;
      k.p.style.transform = `translate3d(${x}px,${y}px,0)`;
      k.sh.style.transform = `translate3d(${x - k.pad + C.SHADOW.crane[0]}px,${y - k.pad + C.SHADOW.crane[1]}px,0)`;
    }
    objs.appendChild(lifeOver);
    const cue = el('div', 'jcue');
    cue.textContent = 'Cleared';
    cue.setAttribute('aria-hidden', 'true');
    scene.appendChild(cue);

    /* night: lamp glows and the truck's headlights (same camera, outside the graded layer) */
    for (const l of C.LAMPS) lampCam.appendChild(el('i', 'jlamp', `left:${l.x - l.r}px;top:${l.y - l.r}px;${box(2 * l.r, 2 * l.r)}`));
    /* street lights: post, arm and luminaire (they lean with relief, so they are placed every frame), a fixed sun
       shadow on the ground, and at night a hot spot on the luminaire */
    const line = (x0: number, y0: number, x1: number, y1: number, w: number) =>
      `translate3d(${x0.toFixed(2)}px,${(y0 - w / 2).toFixed(2)}px,0) rotate(${Math.atan2(y1 - y0, x1 - x0).toFixed(4)}rad) scaleX(${Math.hypot(x1 - x0, y1 - y0).toFixed(2)})`;
    const [sunX, sunY] = C.SHADOW.perMetre, postH = C.LAMP_POST.h, [lumL, lumW] = C.LAMP_POST.head;
    let shd = '';
    const n2 = (n: number) => n.toFixed(2);
    const lights = C.LAMPS.filter((l) => l.pole).map((l) => {
      const [bx, by] = l.pole!;
      const sx = sunX * postH, sy = sunY * postH;
      shd += `<path d="M${n2(bx)} ${n2(by)}L${n2(bx + sx)} ${n2(by + sy)}" stroke-width="2.2"/><path d="M${n2(bx + sx)} ${n2(by + sy)}L${n2(l.x + sx)} ${n2(l.y + sy)}" stroke-width="1.6"/>` +
        `<rect x="${n2(l.x + sx - lumL / 2)}" y="${n2(l.y + sy - lumW / 2)}" width="${lumL}" height="${lumW}" rx="1"/>`;
      const post = el('i', 'jpost'), arm = el('i', 'jarm'), lum = el('i', 'jlum', box(lumL, lumW)), dot = el('i', 'jlumdot');
      for (const e of [post, arm, lum, dot]) e.style.visibility = 'hidden';   // until first placed (in view)
      objs.append(post, arm, lum);
      lampCam.appendChild(dot);
      return { l, bx, by, post, arm, lum, dot, on: false };
    });
    {
      const NS = 'http://www.w3.org/2000/svg', g = document.createElementNS(NS, 'svg');
      g.setAttribute('class', 'jpshs'); g.setAttribute('width', String(C.GEN.world.w)); g.setAttribute('height', String(C.GEN.world.h));
      g.innerHTML = shd;
      ground.appendChild(g);
    }
    for (const l of C.LAMPS) if (l.wall) objs.appendChild(el('i', 'jwallpack', `left:${l.x - 5}px;top:${C.GEN.dock.edgeY - 84}px;${box(10, 3)}`));
    const beams = el('i', 'jbeams', box(C.HEADLIGHTS.len, C.HEADLIGHTS.wid));
    lampCam.appendChild(beams);
    // the lorry's own lights at night: tail, side marker and cab clearance lights (trucklights.ts, shared with services)
    const TL = TRUCK_LIGHTS;
    const tlights = el('i', 'jtruckl', `${box(TL.w + 2 * TL.pad, TL.h + 2 * TL.pad)};background:${TRUCK_LIGHTS_BG}`);
    lampCam.appendChild(tlights);
    /* night focus: the crane's floodlight on your container while it is handled under the crane (a soft-edged
       rectangle of cool light, not a halo; it stays at the crane when the truck pulls away), and a soft darkening of
       the frame away from the action, so the eye finds it among the lamps */
    const WORK = { w: 190, h: 70 };
    const work = el('i', 'jwork', box(WORK.w, WORK.h));
    lampCam.appendChild(work);
    const focus = el('div', 'jfocus');
    scene.querySelector('.jlamps')!.after(focus);

    await Promise.all([...sliceImgs.slice(0, 2).map(decoded), decoded(ship.img), decoded(truck.img), decoded(cranes[0].img)]);
    /* the country road laid on east of the map, for the hand-off drive (handoff.ts) */
    {
      for (let k = 0; k < ROAD_COPIES; k++) {
        const { p } = pic(STRIP.base, `jslice jroadx${k ? '' : ' jroadx--first'}`, `left:${ROAD_START + k * STRIP.w}px;top:0;${box(STRIP.w, STRIP.h)}`);
        ground.insertBefore(p, ground.children[C.GEN.slices.length] ?? null);
      }
    }
    scene.classList.add('is-ready');
    root!.classList.add('is-ready');

    /* ---------------- sizes, scroll, frame loop ---------------- */
    let W = 0, H = 0, Hrest = 0, Hv = 0;
    const measure = () => {
      const r = scene.getBoundingClientRect();
      W = r.width; H = r.height;
      // phone: the scene fills the frame and the stage panel covers its lower part; the camera frames the band
      // above the panel (Hrest) until the tail slides the panel away
      const pn = root!.querySelector<HTMLElement>('.jpanel');
      Hrest = cinema || !pn ? H : clamp(pn.offsetTop - scene.offsetTop, 60, H);
      if (gl) gl.resize(W, H, dprFor(W < 700, C.GL_DPR_MAX));
      // drawn at a quarter of the size it covers (2W x 2H) and scaled up: a smooth gradient, a small texture
      focus.style.width = `${(W / 2).toFixed(1)}px`; focus.style.height = `${(H / 2).toFixed(1)}px`;
    };
    // round 5 hand-in: the products section before <Journey handin /> sets data-lead (px) on the body and makes it that
    // much taller. Those first px of the pinned stretch hold t = 0 while this frame fades in over the products stage;
    // the story's pacing after them is unchanged. 0 everywhere else.
    let headerPx = 0, range = 1, lead = 0;
    const metrics = () => {
      const cs = getComputedStyle(root!).getPropertyValue('--header-h').trim();
      headerPx = parseFloat(cs) * (cs.endsWith('rem') ? parseFloat(getComputedStyle(html).fontSize) || 16 : 1) || 0;
      lead = parseFloat(body.dataset.lead || '') || 0;
      range = Math.max(1, body.offsetHeight - sticky.offsetHeight - lead);
      // desktop: card sizes and the free band between the readout chip and the route bar
      if (cinema) {
        const sr = sticky.getBoundingClientRect();
        band.top = (hudEl ? hudEl.getBoundingClientRect().bottom - sr.top : 0) + C.CARDS.margin * 0.6;
        band.bottom = (routeEl ? routeEl.getBoundingClientRect().top - sr.top : sr.height) - C.CARDS.margin * 0.6;
        cardSize = cards.map((c) => [c.offsetWidth, (c.firstElementChild as HTMLElement | null)?.offsetHeight ?? c.offsetHeight]);
      }
    };
    const hudEl = q<HTMLElement>('.jhud'), routeEl = q<HTMLElement>('.jroute');
    const band = { top: 0, bottom: 0 };
    let cardSize: number[][] = [];
    const ro = new ResizeObserver(() => { measure(); metrics(); onScroll(); });
    onLowFps(() => { measure(); onScroll(); });
    ro.observe(scene); ro.observe(body);
    if (cinema) cards.forEach((c) => ro.observe(c));   // card sizes change once the web fonts arrive
    let visible = true;
    let target = 0, shown = -1;
    const onScroll = () => {
      const scrolled = headerPx - body.getBoundingClientRect().top;
      target = clamp((scrolled - lead) / range) * TOTAL;
      if (lead) { sticky.style.opacity = smooth(scrolled / lead).toFixed(3); sticky.style.visibility = scrolled > 0 ? 'visible' : 'hidden'; }   // hand-in
      else if (sticky.style.visibility) { sticky.style.opacity = ''; sticky.style.visibility = ''; }
    };
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', () => { metrics(); onScroll(); }, { passive: true });
    measure(); metrics(); onScroll(); shown = target;

    const cache = new WeakMap<Element, string>();
    const put = (e: Element, v: string) => { if (cache.get(e) !== v) { cache.set(e, v); (e as HTMLElement).style.transform = v; } };
    const op = (e: HTMLElement, v: number) => { const s = v.toFixed(3); if (e.dataset.o !== s) { e.dataset.o = s; e.style.opacity = s; } };
    const f2 = (n: number) => n.toFixed(2);
    /** The same placement as a 2D transform: an element that is out of view stops being its own GPU layer. */
    const flat2d = (v: string) => v.replace(/translate3d\(([^,]+),([^,]+),0\)/, 'translate($1,$2)');
    const at = (x: number, y: number, s = 1) => `translate3d(${f2(x)}px,${f2(y)}px,0)` + (s !== 1 ? ` scale(${s.toFixed(4)})` : '');
    let activeStage = -1;
    const cam = { x: 0, y: 0, alt: 1, relief: C.RELIEF.k, vx0: 0, vx1: 0 };
    let reliefK: number = C.RELIEF.k, lastUi = -1;
    const panelEl = q<HTMLElement>('.jpanel')!, progressEl = q<HTMLElement>('.journey__progress')!;
    let sidesOn = true;
    let wasSealed = false;
    const WORLD = C.GEN.world;

    const apply = (t: number, wall: number) => {
      const s = evaluate(t);
      // hand-off tail: the truck pulls away from the dock and drives east onto the country road
      if (t > C.T_END) {
        s.truckX = C.DOCK_X + DRIVE * smooth((t - C.T_END - DRIVE_T[0]) / (DRIVE_T[1] - DRIVE_T[0]));
        s.cx = s.truckX;
      }
      // the tail opens the frame: the panels fade (desktop) or the stage panel slides down (phone)
      const open = smooth(clamp((t - C.T_END) / 5));
      Hv = lerp(Hrest, H, open);                                    // visible height of the frame from its top
      // camera: the vertical span sets the zoom; never past the map, never closer than the art allows
      let { z, tx, ty } = baseCam(s, W, Hv);
      // hand-off tail: the truck glides to its place in the services road frame while the drone drops to that zoom
      const hu = smooth(clamp((t - C.T_END) / ZOOM));
      if (hu > 0) {
        const rf = roadFrame(W, H);
        const sx = lerp(tx + s.truckX * z, rf.sx, hu), sy = lerp(ty + C.LANE_Y * z, rf.sy, hu);
        z = Math.max(Math.exp(lerp(Math.log(z), Math.log(rf.z), hu)), Hv / WORLD.h);
        tx = sx - s.truckX * z; ty = Math.min(0, Math.max(Hv - WORLD.h * z, sy - C.LANE_Y * z));
      }
      const flat = smooth((t - C.T_END - DRIVE_T[1] + 6) / 6);     // relief eases off once the factory is behind
      reliefK = C.RELIEF.k * (1 - flat); cam.relief = reliefK;
      journeyCam.z = z; journeyCam.sx = tx + s.truckX * z; journeyCam.sy = ty + C.LANE_Y * z; journeyCam.at = performance.now();
      const ui = 1 - open;
      if (ui !== lastUi) {
        lastUi = ui;
        if (cinema) op(panelEl, ui);
        else put(panelEl, ui < 1 ? `translate3d(0,${f2((1 - ui) * (H - Hrest + 8))}px,0)` : '');
        op(progressEl, ui); op(skyEl, ui);
        panelEl.toggleAttribute('inert', ui < 0.5);
      }
      const cm = `translate3d(${f2(tx)}px,${f2(ty)}px,0) scale(${z.toFixed(5)})`;
      put(ground, cm); put(objs, cm); put(lampCam, cm);

      // ship: the hero slot is the reference point
      const sx = s.slotX - P.ship.slot.cx, sy = C.SHIP_SLOT_Y - P.ship.slot.cy;
      put(ship.p, at(sx, sy, ship.k));
      put(ship.sh, at(sx - ship.pad + C.SHADOW.ship[0], sy - ship.pad + C.SHADOW.ship[1], ship.k));
      const shipSpeed = clamp(s.shipV / C.SHIP_FULL_SPEED);
      if (!gl) {
        put(wake, at(sx + P.ship.stern.x - C.WAKE.len + 6, sy + P.ship.stern.y - C.WAKE.wid / 2));
        op(wake, shipSpeed * 0.9);
      }

      // truck: the trailer's container seat is the reference point; treads roll with the distance driven
      const kx = s.truckX - P.truck.seat.cx, ky = C.LANE_Y - P.truck.seat.cy;
      // depth: frame centre and altitude in world px; anything h m up is pushed out from the centre by h / (A - h)
      cam.x = (W / 2 - tx) / z; cam.y = (Hv / 2 - ty) / z; cam.alt = (Hv / z) * 0.87; cam.vx0 = -tx / z; cam.vx1 = (W - tx) / z;
      const lift = (x: number, y: number, hm: number): [number, number] => {
        const f = (hm * 10 / Math.max(cam.alt - hm * 10, 40)) * reliefK;
        return [(x - cam.x) * f, (y - cam.y) * f];
      };
      const [tdx, tdy] = lift(s.truckX, C.LANE_Y, C.RELIEF.truck);
      put(truck.p, at(kx + tdx, ky + tdy));
      cabSides.forEach((e, i) => {
        const [dx, dy] = lift(s.truckX, C.LANE_Y, C.RELIEF.truck + (ROAD_SUN.cab - C.RELIEF.truck) * ((i + 1) / (cabSides.length + 1)));
        put(e, at(kx + CAB.x + dx, ky + CAB.y + dy));
      });
      { const [dx, dy] = lift(s.truckX, C.LANE_Y, ROAD_SUN.cab); put(cabRoof, at(kx + CAB.x + dx, ky + CAB.y + dy)); }
      // shadows swing to the country road's low sun as the truck drives off (the services rig keeps that light)
      const sun = t > C.T_END ? smooth((t - C.T_END - DRIVE_T[0]) / (DRIVE_T[1] - DRIVE_T[0])) : 0;
      put(truck.sh, at(kx - truck.pad + lerp(C.SHADOW.truck[0], ROAD_SUN.truck[0], sun), ky - truck.pad + lerp(C.SHADOW.truck[1], ROAD_SUN.truck[1], sun)));
      const roll = -((s.truckX - C.TRACKS.truckX[0][1]) % C.TREAD_PERIOD);
      for (const tr of treads) put(tr, `translate3d(${f2(roll)}px,0,0)`);

      // container and spreader: height above the ground (m) gives a gentle scale and the shadow's offset and softness
      const sc = 1 + s.ch * C.PERSPECTIVE * (1 - flat);
      if (t >= C.RELEASE_T) {
        // on the trailer: roof and walls displaced by their heights, so the box stands up off the deck
        const n = sides.length;
        sides.forEach((e, i) => {
          const [dx, dy] = lift(s.cx, s.cy, s.ch - C.HEIGHTS.container * (1 - i / n));
          put(e, at(s.cx + dx - cont.w / 2, s.cy + dy - cont.h / 2, sc));
        });
        const [dx, dy] = lift(s.cx, s.cy, s.ch);
        put(cont.p, at(s.cx + dx - cont.w / 2, s.cy + dy - cont.h / 2, sc));
        if (!sidesOn) { sidesOn = true; sides.forEach((e) => (e.style.visibility = 'visible')); }
      } else {
        put(cont.p, at(s.cx - cont.w / 2, s.cy - cont.h / 2, sc));
        if (sidesOn) { sidesOn = false; sides.forEach((e) => (e.style.visibility = 'hidden')); }
      }
      // night focus follows the container; it gives way in the tail, where the services road takes over
      const night = html.dataset.theme === 'dark';
      const handled = 1 - smooth((Math.abs(s.cx - C.CRANE_X) - 30) / 150);         // under the crane's lights
      put(work, at(C.CRANE_X - WORK.w / 2, s.cy - WORK.h / 2));
      { const wo = night ? ((1 - open) * handled).toFixed(3) : ''; if (work.style.opacity !== wo) work.style.opacity = wo; }
      op(focus, night ? 1 - open : 0);
      if (night) put(focus, `translate3d(${f2(tx + s.cx * z - W)}px,${f2(ty + s.cy * z - H)}px,0) scale(4)`);
      // shadows fall on whatever is below: the ship's container tiers, the trailer deck or the quay
      const co = C.SHADOW.perMetre;
      const below = (y: number) => C.HEIGHTS.shipDeck * smooth((y - C.SHIP_EDGE_Y) / 30);
      const base = s.carried ? below(s.cy) : t < C.LOCK_T ? C.HEIGHTS.shipDeck : C.HEIGHTS.onTrailer - C.HEIGHTS.container;
      const ch = Math.max(0.4, s.ch - base);
      put(cont.sh, at(s.cx - cont.w / 2 - cont.pad + lerp(co[0] * ch, ROAD_SUN.box[0], sun), s.cy - cont.h / 2 - cont.pad + lerp(co[1] * ch, ROAD_SUN.box[1], sun)));
      op(cont.sh, clamp(0.85 - ch * 0.012, 0.35, 0.85));
      const ss = 1 + s.spH * C.PERSPECTIVE;
      const sh2 = Math.max(0.4, s.spH + 1 - below(s.spY));
      put(spread.p, at(C.CRANE_X - spread.w / 2, s.spY - spread.h / 2, ss));
      put(spread.sh, at(C.CRANE_X - spread.w / 2 - spread.pad + co[0] * sh2, s.spY - spread.h / 2 - spread.pad + co[1] * sh2));
      op(spread.sh, clamp(0.8 - sh2 * 0.012, 0.3, 0.8));
      trolleys.forEach((tr, i) => {
        const y = i === 0 ? s.spY : C.CRANES[i].trolleyY;
        put(tr, at(C.CRANES[i].x - C.TROLLEY.w / 2, y - C.TROLLEY.h / 2));
      });

      // gate barrier: rotates up about a horizontal axis, so from above it shortens toward its post
      put(barrier, `scaleY(${Math.max(0.04, Math.cos(s.barrier * 1.45)).toFixed(3)})`);
      // scanner: a light sweep in the portal, then the cue over the truck (screen space, so the text stays one size)
      const scanning = s.scan > 0 && s.scan < 1;
      op(scanGlow, scanning ? Math.min(1, s.scan * 10, (1 - s.scan) * 10) * (0.55 + 0.45 * Math.sin(wall * 9)) : 0);
      put(cue, `translate3d(${f2(tx + s.truckX * z)}px,${f2(ty + (C.LANE_Y - 26) * z)}px,0) translate(-50%,-100%)`);
      op(cue, s.cue);

      // headlights (night only, CSS hides them by day)
      put(beams, at(kx + P.truck.front.x, ky + P.truck.front.y - C.HEADLIGHTS.wid / 2));
      put(tlights, at(kx + tdx - TL.pad, ky + tdy - TL.pad));

      // street lights: the top of the post and the luminaire lean out from the frame centre like everything tall
      {
        const fp = (postH * 10 / Math.max(cam.alt - postH * 10, 40)) * reliefK;
        const vx0 = -tx / z - 80, vx1 = (W - tx) / z + 80;
        for (const g of lights) {
          if (g.l.x < vx0 || g.l.x > vx1) {
            if (g.on) { g.on = false; for (const e of [g.post, g.arm, g.lum, g.dot]) put(e, flat2d(cache.get(e) ?? '')); }
            continue;
          }
          if (!g.on) for (const e of [g.post, g.arm, g.lum, g.dot]) e.style.visibility = '';
          g.on = true;
          const topX = g.bx + (g.bx - cam.x) * fp, topY = g.by + (g.by - cam.y) * fp;
          const hx = g.l.x + (g.l.x - cam.x) * fp, hy = g.l.y + (g.l.y - cam.y) * fp;
          put(g.post, line(g.bx, g.by, topX, topY, C.LAMP_POST.w));
          put(g.arm, line(topX, topY, hx, hy, 2));
          put(g.lum, `translate3d(${f2(hx - lumL / 2)}px,${f2(hy - lumW / 2)}px,0) rotate(${Math.atan2(hy - topY, hx - topX).toFixed(4)}rad)`);
          put(g.dot, `translate3d(${f2(hx - 9)}px,${f2(hy - 9)}px,0)`);
        }
      }

      // sea
      if (gl && canvas) {
        const visibleSea = -tx / z < sea.x + sea.w;
        canvas.style.visibility = visibleSea ? 'visible' : 'hidden';
        if (visibleSea) {
          gl.draw(wall, [tx, ty, z], {
            sx: sx + P.ship.stern.x, sy: sy + P.ship.stern.y, bx: sx + P.ship.bow.x, by: sy + P.ship.bow.y,
            half: P.ship.half, speed: shipSpeed, wake: C.WAKE.glLen * (0.35 + 0.65 * shipSpeed),
          });
        }
      }

      // text, rail, progress
      const st = stageOf(t);
      if (st !== activeStage) {
        activeStage = st;
        cards.forEach((c, i) => {
          c.classList.toggle('is-active', i === st);
          if (i === st) c.removeAttribute('inert'); else c.setAttribute('inert', '');
        });
        railLinks.forEach((a, i) => { a.classList.toggle('is-active', i === st); a.classList.toggle('is-done', i < st); if (i === st) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current'); });
      }
      const sealed = t >= C.SCAN.cueIn;
      if (sealed !== wasSealed) { wasSealed = sealed; cards[2]?.classList.toggle('is-sealed', sealed); }
      bar.style.transform = `scaleX(${Math.min(1, t / C.T_END).toFixed(4)})`;
      // the rail fill reaches icon i as stage i begins
      if (railFill) {
        const k = Math.min(st, C.STAGE_T.length - 2), t0 = C.STAGE_T[k], t1 = C.STAGE_T[k + 1];
        railFill.style.transform = `scaleX(${Math.min(1, (k + clamp((t - t0) / (t1 - t0))) / 4).toFixed(4)})`;
      }
      panel(t, s, tx, ty, z);
      life(t, wall, lifeCtx);
      sky(t, wall, W, H, (W / 2 - tx) / z, z);
      if (cinema) placeCards(t, wall, s, tx, ty, z);
    };
    const lifeCtx = { cam, shipLeft: (tt: number) => track(tt, SHIP_X) - P.ship.slot.cx, truckAt: (tt: number) => track(tt, T.truckX) };

    /* the side panel: drone readout, container status, mini-map */
    const pTxt = (e: HTMLElement | null, v: string, fade = false) => {
      if (!e || e.textContent === v) return;
      e.textContent = v;
      if (fade) e.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 450, easing: 'cubic-bezier(.22,1,.36,1)' });
    };
    const pBox = (e: HTMLElement | null, l: number, tp: number, w?: number, h?: number) => {
      if (!e) return;
      const v = `${(l * 100).toFixed(2)}%|${(tp * 100).toFixed(2)}%|${w === undefined ? '' : (w * 100).toFixed(2)}|${h === undefined ? '' : (h * 100).toFixed(2)}`;
      if (e.dataset.b === v) return;
      e.dataset.b = v;
      e.style.left = `${(l * 100).toFixed(2)}%`; e.style.top = `${(tp * 100).toFixed(2)}%`;
      if (w !== undefined) e.style.width = `${(w * 100).toFixed(2)}%`;
      if (h !== undefined) e.style.height = `${(h * 100).toFixed(2)}%`;
    };
    const routeTo = C.DOCK_X;
    if (mini.path) { mini.path.style.left = `${(C.PANEL.routeFrom / WORLD.w * 100).toFixed(2)}%`; mini.path.style.width = `${((routeTo - C.PANEL.routeFrom) / WORLD.w * 100).toFixed(2)}%`; }
    function panel(t: number, s: ReturnType<typeof evaluate>, tx: number, ty: number, z: number) {
      const st = stageOf(t);
      pTxt(hud.place, C.PANEL.places[st], true);
      pTxt(hud.alt, String(Math.round((Hv / z / 10) * 0.87)));
      if (hud.scale) { const w = `${(50 * z).toFixed(1)}px`; if (hud.scale.style.width !== w) hud.scale.style.width = w; }
      let label = C.PANEL.status[0][1];
      for (const [k, v] of C.PANEL.status) if (t >= k) label = v;
      pTxt(hud.status, label, true);
      if (clockEl) pTxt(clockEl, clockAt(t));
      pBox(mini.view, -tx / z / WORLD.w, -ty / z / WORLD.h, W / z / WORLD.w, Hv / z / WORLD.h);
      pBox(mini.box, s.cx / WORLD.w, s.cy / WORLD.h);
      if (mini.done) put(mini.done, `scaleX(${(t < C.RELEASE_T ? 0 : clamp((s.truckX - C.PANEL.routeFrom) / (routeTo - C.PANEL.routeFrom))).toFixed(4)})`);
    }

    /* desktop: each card hangs on its place in the world, kept to its side of the hero and inside the free band */
    function placeCards(t: number, wall: number, s: ReturnType<typeof evaluate>, tx: number, ty: number, z: number) {
      const m = C.CARDS.margin;
      const hx = tx + s.cx * z, hw = Math.max(120, (s.carried || t >= C.RELEASE_T ? 110 : 70) * z) + C.CARDS.gap;
      const st = stageOf(t);
      cards.forEach((c, i) => {
        if (Math.abs(i - st) > 1) return;                 // only the active card and its neighbours (fading) move
        const a = C.CARDS.at[i], [cw, ch] = cardSize[i] ?? [0, 0];
        let x: number, y: number;
        if (a.x === null || a.y === null) {
          x = m * 2.5 + Math.sin(wall * 0.25) * 6;
          y = (band.top + band.bottom) / 2 - ch / 2 + Math.sin(wall * 0.31 + 1) * 5;
        } else {
          x = tx + a.x * z - cw / 2; y = ty + a.y * z - ch / 2;
        }
        const lo = a.side === 'left' ? m : Math.min(hx + hw, W - cw - m);
        const hi = a.side === 'left' ? Math.max(m, hx - hw - cw) : W - cw - m;
        x = Math.min(hi, Math.max(lo, x));
        y = Math.min(Math.max(band.top, band.bottom - ch), Math.max(band.top, y));
        put(c, `translate3d(${f2(x)}px,${f2(y)}px,0)`);
      });
    }

    /* stage links jump to the start of their stage */
    railLinks.forEach((a, i) => a.addEventListener('click', (e) => {
      e.preventDefault();
      const tt = stepsOn() ? C.STOPS[Math.min(i, C.STOPS.length - 1)] : C.STAGE_T[i] + (i === 0 ? 0 : 2);   // steps: its stop
      scrollTo({ top: scrollY + body.getBoundingClientRect().top - headerPx + lead + (tt / TOTAL) * range, behavior: 'smooth' });
    }));
    cards.forEach((c, i) => { if (i) c.setAttribute('inert', ''); });

    /* ---- round 10: pacing for fast scrollers ----
       1) soft stops: invisible scroll-snap markers (proximity, never forced) at each stage, so a flick rests on one;
       2) fly-past: crossing the whole journey in a few seconds offers a pill that plays it back at story pace;
       3) the intro's Play button runs the same autoplay. Any wheel, touch or key press hands control back. */
    const stops = C.STOPS.map(() => { const m = document.createElement('i'); m.className = 'jstop'; m.setAttribute('aria-hidden', 'true'); body.appendChild(m); return m; });
    let padPx = 0;
    const placeStops = () => {
      const pad = (padPx = parseFloat(getComputedStyle(html).scrollPaddingTop) || 0);
      stops.forEach((m, i) => { m.style.top = `${(lead + (C.STOPS[i] / TOTAL) * range - headerPx + pad).toFixed(1)}px`; });
    };
    new ResizeObserver(placeStops).observe(body);
    addEventListener('resize', placeStops, { passive: true });
    placeStops();
    html.classList.add('jsnap');

    /* the stops must never hold a scroll (partners session, round 3d), and never pull back against it (round 3f).
       The browser's proximity snap did both: it picks its target as a scroll starts, so a run of wheel ticks or a fast
       flick that went past a stop was pulled back up onto it (the next stage's cream card slid in and straight out
       again), and turning it off mid-scroll came too late. The catch is now ours: once the page comes to rest within
       reach short of a stop it was heading for, it glides on onto it. Never backwards, never while the page moves, and
       never onto the first stop from above after the products' hand-in (that is mid cross-fade). The .jstop markers stay
       as anchors; the CSS snap is off. */
    html.style.scrollSnapType = 'none';
    const reach = () => 0.36 * innerHeight + 24;
    const snapY = (k: number) => stops[k].getBoundingClientRect().top + scrollY - padPx;
    let lastY = scrollY, dir = 0, restT = 0, gliding = false, touching = false, armed = -1e9, inputT = -1e9, moveT = -2e9;
    const rest = () => {
      // only after a scroll of yours (not a layout nudge or the phone's address bar), never under a finger that is
      // still down, and not with reduced motion (no glide at all then)
      if (!html.classList.contains('jsnap') || stepsOn() || !dir || touching || moveT < inputT || performance.now() - armed > 3000) return;
      if (!html.classList.contains('motion') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const R = reach();
      let k = -1, best = Infinity;
      for (let j = 0; j < stops.length; j++) {
        const ahead = (snapY(j) - scrollY) * dir;                                         // > 0: still ahead of the page
        if (ahead > 1 && ahead < R && ahead < best) { best = ahead; k = j; }
      }
      if (k < 0 || (k === 0 && dir > 0 && lead > 0)) return;
      gliding = true;
      scrollTo({ top: snapY(k), behavior: 'smooth' });
    };
    addEventListener('scroll', () => {
      const y = scrollY;
      if (Math.abs(y - lastY) > 0.5) { dir = Math.sign(y - lastY); if (!gliding) moveT = performance.now(); }
      lastY = y;
      clearTimeout(restT);
      if (gliding) { restT = window.setTimeout(() => { gliding = false; }, 160); return; }   // our own glide: no re-catch
      restT = window.setTimeout(rest, 160);
    }, { passive: true });
    const yours = () => { gliding = false; armed = inputT = performance.now(); };   // a tap that moved nothing: no glide
    for (const ev of ['wheel', 'keydown', 'pointerdown'] as const) addEventListener(ev, yours, { passive: true });
    addEventListener('touchstart', () => { yours(); touching = true; }, { passive: true });
    for (const ev of ['touchend', 'touchcancel'] as const) addEventListener(ev, () => { touching = false; armed = performance.now(); clearTimeout(restT); restT = window.setTimeout(rest, 160); }, { passive: true });

    const yAt = (tt: number) => scrollY + body.getBoundingClientRect().top - headerPx + lead + (tt / TOTAL) * range;
    let playing = 0;
    const stopPlay = () => {
      if (!playing) return;
      cancelAnimationFrame(playing); playing = 0;
      html.classList.add('jsnap'); root!.classList.remove('is-playing');
      ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((ev) => removeEventListener(ev, stopPlay));
    };
    const play = () => {
      stopPlay();
      html.classList.remove('jsnap'); root!.classList.add('is-playing');
      scrollTo({ top: yAt(0), behavior: 'instant' as ScrollBehavior });
      let tt = 0, hold = 0, k = 0, prev = performance.now();
      const step = (now: number) => {
        const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
        if (hold > 0) hold -= dt;
        else {
          tt += C.PLAY.rate * dt;
          if (k < C.STOPS.length && tt >= C.STOPS[k]) { tt = C.STOPS[k]; k++; hold = C.PLAY.hold; }
        }
        scrollTo({ top: yAt(Math.min(tt, TOTAL)), behavior: 'instant' as ScrollBehavior });
        if (tt >= TOTAL) { playing = 0; stopPlay(); return; }
        playing = requestAnimationFrame(step);
      };
      playing = requestAnimationFrame(step);
      setTimeout(() => ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((ev) => addEventListener(ev, stopPlay, { passive: true })), 400);
    };
    root.querySelectorAll<HTMLElement>('[data-jplay]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); pill.classList.remove('is-on'); play(); }));

    const pill = document.createElement('button');
    pill.type = 'button'; pill.className = 'jpill';
    pill.innerHTML = '<span class="jpill__ico" aria-hidden="true"></span><span>You flew past the journey. <b>Watch it</b> (45 s)</span>';
    document.body.appendChild(pill);
    let offered = false, pillTimer = 0, prevRaw = (headerPx - body.getBoundingClientRect().top - lead) / range;
    // the scene starts lazily, often when a fast scroller is already inside the journey: count from here
    let tIn = prevRaw > 0 && prevRaw < 1 ? performance.now() : 0;
    addEventListener('scroll', () => {
      if (playing || offered || stepsOn()) return;                // with the page's steps nobody flies past it
      const raw = (headerPx - body.getBoundingClientRect().top - lead) / range;
      const now = performance.now();
      if (raw > 0 && prevRaw <= 0) tIn = now;                 // entered from above
      if (raw >= 1 && prevRaw <= 0) tIn = now;                // or jumped right across
      prevRaw = raw;
      if (raw <= 0) tIn = 0;
      if (raw >= 1 && tIn) {
        if ((performance.now() - tIn) / 1000 < C.FLYPAST_S) {
          offered = true; pill.classList.add('is-on');
          pillTimer = window.setTimeout(() => pill.classList.remove('is-on'), 9000);
        }
        tIn = 0;
      }
    }, { passive: true });
    pill.addEventListener('click', () => { clearTimeout(pillTimer); pill.classList.remove('is-on'); play(); });

    /* the loop (and the sea) pause when the pinned frame is off screen */
    const vio = new IntersectionObserver((es) => {
      visible = es.some((e) => e.isIntersecting);
      root!.classList.toggle('is-live', visible);
      if (visible) { last = performance.now(); requestAnimationFrame(frame); }
    });
    vio.observe(sticky);

    let last = performance.now();
    const frame = (now: number) => {
      if (!visible) return;
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      if (stepGliding()) { onScroll(); shown = target; }                       // a step's glide: exactly with the page
      shown += (target - shown) * (1 - Math.exp(-dt / C.SMOOTH_TAU));
      if (Math.abs(target - shown) < 0.002) shown = target;
      apply(shown, now / 1000);
      requestAnimationFrame(frame);
    };
    apply(shown, performance.now() / 1000);
    requestAnimationFrame(frame);
    addEventListener(JUMP, () => { onScroll(); shown = target; apply(shown, performance.now() / 1000); });
    // debugging and review: window.__drone(t) jumps straight to a time
    (window as unknown as { __drone?: (t: number) => void }).__drone = (tt: number) => { target = shown = clamp(tt, 0, TOTAL); apply(shown, performance.now() / 1000); };
  }
}
