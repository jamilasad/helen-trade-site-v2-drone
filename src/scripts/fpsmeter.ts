/*
  ?fps: an on-screen frame meter for checking the page on a real phone (PERFORMANCE-options.md, round 2, C5). Loaded
  only with ?fps in the address (its own chunk: nothing for other visitors). Shows frames a second, the share of slow
  frames (over 25 ms: a dropped frame at 60 Hz and more) and the longest frame, for the last second and for each
  section the page has been in. Tap it to clear the tallies; long-press to hide.
*/
type Tally = { n: number; slow: number; worst: number; ms: number };

export function startFpsMeter() {
  const box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:fixed;left:8px;top:calc(var(--header-h, 64px) + 8px);z-index:2147483647;font:11px/1.35 ui-monospace,Menlo,monospace;' +
    'color:#E6F2EE;background:rgb(6 14 18 / 0.86);padding:6px 8px;border-radius:8px;pointer-events:auto;white-space:pre;' +
    'max-width:calc(100vw - 16px);box-shadow:0 2px 10px rgb(0 0 0 / 0.3);user-select:none;-webkit-user-select:none';
  document.body.appendChild(box);

  const sections = () => [...document.querySelectorAll<HTMLElement>('main section')];
  let list = sections();
  const KNOWN: Record<string, string> = { top: 'hero', 'what-we-clear': 'products', vz: 'partners', proof: 'key facts', stmt: 'statement' };
  const name = (s: HTMLElement) => {
    const k = s.id || s.classList[0] || '';
    return KNOWN[k] ?? KNOWN[s.classList[0] ?? ''] ?? (k || s.getAttribute('aria-label')?.split(' ').slice(0, 2).join(' ') || 'section');
  };
  const at = () => {
    const mid = innerHeight / 2;
    for (const s of list) { const r = s.getBoundingClientRect(); if (r.top <= mid && r.bottom > mid) return name(s); }
    return '-';
  };

  const per = new Map<string, Tally>();
  const recent: number[] = [];
  let here = at(), lastSec = performance.now(), last = performance.now(), hidden = false;
  addEventListener('scroll', () => { here = at(); }, { passive: true });
  addEventListener('resize', () => { list = sections(); here = at(); });

  const add = (k: string, dt: number) => {
    let t = per.get(k);
    if (!t) { t = { n: 0, slow: 0, worst: 0, ms: 0 }; per.set(k, t); }
    t.n++; t.ms += dt; if (dt > 25) t.slow++; if (dt > t.worst) t.worst = dt;
  };
  const pct = (a: number, b: number) => (b ? ((100 * a) / b).toFixed(1) : '0.0').padStart(5);
  const render = () => {
    const now = performance.now();
    while (recent.length && recent[0] < now - 1000) recent.shift();
    const rows = [...per.entries()].sort((a, b) => b[1].slow / b[1].n - a[1].slow / a[1].n).slice(0, 8)
      .map(([k, t]) => `${k.slice(0, 14).padEnd(14)} ${pct(t.slow, t.n)}%  ${t.worst.toFixed(0).padStart(4)}ms  ${(1000 * t.n / Math.max(1, t.ms)).toFixed(0).padStart(3)}fps`);
    box.textContent = `${recent.length.toString().padStart(3)} fps   now: ${here}\n` +
      `section        slow%  worst   avg\n${rows.join('\n')}`;
  };
  const frame = (now: number) => {
    const dt = now - last;
    last = now;
    // a hidden tab or a frame after a long pause (switching apps) is not a slow frame of the page
    if (!document.hidden && dt < 1000) { add(here, dt); recent.push(now); }
    if (now - lastSec > 500) { lastSec = now; if (!hidden) render(); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  let press = 0;
  box.addEventListener('pointerdown', () => { press = performance.now(); });
  box.addEventListener('pointerup', () => {
    if (performance.now() - press > 600) { hidden = true; box.remove(); return; }
    per.clear(); render();
  });
  (window as unknown as { __fps: () => Record<string, Tally> }).__fps = () => Object.fromEntries(per);
}
