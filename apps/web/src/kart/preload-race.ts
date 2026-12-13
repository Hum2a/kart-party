import { useEffect } from "react";

/**
 * Warm the race chunk while the player is in setup, the lobby or driving
 * school (#32) — never on Home, so the initial-JavaScript budget is
 * untouched. Idle-time only, and data-saver connections are left alone.
 */
let started = false;
export function preloadRaceChunk() {
  if (started) return;
  started = true;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } })
    .connection;
  if (connection?.saveData) return;
  const load = () => {
    void import("./KartCanvas").catch(() => {
      started = false;
    });
  };
  const idle = (
    window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    }
  ).requestIdleCallback;
  if (idle) idle(load, { timeout: 3000 });
  else window.setTimeout(load, 800);
}

export function usePreloadRaceChunk() {
  useEffect(() => {
    preloadRaceChunk();
  }, []);
}
