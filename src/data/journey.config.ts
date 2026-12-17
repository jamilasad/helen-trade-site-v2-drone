/*
  Journey v3: every tunable number (plan section 12).
  One stitched side-view panorama (scripts/stitch_pano.py writes src/data/pano.gen.json) and a few moving parts.

  Units
  - World pixels ("wp"): the stitched panorama's own pixels. x grows right, y down. Row 0 is the top of the
    stitched picture; the synthetic sky above it has negative y (see PANO.padTop). Everything below is in wp.
  - t: the one timeline. The scroll range of the pinned section maps linearly onto 0 .. T_END.
  - Tracks are [t, value, ease?] keyframes. The ease on a keyframe shapes the segment that ARRIVES at it.
  - Scale: truck + trailer 16.5 m = 198 wp, so about 12 wp per metre. Container, spreader and the ship's own
    container slots are sized together (the ship scale makes its slot exactly one 40 ft container wide).
*/
import pano from './pano.gen.json';

export const PANO = pano;
export type Kf = [number, number, string?];

/* ---------------- timeline, scroll and camera frame ---------------- */
export const T_END = 156;
/** Card i is active for STAGE_T[i] <= t < STAGE_T[i + 1]. Five cards for six beats: gate and road share card 4. */
export const STAGE_T = [0, 22, 58, 90, 128, 156];
/** Height of the pinned section in viewport heights (the sticky frame scrolls over this minus one frame). */
export const SECTION_VH = 7;
/** Time constant (s) of the scroll smoothing: the picture eases toward the scroll position instead of tracking it. */
export const SMOOTH_TAU = 0.38;
export const PRELOAD_MARGIN = '100% 0px';
export const DECODE_TIMEOUT_MS = 4000;

export const FRAME = {
  /** Fraction of the scene height at which the lane (wheel line) sits. */
  laneFrac: 0.78,
  /** Phones: the scene band is short and wide, so the lane sits lower and the crane boom stays in frame. */
  phoneLaneFrac: 0.8,
  /** Phones: zoom factors are multiplied by this (the band is only ~380 px tall). */
  phoneF: 0.9,
  /** Desktop base zoom: this share of one tile width is visible across the scene. */
  visTiles: 0.58,
  /** Phones: css px per wp at base zoom (truck about 125 px long). */
  phoneZoom: 0.62,
};

/* ---------------- geometry of the picture ---------------- */
export const LANE_Y = 604;           // wheels touch here
export const SEA = pano.sea;         // {x, y, w, h}: the water crop the WebGL layer and wave strips cover
export const WATERLINE_Y = 578;      // ship waterline (water at the quay's front edge)
/** Quay front edge x at the ship's waterline row (from the stitched picture). */
export const QUAY_EDGE_X = 2069;

/* ---------------- scales (wp per native pixel of each cut-out) ---------------- */
export const K_TRUCK = 0.1723;       // truck-side-empty: 1152 px of body = 16.5 m
export const K_CONT = K_TRUCK * 0.7387;   // container-side and spreader-side: 1152 px of body = 12.19 m
export const K_SHIP = 1.2375;        // ship-side: its container slot (118.5 px) = one container body
export const K_TROLLEY = 0.2826;

/* ---------------- cut-outs: native sizes and landmarks ---------------- */
export const IMG = {
  ship: { w: 1600, h: 404, widths: { cinema: 1600, phone: 1100 }, src: 'ship-open' },
  truck: { w: 1200, h: 305, widths: { cinema: 800, phone: 800 }, src: 'truck-side-empty' },
  container: { w: 1200, h: 291, widths: { cinema: 800, phone: 800 }, src: 'container-side' },
  spreader: { w: 1200, h: 322, widths: { cinema: 800, phone: 800 }, src: 'spreader-side' },
  trolley: { w: 480, h: 237, widths: { cinema: 480, phone: 320 }, src: 'trolley-side' },
  wheel: { w: 512, h: 502, widths: { cinema: 256, phone: 256 }, src: 'truck-wheel' },
};

