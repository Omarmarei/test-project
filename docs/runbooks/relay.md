# Runbook: the real-time relay (`apps/relay`)

The relay carries sealed frames between a TV and a phone over WebSocket: a Cloudflare Worker with a Durable Object per room. The design and its reasons are in [ADR-017](../adr/ADR-017-realtime-relay.md). The frames themselves are made on the devices by `@lablo/crypto`'s relay session (step 77b1, ADR-017's "The session"): an open of 65 bytes, an accept, then sealed frames of 40 bytes and up, all binary. Inside them are JSON bodies (step 77b2, `@lablo/protocol/relay-frames`, ADR-017's "The bodies"), which the relay never sees. The socket buckets the relay enforces are protocol's `RELAY_SOCKET_FRAMES` and `RELAY_SOCKET_BYTES`, so the clients pace under the same numbers. Step 77e added abuse and load: the load run, the heartbeat, blocking an address and what abuse could cost (below). Step 78b2 has both clients send the heartbeat. Nothing is deployed yet: Cloudflare's account and the deploy are step 34's.

## Commands

| Command | What it does |
|---|---|
| `pnpm relay:dev` | `wrangler dev` on `http://127.0.0.1:8790`, with workerd and the rate limits simulated locally. Its state is kept in `apps/relay/.wrangler/` (gitignored). |
| `pnpm build:relay` | Bundles the worker the way a deploy would (`wrangler deploy --dry-run --outdir apps/relay/dist`). It needs no account and sends nothing. Step 77a's bundle was 64.75 KiB (17.3 KiB gzipped). |
| `pnpm test:relay` | The relay under a real `wrangler dev` on free ports, with WebSockets from Node (`apps/relay/test/`), the TV's client against it (`test/relay-client.relay.test.ts`, step 77c1), the bundled companion worker in a Chromium 68 stand-in realm (`test/relay-worker.relay.test.ts`, step 77c2a), and the phone's client beside the TV's (`test/phone-relay.relay.test.ts`, step 77d1). Those run first, since the relay's own file ends by using up the address's 10 opens a minute: they use 2, 1 and 1, the relay's own file 6 before its last test. A new file there counts its opens, or opens from an address of its own: step 77e's heartbeat test sends `cf-connecting-ip: 192.0.2.77`, which local workerd keys the limits on. Each client's socket there pings as it opens and must get the runtime's pong (`test/relay-heartbeat.ts` counts them, step 78b2), and the room's end must reach a pinged socket within 3 s of its `exp`. Room times are shortened by `--var` (8 s and 3 s). It takes about 75 s. |
| `pnpm load:relay` | The load and abuse run (step 77e, "Abuse and load" below): its own `wrangler dev` (12 h rooms, 5 s idle), 100 rooms at once, flooders, the per-address limits, the idle end. About 45 s; it prints the latencies. |
| `pnpm e2e:web` | Its `remote` project (step 77d2) runs this relay under `wrangler dev` on 127.0.0.1:8790, the remote page's dev origin, with rooms of 30 s: stop `pnpm relay:dev` first (the run refuses a port in use). It opens 4 rooms. Its config is `apps/relay/wrangler.e2e.json` (step 79e1): the relay's own with 240 joins a minute instead of 60, since every browser of the run joins from 127.0.0.1, and the name `lablo-relay-e2e`, so a deploy from it by mistake can't replace the relay. `src/config.test.ts` pins the two files equal but for those. Never deploy it. |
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
| `POST /v1/rooms` | 201 `{room, exp}`; 429 (`Retry-After: 60`) over 10 a minute from an address, at its 50 live rooms (step 78y3) or past its day's use (step 98d3); 500 without the address key |
| `GET /v1/rooms/<room>/<tv\|phone>?key=<seat key>` with `Upgrade: websocket` | 101. A refusal is a close code (ADR-017's table). Without the upgrade the answer is 426. |
| `GET /v1/doors/<door>?key=<door key>` with `Upgrade: websocket` (step 79b1) | 101: a TV with family helpers sits at its door. 4400 when the name isn't the key's (crypto's `relayDoorName`), 4429 over the join limit, 4001 to the socket a new one replaces, 1003 to a socket that sends anything but the ping. Without the upgrade 426. |
| `POST /v1/doors/<door>/knock` with the text body `{"room": <id>}` (step 79b1) | 202 when the TV's socket got the room; 404 with no TV at the door; 429 (`Retry-After: 60`) over the knocker's join limit, its own bucket at that door (step 98d3) or the door's; 400 for a body over 256 bytes, not UTF-8 or not a room; 500 without the address key. |
| anything else | 404 |

Every HTTP answer has `Cache-Control: no-store` and `Access-Control-Allow-Origin: *` (no cookies, no credentials).

## The numbers (pinned by tests)

- **Rooms:** 12 h from opening; 10 min with no socket. Constants are in `@lablo/protocol/relay` (`RELAY_ROOM_TTL_MS`, `RELAY_ROOM_IDLE_MS`).
- **Frames:** 40 bytes to 64 KiB (`RELAY_FRAME_MIN_BYTES`, `RELAY_FRAME_MAX_BYTES`).
- **Per socket:** 100 frames, then 20 a second; 1 MiB, then 256 KiB a second (`apps/relay/src/limits.ts`).
- **Per address:** 10 opens and 60 connections a minute. They are in `apps/relay/wrangler.json`'s `ratelimits`, with namespace ids `7701` and `7702`. Those ids must be unique in the Cloudflare account; step 34 checks them. An IPv6 address counts by its /64, and an IPv4-mapped one as its IPv4 address (`apps/relay/src/address.ts`, step 77e).
- **Live rooms per address:** 50 at once (`ROOMS_PER_ADDRESS` in `apps/relay/src/limits.ts`, step 78y3), counted by the address's own Durable Object (`Address`, `src/cap.ts`). An open at the cap gets the open limit's answer: 429, `Retry-After: 60`. A room counts until it ends (its 12 h, or 10 min after its last socket left), then gives its place back.
- **Use per address** (steps 98d3 and 98d4): 20,000 units a UTC day (`USE_PER_DAY` in `apps/relay/src/use.ts`), counted by the same object. A unit is a hundred-thousandth of Workers Free's day:

  | What | Units |
  |---|---|
  | 20 frames, from either side | 1 |
  | A join, with the leave after it | 4 |
  | An open, with the room's end | 8 |
  | 1.04 s awake, only once the room has forwarded 256 KiB without a sleep | 1 |
  | The alarm that looks at such a room, each time its time starts to count | 2 |
  | The end of such a room, with the 5 s until its object starts again | 5 |

  - **So a day is 400,000 frames.** A key pressed every 2 s for an hour is about 300 units (2 or 3 frames a key: the key, its answer, at times the TV's news). An open remote nobody touches uses nothing: the runtime answers its pings.
  - **Time awake** counts from the frame that brings the output to 256 KiB (`USE_OUTPUT`), until the room sleeps. An object that could sleep isn't billed ("What abuse could cost"), so only a room that may be unable to counts its time: a socket that hasn't taken its output keeps it awake. While it counts, the room's alarm looks every 5 minutes (`USE_WATCH_MS`), so it counts when nobody speaks too.
  - **The end of a room whose time counts:** its sockets get 4000, and 5 s later (`USE_CUT_MS`) its object starts again, which cuts what is still connected. A room that slept before its end needs none.
  - **Every frame is kept with the room's sockets,** so one that sleeps between frames forgets none. It writes no row.
  - **Telling:** a room tells its address each 100 units (`USE_REPORT`), and the rest at its end.
  - **Past the day's use** an open gets 429, `Retry-After: 60`, until 00:00 UTC. A live room goes on until it has used its own share, a hundredth of the day (`roomShare`: 200 units, 4,000 frames), then ends with 4000 at its next telling. So one room's use doesn't end the others behind a shared address.
  - A helper's room counts at the helper's address. Raise `USE_PER_DAY` with the Paid plan.
- **A socket the relay has closed** (step 98d4): a close doesn't end the connection while the client's side keeps it open. So a room or a door remembers the sockets it closed (`apps/relay/src/closed.ts`), and each frame on one counts in the room's use and reaches nobody. Its 100th (`LATE_FRAMES`, a socket's burst), or its first after the object slept, ends the room and restarts the object, which cuts every connection to it. The other side may read that as 1006; its retry gets 4404, the room's end.
- **Doors (step 79b1):** one TV socket per door. A knock counts against the knocker's 60 connections a minute, and at each door against two buckets (step 98d3, `apps/relay/src/limits.ts`): 5 at once, then one every 20 s, for each address (`KNOCKER_KNOCKS`), inside 30 at once, then one a second, for all of them (`DOOR_KNOCKS`). A door tells the last 16 knockers apart by 8 characters of their keyed hash, and keeps the buckets with its TV's socket, so a door that slept goes on counting. A door stores nothing and sets no alarm, so it isn't in the cap of live rooms.
- **A knocked room with no helper in it** (step 98d3): the TV leaves it 20 s after the knock (`RELAY_HELPER_HELLO_MS` in `packages/data/src/helper-listener.ts`), the time the phone itself waits. Its place, one of three, is free again.
- **The heartbeat:** the text frame `ping`, answered `pong` by the runtime (`RELAY_PING`, `RELAY_PONG`; step 77e). Each client pings as a socket opens, then 30 s after each pong (`RELAY_PING_MS`); a pong missing 10 s after its ping (`RELAY_PONG_TIMEOUT_MS`) drops the socket, and the client reconnects as for a drop (step 78b2).

## What it never does

- **It never reads, stores or logs a frame.** It doesn't log at all: `no-console`, and `observability.enabled: false`. A room's whole life writes nothing to the console (`src/room.test.ts`, step 78i).
- **It never sees a session in the clear** (step 78i): `e2e/relay-no-plaintext.spec.ts` (runbook web.md, "The phone remote's 'no plaintext' run") searches every frame of a whole phone session, the relay's record in `wrangler dev`'s local observability (its `logs` and `spans`) and wrangler's log file for the session's secrets. `e2e/helper-no-plaintext.spec.ts` (step 79e2; web.md, "A helper's 'no plaintext' run") does the same for a family helper's whole life: kept, three connects on `/h` (the lineup, a setting, two adds) and its removal.
- **It never makes an outbound request.** The no-outbound lint applies to `apps/relay/src`, proven by `test/lint-relay.test.ts`.
- **It never keeps a seat key.** It keeps the key's sha256, and only while the room lives. A door's key it checks against the door's name at each connection and keeps nowhere.
- **The test-only times, cap and day can only be lowered.** `LABLO_RELAY_TTL_MS`, `LABLO_RELAY_IDLE_MS`, `LABLO_RELAY_ROOM_CAP` and `LABLO_RELAY_DAY_USE` are read only when they are below the defaults (test:relay's cap is 6, load:relay's 8). test:relay starts a second relay for the day's use: 100 units, with production's times. `wrangler.json` has no `vars`, which `src/config.test.ts` pins.
- **It never names anything by an address.** Each address's object is named by the HMAC-SHA256 of the limits' key under the Worker secret `LABLO_RELAY_ADDRESS_KEY` (step 78y3). Without a key of 32 characters or more the relay opens no room (500), so a missing secret can't fall back to a hash an IPv4 address could be guessed back from. Every local `wrangler dev` passes the non-secret `lablo-local-relay-address-key-not-secret` by `--var` (`pnpm relay:dev`, test:relay, load:relay, e2e:web's relay, verify:engines' relay). The object keeps a random ticket per live room (not the room's id), when its place runs out, and the day's use as one number; with no live room it is deleted when the UTC day ends (step 98d3). The room keeps the object's name and its ticket until it ends.

## Known behaviour (local workerd)

A socket the room closes outside that socket's own event (a replacement, the room's end) finishes closing only when the room next hibernates, after about 10 s of quiet. The client has the close frame at once. The tests wait for CLOSING there (ADR-017's consequences).

A browser stops waiting 2 s after the close frames and fires its close event then. Chromium 68 reports it as 1006, without the room's code (step 77c2b), so a TV sees a room's end as a drop, and its retry gets 4404. Locally, a socket that has sent the heartbeat's ping gets its close at once instead (step 77e, measured with Node's client). Both clients send that ping as each socket opens (step 78b2), and Chromium 68 then gets the room's 4000 itself: room B's end came 59 ms after its exp in leg 258's `verify:engines` run (3.0 s before: the 1006 at 2 s, then the retry's 4404), and the relay check now fails an end later than 2.5 s (`RELAY_CHECK_END_MS`), so it holds that. The 4404 rule below stays as the fallback (Cloudflare's close timing is step 34's; an old phone browser may still report 1006). The TV's client reads that 4404 as the room's time when it held the seat less than the idle minutes before (ADR-017's "On Chromium 68"), and so does the phone's (step 77d1). Current phone browsers keep the codes (Chromium 156 2 s late, WebKit and Firefox at once: ADR-017's "The phone's client").

## Abuse and load (step 77e)

Cloudflare's docs were read on 2026-12-02 (the quotes below). The local probes ran on wrangler 4.163.0 and workerd 1.20261116.1.

### The load run

`pnpm load:relay` (`apps/relay/test/relay.load.test.ts`) runs against a `wrangler dev` of its own: 12 h rooms, the idle time cut to 5 s, and rate-limit counters of its own. CI's `relay` job runs it after `pnpm test:relay`, in about 45 s.

- **Addresses:** `wrangler dev` passes a client's own `cf-connecting-ip` header to the worker, so each simulated household or abuser sends an address of its own: households from TEST-NET-2, everyone else from TEST-NET-3 and `2001:db8::/32`. On Cloudflare the edge sets the header. Cloudflare's header page says "`CF-Connecting-IP` provides the client IP address connecting to Cloudflare to the origin web server", and no page says outright that a value sent by a client is overwritten (unconfirmed; step 34 checks it).
- **1. Load:** 100 rooms of 10 households, each a TV and a phone, for 10 s:
  - the phone sends 10 key frames a second, and the TV acks each one;
  - the TV sends a lineup page (4 frames of 16 KiB) every 2 s;
  - both send the heartbeat's ping every 2 s;
  - meanwhile 7 flooders, in rooms of their own, each break one socket limit (a burst of frames, of bytes, a text frame, an oversized frame).
  - A ledger (`apps/relay/test/load-ledger.ts`) checks that every frame arrives once, in order, byte for byte, in its own room, and that every ping gets its pong. No good socket may close.
- **2. The limits under concurrent requests:** 30 opens at once give 10 rooms; of 75 joins at once, 60 reach the room (one seated, 59 told the seat is taken) and 15 get 4429; 12 IPv6 addresses in one /64 open 10 rooms between them.
- **3. The idle end:** every room ends after the idle time, the 100 everybody left and 20 nobody joined.

| Measured | This PC (2026-12-02) |
|---|---|
| Seating | 100 rooms, 200 sockets, in 1.4 s |
| Frames | 21,058 in 10 s (9,705 keys, 828 pings) |
| One way | p50 9.1 ms, p95 44 ms, p99 206 ms, max 315 ms |
| A key's round trip (phone → TV → phone) | p50 19 ms, p95 108 ms, p99 323 ms, max 456 ms |

The test fails when the round trip's p99 reaches 2,500 ms. That bound catches a relay that holds frames back for seconds, not tuning: five runs here gave p99s of 265 to 756 ms, and CI's runners are slower. These are workerd's numbers on loopback, with one process holding every room; step 34 measures Cloudflare's. CI's log has the line `load: …`.

### What stops each abuse

| Abuse | What stops it | Pinned by |
|---|---|---|
| Opening many rooms | 10 opens a minute per address → 429, `Retry-After: 60` | load run 2, test:relay |
| Many connections (grabbing seats, replacing one's own) | 60 a minute per address → 4429 | load run 2 |
| Changing the last half of an IPv6 address | IPv6 counts by its /64 (`apps/relay/src/address.ts`) | `address.test.ts`, load run 2 |
| Guessing a room | ids are 16 random bytes made by the relay; any other id gets 4404 | test:relay |
| Taking a seat in someone's room (seeing the QR) | a seat belongs to the first key that took it → 4409 | test:relay, load run 2 |
| Flooding frames | per socket, 100 frames then 20 a second, 1 MiB then 256 KiB a second → 4008; text → 1003; over 64 KiB → 1009 | load run 1, test:relay |
| Rooms nobody joins | they end after 10 min (20 at once in the load run) | load run 3, test:relay |
| Going on after the relay's close | each frame counts; the 100th, or the first after the object slept, ends the room and cuts the connection (step 98d4) | `closed.test.ts`, `room.test.ts`, `door.test.ts`, test:relay, load run 1 |
| Holding a refused connection open | the room or the door answers with a status; the Worker makes the socket and closes it, so the object holds none (step 98d4) | `room.test.ts`, `http.test.ts`, test:relay |
| Not reading what the other side sends | past 256 KiB forwarded without a sleep, the room's time awake counts (step 98d4) | `room.test.ts` |
| Rooms kept busy all day | an address's use of the day: 20,000 units, then it opens none until 00:00 UTC (step 98d3), and each of its rooms ends (4000) at its own hundredth of the day (step 98d4) | `use.test.ts`, `cap.test.ts`, `room.test.ts`, test:relay's second relay |
| Knocking on a TV's door again and again | 5 at once, then one every 20 s, for each address; 30, then one a second, for the door (step 98d3) → 429 | `door.test.ts`, test:relay |
| A knock with no helper behind it | the TV leaves the room after 20 s (step 98d3) | `helper-listener.test.ts` |
| Flooding pings | Cloudflare's runtime answers them; the room never sees them, and they "will not incur additional wall-clock time, and so they will not be charged" (DO pricing) | test:relay's heartbeat test |

### How far the per-address limits go

The Workers rate-limit binding ([docs](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)):
- "Rate limits are approximate and apply separately in each Cloudflare location."
- "Counts are eventually consistent: each check uses a local count," and "Requests can exceed your configured limit before those updates arrive."
- "It is not recommended to use IP addresses or locations (regions or countries)," because "many users may share a single IP, especially on mobile networks".
- "Rate limiting bindings are not currently visible in the Cloudflare dashboard."

So the limits are a first line, not a wall. A TV opens rooms from its home's address. A phone on a carrier's network shares its 60 connections a minute with everyone behind the same address. Lablo's sessions join once and reconnect rarely, so that's far from the limit at launch. Locally the binding is exact: 30 opens at once give exactly 10.

**Keep "Pseudo IPv4" off on the relay's zone** (it is off by default). With it on, "Cloudflare overwrites the existing `Cf-Connecting-IP` and `X-Forwarded-For` headers with a pseudo IPv4 address" hashed from the whole IPv6 address ([headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/)), so the /64 key would be lost.

### Blocking an address (from step 34)

Cloudflare's WAF stops an address before the Worker runs:
1. In the relay's zone: Security › WAF › Custom rules. Add a rule on an IP list (the address, or an IPv6 /64), with the action Block. "For IP-based blocking, use an IP list in the custom rule expression"; the Free plan has 5 custom rules ([custom rules](https://developers.cloudflare.com/waf/custom-rules/), [IP Access rules](https://developers.cloudflare.com/waf/tools/ip-access-rules/)).
2. A blocked request never reaches the Worker: "Requests blocked by WAF or other security features will not count" ([metrics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/)); "Only requests that hit a Worker will count against your limits and your bill" ([pricing](https://developers.cloudflare.com/workers/platform/pricing/)).
3. **The relay must be on a route or custom domain of the zone**, not on `workers.dev`. Custom rules filter "requests to a zone", and Cloudflare says "It's recommended to run production Workers on a Workers route or custom domain". Since step 34, `wrangler.json` has the custom domain `relay.lablo.net` (in lablo.net's zone) and `"workers_dev": false`, both pinned in `src/config.test.ts`. `wrangler.e2e.json` has neither, so a deploy from it by mistake can't take the domain.
4. A block stops new connections. Sockets already open stay until they close or their room ends (12 h at most). To drop every live socket at once, deploy with an `immediate` code update: "A forced code update disconnects WebSockets attached to the running instance". Everyone else's clients reconnect by themselves.

**There is no "block a room".** The relay logs no room id, so nobody could name one. A room's harm is bounded by its socket limits and its 12 h.

### What abuse could cost

From Cloudflare's [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), on the Workers Paid plan:
- requests "1 million / month, + $0.15/million"; "a 20:1 ratio is applied to incoming WebSocket messages"; "There is no charge for outgoing WebSocket messages"
- duration "400,000 GB-s / month, + $12.50/million GB-s", billed "as long as the Object is active and not eligible for hibernation", on the 128 MB each object is given. "Durable Objects that are idle and eligible for hibernation are not billed for duration, even before the runtime has hibernated them" (read 2026-12-16).

| Case | Cost |
|---|---|
| A room that can't sleep, for an hour | 450 GB-s ≈ $0.0056 |
| A socket sending 20 frames a second for an hour | 3,600 requests ≈ $0.0005 |
| One address at its day's use (steps 98d3 and 98d4): 20,000 units, then each of its 50 rooms' own 200, and at most 100 each not told yet | 35,000 units: 4,550 GB-s, or 35,000 requests, or 35,000 rows written; at most $0.06 a day |

**What keeps a room from its sleep** (measured on local workerd, step 98d4): a socket taken with `accept()` whose client never answers the close, and output a client hasn't taken (1 MiB kept it awake; with 512 KiB it slept). So the objects take sockets with `acceptWebSocket()` only, and count their time past 256 KiB.

**The Free plan is for the start only.** It allows "100,000 / day" Durable Object requests and "13,000 GB-s / day", and "If you exceed any one of the free tier limits, further operations of that type will fail with an error." The units of step 98d3 are parts of that day, and one address can use about 35% of it. Real users need the Paid plan ("a minimum charge of $5 USD per month for an account").

**Decided by Omar on 2026-12-02** (RELAY decisions 12 and 13):
1. **A strict cap on live rooms per address**, kept by a Durable Object per address (77e's option 1): **built in step 78y3**, 50 live rooms per address ("The numbers" above). With it one address's worst case was about $0.28 an hour (50 rooms that can't sleep); since step 98d3 its day's use bounds it (the table above). A carrier NAT sharing one address could meet the cap.

   **What the guard itself costs.** From the same [pricing page](https://developers.cloudflare.com/durable-objects/platform/pricing/), for SQLite-backed objects on the Paid plan: rows read "First 25 billion / month included + $0.001 / million rows", rows written "First 50 million / month included + $1.00 / million rows"; "Key-value methods like get(), put(), delete(), or list() store and query data in a hidden SQLite table and are billed as rows read and rows written"; "Each setAlarm() is billed as a single row written"; "Deletes are counted as rows written"; requests include "alarm invocations". Billing: "Storage billing for SQLite-backed Durable Objects will be enabled in January 2026, with a target date of January 7, 2026 (no earlier)" (the page still says "will", read 2026-12-04).

   | Per room | Requests | Rows read | Rows written |
   |---|---|---|---|
   | The claim (`/claim`: a `get`, a `put`, a `setAlarm`) | 1 | 1 | 2 |
   | Each 100 units of use (`/spend`: a `get` and a `put`, step 98d3) | 1 | 1 | 1 |
   | The release at its end (`/release`: a `get` and a `put`, and a `setAlarm` for the address's last room) | 1 | 1 | 1-2 |
   | The day's end, for an address with no live room (its alarm: a `get`, `deleteAlarm` and `deleteAll`, step 98d3) | 1 | 1 | 1-2 |
   | A refused open (at the cap: a `get`, nothing written) | 1 | 1 | 0 |

   So about 2 requests and 4 rows written per room: about **US$4.30 per million rooms** past the included 1 million requests and 50 million rows a month (2 × $0.15 + 4 × $1.00). The room's own writes (its record and alarm at the open and at each join and leave) were there before. A flood at the open limit's 10 a minute adds 14,400 refused opens a day per address: about US$0.002 a day. The address's alarm runs for the day's end (step 98d3), for a release that was lost, or early, after the room at the earliest place has ended: one request each.
2. **A Cloudflare spending limit of US$15 a month** above the Paid plan's included usage, set at step 34 beside the billing notifications. As relayed to leg 255, to be quoted from Cloudflare's own pages at step 34: the Workers limit blocks new invocations, doesn't include the US$5 subscription, and can stop every Worker on the account; the Durable Objects limit covers requests, duration and storage operations, not stored data. The relay is the account's only Worker (R2 and Vercel aren't Workers), so reaching the limit should stop only the relay; step 34 checks that.

Not chosen: billing notifications and blocking by hand only; rooms of 3 h.

### The heartbeat

Cloudflare: "Cloudflare will close a WebSocket connection when no data is transmitted in either direction for a period of time", and it asks clients to "implement a client-side heartbeat (ping/pong) mechanism" ([WebSockets](https://developers.cloudflare.com/network/websockets/)). No number is given. A browser can't send protocol pings, so:
- A client sends the text frame `ping` (`RELAY_PING`). The room's `ctx.setWebSocketAutoResponse` makes the runtime answer `pong` (`RELAY_PONG`) "without waking WebSockets in hibernation and incurring billable duration charges" ([state](https://developers.cloudflare.com/durable-objects/api/state/)). The room never sees it, so it counts against none of the socket's limits. Any other text still closes the socket with 1003.
- The clients send it (step 78b2): as each socket opens, then 30 s after each pong. A pong missing 10 s after its ping means a dead link: the client drops the socket and reconnects as for a drop, keeping the session. A pong wait whose timer ran 10 s or more late (a phone page in the background, a throttled worker) pings again instead. ADR-017's "The TV's client" and "The phone's client" have the details.
- **A socket that has pinged closes at once.** Local workerd's late close (below) goes away: a replaced socket's close event came after 8 ms instead of 10,046 ms. test:relay pins it for a replacement and for the room's end. Cloudflare's issue tracker reports the same ~10 s in production, with the same workaround (workerd#7566, unconfirmed by Cloudflare's docs).

### Deploys and live sockets

- "Connections accepted with the WebSocket Hibernation API remain connected" "when a Durable Object adopts new code after hibernating." A deferred code update waits up to 300 s; "A forced code update disconnects WebSockets attached to the running instance" ([WebSockets best practices](https://developers.cloudflare.com/durable-objects/best-practices/websockets/), [code updates](https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/)).
- Cloudflare's own releases: "we may restart servers, which terminates WebSockets connections."
- The TV's client and the phone's both reconnect after a drop (steps 77c1 and 77d1). Keep Cloudflare's default (deferred) updates for the relay.

### Checked on Cloudflare (step 34, leg 428, 2026-12-09)

The relay runs as the Worker `lablo-relay` on the custom domain `relay.lablo.net`, on Workers Free (decision 18). Checked from one home address (IPv4, Cloudflare location MXP):
- **The routes:** `GET /v1/health` 200 `{"ok":true}`, `no-store` and `*` as above; elsewhere 404; a join without the upgrade 426.
- **One room end to end:** open 201 with `exp` 12 h ahead; both seats' `state` notices; 64 bytes one way and 65,536 the other, unchanged; `ping` → `pong` (248 ms), reaching nobody; 65,537 bytes close the sender with 1009.
- **A client can't set its own `cf-connecting-ip`:** Cloudflare's edge refuses a request that carries it, with 403 `error code: 1000`, before the Worker runs (so it costs nothing either).
- **The cap of 50 live rooms is exact:** the 51st open got 429 with `Retry-After: 60`. **A room's end frees its place:** opens got 429 until 23:21:36 (Cairo), then 201 at 23:21:47, about 10 min after the first room's last socket left (its idle time).
- **An idle socket lives at least 10 minutes:** a seated socket that sent and received nothing for 10 min (its peer pinged every 30 s, answered by the runtime) was still open after it, and a frame then reached it. The pinging socket too (20 pongs).
- **The replacement's close (4001), as locally:** to a socket that had pinged, the close frame came in 257 and 752 ms and the close event in 501 and 959 ms (two runs); to one that never pinged, the frame in 1.4 s but the close event only after 11.7 s (the room's hibernation, "Known behaviour" below). Both clients ping as each socket opens, so they get theirs at once. A seat keeps its first key for the room's life: another key on it gets 4409, live too.
- **The per-minute limits are approximate.** 47 opens in about 75 s from one address all passed until the cap stopped them. Cloudflare: "Rate limits are approximate and apply separately in each Cloudflare location", and "Counts are eventually consistent: each check uses a local count, and updates reach other running instances in the background" ([rate-limit binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)). So the cap is what bounds an address's rooms: 50 at once, and since a room lives at least 10 min (its idle time with no socket), about 5 new rooms a minute after the first 50. The join limit (60 a minute) is the same kind of binding, so a client reconnecting in a loop is bounded only roughly; Workers Free's daily request limit bounds what it costs until Workers Paid.
- **Steps 98d3 and 98d4 (leg 651, 2026-12-16, version `a94718aa`):** from one address, a room end to end (a frame each way, byte for byte; a join to no room 4404, another key on a held seat 4409), a socket closed for a text (1003) and cut off when it goes on, with none of its frames forwarded, a door with the TV in it (five knocks heard, the sixth 429), and a wrong door key (4400).

### Still to check on Cloudflare (step 34)

- How long an idle socket lives past 10 minutes (an hour's run, with and without the heartbeat).
- The close timing of the room's 4000 at its end (12 h after the open).
- The load run's numbers against the deployed relay (from this PC: the round trip includes the internet).
- In the billing page, after a day: requests and GB-s for a few test sessions, and whether pings count as requests; the rows written per room (about 4 for the cost guard, "What abuse could cost").
- The spending limit, on Cloudflare's own pages: what the Workers and Durable Objects limits cover, what reaching them stops, and the email alerts.

## Step 34 (with Omar)

**Done in leg 428 (2026-12-09), on Workers Free:** the route, the namespace ids (the account had no other Worker), `wrangler deploy` (version `03b43f12`), the secret, and the live checks ("Checked on Cloudflare" above). Workers stays Free until a store has published the app (Omar, 2026-12-16; decision 18 said the first paid sale); the Paid plan and its spending limit below come then. `LABLO_RELAY_ORIGIN` was already `https://relay.lablo.net` in Vercel.

These needed Omar's word:
- a Cloudflare account on the **Workers Paid plan** (once a store has published the app) (the Free plan's daily limits are one abuser's: "Abuse and load"), with billing notifications and the US$15 spending limit ("What abuse could cost");
- step 78y3's cost guard, merged before the first deploy, and its secret set before it: `wrangler secret put LABLO_RELAY_ADDRESS_KEY` from `apps/relay`, given 32 random bytes as base64 (`openssl rand -base64 32`), kept nowhere else. Without it every open answers 500. A new key only restarts the counts (each address's old object is never asked again; its rooms' releases still reach it);
- a custom domain or route for the relay, in a zone with "Pseudo IPv4" off; `wrangler.json` gets the route and `"workers_dev": false` (done in leg 428: the custom domain `relay.lablo.net`; Omar turned "Pseudo IPv4" off on lablo.net on 2026-12-09);
- checking the rate-limit namespace ids;
- `wrangler deploy` from `apps/relay`;
- a live check of `GET /v1/health` and of one room end to end, then "Still to check on Cloudflare" above.

The relay's https origin then goes into Vercel's `LABLO_RELAY_ORIGIN` (a build value: the remote page `/r` connects to it, and its `connect-src` names it; step 77d2), and a new web deploy follows.
