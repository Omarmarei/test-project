# Lablo IPTV: relay leg 250 opening prompt (written by leg 249, 2026-12-02)

You are leg 250 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his decisions (now 11); phases 11–19 hold steps 60–86.

## Status
- **Legs 1–248** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3, 77a, 77b1, 77b2, 77c1. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 820 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 249 (this one): 77c2 refined and split into 77c2a and 77c2b; 77c2a built, mutated and merged as `280826d` (PR #285).** The leg's first attempt died on a network error before doing anything; Omar typed "retry" in its tab and it ran from the start. Step 77 stays open for 77c2b, 77d, 77e (77c's and 77c2's parent lines stay open until 77c2b).
  - **Refined** (RELAY 77c2's "Refined in leg 249"): every other worker's "Chromium 68" check is a stand-in `vm` realm; the real engine sees workers only through `verify:engines` (Docker, local only, `file:///app` pages), which can't reach a `wrangler dev` on the host's 127.0.0.1 today. So 77c2a = the app's side plus realm runs; **77c2b = the bundled worker on a real Chromium 68 against `wrangler dev`.**
  - **Built** (ADR-017's new "The app's side (step 77c2a)"; architecture.md §3.5 "Built in step 77c2a"; the relay runbook's `test:relay` line):
    - **`packages/data/src/relay.worker.ts`**: data's tenth worker; `serveRpc(self, relayHandlers({transport: fetchTransport(), socket: (url) => new WebSocket(url) as unknown as RelaySocket, emit: (n, v) => server?.emit(n, v)}))`. `exports` `./relay.worker`; eslint's data entry list; `test/lint-boundaries.test.ts` loops over all ten workers.
    - **`@lablo/data/client`**: `createRelayClient` ("Relay worker failed: …"), `RelayClient`, `RelayHandlers`, and the types `RelayAnswer`, `RelayEndReason`, `RelayEvents`, `RelayFailure`, `RelayField`, `RelayOpenResult`, `RelayRequest` (re-exported from data's index too). **`RelayEvents` is now a `type` alias** (RpcClient's events must satisfy `Record<string, unknown>`).
    - **`DataEngine.relay()`** (`apps/tv/src/data/engine.ts`): `startRelayWorker`, `WorkerName` `relay`, workers.ts's `import RelayWorker from '@lablo/data/relay.worker?worker'`. `RelaySession`: `open(base, lang)`, `take(session)`, `refuse(session)`, `answer(body)`, `field(field)`, `on(name, listener)`, `close()`.
      - `close` posts the worker's `close` (bye + socket 1000 from there), calls `client.close()` at once (later calls reject "RPC client closed", no event comes), and terminates the worker after **`RELAY_CLOSE_GRACE_MS` = 1000**. A second close does nothing.
      - A worker's uncaught error: the calls keep rejecting with the worker's error (the client is NOT closed), `ended {why: 'failed'}` once (`RelaySessionEvents`, `RelaySessionEnd`), the worker terminated, reported as `relay` (telemetry `crash`).
    - **`__RELAY_BASE__`** (`tv-defines.config.ts`): `DEV_RELAY_BASE` `http://127.0.0.1:8790`, `PRODUCTION_RELAY_BASE` null until step 34; `TvDefines.relayBase` (same pattern as `apiBase`); `env.d.ts`; pinned in `tools/build/src/tv-defines.test.ts`, `bundle.test.ts`, `tools/build/test/fixtures/app-defines.ts`. **Nothing reads it yet** (78a's screen will). No `?relay=` address parameter (78a adds one, loopback-only in a TV build, if its e2e or the engines walk need it).
    - CI's `relay` filter (`.github/scripts/changes.mjs`): `packages/data/src/relay[-.]`.
  - **Tests:** `apps/tv/src/data/engine-relay.test.ts` 7 (the real `relayHandlers` behind a fake worker over a `MessageChannel`, a fake socket, a phone from crypto's `startRelaySession`); `engine-worker-error.test.ts` gains `relay`; **`test/relay-worker-realm.ts`** (shared: the TV build's bundle in a Chromium 68 stand-in realm, a given `fetch` and `WebSocket`, the app's real `createRelayClient`); **`test/relay-worker-bundle.test.ts`** (`pnpm test`: a fake relay; the budget, the handshake, take, a key, a page cut to one body, a burst paced on the realm's timers, the bye and the 1000); **`test/relay-worker.relay.test.ts`** (`pnpm test:relay`: Node's fetch and WebSocket against `wrangler dev`, one open).
  - **Gates:** lint and typecheck green; unit apps/tv 7,173, the rest 13,041 (+14 skipped); `pnpm test:relay` 11/11; `build:tv` green; rights-names 6/6.
  - **Mutation** `artifacts/mutate77c2a.py` (groups engine, client, worker, defines, ci): 37/38 on the first run, each kill on its named test, a passing control per group; the survivor (close without its `over` guard) would have turned a dead worker's error into "RPC client closed": pinned by a test, 38/38. Writing the list added three tests first.
  - **Sizes:** relay.worker.js **112.6 of 150 KB** (both platforms); **main.js 490.2 KB own code on Tizen (+0.9, 98%)**, 478.2 on webOS.
  - **CI:** 10/10 on the first run (~19 min); merged as `280826d`; **the repo is PRIVATE again.**

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions" (11); the "Standard done" block (phase 11) with its "No TV checks for now" line; **step 77** (grep `77. \*\*The relay`): 77c's "Refined in leg 248", **77c2's "Refined in leg 249", 77c2a (ticked), 77c2b**; 77d, 77e, 78a–78j; the last progress rows (248, 249).
2. **ADR-017** ([docs/adr/ADR-017-realtime-relay.md](docs/adr/ADR-017-realtime-relay.md)): "The TV's client" and its new **"The app's side (step 77c2a)"**, the close codes, "Consequences" (local workerd's close timing).
3. **For 77c2b** (refine against; split if it won't fit one leg):
   - `tools/engines/verify-engines.ts`, `tools/engines/src/vectors.ts` (`stageVectors`, `runVectors`, `evaluateVectors`, `VECTORS_STATE_EXPRESSION`), `src/scenario.ts`, `src/docker.ts`, `src/engines.ts`, `src/config.ts`; how the pair/backup/licence stand-ins are served to the container (`pair-stand-in.ts`, `licence-stand-in.ts`: which host and port the container reaches);
   - `apps/tv/src/vectors/` (`vectors-main.ts`, `vectors.worker.ts`, `backup-check.worker.ts`, `vectors-protocol.ts`) and how `build:tv` builds `dist/tv-vectors`;
   - `apps/relay/test/global-setup.relay.ts` (how `wrangler dev` starts, its port and `--var`s) and `apps/relay/wrangler.json`;
   - `test/relay-worker-realm.ts`, `test/relay-worker.relay.test.ts` (the phone's code to mirror in a page).
4. **Memory:** iptv-relay-workerd-gotchas (leg 249 line: opens full), iptv-old-engine-walk, iptv-engines-docker-image (never edit the apt RUN line), iptv-webos-simulator-docker (host.docker.internal), iptv-tv-bundle-polyfills, iptv-data-layer-test-gotchas (leg 249), mutation-script-windows (leg 249), gh-pr-checks-watch-race, iptv-repo-public-lablo, iptv-ci-media-ffmpeg-apt, iptv-rights-names-rule, use-write-tool-for-doc-batches.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, `4946f6a` (RELAY tick 77c2a, row 249), `280826d` (PR #285's merge = origin/main), `220b179`;
   - `origin/relay/iptv-20261101-214120` = `220b179` (an ancestor), so the next push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 77c2b, the bundled worker on a real Chromium 68: refine first** (Standard done: write what the refinement changed into RELAY 77c2b). Starting points, not law:
   - A page in the old engine that starts the bundled relay worker as a Blob worker (the TV) and plays the phone itself (crypto's `startRelaySession` in the page; tweetnacl is already in the vectors page), both on Chromium 68, against `wrangler dev`. The vectors page (a fourth run beside page/worker/backup) or a page of its own.
   - **Reachability:** `wrangler dev` binds 127.0.0.1; the container needs `--ip 0.0.0.0` (or a relay in the container) and `host.docker.internal:<port>`; the relay's CORS is `*`. The rate limits count per address: the container's address may differ from 127.0.0.1.
   - Check: the handshake, a key and its answer, a burst paced (no 4008), **the bye reaching the phone before the worker's terminate** (the page can mimic `DataEngine.relay().close()`: post close, terminate after `RELAY_CLOSE_GRACE_MS`; or use the engine itself), the socket's close event timing on a real engine.
   - `verify:engines` is not a CI job: a local run; numbers in the row. Keep the engines Docker image's apt RUN line untouched.
   - Tests first for any harness logic (`tools/engines/src/*.test.ts`); mutation of new logic with the hand list first.
4. **Then 77d** (the phone's client: the `/r` page in `apps/web`, en and ar, CSP `connect-src` for the relay host on that route only) and **77e** (abuse and load, a runbook).
5. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - Scan `280826d..HEAD` for secrets; run `vitest run test/rights-names.test.ts` after `git add`; make the repo public; wait ~30 s (`timeout 30 tail -f /dev/null`); push; `gh pr create`.
   - Wait ~30 s and **confirm `gh pr checks N --json bucket --jq length` is 10**.
   - Wait in bounded foreground loops (`for i in $(seq 1 12); do …; timeout 45 tail -f /dev/null; done; true`).
   - **Green:** `gh pr merge N --merge`, then make it private at once.
   - **Red:** wait for the run to end, read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`). A known flake gets `gh run rerun <run> --failed` while still public. A real failure: private first, fix, then public again before the push.
   - Then wait ~25 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, `4946f6a`, `280826d` (= origin/main), `220b179` (= origin/relay), `9cfd58f`, `315f0de`, `2e3b8e3`.
  - The commits after `280826d` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`. No Cloudflare account exists; the relay runs only under `wrangler dev`.
- **The relay run:** session 249 of cap 400.
- **Gitignored but present:**
  - `node_modules` (wrangler 4.163.0, workerd 1.20261116.1, esbuild 0.28.2 under `.pnpm`), `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`;
  - `dist/` from this leg's `build:tv` (current code);
  - `artifacts/`: `mutate77c2a.py`, `mutate77c2a-out/`, `mutate77c2a-{engine,client,worker,defines,ci}.log`, `typecheck77c2a.log`, `lint77c2a.log`, `unit77c2a-{tv,rest}.log`, `testrelay77c2a.log`, `build77c2a.log`, plus earlier legs' files.
- **Scratch (job dir, may be gone):** `patch_engine.py`, `patch_defines.py`, `patch_tests.py`, `patch_docs.py`, `patch_relay.py`, `tick77c2a.py`, `patch_memory.py`, `probe-relay.mts`, `pr-body.md`.
- **Docker:** `lablo-web-postgres-1` is up. No workerd process is left running.

## Verified vs not
- **Verified:**
  - 77c2a, by CI 10/10 (PR #285, first run; the relay job ran the bundled worker against workerd), mutation 38/38, local gates;
  - 77c1, 77b2, 77b1, 77a, 76a3, 76a2, 76a1, 75a2b, 75a2a, 75a1, 74b, 74a3, 74a2, 74a1, 73c, 73b2b2, 73b2b1 and 73b2a, by CI each (PRs #284–#267) and mutation.
- **Not verified:**
  - **The companion worker on a real Chromium 68** (77c2b): Chromium 68's WebSocket in a Blob worker; whether the bye and the close frame leave before the worker's terminate 1 s later; a browser's close-event timing for a socket the room closed;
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
**This leg (77c2a; memory iptv-relay-workerd-gotchas, iptv-data-layer-test-gotchas, mutation-script-windows, iptv-tv-bundle-polyfills, each with a leg 249 line):**
- **`test:relay`'s opens are FULL:** client file 2 + `relay-worker.relay.test.ts` 1 + the relay file 7 = 10 of 10 before the 429 test. A new relay test file must share a room with an existing test, or the 429 test needs a minute of its own.
- **A bundled worker in a `vm` realm with Node's `WebSocket`:** `instanceof ArrayBuffer` fails for outer-realm buffers (frames silently dropped): copy each binary message into the realm's `Uint8Array` (`test/relay-worker-realm.ts`'s `buffer`).
- **A room id in tests** must be a real 16-byte base64url (`'R'.repeat(21) + 'A'`), or `open` answers `malformed`.
- **RpcClient's events type:** a `type` alias or `interface X extends Record<string, unknown>`; a plain interface fails typecheck (TS2344) where the client is made.
- **`RpcClient.close()` replaces the failure** with "RPC client closed": after a worker's death, terminate without closing the client.
- **A burst over `pipe()`:** post all calls at once (`Promise.all`); awaiting each lets the buckets refill.
- **Mutation:** an assertion added mid-run made the control fail (the test had fired a later error first): rerun the control after each new assertion.
- **main.js is at 98% (490.2 KB on Tizen; 9.8 KB left):** the nine near-identical `createXClient` functions in `@lablo/data/client` could become one generic wrapper if main needs room; 78a's screen belongs in a lazy file.
- **A `cd` inside a Bash call moves the session's directory** (it happened again): absolute paths and `pnpm --dir`.

**Leg 248 (77c1), still true:** a room's end under local workerd reaches a Node client's close event ~10 s after `exp`; a client-side `ws.close()` completes promptly; cast `WebSocket` to `RelaySocket`; with fake timers, rounding a wait down loops forever (only the harness's per-mutant limit stops it); esbuild probe: `node node_modules/.pnpm/esbuild@0.28.2/node_modules/esbuild/bin/esbuild <entry> --bundle --minify --format=iife --target=chrome68`; CI flake: text-fit's "the live list's preview ended by itself"; prefer the Write tool for patch scripts with regex text (`\\/` in a bash heredoc warns but matches).

**Leg 247 (77b2), still true:** `test/rights-names.test.ts` scans tracked files only (run it after `git add`; ORB / الواحة / Falcon Sports for test data); a new schema module stays out of protocol's index; zod objects strip unknown keys; a root test can't type-check ui's `.tsx` (78c pins `RELAY_FIELD_INPUTS` from ui or apps/tv); type helper rows as `Extract<RelayRow, { t: 'item' }>`.

**Leg 246 (77b1), still true:** `patternBytes(len, seed)` repeats every 256 seeds; one-byte compare mutants need near-matching hashes; avoid `Uint8Array.of` and typed-array `slice` in crypto.

**Leg 245 (77a), still true:** workerd runs here (SAC allowed 1.20261116.1; probe a newer one in a scratch folder first); `webSocketClose` must call `ws.close(1000)`; workers' types require `TextDecoder`'s `ignoreBOM`; a fake alarm must clear when it fires; a patch script that stops midway has written its earlier patches.

**Leg 244 (76a3), still true:** `e2e:web` has three web servers (`next start` 3101, Vite 5393, `next start` 3102 with `E2E_SAMSUNG_ENV`): **never post a Samsung purchase to 3102**; a household made by the real server leaves the TV `exempt` (redeem a pass voucher first); the Buy screen's `data-count` is `0` while `loading`; vendor fakes by `page.addInitScript(fn, args)`; **the next `-api` spec takes front block `10.245.x.y`.**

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
- Pinned lists: a new licence.js screen joins `licence-file.test.ts`'s `screens`; **a new `TvDefines` field reaches `tv-defines.test.ts`, `bundle.test.ts` and `tools/build/test/fixtures/app-defines.ts`**; run `pnpm typecheck` after the LAST source change.
- `e2e:web` specs are listed in both Playwright configs.
- Clocks: `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- Tests: pin timeouts, caps, intervals and storage keys by value; a mutant must change what a test can see.
- Main-safe code at Chromium 68: none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, `new URLSearchParams`; no CSS `min()`/`max()` in main.js.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create, then wait ~30 s; private right after, then wait ~25 s before the next git call.
- **10 checks** since leg 245 (~19 min this leg).
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`; the `tv-data-engine-extras` setBusy race; text-fit's resumed-player Back, text-fit's live-preview step (leg 248), text-fit at XX:59; an artifact upload's ECONNRESET; the media job's Playwright font install.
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
- **Leg 249's calls** (RELAY 77c2's "Refined in leg 249"; ADR-017's "The app's side"; reversible until 78a ships): 77c2 split (realm runs now, a real Chromium 68 run in 77c2b); `close` terminates the worker 1 s after posting its close; a dead worker ends the session with `ended {why: 'failed'}`; `__RELAY_BASE__` a string like `__API_BASE__` (dev address in a TV build until step 34); no `?relay=` parameter until 78a needs one.
- **Leg 248's calls** (ADR-017's "The TV's client"): the client in data's index; T and the seat key in memory only; every open accepted at once, replacing the session; the first sealed frame must be the confirmed hello; the app takes or refuses each hello; worker-made `bad`/`refused`/`busy`; 16 unanswered at most; pacing at 80%/90%; the backoff 1–30 s (60 s after 4429), a 10 s connect limit; the session survives the TV's reconnect; frames waiting are dropped; no keep-alive yet. **For 78a:** the TV can't tell the QR path from the typed path (both use T).
- **Leg 247's calls** (ADR-017's "The bodies"), **leg 246's** ("The session"), **leg 245's** (the relay's limits and codes; reversible until step 34), **leg 244's** (`e2e:web`'s second `next start`), legs 243/242 (Samsung's store) and earlier stand.
- **Omar's decisions 10 and 11 (2026-12-01)** are steps 78w and 78x.
- **For Omar (not blocking):**
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today); 2. yes, when a PIN is set.
  - **78a:** should a phone that took the QR be let in at once, or should the TV always ask?
- **Gates waiting on Omar, later:** 78w1's provider pick; 78x1's question about TVs whose platform gives no ID.
- **The store tickets** (`docs/store/payments-questions.md`) are unanswered. Samsung's has 7 questions (Q7: may our server make the CheckValue?); both have Q3 ("a licence bought elsewhere"), which gates 78w4's QR.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; steps left open for their remaining sub-steps: 69 (69g), 75 (75b), 76 (76b), 77 (77c2b, 77d, 77e; 77c's and 77c2's parent lines stay open until 77c2b).
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Samsung's ends with Q7; both Q3s decide whether the website QR (78w4) may show on that store. Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?". **The Samsung Partner application was due 1 Dec.**
2. **77c2a, the companion worker (desktop, no UI):** ADR-017's "The app's side"; `pnpm exec vitest run apps/tv/src/data/engine-relay.test.ts test/relay-worker-bundle.test.ts` (about 10 s) and `pnpm test:relay` (about 55 s).
3. **77c1, the TV's relay client:** ADR-017's "The TV's client"; `pnpm exec vitest run packages/data/src/relay-service.test.ts`. Decide when convenient: should a phone that took the QR be let in at once, or should the TV always ask (78a)?
4. **77b2, the relay's bodies:** ADR-017's "The bodies"; `pnpm exec vitest run packages/protocol/src/relay-frames.test.ts test/relay-bodies.test.ts`.
5. **77b1, the sealed session:** ADR-017's "The session"; `pnpm exec vitest run packages/crypto/src/relay-session.test.ts`. Are six digits right for the typed-code path's number?
6. **77a, the relay:** ADR-017 and `docs/runbooks/relay.md`; `pnpm relay:dev`, then `curl -s -X POST http://127.0.0.1:8790/v1/rooms`. Are 12 h per room and one phone per room right?
7. **76a3, the Samsung store on the desktop:** `pnpm exec playwright test e2e/licence-samsung.spec.ts --headed --workers=1`; real API: `pnpm build:web`, then `pnpm e2e:web --project=tv e2e/licence-samsung-api.spec.ts --headed --workers=1`.
8. **76a2, press these keys** (`pnpm web:dev` with the local database, then `pnpm dev`): Settings › Licence › "Make a Lablo code", then reload with `&store-held=lifetime`; "Buy a licence": "Completing your purchase…", then the thanks; open it again: the offers, nothing posted.
9. **76a1 (server only):** ADR-016 §G "Built in step 76a1"; runbook web.md "Samsung's lists' CheckValues".
10. **75a2b and 75a2a:** `e2e/licence-paymentwall-api.spec.ts` and `e2e/licence-paymentwall.spec.ts`, `--headed --workers=1`; native read: the five strings after `'licence.thanks'` in `apps/tv/src/i18n/ar.ts`.
11. **75a1:** are the floors right (US$5 pass, US$15 lifetime)?
12. **74b–72c:** `--headed --workers=1` runs of the licence specs (reviewer, reinstall, buy, two-tvs, add-tv, link, seats, household, time, lock); native reads of the strings listed in earlier handovers.
13. **Decisions:** Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
14. **Earlier legs' lists:** 72b's keys; 72a–71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
15. **On the real TVs after the build-out (option C):** the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung; the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86); on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen, "Add a TV", a reinstall keeping the licence; Paymentwall's sandbox on the LG (75b) and Checkout's staging zone on the Samsung (76b); a typed Lablo code's scrypt time on each TV; the relay handshake's time (77b1) and the companion worker on each TV.
16. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings).

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets by 3 Dec (Samsung's with Q7; both Q3s gate the website QR);
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - the Vercel names `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`, `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`;
    - **a Cloudflare account for the relay (step 77):** a custom domain or route and the rate-limit namespace ids (7701 and 7702 must be unique in the account); then `wrangler deploy` from `apps/relay`, with his word; **the relay's production host then goes into `tv-defines.config.ts`'s `PRODUCTION_RELAY_BASE` (added in step 77c2a, null today)**;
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
- **One hundred and three CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidates 88–93** (legs 233–238): `git show 110bee7:HANDOVER.md` (grep "Candidate").
  - **Candidates 94–99** (legs 239–244): `git show 511accf:HANDOVER.md` (grep "Candidate").
  - **Candidate 100 (leg 245):** CLAUDE.md's tables gain `apps/relay` (boundaries: `protocol`, `crypto` only, no outbound requests, no `console`; commands `pnpm relay:dev`, `pnpm build:relay`, `pnpm test:relay`; Definition of done: `pnpm test:relay` green after relay changes).
  - **Candidate 101 (leg 247):** Definition of done: run `vitest run test/rights-names.test.ts` after `git add` of new files (it scans tracked files only).
  - **Candidate 102 (leg 248):** Definition of done: `pnpm test:relay` green after changes to `packages/data/src/relay-*` too (CI's relay filter takes them); a new `*.relay.test.ts` counts its room opens.
  - **Candidate 103 (leg 249):** CLAUDE.md's data-worker list gains the companion worker (`relay.worker.ts`, step 77c2a), and the `TvDefines` list gains `__RELAY_BASE__`; `test:relay`'s 10 opens a minute are all used (a new relay test file shares a room or moves the 429 test).
