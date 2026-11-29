import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { KartRenderState } from "./view-readiness";
import type { KartRaceView } from "@kart-party/game";
import { KartMap } from "./KartMap";
import { GraphicsControls } from "./graphics-controls";
import { useKartGraphics } from "./graphics-preferences";
import { liveKartVfxPreset } from "./live-vfx";
import { liveKartLookPreset } from "./live-look";
import type { SelfPrediction } from "./self-prediction";
import { AppRecovery } from "../ui/AppRecovery";
import "./kart.css";
const loadKartCanvas = () => import("./KartCanvas");
const KartCanvas = lazy(loadKartCanvas);

/** Warm the 3D code after committing to a race, with a playable map fallback. */
export function preloadKartCanvas(): Promise<boolean> {
  return new Promise((resolve) => {
    const deadline = window.setTimeout(() => resolve(false), 2_000);
    void loadKartCanvas().then(
      () => {
        window.clearTimeout(deadline);
        resolve(true);
      },
      () => {
        window.clearTimeout(deadline);
        resolve(false);
      },
    );
  });
}

/** A finger uses the phone renderer. A mouse gets the desktop one. */
const coarsePointer = "(pointer: coarse)";
function usePhoneRenderer() {
  const [phone, setPhone] = useState(
    () =>
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.(coarsePointer).matches),
  );
  useEffect(() => {
    const media = window.matchMedia?.(coarsePointer);
    if (!media) return;
    const follow = () => setPhone(media.matches);
    follow();
    media.addEventListener("change", follow);
    return () => media.removeEventListener("change", follow);
  }, []);
  return phone;
}

export function KartDriverView({
  race,
  reducedMotion,
  paused = false,
  prediction,
  onReadiness,
  initialMap = false,
}: {
  race: KartRaceView;
  reducedMotion: boolean;
  paused?: boolean;
  prediction?: SelfPrediction;
  onReadiness?: (raceId: string, usable: boolean) => void;
  initialMap?: boolean;
}) {
  const [map, setMap] = useState(initialMap);
  const [inset, setInset] = useState(false);
  const [renderState, setRenderState] = useState<KartRenderState>("loading");
  const [attempt, setAttempt] = useState(0);
  const report = useCallback((state: KartRenderState) => setRenderState(state), []);
  const recoverView = () => {
    setRenderState("failed");
    setMap(true);
  };
  useEffect(() => {
    onReadiness?.(race.raceId, map || renderState === "usable");
  }, [onReadiness, race.raceId, map, renderState]);
  const graphics = useKartGraphics(race.participantCount ?? race.participants.length);
  const phone = usePhoneRenderer();
  return (
    <div className="kart-driver-view" data-readiness={map ? "map" : renderState}>
      <div
        className="kart-driver-viewport"
        data-view={map ? "map" : "chase"}
        data-inset={inset}
      >
        <div className="kart-driver-map">
          <KartMap race={race} personal prediction={prediction} />
        </div>
        {!map && race.selfPlayerId ? (
          <AppRecovery onError={recoverView}>
            <Suspense
              fallback={
                <p className="kart-driver-loading">Preparing your driving view…</p>
              }
            >
              <KartCanvas
                key={`${race.raceId}-${attempt}`}
                race={race}
                mobile={phone}
                reducedMotion={
                  reducedMotion || (paused && race.effectsEnabled === undefined)
                }
                paused={paused}
                vfxPreset={liveKartVfxPreset(race.effectsEnabled)}
                lookPreset={liveKartLookPreset(race.look)}
                followPlayerId={race.selfPlayerId}
                graphicsTier={graphics.tier}
                sharp={graphics.mode === "high"}
                onFrameHealth={graphics.onHealth}
                prediction={prediction}
                onRenderState={report}
              />
            </Suspense>
          </AppRecovery>
        ) : null}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        {!map && renderState !== "usable" ? (
          <motion.p
            className="kart-driver-loading"
            key={renderState}
            role="status"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12, ease: "easeOut" }}
          >
            {renderState === "failed"
              ? "3D view unavailable — switch to the map to drive, or retry the circuit."
              : "Preparing 3D — controls released. Switch to the map to drive now."}
          </motion.p>
        ) : null}
      </AnimatePresence>
      {map && renderState === "failed" ? (
        <p role="status" className="kart-driver-loading">
          3D view unavailable. Driving with the map.
        </p>
      ) : null}
      <button
        type="button"
        className="kart-view-toggle"
        aria-pressed={map}
        aria-label={map ? "Use 3D driving view" : "Use lightweight map"}
        onClick={(event) => {
          if (map) {
            setRenderState("loading");
            setAttempt((value) => value + 1);
          }
          setMap(!map);
          event.currentTarget.blur();
        }}
      >
        {map ? "3D view" : "Map view"}
      </button>
      <div className="kart-view-preferences">
        {!map ? (
          <button
            type="button"
            className="kart-inset-toggle"
            aria-pressed={inset}
            aria-label={inset ? "Hide small map" : "Show small map"}
            onClick={(event) => {
              setInset((value) => !value);
              event.currentTarget.blur();
            }}
          >
            Small map
          </button>
        ) : null}
        <GraphicsControls {...graphics} compact />
      </div>
    </div>
  );
}
