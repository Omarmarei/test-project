# Lablo IPTV: relay leg 257 opening prompt (written by leg 256, 2026-12-02)

You are leg 257 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his decisions (**13**); phases 11–19 hold steps 60–86 (plus 78w, 78x and 78y).

## Status
- **Legs 1–255** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3, 77 (the relay, all of it), 78a1 (the TV's "Phone remote" with the QR, PR #290) and 78a2a (the typed code's server registry and `/r`'s field, PR #291). Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 880 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 256 (this one): 78a2b refined, built, mutated and merged as `45c3a22` (PR #292). 78a2b, 78a2 and the parent 78a are ticked** (row 256, `d1a1209`). **78b, the remote pad, is next.**
  - **Refined** (RELAY 78a2b's "Refined in leg 256"): one leg, one PR. T2 is made and registered in the companion worker. Each open gets two accepts, and `via` comes from the first sealed frame. Our server has no renewal route, so the TV asks for a new code every 9 minutes. A typed code's phone gets "Allow" / "Don't allow" ("Don't allow" opens a new room, Back closes it). A T2 hello on a room already allowed asks again; with the screen closed the question waits. Later idea for 78h: hand T to an allowed phone.
  - **Built (RELAY 78a2b's "Built in leg 256"; architecture.md "Built in step 78a2b"; ADR-017's "Two keys", "The typed code" and "The question"):**
    - **The worker** (`packages/data/src/relay-service.ts`): `code(api)` (makes T2 at the room's first call and keeps it per room; `POST <api>/v1/remote` with a text body `{"room","tvPk"}`; answers `RelayCodeResult`: `{ok, code, exp}` or `failure` and `retryMs`), the RPC handler `code`, `RelayKey` (`'qr' | 'code'`), T2's accept sent after T's, `sealed` trying T's session and then T2's (the first frame that opens decides `via`, and the other session is dropped), and `hello {session, sas, lang, via}`.
    - **Main:** `RelaySession.code(api)` in `apps/tv/src/data/engine.ts`. `CompanionOptions.api` (`configRequest.base`) replaces `page`, so the QR's page is `api + '/r'`.
    - **remote.js:** `companion.ts` (`REMOTE_CODE_RENEW_MS` 540000, pinned to `REMOTE_CODE_TTL_MS - 60000`; `REMOTE_CODE_RETRY_MS` 60000; `remoteAddress`; the views `code.typed` and `allow {sas}`; the actions `allow` and `refuse`; `codeSeq` drops late code answers; a question is forgotten on its phone's `left` and on the room's end; Allow's take counts only for its own question; `up` is per room). `RemoteScreen.tsx`: the address and the code (pairing's `groupedCode`, `pair.open`, `pair.enter`) and the question (`groupedSas`; test ids `remote-address`, `remote-code`, `remote-ask`, `remote-sas`; the root's `data-code` and `data-sas`).
    - **Words:** `remote.allowTitle`, `remote.allowBody`, `remote.allow`, `remote.refuse` in `en-remote.ts` and `ar.ts`.
    - **Tests:** 20 for the worker's typed code, 3 in `test/phone-relay-tv.test.ts` (with the phone page's real client), the engine's, 21 more in `companion.test.ts`, 2 more views in `remote-screen.test.ts`; `via: 'qr'` pins in the relay suites and `apps/tv/src/vectors/relay-check.ts`. The e2e `phone-remote-api.spec.ts` gained a typed test per locale (room opens from `203.0.113.x`). Totals: `pnpm test` 13,504 (+14 skipped), test:relay 13/13, the tv project's phone-remote-api 4/4.
    - **Mutation** (`artifacts/mutate78a2b.py`, hand list first): **84/85** (data 26/26, companion 40/41, screen 15/15, e2e 3/3), each group's control passing. `c/left-up` is unobservable (a `left` comes over the TV's link, or just before `ended`). The first runs found a vacuous accept-order check and three missing companion tests; all are fixed.
    - **Sizes:** main.js unchanged (491.2 KB on Tizen, 479.1 on webOS); remote.js 11.5 → 13.8 KB of 200; the relay worker 112.6 → 113.9 KB of 150.
    - **Docs:** ADR-017 (the client's calls and events, "Two keys", "The typed code", "The question", views, sizes, tests); architecture.md "Built in step 78a2b"; runbook web.md (the TV now registers codes; "Try the TV's side by hand" steps 7 and 8).
    - **CI (PR #292):** all 10 green on the first run (relay 2m04s, web 6m49s, engines 12m58s, e2e 2/2 17m55s, media 27m30s). Merged as `45c3a22`; **the repo is PRIVATE again.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions" (13);
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **step 78** (grep `78. \*\*Phone companion`): its "Refine first against" list (Intents in `packages/platform-api/src/index.ts:60-87`, `packages/ui/src/focus/navigator.ts` and `remote.ts:42`, ...); 78a's "Refined in leg 254" (how the companion takes phones and refuses every request until 78b); 78a2b's "Refined/Built in leg 256"; **78b** with its "From 77e" (the heartbeat: both clients ping after joining and every 30 s, a pong missing after 10 s means a dead link; re-probe Chromium 68's 1006 at a room's end and simplify 77c2b's `lost` rule if the 4000 comes through);
   - the last progress rows (255, 256).
2. **ADR-017** ([docs/adr/ADR-017-realtime-relay.md](docs/adr/ADR-017-realtime-relay.md)): "The session", the bodies (the `key` request: `{k:'key', n, key}` over `RELAY_KEYS`; `ack` reasons), "The TV's client" (requests, `answer`, `busy`, pacing), "The phone's client", "The phone page", **"The heartbeat"**, "The TV's screen" (every request refused until 78b).
3. **For 78b** (refine first; write the decisions into RELAY 78b; split it if it won't fit one leg, e.g. 78b1 the TV's side and the heartbeat, 78b2 the phone's pad and the latency harness):
   - `packages/protocol/src/relay-frames.ts` (`RELAY_KEYS`, the key body, `readPhoneBody`) against platform-api's `Intent` list;
   - the TV's key path: `packages/ui/src/focus/navigator.ts` (`handle`), `remote.ts:42`, LiveApp/live-state intents (the yellow key, channel up/down, numbers), the player's play/pause, and `apps/tv/src/data/engine.ts`'s "remote keys mark the UI busy" (`setBusy`);
   - `apps/tv/src/remote/companion.ts`'s request listener (answers `refused` today) and `RelayService`'s request handling (`busy` past 16, one answer per request);
   - the phone side: `apps/web/src/remote/` (`phone-relay.ts`, `state.ts`, `RemotePage.tsx`'s connected view) for the pad;
   - the heartbeat: `RELAY_PING`/`RELAY_PONG` in `@lablo/protocol/relay`, both clients' sockets, and Chromium 68's close behaviour (memory iptv-relay-workerd-gotchas, leg 250);
   - "a latency harness on the desktop": what it measures (key press on the page → TV's handling), where it runs (test:relay's `wrangler dev`, or e2e:web).
4. **Memory:** iptv-relay-workerd-gotchas (leg 256: all TEST-NET blocks taken), iptv-web-backend-gotchas, iptv-pairing-test-gotchas, iptv-crypto-gotchas (leg 256), mutation-script-windows, gh-pr-checks-watch-race (leg 256), iptv-repo-public-lablo, iptv-ci-media-ffmpeg-apt, iptv-rights-names-rule, iptv-ui-test-gotchas (leg 256), iptv-text-fit-check, iptv-i18n-on-demand, iptv-store-build-test-copy, iptv-tv-bundle-polyfills, iptv-old-engine-walk, use-write-tool-for-doc-batches, bg-watcher-memory-reap, relay-peer-session-decisions.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -6` shows this handover's commit, `d1a1209` (the RELAY tick and row 256), `45c3a22` (PR #292's merge = origin/main), `9d12e6e`, `152b4ec`, `f2bc2bc`;
   - `origin/relay/iptv-20261101-214120` is this handover's commit (pushed at the end of leg 256);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 78b, the remote pad:**
   - refine first, against "Read first" 3. Decide and write into RELAY 78b: which `RELAY_KEYS` map to which Intents and where the TV injects them (the navigator as if from the remote, so screens need no change); what the TV answers per key (`ack`, `busy`, refused under the lock or a PIN screen?); keys while the TV's screen shows the phone remote's own question; the heartbeat in both clients; the latency harness; the phone's pad layout (RTL: arrows stay physical);
   - split if needed; tests first; mutation with the hand list first (`artifacts/mutate78a2b.py` is the newest template: groups, controls, `-g typed.code`-style space-free filters);
   - e2e in en and ar (the tv project's `phone-remote-api.spec.ts` drives a real `/r`; the remote project's `remote-page-api.spec.ts` plays the TV with data's `RelayService`); text-fit of the pad at 412 and 320 px; the TV's views if any change;
   - `pnpm build:tv` and the budgets (main 500, lazy 200, workers 150 KB): **main.js has 8.8 KB left**, remote.js 13.8 of 200, the relay worker 113.9 of 150;
   - if the heartbeat touches the TV's worker, re-run `pnpm build:tv` then `pnpm verify:engines --self-test --engine chrome68` (about 13 min) for 77c2b's `lost` rule;
   - docs: ADR-017, architecture.md, runbook web.md (the pad by hand), relay.md if the heartbeat changes it.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - **Before pushing, eslint every file edited since the last full lint.**
   - Scan `45c3a22..HEAD`'s added lines for secrets (keys, tokens, emails, addresses other than TEST-NET/127.0.0.1/2001:db8::). Run `vitest run test/rights-names.test.ts` after `git add`. Make the repo public, wait ~30 s (`timeout 30 tail -f /dev/null`), push, `gh pr create --body-file`.
   - Wait ~25 s and **confirm 10 checks** (`gh pr checks N`).
   - Poll in bounded foreground loops through gh's JSON (**never `grep -P`**): `for i in $(seq 1 9); do pend=$(gh pr checks N -R Omarmarei/Lablo --json bucket --jq '[.[]|select(.bucket=="pending")]|length'); fail=$(gh pr checks N -R Omarmarei/Lablo --json bucket --jq '[.[]|select(.bucket=="fail" or .bucket=="cancel")]|length'); if [ "$fail" != "0" ] || [ "$pend" = "0" ]; then break; fi; timeout 58 tail -f /dev/null; done` (three calls for a full run; up to ~28 min). If pending reads 1 just as the last check turns green, recheck the full list and `mergeStateStatus`.
   - **Green:** `gh pr merge N --merge`, then make it private at once (check `gh run list --status in_progress` is empty).
   - **Red:** read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`). A known flake: `gh run rerun <run> --failed` while the repo is still public. A real failure: fix, push (a new push cancels the old run).
   - Then wait ~20 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, `d1a1209`, `45c3a22` (= origin/main), `9d12e6e`, `152b4ec`, `f2bc2bc`, `cfadecd`, `71984e4`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched (its `.wrangler/` is untracked: not ours to touch). A leg's shell may start there, or reset to it mid-leg: use absolute worktree paths.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261202120000_remote_codes` (test-only). No Cloudflare account exists; the relay runs only under `wrangler dev`.
- **The relay run:** session 256 of cap 400.
- **Gitignored but present:**
  - `node_modules` (wrangler 4.163.0, workerd 1.20261116.1; Playwright 1.64.1), `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*` (the Chromium 68 snapshot in `.cache/engines`);
  - `apps/web/.next` (leg 255's build; no web code changed in leg 256);
  - `dist/` from leg 256's `build:tv` (78a2b's code);
  - `artifacts/`: `mutate78a2b.py` and `mutate78a2b-out/`, `screenshots/phone-remote-*.png` (now with the typed and question views), `mutate78a2a.py`, `mutate78a1.py`, earlier legs' files.
- **Scratch (job dir, may be gone):** `docs78a2b.py`, `relay78a2b.py`, `pr78a2b.md`, `unit256.txt`, the earlier patch scripts (`comp78a2b.py`, `comptest78a2b.py`, `screen78a2b.py`).
- **Docker:** `lablo-web-postgres-1` is up. No `wrangler dev`, workerd, `next start`, Vite or engine container is left running (ports 8790, 3100, 3101, 3102, 5393 free).

## Verified vs not
- **Verified:**
  - 78a2b: CI 10/10 (PR #292); mutation 84/85 with passing controls (one named unobservable); local gates (typecheck, eslint on every changed file, `pnpm test` 13,504, test:relay 13/13, phone-remote-api 4/4 in the tv project, build:tv budgets);
  - 78a2a, 78a1, 77e–77a, 76a3–73b2a: CI each (PRs #291–#267) and mutation.
- **Not verified:**
  - **the typed code with a real TV and a real phone** (the e2e uses the TV's dev app in Chromium and a phone-sized page); over a public relay (`wss://`, step 34);
  - **the phone remote's screen on Chromium 68 and on the real TVs** (option C): remote.js's load, the companion worker's T2 and `code` call (`verify:engines` wasn't re-run this leg: the worker's change is a second accept and a POST with a text body, both already used on 68), the yellow key on both remotes;
  - **anything on Cloudflare itself** (no account until step 34): close timing, the ping's effect, the binding's per-location counts, real latencies, the WAF block, the `cf-connecting-ip` it sends, the spending limit's behaviour;
  - **the heartbeat from a browser or Chromium 68** (78b);
  - **the session's speed on a 2020 Samsung** (now up to six X25519 per handshake with T2's accept, in tweetnacl's JavaScript);
  - **the Samsung store on any TV** (76b needs Partner status, the DPI portal and the Samsung). Open questions: does Samsung accept a server-made CheckValue (ticket Q7); `getSystemConfig`'s country format; page numbers as numbers; the real `payDetail` shape; whether `buyItem` needs `sso.partner`;
  - **a Samsung purchase against the real server**; **Paymentwall's real SDK anywhere** (75b);
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: `exempt`);
  - the Buy screen and vouchers on a real TV; licence.js and remote.js from the store build in a browser;
  - two real TVs linking each other; the link from a real phone;
  - **earlier legs' lists, on the real TVs:** licence.js's words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch; the lock card, the webOS Back from it, and "Watch" from My teams under the lock; the native read of the Arabic strings (now with `remote.allow*`/`remote.refuse`); the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks; the webOS `settings.query` group; the licence worker and the companion worker on a real TV;
  - **earlier legs' lists, off the TVs:** prayer times against an authority's table; Ramadan 1448's dates; the CLI against a real Neon database.
- **Migrations and deploys:** none in production. Definition of Done items 3–4 are N/A until step 34: `20261202120000_remote_codes` joins the first production `prisma migrate deploy` there, with Omar's word.

## Gotchas and lessons (still true)
**This leg (78a2b; memory iptv-crypto-gotchas, gh-pr-checks-watch-race, iptv-ui-test-gotchas and iptv-relay-workerd-gotchas have leg 256 lines):**
- **An accept is bound to its open's ephemeral key:** "a fresh `startRelaySession(T)` can't open this accept" holds for any frame, so it proves nothing. To test which key an accept is under, give two phones the same open (`Phone(key, { pair, reveal })`) and offer each the frame. A phone's `accept` is one-shot after a success.
- **Pairing's `pair__steps` is `flex: 1`:** a short body wrapped in it pushes the buttons to the screen's foot. Give a borrowed body its own wrapper. The e2e screenshots showed it; text-fit didn't.
- **All three TEST-NET blocks are taken for e2e:web room opens** (`192.0.2.x` phone-remote-api QR, `198.51.100.x` remote-page-api typed, `203.0.113.x` phone-remote-api typed). A fourth spec uses `2001:db8::` (a /64 per run: IPv6 counts by its /64).
- **No outer `timeout` around a mutation script** (memory says so; this leg slipped once, harmlessly): size groups to fit 10 minutes instead (data 4 s a mutant, companion and screen 2 s, the e2e's typed tests 23–36 s with `-g typed.code`).
- **`pnpm test` as one run** finished in the background this leg (13,504 in under 10 minutes) without being reaped; if it is reaped, split it as below.
- **CI's media job took 27m30s** this time: allow ~28 min for a full run.
- **A guard kept only for TypeScript's narrowing** (askCode's `shown.kind !== 'code'`, backToCode's `qrShown === null`) is a named equivalent in the mutation list, not a survivor to chase.

**Leg 255 (78a2a), still true:**
- **Python `subprocess` with `['cmd', '/c', '... -g "typed code"']`:** the inner quotes become `\"`, which cmd doesn't read ("No tests found"; every mutant "dies", the control too). Use a space-free pattern (`-g typed.code`), and read the control's verdict first.
- **`grep -P` fails in this Git Bash**: poll CI through gh's `--json bucket --jq`.
- **Web mutants via `build:web` took 25–35 s each** (Next's build cache). Still rebuild after the group.
- **A Node-side POST to the web server keys its rate limit on `x-forwarded-for`**, the relay's opens on `cf-connecting-ip`.
- **Bare `/r` is no longer "bad":** a spec expecting the broken-link view must give a broken fragment.
- **A bash heredoc holding a Python patch** failed ("unexpected EOF"): Write the script into the job dir, run it with `python -X utf8`.

**Leg 254 (78a1), still true:**
- **The TV's relay calls in e2e:** `page.route(REMOTE_RELAY_ORIGIN + '/v1/rooms')` catches the companion worker's POST; `route.continue` with `cf-connecting-ip: <TEST-NET>` gives it its own open limit; `route.fulfill` 429/503 needs `Access-Control-Allow-Origin: *`.
- **Rooms of 30 s in e2e:web:** finish a room's phone flow in ~25 s; check a room's end on a fresh room.
- **A lazy file's loading screen** shows in e2e only with its first load held (route `/src/remote/remote.ts`, 2 s).
- **Text-fit of a screen without lists:** toggle `<html data-large-text="on">` directly.
- **`ENGLISH` has three parts:** a test that loads only licence.js expects `{...EN, ...EN_LICENCE}`. New remote words go in `en-remote.ts` and `ar.ts`.
- **`Navigator` has no `batch` in its interface:** cast for a test of one key's batch.
- **eslint after late edits:** CI's lint once caught an import made type-only by a test edit after the local full lint.
- **e2e mutants on the TV's dev app need no build** (Vite serves the sources).

**Leg 253 (77e), still true:**
- Local `wrangler dev` passes `cf-connecting-ip` through and keys the limits on it: TEST-NET and 2001:db8:: values only. test:relay's opens from 127.0.0.1 are 2 + 1 + 1 + 6 = 10, FULL: a new test there sends its own address.
- A pinged socket closes promptly on local workerd; 78b's clients ping after joining.
- `pnpm load:relay` runs its own `wrangler dev`; run it alone. A flood in a test must beat its bucket by far.
- Timing bounds: "held for seconds", not tuning (this PC swings 3×).

**Leg 252 (77d2), still true:**
- **e2e:web starts four servers** (3101, Vite 5393, 3102, `wrangler dev` 8790). A running `pnpm relay:dev` on 8790 fails the whole run: stop it first. Run the remote project at most twice a minute.
- "The TV away" in e2e: hold `RelayService`'s first retry timer.
- A build value shared by a page and its CSP: one function feeds both (`buildRelayOrigin(process.env)`).
- Mutation: a Read of the source during a run shows a mutant; judge only after DONE; rerun the whole group after fixing a survivor. Web page mutants cost a `build:web`: run them last, then build again.
- `sed` on `changes.mjs`'s regex line silently did nothing: patch with Edit or Python and check `git diff --stat`.

**Legs 248–251, still true:**
- Phone browsers keep the relay's close codes (Chromium's arrive 2 s late). Chromium's Local Network Access: a socket to 127.0.0.1 from a non-loopback page fails with 1006.
- Chromium 68 reports a room's end on local workerd as 1006 at exp + 2 s (without a ping).
- `verify:engines` never rebuilds `dist/tv-vectors` (`pnpm build:tv` first); it starts its own `wrangler dev`.
- A room id in tests is a real 16-byte base64url (`'R'.repeat(21) + 'A'`); T is 43 characters.
- An unresolved-promise mutant costs 30 s per test: use race helpers.
- esbuild probe: `node node_modules/.pnpm/esbuild@0.28.2/node_modules/esbuild/bin/esbuild <entry> --bundle --minify --format=iife --target=chrome68`.

**Legs 247 and earlier, still true:**
- **Tests and lists:**
  - `test/rights-names.test.ts` scans tracked files only (run it after `git add`).
  - A new schema module stays out of protocol's index.
  - Build constants in unit tests: `vi.stubGlobal`, then `vi.unstubAllGlobals()`.
  - Pinned lists: a new `TvDefines` field reaches `tv-defines.test.ts`, `bundle.test.ts` and `tools/build/test/fixtures/app-defines.ts`; a new Settings row reaches `SETTINGS_ITEMS`' pins in guides-state.test.ts and parental-view.test.ts's window offsets.
  - A new relay event field reaches the hello pins in `test/*.relay.test.ts`, `test/relay-worker-bundle.test.ts` and `apps/tv/src/vectors/relay-check.ts` (leg 256's `via`).
  - `e2e:web` specs are listed in both Playwright configs (and `changes.mjs` with a `ci-changes` case). A new file under `apps/web/` or `packages/protocol/` needs no `changes.mjs` edit.
- **Mutation:** a comment-only control per group; check that each kill failed the intended test (grep `×` lines in the output).
- **Patch scripts:** write them into `$CLAUDE_JOB_DIR/tmp` with the Write tool. Write turns backslash-u escapes into raw characters; a bash heredoc turns `\\n` into a newline.
- **e2e:web's 3102 server:** never post a Samsung purchase there. The front blocks 10.245–10.254 are all in use: a new `-api` spec reuses a block in a range no other spec uses at the same worker index (e.g. `10.244.x.y`).
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, `new URLSearchParams`; no CSS `min()`/`max()` in main.js.
- **Background work:** CI pollers can get reaped, so use bounded foreground loops. If a full `pnpm test` is reaped, run it in two parts: `vitest run apps/tv --maxWorkers=3`, then `vitest run tools test packages apps/web apps/mock-provider apps/relay --maxWorkers=3`; then `pnpm test:web`.

**CI and GitHub:**
- **Visibility:** the repo is PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Make it private right after, then wait ~20 s before the next git call. A branch push alone triggers no CI.
- **10 checks**; a run takes ~17–28 min (media the longest).
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`; the `tv-data-engine-extras` setBusy race; text-fit's resumed-player Back, its live-preview step, and text-fit at XX:59; an artifact upload's ECONNRESET; the media job's font install and its ffmpeg install.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes.
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (and `WRANGLER_SEND_METRICS=false` for wrangler runs).
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`), no `rev`, no `grep -P`. There is no prettier in the repo (eslint only).

## Working rules
- **Git:** never call EnterWorktree; use `git -C "<wt>"` and absolute paths. Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` (or `-F <file>`) with the session's attribution lines. Never a bare `git stash`.
- **Publish-safe repo:** no secrets, TV binaries, certificates, addresses or personal data (test addresses: TEST-NET and 2001:db8:: only); env names only, and made-up test secrets; no team, league or broadcaster names (the rights-names test); vendors' SDKs and their test keys never go in the repo; **Samsung's DPI security key never goes in the TV app or the repo**.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each of these needs Omar's one-word OK: a deploy, a production migration, a store submission, a bucket setting, **a Cloudflare account action or `wrangler deploy`**, a production data write. A local dev migration or `wrangler dev` is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).
- **Peer sessions** may relay Omar's decisions (memory relay-peer-session-decisions): verify their claims in the code, make them RELAY steps, reply to the `from=` address only when asked or on a conflict.

## Open decisions and gates
- **Leg 256's calls** (RELAY 78a2b's "Refined/Built in leg 256"; ADR-017's "Two keys", "The typed code", "The question"; reversible until 78 ships):
  - T2 made and registered in the companion worker; two accepts per open (T's first); the first sealed frame decides the key;
  - a new code 9 minutes after each (no renewal route); a failed code retried after `Retry-After` or a minute; the TV's clock never compared with `exp`;
  - "Allow" first and focused; "Don't allow" opens a new room; Back refuses and closes the room; a T2 phone on an allowed room is asked again; with the screen closed the question waits; a QR's phone is still taken at once.
- **For 78b to decide (not Omar's):** the key map and where keys enter the TV; answers per key; keys while a PIN or lock screen shows; the heartbeat's place in both clients; the latency harness.
- **Leg 255's calls:** a `RemoteCode` table of its own; a code lives 10 minutes and can be read again within them; limits 20 codes made and 30 reads per 10 min per address; bare `/r` shows the field; **78y3's cap: 50 live rooms per address** (Omar said "generous, more than 20"; he can name another number).
- **Leg 254's calls** (RELAY 78a's "Refined in leg 254"): the yellow key opens the phone remote; the Settings row after "Language"; "Done"/Back on an untaken room closes it; a taken phone stays for the app's life; every request refused until 78b.
- **Legs 253–245's calls** (ADR-017) and earlier legs' calls stand. **Omar's decisions 10–13** are steps 78w, 78x, 78y1–78y3 and step 34's cost guard.
- **Gates waiting on Omar, later:** 78w1's provider pick; 78x1's question about TVs whose platform gives no ID; step 34 (accounts and keys, every deploy and production migration).
- **The store tickets** (`docs/store/payments-questions.md`) are unanswered: Samsung's has 7 questions (Q7: may our server make the CheckValue?); both have Q3 ("a licence bought elsewhere"), which gates 78w4's QR.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; steps left open for their remaining sub-steps: 69 (69g), 75 (75b), 76 (76b), 78 (78b–78h, 78w, 78x, 78y).
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`).
   - Samsung's ends with Q7; both Q3s decide whether the website QR (78w4) may show on that store.
   - Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?".
   - **The Samsung Partner application was due 1 Dec.**
2. **78a2b, the typed code on the TV (desktop):**
   1. Quickest: `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts -g typed.code --headed --workers=1` (stop `pnpm relay:dev` first; about 40 s; needs a `pnpm build:web` if `apps/web/.next` is gone). Or open `artifacts/screenshots/phone-remote-<en|ar>-typed-*.png` and `-allow-*.png`.
   2. By hand: runbook web.md, "Try the TV's side by hand", steps 7 and 8 (the code under the QR, typed on `/r`, "Allow"; then "Don't allow" on a second window).
   3. A native read of the new Arabic strings in `apps/tv/src/i18n/ar.ts`: `remote.allowTitle` «هل تسمح لهذا الهاتف؟», `remote.allowBody`, `remote.allow` «سماح», `remote.refuse` «عدم السماح».
   4. Is a new code every 9 minutes (a code lives 10) right, and should a phone that "Allow" let in be remembered so its page's reloads aren't asked again (the 78h idea)?
3. **78a2a, the typed code on `/r` (desktop):** `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts --project=remote -g typed.code --headed --workers=1`, or the screenshots `artifacts/screenshots/remote-code-*.png`; runbook web.md, "The remote page" › "The typed code" › "See it"; a native read of `apps/web/src/phone/catalog.ts`'s `remote.badAction`, `remote.codeTitle`, `remote.codeBody`, `remote.codeContinue`. If 50 live rooms per address (78y3) isn't the number you want, say which.
4. **78a1, the TV's "Phone remote":** `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts --headed --workers=1` (about 2 min), or `artifacts/screenshots/phone-remote-*.png`; runbook web.md, "Try the TV's side by hand" steps 1–6; a native read of `remote.*` and `settings.remote*` in `ar.ts`.
5. **77e, abuse and load (desktop, no UI):** runbook `docs/runbooks/relay.md`, "Abuse and load"; `pnpm load:relay` (about 30 s); `pnpm test:relay` (about 75 s).
6. **77d2, the remote page `/r`:** `pnpm exec playwright test -c playwright.web.config.ts --project=remote --headed --workers=1` after `pnpm build:web` (about 1 min), or `artifacts/screenshots/remote-*.png`. Is 12 h the right life for a phone's seat key?
7. **77d1, 77c2b, 77c2a, 77c1, 77b2, 77b1, 77a:** the unit commands in earlier handovers (`git show 9dd3dde:HANDOVER.md`, "Checks for Omar" 4–7); `pnpm verify:engines --self-test --engine chrome68` after `pnpm build:tv` (about 13 min). Are 15 s (a TV's answer), six digits (the typed path), 12 h per room and one phone per room right?
8. **76a3–72c:** as listed in `git show 9dd3dde:HANDOVER.md` ("Checks for Omar" 8–13).
9. **Earlier legs' lists:** 72b's keys; 72a–71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
10. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen, "Add a TV", a reinstall keeping the licence;
    - **the phone remote: the yellow key on each remote, the QR scanned by a real phone across the room, the typed code typed on a real phone and "Allow" on the TV, the companion worker**;
    - Paymentwall's sandbox on the LG (75b) and Checkout's staging zone on the Samsung (76b);
    - a typed Lablo code's scrypt time on each TV; the relay handshake's time (77b1, now with T2's accept) on each TV.
11. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings).

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets by 3 Dec (Samsung's with Q7; both Q3s gate the website QR);
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - **Vercel: confirm the plan on Vercel's own pricing and terms pages first** (decision 13: Hobby is for personal, non-commercial use; likely Pro, about US$20 a month).
    - **the Vercel names:** `DATABASE_URL`; `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`; `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`; `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`; `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`; `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`; **`LABLO_RELAY_ORIGIN`** (77d2: the relay's https origin, a build value; the Vercel build fails without it).
    - **a Cloudflare account for the relay (step 77):** **the Workers Paid plan** (US$5 a month), billing notifications, **a spending limit of US$15 a month above the included usage** (decision 13), and "Pseudo IPv4" off on the relay's zone; **step 78y3's cost guard (50 live rooms per address) merged before the first deploy** (decision 12); a custom domain or route (`workers_dev: false`), and the rate-limit namespace ids (7701 and 7702 must be unique in the account); then `wrangler deploy` from `apps/relay`, with his word; **the relay's production host then goes into `tv-defines.config.ts`'s `PRODUCTION_RELAY_BASE` (null today: the store build's phone remote points at the dev relay until then) and Vercel's `LABLO_RELAY_ORIGIN`**.
    - **Paymentwall's setup:** the pingback URL `https://<domain>/v1/licence/paymentwall`, signature version 3; the products `LABLO_PASS_1Y` and `LABLO_LIFETIME`, with prices per region; the custom pingback parameter `REVENUE_PAYMENT`; Evaluation Mode for the sandbox; the same public project key in `tv-defines.config.ts`'s `PAYMENTWALL_PROJECT_KEY`.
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
  - the privacy text must name: funnel telemetry (with the trial's start and the lock); the chosen city; the licence's per-TV id and its consent wording; on the LG, Paymentwall's own payment screens and script; **the relay (Cloudflare): it sees addresses for rate limits (IPv6 counted by its /64) and sealed frames only; the phone page keeps a random seat key per room in the browser's storage for 12 h (77d2); the typed code keeps the code's hash, a room id and a public key of the TV's (T2, made per room, never the QR's) on our server for 10 minutes, and the TV registers a new one every 9 minutes while its QR shows (78a2a, 78a2b); 78y3's per-address object will be named by a keyed hash of the address.**
  - Also to cover: ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit (78y2 moves one row to another country).
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **One hundred and ten CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidates 88–93** (legs 233–238): `git show 110bee7:HANDOVER.md` (grep "Candidate").
  - **Candidates 94–99** (legs 239–244): `git show 511accf:HANDOVER.md` (grep "Candidate").
  - **Candidates 100–104** (legs 245–250): `git show f045eb8:HANDOVER.md` (grep "Candidate").
  - **Candidates 105–107** (legs 251–253): `git show 9dd3dde:HANDOVER.md` (grep "Candidate").
  - **Candidate 108 (leg 254):** `git show 4c0f952:HANDOVER.md` (grep "Candidate 108": remote.js, the yellow key, phone-remote-api's TEST-NET opens).
  - **Candidate 109 (leg 255):** CLAUDE.md's apps/web lines: `/v1/remote` (POST, the TV) and `/v1/remote/:code` (GET, the page), the `RemoteCode` table; `/r` with no fragment shows the typed code's field; mutation scripts: a Playwright filter passed through Python's `cmd /c` list needs a space-free pattern.
  - **Candidate 110 (leg 256):** CLAUDE.md's relay lines: the TV's room has two keys (T for the QR, T2 registered with our API for the typed code), each open gets two accepts and `hello.via` says which; a typed code's phone is asked about ("Allow"); a new relay event field reaches the hello pins in the relay suites and `vectors/relay-check.ts`; e2e:web's TEST-NET blocks are all taken (a new spec uses `2001:db8::`).
