# Lablo IPTV: relay leg 255 opening prompt (written by leg 254, 2026-12-02)

You are leg 255 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his decisions (now 11); phases 11–19 hold steps 60–86.

## Status
- **Legs 1–253** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3 and 77 (the relay, all of it). Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 860 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 254 (this one): 78a refined and split; 78a1 built, mutated and merged as `c18e897` (PR #290).** 78a1 is ticked (row 254, `9cde76e`). **78a2, the typed code, is next.** 78a's parent line stays open until 78a2 is done.
  - **Refined** (RELAY 78a's "Refined in leg 254"): 78a1 is the TV's side with the QR; 78a2 is the typed code: a server code registry, a code entry on `/r`, a second room key on the TV.
  - **78a2's design (already written in RELAY, refine the rest when you build it):**
    - the TV makes a second key pair T2 with the room and gives only T2's public key (and the room) to our server under a short typed code; the QR keeps T;
    - **the TV answers each phone open with two accepts**, one under T and one under T2 (each with its own E); the phone opens only the accept made under the key it holds (`PhoneRelay` already ignores the other);
    - the phone's hello then opens under one of the two sessions only, so the TV knows which key the phone holds: T takes at once, T2 shows the six digits with "Allow" / "Don't allow";
    - no crypto change; a server that knows T2 can't pass for a QR phone, since it never sees T.
  - **Decided, reversible (Omar's open question):** a phone that took the QR is let in at once. With 78a2 the typed path always asks.
  - **Built (78a1):**
    - **remote.js, a new lazy file** (`APP_LAZY`: `apps/tv/src/remote/`, `apps/tv/src/i18n/en-remote.ts`, `packages/core/src/qr.ts`):
      - `companion.ts` (`createCompanion`): one per app, over `DataEngine.relay()`; views `opening`, `unavailable`, `code`, `paired` (phone here/away/left), `ended`; a hello taken at once; every request answered `refused` until 78b; "Done"/Back on a room no phone took closes the room, while a taken phone stays for the app's life; "Disconnect the phone" and "New code" close the room. Exports `remoteActions`, `remoteLang` and `remoteLink` (`<API base>/r#r=<room>&k=<T>`).
      - `RemoteScreen.tsx` uses pairing's classes and `QrCode`. Test ids: `remote` (with `data-view`/`-link`/`-up`/`-phone`/`-failure`/`-why`), `remote-screen`, `remote-title`, `remote-state`, `remote-error`, `remote-ended`, `remote-<action>`.
      - Also `remote.css` and `remote.ts` (`openRemote`: `addEnglish(EN_REMOTE)`, then the companion).
    - **In main.js:**
      - `apps/tv/src/lazy/remote-file.ts` (`createRemoteFileHost`, loading screen `remote-loading`);
      - main.tsx makes it with `__RELAY_BASE__`, `configRequest.base + '/r'` and `<html lang>`;
      - LiveApp paints the loading screen and remote.js's screen;
      - Settings' **"Phone remote"** row (`remote`, after "Language", only with the host);
      - **the live list's yellow key** (`openRemote` in live-state; the player keeps yellow for the channel before).
    - **Words:** `remote.*` in `en-remote.ts` and `ar.ts` (`remote.title` is «التحكم بالهاتف», as the phone page has it); `settings.remote`/`settings.remoteHint` in en.ts (settings.js reads them).
  - **Tests:**
    - Units:
      - `companion.test.ts` 32 (a `FakeSession` with held opens and takes, a real navigator);
      - `remote-screen.test.ts`, `remote-file.test.ts`;
      - `en-licence.test.ts`'s remote.js rules;
      - the settings pins (`SETTINGS_ITEMS`, 18 rows) and live-state's yellow key;
      - `lazy-files.test.ts`, `ci-changes`;
      - licence-file.test.ts now expects `{...EN, ...EN_LICENCE}`.
    - Unit totals: apps/tv 7,297; the rest 13,415 (+14 skipped).
    - **e2e** `e2e/phone-remote-api.spec.ts` in e2e:web's `tv` project (listed in both Playwright configs and `changes.mjs`):
      - the TV's dev app with `wrangler dev` and the real `/r` on a Pixel 7 page through the test front (block 10.245);
      - remote.js's first load held (its loading screen), then 429 and 503 answered by the test;
      - the QR's link, the phone let in (connected on both), Back keeping it, the yellow key, "Disconnect the phone" (the phone's `bye`), the room's end (`time`), "New code" and "Done";
      - text-fit of each view at both sizes; en and ar, about 40 s a test;
      - its room opens carry `cf-connecting-ip` 192.0.2.x (a run's own pair).
  - **Mutation** (`artifacts/mutate78a1.py`; groups `companion`, `screen`, `file`, `wiring`, `e2e`; `patterns`): **87 of 88**, every control passing.
    - companion 47/52 at first: four missing tests and an untested guard, so the nav guard now also unsubscribes when a newer screen took over. Then 52/52.
    - screen 18/18, file 6/6, wiring 7/7.
    - e2e 4/5: `e/loading` led to the held first load; `e/lang` is unobservable (the phone page doesn't read the TV hello's language yet).
  - **Sizes:**
    - main.js 490.2 → 491.2 KB on Tizen (98%, 8.8 KB left), 479.1 on webOS;
    - remote.js 11.5 of 200 KB; settings.js 186.5;
    - workers unchanged.
  - **Docs:**
    - ADR-017's "The TV's screen (step 78a1)" and its "Sessions" note;
    - ADR-011's remote.js line;
    - architecture.md "Built in step 78a1";
    - runbook web.md: "The TV's side (step 78a1)" and "Try the TV's side by hand", the press-these-keys list.
  - **CI (PR #290):**
    - The first run's lint failed: a type-only import left by a test edit made after the local full lint.
    - Fixed and pushed while public (the old run cancelled).
    - Then all 10 green: relay 2m18s, web 10m18s, engines 11m14s, e2e 1/2 13m49s, 2/2 16m01s, media 16m48s.
    - Merged as `c18e897`; **the repo is PRIVATE again.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions" (11);
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **step 78** (grep `78. \*\*Phone companion`): its "Refine first against" list; **78a's "Refined in leg 254"** (78a2's design, the decision, 78a1's design); 78a1's tick; **78a2**; 78b's "From 77e" (the heartbeat);
   - the last progress rows (253, 254).
2. **ADR-017** ([docs/adr/ADR-017-realtime-relay.md](docs/adr/ADR-017-realtime-relay.md)): "The session" (T, E, the six digits: **"The number"** is for the typed path), "The bodies", "The TV's client" (`open`, the accept per open; the "Sessions" note), "The phone's client", "The phone page", **"The TV's screen"**, the limits and close codes, "Abuse and load".
3. **For 78a2** (refine first; split it if it won't fit one leg, e.g. the server registry and `/r`'s code entry first, the TV's T2 and "Allow" second):
   - **the TV's side:**
     - `packages/data/src/relay-service.ts` (`open`, its single accept with T: two accepts and two sessions per open; which key the hello opened under);
     - `packages/crypto/src/relay-session.ts` (the accept, the session, `sas`);
     - `relay.worker.ts` and `apps/tv/src/data/engine.ts`'s `relay()` (the RPC surface);
     - `apps/tv/src/remote/companion.ts` (the hello taken at once: T2's hello goes to an "Allow" view instead);
   - **the phone's side:** `apps/web/src/remote/phone-relay.ts` (it already opens only the accept under its key), `fragment.ts`, `RemotePage.tsx` and `state.ts` (a code entry on `/r`; the six digits are already shown in `pairing`);
   - **the server's code registry:** pairing's typed code (ADR-005/006, `apps/web`'s pairing routes and their Prisma tables, rate limits, `docs/runbooks/web.md`'s pairing sections) as the model: a short code mapping to {room, T2's public key}, its life no longer than the room's, rate-limited per address;
   - **Omar's rules:** a new Prisma table is a local dev migration only (test-only); a production migration waits for step 34 and his word.
4. **Memory:** iptv-relay-workerd-gotchas (legs 251–254), iptv-web-backend-gotchas, iptv-pairing-test-gotchas, iptv-crypto-gotchas, mutation-script-windows, gh-pr-checks-watch-race, iptv-repo-public-lablo, iptv-ci-media-ffmpeg-apt, iptv-rights-names-rule, iptv-ui-test-gotchas (leg 254), iptv-text-fit-check, iptv-i18n-on-demand (remote.js's English), iptv-store-build-test-copy, iptv-tv-bundle-polyfills, use-write-tool-for-doc-batches, bg-watcher-memory-reap.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -6` shows this handover's commit, `9cde76e` (the RELAY tick and row 254), `c18e897` (PR #290's merge = origin/main), `66d31a2`, `acd1706`, `4730822`;
   - `origin/relay/iptv-20261101-214120` is this handover's commit (pushed at the end of leg 254);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 78a2, the typed code:**
   - refine first, against "Read first" 3; write what you decide into RELAY 78a2 (split it into 78a2a/78a2b if it won't fit one leg);
   - tests first; mutation of new logic, with the hand list first (the 78a1 script is the template);
   - the e2e in en and ar: extend `e2e/phone-remote-api.spec.ts` or add a spec beside it (both Playwright configs and `changes.mjs` list e2e:web specs; the relay allows 10 opens a minute per address, so route the TV's opens with its own TEST-NET `cf-connecting-ip` as 78a1's spec does);
   - a text-fit pass of each new view (the TV's code and "Allow" views, `/r`'s code entry) at both sizes;
   - `pnpm build:tv` and the size budgets (main 500, lazy 200, workers 150 KB): **main.js has 8.8 KB left**, so new TV views go in remote.js;
   - docs: ADR-017 (a "typed code" section), architecture.md, runbook web.md (and relay.md if the relay changes).
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - **Before pushing, eslint every file edited since the last full lint** (leg 254's lint failure).
   - Scan `c18e897..HEAD` for secrets. Run `vitest run test/rights-names.test.ts` after `git add`. Make the repo public, wait ~30 s (`timeout 32 tail -f /dev/null`), push, `gh pr create --body-file`.
   - Wait ~25-55 s and **confirm 10 checks** (`gh pr checks N`).
   - Wait in bounded foreground loops: `for i in $(seq 1 12); do out=$(gh pr checks N --repo Omarmarei/Lablo --json name,bucket --jq '[group_by(.bucket)[] | {(.[0].bucket): length}] | add | tostring'); case "$out" in *fail*) break;; *pending*) timeout 45 tail -f /dev/null;; *) break;; esac; done` (two or three rounds).
   - **Green:** `gh pr merge N --merge`, then make it private at once.
   - **Red:** read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`).
     - A known flake: `gh run rerun <run> --failed` while the repo is still public.
     - A real failure: fix it, then push. A new push cancels the old run (`cancel-in-progress`).
   - Then wait ~25 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.
5. **Then 78b** (the remote pad; the clients' heartbeat from 77e) if 78a2 was small. It almost certainly isn't.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, `9cde76e`, `c18e897` (= origin/main), `66d31a2`, `acd1706`, `4730822`, `9dd3dde`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched. A leg's shell may start there, or reset to it mid-leg (it did twice this leg): use absolute worktree paths.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`. No Cloudflare account exists; the relay runs only under `wrangler dev`.
- **The relay run:** session 254 of cap 400.
- **Gitignored but present:**
  - `node_modules` (wrangler 4.163.0, workerd 1.20261116.1; Playwright 1.64.1), `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*` (the Chromium 68 snapshot in `.cache/engines`);
  - `apps/web/.next` (leg 252's build; no web code changed since);
  - `dist/` from this leg's `build:tv` (78a1 included);
  - `artifacts/`:
    - `mutate78a1.py` and `mutate78a1-out/`;
    - `screenshots/phone-remote-<en|ar>-<view>-<normal|large>.png`;
    - earlier legs' files.
- **Scratch (job dir, may be gone):** `docs78a1.py`, `mutfix78a1.py`, `relaytick78a1.py`, `pr78a1.md`, `mem254.py`, the logs (`e2e78a1.log`, `mut-*.log`, `u1.log`, `u2.log`, `build.log`).
- **Docker:** `lablo-web-postgres-1` is up. No `wrangler dev`, workerd, `next start`, Vite or engine container is left running (ports 8790, 3101, 3102 and 5393 are free).

## Verified vs not
- **Verified:**
  - 78a1: CI 10/10 (PR #290); mutation 87/88 with named reasons; local gates (typecheck, lint, both unit halves, build:tv, rights-names); the e2e on the desktop with the real relay and the real `/r`;
  - 77e, 77d2, 77d1, 77c2b, 77c2a, 77c1, 77b2, 77b1, 77a, 76a3–73b2a: CI each (PRs #289–#267) and mutation.
- **Not verified:**
  - **a real phone scanning the TV's QR** (only Playwright's Pixel 7 page opening the link) and the QR's readability across a room;
  - **the phone remote's screen on Chromium 68 and on the real TVs** (option C): remote.js's load, the companion worker, the yellow key on both remotes;
  - **anything on Cloudflare itself** (no account until step 34): close timing, the ping's effect, the binding's per-location counts, real latencies, the WAF block, the `cf-connecting-ip` it sends;
  - **the heartbeat from a browser or Chromium 68** (the clients send it in 78b);
  - **`/r` on a real phone** and over a public relay (`wss://`, step 34);
  - **the session's speed on a 2020 Samsung** (four X25519 per handshake in tweetnacl's JavaScript);
  - **the Samsung store on any TV** (76b needs Partner status, the DPI portal and the Samsung). Open questions: does Samsung accept a server-made CheckValue (ticket Q7); `getSystemConfig`'s country format; page numbers as numbers; the real `payDetail` shape; whether `buyItem` needs `sso.partner`;
  - **a Samsung purchase against the real server**; **Paymentwall's real SDK anywhere** (75b);
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: `exempt`);
  - the Buy screen and vouchers on a real TV; licence.js and remote.js from the store build in a browser;
  - two real TVs linking each other; the link from a real phone;
  - **earlier legs' lists, on the real TVs:**
    - licence.js's words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch;
    - the lock card, the webOS Back from it, and "Watch" from My teams under the lock;
    - the native read of the Arabic strings (now with `remote.*` and `settings.remote*`);
    - the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks;
    - the webOS `settings.query` group;
    - the licence worker and the companion worker on a real TV.
  - **Earlier legs' lists, off the TVs:** prayer times against an authority's table; Ramadan 1448's dates; the CLI against a real Neon database.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg (78a1; memory iptv-relay-workerd-gotchas, iptv-ui-test-gotchas, iptv-i18n-on-demand, gh-pr-checks-watch-race and mutation-script-windows have leg 254 lines):**
- **The TV's relay calls in e2e:**
  - `page.route(REMOTE_RELAY_ORIGIN + '/v1/rooms')` catches the companion worker's POST;
  - `route.continue` with `cf-connecting-ip: 192.0.2.N` gives it its own open limit;
  - `route.fulfill` 429/503 needs `Access-Control-Allow-Origin: *`.
- **Rooms of 30 s in e2e:web:** finish room A's phone flow in ~25 s; check a room's end on a fresh room.
- **A lazy file's loading screen** shows in e2e only with its first load held (route `/src/remote/remote.ts`, 2 s).
- **Text-fit of a screen without lists:** toggle `<html data-large-text="on">` directly.
- **`ENGLISH` now has three parts:** a test that loads only licence.js expects `{...EN, ...EN_LICENCE}`. New remote words go in `en-remote.ts` and `ar.ts`.
- **`Navigator` has no `batch` in its interface:** cast for a test of one key's batch.
- **eslint after late edits:** CI's lint caught an import made type-only by a test edit after the local full lint.
- **A Python heredoc** turned `\\n` into a newline again: use Edit for single-line script fixes.
- **e2e mutants on the TV's dev app need no build** (Vite serves the sources): about 55 s each.

**Leg 253 (77e), still true:**
- Local `wrangler dev` passes `cf-connecting-ip` through and keys the limits on it: TEST-NET and 2001:db8:: values only. test:relay's opens from 127.0.0.1 are 2 + 1 + 1 + 6 = 10, FULL: a new test there sends its own address.
- A pinged socket closes promptly on local workerd; 78b's clients ping after joining.
- `pnpm load:relay` runs its own `wrangler dev`; run it alone. A flood in a test must beat its bucket by far.
- Timing bounds: "held for seconds", not tuning (this PC swings 3×).

**Leg 252 (77d2), still true:**
- **e2e:web starts four servers** (3101, Vite 5393, 3102, `wrangler dev` 8790). A running `pnpm relay:dev` on 8790 fails the whole run: stop it first. The remote spec opens 4 rooms from 127.0.0.1, so run that project at most twice a minute.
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
  - `e2e:web` specs are listed in both Playwright configs (and `changes.mjs` with a `ci-changes` case).
- **Mutation:** a comment-only control per group; check that each kill failed the intended test.
- **Patch scripts:** write them into `$CLAUDE_JOB_DIR/tmp` with the Write tool. Write turns backslash-u escapes into raw characters; a bash heredoc turns `\\n` into a newline.
- **e2e:web's 3102 server:** never post a Samsung purchase there. The front blocks 10.245–10.254 are all in use now: a new `-api` spec reuses a block in a range no other spec uses at the same worker index (e.g. `10.244.x.y`).
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, `new URLSearchParams`; no CSS `min()`/`max()` in main.js.
- **Background work:** CI pollers and full `pnpm test` get reaped, so use bounded foreground loops. Run the units in two parts: `vitest run apps/tv --maxWorkers=3`, then `vitest run tools test packages apps/web apps/mock-provider apps/relay --maxWorkers=3`.

**CI and GitHub:**
- **Visibility:**
  - The repo is PRIVATE except during CI.
  - Make it public before a push to an open PR, a rerun or a PR create, then wait ~30 s.
  - Make it private right after, then wait ~20-25 s before the next git call.
  - A branch push alone triggers no CI.
- **10 checks**; a run takes ~17-23 min (this leg: media 16m48s the longest).
- **Known flakes:**
  - `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`;
  - the `tv-data-engine-extras` setBusy race;
  - text-fit's resumed-player Back, its live-preview step, and text-fit at XX:59;
  - an artifact upload's ECONNRESET;
  - the media job's font install and its ffmpeg install.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes.
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (and `WRANGLER_SEND_METRICS=false` for wrangler runs).
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`) and no `rev`. There is no prettier in the repo (eslint only).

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
- **New from leg 254, for Omar (not blocking; reversible until 78a ships to a store):** a phone that took the TV's QR is let in at once, with no digits to compare (the QR is on the TV's own screen; the room's seat is the first phone's). The typed code (78a2) always asks with the six digits. He can say "always ask" and the QR path gets the same "Allow" step.
- **Leg 254's other calls** (RELAY 78a's "Refined in leg 254"; ADR-017's "The TV's screen"):
  - the yellow key on the live list opens the phone remote;
  - the Settings row sits after "Language";
  - "Done" or Back on a room no phone took closes the room;
  - a taken phone stays connected for the app's life;
  - every request is refused until 78b;
  - 78a2's T2 with two accepts per open.
- **From leg 253, for Omar before step 34's deploy (not blocking; RELAY 77e, runbook relay.md "What abuse could cost"):** the relay's cost guard.
  1. a strict cap on live rooms per address, kept by a Durable Object per address;
  2. billing notifications and blocking by hand in the WAF only;
  3. shorter rooms (12 h → 3 h), which cut the worst case by 4.
  - And: **the Workers Paid plan** (US$5 a month) is needed at step 34.
- **Leg 253's calls** (RELAY 77e; ADR-017): IPv6 limits by /64; the relay-level text heartbeat; no per-room block; the load bound 2,500 ms.
- **Leg 252's calls** (RELAY 77d2; ADR-017's "The phone page"; reversible until 78a ships): the fragment stays in the address bar; a seat key per room in `localStorage` (12 h, at most 16 rooms); "Use it here" / "Try again" / "Reload"; a new QR in the same tab reloads; the relay's origin is a build value; the Arabic name «التحكم بالهاتف».
- **Leg 251's calls** (ADR-017's "The phone's client"): a taken session is kept across reconnects; lost requests are never resent; the answer time limit is 15 s; the phone mirrors the TV's pacing, waits and 4404 rule.
- **Legs 250–245's calls** (ADR-017) and earlier legs' calls stand.
- **Omar's decisions 10 and 11 (2026-12-01)** are steps 78w and 78x.
- **For Omar (not blocking):**
  - **The QR's phone let in at once** (above): keep it, or always ask?
  - **The relay's cost guard** (1, 2 or 3 above).
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today); 2. yes, when a PIN is set.
- **Gates waiting on Omar, later:** 78w1's provider pick; 78x1's question about TVs whose platform gives no ID.
- **The store tickets** (`docs/store/payments-questions.md`) are unanswered:
  - Samsung's has 7 questions (Q7: may our server make the CheckValue?);
  - both have Q3 ("a licence bought elsewhere"), which gates 78w4's QR.
- **Bookkeeping left as found:**
  - RELAY's parent lines 69c and 69e are unticked though their sub-steps are done;
  - steps left open for their remaining sub-steps: 69 (69g), 75 (75b), 76 (76b), 78a (78a2).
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
2. **78a1, the TV's "Phone remote". Press these (desktop):**
   1. Quickest: `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts --headed --workers=1` (stop `pnpm relay:dev` first; about 2 min). Or open `artifacts/screenshots/phone-remote-*.png`.
   2. By hand: `pnpm relay:dev`; `pnpm build:web` and `pnpm --filter @lablo/web start`; `pnpm dev`, opened at `/?api=http://127.0.0.1:3100`. Then:
      1. on the live list press yellow (F3), or open Settings › "Phone remote" (after "Language");
      2. the QR shows with "Waiting for your phone…": open its link (the screen's `data-link`) in a narrow window on 127.0.0.1;
      3. the TV says "Phone connected", the page says connected, with no digits;
      4. Back (Esc) twice: the page stays connected, and yellow (F3) shows "Phone connected" again;
      5. RIGHT twice to "Disconnect the phone", then OK: the live list, and the page says the TV ended it;
      6. yellow again: a new QR; "Done" closes it with its room.
   3. A native read of the Arabic `remote.*` and `settings.remote*` strings in `apps/tv/src/i18n/ar.ts`.
   4. Decide when convenient: the QR's phone let in at once (keep or always ask)?
3. **77e, abuse and load (desktop, no UI):** runbook `docs/runbooks/relay.md`, "Abuse and load"; `pnpm load:relay` (about 30 s); `pnpm test:relay` (about 75 s); decide the relay's cost guard (1, 2 or 3) before step 34.
4. **77d2, the remote page `/r`:** `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts --project=remote --headed --workers=1` (about 1 min; stop `pnpm relay:dev` first), or the screenshots `artifacts/screenshots/remote-*.png`. Is 12 h the right life for a phone's seat key?
5. **77d1, 77c2b, 77c2a, 77c1, 77b2, 77b1, 77a:**
   - the unit commands in earlier handovers (`git show 9dd3dde:HANDOVER.md`, "Checks for Omar" 4–7);
   - `pnpm verify:engines --self-test --engine chrome68` after `pnpm build:tv` (about 13 min).
   - Are 15 s (a TV's answer), six digits (the typed path), 12 h per room and one phone per room right?
6. **76a3–72c:** as listed in `git show 9dd3dde:HANDOVER.md` ("Checks for Omar" 8–13).
7. **Decisions:** the QR's phone (keep or ask); the relay's cost guard (1, 2 or 3); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
8. **Earlier legs' lists:** 72b's keys; 72a–71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
9. **On the real TVs after the build-out (option C):**
   - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
   - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
   - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen, "Add a TV", a reinstall keeping the licence;
   - **the phone remote: the yellow key on each remote, the QR scanned by a real phone across the room, the companion worker**;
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
    - **the relay (Cloudflare): it sees addresses for rate limits (IPv6 counted by its /64) and sealed frames only; the phone page keeps a random seat key per room in the browser's storage for 12 h (77d2); 78a2's typed code will keep a room and a public key on our server for the room's life.**
  - Also to cover: ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **One hundred and eight CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidates 88–93** (legs 233–238): `git show 110bee7:HANDOVER.md` (grep "Candidate").
  - **Candidates 94–99** (legs 239–244): `git show 511accf:HANDOVER.md` (grep "Candidate").
  - **Candidates 100–104** (legs 245–250): `git show f045eb8:HANDOVER.md` (grep "Candidate").
  - **Candidates 105–107** (legs 251–253): `git show 9dd3dde:HANDOVER.md` (grep "Candidate").
  - **Candidate 108 (leg 254):**
    - CLAUDE.md's apps/tv lines: `apps/tv/src/remote/` is remote.js (a lazy file in `APP_LAZY`, with `apps/tv/src/i18n/en-remote.ts` and core's `qr.ts`); main.js keeps only `lazy/remote-file.ts`;
    - the TV's colour keys on the live list: red favourites, green guide, blue search, **yellow the phone remote**;
    - `pnpm e2e:web`'s tv project now runs `e2e/phone-remote-api.spec.ts` against `wrangler dev`, with its own TEST-NET `cf-connecting-ip` for the TV's room opens.
