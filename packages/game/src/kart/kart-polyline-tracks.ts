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
