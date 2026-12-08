# Support

Kart Party is maintained by [Humza Butt](https://github.com/Hum2a) (`Hum2a`).

## Play the game

The live site is <https://kart.humza.website>. It works in a current desktop or
mobile browser. You can also install it from the browser and practise offline.

- **Practise, a cup or a time trial:** open `/practice`.
- **Driving school:** open `/school`.
- **An online room:** open `/play`, or join with the 4-letter code or the QR
  invite. Room codes leave out the letters I and O.
- **Settings:** open `/settings` for graphics, sound, controls, reduced motion
  and colour-blind-safe paint.
- **What changed:** open `/whats-new`. Installed copies can read this offline.

A room holds up to eight people. The host starts the race. If you refresh
during a race, the room keeps your seat for a short time so you can rejoin.

## Bugs and ideas

Search [open issues](https://github.com/Hum2a/kart-party/issues) first.

- Something broke:
  [bug report](https://github.com/Hum2a/kart-party/issues/new?template=bug_report.yml).
- An original track, item or control:
  [feature request](https://github.com/Hum2a/kart-party/issues/new?template=feature_request.yml).

Please say whether you saw it on the live site or on a local checkout, and
which browser and device you used. Tracks, karts and names in this game are
original. Requests to copy another game's courses, characters or audio will be
closed.

## Run it yourself

You need Node.js 22.12 or newer and npm. See [Getting started](README.md#getting-started)
and [Development](docs/development.md). Online rooms work on `http://localhost:5180`
without a Cloudflare account, because the dev server runs the Worker locally.

Publishing a copy of the site is described in [Deployment](docs/deployment.md).
Deploying this repository's production target is for the maintainer.

## Security and conduct

- Vulnerabilities: [SECURITY.md](SECURITY.md). Use a private advisory.
- How people are expected to behave: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
- Release history: [CHANGELOG.md](CHANGELOG.md).
