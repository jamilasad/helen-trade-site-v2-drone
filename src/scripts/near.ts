/* round 16: a scene can also be asked for, whatever its distance. The steps (steps.ts) ask for the next scene as soon as the
   one on show has all it needs, so it loads while the visitor is reading and not during the flight to it. */
const asks = new Set<{ el: Element; go: () => void }>();
export const onUrge = (el: Element, go: () => void) => { const a = { el, go }; asks.add(a); return () => { asks.delete(a); }; };
export const urge = (el: Element | null | undefined) => {
  if (el) for (const a of [...asks]) if (el.contains(a.el) || a.el.contains(el)) { asks.delete(a); a.go(); }
};
/* Loading by distance (PERFORMANCE-options.md, A1): a scene fetches its pictures only once the visitor comes within
   `screens` screens of it, so a phone on a slow connection downloads the page it is looking at first. A page opened
   or restored further down starts at once. */
export const near = (el: Element, screens = 1) => new Promise<void>((ok) => {
  const done = () => { io.disconnect(); off(); ok(); };
  const off = onUrge(el, done);
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) done(); }, { rootMargin: `${Math.round(screens * 100)}% 0px` });
  io.observe(el);
});
/* a breath between pieces of start-up work (PERFORMANCE-options.md, B4): one long task becomes many short ones, so
   scrolling stays smooth while a scene gets ready */
export const breathe = () => new Promise<void>((ok) => {
  const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o: { timeout: number }) => void }).requestIdleCallback;
  if (ric) ric(() => ok(), { timeout: 120 }); else setTimeout(ok, 16);
});
/* round 12 (speed): wait for the page to be still (no scrolling for 200 ms: the hero's descent and a step's glide both
   scroll every frame) before heavy start-up work, so it never lands mid-animation. Not if the scene is about to be seen
   (urgent), and never longer than cap ms. */
let movedAt = 0;
if (typeof window !== 'undefined') addEventListener('scroll', () => { movedAt = performance.now(); }, { passive: true });
export const calm = async (urgent: () => boolean = () => false, cap = 8000) => {
  const t0 = performance.now();
  while (!urgent() && performance.now() - movedAt < 200 && performance.now() - t0 < cap) await new Promise((ok) => setTimeout(ok, 100));
  await breathe();
};
/* round 13 (speed): a picture for WebGL, decoded in the background. Handing WebGL an <img> makes Chrome decode it again
   on the main thread (it wants the pixels un-premultiplied), and createImageBitmap(<img>) does the same; decoding the
   file's bytes (a Blob) runs on a background thread. crop: fractions [x0, y0, x1, y1] of the picture; size: the
   bitmap's px. null where the browser can't: the caller then uses the <img> as before. */
export const fileBitmap = async (im: HTMLImageElement, o: { crop?: [number, number, number, number]; size?: [number, number]; premultiply?: boolean } = {}) => {
  if (typeof createImageBitmap !== 'function' || !im.naturalWidth) return null;
  try {
    const blob = await (await fetch(im.currentSrc || im.src)).blob();
    const W = im.naturalWidth, H = im.naturalHeight;
    const opts: ImageBitmapOptions = { premultiplyAlpha: o.premultiply ? 'premultiply' : 'none', colorSpaceConversion: 'default' };
    if (o.size) { opts.resizeWidth = o.size[0]; opts.resizeHeight = o.size[1]; opts.resizeQuality = 'high'; }
    const c = o.crop;
    const bm = c ? await createImageBitmap(blob, c[0] * W, c[1] * H, (c[2] - c[0]) * W, (c[3] - c[1]) * H, opts) : await createImageBitmap(blob, opts);
    if (o.size && (bm.width !== o.size[0] || bm.height !== o.size[1])) { bm.close(); return null; }   // options not honoured
    return bm;
  } catch { return null; }
};
/* round 19 (speed): the same from the address, AVIF first (srcs in order of preference): one download and one decode, where an
   <img> followed by fileBitmap decoded every picture twice. An <img> of the last one where the browser has no bitmaps */
export const picture = async (srcs: string[], o: { premultiply?: boolean } = {}): Promise<ImageBitmap | HTMLImageElement> => {
  const opts: ImageBitmapOptions = { premultiplyAlpha: o.premultiply ? 'premultiply' : 'none', colorSpaceConversion: 'default' };
  if (typeof createImageBitmap === 'function') for (const src of srcs) {
    try {
      const r = await fetch(src);
      if (r.ok) return await createImageBitmap(await r.blob(), opts);
    } catch { /* not this one (no AVIF here, or the line dropped): the next */ }
  }
  const im = new Image(); im.src = srcs[srcs.length - 1]; await im.decode(); return im;
};
/* a picture as a CSS background: WebP, then AVIF over it where the browser knows image-set */
export const backAvif = (e: HTMLElement, webp: string) => {
  e.style.backgroundImage = `url(${webp})`;
  e.style.backgroundImage = `image-set(url(${webp.replace(/webp$/, 'avif')}) type("image/avif"), url(${webp}) type("image/webp"))`;
};
