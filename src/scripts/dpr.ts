/* Canvas resolution (PERFORMANCE-options.md, B2). Phones draw the canvas scenes at up to 1.5x the screen's pixels
   instead of 2x or 3x: about half the pixels per frame, and hard to tell apart while it moves (the photographs these
   scenes draw are mostly under 1.5x at that size anyway). Once the frame watch (Base.astro) finds the phone can't keep
   up (html.lowfps), every scene drops to 1x; onLowFps lets a scene resize itself when that happens. */
export const dprFor = (phone: boolean, max = 2) =>
  Math.min(devicePixelRatio || 1, document.documentElement.classList.contains('lowfps') ? 1 : phone ? Math.min(1.5, max) : max);
export const onLowFps = (fn: () => void) => addEventListener('helen-lowfps', fn, { once: true });
