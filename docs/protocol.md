# HTTP & WebSocket Protocol Reference

All wire contracts are defined with **Zod** in [`packages/game/src/protocol.ts`](../packages/game/src/protocol.ts) and [`packages/game/src/kart/kart-race-schema.ts`](../packages/game/src/kart/kart-race-schema.ts), and served by the Hono Worker in [`apps/worker/src/index.ts`](../apps/worker/src/index.ts).

---

## 1. Room Codes & Identity

- **Room Code Alphabet**: 4 uppercase letters from `ABCDEFGHJKLMNPQRSTUVWXYZ` (`24` characters — **`I` and `O` are omitted** to prevent visual ambiguity).
- **Room Capacity**: Up to `8` human players (`maxRoomPlayers = 8`), plus `0–7` CPU drivers.
- **Identity.** On first `hello`, `KartRoom` gives the browser a room-scoped player ID and reconnect token. The room stores a hash of the token. The client keeps it in memory while reconnecting and in tab `sessionStorage` across refreshes. A returning token can replace an older connection for that seat. A disconnected seat is reserved for 45 seconds. A new arrival during a race watches and can join the next round.

Clients send `?version=1` on the WebSocket upgrade and check `protocolVersion` in `welcome`. An omitted version means v1 for compatibility with cached browsers. An unsupported version closes with `4007` before the room allocates a seat and the browser offers a reload. The browser validates incoming messages and only applies race frames for the active race on its current connection.

---

## 2. HTTP Endpoints

| Method | Path                  | Description                                                                            | Responses                                                                                                    |
| :----: | :-------------------- | :------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------- |
| `GET`  | `/api/health`         | Worker health & environment check                                                      | `200`: `{ "ok": true, "env": "local" \| "production" }`                                                      |
| `POST` | `/api/rooms`          | Allocate a free 4-letter room code and initialize its `KartRoom` Durable Object        | `201`: `{ "code": "ABCD" }`<br>`503`: `{ "error": "busy", "message": "..." }`                                |
| `GET`  | `/api/rooms/public`   | Quick-play list: listed, unlocked rooms with space. Codes and counts only, never names | `200`: `{ "rooms": [{ "code", "players", "phase", "mode", "trackId", "cupId", "updatedAt" }] }` (at most 30) |
| `GET`  | `/api/rooms/:code`    | Query whether a room exists, current player count, and phase                           | `200`: `{ "code": "ABCD", "exists": true, "players": 2, "phase": "lobby" }`<br>`404`: `{ "exists": false }`  |
| `GET`  | `/api/rooms/:code/ws` | Upgrade to the room's WebSocket connection                                             | `101 Switching Protocols`<br>`404`: Room not found · `426`: Expected WebSocket                               |
| `ALL`  | `/api/*`              | Catch-all for unknown API routes                                                       | `404`: `{ "error": "not-found" }`                                                                            |

Non-API paths fall through to Cloudflare static assets with `single-page-application` fallback (`index.html`).

---

## 3. WebSocket Flow

```mermaid
sequenceDiagram
    participant C as Browser Client
    participant DO as KartRoom Durable Object

    C->>DO: Connect /api/rooms/:code/ws
    C->>DO: hello { name, token?, driver? }
    DO-->>C: welcome { playerId, token }
    DO-->>C: room { room: RoomView, serverNow }
    opt Race in progress
        DO-->>C: race { race: KartRaceView, serverNow }
    end

    Note over C,DO: Everyone but the host ticks ready
    C->>DO: ready { requestId, ready: true }
    DO-->>C: room { players[].ready, ... }
    DO-->>C: ack { requestId, ok: true }

    Note over C,DO: Host configures & starts
    C->>DO: settings { requestId, settings }
    DO-->>C: ack { requestId, ok: true }
    DO-->>C: room { phase: "lobby", ... }
    C->>DO: start { requestId }
    DO-->>C: ack { requestId, ok: true }
    DO-->>C: room { phase: "countdown", goAt, raceId }

    loop Every 100 ms (10 Hz) during racing
        C->>DO: input { input: KartInput }
        DO-->>C: race { race: KartRaceView, serverNow }
    end

    Note over DO: Simulate crossing and save the finish
    DO-->>C: room { phase: "results", results }
```

### Limits & Protections

| Guard                                                   | Value                                                                                   | Source                                                                                                           |
| :------------------------------------------------------ | :-------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------- |
| Max WebSocket frame size                                | `2,048` bytes (`maxClientMessageBytes`)                                                 | [`protocol.ts`](../packages/game/src/protocol.ts)                                                                |
| Driving `input` rate limit                              | Bucket capacity `40`, refill `25 / s` (min `50 ms` gap, strictly increasing `sequence`) | [`room.ts`](../apps/worker/src/room.ts) & [`kart-race-schema.ts`](../packages/game/src/kart/kart-race-schema.ts) |
| Command rate limit (`hello`, `settings`, `start`, etc.) | Bucket capacity `30`, refill `3 / s`                                                    | [`rate-limit.ts`](../packages/game/src/rate-limit.ts)                                                            |
| `emote` rate limit                                      | Bucket capacity `4`, refill `0.5 / s`; extra reactions are dropped silently             | [`rate-limit.ts`](../packages/game/src/rate-limit.ts)                                                            |
| Nickname constraints                                    | `1–16` chars, trimmed, no `<`, `>`, or control chars                                    | [`protocol.ts`](../packages/game/src/protocol.ts)                                                                |

