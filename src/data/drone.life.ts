/*
  Life around the journey: boats, yard machines, traffic and two gulls (sprites cut by
  scripts/drone_sprites.py from the Codex sheets art-src/drone/{boats,yard,road}.png).
  World px (10 px = 1 m), timeline t (0..160), rotation in degrees (0 = pointing right / east, -90 = north).

  Water: open sea x < 470 (full height) and the berth basin y 640..1024 west of x 2236; the berthed ship's hull covers
  y 652..913 from x ~440 to ~2030. Port road lanes: eastbound centre 513 (the hero truck), westbound centre 550.
  Countryside (x > 3730): fields north of y ~330 and south of y ~700, tree-lined verges either side of the road.
*/
export type Key = [t: number, x: number, y: number, rot: number];

export interface Actor {
  sprite: string;
  /** Length along the sprite's x axis, world px. */
  len: number;
  /** 'ground' patches lie flat under everything; 'under' sits below the ship and trucks; 'mid' just above the ship (craft
   *  working alongside it); 'over' above everything. */
  layer?: 'ground' | 'under' | 'mid' | 'over';
  /** Shadow offset (world px); omit for flat patches that carry their own shading. */
  shadow?: [number, number];
  /** Mean height above the ground (m) for the depth effect (relief displacement). */
  hgt?: number;
  /** Trail a foam wake when under way. */
  wake?: boolean;
  keys?: Key[];
  /** Before `until`, ride alongside the ship: x = ship's left edge + dx. */
  follow?: { until: number; dx: number; y: number; rot: number };
  /** Oncoming traffic: passes the hero truck at time tp, at v world px per t-unit; queues at GATE_STOP. */
  drive?: { tp: number; v: number; y: number; rot: number };
  /** Gulls: ellipse (wall-clock seconds), radius r, angular speed w (rad/s), phase. */
  orbit?: { cx: number; cy: number; r: number; w: number; ph: number };
  /** Rocking on the water (deg) and drift (px), wall clock. */
  bob?: number;
  /** Visible between these t (fades over 2 t-units at each end). */
  show?: [number, number];
  flap?: boolean;
  /** Headlights at night (moving vehicles; parked ones stay dark). */
  lights?: boolean;
}

const W_LANE = 550;
/** Inbound traffic stops here (front bumper, world x): just east of the port gate's posts. The gate's traffic island
 *  sits across the westbound lane, so nothing drives on past it; later vehicles queue behind. */
export const GATE_STOP = 3770;
const BOAT = { shadow: [4, 5] as [number, number], wake: true };

