# Lablo IPTV: relay leg 251 opening prompt (written by leg 250, 2026-12-02)

You are leg 251 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his decisions (now 11); phases 11–19 hold steps 60–86.

## Status
- **Legs 1–249** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3, 77a, 77b1, 77b2, 77c1, 77c2a. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 830 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 250 (this one): 77c2b refined, built, mutated and merged as `8e7752e` (PR #286). 77c2 and 77c are closed.** Step 77 stays open for 77d and 77e.
  - **Refined** (RELAY 77c2b's "Refined in leg 250"): **`verify:engines` IS a CI job** (`engines (chrome68)`; leg 249's handover said otherwise), so the run goes to CI on every TV or relay change.
  - **Built** (ADR-017's new "On Chromium 68 (step 77c2b)"; architecture.md §3.5 "Built in step 77c2b"; old-engines.md step 9 and its seed table; relay.md's `verify:engines` row and "Known behaviour"):
    - **The vectors page's fourth run, `relay`** (`apps/tv/src/vectors/relay-check.ts`, `vectors-main.ts`), only with `?relay=<origin>` (`relayBase` in `vectors-protocol.ts`). The page is both ends: `DataEngine.relay()` with the TV build's companion worker for the TV, and crypto's `startRelaySession` on the page's own WebSocket for the phone. It runs 12 checks (`RELAY_CHECK_NAMES`): open (room B first, room A), link, join, accept, hello, take, key, page, burst of 150, bye, left, room B's end by `time`. After a failure the rest are "not run", and both sessions are closed.
    - **The harness:** `tools/engines/src/relay-server.ts` starts `apps/relay` under `wrangler dev` (free ports, a temp `--persist-to`, `LABLO_RELAY_TTL_MS` 25 s, `0.0.0.0` on Linux and `127.0.0.1` elsewhere). Each container's socat forwards `127.0.0.1:8790` (`RELAY_ORIGIN` = the TV build's `DEV_RELAY_BASE`) to it. In `src/vectors.ts`: `RELAY_CHECKS`, the relay run in `evaluateVectors`, `relaySummary` (`-` for a failed check's time), `relayTimes` (report.json's `relayMs`), `vectorsUrl(dir, relay)`, `seedFailures`, and the seed **`vectors-relay-no-close`** (drops the page's `close` call to the worker; must fail on `relay.bye`). The vectors page may take 4 minutes (was 3).
    - **CI:** `changes.mjs`'s ENGINES takes `apps/relay/`; the engines job sets `WRANGLER_SEND_METRICS=false`.
    - **The finding, fixed in `RelayService`** (`packages/data/src/relay-service.ts` `lost`, `heldAt`): on local workerd, Chromium 68 reports a room's end as **1006, not clean, 2.0 s after the exp**, and drops the 4000 it received. A probe showed this in a page and in a worker, alone or with a peer; Chromium 156 keeps the 4000 at the same 2 s. The 2 s matches Chromium's wait for the server to close the connection, and workerd closes it only at hibernation. So the service retried and met 4404, and room B ended `gone`. **Now a retry refused with 4404 less than `RELAY_ROOM_IDLE_MS` after the seat was last held ends the room by `time`.** The rule uses no wall clock. A held socket's own 4404, and a new room's first, stay `gone`. RELAY 77d carries the same rule for the phone.
  - **Numbers:** Chromium 68 on this PC: relay 12/12 in 28.1 s (open 134 ms, handshake 11 ms, burst 4.0 s, bye 2 ms, the TV gone 2 ms, room B's end 3.0 s after its exp); **all 42 runs as expected, 29 seeded failures caught** (41 and 28 before). CI (Linux): the same 12/12 in 28.1 s; **the engines job 12m39s** (10m14s on PR #285).
  - **Tests:** relay-check 15, vectors-protocol 2, relay-server 4, vectors.test's relay cases, `test/vectors-relay.test.ts` 3, relay-service 72 (+5), ci-changes, the Playwright vectors spec (no relay run without `?relay=`). Units: apps/tv 7,190; the rest 13,078 (+14 skipped). `test:relay` 11/11. Typecheck, lint, rights-names green.
  - **Mutation** `artifacts/mutate77c2b.py` (groups check, vectors, server, protocol, ci, service; the subcommand `patterns` tests the patterns only): **55/55**, each kill on its named test, with a passing control per group. Writing the list first added nine tests.
  - **Sizes:** relay.worker.js **112.7 of 150 KB** (+0.1); **main.js 490.2 KB own code on Tizen (98%), unchanged**; the vectors page 237.6 KB + three workers 410.2 KB.
  - **CI:** 9/10 on the first run; `media` failed on the known `epg-declared-300mb` flake. The rerun passed `verify:media`, then hit the 30-min cap after a 13-min ffmpeg install. Attempt 3 was green. Merged as `8e7752e`; **the repo is PRIVATE again.**

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions" (11); the "Standard done" block (phase 11) with its "No TV checks for now" line; **step 77** (grep `77. \*\*The relay`): 77c2b's "Refined in leg 250" and its finding, **77d** (with its new "From 77c2b" line) and 77e; 78 and 78a–78j (78a needs 77d's page); the last progress rows (249, 250).
2. **ADR-017** ([docs/adr/ADR-017-realtime-relay.md](docs/adr/ADR-017-realtime-relay.md)): "The TV's client", "The app's side", **"On Chromium 68"**, "The bodies", "The session", the close codes, "Consequences" (the phone page's `connect-src`, local workerd's close timing).
3. **For 77d** (refine against; split if it won't fit one leg):
   - `apps/web`: how a page is laid out (the existing pairing pages under `apps/web/src/app`, their en/ar strings, the CSP in `next.config` or middleware, the lint rule that bans outside hosts and how an exception is scoped to one file);
   - the TV client to mirror: `packages/data/src/relay-service.ts` (pacing, reconnect, `lost`), `packages/crypto` (`startRelaySession`: the phone's side), `@lablo/protocol/relay` and `@lablo/protocol/relay-frames` (`readTvBody`, the phone's bodies);
   - `apps/tv/src/vectors/relay-check.ts` (a working phone in a page: open, join, hello, take, requests, the bye) and `test/relay-worker-realm.ts`;
   - `docs/runbooks/relay.md`, `apps/web` runbook (web.md).
4. **Memory:** iptv-relay-workerd-gotchas (leg 250 line), iptv-web-backend-gotchas, iptv-legal-and-web-test-gotchas, iptv-pairing-test-gotchas, iptv-zod-protocol-gotchas, iptv-crypto-gotchas, iptv-old-engine-walk (leg 250), mutation-script-windows (leg 250), gh-pr-checks-watch-race, iptv-repo-public-lablo, iptv-ci-media-ffmpeg-apt, iptv-rights-names-rule, use-write-tool-for-doc-batches.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, `54d4a0c` (RELAY tick 77c2b, row 250), `8e7752e` (PR #286's merge = origin/main), `179af60`;
   - `origin/relay/iptv-20261101-214120` is this handover's commit or `54d4a0c` (the push of the handover may have been skipped);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 77d, the phone's client: refine first** (Standard done: write what the refinement changed into RELAY 77d). Starting points, not law:
   - The `/r` page in `apps/web`, in en and ar: it takes the room and the TV's key from the QR's fragment (the server never sees the fragment), joins the phone seat, opens with `startRelaySession`, checks the TV hello, shows the six digits, and speaks the bodies (`readTvBody`; one page request in flight; the TV hello's `v`); it paces under the relay's buckets.
   - **The close codes in a browser:** treat a retry refused with 4404 soon after holding the seat as the room's time (as `RelayService.lost` does). Check the phone browsers' close codes against `wrangler dev` (Playwright's Chromium, and WebKit if it's installed).
   - CSP `connect-src` allows the relay host on `/r` only; the lint exception covers that file only. The relay's address for dev comes from a constant like `DEV_RELAY_BASE` (production's at step 34).
   - Its e2e can drive the TV's side with `DataEngine.relay()` in a page or with a Node phone; `test:relay`'s 10 opens a minute are all used (a new relay test file shares a room or moves the 429 test).
   - Tests first; mutation of new logic with the hand list first.
4. **Then 77e** (abuse and load, a runbook), then 78a.
5. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - Scan `8e7752e..HEAD` for secrets; run `vitest run test/rights-names.test.ts` after `git add`; make the repo public; wait ~30 s (`timeout 30 tail -f /dev/null`); push; `gh pr create`.
   - Wait ~30 s and **confirm `gh pr checks N --json bucket --jq length` is 10**.
   - Wait in bounded foreground loops (`for i in $(seq 1 12); do …; timeout 45 tail -f /dev/null; done; true`); treat `cancel` as an end too.
   - **Green:** `gh pr merge N --merge`, then make it private at once.
   - **Red:** wait for the whole run to end, read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`). A known flake gets `gh run rerun <run> --failed` while still public. A real failure: private first, fix, then public again before the push.
   - Then wait ~25 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, `54d4a0c`, `8e7752e` (= origin/main), `179af60`, `3c2c1ae`, `4946f6a`, `280826d`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`. No Cloudflare account exists; the relay runs only under `wrangler dev`.
- **The relay run:** session 250 of cap 400.
- **Gitignored but present:**
  - `node_modules` (wrangler 4.163.0, workerd 1.20261116.1), `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*` (the Chromium 68 snapshot in `.cache/engines`);
  - `dist/` from this leg's `build:tv` (current code, the vectors page included);
  - `artifacts/`: `mutate77c2b.py`, `mutate77c2b-out/`, `mutate77c2b-check.log`, `engines77c2b{,-2,-3}.log` (only `-3` is the fixed code's run), `typecheck77c2b.log`, `lint77c2b.log`, `units77c2b-{tv,rest}.log`, `relay77c2b.log`, `build77c2b.log`, `probe77c2b/` (`run68.ts`, `app/probe.html`, `smoke.mts`), plus earlier legs' files.
- **Scratch (job dir, may be gone):** `patch_docs.py`, `nums.json`, `patch_tick.py`, `patch_mut_service.py`, `patch_memory250.py`, `pr77c2b.md`.
- **Docker:** `lablo-web-postgres-1` is up; no engine container or workerd process left running.

## Verified vs not
- **Verified:**
  - 77c2b, by CI 10/10 (PR #286: the engines job ran the relay run on Linux, 12/12), the local Chromium 68 run (42 as expected), mutation 55/55, local gates;
  - 77c2a, 77c1, 77b2, 77b1, 77a, 76a3, 76a2, 76a1, 75a2b, 75a2a, 75a1, 74b, 74a3, 74a2, 74a1, 73c, 73b2b2, 73b2b1 and 73b2a, by CI each (PRs #285–#267) and mutation.
- **Not verified:**
  - **The phone's side** (77d): any browser as the phone, its close codes, the `/r` page;
  - **Cloudflare's own close timing** (no account until step 34): whether it closes the connection within 2 s, so Chromium 68 sees the 4000 (step 77e);
  - **a dead link with no traffic:** no keep-alive (browsers can't ping); 78b's latency harness and 77e decide;
  - **the session's speed on a 2020 Samsung** (four X25519 per handshake in tweetnacl's JavaScript; 11 ms on the desktop's Chromium 68);
  - **The Samsung store on any TV** (76b needs Partner status, the DPI portal and the Samsung). Untested: whether Samsung accepts a server-made CheckValue (ticket Q7); `getSystemConfig`'s country format; page numbers as numbers; the real `payDetail` shape; whether `buyItem` needs `sso.partner`;
  - **A Samsung purchase against the real server**; **Paymentwall's real SDK anywhere** (75b);
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: `exempt`);
  - the Buy screen and vouchers on a real TV; licence.js from the store build in a browser;
  - two real TVs linking each other; the link from a real phone;
  - **earlier legs' lists:** on the real TVs: licence.js's words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch; the lock card, the webOS Back from it, and "Watch" from My teams under the lock; the native read of the Arabic strings; the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks; the webOS `settings.query` group; prayer times against an authority's table; Ramadan 1448's dates; the CLI against a real Neon database; the licence worker and the companion worker on a real TV.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg (77c2b; memory iptv-relay-workerd-gotchas, iptv-old-engine-walk, mutation-script-windows, iptv-ci-media-ffmpeg-apt, gh-pr-checks-watch-race, iptv-tv-bundle-polyfills, each with a leg 250 line):**
- **Chromium 68 reports a room's end on local workerd as 1006 at exp + 2 s** (the 4000 is lost); the TV's service maps the retry's 4404 to `time`. Expect the same from old phone browsers (77d).
- **`verify:engines` never rebuilds `dist/tv-vectors`:** run `pnpm build:tv` after changing anything the vectors page bundles (this leg's second run tested the old page).
- **`verify:engines` starts its own `wrangler dev`** (port free, 0.0.0.0 on Linux) beside `pnpm relay:dev`; it uses 4 room opens. The run takes ~12-13 min on this PC and on CI (+~40 s for the relay run and its seed).
- **A probe on Chromium 68:** `artifacts/probe77c2b/run68.ts` (the harness's own `startRelayServer`, `startEngine` with an `app/` dir, `forwardToHost`, `readProbe`); about 2 minutes. The older `probe61c/run.ts` is gone.
- **Mutation:** a group named like a subcommand shadows it (`check`; the subcommand is `patterns` now); grep each kill's ` × ` line (one mutant died only on a message's text).
- **A bash heredoc turned a `\\n` into a real newline again** in a Python patch: Edit the file or Write the patch.
- **CI media:** rerun only after the whole run ends; a rerun can hit the 30-min cap on a slow ffmpeg install (attempt 3 then went green).

**Leg 249 (77c2a), still true:** `test:relay`'s opens are FULL (2 + 1 + 7 = 10 of 10 before the 429 test); a bundled worker in a `vm` realm needs Node's socket buffers copied into the realm's own (`instanceof ArrayBuffer`); a room id in tests is a real 16-byte base64url (`'R'.repeat(21) + 'A'`); RpcClient's events type is a `type` alias; `RpcClient.close()` replaces a dead worker's error with "RPC client closed"; a burst over `pipe()` posts all calls at once; rerun the mutation control after each new assertion; **main.js is at 98% (9.8 KB left)**: 78a's screen belongs in a lazy file; a `cd` inside a Bash call moves the session's directory.

**Leg 248 (77c1), still true:** a client-side `ws.close()` completes promptly; cast `WebSocket` to `RelaySocket`; with fake timers, rounding a wait down loops forever; esbuild probe: `node node_modules/.pnpm/esbuild@0.28.2/node_modules/esbuild/bin/esbuild <entry> --bundle --minify --format=iife --target=chrome68`; CI flake: text-fit's "the live list's preview ended by itself".

**Leg 247 (77b2), still true:** `test/rights-names.test.ts` scans tracked files only (run it after `git add`; ORB / الواحة / Falcon Sports for test data); a new schema module stays out of protocol's index; zod objects strip unknown keys; a root test can't type-check ui's `.tsx`; type helper rows as `Extract<RelayRow, { t: 'item' }>`.

**Leg 246 (77b1), still true:** `patternBytes(len, seed)` repeats every 256 seeds; one-byte compare mutants need near-matching hashes; avoid `Uint8Array.of` and typed-array `slice` in crypto.

**Leg 245 (77a), still true:** workerd runs here (SAC allowed 1.20261116.1; probe a newer one in a scratch folder first); `webSocketClose` must call `ws.close(1000)`; workers' types require `TextDecoder`'s `ignoreBOM`; a fake alarm must clear when it fires; a patch script that stops midway has written its earlier patches.

**Leg 244 (76a3), still true:** `e2e:web` has three web servers (`next start` 3101, Vite 5393, `next start` 3102 with `E2E_SAMSUNG_ENV`): **never post a Samsung purchase to 3102**; a household made by the real server leaves the TV `exempt` (redeem a pass voucher first); vendor fakes by `page.addInitScript(fn, args)`; **the next `-api` spec takes front block `10.245.x.y`.**

**Legs 243 and earlier, still true:**
- Build constants in unit tests: stub `__PLATFORM__`/`__SAMSUNG_CHECKOUT__` (`vi.stubGlobal`, then `vi.unstubAllGlobals()`).
- Code another build must drop: the flag condition with the build's literals at the call site; a package module only a lazy file uses gets its own entry and an `APP_LAZY` rule.
- Mutation: a guard another guard covers survives; a comment-only control per group; check each kill failed the intended test.
- Patch scripts: Write them into `$CLAUDE_JOB_DIR/tmp`; Write turns backslash-u escapes into raw characters.
- `sed -i` on a line holding a regex literal can match nothing silently: use Edit, check `git diff --stat`.
- `new URLSearchParams(...)` in a main-bundled TV file pulls core-js: use a regex on `location.search`.
- The auto-mode classifier refuses a live call signed with a vendor's published test keys: don't retry.
- Background CI pollers and full `pnpm test` get reaped: bounded foreground loops; units in two parts (`vitest run apps/tv --maxWorkers=3`, then `vitest run tools test packages apps/web apps/mock-provider apps/relay --maxWorkers=3`); a long mutation group in the background is fine.
- New licence.js words go in `apps/tv/src/i18n/en-licence.ts` (and `ar.ts`); Arabic TV strings hold no Latin letters.
- Pinned lists: a new `TvDefines` field reaches `tv-defines.test.ts`, `bundle.test.ts` and `tools/build/test/fixtures/app-defines.ts`; run `pnpm typecheck` after the LAST source change.
- `e2e:web` specs are listed in both Playwright configs.
- Clocks: `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- Tests: pin timeouts, caps, intervals and storage keys by value; a mutant must change what a test can see.
- Main-safe code at Chromium 68: none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, `new URLSearchParams`; no CSS `min()`/`max()` in main.js.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create, then wait ~30 s; private right after, then wait ~25 s before the next git call. A branch push alone triggers no CI (ci.yml runs on `pull_request`, dispatch and a schedule).
- **10 checks** since leg 245; the engines job is now ~12.5 min, the run ~19-20 min.
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb` (again this leg), `search-throttled`; the `tv-data-engine-extras` setBusy race; text-fit's resumed-player Back, text-fit's live-preview step, text-fit at XX:59; an artifact upload's ECONNRESET; the media job's Playwright font install and its slow ffmpeg install (30-min cap).
- A `gh` call can fail with "error connecting to api.github.com": the next loop iteration recovers.

**The shell on this PC:**
- Heavy work one at a time (never beside `verify:engines`); `--workers=2` for e2e; a Bash call is capped at 10 minutes; background shells can be reaped.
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
- **Leg 250's calls** (RELAY 77c2b's "Refined in leg 250"; ADR-017's "On Chromium 68"; reversible): the relay run lives in the vectors page (a fourth run, only with `?relay=`) and runs in CI's engines job; rooms of 25 s there; the end check allows 2 s early and 30 s late; **a retry refused with 4404 within `RELAY_ROOM_IDLE_MS` of holding the seat reads as `time`** (no wall clock).
- **Leg 249's calls** (ADR-017's "The app's side"; reversible until 78a ships): `close` terminates the worker 1 s after posting its close; a dead worker ends the session with `ended {why: 'failed'}`; `__RELAY_BASE__` a string like `__API_BASE__`; no `?relay=` parameter in the app until 78a needs one.
- **Leg 248's calls** (ADR-017's "The TV's client"): the client in data's index; T and the seat key in memory only; every open accepted at once, replacing the session; the app takes or refuses each hello; 16 unanswered at most; pacing at 80%/90%; the backoff 1–30 s (60 s after 4429); no keep-alive yet. **For 78a:** the TV can't tell the QR path from the typed path (both use T).
- **Leg 247's calls** (ADR-017's "The bodies"), **leg 246's** ("The session"), **leg 245's** (the relay's limits and codes; reversible until step 34), **leg 244's** (`e2e:web`'s second `next start`), legs 243/242 (Samsung's store) and earlier stand.
- **Omar's decisions 10 and 11 (2026-12-01)** are steps 78w and 78x.
- **For Omar (not blocking):**
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today); 2. yes, when a PIN is set.
  - **78a:** should a phone that took the QR be let in at once, or should the TV always ask?
- **Gates waiting on Omar, later:** 78w1's provider pick; 78x1's question about TVs whose platform gives no ID.
- **The store tickets** (`docs/store/payments-questions.md`) are unanswered. Samsung's has 7 questions (Q7: may our server make the CheckValue?); both have Q3 ("a licence bought elsewhere"), which gates 78w4's QR.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; steps left open for their remaining sub-steps: 69 (69g), 75 (75b), 76 (76b), 77 (77d, 77e).
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Samsung's ends with Q7; both Q3s decide whether the website QR (78w4) may show on that store. Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?". **The Samsung Partner application was due 1 Dec.**
2. **77c2b, the companion worker on a real Chromium 68 (desktop, Docker):** ADR-017's "On Chromium 68"; `pnpm build:tv`, then `pnpm verify:engines --self-test --engine chrome68` (about 13 min; the `crypto-vectors` line ends `relay 12/12 in …`). The finding: an old TV sees a room's end as a drop, now read as the room's time.
3. **77c2a, the companion worker (desktop, no UI):** ADR-017's "The app's side"; `pnpm exec vitest run apps/tv/src/data/engine-relay.test.ts test/relay-worker-bundle.test.ts` (about 10 s) and `pnpm test:relay` (about 55 s).
4. **77c1, the TV's relay client:** ADR-017's "The TV's client"; `pnpm exec vitest run packages/data/src/relay-service.test.ts`. Decide when convenient: should a phone that took the QR be let in at once, or should the TV always ask (78a)?
5. **77b2, the relay's bodies:** ADR-017's "The bodies"; `pnpm exec vitest run packages/protocol/src/relay-frames.test.ts test/relay-bodies.test.ts`.
6. **77b1, the sealed session:** ADR-017's "The session"; `pnpm exec vitest run packages/crypto/src/relay-session.test.ts`. Are six digits right for the typed-code path's number?
7. **77a, the relay:** ADR-017 and `docs/runbooks/relay.md`; `pnpm relay:dev`, then `curl -s -X POST http://127.0.0.1:8790/v1/rooms`. Are 12 h per room and one phone per room right?
8. **76a3, the Samsung store on the desktop:** `pnpm exec playwright test e2e/licence-samsung.spec.ts --headed --workers=1`; real API: `pnpm build:web`, then `pnpm e2e:web --project=tv e2e/licence-samsung-api.spec.ts --headed --workers=1`.
9. **76a2, press these keys** (`pnpm web:dev` with the local database, then `pnpm dev`): Settings › Licence › "Make a Lablo code", then reload with `&store-held=lifetime`; "Buy a licence": "Completing your purchase…", then the thanks; open it again: the offers, nothing posted.
10. **76a1 (server only):** ADR-016 §G "Built in step 76a1"; runbook web.md "Samsung's lists' CheckValues".
11. **75a2b and 75a2a:** `e2e/licence-paymentwall-api.spec.ts` and `e2e/licence-paymentwall.spec.ts`, `--headed --workers=1`; native read: the five strings after `'licence.thanks'` in `apps/tv/src/i18n/ar.ts`.
12. **75a1:** are the floors right (US$5 pass, US$15 lifetime)?
13. **74b–72c:** `--headed --workers=1` runs of the licence specs (reviewer, reinstall, buy, two-tvs, add-tv, link, seats, household, time, lock); native reads of the strings listed in earlier handovers.
14. **Decisions:** Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
15. **Earlier legs' lists:** 72b's keys; 72a–71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
16. **On the real TVs after the build-out (option C):** the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung; the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86); on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen, "Add a TV", a reinstall keeping the licence; Paymentwall's sandbox on the LG (75b) and Checkout's staging zone on the Samsung (76b); a typed Lablo code's scrypt time on each TV; the relay handshake's time (77b1) and the companion worker on each TV.
17. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings).

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets by 3 Dec (Samsung's with Q7; both Q3s gate the website QR);
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - the Vercel names `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`, `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`;
    - **a Cloudflare account for the relay (step 77):** a custom domain or route and the rate-limit namespace ids (7701 and 7702 must be unique in the account); then `wrangler deploy` from `apps/relay`, with his word; **the relay's production host then goes into `tv-defines.config.ts`'s `PRODUCTION_RELAY_BASE` (null today)**;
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
- **One hundred and four CLAUDE.md gaps wait for his word:**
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
  - **Candidate 104 (leg 250):** CLAUDE.md's `verify:engines` lines: it is a CI job (`engines (chrome68)`); it starts its own `wrangler dev` of `apps/relay` for the vectors page's relay run (`?relay=`); it never rebuilds `dist/tv-vectors` (run `pnpm build:tv` first after changing what the vectors page bundles).
