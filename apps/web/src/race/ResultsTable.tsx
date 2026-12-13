import { AnimatePresence, motion } from "motion/react";
import { lapDurations, type RaceResult } from "@kart-party/game";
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

/** Draw a shareable result card on a canvas, entirely on this device. */
export function shareResultImage(results: readonly RaceResult[]) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#0f1226";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#ff5a36";
  ctx.fillRect(0, 0, canvas.width, 24);
  ctx.fillStyle = "#f4f1ff";
  ctx.font = "900 84px system-ui, sans-serif";
  ctx.fillText("Kart Party", 72, 150);
  ctx.font = "700 44px system-ui, sans-serif";
  results.slice(0, 8).forEach((row, i) => {
    ctx.fillStyle = i === 0 ? "#3ee0d0" : "#f4f1ff";
    const time = row.timeMs === null ? "DNF" : formatRaceTime(row.timeMs);
    ctx.fillText(`${row.place}. ${row.name}  ${time}`, 72, 280 + i * 110);
  });
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "kart-party-result.png";
    link.click();
    URL.revokeObjectURL(url);
  }, "image/png");
}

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
      <div>
        <button
          type="button"
          className="min-h-10 rounded-full border border-line px-4 font-bold"
          onClick={() => shareResultImage(results)}
        >
          Share result image
        </button>
      </div>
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
                <p className="pl-13 text-sm text-highlight">
                  Best lap {formatRaceTime(Math.min(...lapDurations(row.lapsMs)))}
                </p>
              ) : null}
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
