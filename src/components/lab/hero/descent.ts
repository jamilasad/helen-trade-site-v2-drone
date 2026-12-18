/*
  Hero lab, variant 1: "Descent". One straight-down camera drops from about 2 km over the river mouth to a hundred
  metres over your ship, the same drone and HUD as the journey further down the page.

  Everything below the HUD is drawn on one 2D canvas, in WORLD px = the pixels of the Codex estuary photograph
  (descent-l0, 1536 x 1024, about 2.9 m per px):
    1. the sea: a seamless tile of the products section's sea (lab/hero/sea-tile) at two scales (waves and swell),
    2. the estuary photograph, which fades out once the camera is low enough that it would only be blurry,
    3. ships at the outer anchorage, cloud shadows, then your ship with the products section's Codex wake,
    4. clouds at their own heights, drawn with perspective so they grow and slide past as the camera falls through them.
  Canvas drawImage uses high-quality smoothing, so the 18x zoom stays clean (no aliasing on the small ships).
  The camera keeps your ship at a fixed place on screen while it zooms (a dive onto the ship), then eases it to its
  final place and turns the world so she lies along the screen as she does in the products section and the journey.
*/
import { dprFor } from '../../../scripts/dpr';
import { run, motion, clamp, smooth, mix } from './scrub';

const M_PER_PX = 2.9;
const D2R = Math.PI / 180;

/* your ship (world px): position, heading (bow towards the river mouth), sprite geometry (drone/ship-1416.webp) */
const SHIP = { x: 1000, y: 520, heading: -146 * D2R, speed: 1.0 };   // speed: world px per second (about 5.6 knots)
const SPR = { w: 1416, h: 250, stern: 9, bow: 1406, cy: 124.5 };
const SHIP_LEN_M = 157.8;
const SHIP_S = SHIP_LEN_M / M_PER_PX / (SPR.bow - SPR.stern);    // world px per sprite px
/* the Codex wake (lab/wake-1024.webp, 1024 x 683) holds the sprite box at hull [712, 450, 708, 125] of its 1536 frame,
   at half the sprite's scale: in sprite px it starts at (-1424, -900) and is 3072 x 2048 */
const WAKE = { x: -1424, y: -900, w: 3072, h: 2048 };
/* the ship's shadow sprite (drone/ship-sh.webp) is the hull plus a 5 m pad all round */
const SH_PAD = 49.7 / 1.12963;                                     // sprite px

/* the outer anchorage: six ships waiting, all swung the same way by the tide */
const ANCHORED = [
  [318, 548, 0.86], [452, 788, 1.0], [742, 566, 0.92], [858, 842, 1.08], [1262, 500, 0.8], [1318, 812, 0.95], [612, 944, 0.9],
].map(([x, y, s]) => ({ x, y, s }));
const ANCHOR_HEADING = -24 * D2R;

/* clouds (spr-clouds.webp items): world centre, width in world px, height above the sea in metres */
const CLOUD_ITEMS = [
  { x: 18.6, y: 23.4, w: 496.8, h: 328.2, sx: 7.8, sy: 9.8 },
  { x: 533.4, y: 80.4, w: 363.0, h: 247.8, sx: 222.2, sy: 33.5 },
  { x: 630.0, y: 387.6, w: 267.6, h: 183.6, sx: 262.5, sy: 161.5 },
  { x: 22.2, y: 397.8, w: 253.8, h: 179.4, sx: 9.2, sy: 165.8 },
  { x: 327.6, y: 400.2, w: 246.6, h: 171.0, sx: 136.5, sy: 166.8 },
];
const CLOUDS = [
  { i: 0, x: 870, y: 575, w: 150, alt: 760, drift: 1.2 },      // on the way down: the camera falls through it
  { i: 1, x: 1290, y: 560, w: 200, alt: 1250, drift: 1.0 },
  { i: 3, x: 420, y: 720, w: 170, alt: 980, drift: 1.4 },
  { i: 2, x: 1110, y: 720, w: 120, alt: 520, drift: 1.1 },
  { i: 4, x: 1120, y: 420, w: 110, alt: 430, drift: 1.3 },
  { i: 1, x: 260, y: 470, w: 200, alt: 1350, drift: 0.9 },
];
const CLOUD_SHEET = { w: 922, h: 614, shW: 384, shH: 256 };
/* sun low in the upper left, as on the journey: shadows fall to the lower right (world px per metre of height) */
const SUN = { x: 0.11, y: 0.14 };

