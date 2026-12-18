/*
  Drone journey: every tunable number. One stitched overhead map (scripts/stitch_drone.py writes drone.gen.json)
  and a few moving parts, all seen from straight above.

  Units
  - World px: the stitched map's own pixels, 10 px per metre. x grows east (right), y south (down). Map 7680 x 1024.
  - t: the one timeline. The pinned section's scroll range maps linearly onto 0 .. T_END.
  - Tracks are [t, value, ease?] keyframes; the ease on a keyframe shapes the segment that ARRIVES at it.
  - Heights (for shadows and the slight drone perspective) are in metres above the ground or water.
  - The route is the straight eastbound lane centred on LANE_Y; the truck always drives along it, heading east.
*/
import gen from './drone.gen.json';

export const GEN = gen;
export const PARTS = gen.parts;
export type Kf = [number, number, string?];

/* ---------------- timeline, scroll and camera ---------------- */
export const T_END = 160;
/** Card i is active for STAGE_T[i] <= t < STAGE_T[i + 1]. */
export const STAGE_T = [0, 22, 60, 94, 126, 160];
/** Height of the pinned section in viewport heights. */
export const SECTION_VH = 8;
/** Time constant (s) of the scroll smoothing: the picture glides toward the scroll position. */
export const SMOOTH_TAU = 0.5;
export const PRELOAD_MARGIN = '200% 0px';
export const DECODE_TIMEOUT_MS = 4000;
/** Closest zoom (css px per world px): the art is 1 px per world px, so closer would only blur it. */
export const ZMAX = { cinema: 1.35, phone: 1.15 };
/** Phones: the scene band is short, so every view span is multiplied by this (a closer drone). */
export const PHONE_SPAN = 0.72;
export const GL_DPR_MAX = 1.5;

/* ---------------- the map ---------------- */
export const LANE_Y = 513;                  // centre of the eastbound lane (the truck's route)
export const CRANE_X = 1100;                // the hero crane: the container rises and falls in a straight line at this x
export const CRANES = [
  { x: CRANE_X, trolleyY: 0 },              // hero: its trolley follows the spreader
  { x: 1640, trolleyY: 430 },               // idle neighbour, trolley parked over the apron
];
/** Ship hull edge against the quay fenders (the quay edge is y 640). */
const HULL_TOP_Y = 652;
/** Where the ship's deck starts under a lifted load (for its shadow). */
export const SHIP_EDGE_Y = HULL_TOP_Y + 6;
export const SHIP_SLOT_Y = HULL_TOP_Y - PARTS.ship.hullTop + PARTS.ship.slot.cy;
const TRUCK_FRONT = PARTS.truck.front.x - PARTS.truck.seat.cx;  // seat centre to front bumper

/** Barrier: pivot on the gate post north of the lane, the arm crosses the eastbound lane (world px). */
export const BARRIER = { x: gen.barrier.x, y: gen.barrier.y + 2, len: 47 };
/** Factory dock: the truck parks with its container centred on the dock platform. */
export const DOCK_X = gen.dock.cx;

/* ---------------- heights and shadows ---------------- */
export const HEIGHTS = { container: 2.6, onShip: 16, onTrailer: 4.1, shipDeck: 13.4 };
/** Scale per metre of height: from a drone a few hundred metres up, things that rise grow very slightly. */
export const PERSPECTIVE = 0.0025;
/** Depth from relief displacement (see dronelife.ts): k scales true optics, truck = mean truck height (m),
 *  slices = container wall layers. */
export const RELIEF = { k: 0.75, truck: 1.8, slices: 5 };
/** Shadow offset in world px: per metre of height for lifted parts, fixed for the rest. Sun low in the upper left. */
export const SHADOW = { perMetre: [1.3, 1.7] as const, ship: [7, 9] as const, truck: [3, 4] as const, crane: [62, 80] as const };

