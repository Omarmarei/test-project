# Lablo IPTV: relay leg 254 opening prompt (written by leg 253, 2026-12-02)

You are leg 254 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his decisions (now 11); phases 11–19 hold steps 60–86.

## Status
- **Legs 1–252** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3, 77a, 77b1, 77b2, 77c1, 77c2a, 77c2b, 77d1, 77d2. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 860 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 253 (this one): 77e, abuse and load, refined, built, mutated and merged as `27686b3` (PR #289). 77e and its parent 77 are ticked: step 77, the relay, is done** (row 253, `eb2ddce`).
  - **Refined** (RELAY 77e's "Refined in leg 253"): one leg, not split. It rests on three probes on local workerd and two research agents on Cloudflare's docs; their quotes are in the runbook, checked by curl.
    - **Local `wrangler dev` passes a client's `cf-connecting-ip` through and keys the rate limits on it**, so a test plays many addresses: TEST-NET 192.0.2.x, 198.51.100.x, 203.0.113.x, and IPv6 2001:db8::/32.
    - **`ctx.setWebSocketAutoResponse(ping → pong)`** answers without waking the room or calling `webSocketMessage`.
    - **A socket that has sent a ping gets its close event at once.** A replacement's close took 8 ms with a ping, against 10,046 ms without; the room's end is prompt too (workerd#7566).
  - **Built:**
    - `apps/relay/src/address.ts`, `rateKey`: IPv6 counts by its /64, IPv4-mapped IPv6 as its IPv4 address, no header as `unknown`. `http.ts` keys opens and joins on it.
    - **The heartbeat:** `RELAY_PING`/`RELAY_PONG` (`'ping'`/`'pong'`) in `@lablo/protocol/relay`. The Room's constructor sets `ctx.setWebSocketAutoResponse`. **The clients don't send it yet: that is 78b** (RELAY 78b's "From 77e").
    - **`pnpm load:relay`** (`vitest.relay-load.config.ts`, `apps/relay/test/relay.load.test.ts`, `load-ledger.ts`, `global-setup.load.ts`): its own `wrangler dev` with 5 s idle. `apps/relay/test/relay-server.ts` now starts both runs' `wrangler dev`. Three tests:
      1. 100 rooms of 10 households for 10 s, with 7 flooders beside them; a ledger checks that every frame arrives once, in order, byte for byte, in its own room;
      2. the per-address limits under concurrent requests (IPv6 by /64);
      3. every room ends at the idle time, the 20 nobody joined included.
    - CI's `relay` job runs `pnpm load:relay` after `pnpm test:relay`. `changes.mjs`'s relay filter takes the new config; the root `vitest.config.ts` excludes `*.load.test.ts`.
    - test:relay's new heartbeat test sends from `192.0.2.77`, so it costs none of 127.0.0.1's 10 opens.
  - **Docs:** runbook relay.md's new "Abuse and load" section: the run and its numbers, what stops each abuse, how far the per-address limits go, blocking an address in the WAF, what abuse could cost, the heartbeat, deploys and live sockets, and what is still to check on Cloudflare. Also ADR-017's "The heartbeat" and "Abuse and load", architecture.md's "Built in step 77e", RELAY 78b's heartbeat note, and step 34's Paid-plan line.
  - **What abuse costs** (Paid plan): an awake room costs about $0.0056 an hour. One address at the limits could keep 7,200 rooms awake after 12 h, about $40 an hour (about $700 the first day). **The Free plan won't do:** one abusive socket uses its 100,000 Durable Object requests a day.
  - **Tests:**
    - New: `address.test.ts`, `worker.test.ts`, `load-ledger.test.ts`, `http.test.ts`'s IPv6 cases, test:relay's heartbeat test, `ci-changes` cases.
    - Units: apps/tv 7,190; the rest 13,308 (+14 skipped). test:relay 13/13 (~73 s). load:relay 3/3 (~30 s).
    - Typecheck, lint and rights-names green.
  - **Mutation** (`artifacts/mutate77e.py`, hand list first; groups `unit`, `ledger`, `ci`, `relay`, `load`; `patterns` checks the patterns):
    - dead code found while writing the list was removed: address.ts's no-colon shortcut and percentile's clamps;
    - unit 26/28 on the first run (two IPv4-tail cases were missing, now added), then 28/28;
    - ledger 16/16; ci 1/1; relay 2/2;
    - load 8/8, run twice. The `auto-off` mutant first failed only because the bytes flood (20 × 64 KiB, 256 KiB over the 1 MiB bucket) got through a slowed room's refill. The flood now sends 48 frames, and the mutant fails on the frames its closed sockets lose.
    - Every group's comment-only control passed.
  - **The load bound:** a key's round-trip p99 under **2,500 ms**. Five runs here gave 265 to 756 ms (the PC busy), and CI's runner gave 325 ms. The bound catches a relay that holds frames back for seconds; it isn't for tuning.
  - **Sizes:** no TV bundle changed.
  - **CI (PR #289): all 10 checks green on the first attempt** (relay 2m12s with load:relay, web 6m14s, engines 11m51s, media 14m53s, e2e 2/2 22m21s). Merged as `27686b3`; **the repo is PRIVATE again.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions" (11);
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **step 77**, now ticked (grep `77. \*\*The relay`): 77a's limits and codes, 77c's "No keep-alive" line, 77d2's "Refined in leg 252", 77e's "Refined in leg 253";
   - **step 78** (grep `78. \*\*Phone companion`): its "Refine first against" list, then **78a** (joining) and 78b's "From 77e";
   - the last progress rows (252, 253).
2. **ADR-017** ([docs/adr/ADR-017-realtime-relay.md](docs/adr/ADR-017-realtime-relay.md)): the limits and close codes, "The TV's client" (**for 78a:** the TV can't tell the QR path from the typed path; both use T), "The phone's client", "The phone page", "On Chromium 68", "The heartbeat", "Abuse and load", "Consequences".
3. **For 78a** ("Phone remote" on the TV from Settings and a colour key; a QR with the TV's key and the room; the typed code with a number to compare on both screens). Refine it first, against:
   - step 78's list: `packages/platform-api/src/index.ts:60-87` (`Intent`), `packages/ui/src/focus/navigator.ts` and `remote.ts:42`, the keyboard layouts, and the settings screens;
   - the TV's side as built: `packages/data/src/relay-service.ts` (`RelayService`), the companion worker (`apps/tv/src/data/engine-relay.ts` and its worker entry), `packages/crypto/src/relay-session.ts`;
   - the phone's side: `apps/web/src/remote/*` and its URL `/r#r=<room>&k=<T>` (`fragment.ts`);
   - the Arabic feature name «التحكم بالهاتف» (`apps/web/src/phone/catalog.ts`'s `remote.*`): the TV's strings should match;
   - **main.js is at 98% (9.8 KB left)**, so the screen belongs in a lazy file (memory iptv-store-build-test-copy, iptv-tv-bundle-polyfills); new English goes in en.ts or a lazy catalog as those memories say; Arabic in ar.ts;
   - memory iptv-player-settings-rows / iptv-settings-sources-gotchas if the entry goes into Settings; iptv-text-fit-check for the new screen (en/ar × Larger text in e2e).
   - **Open question for Omar (not blocking, already listed):** should a phone that took the QR be let in at once, or should the TV always ask? Refine with a reversible default and record it.
4. **Memory:** iptv-relay-workerd-gotchas (legs 251–253), iptv-web-backend-gotchas (leg 252), mutation-script-windows, gh-pr-checks-watch-race, iptv-repo-public-lablo, iptv-ci-media-ffmpeg-apt, iptv-rights-names-rule, iptv-ui-test-gotchas, iptv-text-fit-check, iptv-store-build-test-copy, iptv-tv-bundle-polyfills, use-write-tool-for-doc-batches, bg-watcher-memory-reap.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -5` shows this handover's commit, `eb2ddce` (the RELAY tick and row 253), `27686b3` (PR #289's merge = origin/main), `e698d91`, `d1e0c4c`;
   - `origin/relay/iptv-20261101-214120` is this handover's commit (pushed at the end of leg 253);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 78a, joining:**
   - refine first: write what you decide into RELAY 78a (split it into 78a1/78a2 if it won't fit one leg: e.g. the QR and screen first, the typed code second);
   - tests first; mutation of new logic, with the hand list first;
   - a text-fit pass for the new screen, and its e2e in en and ar;
   - `pnpm build:tv` and the size budgets (main 500, lazy 200, workers 150 KB);
   - docs: ADR-017 or a new section, architecture.md, the relevant runbook.
4. **Then step 78b** (the remote pad; the clients' heartbeat from 77e) if 78a was small. It almost certainly isn't.
5. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - Scan `27686b3..HEAD` for secrets. Run `vitest run test/rights-names.test.ts` after `git add`. Make the repo public, wait ~30 s (`timeout 32 tail -f /dev/null`), push, `gh pr create --body-file`.
   - Wait ~25 s and **confirm 10 checks** (`gh pr checks N`).
   - Wait in bounded foreground loops (this leg: `for i in $(seq 1 12); do out=$(gh pr checks N --repo Omarmarei/Lablo --json name,bucket --jq '…group_by…'); case "$out" in *fail*) break;; *pending*) timeout 45 tail -f /dev/null;; *) break;; esac; done`, three rounds).
   - **Green:** `gh pr merge N --merge`, then make it private at once.
   - **Red:** wait for the whole run to end, then read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`).
     - A known flake: `gh run rerun <run> --failed` while the repo is still public.
     - A real failure: make it private first, fix, then public again before the push.
   - Then wait ~25 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, `eb2ddce`, `27686b3` (= origin/main), `e698d91`, `d1e0c4c`, `b2723ab`, `59b06c7`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched. A leg's shell may start there, or reset to it mid-leg: use absolute worktree paths.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`. No Cloudflare account exists; the relay runs only under `wrangler dev`.
- **The relay run:** session 253 of cap 400.
- **Gitignored but present:**
  - `node_modules` (wrangler 4.163.0, workerd 1.20261116.1; Playwright 1.64.1 with Chromium, WebKit and Firefox), `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*` (the Chromium 68 snapshot in `.cache/engines`);
  - `apps/web/.next` (leg 252's clean build; no web code changed since);
  - `dist/` from leg 250's `build:tv` (no TV code changed since);
  - `artifacts/`:
    - `mutate77e.py`, `mutate77e-out/`, `mutate77e-{unit,unit2,ledger,ci,relay,load,load2}.log`;
    - `load77e-{1..6}.log`, `relay77e-1.log`, `relay77e-final.log`, `units77e-{tv,rest}.log`, `typecheck77e.log`, `lint77e.log`, `build-relay77e.log`;
    - earlier legs' files.
- **Scratch (job dir, may be gone):** `refine77e.py`, `docs77e.py`, `quotes77e.py` (curl check of the runbook's Cloudflare quotes), `killcheck.py`, `one-autooff.py` (a one-mutant runner with a `DEBUG` trace), `pr77e.md`, `tick77e.py`, the probe files.
- **Docker:** `lablo-web-postgres-1` is up. No `wrangler dev`, workerd, `next start` or engine container is left running (ports 8790, 3101, 3102 and 5393 are free).

## Verified vs not
- **Verified:**
  - 77e: CI 10/10 (PR #289) with load:relay on CI's runner; mutation 55/55 after the fixes; local gates; six local load runs;
  - 77d2, 77d1, 77c2b, 77c2a, 77c1, 77b2, 77b1, 77a, 76a3, 76a2, 76a1, 75a2b, 75a2a, 75a1, 74b, 74a3, 74a2, 74a1, 73c, 73b2b2, 73b2b1 and 73b2a: CI each (PRs #288–#267) and mutation.
- **Not verified:**
  - **anything on Cloudflare itself** (no account until step 34): its close timing, whether a ping makes its closes prompt as on local workerd, the rate-limit binding's per-location counts, real latencies, the WAF block, the `cf-connecting-ip` it sends (Pseudo IPv4 must be off);
  - **the heartbeat from a browser or Chromium 68** (the clients send it in 78b);
  - **`/r` on a real phone** (only Playwright's Pixel 7 profile in Chromium), and over a public relay (`wss://`, step 34);
  - **a real phone scanning a QR** (78a makes it);
  - **the session's speed on a 2020 Samsung** (four X25519 per handshake in tweetnacl's JavaScript; 11 ms on the desktop's Chromium 68);
  - **the Samsung store on any TV** (76b needs Partner status, the DPI portal and the Samsung). Open questions: does Samsung accept a server-made CheckValue (ticket Q7); `getSystemConfig`'s country format; page numbers as numbers; the real `payDetail` shape; whether `buyItem` needs `sso.partner`;
  - **a Samsung purchase against the real server**; **Paymentwall's real SDK anywhere** (75b);
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: `exempt`);
  - the Buy screen and vouchers on a real TV; licence.js from the store build in a browser;
  - two real TVs linking each other; the link from a real phone;
  - **earlier legs' lists, on the real TVs:**
    - licence.js's words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch;
    - the lock card, the webOS Back from it, and "Watch" from My teams under the lock;
    - the native read of the Arabic strings;
    - the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks;
    - the webOS `settings.query` group;
    - the licence worker and the companion worker on a real TV.
  - **Earlier legs' lists, off the TVs:** prayer times against an authority's table; Ramadan 1448's dates; the CLI against a real Neon database.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg (77e; memory iptv-relay-workerd-gotchas has a leg 253 line):**
- **Playing many addresses locally:** send `cf-connecting-ip` from the Node client (`new WebSocket(url, { headers })` / `fetch` headers). Use TEST-NET and 2001:db8:: values only (publish-safe). A test in test:relay that sends its own address leaves 127.0.0.1's 10 opens alone.
- **A pinged socket closes promptly on local workerd.** 78b's clients should ping right after joining; then re-probe 77c2b's Chromium 68 1006-at-exp rule.
- **`pnpm load:relay`** runs its own `wrangler dev` (free ports via `relay-server.ts`); it isn't in the root `pnpm test` (excluded by `*.load.test.ts`). Run it alone: each run has its own process, so the limits don't clash, but beside test:relay or e2e:web its timings suffer.
- **A flood in a test must beat its bucket by far.** 256 KiB over a 1 MiB bucket is 1 s of refill; a slowed room let it through.
- **Trace an odd kill.** When a mutant fails at an unexpected line, rerun it alone with a `DEBUG` `setTimeout` trace of the relevant state (scratch `one-autooff.py`): this leg it found the flood-margin fragility.
- **Timing bounds:** this PC's numbers swing 3× when other sessions are busy; CI's runner matched the PC's quiet runs. Set bounds for "held for seconds", not for tuning.
- The shell's cwd reset to the main checkout mid-leg again: absolute paths.

**Leg 252 (77d2), still true:**
- **e2e:web starts four servers** (3101, Vite 5393, 3102, `wrangler dev` 8790). A running `pnpm relay:dev` on 8790 fails the whole run: stop it first. The remote spec opens 4 rooms, so run that project at most twice a minute.
- **"The TV away" in e2e:** hold `RelayService`'s first retry timer (`set` returns a held handle while `ms === RELAY_RETRY_MS[0]`); `back()` fires it.
- **A build value shared by a page and its CSP:** next.config's `env` is inlined at build, and `headers()` runs at build. One function feeds both (`buildRelayOrigin(process.env)`).
- **An argument is evaluated before the call throws:** `relay.join({seat: seats.seatFor(room)})` stored a seat even when join threw.
- **Mutation:** a Read of the source during a run shows a mutant; judge it only after DONE. Rerun the whole group after fixing a survivor. Page mutants cost a build plus the e2e (~55 s each); run them last, then `pnpm build:web` again.
- `sed` on `changes.mjs`'s regex line silently did nothing: patch with Python and check `git diff --stat`.

**Leg 251 (77d1), still true:**
- Phone browsers keep the relay's close codes (Chromium 156's 4001/4000 arrive 2 s late).
- **Chromium's Local Network Access:** a socket to 127.0.0.1 from a non-loopback page fails with 1006. A tsx `page.evaluate(fn)` needs `window.__name` first.
- **test:relay's opens from 127.0.0.1: 2 + 1 + 1 + 6 = 10, still FULL.** A new test there sends its own `cf-connecting-ip` (as 77e's heartbeat test does).
- An unresolved-promise mutant costs 30 s per test: use race helpers.
- crypto's `fromBase64Url` is strict; `startRelaySession` throws RangeError on a bad key.

**Leg 250 (77c2b), still true:**
- Chromium 68 reports a room's end on local workerd as 1006 at exp + 2 s (without a ping).
- `verify:engines` never rebuilds `dist/tv-vectors` (`pnpm build:tv` first). It starts its own `wrangler dev` (4 opens; ~12-13 min).
- The probe template is `artifacts/probe77c2b/run68.ts`.
- A mutation group named like a subcommand shadows it.

**Legs 248–249, still true:**
- A bundled worker in a `vm` realm needs Node's socket buffers copied.
- A room id in tests is a real 16-byte base64url (`'R'.repeat(21) + 'A'`).
- `RpcClient.close()` hides a dead worker's error.
- **main.js is at 98% (9.8 KB left)**: 78a's screen belongs in a lazy file.
- Cast `WebSocket` to `RelaySocket`/`PhoneSocket`.
- With fake timers, rounding a wait down loops forever.
- esbuild probe: `node node_modules/.pnpm/esbuild@0.28.2/node_modules/esbuild/bin/esbuild <entry> --bundle --minify --format=iife --target=chrome68`.

**Legs 247 and earlier, still true:**
- **Tests and lists:**
  - `test/rights-names.test.ts` scans tracked files only (run it after `git add`).
  - A new schema module stays out of protocol's index.
  - Build constants in unit tests: `vi.stubGlobal`, then `vi.unstubAllGlobals()`.
  - Pinned lists: a new `TvDefines` field reaches `tv-defines.test.ts`, `bundle.test.ts` and `tools/build/test/fixtures/app-defines.ts`.
  - `e2e:web` specs are listed in both Playwright configs.
- **Mutation:** a comment-only control per group; check that each kill failed the intended test.
- **Patch scripts:**
  - Write them into `$CLAUDE_JOB_DIR/tmp`. Write turns backslash-u escapes into raw characters.
  - A bash heredoc turns `\\n` into a newline in a Python patch.
- **e2e:web's 3102 server:** never post a Samsung purchase there. The next `-api` spec takes front block `10.245.x.y`.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, `new URLSearchParams`; no CSS `min()`/`max()` in main.js.
- **Background work:** CI pollers and full `pnpm test` get reaped, so use bounded foreground loops. Run the units in two parts: `vitest run apps/tv --maxWorkers=3`, then `vitest run tools test packages apps/web apps/mock-provider apps/relay --maxWorkers=3`.

**CI and GitHub:**
- **Visibility:**
  - The repo is PRIVATE except during CI.
  - Make it public before a push to an open PR, a rerun or a PR create, then wait ~30 s.
  - Make it private right after, then wait ~20-25 s before the next git call.
  - A branch push alone triggers no CI.
- **10 checks**; a run takes ~19-23 min (e2e 2/2 is the longest: 22m21s this leg). The relay job now runs load:relay too (2m12s).
- **Known flakes:**
  - `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`;
  - the `tv-data-engine-extras` setBusy race;
  - text-fit's resumed-player Back, its live-preview step, and text-fit at XX:59;
  - an artifact upload's ECONNRESET;
  - the media job's font install and its ffmpeg install.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes.
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (and `WRANGLER_SEND_METRICS=false` for wrangler runs).
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`). There is no prettier in the repo (eslint only).

## Working rules
- **Git:** never call EnterWorktree; use `git -C "<wt>"` and absolute paths. Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Publish-safe repo:**
  - no secrets, TV binaries, certificates, addresses or personal data (test addresses: TEST-NET and 2001:db8:: only);
  - env names only, and made-up test secrets;
  - no team, league or broadcaster names (the rights-names test);
  - vendors' SDKs and their test keys never go in the repo;
  - **Samsung's DPI security key never goes in the TV app or the repo**.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34.
  - Each of these needs Omar's one-word OK: a deploy, a production migration, a store submission, a bucket setting, **a Cloudflare account action or `wrangler deploy`**, a production data write.
  - A local dev migration or `wrangler dev` is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).
- **Peer sessions** may relay Omar's decisions (memory relay-peer-session-decisions): verify their claims in the code, make them RELAY steps, reply to the `from=` address only when asked or on a conflict.

## Open decisions and gates
- **New from leg 253, for Omar before step 34's deploy (not blocking; RELAY 77e, runbook relay.md "What abuse could cost"):** the relay's cost guard.
  1. a strict cap on live rooms per address, kept by a Durable Object per address (about one more request per open; a carrier NAT sharing one address could meet the cap);
  2. billing notifications and blocking by hand in the WAF only;
  3. shorter rooms (12 h → 3 h), which cut the worst case by 4.
  - And: **the Workers Paid plan** (US$5 a month) is needed at step 34; the Free plan is one abusive socket away from an outage.
- **Leg 253's calls** (RELAY 77e; ADR-017's "The heartbeat" and "Abuse and load"; reversible until step 34): IPv6 limits by /64; the relay-level text heartbeat answered by the runtime; no per-room block (blocking is by address in the WAF); the load bound 2,500 ms.
- **Leg 252's calls** (RELAY 77d2's "Refined in leg 252"; ADR-017's "The phone page"; reversible until 78a ships):
  - the fragment stays in the address bar;
  - a seat key per room in `localStorage`: 12 h, at most 16 rooms, dropped at `time`/`gone`/`taken`/`refused`;
  - "Use it here" after `replaced`, "Try again" after `declined`, "Reload" after `version`, nothing after the others;
  - a new QR in the same tab reloads the page;
  - the relay's origin is a build value;
  - the Arabic name «التحكم بالهاتف».
- **Leg 251's calls** (ADR-017's "The phone's client"): a taken session is kept across reconnects; lost requests are never resent; the answer time limit is 15 s; the phone mirrors the TV's pacing, waits and 4404 rule.
- **Leg 250's calls** (ADR-017's "On Chromium 68"): the relay runs in the vectors page and in CI's engines job; a retry refused with 4404 within `RELAY_ROOM_IDLE_MS` reads as `time`.
- **Leg 249's calls** (ADR-017's "The app's side"): `close` terminates the worker 1 s after posting; a dead worker ends with `failed`; `__RELAY_BASE__`.
- **Leg 248's calls** (ADR-017's "The TV's client"). **For 78a:** the TV can't tell the QR path from the typed path (both use T).
- **Earlier legs' calls stand:** leg 247 ("The bodies"), 246 ("The session"), 245 (the relay's limits and codes; reversible until step 34), 244 (e2e:web's second `next start`), 243/242 (Samsung's store) and earlier.
- **Omar's decisions 10 and 11 (2026-12-01)** are steps 78w and 78x.
- **For Omar (not blocking):**
  - **The relay's cost guard** (1, 2 or 3 above).
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today); 2. yes, when a PIN is set.
  - **78a:** should a phone that took the QR be let in at once, or should the TV always ask?
- **Gates waiting on Omar, later:** 78w1's provider pick; 78x1's question about TVs whose platform gives no ID.
- **The store tickets** (`docs/store/payments-questions.md`) are unanswered:
  - Samsung's has 7 questions (Q7: may our server make the CheckValue?);
  - both have Q3 ("a licence bought elsewhere"), which gates 78w4's QR.
- **Bookkeeping left as found:**
  - RELAY's parent lines 69c and 69e are unticked though their sub-steps are done;
  - steps left open for their remaining sub-steps: 69 (69g), 75 (75b), 76 (76b).
- **Later fixes without a step:**
  - a reference check on the connection page (step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping;
  - back-to-back outages (Samsung);
  - the extras test's real timers;
  - text-fit's XX:59 trap;
  - the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`).
   - Samsung's ends with Q7; both Q3s decide whether the website QR (78w4) may show on that store.
   - Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?".
   - **The Samsung Partner application was due 1 Dec.**
2. **77e, abuse and load (desktop, no UI):**
   1. Read runbook `docs/runbooks/relay.md`, "Abuse and load": the numbers, "What abuse could cost", "Blocking an address", "Still to check on Cloudflare".
   2. `pnpm load:relay` (about 30 s; it picks free ports, so a running `pnpm relay:dev` can stay). The `load:` line prints the latencies; three tests pass.
   3. `pnpm test:relay` (about 75 s): the heartbeat test is "answers the heartbeat itself…".
   4. Decide the relay's cost guard (1, 2 or 3) before step 34.
3. **77d2, the remote page `/r`. Press these (desktop):**
   1. `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts --project=remote --headed --workers=1`. About 1 min; stop `pnpm relay:dev` first. A phone-sized Chromium opens and plays the five tests. Watch for:
      - "Waiting for your TV", then the six digits as "123 456", then "Connected";
      - "Your TV isn't connected" and back;
      - the TV's goodbye;
      - the switch to «التحكم بالهاتف» keeping the room;
      - a second tab showing "Use it here";
      - an old link and broken links;
      - the room's end;
      - in Arabic: the TV's refusal with «حاول مرة أخرى», a reload keeping the seat, and another phone told it's taken.
   2. Or open the screenshots: `artifacts/screenshots/remote-*.png`, or PR #288's `phone-screenshots` artifact on GitHub.
   3. A native read of the Arabic `remote.*` strings in `apps/web/src/phone/catalog.ts`.
   4. Decision when convenient: is 12 h the right life for a phone's seat key, and «التحكم بالهاتف» the right name?
4. **77d1, the phone's relay client (desktop, no UI):** ADR-017's "The phone's client"; `pnpm exec vitest run apps/web/test/phone-relay.test.ts test/phone-relay-tv.test.ts` and `pnpm test:relay`. Is 15 s the right wait for a TV's answer?
5. **77c2b, the companion worker on a real Chromium 68 (desktop, Docker):** `pnpm build:tv`, then `pnpm verify:engines --self-test --engine chrome68` (about 13 min; the `crypto-vectors` line ends `relay 12/12 in …`).
6. **77c2a, 77c1, 77b2, 77b1:**
   - `pnpm exec vitest run apps/tv/src/data/engine-relay.test.ts test/relay-worker-bundle.test.ts`;
   - `pnpm exec vitest run packages/data/src/relay-service.test.ts`;
   - `pnpm exec vitest run packages/protocol/src/relay-frames.test.ts test/relay-bodies.test.ts`;
   - `pnpm exec vitest run packages/crypto/src/relay-session.test.ts`.
   - Are six digits right for the typed-code path?
7. **77a, the relay:** ADR-017 and `docs/runbooks/relay.md`; `pnpm relay:dev`, then `curl -s -X POST http://127.0.0.1:8790/v1/rooms`. Are 12 h per room and one phone per room right?
8. **76a3, the Samsung store on the desktop:**
   - `pnpm exec playwright test e2e/licence-samsung.spec.ts --headed --workers=1`;
   - against the real API: `pnpm build:web`, then `pnpm e2e:web --project=tv e2e/licence-samsung-api.spec.ts --headed --workers=1`.
9. **76a2, press these keys** (`pnpm web:dev` with the local database, then `pnpm dev`):
   - Settings › Licence › "Make a Lablo code", then reload with `&store-held=lifetime`;
   - "Buy a licence": "Completing your purchase…", then the thanks;
   - open it again: the offers, nothing posted.
10. **76a1 (server only):** ADR-016 §G "Built in step 76a1"; runbook web.md "Samsung's lists' CheckValues".
11. **75a2b and 75a2a:** `e2e/licence-paymentwall-api.spec.ts` and `e2e/licence-paymentwall.spec.ts`, `--headed --workers=1`; a native read of the five strings after `'licence.thanks'` in `apps/tv/src/i18n/ar.ts`.
12. **75a1:** are the floors right (US$5 pass, US$15 lifetime)?
13. **74b–72c:** `--headed --workers=1` runs of the licence specs (reviewer, reinstall, buy, two-tvs, add-tv, link, seats, household, time, lock); native reads of the strings listed in earlier handovers.
14. **Decisions:** the relay's cost guard (1, 2 or 3); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
15. **Earlier legs' lists:** 72b's keys; 72a–71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
16. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen, "Add a TV", a reinstall keeping the licence;
    - Paymentwall's sandbox on the LG (75b) and Checkout's staging zone on the Samsung (76b);
    - a typed Lablo code's scrypt time on each TV;
    - the relay handshake's time (77b1) and the companion worker on each TV.
17. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings).

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets by 3 Dec (Samsung's with Q7; both Q3s gate the website QR);
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - **the Vercel names:**
      - `DATABASE_URL`;
      - `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`;
      - `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`;
      - `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`;
      - `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`;
      - `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`;
      - **`LABLO_RELAY_ORIGIN`** (77d2): the relay's https origin, a build value. The Vercel build fails without it.
    - **a Cloudflare account for the relay (step 77):**
      - **the Workers Paid plan** (US$5 a month; 77e), billing notifications, and "Pseudo IPv4" off on the relay's zone;
      - the relay's cost guard as he decides it (77e's options 1–3);
      - a custom domain or route (`workers_dev: false`), and the rate-limit namespace ids (7701 and 7702 must be unique in the account);
      - then `wrangler deploy` from `apps/relay`, with his word;
      - **the relay's production host then goes into `tv-defines.config.ts`'s `PRODUCTION_RELAY_BASE` (null today) and Vercel's `LABLO_RELAY_ORIGIN`**.
    - **Paymentwall's setup:**
      - the pingback URL `https://<domain>/v1/licence/paymentwall`, signature version 3;
      - the products `LABLO_PASS_1Y` and `LABLO_LIFETIME`, with prices per region;
      - the custom pingback parameter `REVENUE_PAYMENT`;
      - Evaluation Mode for the sandbox;
      - the same public project key in `tv-defines.config.ts`'s `PAYMENTWALL_PROJECT_KEY`.
    - **the production config's `licence.tokenKeys` = `LABLO_LICENCE_KEY`'s public key.**
    - He puts the values in Vercel and in a file outside the repo himself (never `apps/web/.env`).
  - **When Samsung answers Q1 (Checkout for this seller):** `SAMSUNG_CHECKOUT` in `tv-defines.config.ts` turns on.
- **At the LG TV:** turn on Dev Mode's "Remain Session". **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:**
  - the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy (the Buy screen says "a refund within 14 days"), the DMCA agent;
  - a household's data deletion (licence.md case 6);
  - **the consent screen's new line (decision 11): refusing the TV's ID means no free trial, in en and ar;**
  - **the website sale (decision 10): the web checkout's terms and the paid codes;**
  - the privacy text must name:
    - funnel telemetry (with the trial's start and the lock);
    - the chosen city;
    - the licence's per-TV id and its consent wording;
    - on the LG, Paymentwall's own payment screens and script;
    - **the relay (Cloudflare): it sees addresses for rate limits (IPv6 counted by its /64) and sealed frames only; the phone page keeps a random seat key per room in the browser's storage for 12 h (77d2).**
  - Also to cover: ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **One hundred and seven CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidates 88–93** (legs 233–238): `git show 110bee7:HANDOVER.md` (grep "Candidate").
  - **Candidates 94–99** (legs 239–244): `git show 511accf:HANDOVER.md` (grep "Candidate").
  - **Candidates 100–104** (legs 245–250): `git show f045eb8:HANDOVER.md` (grep "Candidate").
  - **Candidate 105 (leg 251):** CLAUDE.md's apps/web lines gain `src/remote/`; Definition of done: `pnpm test:relay` green after changes to `apps/web/src/remote/` too; test:relay's opens are 2 + 1 + 1 + 6 = 10 of 10.
  - **Candidate 106 (leg 252):**
    - CLAUDE.md's apps/web lines: `src/remote/` holds the `/r` page's modules, and `socket.ts` is the only file allowed `WebSocket`;
    - `LABLO_RELAY_ORIGIN` is a build value: `/r`'s `connect-src` and the page read it;
    - `pnpm e2e:web` starts `wrangler dev` on 8790: stop `pnpm relay:dev` first.
  - **Candidate 107 (leg 253):**
    - Definition of done for `apps/relay/`: `pnpm test:relay` **and `pnpm load:relay`** green;
    - test addresses in relay tests are TEST-NET or 2001:db8:: only, sent as `cf-connecting-ip`; a new test:relay test sends its own address instead of using 127.0.0.1's 10 opens.
