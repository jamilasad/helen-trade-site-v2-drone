/*
  Journey v3: scroll-scrub engine for the side-view panorama (plan section 12).
  No animation library. The scroll position of the pinned section sets a target time t on one timeline; the shown time
  eases toward it (SMOOTH_TAU), and every actor is a keyframe track from src/data/journey.config.ts. Only transform
  and opacity are written. Nothing loads until the section is one viewport away.
*/
import * as C from '../data/journey.config';

type Kf = C.Kf;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x: number) => { x = clamp(x); return x * x * (3 - 2 * x); };
const EASE: Record<string, (x: number) => number> = {
  lin: (x) => x,
  sine: (x) => (1 - Math.cos(Math.PI * x)) / 2,
  io3: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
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

const T = C.TRACKS;
const P = C.PANO;

/** Everything that moves, as a function of the timeline time t (and wall time for the ambient bob). */
function evaluate(t: number, wall: number) {
  const shipX = track(t, T.shipX);
  const shipU = clamp((shipX - C.SHIP_START_X) / (C.SHIP_REST_X - C.SHIP_START_X));
  const speed = Math.abs(track(t + 0.3, T.shipX) - track(t - 0.3, T.shipX)) / 0.6;
  const amp = C.BOB.amp * (1 - smooth((shipU - C.BOB.settleFrom) / (1 - C.BOB.settleFrom)));
  const bob = amp * (Math.sin((wall * 2 * Math.PI) / C.BOB.period) + 0.35 * Math.sin((wall * 2 * Math.PI) / (C.BOB.period * 0.43) + 1));
  const shipY = C.SHIP_TOP + bob;
  const trolleyX = track(t, T.trolleyX);
  const spreaderY = track(t, T.spreaderY);
  const truckX = track(t, T.truckX);
  let cx: number, cy: number;
  if (t < C.LOCK_T) { cx = shipX + C.SHIP_CONT.dx; cy = shipY + C.SHIP_CONT.dy; }
  else if (t < C.RELEASE_T) { cx = trolleyX - C.CONT_PX.w / 2; cy = spreaderY + C.SPREAD_ABOVE; }
  else { cx = truckX + C.TRAILER_SEAT.dx; cy = C.TRAILER_SEAT.top; }
  return {
    camX: track(t, T.camX), camF: track(t, T.camF),
    shipX, shipY, wake: smooth(speed / 70),
    trolleyX, spreaderX: trolleyX - C.SPREADER_PX.w / 2, spreaderY,
    contX: cx, contY: cy,
    truckX, wheel: ((truckX - T.truckX[0][1]) / (C.TRUCK.wheelR * C.K_TRUCK)) * (180 / Math.PI),
    scan: clamp((t - C.SCAN.from) / (C.SCAN.to - C.SCAN.from)),
    cue: smooth((t - C.SCAN.cueIn) / 0.8) * (1 - smooth((t - C.SCAN.cueOut + 0.8) / 0.8)),
    red: 1 - smooth((t - (C.LIGHT_GREEN_T - 0.8)) / 0.8),
  };
}
type State = ReturnType<typeof evaluate>;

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

/** <picture> with AVIF first, WebP fallback. `base` has no extension. */
function pic(base: string, cls: string, w: number, h: number, css = '') {
  const p = el('picture', cls, css);
  for (const [ext, type] of [['avif', 'image/avif'], ['webp', 'image/webp']] as const) {
    const s = document.createElement('source');
    s.type = type;
    s.srcset = `${base}.${ext}`;
    p.appendChild(s);
  }
  const img = document.createElement('img');
  img.src = `${base}.webp`;
  img.width = w;
  img.height = h;
  img.alt = '';
  img.decoding = 'async';
  img.draggable = false;
  p.appendChild(img);
  return { p, img };
}

const decoded = (img: HTMLImageElement) =>
  Promise.race([img.decode().catch(() => {}), new Promise((r) => setTimeout(r, C.DECODE_TIMEOUT_MS))]);

export function initJourney() {
  const root = document.getElementById('journey');
  if (!root) return;
  const html = document.documentElement;
  if (!html.classList.contains('motion')) return;            // static version: the markup is all there is
  const cinema = html.classList.contains('cinema');
  const body = root.querySelector<HTMLElement>('.journey__body')!;
  const sticky = root.querySelector<HTMLElement>('.journey__sticky')!;
  const scene = root.querySelector<HTMLElement>('.jscene')!;
  const cards = [...root.querySelectorAll<HTMLElement>('.journey__stages .stage')];
  const railLinks = [...root.querySelectorAll<HTMLAnchorElement>('[data-rail]')];
  const bar = root.querySelector<HTMLElement>('.journey__progress span')!;
  body.style.setProperty('--jvh', String(C.SECTION_VH));

  let started = false;
  const io = new IntersectionObserver((es) => {
    if (es.some((e) => e.isIntersecting) && !started) { started = true; io.disconnect(); start().catch(fail); }
  }, { rootMargin: C.PRELOAD_MARGIN });
  io.observe(root);
  const fail = (e: unknown) => { console.warn('journey failed, showing the static version', e); root.classList.add('is-failed'); };

  async function start() {
    const tag = cinema ? '' : 'h';
    const cam = scene.querySelector<HTMLElement>('.jcam')!;
    const lampCam = scene.querySelector<HTMLElement>('.jlampcam')!;
    const world = el('div', 'jworld');
    cam.appendChild(world);

    /* panorama slices */
    const sliceImgs: HTMLImageElement[] = [];
    for (const s of P.slices) {
      const { p, img } = pic(`/images/pano/pano-${s.i}${tag}`, 'jslice', s.w, s.h,
        `left:${s.x}px;top:${-P.padTop}px;width:${s.w}px;height:${s.h}px`);
      world.appendChild(p);
      sliceImgs.push(img);
    }

    /* sea: still crop underneath (in the slices), live layer on top */
    const sea = C.SEA;
    const seaWrap = el('div', 'jsea', `left:${sea.x}px;top:${sea.y}px;width:${sea.w}px;height:${sea.h}px`);
    world.appendChild(seaWrap);
    let gl: { draw(t: number, s: [number, number, number, number]): void; destroy(): void } | null = null;
    if (cinema) {
      try {
        const [{ createSea }, seaImg] = await Promise.all([
          import('./seagl'),
          new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = '/images/pano/sea.webp'; }),
        ]);
        const canvas = document.createElement('canvas');
        const k = Math.min(1, 2048 / sea.w);
        canvas.width = Math.round(sea.w * k);
        canvas.height = Math.round(sea.h * k);
        canvas.className = 'jsea__gl';
        gl = createSea(canvas, seaImg, [sea.w, sea.h]);
        if (gl) seaWrap.appendChild(canvas);
      } catch { gl = null; }
    }
    if (!gl) {
      // phones and the no-WebGL fallback: three strips of the same water drifting at different speeds
      scene.classList.add('no-gl');
      C.WAVES.strips.forEach((s, i) => {
        const strip = el('div', 'jstrip', `top:${s.top}px;height:${s.h}px;--dx:${s.dx}px;--s:${s.s}s;animation-delay:${-i * 2.3}s`);
        const inner = el('div', 'jstrip__in',
          `background-image:url(/images/pano/sea${tag}.webp);background-size:${sea.w}px ${sea.h}px;background-position:0 ${-s.top}px`);
        strip.appendChild(inner);
        seaWrap.appendChild(strip);
      });
    }

    /* ship, foam, wake */
    const shipSrc = cinema ? 1600 : 1100;
    const shipH = C.IMG.ship.h * C.K_SHIP, shipW = C.IMG.ship.w * C.K_SHIP;
    const wake = el('div', 'jwake', `width:${C.WAKE.length}px;height:${C.WAKE.width}px;top:${C.WATERLINE_Y - 4}px`);
    world.appendChild(wake);
    const ship = pic(`/images/pano/ship-open-${shipSrc}`, 'jobj jship', shipW, shipH, `width:${shipW}px;height:${shipH}px`);
    world.appendChild(ship.p);
    const foam = el('div', 'jfoam', `top:${C.WATERLINE_Y - 2}px;width:${shipW * 0.93}px`);
    world.appendChild(foam);

    /* the amber container, trailer, truck and wheels */
    const mkImg = (name: string, w: number, h: number, widthKey: keyof typeof C.IMG, cls: string, px: { w: number; h: number }) => {
      const wsel = C.IMG[widthKey].widths[cinema ? 'cinema' : 'phone'];
      return pic(`/images/${name}-${wsel}`, cls, w, h, `width:${px.w}px;height:${px.h}px`);
    };
    const truck = el('div', 'jobj jtruck', `width:${C.TRUCK_PX.w}px;height:${C.TRUCK_PX.h}px`);
    const truckImg = mkImg(C.IMG.truck.src, C.IMG.truck.w, C.IMG.truck.h, 'truck', 'jfill', C.TRUCK_PX);
    truck.appendChild(truckImg.p);
    const wImgs: HTMLImageElement[] = [];
    const wd = 2 * C.TRUCK.wheelR * C.TRUCK.wheelFit * C.K_TRUCK;
    for (const cx of C.TRUCK.wheelCx) {
      const w = pic(`/images/truck-wheel-${C.IMG.wheel.widths.cinema}`, 'jwheel', 256, 251,
        `left:${cx * C.K_TRUCK - wd / 2}px;top:${C.TRUCK.wheelCy * C.K_TRUCK - wd / 2}px;width:${wd}px;height:${wd}px`);
      truck.appendChild(w.p);
      wImgs.push(w.img);
    }
    world.appendChild(truck);
    const lightWrap = el('div', 'jlight');
    const mk = (x: number, y: number, c: string, cls: string) =>
      el('i', cls, `left:${x - C.LIGHT.r}px;top:${y - C.LIGHT.r}px;width:${2 * C.LIGHT.r}px;height:${2 * C.LIGHT.r}px;background:${c}`);
    const lightMask = mk(C.LIGHT.greenX, C.LIGHT.greenY, C.COLORS.housing, 'jl jl--mask');
    const lightRed = mk(C.LIGHT.redX, C.LIGHT.redY, C.COLORS.red, 'jl jl--red');
    lightWrap.append(lightMask, lightRed);
    world.insertBefore(lightWrap, truck);

    const cont = mkImg(C.IMG.container.src, C.IMG.container.w, C.IMG.container.h, 'container', 'jobj jcont', C.CONT_PX);
    world.appendChild(cont.p);
    const scanWash = el('div', 'jscan__wash');
    scanWash.style.cssText = `width:${C.CONT.bodyW * C.K_CONT}px;height:${C.CONT.bodyH * C.K_CONT}px`;
    const scanBar = el('div', 'jscan__bar');
    world.append(scanWash, scanBar);

    /* crane parts: cables, trolley, spreader */
    const cables = [-1, 1].flatMap((side, s) => [0, 1].map((n) =>
      el('div', 'jcable', `width:${C.CABLE_W}px;background:${C.COLORS.cable}`)));
    const sheaveX = C.SPREAD.sheaves.map((x) => x * C.K_CONT);
    const cableDx = [sheaveX[0] - 3.5, sheaveX[0] + 3.5, sheaveX[1] - 3.5, sheaveX[1] + 3.5];
    cables.forEach((c) => world.appendChild(c));
    const spreader = mkImg(C.IMG.spreader.src, C.IMG.spreader.w, C.IMG.spreader.h, 'spreader', 'jobj jspread', C.SPREADER_PX);
    const trolley = mkImg(C.IMG.trolley.src, C.IMG.trolley.w, C.IMG.trolley.h, 'trolley', 'jobj jtrolley', C.TROLLEY_PX);
    world.append(spreader.p, trolley.p);
    const cue = el('div', 'jcue');
    cue.textContent = 'Cleared';
    cue.setAttribute('aria-hidden', 'true');
    scene.appendChild(cue);

    /* night lamps (same camera, outside the graded layer) */
    for (const l of C.LAMPS) lampCam.appendChild(el('i', 'jlamp', `left:${l.x - l.r}px;top:${l.y - l.r}px;width:${2 * l.r}px;height:${2 * l.r}px`));

    /* wait for the first picture to be ready, then reveal */
    await Promise.all([decoded(sliceImgs[0]), decoded(sliceImgs[1]), decoded(ship.img), decoded(truckImg.img)]);
    scene.classList.add('is-ready');
    root.classList.add('is-ready');

    /* ---------------- sizes, scroll, frame loop ---------------- */
    let W = 0, H = 0, z0 = 1, zmin = 0.1;
    const measure = () => {
      const r = scene.getBoundingClientRect();
      W = r.width; H = r.height;
      const vis = W < 600 ? 630 : W < 900 ? 900 : C.FRAME.visTiles * P.tile.w;
      z0 = W / vis;
      zmin = Math.max(W / P.total.w, H / (P.total.h + P.padTop + P.padBot));
    };
    let headerPx = 0, range = 1;
    const metrics = () => {
      const cs = getComputedStyle(root!).getPropertyValue('--header-h').trim();
      headerPx = parseFloat(cs) * (cs.endsWith('rem') ? parseFloat(getComputedStyle(html).fontSize) || 16 : 1) || 0;
      range = Math.max(1, body.offsetHeight - sticky.offsetHeight);
    };
    const ro = new ResizeObserver(() => { measure(); metrics(); onScroll(); dirty = true; });
    ro.observe(scene); ro.observe(body);
    let visible = true;
    let target = 0, shown = -1, dirty = true;
    // read the body's live position, so late layout shifts above the section never move the timeline
    const onScroll = () => { target = clamp((headerPx - body.getBoundingClientRect().top) / range) * C.T_END; };
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', () => { metrics(); onScroll(); }, { passive: true });
    measure(); metrics(); onScroll(); shown = target;

    const cache = new WeakMap<Element, string>();
    const put = (e: Element, v: string) => { if (cache.get(e) !== v) { cache.set(e, v); (e as HTMLElement).style.transform = v; } };
    const op = (e: HTMLElement, v: number) => { const s = v.toFixed(3); if (e.dataset.o !== s) { e.dataset.o = s; e.style.opacity = s; } };
    const px = (n: number) => n.toFixed(2);
    let activeStage = -1;

    const apply = (t: number, wall: number) => {
      const s: State = evaluate(t, wall);
      const z = Math.max(zmin, z0 * s.camF * (W < 700 ? C.FRAME.phoneF : 1));
      let tx = W / 2 - s.camX * z;
      let ty = H * (W < 700 ? C.FRAME.phoneLaneFrac : C.FRAME.laneFrac) - C.LANE_Y * z;
      tx = Math.min(0, Math.max(W - P.total.w * z, tx));
      ty = Math.min(P.padTop * z, Math.max(H - (P.total.h + P.padBot) * z, ty));
      const cm = `translate3d(${px(tx)}px,${px(ty)}px,0) scale(${z.toFixed(4)})`;
      put(cam, cm); put(lampCam, cm);
      const at = (x: number, y: number) => `translate3d(${px(x)}px,${px(y)}px,0)`;
      put(ship.p, at(s.shipX, s.shipY));
      put(truck, at(s.truckX, C.TRUCK_TOP));
      truck.style.setProperty('--wa', `${(s.wheel % 360).toFixed(2)}deg`);
      put(cont.p, at(s.contX, s.contY));
      put(spreader.p, at(s.spreaderX, s.spreaderY));
      put(trolley.p, at(s.trolleyX - C.TROLLEY_PX.w / 2, C.TROLLEY_TOP));
      const len = Math.max(0, s.spreaderY + 4 - C.TROLLEY.cableY);
      cables.forEach((c, i) => put(c, `translate3d(${px(s.spreaderX + cableDx[i])}px,${C.TROLLEY.cableY}px,0) scaleY(${len.toFixed(2)})`));
      // foam and wake follow the ship
      put(foam, at(s.shipX + 30 * C.K_SHIP, 0));
      put(wake, at(s.shipX - C.WAKE.length * 0.62, 0));
      op(wake, gl ? 0 : s.wake * 0.7);
      // scan bar over the container on the trailer
      const body0 = s.contX + C.CONT.bodyL * C.K_CONT, bodyW = C.CONT.bodyW * C.K_CONT;
      const scanning = s.scan > 0 && s.scan < 1;
      const sy = s.contY + C.CONT.bodyT * C.K_CONT;
      const bodyH = C.CONT.bodyH * C.K_CONT;
      const u = EASE.sine(s.scan);
      put(scanBar, `translate3d(${px(body0 + u * bodyW - 3)}px,${px(sy - 7)}px,0) scaleY(${((bodyH + 14) / 10).toFixed(3)})`);
      put(scanWash, `translate3d(${px(body0)}px,${px(sy)}px,0) scale(${Math.max(0.001, u).toFixed(4)},1)`);
      const sa = scanning ? Math.min(1, s.scan * 12, (1 - s.scan) * 12) : 0;
      op(scanBar, sa); op(scanWash, sa * 0.9);
      // cue is screen-space so the text stays one size
      put(cue, `translate3d(${px(tx + (body0 + bodyW / 2) * z)}px,${px(ty + (sy - 14) * z)}px,0) translate(-50%,-100%)`);
      op(cue, s.cue);
      op(lightRed, s.red); op(lightMask, s.red);
      // sea: wake from the stern while the ship moves
      if (gl && (wall - lastGl > 0.028)) {
        lastGl = wall;
        const sternX = (s.shipX + 28 * C.K_SHIP - sea.x) / sea.w;
        gl.draw(wall, [sternX, (C.WATERLINE_Y - sea.y) / sea.h, s.wake, C.WAKE.length * 0.7]);
      }
      // text, rail, progress
      const st = stageOf(t);
      if (st !== activeStage) {
        activeStage = st;
        cards.forEach((c, i) => {
          c.classList.toggle('is-active', i === st);
          if (i === st) c.removeAttribute('inert'); else c.setAttribute('inert', '');
        });
        railLinks.forEach((a, i) => { a.classList.toggle('is-active', i === st); if (i === st) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current'); });
      }
      bar.style.transform = `scaleX(${(t / C.T_END).toFixed(4)})`;
    };
    let lastGl = -1;

    /* stage links jump to the start of their stage */
    railLinks.forEach((a, i) => a.addEventListener('click', (e) => {
      e.preventDefault();
      const tt = C.STAGE_T[i] + (i === 0 ? 0 : 2);
      scrollTo({ top: scrollY + body.getBoundingClientRect().top - headerPx + (tt / C.T_END) * range, behavior: 'smooth' });
    }));
    cards.forEach((c, i) => { if (i) c.setAttribute('inert', ''); });

    /* visibility: the loop (and the sea) pause when the pinned frame is off screen */
    const vio = new IntersectionObserver((es) => {
      visible = es.some((e) => e.isIntersecting);
      root!.classList.toggle('is-live', visible);
      if (visible) { last = performance.now(); requestAnimationFrame(frame); }
    });
    vio.observe(sticky);

    let last = performance.now();
    let longTasks = 0;
    const frame = (now: number) => {
      if (!visible) return;
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      const k = 1 - Math.exp(-dt / C.SMOOTH_TAU);
      const prev = shown;
      shown += (target - shown) * k;
      if (Math.abs(target - shown) < 0.002) shown = target;
      apply(shown, now / 1000);
      requestAnimationFrame(frame);
    };
    apply(shown, performance.now() / 1000);
    requestAnimationFrame(frame);
    void longTasks;
    window.addEventListener('helen-theme', () => { dirty = true; });
  }
}
