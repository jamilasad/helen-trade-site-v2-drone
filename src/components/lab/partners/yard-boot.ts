/*
  Starts the partners' yard (round 16): only the one shown is set up, and only its script is downloaded.
  A page may carry the photographs next to the 3D yard, in <template data-yard-alt>; then pick.ts (or ?yard=) decides between
  them and the choice is told to the page ('helen-yard', window.__yard: the lab's switches read it). A page with one just
  starts it, and so does a page without motion (or lite), which shows a still picture either way.
*/
import { choose, type Pick, type Yard } from './pick';
const w = window as unknown as { __yard?: Pick };
const boot = async () => {
  const vz = document.querySelector<HTMLElement>('[data-vz]'), alt = document.querySelector<HTMLTemplateElement>('template[data-yard-alt]');
  if (!vz) { if (document.querySelector('[data-ys]')) await import('./stills'); return; }
  const ask = new URLSearchParams(location.search).get('yard'), forced = ask === 'old' || ask === 'new' || (ask === '2' && alt) ? (ask as Yard) : null;
  const cl = document.documentElement.classList, still = cl.contains('lite') || !cl.contains('motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  let yard: Yard = forced ?? (alt ? 'old' : 'new');
  if (alt && !still) {
    const auto = choose();
    if (!forced) yard = (await auto).yard;
    void auto.then((p) => { w.__yard = { ...p, asked: !!forced }; dispatchEvent(new CustomEvent('helen-yard', { detail: w.__yard })); });
  }
  if (yard === '2' && alt) { vz.replaceWith(alt.content); await import('./stills'); return; }
  vz.dataset.look = yard;
  // the small first view in the page is the 'old' look's; option 1 has its own
  if (yard === 'new') for (const e of vz.querySelectorAll<HTMLElement>('source, .vz__first')) for (const a of ['src', 'srcset']) { const v = e.getAttribute(a); if (v) e.setAttribute(a, v.replace('/first-old-', '/first-')); }
  await import('./visit');
};
void boot();
