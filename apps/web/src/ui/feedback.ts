import { appVersion, buildCommit } from "../version";

/**
 * The in-app feedback route (#117, decision #121): a prefilled GitHub issue
 * carrying only the version, commit, browser family and graphics tier.
 * Nothing is sent anywhere until the racer reviews and submits it on GitHub.
 */
export function browserFamily(userAgent: string): string {
  if (/Edg\//.test(userAgent)) return "Edge";
  if (/OPR\//.test(userAgent)) return "Opera";
  if (/Firefox\//.test(userAgent)) return "Firefox";
  if (/Chrome\//.test(userAgent)) return "Chrome";
  if (/Safari\//.test(userAgent)) return "Safari";
  return "Other browser";
}

export function feedbackUrl({
  version = appVersion,
  commit = buildCommit,
  userAgent = navigator.userAgent,
  graphics = "auto",
}: {
  version?: string;
  commit?: string;
  userAgent?: string;
  graphics?: string;
} = {}): string {
  const body = [
    "What happened, and what did you expect instead?",
    "",
    "",
    "---",
    `Kart Party ${version} (build ${commit})`,
    `Browser: ${browserFamily(userAgent)}`,
    `Graphics: ${graphics}`,
  ].join("\n");
  const query = new URLSearchParams({ title: "[Feedback]: ", body });
  return `https://github.com/Hum2a/kart-party/issues/new?${query}`;
}
