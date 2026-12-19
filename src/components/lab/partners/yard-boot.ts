/*
  Starts the partners' yard (round 16): only the one shown is set up, and only its script is downloaded.
  A page may carry option 2 next to option 1, in <template data-yard-alt>; then pick.ts (or ?yard=) decides between them and
  the choice is told to the page ('helen-yard', window.__yard: the lab's switches read it). A page with one just starts it.
*/
import { choose, type Pick, type Yard } from './pick';
const w = window as unknown as { __yard?: Pick };
const boot = async () => {
  const vz = document.querySelector<HTMLElement>('[data-vz]'), alt = document.querySelector<HTMLTemplateElement>('template[data-yard-alt]');
  if (!vz) { if (document.querySelector('[data-ys]')) await import('./stills'); return; }
  const ask = new URLSearchParams(location.search).get('yard'), forced = ask === 'old' || ask === 'new' || (ask === '2' && alt) ? (ask as Yard) : null;
  let yard: Yard = forced ?? 'new';
  if (alt) {
    const auto = choose();
    if (!forced) yard = (await auto).yard;
    void auto.then((p) => { w.__yard = { ...p, asked: !!forced }; dispatchEvent(new CustomEvent('helen-yard', { detail: w.__yard })); });
  }
  if (yard === '2' && alt) { vz.replaceWith(alt.content); await import('./stills'); return; }
  vz.dataset.look = yard;
  await import('./visit');
};
void boot();
