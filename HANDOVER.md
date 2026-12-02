# Lablo IPTV: relay leg 256 opening prompt (written by leg 255, 2026-12-02)

You are leg 256 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his decisions (**now 13**); phases 11–19 hold steps 60–86 (plus 78w, 78x and the new 78y).

## Status
- **Legs 1–254** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3, 77 (the relay, all of it) and 78a1 (the TV's "Phone remote" with the QR, PR #290). Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 870 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 255 (this one): 78a2 refined and split; 78a2a built, mutated and merged as `33a0236` (PR #291).** 78a2a is ticked (row 255, `772c8ff`). **78a2b, the TV's side of the typed code, is next.** The parent lines 78a2 and 78a stay open until 78a2b is done.
  - **Refined** (RELAY 78a2's "Refined in leg 255"): 78a2a is the server's code registry and `/r`'s code entry; 78a2b is the TV's T2, the two accepts per open, the code on the TV's screen and "Allow".
  - **Built (78a2a; architecture.md "Built in step 78a2a", ADR-017's "The typed code"):**
    - **Protocol:** `pairCode` moved to `wire.ts` (pairing re-exports it); `@lablo/protocol/relay` gained `REMOTE_CODE_TTL_MS` (600,000), `remoteCodeRequestSchema` `{room, tvPk}`, `remoteCodeResponseSchema` `{code, exp}`, `remoteTargetResponseSchema` `{room, tvPk, exp}`.
    - **Server:** the table `RemoteCode` (`codeHash` id, `room`, `tvPk`, `createdAt`, `expiresAt` indexed; migration `20261202120000_remote_codes`, applied to the local dev database only); `apps/web/src/server/remote-code.ts`; `POST /v1/remote` (the TV, `TV_CORS`, 1 KB body, 201 `{code, exp}`, 3 tries on a clash, sweeps expired rows) and `GET /v1/remote/:code` (the page, same origin; 404 when unknown or past `expiresAt`; a code can be read again within its 10 min). Rate limits per address: `remote-new` 20 and `remote-code` 30 per 10 min.
    - **Page:** `phone/api.ts`'s `createRemoteApi` (the request helper `call` is module-level now); `remote/state.ts`'s `code` view (`input`, `busy`, `error` format/unknown/limited/network, `retryAfterS`) and events `code`, `codeInput`, `codeSubmit`, `codeAnswer`; `remote/code-entry.ts` (`submitRemoteCode`, `remoteFragment`: a code found writes `r=<room>&k=<tvPk>` into the fragment, and the `hashchange` reload makes the rest the QR path); **bare `/r` (or `#`) now shows the field**, a broken fragment shows "This link doesn't work" with "Type a code instead" (test id `action`). Field test ids `code`, `code-error` (`data-error`), `code-submit`. Words `remote.badAction`, `remote.codeTitle` ("Connect to your TV" / «اتصل بتلفازك»), `remote.codeBody`, `remote.codeContinue` ("Connect"); the field reuses `/p`'s `code.*`.
    - **Tests:** `remote-code.web.test.ts` (16), `remote-code-entry.test.ts` (18), the controller/state/database pins; two typed-code e2e tests in `e2e/remote-page-api.spec.ts` (en, ar; misfits at 412 and 320 px; their room opens from `198.51.100.x`, a pair per run). Totals: apps/tv 7,297; the rest 13,440 (+14 skipped); test:web 321 (+17 skipped); the remote e2e project 7/7.
    - **Mutation** (`artifacts/mutate78a2a.py`, hand list first): **54/54** (server 22, page 24, protocol 4, ui 4), each group's comment-only control passing. The ui group's first run was void: its control failed too (see the gotchas).
    - **Sizes:** no TV bundle changed.
    - **Docs:** ADR-017 ("The typed code", the session's keys line, "The phone page"'s link bullet, "How it compares", the cost guard decided); architecture.md; runbook web.md ("The remote page" › "The typed code" with "See it", the table list); next.config's `relayCsp` comment.
    - **CI (PR #291):** all 10 green on the first run (relay 2m03s, web 7m06s, engines 10m51s, e2e 2/2 16m34s, media 22m12s). Merged as `33a0236`; **the repo is PRIVATE again.**
  - **Omar's answers of 2026-12-02 written in** (relayed by peer session iptv-e6, checked against the code; no conflict, so no reply was sent): RELAY decisions **12** (the five questions) and **13** (a US$15/month Cloudflare spending limit; Workers Paid kept; Vercel's plan checked at step 34).
    - New steps after 78x, before 79: **78y1** Your TVs asks the parental PIN when one is set (`licence-page.ts`'s `'tvs'` action opens with none today; two more paths open the list: `see: (code) => seats.tvs.open(code)` and `seats.ts`'s notice action `'see'`); **78y2** Jerusalem «القدس» under Palestine (`HandList` needs an entry kind for a row from outside the selection: GeoNames 281184 is filed under Israel); **78y3** the relay's cap of **50 live rooms per address** (a Durable Object per address, its SQLite writes counted; must be merged before step 34's relay deploy).
    - Step 34's Vercel item checks the plan first; its relay bullet has the US$15 limit and 78y3 before the first deploy. Runbook relay.md "What abuse could cost" and "Step 34 (with Omar)", and ADR-017's "Abuse and load", record the cost guard as decided.
    - No change: the QR's phone stays let in at once; prayer alerts wait under the lock.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions" (13);
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **step 78** (grep `78. \*\*Phone companion`): its "Refine first against" list; 78a's "Refined in leg 254"; **78a2's "Refined in leg 255"**, especially **"78a2b, refine when built"** and its "Still to decide" items; 78a2a's tick and "Built in leg 255"; **78a2b**; 78b's "From 77e" (the heartbeat);
   - the last progress rows (254, 255).
2. **ADR-017** ([docs/adr/ADR-017-realtime-relay.md](docs/adr/ADR-017-realtime-relay.md)): "The session" (T, E, **"The number"**, the accept), "The TV's client" (`open`, the accept per open, the "Sessions" note), "The phone's client" (it opens only the accept under its key), "The phone page", **"The typed code"**, **"The TV's screen"**, the limits and close codes.
3. **For 78a2b** (refine first; write the decisions into RELAY 78a2b):
   - **the TV's side:**
     - `packages/data/src/relay-service.ts` (`open` and its single accept under T: two accepts, two sessions per open, and which key the hello opened under);
     - `packages/crypto/src/relay-session.ts` (the accept, the session, `sas`);
     - `relay.worker.ts` and `apps/tv/src/data/engine.ts`'s `relay()` (the RPC surface);
     - how the TV calls our API today (`packages/data/src/pair-service.ts`, its transport and the API base) for the `POST /v1/remote` registration;
     - `apps/tv/src/remote/companion.ts` (the hello taken at once: T2's hello goes to an "Allow" view) and `RemoteScreen.tsx` (the code view gains the typed code and "Or open <host>/r and type <code>");
   - **the server as built** (`apps/web/src/server/remote-code.ts`): **there is no renewal route.** Each POST makes a new code for 10 minutes. 78a2b decides: the TV posts again before `exp` and shows the new code, or a renewal route is added (no migration needed for either);
   - **the phone's side is done:** `/r`'s field, the six digits in `pairing` until the take, the QR path after the reload.
4. **Memory:** iptv-relay-workerd-gotchas, iptv-web-backend-gotchas (leg 255), iptv-pairing-test-gotchas, iptv-crypto-gotchas, mutation-script-windows (leg 255), gh-pr-checks-watch-race (leg 255), iptv-repo-public-lablo, iptv-ci-media-ffmpeg-apt, iptv-rights-names-rule, iptv-ui-test-gotchas, iptv-text-fit-check, iptv-i18n-on-demand (remote.js's English), iptv-store-build-test-copy, iptv-tv-bundle-polyfills, use-write-tool-for-doc-batches, bg-watcher-memory-reap, relay-peer-session-decisions.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -6` shows this handover's commit, `772c8ff` (the RELAY tick and row 255), `33a0236` (PR #291's merge = origin/main), `f07e870`, `4c0f952`, `9cde76e`;
   - `origin/relay/iptv-20261101-214120` is this handover's commit (pushed at the end of leg 255);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 78a2b, the TV's second key, the two accepts, the code on the TV, "Allow":**
   - refine first, against "Read first" 3. Decide and write into RELAY 78a2b:
     - the renewal (above);
     - Back on `allow` (refuse?);
     - after "Don't allow", a new room, since the refused phone holds the seat;
     - a hello under T2 on a room already allowed (ask again: the relay's seat rule isn't trusted for that), or while the screen is closed;
     - where the registration call runs: the companion worker (relay worker 112.6 of 150 KB) or remote.js;
   - split 78a2b if it won't fit one leg (e.g. data/crypto's two accepts first, the companion and screen second);
   - tests first; mutation with the hand list first (`artifacts/mutate78a1.py` and `mutate78a2a.py` are templates; mind the `cmd /c` quoting lesson);
   - the e2e in en and ar: extend `e2e/phone-remote-api.spec.ts` (the `tv` project) with the typed path. The TV shows the code, the phone types it on `/r`, both show the digits, then "Allow" → connected and "Don't allow" → refused. Room opens from its own TEST-NET pair (`192.0.2.x` is that spec's; `198.51.100.x` is remote-page-api's typed tests'; a third spec takes `203.0.113.x`);
   - a text-fit pass of the TV's new views (the code view with the typed code, "Allow") at both sizes;
   - `pnpm build:tv` and the budgets (main 500, lazy 200, workers 150 KB): **main.js has 8.8 KB left**, so new TV views go in remote.js;
   - docs: ADR-017 ("The typed code"'s TV side, "The TV's screen"), architecture.md, runbook web.md (drop "Until step 78a2b no TV registers a code"; extend the "press these keys" list);
   - when 78a2b merges, tick 78a2 and the parent 78a too.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - **Before pushing, eslint every file edited since the last full lint.**
   - Scan `33a0236..HEAD` for secrets (grep the added lines for keys, tokens, emails and addresses other than TEST-NET/127.0.0.1). Run `vitest run test/rights-names.test.ts` after `git add`. Make the repo public, wait ~30 s (`timeout 32 tail -f /dev/null`), push, `gh pr create --body-file`.
   - Wait ~25 s and **confirm 10 checks** (`gh pr checks N`).
   - Poll in bounded foreground loops through gh's JSON (**never `grep -P`** here): `for i in $(seq 1 9); do pend=$(gh pr checks N -R Omarmarei/Lablo --json bucket --jq '[.[]|select(.bucket=="pending")]|length'); fail=$(gh pr checks N -R Omarmarei/Lablo --json bucket --jq '[.[]|select(.bucket=="fail" or .bucket=="cancel")]|length'); if [ "$fail" != "0" ] || [ "$pend" = "0" ]; then break; fi; timeout 58 tail -f /dev/null; done` (three calls for a full run).
   - **Green:** `gh pr merge N --merge`, then make it private at once (check `gh run list --status in_progress` is empty).
   - **Red:** read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`).
     - A known flake: `gh run rerun <run> --failed` while the repo is still public.
     - A real failure: fix it, then push. A new push cancels the old run (`cancel-in-progress`).
   - Then wait ~20 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.
5. **Then 78b** (the remote pad; the clients' heartbeat from 77e) if 78a2b was small. It almost certainly isn't.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, `772c8ff`, `33a0236` (= origin/main), `f07e870`, `4c0f952`, `9cde76e`, `c18e897`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched (its `.wrangler/` is untracked: not ours to touch). A leg's shell may start there, or reset to it mid-leg: use absolute worktree paths.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261202120000_remote_codes` (applied this leg, test-only). No Cloudflare account exists; the relay runs only under `wrangler dev`.
- **The relay run:** session 255 of cap 400.
- **Gitignored but present:**
  - `node_modules` (wrangler 4.163.0, workerd 1.20261116.1; Playwright 1.64.1), `apps/web/.env`, `apps/web/src/generated/prisma` (regenerated with `RemoteCode`), `.cache/*` (the Chromium 68 snapshot in `.cache/engines`);
  - `apps/web/.next`: this leg's final `build:web` (78a2a, rebuilt after the ui mutants);
  - `dist/` from leg 254's `build:tv` (no TV code changed since);
  - `artifacts/`: `mutate78a2a.py` and `mutate78a2a-out/`, `screenshots/remote-code-*.png` (the field at 412 and 320 px, en and ar), `mutate78a1.py`, earlier legs' files.
- **Scratch (job dir, may be gone):** `relay_decisions.py`, `docs78a2a.py`, `tick78a2a.py`, `e2e78a2a.py`, `commit78a2a.txt`, `pr78a2a.md`, the logs (`mut-ui.log`, `unit-*.log`, `test-web.log`, `e2e-remote3.log`).
- **Docker:** `lablo-web-postgres-1` is up. No `wrangler dev`, workerd, `next start`, Vite or engine container is left running (ports 8790, 3100, 3101, 3102 and 5393 are free).

## Verified vs not
- **Verified:**
  - 78a2a: CI 10/10 (PR #291); mutation 54/54 with passing controls; local gates (typecheck, full lint, both unit halves, test:web, rights-names, the remote e2e 7/7 on the final tree);
  - 78a1, 77e–77a, 76a3–73b2a: CI each (PRs #290–#267) and mutation.
- **Not verified:**
  - **the typed code end to end with a real TV** (no TV registers a code until 78a2b; the e2e's test registers one);
  - **a real phone** on `/r` (scanning the QR, typing the code) and over a public relay (`wss://`, step 34);
  - **the phone remote's screen on Chromium 68 and on the real TVs** (option C): remote.js's load, the companion worker, the yellow key on both remotes;
  - **anything on Cloudflare itself** (no account until step 34): close timing, the ping's effect, the binding's per-location counts, real latencies, the WAF block, the `cf-connecting-ip` it sends, **the spending limit's behaviour** (relayed facts, unquoted);
  - **the heartbeat from a browser or Chromium 68** (the clients send it in 78b);
  - **the session's speed on a 2020 Samsung** (four X25519 per handshake in tweetnacl's JavaScript);
  - **the Samsung store on any TV** (76b needs Partner status, the DPI portal and the Samsung). Open questions: does Samsung accept a server-made CheckValue (ticket Q7); `getSystemConfig`'s country format; page numbers as numbers; the real `payDetail` shape; whether `buyItem` needs `sso.partner`;
  - **a Samsung purchase against the real server**; **Paymentwall's real SDK anywhere** (75b);
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: `exempt`);
  - the Buy screen and vouchers on a real TV; licence.js and remote.js from the store build in a browser;
  - two real TVs linking each other; the link from a real phone;
  - **earlier legs' lists, on the real TVs:**
    - licence.js's words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch;
    - the lock card, the webOS Back from it, and "Watch" from My teams under the lock;
    - the native read of the Arabic strings (now with `remote.*`, `settings.remote*` and the phone page's new `remote.code*`/`remote.badAction`);
    - the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks;
    - the webOS `settings.query` group;
    - the licence worker and the companion worker on a real TV.
  - **Earlier legs' lists, off the TVs:** prayer times against an authority's table; Ramadan 1448's dates; the CLI against a real Neon database.
- **Migrations and deploys:** none in production. Definition of Done items 3–4 are N/A until step 34: `20261202120000_remote_codes` joins the first production `prisma migrate deploy` there, with Omar's word.

## Gotchas and lessons (still true)
**This leg (78a2a; memory mutation-script-windows, gh-pr-checks-watch-race and iptv-web-backend-gotchas have leg 255 lines):**
- **Python `subprocess` with `['cmd', '/c', '... -g "typed code"']`:** `list2cmdline` escapes the inner quotes as `\"`, which cmd doesn't read, so Playwright said "No tests found" and every mutant "died", the control too. Use a space-free pattern (`-g typed.code`). The control caught it: read the control's verdict before any mutant's.
- **`grep -P` fails in this Git Bash** ("supports only unibyte and UTF-8 locales"): a CI loop built on `grep -qP "\tpending"` ends at once. Use gh's `--json bucket --jq`.
- **Web mutants via `build:web` took 25–35 s each here** (Next's build cache), not minutes. Still rebuild after the group.
- **A Node-side POST to the web server keys its rate limit on `x-forwarded-for`** (the e2e's `tv.code()` sends its own TEST-NET address), and the relay's opens on `cf-connecting-ip`.
- **TEST-NET pairs per spec:** `192.0.2.x` phone-remote-api (the TV's opens), `198.51.100.x` remote-page-api's typed tests; 127.0.0.1 keeps its 10 opens a minute for remote-page-api's other 4.
- **Bare `/r` is no longer "bad":** a spec expecting the broken-link view must give a broken fragment.
- **A bash heredoc holding a Python patch** failed ("unexpected EOF"): Write the script into the job dir, run it with `python -X utf8`.

**Leg 254 (78a1), still true:**
- **The TV's relay calls in e2e:** `page.route(REMOTE_RELAY_ORIGIN + '/v1/rooms')` catches the companion worker's POST; `route.continue` with `cf-connecting-ip: 192.0.2.N` gives it its own open limit; `route.fulfill` 429/503 needs `Access-Control-Allow-Origin: *`.
- **Rooms of 30 s in e2e:web:** finish room A's phone flow in ~25 s; check a room's end on a fresh room.
- **A lazy file's loading screen** shows in e2e only with its first load held (route `/src/remote/remote.ts`, 2 s).
- **Text-fit of a screen without lists:** toggle `<html data-large-text="on">` directly.
- **`ENGLISH` has three parts:** a test that loads only licence.js expects `{...EN, ...EN_LICENCE}`. New remote words go in `en-remote.ts` and `ar.ts`.
- **`Navigator` has no `batch` in its interface:** cast for a test of one key's batch.
- **eslint after late edits:** CI's lint once caught an import made type-only by a test edit after the local full lint.
- **e2e mutants on the TV's dev app need no build** (Vite serves the sources): about 55 s each.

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
- Phone browsers keep the relay's close codes (Chromium 156's arrive 2 s late). Chromium's Local Network Access: a socket to 127.0.0.1 from a non-loopback page fails with 1006.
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
  - `e2e:web` specs are listed in both Playwright configs (and `changes.mjs` with a `ci-changes` case). A new file under `apps/web/` or `packages/protocol/` needs no `changes.mjs` edit.
- **Mutation:** a comment-only control per group; check that each kill failed the intended test (grep `> NNN |`).
- **Patch scripts:** write them into `$CLAUDE_JOB_DIR/tmp` with the Write tool. Write turns backslash-u escapes into raw characters; a bash heredoc turns `\\n` into a newline.
- **e2e:web's 3102 server:** never post a Samsung purchase there. The front blocks 10.245–10.254 are all in use: a new `-api` spec reuses a block in a range no other spec uses at the same worker index (e.g. `10.244.x.y`).
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, `new URLSearchParams`; no CSS `min()`/`max()` in main.js.
- **Background work:** CI pollers and full `pnpm test` get reaped, so use bounded foreground loops. Run the units in two parts: `vitest run apps/tv --maxWorkers=3`, then `vitest run tools test packages apps/web apps/mock-provider apps/relay --maxWorkers=3`; then `pnpm test:web`.

**CI and GitHub:**
- **Visibility:**
  - The repo is PRIVATE except during CI.
  - Make it public before a push to an open PR, a rerun or a PR create, then wait ~30 s.
  - Make it private right after, then wait ~20 s before the next git call.
  - A branch push alone triggers no CI.
- **10 checks**; a run takes ~17-23 min (this leg: media 22m12s the longest).
- **Known flakes:**
  - `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`;
  - the `tv-data-engine-extras` setBusy race;
  - text-fit's resumed-player Back, its live-preview step, and text-fit at XX:59;
  - an artifact upload's ECONNRESET;
  - the media job's font install and its ffmpeg install.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes.
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (and `WRANGLER_SEND_METRICS=false` for wrangler runs).
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`), no `rev`, no `grep -P`. There is no prettier in the repo (eslint only).

## Working rules
- **Git:** never call EnterWorktree; use `git -C "<wt>"` and absolute paths. Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` (or `-F <file>`) with the session's attribution lines. Never a bare `git stash`.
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
- **Omar's five questions are answered** (RELAY decisions 12 and 13, 2026-12-02): steps 78y1–78y3; no change for the QR's phone and for prayer alerts under the lock.
- **Leg 255's calls** (RELAY 78a2's "Refined/Built in leg 255"; ADR-017's "The typed code"; reversible until 78a ships):
  - a `RemoteCode` table of its own, not a `PairSession` purpose;
  - a code lives 10 minutes and can be read again within them;
  - limits: 20 codes made and 30 reads per 10 min per address;
  - bare `/r` shows the field ("Connect to your TV"); a broken link offers "Type a code instead";
  - **78y3's cap: 50 live rooms per address** (Omar said "generous, more than 20"; he can name another number).
- **For 78a2b to decide (not Omar's):** the renewal; Back on `allow`; a new room after "Don't allow"; a T2 hello on an allowed room or with the screen closed; where the registration call runs.
- **Leg 254's calls** (RELAY 78a's "Refined in leg 254"; ADR-017's "The TV's screen"): the yellow key opens the phone remote; the Settings row after "Language"; "Done"/Back on an untaken room closes it; a taken phone stays for the app's life; every request refused until 78b; 78a2's T2 with two accepts per open.
- **Legs 253–245's calls** (ADR-017) and earlier legs' calls stand.
- **Omar's decisions 10 and 11 (2026-12-01)** are steps 78w and 78x.
- **Gates waiting on Omar, later:** 78w1's provider pick; 78x1's question about TVs whose platform gives no ID; step 34 (accounts and keys, every deploy and production migration).
- **The store tickets** (`docs/store/payments-questions.md`) are unanswered:
  - Samsung's has 7 questions (Q7: may our server make the CheckValue?);
  - both have Q3 ("a licence bought elsewhere"), which gates 78w4's QR.
- **Bookkeeping left as found:**
  - RELAY's parent lines 69c and 69e are unticked though their sub-steps are done;
  - steps left open for their remaining sub-steps: 69 (69g), 75 (75b), 76 (76b), 78a and 78a2 (78a2b).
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
2. **78a2a, the typed code on `/r` (desktop):**
   1. Quickest: `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts --project=remote -g typed.code --headed --workers=1` (stop `pnpm relay:dev` first; about 40 s). Or open `artifacts/screenshots/remote-code-*.png`.
   2. By hand: runbook web.md, "The remote page" › "The typed code" › "See it" (five steps: the field, the format error, an unknown code, the real code, a broken link's "Type a code instead").
   3. A native read of the phone page's new Arabic strings in `apps/web/src/phone/catalog.ts`: `remote.badAction`, `remote.codeTitle`, `remote.codeBody`, `remote.codeContinue`.
   4. If 50 live rooms per address (78y3) isn't the number you want, say which.
3. **78a1, the TV's "Phone remote". Press these (desktop):**
   1. Quickest: `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts --headed --workers=1` (stop `pnpm relay:dev` first; about 2 min). Or open `artifacts/screenshots/phone-remote-*.png`.
   2. By hand: runbook web.md, "Try the TV's side by hand" (six steps).
   3. A native read of the Arabic `remote.*` and `settings.remote*` strings in `apps/tv/src/i18n/ar.ts`.
4. **77e, abuse and load (desktop, no UI):** runbook `docs/runbooks/relay.md`, "Abuse and load"; `pnpm load:relay` (about 30 s); `pnpm test:relay` (about 75 s).
5. **77d2, the remote page `/r`:** `pnpm exec playwright test -c playwright.web.config.ts --project=remote --headed --workers=1` after `pnpm build:web` (about 1 min), or the screenshots `artifacts/screenshots/remote-*.png`. Is 12 h the right life for a phone's seat key?
6. **77d1, 77c2b, 77c2a, 77c1, 77b2, 77b1, 77a:**
   - the unit commands in earlier handovers (`git show 9dd3dde:HANDOVER.md`, "Checks for Omar" 4–7);
   - `pnpm verify:engines --self-test --engine chrome68` after `pnpm build:tv` (about 13 min).
   - Are 15 s (a TV's answer), six digits (the typed path), 12 h per room and one phone per room right?
7. **76a3–72c:** as listed in `git show 9dd3dde:HANDOVER.md` ("Checks for Omar" 8–13).
8. **Earlier legs' lists:** 72b's keys; 72a–71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
9. **On the real TVs after the build-out (option C):**
   - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
   - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
   - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen, "Add a TV", a reinstall keeping the licence;
   - **the phone remote: the yellow key on each remote, the QR scanned by a real phone across the room, the typed code typed on a real phone (after 78a2b), the companion worker**;
   - Paymentwall's sandbox on the LG (75b) and Checkout's staging zone on the Samsung (76b);
   - a typed Lablo code's scrypt time on each TV;
   - the relay handshake's time (77b1) on each TV.
10. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings).

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets by 3 Dec (Samsung's with Q7; both Q3s gate the website QR);
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - **Vercel: confirm the plan on Vercel's own pricing and terms pages first** (decision 13: Hobby is for personal, non-commercial use; likely Pro, about US$20 a month).
    - **the Vercel names:**
      - `DATABASE_URL`;
      - `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`;
      - `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`;
      - `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`;
      - `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`;
      - `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`;
      - **`LABLO_RELAY_ORIGIN`** (77d2): the relay's https origin, a build value. The Vercel build fails without it.
    - **a Cloudflare account for the relay (step 77):**
      - **the Workers Paid plan** (US$5 a month), billing notifications, **a spending limit of US$15 a month above the included usage** (decision 13), and "Pseudo IPv4" off on the relay's zone;
      - **step 78y3's cost guard (50 live rooms per address) merged before the first deploy** (decision 12);
      - a custom domain or route (`workers_dev: false`), and the rate-limit namespace ids (7701 and 7702 must be unique in the account);
      - then `wrangler deploy` from `apps/relay`, with his word;
      - **the relay's production host then goes into `tv-defines.config.ts`'s `PRODUCTION_RELAY_BASE` (null today: the store build's phone remote points at the dev relay until then) and Vercel's `LABLO_RELAY_ORIGIN`**.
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
    - **the relay (Cloudflare): it sees addresses for rate limits (IPv6 counted by its /64) and sealed frames only; the phone page keeps a random seat key per room in the browser's storage for 12 h (77d2); the typed code keeps the code's hash, a room id and a public key of the TV's on our server for 10 minutes (78a2a); 78y3's per-address object will be named by a keyed hash of the address.**
  - Also to cover: ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit (78y2 moves one row to another country).
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **One hundred and nine CLAUDE.md gaps wait for his word:**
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
  - **Candidate 109 (leg 255):**
    - CLAUDE.md's apps/web lines: `/v1/remote` (POST, the TV) and `/v1/remote/:code` (GET, the page), the `RemoteCode` table; `/r` with no fragment shows the typed code's field;
    - mutation scripts: a Playwright filter passed through Python's `cmd /c` list needs a space-free pattern.
