import {
  createDrivingBody,
  advanceKartLap,
  raceTrack,
  classProfile,
  type KartInput,
  type KartFinish,
  type KartRollback,
  indexWalls,
  kartTrackId,
  ringCourse,
  ringDriving,
  ringWalls,
  soloDriving,
  stepDriving,
  type CourseFeature,
  type DrivingBody,
  type DrivingInput,
  type DrivingProfile,
  type KartDriver,
  type KartRaceView,
  type Wall,
  type KartHandling,
  type KartPoseReport,
  surfaceSlowdown,
  type DrivingSlowdown,
} from "@kart-party/game";

/**
 * Legacy cosmetic prediction. Device-v1 races use the exact rollback path below.
 *
 * The room stays authoritative: it alone decides gates, finishes, items and
 * points. This only changes where the phone draws its own kart, so steering and
 * pedals respond on the next frame instead of after a network round trip and
 * the next 100 ms server tick.
 *
 * Each server frame anchors the prediction. The anchor is the server's body at
 * `elapsedMs`, which reflects controls that reached the room about one round
 * trip before the frame arrived here. Replaying the phone's own recorded
 * controls from that moment to now gives the present pose. A disagreement
 * smaller than a short nudge stays on the pose already on screen, so a routine
 * update does not tug the kart. A larger one eases away, and only a far miss
 * snaps to the room.
 */

export type PredictedPose = Pick<
  KartDriver,
  "x" | "z" | "heading" | "speed" | "turnRate" | "height"
>;

type Sample = { at: number; input: DrivingInput };
type Environment = {
  profile: DrivingProfile;
  walls: (x: number, z: number, reach: number) => Wall[];
  ground: (x: number, z: number) => DrivingSlowdown;
  features: readonly CourseFeature[];
  handling: KartHandling;
};

const neutral: DrivingInput = { steer: 0, gas: false, brake: false, drift: false };
/** Physics step, matching the room's bounded integration. */
const stepMs = 20;
/** Never replay or extrapolate further than this; a stall waits for the room. */
const standardSpanMs = 600;
const historyMs = 3_000;
/** Beyond this the phone was wrong about more than timing: show the room's pose. */
const snapDistance = 6;
/**
 * A routine room update is often this far from the picture because the public
 * pose has no lateral slip. Leave the kart where it is instead of easing a tug.
 */
const quietDistance = 0.75;
const quietHeading = 0.15;
/** Visual correction rate per second (about 100 ms to settle). */
const standardCorrectionRate = 12;
/** "Conservative": shorter look-ahead and gentler corrections for poor networks. */
export const conservativePrediction = { correctionRate: 6, maxSpanMs: 300 };

const ringIndex = indexWalls(ringWalls);

function environment(race: KartRaceView): Environment {
  const course =
    race.trackId === kartTrackId ? undefined : raceTrack(race.trackId, race.mirror);
  return {
    profile: classProfile(course ? soloDriving : ringDriving, race.speedClass),
    walls: course ? course.nearbyWalls : ringIndex,
    ground: course ? (x, z) => surfaceSlowdown(course.surfaceAt(x, z)) : () => false,
    features: race.courseEnabled ? (course?.course ?? ringCourse) : [],
    handling:
      race.presentation?.version === 2 || race.presentation?.version === 3
        ? (race.presentation.handling?.preset ?? "slide-v1")
        : "slide-v1",
  };
}

/** Rebuild a physics body from the public pose. Lateral slip is not public; it settles within a tick. */
function bodyFrom(driver: KartDriver, race: KartRaceView): DrivingBody {
  const body = createDrivingBody(driver.x, driver.z, driver.heading);
  body.vx = Math.cos(driver.heading) * driver.speed;
  body.vz = Math.sin(driver.heading) * driver.speed;
  body.turn = driver.turnRate ?? 0;
  body.driftMs = driver.driftChargeMs ?? driver.driftCharge * 700;
  body.wasDrifting = driver.drifting;
  body.boostMs = driver.boostRemainingMs;
  body.boostLevel = driver.boostLevel ?? 0;
  body.height = driver.height ?? 0;
  body.contact = driver.contact ?? false;
  if (
    (race.presentation?.version === 2 || race.presentation?.version === 3) &&
    race.presentation.handling
  ) {
    body.stunMs = race.presentation.handling.stunMs;
    body.impactCooldownMs = race.presentation.handling.cooldownMs;
  }
  return body;
}

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

