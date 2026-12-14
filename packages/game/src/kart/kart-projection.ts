import { raceTrack } from "./kart-polyline-tracks.ts";
import { legacyKartItem, ringItemBoxes } from "./kart-powers.ts";
import {
  kartLimitMs,
  kartRaceSchema,
  kartTrackId,
  type KartRaceView,
} from "./kart-race-schema.ts";
import { allowedKartItems } from "./kart-item-rules.ts";
import { kartRaceRecap } from "./kart-recap.ts";
import {
  kartContactPresentation,
  kartFinishPresentation,
  kartItemsPresentation,
} from "./kart-events.ts";
import { slipstreamPhase } from "./kart-slipstream.ts";
import { kartSpectatorView } from "./kart-spectator.ts";
import { createDrivingBody, drivingDriftLevel } from "./kart-driving.ts";
import type { KartRace } from "./kart-race-state.ts";
import { kartStandings } from "./kart-settle.ts";

function round(value: number, places: number): number {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
}

export function projectKartRace(
  race: KartRace,
  selfPlayerId: string | null,
  points: number,
): KartRaceView {
  const originalFinish = kartFinishPresentation(race);
  const recap = race.ended ? kartRaceRecap(race) : undefined;
  const selfDriver = selfPlayerId
    ? race.drivers.find((d) => d.playerId === selfPlayerId && !d.cpu)
    : undefined;
  const finish =
    originalFinish?.version === 1 && recap
      ? { ...originalFinish, recap }
      : originalFinish;
  return kartRaceSchema.parse({
    raceId: race.raceId,
    courseEnabled: race.courseEnabled ?? false,
    ...(race.opponentsEnabled ? { opponentsEnabled: true } : {}),
    ...(race.settings && Object.keys(race.settings).length > 0
      ? { settings: race.settings }
      : {}),
    ...(race.effectsEnabled !== undefined
      ? { effectsEnabled: race.effectsEnabled }
      : {}),
    ...(race.look !== undefined ? { look: race.look } : {}),
    ...(race.speedClass ? { speedClass: race.speedClass } : {}),
    ...(race.mirror ? { mirror: true as const } : {}),
    ...(race.weather ? { weather: race.weather } : {}),
    ...(race.bumping === false ? { bumping: false as const } : {}),
    ...(race.stageMode
      ? {
          spectator: {
            ...kartSpectatorView(race.stageMode, race.drivers, race.elapsedMs),
            revision: race.stageRevision ?? 0,
          },
        }
      : {}),
    presentation: kartItemsPresentation(
      race,
      selfPlayerId,
      kartContactPresentation(race, selfPlayerId, finish),
    ),
    trackId: race.trackId ?? kartTrackId,
    timeLimitMs: race.timeLimitMs ?? kartLimitMs,
    ...(race.laps && race.laps > 1 ? { laps: race.laps } : {}),
    elapsedMs: race.elapsedMs,
    ended: race.ended,
    selfPlayerId,
    // An exact per-seat anchor lets the client predict the driver's drawing.
    ...(race.checkpointRevision !== undefined && selfDriver
      ? {
          rollback: {
            revision: race.checkpointRevision ?? 0,
            appliedSequence: selfDriver.sequence,
            recovery: selfDriver.lap?.recoveries ?? 0,
            body:
              selfDriver.physics ??
              createDrivingBody(selfDriver.x, selfDriver.z, selfDriver.heading),
            lap: {
              angle: selfDriver.angle,
              distance: selfDriver.distance,
              checkpoint: selfDriver.checkpoint,
              done: selfDriver.lapsDone ?? 0,
              splits: selfDriver.lapTimes ?? [],
            },
            input: selfDriver.input,
          },
        }
      : {}),
    participantCount: race.drivers.length,
    inputCursor: selfPlayerId
      ? Math.max(
          0,
          race.drivers.find((d) => d.playerId === selfPlayerId)?.sequence ?? 0,
        )
      : null,
    ...(race.powerUpVersion
      ? {
          powers: {
            selfItem: legacyKartItem(
              race.drivers.find((d) => d.playerId === selfPlayerId)?.power?.item,
            ),
            boxes: (
              raceTrack(race.trackId, race.mirror)?.itemBoxes ?? ringItemBoxes
            ).map((box) => ({
              ...box,
              available:
                race.itemsWorld?.spawning !== false &&
                allowedKartItems(race.itemRules).length > 0 &&
                (race.drivers.find((d) => d.playerId === selfPlayerId)?.power
                  ?.cooldowns[box.id] ?? 0) <= race.elapsedMs,
            })),
            oils: race.oils ?? [],
            effects: race.drivers.map((d) => ({
              playerId: d.playerId,
              shieldMs: Math.max(0, (d.power?.shieldUntil ?? 0) - race.elapsedMs),
              slowedMs: Math.max(0, (d.power?.slowedUntil ?? 0) - race.elapsedMs),
              turboMs: Math.max(0, (d.power?.turboUntil ?? 0) - race.elapsedMs),
            })),
          },
        }
      : {}),
    participants: race.drivers.map(
      ({
        playerId,
        name,
        number,
        gridPosition,
        x,
        z,
        heading,
        speed,
        progress,
        checkpoint,
        status,
        dnfReason,
        lapTimeMs,
        driftMs,
        boostMs,
        wasDrifting,
        turn,
        physics,
        lapsDone,
        lapTimes,
        draftMs,
        slipstreamMs,
        cpu,
        launch,
      }) => ({
        playerId,
        name,
        ...(cpu ? { cpu: true as const } : {}),
        // Only for the opening seconds, so frames stay small for the rest of the race.
        ...((launch === "perfect" || launch === "good") && race.elapsedMs < 4000
          ? { launch }
          : {}),
        number,
        ...(gridPosition ? { gridPosition } : {}),
        // Millimetre and milliradian precision is far below what a screen shows,
        // and keeps an 80-kart frame small.
        x: round(x, 3),
        z: round(z, 3),
        heading: round(heading, 3),
        speed: round(speed, 3),
        turnRate: round(Math.max(-10, Math.min(10, physics?.turn ?? turn)), 3),
        ...(physics?.contact ? { contact: true } : {}),
        progress,
        checkpoint,
        status,
        ...(dnfReason ? { dnfReason } : {}),
        lapTimeMs,
        ...(race.laps && race.laps > 1
          ? {
              lap: Math.min(race.laps, (lapsDone ?? 0) + 1),
              ...(lapTimes?.length ? { lapsMs: lapTimes } : {}),
            }
          : {}),
        ...(status === "RACING" &&
        slipstreamPhase({
          draftMs: draftMs ?? 0,
          slipstreamMs: slipstreamMs ?? 0,
        })
          ? {
              slipstream: slipstreamPhase({
                draftMs: draftMs ?? 0,
                slipstreamMs: slipstreamMs ?? 0,
              }),
            }
          : {}),
        driftCharge: status === "RACING" ? Math.min(1, driftMs / 700) : 0,
        driftChargeMs: status === "RACING" ? Math.min(2400, driftMs) : 0,
        boostRemainingMs: status === "RACING" ? Math.floor(boostMs) : 0,
        drifting: status === "RACING" && wasDrifting,
        driftLevel: status === "RACING" ? drivingDriftLevel(driftMs) : 0,
        boostLevel: status === "RACING" && boostMs > 0 ? physics?.boostLevel || 1 : 0,
        height: round(physics?.height ?? 0, 3),
        wrongWay:
          status === "RACING" &&
          (raceTrack(race.trackId, race.mirror)?.wrongWay ?? wrongWayVelocity)(
            x,
            z,
            physics?.vx ?? Math.cos(heading) * speed,
            physics?.vz ?? Math.sin(heading) * speed,
          ),
      }),
    ),
    leaderboard: kartStandings(race, race.ended ? points : 0),
  });
}

function wrongWayVelocity(x: number, z: number, vx: number, vz: number): boolean {
  const speed = Math.hypot(vx, vz);
  return (
    speed > 0.5 && (-z * vx + x * vz) / (Math.max(1, Math.hypot(x, z)) * speed) < -0.25
  );
}
