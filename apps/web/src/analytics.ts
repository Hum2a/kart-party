/**
 * Cloudflare Web Analytics (#117, decision #121): free, aggregate visit
 * counting with no cookies and no cross-site tracking.
 *
 * Config-gated: nothing loads until a site token is supplied at build time
 * as VITE_CF_ANALYTICS_TOKEN. No token is invented or committed. To switch
 * it on, Humza/Mudkip: Cloudflare dashboard → Web Analytics → add
 * kart.humza.website, copy the site token, and set VITE_CF_ANALYTICS_TOKEN
 * in the build environment (one line in the deploy workflow, Mudkip's
 * lane). See docs/analytics.md.
 */
const tokenPattern = /^[A-Za-z0-9_-]{16,64}$/;

export function analyticsToken(
  configured: string | undefined = import.meta.env.VITE_CF_ANALYTICS_TOKEN as
    string | undefined,
): string | undefined {
  return configured && tokenPattern.test(configured) ? configured : undefined;
}

export function installAnalytics(
  token: string | undefined = analyticsToken(),
  doc: Document = document,
): boolean {
  if (!token) return false;
  if (doc.querySelector("script[data-cf-beacon]")) return true;
  const script = doc.createElement("script");
  script.defer = true;
  script.src = "https://static.cloudflareinsights.com/beacon.min.js";
  script.dataset.cfBeacon = JSON.stringify({ token });
  doc.head.append(script);
  return true;
}
