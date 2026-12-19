/* Round 15, to compare the partners' yards: with ?yard in the address, a small bar in the yard's stage switches between
   the three (old: the first 3D look; new: option 1; 2: option 2, on /option-2/) and comes back to the same stop. */
export type Named = { n: string; y: number };
const KEY = 'yard-at';
export const compareBar = (stage: HTMLElement, here: 'old' | 'new' | '2', stops: () => Named[], jump: () => void, ready: () => boolean) => {
  if (!new URLSearchParams(location.search).has('yard')) return;
  const base = location.pathname.replace(/option-2\/?$/, '');
  const bar = document.createElement('nav');
  bar.className = 'yardcmp'; bar.setAttribute('aria-label', 'Compare the yards');
  for (const [k, label, href] of [['old', 'Before', `${base}?yard=old`], ['new', 'Option 1', `${base}?yard=new`], ['2', 'Option 2', `${base}option-2/?yard=2`]]) {
    const a = document.createElement('a');
    a.href = href; a.textContent = label;
    if (k === here) a.setAttribute('aria-current', 'true');
    a.addEventListener('click', () => {
      const near = stops().reduce((b, s) => (Math.abs(s.y - scrollY) < Math.abs(b.y - scrollY) ? s : b));
      try { sessionStorage.setItem(KEY, near.n); } catch { /* private mode: from the top */ }
    });
    bar.append(a);
  }
  stage.append(bar);
  let at: string | null = null;
  try { at = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); } catch { /* none */ }
  if (!at) return;
  const go = () => {
    if (!ready()) { setTimeout(go, 120); return; }
    const l = stops(), s = l.find((v) => v.n === at) ?? l.find((v) => v.n[0] === at![0]) ?? l[0];
    scrollTo({ top: s.y, behavior: 'instant' }); requestAnimationFrame(jump);
  };
  if (document.readyState === 'complete') setTimeout(go, 200); else addEventListener('load', () => setTimeout(go, 200), { once: true });
};
