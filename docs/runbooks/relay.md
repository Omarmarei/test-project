# Runbook: the real-time relay (`apps/relay`)

The relay carries sealed frames between a TV and a phone over WebSocket: a Cloudflare Worker with a Durable Object per room. The design and its reasons are in [ADR-017](../adr/ADR-017-realtime-relay.md). The frames themselves are made on the devices by `@lablo/crypto`'s relay session (step 77b1, ADR-017's "The session"): an open of 65 bytes, an accept, then sealed frames of 40 bytes and up, all binary. Inside them are JSON bodies (step 77b2, `@lablo/protocol/relay-frames`, ADR-017's "The bodies"), which the relay never sees. The socket buckets the relay enforces are protocol's `RELAY_SOCKET_FRAMES` and `RELAY_SOCKET_BYTES`, so the clients pace under the same numbers. Step 77e adds abuse and load to this runbook. Nothing is deployed yet: Cloudflare's account and the deploy are step 34's.

## Commands

| Command | What it does |
|---|---|
| `pnpm relay:dev` | `wrangler dev` on `http://127.0.0.1:8790`, with workerd and the rate limits simulated locally. Its state is kept in `apps/relay/.wrangler/` (gitignored). |
| `pnpm build:relay` | Bundles the worker the way a deploy would (`wrangler deploy --dry-run --outdir apps/relay/dist`). It needs no account and sends nothing. Step 77a's bundle was 64.75 KiB (17.3 KiB gzipped). |
| `pnpm test:relay` | The relay under a real `wrangler dev` on free ports, with WebSockets from Node (`apps/relay/test/`), the TV's client against it (`test/relay-client.relay.test.ts`, step 77c1), the bundled companion worker in a Chromium 68 stand-in realm (`test/relay-worker.relay.test.ts`, step 77c2a), and the phone's client beside the TV's (`test/phone-relay.relay.test.ts`, step 77d1). Those run first, since the relay's own file ends by using up the address's 10 opens a minute: they use 2, 1 and 1, the relay's own file 6 before its last test. A new file there counts its opens. Room times are shortened by `--var` (8 s and 3 s). It takes about 65 s. |
| `pnpm e2e:web` | Its `remote` project (step 77d2) runs this relay under `wrangler dev` on 127.0.0.1:8790, the remote page's dev origin, with rooms of 30 s: stop `pnpm relay:dev` first (the run refuses a port in use). It opens 4 rooms. |
| `pnpm test` | The room's logic with fakes (`apps/relay/src/*.test.ts`), with the rest of the unit tests. |
| `pnpm verify:engines` | Starts its own `wrangler dev` of this relay (free ports, rooms of 25 s) for the crypto vectors page's relay run: the TV build's companion worker on a real Chromium 68 (step 77c2b, docs/runbooks/old-engines.md step 9). It opens 4 rooms (2 for the page, 2 for its seed), so it runs beside `pnpm relay:dev`. |

No env file is needed. `WRANGLER_SEND_METRICS=false` is set in CI (the relay and engines jobs). The config has `send_metrics: false` too.

**On this PC:** Smart App Control lets `workerd.exe` 1.20261116.1 run (checked 2026-12-01). If a newer workerd is blocked, pin wrangler back (`apps/relay/package.json`), as with `unrs-resolver`.

## Trying it by hand

```bash
pnpm relay:dev
curl -s -X POST http://127.0.0.1:8790/v1/rooms          # {"room":"…","exp":…}
```

Then connect from Node 22 (`node -e`), a seat key per socket (16 random bytes, base64url):

```js
const ws = new WebSocket(`ws://127.0.0.1:8790/v1/rooms/${room}/tv?key=${key}`);
ws.binaryType = 'arraybuffer';
ws.onmessage = (e) => console.log(e.data);  // {"t":"state","peer":false,"exp":…}
ws.onclose = (e) => console.log('closed', e.code);
```

A text frame closes the socket with 1003. A binary frame of 40 bytes to 64 KiB reaches the other seat.

## The routes

| Route | Answer |
|---|---|
| `GET /v1/health` | 200 `{ok: true}` |
| `POST /v1/rooms` | 201 `{room, exp}`; 429 (`Retry-After: 60`) over 10 a minute from an address |
| `GET /v1/rooms/<room>/<tv\|phone>?key=<seat key>` with `Upgrade: websocket` | 101. A refusal is a close code (ADR-017's table). Without the upgrade the answer is 426. |
| anything else | 404 |

Every HTTP answer has `Cache-Control: no-store` and `Access-Control-Allow-Origin: *` (no cookies, no credentials).

## The numbers (pinned by tests)

- **Rooms:** 12 h from opening; 10 min with no socket. Constants are in `@lablo/protocol/relay` (`RELAY_ROOM_TTL_MS`, `RELAY_ROOM_IDLE_MS`).
- **Frames:** 40 bytes to 64 KiB (`RELAY_FRAME_MIN_BYTES`, `RELAY_FRAME_MAX_BYTES`).
- **Per socket:** 100 frames, then 20 a second; 1 MiB, then 256 KiB a second (`apps/relay/src/limits.ts`).
- **Per address:** 10 opens and 60 connections a minute. They are in `apps/relay/wrangler.json`'s `ratelimits`, with namespace ids `7701` and `7702`. Those ids must be unique in the Cloudflare account; step 34 checks them.

## What it never does

- **It never reads, stores or logs a frame.** It doesn't log at all: `no-console`, and `observability.enabled: false`.
- **It never makes an outbound request.** The no-outbound lint applies to `apps/relay/src`, proven by `test/lint-relay.test.ts`.
- **It never keeps a seat key.** It keeps the key's sha256, and only while the room lives.
- **The test-only times can only shorten.** `LABLO_RELAY_TTL_MS` and `LABLO_RELAY_IDLE_MS` are read only when they are shorter than the defaults. `wrangler.json` has no `vars`, which `src/config.test.ts` pins.

## Known behaviour (local workerd)

A socket the room closes outside that socket's own event (a replacement, the room's end) finishes closing only when the room next hibernates, after about 10 s of quiet. The client has the close frame at once. The tests wait for CLOSING there (ADR-017's consequences).

A browser stops waiting 2 s after the close frames and fires its close event then. Chromium 68 reports it as 1006, without the room's code (step 77c2b), so a TV sees a room's end as a drop, and its retry gets 4404. The TV's client reads that 4404 as the room's time when it held the seat less than the idle minutes before (ADR-017's "On Chromium 68"), and so does the phone's (step 77d1). Current phone browsers keep the codes (Chromium 156 2 s late, WebKit and Firefox at once: ADR-017's "The phone's client").

## Step 34 (with Omar)

These need Omar's word:
- a Cloudflare account and a custom domain or route for the relay;
- checking the rate-limit namespace ids;
- `wrangler deploy` from `apps/relay`;
- a live check of `GET /v1/health` and of one room end to end.

The relay's https origin then goes into Vercel's `LABLO_RELAY_ORIGIN` (a build value: the remote page `/r` connects to it, and its `connect-src` names it; step 77d2), and a new web deploy follows.
