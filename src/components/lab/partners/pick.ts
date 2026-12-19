/*
  Which yard to show (round 17: on the home page). Two are in play: 'old' (the 3D yard, "Before" in the lab) and '2' (option 2,
  photographs). 'new' (option 1, the 3D yard in clean steel) is only there when asked for. ?yard= asks for one; otherwise the connection and the device decide, once, while the visitor
  is still on the hero:
  - Option 2 looks best, starts sooner and is lighter to draw, but its pictures are the larger download (DOWNLOAD). It is
    taken when they can arrive within WAIT seconds on this connection.
  - A weaker device (under 4 GB of memory, or 4 processor cores or fewer) may wait longer for it (WAIT_WEAK): it gains
    the most from the lighter drawing.
  - Otherwise the 3D yard (259 KB). The weakest phones and 2G/3G lines never get this far: they have the still page (Base.astro, lite).
  The speed is measured on the page's own first files and kept for the visitor's next page. The browser's own figure
  (navigator.connection: Chrome, Edge, Android; not Safari or Firefox) is only the fallback: before it has seen much
  traffic it is a guess (1.6 Mbit/s on a fast line, when tried).
*/
export type Yard = 'old' | 'new' | '2';
export interface Pick { yard: Yard; asked: boolean; mbps: number | null; from: 'browser' | 'measured' | 'last visit' | 'unknown'; seconds: number | null; limit: number; weak: boolean; kb: number }

const DOWNLOAD = { wide: 805, phone: 475 }, WAIT = 2.5, WAIT_WEAK = 4, KEY = 'helen-mbps';

/** Megabits a second over the files this page has fetched so far; null until there is enough to go by. */
const measured = () => {
  const es = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((e) => e.transferSize > 4000 && e.responseEnd > 0)
    .map((e) => [e.requestStart || e.startTime, e.responseEnd, e.transferSize]).sort((a, b) => a[0] - b[0]);
  let bytes = 0, busy = 0, end = -1;
  for (const [a, b, n] of es) { bytes += n; busy += Math.max(0, b - Math.max(a, end)); end = Math.max(end, b); }
  return bytes > 60000 && busy > 0 ? (bytes * 8) / busy / 1000 : null;
};
const remember = (v: number | null) => { try { if (v) localStorage.setItem(KEY, v.toFixed(1)); else return parseFloat(localStorage.getItem(KEY) ?? '') || null; } catch { /* private mode */ } return null; };

const speed = async (): Promise<[number | null, Pick['from']]> => {
  // until the page's own files are in (the yard starts no earlier than that), the first move, or 4 s
  const t0 = performance.now();
  let v = measured(), moved = false;
  const move = () => { moved = true; };
  addEventListener('scroll', move, { passive: true, once: true });
  while (!v && !moved && document.readyState !== 'complete' && performance.now() - t0 < 4000) { await new Promise((ok) => setTimeout(ok, 100)); v = measured(); }
  removeEventListener('scroll', move);
  if (v) return [v, 'measured'];
  // nothing was downloaded (a page seen before): what it was then, or what the browser says
  const last = remember(null), nc = (navigator as Navigator & { connection?: { downlink?: number } }).connection;
  return last ? [last, 'last visit'] : nc?.downlink ? [nc.downlink, 'browser'] : [null, 'unknown'];
};

export const choose = async (): Promise<Pick> => {
  const n = navigator as Navigator & { deviceMemory?: number };
  const weak = (n.deviceMemory ?? 8) < 4 || (n.hardwareConcurrency || 8) <= 4;
  const kb = innerWidth < 700 && innerHeight > innerWidth ? DOWNLOAD.phone : DOWNLOAD.wide, limit = weak ? WAIT_WEAK : WAIT;
  const [mbps, from] = await speed();
  if (from !== 'last visit') addEventListener('load', () => setTimeout(() => remember(measured()), 2000), { once: true });
  const seconds = mbps ? (kb * 8) / 1000 / mbps : null;
  return { yard: seconds !== null && seconds <= limit ? '2' : 'old', asked: false, mbps, from, seconds, limit, weak, kb };
};
