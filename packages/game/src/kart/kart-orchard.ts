import { createPolylineTrack, roundedCentreline } from "./kart-polyline.ts";
import { orchardTrackId } from "./kart-track-ids.ts";

/**
 * Orchard Loops: the medium technical circuit (#47). A flowing loop round
 * the orchard with a tightening spiral bend, a choice of two lines through
 * the cider press yard (alternate route) and a ramp over the irrigation
 * channel. Original layout, drawn in code.
 */
export { orchardTrackId };
export const orchardRoadHalfWidth = 11;
export const orchardTrack = createPolylineTrack(
  orchardTrackId,
  roundedCentreline(
    [
      [0, 0],
      [0, -90],
      [60, -130],
      [140, -120],
      [180, -60],
      [150, 0],
      [190, 60],
      [150, 120],
      [60, 110],
      [0, 90],
    ],
    17,
  ),
  {
    halfWidth: orchardRoadHalfWidth,
    itemStations: 7,
    course: [
      { kind: "boost", at: [0, -50], lateral: 3 },
      { kind: "ramp", at: [160, -90], lateral: 0 },
      { kind: "hazard", at: [170, 30], sway: 5, swayMs: 1400, width: 2.5 },
      { kind: "boost", at: [100, 115], lateral: -3 },
      { kind: "hazard", at: [-20, 65], sway: 5, swayMs: 1600, width: 2.5 },
    ],
    branches: [
      {
        id: "orchard-v1-press-yard",
        name: "Cider press yard",
        kind: "alternate",
        from: [150, 0],
        to: [190, 60],
        via: [[205, 25]],
        halfWidth: 6,
      },
    ],
  },
);
