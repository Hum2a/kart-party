import {
  useEffect,
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type CSSProperties,
  type ReactNode,
} from "react";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import type { KartControls } from "@kart-party/game";
import { SteeringPad } from "./SteeringPad";
import { useKartControls } from "./useKartControls";
import {
  defaultSettings,
  keysText,
  updateSettings,
  useSetting,
} from "../settings/settings";
import { steerFromPointer } from "./steering";
import { usePrefersReducedMotion } from "../anim/use-reduced-motion";
import "./kart.css";

/** Phones and tablets. The fullscreen frame itself is not tied to this. */
const coarsePointer = "(pointer: coarse)";
const coarse = () =>
  typeof window !== "undefined" && Boolean(window.matchMedia?.(coarsePointer).matches);

function ControlSettings({
  id,
  reduced,
  children,
}: {
  id: string;
  reduced: boolean;
  children: ReactNode;
}) {
  const present = useIsPresent();
  return (
    <motion.div
      id={id}
      inert={!present}
      aria-hidden={!present || undefined}
      className="kart-input-settings"
      initial={{ opacity: 0, y: reduced ? 0 : 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: reduced ? 0 : 6 }}
      transition={{ duration: 0.15, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}

type PedalButton = readonly ["gas" | "brake" | "drift", string, string];
/** A slider only steers, so it keeps its own throttle and brake buttons. */
const sliderPedals: readonly PedalButton[] = [
  ["gas", "A", "Accelerate"],
  ["brake", "B", "Brake / reverse"],
  ["drift", "R", "Drift / boost"],
];
/** Pointer capture keeps multiple thumbs independent; cancellation never leaves a pedal held. */
export function TouchController({
  disabled = false,
  onChange,
  steeringDefault = "pad-strip",
  onUseItem,
  onRecover,
  itemDisabled = false,
  recoveryDisabled = false,
  extraSettings,
}: {
  disabled?: boolean;
  onChange: (value: KartControls) => void;
  /** Host default on a phone or tablet; a guest's own choice still wins. */
  steeringDefault?: "pad-strip" | "slider" | "pad-absolute";
  onUseItem?: () => void;
  onRecover?: () => void;
  itemDisabled?: boolean;
  recoveryDisabled?: boolean;
  extraSettings?: ReactNode;
}) {
  // A mouse can grab the slider. A finger cannot, so a phone or tablet
  // steers from a large zone and uses separate pedal buttons.
  // A layout chosen in settings wins; Auto follows the pointer.
  const layout = useSetting((value) => value.steering.layout);
  const [touchScreen, setTouchScreen] = useState(coarse);
  useEffect(() => {
    const media = window.matchMedia?.(coarsePointer);
    if (!media) return;
    const follow = () => setTouchScreen(media.matches);
    follow();
    media.addEventListener("change", follow);
    return () => media.removeEventListener("change", follow);
  }, []);
  const pad =
    layout === "auto" ? steeringDefault !== "slider" && touchScreen : layout === "pad";
  const swapped = useSetting((value) => value.steering.swapSides || value.leftHanded);
  const touchScale = useSetting((value) => value.touchScale);
  const touchOpacity = useSetting((value) => value.touchOpacity);
  const tiltSteering = useSetting((value) => value.tiltSteering);
  const keys = useSetting((value) => value.keys);
  const pointers = useRef(new Map<number, keyof KartControls>());
  const mouse = useRef<number | null>(null);
  const thumb = useRef<number | null>(null);
  const claimThumb = useCallback((pointerId: number) => {
    if (mouse.current !== null || thumb.current !== null) return false;
    thumb.current = pointerId;
    return true;
  }, []);
  const releaseThumb = useCallback((pointerId: number) => {
    if (thumb.current === pointerId) thumb.current = null;
  }, []);
  const [settings, setSettings] = useState(false);
  const sensitivity = useSetting((value) => value.steering.sensitivity);
  const deadzone = useSetting((value) => value.steering.deadzone);
  const preferences = useMemo(
    () => ({ sensitivity, deadzone }),
    [sensitivity, deadzone],
  );
  const mouseSteering = useSetting((value) => value.steering.mouse);
  const id = useId(),
    reduced = usePrefersReducedMotion();
  const locked = disabled || settings;
  const input = useKartControls({
    disabled: locked,
    preferences,
    onChange,
    onUseItem,
    onRecover,
    itemDisabled,
    recoveryDisabled,
    onRelease: () => {
      pointers.current.clear();
      mouse.current = null;
      thumb.current = null;
    },
  });
  const controls = input.controls,
    emit = input.touch;
  useEffect(() => {
    if (!tiltSteering) return;
    const onTilt = (event: DeviceOrientationEvent) => {
      if (event.gamma === null) return;
      emit({ steer: Math.max(-1, Math.min(1, event.gamma / 35)) });
    };
    window.addEventListener("deviceorientation", onTilt);
    return () => window.removeEventListener("deviceorientation", onTilt);
  }, [tiltSteering, emit]);
  const releaseMouse = (pointerId: number) => {
    if (mouse.current !== pointerId) return;
    mouse.current = null;
    emit({ steer: 0 });
  };
  const steerMouse = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    emit({ steer: steerFromPointer(event.clientX, box.left, box.width) });
  };
  function press(
    event: PointerEvent<HTMLButtonElement>,
    control: "gas" | "brake" | "drift",
  ) {
    if (locked) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, control);
    emit({ [control]: true });
  }
  function release(event: PointerEvent<HTMLButtonElement>) {
    const control = pointers.current.get(event.pointerId);
    if (!control) return;
    pointers.current.delete(event.pointerId);
    if (![...pointers.current.values()].includes(control)) emit({ [control]: false });
  }
  return (
    <div className="kart-controller-shell">
      <div className="kart-control-options">
        <button
          type="button"
          aria-expanded={settings}
          aria-controls={`${id}-settings`}
          onClick={() => setSettings((value) => !value)}
        >
          Controls
        </button>
      </div>
      <AnimatePresence initial={false}>
        {settings ? (
          <ControlSettings id={`${id}-settings`} reduced={reduced}>
            <div className="kart-drive-choices">
              <button
                type="button"
                aria-pressed={pad}
                onClick={() => {
                  input.reset();
                  updateSettings({ steering: { layout: pad ? "slider" : "pad" } });
                }}
              >
                {pad ? "Use steering slider" : "Use thumb pad"}
              </button>
              <button
                type="button"
                aria-pressed={swapped}
                onClick={() => {
                  input.reset();
                  updateSettings({ steering: { swapSides: !swapped } });
                }}
              >
                Swap sides
              </button>
            </div>
            <p>
              Controls released while this panel is open. The race clock keeps running.
            </p>
            <label htmlFor={`${id}-response`}>Steering response</label>
            <input
              id={`${id}-response`}
              type="range"
              min="0.5"
              max="1.5"
              step="0.05"
              value={preferences.sensitivity}
              onChange={(event) =>
                updateSettings({
                  steering: { sensitivity: Number(event.target.value) },
                })
              }
            />
            <output htmlFor={`${id}-response`}>
              {preferences.sensitivity.toFixed(2)}× · lower is gentler
            </output>
            <label htmlFor={`${id}-deadzone`}>Gamepad deadzone</label>
            <input
              id={`${id}-deadzone`}
              type="range"
              min="0.05"
              max="0.4"
              step="0.01"
              value={preferences.deadzone}
              onChange={(event) =>
                updateSettings({ steering: { deadzone: Number(event.target.value) } })
              }
            />
            <output htmlFor={`${id}-deadzone`}>
              {Math.round(preferences.deadzone * 100)}%
            </output>
            <label>
              <input
                type="checkbox"
                checked={mouseSteering}
                onChange={(event) =>
                  updateSettings({ steering: { mouse: event.target.checked } })
                }
              />{" "}
              Enable mouse steering area
            </label>
            <p>
              Keyboard: {keysText(keys, "gas")} accelerate · {keysText(keys, "left")} /{" "}
              {keysText(keys, "right")} steer · {keysText(keys, "drift")} drift ·{" "}
              {keysText(keys, "item")} item · {keysText(keys, "recover")} back to track.
              Change keys on the Settings page.
            </p>
            {extraSettings}
            <p>
              Gamepad: A: accelerate · B: brake · RB/RT: drift · X: item · Y: back to
              track. Release the controls after connecting or resuming.
            </p>
            <button
              type="button"
              onClick={() => {
                updateSettings({ steering: defaultSettings.steering });
                input.reset();
              }}
            >
              Reset control settings
            </button>
            <button type="button" onClick={() => setSettings(false)}>
              Back to driving
            </button>
          </ControlSettings>
        ) : null}
      </AnimatePresence>
      <AnimatePresence initial={false}>
        {mouseSteering ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            className="kart-mouse-steering"
            role="group"
            aria-label="Mouse steering area"
            aria-disabled={locked}
            tabIndex={0}
            onPointerDown={(event) => {
              if (
                locked ||
                event.pointerType !== "mouse" ||
                event.button !== 0 ||
                mouse.current !== null ||
                thumb.current !== null
              )
                return;
              event.preventDefault();
              event.currentTarget.focus();
              mouse.current = event.pointerId;
              event.currentTarget.setPointerCapture(event.pointerId);
              steerMouse(event);
            }}
            onPointerMove={(event) => {
              if (mouse.current !== event.pointerId) return;
              if (locked || !(event.buttons & 1)) releaseMouse(event.pointerId);
              else steerMouse(event);
            }}
            onPointerUp={(event) => releaseMouse(event.pointerId)}
            onPointerCancel={(event) => releaseMouse(event.pointerId)}
            onLostPointerCapture={(event) => releaseMouse(event.pointerId)}
            onBlur={() => {
              if (mouse.current !== null) releaseMouse(mouse.current);
            }}
          >
            Hold the left mouse button here to steer. Use {keysText(keys, "gas")} to
            accelerate.
          </motion.div>
        ) : null}
      </AnimatePresence>
      <AnimatePresence initial={false}>
        {input.gamepad ? (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            className="kart-gamepad-status"
            role="status"
          >
            Gamepad connected
          </motion.p>
        ) : null}
      </AnimatePresence>
      {!pad ? (
        <p className="kart-keyboard-hint">
          {keysText(keys, "gas")} to accelerate · {keysText(keys, "drift")} to drift
        </p>
      ) : null}
      <div
        className="kart-controller"
        data-swapped={swapped}
        aria-label="Kart touch controls"
        style={
          {
            "--touch-scale": touchScale,
            opacity: touchOpacity,
          } as CSSProperties
        }
      >
        <div className="kart-steering">
          <label htmlFor="kart-steering">
            {pad ? "Slide to steer" : "Steer left / right"}
          </label>
          {pad ? (
            <SteeringPad
              value={controls.steer}
              disabled={locked}
              releaseToken={input.releaseToken}
              claimPointer={claimThumb}
              releasePointer={releaseThumb}
              absolute={steeringDefault === "pad-absolute"}
              onChange={(steer) => emit({ steer })}
            />
          ) : (
            <input
              id="kart-steering"
              aria-label="Steering"
              data-kart-steering
              type="range"
              min={-1}
              max={1}
              step={0.01}
              value={controls.steer}
              disabled={locked}
              onChange={(event) => emit({ steer: Number(event.target.value) })}
              onPointerDown={(event) => {
                if (!claimThumb(event.pointerId)) event.preventDefault();
              }}
              onPointerUp={(event) => {
                if (thumb.current === null || thumb.current === event.pointerId) {
                  releaseThumb(event.pointerId);
                  emit({ steer: 0 });
                }
              }}
              onPointerCancel={(event) => {
                if (thumb.current === null || thumb.current === event.pointerId) {
                  releaseThumb(event.pointerId);
                  emit({ steer: 0 });
                }
              }}
              onBlur={() => {
                thumb.current = null;
                emit({ steer: 0 });
              }}
            />
          )}
          <span aria-hidden="true">
            ← &nbsp; {Math.round(controls.steer * 100)} &nbsp; →
          </span>
        </div>
        <div className="kart-pedals">
          {sliderPedals.map(([control, key, label]) => (
            <button
              key={control}
              type="button"
              className={`kart-pedal kart-pedal-${control}`}
              aria-label={label}
              aria-pressed={controls[control]}
              disabled={locked}
              onPointerDown={(event) => press(event, control)}
              onPointerUp={release}
              onPointerCancel={release}
              onLostPointerCapture={release}
              onKeyDown={(event) => {
                if (event.key === " " || event.key === "Enter") {
                  event.preventDefault();
                  if (!locked) emit({ [control]: true });
                }
              }}
              onKeyUp={(event) => {
                if (event.key === " " || event.key === "Enter") {
                  event.preventDefault();
                  emit({ [control]: false });
                }
              }}
              onBlur={() => emit({ [control]: false })}
            >
              <strong>{key}</strong>
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
