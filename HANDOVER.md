# Lablo IPTV: relay leg 258 opening prompt (written by leg 257, 2026-12-02)

You are leg 258 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his decisions (**13**); phases 11–19 hold steps 60–86 (plus 78w, 78x and 78y).

## Status
- **Legs 1–256** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3, 77 (the relay, all of it) and 78a (the TV's "Phone remote": 78a1 the QR, PR #290; 78a2a the typed code's server registry and `/r`'s field, PR #291; 78a2b the TV's typed code, T2 and "Allow", PR #292). Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 890 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 257 (this one): 78b refined and split into 78b1 and 78b2. 78b1 was built, mutated and merged as `f9f41ca` (PR #293) and is ticked** (row 257, `962e8b0`, its unit count corrected in the next commit). **78b2 is next** (the heartbeat, Chromium 68's re-probe, the latency harness); when it's done, 78b's parent line gets ticked too.
  - **Refined** (RELAY 78b's "Refined in leg 257"):
    - A phone's key goes where the remote's would. The gate or a hidden app: refused. An alert: the alert host's navigator. The TV's keyboard open or a text field focused: refused (78c sends text there). Otherwise the live navigator, after the same `live.activity()`/`player.activity()` a remote key gives.
    - The key goes straight to a navigator's `handle(intent)`, with no synthetic `KeyboardEvent`: webOS has no key codes for PREV_CH, AUDIO or SUBTITLES.
    - Answers: a key taken is `ack`, a key not taken is `ack` with `why: 'refused'`. Other request kinds stay refused until 78c–78f.
    - Home is left out (the TV's own system key; no Intent).
  - **Built** (RELAY 78b's "Built in leg 257"; architecture.md "Built in step 78b1"; ADR-017's "A phone's keys"; runbook web.md "The pad (step 78b1)" and "Try the TV's side by hand" step 9):
    - **remote.js:** `apps/tv/src/remote/phone-keys.ts` (`createPhoneKeys`). `companion.ts` takes `keys` (`Omit<PhoneKeysOptions, 'nav'>`) and answers each request once: `taken = body.k === 'key' && keys.press(body.key)`.
    - **Main:** `remoteKeys(sources)` in `apps/tv/src/lazy/remote-file.ts`. It turns main's gate view, alert host (`shown`, `binding.nav`), `sharedScreenKeyboard`, `document.activeElement`, `alertKey` and `platform.onLifecycle` into the companion's `keys`. `main.tsx` passes it to `createRemoteFileHost`.
    - **The page** (`apps/web/src/remote/`):
      - `pad.ts`: the rows `PAD_TOP`, `PAD_ARROWS`, `PAD_CHANNELS`, `PAD_COLOURS` and `PAD_DIGITS`, plus `PAD_LABELS` and `padDigit`.
      - `RemotePage.tsx`'s `Pad`: `dir="ltr"`, `data-testid="pad"`, `data-key` on each of the 23 buttons, disabled while the link isn't up. The refused line has `data-testid="key-note"`.
      - `remote.ts`: `Remote.key`, one request; an `ack` answer dispatches `keyAnswer`.
      - `state.ts`: the connected view's `refused`.
      - 17 words in `phone/catalog.ts` (en and ar); the CSS in `phone/phone.css`.
    - **Tests:** 24 new unit tests (phone-keys 7, companion 5, remote-file 4, remote-state 2, remote-controller 3, remote-pad 3). The pad is also in `e2e/remote-page-api.spec.ts` (the remote project: the keys in order, the refused line, disabled while the TV is away, text-fit en/ar at 412 and 320 px, Arabic left to right) and in `e2e/phone-remote-api.spec.ts`'s QR test (the tv project: the real TV app worked from the pad, covering Back, DOWN/UP in Settings, OK and an alert answered with the next button and OK).
    - **Mutation** (`artifacts/mutate78b1.py`, hand list first): **50/51**, by group tv 28/28, web 11/12 (`w/answer-kind` is a named equivalent, kept for TypeScript's narrowing), page 9/9, e2e 2/2. Every control passed, and every kill was checked against its intended assertion.
    - **Unit suite:** 13,544 passed, 14 skipped. **Sizes:** main.js 491.2 → 491.4 KB on Tizen (479.1 → 479.4 on webOS), so **8.6 KB left**; remote.js 13.8 → 14.0 KB of 200; the relay worker unchanged at 113.9 KB of 150.
    - **CI (PR #293):** all 10 checks green on the first run (relay 2m07s, web 6m58s, engines 10m52s, e2e 1/2 15m42s, e2e 2/2 20m05s; media skipped by the change filter). Merged as `f9f41ca`; **the repo is PRIVATE again.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions" (13);
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **step 78b** (grep `78b. \*\*The remote pad`): its "From 77e" line, "Refined in leg 257" (above all **"78b2, refine when built"**) and "Built in leg 257"; the `78b2.` line and its Done when (`pnpm verify:engines --self-test --engine chrome68` with the heartbeat; the harness's numbers in the progress row);
   - the last progress rows (256, 257).
2. **ADR-017** ([docs/adr/ADR-017-realtime-relay.md](docs/adr/ADR-017-realtime-relay.md)): **"The heartbeat (step 77e)"** (`RELAY_PING`/`RELAY_PONG`, `setWebSocketAutoResponse`, a pinged socket's prompt close), "The TV's client" (reconnecting, `lost`, Chromium 68's 1006 at exp + 2 s), "The phone's client", "A phone's keys" (step 78b1).
3. **For 78b2** (refine first, write the decisions into RELAY 78b2):
   - `packages/protocol/src/relay.ts` (`RELAY_PING`, `RELAY_PONG`; the new `RELAY_PING_MS` 30 000 and `RELAY_PONG_TIMEOUT_MS` 10 000 go here);
   - the TV's client: `packages/data/src/relay-service.ts` (its socket, injected timers, `lost`, the retry ladder) and its tests (`relay-service.test.ts`, `test/*.relay.test.ts`, `test/relay-worker-bundle.test.ts`);
   - the phone's client: `apps/web/src/remote/` (`phone-relay.ts`, `socket.ts`; `remote.ts` builds it) and `apps/web/test/phone-relay.test.ts`;
   - the e2e checks that every frame is binary (grep `binary` in `e2e/` and `test/`): they must allow the ping;
   - the relay worker in `apps/relay` (the auto-response; any other text closes 1003);
   - the latency harness: e2e:web's tv project (`e2e/phone-remote-api.spec.ts`'s QR flow already taps the pad and waits for the TV's focus); measure a tap to the TV's focus change (both on the desktop's clock) and the phone's ack round trip; print the numbers; put them in the runbook and the progress row.
4. **Memory:** iptv-relay-workerd-gotchas (a pinged socket's close is prompt; Chromium 68's 1006; test:relay's 10 opens are full), iptv-old-engine-walk (verify:engines, its own wrangler dev, `pnpm build:tv` first), mutation-script-windows (leg 257), bg-watcher-memory-reap (leg 257), gh-pr-checks-watch-race (leg 257), iptv-repo-public-lablo, iptv-ci-media-ffmpeg-apt, iptv-rights-names-rule, iptv-ui-test-gotchas, iptv-text-fit-check, iptv-tv-bundle-polyfills, iptv-web-backend-gotchas, use-write-tool-for-doc-batches, relay-peer-session-decisions.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -5` shows this handover's commit, the unit-count fix, `962e8b0` (the RELAY tick and row 257), `f9f41ca` (PR #293's merge = origin/main), `061ca7d`;
   - `origin/relay/iptv-20261101-214120` is this handover's commit (pushed at the end of leg 257);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 78b2, the heartbeat and the latency harness:**
   - refine first, against "Read first" 3. Decide and write into RELAY 78b2:
     - where each client's ping timer lives and how it's injected for tests;
     - what a missed pong does: drop the socket and reconnect as a drop, never as an end;
     - a phone page hidden in the background (timers throttled): does a late pong count as missing?
     - whether the TV's `lost` rule (77c2b) can be simplified once a pinged socket gets the room's 4000. Check it on Chromium 68 with `verify:engines`.
   - tests first. Use fake timers in both clients' unit tests. test:relay against `wrangler dev` (its 127.0.0.1 opens are full at 10: a new test sends its own TEST-NET `cf-connecting-ip`).
   - **The TV's worker changes, so:** `pnpm build:tv` (in the background, nothing else running), then `pnpm verify:engines --self-test --engine chrome68` (about 13 min, in the background, alone). The budgets are main 500, lazy 200, workers 150 KB; the relay worker is at 113.9.
   - mutation with the hand list first (`artifacts/mutate78b1.py` is the newest template). **Pick single e2e tests by `file:line`, not `-g`** (see the gotchas). Run the groups one at a time, preferably in the foreground in chunks under 10 minutes.
   - the latency harness in the tv project, with its numbers in the test's output, the runbook (web.md or relay.md) and the progress row;
   - docs: ADR-017 ("The heartbeat", the clients' sections), architecture.md ("Built in step 78b2"), runbook relay.md and web.md.
   - when 78b2 is merged, tick 78b2 and also the parent 78b ("Done in leg N": 78b1 PR #293 as `f9f41ca`, 78b2 PR #… as …). 78c (the phone's keyboard/text) is next after that.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - **Before pushing, eslint every file edited since the last full lint.**
   - Scan `f9f41ca..HEAD`'s added lines for secrets (keys, tokens, emails, addresses other than TEST-NET/127.0.0.1/2001:db8::). Run `vitest run test/rights-names.test.ts` after `git add`. Make the repo public, wait ~30 s (`timeout 30 tail -f /dev/null`), push, `gh pr create --body-file`.
   - Wait ~25 s and **confirm 10 checks** (`gh pr checks N`; `media` may read `skipping`, which counts).
   - Poll in bounded foreground loops through gh's JSON (**never `grep -P`**): `for i in $(seq 1 9); do pend=$(gh pr checks N -R Omarmarei/Lablo --json bucket --jq '[.[]|select(.bucket=="pending")]|length'); fail=$(gh pr checks N -R Omarmarei/Lablo --json bucket --jq '[.[]|select(.bucket=="fail" or .bucket=="cancel")]|length'); if [ "$fail" != "0" ] || [ "$pend" = "0" ]; then break; fi; timeout 58 tail -f /dev/null; done`. A full run takes three calls (up to ~28 min). If pending reads 1 just as the last check turns green, recheck the full list and `mergeStateStatus`.
   - **Green:** `gh pr merge N --merge`, then make the repo private at once.
   - **Red:** read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`). For a known flake: `gh run rerun <run> --failed` while the repo is still public. For a real failure: fix and push (a new push cancels the old run).
   - Then wait ~20 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, the unit-count fix, `962e8b0`, `f9f41ca` (= origin/main), `061ca7d`, `79797a0`, `6125cc7`, `452ba6d`, `4042135`, `f83aea1`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched (its `.wrangler/` is untracked and not ours to touch). A leg's shell may start there, or reset to it mid-leg (it did this leg after a `cd` into the job dir): use absolute worktree paths.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261202120000_remote_codes` (test-only). No Cloudflare account exists; the relay runs only under `wrangler dev`.
- **The relay run:** session 257 of cap 400.
- **Gitignored but present:**
  - `node_modules` (wrangler 4.163.0, workerd 1.20261116.1; Playwright 1.64.1), `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*` (the Chromium 68 snapshot in `.cache/engines`);
  - `apps/web/.next` (rebuilt from clean sources after the page mutants: 78b1's code);
  - `dist/` from leg 257's `build:tv` (78b1's code);
  - `artifacts/`: `mutate78b1.py` and `mutate78b1-out/`, `screenshots/remote-pad-*.png` and `phone-remote-<en|ar>-pad.png`, earlier legs' scripts and screenshots.
- **Scratch (job dir, may be gone):** `tick78b1.py`, `docs78b1.py`, `mutres.py`, `fixmut.py`, `pr78b1.md`, and the patch scripts `hooks78b1.py`, `e2e78b1.py`, `web78b1c.py`.
- **Docker:** `lablo-web-postgres-1` is up. No `wrangler dev`, workerd, `next start`, Vite or engine container is left running (ports 8790, 3100, 3101, 3102 and 5393 are free).

## Verified vs not
- **Verified:**
  - 78b1: CI 10/10 (PR #293); mutation 50/51 with passing controls (one named equivalent); local gates (TV, web and root typecheck; eslint on every changed file; the unit suite 13,544; e2e:web remote 7/7; the tv project's phone-remote-api QR and typed tests in en and ar; build:tv budgets);
  - 78a2b, 78a2a, 78a1, 77e–77a, 76a3–73b2a: CI each (PRs #292–#267) and mutation.
- **Not verified:**
  - **the pad with a real phone and a real TV.** The e2e uses the TV's dev app in Chromium and a phone-sized page. Not checked: touch on a real phone, the pad's look on a small phone, a remote's key and a phone's key at the same moment, the pad over a public relay (`wss://`, step 34);
  - **the phone remote on Chromium 68 and on the real TVs** (option C): remote.js's load, the companion worker, the yellow key on both remotes, a phone's keys reaching the player (CH +/−, Play/Pause) on a TV;
  - **the latency of a key** (78b2's harness measures it on the desktop; a TV's is unknown);
  - **anything on Cloudflare itself** (no account until step 34): close timing, the ping's effect, the binding's per-location counts, real latencies, the WAF block, the `cf-connecting-ip` it sends, the spending limit's behaviour;
  - **the heartbeat from a browser or Chromium 68** (78b2);
  - **the session's speed on a 2020 Samsung** (up to six X25519 per handshake with T2's accept, in tweetnacl's JavaScript);
  - **the Samsung store on any TV** (76b needs Partner status, the DPI portal and the Samsung). Open questions: does Samsung accept a server-made CheckValue (ticket Q7); `getSystemConfig`'s country format; page numbers as numbers; the real `payDetail` shape; whether `buyItem` needs `sso.partner`;
  - **a Samsung purchase against the real server**; **Paymentwall's real SDK anywhere** (75b);
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: `exempt`);
  - the Buy screen and vouchers on a real TV; licence.js and remote.js from the store build in a browser;
  - two real TVs linking each other; the link from a real phone;
  - **earlier legs' lists, on the real TVs:** licence.js's words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch; the lock card, the webOS Back from it, and "Watch" from My teams under the lock; the native read of the Arabic strings; the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks; the webOS `settings.query` group; the licence worker and the companion worker on a real TV;
  - **earlier legs' lists, off the TVs:** prayer times against an authority's table; Ramadan 1448's dates; the CLI against a real Neon database.
- **Migrations and deploys:** none in production. Definition of Done items 3–4 are N/A until step 34: `20261202120000_remote_codes` joins the first production `prisma migrate deploy` there, with Omar's word.

## Gotchas and lessons (still true)
**This leg (78b1; memory mutation-script-windows, bg-watcher-memory-reap and gh-pr-checks-watch-race have leg 257 lines):**
- **`-g QR.link.waiting` matched no test:** the title reads "QR link: waiting", and `.` matches one character, not ": ". The control "killed" with "No tests found", so every mutant "died". **Pick one e2e test by `file:line`** (`e2e/remote-page-api.spec.ts:229`). Read the control's verdict in the first lines of the output before trusting any kill.
- **A background page-mutation group was reaped for low memory** after 7 of 9 mutants (4.6 GB free). It left `RemotePage.tsx` mutated (a reap skips the script's `finally`). Restore the file with `git checkout`, then finish the rest in the foreground by name (`mutate78b1.py page p/note p/ch-face p/digit-face`). **Rebuild `.next` before any other e2e:web run**: the last page mutant's build stays there.
- **vitest's CLI filters are substrings of a file's path:** `vitest run test packages tools` runs every test file (`test` matches `*.test.ts`), so it is the whole suite. Older handovers suggested exactly that split. To run only the root tests, filter with `test/` (that may still match nested `test/` folders; check the file count).
- **A phone's key goes straight to a navigator, not as a synthetic `KeyboardEvent`.** The gate and the alert host capture keys at the window, and the screen keyboard captures at the document. So the router asks main through hooks (`remoteKeys`), and the e2e proves the alert route (`e/alert-wire`).
- **`e2e/alerts.ts`** (`notice`, `pushAlert`, `expectShown`, `expectAnswer`) drives an alert in any tv-project spec. `phone-remote-api.spec.ts` uses it for the pad.
- **The TV app's package is `@lablo/app-tv`**, not `@lablo/tv`: typecheck with `npx tsc --noEmit -p .` inside `apps/tv` (or `apps/web`).
- **A `cd` into the job dir reset the shell to the main checkout** for the next call. Use absolute paths and `git -C`.
- **CI's media job was `skipping`** (no media paths changed); it still counts among the 10. e2e 2/2 took 20m05s.

**Leg 256 (78a2b), still true:**
- **An accept is bound to its open's ephemeral key:** to test which key an accept is under, give two phones the same open and offer each the frame.
- **Pairing's `pair__steps` is `flex: 1`:** a borrowed body needs its own wrapper.
- **All three TEST-NET blocks are taken for e2e:web room opens** (`192.0.2.x` phone-remote-api QR, `198.51.100.x` remote-page-api typed, `203.0.113.x` phone-remote-api typed). A fourth spec uses `2001:db8::` (a /64 per run).
- **No outer `timeout` around a mutation script:** size groups to fit 10 minutes instead (this leg's page mutants ~30 s each, e2e ~30–57 s).
- **A guard kept only for TypeScript's narrowing** is a named equivalent in the mutation list (78b1's `w/answer-kind`).

**Leg 255 (78a2a), still true:**
- **Python `subprocess` with `['cmd', '/c', '... -g "typed code"']`:** inner quotes break. Use space-free patterns, or better `file:line`.
- **`grep -P` fails in this Git Bash**: poll CI through gh's `--json bucket --jq`.
- **Web mutants via `build:web` take 25–35 s each** (Next's build cache). Rebuild after the group.
- **A Node-side POST to the web server keys its rate limit on `x-forwarded-for`**, the relay's opens on `cf-connecting-ip`.
- **A bash heredoc holding a Python patch** can fail: Write the script into the job dir and run it with `python -X utf8`.

**Leg 254 (78a1), still true:**
- **The TV's relay calls in e2e:** `page.route(REMOTE_RELAY_ORIGIN + '/v1/rooms')` catches the companion worker's POST; `route.continue` with `cf-connecting-ip: <TEST-NET>` gives it its own open limit; `route.fulfill` 429/503 needs `Access-Control-Allow-Origin: *`.
- **Rooms of 30 s in e2e:web:** finish a room's phone flow in ~25 s; check a room's end on a fresh room.
- **A lazy file's loading screen** shows in e2e only with its first load held (route `/src/remote/remote.ts`, 2 s).
- **Text-fit of a screen without lists:** toggle `<html data-large-text="on">` directly.
- **`ENGLISH` has three parts:** a test that loads only licence.js expects `{...EN, ...EN_LICENCE}`. New remote words on the TV go in `en-remote.ts` and `ar.ts`; the phone page's in `apps/web/src/phone/catalog.ts`.
- **e2e mutants on the TV's dev app need no build** (Vite serves the sources).

**Leg 253 (77e), still true:**
- Local `wrangler dev` passes `cf-connecting-ip` through and keys the limits on it: TEST-NET and 2001:db8:: values only. test:relay's opens from 127.0.0.1 are 2 + 1 + 1 + 6 = 10, which is FULL: a new test there sends its own address.
- A pinged socket closes promptly on local workerd.
- `pnpm load:relay` runs its own `wrangler dev`; run it alone. A flood in a test must beat its bucket by far.
- Timing bounds: "held for seconds", not tuning (this PC swings 3×). The latency harness should report numbers, not gate on tight ones.

**Leg 252 (77d2), still true:**
- **e2e:web starts four servers** (3101, Vite 5393, 3102, `wrangler dev` 8790). A running `pnpm relay:dev` on 8790 fails the whole run: stop it first. Run the remote project at most twice a minute.
- "The TV away" in e2e: hold `RelayService`'s first retry timer.
- Mutation: a Read of the source during a run shows a mutant; judge only after DONE; rerun the whole group after fixing a survivor.

**Legs 248–251, still true:**
- Phone browsers keep the relay's close codes (Chromium's arrive 2 s late). Chromium's Local Network Access: a socket to 127.0.0.1 from a non-loopback page fails with 1006.
- Chromium 68 reports a room's end on local workerd as 1006 at exp + 2 s (without a ping): 78b2 re-probes this with the ping.
- `verify:engines` never rebuilds `dist/tv-vectors` (`pnpm build:tv` first); it starts its own `wrangler dev`.
- A room id in tests is a real 16-byte base64url (`'R'.repeat(21) + 'A'`); T is 43 characters.
- An unresolved-promise mutant costs 30 s per test: use race helpers.

**Legs 247 and earlier, still true:**
- **Tests and lists:**
  - `test/rights-names.test.ts` scans tracked files only (run it after `git add`).
  - A new schema module stays out of protocol's index.
  - Build constants in unit tests: `vi.stubGlobal`, then `vi.unstubAllGlobals()`.
  - A new relay event field reaches the hello pins in `test/*.relay.test.ts`, `test/relay-worker-bundle.test.ts` and `apps/tv/src/vectors/relay-check.ts`.
  - `e2e:web` specs are listed in both Playwright configs (and `changes.mjs` with a `ci-changes` case).
- **Mutation:** a comment-only control per group; check that each kill failed the intended test (grep `> NNN |` and `Expected` in the outputs).
- **Patch scripts:** write them into `$CLAUDE_JOB_DIR/tmp` with the Write tool. Write turns backslash-u escapes into raw characters; a bash heredoc turns `\\n` into a newline.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, `new URLSearchParams`; no CSS `min()`/`max()` in main.js.
- **Background work:** CI pollers and mutation groups can get reaped, so use bounded foreground loops and foreground chunks. The unit suite in the foreground: `pnpm exec vitest run --maxWorkers=3` finishes in about 3 minutes (13,544 tests); `pnpm test:web` separately when web routes change.

**CI and GitHub:**
- **Visibility:** the repo is PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Make it private right after, then wait ~20 s before the next git call. A branch push alone triggers no CI.
- **10 checks**; a run takes ~17–28 min.
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`; the `tv-data-engine-extras` setBusy race; text-fit's resumed-player Back, its live-preview step, and text-fit at XX:59; an artifact upload's ECONNRESET; the media job's font install and its ffmpeg install.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes. Check free memory before a heavy run (`Get-CimInstance Win32_OperatingSystem`: this leg had 4.6 GB physical free).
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
- **Leg 257's calls** (RELAY 78b's "Refined/Built in leg 257"; ADR-017's "A phone's keys"; reversible until 78 ships):
  - a phone's key goes where the remote's would: the gate or a hidden app refuse it; an alert takes it; the TV's keyboard or a text field refuse it (78c); otherwise the live navigator after the activity;
  - no synthetic key events; Home left out; an edge key or one a screen ignores is still "taken";
  - the pad: left to right in both languages, 23 keys, disabled while the TV is away, no key repeat on a held button yet (78h); a refused key shows a line until a key is taken.
- **For 78b2 to decide (not Omar's):** the ping timers' place and injection, a missed pong's handling, a hidden phone page, the `lost` rule's fate, what the harness measures and reports.
- **Leg 256's calls:** T2 and two accepts per open; a new code every 9 minutes; "Allow" first; "Don't allow" opens a new room; Back refuses and closes; a QR's phone is still taken at once.
- **Leg 255's calls:** a `RemoteCode` table of its own; a code lives 10 minutes; limits 20 codes made and 30 reads per 10 min per address; bare `/r` shows the field; **78y3's cap: 50 live rooms per address** (Omar said "generous, more than 20"; he can name another number).
- **Leg 254's calls:** the yellow key opens the phone remote; the Settings row after "Language"; "Done"/Back on an untaken room closes it; a taken phone stays for the app's life.
- **Legs 253–245's calls** (ADR-017) and earlier legs' calls stand. **Omar's decisions 10–13** are steps 78w, 78x, 78y1–78y3 and step 34's cost guard.
- **Gates waiting on Omar, later:** 78w1's provider pick; 78x1's question about TVs whose platform gives no ID; step 34 (accounts and keys, every deploy and production migration).
- **The store tickets** (`docs/store/payments-questions.md`) are unanswered: Samsung's has 7 questions (Q7: may our server make the CheckValue?); both have Q3 ("a licence bought elsewhere"), which gates 78w4's QR.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done. Steps left open for their remaining sub-steps: 69 (69g), 75 (75b), 76 (76b), 78 (78b2, 78c–78h, 78w, 78x, 78y).
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`).
   - Samsung's ends with Q7; both Q3s decide whether the website QR (78w4) may show on that store.
   - Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?".
   - **The Samsung Partner application was due 1 Dec.**
2. **78b1, the pad (desktop):**
   1. Quickest: `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts -g by.its.QR --headed --workers=1` (stop `pnpm relay:dev` first; about 1 min per locale). It shows the TV app worked from the phone's pad: Back, the arrows, OK, and an alert answered from the phone. Or open `artifacts/screenshots/phone-remote-<en|ar>-pad.png` and `remote-pad-*.png`.
   2. By hand: runbook web.md, "Try the TV's side by hand", step 9, after steps 1–3.
   3. A native read of the pad's Arabic in `apps/web/src/phone/catalog.ts`: `remote.pad` «أزرار التحكم», the `remote.key.*` names (أعلى، أسفل، يسار، يمين، موافق، رجوع، تشغيل أو إيقاف مؤقت، القناة التالية، القناة السابقة، الأحمر، الأخضر، الأصفر، الأزرق), `remote.chUp` «قناة +», `remote.chDown` «قناة −», `remote.keyRefused` «لا يستطيع تلفازك استقبال الأزرار الآن. تحقّق ممّا يعرضه.».
   4. Is a pad without Home, and without a held button repeating (until 78h), right for now?
3. **78a2b, the typed code on the TV (desktop):** `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts -g typed.code --headed --workers=1`, or `artifacts/screenshots/phone-remote-<en|ar>-typed-*.png` and `-allow-*.png`. By hand: runbook web.md, "Try the TV's side by hand", steps 7 and 8. A native read of `remote.allowTitle`, `remote.allowBody`, `remote.allow` and `remote.refuse` in `apps/tv/src/i18n/ar.ts`. Is a new code every 9 minutes right, and should an allowed phone be remembered (the 78h idea)?
4. **78a2a, the typed code on `/r` (desktop):** `pnpm exec playwright test -c playwright.web.config.ts --project=remote -g typed.code --headed --workers=1`, or `artifacts/screenshots/remote-code-*.png`; a native read of `remote.badAction`, `remote.codeTitle`, `remote.codeBody` and `remote.codeContinue` in `catalog.ts`. If 50 live rooms per address (78y3) isn't the number you want, say which.
5. **78a1, the TV's "Phone remote":** `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts --headed --workers=1` (about 3 min), or `artifacts/screenshots/phone-remote-*.png`; runbook web.md, "Try the TV's side by hand" steps 1–6.
6. **77e, abuse and load (desktop, no UI):** runbook `docs/runbooks/relay.md`, "Abuse and load"; `pnpm load:relay` (about 30 s); `pnpm test:relay` (about 75 s).
7. **77d2, the remote page `/r`:** `pnpm exec playwright test -c playwright.web.config.ts --project=remote --headed --workers=1` after `pnpm build:web` (about 1 min). Is 12 h the right life for a phone's seat key?
8. **77d1–77a:** the unit commands in earlier handovers (`git show 9dd3dde:HANDOVER.md`, "Checks for Omar" 4–7); `pnpm verify:engines --self-test --engine chrome68` after `pnpm build:tv` (about 13 min).
9. **76a3–72c:** as listed in `git show 9dd3dde:HANDOVER.md` ("Checks for Omar" 8–13).
10. **Earlier legs' lists:** 72b's keys; 72a–71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
11. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen, "Add a TV", a reinstall keeping the licence;
    - **the phone remote: the yellow key on each remote, the QR scanned by a real phone across the room, the typed code and "Allow", the pad's keys moving the TV (CH +/− and Play/Pause on the player), the companion worker**;
    - Paymentwall's sandbox on the LG (75b) and Checkout's staging zone on the Samsung (76b);
    - a typed Lablo code's scrypt time on each TV; the relay handshake's time on each TV.
12. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings).

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets by 3 Dec (Samsung's with Q7; both Q3s gate the website QR);
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - **Vercel: confirm the plan on Vercel's own pricing and terms pages first** (decision 13: Hobby is for personal, non-commercial use; likely Pro, about US$20 a month).
    - **the Vercel names:** `DATABASE_URL`; `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`; `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`; `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`; `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`; `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`; **`LABLO_RELAY_ORIGIN`** (77d2: the relay's https origin, a build value; the Vercel build fails without it).
    - **a Cloudflare account for the relay (step 77):**
      - **the Workers Paid plan** (US$5 a month), billing notifications, and **a spending limit of US$15 a month above the included usage** (decision 13);
      - "Pseudo IPv4" off on the relay's zone;
      - **step 78y3's cost guard (50 live rooms per address) merged before the first deploy** (decision 12);
      - a custom domain or route (`workers_dev: false`), and the rate-limit namespace ids (7701 and 7702 must be unique in the account);
      - then `wrangler deploy` from `apps/relay`, with his word;
      - **after that, the relay's production host goes into `tv-defines.config.ts`'s `PRODUCTION_RELAY_BASE` and Vercel's `LABLO_RELAY_ORIGIN`.** Until then `PRODUCTION_RELAY_BASE` is null and the store build's phone remote points at the dev relay.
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
  - the privacy text must name:
    - funnel telemetry (with the trial's start and the lock); the chosen city; the licence's per-TV id and its consent wording; on the LG, Paymentwall's own payment screens and script;
    - **the relay (Cloudflare):** it sees addresses for rate limits (IPv6 counted by its /64) and sealed frames only; the phone page keeps a random seat key per room in the browser's storage for 12 h (77d2);
    - **the typed code:** our server keeps the code's hash, a room id and a public key of the TV's (T2, made per room, never the QR's) for 10 minutes, and the TV registers a new one every 9 minutes while its QR shows (78a2a, 78a2b);
    - 78y3's per-address object will be named by a keyed hash of the address;
    - **a phone's keys go to the TV sealed, and only the TV reads them (78b1).**
  - Also to cover: ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit (78y2 moves one row to another country).
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **One hundred and eleven CLAUDE.md gaps wait for his word:**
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
  - **Candidate 109 (leg 255):** `git show 66cc02d:HANDOVER.md` (grep "Candidate 109": `/v1/remote`, `RemoteCode`, bare `/r`, space-free Playwright filters).
  - **Candidate 110 (leg 256):** `git show 66cc02d:HANDOVER.md` (grep "Candidate 110": the room's two keys, `hello.via`, "Allow", the hello pins, the TEST-NET blocks).
  - **Candidate 111 (leg 257):** CLAUDE.md's relay and TV lines: a phone's key goes where the remote's would (remote.js's `phone-keys.ts` over main's `remoteKeys`: gate or hidden refused, an alert's navigator, the TV's keyboard or a text field refused, else the live navigator after the activity), never as a synthetic `KeyboardEvent`; the TV app's package is `@lablo/app-tv`; vitest's CLI filters are path substrings (`test` matches every file); mutation scripts pick one e2e test by `file:line`.