---

## 4. Client Messages (`ClientMessage`)

All messages are JSON objects validated with `.strict()`.

Migration note: the legacy device-timed path is gone. Inputs no longer carry a `pose` field and there is no `finish` report message; the room records every crossing itself. Old clients sending either are refused as unrecognised and must reload. A stored race marked `device-v1` returns its room to the lobby instead of resuming.

| `type`     | Fields                                                                                                                                                                          | Role / Who                                                                                                                         |
| :--------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------- |
| `hello`    | `name`, `token?`, `driver?` (`"racer" \| "party" \| "royal" \| "cap" \| "dj" \| "bandit"`), `paint?`                                                                            | Join or reconnect to the room                                                                                                      |
| `ping`     | `t` (number)                                                                                                                                                                    | Clock-sync sample; replies immediately with `pong`                                                                                 |
| `settings` | `requestId`, `settings: { trackId, laps (1\|2\|3), cpu (0..7), cpuLevel, items ("off"\|"classic"\|"all"), speedClass ("50"\|"100"\|"150"), mode ("race"\|"grandPrix"), cupId }` | **Host only** (in `lobby` or `results`); a new mode or cup resets the Grand Prix                                                   |
| `driver`   | `requestId`, `style`, `paint?`                                                                                                                                                  | Change your driver rig style and kart paint                                                                                        |
| `start`    | `requestId`                                                                                                                                                                     | **Host only** (from `lobby` or `results`); refused until every connected racer is ready; begins 3 s countdown and clears readiness |
| `ready`    | `requestId`, `ready`                                                                                                                                                            | Tick or untick ready for the next race (in `lobby` or `results`)                                                                   |
| `access`   | `requestId`, `locked`, `listed`                                                                                                                                                 | **Host only**; lock the room to its roster, and list it on quick play                                                              |
| `kick`     | `requestId`, `playerId`                                                                                                                                                         | **Host only**; removes a racer and closes their sockets (code `4003`)                                                              |
| `host`     | `requestId`, `playerId`                                                                                                                                                         | **Host only**; hands the host to a connected racer                                                                                 |
| `emote`    | `emote` (`wave`, `thumbs`, `laugh`, `wow`, `grr`, `fire`, `clap`, `trophy`)                                                                                                     | A reaction passed to everyone in the room; never stored, no ack                                                                    |
| `lobby`    | `requestId`                                                                                                                                                                     | **Host only** (from `results`); returns room to `lobby`                                                                            |
| `input`    | `input: { raceId, sequence, steer (-1..1), gas, brake, drift }`                                                                                                                 | Driving intent while `racing`                                                                                                      |
| `item`     | `requestId`, `raceId`                                                                                                                                                           | Trigger held item                                                                                                                  |
| `recover`  | `requestId`, `raceId`                                                                                                                                                           | Recover kart back onto the track (`2,000 ms` cooldown)                                                                             |
| `retire`   | `requestId`, `raceId`                                                                                                                                                           | Retire your own kart and watch the rest of the race                                                                                |
| `end-cup`  | `requestId`                                                                                                                                                                     | Host action between rounds to release the current cup’s rules                                                                      |

---

## 5. Server Messages (`ServerMessage`)

| `type`    | Fields                                                                                                 | Description                                                                                                                                                                                                                                  |
| :-------- | :----------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `welcome` | `playerId`, `token`                                                                                    | Assigned room-scoped player ID and secret reconnect token                                                                                                                                                                                    |
| `room`    | `room: RoomView`, `serverNow`                                                                          | Authoritative room roster (with each racer's driver and paint), host ID, phase (`lobby \| countdown \| racing \| results`), settings, `goAt`, `raceId`, `results`, and `grandPrix` (`cupId`, `round`, `total`, running `table`) during a cup |
| `race`    | `race: KartRaceView`, `serverNow`                                                                      | Per-racer race projection (`selfPlayerId`, `inputCursor`, `participants`, `nearby`, `powers`, `leaderboard`)                                                                                                                                 |
| `ack`     | `requestId`, `ok`, `message?`                                                                          | Confirmation or refusal reason for a `requestId` command (sent only after SQLite KV persistence)                                                                                                                                             |
| `emote`   | `id`, `playerId`, `emote`                                                                              | Someone's reaction. `id` is unique for the life of the room object, so the same reaction twice shows twice                                                                                                                                   |
| `pong`    | `t`, `serverNow`                                                                                       | Echoes client timestamp `t` alongside server clock                                                                                                                                                                                           |
| `error`   | `code` (`"full" \| "bad-request" \| "rate-limited" \| "not-found" \| "kicked" \| "locked"`), `message` | Protocol or capacity rejection. `kicked` (close `4003`) and `locked` (close `4005`) are final: the client stops reconnecting, and a kicked client forgets its token                                                                          |
