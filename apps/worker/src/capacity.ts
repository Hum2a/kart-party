const capacityCopy = "The track is full for today. Please try again tomorrow.";

/**
 * Cloudflare returns these from inside a Worker or Durable Object when a free
 * plan limit is hit. Error 1027 for the daily Worker request cap is raised
 * before the Worker runs, so this function never sees it.
 */
export function platformCapacityMessage(error: unknown): string | null {
  if (!(error instanceof Error)) return null;
  const text = `${error.name}: ${error.message}`;
  const exceeded =
    /exceeded/i.test(text) && /limit|quota|cpu|request|rows|storage/i.test(text);
  if (exceeded || /1027/.test(text)) return capacityCopy;
  return null;
}
