export type GraphicsMode = "auto" | "high" | "low";
export type GraphicsTier = "high" | "balanced" | "low";
export type FrameHealth = "checking" | "smooth" | "strained";

export function graphicsTier(
  mode: GraphicsMode,
  players: number,
  health: FrameHealth,
): GraphicsTier {
  if (mode !== "auto") return mode;
  if (players > 20 || health === "strained") return "low";
  return players > 15 ? "balanced" : "high";
}

export const graphicsProfiles = {
  high: {
    pixelRatio: 1.5,
    sparkStride: 1,
    sparkLimit: 640,
    trailLimit: 32,
    nearbyLimit: 8,
  },
  balanced: {
    pixelRatio: 1,
    sparkStride: 2,
    sparkLimit: 320,
    trailLimit: 0,
    nearbyLimit: 4,
  },
  low: {
    pixelRatio: 0.75,
    sparkStride: 4,
    sparkLimit: 128,
    trailLimit: 0,
    nearbyLimit: 2,
  },
} as const;

/**
 * How sharp this screen may draw. A phone keeps a pixel budget so a full-screen
 * view does not fill the GPU. Auto's High uses that budget; Low is visibly
 * softer. A guest who picks High themselves (`sharp`) gets at least one drawn
 * pixel per screen point, so High is visibly crisper than Auto and Low.
 * A computer uses its own screen ratio.
 */
export function displayPixelRatioLimit(
  tier: GraphicsTier,
  mobile: boolean,
  width: number,
  height: number,
  devicePixelRatio: number,
  sharp = false,
) {
  const screen =
    Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  if (!mobile) return screen;
  const area = Math.max(1, width) * Math.max(1, height);
  if (tier === "high" && sharp)
    return Math.min(screen, Math.max(1, Math.sqrt(900_000 / area)));
  const budget = Math.min(1, Math.sqrt(200_000 / area));
  if (tier === "low") return Math.max(0.35, budget * 0.55);
  if (tier === "balanced") return Math.max(0.45, budget * 0.75);
  return Math.max(0.5, budget);
}

/** Local capability limits can lower decoration; they never alter race state. */
export function safeGraphicsProfile(
  tier: GraphicsTier,
  capabilities: { webgl: boolean; maxTextureSize: number; pixelRatioLimit: number },
) {
  if (
    !capabilities.webgl ||
    !Number.isFinite(capabilities.maxTextureSize) ||
    capabilities.maxTextureSize < 512
  )
    return null;
  const effective = capabilities.maxTextureSize < 2048 ? "low" : tier;
  const ratio =
    Number.isFinite(capabilities.pixelRatioLimit) && capabilities.pixelRatioLimit > 0
      ? capabilities.pixelRatioLimit
      : 1;
  return {
    tier: effective,
    ...graphicsProfiles[effective],
    pixelRatio: Math.min(ratio, graphicsProfiles[effective].pixelRatio),
  };
}

/** Actual visible frame cadence, not a device model or GPU fingerprint. */
export function createFrameProbe() {
  let began = 0,
    last = 0,
    samples = 0,
    slow = 0,
    windows = 0;
  return {
    reset() {
      began = last = samples = slow = windows = 0;
    },
    sample(now: number): FrameHealth | undefined {
      if (!began) {
        began = last = now;
        return;
      }
      const gap = now - last;
      last = now;
      // Ignore shader/model warm-up and background/suspended time.
      if (gap > 1000 || gap <= 0) {
        this.reset();
        return;
      }
      if (now - began < 2000) return;
      samples++;
      if (gap > 42) slow++;
      if (samples < 90) return;
      const strained = slow / samples > 0.2;
      samples = slow = 0;
      windows++;
      return strained ? "strained" : windows >= 2 ? "smooth" : undefined;
    },
  };
}

/**
 * Adaptive resolution (#29): step the render scale down before dropping
 * effects, and back up only after sustained headroom. Hysteresis (different
 * up/down thresholds) plus a cool-down between changes stops tier flapping.
 * Pure and unit-tested with synthetic frame-time sequences.
 */
export const resolutionScales = [1, 0.9, 0.8, 0.7, 0.6] as const;
export type AdaptiveQuality = {
  scaleIndex: number;
  /** Milliseconds of frame time accumulated in the current window. */
  windowMs: number;
  slowMs: number;
  fastMs: number;
  cooldownMs: number;
};
export const createAdaptiveQuality = (scaleIndex = 0): AdaptiveQuality => ({
  scaleIndex: Math.max(0, Math.min(resolutionScales.length - 1, scaleIndex)),
  windowMs: 0,
  slowMs: 0,
  fastMs: 0,
  cooldownMs: 0,
});
export const adaptiveScale = (state: AdaptiveQuality) =>
  resolutionScales[state.scaleIndex]!;

/** Feed one frame time; returns the (possibly changed) state. */
export function stepAdaptiveQuality(
  state: AdaptiveQuality,
  frameMs: number,
): AdaptiveQuality {
  if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 250) return state;
  const next = { ...state, cooldownMs: Math.max(0, state.cooldownMs - frameMs) };
  next.windowMs += frameMs;
  if (frameMs > 24) next.slowMs += frameMs;
  if (frameMs < 13) next.fastMs += frameMs;
  if (next.windowMs < 2000) return next;
  const slowShare = next.slowMs / next.windowMs;
  const fastShare = next.fastMs / next.windowMs;
  next.windowMs = next.slowMs = next.fastMs = 0;
  if (next.cooldownMs > 0) return next;
  if (slowShare > 0.35 && next.scaleIndex < resolutionScales.length - 1) {
    next.scaleIndex++;
    next.cooldownMs = 4000;
  } else if (fastShare > 0.8 && next.scaleIndex > 0) {
    next.scaleIndex--;
    next.cooldownMs = 8000;
  }
  return next;
}

const adaptiveKey = "kart-party:adaptive-scale";
/** The scale this device settled on last time, remembered between visits. */
export function rememberedScaleIndex(
  storage: Pick<Storage, "getItem"> | undefined = safeStorage(),
): number {
  try {
    const value = Number(storage?.getItem(adaptiveKey));
    return Number.isInteger(value) && value >= 0 && value < resolutionScales.length
      ? value
      : 0;
  } catch {
    return 0;
  }
}
export function rememberScaleIndex(
  index: number,
  storage: Pick<Storage, "setItem" | "removeItem"> | undefined = safeStorage(),
) {
  try {
    if (index <= 0) storage?.removeItem(adaptiveKey);
    else storage?.setItem(adaptiveKey, String(index));
  } catch {
    /* Remembering is a nicety, never a failure. */
  }
}
function safeStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Mobile-first defaults (#88): phones start balanced with a 45 fps cap,
 * small/low-power phones start low at 30. Settings always win over defaults;
 * this only seeds Auto. Real-device frame targets are Humza's to confirm.
 */
export function mobileDefaults(input: {
  mobile: boolean;
  width: number;
  hardwareConcurrency?: number;
  deviceMemoryGb?: number;
}): { tier: GraphicsTier; frameCap: "30" | "45" | "60" } {
  if (!input.mobile) return { tier: "high", frameCap: "60" };
  const weak =
    input.width <= 430 &&
    ((input.hardwareConcurrency ?? 8) <= 4 || (input.deviceMemoryGb ?? 8) <= 3);
  return weak ? { tier: "low", frameCap: "30" } : { tier: "balanced", frameCap: "45" };
}
