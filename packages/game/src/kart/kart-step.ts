import { raceTrack } from "./kart-polyline-tracks.ts";
import { bodyProfile } from "./kart-bodies.ts";
import type { PolylineTrack } from "./kart-polyline.ts";
import { ringCourse } from "./kart-course.ts";
import {
  createKartPowers,
  powerDrivingBody,
  ringItemBoxes,
  stepKartPowers,
  type OilSlick,
} from "./kart-powers.ts";
import { kartNeutral, kartTrackId, type KartTrackId } from "./kart-race-schema.ts";
import { allowedKartItems } from "./kart-item-rules.ts";
import { noteKartItemEvent } from "./kart-projectiles.ts";
import { advanceKartLap } from "./kart-laps.ts";
import { appendKartContactHistory } from "./kart-contacts.ts";
import { slipstreamTuning, stepSlipstream } from "./kart-slipstream.ts";
import { cpuShouldUseItem, kartCpuInput } from "./kart-cpu.ts";
import {
  classProfile,
  clearOfWalls,
  createDrivingBody,
  indexWalls,
  kartSpeedFactor,
  ringDriving,
  soloDriving,
  stepDriving,
  surfaceSlowdown,
} from "./kart-driving.ts";
import { nearbyRingWalls, type Driver, type KartRace } from "./kart-race-state.ts";
import { applyUsePower } from "./kart-race-items.ts";
import { kartStanding } from "./kart-settle.ts";

export function advanceDriver(
  driver: Driver,
  from: number,
  target: number,
  version?: "arcade-v2",
  oils?: readonly OilSlick[],
  courseEnabled = false,
  trackId: KartTrackId = kartTrackId,
  race?: KartRace,
): void {
  const step = version ? 20 : 50;
  for (let t = from; t < target && driver.status === "RACING"; t += step) {
    const ms = Math.min(step, target - t);
    stepDriver(driver, t + ms, ms, version, oils, courseEnabled, trackId, race);
  }
}

const tau = 2 * Math.PI;
const damp = (a: number, b: number, rate: number, dt: number) =>
  b + (a - b) * Math.exp(-rate * dt);

/** Speed damping, turn damping and release-to-boost adapted from an MIT-licensed
 * open-source kart controller, retuned for these courses. See THIRD_PARTY_NOTICES.md.
 */
