/* Zooming is not scrolling (round 15). A pinch on a trackpad arrives as wheel events with ctrlKey, and its tail without;
   once the page is magnified, a two-finger pan or a swipe looks around in it. The page's own glides (steps.ts, the hero's
   glide.ts, svcroad.ts) ask here first and leave all of that to the browser. */
let pinchT = -1e9;
if (typeof window !== 'undefined') {
  addEventListener('wheel', (e) => { if (e.ctrlKey) pinchT = performance.now(); }, { passive: true, capture: true });
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) addEventListener(ev, () => { pinchT = performance.now(); }, { passive: true });   // Safari
  addEventListener('touchstart', (e) => { if (e.touches.length > 1) pinchT = performance.now(); }, { passive: true, capture: true });
}
/** The page is magnified by a pinch or a double tap (not the browser's Cmd +). */
export const magnified = () => (window.visualViewport?.scale ?? 1) > 1.02;
/** In a pinch, just after one, or magnified: whatever moves now is not a push. */
export const zooming = () => magnified() || performance.now() - pinchT < 350;
/** For a wheel handler: true if this event belongs to a zoom. The tail of a pinch on an unmagnified page is swallowed (it
    would scroll); the pinch itself and panning a magnified page stay the browser's. */
export const zoomWheel = (e: WheelEvent) => {
  if (!zooming()) return false;
  if (!magnified() && !e.ctrlKey && e.cancelable) e.preventDefault();
  return true;
};
