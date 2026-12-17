/*
  Shared bits for the three "products we clear" lab variants (A x-ray, B doors, C dock).
  Reads `categories` from site.ts unchanged; everything visual that the data lacks lives here:
  - pack: how each category's goods travel (crate, sack, drum…), drawn in CSS by B and C.
  - xray(): the cargo as an X-ray silhouette (SVG markup) for A, coloured the way dual-energy customs scanners
    colour-code material: orange organic, green mixed/inorganic, blue metal.
*/
import { categories } from '../../../data/site';

export type Cat = (typeof categories)[number];
export type Pack = 'crate' | 'sack' | 'drum' | 'carton' | 'roll' | 'bundle' | 'coil' | 'bale';

export const pack: Record<string, Pack> = {
  machinery: 'crate', ceramic: 'sack', electrical: 'carton', chemicals: 'drum', textiles: 'roll', food: 'carton',
  feed: 'sack', wood: 'bundle', paper: 'bale', plastics: 'roll', metals: 'coil', glass: 'crate', bags: 'bale',
  medical: 'carton', vehicles: 'crate', fitout: 'crate',
};

const pad = (n: number) => String(n).padStart(2, '0');
export const boxNo = (c: Cat, i: number) => `HTIU ${c.hs.replace(/\D.*/, '').padStart(3, '0')}${pad(i + 1)}`;
export const n2 = pad;
/** Light container colours want dark stencil text (same set as Yard). */
export const light = new Set(['ceramic', 'paper', 'glass', 'medical', 'fitout', 'feed']);

/* ------------------------------------------------------------------ X-ray silhouettes
   viewBox 0 0 1000 243 (the container-side photo's ratio). Inside: x 60–940, floor y 214, roof y 30. */