function stepDriver(
  d: Driver,
  elapsed: number,
  ms: number,
  version?: "arcade-v2",
  oils?: readonly OilSlick[],
  courseEnabled = false,
  trackId: KartTrackId = kartTrackId,
  race?: KartRace,
): void {
  const dt = ms / 1000;
  const track = raceTrack(trackId, race?.mirror);
  const polyline = Boolean(track);
  const profile = bodyProfile(
    classProfile(polyline ? soloDriving : ringDriving, race?.speedClass),
    d.body,
    race?.weather,
  );
  const nearbyWalls = track?.nearbyWalls ?? nearbyRingWalls;
  if (d.cpu && d.status === "RACING") {
    // The room drives CPU karts from the route, step by step.
    d.input = kartCpuInput(
      d,
      trackId,
      d.skill ?? 0.88,
      elapsed,
      d.number,
      kartSpeedFactor[race?.speedClass ?? "100"],
      {
        boosting: d.boostMs > 0 || (d.power?.turboUntil ?? 0) > elapsed,
        lap: d.lap?.crossingsMs.length ?? 1,
        mirror: race?.mirror,
      },
    );
    d.inputUntil = elapsed + 400;
    // A CPU kart stuck against a barrier goes back to its last safe point.
    d.stuckMs = Math.abs(d.speed) < 1.5 ? (d.stuckMs ?? 0) + ms : 0;
    if (d.stuckMs > 2500 && d.lastSafe) {
      Object.assign(d, d.lastSafe, {
        speed: 0,
        turn: 0,
        driftMs: 0,
        boostMs: 0,
        wasDrifting: false,
        stuckMs: 0,
        physics: createDrivingBody(d.lastSafe.x, d.lastSafe.z, d.lastSafe.heading),
      });
    }
  }
  const fresh = elapsed <= d.inputUntil;
  const input = fresh ? d.input : kartNeutral;
  if (version === "arcade-v2") {
    let body = d.physics ?? createDrivingBody(d.x, d.z, d.heading);
    body = { ...body, courseMs: elapsed - ms };
    if (oils) {
      d.power ??= createKartPowers();
      body = powerDrivingBody(body, d.power, elapsed);
    }
    // Slipstream lowers drag, which lifts top speed without extra thrust.
    const slipping = (d.slipstreamMs ?? 0) > 0;
    const next = stepDriving(
      body,
      input,
      ms,
      slipping
        ? { ...profile, drag: profile.drag * slipstreamTuning.dragScale }
        : profile,
      nearbyWalls(body.x, body.z, profile.radius + Math.hypot(body.vx, body.vz) * 0.02),
      d.power && d.power.slowedUntil > elapsed
        ? true
        : track
          ? surfaceSlowdown(track.surfaceAt(body.x, body.z))
          : false,
      fresh,
      courseEnabled ? (track?.course ?? ringCourse) : [],
      race?.handling,
    );
    if (
      race?.contactVersion === 1 &&
      next.contact &&
      !body.contact &&
      elapsed - (d.lastImpact?.atMs ?? -400) >= 400
    ) {
      const atMs = Math.floor(elapsed);
      const accepted = { eventId: atMs * 100 + d.number, atMs, playerId: d.playerId };
      d.lastImpact = accepted;
      race.contactHistory = appendKartContactHistory(race.contactHistory, {
        ...accepted,
        kind: "impact",
        number: d.number,
        x: next.x,
        z: next.z,
        speed: Math.min(1000, Math.hypot(body.vx, body.vz)),
      });
    }
    if (oils && d.power) {
      const before = d.power;
      const effect = stepKartPowers(
        d.power,
        d.playerId,
        body,
        next,
        // CPU karts collect from item boxes by the same table as everyone (#35).
        (next.height ?? 0) > 0 || race?.itemsWorld?.spawning === false
          ? []
          : (track?.itemBoxes ?? ringItemBoxes),
        (next.height ?? 0) > 0 ? [] : oils,
        elapsed,
        d.playerId,
        race?.itemRules?.version === 2 || race?.itemRules?.luck === "position"
          ? {
              allowed: allowedKartItems(race.itemRules),
              damageGrace: race.itemRules.version === 2,
              ...(race.itemRules.luck === "position"
                ? {
                    standing: () => {
                      const standing = kartStanding(race, d);
                      // Final lap (#43): last place rolls a little kinder.
                      const finalLap =
                        (race.laps ?? 1) > 1 &&
                        (d.lapsDone ?? 0) >= (race.laps ?? 1) - 1;
                      return finalLap && standing >= 0.99
                        ? Math.min(1, standing + 0.15)
                        : standing;
                    },
                  }
                : {}),
            }
          : undefined,
      );
      d.power = effect.powers;
      if (race?.itemsWorld) {
        const base = { atMs: elapsed, projectileId: "all", playerId: d.playerId };
        if (d.power.collections > before.collections)
          race.itemsWorld = noteKartItemEvent(race.itemsWorld, {
            ...base,
            kind: "collect",
            item: d.power.item ?? undefined,
          });
        if (effect.hit)
          race.itemsWorld = noteKartItemEvent(race.itemsWorld, {
            ...base,
            kind: "hit",
            item: "oil",
          });
        else if (before.shieldUntil > elapsed && d.power.shieldUntil === 0)
          race.itemsWorld = noteKartItemEvent(race.itemsWorld, {
            ...base,
            kind: "shield",
            item: "oil",
          });
      }
      if (effect.hit) {
        next.vx *= 0.35;
        next.vz *= 0.35;
        next.boostMs = 0;
        next.driftMs = 0;
        next.wasDrifting = false;
      }
    }
    d.physics = next;
    d.x = next.x;
    d.z = next.z;
    d.heading = next.heading;
    d.speed = next.vx * Math.cos(next.heading) + next.vz * Math.sin(next.heading);
    d.turn = next.turn;
    d.driftMs = next.driftMs;
    d.boostMs = next.boostMs;
    d.wasDrifting = next.wasDrifting;
    // Drivers already carry the fields a wake needs, so nothing is allocated
    // per step; finished and DNF karts are stopped and leave no wake.
    if (race && race.drivers.length > 1) {
      const draft = stepSlipstream(
        { draftMs: d.draftMs ?? 0, slipstreamMs: d.slipstreamMs ?? 0 },
        d,
        race.drivers,
        ms,
      );
      // Zero is stored as absent, so a kart that never drafts keeps its old shape.
      d.draftMs = draft.draftMs || undefined;
      d.slipstreamMs = draft.slipstreamMs || undefined;
    }
    // CPU item use (#35): same use path as a human intent, decided by the
    // seeded rules in kart-cpu.ts. Only in a race with items switched on.
    if (d.cpu && race && d.power?.item && race.powerUpVersion) {
      let aheadM: number | undefined;
      let behindM: number | undefined;
      for (const other of race.drivers) {
        if (other.playerId === d.playerId || other.status !== "RACING") continue;
        const dx = other.x - d.x;
        const dz = other.z - d.z;
        const distance = Math.hypot(dx, dz);
        const forward = dx * Math.cos(d.heading) + dz * Math.sin(d.heading);
        if (forward > 0) aheadM = Math.min(aheadM ?? Infinity, distance);
        else behindM = Math.min(behindM ?? Infinity, distance);
      }
      const bendSharpness = Math.abs(d.input.steer);
      if (
        cpuShouldUseItem({
          item: d.power.item,
          skill: d.skill ?? 0.88,
          index: d.number,
          elapsedMs: elapsed,
          collections: d.power.collections,
          aheadM,
          behindM,
          bendSharpness,
          speed: d.speed,
        })
      )
        applyUsePower(race, d, elapsed);
    }
  } else {
    const drifting = input.drift && Math.abs(input.steer) > 0.15 && d.speed > 5;
    // A stale/disconnected controller or braking must never cash in a drift.
    if (
      d.wasDrifting &&
      !drifting &&
      fresh &&
      !input.drift &&
      input.gas &&
      !input.brake &&
      d.driftMs >= 700
    )
      d.boostMs = Math.min(1200, d.driftMs / 2);
    d.driftMs = drifting ? d.driftMs + ms : 0;
    d.wasDrifting = drifting;
    d.boostMs = Math.max(0, d.boostMs - ms);
    const maxSpeed = d.boostMs > 0 ? 14 : 11;
    const targetSpeed = input.brake ? -3 : input.gas ? maxSpeed : 0;
    d.speed = damp(d.speed, targetSpeed, 2.5, dt);
    d.turn = damp(d.turn, input.steer * (drifting ? 1.45 : 1.1), 6, dt);
    d.heading += d.turn * (d.speed / 11) * dt;
    d.x += Math.cos(d.heading) * d.speed * dt;
    d.z += Math.sin(d.heading) * d.speed * dt;
    const radius = Math.hypot(d.x, d.z);
    const clamped = Math.max(34, Math.min(50, radius));
    if (radius !== clamped) {
      d.x *= clamped / radius;
      d.z *= clamped / radius;
      d.speed *= 0.95;
    }
  }
  progressLap(
    d,
    elapsed,
    ms,
    d.speed,
    version,
    race,
    track,
    profile.radius,
    nearbyWalls,
  );
}

