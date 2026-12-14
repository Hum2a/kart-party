# Analytics and error counting

Per the decision on #121 (made for Humza, 2026-12-13):

- **Visits:** Cloudflare Web Analytics — free, aggregate, no cookies, no
  cross-site tracking. The beacon in `apps/web/src/analytics.ts` is
  config-gated and loads nothing until a site token is supplied at build
  time. No token is committed to the repo.
- **Client errors:** a first-party anonymous counter (`POST /api/errors`).
  It accepts only the game version and error kind, aggregates counts in the
  directory Durable Object, and logs the same pair to Worker observability.
  No message text, stack, identifier or address is stored.
- **Contact:** the in-app Send feedback button (Settings and the error
  recovery screen) opens a prefilled GitHub issue carrying only version,
  commit, browser family and graphics tier. No personal email is published.
- All of this is stated on the player-facing `/privacy` page.

## Switching Web Analytics on (Humza/Mudkip, one line)

1. Cloudflare dashboard → Web Analytics → add `kart.humza.website`.
2. Copy the site token it shows.
3. Set `VITE_CF_ANALYTICS_TOKEN` to that token in the build environment
   (the deploy workflow is Mudkip's lane) and deploy as usual.

Until then the game ships with no analytics beacon at all, which the
privacy page already covers ("where switched on").
