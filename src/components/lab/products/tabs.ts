/*
  A small ARIA tablist with a roving tabindex, shared by the three lab variants.
  Markup: [role=tablist] > [role=tab][aria-controls], each panel [role=tabpanel][id].
  Arrow keys (both axes), Home and End move focus and select; Enter/Space/click select.
  Without JS every panel stays visible (the server renders them all), so nothing is lost.
*/
export function tabs(root: HTMLElement, onSelect: (i: number, how: 'init' | 'user') => void) {
  const list = root.querySelector<HTMLElement>('[role=tablist]')!;
  const tabEls = [...list.querySelectorAll<HTMLElement>('[role=tab]')];
  const panels = tabEls.map((t) => document.getElementById(t.getAttribute('aria-controls')!)!);
  let cur = -1;
  const select = (i: number, how: 'init' | 'user' = 'user', focus = false) => {
    i = (i + tabEls.length) % tabEls.length;
    tabEls.forEach((t, j) => {
      t.setAttribute('aria-selected', String(i === j));
      t.tabIndex = i === j ? 0 : -1;
    });
    panels.forEach((p, j) => { p.hidden = i !== j; });
    if (focus) tabEls[i].focus();
    // keep the chosen tab visible in a sideways-scrolling strip without moving the page (list is position:relative)
    if (list.scrollWidth > list.clientWidth + 2) {
      const t = tabEls[i];
      list.scrollTo({ left: t.offsetLeft - list.clientWidth / 2 + t.offsetWidth / 2, behavior: how === 'init' || !motionOn() ? 'auto' : 'smooth' });
    }
    if (i !== cur || how === 'user') { cur = i; onSelect(i, how); }
  };
  tabEls.forEach((t, i) => t.addEventListener('click', () => select(i)));
  list.addEventListener('keydown', (e) => {
    const i = tabEls.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    const k = e.key;
    let n = -1;
    if (k === 'ArrowRight' || k === 'ArrowDown') n = i + 1;
    else if (k === 'ArrowLeft' || k === 'ArrowUp') n = i - 1;
    else if (k === 'Home') n = 0;
    else if (k === 'End') n = tabEls.length - 1;
    if (n === -1) return;
    e.preventDefault();
    select(n, 'user', true);
  });
  root.classList.add('is-js');
  return { select, get cur() { return cur; }, count: tabEls.length };
}

export const motionOn = () =>
  document.documentElement.classList.contains('motion') && !matchMedia('(prefers-reduced-motion: reduce)').matches;

export const wait = (ms: number, sig: { id: number }, id: number) =>
  new Promise<boolean>((res) => setTimeout(() => res(sig.id === id), ms));
