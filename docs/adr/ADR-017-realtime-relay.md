# ADR-017: The real-time relay

- **Status:** Accepted (RELAY step 77a, leg 245). The session's section added in step 77b1 (leg 246), the bodies' in step 77b2 (leg 247), the TV's client's in step 77c1 (leg 248), the app's side of it in step 77c2a (leg 249), Chromium 68's in step 77c2b (leg 250), the phone's client's in step 77d1 (leg 251).
- **Date:** 2026-12-01
- **Source:** docs/PLAN-2.md §6.3 and §6.4; RELAY step 77, 77a's "Refined in leg 245", 77b's "Refined in leg 246" and 77b2's "Refined in leg 247"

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
- Every frame is made on the device by `@lablo/crypto`'s relay session (below, step 77b1): a handshake, then frames sealed under one key per direction, numbered, with a replay guard. The relay can't tell a sealed frame from any other bytes; the size floor only refuses frames too short to be sealed.

**The session (step 77b1, `packages/crypto/src/relay-session.ts`).** The two devices agree keys through the relay without trusting it.
- **Keys:** T is the TV's room key (X25519), made with the room; the QR's fragment carries it, or, on the typed-code path, our pairing server. P and E are the phone's and the TV's keys for one session, and Np is 32 random bytes of the phone's.
- **Three handshake frames.** The first byte of every frame is its type.

  | Frame | Way | Bytes |
  |---|---|---|
  | open (1) | phone → TV | `01` ‖ P ‖ C, where C = sha256("lablo.relay.v1 commit" ‖ Np): 65 bytes |
  | accept (2) | TV → phone | `02` ‖ E ‖ the TV's first sealed frame (its hello): 73 bytes and up |
  | sealed (3) | both | a 24-byte nonce ‖ secretbox(body): 40 bytes and up |

  The phone's first sealed frame reveals Np (its hello, step 77b2), and the TV checks it against C.
- **Keys of the session:** es = X25519(P, T) and ee = X25519(P, E); an all-zero result (a low-order key) is refused. th = sha256("lablo.relay.v1" ‖ T ‖ P ‖ C ‖ E). The phone→TV key is HKDF-SHA256(es ‖ ee, salt th, info "phone>tv"), the TV→phone key the same with "tv>phone", so a frame sent back to its sender doesn't open. E keeps a recorded session closed even if the room key leaks later.
- **Why both sides bring randomness.** With the phone's key alone, a relay that recorded a session could send its open again and then its frames, which would open under the same keys with the counters starting again. The TV's fresh E makes every session's keys new.
- **The number** (step 78a's typed code, step 79a's enrolment): HKDF-SHA256(Np, salt th, info "sas", 4 bytes), read as a big-endian uint32, mod 10^6, six digits. A number made from public keys alone could be ground: a server in the middle tries keys until both screens' numbers match, about 2^20 tries. Here the phone has committed to Np before it sees any key of the TV's, so the server has to choose its key toward the phone without knowing Np: one chance in a million per try. With the QR's key nobody can be in the middle, and the number isn't needed.
- **A sealed frame's nonce:** byte 0 the type (3); bytes 1–4 the counter, a little-endian uint32 from 1 per direction and session (the accept's frame is the TV's 1); bytes 5–7 zero; bytes 8–23 random, so even a lost counter can't repeat a nonce under a key. A body is at most 65,496 bytes (65,463 in the accept), so every frame fits the relay's 40 bytes to 64 KiB.
- **The replay guard:** a frame opens only with a counter above the last one opened, and the counter moves only after the tag checks. Gaps are allowed (the relay drops frames while a seat is empty). A session seals at most 2^32 − 1 frames.
- **A re-join** (a second `peer: true`): the phone sends a new open, so the session gets new keys and its counters start again (steps 77c and 77d), unless the TV has taken the session: then both sides keep it and its counters (step 77d1, "The phone's client" below). The phone's `accept()` works once; an accept that doesn't open leaves it waiting.
- **Shared vectors** (`packages/crypto/test/vectors.json`, sections `relaySession` and `relayLowOrder`) are made with Node's X25519, HKDF and SHA-256 and tweetnacl's `secretbox`, never through the module, and the vectors page checks them on Chromium 68.