/* ---------------- tracks ---------------- */
const GATE_SEAT = BARRIER.x - 12 - TRUCK_FRONT;          // truck waits with its bumper 1.2 m short of the barrier
const SCAN_IN = 2520, SCAN_OUT = 2880;                   // container centre before and after the scanner portal
export const TRACKS: Record<string, Kf[]> = {
  /** Camera centre (world px) and vertical span (world px visible top to bottom; the zoom follows from it). */
  camX: [[0, 640], [22, 1080, 'sine'], [30, 1100, 'sine'], [58, 1100], [62, 1130, 'sine'],
    [74, SCAN_IN + 40, 'sine'], [75, SCAN_IN + 40], [85, SCAN_OUT + 40, 'sine'], [94, SCAN_OUT + 40],
    [106, GATE_SEAT + 40, 'sine'], [112, GATE_SEAT + 40], [154, DOCK_X + 30, 'sine'], [160, DOCK_X + 30]],
  camY: [[0, 600], [22, 600], [30, 610, 'sine'], [58, 600], [64, LANE_Y, 'sine'], [140, LANE_Y], [156, 470, 'sine']],
  camV: [[0, 1024], [22, 1024], [32, 760, 'sine'], [56, 760], [66, 640, 'sine'], [112, 640], [142, 1024, 'sine'],
    [148, 1024], [158, 860, 'sine']],
  /** Ship: x of the hero container slot (the ship moors with that slot under the hero crane). 'sine': she starts from
   *  rest, as the products section's berth (tugs, then alongside) leaves her, and eases in under the crane. */
  shipX: [[0, 150], [22, CRANE_X, 'sine']],
  /** Phones: the same start as desktop, so the ship the products section berths (tugs, then alongside) is still in the
   *  frame when the journey takes over (it used to start with only its bow in view at the left and sail in). */
  shipXPhone: [[0, 150], [22, CRANE_X, 'sine']],
  /** Spreader: y along the boom (world px) and height of its underside (m). */
  spreaderY: [[0, 600], [24, 600], [29, SHIP_SLOT_Y, 'sine'], [38, SHIP_SLOT_Y], [46, LANE_Y, 'sine'], [52, LANE_Y],
    [59, 600, 'sine']],
  spreaderH: [[0, 34], [29, 34], [33, HEIGHTS.onShip, 'sine'], [34, HEIGHTS.onShip], [38, 30, 'sine'], [46, 30],
    [51, HEIGHTS.onTrailer, 'sine'], [52, HEIGHTS.onTrailer], [55, 22, 'sine'], [59, 34, 'sine']],
  /** Truck: x of the container seat on the trailer. */
  truckX: [[0, CRANE_X], [61, CRANE_X], [74, SCAN_IN, 'sine'], [75, SCAN_IN], [85, SCAN_OUT, 'sine'], [94, SCAN_OUT],
    [106, GATE_SEAT, 'sine'], [111, GATE_SEAT], [154, DOCK_X, 'sine']],
  /** Barrier: 0 down, 1 up. */
  barrier: [[0, 0], [106.5, 0], [110.5, 1, 'sine']],
};
/** The container is carried by: the ship until LOCK_T, the spreader until RELEASE_T, the truck after. */
export const LOCK_T = 33.6;
export const RELEASE_T = 51.6;
/** Scanner light sweep [from, to], then the "Cleared" cue [in, out]. */
export const SCAN = { from: 76, to: 84, cueIn: 85, cueOut: 96.5 };   // round 12: the stamp stays until the truck pulls away (94)

/* ---------------- ship and sea ---------------- */
/** World px per t-unit that counts as full speed for the wake. */
export const SHIP_FULL_SPEED = 80;
/** Phone wake sprite size (world px) and the WebGL wake length. */
export const WAKE = { len: 900, wid: 420, glLen: 950 };
/** Phone ripple layers: tile size (css px of the world), drift (world px) and period (s), opacity. */
export const RIPPLES = [
  { size: 220, dx: 60, dy: 34, s: 11, o: 0.42 },
  { size: 150, dx: -48, dy: 40, s: 7.5, o: 0.32 },
];

/* ---------------- truck ---------------- */
/** Tread stripe period (world px); the stripes slide back by the distance driven. */
export const TREAD_PERIOD = 3;
/** Trolley drawn over the crane girders (world px). */
export const TROLLEY = { w: 136, h: 64 };

/* ---------------- night ---------------- */
export const HEADLIGHTS = { len: 150, wid: 64 };
/* Street lights. (x, y): the luminaire's ground point, where its glow is centred; r: glow radius.
   pole: the base of its post on the pavement; the arm reaches out from the top of the post to the luminaire over the
   road edge. The post leans with relief displacement like everything tall (drone.ts). wall: a wall pack, no post. */
export type Lamp = { x: number; y: number; r: number; pole?: [number, number]; wall?: boolean };
const posts = (x0: number, x1: number, step: number, y: number, by: number, r: number): Lamp[] =>
  Array.from({ length: Math.floor((x1 - x0) / step) + 1 }, (_, i) => ({ x: x0 + i * step, y, r, pole: [x0 + i * step, by] }));
