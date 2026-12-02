# Lablo IPTV: relay leg 252 opening prompt (written by leg 251, 2026-12-02)

You are leg 252 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his decisions (now 11); phases 11–19 hold steps 60–86.

## Status
- **Legs 1–250** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3, 77a, 77b1, 77b2, 77c1, 77c2a, 77c2b. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 840 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 251 (this one): 77d refined and split into 77d1 and 77d2; 77d1 built, mutated and merged as `e7bdef9` (PR #287).** Step 77 stays open for 77d2 and 77e.
  - **Refined** (RELAY 77d's "Refined in leg 251", under `- [ ] 77d.`): 77d1 the client (browser-agnostic logic), 77d2 the `/r` page around it. The refinement holds 77d2's plan too (see "Next steps").
  - **Probe** (`artifacts/probe77d1/closes.mts`, gitignored; Playwright 1.64.1's Chromium 156, WebKit 2370, Firefox 157 against `wrangler dev`): all three report the relay's codes, clean; 4409/4404 at once; 4001/4000 at once in WebKit and Firefox (14–71 ms), **2.0 s late in Chromium**; the page's own 1000 at once. **Chromium's Local Network Access** refuses a socket to 127.0.0.1 from `about:blank` (1006 at once): 77d2's e2e must serve the page from a loopback origin.
  - **Built** (ADR-017's new "The phone's client (step 77d1)"; architecture.md §3.5 "Built in step 77d1"; docs/runbooks/relay.md): **`apps/web/src/remote/phone-relay.ts`**: `PhoneRelay` (`join({base, room, key, seat, lang})`, `request(body)`, `close()`; events `link {connected, tv}`, `hello {sas, lang}`, `taken {sas}`, `field`, `ended {why}`), `newPhoneSeatKey()`, the constants (`PHONE_PACE_FRAMES`/`BYTES`, `PHONE_RETRY_MS`, `PHONE_TOO_MANY_RETRY_MS`, `PHONE_CONNECT_TIMEOUT_MS`, `PHONE_PENDING_MAX` 16, `PHONE_ANSWER_TIMEOUT_MS` 15000), `REAL_PHONE_TIMERS`, the types `PhoneSocket`, `PhoneTimers`, `PhoneJoin`, `PhoneRequest`, `PhoneOutcome`, `PhoneEndReason`, `PhoneRelayEvents`. Protocol and crypto only; the socket and timers come in as functions, so **no `WebSocket` global and no lint exception yet**; nothing in the web app imports it yet.
    - **Its rules:** the open waits for the relay's notice that the TV is there; the accept must open under this open; the TV's hello must be at most `RELAY_BODY_VERSION` (else `version`); the phone's hello carries `v`, `lang`, `np`; the TV's ack → `taken`, an ack with `why` → `declined`; requests numbered and sealed, one answer of the right kind, local failures `busy` (a second page, 16 waiting), `offline`, `lost`, `timeout`, `ended`, never resent; `field` and `bye` unasked; the TV's pacing margins, waits and 4404 rule; **a taken session is kept across either side's reconnect** (ADR-017's "a re-join" narrowed); a handshake not yet taken starts again with a new open; ends `time`, `gone`, `taken`, `replaced`, `refused`, `declined`, `bye`, `version`; `close()` sends a bye once the hello went.
    - **test:relay's opens:** `apps/relay/test/relay.relay.test.ts` folded its first test's room into its third, so the count is **2 + 1 + 1 + 6 = 10** before the 429 test (still FULL).
    - **CI:** `changes.mjs`'s RELAY filter takes `apps/web/src/remote/`.
  - **Tests:** `apps/web/test/phone-relay.test.ts` 55 (fake socket and timers, the TV played by hand with crypto's `acceptRelaySession`); `test/phone-relay-tv.test.ts` 12 (beside data's real `RelayService` over an in-memory relay; the constants held to data's); `test/phone-relay.relay.test.ts` 1 in `pnpm test:relay` (8.1 s). Units: apps/tv 7,190; the rest 13,145 (+14 skipped). `test:relay` 12/12 in 66 s. Typecheck, lint, rights-names green.
  - **Mutation** `artifacts/mutate77d1.py` (groups `client`, `ci`; `patterns` checks the patterns): 99/104 on the first run; two tests added (text before `http` in the origin; an answer matched to its own request), the redundant canonical-key check removed (`fromBase64Url` is strict; `j/key-null` added): **102/104, two named equivalents**; CI filter 1/1. Writing the list first added thirteen cases.
  - **Sizes:** no TV bundle changed.
  - **CI (PR #287): all 10 checks green on the first attempt** (engines 13m03s, media 14m41s, e2e 2/2 18m01s, relay 1m43s). Merged as `e7bdef9`; **the repo is PRIVATE again.** RELAY ticked 77d1 with row 251 (`31bf747`).

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions" (11); the "Standard done" block (phase 11) with its "No TV checks for now" line; **step 77d** (grep `77d. \*\*The phone`): its "Refined in leg 251" (the probe, 77d1's design, **77d2's plan**), the ticked 77d1, then 77d2 and 77e; 78 and 78a (78a makes the QR that 77d2's page reads); the last progress rows (250, 251).
2. **ADR-017** ([docs/adr/ADR-017-realtime-relay.md](docs/adr/ADR-017-realtime-relay.md)): **"The phone's client"**, "The TV's client", "On Chromium 68", "The bodies", "The session", the close codes, "Consequences" (the phone page's `connect-src` on `/r` only, local workerd's close timing).
3. **For 77d2** (refine against when building; the refinement's plan is a starting point):
   - `apps/web/src/remote/phone-relay.ts` (the client the page drives) and its tests;
   - apps/web's `src/phone/*` (`PhonePage.tsx`, `api.ts`, `code.ts`, `lang.ts`, `catalog.ts`): the pairing phone page's layout, en/ar strings and fragment handling; `src/app/p/page.tsx`, `src/app/layout.tsx`;
   - `next.config.ts` (`phoneCsp`, `pageHeaders`, `buildR2Origin`: the model for `relayCsp` and `LABLO_RELAY_ORIGIN`);
   - `eslint.config.js` (the no-outbound block, `FETCH_ALLOWED_RULES`, the entry points): the one socket file's `WebSocket` exception and its test;
   - `playwright.web.config.ts` (e2e:web's servers; a `wrangler dev` as a fourth, on a loopback origin), `tools/engines/src/relay-server.ts` (how a test starts `wrangler dev`), `apps/relay/test/global-setup.relay.ts`;
   - `docs/runbooks/web.md` and `relay.md`.
4. **Memory:** iptv-relay-workerd-gotchas (leg 251 line), iptv-web-backend-gotchas, iptv-legal-and-web-test-gotchas, iptv-pairing-test-gotchas, iptv-ui-test-gotchas, iptv-zod-protocol-gotchas, iptv-crypto-gotchas (leg 251), mutation-script-windows (leg 251), gh-pr-checks-watch-race, iptv-repo-public-lablo, iptv-ci-media-ffmpeg-apt, iptv-rights-names-rule, use-write-tool-for-doc-batches.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -5` shows this handover's commit, `31bf747` (RELAY tick 77d1, row 251), `e7bdef9` (PR #287's merge = origin/main), `0c133cb`, `a0aaddd`;
   - `origin/relay/iptv-20261101-214120` is this handover's commit or `0c133cb`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 77d2, the `/r` page** (Standard done: write what building changes into RELAY 77d2). The refinement's plan, not law:
   - `/r#r=<room>&k=<T>` (78a's QR makes it; the server never sees the fragment); the seat key in `localStorage` per room (a reload or rescan gets its seat back; another phone gets `taken`), dropped at the room's end;
   - the states in en and ar: connecting, waiting for the TV, the six digits, connected, each end (`time`, `gone`, `taken`, `replaced`, `refused`, `declined`, `bye`, `version`); `pagehide` closes;
   - CSP `connect-src` with the relay's origin on `/r` only (`relayCsp`, beside `phoneCsp`); the relay's origin a build value like R2's (`LABLO_RELAY_ORIGIN`, dev default `http://127.0.0.1:8790`, required on Vercel; step 34 sets it), read by `next.config.ts` and the page;
   - one socket file allowed `WebSocket` (the lint exception, scoped to that file, with its test);
   - e2e:web with `wrangler dev` as a fourth web server on a loopback origin, the TV played by `DataEngine.relay()` in the TV's dev app or a Node TV (`RelayService` + Node's WebSocket); `wrangler dev` there has its own 10 opens a minute (a separate process from test:relay's).
   - Split it if it won't fit one leg (e.g. the page and its states first, the e2e second). Tests first; mutation of new logic with the hand list first. UI work: drive the page in Playwright (and say what Omar could click).
4. **Then 77e** (abuse and load, a runbook), then 78a.
5. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - Scan `e7bdef9..HEAD` for secrets; run `vitest run test/rights-names.test.ts` after `git add`; make the repo public; wait ~30 s (`timeout 30 tail -f /dev/null`); push; `gh pr create`.
   - Wait ~25 s and **confirm 10 checks** (`gh pr checks N`).
   - Wait in bounded foreground loops (this leg: `end=$((SECONDS+570)); while …; timeout 30 tail -f /dev/null; done`); treat `cancel` as an end too.
   - **Green:** `gh pr merge N --merge`, then make it private at once.
   - **Red:** wait for the whole run to end, read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`). A known flake gets `gh run rerun <run> --failed` while still public. A real failure: private first, fix, then public again before the push.
   - Then wait ~25 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, `31bf747`, `e7bdef9` (= origin/main), `0c133cb`, `a0aaddd`, `f045eb8`, `54d4a0c`, `8e7752e`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched. A leg's shell may start there (this leg's cwd was reset to it mid-leg): use absolute worktree paths.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`. No Cloudflare account exists; the relay runs only under `wrangler dev`.
- **The relay run:** session 251 of cap 400.
- **Gitignored but present:**
  - `node_modules` (wrangler 4.163.0, workerd 1.20261116.1; Playwright 1.64.1 with Chromium, WebKit and Firefox), `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*` (the Chromium 68 snapshot in `.cache/engines`);
  - `dist/` from leg 250's `build:tv` (this leg changed no TV code);
  - `artifacts/`: `mutate77d1.py`, `mutate77d1-out/`, `mutate77d1-{client,ci}.log`, `typecheck77d1.log`, `lint77d1.log`, `units77d1-{tv,rest}.log`, `testrelay77d1.log`, `probe77d1/closes.mts`, plus earlier legs' files.
- **Scratch (job dir, may be gone):** `runbook77d1.py`, `mut77d1fix.py`, `mut77d1fix2.py`, `arch77d1.py`, `tick77d1.py`, `memory251.py`.
- **Docker:** `lablo-web-postgres-1` is up; no engine container or workerd process left running.

## Verified vs not
- **Verified:**
  - 77d1, by CI 10/10 (PR #287), `test:relay` against `wrangler dev` with the TV's real client, mutation 102/104, local gates;
  - 77c2b, 77c2a, 77c1, 77b2, 77b1, 77a, 76a3, 76a2, 76a1, 75a2b, 75a2a, 75a1, 74b, 74a3, 74a2, 74a1, 73c, 73b2b2, 73b2b1 and 73b2a, by CI each (PRs #286–#267) and mutation.
- **Not verified:**
  - **The phone's client in a browser** (only Node's WebSocket and fakes so far; the probe used plain sockets): 77d2's e2e;
  - **the `/r` page** (77d2), a real phone scanning a QR (78a);
  - **Cloudflare's own close timing** (no account until step 34): whether it closes the connection within 2 s (step 77e);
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
**This leg (77d1; memory iptv-relay-workerd-gotchas, mutation-script-windows, iptv-crypto-gotchas, each with a leg 251 line):**
- **Phone browsers keep the relay's close codes** (Chromium 156's 4001/4000 2 s late); the 4404-after-held rule stays for old ones.
- **Chromium's Local Network Access:** a socket to 127.0.0.1 from a non-loopback page (even `about:blank`) fails 1006 at once. Probes: `page.goto(base + '/v1/health')` first. A tsx script's `page.evaluate(fn)` needs `await page.evaluate('window.__name = (f) => f')` first (keepNames).
- **test:relay's opens: 2 + 1 + 1 + 6 = 10, still FULL**; a new relay test file must share a room or move the 429 test. The run is ~66 s.
- **Mutation:** an unresolved-promise mutant costs vitest's 30 s timeout per test (a group can hit the 240 s kill): await through a `Promise.race` helper (`settled()`). Never edit or typecheck the mutated file while a group runs (its `finally` restores the original over your edit).
- **crypto:** `fromBase64Url` is strict (no padding, no unused bits), `startRelaySession` throws RangeError on a wrong-length or low-order key, a start's `accept()` opens once.
- A formatter rewrites files after Write/Edit sometimes ("changed on disk"): re-read before an Edit anchored on reformatted lines.
- **The shell's cwd can reset to the main checkout mid-leg:** keep every command on absolute worktree paths.

**Leg 250 (77c2b), still true:** Chromium 68 reports a room's end on local workerd as 1006 at exp + 2 s (the TV's service maps the retry's 4404 to `time`); `verify:engines` never rebuilds `dist/tv-vectors` (`pnpm build:tv` first); it starts its own `wrangler dev` (4 room opens; ~12-13 min); the Chromium 68 probe template is `artifacts/probe77c2b/run68.ts`; a mutation group named like a subcommand shadows it (the subcommand is `patterns`); a bash heredoc turns `\\n` into a newline in a Python patch (Write the patch); CI media: rerun only after the whole run ends.

**Leg 249 (77c2a), still true:** a bundled worker in a `vm` realm needs Node's socket buffers copied into the realm's own (`instanceof ArrayBuffer`); a room id in tests is a real 16-byte base64url (`'R'.repeat(21) + 'A'`); RpcClient's events type is a `type` alias; `RpcClient.close()` replaces a dead worker's error with "RPC client closed"; rerun the mutation control after each new assertion; **main.js is at 98% (9.8 KB left)**: 78a's screen belongs in a lazy file.

**Leg 248 (77c1), still true:** a client-side `ws.close()` completes promptly; cast `WebSocket` to `RelaySocket`/`PhoneSocket`; with fake timers, rounding a wait down loops forever; esbuild probe: `node node_modules/.pnpm/esbuild@0.28.2/node_modules/esbuild/bin/esbuild <entry> --bundle --minify --format=iife --target=chrome68`; CI flake: text-fit's "the live list's preview ended by itself".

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
- **10 checks** since leg 245; the run ~18-20 min (e2e 2/2 is the longest).
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`; the `tv-data-engine-extras` setBusy race; text-fit's resumed-player Back, text-fit's live-preview step, text-fit at XX:59; an artifact upload's ECONNRESET; the media job's Playwright font install and its slow ffmpeg install (30-min cap).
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
- **Leg 251's calls** (RELAY 77d's "Refined in leg 251"; ADR-017's "The phone's client"; reversible until 77d2/78a ship): the phone keeps a taken session across reconnects (no new open; ADR-017's "a re-join" narrowed); lost requests are never resent (a key could press twice); the answer time limit 15 s; the phone mirrors the TV's pacing, waits and 4404 rule; the client takes its socket as a function (the lint exception waits for 77d2's socket file).
- **Leg 250's calls** (ADR-017's "On Chromium 68"): the relay run in the vectors page and CI's engines job; a retry refused with 4404 within `RELAY_ROOM_IDLE_MS` of holding the seat reads as `time` (no wall clock).
- **Leg 249's calls** (ADR-017's "The app's side"): `close` terminates the worker 1 s after posting its close; a dead worker ends the session with `ended {why: 'failed'}`; `__RELAY_BASE__` a string like `__API_BASE__`.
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
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; steps left open for their remaining sub-steps: 69 (69g), 75 (75b), 76 (76b), 77 (77d2, 77e), 77d (77d2).
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Samsung's ends with Q7; both Q3s decide whether the website QR (78w4) may show on that store. Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?". **The Samsung Partner application was due 1 Dec.**
2. **77d1, the phone's relay client (desktop, no UI yet):** ADR-017's "The phone's client"; `pnpm exec vitest run apps/web/test/phone-relay.test.ts test/phone-relay-tv.test.ts` (about 2 s) and `pnpm test:relay` (about 66 s; its phone test joins a real TV client's room under `wrangler dev`). Decision when convenient: is 15 s the right wait for a TV's answer before the phone says it timed out?
3. **77c2b, the companion worker on a real Chromium 68 (desktop, Docker):** ADR-017's "On Chromium 68"; `pnpm build:tv`, then `pnpm verify:engines --self-test --engine chrome68` (about 13 min; the `crypto-vectors` line ends `relay 12/12 in …`).
4. **77c2a, the companion worker (desktop, no UI):** ADR-017's "The app's side"; `pnpm exec vitest run apps/tv/src/data/engine-relay.test.ts test/relay-worker-bundle.test.ts` (about 10 s).
5. **77c1, the TV's relay client:** ADR-017's "The TV's client"; `pnpm exec vitest run packages/data/src/relay-service.test.ts`. Decide when convenient: should a phone that took the QR be let in at once, or should the TV always ask (78a)?
6. **77b2, the relay's bodies:** ADR-017's "The bodies"; `pnpm exec vitest run packages/protocol/src/relay-frames.test.ts test/relay-bodies.test.ts`.
7. **77b1, the sealed session:** ADR-017's "The session"; `pnpm exec vitest run packages/crypto/src/relay-session.test.ts`. Are six digits right for the typed-code path's number?
8. **77a, the relay:** ADR-017 and `docs/runbooks/relay.md`; `pnpm relay:dev`, then `curl -s -X POST http://127.0.0.1:8790/v1/rooms`. Are 12 h per room and one phone per room right?
9. **76a3, the Samsung store on the desktop:** `pnpm exec playwright test e2e/licence-samsung.spec.ts --headed --workers=1`; real API: `pnpm build:web`, then `pnpm e2e:web --project=tv e2e/licence-samsung-api.spec.ts --headed --workers=1`.
10. **76a2, press these keys** (`pnpm web:dev` with the local database, then `pnpm dev`): Settings › Licence › "Make a Lablo code", then reload with `&store-held=lifetime`; "Buy a licence": "Completing your purchase…", then the thanks; open it again: the offers, nothing posted.
11. **76a1 (server only):** ADR-016 §G "Built in step 76a1"; runbook web.md "Samsung's lists' CheckValues".
12. **75a2b and 75a2a:** `e2e/licence-paymentwall-api.spec.ts` and `e2e/licence-paymentwall.spec.ts`, `--headed --workers=1`; native read: the five strings after `'licence.thanks'` in `apps/tv/src/i18n/ar.ts`.
13. **75a1:** are the floors right (US$5 pass, US$15 lifetime)?
14. **74b–72c:** `--headed --workers=1` runs of the licence specs (reviewer, reinstall, buy, two-tvs, add-tv, link, seats, household, time, lock); native reads of the strings listed in earlier handovers.
15. **Decisions:** Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
16. **Earlier legs' lists:** 72b's keys; 72a–71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
17. **On the real TVs after the build-out (option C):** the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung; the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86); on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen, "Add a TV", a reinstall keeping the licence; Paymentwall's sandbox on the LG (75b) and Checkout's staging zone on the Samsung (76b); a typed Lablo code's scrypt time on each TV; the relay handshake's time (77b1) and the companion worker on each TV.
18. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings).

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets by 3 Dec (Samsung's with Q7; both Q3s gate the website QR);
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - the Vercel names `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`, `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY` (and, from 77d2, the relay's origin for the phone page, likely `LABLO_RELAY_ORIGIN`);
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
  - the privacy text must name: funnel telemetry (with the trial's start and the lock); the chosen city; the licence's per-TV id and its consent wording; on the LG, Paymentwall's own payment screens and script; **the relay (Cloudflare): it sees addresses for rate limits and sealed frames only; the phone page keeps a seat key per room in the browser (77d2).**
  - Also to cover: ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **One hundred and five CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidates 88–93** (legs 233–238): `git show 110bee7:HANDOVER.md` (grep "Candidate").
  - **Candidates 94–99** (legs 239–244): `git show 511accf:HANDOVER.md` (grep "Candidate").
  - **Candidates 100–104** (legs 245–250): `git show f045eb8:HANDOVER.md` (grep "Candidate").
  - **Candidate 105 (leg 251):** CLAUDE.md's apps/web lines gain `src/remote/` (the phone's relay client: protocol and crypto only, no `WebSocket` global; 77d2's socket file gets the only lint exception); Definition of done: `pnpm test:relay` green after changes to `apps/web/src/remote/` too (CI's relay filter takes it); test:relay's opens are 2 + 1 + 1 + 6 = 10 of 10.
