/*
  The lorry's own lights at night, shared by the journey (drone.ts) and the services road (Services.astro), so the
  hand-off between them doesn't change a thing: red tail lights with a faint red spill on the road behind, amber
  marker lights along both sides of the trailer and three amber clearance lights on the cab roof. Drawn as one box in
  the truck's own units (its sprite box, 10 px = 1 m, rear at x 0, front bumper at the right), padded by PAD.
  The headlights are separate (.jbeams / .svr__beam).
*/
export const TRUCK_LIGHTS = { w: 167.11, h: 33.75, pad: 18 };
const { w, h, pad } = TRUCK_LIGHTS;
const red = (x: number, y: number) =>
  `radial-gradient(circle at ${x + pad}px ${y + pad}px, rgb(255 92 72) 0 1.1px, rgb(255 52 36 / 0.6) 1.8px, rgb(255 40 30 / 0.18) 3.6px, rgb(255 40 30 / 0) 6px)`;
const amber = (x: number, y: number) =>
  `radial-gradient(circle at ${x + pad}px ${y + pad}px, rgb(255 206 120) 0 0.75px, rgb(255 170 60 / 0.55) 1.3px, rgb(255 160 50 / 0.12) 2.6px, rgb(255 160 50 / 0) 3.8px)`;
export const TRUCK_LIGHTS_BG = [
  red(1.4, 4.2), red(1.4, h - 4.2),
  ...[20, 46, 72, 98].flatMap((x) => [amber(x, 0.9), amber(x, h - 0.9)]),
  ...[12.5, 16.9, 21.3].map((y) => amber(w - 6.5, y)),
  // the tail lights' glow on the road behind the trailer
  `radial-gradient(16px 21px at ${pad - 3}px ${h / 2 + pad}px, rgb(255 40 30 / 0.2), rgb(255 40 30 / 0))`,
].join(',');