/** Post height (m), post width and luminaire length x width (world px). */
export const LAMP_POST = { h: 9, w: 3.4, head: [8, 3.4] as const };
/** Keep lights off roofs (the tiles also have a few high-mast lights painted in, so the rows are sparse). */
const clear = (l: Lamp) => Object.values(gen.roofs).every((r) => {
  const pts = [[l.x, l.y], l.pole ?? [l.x, l.y]];
  return pts.every(([x, y]) => x < r.x - 24 || x > r.x + r.w + 24 || y < r.y - 24 || y > r.y + r.h + 24);
});
export const LAMPS: Lamp[] = [
  ...posts(560, 2180, 360, 634, 622, 46),              // quay edge
  ...posts(560, 3480, 480, 498, 476, 62),              // terminal road, north pavement
  ...posts(800, 3480, 480, 565, 586, 62),              // terminal road, south pavement (staggered)
  // no diffuse crane floods: at night the hero crane's work light is a crisp pool on your container (drone.ts .jwork)
  { x: gen.roofs.scanner.x + gen.roofs.scanner.w / 2, y: LANE_Y, r: 80 },
  { x: BARRIER.x - 60, y: 520, r: 70 },
  ...Array.from({ length: 6 }, (_, i): Lamp => ({ x: DOCK_X - 260 + i * 104, y: 424, r: 56, wall: true })),   // dock wall packs
  ...posts(DOCK_X - 330, DOCK_X + 390, 240, 565, 586, 60),   // factory road, south pavement (the dock has wall packs)
].filter(clear);
export const NIGHT_FILTER = 'brightness(0.42) saturate(0.75) contrast(1.08) hue-rotate(-12deg)';

/* ---------------- side panel ---------------- */
/** Drone readout place per stage, and the container's status line over time [t, text]. */
export const PANEL = {
  places: ['Chattogram · inbound', 'Chattogram Port · berth', 'Port · customs scanner', 'Port · exit gate', 'On the road · your gate'],
  status: [
    [0, 'On the vessel, inbound'], [22, 'Berthed under the crane'], [33.6, 'Lifted ashore'], [51.6, 'On our trailer'],
    [75, 'In the scanner'], [85, 'Cleared by customs'], [106, 'Gate out'], [114, 'On the road to you'], [152, 'Delivered at your dock'],
  ] as [number, string][],
  /** Mini-map route line from the crane to the dock (world x). */
  routeFrom: CRANE_X,
};

/* ---------------- desktop: stage text in the scene ---------------- */
/** Each card hangs on a place in the world (world px) and keeps to one side of the hero container, so it slides with
 *  the ground while that place is in its half of the frame and parks at the edge of the half otherwise.
 *  null x: screen space (the cloud card). gap: clear space around the hero (css px). */
export const CARDS = {
  margin: 24,
  gap: 36,
  at: [
    { x: 230, y: 300, side: 'left' },      // 01 on the open sea
    { x: 1640, y: 250, side: 'right' },    // 02 on the apron among the stacks
    { x: 2660, y: 240, side: 'right' },    // 03 over the customs shed
    { x: 3560, y: 860, side: 'left' },     // 04 by the gate booth
    { x: null, y: null, side: 'left' },    // 05 on a cloud
  ] as { x: number | null; y: number | null; side: 'left' | 'right' }[],
};
/** Clouds the drone climbs through on the way to the factory: [t in, t peak, t out] and the white-out at the peak. */
export const SKY = { pass: [116, 124, 132] as const, haze: 0.38, drift: [128, 160] as const };

/* ---------------- round 10: pacing helpers ---------------- */
/** Soft scroll stops (story time): where a step (or a fast flick) comes to rest, one per stage card. Round 12: 03 once
 *  the scanner has stamped the box (the cue is up, SCAN), 04 once the gate's barrier is up (barrier 106.5..110.5), 05 with
 *  the truck at the factory dock (it parks at 154): the arrival, so no separate last stop. */
export const STOPS = [6, 30, 88, 111, 156];
/** Autoplay ("Play the journey"): story units per second, and the pause at each stop. */
export const PLAY = { rate: 5, hold: 1.3 };
/** Fly-past: crossing the whole journey faster than this (s) offers the replay pill. */
export const FLYPAST_S = 3.2;
/** The elapsed-time readout (ILLUSTRATIVE until Helen confirms): [story t, minutes since the ship arrived]. */
export const CLOCK: [number, number][] = [
  [0, 370], [22, 570], [51.6, 840], [60, 1440 + 600], [75, 2 * 1440 + 660], [85, 2 * 1440 + 940],
  [106, 2 * 1440 + 1100], [114, 3 * 1440 + 420], [152, 3 * 1440 + 810], [160, 3 * 1440 + 820],
];