**The bodies (step 77b2, `packages/protocol/src/relay-frames.ts`).** What each side says inside a sealed frame.
- **A body is a JSON object in UTF-8.** `@lablo/protocol/relay-frames` has one schema per direction; `readPhoneBody` and `readTvBody` give the body or null and drop fields they don't know. The entry is outside protocol's index, since the workers that import the index would carry its schemas.
- **Kinds:**
  - phone → TV: `hello {n, v, lang, np}`, `key {n, key}` (an Intent), `text {n, text, done}` (the focused field's whole text), `search {n, query, kinds?, from}`, `play {n, key}` (a content key), `lineup {n, of, from}`, `edit {n, edit}`, `bye`;
  - TV → phone: `hello {v, lang}`, `ack {re, why?}`, `results {re, total, from, rows}`, `lineup {re, total, from, rows}`, `field {input, value, max}`, `bye`.
  - Rows: `source`, `group`, `list` and `item` (a channel, a movie or a series; search's hits too), with flags that are `true` or absent.
- **Requests and answers.** Every phone body but `bye` carries `n` (1 to 2^32 − 1) and gets exactly one answer carrying `re: n`: `results` for `search`, `lineup` for `lineup`, `ack` for the rest. A refusal is an `ack` with `why`: `refused` (it changed nothing, or wasn't allowed), `locked` (the PIN or the licence's lock), `missing` (the key is gone), `busy` (a page is in flight), `bad` (it didn't read; `relayRequestNumber` finds its `n`). The TV sends `field` and `bye` unasked.
- **The handshake's bodies.** The TV's hello rides in the accept. The phone's hello carries Np in `np`; the TV checks it against C (`confirm`) and acks the hello once it takes the session: at once with the QR's key, after its user's OK on the typed-code path. Otherwise the ack says `refused`. Both hellos carry `v` (1) and `lang`; the phone page, always the newest, speaks the TV's version.
- **Edits** are data's lineup changes (`favourite`, `group`, `channel`) with content keys where data takes catalog items: the TV makes the item from its catalog. A group's `move {group, to}` stands for data's `order`, since 1,000 groups wouldn't fit a frame; the TV makes the order as its Groups screen does. There is no `lock` or `unlock`: the PIN stays on the TV.
- **Paging within the relay's buckets.** A page holds at most 200 rows and fits one body; `relayPageRows` cuts it by bytes (`relayUtf8Bytes` counts as `TextEncoder` does). A phone keeps one page request in flight. 2,000 channels with typical names are 10 pages of about 19 KB. Each client paces its sends under the relay's buckets, which moved to `@lablo/protocol/relay` (`RELAY_SOCKET_FRAMES`, `RELAY_SOCKET_BYTES`) for that (steps 77c and 77d).
- **Copies held to their owners.** Protocol imports nothing internal, so it copies what it carries. Root tests hold the copies: the Intents (platform-api), content keys, source ids and the 256-character names (core), the list and channel caps and the edit ops (data). They also turn every wire edit into data's change and have data apply it.

**The TV's client (step 77c1, `packages/data/src/relay-service.ts`).** A service the TV's companion worker serves (step 77c2), so the socket, the keys, `tweetnacl`, the bodies' schemas and `JSON.stringify` stay out of main.js. Main and the worker trade plain objects.
- **Calls:** `open({base, lang})` answers the room, its `exp` and T's public key (for step 78a's QR), or why it failed; `take` and `refuse` a session; `answer` a request; `field` (the focused field); `close`. **Events:** `link {connected, peer}`, `hello {session, sas, lang}`, `request {session, body}`, `left {session}`, `ended {why}`.
- **Opening:** `POST /v1/rooms` under the pairing client's time limit and a 1 KB answer cap; then a new room key pair T and a 16-byte seat key, kept in memory only; then the `tv` seat. A second `open` ends the room before it.
- **Sessions:** each phone `open` is accepted at once with T, the TV's hello inside, and replaces the session before it. The phone's first sealed frame must be the hello whose reveal its open committed to; otherwise it is acked `refused` and the session dropped. A confirmed hello goes to the app with the six digits and waits for `take` (its ack) or `refuse`. **The TV can't tell whether a phone took T from the QR or from our server**, since both paths use the same key: step 78a decides when the app takes at once (a second room key for the typed-code path is one way).
- **Requests:** each readable request of a taken session goes to the app once, and `answer` sends its one answer. The worker answers some itself: `bad` (unreadable, with a number), `refused` (a second hello, or anything before `take`), `busy` (a second page request in flight, or 16 unanswered). A repeated number still unanswered is dropped; an answer for a session that ended is dropped. A `results` or `lineup` answer is cut to the rows that fit one body.
- **Pacing:** frames leave under a mirror of the relay's buckets with a margin (80% of each burst, 90% of each rate: arrivals bunch up on the way), waiting in order instead of earning a 4008. A new socket starts with full buckets, as the relay's does.
- **Reconnecting:** the same room and seat key after 1, 2, 4, 8, 16, then 30 s (from 1 s again once the relay's notice comes), 60 s after a 4429; a socket that hasn't opened within 10 s is dropped. The session and its counters survive the TV's own reconnect; frames still waiting are dropped, as the relay drops frames to an empty seat. 4000, 4404, 4001, 4409, 4400, 1003 and 1009 end the room (`ended`: `time`, `gone`, `taken`, `refused`); a 4008 retries. An old socket's handlers come off before it is closed, so nothing waits on its close event (the consequence below).
- **close:** a sealed `bye` on a taken session, the socket closed with 1000, every key forgotten.
- **No keep-alive yet:** a browser can't send WebSocket pings, so a dead link shows at the next send or the system's own timeout. Step 78b's latency harness and step 77e decide whether a sealed keep-alive is needed.
- **Tests:** the service over fakes in `pnpm test`, with a real phone from `@lablo/crypto`; and `test/relay-client.relay.test.ts` in `pnpm test:relay`, against the real relay: the handshake, a page, a burst half again the relay's (paced, no 4008), the TV's reconnect with the session going on, the bye, the room's end.
- **The app's side (step 77c2a).** The companion worker (`packages/data/src/relay.worker.ts`) serves the service for one opening of the phone remote and pushes its events through the RPC server. Main holds only a thin port: `DataEngine.relay()` starts a worker and gives a `RelaySession` (the calls, `on` for the events, `close`); `createRelayClient` and the types come from `@lablo/data/client`.
  - **close** posts the worker's `close` (the bye and the socket's 1000 leave from there), stops listening at once (calls after it reject, no event comes), and terminates the worker 1 s later (`RELAY_CLOSE_GRACE_MS`), so the bye and the close frame aren't cut off by the worker's end. On Chromium 68 the bye reaches the phone 2 ms after `close` and the TV's socket ends 2 ms after it, by its own close and not the worker's end (step 77c2b).
  - **A worker that dies** (its uncaught error) ends the session: its calls reject with the worker's error, `ended` comes with `failed` (the app's own reason beside the room's four), and the worker is terminated; the error is reported as the `relay` worker's (telemetry's `crash`).
  - **The relay's origin** is the build constant `__RELAY_BASE__`: `http://127.0.0.1:8790` (`pnpm relay:dev`) until step 34 gives the production host (`PRODUCTION_RELAY_BASE` in `tv-defines.config.ts`).
  - **Size:** the worker is 112.6 KB of its 150 KB (core-js included); main.js grew 0.9 KB.
  - **Tests:** the engine's session over the real service behind a fake worker (`apps/tv/src/data/engine-relay.test.ts`); the bundled worker in a Chromium 68 stand-in realm over a fake relay (`test/relay-worker-bundle.test.ts`, in `pnpm test`) and against `wrangler dev` with Node's fetch and WebSocket (`test/relay-worker.relay.test.ts`, in `pnpm test:relay`). The worker on a real Chromium 68: step 77c2b, next.
- **On Chromium 68 (step 77c2b).** The crypto vectors page (`dist/tv-vectors`, built by the TV pipeline) has a fourth run, `relay`, when its address carries `?relay=<origin>` (`apps/tv/src/vectors/relay-check.ts`). The page is both ends: `DataEngine.relay()` with the TV build's companion worker for the TV, and crypto's `startRelaySession` on the page's own WebSocket for the phone. `verify:engines` starts `wrangler dev` itself (`tools/engines/src/relay-server.ts`, rooms of 25 s through `--var`) and forwards it into each container at `http://127.0.0.1:8790`, the TV build's dev relay.
  - **Its 12 checks:** two rooms open (B first, left to end by time); the TV's link; the phone joins; the accept; the hello with the TV's language; take; a key; a page of 200 rows cut to one body; a burst of 150 frames from the TV, past the relay's 100-frame bucket, so the client's pacing must hold (the link and the phone's seat stay up throughout); the bye within the 1 s grace; the TV gone within it too; room B's end (`time`, at most 2 s before its exp and 30 s after). After a failure the rest are "not run", and both sessions are closed.
  - **First run (leg 250, this PC):** relay 12/12 in 28.1 s: open 134 ms, the handshake 11 ms, the burst 4.0 s, the bye 2 ms after `close`, the TV gone 2 ms after it, room B's end 3.0 s after its exp (the 1006 at 2 s, then the retry's 4404); the seed caught on `relay.bye`; all 42 runs as expected. The first try ended room B `gone`, which is how the finding came up. In current Chromium (156, the Playwright smoke): 12/12 in 27.1 s, the burst 4.0 s, the bye 1 ms, the TV gone 4 ms, room B's end 2.0 s after its exp.
  - **Found on its first run: Chromium 68 never sees the room's 4000 from local workerd.** Room B ended `gone`. A probe (a plain page and a Blob worker on Chromium 68 against the same `wrangler dev`) showed every socket's close event as 1006, not clean, 2.0 s after the room's exp, alone or with a peer. The 2 s matches Chromium's wait for the server to close the connection after the close frames; workerd closes it only at hibernation; and Chromium 68 then reports 1006 without the code it received (Chromium 156 keeps the 4000, at the same 2 s). The service retried, and the room's id answered 4404. So **the TV's client reads a retry refused with 4404 less than `RELAY_ROOM_IDLE_MS` after it last held the seat as the room's time** (`RelayService`'s `lost`): the relay drops a room only at its time or after that long with no socket. It uses no wall clock (a TV's is often set by hand, and `exp` is on the relay's). A held socket's own 4404, and a new room's first, stay `gone`. Whether Cloudflare closes the connection within 2 s is step 77e's.
  - **Its seed** `vectors-relay-no-close` drops the page's `close` call to the companion worker, so only the worker's termination can end the socket: caught as `relay.bye`.
  - **On CI** it runs in the `engines (chrome68)` job, which `apps/relay/` changes now start too.

**The phone's client (step 77d1, `apps/web/src/remote/phone-relay.ts`).** `PhoneRelay`, the other end of the TV's client, which step 77d2's `/r` page drives. It imports only protocol and crypto, and the socket comes in as a function, so it holds no `WebSocket` and runs the same in a browser, in Node and over fakes.
- **join({base, room, key, seat, lang}):** the relay's http(s) origin, the room id and T from the QR (base64url, T's canonical text only), the phone's seat key (`newPhoneSeatKey()`: 16 random bytes; the page keeps one per room), the page's two-letter language. Anything malformed, or a T of low order (`startRelaySession` refuses it), throws a RangeError before the room before it is touched. Then the phone seat: `ws(s)://…/v1/rooms/<room>/phone?key=<seat key>`. A second `join` ends the one before.
- **The handshake waits for the TV:** the open goes only once the relay's notice says the tv seat is held (the relay drops a frame to an empty seat). The TV's accept must open under this open; another is ignored. The TV's hello must read with a `v` this page speaks (at most `RELAY_BODY_VERSION`), or the session ends as `version`. The phone's hello carries that `v`, the page's language and the reveal, and `hello {sas, lang}` gives the page the six digits. The TV's ack of that hello is `taken`; an ack with `why` ends it as `declined`.
- **Requests:** `request(body)` numbers and seals a body and resolves with the TV's one answer (`results` for `search`, `lineup` for `lineup`, `ack` for any; a mismatched answer, or one to a number not waiting, is dropped) or a local failure: `busy` (a second page request in flight, or 16 unanswered: the TV's own limits, so nothing is sent), `offline` (not taken, or the link or the TV is away), `lost` (the link or the TV went away before the answer: never resent, since a key could press twice), `timeout` (15 s), `ended`.
- **Unasked:** the TV's `field` goes to the page (step 78c); its `bye` ends the session (`bye`).
- **Pacing:** the TV's margins under the relay's buckets (80 frames, then 18 a second; 80% and 90% of the bytes'), frames waiting in order. A new socket starts full; frames still waiting when the link or the TV goes are dropped, their requests `lost`. A root test holds the margins equal to data's.
- **Reconnecting:** the TV's waits (1, 2, 4, 8, 16, then 30 s, from 1 s again once the relay's notice comes; 60 s after a 4429; 10 s to open), the same room and seat key. **A taken session goes on across either side's reconnect,** with its counters: the TV's client keeps its session too and acts on no notice. So the phone sends a new open only for a handshake not yet taken, and a reloaded page (no session) always opens anew. This narrows "a re-join" above.
- **Ends** (`ended {why}`): `time` (4000, or a retry refused with 4404 less than `RELAY_ROOM_IDLE_MS` after the seat was last held: the TV's rule above), `gone` (4404: an old QR), `taken` (4409: another phone holds the seat), `replaced` (4001: this seat key connected from another tab), `refused` (4400, 1003, 1009: our bug), `declined`, `bye`, `version`. A 4008 and any other code retry. Every end fails the waiting requests (`ended`), closes the socket and forgets the keys.
- **close():** a sealed `bye` once the phone's hello went (past the queue), the socket closed with 1000, every key forgotten; it says nothing more.
- **The phone browsers' close codes** (a probe in leg 251 against `wrangler dev`: Playwright's Chromium 156, WebKit 2370 and Firefox 157): all three report the relay's codes, clean. 4409 and 4404 come at once; 4001 and 4000 at once in WebKit and Firefox, 2.0 s late in Chromium (as on the TV). So no current phone browser loses the room's end; the 4404 rule stays for old ones (an old Android WebView). **Chromium's Local Network Access** refuses a socket to 127.0.0.1 from a page that isn't on a loopback origin itself (1006 at once): local tests serve the page from one.
- **Tests:** `apps/web/test/phone-relay.test.ts` over a fake socket and timers, with a TV played by hand from crypto's `acceptRelaySession`; `test/phone-relay-tv.test.ts`, the phone's client beside data's real `RelayService` over an in-memory relay that closes with 4008 past its bucket (the same six digits, a declined hello, a page cut, a paced burst of 150 keys and 150 fields, both sides' reconnects keeping the session, both byes, the room's end, another phone `taken`, the same seat key `replaced`); `test/phone-relay.relay.test.ts` in `pnpm test:relay` against `wrangler dev` with Node's WebSocket (the handshake, a key, a page, a paced burst of 120 keys, the phone's own reconnect, the room's end at both). CI's `relay` job runs for `apps/web/src/remote/` too.

