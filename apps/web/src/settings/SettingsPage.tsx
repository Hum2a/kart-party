import { appVersion, buildCommit } from "../version";
import { feedbackUrl } from "../ui/feedback";
import { useId, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { kartPaints } from "@kart-party/game";
import { Button, LinkButton, Segmented } from "../ui/primitives";
import { SoundSettings } from "../audio/SoundSettings";
import { useMusic } from "../audio/use-music";
import {
  usePrefersReducedMotion,
  useSystemReducedMotion,
} from "../anim/use-reduced-motion";
import { promptInstall, useInstallState } from "../pwa/install";
import { KeyBindings } from "./KeyBindings";
import { UnlockList } from "../unlocks/UnlockViews";
import { paintHex } from "./paint";
import { resetSettings, updateSettings, useSettings } from "./settings";
import {
  clearStoredData,
  storageHealth,
  storedSummary,
  useStorageHealth,
} from "../storage-health";

function Section({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="panel grid gap-4 p-5">
      <div>
        <h2 id={id} className="wordmark text-2xl">
          {title}
        </h2>
        {intro ? <p className="text-muted">{intro}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Range({
  label,
  value,
  min,
  max,
  step,
  shown,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  shown: string;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <div className="flex justify-between gap-3 text-sm font-bold">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="tabular-nums text-muted">
          {shown}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-[var(--accent)]"
      />
    </div>
  );
}

function Toggle({
  label,
  note,
  checked,
  onChange,
}: {
  label: string;
  note?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        className="mt-1 size-5 shrink-0 accent-[var(--accent)]"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>
        <span className="font-bold">{label}</span>
        {note ? <span className="block text-sm text-muted">{note}</span> : null}
      </span>
    </label>
  );
}

/** Everything a racer can change, saved on this device. */
export function SettingsPage() {
  useMusic("menu");
  const settings = useSettings();
  const reduced = usePrefersReducedMotion();
  const systemReduced = useSystemReducedMotion();
  const install = useInstallState();
  const [confirmReset, setConfirmReset] = useState(false);
  const [notice, setNotice] = useState("");
  const [resetNotice, setResetNotice] = useState("");
  const { steering } = settings;
  return (
    <main className="mx-auto grid max-w-3xl gap-6 px-4 pb-16 pt-8">
      <header className="grid gap-3">
        <LinkButton
          to="/"
          variant="secondary"
          className="min-h-10 justify-self-start px-3 text-base"
        >
          ← Home
        </LinkButton>
        <h1 className="wordmark text-4xl sm:text-5xl">Settings</h1>
        <p className="text-muted">Saved on this device. Changes apply straight away.</p>
      </header>

      <Section title="Graphics" intro="Lower detail keeps older phones smooth.">
        <Segmented
          label="Detail"
          value={settings.graphics}
          onChange={(graphics) => updateSettings({ graphics })}
          options={[
            { value: "auto", label: "Auto", note: "adjusts as you drive" },
            { value: "high", label: "High" },
            { value: "low", label: "Low" },
          ]}
        />
        <Segmented
          label="Frame rate"
          value={settings.frameCap}
          onChange={(frameCap) => updateSettings({ frameCap })}
          options={[
            { value: "auto", label: "Auto", note: "matches your device" },
            { value: "30", label: "30 fps", note: "saves battery" },
            { value: "45", label: "45 fps" },
            { value: "60", label: "60 fps" },
            { value: "uncapped", label: "Uncapped" },
          ]}
        />
        <Toggle
          label="Battery saver"
          note="Caps the race at 30 fps and softens resolution. The race itself is unchanged."
          checked={settings.batterySaver}
          onChange={(batterySaver) => updateSettings({ batterySaver })}
        />
        <Segmented
          label="Kart shadows"
          value={settings.shadows}
          onChange={(shadows) => updateSettings({ shadows })}
          options={[
            { value: "auto", label: "Auto", note: "off at low detail" },
            { value: "on", label: "On" },
            { value: "off", label: "Off" },
          ]}
        />
        <Segmented
          label="Camera"
          value={settings.camera}
          onChange={(camera) => updateSettings({ camera })}
          options={[
            { value: "close", label: "Close" },
            { value: "normal", label: "Normal" },
            { value: "far", label: "Far", note: "see more track" },
          ]}
        />
      </Section>

      <Section title="Sound">
        <SoundSettings />
      </Section>

      <Section
        title="Controls"
        intro="Touch, keyboard and gamepad all work at once. Steering response changes how sharply a small push turns."
      >
        <Segmented
          label="Touch steering"
          value={steering.layout}
          onChange={(layout) => updateSettings({ steering: { layout } })}
          options={[
            { value: "auto", label: "Auto" },
            { value: "pad", label: "Thumb pad" },
            { value: "slider", label: "Slider" },
          ]}
        />
        <Toggle
          label="Swap touch sides"
          note="Steer with your right thumb and press the pedals with your left."
          checked={steering.swapSides}
          onChange={(swapSides) => updateSettings({ steering: { swapSides } })}
        />
        <Range
          label="Steering response"
          value={steering.sensitivity}
          min={0.5}
          max={1.5}
          step={0.05}
          shown={`${steering.sensitivity.toFixed(2)}× · lower is gentler`}
          onChange={(sensitivity) => updateSettings({ steering: { sensitivity } })}
        />
        <Range
          label="Gamepad deadzone"
          value={steering.deadzone}
          min={0.05}
          max={0.4}
          step={0.01}
          shown={`${Math.round(steering.deadzone * 100)}%`}
          onChange={(deadzone) => updateSettings({ steering: { deadzone } })}
        />
        <Toggle
          label="Mouse steering area"
          note="Hold the left mouse button over a strip under the race to steer."
          checked={steering.mouse}
          onChange={(mouse) => updateSettings({ steering: { mouse } })}
        />
        <div className="grid gap-2">
          <h3 className="text-sm font-bold uppercase tracking-wide text-muted">
            Keyboard
          </h3>
          <KeyBindings />
        </div>
        <p className="text-sm text-muted">
          Gamepad: left stick steers, A accelerates, B brakes, RB or RT drifts, X uses
          your item and Y puts you back on the track.
        </p>
      </Section>

      <Section title="Accessibility">
        <Segmented
          label="Motion"
          value={settings.motion}
          onChange={(motion) => updateSettings({ motion })}
          options={[
            {
              value: "system",
              label: "Follow my device",
              note: systemReduced ? "reduced now" : undefined,
            },
            { value: "reduce", label: "Always reduce" },
          ]}
        />
        <p className="text-sm text-muted">
          Reduced motion uses a steady top-down camera, turns off camera sway, confetti
          and screen shake, and makes menus fade instead of slide.
        </p>
        <Toggle
          label="Colour-blind-safe kart paint"
          note="Draws every paint from a palette that stays distinct with colour blindness. Paint names stay the same, on this device only."
          checked={settings.colourSafe}
          onChange={(colourSafe) => updateSettings({ colourSafe })}
        />
        <Range
          label="HUD size"
          value={settings.hudScale}
          min={0.8}
          max={1.3}
          step={0.05}
          shown={`${Math.round(settings.hudScale * 100)}%`}
          onChange={(hudScale) => updateSettings({ hudScale })}
        />
        <Range
          label="Text size"
          value={settings.textScale}
          min={0.9}
          max={1.4}
          step={0.05}
          shown={`${Math.round(settings.textScale * 100)}%`}
          onChange={(textScale) => updateSettings({ textScale })}
        />
        <Toggle
          label="High contrast"
          note="Stronger text and panel contrast across menus and the HUD."
          checked={settings.highContrast}
          onChange={(highContrast) => updateSettings({ highContrast })}
        />
        <Toggle
          label="Sound captions"
          note="Shows captions for important race sounds, like item hits and the final lap."
          checked={settings.captions}
          onChange={(captions) => updateSettings({ captions })}
        />
        <Toggle
          label="Auto-accelerate"
          note="The kart accelerates by itself; you steer, brake and drift."
          checked={settings.autoAccelerate}
          onChange={(autoAccelerate) => updateSettings({ autoAccelerate })}
        />
        <Toggle
          label="Steering assist"
          note="Gently steadies steering towards the racing line."
          checked={settings.steeringAssist}
          onChange={(steeringAssist) => updateSettings({ steeringAssist })}
        />
        <Range
          label="Touch control size"
          value={settings.touchScale}
          min={0.8}
          max={1.4}
          step={0.05}
          shown={`${Math.round(settings.touchScale * 100)}%`}
          onChange={(touchScale) => updateSettings({ touchScale })}
        />
        <Range
          label="Touch control opacity"
          value={settings.touchOpacity}
          min={0.4}
          max={1}
          step={0.05}
          shown={`${Math.round(settings.touchOpacity * 100)}%`}
          onChange={(touchOpacity) => updateSettings({ touchOpacity })}
        />
        <Toggle
          label="Left-handed touch layout"
          note="Pedals on the left, steering on the right."
          checked={settings.leftHanded}
          onChange={(leftHanded) => updateSettings({ leftHanded })}
        />
        <Toggle
          label="Tilt steering"
          note="Tilt your phone to steer. Needs motion permission on some phones."
          checked={settings.tiltSteering}
          onChange={(tiltSteering) => updateSettings({ tiltSteering })}
        />
        <ul className="flex flex-wrap gap-2" aria-label="Kart paint preview">
          {kartPaints.map((paint) => (
            <li
              key={paint.id}
              className="flex items-center gap-1.5 text-sm"
              title={paint.name}
            >
              <motion.span
                aria-hidden="true"
                className="size-6 rounded-full border-2 border-background shadow"
                animate={{ backgroundColor: paintHex(paint.id, settings.colourSafe) }}
                transition={{ duration: reduced ? 0 : 0.25 }}
              />
              {paint.name}
            </li>
          ))}
        </ul>
      </Section>

      <Section
        title="Unlocks"
        intro="Paints and drivers earned from Grand Prix results, kept on this device."
      >
        <UnlockList />
      </Section>

      <Section
        title="Driving school"
        intro="Six short steps: accelerate, steer, drift, boost, items and getting back on the track."
      >
        <p className="text-muted">
          {settings.schoolDone ? "You have been through it." : "Not taken yet."}
        </p>
        <LinkButton to="/school" variant="secondary" className="justify-self-start">
          {settings.schoolDone ? "Take it again" : "Start the driving school"}
        </LinkButton>
      </Section>

      <Section
        title="Install"
        intro="Add Kart Party to your home screen. Once installed, practice races work offline."
      >
        {install === "installed" ? (
          <p className="font-bold">Kart Party is installed on this device.</p>
        ) : install === "ready" ? (
          <Button
            className="justify-self-start"
            onClick={async () => {
              const accepted = await promptInstall();
              setNotice(accepted ? "Installing…" : "Not installed.");
            }}
          >
            Install Kart Party
          </Button>
        ) : (
          <p className="text-muted">
            Your browser has not offered to install yet. On iPhone and iPad, tap Share,
            then Add to Home Screen. In other browsers, look for Install in the menu.
          </p>
        )}
        <p className="text-sm text-muted" aria-live="polite">
          {notice}
        </p>
      </Section>

      <StoredDataSection />

      <Section
        title="About Kart Party"
        intro={`Version ${appVersion} (build ${buildCommit})`}
      >
        <div className="flex flex-wrap gap-2">
          <LinkButton to="/whats-new" variant="secondary">
            What’s new
          </LinkButton>
          <a
            className="skin-control inline-flex min-h-11 items-center px-4 font-bold underline"
            href={feedbackUrl({ graphics: settings.graphics })}
            target="_blank"
            rel="noreferrer"
          >
            Send feedback
          </a>
          <Button
            variant="secondary"
            onClick={async () => {
              const debug = [
                `Kart Party ${appVersion} (${buildCommit})`,
                `Browser: ${navigator.userAgent}`,
                `Graphics: ${settings.graphics}`,
                `Storage: ${storageHealth()}`,
                `Screen: ${window.innerWidth}x${window.innerHeight}`,
              ].join("\n");
              try {
                await navigator.clipboard.writeText(debug);
                setNotice("Debug info copied. It contains no personal data.");
              } catch {
                setNotice(debug);
              }
            }}
          >
            Copy debug info
          </Button>
        </div>
        <p className="text-sm text-muted" aria-live="polite">
          {notice}
        </p>
      </Section>

      <section className="grid gap-3">
        <AnimatePresence mode="wait" initial={false}>
          {confirmReset ? (
            <motion.div
              key="confirm"
              className="flex flex-wrap items-center gap-2"
              initial={{ opacity: 0, y: reduced ? 0 : 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              <span className="font-bold">Reset every setting on this device?</span>
              <Button
                variant="secondary"
                onClick={() => {
                  resetSettings();
                  setConfirmReset(false);
                  setResetNotice("Settings are back to the defaults.");
                }}
              >
                Reset
              </Button>
              <Button variant="secondary" onClick={() => setConfirmReset(false)}>
                Keep my settings
              </Button>
            </motion.div>
          ) : (
            <motion.div
              key="ask"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              <Button
                variant="secondary"
                onClick={() => {
                  setResetNotice("");
                  setConfirmReset(true);
                }}
              >
                Reset all settings
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
        <p className="text-sm text-muted" aria-live="polite">
          {resetNotice}
        </p>
      </section>
    </main>
  );
}

function StoredDataSection() {
  const health = useStorageHealth();
  const [items, setItems] = useState(() => storedSummary());
  const [confirmClear, setConfirmClear] = useState(false);
  const [message, setMessage] = useState("");
  const totalKb = Math.max(
    1,
    Math.round(items.reduce((sum, i) => sum + i.bytes, 0) / 1024),
  );
  return (
    <Section
      title="Data on this device"
      intro="Records, unlocks and settings live in this browser. The Privacy page explains the little that a room or leaderboard keeps."
    >
      {health === "blocked" ? (
        <p role="alert" className="font-bold">
          Saving is not working in this browser, so new records and settings will not be
          kept. Private browsing or a full storage quota can cause this.
        </p>
      ) : null}
      {items.length === 0 ? (
        <p className="text-muted">Nothing stored yet.</p>
      ) : (
        <>
          <ul className="grid gap-1">
            {items.map((item) => (
              <li key={item.label} className="flex justify-between gap-3">
                <span>{item.label}</span>
                <span className="tabular-nums text-muted">
                  {Math.max(1, Math.round(item.bytes / 1024))} KB
                </span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">About {totalKb} KB in total.</p>
          {confirmClear ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">
                Delete all Kart Party data on this device? Records and unlocks cannot be
                recovered.
              </span>
              <Button
                variant="danger"
                onClick={() => {
                  const removed = clearStoredData();
                  setItems(storedSummary());
                  setConfirmClear(false);
                  setMessage(
                    removed > 0 ? "Stored data cleared." : "Nothing was stored.",
                  );
                }}
              >
                Clear everything
              </Button>
              <Button variant="secondary" onClick={() => setConfirmClear(false)}>
                Keep my data
              </Button>
            </div>
          ) : (
            <Button
              variant="secondary"
              className="justify-self-start"
              onClick={() => setConfirmClear(true)}
            >
              Clear stored data
            </Button>
          )}
        </>
      )}
      <p className="text-sm text-muted" aria-live="polite">
        {message}
      </p>
      <LinkButton to="/privacy" variant="secondary" className="justify-self-start">
        Read the privacy note
      </LinkButton>
    </Section>
  );
}
