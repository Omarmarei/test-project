# Lablo IPTV: relay leg 259 opening prompt (written by leg 258, 2026-12-02)

You are leg 259 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his decisions (**13**); phases 11–19 hold steps 60–86 (plus 78w, 78x and 78y).

## Status
- **Legs 1–257** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3, 77 (the relay, all of it), 78a (the TV's "Phone remote": the QR, the typed code, "Allow"; PRs #290–#292) and 78b1 (a phone's keys end to end and the pad, PR #293). Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 900 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 258 (this one): 78b2 was refined, built, mutated and merged as `a315d52` (PR #294). 78b2 and its parent 78b are ticked** (row 258, `6b60dfd`). **78c is next** (the phone's keyboard: text into the TV's focused field).
  - **Refined** (RELAY 78b2's "Refined in leg 258"):
    - each client's per-socket `Link` holds its heartbeat (`beat` timer, `pingAt`) on the client's injected timers;
    - the first ping goes as the socket opens (before the relay's notice), the next one 30 s after each pong. The ping skips the pacing queue and is sent last, after its timer is set, so a pong that comes at once still counts. A pong with no ping out is ignored;
    - a pong missing 10 s after its ping drops the socket and reconnects as for a drop (`lost(link, null)`: the session is kept, nothing ends);
    - **a late timer** (20 s or more after the ping: a phone page in the background, a throttled worker) means the client slept, so it pings again instead of dropping;
    - the `lost` 4404 rule (77c2b) stays as the fallback.
  - **Built** (RELAY 78b2's "Built in leg 258"; architecture.md "Built in step 78b2"; ADR-017's "The TV's client", "The phone's client", "The heartbeat", "On Chromium 68"; runbooks relay.md "The heartbeat" and web.md "The heartbeat (step 78b2)" and "A key's latency (step 78b2)"):
    - `@lablo/protocol/relay`: `RELAY_PING_MS` 30 000 and `RELAY_PONG_TIMEOUT_MS` 10 000, pinned by value.
    - data's `RelayService` and apps/web's `PhoneRelay`: `ping`, `unanswered` and `pong` methods; `send` takes a string too.
    - **Every fake socket now answers a ping with a pong and refuses other text** (see the gotchas).
    - **Chromium 68** (`verify:engines --self-test --engine chrome68`, twice, all 42 runs as expected): relay 12/12, **room B's end 59 ms and 45 ms after its exp** (3.0 s in leg 250). `RELAY_CHECK_END_MS` went from 30 s to 2.5 s to hold that.
    - **The latency harness:** `e2e/phone-remote-api.spec.ts`'s "a pad key's latency (step 78b2)" (tv project, English, rooms from `2001:db8:78b2:<seed>::1`). It runs 20 DOWN/UP taps through the local relay and prints a `[latency]` line. On this desktop: tap → the TV's painted focus median 12.8/12.4 ms (p95 13.8/13.1, max 14.5/13.3); the phone's round trip median 13.1/12.6 ms; tap → ack median 13.3/12.8 ms. The gate is a 1 s median.
    - **Tests:** 22 new unit tests (10 per client, the protocol pin, the in-memory relay stopping its pongs). test:relay counts each socket's ping and pong (`test/relay-heartbeat.ts`) and wants a pinged socket's end within 3 s of its exp.
    - **Mutation** (`artifacts/mutate78b2.py`, hand list first): **36/36** (tv 17, phone 15, page 4), every control passing. The two `pong-clear` mutants hung their group runs and were killed in one-mutant runs. Named equivalents: the `this.link === link` guards and `link.beat = null` in the heartbeat's callbacks.
    - **Unit suite:** 13,566 passed, 14 skipped. **Sizes:** main.js 491.4 → 491.5 KB on Tizen (479.5 on webOS), so **8.5 KB left**; the relay worker 113.9 → 114.3 KB of 150; remote.js 14.0 KB of 200.
    - **CI (PR #294):** all 10 checks green on the first run (relay 1m56s, web 7m05s, engines 11m07s, media 16m21s, e2e 1/2 14m42s, e2e 2/2 19m02s). Merged as `a315d52`; **the repo is PRIVATE again.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions" (13);
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **step 78**'s "Refine first against" list (grep `- \[ \] 78. \*\*Phone companion`);
   - **step 78c** (grep `78c. \*\*The keyboard`) and its "From 77b2" line (`text {n, text, done}`; the TV's `field {input, value, max}`; pin `RELAY_FIELD_INPUTS` minus `none` against ui's `TextFieldKind` in a test that can type-check ui);
   - 78b's "Refined in leg 257" (where a phone's key goes: the TV's keyboard open or a text field focused → refused, "78c sends text there") and 78b2's "Built in leg 258";
   - the last progress rows (257, 258).
2. **ADR-017** ([docs/adr/ADR-017-realtime-relay.md](docs/adr/ADR-017-realtime-relay.md)): the frame bodies (`text`, `field`), "A phone's keys" (78b1), both clients' sections and "The heartbeat" (78b2).
3. **For 78c** (refine first, write the decisions into RELAY 78c):
   - `packages/protocol/src/relay-frames.ts` (`RELAY_FIELD_INPUTS` `['none','text','url','password','tel']`, the `text` and `field` bodies) and its test;
   - ui: `packages/ui/src/components/TextField.tsx` (`TextFieldKind`), `packages/ui/src/focus/keyboard-layouts.ts`, `screen-keyboard.ts` (the shared screen keyboard), `text-editor.ts`, `remote.ts` (`isEditable`);
   - the TV: `apps/tv/src/remote/phone-keys.ts` and `companion.ts` (`text` is answered `refused` today, line ~280), `apps/tv/src/lazy/remote-file.ts` (`remoteKeys`: main's hooks, incl. `sharedScreenKeyboard` and `document.activeElement`);
   - the phone page: `apps/web/src/remote/` (`remote.ts`, `state.ts`, `RemotePage.tsx`'s connected view and `Pad`, `pad.ts`), `apps/web/src/phone/catalog.ts` (en and ar), `phone/phone.css`;
   - e2e: `e2e/phone-remote-api.spec.ts` (tv project: the real TV app from the phone) and `e2e/remote-page-api.spec.ts` (the remote project: the page against data's `RelayService` as the TV).
   - Questions to settle: when the TV sends `field` (focus on a field, the screen keyboard's open), what the phone shows (a text box, the field's kind and max), how `done` submits, whether the TV's own keyboard closes while the phone types and how it comes back, password fields (the phone sees no value? decide), RTL text, and what happens on a field change mid-typing.
4. **Memory:** iptv-relay-workerd-gotchas (leg 258: the fakes' text frames), mutation-script-windows (leg 258), iptv-own-keyboard-gotchas (the TV's own keyboard), iptv-ui-test-gotchas, iptv-text-fit-check, iptv-tv-bundle-polyfills (main.js 8.5 KB left: the text router belongs in remote.js), iptv-i18n-on-demand (new remote words: `en-remote.ts` and `ar.ts` on the TV, `catalog.ts` on the phone), iptv-zod-protocol-gotchas, bg-watcher-memory-reap, gh-pr-checks-watch-race, iptv-repo-public-lablo, iptv-ci-media-ffmpeg-apt, iptv-rights-names-rule, use-write-tool-for-doc-batches, relay-peer-session-decisions.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -5` shows this handover's commit, `6b60dfd` (the RELAY tick and row 258), `a315d52` (PR #294's merge = origin/main), `edf338f`, `bbd2584`;
   - `origin/relay/iptv-20261101-214120` is this handover's commit (pushed at the end of leg 258);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 78c, the keyboard:**
   - refine first, against "Read first" 3, and write the decisions into RELAY 78c (split it if it won't fit one leg, as 78b was split);
   - tests first: the router and companion in remote.js, main's hooks in `remote-file.ts`, the page's state and view; the protocol pin of `RELAY_FIELD_INPUTS` against `TextFieldKind` in a test that type-checks ui (a root test can't: ui's `.tsx`);
   - e2e in both e2e:web projects (the tv project types into a real TV field from the phone; text-fit en/ar at 412 and 320 px for any new page view). New rooms need their own addresses: the three TEST-NET blocks are taken, and 2001:db8:78b2:: is the latency test's, so use another `2001:db8:<x>::/48`;
   - if main.js changes: `pnpm build:tv` and the budgets; if the companion worker changes: also `pnpm verify:engines --self-test --engine chrome68` (about 13 min, alone);
   - mutation with the hand list first (`artifacts/mutate78b2.py` is the newest template). Pick single e2e tests by `file:line`, and stop a group when its control doesn't survive;
   - docs: ADR-017, architecture.md ("Built in step 78c"), runbook web.md ("Try the TV's side by hand" gets a step), the progress row.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - **Before pushing, eslint every file edited since the last full lint.**
   - Scan `a315d52..HEAD`'s added lines for secrets (keys, tokens, emails, addresses other than TEST-NET/127.0.0.1/2001:db8::). Run `vitest run test/rights-names.test.ts` after `git add`. Make the repo public, wait ~30 s (`timeout 30 tail -f /dev/null`), push, `gh pr create --body-file`.
   - Wait ~25 s and **confirm 10 checks** (`gh pr checks N`; `media` may read `skipping`, which counts).
   - Poll in bounded foreground loops through gh's JSON (**never `grep -P`**): `for i in $(seq 1 9); do pend=$(gh pr checks N -R Omarmarei/Lablo --json bucket --jq '[.[]|select(.bucket=="pending")]|length'); fail=$(gh pr checks N -R Omarmarei/Lablo --json bucket --jq '[.[]|select(.bucket=="fail" or .bucket=="cancel")]|length'); if [ "$fail" != "0" ] || [ "$pend" = "0" ]; then break; fi; timeout 58 tail -f /dev/null; done`. A full run takes two or three calls (up to ~28 min). If pending reads 1 just as the last check turns green, recheck the full list and `mergeStateStatus`.
   - **Green:** `gh pr merge N --merge`, then make the repo private at once.
   - **Red:** read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`). For a known flake: `gh run rerun <run> --failed` while the repo is still public. For a real failure: fix and push (a new push cancels the old run).
   - Then wait ~20 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, `6b60dfd`, `a315d52` (= origin/main), `edf338f`, `bbd2584`, `9abd2f4`, `4784722`, `962e8b0`, `f9f41ca`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched (its `.wrangler/` is untracked and not ours to touch). A leg's shell resets to it after any `cd` outside the worktree: use absolute worktree paths.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261202120000_remote_codes` (test-only; no migration this leg). No Cloudflare account exists; the relay runs only under `wrangler dev`.
- **The relay run:** session 258 of cap 400.
- **Gitignored but present:**
  - `node_modules` (wrangler 4.163.0, workerd 1.20261116.1; Playwright 1.64.1), `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*` (the Chromium 68 snapshot in `.cache/engines`);
  - `apps/web/.next` (78b2's code: the page mutants' last build used the restored sources);
  - `dist/` from leg 258's last `build:tv` (78b2's code, the 2.5 s bound included);
  - `artifacts/`: `mutate78b2.py` and `mutate78b2-out/`, `mutate78b1.py`, screenshots, earlier legs' scripts.
- **Scratch (job dir, may be gone):** `docs78b2a.py`, `docs78b2b.py`, `docs78b2c.py`, `relay258.py`, `mem258.py`, `pr78b2.md`.
- **Docker:** `lablo-web-postgres-1` is up. No `wrangler dev`, workerd, `next start`, Vite or engine container is left running (ports 8790, 3100, 3101, 3102 and 5393 are free). About 3.1 GB of physical memory was free at the end.

## Verified vs not
- **Verified:**
  - 78b2: CI 10/10 (PR #294); mutation 36/36 with passing controls; local gates (typecheck everywhere, eslint on every changed file, the unit suite 13,566, test:relay 13/13, e2e:web remote 7/7, the tv project's phone-remote-api 5/5, build:tv budgets, verify:engines on Chromium 68 twice);
  - 78b1, 78a2b, 78a2a, 78a1, 77e–77a, 76a3–73b2a: CI each (PRs #293–#267) and mutation.
- **Not verified:**
  - **the heartbeat over Cloudflare itself** (step 34): its close timing, whether the runtime's pong is as prompt there, and a phone page frozen in the background on a real phone (the late-timer rule is unit-tested only);
  - **the latency of a key on a TV and over a real network** (the harness measures the desktop and local `wrangler dev`);
  - **the pad with a real phone and a real TV.** The e2e uses the TV's dev app in Chromium and a phone-sized page. Not checked: touch on a real phone, the pad's look on a small phone, a remote's key and a phone's key at the same moment, the pad over a public relay (`wss://`);
  - **the phone remote on the real TVs** (option C): remote.js's load, the companion worker, the yellow key on both remotes, a phone's keys reaching the player (CH +/−, Play/Pause);
  - **anything on Cloudflare itself** (no account until step 34): the binding's per-location counts, real latencies, the WAF block, the `cf-connecting-ip` it sends, the spending limit's behaviour;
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
**This leg (78b2; memory iptv-relay-workerd-gotchas and mutation-script-windows have leg 258 lines):**
- **A new text frame from a client breaks every fake socket whose `send` wraps its argument in `new Uint8Array(...)`:** a string gives an empty array, which a real relay refuses with 1003, and `relay-check.test.ts` flaked with "the TV's first frame is not an accept". Eight fakes needed it (data's, the phone's, engine-relay, remote-controller, the bundled worker's realm, MemRelay in `test/phone-relay-tv.test.ts`, `test/relay-worker.relay.test.ts`'s Node sockets, relay-check's seat). Grep `send(data` before adding any new frame kind.
- **A mutant that stops clearing a re-arming timer multiplies the fake timers** (`pong-clear`): its group hung until the 240 s kill. Run it alone with its intended test (`vitest run <file> -t pings.as.its.socket.opens`; `-t` is a regex, so use dots for spaces, and no quotes inside `cmd /c`).
- **e2e:web's relay rooms last 30 s:** 20 taps at 1.5 s each met the room's end at tap 19, so a slowdown mutant died but not at its gate. Size e2e flows (and slow mutants) to finish inside the room.
- **The phone page allows 16 pending requests,** so a test can't fill the pacing queue with keys alone. Burst just before the ping is due instead (the "ping past frames" test).
- **`verify:engines` after a bound change:** `pnpm build:tv` first (it never rebuilds `dist/tv-vectors`), then the run.
- **The shell resets to the main checkout** after a `cd` outside the worktree (it did twice this leg). Use absolute paths and `git -C`.

**Leg 257 (78b1), still true:**
- **Pick one e2e test by `file:line`** (`-g QR.link.waiting` matched no title: `.` is one character, not ": "). Read the control's verdict in the first lines of the output before trusting any kill.
- **A reaped background mutation group leaves its mutant in the source** (a reap skips the script's `finally`): `git checkout` the file, finish in the foreground by name, and **rebuild `.next` before any other e2e:web run**.
- **vitest's CLI filters are substrings of a file's path:** `vitest run test packages tools` runs every test file. Filter with `test/` and check the file count.
- **A phone's key goes straight to a navigator, never as a synthetic `KeyboardEvent`** (the gate, the alert host and the screen keyboard capture keys at the window/document). `e2e/alerts.ts` drives an alert in any tv-project spec.
- **The TV app's package is `@lablo/app-tv`**: typecheck with `npx tsc --noEmit -p .` inside `apps/tv` (or `apps/web`), or `pnpm typecheck` at the root (every package).

**Leg 256 (78a2b), still true:**
- **An accept is bound to its open's ephemeral key:** to test which key an accept is under, give two phones the same open and offer each the frame.
- **Pairing's `pair__steps` is `flex: 1`:** a borrowed body needs its own wrapper.
- **All three TEST-NET blocks are taken for e2e:web room opens** (`192.0.2.x` phone-remote-api QR, `198.51.100.x` remote-page-api typed, `203.0.113.x` phone-remote-api typed); `2001:db8:78b2::/48` is the latency test's. A new spec takes its own `2001:db8:<x>::/48` (a /64 per run).
- **No outer `timeout` around a mutation script:** size groups to fit 10 minutes instead.
- **A guard kept only for TypeScript's narrowing** is a named equivalent in the mutation list.

**Legs 255–252, still true:**
- **Python `subprocess` with `['cmd', '/c', '... -g "typed code"']`:** inner quotes break. Use space-free patterns, or better `file:line`.
- **`grep -P` fails in this Git Bash**: poll CI through gh's `--json bucket --jq`.
- **Web mutants via `build:web` take 25–35 s each.** Rebuild after the group.
- **A Node-side POST to the web server keys its rate limit on `x-forwarded-for`**, the relay's opens on `cf-connecting-ip`.
- **A bash heredoc holding a Python patch** can fail: Write the script into the job dir and run it with `python -X utf8`.
- **The TV's relay calls in e2e:** `page.route(REMOTE_RELAY_ORIGIN + '/v1/rooms')` catches the companion worker's POST; `route.continue` with `cf-connecting-ip: <address>` gives it its own open limit; `route.fulfill` 429/503 needs `Access-Control-Allow-Origin: *`.
- **A lazy file's loading screen** shows in e2e only with its first load held. **Text-fit of a screen without lists:** toggle `<html data-large-text="on">`.
- **`ENGLISH` has three parts:** a test that loads only licence.js expects `{...EN, ...EN_LICENCE}`. New remote words on the TV go in `en-remote.ts` and `ar.ts`; the phone page's in `apps/web/src/phone/catalog.ts`.
- **e2e mutants on the TV's dev app need no build** (Vite serves the sources).
- Local `wrangler dev` passes `cf-connecting-ip` through and keys the limits on it: TEST-NET and 2001:db8:: values only. test:relay's opens from 127.0.0.1 are FULL at 10: a new test there sends its own address.
- `pnpm load:relay` runs its own `wrangler dev`; run it alone. A flood in a test must beat its bucket by far.
- Timing bounds: "held for seconds", not tuning (this PC swings 3×). The latency harness reports numbers and gates only at 1 s.
- **e2e:web starts four servers** (3101, Vite 5393, 3102, `wrangler dev` 8790). A running `pnpm relay:dev` on 8790 fails the whole run: stop it first. Run the remote project at most twice a minute.
- "The TV away" in e2e: hold `RelayService`'s first retry timer.
- Mutation: a Read of the source during a run shows a mutant; judge only after DONE; rerun the whole group after fixing a survivor.

**Legs 251 and earlier, still true:**
- Phone browsers keep the relay's close codes (Chromium's arrive 2 s late without a ping). Chromium's Local Network Access: a socket to 127.0.0.1 from a non-loopback page fails with 1006.
- `verify:engines` starts its own `wrangler dev`.
- A room id in tests is a real 16-byte base64url (`'R'.repeat(21) + 'A'`); T is 43 characters.
- An unresolved-promise mutant costs 30 s per test: use race helpers.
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
- **Background work:** CI pollers and mutation groups can get reaped, so use bounded foreground loops and foreground chunks. The unit suite in the foreground: `pnpm exec vitest run --maxWorkers=3` finishes in about 2.5 minutes (13,566 tests); `pnpm test:web` separately when web routes change.

**CI and GitHub:**
- **Visibility:** the repo is PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Make it private right after, then wait ~20 s before the next git call. A branch push alone triggers no CI.
- **10 checks**; a run takes ~17–28 min (this leg 19 min).
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`; the `tv-data-engine-extras` setBusy race; text-fit's resumed-player Back, its live-preview step, and text-fit at XX:59; an artifact upload's ECONNRESET; the media job's font install and its ffmpeg install.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes. Check free memory before a heavy run (`Get-CimInstance Win32_OperatingSystem`: about 3 GB free this leg).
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
- **Leg 258's calls** (RELAY 78b2's "Refined/Built in leg 258"; ADR-017's both clients; reversible until 78 ships):
  - ping as each socket opens, then 30 s after each pong; a pong missing 10 s later drops and reconnects as a drop (the session kept);
  - a pong wait whose timer ran 10 s or more late pings again (a page in the background), and a page that stays frozen relies on the socket's own close;
  - the `lost` 4404 rule kept as the fallback; the relay check's room-B bound 2.5 s;
  - the latency harness gates only at a 1 s median.
- **For 78c to decide (not Omar's):** when the TV sends `field`, what the phone shows for each field kind (password included), `done`'s submit, the TV's keyboard while the phone types, RTL text, a field change mid-typing, and whether 78c splits.
- **Leg 257's calls:** a phone's key goes where the remote's would (the gate or a hidden app refuse it; an alert takes it; the TV's keyboard or a text field refuse it until 78c; otherwise the live navigator after the activity); no synthetic key events; Home left out; the pad left to right in both languages, 23 keys, disabled while the TV is away, no key repeat yet (78h).
- **Leg 256's calls:** T2 and two accepts per open; a new code every 9 minutes; "Allow" first; "Don't allow" opens a new room; Back refuses and closes; a QR's phone is still taken at once.
- **Leg 255's calls:** a `RemoteCode` table of its own; a code lives 10 minutes; limits 20 codes made and 30 reads per 10 min per address; bare `/r` shows the field; **78y3's cap: 50 live rooms per address** (Omar said "generous, more than 20"; he can name another number).
- **Leg 254's calls:** the yellow key opens the phone remote; the Settings row after "Language"; "Done"/Back on an untaken room closes it; a taken phone stays for the app's life.
- **Legs 253–245's calls** (ADR-017) and earlier legs' calls stand. **Omar's decisions 10–13** are steps 78w, 78x, 78y1–78y3 and step 34's cost guard.
- **Gates waiting on Omar, later:** 78w1's provider pick; 78x1's question about TVs whose platform gives no ID; step 34 (accounts and keys, every deploy and production migration).
- **The store tickets** (`docs/store/payments-questions.md`) are unanswered: Samsung's has 7 questions (Q7: may our server make the CheckValue?); both have Q3 ("a licence bought elsewhere"), which gates 78w4's QR.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done. Steps left open for their remaining sub-steps: 69 (69g), 75 (75b), 76 (76b), 78 (78c–78j, 78w, 78x, 78y).
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`).
   - Samsung's ends with Q7; both Q3s decide whether the website QR (78w4) may show on that store.
   - Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?".
   - **The Samsung Partner application was due 1 Dec.**
2. **78b2, the heartbeat and a key's latency (desktop):**
   1. The latency numbers: `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts -g latency --workers=1` (stop `pnpm relay:dev` first; about 1 min). It prints a `[latency]` line with the tap to the TV's focus, the phone's round trip and the tap to the ack.
   2. Chromium 68 with the heartbeat: `pnpm build:tv`, then `pnpm verify:engines --self-test --engine chrome68` (up to about 13 min). The relay line ends "room B's end NN ms after its exp".
   3. Is pinging every 30 s (and dropping after 10 s without a pong) right for a phone on mobile data?
3. **78b1, the pad (desktop):**
   1. Quickest: `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts -g by.its.QR --headed --workers=1` (about 1 min per locale), or `artifacts/screenshots/phone-remote-<en|ar>-pad.png` and `remote-pad-*.png`.
   2. By hand: runbook web.md, "Try the TV's side by hand", step 9, after steps 1–3.
   3. A native read of the pad's Arabic in `apps/web/src/phone/catalog.ts`: `remote.pad` «أزرار التحكم», the `remote.key.*` names (أعلى، أسفل، يسار، يمين، موافق، رجوع، تشغيل أو إيقاف مؤقت، القناة التالية، القناة السابقة، الأحمر، الأخضر، الأصفر، الأزرق), `remote.chUp` «قناة +», `remote.chDown` «قناة −», `remote.keyRefused` «لا يستطيع تلفازك استقبال الأزرار الآن. تحقّق ممّا يعرضه.».
   4. Is a pad without Home, and without a held button repeating (until 78h), right for now?
4. **78a2b, the typed code on the TV (desktop):** `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts -g typed.code --headed --workers=1`, or `artifacts/screenshots/phone-remote-<en|ar>-typed-*.png` and `-allow-*.png`. By hand: runbook web.md, "Try the TV's side by hand", steps 7 and 8. A native read of `remote.allowTitle`, `remote.allowBody`, `remote.allow` and `remote.refuse` in `apps/tv/src/i18n/ar.ts`. Is a new code every 9 minutes right, and should an allowed phone be remembered (the 78h idea)?
5. **78a2a, the typed code on `/r` (desktop):** `pnpm exec playwright test -c playwright.web.config.ts --project=remote -g typed.code --headed --workers=1`, or `artifacts/screenshots/remote-code-*.png`; a native read of `remote.badAction`, `remote.codeTitle`, `remote.codeBody` and `remote.codeContinue` in `catalog.ts`. If 50 live rooms per address (78y3) isn't the number you want, say which.
6. **78a1, the TV's "Phone remote":** `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts --headed --workers=1` (about 3 min), or `artifacts/screenshots/phone-remote-*.png`; runbook web.md, "Try the TV's side by hand" steps 1–6.
7. **77e, abuse and load (desktop, no UI):** runbook `docs/runbooks/relay.md`, "Abuse and load"; `pnpm load:relay` (about 30 s); `pnpm test:relay` (about 75 s).
8. **77d2, the remote page `/r`:** `pnpm exec playwright test -c playwright.web.config.ts --project=remote --headed --workers=1` after `pnpm build:web` (about 1 min). Is 12 h the right life for a phone's seat key?
9. **77d1–77a:** the unit commands in earlier handovers (`git show 9dd3dde:HANDOVER.md`, "Checks for Omar" 4–7).
10. **76a3–72c:** as listed in `git show 9dd3dde:HANDOVER.md` ("Checks for Omar" 8–13).
11. **Earlier legs' lists:** 72b's keys; 72a–71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
12. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen, "Add a TV", a reinstall keeping the licence;
    - **the phone remote: the yellow key on each remote, the QR scanned by a real phone across the room, the typed code and "Allow", the pad's keys moving the TV (CH +/− and Play/Pause on the player), the companion worker, a key's latency on each TV**;
    - Paymentwall's sandbox on the LG (75b) and Checkout's staging zone on the Samsung (76b);
    - a typed Lablo code's scrypt time on each TV; the relay handshake's time on each TV.
13. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings).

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
- **One hundred and twelve CLAUDE.md gaps wait for his word:**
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
  - **Candidate 111 (leg 257):** `git show 9abd2f4:HANDOVER.md` (grep "Candidate 111": a phone's key goes where the remote's would, never a synthetic `KeyboardEvent`; `@lablo/app-tv`; vitest's path-substring filters; `file:line` for e2e mutants).
  - **Candidate 112 (leg 258):** CLAUDE.md's relay lines: both clients send the heartbeat (`RELAY_PING` as each socket opens, then `RELAY_PING_MS` after each pong; a pong missing `RELAY_PONG_TIMEOUT_MS` later drops and reconnects as a drop; a late timer pings again); every fake socket must answer a ping and refuse other text (grep `send(data` before adding a frame kind); e2e:web rooms last 30 s, so flows and slow mutants must fit them.
