/*
  Waiting without stopping (round 16). When a push asks for the next scene and its pictures are not in yet, the page used
  to fly there anyway, and the ship or the sea dropped in on the way. Now the scene on show keeps moving until the next
  one is ready: the drone drifts slowly in and out, the line on screen glows and grows, and the next chapter's name comes up
  in light. As soon as the scene is ready the name opens up towards the visitor and the flight goes on from there.

  The drift and the name are transform and opacity animations (Web Animations), which the browser runs apart from the
  page's scripts: they stay smooth while the next scene is being built, which is when they are needed.
  Used by steps.ts (every step of the home page) and the hero's glide.ts.
*/
const IN = 'cubic-bezier(0.25, 0.35, 0.45, 1)', OUT = 'cubic-bezier(0.45, 0, 0.25, 1)';
const scaleOf = (el: Element) => { const s = getComputedStyle(el).scale; return s === 'none' ? '1' : s; };

/** A slow drift of el between two scales; the returned function lets it settle (at `to`) over ms. */
export const drift = (el: HTMLElement, a = 1, b = 1.05, ms = 4600) => {
  const an = el.animate([{ scale: String(a) }, { scale: String(b) }], { duration: ms, easing: IN, direction: 'alternate', iterations: Infinity });
  return (over = 700, to = a) => {
    const now = scaleOf(el);
    an.cancel();
    if (over > 0) el.animate([{ scale: now }, { scale: String(to) }], { duration: over, easing: OUT });
  };
};

let card: HTMLElement | null = null, kick: HTMLElement, name: HTMLElement;
const build = () => {
  card = document.createElement('div');
  card.className = 'nextup'; card.setAttribute('role', 'status');
  kick = document.createElement('p'); kick.className = 'nextup__k';
  name = document.createElement('p'); name.className = 'nextup__t';
  card.append(kick, name);
  document.body.append(card);
};

export interface Hold { stages?: HTMLElement[]; glow?: HTMLElement | null; next?: string }
let settle: ((ms?: number) => void)[] = [], lit: HTMLElement | null = null, timers: number[] = [], grow: Animation | null = null;

export const holdOn = (h: Hold) => {
  holdOff(0);
  settle = (h.stages ?? []).map((s) => drift(s));
  lit = h.glow ?? null;
  if (lit) {
    // a line set from the left grows from its own left edge, and no further than the screen's right one
    const left = !/center/.test(getComputedStyle(lit).textAlign), text = document.createRange();
    text.selectNodeContents(lit);
    const r = text.getBoundingClientRect(), most = left ? (innerWidth - 12 - r.left) / r.width : (innerWidth - 24) / r.width;
    lit.style.transformOrigin = left ? '0 50%' : '';
    lit.classList.add('is-holding'); settle.push(drift(lit, 1, Math.max(1, Math.min(1.06, most)), 3200));
  }
  if (!h.next) return;
  if (!card) build();
  // (a wait too short to notice gets no words)
  timers = [window.setTimeout(() => {
    kick.textContent = 'Next'; name.textContent = h.next!;
    card!.classList.add('is-on');
    grow = name.animate([{ scale: '0.94' }, { scale: '1.1' }], { duration: 7000, easing: IN, fill: 'forwards' });
  }, 260), window.setTimeout(() => { kick.textContent = 'Next · still loading'; }, 4200)];
};

/** The wait is over: everything eases back into place over ms while the flight starts. */
export const holdOff = (ms = 900) => {
  timers.forEach(clearTimeout); timers = [];
  settle.forEach((f) => f(ms)); settle = [];
  lit?.classList.remove('is-holding'); lit = null;
  if (card?.classList.contains('is-on')) {
    const now = scaleOf(name);
    grow?.cancel(); grow = null;
    card.classList.remove('is-on');
    if (ms > 0) name.animate([{ scale: now }, { scale: '1.5' }], { duration: 600, easing: 'cubic-bezier(0.4, 0, 0.8, 0.6)' });
  }
};
