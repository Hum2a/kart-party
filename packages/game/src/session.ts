import {
  createKartRace,
  reduceKart,
  reduceKartTimeline,
  kartItemRefusal,
  projectKartRace,
  kartStandings,
  type KartRace,
  type KartTimedInput,
} from "./kart/kart.ts";
import {
  kartInputGapMs,
  kartInputSchema,
  kartLimitMs,
  kartNeutral,
  type KartRaceView,
  type KartTrackId,
  type KartLaps,
} from "./kart/kart-race-schema.ts";
import { kartFinishSchema } from "./kart/kart-rollback-schema.ts";
import { isKartCpuId, type KartCpuLevel } from "./kart/kart-cpu.ts";
import type { KartSpeedClass } from "./kart/kart-driving.ts";
import type { KartBody, KartWeather } from "./kart/kart-bodies.ts";
import { kartItemSchema, type KartItem } from "./kart/kart-powers.ts";
import type { KartItemRules } from "./kart/kart-item-rules.ts";
import type { RaceResult } from "./protocol.ts";
import type { KartRetirement } from "./kart/kart-recap.ts";

/** After the first racer crosses the line, everyone else has this long to finish. */
export const finishGraceMs = 30_000;
/** How far a restored race jumps its revision; above the ticks between saves. */
const restoreRevisionGap = 16;

export const raceItemModes = ["off", "classic", "all"] as const;
export type RaceItemMode = (typeof raceItemModes)[number];

/** Every item, with boxes favouring catch-up items for racers at the back. */
export const allItemRules: KartItemRules = {
  version: 2,
  allowed: [...kartItemSchema.options] as KartItem[],
  luck: "position",
};
/** Turbo, Bubble shield and Oil slick on a fixed rotation. */
export const classicItemRules: KartItemRules = { version: 1 };

export type RaceSetup = {
  raceId: string;
  players: readonly { playerId: string; name: string; body?: KartBody }[];
  trackId: KartTrackId;
  laps: KartLaps;
  cpu: number;
  cpuLevel?: KartCpuLevel;
  speedClass?: KartSpeedClass;
  /** Older callers pass a boolean: true is every item, false is none. */
  items: RaceItemMode | boolean;
  mirror?: boolean;
  weather?: KartWeather;
  bumping?: boolean;
};

export function raceItemMode(items: RaceSetup["items"]): RaceItemMode {
  return items === true ? "all" : items === false ? "off" : items;
}

type Queue = { at: number; lastSequence: number; pending: KartTimedInput[] };
export type SessionResult = { ok: true } | { ok: false; message: string };

/**
 * One race, driven by injected race time (milliseconds since GO). Both the
 * online room and offline practice run a race through this class, so the two
 * modes share input pacing, checkpoint timing, items and recovery.
 *
 * The race itself is plain JSON and is the only durable state. Queued controls
 * live in memory and are folded into the race on the next tick; a restart
 * loses at most one tick of steering, never an accepted finish.
 */
export class RaceSession {
  race: KartRace;
  private queues = new Map<string, Queue>();

  constructor(race: KartRace) {
    this.race = race;
  }

  /**
   * A race loaded from storage. Ticks after the last save may already have
   * sent phones higher revisions, so skip past them: a phone ignores a race
   * seed whose revision it has already seen.
   */
  static restore(race: KartRace): RaceSession {
    if (!race.ended)
      race = {
        ...race,
        checkpointRevision: (race.checkpointRevision ?? 0) + restoreRevisionGap,
      };
    return new RaceSession(race);
  }

  /** Every change to the race is a new revision, so phones can tell fresh seeds from stale ones. */
  private commit(next: KartRace) {
    const revision = (this.race.checkpointRevision ?? 0) + 1;
    next.checkpointRevision = revision;
    this.race = next;
    return next;
  }

