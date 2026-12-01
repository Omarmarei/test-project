# Lablo IPTV: relay leg 246 opening prompt (written by leg 245, 2026-12-01)

You are leg 246 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–244** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 785 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 245 (this one): 77a refined, built, mutated and merged as `ceb2fd2` (PR #281, 10/10 on the first run, about 20 minutes).** Step 77 (the relay) stays open for 77b–77e.
  - **The refinement** (RELAY 77a's "Refined in leg 245"): wrangler and workerd run on this PC (probed in a scratch folder). Rooms are opened by the relay, not named by the client. Two seats are held by their first key. Refusals are close codes. Frames are binary and never read; the relay's own notices are text. Limits are per address and per socket. The family helper's room discovery is left to 79a.
  - **Built** ([ADR-017](docs/adr/ADR-017-realtime-relay.md); architecture.md §3.5 "Built in step 77a"; [runbook relay.md](docs/runbooks/relay.md)):
    - **`@lablo/protocol/relay`** (also in the index):
      - `RELAY_SEATS` (`tv`, `phone`), `RELAY_ROOM_TTL_MS` (12 h), `RELAY_ROOM_IDLE_MS` (10 min), `RELAY_FRAME_MIN_BYTES` (40), `RELAY_FRAME_MAX_BYTES` (65536);
      - `RELAY_CLOSE`: 4000 ended, 4001 replaced, 4008 too fast, 4400 malformed, 4404 no room, 4409 seat taken, 4429 too many, 1003 unsupported, 1009 too big;
      - `relayOpenResponseSchema` `{room, exp}`, `relayNoticeSchema` `{t:'state', peer, exp}`, `relayId`; 9 samples.
    - **`apps/relay`** (`@lablo/relay`):
      - `src/http.ts`, the front: `GET /v1/health`; `POST /v1/rooms` (open limit, random id, 201); the join `GET /v1/rooms/<room>/<tv|phone>?key=<16-byte b64url>` with `Upgrade: websocket` (join limit, URL read, handed to the room, 426 without the upgrade).
      - `src/room.ts`: `RoomCore` over narrow interfaces (`RoomSocket`, `RoomStorage`, `RoomState`, a clock): open, connect (seat key sha256 bound for the room's life; same key replaces; notices), message (binary 40 B–64 KiB, buckets from `limits.ts`, forwarded to the other seat), `closed` (calls `ws.close(1000)`: needed, see the gotchas), release (notice, idle clock), alarm, end. Also `roomFetch` and `roomTimes` (`LABLO_RELAY_TTL_MS`/`_IDLE_MS` may only shorten).
      - `src/join.ts`; `src/worker.ts` (workerd's glue: `WebSocketPair`, the 101, a plain `Room` class on the hibernation API, the default export); `src/fakes.ts` (test fakes).
      - `wrangler.json`: one SQLite Durable Object class `Room` (`ROOMS`), rate limits `OPEN_LIMIT` 10/60 s (ns 7701) and `JOIN_LIMIT` 60/60 s (ns 7702), observability off, `send_metrics: false`, no vars.
      - `test/global-setup.relay.ts` (wrangler dev on free ports, `--persist-to` a temp folder, `--var` 8 s / 3 s) and `test/relay.relay.test.ts` (8 tests).
    - **Root:** scripts `relay:dev`, `build:relay` (`wrangler deploy --dry-run`), `test:relay` (`vitest.relay.config.ts`); `*.relay.test.ts` excluded from `pnpm test`; `workerd: true` in `allowBuilds`; `.wrangler/` gitignored and lint-ignored.
    - **Lint:** an `app-relay` element (protocol, crypto); `noOutboundRules(app, message)` with the relay's own message plus `no-console` on `apps/relay/src/**`; protocol's `src/relay.ts` entry. `test/lint-relay.test.ts` (27).
    - **CI:** `changes.mjs`'s `relay` output (`apps/relay/`, `packages/(protocol|crypto)/`, `vitest.relay.config.ts`, the shared files) and the **`relay` job (1 minute)**. **CI has 10 checks now.**
    - `packages/crypto/src/household.ts`: `TextDecoder` names `ignoreBOM: false` (Workers' types require it).
  - **Gates:**
    - typecheck and lint green; unit 12,868 outside apps/tv (+102) and apps/tv 7,166; `pnpm test:relay` 8/8 (about 25 s); e2e crypto-vectors 1/1.
    - mutation `artifacts/mutate77a.py` 88/88 (unit 76, lint 4, ci 3, wrangler dev 5), with a passing control in each group.
    - **Sizes:** TV bundles unchanged (main.js 489.3 Tizen, 477.2 webOS; licence.js 50.6; licence worker 119.4). The worker bundle is 64.75 KiB (17.3 KiB gzipped), with no tweetnacl.
  - **The repo is PRIVATE.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **step 77** (grep `77. \*\*The relay`), 77a's "Refined in leg 245", and **77b**;
   - 78a–78f (what the frames must carry);
   - the last progress rows (244, 245).
2. **[ADR-017](docs/adr/ADR-017-realtime-relay.md)** and [docs/runbooks/relay.md](docs/runbooks/relay.md); PLAN-2 §6.3 and §6.4.
3. **For 77b** (refine against):
   - [ADR-006](docs/adr/ADR-006-e2e-pairing-backup-crypto.md);
   - `packages/crypto/src/pairing.ts` (`box`, `secretbox`, `frameNonce`), `household.ts` (`sealHouseholdLink`), `hash.ts` (HKDF);
   - crypto's shared vectors (`packages/crypto/test/vectors.json`, `src/check-vectors.ts`, the vectors page in `apps/tv/src/vectors/`, `test/crypto-vectors-bundle.test.ts`);
   - `packages/protocol/src/relay.ts` and `wire.ts`;
   - `packages/platform-api/src/index.ts` (`Intent`); the `ProfileEdit` type (packages/data);
   - `test/protocol-crypto.test.ts`.
4. **Memory:** iptv-relay-workerd-gotchas (new), iptv-crypto-gotchas, iptv-zod-protocol-gotchas, iptv-tv-bundle-polyfills, mutation-script-windows, gh-pr-checks-watch-race, iptv-repo-public-lablo, use-write-tool-for-doc-batches, write-tool-raw-unicode-escapes.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, `9be0143` (RELAY tick 77a, row 245), `ceb2fd2` (PR #281's merge = origin/main), `9d1aada`;
   - `origin/relay/iptv-20261101-214120` = `9d1aada` (an ancestor), so the next push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 77b, the frames: refine first** (Standard done: write what the refinement changed into RELAY 77b; split it if it won't fit one leg). RELAY's text: hello, key, text, search, results, lineup, edit, ack, bye; each sealed under the session key, with counters and a replay guard; test vectors. Starting points, not law:
   - **The session key:** X25519 between the TV's key (in the QR's fragment, as pairing's `tvPk`) and the phone's ephemeral key (sent in `hello`). Then HKDF to two directional keys (TV→phone, phone→TV), so a reflected frame doesn't open.
   - **Counters and nonces:** a 24-byte nonce from the direction and a counter, or a random nonce plus a counter inside the plaintext. A frame whose counter isn't above the last one received is dropped (the replay guard). **The relay refuses binary frames under 40 bytes** (`RELAY_FRAME_MIN_BYTES`, nonce 24 plus tag 16). If 77b sends a shorter header (only a counter), change the floor in protocol and in the room's tests (`room.test.ts`'s 39/40 cases, `relay.test.ts`'s pin, the integration's 39-byte case), and say why in ADR-017.
   - **A re-join** (a second `peer: true` notice) means the other side may have new keys: a new `hello`, and counters reset per session.
   - **The typed-code path** (78a) needs a number both screens show: derive it from the session's transcript (both public keys), as a short authentication string.
   - **Frame bodies:** a zod/mini schema per kind in protocol, sized to 64 KiB sealed. Lineup and results paging and `ack`/flow control must fit the per-socket buckets (100 frames, then 20 a second; 1 MiB, then 256 KiB a second).
   - **Test vectors:** in crypto's shared `vectors.json`, so the vectors page checks them on Chromium 68 (`pnpm verify:engines --self-test` locally, the `engines` job in CI). The TV's companion worker (77c) has its own 150 KB budget, and main.js is at 98%: keep 77b's code out of main.js.
   - Tests first; mutation of the sealing, the counters and the replay guard, with the hand list written first.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - Scan `ceb2fd2..HEAD` for secrets; make the repo public; wait ~30 s (`timeout 30 tail -f /dev/null`); push; `gh pr create`.
   - Wait ~30 s and **confirm `gh pr checks N --json bucket --jq length` is 10**.
   - Wait in bounded foreground loops (`for i in $(seq 1 12); do …; timeout 45 tail -f /dev/null; done; true`).
   - **Green:** `gh pr merge N --merge`, then make it private at once.
   - **Red:** wait for the run to end; read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]`). A known flake gets `gh run rerun <run> --failed` while still public. A real failure: private first, fix, then public again before the push.
   - Then wait ~25 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, `9be0143`, `ceb2fd2` (= origin/main), `9d1aada` (= origin/relay), `511accf`, `f8e4163`, `3542c9f`.
  - The two after `ceb2fd2` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`. `lablo_test` is remade per `test:web`, `lablo_e2e` per `e2e:web`. No Cloudflare account exists; the relay runs only under `wrangler dev`.
- **The relay run:** session 245 of cap 400.
- **Gitignored but present:**
  - `node_modules` (now with wrangler 4.163.0, workerd 1.20261116.1, `@cloudflare/workers-types` 5.20261116.1), `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`;
  - `dist/`: this leg's `build:tv` (unchanged sizes); `apps/relay/dist/` (the dry-run bundle); `apps/relay/.wrangler/` (wrangler dev's tmp bundles);
  - `artifacts/`: `mutate77a.py`, `mutate77a-out/`, `mutate77a-{unit,lint,ci,dev}.log`, `typecheck77a.log`, `lint77a.log`, `unit77a-{rest,tv}.log`, `buildtv77a.log`, `e2e77a-vectors.log`, plus earlier legs' files.
- **Scratch (job dir, may be gone):** the wrangler probe in `$CLAUDE_JOB_DIR/tmp/wrangler-probe`.
- **Docker:** `lablo-web-postgres-1` is up. No workerd process is left running.

## Verified vs not
- **Verified:**
  - 77a, by CI 10/10 (PR #281; the `relay` job ran `test:relay` on Linux), mutation 88/88 and the local gates;
  - 76a3, 76a2, 76a1, 75a2b, 75a2a, 75a1, 74b, 74a3, 74a2, 74a1, 73c, 73b2b2, 73b2b1 and 73b2a, by CI each (PRs #280–#267) and mutation.
- **Not verified:**
  - **The relay on Cloudflare itself** (no account until step 34): the close timing there, the rate-limit binding's behaviour per location, hibernation's real costs;
  - **whether a browser's close event comes sooner** than Node's for a socket the room closed outside that socket's event (77c, 77e);
  - **The Samsung store on any TV** (76b needs Partner status, the DPI portal and the Samsung). Untested:
    - whether Samsung accepts a server-made CheckValue (ticket Q7);
    - `getSystemConfig`'s country format; page numbers as numbers;
    - the real `payDetail` shape; whether `buyItem` needs `sso.partner`.
  - **A Samsung purchase against the real server**; **Paymentwall's real SDK anywhere** (75b);
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: `exempt`);
  - the Buy screen and vouchers on a real TV; licence.js from the store build in a browser;
  - two real TVs linking each other; the link from a real phone;
  - **earlier legs' lists:**
    - on the real TVs: licence.js's words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch;
    - the lock card, the webOS Back from it, and "Watch" from My teams under the lock;
    - the native read of the Arabic strings;
    - the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks; the webOS `settings.query` group;
    - prayer times against an authority's table; Ramadan 1448's dates;
    - the CLI against a real Neon database; the licence worker on a real TV.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg (77a; memory iptv-relay-workerd-gotchas):**
- **workerd runs here** (SAC allowed 1.20261116.1). Probe a newer one in a scratch folder before bumping wrangler.
- **Local workerd's close timing:**
  - A socket the room closes outside that socket's own event (a replacement, the room's end) gets its close frame at once (CLOSING). It finishes closing only when the room next hibernates (~10 s of quiet; an alarm restarts the clock). Tests wait for CLOSING there.
  - **`webSocketClose` must call `ws.close(1000)`**, or a client's own close hangs until hibernation. Removing it broke every `leave()`.
- **`test:relay` shares the 10 opens a minute** of 127.0.0.1: the file opens about 7 rooms before its last test (the 429 test). Count a new test's opens.
- **Teardown:** taskkill returns before workerd frees its `--persist-to` folder: the rm retries.
- **`.wrangler/tmp` bundles** break `pnpm lint` unless ignored (done).
- **Workers' types** require `TextDecoder`'s `ignoreBOM`. They also make `TextEncoder.encode().buffer` `ArrayBufferLike` (use `.slice().buffer`). The relay's tsconfig checks every package source it imports under these types: a new crypto/protocol API that the relay imports must type-check there too.
- **Node's WebSocket:** there is no `CloseEvent` type in @types/node; set `binaryType = 'arraybuffer'`.
- **Mutation:** a fake alarm must clear when it fires; "after hibernation" = a new `RoomCore` over the same fake state.
- **A patch script that stops midway has written its earlier patches:** finish with a second script or Edit.

**Leg 244 (76a3), still true:**
- **`e2e:web` has three web servers:** `next start` 3101 (no Samsung env), the TV's Vite 5393, and `next start` 3102 with `E2E_SAMSUNG_ENV`. **Never post a Samsung purchase to 3102**: abort `**/v1/licence/purchase` in the page.
- **On `e2e:web`, a household made by the real server leaves the TV `exempt`:** redeem a pass voucher first so Buy stays.
- **The Buy screen's `data-count` is `0` while `loading`:** wait for `data-phase="ready"`.
- **A vendor fake by `page.addInitScript(fn, args)`**; change its state with `page.evaluate` on a `window.__…` object.
- **Seeing a transient phase:** hold the worker's POST with `page.route`, assert, release, `page.unroute`.
- **Front block 10.246 is used: the next `-api` spec takes `10.245.x.y`.**

**Legs 243 and earlier, still true:**
- **Build constants in unit tests:** vitest defines no `__PLATFORM__` or `__SAMSUNG_CHECKOUT__`; stub them (`vi.stubGlobal`, then `vi.unstubAllGlobals()`).
- **Code another build must drop:** the `__PLATFORM__`/flag condition with the build's literals at the call site; a package module only a lazy file uses gets its own entry (package `exports` + the lint's entry-point list) and an `APP_LAZY` rule.
- **Mutation:** a guard that another guard covers survives; give the test an input that passes every other guard. A comment-only control per group; keep each mutant's output and check each kill failed a test.
- **Patch scripts:** write them with the Write tool into `$CLAUDE_JOB_DIR/tmp`; Write turns backslash-u escapes into raw characters.
- **A new licence route's touch list:** a `LICENCE_LIMITS` entry; `test/lint-web-outbound.test.ts`'s file list; every `SamsungCheckout` fake gets new methods.
- **zod/mini `discriminatedUnion`:** an unknown or missing discriminator gives `invalid_union@<key>`.
- **CI `media` flake:** Playwright's font install on Ubuntu mirror timeouts: wait for the run to end, then `rerun --failed`.
- **A `cd` in a Bash call moves the session's directory:** use absolute paths.
- **Mutation runner:** a web mutant leaves `apps/web/.next` built with it: run it last and `pnpm build:web` again.
- **`sed -i` on a line holding a regex literal** can match nothing silently: use Edit, check `git diff --stat`.
- **`new URLSearchParams(...)` in a main-bundled TV file** pulls core-js modules: use a regex on `location.search`.
- **The auto-mode classifier refuses a live call signed with a vendor's published test keys.** Don't retry or work around it.
- **CI on a server-only change:** `engines` and `media` show "skipping" and count among the checks.
- **Background CI pollers and full `pnpm test` get reaped:** bounded foreground loops; `vitest run apps/tv --maxWorkers=3`, then `vitest run tools test packages apps/web apps/mock-provider apps/relay --maxWorkers=3`.
- **New licence.js words go in `apps/tv/src/i18n/en-licence.ts`** (and `ar.ts`), never `en.ts`. Arabic TV strings hold no Latin letters.
- **Pinned lists:** a new licence.js screen joins `licence-file.test.ts`'s `screens`; a new `TvDefines` field reaches `tv-defines.test.ts`, `bundle.test.ts` and `tools/build/test/fixtures/app-defines.ts`; run `pnpm typecheck` after the LAST source change.
- **`e2e:web` specs** are listed in both Playwright configs.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Tests:** pin timeouts, caps, intervals and storage keys by value; a mutant must change what a test can see.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, `new URLSearchParams`; no CSS `min()`/`max()` in main.js.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Make it private right after, then wait ~25 s before the next git call.
- **10 checks** since leg 245.
- **Known flakes:**
  - `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`;
  - the `tv-data-engine-extras` setBusy race;
  - text-fit's resumed-player Back, text-fit at XX:59;
  - an artifact upload's ECONNRESET;
  - the media job's Playwright font install.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes; background shells can be reaped (memory).
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`).

## Working rules
- **Git:** never call EnterWorktree; use `git -C "<wt>"` and absolute paths. Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Publish-safe repo:** no secrets, TV binaries, certificates, addresses or personal data; env names only; made-up test secrets. Vendors' SDKs and their test keys never go in the repo; **Samsung's DPI security key never goes in the TV app or the repo**.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each deploy, production migration, store submission, bucket setting, **Cloudflare account action or `wrangler deploy`**, and production data write needs Omar's one-word OK; a local dev migration or `wrangler dev` is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).

## Open decisions and gates
- **Leg 245's calls** (RELAY 77a's "Refined in leg 245"; ADR-017; reversible until step 34):
  - rooms opened by the relay (not client-named), so a helper's far-away phone needs a way to learn the TV's room: decided in 79a;
  - seats bound to their first key for the room's life (a new phone needs a new room/QR);
  - refusals as close codes; the relay's text notices;
  - CORS `*`; limits 10 opens and 60 connections a minute per address, buckets 100 frames / 1 MiB per socket;
  - 12 h and 10 min;
  - crypto names `ignoreBOM: false`.
- **Leg 244's call:** `e2e:web` runs a second `next start` with made-up Samsung env for the key route's spec.
- **Leg 243's calls** (RELAY 76a2's "Refined in leg 243"; reversible until step 34):
  - the Samsung store loads with licence.js and is made there;
  - `Store.restore(customId)`, run at the Buy screen's opening only with a Lablo code kept;
  - a `SUCCESS` without a readable invoice id takes the purchase list's unapplied invoice;
  - 15 minutes, then failed;
  - one config.xml with a slot; `SAMSUNG_CHECKOUT` false until Samsung's Q1 answer.
- **Leg 242's calls:**
  - the server makes both Samsung lists' CheckValues;
  - no `getServiceCountryAvailability`;
  - the custom ID is the household id;
  - `productinfo` in every build;
  - the purchase list's limit is 60 per 10 minutes.
- **Earlier calls stand:** 75a2 (leg 240), 75a/ADR-016 (Omar's "2", Paymentwall's Smart TV SDK), 74b, 74a3, 74a2/74a1.
- **For Omar (not blocking):**
  - **The never-online TV:** 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today); 2. yes, when a PIN is set.
- **The store tickets** (`docs/store/payments-questions.md`) are unanswered. Samsung's has 7 questions (Q7: may our server make the CheckValue?).
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 is open for 69g; step 75 for 75b; step 76 for 76b; step 77 for 77b–77e.
- **main.js at 98% (489.3 KB on Tizen):** licence words go to licence.js; the pairing screen as a lazy file (10.7 KB) is the next lever. **Step 77c's companion worker has its own budget (150 KB per worker).**
- **Later fixes without a step:**
  - a reference check on the connection page (step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping;
  - back-to-back outages (Samsung);
  - the extras test's real timers; text-fit's XX:59 trap;
  - the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`).
   - Samsung's ends with Q7 (may our server compute the `CheckValue`?).
   - Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?".
   - **The Samsung Partner application was due 1 Dec.**
2. **77a, the relay (desktop, no TV):**
   - read ADR-017 and `docs/runbooks/relay.md`;
   - run `pnpm test:relay` (about 25 s);
   - or by hand: `pnpm relay:dev`, then `curl -s -X POST http://127.0.0.1:8790/v1/rooms` (the runbook's "Trying it by hand" connects a socket from Node).
   - Decide when convenient: are 12 h per room and one phone per room right for the remote?
3. **76a3, watch the Samsung store on the desktop:**
   - stand-in: `pnpm exec playwright test e2e/licence-samsung.spec.ts --headed --workers=1`;
   - real API: `pnpm build:web`, then `pnpm e2e:web --project=tv e2e/licence-samsung-api.spec.ts --headed --workers=1`.
4. **76a2, press these keys** (desktop: `pnpm web:dev` with the local database, then `pnpm dev`):
   - Settings › Licence › "Make a Lablo code", then reload with `&store-held=lifetime`;
   - "Buy a licence": "Completing your purchase…", then the thanks; open it again: the offers, nothing posted.
5. **76a1 (server only):** ADR-016 §G "Built in step 76a1"; runbook web.md "Samsung's lists' CheckValues".
6. **75a2b and 75a2a:**
   - `e2e/licence-paymentwall-api.spec.ts` and `e2e/licence-paymentwall.spec.ts`, `--headed --workers=1`;
   - native read: the five strings after `'licence.thanks'` in `apps/tv/src/i18n/ar.ts`.
7. **75a1:** are the floors right (US$5 pass, US$15 lifetime)?
8. **74b–72c:**
   - `--headed --workers=1` runs of the licence specs (reviewer, reinstall, buy, two-tvs, add-tv, link, seats, household, time, lock);
   - native reads of the strings listed in earlier handovers.
9. **Decisions:** the never-online TV (1 or 2); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
10. **Earlier legs' lists:**
    - 72b's keys; 72a–71c1's docs; 69h's keys;
    - native reads of earlier Arabic strings;
    - the LG notes (`docs/spikes/results.md`, leg 219).
11. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen, "Add a TV", a reinstall keeping the licence;
    - Paymentwall's sandbox on the LG (75b) and Checkout's staging zone on the Samsung (76b);
    - a typed Lablo code's scrypt time on each TV.
12. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings).

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets by 3 Dec (Samsung's with Q7);
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - the Vercel names `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`, `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`;
    - **a Cloudflare account for the relay (step 77):** a custom domain or route, the rate-limit namespace ids (7701, 7702 must be unique in the account), then `wrangler deploy` from `apps/relay` with his word;
    - Paymentwall's setup:
      - the pingback URL `https://<domain>/v1/licence/paymentwall`, signature version 3;
      - the products `LABLO_PASS_1Y` and `LABLO_LIFETIME` with prices per region;
      - the custom pingback parameter `REVENUE_PAYMENT`; Evaluation Mode for the sandbox;
      - the same public project key in `tv-defines.config.ts`'s `PAYMENTWALL_PROJECT_KEY`;
    - **the production config's `licence.tokenKeys` = `LABLO_LICENCE_KEY`'s public key;**
    - he puts the values in Vercel and a gitignored `.env` himself.
  - **When Samsung answers Q1 (Checkout for this seller):** `SAMSUNG_CHECKOUT` in `tv-defines.config.ts` turns on.
- **At the LG TV:** turn on Dev Mode's "Remain Session". **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:**
  - the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy (the Buy screen says "a refund within 14 days"), the DMCA agent;
  - a household's data deletion (licence.md case 6);
  - the privacy text must name:
    - funnel telemetry (with the trial's start and the lock);
    - the chosen city;
    - the licence's per-TV id and its consent wording;
    - on the LG, Paymentwall's own payment screens and script;
    - **the relay (Cloudflare): it sees addresses for rate limits and sealed frames only.**
  - Also to cover: ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **One hundred CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidates 88–93** (legs 233–238): `git show 110bee7:HANDOVER.md` (grep "Candidate").
  - **Candidates 94–99** (legs 239–244): `git show 511accf:HANDOVER.md` (grep "Candidate").
  - **Candidate 100 (leg 245):** CLAUDE.md's tables gain `apps/relay`:
    - Package boundaries: may import `protocol`, `crypto`; never anything else, outbound requests, or `console`;
    - Commands: `pnpm relay:dev`, `pnpm build:relay`, `pnpm test:relay` (wrangler dev; CI job `relay`);
    - Definition of done: `pnpm test:relay` green after relay changes.
