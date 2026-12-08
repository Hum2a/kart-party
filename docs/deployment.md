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
