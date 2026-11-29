import type { KartDnfReason } from "@kart-party/game";

export const dnfReasonLabel: Record<KartDnfReason, string> = {
  retired: "Retired",
  removed: "Removed by the host",
  disconnected: "Disconnected",
  "finish-window": "Finish window closed",
  "time-limit": "Race time expired",
  "host-ended": "Race ended by the host",
  "race-ended": "Race ended",
};
