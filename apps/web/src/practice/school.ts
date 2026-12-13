import { keysText, type KeyBindings } from "../settings/settings";

/** The driving school, in order. Each step is a short thing to do on the track. */
export const schoolSteps = [
  "accelerate",
  "steer",
  "brake",
  "drift",
  "boost",
  "item",
  "rocket-start",
  "ramp",
  "slipstream",
  "recover",
] as const;
export type SchoolStep = (typeof schoolSteps)[number];

export const schoolTitle: Record<SchoolStep, string> = {
  accelerate: "Accelerate",
  steer: "Steer",
  brake: "Brake and reverse",
  drift: "Drift",
  boost: "Boost",
  item: "Use an item",
  "rocket-start": "Rocket start",
  ramp: "Ramps and tricks",
  slipstream: "Slipstream",
  recover: "Back on the track",
};

/** What the school reads from the race each tick. Nothing here is authority. */
export type SchoolSample = {
  speed: number;
  /** The steering this device is sending, -1 to 1. */
  steer: number;
  braking?: boolean;
  reversing?: boolean;
  driftLevel: number;
  boosting: boolean;
  itemHeld: boolean;
  /** The room accepted an item use since the last sample. */
  itemUsed: boolean;
  /** The room accepted a recovery since the last sample. */
  recovered: boolean;
  launched?: boolean;
  airborne?: boolean;
  slipstreaming?: boolean;
};

export type SchoolProgress = {
  /** Index into `schoolSteps`; equal to its length when the school is done. */
  step: number;
  /** Time spent at speed, for the first step. */
  fastMs: number;
  steeredLeft: boolean;
  steeredRight: boolean;
  brakedFromSpeed: boolean;
};

export const schoolStart: SchoolProgress = {
  step: 0,
  fastMs: 0,
  steeredLeft: false,
  steeredRight: false,
  brakedFromSpeed: false,
};

/**
 * Fast enough to count as accelerating, in metres a second: about two thirds
 * of top speed in the school's 50cc class, which tops out near 9.5.
 */
export const schoolSpeed = 6;
/** Stay at that speed this long. */
export const schoolFastMs = 800;

export const schoolDone = (progress: SchoolProgress) =>
  progress.step >= schoolSteps.length;

const next = (progress: SchoolProgress): SchoolProgress => ({
  ...schoolStart,
  step: progress.step + 1,
});

/** One step forward when the sample shows the current step was done. Pure. */
export function advanceSchool(
  progress: SchoolProgress,
  sample: SchoolSample,
  dtMs: number,
): SchoolProgress {
  const step = schoolSteps[progress.step];
  if (!step) return progress;
  switch (step) {
    case "accelerate": {
      const fastMs =
        sample.speed >= schoolSpeed
          ? progress.fastMs + Math.max(0, dtMs)
          : progress.fastMs;
      return fastMs >= schoolFastMs ? next(progress) : { ...progress, fastMs };
    }
    case "steer": {
      const moving = sample.speed >= 3;
      const steeredLeft = progress.steeredLeft || (moving && sample.steer <= -0.4);
      const steeredRight = progress.steeredRight || (moving && sample.steer >= 0.4);
      return steeredLeft && steeredRight
        ? next(progress)
        : { ...progress, steeredLeft, steeredRight };
    }
    case "brake": {
      const brakedFromSpeed =
        progress.brakedFromSpeed ||
        (sample.braking === true && !sample.reversing && sample.speed >= 3);
      return brakedFromSpeed && sample.reversing
        ? next(progress)
        : { ...progress, brakedFromSpeed };
    }
    case "drift":
      return sample.driftLevel >= 1 ? next(progress) : progress;
    case "boost":
      return sample.boosting ? next(progress) : progress;
    case "item":
      return sample.itemUsed ? next(progress) : progress;
    case "rocket-start":
      return sample.launched ? next(progress) : progress;
    case "ramp":
      return sample.airborne ? next(progress) : progress;
    case "slipstream":
      return sample.slipstreaming ? next(progress) : progress;
    case "recover":
      return sample.recovered ? next(progress) : progress;
  }
}

/** Skip the current step, for anyone stuck or who knows it already. */
export const skipSchoolStep = (progress: SchoolProgress) =>
  schoolDone(progress) ? progress : next(progress);

export type SchoolControls = "keyboard" | "touch" | "gamepad";

/** What to do now, using the names on the player's selected controls. */
export function schoolInstruction(
  step: SchoolStep,
  keys: KeyBindings,
  controls: SchoolControls,
  itemHeld = false,
): string {
  const k = (action: Parameters<typeof keysText>[1]) => keysText(keys, action);
  const touch = controls === "touch";
  const gamepad = controls === "gamepad";
  switch (step) {
    case "accelerate":
      return `Hold ${touch ? "Accelerate" : gamepad ? "A (bottom face button)" : k("gas")} until you are up to speed.`;
    case "steer":
      if (touch) return "Slide the steering pad left, then right.";
      if (gamepad) return "Move the left stick left, then right.";
      return `Steer left with ${k("left")}, then right with ${k("right")}.`;
    case "brake": {
      const brake = touch ? "Brake" : gamepad ? "B (right face button)" : k("brake");
      return `Build up some speed. Let go of accelerate and hold ${brake} until the kart slows, stops and reverses.`;
    }
    case "drift":
      return `Hold ${touch ? "Drift" : gamepad ? "the right shoulder or trigger" : k("drift")} while you turn. Keep holding until the gauge fills its first bar.`;
    case "boost":
      return `Charge a drift again, then let go of ${touch ? "Drift" : gamepad ? "the shoulder or trigger" : k("drift")} for a boost.`;
    case "item":
      if (!itemHeld)
        return "Drive through one of the floating boxes to pick up an item.";
      return touch
        ? "You have an item. Tap its Use button to fire it."
        : `You have an item. Press ${gamepad ? "X (left face button)" : k("item")} to use it.`;
    case "rocket-start":
      return "Restart the lesson race and press accelerate just as GO lands for a rocket start boost.";
    case "ramp":
      return "Hit a ramp at speed, press Drift in the air for a trick, and land cleanly for an air boost.";
    case "slipstream":
      return "Tuck in behind a rival kart and stay in their wake until the slipstream charge fills.";
    case "recover":
      return touch
        ? "Lost, stuck or facing the wrong way? Tap Back to track to return to the road."
        : `Lost, stuck or facing the wrong way? Press ${gamepad ? "Y (top face button)" : k("recover")} to return to the road.`;
  }
}
