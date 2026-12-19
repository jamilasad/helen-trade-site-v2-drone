/*
  Hero lab, variants 7 to 9: what each one adds on top of the shared descent (dock.ts).
    7 Touchdown  an altimeter down the right-hand side: each of the client's strengths lights up at its altitude, and
                 brackets lock on to your container as the crane lowers it onto our truck.
    8 Survey     map notes pinned to the photographs: the port, the customs house, the gate, then your container and
                 our truck, each with the strength that belongs to that place; an edge marker points upriver to the
                 other three stations.
    9 Reveal     the descent stops at about 380 m and the camera pitches up from the map into a golden-hour view
                 along the quay; the three figures come up in the sky.
  7a is 7 ending on a photograph: the live 3D dissolves into Codex's photo of the same view as the crane finishes
  (landing-photo.ts). 10 is 7 on COAST (data-stack="coast"), as 7 was before the map: the Codex-photographed Chattogram,
  by day and by night, landing on the berth photograph, with the brackets on its container (no live 3D).
  7 flies Chattogram from above (MAP: by day the opening layer is Copernicus Sentinel-2 imagery sharpened with the
  OpenStreetMap render, the closer ones that render in the satellite's colours; by night the same, relit in moonlight under the render's lights; with hero-1's
  photographed ships and clouds over the bay, and the terminal around the landing drawn live in 3D
  by berth.ts); 8 and 9 the first take (ESTUARY). COAST, the Codex-photographed Chattogram that 7 flew before, is kept
  but unused.
  Every figure is a design sample (marked "demo" on the page).
*/
import { initDock, layerToWorld, toScreen, ESTUARY, MAP, COAST, type Cam, type Stack, type Sea } from './dock';
import { loadNear, type Near } from './berth';
import { landingPhoto } from './landing-photo';
import { smooth, clamp, mix, motion } from './scrub';
import { glide } from './glide';
// lite mode (Base.astro: a weak phone or a slow connection) shows the first photograph, not the landing, which needs all
// four photographs (about 0.7 MB more); reduced motion keeps the landing
const liteStill = (): 'start' | 'end' => (document.documentElement.classList.contains('lite') ? 'start' : 'end');

const D2R = Math.PI / 180;
/* where things are, in image px of their photograph (L0 = world px): the first take (8 and 9) */
export const SPOTS = {
  port: { l: 0, x: 762, y: 196 },
  sea: { l: 0, x: 900, y: 640 },
  customs: { l: 1, x: 535, y: 388 },
  gate: { l: 1, x: 382, y: 756 },
  berth: { l: 1, x: 735, y: 680 },
  box: { l: 2, x: 1146, y: 660, w: 64, h: 36 },
  truck: { l: 2, x: 1150, y: 693 },
};
/* 7 flies the rendered map, with hero-1's photographed ships and clouds over the bay (the drawn ones, `art`, looked
   like toys), and the terminal around the landing drawn live in 3D (berth.ts, from map-near.json); the brackets follow
   your container as the crane lowers it */
const MAP7: Stack = MAP;
/* 10, on COAST: your container on the truck under the crane, in the berth close-up (its last photograph) */
const BOX10 = { l: 3, x: 1146, y: 660, w: 64, h: 36 };
type Spot = { l: number; x: number; y: number };
const world = (st: Stack, s: Spot) => (s.l === 0 ? { x: s.x, y: s.y } : layerToWorld(st, s.l, s.x, s.y));

/* 7's sea (world px of the Chattogram photograph): the outer anchorage off the mangrove coast, every ship swung the
   same way by the tide, and one under way down the coast towards the river mouth; clouds over the bay, the coast and
   the city, and one over the port that the camera falls past on its way down */
