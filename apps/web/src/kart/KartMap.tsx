import type { SelfPrediction } from "./self-prediction";
import { useEffect, useRef, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ringCourse,
  courseFeaturePose,
  raceTrack,
  type KartRaceView,
} from "@kart-party/game";
import { mapHeadingPath, nextMapSector, mapX, mapZ } from "./navigation";
import { KartProjectileLayer } from "./KartProjectileLayer";
import { BranchPaths } from "./BranchPaths";

/** SVG broadcast map: every public pose, only the leading three numbered to avoid 50 overlapping labels. */
export function KartMap({
  race,
  personal = false,
  prediction,
  children,
}: {
  race: KartRaceView;
  personal?: boolean;
  prediction?: SelfPrediction;
  children?: ReactNode;
}) {
  const marker = useRef<SVGGElement | null>(null);
  useEffect(
    () =>
      prediction?.subscribe((pose) => {
        marker.current?.setAttribute(
          "transform",
          `translate(${mapX(race.trackId, pose.x)} ${mapZ(race.trackId, pose.z)})`,
        );
        marker.current
          ?.querySelector("[aria-label='Your heading']")
          ?.setAttribute("d", mapHeadingPath(pose.heading));
      }),
    [prediction, race.trackId],
  );
  const course = raceTrack(race.trackId, race.mirror);
  const px = (x: number) => mapX(race.trackId, x);
  const pz = (z: number) => mapZ(race.trackId, z);
  const reduced = useReducedMotion();
  const nextSector = personal ? nextMapSector(race) : undefined;
  const drivers = personal
    ? [
        ...race.participants.filter((driver) => driver.playerId === race.selfPlayerId),
        ...(race.nearby ?? [])
          .filter((driver) => driver.playerId !== race.selfPlayerId)
          .slice(0, 8),
      ]
    : race.participants;
  const leaders = new Map(
    race.leaderboard.slice(0, 3).map((row, i) => [row.playerId, i]),
  );
  return (
    <svg
      className="kart-broadcast-map"
      viewBox="-65 -65 130 130"
      role="img"
      aria-label={
        personal
          ? "Your live track position"
          : `Live race map: ${drivers.length} drivers`
      }
    >
      {course ? (
        <>
          <BranchPaths trackId={race.trackId} />
          <path
            data-track-road={course.id}
            d={(["left", "right"] as const)
              .map(
                (side) =>
                  `M${course.ribbon.map((edge) => `${px(edge[side][0])} ${pz(edge[side][1])}`).join("L")}Z`,
              )
              .join(" ")}
            fill="var(--surface)"
            fillRule="evenodd"
            stroke="var(--accent)"
            strokeWidth="0.5"
          />
        </>
      ) : (
        <>
          <circle r="59" className="kart-map-orbit" />
          <circle r="53" className="kart-map-kerb" />
          <circle r="42" className="kart-map-road" />
          <circle r="42" className="kart-map-centreline" />
          <circle r="31" className="kart-map-kerb" />
        </>
      )}
      {race.courseEnabled
        ? (course?.course ?? ringCourse).map((feature) => {
            const pose = courseFeaturePose(feature, race.elapsedMs);
            return (
              <motion.g
                key={feature.id}
                initial={false}
                animate={{
                  x: px(pose.x),
                  y: pz(pose.z),
                  rotate: (feature.heading * 180) / Math.PI,
                }}
                transition={{ duration: reduced ? 0.1 : 0.18, ease: "easeOut" }}
                aria-label={`Track ${feature.kind}`}
              >
                <rect
                  x={-feature.length / 2}
                  y={-feature.width / 2}
                  width={feature.length}
                  height={feature.width}
                  fill={
                    feature.kind === "hazard" ? "var(--foreground)" : "var(--accent)"
                  }
                />
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="var(--background)"
                  fontSize="3"
                >
                  {feature.kind === "boost" ? "»" : feature.kind === "ramp" ? "↗" : "!"}
                </text>
              </motion.g>
            );
          })
        : null}
      {course &&
        Array.from({ length: 8 }, (_, i) => {
          const along = ((i + 1) * course.route.lapLength) / 8,
            a = course.lanePoint(along, -course.halfWidth),
            b = course.lanePoint(along, course.halfWidth),
            label = course.lanePoint(along, -course.halfWidth - 4);
          return (
            <g key={`park-gate-${i}`}>
              <path
                d={`M${px(a.x)} ${pz(a.z)}L${px(b.x)} ${pz(b.z)}`}
                className="kart-map-checkpoint"
              />
              <text x={px(label.x)} y={pz(label.z)} className="kart-map-sector">
                {i === 7 ? "START" : i + 1}
              </text>
            </g>
          );
        })}
      {!course &&
        Array.from({ length: 8 }, (_, i) => {
          const a = ((i + 1) * Math.PI) / 4;
          return (
            <g key={i}>
              <path
                d={`M${Math.cos(a) * 34} ${Math.sin(a) * 34}L${Math.cos(a) * 50} ${Math.sin(a) * 50}`}
                className="kart-map-checkpoint"
              />
              <text
                x={Math.cos(a) * 57}
                y={Math.sin(a) * 57 + 1}
                className="kart-map-sector"
              >
                {i === 7 ? "START" : i + 1}
              </text>
            </g>
          );
        })}
      {race.powers?.boxes
        .filter((b) => b.available)
        .map((b) => (
          <g key={b.id} aria-label="Item box">
            <rect
              x={px(b.x) - 1.3}
              y={pz(b.z) - 1.3}
              width={2.6}
              height={2.6}
              fill="var(--accent)"
            />
            <text
              x={px(b.x)}
              y={pz(b.z) + 0.8}
              textAnchor="middle"
              fontSize="2.4"
              fill="var(--accent-foreground)"
            >
              ?
            </text>
          </g>
        ))}
      {race.powers?.oils.map((o) => (
        <circle
          key={o.id}
          cx={px(o.x)}
          cy={pz(o.z)}
          r={1.6}
          fill="var(--background)"
          stroke="var(--highlight)"
          strokeWidth={0.25}
          aria-label="Oil slick"
        />
      ))}
      {!course && (
        <>
          <path d="M34 0H50" className="kart-map-finish" />
          <text y="-2" className="kart-map-wordmark">
            KART
          </text>
          <text y="6" className="kart-map-caption">
            PARTY RING
          </text>
          <text y="13" className="kart-map-caption">
            CLOCKWISE ↻
          </text>
        </>
      )}
      <AnimatePresence initial={false}>
        {nextSector ? (
          <motion.g
            key={nextSector.sector}
            data-map-next-sector={nextSector.sector}
            aria-label={
              nextSector.sector === 8
                ? "Next sector: finish line"
                : `Next sector: ${nextSector.sector}`
            }
            transform={`translate(${px(nextSector.x)} ${pz(nextSector.z)})`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.1 : 0.18, ease: "easeOut" }}
          >
            <circle
              r="6"
              fill="var(--background)"
              stroke="var(--highlight)"
              strokeWidth="1"
            />
            <text
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="7.5"
              fill="var(--highlight)"
            >
              {nextSector.sector === 8 ? "F" : nextSector.sector}
            </text>
            <title>
              {nextSector.sector === 8
                ? "Finish line — complete the remaining sector"
                : `Next accepted sector ${nextSector.sector}`}
            </title>
          </motion.g>
        ) : null}
      </AnimatePresence>
      {children}
      {race.presentation?.version === 3 && (
        <KartProjectileLayer
          projectiles={race.presentation.items.projectiles}
          elapsedMs={race.elapsedMs}
          trackId={race.trackId}
        />
      )}
      {drivers.map((driver) => (
        <motion.g
          key={driver.playerId}
          ref={personal && driver.playerId === race.selfPlayerId ? marker : undefined}
          transform={
            prediction && driver.playerId === race.selfPlayerId
              ? `translate(${px(driver.x)} ${pz(driver.z)})`
              : undefined
          }
          data-map-player={driver.playerId}
          initial={false}
          animate={
            prediction && driver.playerId === race.selfPlayerId
              ? undefined
              : { x: px(driver.x), y: pz(driver.z) }
          }
          transition={{ duration: reduced ? 0 : 0.18, ease: "linear" }}
        >
          <title>{`#${driver.number} ${driver.name} · ${driver.status === "FINISHED" ? "Finished" : driver.status === "DNF" ? "DNF" : `${Math.round(driver.progress * 100)}%`}`}</title>
          {race.powers?.effects.some(
            (e) => e.playerId === driver.playerId && e.shieldMs > 0,
          ) ? (
            <circle
              r={personal ? 4.5 : 2.8}
              fill="none"
              stroke="var(--highlight)"
              strokeWidth={0.7}
              aria-label="Shield active"
            />
          ) : null}
          <circle
            r={personal ? 2.8 : 1.5}
            className="kart-map-dot"
            data-finished={driver.status === "FINISHED"}
          />
          {personal && driver.playerId === race.selfPlayerId ? (
            <motion.path
              aria-label="Your heading"
              fill="var(--foreground)"
              stroke="var(--background)"
              strokeWidth="0.4"
              initial={false}
              d={prediction ? mapHeadingPath(driver.heading) : undefined}
              animate={prediction ? undefined : { d: mapHeadingPath(driver.heading) }}
              transition={{ duration: reduced ? 0.1 : 0.18, ease: "easeOut" }}
            />
          ) : null}
          {(
            personal
              ? driver.playerId === race.selfPlayerId
              : leaders.has(driver.playerId)
          ) ? (
            <>
              <circle r="3.5" className="kart-map-leader-ring" />
              <text
                y={-5 - (leaders.get(driver.playerId) ?? 0) * 5}
                className="kart-map-number"
              >
                {driver.number}
              </text>
            </>
          ) : null}
        </motion.g>
      ))}
    </svg>
  );
}
