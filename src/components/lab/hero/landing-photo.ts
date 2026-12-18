/*
  Hero lab 7a: the descent ends on a photograph. The live 3D terminal (berth.ts) dissolves into a photo of the same
  view as the crane finishes, and the drone hovers over the photo from then on.
  The photo is Codex's edit of a render of the landing (art-src/lab/hero/map/landing/: the render, the prompts, the
  outputs). The render is the closest map layer's own 1536 x 1024 px, seen with the desktop landing camera's
  perspective, so the photo is drawn as one more layer of the map, pixel for pixel over that one: it lines up at
  every screen size, and on phones it turns with the camera. The files carry 12 px of repeated edge, so the hover never
  shows the 3D at a corner. By day and by night (dark theme); only the one for the page's light loads, after the first
  paint, and the other on a theme switch. Until it is in, the 3D carries on.
*/
import type { Cam, Stack } from './dock';
import { smooth, motion } from './scrub';

const PAD = 12;
type Img = HTMLImageElement & { ok?: boolean; at?: number };

export function landingPhoto(st: Stack, layer: number, src: { day: string; night: string }, redraw: () => void) {
  const L = st.layers[layer];
  const animate = motion();
  const imgs: { day?: Img; night?: Img } = {};
  const get = (k: 'day' | 'night') => {
    let im = imgs[k];
    if (im) return im;
    im = imgs[k] = new Image() as Img;
    im.decoding = 'async';
    (im as any).fetchPriority = 'low';
    im.src = src[k];
    im.decode().then(() => { im!.ok = true; im!.at = performance.now(); redraw(); }).catch(() => {});
    return im;
  };
  get(document.documentElement.dataset.theme === 'dark' ? 'night' : 'day');
  addEventListener('helen-theme', () => get(document.documentElement.dataset.theme === 'dark' ? 'night' : 'day'));

  /* how much of the photo is in at descent fraction d: it dissolves in as the crane's trolley runs back to the ship,
     its last move (the photo is that final pose); one that arrives late fades in over 0.7 s */
  const alpha = (d: number, night: boolean) => {
    const im = get(night ? 'night' : 'day');
    if (!im.ok) return 0;
    const a = animate ? smooth(0.94, 1, d) : 1;
    return animate ? a * smooth(0, 700, performance.now() - (im.at ?? 0)) : a;
  };

  /* draw it over the map in world space (the canvas's own transform for the camera), at alpha a */
  const draw = (ctx: CanvasRenderingContext2D, cam: Cam, dpr: number, night: boolean, a: number) => {
    const im = imgs[night ? 'night' : 'day'];
    if (!im?.ok || a <= 0.003) return;
    const c = Math.cos(cam.th) * cam.z * dpr, s = Math.sin(cam.th) * cam.z * dpr;
    ctx.save();
    ctx.setTransform(c, s, -s, c, (cam.W / 2) * dpr - (c * cam.cx - s * cam.cy), (cam.H / 2) * dpr - (s * cam.cx + c * cam.cy));
    ctx.translate(L.x, L.y); ctx.rotate(L.rot); ctx.scale(L.s, L.s);
    ctx.globalAlpha = a;
    ctx.drawImage(im, -PAD, -PAD, L.w + 2 * PAD, L.h + 2 * PAD);
    ctx.restore();
  };
  return { alpha, draw };
}
