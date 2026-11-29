import { useMemo, useState } from "react";
import {
  kartTrackCatalogue,
  kartTrackId,
  polylineTrack,
  RaceSession,
  ringWalls,
  type KartTrackId,
} from "@kart-party/game";
import { usePrefersReducedMotion } from "../anim/use-reduced-motion";
import { Button, LinkButton } from "../ui/primitives";
import KartCanvas from "./KartCanvas";
import { mapSectorPoint, mapX, mapZ } from "./navigation";
import { liveKartLookPreset } from "./live-look";
import { liveKartVfxPreset } from "./live-vfx";
import { vfxScripts, type VfxScript } from "./vfx-rehearsal";
import type { VfxCounts } from "./vfx-budget";
import type { GraphicsTier } from "./graphics";
import "./kart.css";

const tracks = new Set(kartTrackCatalogue.map((track) => track.id));
const graphicsTiers: readonly GraphicsTier[] = ["low", "balanced", "high"];

/** Development-only previews backed by the same course data and renderer as a race. */
export default function KartLab() {
  const [track, setTrack] = useState<KartTrackId>(kartTrackId);
  const [script, setScript] = useState<VfxScript>("drift");
  const [tier, setTier] = useState<GraphicsTier>("balanced");
  const [run, setRun] = useState(1);
  const [stats, setStats] = useState<VfxCounts>();
  const reducedMotion = usePrefersReducedMotion();
  const view = useMemo(
    () =>
      RaceSession.create({
        raceId: "lab",
        players: [{ playerId: "lab-driver", name: "Demo driver" }],
        trackId: track,
        laps: 1,
        cpu: 2,
        items: "all",
      }).view(null),
    [track],
  );
  const walls = polylineTrack(track)?.walls ?? ringWalls;
  const gates = Array.from({ length: 8 }, (_, index) =>
    mapSectorPoint(track, index + 1),
  );
  return (
    <main className="mx-auto grid max-w-5xl gap-5 px-4 py-8">
      <LinkButton to="/" variant="secondary" className="justify-self-start">
        Home
      </LinkButton>
      <h1 className="wordmark text-4xl">Kart development lab</h1>
      <div className="panel flex flex-wrap items-end gap-4 p-4">
        <label className="grid gap-1">
          Course
          <select
            value={track}
            onChange={(event) => {
              const selected = event.target.value as KartTrackId;
              if (tracks.has(selected)) {
                setTrack(selected);
                setRun((value) => value + 1);
              }
            }}
          >
            {kartTrackCatalogue.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          Effects rehearsal
          <select
            value={script}
            onChange={(event) => {
              setScript(event.target.value as VfxScript);
              setRun((value) => value + 1);
            }}
          >
            {vfxScripts.map((entry) => (
              <option key={entry}>{entry}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          Graphics tier
          <select
            value={tier}
            onChange={(event) => setTier(event.target.value as GraphicsTier)}
          >
            {graphicsTiers.map((entry) => (
              <option key={entry}>{entry}</option>
            ))}
          </select>
        </label>
        <Button onClick={() => setRun((value) => value + 1)}>Replay effect</Button>
      </div>
      <section className="panel overflow-hidden" aria-label="Effects preview">
        <div className="relative h-[420px]">
          <KartCanvas
            race={view}
            mobile={false}
            reducedMotion={reducedMotion}
            followPlayerId="lab-driver"
            spectator
            graphicsTier={tier}
            lookPreset={liveKartLookPreset(view.look)}
            vfxPreset={liveKartVfxPreset(view.effectsEnabled)}
            vfxRehearsal={{ script, run }}
            onVfxStats={setStats}
          />
        </div>
        <p className="p-3 tabular-nums">
          {stats
            ? `${stats.particles} particles · ${stats.skids} skid marks`
            : "Waiting for renderer statistics"}
        </p>
      </section>
      <section className="panel grid gap-2 p-4">
        <h2 className="text-xl font-bold">Collision walls and sector gates</h2>
        <svg
          viewBox="-55 -55 110 110"
          className="aspect-square w-full max-w-sm"
          role="img"
          aria-label="Course walls and eight numbered sector gates"
        >
          <g stroke="var(--accent)" strokeWidth="0.6">
            {walls.map((wall, i) => (
              <line
                key={i}
                x1={mapX(track, wall.ax)}
                y1={mapZ(track, wall.az)}
                x2={mapX(track, wall.bx)}
                y2={mapZ(track, wall.bz)}
              />
            ))}
          </g>
          <g fill="var(--highlight)" fontSize="4" textAnchor="middle">
            {gates.map((gate, i) => (
              <text key={i} x={mapX(track, gate.x)} y={mapZ(track, gate.z)}>
                {i + 1}
              </text>
            ))}
          </g>
        </svg>
        <p>{walls.length} collision segments</p>
      </section>
    </main>
  );
}
