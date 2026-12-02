# Lablo IPTV: relay leg 249 opening prompt (written by leg 248, 2026-12-02)

You are leg 249 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his decisions (now 11); phases 11–19 hold steps 60–86.

## Status
- **Legs 1–247** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3, 77a, 77b1, 77b2. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 810 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 248 (this one): 77c refined and split into 77c1 and 77c2; 77c1 built, mutated and merged as `d2ad44a` (PR #284).** Step 77 stays open for 77c2, 77d, 77e.
  - **Refined** (RELAY 77c's "Refined in leg 248"): 77c1 = the client's logic in data; 77c2 = the app's side (the worker entry, `DataEngine.relay()`, `__RELAY_BASE__`, the build and its budget, a run on Chromium 68).
  - **Built** (ADR-017's new section "The TV's client"; architecture.md §3.5 "Built in step 77c1"; the relay runbook's `test:relay` line):
    - **`packages/data/src/relay-service.ts`**: `RelayService` and `relayHandlers`, exported from data's index (like `PairService`; no TV bundle value-imports the index).
    - Calls: `open({base, lang})` → `{ok: true, room, exp, key}` (T's public key, base64url, for 78a's QR) or `{ok: false, failure, retryMs}` (`network`, `timeout`, `status`, `rate`, `malformed`, `too-large`, `closed`); `take({session})`, `refuse({session})`; `answer({body})` (a TV body with `re`); `field({input, value, max})`; `close()`.
    - Events (`emit` option): `link {connected, peer}`, `hello {session, sas, lang}`, `request {session, body}`, `left {session}` (only for sessions whose hello the app saw), `ended {why}` (`time`, `gone`, `taken`, `refused`).
    - Each phone `open` is accepted at once with T and replaces the session before it; the first sealed frame must be the hello whose `np` confirms, else `ack refused` and the session drops. The client answers `bad` (unreadable, with `n`), `refused` (a second hello; any readable request before `take`), `busy` (a second page request in flight; 16 unanswered) itself. A repeated unanswered `n` is dropped. `answer` cuts pages to one body.
    - Pacing: `RELAY_PACE_FRAMES` {80, 18/s}, `RELAY_PACE_BYTES` {838,860, 235,929/s}, derived from protocol's buckets (80% burst, 90% rate). Reconnect: `RELAY_RETRY_MS` 1, 2, 4, 8, 16, 30 s (reset by the relay's notice), `RELAY_TOO_MANY_RETRY_MS` 60 s after 4429, `RELAY_CONNECT_TIMEOUT_MS` 10 s. The session survives the TV's reconnect; frames waiting are dropped; 4000/4404/4001/4409/4400/1003/1009 end the room; 4008 retries. An old socket's handlers come off before its `close(1000)`.
    - **The TV can't tell whether a phone took T from the QR or from our server** (both paths use T): 78a decides when the app takes a session at once (a second room key for the typed path is one way). Written into RELAY 77c and ADR-017.
    - `pnpm test:relay` now also runs root `test/*.relay.test.ts`; `vitest.relay.config.ts`'s sequencer `OpensLast` keeps `apps/relay/test/relay.relay.test.ts` (whose 429 test uses the opens up) last. CI's `relay` filter (`.github/scripts/changes.mjs`) takes `packages/data/src/relay-` and `test/*.relay.test.ts`.
  - **Gates:** lint and typecheck green; unit 13,034 outside apps/tv (+67) and apps/tv 7,166; `pnpm test:relay` 10/10 (about 50 s); rights-names 6/6.
  - **Tests:** `relay-service.test.ts` 67 (fake transport, sockets and timers; a real phone from crypto's `startRelaySession` + protocol's `readTvBody`); `test/relay-client.relay.test.ts` 2 against `wrangler dev` (handshake, a key, a page of long names, a 150-frame burst paced with no 4008, the TV's socket dropped and back with the session going on, the bye; the room's end at its time).
  - **Mutation** `artifacts/mutate77c1.py`: 99/100 on the first run, each kill on its named test, a passing control; the survivor was a real gap (a frame queued before a new socket opened would go out stale with the next send), closed by a test: 100/100. Writing the list added six tests first.
  - **Sizes:** no shipped TV bundle changed (nothing in the app imports the service yet). An esbuild probe of the future worker is 84.8 KB before core-js (budget 150).
  - **CI:** the first run's `verify (e2e 2/2)` failed in text-fit's live-preview step (a flake; this PR touched no TV code); `rerun --failed` passed; 10/10; merged; **the repo is PRIVATE again.**

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions" (11); the "Standard done" block (phase 11) with its "No TV checks for now" line; **step 77** (grep `77. \*\*The relay`): 77a–77b2's "Refined in" notes, **77c's "Refined in leg 248", 77c1 (ticked), and 77c2 with its "From 77c1" note**; 77d, 77e, 78a–78j (what the TV's client must carry for them); 78w, 78x; the last progress rows (247, 248).
2. **ADR-017** ([docs/adr/ADR-017-realtime-relay.md](docs/adr/ADR-017-realtime-relay.md)): "The session", "The bodies", **"The TV's client"**, the close codes, "Consequences". Also PLAN-2 §6.3.
3. **For 77c2** (refine against; split if it won't fit one leg):
   - `packages/data/src/relay-service.ts` (the service), `pair.worker.ts` (the worker entry's pattern), `client.ts` (`createPairClient` → a `createRelayClient`, `RelayClient = RpcClient<RelayHandlers, RelayEvents>`), `package.json` `exports`, `rpc.ts` (`serveRpc` returns `server.emit`; `RpcClient.on`);
   - `apps/tv/src/data/engine.ts` (`pairing()` at about line 681, `WorkerName`, `DataEngineOptions`), `apps/tv/src/data/workers.ts` (the `?worker` imports and the `Omit` list);
   - `tv-defines.config.ts` (`TvDefines`, `defineValues`), `apps/tv/src/env.d.ts`, `apps/tv/vite.config.ts`, and the pinned lists a new `TvDefines` field reaches: `tv-defines.test.ts`, `tools/build/src/bundle.test.ts`, `tools/build/fixtures/app-defines.ts`;
   - `tools/build/src/budgets.ts`, `bundle.ts` (workers inline as strings; their bytes don't count against main's budget);
   - `eslint.config.js` (data's entry-point list) and `test/lint-boundaries.test.ts`;
   - how the existing Chromium 68 realm test and the engines vectors page run bundled code (grep `realm` in `test/`, `tools/engines`).
4. **Memory:** iptv-relay-workerd-gotchas (leg 248 line), iptv-tv-bundle-polyfills, iptv-i18n-on-demand (esbuild probe path), iptv-e2e-tv-clock (workers and `page.clock`), iptv-zod-protocol-gotchas, iptv-crypto-gotchas, mutation-script-windows (leg 248 line), gh-pr-checks-watch-race, iptv-repo-public-lablo, iptv-ci-media-ffmpeg-apt (flake list, leg 248 line), iptv-rights-names-rule, use-write-tool-for-doc-batches, write-tool-raw-unicode-escapes.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, `2e3b8e3` (RELAY tick 77c1, row 248), `d2ad44a` (PR #284's merge = origin/main), `4938107`;
   - `origin/relay/iptv-20261101-214120` = `4938107` (an ancestor), so the next push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 77c2, the app's side: refine first** (Standard done: write what the refinement changed into RELAY 77c2). Starting points, not law:
   - `packages/data/src/relay.worker.ts`: `const server = serveRpc(self as unknown as RpcPort, relayHandlers({ transport: fetchTransport(), socket: (url) => new WebSocket(url) as unknown as RelaySocket, emit: (name, value) => server.emit(name, value) }))`; data's `exports` `./relay.worker`; eslint's data entry list and a lint test case.
   - `client.ts`: the relay types and `createRelayClient` (type exports only into main).
   - `DataEngine.relay()`: a worker per opening of the phone remote, like `pairing()`; `startRelayWorker`; `WorkerName` `relay`; events to the app through `RpcClient.on`; `close` terminates the worker. **main.js is at 98% (489.3 KB on Tizen):** only a thin port in main.
   - `__RELAY_BASE__`: `DEV_RELAY_BASE` `http://127.0.0.1:8790` (`pnpm relay:dev`), `PRODUCTION_RELAY_BASE` null until step 34, through `TvDefines` and its pinned lists.
   - The build: the worker's size against 150 KB (probe 84.8 KB before core-js), a core-js probe (memory iptv-tv-bundle-polyfills); `JSON.stringify` is fine in a worker, never in main.
   - The bundled worker on Chromium 68 against `wrangler dev`: decide how (a realm test, the engines page, or an e2e with the relay as a webServer; note CI's e2e jobs have no workerd unless added). Count `test:relay`'s opens if it grows (2 + 7 of 10 used).
   - Tests first; mutation of new logic with the hand list written first.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - Scan `d2ad44a..HEAD` for secrets; run `vitest run test/rights-names.test.ts` after `git add` (it scans tracked files only); make the repo public; wait ~30 s (`timeout 30 tail -f /dev/null`); push; `gh pr create`.
   - Wait ~30 s and **confirm `gh pr checks N --json bucket --jq length` is 10**.
   - Wait in bounded foreground loops (`for i in $(seq 1 12); do …; timeout 45 tail -f /dev/null; done; true`).
   - **Green:** `gh pr merge N --merge`, then make it private at once.
   - **Red:** wait for the run to end, read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`). A known flake gets `gh run rerun <run> --failed` while still public. A real failure: private first, fix, then public again before the push.
   - Then wait ~25 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, `2e3b8e3`, `d2ad44a` (= origin/main), `4938107` (= origin/relay), `089d233`, `601d79d`, `3b48051`.
  - The commits after `d2ad44a` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`. No Cloudflare account exists; the relay runs only under `wrangler dev`.
- **The relay run:** session 248 of cap 400.
- **Gitignored but present:**
  - `node_modules` (wrangler 4.163.0, workerd 1.20261116.1, esbuild 0.28.2 under `.pnpm`), `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`;
  - `dist/` from leg 247's `build:tv` (no TV code changed since);
  - `artifacts/`: `mutate77c1.py`, `mutate77c1-out/`, `mutate77c1.log`, `typecheck77c1.log`, `lint77c1.log`, `unit77c1-{rest,tv}.log`, `testrelay77c1.log`, `probe77c1/` (the esbuild probe), plus earlier legs' files.
- **Scratch (job dir, may be gone):** `tick77c1.py`, `add_tests.py`, `fix_*.py`, `e2e2.log`.
- **Docker:** `lablo-web-postgres-1` is up. No workerd process is left running.

## Verified vs not
- **Verified:**
  - 77c1, by CI 10/10 (PR #284, after one flake rerun; the relay job ran the client against workerd), mutation 100/100 (one survivor closed by a test), local gates;
  - 77b2, 77b1, 77a, 76a3, 76a2, 76a1, 75a2b, 75a2a, 75a1, 74b, 74a3, 74a2, 74a1, 73c, 73b2b2, 73b2b1 and 73b2a, by CI each (PRs #283–#267) and mutation.
- **Not verified:**
  - **The TV's client in a browser worker** (Chromium 68, a real TV): 77c2; whether a browser's close event comes sooner than Node's for a socket the room closed;
  - **a dead link with no traffic:** no keep-alive (browsers can't ping); 78b's latency harness and 77e decide;
  - **the session's speed on a 2020 Samsung** (four X25519 per handshake in tweetnacl's JavaScript);
  - **the relay on Cloudflare itself** (no account until step 34): close timing, the rate-limit binding per location, hibernation's real costs;
  - **The Samsung store on any TV** (76b needs Partner status, the DPI portal and the Samsung). Untested: whether Samsung accepts a server-made CheckValue (ticket Q7); `getSystemConfig`'s country format; page numbers as numbers; the real `payDetail` shape; whether `buyItem` needs `sso.partner`;
  - **A Samsung purchase against the real server**; **Paymentwall's real SDK anywhere** (75b);
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: `exempt`);
  - the Buy screen and vouchers on a real TV; licence.js from the store build in a browser;
  - two real TVs linking each other; the link from a real phone;
  - **earlier legs' lists:** on the real TVs: licence.js's words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch; the lock card, the webOS Back from it, and "Watch" from My teams under the lock; the native read of the Arabic strings; the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks; the webOS `settings.query` group; prayer times against an authority's table; Ramadan 1448's dates; the CLI against a real Neon database; the licence worker on a real TV.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg (77c1; memory iptv-relay-workerd-gotchas, mutation-script-windows, iptv-ci-media-ffmpeg-apt, iptv-i18n-on-demand, each with a leg 248 line):**
- **`test:relay`'s opens:** 10 a minute per address; the client file uses 2, the relay file 7 before its 429 test. The `OpensLast` sequencer keeps the 429 file last. A new relay test file must count its opens.
- **A room's end under local workerd** reaches a Node client's close event ~10 s after `exp` (TTL 8 s → `ended` at ~19.6 s). A client-side `ws.close()` completes promptly.
- **`WebSocket` vs a handler interface with plain event types:** cast (`as unknown as RelaySocket`) in the worker entry and tests.
- **Mutation with fake timers:** rounding a wait down (`ceil` → `floor`) loops forever inside `advance`; only the harness's per-mutant time limit (120 s) stops it. A survivor behind a guard may be a real gap: assert what the next send carries.
- **esbuild probe:** `node node_modules/.pnpm/esbuild@0.28.2/node_modules/esbuild/bin/esbuild <entry> --bundle --minify --format=iife --target=chrome68` (no root `.bin/esbuild`).
- **CI flake (new):** text-fit's "the live list's preview ended by itself" (focus stays on `player/actions/0`): rerun.
- **A `cd` inside a Bash call moves the session's directory** (it happened twice this leg): use absolute paths and `pnpm --dir`.
- **Python patch scripts in bash heredocs:** `\\/` arrived as `\/` (the warning was harmless, the match still right): prefer the Write tool for patch scripts with regex text.

**Leg 247 (77b2; memory iptv-zod-protocol-gotchas, iptv-rights-names-rule), still true:**
- `test/rights-names.test.ts` scans tracked files only: run it after `git add`; use ORB / الواحة / Falcon Sports for test data.
- A new schema module stays out of protocol's index when TV workers import the index (its own `exports` entry, the lint's entry-point list, a lint test case, a test that the index lacks its names).
- zod objects strip unknown keys, so a phone hello reads as a TV hello and `bye` reads both ways.
- A root test can't type-check ui's `.tsx`: 78c pins `RELAY_FIELD_INPUTS` from a test inside ui or apps/tv.
- Spreading extra fields onto a union-typed value fails typecheck in the package's own tsconfig: type helper rows as `Extract<RelayRow, { t: 'item' }>`.

**Leg 246 (77b1; memory iptv-crypto-gotchas), still true:** `patternBytes(len, seed)` repeats every 256 seeds; one-byte compare mutants need near-matching hashes; the TV side's two low-order checks cover each other; typed-array methods in crypto: avoid `Uint8Array.of` and typed-array `slice`.

**Leg 245 (77a; memory iptv-relay-workerd-gotchas), still true:** workerd runs here (SAC allowed 1.20261116.1; probe a newer one in a scratch folder first); `webSocketClose` must call `ws.close(1000)`; workers' types require `TextDecoder`'s `ignoreBOM`; a fake alarm must clear when it fires; a patch script that stops midway has written its earlier patches.

**Leg 244 (76a3), still true:** `e2e:web` has three web servers (`next start` 3101, Vite 5393, `next start` 3102 with `E2E_SAMSUNG_ENV`): **never post a Samsung purchase to 3102**; on `e2e:web` a household made by the real server leaves the TV `exempt` (redeem a pass voucher first); the Buy screen's `data-count` is `0` while `loading`; a vendor fake by `page.addInitScript(fn, args)`; **the next `-api` spec takes front block `10.245.x.y`.**

**Legs 243 and earlier, still true:**
- Build constants in unit tests: stub `__PLATFORM__`/`__SAMSUNG_CHECKOUT__` (`vi.stubGlobal`, then `vi.unstubAllGlobals()`).
- Code another build must drop: the flag condition with the build's literals at the call site; a package module only a lazy file uses gets its own entry and an `APP_LAZY` rule.
- Mutation: a guard another guard covers survives (give the test an input that passes every other guard); a comment-only control per group; check each kill failed the intended test.
- Patch scripts: Write them into `$CLAUDE_JOB_DIR/tmp`; Write turns backslash-u escapes into raw characters.
- zod/mini `discriminatedUnion`: an unknown discriminator gives `invalid_union@<key>`.
- `sed -i` on a line holding a regex literal can match nothing silently: use Edit, check `git diff --stat`.
- `new URLSearchParams(...)` in a main-bundled TV file pulls core-js: use a regex on `location.search`.
- The auto-mode classifier refuses a live call signed with a vendor's published test keys: don't retry.
- Background CI pollers and full `pnpm test` get reaped: bounded foreground loops; units in two parts (`vitest run apps/tv --maxWorkers=3`, then `vitest run tools test packages apps/web apps/mock-provider apps/relay --maxWorkers=3`); a short mutation group in the background is fine.
- New licence.js words go in `apps/tv/src/i18n/en-licence.ts` (and `ar.ts`); Arabic TV strings hold no Latin letters.
- Pinned lists: a new licence.js screen joins `licence-file.test.ts`'s `screens`; **a new `TvDefines` field reaches `tv-defines.test.ts`, `bundle.test.ts` and `tools/build/fixtures/app-defines.ts`**; run `pnpm typecheck` after the LAST source change.
- `e2e:web` specs are listed in both Playwright configs.
- Clocks: `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- Tests: pin timeouts, caps, intervals and storage keys by value; a mutant must change what a test can see.
- Main-safe code at Chromium 68: none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, `new URLSearchParams`; no CSS `min()`/`max()` in main.js.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create, then wait ~30 s; private right after, then wait ~25 s before the next git call.
- **10 checks** since leg 245.
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`; the `tv-data-engine-extras` setBusy race; text-fit's resumed-player Back, **text-fit's live-preview step (leg 248)**, text-fit at XX:59; an artifact upload's ECONNRESET; the media job's Playwright font install.
- A `gh` call can fail with "error connecting to api.github.com": the next loop iteration recovers.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes; background shells can be reaped.
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`).

## Working rules
- **Git:** never call EnterWorktree; use `git -C "<wt>"` and absolute paths. Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Publish-safe repo:** no secrets, TV binaries, certificates, addresses or personal data; env names only; made-up test secrets; no team, league or broadcaster names (rights-names test); vendors' SDKs and their test keys never go in the repo; **Samsung's DPI security key never goes in the TV app or the repo**.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34; each of these needs Omar's one-word OK: a deploy, a production migration, a store submission, a bucket setting, **a Cloudflare account action or `wrangler deploy`**, a production data write; a local dev migration or `wrangler dev` is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).
- **Peer sessions** may relay Omar's decisions (memory relay-peer-session-decisions): verify their claims in the code, make them RELAY steps, reply to the `from=` address only when asked or on a conflict.

## Open decisions and gates
- **Leg 248's calls** (RELAY 77c's "Refined in leg 248"; ADR-017's "The TV's client"; reversible until 78a ships): the client in data's index; T and the seat key in memory only; every open accepted at once, replacing the session; the first sealed frame must be the confirmed hello; the app takes or refuses each hello; worker-made `bad`/`refused`/`busy`; 16 unanswered at most; pacing at 80%/90% of the relay's buckets; the backoff 1–30 s (60 s after 4429), a 10 s connect limit; the session survives the TV's reconnect; frames waiting are dropped; no keep-alive yet. **For 78a:** the TV can't tell the QR path from the typed path (both use T).
- **Leg 247's calls** (ADR-017's "The bodies"): JSON in UTF-8, its own entry outside the index; one answer per request; keys in edits, a group `move`, no lock/unlock; pages of ≤ 200 rows in one body; `lang` in both hellos (78h decides its use).
- **Leg 246's calls** (ADR-017's "The session"): three handshake frames with a commitment; the TV's own key per session; six digits; the 24-byte nonce; counters per direction, gaps allowed; `accept()` once.
- **Leg 245's calls** (ADR-017; reversible until step 34): rooms opened by the relay; seats bound to their first key; close codes; CORS `*`; 10 opens and 60 connections a minute per address; buckets of 100 frames / 1 MiB per socket; 12 h and 10 min.
- **Leg 244's call:** `e2e:web` runs a second `next start` with made-up Samsung env.
- **Leg 243's and 242's calls** (Samsung's store; reversible until step 34) and earlier calls (75a2, 75a/ADR-016, 74b, 74a3, 74a2/74a1) stand.
- **Omar's decisions 10 and 11 (2026-12-01)** are steps 78w and 78x.
- **For Omar (not blocking):**
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today); 2. yes, when a PIN is set.
- **Gates waiting on Omar, later:** 78w1's provider pick; 78x1's question about TVs whose platform gives no ID.
- **The store tickets** (`docs/store/payments-questions.md`) are unanswered. Samsung's has 7 questions (Q7: may our server make the CheckValue?); both have Q3 ("a licence bought elsewhere"), which gates 78w4's QR.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; steps left open for their remaining sub-steps: 69 (69g), 75 (75b), 76 (76b), 77 (77c2–77e; 77c's parent line stays open until 77c2).
- **main.js at 98% (489.3 KB on Tizen):** licence words go to licence.js; the pairing screen as a lazy file (10.7 KB) is the next lever. The companion worker has its own 150 KB.
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Samsung's ends with Q7; both Q3s decide whether the website QR (78w4) may show on that store. Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?". **The Samsung Partner application was due 1 Dec.**
2. **77c1, the TV's relay client (desktop, no UI):** read ADR-017's "The TV's client"; run `pnpm exec vitest run packages/data/src/relay-service.test.ts` (about 2 s) and `pnpm test:relay` (about 50 s). Decide when convenient: should a phone that took the QR be let in at once, or should the TV always ask (78a)?
3. **77b2, the relay's bodies:** ADR-017's "The bodies"; `pnpm exec vitest run packages/protocol/src/relay-frames.test.ts test/relay-bodies.test.ts`.
4. **77b1, the sealed session:** ADR-017's "The session"; `pnpm exec vitest run packages/crypto/src/relay-session.test.ts`. Are six digits right for the typed-code path's number?
5. **77a, the relay:** ADR-017 and `docs/runbooks/relay.md`; `pnpm relay:dev`, then `curl -s -X POST http://127.0.0.1:8790/v1/rooms`. Are 12 h per room and one phone per room right?
6. **76a3, the Samsung store on the desktop:** `pnpm exec playwright test e2e/licence-samsung.spec.ts --headed --workers=1`; real API: `pnpm build:web`, then `pnpm e2e:web --project=tv e2e/licence-samsung-api.spec.ts --headed --workers=1`.
7. **76a2, press these keys** (`pnpm web:dev` with the local database, then `pnpm dev`): Settings › Licence › "Make a Lablo code", then reload with `&store-held=lifetime`; "Buy a licence": "Completing your purchase…", then the thanks; open it again: the offers, nothing posted.
8. **76a1 (server only):** ADR-016 §G "Built in step 76a1"; runbook web.md "Samsung's lists' CheckValues".
9. **75a2b and 75a2a:** `e2e/licence-paymentwall-api.spec.ts` and `e2e/licence-paymentwall.spec.ts`, `--headed --workers=1`; native read: the five strings after `'licence.thanks'` in `apps/tv/src/i18n/ar.ts`.
10. **75a1:** are the floors right (US$5 pass, US$15 lifetime)?
11. **74b–72c:** `--headed --workers=1` runs of the licence specs (reviewer, reinstall, buy, two-tvs, add-tv, link, seats, household, time, lock); native reads of the strings listed in earlier handovers.
12. **Decisions:** Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
13. **Earlier legs' lists:** 72b's keys; 72a–71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
14. **On the real TVs after the build-out (option C):** the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung; the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86); on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen, "Add a TV", a reinstall keeping the licence; Paymentwall's sandbox on the LG (75b) and Checkout's staging zone on the Samsung (76b); a typed Lablo code's scrypt time on each TV; the relay handshake's time (77b1).
15. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings).

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets by 3 Dec (Samsung's with Q7; both Q3s gate the website QR);
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - the Vercel names `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`, `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`;
    - **a Cloudflare account for the relay (step 77):** a custom domain or route and the rate-limit namespace ids (7701 and 7702 must be unique in the account); then `wrangler deploy` from `apps/relay`, with his word; **the relay's production host then goes into `tv-defines.config.ts`'s `PRODUCTION_RELAY_BASE` (step 77c2 adds it)**;
    - Paymentwall's setup: the pingback URL `https://<domain>/v1/licence/paymentwall`, signature version 3; the products `LABLO_PASS_1Y` and `LABLO_LIFETIME` with prices per region; the custom pingback parameter `REVENUE_PAYMENT`; Evaluation Mode for the sandbox; the same public project key in `tv-defines.config.ts`'s `PAYMENTWALL_PROJECT_KEY`;
    - **the production config's `licence.tokenKeys` = `LABLO_LICENCE_KEY`'s public key;**
    - he puts the values in Vercel and a gitignored `.env` himself.
  - **When Samsung answers Q1 (Checkout for this seller):** `SAMSUNG_CHECKOUT` in `tv-defines.config.ts` turns on.
- **At the LG TV:** turn on Dev Mode's "Remain Session". **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:**
  - the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy (the Buy screen says "a refund within 14 days"), the DMCA agent;
  - a household's data deletion (licence.md case 6);
  - **the consent screen's new line (decision 11): refusing the TV's ID means no free trial, in en and ar;**
  - **the website sale (decision 10): the web checkout's terms and the paid codes;**
  - the privacy text must name: funnel telemetry (with the trial's start and the lock); the chosen city; the licence's per-TV id and its consent wording; on the LG, Paymentwall's own payment screens and script; **the relay (Cloudflare): it sees addresses for rate limits and sealed frames only.**
  - Also to cover: ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **One hundred and two CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidates 88–93** (legs 233–238): `git show 110bee7:HANDOVER.md` (grep "Candidate").
  - **Candidates 94–99** (legs 239–244): `git show 511accf:HANDOVER.md` (grep "Candidate").
  - **Candidate 100 (leg 245):** CLAUDE.md's tables gain `apps/relay` (boundaries: `protocol`, `crypto` only, no outbound requests, no `console`; commands `pnpm relay:dev`, `pnpm build:relay`, `pnpm test:relay`; Definition of done: `pnpm test:relay` green after relay changes).
  - **Candidate 101 (leg 247):** Definition of done: run `vitest run test/rights-names.test.ts` after `git add` of new files (it scans tracked files only).
  - **Candidate 102 (leg 248):** Definition of done: `pnpm test:relay` green after changes to `packages/data/src/relay-*` too (CI's relay filter takes them); a new `*.relay.test.ts` counts its room opens (10 a minute per address, 9 used).
