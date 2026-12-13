import type { RoomSettings } from "@kart-party/game";
import { Segmented } from "../ui/primitives";

/** The race rules shared by practice and online rooms, apart from the track. */
export type RaceRules = Pick<
  RoomSettings,
  | "laps"
  | "cpu"
  | "cpuLevel"
  | "items"
  | "speedClass"
  | "mirror"
  | "weather"
  | "bumping"
  | "itemFrequency"
>;

const itemNotes = {
  off: "No item boxes",
  classic: "Turbo, Bubble shield, Oil slick",
  all: "All seven, catch-up luck",
} as const;

export function RaceOptions({
  value,
  onChange,
  timeTrial = false,
}: {
  value: RaceRules;
  onChange: (next: RaceRules) => void;
  timeTrial?: boolean;
}) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Segmented
        label="Laps"
        value={value.laps}
        onChange={(laps) => onChange({ ...value, laps })}
        options={[1, 2, 3, 4, 5].map((n) => ({
          value: n as RaceRules["laps"],
          label: String(n),
        }))}
      />
      <Segmented
        label="Engine class"
        value={value.speedClass}
        onChange={(speedClass) => onChange({ ...value, speedClass })}
        options={[
          { value: "50", label: "50cc", note: "Gentle" },
          { value: "100", label: "100cc" },
          { value: "150", label: "150cc", note: "Fast" },
        ]}
      />
      <Segmented
        label="Weather"
        value={value.weather}
        onChange={(weather) => onChange({ ...value, weather })}
        options={[
          { value: "dry", label: "Dry" },
          { value: "wet", label: "Wet", note: "Slippery" },
          { value: "sunset", label: "Sunset" },
          { value: "night", label: "Night" },
        ]}
      />
      <Segmented
        label="Course"
        value={value.mirror ? "mirror" : "normal"}
        onChange={(course) => onChange({ ...value, mirror: course === "mirror" })}
        options={[
          { value: "normal", label: "Normal" },
          { value: "mirror", label: "Mirrored" },
        ]}
      />
      {!timeTrial ? (
        <>
          <Segmented
            label="CPU racers"
            value={value.cpu}
            onChange={(cpu) => onChange({ ...value, cpu })}
            options={[0, 1, 3, 5, 7].map((n) => ({ value: n, label: String(n) }))}
          />
          <Segmented
            label="CPU difficulty"
            value={value.cpuLevel}
            disabled={value.cpu === 0}
            onChange={(cpuLevel) => onChange({ ...value, cpuLevel })}
            options={[
              { value: "easy", label: "Easy" },
              { value: "normal", label: "Normal" },
              { value: "hard", label: "Hard" },
            ]}
          />
          <div className="grid gap-1.5">
            <Segmented
              label="Items"
              value={value.items}
              onChange={(items) => onChange({ ...value, items })}
              options={[
                { value: "off", label: "Off" },
                { value: "classic", label: "Classic" },
                { value: "all", label: "All" },
              ]}
            />
            <p className="text-sm text-muted" aria-live="polite">
              {itemNotes[value.items]}
            </p>
          </div>
          <Segmented
            label="Item frequency"
            value={value.itemFrequency}
            disabled={value.items === "off"}
            onChange={(itemFrequency) => onChange({ ...value, itemFrequency })}
            options={[
              { value: "scarce", label: "Scarce" },
              { value: "normal", label: "Normal" },
              { value: "plenty", label: "Plenty" },
            ]}
          />
          <Segmented
            label="Bumping"
            value={value.bumping ? "on" : "off"}
            onChange={(bumping) => onChange({ ...value, bumping: bumping === "on" })}
            options={[
              { value: "on", label: "On", note: "Karts nudge" },
              { value: "off", label: "Off", note: "Ghost through" },
            ]}
          />
        </>
      ) : null}
    </div>
  );
}
