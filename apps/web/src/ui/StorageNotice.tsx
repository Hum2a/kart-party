import { useState } from "react";
import { useStorageHealth } from "../storage-health";

/** Dismissible warning when this browser will not keep saves (#10). */
export function StorageNotice() {
  const health = useStorageHealth();
  const [dismissed, setDismissed] = useState(false);
  if (health === "ok" || dismissed) return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 border border-highlight bg-highlight/10 px-4 py-3"
    >
      <p className="min-w-0 flex-1">
        <strong>Saving is not working in this browser.</strong> Your records, unlocks
        and settings will not be kept after you leave — private browsing or a full
        storage quota can cause this.
      </p>
      <button
        type="button"
        className="min-h-10 shrink-0 px-3 font-bold underline"
        onClick={() => setDismissed(true)}
      >
        Dismiss
      </button>
    </div>
  );
}
