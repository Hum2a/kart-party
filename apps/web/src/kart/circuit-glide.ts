import { blendKartPose, type KartPose } from "./presentation";

type ServerSample = KartPose & { at: number };

/**
 * Other racers play the newest server gap: from the previous pose to the
 * one that just arrived, over the time between those frames. A predicted
 * kart does not come through here.
 */
export function createPoseGlide() {
  const serverSpan = new Map<string, { from: ServerSample; to: ServerSample }>();
  let glideEnabled = true;
  function serverSample(
    driver: KartPose & { playerId: string },
    at: number,
  ): ServerSample {
    return {
      x: driver.x,
      z: driver.z,
      heading: driver.heading,
      ...(driver.height !== undefined ? { height: driver.height } : {}),
      at,
    };
  }
  function sameServerPose(sample: ServerSample, driver: KartPose) {
    return (
      sample.x === driver.x &&
      sample.z === driver.z &&
      sample.heading === driver.heading &&
      (sample.height ?? 0) === (driver.height ?? 0)
    );
  }
  /**
   * Other racers play the newest server gap: from the previous pose to the
   * one that just arrived, over the time between those frames. A predicted
   * kart does not come through here.
   */
  function glide(
    driver: KartPose & { playerId: string },
    effectTime: number,
    reduced: boolean,
  ) {
    const known = serverSpan.get(driver.playerId);
    if (!known || !sameServerPose(known.to, driver)) {
      const to = serverSample(driver, effectTime);
      serverSpan.set(driver.playerId, { from: known?.to ?? to, to });
    }
    const span = serverSpan.get(driver.playerId)!;
    const gap = span.to.at - span.from.at;
    if (reduced || !glideEnabled || gap <= 0) return driver;
    return blendKartPose(span.from, span.to, (effectTime - span.to.at) / gap);
  }
  function holdServerPose(driver: KartPose & { playerId: string }, effectTime: number) {
    const to = serverSample(driver, effectTime);
    serverSpan.set(driver.playerId, { from: to, to });
  }
  return {
    glide,
    holdServerPose,
    setEnabled(enabled: boolean) {
      glideEnabled = enabled;
    },
    get enabled() {
      return glideEnabled;
    },
    forget(playerId: string) {
      serverSpan.delete(playerId);
    },
    clear() {
      serverSpan.clear();
    },
  };
}
