import {
  createDrivingBody,
  raceTrack,
  classProfile,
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
  surfaceSlowdown,
  type DrivingSlowdown,
} from "@kart-party/game";

/**
 * Cosmetic prediction for this phone's own kart.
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

function createCosmeticPrediction() {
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

export function createSelfPrediction() {
  const prediction = createCosmeticPrediction();
  const listeners = new Set<(pose: PredictedPose) => void>();
  return {
    configure: prediction.configure,
    input: prediction.input,
    server: prediction.server,
    subscribe(listener: (pose: PredictedPose) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    pose(now: number) {
      const pose = prediction.pose(now);
      if (pose) for (const listener of listeners) listener(pose);
      return pose;
    },
    reset: prediction.reset,
  };
}
