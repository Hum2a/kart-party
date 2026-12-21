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

## Deploy from GitHub

[`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) is the other
way to publish. It runs only when someone starts it by hand
(`workflow_dispatch`). It does not run on push, on pull requests, or on a
schedule, and it does not create a preview deployment. The job runs only for
`refs/heads/main`.

The job uses the GitHub environment named `production`. That environment is a
repository setting, and this change does not create it. Add it once, by hand:

1. On GitHub, open Settings → Environments → New environment, and name it
   `production`.
2. Required reviewers: the repository owner. A run waits until that person
   approves it.
3. Deployment branches: selected branches, and only `main`.
4. Environment secret: `CLOUDFLARE_API_TOKEN`. Create the token in the
   Cloudflare dashboard (My Profile → API Tokens) for the account named in
   [`apps/worker/wrangler.jsonc`](../apps/worker/wrangler.jsonc), limited to
   the `kart.humza.website` zone. Grant Workers Scripts: Edit. If the token
   form can target one Worker, choose `kart-party`. Do not grant other
   accounts, and do not paste the token into a chat, a commit or a log.
5. Add the token only as that environment secret. Do not put it in the
   repository's Actions secrets, where other workflows could read it.

`npm run deploy` still builds with `CLOUDFLARE_ENV=production` and runs
`wrangler deploy` with no preview flag. `workers_dev` stays off. After the
deploy, the workflow runs the smoke test
(`node scripts/smoke.mjs https://kart.humza.website`) and fails if any check
fails. The smoke test checks `/api/health`, the HTML shell, `robots.txt` and
`manifest.webmanifest`, creates one room, joins it over WebSocket and expects
a `welcome` after `hello`. It never touches or deletes existing rooms, and
the room it creates is left to expire by the normal idle timeout. It refuses
hosts other than `kart.humza.website` and localhost, so it is also safe to run
locally against `npm run dev`:

```sh
npm run dev
npm run smoke -- http://127.0.0.1:5180
```

To revoke access, delete or roll the token in the Cloudflare dashboard, then
remove `CLOUDFLARE_API_TOKEN` from the `production` environment. Deleting the
environment removes the secret as well. Do not run this workflow to try the
change.

## Free plan limits

The public site is on the Workers Free plan. Daily limits reset at 00:00 UTC.
Exceeding one stops that kind of operation until the reset. Nothing here
raises the plan or turns on paid usage. Spending more is a decision for the
owner.

Sources, read on 15 December 2026:

- [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- [Rate limiting rules](https://developers.cloudflare.com/waf/rate-limiting-rules/)

| What                    | Free limit                                | What it means for a race                                                                                                   |
| :---------------------- | :---------------------------------------- | :------------------------------------------------------------------------------------------------------------------------- |
| Worker requests         | 100,000 per day                           | Each `/api` call, including the WebSocket upgrade, is one request. Pages, scripts and images are static assets and do not. |
| Worker CPU              | 10 ms per invocation                      | This is the Worker script, not the room. The 10 Hz race tick runs in the Durable Object.                                   |
| Worker duration         | Not billed                                |                                                                                                                            |
| Durable Object requests | 100,000 per day                           | HTTP, alarms and WebSocket messages. Incoming WebSocket messages are billed 20 to 1 (100 messages count as 5).             |
| Durable Object duration | 13,000 GB-s per day                       | Billed as 128 MB while the object is active. Hibernating sockets are not billed while idle.                                |
| SQLite rows read        | 5 million per day                         | `kv.get` is a row read.                                                                                                    |
| SQLite rows written     | 100,000 per day                           | `kv.put` is a row write. Each `setAlarm` is one row write.                                                                 |
| SQLite stored           | 5 GB                                      | Rooms idle for six hours are deleted by the room alarm.                                                                    |
| Rate limiting rules     | 1 rule, 10 second period, 10 second block | See below.                                                                                                                 |

Both Durable Object classes use the SQLite backend, which is the only backend
the free plan allows.

### How many races that is

This is an estimate from the code, not a measurement of production.

A race ticks every 100 ms (`kartTickMs`). Each tick calls `setAlarm`, which is
one Durable Object request and one row write. The race is saved every 10
ticks (`checkpointEveryTicks`), one more row write. That is about 11 row
writes a second, so the 100,000 write cap is about 2.5 hours of racing in a
UTC day, or about 50 three-minute races if they do not overlap.

Alarms alone are 10 Durable Object requests a second. Eight players sending
about 10 inputs a second add about 4 billed requests a second after the 20:1
WebSocket ratio. Together that is about 14 requests a second, or roughly 40
three-minute eight-player races before the request cap. Concurrent rooms share
the same daily counters, so two rooms at once use the cap twice as fast.

The room accepts sockets with the hibernation API, so duration is the time
spent in the tick and message handlers, not the whole time the socket is open.
That cap is not the first one this estimate hits.

The Worker request cap is not the first one either: static files skip the
Worker (`run_worker_first` is only `/api`), and WebSocket messages after the
upgrade are handled by the Durable Object.

### When a limit is hit

- A limit raised inside the Worker or a Durable Object becomes HTTP 503 with
  `{ "error": "capacity", "message": "The track is full for today. Please try again tomorrow." }`.
  Creating a room shows that message. The log line is
  `{ "event": "platform-capacity" }` and does not include the platform text.
- Other uncaught Worker errors become HTTP 500 with "Something went wrong.
  Please try again." The log records the error name only.
- Error 1027, the daily Worker request cap, is returned by Cloudflare before
  the Worker runs. The client cannot read a JSON message from that response.
  `createRoom` then says "Could not reach the server. Check your connection."
- The in-Worker room creation limit (12 creates in 10 minutes) is a separate
  429 and is unchanged.

### Usage alerts

Do not buy a paid notification or a spending limit from this change. On the
free plan, open the Cloudflare dashboard, Notifications, and add an email
notification if Workers or Durable Objects usage is listed there. The Workers
analytics page shows the daily request count. The account email is enough.
No notification was created by this change.

### Room creation rate limit

One rate limiting rule is already on the `humza.website` zone, and only for
`kart.humza.website`. The free plan allows one rule, a 10 second period and a
10 second mitigation. The API accepted a POST match.

- Expression: `http.host eq "kart.humza.website" and http.request.uri.path eq "/api/rooms" and http.request.method eq "POST"`
- 10 requests per 10 seconds, counted per IP and data centre (`ip.src` and `cf.colo.id`)
- Action: block for 10 seconds
- Ruleset `761074a2e9b049349ca3c8a259556365`, rule `772531bf7d564abb989af1a248fe4b86`
- The same fields are in [`infra/cloudflare/room-creation-rate-limit.json`](../infra/cloudflare/room-creation-rate-limit.json)

`GET /api/rooms/public` and `GET /api/rooms/:code` do not match. A blocked
create is HTTP 429 from Cloudflare, which the client already describes as too
many rooms being created.

To turn it off, open Security → Security rules → Rate limiting rules on
`humza.website` and disable or delete "Limit Kart Party room creation". No
other host on that zone is covered.

The rule was read back from the API after it was created. It was not tested
with a burst against production, because those requests would create real
rooms on the public site. `https://kart.humza.website/` and `/api/health`
still return 200.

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

## Caching

Static files take their `Cache-Control` from the same
[`apps/web/public/_headers`](../apps/web/public/_headers) file as the security
headers (#18). `/api` responses are not static assets and keep the values set
in the Worker.

| Path                                                                             | `Cache-Control`                       | Why                                                                                        |
| :------------------------------------------------------------------------------- | :------------------------------------ | :----------------------------------------------------------------------------------------- |
| `/assets/*`                                                                      | `public, max-age=31536000, immutable` | Vite content-hashes these filenames, so a change is a new URL.                             |
| `/icons/*`, `/favicon.svg`                                                       | `public, max-age=31536000, immutable` | Icons change rarely. Rename the file if the artwork ever changes.                          |
| Everything else, including `/`, SPA routes, `/sw.js` and `/manifest.webmanifest` | `no-cache`                            | The shell, offline worker and manifest must revalidate or a new build can never take over. |

Cloudflare joins duplicate headers from matching `_headers` rules with a
comma instead of letting the narrower rule win, so the long-lived rules use
the `! Cache-Control` detach line to remove the `/*` default before setting
their own value, and they must stay after the `/*` rule. A browser test in
`tests/browser/security-headers.spec.ts` checks the shell, an asset, the
icons, `/sw.js` and the manifest.

Verify after a deploy (the asset filename changes every build; take it from
the home page source):

```sh
curl -sI https://kart.humza.website/ | grep -i cache-control
curl -sI https://kart.humza.website/assets/<hashed-file>.js | grep -i cache-control
curl -sI https://kart.humza.website/sw.js | grep -i cache-control
curl -sI https://kart.humza.website/manifest.webmanifest | grep -i cache-control
curl -sI https://kart.humza.website/icons/icon-192.png | grep -i cache-control
```

### Cloudflare zone settings (owner check)

These are zone settings on `humza.website`, not repository settings, and only
the account owner can change them. All four are free. Observed from outside
on 16 December 2026:

| Setting             | Observed state                                                                                              | Action for the owner                                                                                                                                                      |
| :------------------ | :---------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Brotli              | On: `Content-Encoding: br` when the client offers it.                                                       | None. Speed → Optimization → Content Optimization → Brotli.                                                                                                               |
| HTTP/3              | Advertised: `alt-svc: h3=":443"; ma=86400`.                                                                 | None. Network → HTTP/3 (with QUIC).                                                                                                                                       |
| Always Use HTTPS    | Off, or not applied to this host: `http://kart.humza.website/` returns 200 instead of redirecting to HTTPS. | Turn it on: SSL/TLS → Edge Certificates → Always Use HTTPS. Note it applies to the whole `humza.website` zone, so check the other subdomains are happy to redirect first. |
| Minimum TLS Version | TLS 1.2: 1.0 and 1.1 handshakes are refused, 1.2 and 1.3 succeed.                                           | None. SSL/TLS → Edge Certificates → Minimum TLS Version.                                                                                                                  |
