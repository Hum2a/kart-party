import type { ErrorKind } from "@kart-party/game";
import { appVersion } from "../version";

/**
 * Fire-and-forget anonymous error count (#117): version and error kind
 * only, at most once per kind per tab session, and never in the way of
 * recovery. Documented on the privacy page.
 */
const sent = new Set<ErrorKind>();

export function reportClientError(
  kind: ErrorKind,
  fetcher: typeof fetch = fetch,
): void {
  if (sent.has(kind)) return;
  sent.add(kind);
  try {
    void fetcher("/api/errors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version: appVersion, kind }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Counting an error must never cause another one.
  }
}

/** Test seam: forget which kinds this session already counted. */
export function resetErrorReports(): void {
  sent.clear();
}
