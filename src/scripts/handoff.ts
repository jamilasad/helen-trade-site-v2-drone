/*
  The hand-off between the drone journey (drone.ts) and the services road (svcroad.ts), desktop only.
  After the story ends (t = T_END) the journey keeps going for TAIL time units: its panels fade, the camera drops onto
  our truck, and the truck pulls away from the factory dock and drives east (the camera following it) off the end of
  the map onto the country road, a strip laid on after the map's last tile (ROAD_START). It stops exactly where the
  services road shows it (roadFrame, X_END), with the strip's pattern in the same phase (STRIP_PHASE).
  The services section is pulled up so that its pinned frame arrives WINDOW px before the journey lets go: for that
  stretch both frames are pinned, the road fades in over the journey's final frame, and it copies the journey's live
  camera (journeyCam), so the truck never doubles even when the journey's smoothing is still catching up.
*/
import gen from '../data/drone.gen.json';

export const TAIL = 24;          // time units after T_END in all; after the drive it holds
export const ZOOM = 8;           // the drone drops onto the truck over the first ZOOM units
export const DRIVE_T = [2, 16] as const;   // the truck pulls away and drives (ease in and out) over these units
export const WINDOW = 200;       // px of scroll over which the road fades in on top of the journey

const TRUCK = gen.parts.truck;
export const TRUCK_LEN = TRUCK.world.w;
export const TRUCK_MID = TRUCK.world.w / 2 - TRUCK.seat.cx;   // the truck's centre, relative to its container seat
export const ROAD_MID = 18;                                    // road centre line, relative to the truck's lane centre
export const DOCK_X = gen.dock.cx;
export const LANE_Y = 513;

export const DRIVE = 1400;                                     // world px from the dock to where the services road takes over
export const X_END = DOCK_X + DRIVE;
export const STRIP = { src: '/images/svc-road.webp', base: '/images/svc-road', w: 1520, h: 1024 };   // country road, seamless along x, rows = world y
/** Round 12: how far the services road has driven on its own (road units), on top of the scroll's distance: it keeps
 *  rolling while the page rests. Written by svcroad.ts, read by the stations scene's copy of the road (lab/stations/road.ts). */
export const roadIdle = { d: 0 };
export const ROAD_START = 7520;                                // first copy, feathered over the end of the map's last tile
export const ROAD_COPIES = 4;
export const STRIP_LEFT = -2400;                               // the services strip's left edge (road units), see Services.astro
/** Shift of the services strip at the hand-off so its pattern continues the journey's copies exactly. */
export const STRIP_PHASE = (((STRIP_LEFT - ROAD_START + X_END) % STRIP.w) + STRIP.w) % STRIP.w;

/** The services road's working frame: zoom (css px per world unit) and the screen point of the truck's container seat. */
export function roadFrame(W: number, H: number) {
  const phone = W < 700;
  const z = Math.min((W * (phone ? 0.6 : 0.3)) / TRUCK_LEN, H / 420);
  const truckSX = phone ? W * 0.5 : W * 0.72;
  const roadSY = H * (phone ? 0.84 : 0.66);
  return { z, truckSX, roadSY, sx: truckSX - TRUCK_MID * z, sy: roadSY - ROAD_MID * z };
}

/** The journey's live camera, written every frame by drone.ts: zoom, screen point of the truck's seat, when. */
/** On the country road the sun is low in the west-north-west, as the orthophoto's trees show: shadow offsets (world px)
 *  for the truck and for its container, shared by the journey's drive-off and the services rig so the hand-off matches.
 *  cab = the tractor's roof height (m) for its walls in the journey's depth effect. */
export const ROAD_SUN = { truck: [15, 6] as const, box: [19, 7] as const, cab: 3.7 };

export const journeyCam = { z: 1, sx: 0, sy: 0, at: -1e9 };