export type SelfPrediction = ReturnType<typeof createSelfPrediction>;

function createLegacyPrediction() {
  let maxSpanMs = standardSpanMs;
  let correctionRate = standardCorrectionRate;
  let inputs: Sample[] = [];
  let raceId: string | undefined;
  let lastElapsed = -1;
  let lastRevision = -1;
  let recovery = -1;
  let env: Environment | undefined;
  let environmentKey = "";
  let body: DrivingBody | undefined;
  let bodyAt = 0;
  /** Only a newer room frame extends the prediction window. */
  let frameAt = 0;
  /** Race time at a phone time: elapsed(t) = base.elapsed + t - base.at. */
  let base = { elapsed: 0, at: 0 };
  let slowedUntil = 0;
  let error = { x: 0, z: 0, heading: 0 };

  function inputAt(t: number): DrivingInput {
    for (let i = inputs.length - 1; i >= 0; i--)
      if (inputs[i]!.at <= t) return inputs[i]!.input;
    return neutral;
  }

  function advance(start: DrivingBody, from: number, to: number): DrivingBody {
    let next = start;
    for (let t = from; t < to;) {
      const ms = Math.min(stepMs, to - t);
      if (ms <= 0.01) break;
      const elapsed = base.elapsed + (t - base.at);
      const speed = Math.hypot(next.vx, next.vz);
      next = stepDriving(
        { ...next, courseMs: elapsed },
        inputAt(t),
        ms,
        env!.profile,
        env!.walls(next.x, next.z, env!.profile.radius + speed * 0.02),
        slowedUntil > elapsed ? true : env!.ground(next.x, next.z),
        true,
        env!.features,
        env!.handling,
      );
      t += ms;
    }
    return next;
  }

  function reset() {
    body = undefined;
    lastElapsed = -1;
    lastRevision = -1;
    recovery = -1;
    error = { x: 0, z: 0, heading: 0 };
  }

  function predictionTime(now: number) {
    return Math.max(bodyAt, Math.min(now, frameAt + maxSpanMs));
  }

  return {
    /** Standard or conservative tuning, from the host's driving-feel setting. */
    configure(mode: "on" | "on-conservative") {
      maxSpanMs =
        mode === "on-conservative" ? conservativePrediction.maxSpanMs : standardSpanMs;
      correctionRate =
        mode === "on-conservative"
          ? conservativePrediction.correctionRate
          : standardCorrectionRate;
    },
    /** Record this phone's controls as they change. */
    input(value: DrivingInput, now: number) {
      const last = inputs[inputs.length - 1];
      if (
        last &&
        last.input.steer === value.steer &&
        last.input.gas === value.gas &&
        last.input.brake === value.brake &&
        last.input.drift === value.drift
      )
        return;
      inputs.push({ at: now, input: { ...value } });
      const cutoff = now - historyMs;
      const keep = inputs.findIndex((sample) => sample.at >= cutoff);
      // Keep the sample in force at the cutoff so replays start from it.
      if (keep > 1) inputs = inputs.slice(keep - 1);
    },

    /** Anchor on a server frame. Frames with no new race time are ignored. */
    server(race: KartRaceView, now: number, roundTripMs: number) {
      const self = race.participants.find(
        (driver) => driver.playerId === race.selfPlayerId,
      );
      if (!self || self.status !== "RACING" || race.ended) {
        reset();
        return;
      }
      if (race.raceId !== raceId) {
        raceId = race.raceId;
        // Keep the control currently held: controls only report changes, so
        // a pedal held as the race begins would otherwise be forgotten.
        inputs = inputs.slice(-1);
        reset();
      }
      // Host course changes can arrive without advancing the race clock.
      // Refresh presentation physics without treating that as a fresh pose.
      const nextEnvironmentKey = `${race.trackId}:${Boolean(race.courseEnabled)}:${race.presentation?.version === 2 || race.presentation?.version === 3 ? (race.presentation.handling?.preset ?? "slide-v1") : "slide-v1"}`;
      if (!env || nextEnvironmentKey !== environmentKey) {
        env = environment(race);
        environmentKey = nextEnvironmentKey;
      }
      const seed = race.rollback;
      if (race.elapsedMs === lastElapsed && (seed?.revision ?? -1) === lastRevision)
        return;
      const recovered = recovery !== -1 && seed?.recovery !== recovery;
      if (recovered) inputs = [];
      const shown =
        body && !recovered ? advance(body, bodyAt, predictionTime(now)) : undefined;
      lastElapsed = race.elapsedMs;
      lastRevision = seed?.revision ?? -1;
      recovery = seed?.recovery ?? -1;
      frameAt = now;
      const rtt = Math.max(0, Math.min(maxSpanMs, roundTripMs));
      base = { elapsed: race.elapsedMs, at: now - rtt };
      const slowedMs =
        race.powers?.effects.find((effect) => effect.playerId === self.playerId)
          ?.slowedMs ?? 0;
      slowedUntil = race.elapsedMs + slowedMs;
      const replayed = advance(seed?.body ?? bodyFrom(self, race), base.at, now);
      if (shown) {
        const drawn = {
          x: shown.x + error.x,
          z: shown.z + error.z,
          heading: wrap(shown.heading + error.heading),
        };
        const dx = drawn.x - replayed.x,
          dz = drawn.z - replayed.z;
        const dist = Math.hypot(dx, dz);
        const headingGap = wrap(drawn.heading - replayed.heading);
        if (dist > snapDistance) {
          error = { x: 0, z: 0, heading: 0 };
          body = replayed;
        } else if (dist < quietDistance && Math.abs(headingGap) < quietHeading) {
          // Keep the velocity the screen already has, including slip and glide.
          body = { ...shown, x: drawn.x, z: drawn.z, heading: drawn.heading };
          error = { x: 0, z: 0, heading: 0 };
        } else {
          const heightGap = Math.abs((shown.height ?? 0) - (replayed.height ?? 0));
          error = { x: dx, z: dz, heading: headingGap };
          body =
            heightGap < 0.5
              ? {
                  ...replayed,
                  height: shown.height,
                  verticalSpeed: shown.verticalSpeed,
                }
              : replayed;
        }
      } else body = replayed;
      bodyAt = now;
    },

    /** The pose to draw now, or undefined when there is nothing to predict. */
    pose(now: number): PredictedPose | undefined {
      if (!body || !env) return undefined;
      const to = predictionTime(now);
      const dt = Math.max(0, to - bodyAt) / 1000;
      body = advance(body, bodyAt, to);
      bodyAt = to;
      const fade = Math.exp(-correctionRate * dt);
      error = { x: error.x * fade, z: error.z * fade, heading: error.heading * fade };
      return {
        x: body.x + error.x,
        z: body.z + error.z,
        heading: body.heading + error.heading,
        speed: body.vx * Math.cos(body.heading) + body.vz * Math.sin(body.heading),
        turnRate: Math.max(-10, Math.min(10, body.turn)),
        height: Math.max(0, body.height ?? 0),
      };
    },

    reset,
  };
}

