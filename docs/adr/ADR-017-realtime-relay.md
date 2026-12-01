# ADR-017: The real-time relay

- **Status:** Accepted (RELAY step 77a, leg 245).
- **Date:** 2026-12-01
- **Source:** docs/PLAN-2.md §6.3 and §6.4; RELAY step 77 and 77a's "Refined in leg 245"

## Context
Phase 2 adds the phone companion (step 78: the phone as a remote and a keyboard, search on the phone, a lineup editor) and the family helper (step 79: a trusted phone edits a parent's TV from anywhere). Both need a live, two-way channel between a TV and a phone with a key press reaching the TV in well under 300 ms.

The pairing API (ADR-005, ADR-006) can't carry that. It is HTTP on Vercel: the TV polls every 2 s, the server keeps one sealed payload per session in Postgres, and it is built for one message from the phone. A remote needs many small messages both ways, with no database write per key press.

The rules still hold: our servers never see a provider's links, logins or channel names (ADR-005), and everything that crosses them is sealed on the device (ADR-006, PLAN-2 §5).

## Decision
**A separate service, `apps/relay`: a Cloudflare Worker with a Durable Object per room, over WebSocket.** It forwards frames between a TV and a phone and never reads them.

**Rooms.**
- The TV opens a room: `POST /v1/rooms` answers `{room, exp}`. The relay makes the room id: 16 random bytes (`crypto.getRandomValues`), base64url. The room's Durable Object is found by `idFromName(room)` and stores its record.
- A room the relay never opened, or one that ended, refuses every connection. So an id can't be made up, guessed (128 bits) or brought back.
- **Time-to-live:** a room ends 12 hours after it was opened (`exp`), or after 10 minutes with no socket in it, an opened room nobody connects to included. One Durable Object alarm holds the nearer of the two. On its end the room closes its sockets, deletes its record and its alarm.

**Seats.**
- A room has two seats, `tv` and `phone`. A socket joins with `GET /v1/rooms/<room>/<seat>?key=<seat key>` (a WebSocket upgrade), the seat key 16 random bytes the device keeps for the room.
- A seat belongs to the first key that takes it, for the room's life. The relay keeps the key's sha256, never the key.
- The same key connecting again replaces the old socket (a reconnect). Another key gets "seat taken", so someone who saw the QR can't push the TV or its phone out.
- How a family helper's phone far away learns the TV's room is decided in step 79a.

**Frames are ciphertext only.**
- The relay forwards each **binary** frame, as it came, to the other seat's socket. With nobody in the other seat it drops the frame.
- It never parses, stores or logs a frame. A frame must be 40 bytes (a 24-byte nonce and a 16-byte tag: the smallest sealed frame) to 64 KiB.
- A client never sends text. The relay's own **notices are text**: `{t: 'state', peer, exp}` when a socket joins, and to the other seat each time a seat is taken or empties. They carry no user data. The TV needs them for "Phone connected" (78a) and "Helper connected" (79b). A second `peer: true` means the other side connected again, with new keys perhaps.
- Step 77b seals every frame on the device under the session key (X25519 from `@lablo/crypto`'s pairing, the TV's key in the QR's fragment), with counters and a replay guard. The relay can't tell a sealed frame from any other bytes; the size floor only refuses frames too short to be sealed.

**Close codes, not HTTP errors.** A browser can't read a refused upgrade's status, so the relay accepts every WebSocket upgrade and then closes it with a code (`RELAY_CLOSE` in `@lablo/protocol/relay`):

| Code | Why |
|---|---|
| 4000 | The room ended (its time, or idle) |
| 4001 | Replaced: the same seat key connected again |
| 4008 | Too fast: over the socket's frame or byte rate |
| 4400 | A malformed room id, seat or seat key |
| 4404 | No such room (never opened, or ended) |
| 4409 | Seat taken by another key |
| 4429 | Too many connections from this address |
| 1003 | A text frame, or a binary frame under 40 bytes |
| 1009 | A frame over 64 KiB |

**Rate limits.**
- Per address (`cf-connecting-ip`, used only as the counter's key): 10 opens a minute and 60 connections a minute, by the Workers rate-limit binding. The binding counts per Cloudflare location and is eventually consistent, so it is a first line; step 77e measures it.
- Per socket: token buckets of 100 frames (refilled at 20 a second) and 1 MiB (256 KiB a second). They are kept in memory. A room hibernates only after its sockets were quiet long enough to refill them, so forgetting them loses nothing.

**What the relay never sees, and what it keeps.**
- **Never:** keys, plaintext, a frame's meaning, a source's links or logins, channel names, a Lablo code.
- **Keeps, while the room lives:** the room's end, since when it has been empty, and each seat key's sha256. The sockets' addresses reach only the rate limiter.
- It logs nothing: `no-console` on its sources, and Workers observability off in `wrangler.json`.
- Its sockets come from `WebSocketPair`. It makes no outbound request: eslint's no-outbound rules apply to `apps/relay/src`, as to `apps/web`.

**Code and tests.**
- `apps/relay` may import only `@lablo/protocol` and `@lablo/crypto` (eslint's boundaries).
- The room's logic (`room.ts`) runs over narrow interfaces of its runtime, so `pnpm test` runs it with fakes. `worker.ts` wires workerd's objects in. The `Room` class is a plain class using the WebSocket hibernation API, not `cloudflare:workers`' `DurableObject`.
- `pnpm test:relay` runs the relay under a real `wrangler dev`, with the room's times shortened by `--var`. The variables can only shorten the times, and the production config sets none.
- CI's `relay` job bundles the worker (`wrangler deploy --dry-run`) and runs `pnpm test:relay`.

**How it compares with pairing (ADR-005/006).**
- Pairing stays: one sealed payload (a source, a check, a link) by HTTP polling on Vercel, with Postgres.
- The relay is the live channel: many small sealed frames both ways, no database, rooms that vanish.
- Both see only ciphertext. Both take the TV's public key through the QR's fragment, which neither server receives.
- The typed-code path still reads the TV's key from our server, so step 78a shows a number to compare on both screens.

## Consequences
- **A second vendor and service: Cloudflare.** The account, the route or custom domain, a deploy, and the rate-limit namespace ids are step 34's, with Omar. Until then the relay runs only under `wrangler dev`, locally and in CI.
- **The phone page needs the relay's host in its `connect-src`** on `/r` only, with a lint exception for that file only (step 77d).
- **Abuse and load** (step 77e): many rooms, the limits under load, rooms nobody joins, and a runbook for blocking an address or a room.
- **Local workerd's close timing** (wrangler 4.163): a socket that the room closes outside that socket's own event (a replacement, the room's end) finishes closing only when the room next hibernates, after about 10 s of quiet. The client gets the close frame at once (Node's WebSocket shows CLOSING) and its close event only then; whether a browser's comes sooner is untested. Calling `close` in `webSocketClose` is what ends a client-closed connection promptly. The TV's client (77c) must not wait on the close events of sockets it replaced. Step 77e checks this on Cloudflare itself.
- **Workers' types:** `@cloudflare/workers-types` makes `TextDecoder`'s `ignoreBOM` a required option, so `@lablo/crypto` names it (`false`, the default).
