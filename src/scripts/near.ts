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
