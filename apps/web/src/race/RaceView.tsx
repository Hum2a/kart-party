import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type {
  KartFinish,
  KartInput,
  KartRaceView,
  LobbyDriver,
} from "@kart-party/game";
import { RaceScreen } from "../kart/RaceScreen";
import { KartDriversContext } from "../kart/drivers-context";
import type { RaceStage } from "../kart/race-stage";

export type RaceAck = { ok: boolean; message?: string; retryable?: boolean };
type MaybeAsync<T> = T | Promise<T>;

export type RaceActions = {
  input: (input: KartInput) => void;
  finish: (report: KartFinish) => MaybeAsync<RaceAck>;
  item: (raceId: string) => MaybeAsync<RaceAck>;
  recover: (raceId: string) => MaybeAsync<RaceAck>;
};

/**
 * One race screen for practice and online rooms. It tracks the pending and
 * refused states of items, recovery and the finish report, so the racer sees
 * "sending" until the race owner answers.
 */
export function RaceView({
  stage,
  race,
  connected = true,
  actions,
  drivers,
  footer,
  initialMap,
  driveSettings,
}: {
  stage: RaceStage;
  race: KartRaceView | undefined;
  connected?: boolean;
  actions: RaceActions;
  drivers: ReadonlyMap<string, LobbyDriver>;
  footer?: ReactNode;
  initialMap?: boolean;
  driveSettings?: ReactNode;
}) {
  const [itemPending, setItemPending] = useState(false);
  const [itemNotice, setItemNotice] = useState("");
  const [recoveryPending, setRecoveryPending] = useState(false);
  const [recoveryNotice, setRecoveryNotice] = useState("");
  const [finishNotice, setFinishNotice] = useState("");
  const [pendingFinish, setPendingFinish] = useState<KartFinish>();

  const onUseItem = useCallback(
    async (raceId: string) => {
      setItemPending(true);
      setItemNotice("");
      const ack = await actions.item(raceId);
      setItemPending(false);
      setItemNotice(ack.ok ? "" : (ack.message ?? "That item could not be used."));
    },
    [actions],
  );
  const onRecover = useCallback(
    async (raceId: string) => {
      setRecoveryPending(true);
      setRecoveryNotice("");
      const ack = await actions.recover(raceId);
      setRecoveryPending(false);
      setRecoveryNotice(
        ack.ok ? "" : (ack.message ?? "Could not return to the track."),
      );
    },
    [actions],
  );
  const raceId = race?.raceId;
  useEffect(() => {
    if (!connected || !pendingFinish || pendingFinish.raceId !== raceId) return;
    const report = pendingFinish;
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const submit = async (remaining: number) => {
      const ack = await actions.finish(report);
      if (!active) return;
      if (ack.retryable && remaining > 0) {
        retry = setTimeout(() => void submit(remaining - 1), 1_000);
        return;
      }
      setFinishNotice(
        ack.ok ? "Time saved." : (ack.message ?? "Your finish could not be saved."),
      );
      if (!ack.retryable) setPendingFinish(undefined);
    };
    void submit(2);
    return () => {
      active = false;
      clearTimeout(retry);
    };
  }, [actions, connected, pendingFinish, raceId]);
  const onFinish = useCallback((report: KartFinish) => {
    setFinishNotice("Finish recorded — saving your time…");
    setPendingFinish(report);
  }, []);
  const onInput = useCallback((input: KartInput) => actions.input(input), [actions]);
  const context = useMemo(
    () => ({ gameId: race?.raceId ?? "", byPlayer: drivers }),
    [race?.raceId, drivers],
  );
  return (
    <KartDriversContext.Provider value={context}>
      <RaceScreen
        initialMap={initialMap}
        driveSettings={driveSettings}
        stage={stage}
        race={race}
        connected={connected}
        onInput={onInput}
        onFinish={onFinish}
        finishNotice={finishNotice}
        onUseItem={onUseItem}
        itemPending={itemPending}
        itemNotice={itemNotice}
        onRecover={onRecover}
        recoveryPending={recoveryPending}
        recoveryNotice={recoveryNotice}
        footer={footer}
      />
    </KartDriversContext.Provider>
  );
}