/** This phone's race. The room copy is for everyone else to watch. */
function createRollbackPrediction() {
  type Sample = { at: number; input: DrivingInput; sequence?: number };
  let race: KartRaceView | undefined;
  let env: Environment | undefined;
  let body: DrivingBody | undefined;
  let lap: KartRollback["lap"] | undefined;
  let revision = -1,
    recovery = -1,
    simulatedAt = 0;
  let clock = { at: 0, elapsed: 0 },
    active = false,
    initialised = false;
  let samples: Sample[] = [];
  let control: DrivingInput = neutral;
  let finished: KartFinish | undefined;
  let error = { x: 0, z: 0, heading: 0 };
  let lastDraw = 0;
  const elapsed = (now: number) =>
    clock.elapsed + (active ? Math.max(0, now - clock.at) : 0);
  function reset() {
    race = undefined;
    body = undefined;
    lap = undefined;
    revision = -1;
    recovery = -1;
    samples = [];
    finished = undefined;
    initialised = false;
    error = { x: 0, z: 0, heading: 0 };
  }
  function advance(to: number) {
    if (!body || !env || !race || !lap || finished || !active) return;
    to = Math.min(to, race.timeLimitMs);
    // Tab suspension must never cause thousands of physics steps on resumption.
    if (to - simulatedAt > historyMs) {
      simulatedAt = to;
      return;
    }
    while (simulatedAt + stepMs <= to && !finished) {
      for (const sample of samples)
        if (sample.at <= simulatedAt) control = sample.input;
      const speed = Math.hypot(body.vx, body.vz);
      body = stepDriving(
        { ...body, courseMs: simulatedAt },
        control,
        stepMs,
        env.profile,
        env.walls(body.x, body.z, env.profile.radius + speed * 0.02),
        race.powers?.effects.some(
          (effect) =>
            effect.playerId === race!.selfPlayerId &&
            effect.slowedMs > 0 &&
            simulatedAt < race!.elapsedMs + effect.slowedMs,
        )
          ? true
          : env.ground(body.x, body.z),
        true,
        env.features,
        env.handling,
      );
      simulatedAt += stepMs;
      const route = raceTrack(race.trackId, race.mirror)?.route;
      const projection = route?.progress(body.x, body.z);
      const length = route?.lapLength ?? Math.PI * 2;
      const next = advanceKartLap(lap, {
        along: projection?.along ?? Math.atan2(body.z, body.x),
        lapLength: length,
        speed: Math.hypot(body.vx, body.vz),
        stepMs,
        ...(projection ? { routeDistance: projection.distance } : {}),
      });
      lap = {
        ...lap,
        angle: next.angle,
        distance: next.distance,
        checkpoint: next.checkpoint,
      };
      if (next.finished) {
        const time = Math.max(1, Math.round(simulatedAt));
        const splits: number[] = [...lap.splits, time];
        if (lap.done + 1 >= (race.laps ?? 1))
          finished = { raceId: race.raceId, elapsedMs: time, lapsMs: splits };
        else
          lap = {
            ...lap,
            done: lap.done + 1,
            splits,
            checkpoint: 0,
            distance: next.distance - length,
          };
      }
    }
  }
  return {
    reset,
    running(value: boolean, now: number) {
      if (active === value) return;
      if (initialised) {
        advance(elapsed(now));
        clock = { elapsed: elapsed(now), at: now };
      }
      active = value;
    },
    input(value: DrivingInput, now: number, sequence?: number) {
      const at = initialised ? elapsed(now) : 0;
      samples.push({ at, input: { ...value }, sequence });
      // At most 300 controls, even if a noisy controller fires faster than the wire.
      samples = samples.filter((s) => s.at >= at - historyMs).slice(-300);
    },
    server(next: KartRaceView, now: number, roundTripMs: number) {
      if (race?.raceId !== next.raceId) reset();
      if (!next.rollback || next.ended) {
        body = undefined;
        return;
      }
      if (next.rollback.revision <= revision) return;
      const seed = next.rollback;
      const recovered = recovery !== -1 && recovery !== seed.recovery;
      // Course changes still apply. The room's pose does not steer this kart.
      race = next;
      env = environment(next);
      revision = seed.revision;
      const place = (at: number) => {
        body = { ...seed.body, featureCooldowns: { ...seed.body.featureCooldowns } };
        lap = { ...seed.lap, splits: [...seed.lap.splits] };
        control = seed.input;
        simulatedAt = at;
        error = { x: 0, z: 0, heading: 0 };
        lastDraw = now;
      };
      if (!initialised) {
        clock = {
          elapsed:
            next.elapsedMs + (active ? Math.max(0, Math.min(500, roundTripMs / 2)) : 0),
          at: now,
        };
        initialised = true;
        recovery = seed.recovery;
        place(next.elapsedMs);
        return;
      }
      if (finished) return;
      // Back to track is the room placing the kart. A position ping is not.
      if (recovered) {
        samples = [];
        recovery = seed.recovery;
        place(elapsed(now));
        return;
      }
      recovery = seed.recovery;
      // The opening snapshot can be the grid at zero, before the collect clock
      // starts. Catch the phone clock up while the kart is still parked, without
      // stepping the gap or moving it. Once it is moving, the phone clock stays
      // its own.
      const parked =
        body !== undefined &&
        lap !== undefined &&
        Math.hypot(body.vx, body.vz) < 0.5 &&
        lap.done === 0 &&
        lap.checkpoint === 0 &&
        Math.abs(lap.distance) < 1;
      if (parked && active && next.elapsedMs > elapsed(now)) {
        clock = { elapsed: next.elapsedMs, at: now };
        simulatedAt = next.elapsedMs;
      }
      // Start boost and item boosts live on the room body. Take a stronger one
      // without adopting the room's position. The room's copy is aged to the
      // phone's clock first, so a room running behind cannot keep topping up a
      // boost the phone has already spent.
      const roomBoostMs = seed.body.boostMs - Math.max(0, simulatedAt - next.elapsedMs);
      if (body && roomBoostMs > body.boostMs) {
        body = {
          ...body,
          boostMs: roomBoostMs,
          boostLevel: Math.max(body.boostLevel ?? 0, seed.body.boostLevel ?? 0),
        };
      }
    },
    finish: () => finished,
    /** Where this kart is on the phone, for the room to adopt with the next controls. */
    report(now: number): KartPoseReport | undefined {
      if (!active || finished) return undefined;
      advance(elapsed(now));
      if (!body) return undefined;
      const round = (value: number, places: number) =>
        Math.round(value * 10 ** places) / 10 ** places;
      return {
        at: Math.round(simulatedAt),
        x: round(body.x, 2),
        z: round(body.z, 2),
        heading: round(body.heading, 4),
        vx: round(body.vx, 2),
        vz: round(body.vz, 2),
      };
    },
    pose(now: number): PredictedPose | undefined {
      advance(elapsed(now));
      if (!body) return undefined;
      const fade = Math.exp((-12 * Math.max(0, now - lastDraw)) / 1000);
      error = { x: error.x * fade, z: error.z * fade, heading: error.heading * fade };
      lastDraw = now;
      return {
        x: body.x + error.x,
        z: body.z + error.z,
        heading: body.heading + error.heading,
        speed: body.vx * Math.cos(body.heading) + body.vz * Math.sin(body.heading),
        turnRate: Math.max(-10, Math.min(10, body.turn)),
        height: Math.max(0, body.height ?? 0),
      };
    },
  };
}

export function createSelfPrediction() {
  const legacy = createLegacyPrediction(),
    rollback = createRollbackPrediction();
  let device = false;
  const listeners = new Set<(pose: PredictedPose) => void>();
  return {
    configure: legacy.configure,
    input(value: DrivingInput, now: number) {
      legacy.input(value, now);
      rollback.input(value, now);
    },
    published(value: KartInput, now: number) {
      rollback.input(value, now, value.sequence);
    },
    running(value: boolean, now: number) {
      rollback.running(value, now);
    },
    server(race: KartRaceView, now: number, rtt: number) {
      device = race.timingMode === "device-v1";
      if (device) rollback.server(race, now, rtt);
      else legacy.server(race, now, rtt);
    },
    subscribe(listener: (pose: PredictedPose) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    pose(now: number) {
      const pose = device ? rollback.pose(now) : legacy.pose(now);
      if (pose) for (const listener of listeners) listener(pose);
      return pose;
    },
    finish() {
      return device ? rollback.finish() : undefined;
    },
    /** Phone-timed races only: the pose to send with controls. */
    report(now: number) {
      return device ? rollback.report(now) : undefined;
    },
    reset() {
      legacy.reset();
      rollback.reset();
    },
  };
}
