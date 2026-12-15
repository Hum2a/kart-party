# Deployment

The public game is one Cloudflare Worker. It serves the built client as static
assets and the room API on the same origin:
<https://kart.humza.website>.

Configuration is [`apps/worker/wrangler.jsonc`](../apps/worker/wrangler.jsonc).

|                 | Local                           | Production                       |
| :-------------- | :------------------------------ | :------------------------------- |
| Worker name     | `kart-party-local`              | `kart-party`                     |
| `APP_ENV`       | `local`                         | `production`                     |
| How it runs     | `npm run dev`, inside `workerd` | `workers.dev` off, custom domain |
| Address         | `http://localhost:5180`         | `https://kart.humza.website`     |
| Durable Objects | `KartRoom`, `RoomDirectory`     | The same two classes             |

Both classes use SQLite-backed Durable Object storage. The migration tags in
`wrangler.jsonc` created them. Add a new tag only when you add a class. Do not
delete or recreate a class that already has rooms.

## Publish

You need a Cloudflare account that can deploy the `kart-party` Worker onto the
domain above. Log in once with the Wrangler OAuth flow. Do not put an API token
in the repository, in CI, or in an issue.

```sh
npx wrangler login
npm run deploy
```

`npm run deploy` runs [`scripts/deploy.mjs`](../scripts/deploy.mjs). That script
sets `CLOUDFLARE_ENV=production`, builds the web app with the Cloudflare Vite
plugin (so the production Worker config is baked into the build), then runs
`wrangler deploy`. `predeploy` runs `npm run check:release` first, which checks
that workspace versions, the lockfile and the in-app release notes agree.

Preview a production build on your own machine, without deploying, using
`npm run build` and `npm run preview` (port 4173).

## What a deploy changes for players

- A new deploy replaces the static assets and the Worker script.
- Rooms already stored in Durable Objects stay. Idle rooms are removed by the
  room alarm after six hours.
- An open tab on the previous build can finish its race. The home screen offers
  the update; the new build takes over once the older tabs are closed.
- The installed app can still open practice and driving school offline from the
  last copy it saved. Creating a room needs the network.

Deploy only when the owner asks. The check workflow on pull requests builds and
tests the client; it does not deploy.

## Security headers

Every response from the site sends the same baseline headers. Static files,
including the HTML shell, take them from
[`apps/web/public/_headers`](../apps/web/public/_headers). `/api` responses set
them in [`apps/worker/src/security-headers.ts`](../apps/worker/src/security-headers.ts).
A browser test fails if the document, a static asset and an API response
disagree. The policy is enforced (not report-only). That test also drives a
practice race, reloads through the offline worker, and opens an online room
invite including its QR code, and fails if the browser reports a policy
violation.

| Header                    | Value                                                                                                                                                                                                                                              |
| :------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Content-Security-Policy   | `default-src 'self'` plus the same-origin script, style, connect and worker sources. Style attributes are allowed because the HUD sets them. Images may be `data:` or `blob:`. Frames and objects are refused, including `frame-ancestors 'none'`. |
| Strict-Transport-Security | `max-age=15552000; includeSubDomains` (about 180 days). Not preloaded.                                                                                                                                                                             |
| X-Content-Type-Options    | `nosniff`                                                                                                                                                                                                                                          |
| Referrer-Policy           | `strict-origin-when-cross-origin`                                                                                                                                                                                                                  |
| Permissions-Policy        | camera, microphone, geolocation, payment and USB are disabled                                                                                                                                                                                      |
| X-Frame-Options           | `DENY`                                                                                                                                                                                                                                             |

There is no `upgrade-insecure-requests` directive. Local preview is plain HTTP,
and that directive would send it to HTTPS. `script-src` does not allow
`unsafe-eval`. `apps/web/public/zod-jitless.js` is a same-origin script in the
document head. It sets Zod's `jitless` mode before the module graph loads, so
Zod does not probe `new Function`. A strict policy would report that probe
even though Zod catches it.

To relax the policy, change both copies together and re-run the browser check
in `tests/browser/security-headers.spec.ts`. Prefer a narrower source (for
example one extra `connect-src` host) over `unsafe-inline` or `*`. Do not add
a third-party script host unless the game actually loads that script. HSTS
`includeSubDomains` applies only to names under `kart.humza.website`, not to
the rest of `humza.website`.