/** Truck cut-out (native px of its 1200 x 305 image). Wheel centres and radius were measured on the image. */
export const TRUCK = {
  wheelCx: [137.5, 234.5, 331.5, 780.5, 878.5, 1070.5],
  wheelCy: 256.5,
  wheelR: 40.5,
  /** Fraction of the tyre radius the sprite covers, so mudguards stay on top of the tyre edge. */
  wheelFit: 0.97,
  groundY: 297,            // wheel bottoms
  deckY: 184,              // top of the trailer frame
  bodyL: 24, bodyR: 1175,
  /** Container sits on the trailer: left end of the container body, in truck-native px. */
  seatX: 40,
};
/** Container cut-out: body spans x 24..1175, y 6..284 of 1200 x 291. */
export const CONT = { bodyL: 24, bodyT: 6, bodyW: 1152, bodyH: 278 };
/** Spreader cut-out: body x 24..1175, cone tips at y 314, cable sheaves at x 495 and 700. */
export const SPREAD = { tipY: 314, sheaves: [495, 700], topY: 7 };
/** Trolley cut-out: wheels at y 125, cab bottom at y 231. */
export const TROLLEY = { wheelY: 125, w: 480, h: 237, cableY: 206 };
/** Ship cut-out (native px of 1600 x 404): waterline row, bow at waterline, hero slot (top tier of the 7th stack). */
export const SHIP = { waterY: 372, bowX: 1512, slot: { x0: 1135, x1: 1253.5, y1: 197 } };

/* ---------------- derived positions (wp) ---------------- */
const shipW = IMG.ship.w * K_SHIP;
export const SHIP_REST_X = QUAY_EDGE_X - 14 - SHIP.bowX * K_SHIP;     // image left when moored: bow 14 wp short of the quay edge
/** The cut edge of the hull sits 2 wp under the waterline (mid-bob), where the foam line hides it. */
export const SHIP_TOP = WATERLINE_Y + 2 - SHIP.waterY * K_SHIP;
export const SHIP_START_X = -1850;
export const TRUCK_PX = { w: IMG.truck.w * K_TRUCK, h: IMG.truck.h * K_TRUCK };
export const TRUCK_TOP = LANE_Y - TRUCK.groundY * K_TRUCK;            // image top
/** Container on the ship: image left/top. Bottom of the body sits on the tier below (top of the slot's tier). */
export const CONT_PX = { w: IMG.container.w * K_CONT, h: IMG.container.h * K_CONT };
export const SHIP_CONT = {
  dx: SHIP.slot.x0 * K_SHIP - CONT.bodyL * K_CONT,
  dy: SHIP.slot.y1 * K_SHIP - (CONT.bodyT + CONT.bodyH) * K_CONT,
};
/** Container on the trailer: offset from the truck image's left, and the image top. */
export const TRAILER_SEAT = {
  dx: TRUCK.seatX * K_TRUCK - CONT.bodyL * K_CONT,
  top: LANE_Y - (TRUCK.groundY - TRUCK.deckY) * K_TRUCK - (CONT.bodyT + CONT.bodyH) * K_CONT,
};
/** The spreader image top is this far above the container image top when its cone tips touch the container. */
export const SPREAD_ABOVE = (SPREAD.tipY - CONT.bodyT) * K_CONT;
export const SPREADER_PX = { w: IMG.spreader.w * K_CONT, h: IMG.spreader.h * K_CONT };
export const TROLLEY_PX = { w: TROLLEY.w * K_TROLLEY, h: TROLLEY.h * K_TROLLEY };
/** Beam: the girder under the trolley (stitched coordinates). */
export const BOOM = { x0: 1338, x1: 2490, deckY: 179, bottomY: 213 };
export const TROLLEY_TOP = BOOM.deckY - TROLLEY.wheelY * K_TROLLEY;

const shipContTop = SHIP_TOP + SHIP_CONT.dy;                         // container image top on the ship
const slotCentre = SHIP_REST_X + ((SHIP.slot.x0 + SHIP.slot.x1) / 2) * K_SHIP;
const TRUCK_PARK_X = 2248;                                          // between the crane legs
const seatCentre = TRUCK_PARK_X + TRAILER_SEAT.dx + CONT_PX.w / 2;
const spreaderPick = shipContTop - SPREAD_ABOVE;
const spreaderSeat = TRAILER_SEAT.top - SPREAD_ABOVE;
const SPREADER_UP = 196;                                            // highest the spreader goes (clears the ship's mast)
const SPREADER_PARK = 214;                                          // resting height under the trolley