export const ACTORS: Actor[] = [
  /* ---- on the water ---- */
  { sprite: 'buoy-r', len: 26, shadow: [2, 2], hgt: 1, keys: [[0, 330, 606, 0]], bob: 6 },
  // (round 3f: the green buoy south of the berth was taken out at the user's request)
  /* port craft at true scale (10 px = 1 m) against the ~159 m feeder: two 28 m harbour tugs escort the ship in on its
     seaward side and leave once it is alongside; a 17 m pilot boat and a 9.5 m service launch in the outer water; an 11 m
     mooring launch runs the lines at the bow. No wooden country boats in the terminal basin. */
  // the berth leaves only ~110 px (11 m) of water south of the hull, too little for a 28 m tug to turn: tug-b backs
  // off astern past the stern and turns in the open water; tug-a stays on standby at the bow. A 20 px gap to the hull.
  { sprite: 'tug-b', len: 280, layer: 'mid', ...BOAT, hgt: 4, follow: { until: 22, dx: 260, y: 985, rot: 0 },
    keys: [[30, 698, 985, 0], [46, 300, 985, 0], [54, 150, 900, -60], [90, -300, 300, -80]], bob: 0.5 },
  { sprite: 'tug-a', len: 280, layer: 'mid', ...BOAT, hgt: 4, follow: { until: 22, dx: 1290, y: 985, rot: 0 }, bob: 0.5 },
  { sprite: 'mooring', len: 110, ...BOAT, hgt: 1.5, keys: [[6, 2190, 1000, -95], [18, 2150, 700, -92], [30, 2150, 700, -92], [38, 2190, 985, 95], [60, 2205, 1010, 95]], bob: 1.2 },
  // the west basin is the only water north of the hull (x < 418, quay edge east of it): both craft head out north up it,
  // a lane apart (pilot x 250, launch x 100-120) and staggered, with their wakes trailing south over open water
  { sprite: 'launch', len: 95, ...BOAT, hgt: 1.2, keys: [[0, 100, 380, -88], [40, 120, -200, -88]], bob: 1.4 },
  // the pilot boat has put the pilot aboard and heads back out, clear of the incoming hull (north of y 652)
  { sprite: 'pilot3', len: 170, ...BOAT, hgt: 2.5, keys: [[0, 250, 560, -90], [26, 250, -300, -90]], bob: 0.8 },

  /* ---- the terminal ---- */
  { sprite: 'straddle-a', lights: true, len: 100, shadow: [6, 7], hgt: 5, keys: [[0, 600, 396, 0], [58, 1940, 396, 0]] },
  { sprite: 'straddle-b', lights: true, len: 100, shadow: [6, 7], hgt: 5, keys: [[0, 2060, 456, 180], [72, 700, 456, 180]] },
  { sprite: 'reacher', lights: true, len: 110, shadow: [4, 5], hgt: 2.5, keys: [[0, 2322, 190, 90], [40, 2322, 190, 90], [62, 2322, 300, 90]] },
  { sprite: 'tt-loaded', lights: true, len: 200, shadow: [3, 4], hgt: 2, keys: [[6, 2450, W_LANE, 180], [56, 640, W_LANE, 180]] },
  { sprite: 'tt-empty', lights: true, len: 200, shadow: [3, 4], hgt: 1.6, keys: [[0, 815, 513, 0], [62, 815, 513, 0], [76, 1100, 513, 0]] },
  { sprite: 'pickup', len: 54, shadow: [2, 3], hgt: 1, keys: [[0, 2423, 732, -90]] },
  { sprite: 'pickup', len: 54, shadow: [2, 3], hgt: 1, keys: [[0, 2603, 915, 90]] },
  { sprite: 'patrol', len: 46, shadow: [2, 3], hgt: 1, keys: [[0, 3680, 622, -90]] },

  /* ---- the road: oncoming traffic, westbound lane ---- */
  { sprite: 'bus', lights: true, len: 120, shadow: [3, 4], hgt: 1.8, drive: { tp: 121, v: 150, y: W_LANE, rot: 180 }, show: [112, 132] },
  { sprite: 'cng-a', lights: true, len: 27, shadow: [2, 2], hgt: 1, drive: { tp: 126, v: 95, y: W_LANE + 2, rot: 180 }, show: [116, 140] },
  { sprite: 'van-blue', lights: true, len: 90, shadow: [3, 3], hgt: 1.6, drive: { tp: 131, v: 140, y: W_LANE, rot: 180 }, show: [121, 142] },
  { sprite: 'sedan', lights: true, len: 46, shadow: [2, 2], hgt: 0.8, drive: { tp: 135, v: 170, y: W_LANE, rot: 180 }, show: [126, 146] },
  { sprite: 'truck-red', lights: true, len: 125, shadow: [3, 3], hgt: 1.8, drive: { tp: 140, v: 130, y: W_LANE, rot: 180 }, show: [130, 152] },
  { sprite: 'suv', lights: true, len: 48, shadow: [2, 2], hgt: 0.9, drive: { tp: 145, v: 160, y: W_LANE, rot: 180 }, show: [134, 160] },
  { sprite: 'cng-b', lights: true, len: 27, shadow: [2, 2], hgt: 1, drive: { tp: 149, v: 90, y: W_LANE + 2, rot: 180 }, show: [138, 160] },
  { sprite: 'van-green', lights: true, len: 90, shadow: [3, 3], hgt: 1.6, drive: { tp: 154, v: 140, y: W_LANE, rot: 180 }, show: [143, 160] },

  /* ---- the factory: parked cars, the dock ---- */
  { sprite: 'sedan-b', len: 46, shadow: [2, 2], hgt: 0.8, keys: [[0, 6905, 658, -90]] },
  { sprite: 'hatch', len: 40, shadow: [2, 2], hgt: 0.8, keys: [[0, 6945, 660, -90]] },
  { sprite: 'suv', len: 48, shadow: [2, 2], hgt: 0.9, keys: [[0, 7025, 658, -90]] },
  { sprite: 'sedan', len: 46, shadow: [2, 2], hgt: 0.8, keys: [[0, 7145, 658, -90]] },
  { sprite: 'pickup-g', len: 54, shadow: [2, 2], hgt: 1, keys: [[0, 7305, 656, -90]] },
  { sprite: 'pallets-a', len: 60, shadow: [2, 3], hgt: 0.7, keys: [[0, 7030, 440, 0]] },
  { sprite: 'pallets-b', len: 60, shadow: [2, 3], hgt: 0.7, keys: [[0, 7460, 440, 0]] },
  { sprite: 'forklift', lights: true, len: 40, shadow: [2, 2], hgt: 1, keys: [[0, 7092, 446, 0], [146, 7092, 446, 0], [156, 7180, 446, 0]] },

  /* ---- gulls over the water and the quay (high up: strong depth, soft distant shadows) ---- */
  { sprite: 'gull-a', len: 30, layer: 'over', shadow: [60, 74], hgt: 26, orbit: { cx: 1150, cy: 470, r: 230, w: 0.5, ph: 0 }, show: [0, 70], flap: true },
  { sprite: 'gull-b', len: 27, layer: 'over', shadow: [54, 68], hgt: 22, orbit: { cx: 980, cy: 560, r: 170, w: -0.62, ph: 2 }, show: [0, 70], flap: true },
];

/** Cloud shadows drifting over the ground (day only): base position, size (world px), drift px per second. */
export const CLOUDS = [
  { x: 700, y: 180, w: 1100, h: 700, v: 7 },
  { x: 3000, y: 560, w: 1200, h: 760, v: 6 },
  { x: 5200, y: 120, w: 1000, h: 650, v: 8 },
  { x: 7000, y: 700, w: 1100, h: 700, v: 6 },
];
