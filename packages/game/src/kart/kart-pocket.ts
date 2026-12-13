import { createPolylineTrack, roundedCentreline } from "./kart-polyline.ts";
import { pocketTrackId } from "./kart-track-ids.ts";

/**
 * Pocket Circuit: the short sprint course (#49). A tight, cheerful loop
 * round the village green with one hairpin, one boost lane and a ramp —
 * a lap in well under a minute for quick party rounds. Original layout.
 */
export { pocketTrackId };
export const pocketRoadHalfWidth = 10;
export const pocketTrack = createPolylineTrack(
  pocketTrackId,
  roundedCentreline(
    [
      [0, 0],
      [0, -80],
      [65, -116],
      [138, -94],
      [160, -14],
      [109, 51],
      [80, 87],
      [0, 87],
    ],
    14,
  ),
  {
    halfWidth: pocketRoadHalfWidth,
    itemStations: 5,
    course: [
      { kind: "boost", at: [0, -51], lateral: 2 },
      { kind: "ramp", at: [152, -51], lateral: 0 },
      { kind: "hazard", at: [44, 87], sway: 4, swayMs: 1500, width: 2.5 },
    ],
  },
);