/* ---------------- tracks ---------------- */
export const TRACKS: Record<string, Kf[]> = {
  /** Camera centre (wp) and zoom factor relative to the base zoom. */
  camX: [[0, 560], [21, 1130, 'sine'], [33, 1790, 'sine'], [37, 1800], [41, 1900, 'sine'], [47, 2200, 'sine'], [58, 2200],
    [74, 3620, 'sine'], [88, 3620], [106, 4980, 'sine'], [109, 4980], [125, 6000, 'sine'], [141, 7443, 'sine'], [156, 7340, 'sine']],
  camF: [[0, 0.52], [21, 0.52], [33, 1.08, 'sine'], [58, 1.08], [66, 1.12, 'sine'], [74, 1.18], [78, 1.22, 'sine'], [88, 1.22], [94, 1.15, 'sine'],
    [110, 1.15], [124, 0.8, 'sine'], [134, 0.8], [142, 1.18, 'sine'], [156, 0.95, 'sine']],
  /** Ship image left. */
  shipX: [[0, SHIP_START_X], [3, SHIP_START_X], [21, SHIP_REST_X, 'sine']],
  /** Trolley centre x along the boom. */
  trolleyX: [[0, 1420], [20, 1420], [25, slotCentre, 'sine'], [37, slotCentre], [47, seatCentre, 'sine'], [58, seatCentre]],
  /** Spreader image top y. Cables run from the trolley down to it. */
  spreaderY: [[0, SPREADER_PARK], [25, SPREADER_PARK], [30, spreaderPick, 'sine'], [31, spreaderPick], [37, SPREADER_UP, 'sine'],
    [47, SPREADER_UP], [53, spreaderSeat, 'sine'], [54, spreaderSeat], [58, SPREADER_PARK, 'sine']],
  /** Truck image left. */
  truckX: [[0, TRUCK_PARK_X], [58, TRUCK_PARK_X], [74, 3520, 'sine'], [88, 3520], [106, 4880, 'sine'], [109, 4880], [141, 7340, 'sine']],
};
/** The container is carried by: the ship until LOCK, the spreader until RELEASE, the truck after. */
export const LOCK_T = 31;
export const RELEASE_T = 54;
/** Scan bar sweep [start, end], then the "Cleared" cue [in, out]. */
export const SCAN = { from: 76, to: 84, cueIn: 84.5, cueOut: 92 };
/** Traffic light goes green at this time (after the truck has stopped at 106). */
export const LIGHT_GREEN_T = 108;

/* ---------------- ship, bob, wake ---------------- */
export const BOB = { amp: 2.4, period: 5.4, settleFrom: 0.8 };   // wp, seconds; fades out as the ship settles at the quay
export const WAKE = { length: 360, width: 20 };

/* ---------------- sea ---------------- */
export const WAVES = {
  /** Phone strips: [top, height] inside the sea crop (wp), drift distance (wp) and period (s). */
  strips: [{ top: 14, h: 110, dx: 16, s: 11 }, { top: 110, h: 150, dx: 22, s: 8.5 }, { top: 240, h: 200, dx: 30, s: 6.5 }],
};

/* ---------------- traffic light (stitched coordinates, measured on pano-4) ---------------- */
export const LIGHT = { redX: 5111.8, redY: 513, greenX: 5112, greenY: 528.8, r: 6.6 };

/* ---------------- night: lamp glows (wp) ---------------- */
export const LAMPS: { x: number; y: number; r: number }[] = [
  { x: 2443, y: 382, r: 120 },
  { x: 3385, y: 507, r: 70 }, { x: 3508, y: 507, r: 70 }, { x: 3623, y: 507, r: 70 }, { x: 3768, y: 507, r: 70 },
  { x: 4723, y: 483, r: 70 }, { x: 4858, y: 483, r: 70 }, { x: 5003, y: 483, r: 70 },
  { x: 7136, y: 470, r: 60 }, { x: 7259, y: 470, r: 60 }, { x: 7379, y: 470, r: 60 }, { x: 7509, y: 470, r: 60 },
  { x: 7639, y: 470, r: 60 }, { x: 7754, y: 470, r: 60 }, { x: 7889, y: 470, r: 60 },
];
export const NIGHT_FILTER = 'brightness(0.44) saturate(0.78) contrast(1.06) hue-rotate(-14deg)';

export const COLORS = { cable: '#2A3136', amber: '#F0A202', red: '#E5484D', green: '#2EC27E', housing: '#0e1512' };
export const CABLE_W = 1.3;
export const SHIP_WORLD = { w: shipW };