**The phone page (step 77d2, `apps/web/src/app/r/page.tsx` and `src/remote/`).** `/r`, which the TV's QR opens (step 78a makes the QR).
- **The link:** `/r#r=<room>&k=<T>`, the room id and T, base64url; anything else (or a T the client refuses) shows "This link doesn't work" and opens nothing. The fragment never reaches our server and **stays in the address bar,** so a reload finds the room again (`/p` takes its fragment out).
- **The seat key:** one per room in the phone's `localStorage` (`lablo.remote.seats`, a room's life from its first use, at most 16 rooms), so a reload or a rescan on the same phone gets its seat back and another phone gets `taken`. It is dropped at the ends that leave it useless: `time`, `gone`, `taken`, `refused`. Where storage refuses, the page keeps it in memory for its own life.
- **The views:** connecting; waiting for the TV (the seat held, the TV's empty); the six digits from the TV's hello until the TV takes the session; connected (with "reconnecting" and "your TV isn't connected" while the session is kept); each end in its words, with "Use it here" after `replaced` (the same seat key takes the seat back), "Try again" after `declined` (a new open) and "Reload" after `version`. In en and ar; the digits left to right in both.
- **The page's life:** `pagehide` closes (a bye once the hello went); a page back from the back-forward cache joins again; a new QR opened in the same tab (`hashchange`) reloads it.
- **The relay's origin is a build value,** `LABLO_RELAY_ORIGIN` (the dev relay's without it; required over https on Vercel, step 34). next.config inlines it into the page and names its socket origin in `/r`'s `connect-src` (`relayCsp`), so the page can't open a socket its policy refuses. `/p` and the legal pages keep their own policy.
- **One socket file:** `src/remote/socket.ts` is the only file in `apps/web` allowed `WebSocket` (eslint's `WEBSOCKET_ALLOWED_RULES`); the client takes its socket from there.
- **Tests:** the page's modules in `pnpm test` (`apps/web/test/remote-*.test.ts`); `e2e/remote-page-api.spec.ts` in e2e:web's `remote` project against `wrangler dev`, with data's `RelayService` as the TV (the TV away before and after the take, the digits on both, the TV's refusal and bye, a reload, another phone, a second tab, an old QR, broken links, the room's end; en and ar).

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
- **The phone page needs the relay's host in its `connect-src`** on `/r` only, with a lint exception for its socket file only (step 77d2: `LABLO_RELAY_ORIGIN`, a build value Vercel needs from step 34).
- **Abuse and load** (step 77e): many rooms, the limits under load, rooms nobody joins, and a runbook for blocking an address or a room.
- **Local workerd's close timing** (wrangler 4.163): a socket that the room closes outside that socket's own event (a replacement, the room's end) finishes closing only when the room next hibernates, after about 10 s of quiet. The client gets the close frame at once (Node's WebSocket shows CLOSING) and its close event only then. A browser's comes 2 s after the close frame, when Chromium gives up waiting for the server to close the connection, and Chromium 68 then reports 1006, not the code (step 77c2b, "On Chromium 68" above: the TV's client reads the retry's 4404 as the room's time). Calling `close` in `webSocketClose` is what ends a client-closed connection promptly. The TV's client takes an old socket's handlers off before it closes it, so it never waits on such a close event (step 77c1); it does wait for the close event of a socket the room ended, which locally comes at the next hibernation (`test/relay-client.relay.test.ts` allows for it). Step 77e checks this on Cloudflare itself.
- **Workers' types:** `@cloudflare/workers-types` makes `TextDecoder`'s `ignoreBOM` a required option, so `@lablo/crypto` names it (`false`, the default).