/**
 * Lap gates, recap crossings, safe points and new laps for one step of a
 * kart's movement in the room's simulation.
 */
function progressLap(
  d: Driver,
  elapsed: number,
  ms: number,
  speed: number,
  version: "arcade-v2" | undefined,
  race: KartRace | undefined,
  track: PolylineTrack | undefined,
  radius: number,
  nearbyWalls: ReturnType<typeof indexWalls>,
): void {
  const projection = track?.route.progress(d.x, d.z);
  const lapLength = track?.route.lapLength ?? tau;
  const angle = projection?.along ?? Math.atan2(d.z, d.x);
  const lap = advanceKartLap(d, {
    along: angle,
    lapLength,
    speed,
    stepMs: ms,
    ...(projection ? { routeDistance: projection.distance } : {}),
  });
  if (race?.recapVersion === 1 && lap.checkpoint > d.checkpoint)
    d.lap = {
      crossingsMs: Array.from({ length: lap.checkpoint }, (_, index) =>
        index === lap.checkpoint - 1 ? elapsed : (d.lap?.crossingsMs[index] ?? null),
      ),
      recoveries: d.lap?.recoveries ?? 0,
    };
  const laps = race?.laps ?? 1,
    done = d.lapsDone ?? 0;
  d.angle = lap.angle;
  d.distance = lap.distance;
  d.checkpoint = lap.checkpoint;
  // Whole-race progress, so standings, homing and nearby karts compare across laps.
  d.progress = (done + lap.progress) / laps;
  if (
    version === "arcade-v2" &&
    lap.safeProgress &&
    !d.physics?.contact &&
    !(d.physics?.height ?? 0) &&
    (!track || track.surfaceAt(d.x, d.z) === "road") &&
    clearOfWalls(d.x, d.z, nearbyWalls(d.x, d.z, 3), radius + 2)
  )
    d.lastSafe = {
      x: d.x,
      z: d.z,
      heading: d.heading,
      angle: d.angle,
      distance: d.distance,
      checkpoint: d.checkpoint,
      progress: d.progress,
    };
  if (lap.finished && done + 1 < laps) {
    // A new lap: gates start again and recovery restarts from this line,
    // so returning to an earlier safe point can never count the lap twice.
    d.lapsDone = done + 1;
    d.lapTimes = [...(d.lapTimes ?? []), elapsed];
    d.checkpoint = 0;
    d.distance = lap.distance - lapLength;
    d.progress = d.lapsDone / laps;
    if (race?.recapVersion === 1)
      d.lap = { crossingsMs: [], recoveries: d.lap?.recoveries ?? 0 };
    d.lastSafe = {
      x: d.x,
      z: d.z,
      heading: d.heading,
      angle: d.angle,
      distance: d.distance,
      checkpoint: 0,
      progress: d.progress,
    };
  } else if (lap.finished) {
    d.status = "FINISHED";
    // The finish time is the whole race.
    d.lapTimeMs = elapsed;
    d.speed = 0;
    d.lapTimes = [...(d.lapTimes ?? []), elapsed];
  }
}