  static create(setup: RaceSetup): RaceSession {
    const items = raceItemMode(setup.items);
    let race = createKartRace(setup.raceId, setup.players, {
      seedGrid: true,
      trackId: setup.trackId,
      laps: setup.laps,
      cpu: setup.cpu,
      cpuLevel: setup.cpuLevel ?? "normal",
      speedClass: setup.speedClass ?? "100",
      itemRules: items === "all" ? allItemRules : classicItemRules,
      mirror: setup.mirror,
      weather: setup.weather,
      bumping: setup.bumping,
    });
    // The first throttle after GO can earn a start boost.
    race.launchVersion = 1;
    race.opponentsEnabled = true;
    race.recapVersion = 1;
    // Effects and the daylight look are on; each device still scales them to its graphics tier.
    race.effectsEnabled = true;
    race.look = "daylight";
    if (items === "off")
      race = reduceKart(race, { type: "items-spawning", enabled: false });
    return new RaceSession(race);
  }

  /** A human still racing in this race. CPU karts never take controls. */
  private racing(playerId: string) {
    return this.race.drivers.some(
      (driver) =>
        driver.playerId === playerId && !driver.cpu && driver.status === "RACING",
    );
  }

  /** Queue one control message, stamped with the race time it arrived. */
  input(playerId: string, raw: unknown, elapsedMs: number): boolean {
    const parsed = kartInputSchema.safeParse(raw);
    if (
      !parsed.success ||
      this.race.ended ||
      isKartCpuId(playerId) ||
      parsed.data.raceId !== this.race.raceId ||
      !this.racing(playerId) ||
      !Number.isFinite(elapsedMs)
    )
      return false;
    const previouslyApplied = this.race.drivers.find(
      (driver) => driver.playerId === playerId,
    )!;
    if (parsed.data.sequence <= previouslyApplied.sequence) return false;
    const previous = this.queues.get(playerId);
    if (
      previous &&
      (elapsedMs - previous.at < kartInputGapMs ||
        parsed.data.sequence <= previous.lastSequence)
    )
      return false;
    const at = Math.max(this.race.elapsedMs, Math.floor(elapsedMs));
    this.queues.set(playerId, {
      at: elapsedMs,
      lastSequence: parsed.data.sequence,
      pending: [
        ...(previous?.pending ?? []),
        { playerId, elapsed: at, input: parsed.data },
      ].slice(-4),
    });
    return true;
  }

  /** Fold queued controls into the race and step it to `elapsedMs`. */
  tick(elapsedMs: number): KartRace {
    const pending = [...this.queues.values()].flatMap((queue) => queue.pending);
    for (const queue of this.queues.values()) queue.pending = [];
    let next = reduceKartTimeline(
      this.race,
      pending,
      Math.min(elapsedMs, this.finishDeadline(this.race) ?? Infinity),
    );
    const deadline = this.finishDeadline(next);
    // A delayed tick can span both the first crossing and its finish window.
    // Replay that interval only up to the newly established deadline.
    if (
      deadline !== undefined &&
      next.elapsedMs > deadline &&
      deadline >= this.race.elapsedMs
    )
      next = reduceKartTimeline(this.race, pending, deadline);
    if (!next.ended && deadline !== undefined && next.elapsedMs >= deadline)
      next = reduceKart(next, { type: "end", reason: "finish-window" });
    this.commit(next);
    return next;
  }

  private finishDeadline(race: KartRace): number | undefined {
    const first = race.drivers.reduce(
      (earliest, driver) =>
        !driver.cpu && driver.status === "FINISHED"
          ? Math.min(earliest, driver.lapTimeMs ?? Infinity)
          : earliest,
      Infinity,
    );
    const deadline = first + finishGraceMs;
    return deadline < (race.timeLimitMs ?? kartLimitMs) ? deadline : undefined;
  }

  /** Compatibility for device-timed races saved before shared timing. */
  finish(playerId: string, raw: unknown): SessionResult {
    const report = kartFinishSchema.safeParse(raw);
    if (!report.success)
      return { ok: false, message: "Invalid finish time or lap splits." };
    if (report.data.raceId !== this.race.raceId)
      return { ok: false, message: "That race has already ended." };
    if (this.race.timingMode !== "device-v1")
      return { ok: false, message: "The race clock records your finish at the line." };
    const driver = this.race.drivers.find(
      (candidate) => candidate.playerId === playerId,
    );
    if (
      driver?.status === "FINISHED" &&
      driver.lapTimeMs === report.data.elapsedMs &&
      driver.lapTimes?.every((time, index) => time === report.data.lapsMs[index]) &&
      driver.lapTimes.length === report.data.lapsMs.length
    )
      return { ok: true };
    if (this.race.ended) return { ok: false, message: "That race has already ended." };
    const next = reduceKart(this.race, {
      type: "device-finish",
      playerId,
      ...report.data,
    });
    if (next === this.race)
      return { ok: false, message: "That finish cannot be accepted in this race." };
    this.commit(next);
    this.queues.delete(playerId);
    return { ok: true };
  }

