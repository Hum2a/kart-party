import { parkTrack, parkTrackId } from "./kart-park.ts";
import { harbourTrack, harbourTrackId } from "./kart-harbour.ts";
import { cityTrack, cityTrackId } from "./kart-city.ts";
import { summitTrack, summitTrackId } from "./kart-summit.ts";
import { beachTrack, beachTrackId } from "./kart-beach.ts";
import { orchardTrack, orchardTrackId } from "./kart-orchard.ts";
import { pocketTrack, pocketTrackId } from "./kart-pocket.ts";
import type { PolylineTrack } from "./kart-polyline.ts";

/** Every original polyline course. The party ring is the one non-polyline track. */
export const polylineTracks: Readonly<Record<string, PolylineTrack>> = {
  [parkTrackId]: parkTrack,
  [harbourTrackId]: harbourTrack,
  [cityTrackId]: cityTrack,
  [summitTrackId]: summitTrack,
  [beachTrackId]: beachTrack,
  [orchardTrackId]: orchardTrack,
  [pocketTrackId]: pocketTrack,
};
export const polylineTrack = (
  trackId: string | undefined,
): PolylineTrack | undefined => (trackId ? polylineTracks[trackId] : undefined);

import { createKartRoute } from "./kart-route.ts";
import { indexWalls } from "./kart-driving.ts";

/**
 * Mirrored variant (#51): the same original course reflected left-right.
 * Progress, laps and records stay in centreline metres, so the rulebook is
 * unchanged; only geometry flips. Cached per track.
 */
const mirrored = new Map<string, PolylineTrack>();
export function mirroredTrack(trackId: string | undefined): PolylineTrack | undefined {
  const base = polylineTrack(trackId);
  if (!base) return undefined;
  const cached = mirrored.get(base.id);
  if (cached) return cached;
  const mx = (x: number) => -x;
  const route = createKartRoute(base.route.points.map(([x, z]) => [mx(x), z] as const));
  const walls = base.walls.map((w) => ({
    ax: mx(w.ax),
    az: w.az,
    bx: mx(w.bx),
    bz: w.bz,
  }));
  const flipRibbon = (ribbon: PolylineTrack["ribbon"]) =>
    ribbon.map((edge) => ({
      left: [mx(edge.right[0]), edge.right[1]] as const,
      right: [mx(edge.left[0]), edge.left[1]] as const,
    }));
  const track: PolylineTrack = {
    id: `${base.id}-mirror`,
    route,
    halfWidth: base.halfWidth,
    halfWidthAt: base.halfWidthAt,
    ribbon: flipRibbon(base.ribbon),
    walls,
    nearbyWalls: indexWalls(walls),
    surfaceAt: (x, z) => base.surfaceAt(mx(x), z),
    lanePoint: (along, lateral = 0) => {
      const pose = base.lanePoint(along, -lateral);
      return { x: mx(pose.x), z: pose.z, heading: Math.PI - pose.heading };
    },
    wrongWay: (x, z, vx, vz) => base.wrongWay(mx(x), z, -vx, vz),
    itemBoxes: base.itemBoxes.map((box) => ({ ...box, x: mx(box.x) })),
    course: base.course.map((feature) => ({
      ...feature,
      x: mx(feature.x),
      heading: Math.PI - feature.heading,
    })),
    branches: base.branches.map((branch) => ({
      ...branch,
      points: branch.points.map(([x, z]) => [mx(x), z] as const),
      ribbon: flipRibbon(branch.ribbon),
    })),
    narrows: base.narrows,
  };
  mirrored.set(base.id, track);
  return track;
}

/** The course a race actually runs: mirrored when the host asked for it. */
export const raceTrack = (
  trackId: string | undefined,
  mirror?: boolean,
): PolylineTrack | undefined =>
  mirror ? mirroredTrack(trackId) : polylineTrack(trackId);
