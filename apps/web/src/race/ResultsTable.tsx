import { AnimatePresence, motion } from "motion/react";
import { kartCpuPersonalities, lapDurations, type RaceResult } from "@kart-party/game";
import { formatRaceTime } from "../practice/records";
import { usePrefersReducedMotion } from "../anim/use-reduced-motion";
import { dnfReasonLabel } from "./result-copy";
import { StorageNotice } from "../ui/StorageNotice";

const ordinal = (n: number) => {
  const tens = n % 100;
  const suffix =
    tens >= 11 && tens <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${suffix}`;
};

export function ResultsTable({
  results,
  selfId,
}: {
  results: readonly RaceResult[];
  selfId?: string;
}) {
  const reduced = usePrefersReducedMotion();
  return (
    <div className="grid gap-2">
      <StorageNotice />
      <ol className="grid gap-2" aria-label="Race results">
        <AnimatePresence initial>
          {results.map((row, i) => (
            <motion.li
              key={row.playerId}
              initial={{ opacity: 0, x: reduced ? 0 : -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{
                delay: reduced ? 0 : i * 0.05,
                duration: reduced ? 0.12 : 0.25,
              }}
              className={`skin-control grid gap-2 border px-3 py-2 ${
                row.playerId === selfId
                  ? "border-accent bg-[color-mix(in_srgb,var(--accent)_14%,transparent)]"
                  : "border-line"
              }`}
            >
              <div className="flex flex-wrap items-center gap-3">
                <span className="w-10 text-xl font-black italic">
                  {ordinal(row.place)}
                </span>
                <span className="min-w-0 flex-1 truncate font-bold">
                  {row.name}
                  {row.playerId === selfId ? (
                    <span className="ml-2 text-xs text-highlight">YOU</span>
                  ) : null}
                </span>
                <span className="tabular-nums text-muted">
                  {row.timeMs === null
                    ? row.dnfReason
                      ? `DNF · ${dnfReasonLabel[row.dnfReason]}`
                      : "DNF"
                    : formatRaceTime(row.timeMs)}
                </span>
              </div>
              {row.lapsMs && row.lapsMs.length > 1 ? (
                <details className="pl-13 text-sm text-muted">
                  <summary className="cursor-pointer">Lap splits</summary>
                  <ol className="grid gap-1 pt-1 tabular-nums">
                    {lapDurations(row.lapsMs).map((ms, index) => (
                      <li key={index}>
                        Lap {index + 1} · {formatRaceTime(ms)}
                      </li>
                    ))}
                  </ol>
                </details>
              ) : null}
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
    </div>
  );
}
