/* Loading by distance (PERFORMANCE-options.md, A1): a scene fetches its pictures only once the visitor comes within
   `screens` screens of it, so a phone on a slow connection downloads the page it is looking at first. A page opened
   or restored further down starts at once. */
export const near = (el: Element, screens = 1) => new Promise<void>((ok) => {
  const io = new IntersectionObserver((es) => {
    if (es.some((e) => e.isIntersecting)) { io.disconnect(); ok(); }
  }, { rootMargin: `${Math.round(screens * 100)}% 0px` });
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