  useItem(playerId: string, raceId: string, elapsedMs: number): SessionResult {
    if (raceId !== this.race.raceId || !this.racing(playerId))
      return { ok: false, message: "Items work only while you are racing." };
    this.tick(elapsedMs);
    const refusal = kartItemRefusal(this.race, playerId);
    if (refusal) return { ok: false, message: refusal };
    const next = reduceKart(this.race, { type: "use-power", playerId });
    if (next === this.race)
      return { ok: false, message: "Drive through an item box first." };
    this.commit(next);
    return { ok: true };
  }

  recover(playerId: string, raceId: string, elapsedMs: number): SessionResult {
    if (raceId !== this.race.raceId || !this.racing(playerId))
      return { ok: false, message: "Recovery works only while you are racing." };
    this.tick(elapsedMs);
    const next = reduceKart(this.race, { type: "recover", playerId });
    if (next === this.race)
      return { ok: false, message: "Wait two seconds before recovering again." };
    this.commit(next);
    const queue = this.queues.get(playerId);
    if (queue) queue.pending = [];
    return { ok: true };
  }

  retire(
    playerId: string,
    raceId: string,
    elapsedMs: number,
    reason: KartRetirement = "retired",
  ): SessionResult {
    if (raceId !== this.race.raceId)
      return { ok: false, message: "That race has already ended." };
    const driver = this.race.drivers.find((row) => row.playerId === playerId);
    if (driver?.status === "DNF" && driver.dnfReason === reason) return { ok: true };
    if (!this.racing(playerId))
      return { ok: false, message: "Only a driver in this race can retire." };
    this.tick(elapsedMs);
    const next = reduceKart(this.race, { type: "retire", playerId, reason });
    if (next === this.race)
      return { ok: false, message: "Your result has already been recorded." };
    this.commit(next);
    this.queues.delete(playerId);
    return { ok: true };
  }

  /** Freeze every kart, for example when the race is abandoned. */
  end(): KartRace {
    this.commit(reduceKart(this.race, { type: "end" }));
    this.queues.clear();
    return this.race;
  }

  forget(playerId: string): void {
    this.queues.delete(playerId);
    const driver = this.race.drivers.find(
      (candidate) => candidate.playerId === playerId,
    );
    if (driver?.status === "RACING") {
      driver.input = { ...kartNeutral };
      driver.inputUntil = this.race.elapsedMs;
    }
  }

  setDisconnected(playerId: string, disconnected: boolean): void {
    const driver = this.race.drivers.find((row) => row.playerId === playerId);
    if (!driver || driver.status !== "RACING") return;
    driver.disconnected = disconnected;
    if (disconnected) this.forget(playerId);
  }

  view(selfPlayerId: string | null): KartRaceView {
    const view = projectKartRace(this.race, selfPlayerId, 0);
    const deadline = this.finishDeadline(this.race);
    return deadline === undefined ? view : { ...view, finishDeadlineMs: deadline };
  }
}

/** Final places for the results screen: humans and CPU racers, in finishing order. */
export function raceResults(race: KartRace): RaceResult[] {
  const drivers = new Map(race.drivers.map((driver) => [driver.playerId, driver]));
  return kartStandings(race, 0).map((row) => {
    const driver = drivers.get(row.playerId)!;
    return {
      playerId: row.playerId,
      name: row.name,
      place: row.place,
      timeMs:
        row.finished && typeof row.timeMs === "number" ? Math.round(row.timeMs) : null,
      cpu: Boolean(row.cpu),
      ...(driver.dnfReason ? { dnfReason: driver.dnfReason } : {}),
      ...(driver.lapTimes?.length ? { lapsMs: [...driver.lapTimes] } : {}),
    };
  });
}