const SEA7: Sea = {
  anchored: [
    [118, 118, 1.05], [300, 66, 0.9], [236, 246, 1.12], [372, 318, 0.86], [78, 300, 0.95],
    [96, 478, 1.0], [270, 540, 0.92], [430, 616, 1.08], [152, 712, 0.9], [338, 828, 1.15], [92, 906, 0.95], [520, 936, 0.85],
  ].map(([x, y, s], i) => ({ x, y, s, h: -62 + ((i * 37) % 9) - 4 })),
  underway: [{ x: 238, y: 400, s: 1.0, h: 104, v: 0.55 }],
  clouds: [
    // placed where they should appear in the desktop opening frame (perspective pushes a high cloud outwards): over
    // the bay above the words, over the coast, over the city, and low over the river
    { i: 0, x: 465, y: 371, w: 135, alt: 1500, dx: 120, ph: 0.34 },
    { i: 3, x: 356, y: 284, w: 90, alt: 1300, dx: 110, ph: 0.48 },
    { i: 1, x: 682, y: 338, w: 100, alt: 1900, dx: 130, ph: 0.26 },
    { i: 4, x: 294, y: 432, w: 100, alt: 1100, dx: 100, ph: 0.55 },
    { i: 2, x: 875, y: 365, w: 80, alt: 1250, dx: 100, ph: 0.4 },
    { i: 1, x: 1141, y: 719, w: 110, alt: 1700, dx: 120, ph: 0.3 },
    // beside the camera's path: it swells and slides up across the middle of the screen, between the words and the
    // altimeter, as the camera drops past it
    { i: 0, x: 1017, y: 516, w: 80, alt: 1000, dx: 40, ph: 0.45 },
  ],
};

const altText = (a: number) => {
  const st = a > 1000 ? 50 : a > 300 ? 10 : 5;
  return (Math.round(a / st) * st).toLocaleString('en');
};

/* the HUD chip: place, altitude, scale bar */
type Places = (alt: number) => string;
const PLACES: Places = (a) => (a > 1100 ? 'Karnaphuli mouth · Bay of Bengal' : a > 330 ? 'Chattogram · container terminal' : 'Berth 7 · your ship alongside');
const PLACES7: Places = (a) => (a > 1600 ? 'Bay of Bengal · Chattogram coast' : a > 380 ? 'Karnaphuli · Chattogram port' : 'Berth 7 · your ship alongside');
function hud(root: HTMLElement, places: Places = PLACES) {
  const alt = root.querySelector<HTMLElement>('[data-dk-alt]')!;
  const place = root.querySelector<HTMLElement>('[data-dk-place]')!;
  const bar = root.querySelector<HTMLElement>('[data-dk-bar]')!;
  const barL = root.querySelector<HTMLElement>('[data-dk-bar-l]')!;
  return (cam: Cam) => {
    alt.textContent = altText(cam.alt);
    const pl = places(cam.alt);
    if (place.textContent !== pl) place.textContent = pl;
    const pxPerM = cam.z / cam.mpp;
    const len = [10, 20, 50, 100, 200, 500, 1000].find((n) => n * pxPerM >= 38) ?? 1000;
    bar.style.width = `${(len * pxPerM).toFixed(1)}px`;
    barL.textContent = len >= 1000 ? `${len / 1000} km` : `${len} m`;
  };
}

/* brackets around a box already on the screen (css px) */
function lockRect(el: HTMLElement, r: { x: number; y: number; w: number; h: number }, a: number) {
  const w = r.w + 22, h = r.h + 22;
  el.style.transform = `translate(${(r.x - w / 2).toFixed(1)}px, ${(r.y - h / 2).toFixed(1)}px)`;
  el.style.width = `${w.toFixed(1)}px`; el.style.height = `${h.toFixed(1)}px`;
  el.style.opacity = a.toFixed(3);
  return { x: r.x, y: r.y, w, h };
}

/* brackets around a box in a photograph, sized from its size in image px */
function lockOn(el: HTMLElement, cam: Cam, st: Stack, spot: Spot & { w: number; h: number }, a: number) {
  const c = world(st, spot);
  const p = toScreen(cam, c.x, c.y);
  const k = cam.z * st.layers[spot.l].s;                    // screen px per image px of that photograph
  const ang = cam.th + st.layers[spot.l].rot;
  const w = Math.abs(spot.w * k * Math.cos(ang)) + Math.abs(spot.h * k * Math.sin(ang)) + 22;
  const h = Math.abs(spot.w * k * Math.sin(ang)) + Math.abs(spot.h * k * Math.cos(ang)) + 22;
  el.style.transform = `translate(${(p.x - w / 2).toFixed(1)}px, ${(p.y - h / 2).toFixed(1)}px)`;
  el.style.width = `${w.toFixed(1)}px`; el.style.height = `${h.toFixed(1)}px`;
  el.style.opacity = a.toFixed(3);
  return { x: p.x, y: p.y, w, h };
}

