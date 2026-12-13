import { kartNeutral, type KartControls } from "@kart-party/game";

export type KartControlPreferences = { sensitivity: number; deadzone: number };
export const defaultKartControls: KartControlPreferences = {
  sensitivity: 1,
  deadzone: 0.15,
};
const finite = (value: number, fallback: number) =>
  Number.isFinite(value) ? value : fallback;
export function kartControlPreferences(
  value: Partial<KartControlPreferences> = {},
): KartControlPreferences {
  return {
    sensitivity: Math.max(0.5, Math.min(1.5, finite(value.sensitivity ?? 1, 1))),
    deadzone: Math.max(0.05, Math.min(0.4, finite(value.deadzone ?? 0.15, 0.15))),
  };
}
/** A response curve changes the feel while retaining full steering at either end. */
export function controlSteering(value: number, sensitivity = 1): number {
  const bounded = Math.max(-1, Math.min(1, finite(value, 0)));
  if (bounded === 0) return 0;
  return (
    Math.sign(bounded) *
    Math.pow(Math.abs(bounded), 1 / kartControlPreferences({ sensitivity }).sensitivity)
  );
}
export type KartPad = Pick<Gamepad, "axes" | "buttons" | "connected" | "index">;
export type KartPadFrame = {
  available: boolean;
  index: number | null;
  controls: KartControls;
  item: boolean;
  recover: boolean;
};
const neutral = (): KartPadFrame => ({
  available: true,
  index: null,
  controls: { ...kartNeutral },
  item: false,
  recover: false,
});

/** Pure mapping, shared by connected phones, admin rehearsal and native solo. */
export function mapKartGamepad(
  pad: KartPad | null | undefined,
  preferences: Partial<KartControlPreferences> = {},
): KartPadFrame {
  if (!pad?.connected) return neutral();
  const prefs = kartControlPreferences(preferences);
  const axis = Math.max(-1, Math.min(1, finite(pad.axes[0] ?? 0, 0)));
  const magnitude = Math.max(
    0,
    (Math.abs(axis) - prefs.deadzone) / (1 - prefs.deadzone),
  );
  const pressed = (index: number) =>
    pad.buttons[index]?.pressed === true ||
    (Number.isFinite(pad.buttons[index]?.value) &&
      (pad.buttons[index]?.value ?? 0) >= 0.5);
  return {
    available: true,
    index: pad.index,
    controls: {
      steer: controlSteering(Math.sign(axis) * magnitude, prefs.sensitivity),
      gas: pressed(0),
      brake: pressed(1),
      drift: pressed(5) || pressed(7),
    },
    item: pressed(2),
    recover: pressed(3),
  };
}

/** This is the only browser access. Refused/unsupported APIs leave touch usable. */
export function readKartGamepad(
  preferences: Partial<KartControlPreferences> = {},
  scan = () => navigator.getGamepads(),
): KartPadFrame {
  try {
    const pads = scan();
    return mapKartGamepad(
      Array.from(pads).find((pad) => pad?.connected),
      preferences,
    );
  } catch {
    return { ...neutral(), available: false };
  }
}

/** Compatibility export for callers that only need driving controls. */
export function readGamepad(pad?: KartPad | null): KartControls {
  return pad === undefined ? readKartGamepad().controls : mapKartGamepad(pad).controls;
}

/** Rumble the connected pad, where the browser supports it (#95). */
export function rumbleGamepad(durationMs = 120, strength = 0.5): boolean {
  try {
    const pad = navigator.getGamepads?.().find((entry) => entry?.connected);
    const actuator = (
      pad as Gamepad & {
        vibrationActuator?: {
          playEffect: (type: string, params: object) => Promise<string>;
        };
      }
    )?.vibrationActuator;
    if (!actuator) return false;
    void actuator.playEffect("dual-rumble", {
      duration: durationMs,
      strongMagnitude: strength,
      weakMagnitude: strength / 2,
    });
    return true;
  } catch {
    return false;
  }
}

/** D-pad / stick menu direction for gamepad navigation (#95). */
export function gamepadMenuDirection(
  pad: KartPad | null | undefined,
): "up" | "down" | "left" | "right" | "confirm" | "back" | undefined {
  if (!pad?.connected) return undefined;
  const pressed = (index: number) => pad.buttons[index]?.pressed === true;
  if (pressed(0)) return "confirm";
  if (pressed(1)) return "back";
  if (pressed(12) || (pad.axes[1] ?? 0) < -0.6) return "up";
  if (pressed(13) || (pad.axes[1] ?? 0) > 0.6) return "down";
  if (pressed(14) || (pad.axes[0] ?? 0) < -0.6) return "left";
  if (pressed(15) || (pad.axes[0] ?? 0) > 0.6) return "right";
  return undefined;
}
