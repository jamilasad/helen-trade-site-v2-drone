/* Lab partners round 2: shared data for the five ideas.
   Every box is the site's own photoreal container (drone/container-600 from above, container-side, container-end),
   recoloured with a CSS filter as in Yard.astro, with the client's mark painted on it.
   ink: light logos are painted straight onto a dark box; dark and plate logos get a painted cream panel; keep logos
   (HATIL's red box) go on as they are. */
import { clients, clientsMore } from '../../../data/site';

const darkTints = [
  'hue-rotate(200deg) saturate(.9) brightness(.6)',    // deep blue
  'hue-rotate(95deg) saturate(.7) brightness(.55)',    // dark green
  'hue-rotate(-18deg) saturate(.75) brightness(.48)',  // brown
  'hue-rotate(305deg) saturate(.6) brightness(.52)',   // plum
  'saturate(0) brightness(.5)',                         // graphite
];
const anyTints = [
  'hue-rotate(178deg) saturate(.75) brightness(.9)',   // sea blue
  'hue-rotate(-28deg) saturate(1.1) brightness(.8)',   // red
  'none',                                               // amber
  'saturate(0) brightness(1.02)',                       // grey
  'hue-rotate(60deg) saturate(.6) brightness(.78)',    // olive
];

export type Box = { name: string; logo: string; ink: string; tint: string; no: string; more?: false } | { name: string; logo: ''; ink: 'more'; tint: string; no: string; more: true };

let di = 0, ai = 0;
export const boxes: Box[] = [
  ...clients.map((c, i) => ({
    name: c.name, logo: `/images/clients/${c.logo}`, ink: c.ink,
    tint: c.ink === 'light' ? darkTints[di++ % darkTints.length] : anyTints[ai++ % anyTints.length],
    no: `HTIU ${String(204100 + i * 37).padStart(6, '0')}`,
  })),
  { name: `+${clientsMore.n} more`, logo: '', ink: 'more', tint: 'none', no: 'HTIU 2026+', more: true },
];
export const more = clientsMore;