const common = (root: HTMLElement, places?: Places) => ({
  hudDraw: hud(root, places),
  cue: root.querySelector<HTMLElement>('.dk__cue'),
  animate: motion(),
});

/* ---------- 7 Touchdown ---------- */
export function initTouchdown(root: HTMLElement) {
  const { hudDraw, cue, animate } = common(root, PLACES7);
  const rows = [...root.querySelectorAll<HTMLElement>('.dk__alt li')];
  const needle = root.querySelector<HTMLElement>('.dk__needle');
  const ticker = root.querySelector<HTMLElement>('[data-dk-ticker]');
  const lock = root.querySelector<HTMLElement>('.dk__lock')!;
  const lockTag = lock.querySelector<HTMLElement>('.dk__tag')!;
  const ALT0 = Number(root.querySelector<HTMLElement>('.dk__alt')?.dataset.alt0 ?? 4000);
  const phoneTag = matchMedia('(max-width: 699px)');                   // as HeroDock's stylesheet
  const panel = root.querySelector<HTMLElement>('.dk__alt');
  let panelL = 0, panelFor = -1;                                       // the panel's left edge, measured once a size
  let near: Near | null = null;
  // 7a: the photograph the descent ends on, over the 3D (which stops drawing once the photo is fully in, after it has
  // been posed once, so the brackets know where your container is)
  let land: ReturnType<typeof landingPhoto> | null = null, posed = false;
  // 10: the photographed stack, no live 3D
  const coast = root.dataset.stack === 'coast';
  const dock = initDock(root, {
    stack: coast ? COAST : MAP7, sea: SEA7,
    live: coast ? undefined : (ctx, cam, dpr, o) => {
      const pa = land ? land.alpha(o.d, o.night) : 0;
      if (near && (pa < 1 || !posed)) { near.draw(ctx, cam, dpr, o); posed = true; }
      land?.draw(ctx, cam, dpr, o.night, pa);
    },
    turn: { desktop: 0, phone: -90 }, span: 0.86, focus: { x: 0.5, y: 0.46 }, focusPhone: { x: 0.5, y: 0.37 }, still: liteStill(),
    onFrame(cam, d, p) {
      hudDraw(cam);
      // altimeter: log scale from the top of the climb (4,000 m) to 100 m at the bottom
      const f = clamp(Math.log(ALT0 / cam.alt) / Math.log(ALT0 / 100));
      if (needle) needle.style.setProperty('--f', f.toFixed(4));
      let now = 0;
      rows.forEach((r, i) => {
        const at = Number(r.dataset.at);
        const on = cam.alt <= at * 1.04;
        if (on) now = i;
        r.classList.toggle('is-on', on);
      });
      rows.forEach((r, i) => r.classList.toggle('is-now', i === now && r.classList.contains('is-on')));
      if (ticker) {
        const t = rows[now]?.dataset.short ?? '';
        if (ticker.textContent !== t) ticker.textContent = t;
      }
      const la = animate ? smooth(0.8, 0.93, d) : 1;
      const hb = coast ? null : near?.heroBox(cam);
      const box = coast ? lockOn(lock, cam, COAST, BOX10, la) : hb ? lockRect(lock, hb, la) : null;
      if (box) {
        if (phoneTag.matches) {
          // under the brackets (the stylesheet puts it there), kept inside the screen
          const tw = lockTag.offsetWidth;
          const sx = tw > cam.W - 24 ? (cam.W - tw) / 2 : Math.min(Math.max(box.x - tw / 2, 12), cam.W - 12 - tw);
          lockTag.style.left = `${(sx - (box.x - box.w / 2)).toFixed(1)}px`; lockTag.style.right = 'auto';
        } else {
          lockTag.style.left = ''; lockTag.style.right = '';
          // to the left of the brackets when it would run under the altimeter panel (or off the screen)
          if (panelFor !== cam.W) { panelFor = cam.W; const r = panel?.getBoundingClientRect(); panelL = r && r.width ? r.left - 12 : cam.W - 96; }
          lockTag.classList.toggle('is-left', box.x + box.w / 2 + 10 + lockTag.offsetWidth > Math.min(panelL, cam.W - 96));
        }
      } else lock.style.opacity = '0';
      if (cue) cue.style.opacity = (1 - smooth(0.01, 0.06, p)).toFixed(3);
    },
  });
  if (!coast) loadNear('/images/lab/hero/map-near.json', MAP.mpp).then((n) => { near = n; dock.redraw(); }).catch(() => {});
  if (!coast && root.dataset.ending === 'photo') land = landingPhoto(MAP, 3, { day: '/images/lab/hero/land-photo.webp', night: '/images/lab/hero/land-photo-n.webp' }, () => dock.redraw());
  // one push (wheel, swipe or key) flies the whole descent, slowly; back up, faster
  glide(root, { land: 0.86, down: 6.8, up: 3.6, ready: () => dock.set() });                // round 12: 20% quicker (was 8.5 s and 4.5 s)
}