type M = 'o' | 'g' | 'b';
const F = 214;
const r = (x: number, y: number, w: number, h: number, m: M, rx = 3) =>
  `<rect class="${m}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
const line = (d: string, m: M) => `<path class="${m} ln" d="${d}"/>`;
const circ = (cx: number, cy: number, rr: number, m: M) => `<circle class="${m}" cx="${cx}" cy="${cy}" r="${rr}"/>`;
const hole = (cx: number, cy: number, rr: number) => `<circle class="hole" cx="${cx}" cy="${cy}" r="${rr}"/>`;
const pallet = (x: number, w: number) => r(x, F - 9, w, 9, 'o', 1);
/** wooden crate with cross braces; contents drawn by the caller */
const crate = (x: number, w: number, h: number) =>
  r(x, F - h, w, h, 'o', 2) + line(`M${x} ${F - h}L${x + w} ${F}M${x + w} ${F - h}L${x} ${F}`, 'o');
const sack = (x: number, w: number, h: number, m: M) =>
  `<path class="${m}" d="M${x + 4} ${F}C${x - 3} ${F - h * 0.5} ${x + 2} ${F - h} ${x + w * 0.2} ${F - h}L${x + w * 0.8} ${F - h}C${x + w - 2} ${F - h} ${x + w + 3} ${F - h * 0.5} ${x + w - 4} ${F}Z"/>` +
  line(`M${x + w * 0.35} ${F - h}l-4 -9M${x + w * 0.65} ${F - h}l4 -9`, m);
const drum = (x: number, y: number, w: number, h: number, m: M) =>
  r(x, y, w, h, m, 6) + line(`M${x} ${y + h * 0.33}h${w}M${x} ${y + h * 0.66}h${w}`, m);
const cartons = (x: number, y: number, w: number, h: number, cols: number, rows: number, m: M) => {
  let s = '';
  const cw = w / cols, ch = h / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) s += r(x + i * cw + 1, y + j * ch + 1, cw - 2, ch - 2, m, 2);
  return s;
};
const capsules = (x: number, y: number, w: number, h: number, n: number, m: M) => {
  let s = '';
  const ch = h / n;
  for (let j = 0; j < n; j++) s += r(x, y + j * ch + 1, w, ch - 2, m, ch / 2);
  return s;
};
const wheel = (cx: number, cy: number, rr: number, m: M) => circ(cx, cy, rr, m) + hole(cx, cy, rr * 0.45);
const boards = (x: number, y: number, w: number, h: number, n: number, m: M) => {
  let s = r(x, y, w, h, m, 1);
  for (let j = 1; j < n; j++) s += line(`M${x} ${y + (h / n) * j}h${w}`, m);
  return s;
};
const bale = (x: number, w: number, h: number, m: M) =>
  r(x, F - h, w, h, m, 8) + line(`M${x + w * 0.3} ${F - h}v${h}M${x + w * 0.7} ${F - h}v${h}`, 'b');
const bottles = (x: number, n: number, rows: number, m: M) => {
  let s = '';
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
    const bx = x + i * 16, by = F - 9 - (j + 1) * 40;
    s += `<path class="${m}" d="M${bx + 3} ${by + 40}v-24q0-6 4-9v-7h4v7q4 3 4 9v24z"/>`;
  }
  return s;
};

const art: Record<string, string> = {
  machinery:
    crate(70, 250, 160) + capsules(95, 110, 150, 46, 1, 'b') + r(150, 158, 70, 44, 'b') + wheel(255, 180, 22, 'b') +
    pallet(345, 230) + r(355, 90, 210, 115, 'b', 4) + wheel(410, 150, 34, 'b') + wheel(500, 150, 26, 'b') + line('M370 112h180', 'b') +
    pallet(600, 330) + cartons(605, 150, 160, 55, 4, 2, 'b') + drum(790, 118, 60, 87, 'b') + drum(860, 118, 60, 87, 'b'),
  ceramic:
    pallet(68, 380) + sack(72, 120, 120, 'g') + sack(196, 120, 128, 'g') + sack(320, 120, 116, 'g') +
    pallet(470, 220) + cartons(474, 70, 210, 135, 3, 5, 'g') +
    pallet(715, 220) + `<path class="g" d="M735 205v-40h50v-25q0-30 30-30h30q30 0 30 30v25h50v40z"/>` + r(755, 120, 40, 40, 'g', 18) + drum(870, 80, 40, 40, 'g'),
  electrical:
    pallet(68, 260) + cartons(72, 60, 252, 145, 4, 4, 'b') +
    pallet(350, 260) + r(360, 95, 240, 110, 'b', 6) + line('M380 110v80M400 110v80M420 110v80M440 110v80', 'b') + r(480, 120, 100, 50, 'b') +
    wheel(705, 140, 70, 'b') + line('M705 70v140M635 140h140', 'b') + pallet(800, 140) + cartons(805, 105, 130, 100, 2, 2, 'b'),
  chemicals:
    pallet(68, 280) + drum(74, 132, 62, 73, 'g') + drum(142, 132, 62, 73, 'g') + drum(210, 132, 62, 73, 'g') + drum(278, 132, 62, 73, 'g') +
    drum(108, 56, 62, 73, 'g') + drum(176, 56, 62, 73, 'g') + drum(244, 56, 62, 73, 'g') +
    pallet(380, 200) + r(385, 75, 190, 130, 'g', 8) + line('M385 118h190M385 162h190M448 75v130M512 75v130', 'b') +
    pallet(610, 320) + sack(615, 100, 90, 'o') + sack(720, 100, 96, 'o') + sack(825, 100, 88, 'o') + sack(670, 100, 70, 'o').replace(/214/g, '124'),
  textiles:
    capsules(70, 70, 380, 144, 6, 'o') +
    pallet(480, 200) + bale(485, 190, 120, 'o') +
    pallet(710, 230) + [0, 1, 2, 3].map((i) => `<path class="o" d="M${720 + i * 54} 205l8-70h28l8 70z"/>`).join('') + cartons(715, 60, 220, 70, 3, 1, 'o'),
  food:
    pallet(68, 250) + cartons(72, 50, 242, 155, 3, 5, 'o') +
    pallet(345, 250) + bottles(352, 14, 3, 'o') +
    pallet(625, 310) + drum(632, 150, 44, 55, 'b') + drum(680, 150, 44, 55, 'b') + drum(728, 150, 44, 55, 'b') +
    drum(656, 92, 44, 55, 'b') + drum(704, 92, 44, 55, 'b') + cartons(785, 70, 145, 135, 2, 3, 'o'),
  feed:
    [0, 1, 2, 3].map((row) => capsules(68 + (row % 2) * 36, 205 - (row + 1) * 40, 840, 38, 1, 'o')).join('') +
    [0, 1, 2, 3].map((row) => line(`M${150 + (row % 2) * 36} ${205 - (row + 1) * 40}v38M${290 + (row % 2) * 36} ${205 - (row + 1) * 40}v38M${430 + (row % 2) * 36} ${205 - (row + 1) * 40}v38M${570 + (row % 2) * 36} ${205 - (row + 1) * 40}v38M${710 + (row % 2) * 36} ${205 - (row + 1) * 40}v38`, 'o')).join('') +
    pallet(68, 880),
  wood:
    pallet(68, 300) + boards(72, 100, 292, 105, 10, 'o') + pallet(395, 300) + boards(399, 75, 292, 130, 7, 'o') +
    r(725, 40, 70, 174, 'o', 2) + r(737, 60, 46, 60, 'o') + r(737, 130, 46, 60, 'o') +
    `<path class="o" d="M820 214v-80h80v80M820 154h80M832 134v-60h56v60"/>`,
  paper:
    pallet(68, 360) + bale(72, 170, 150, 'o') + bale(250, 170, 150, 'o') +
    wheel(530, 145, 68, 'o') + wheel(680, 145, 68, 'o') + pallet(770, 170) + boards(774, 110, 162, 95, 12, 'o'),
  plastics:
    capsules(70, 140, 380, 74, 3, 'g') + capsules(70, 70, 380, 70, 2, 'g') +
    wheel(530, 165, 48, 'g') + wheel(530, 72, 44, 'g') + wheel(640, 165, 48, 'g') + wheel(640, 72, 44, 'g') +
    pallet(720, 210) + cartons(725, 80, 200, 125, 3, 3, 'g'),
  metals:
    wheel(140, 150, 62, 'b') + wheel(290, 150, 62, 'b') + wheel(440, 150, 62, 'b') +
    pallet(530, 230) + capsules(535, 120, 220, 85, 6, 'b') + pallet(785, 150) + cartons(790, 105, 140, 100, 2, 3, 'b'),
  glass:
    `<path class="o" d="M80 214l90-180 90 180z"/>` +
    [0, 1, 2, 3, 4].map((i) => r(180 + i * 18, 40, 10, 170, 'g', 1)).join('') + r(300, 40, 10, 170, 'g', 1) +
    `<path class="o" d="M330 214l90-180 90 180z"/>` + [0, 1, 2, 3].map((i) => r(430 + i * 18, 40, 10, 170, 'g', 1)).join('') +
    pallet(600, 330) + cartons(605, 95, 320, 110, 4, 2, 'g'),
  bags:
    pallet(68, 420) + bale(72, 130, 140, 'o') + bale(206, 130, 160, 'o') + bale(340, 140, 130, 'o') +
    [0, 1, 2].map((i) => `<path class="o" d="M${520 + i * 100} 214v-90q0-30 40-30q40 0 40 30v90z"/>` + line(`M${535 + i * 100} 150h50`, 'b')).join('') +
    r(820, 70, 100, 144, 'o', 10) + wheel(835, 205, 9, 'b') + wheel(905, 205, 9, 'b') + line('M850 70v-30h40v30', 'b'),
  medical:
    crate(70, 240, 150) + r(110, 100, 120, 80, 'b', 4) + r(125, 112, 90, 48, 'g', 2) +
    pallet(345, 260) + cartons(350, 70, 250, 135, 4, 4, 'g') +
    pallet(640, 290) + r(650, 125, 120, 80, 'b', 6) + line('M670 145h80M670 165h80M670 185h80', 'b') + cartons(780, 105, 140, 100, 2, 2, 'g'),
  vehicles:
    wheel(150, 165, 48, 'b') + wheel(290, 186, 28, 'b') + `<path class="b" d="M105 150v-40h60v-55h70v55h70v60h-200z"/>` + line('M170 60h60', 'b') +
    wheel(450, 194, 20, 'b') + wheel(600, 194, 20, 'b') + `<path class="b" d="M420 186v-60q0-55 60-60h80q60 5 60 60v60z"/>` + line('M480 70v116M560 70v116', 'b') +
    [0, 1, 2].map((i) => wheel(800, 180 - i * 52, 34, 'b')).join('') + pallet(860, 80) + r(864, 130, 72, 75, 'b', 4),
  fitout:
    `<path class="o" d="M70 214v-80h20v40h200v-40h20v80M90 174v-20h200v20"/>` + r(70, 110, 20, 104, 'o', 2) +
    `<path class="g" d="M340 214l10-60h220l10 60z"/>` + r(350, 134, 220, 20, 'g', 10) + line('M380 214v-8M540 214v-8', 'b') +
    [0, 1].map((i) => `<path class="o" d="M${620 + i * 70} 214v-60h50v60M${620 + i * 70} 154v-60h8v60"/>`).join('') +
    pallet(770, 160) + bale(774, 152, 130, 'o'),
};

export const xray = (id: string) => art[id] ?? '';
