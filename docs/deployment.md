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
deploy, the workflow requests `https://kart.humza.website/api/health` and
fails if that request fails.

To revoke access, delete or roll the token in the Cloudflare dashboard, then
remove `CLOUDFLARE_API_TOKEN` from the `production` environment. Deleting the
environment removes the secret as well. Do not run this workflow to try the
change.