const SEA_TILE = 59;            // world px per sea tile (the tile is about 170 m of water)

type Img = HTMLImageElement & { ok?: boolean };
const load = (src: string): Img => {
  const im = new Image() as Img;
  im.decoding = 'async';
  im.src = src;
  im.decode().then(() => { im.ok = true; }).catch(() => { im.ok = im.complete && im.naturalWidth > 0; });
  return im;
};

export function initDescent(root: HTMLElement) {
  const canvas = root.querySelector<HTMLCanvasElement>('.hd__canvas')!;
  const photo = root.querySelector<HTMLImageElement>('.hd__photo img')!;
  const hud = {
    place: root.querySelector<HTMLElement>('[data-hd-place]')!,
    alt: root.querySelector<HTMLElement>('[data-hd-alt]')!,
    bar: root.querySelector<HTMLElement>('[data-hd-bar]')!,
    barLabel: root.querySelector<HTMLElement>('[data-hd-bar-l]')!,
    lock: root.querySelector<HTMLElement>('.hd__lock')!,
    white: root.querySelector<HTMLElement>('.hd__white')!,
    cue: root.querySelector<HTMLElement>('.hd__cue'),
  };
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const animate = motion();

  const sea = load('/images/lab/hero/sea-tile-1024.webp');
  const ship = load('/images/drone/ship-1416.webp');
  const shipSh = load('/images/drone/ship-sh.webp');
  const wake = load('/images/lab/wake-1024.webp');
  const clouds = load('/images/drone/spr-clouds.webp');
  const cloudSh = load('/images/drone/spr-clouds-sh.webp');
  const l0 = photo as Img;
  const l0ok = () => l0.complete && l0.naturalWidth > 0;

  let W = 0, H = 0, dpr = 1, phone = false;
  let seaA: CanvasPattern | null = null, seaB: CanvasPattern | null = null;
  const resize = () => {
    W = canvas.clientWidth; H = canvas.clientHeight;
    phone = W < 700;
    dpr = dprFor(phone, 1.5);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  };
  resize();

  const ensurePatterns = () => {
    if (seaA || !sea.ok) return;
    seaA = ctx.createPattern(sea, 'repeat');
    seaB = ctx.createPattern(sea, 'repeat');
  };

  /* camera for descent fraction d (0..1) and time t */
  const camera = (d: number, t: number) => {
    const zc = Math.max(W / 1536, H / 1024);                    // the photograph covers the screen
    const shipPx = phone ? H * 0.4 : Math.min(H * 0.76, 720);     // she ends bow-up, so her length runs down the screen
    const zEnd = shipPx / (SHIP_LEN_M / M_PER_PX);
    const z0 = zc * 1.02;
    const z = Math.exp(mix(Math.log(z0), Math.log(zEnd), d));
    // she slows to a stop at the anchorage: about 115 m in all. (She used to sail on at 5.6 knots for as long as the page
    // stayed open, so after a few minutes she, and her lock-on tag, had driven up onto the town.)
    const sail = SHIP.speed * 40 * (1 - Math.exp(-t / 40));
    const sx = SHIP.x + Math.cos(SHIP.heading) * sail;
    const sy = SHIP.y + Math.sin(SHIP.heading) * sail;
    // turn the world so the ship ends bow-up (it starts only once the photograph reaches well past every screen edge)
    const thEnd = -90 * D2R - SHIP.heading;
    const th = thEnd * smooth(0.3, 0.92, d);
    // ship screen position: from where it sits in the opening frame to its final place
    const hw = W / 2 / z0, hh = H / 2 / z0;                      // the opening frame stays inside the photograph
    const start = { x: clamp(phone ? 860 : 768, hw, 1536 - hw), y: clamp(phone ? 470 : 500, hh, 1024 - hh) };
    const p0x = W / 2 + z0 * (sx - start.x), p0y = H / 2 + z0 * (sy - start.y);
    const ax = phone ? W * 0.5 : W * 0.7, ay = phone ? H * 0.33 : H * 0.53;
    const k = smooth(0.18, 0.95, d);
    const px = mix(p0x, ax, k), py = mix(p0y, ay, k);
    // world point at the screen centre that puts the ship at (px, py)
    const c = Math.cos(-th), s = Math.sin(-th);
    const ox = (px - W / 2) / z, oy = (py - H / 2) / z;
    const cx = sx - (c * ox - s * oy), cy = sy - (s * ox + c * oy);
    return { z, th, cx, cy, sx, sy, zc, zEnd };
  };

  const setWorld = (cam: ReturnType<typeof camera>) => {
    const c = Math.cos(cam.th) * cam.z * dpr, s = Math.sin(cam.th) * cam.z * dpr;
    // screen = centre + R(th) * z * (P - c)
    ctx.setTransform(c, s, -s, c, (W / 2) * dpr - (c * cam.cx - s * cam.cy), (H / 2) * dpr - (s * cam.cx + c * cam.cy));
  };
  /* world-space box that covers the screen (for the sea fill) */
  const screenBox = (cam: ReturnType<typeof camera>) => {
    const r = Math.hypot(W, H) / 2 / cam.z + 4;
    return [cam.cx - r, cam.cy - r, 2 * r, 2 * r];
  };

  const drawShipSprite = (img: Img, x: number, y: number, heading: number, scale: number, alpha = 1) => {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(heading); ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, -(SPR.stern + SPR.bow) / 2, -SPR.cy, SPR.w, SPR.h);
    ctx.restore();
  };

  /* the lock-on tag's size, and the lowest point of the HUD chip it must stay under */
  const tagEl = root.querySelector<HTMLElement>('.hd__tag')!;
  const hudEl = root.querySelector<HTMLElement>('.hd__hud')!;
  const tagBox = { w: 0, h: 0, minY: 0 };
  const measureTag = () => {
    tagBox.w = tagEl.offsetWidth; tagBox.h = tagEl.offsetHeight;
    tagBox.minY = hudEl.offsetTop + hudEl.offsetHeight + 8;
  };

  let alt = 0;
  const draw = (p: number, t: number) => {
    if (!l0ok()) return;
    ensurePatterns();
    const d = clamp(p / 0.9);                                   // hold the last tenth on the final frame
    const cam = camera(d, animate ? t : 0);
    const zr = cam.z / cam.zc;                                  // zoom relative to the opening frame
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#04454a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setWorld(cam);

    // 1. the sea (only once the photograph starts to fade)
    const photoA = 1 - smooth(2.1, 3.6, zr);
    if (photoA < 1 && seaA && seaB) {
      const [bx, by, bw, bh] = screenBox(cam);
      const m = new DOMMatrix();
      seaA.setTransform(m.scale(SEA_TILE / 1024, SEA_TILE / 1024));
      ctx.fillStyle = seaA; ctx.globalAlpha = 1;
      ctx.fillRect(bx, by, bw, bh);
      const drift = animate ? t * 0.35 : 0;
      seaB.setTransform(new DOMMatrix().translate(drift, drift * 0.4).rotate(37).scale((SEA_TILE * 3.7) / 1024));
      ctx.fillStyle = seaB; ctx.globalAlpha = 0.42;
      ctx.fillRect(bx, by, bw, bh);
      ctx.globalAlpha = 0.16; ctx.fillStyle = '#00171a';    // match the photograph's sea, a shade deeper
      ctx.fillRect(bx, by, bw, bh);
      ctx.globalAlpha = 1;
    }
    // 2. the estuary photograph
    if (photoA > 0) {
      ctx.globalAlpha = photoA;
      ctx.drawImage(l0, 0, 0, 1536, 1024);
      ctx.globalAlpha = 1;
    }
    // 3a. ships at anchor (with their soft shadows)
    if (ship.ok) {
      for (const a of ANCHORED) {
        const sc = SHIP_S * a.s;
        if (shipSh.ok) {
          ctx.save();
          ctx.translate(a.x + SUN.x * 6, a.y + SUN.y * 6); ctx.rotate(ANCHOR_HEADING); ctx.scale(sc, sc);
          ctx.globalAlpha = 0.5;
          ctx.drawImage(shipSh, -(SPR.stern + SPR.bow) / 2 - SH_PAD, -SPR.cy - SH_PAD, SPR.w + 2 * SH_PAD, SPR.h + 2 * SH_PAD);
          ctx.restore();
        }
        drawShipSprite(ship, a.x, a.y, ANCHOR_HEADING, sc);
      }
    }
    // 3b. cloud shadows on the water
    const camAlt = (Math.max(W, H) / cam.z) * M_PER_PX / 2;    // metres: half the ground span across the long side
    alt = camAlt;
    if (cloudSh.ok) {
      for (const cl of CLOUDS) {
        const it = CLOUD_ITEMS[cl.i];
        const fx = CLOUD_SHEET.shW / CLOUD_SHEET.w;
        const w = cl.w, h = (cl.w * it.h) / it.w;
        const dx = animate ? cl.drift * 90 * (1 - Math.exp(-t / 90)) : 0;   // drifts about 300 m, then holds
        const x = cl.x + dx + SUN.x * cl.alt / M_PER_PX * 0.5, y = cl.y + SUN.y * cl.alt / M_PER_PX * 0.5;
        ctx.globalAlpha = 0.32;
        ctx.drawImage(cloudSh, it.sx, it.sy, it.w * fx, it.h * fx, x - w / 2, y - h / 2, w, h);
      }
      ctx.globalAlpha = 1;
    }
    // 3c. your ship: wake, shadow, hull
    if (ship.ok) {
      ctx.save();
      ctx.translate(cam.sx, cam.sy); ctx.rotate(SHIP.heading); ctx.scale(SHIP_S, SHIP_S);
      ctx.translate(-(SPR.stern + SPR.bow) / 2, -SPR.cy);
      if (wake.ok) {
        ctx.globalAlpha = animate ? 0.82 + 0.1 * Math.sin(t * 0.8) : 0.85;
        ctx.drawImage(wake, WAKE.x, WAKE.y, WAKE.w, WAKE.h);
      }
      if (shipSh.ok) {
        ctx.globalAlpha = 0.55;
        ctx.drawImage(shipSh, -SH_PAD + 40, -SH_PAD + 52, SPR.w + 2 * SH_PAD, SPR.h + 2 * SH_PAD);
      }
      ctx.globalAlpha = 1;
      ctx.drawImage(ship, 0, 0, SPR.w, SPR.h);
      ctx.restore();
    }
    // 4. clouds, in perspective: a cloud at height h above the sea is (camAlt / (camAlt - h)) times closer
    let white = 0;
    if (clouds.ok) {
      const ccos = Math.cos(cam.th), csin = Math.sin(cam.th);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (const cl of CLOUDS) {
        const gap = camAlt - cl.alt;
        if (gap < 30) continue;
        const k = camAlt / gap;
        const zc = cam.z * k;
        const it = CLOUD_ITEMS[cl.i];
        const dx = animate ? cl.drift * 90 * (1 - Math.exp(-t / 90)) : 0;   // drifts about 300 m, then holds
        const wx = cl.x + dx - cam.cx, wy = cl.y - cam.cy;
        const sx = W / 2 + zc * (ccos * wx - csin * wy), sy = H / 2 + zc * (csin * wx + ccos * wy);
        const w = cl.w * zc, h = (cl.w * it.h / it.w) * zc;
        const a = smooth(30, 420, gap) * (1 - 0.35 * smooth(1800, 2400, camAlt));
        if (a <= 0.01) continue;
        // falling through it: whiteness when its body covers the middle of the screen
        const inside = Math.hypot(sx - W / 2, sy - H / 2) < w * 0.32;
        if (inside) white = Math.max(white, (1 - smooth(30, 260, gap)) * 0.9);
        if (sx + w / 2 < -50 || sx - w / 2 > W + 50 || sy + h / 2 < -50 || sy - h / 2 > H + 50) continue;
        ctx.save();
        ctx.translate(sx * dpr, sy * dpr); ctx.rotate(cam.th);
        ctx.globalAlpha = a;
        ctx.drawImage(clouds, it.x, it.y, it.w, it.h, (-w / 2) * dpr, (-h / 2) * dpr, w * dpr, h * dpr);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
    hud.white.style.opacity = white.toFixed(3);

    // HUD: place, altitude, scale bar
    const altR = Math.round(camAlt / (camAlt > 1000 ? 50 : camAlt > 300 ? 10 : 5)) * (camAlt > 1000 ? 50 : camAlt > 300 ? 10 : 5);
    hud.alt.textContent = altR.toLocaleString('en');
    const place = camAlt > 1100 ? 'Karnaphuli mouth · Bay of Bengal' : camAlt > 380 ? 'Outer anchorage · 6 waiting' : 'Inbound · your ship';
    if (hud.place.textContent !== place) hud.place.textContent = place;
    const nice = [10, 20, 50, 100, 200, 500, 1000];
    const pxPerM = cam.z / M_PER_PX;
    const len = nice.find((n) => n * pxPerM >= 38) ?? 1000;
    hud.bar.style.width = `${(len * pxPerM).toFixed(1)}px`;
    hud.barLabel.textContent = len >= 1000 ? `${len / 1000} km` : `${len} m`;

    // lock-on brackets around your ship (screen-space box of the rotated hull)
    const L = (SHIP_LEN_M / M_PER_PX) * cam.z, B = L * 0.17;
    const ang = cam.th + SHIP.heading;
    const sxS = W / 2 + cam.z * (Math.cos(cam.th) * (cam.sx - cam.cx) - Math.sin(cam.th) * (cam.sy - cam.cy));
    const syS = H / 2 + cam.z * (Math.sin(cam.th) * (cam.sx - cam.cx) + Math.cos(cam.th) * (cam.sy - cam.cy));
    const bw = Math.abs(L * Math.cos(ang)) + Math.abs(B * Math.sin(ang)) + 26;
    const bh = Math.abs(L * Math.sin(ang)) + Math.abs(B * Math.cos(ang)) + 26;
    const lockA = 1 - smooth(0.6, 0.8, d);
    hud.lock.style.transform = `translate(${(sxS - bw / 2).toFixed(1)}px, ${(syS - bh / 2).toFixed(1)}px)`;
    // keep the tag clear of the HUD chip and the header, and on screen: below the brackets if it would ride up under
    // them, to the left if it would run off the right edge
    if (!tagBox.w) measureTag();
    const x0 = sxS - bw / 2, y0 = syS - bh / 2;
    const left = !phone && x0 + bw + 10 + tagBox.w > W - 12;
    const tagTop = phone ? y0 - 8 - tagBox.h : y0 - 4;
    const below = tagTop < tagBox.minY;
    hud.lock.classList.toggle('is-left', left);
    hud.lock.classList.toggle('is-below', below);
    hud.lock.style.width = `${bw.toFixed(1)}px`; hud.lock.style.height = `${bh.toFixed(1)}px`;
    hud.lock.style.opacity = (animate ? lockA : 1).toFixed(3);
    if (hud.cue) hud.cue.style.opacity = (1 - smooth(0.01, 0.06, p)).toFixed(3);
    root.style.setProperty('--d', d.toFixed(4));
  };

  let lastP = 0, lastT = 0;
  const redraw = () => draw(lastP, lastT);
  const onReady = () => { root.classList.add('is-ready'); redraw(); };
  const whenAll = [l0, sea, ship].map((im) => (im.complete && im.naturalWidth ? Promise.resolve() : im.decode().catch(() => {})));
  Promise.all(whenAll).then(onReady);
  [shipSh, wake, clouds, cloudSh].forEach((im) => im.decode().then(redraw).catch(() => {}));

  addEventListener('resize', () => { resize(); seaA = seaB = null; tagBox.w = 0; redraw(); });
  addEventListener('helen-theme', redraw);

  if (!animate) {
    // still frame: the opening view with the clouds and the anchorage; no pin, no loop
    return;
  }
  run(root, (f) => { lastP = f.p; lastT = f.t; draw(f.p, f.t); }, { tau: 0.32, idle: true });
}
