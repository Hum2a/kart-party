# Security policy

Kart Party is a browser game. A vulnerability here means something that lets an
attacker affect another person's browser or room, or the Worker that hosts the
live site, beyond ordinary play.

## Supported versions

| Version | Supported                                                        |
| :------ | :--------------------------------------------------------------- |
| 0.2.x   | Yes. This is the version served at <https://kart.humza.website>. |
| 0.1.x   | No. It was the first public build and was replaced by 0.2.0.     |

Older local checkouts are not patched separately. Please update from `main`.

## Reporting a vulnerability

Please report privately. Open a
[GitHub security advisory](https://github.com/Hum2a/kart-party/security/advisories/new)
for [Hum2a/kart-party](https://github.com/Hum2a/kart-party). Humza Butt
(`Hum2a`) reads those reports.

Do not open a public issue, pull request or discussion for an unfixed
vulnerability. Do not include live room tokens, Wrangler API tokens, Cloudflare
account identifiers, or anyone else's personal data. A room code that is still
in use is enough to join that room; describe the bug without posting one.

If you cannot use GitHub advisories, contact `@Hum2a` on GitHub and say that
you have a security report, without describing the exploit in a public place.

## What helps a report

- The page or request involved (`/`, `/play`, `/r/:code`, `/api/...`, or the
  WebSocket).
- What an attacker can do, and what a player has to do first, if anything.
- The browser and a short way to reproduce it.
- Whether you have confirmed it on the live site or only locally.

## In scope

- <https://kart.humza.website> and the `kart-party` Worker behind it.
- The room protocol: joining, reconnecting, host actions, quick play and race
  results.
- Cross-site scripting, token theft, or a way to act as another seat.
- Bugs that let one client corrupt another client's view of the official
  result, or keep a room alive past its rules.

## Out of scope

- Changing your own client to drive differently in a local practice race. Solo
  practice runs on the device that is playing it.
- Ordinary losses, item luck, CPU pace, or a host using the host controls the
  game already offers (remove a racer, lock the room, hand over the host).
- Missing accounts. The game does not have logins.
- Volume against the public room list that is just people playing. A bug that
  amplifies that load is in scope.
- Vulnerabilities in an npm dependency that this deployment does not exercise.
  Report those upstream, and mention them here if Kart Party should upgrade.

There is no bug bounty. You should hear back within a few days. Please give the
maintainer time to ship a fix before you publish details.