/* ---------- 8 Survey ---------- */
type Note = { el: HTMLElement; card: HTMLElement; spot: { l: number; x: number; y: number }; band: [number, number]; down: boolean; w: number; h: number };
export function initSurvey(root: HTMLElement) {
  const { hudDraw, cue, animate } = common(root);
  const notes: Note[] = [...root.querySelectorAll<HTMLElement>('.dk__note[data-spot]')].map((el) => {
    const [lo, hi] = (el.dataset.band ?? '0,99999').split(',').map(Number);
    return { el, card: el.querySelector('span')!, spot: (SPOTS as any)[el.dataset.spot!], band: [lo, hi], down: el.dataset.dir === 'down', w: 0, h: 0 };
  });
  const edge = root.querySelector<HTMLElement>('.dk__edge');
  const edgeCard = edge?.querySelector<HTMLElement>('span');
  const lock = root.querySelector<HTMLElement>('.dk__lock')!;
  const hudEl = root.querySelector<HTMLElement>('.dk__hud')!;
  const body = root.querySelector<HTMLElement>('.dk__body')!;
  // upriver, the way the river comes in from the top of the map (inland, towards Dhaka)
  const up = { x: 0.7, y: -0.71 };
  let box = { top: 0, l: 0, t: 0, r: 0, b: 0 }, measured = false;
  const measure = () => {
    box = { top: hudEl.offsetTop + hudEl.offsetHeight + 10, l: body.offsetLeft - 12, t: body.offsetTop - 12, r: body.offsetLeft + body.offsetWidth + 12, b: body.offsetTop + body.offsetHeight + 12 };
    for (const n of notes) { n.w = n.card.offsetWidth; n.h = n.card.offsetHeight; }
    measured = true;
  };
  addEventListener('resize', () => { measured = false; });
  const hitsBody = (l: number, t: number, r: number, b: number) => l < box.r && r > box.l && t < box.b && b > box.t;
  initDock(root, {
    turn: { desktop: 0, phone: -90 }, span: 0.86, focus: { x: 0.5, y: 0.46 }, focusPhone: { x: 0.5, y: 0.37 }, still: liteStill(),
    onFrame(cam, d, p) {
      hudDraw(cam);
      if (!measured) measure();
      const la = Math.log(cam.alt);
      const edgeR = cam.W - (cam.phone ? 8 : 96);                // keep clear of the lab switcher on desktop
      const placed: [number, number, number, number][] = [];
      const clash = (l: number, t: number, r: number, b: number) => placed.some(([pl, pt, pr, pb]) => l < pr + 6 && r > pl - 6 && t < pb + 6 && b > pt - 6);
      for (const n of notes) {
        const w = world(ESTUARY, n.spot);
        const s = toScreen(cam, w.x, w.y);
        // fade in and out across the edges of its altitude band (in log altitude)
        const lo = n.band[0] > 0 ? smooth(Math.log(n.band[0]), Math.log(n.band[0]) + 0.16, la) : 1;
        const hi = n.band[1] < 9e4 ? 1 - smooth(Math.log(n.band[1]) - 0.16, Math.log(n.band[1]), la) : 1;
        let a = animate ? Math.min(lo, hi) : (n.band[0] === 0 ? 1 : 0);
        // the card hangs right of its line, or left near the right edge, nudged to stay on screen; it goes above the dot
        // (below for a "down" note) unless that runs into the HUD, the words, an edge or a note already placed
        const left = s.x + n.w > edgeR && s.x - n.w > 8;
        let l = left ? s.x - n.w : s.x;
        const dx = Math.max(8 - l, 0) + Math.min(edgeR - (l + n.w), 0);
        l += dx;
        const r = l + n.w;
        const rect = (down: boolean) => { const t = down ? s.y + 52 : s.y - 52 - n.h; return [l, t, r, t + n.h] as [number, number, number, number]; };
        const fits = (down: boolean) => {
          const [, t, , b] = rect(down);
          return t > box.top && b < cam.H - 10 && !hitsBody(l, t, r, b) && (a < 0.05 || !clash(l, t, r, b));
        };
        let down = n.down;
        if (!fits(down)) down = !down;
        if (!fits(down) || s.x < 10 || s.x > cam.W - 10 || s.y < box.top || s.y > cam.H - 10) a = 0;
        if (a > 0.05) placed.push(rect(down));
        n.el.classList.toggle('is-down', down);
        n.el.classList.toggle('is-left', left);
        n.card.style.setProperty('--dx', `${dx.toFixed(1)}px`);
        n.el.style.opacity = a.toFixed(3);
        n.el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
        n.el.classList.toggle('is-on', a > 0.5);
      }
      // edge marker: where "upriver" leaves the screen, while the camera is high
      if (edge && edgeCard) {
        const c = Math.cos(cam.th), sn = Math.sin(cam.th);
        const dx = c * up.x - sn * up.y, dy = sn * up.x + c * up.y;
        const cx = cam.W / 2, cy = cam.H / 2, m = 36;
        const tx = dx > 0 ? (cam.W - 110 - cx) / dx : (m - cx) / dx;
        const ty = dy > 0 ? (box.t - 20 - cy) / dy : (box.top + 24 - cy) / dy;
        const t = Math.min(Math.abs(tx), Math.abs(ty));
        const ex = cx + dx * t, ey = cy + dy * t;
        edge.style.transform = `translate(${ex.toFixed(1)}px, ${ey.toFixed(1)}px)`;
        edge.style.setProperty('--a', `${(Math.atan2(dy, dx) / D2R + 90).toFixed(1)}deg`);
        const ew = edgeCard.offsetWidth, eLeft = ex + ew + 30 > edgeR;
        edge.classList.toggle('is-left', eLeft);
        const el0 = eLeft ? ex - 18 - ew : ex + 18;
        edgeCard.style.setProperty('--dx', `${(Math.max(8 - el0, 0) + Math.min(edgeR - (el0 + ew), 0)).toFixed(1)}px`);
        edge.style.opacity = (animate ? smooth(1250, 1500, cam.alt) : 0).toFixed(3);
      }
      lockOn(lock, cam, ESTUARY, SPOTS.box, animate ? smooth(0.8, 0.93, d) : 1);
      if (cue) cue.style.opacity = (1 - smooth(0.01, 0.06, p)).toFixed(3);
    },
  });
}

/* ---------- 9 Reveal ---------- */
export function initReveal(root: HTMLElement) {
  const { hudDraw, cue, animate } = common(root);
  const pin = root.querySelector<HTMLElement>('.dk__pin')!;
  const set = (k: string, v: number) => pin.style.setProperty(k, v.toFixed(4));
  initDock(root, {
    turn: { desktop: 90, phone: 90 }, span: 0.6, focus: { x: 0.5, y: 0.5 }, endAlt: 380, upto: 1,
    onFrame(cam, d, p) {
      hudDraw(cam);
      if (!animate) return;
      // the golden-hour view leads: its top (the sky and the horizon) is in before the tilting map's far edge comes on screen
      const tilt = smooth(0.6, 0.86, p);
      const obl = smooth(0.57, 0.8, p);
      set('--tilt', tilt);
      set('--obl', obl);
      set('--fin', smooth(0.8, 0.92, p));
      set('--push', smooth(0.86, 1, p));
      set('--hud', 1 - smooth(0.55, 0.66, p));
      if (cue) cue.style.opacity = (1 - smooth(0.01, 0.06, p)).toFixed(3);
    },
  });
}
