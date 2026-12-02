# Lablo IPTV: relay leg 260 opening prompt (written by leg 259, 2026-12-02)

You are leg 260 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his decisions (**13**); phases 11–19 hold steps 60–86 (plus 78w, 78x and 78y).

## Status
- **Legs 1–258** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3, 77 (the relay, all of it), 78a (the TV's "Phone remote": the QR, the typed code, "Allow"; PRs #290–#292), 78b1 (a phone's keys and the pad, PR #293) and 78b2 (the heartbeat and the latency harness, PR #294). Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 900 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 259 (this one): 78c was refined, built, mutated and merged as `db9622b` (PR #295) and ticked** (row 259, `7e71df0` and `28c6c48`). **78d is next** (search on the phone).
  - **Refined** (RELAY 78c's "Refined in leg 259"):
    - the TV's field is the focused `TextField`, found by remote.js in the DOM (`.z-field.is-focused`, then `.z-field__input` and `.z-field__label`), so no screen changed;
    - protocol (changed in place): `field {f, input, label, value, max}` numbers each announcement; `text {n, f, text|null, done}` (an older `f` is acked `missing`; `null` keeps the field's text). A password's value is never sent (`value ''`);
    - a phone's text is refused where a key would be (hidden, gate) and under an alert. It closes the TV's keyboard (the app's own by `ScreenKeyboard.dismiss()`, new in ui; the TV's own by `blur()`), then goes in as the keyboard types (the value plus one bubbling `input` event, only when it differs), with the activity. `done` moves DOWN.
  - **Built** (RELAY 78c's "Built in leg 259"; architecture.md "Built in step 78c"; ADR-017's "A phone's text"; runbook web.md "The box (step 78c)" and "Try the TV's side by hand" step 10):
    - `apps/tv/src/remote/phone-text.ts` (`findField`, `createPhoneText`). The companion starts it at each take (the QR's and "Allow"), announces again when the taken phone is back in its seat, stops it on a bye, a new code's hello and its own stop, and routes `text` to it. `PhoneKeys.free()`. `remoteKeys` passes the shared screen keyboard; main.tsx is unchanged.
    - The page `/r`: `TypeBox` above the pad (the label; an input of the field's kind; "Done"; a hint line under them that keeps its height, so the pad never moves). `state.ts`'s connected view has `field`, `typed` and `refused: 'key' | 'text' | null`. `remote.ts`'s `type`/`submit` keep one `text` in flight, and the newest goes next. 5 new words in en and ar.
    - **Found while building:** "Done" spanned the row and left the card at 320 px, and the placeholders were cut at 320 px. Both are fixed, and the e2e now checks the row's layout and the pad's y.
    - **Tests:** `phone-text.test.ts` 21; companion +5; remote-file, phone-keys, screen-keyboard and relay-frames +1 each; 4 samples; remote-state +2, remote-controller +3. e2e: the remote project's box tests (en, ar) and the tv project's keyboard tests (en with the app's keyboard, ar with the TV's DOM one).
    - **Mutation** (`artifacts/mutate78c.py`, hand list first): **80/80** (tv 50, data 5, phone 16, page 9), every control passing. The first runs left 9: 7 got tests; 1 was dead code (removed); 1 was a no-op mutant (rewritten).
    - **Chromium 68** (`verify:engines --self-test --engine chrome68`): all 42 runs as expected; relay 12/12, vectors 490/490.
    - **Sizes:** main.js 491.5 → 491.6 KB on Tizen (479.5 on webOS), so **8.4 KB left**; remote.js 14.0 → 16.1 KB of 200 (no new core-js module); the relay worker 114.3 → 114.4 KB of 150.
    - **CI (PR #295):** all 10 checks green on the first run (relay 2m07s, web 7m51s, engines 12m50s, media 15m28s, e2e 1/2 13m41s, e2e 2/2 17m36s). Merged as `db9622b`; **the repo is PRIVATE again.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions" (13);
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **step 78**'s "Refine first against" list (grep `- \[ \] 78. \*\*Phone companion`);
   - **step 78d** (grep `78d. \*\*Search on the phone`): "The query runs on the TV; the results are paged to the phone, sealed; OK plays on the TV";
   - 77b2's body list (grep `search {n, query, kinds?, from}`): `search` → `results {re, total, from, rows}` (item rows), `play {n, key}` (a ContentKey), `ack` `why` values (`locked`, `busy`…), the page rules (200 rows and one body, `relayPageRows`, one page request in flight);
   - 78c's "Built in leg 259" and the last progress rows (258, 259).
2. **ADR-017** ([docs/adr/ADR-017-realtime-relay.md](docs/adr/ADR-017-realtime-relay.md)): the bodies ("Kinds", "Requests and answers", "Paging within the relay's buckets"), the TV's client's "Requests" (the worker's own `busy`, a `results` answer cut to the rows that fit), "A phone's keys" and "A phone's text".
3. **For 78d** (refine first, write the decisions into RELAY 78d; split it if it won't fit one leg):
   - protocol: `packages/protocol/src/relay-frames.ts` (`search`, `results`, `play`, the item rows, `relayPageRows`) and `test/relay-bodies.test.ts` (content keys against core's `parseContentKey`);
   - the TV's search: `apps/tv/src/search/` (`search-state.ts`, the screen), the data engine's search call (the query worker), how a hit opens or plays (channel → the player; movie/series → their screens?), the parental locks and the licence lock on a played item (`locked`);
   - the companion: `apps/tv/src/remote/companion.ts` (`search`, `lineup` and `play` are refused today: the request handler's `why`), `phone-text.ts` as the pattern for a remote.js router;
   - the relay worker's answer path: `packages/data/src/relay-service.ts` (`answer`, the `results` cut, `busy`);
   - the phone page: `apps/web/src/remote/` (`remote.ts`, `state.ts`, `RemotePage.tsx`: the connected view now holds the refused line, the box and the pad, so a search view needs a place: a tab or a second view), `phone/catalog.ts`, `phone/phone.css`;
   - e2e: `e2e/remote-page-api.spec.ts` (remote project: `Tv` answers bodies by hand) and `e2e/phone-remote-api.spec.ts` (tv project, the real TV app: the mock provider's catalog has searchable "Lablo Test…" channels).
   - Questions to settle: the phone's search UI (where it sits beside the pad and the box); which kinds; how many rows per page and when the next page loads; what OK on a row does on the TV (play a channel, open a movie's or series' screen); locked items (shown? `locked` on play?); a search while the TV is on another screen; RTL; the TV's own search screen staying as it is.
4. **Memory:** iptv-relay-workerd-gotchas, mutation-script-windows (leg 259), iptv-ui-test-gotchas (leg 259: the phone page), iptv-own-keyboard-gotchas (leg 259), iptv-text-fit-check, iptv-tv-bundle-polyfills (main.js 8.4 KB left: routers belong in remote.js), iptv-i18n-on-demand, iptv-zod-protocol-gotchas, iptv-mock-provider-gotchas (the catalog's names), bg-watcher-memory-reap, gh-pr-checks-watch-race, iptv-repo-public-lablo, iptv-ci-media-ffmpeg-apt, iptv-rights-names-rule, use-write-tool-for-doc-batches, relay-peer-session-decisions.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -6` shows this handover's commit, `28c6c48` (row 259's tally), `7e71df0` (the RELAY tick and row 259), `db9622b` (PR #295's merge = origin/main), `bbce321`, `223c29d`;
   - `origin/relay/iptv-20261101-214120` is this handover's commit (pushed at the end of leg 259);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 78d, search on the phone:**
   - refine first, against "Read first" 3, and write the decisions into RELAY 78d (split it as 78b was if it won't fit one leg);
   - tests first: the TV's search router in remote.js (as `phone-text.ts`), the companion's routing, the page's state, controller and view; the protocol's bodies if they change;
   - e2e in both e2e:web projects (the tv project searches the real TV app's catalog from the phone and plays a hit; text-fit en/ar at 412 and 320 px for every new page view, plus a layout check like the box's). New rooms need their own addresses: the three TEST-NET blocks are taken, and so are `2001:db8:78b2::/48` (latency), `2001:db8:78c::/48` (the remote spec's box) and `2001:db8:78c0::/48` (the tv spec's keyboard). Take another `2001:db8:<x>::/48`;
   - if main.js changes: `pnpm build:tv` and the budgets; if the companion worker or relay-check changes: also `pnpm verify:engines --self-test --engine chrome68` (about 13 min, alone, after `build:tv`);
   - mutation with the hand list first (`artifacts/mutate78c.py` is the newest template, four groups). Pick single e2e tests by `file:line`, and stop a group when its control doesn't survive;
   - docs: ADR-017, architecture.md ("Built in step 78d"), runbook web.md (a by-hand step 11), the progress row.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - **Before pushing, eslint every file edited since the last full lint.**
   - Scan `db9622b..HEAD`'s added lines for secrets (keys, tokens, emails, addresses other than TEST-NET/127.0.0.1/2001:db8::). Run `vitest run test/rights-names.test.ts` after `git add`. Make the repo public, wait ~30 s (`timeout 30 tail -f /dev/null`), push, `gh pr create --body-file`.
   - Wait ~25 s and **confirm 10 checks** (`gh pr checks N`; `media` may read `skipping`, which counts).
   - Poll in bounded foreground loops through gh's JSON (**never `grep -P`**): `for i in $(seq 1 18); do p=$(gh pr checks N --json bucket --jq '[.[] | select(.bucket=="pending")] | length'); f=$(gh pr checks N --json bucket --jq '[.[] | select(.bucket=="fail" or .bucket=="cancel")] | length'); echo "$(date +%H:%M:%S) pending=$p fail=$f"; if [ "$p" = "0" ] || [ "$f" != "0" ]; then break; fi; timeout 30 tail -f /dev/null; done; true`. A full run takes two or three calls (up to ~28 min).
   - **Green:** `gh pr merge N --merge`, then make the repo private at once.
   - **Red:** read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`). For a known flake: `gh run rerun <run> --failed` while the repo is still public. For a real failure: fix and push (a new push cancels the old run).
   - Then wait ~20 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, `28c6c48`, `7e71df0`, `db9622b` (= origin/main), `bbce321`, `223c29d`, `6b60dfd`, `a315d52`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched (its `.wrangler/` is untracked and not ours to touch). A leg's shell resets to it after any `cd` outside the worktree, and sometimes on its own: use absolute worktree paths.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261202120000_remote_codes` (test-only; no migration this leg). No Cloudflare account exists; the relay runs only under `wrangler dev`.
- **The relay run:** session 259 of cap 400.
- **Gitignored but present:**
  - `node_modules` (wrangler 4.163.0, workerd 1.20261116.1; Playwright 1.64.1), `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*` (the Chromium 68 snapshot in `.cache/engines`);
  - `apps/web/.next` (78c's code, rebuilt after the page mutants);
  - `dist/` from leg 259's last `build:tv` (78c's code);
  - `artifacts/`: `mutate78c.py` with `mutate78c-out/`, `mutate78c-tv.log` and `mutate78c-page.log`, `mutate78b2.py`, `babel-polys69d.ts` (the per-file polyfill probe: `pnpm exec tsx artifacts/babel-polys69d.ts <files>`), screenshots (`remote-type-*.png`, `phone-remote-<en|ar>-typed(-tv).png`).
- **Scratch (job dir, may be gone):** `p11.py`–`p23.py`, `mem259.py`, `memcompact.py`, `built259.md`, `pr78c.md`, `commit78c.txt`, `unit.log`, `engines.log`.
- **Docker:** `lablo-web-postgres-1` is up. No `wrangler dev`, workerd, `next start`, Vite or engine container is left running (ports 8790, 3100, 3101, 3102 and 5393 are free). About 3.7 GB of physical memory was free at the end.

## Verified vs not
- **Verified:**
  - 78c: CI 10/10 (PR #295); mutation 80/80 with passing controls; local gates (typecheck everywhere, eslint on every changed file, the unit suite (481 files; 13,601 before the last 4 tests, which CI ran), test:relay 13/13, e2e:web remote 9/9, the tv project's phone-remote-api 7/7, build:tv budgets, verify:engines on Chromium 68);
  - 78b2, 78b1, 78a2b, 78a2a, 78a1, 77e–77a, 76a3–73b2a: CI each (PRs #294–#267) and mutation.
- **Not verified:**
  - **the phone's typing on a real phone**: its own keyboard and IME (Arabic, autocorrect off, Enter as "Done"), a password manager filling the password box;
  - **the TVs' own keyboards** (option C): whether `blur()` closes Tizen's IME and webOS's virtual keyboard when the phone types, and the app's keyboard's `dismiss()` on a TV;
  - **the heartbeat over Cloudflare itself** (step 34): its close timing, the runtime's pong there, a phone page frozen in the background on a real phone;
  - **the latency of a key on a TV and over a real network** (the harness measures the desktop and local `wrangler dev`);
  - **the pad and the box with a real phone and a real TV**: touch, the look on a small phone, a remote's key and a phone's key at the same moment, the relay over `wss://`;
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
**This leg (78c; memory iptv-ui-test-gotchas, iptv-own-keyboard-gotchas and mutation-script-windows have leg 259 lines):**
- **Rebuild `.next` after every page or CSS change before e2e:web** (`pnpm build:web`, about 1 min): a layout fix "failed" until the rebuild.
- **The phone page's CSS:** `.phone__button` (later in phone.css) sets `width: 100%`, so a button beside an input needs a two-class selector. Placeholders are cut at 320 px, and text-fit doesn't measure them: put hints in a line under the row, with its height kept when empty so the pad doesn't move. Add a layout check (parts inside the form's box, same row) at 412 and 320 px for any new row; text-fit alone missed this one.
- **Typing in the page's e2e:** `pressSequentially` into a value the page set types at the start (press `End` first). Arabic letters typed into a controlled input landed before the last one: fill letter by letter.
- **`keyboard=own` in tv-project e2e:** the onboarding helper types on the desktop's keyboard, so onboard without it, then `page.goto('/?<query>&keyboard=own')` and wait for `^live/` and `settled(live)`.
- **Mutation:** a mutant that adds a second key to an object literal is a no-op (the later key wins), so replace the key in place. A survivor nothing can observe is dead code: remove it and name it in the list. Don't run the unit suite in the background while editing sources (rerun the files you touched).
- **relay-check's dropped-frame test pins the burst's field body as JSON:** a new field in `field` reaches `apps/tv/src/vectors/relay-check.test.ts` too (grep the body's JSON in tests when a body changes).
- **A bash heredoc mangles `\n` inside a Python patch** (an assertion failed on a `\\n` pattern): use the Write tool for patch scripts and Edit for single edits, as memory says.

**Leg 258 (78b2), still true:**
- **A new text frame from a client breaks every fake socket whose `send` wraps its argument in `new Uint8Array(...)`.** Grep `send(data` before adding any new frame kind.
- **A mutant that stops clearing a re-arming timer multiplies the fake timers:** run it alone with its intended test.
- **e2e:web's relay rooms last 30 s:** size e2e flows (and slow mutants) to finish inside the room.
- **The phone page allows 16 pending requests,** so a test can't fill the pacing queue with keys alone.
- **`verify:engines` after a change to relay-check or the companion worker:** `pnpm build:tv` first (it never rebuilds `dist/tv-vectors`).

**Leg 257 (78b1), still true:**
- **Pick one e2e test by `file:line`** (a `-g` dot is one character). Read the control's verdict before trusting any kill.
- **A reaped background mutation group leaves its mutant in the source:** `git checkout` the file, finish in the foreground by name, and **rebuild `.next` before any other e2e:web run**.
- **vitest's CLI filters are substrings of a file's path:** filter with `test/` and check the file count.
- **A phone's key goes straight to a navigator, never as a synthetic `KeyboardEvent`.** `e2e/alerts.ts` drives an alert in any tv-project spec.
- **The TV app's package is `@lablo/app-tv`**: `pnpm typecheck` at the root checks every package.

**Legs 256–252, still true:**
- **An accept is bound to its open's ephemeral key:** to test which key an accept is under, give two phones the same open.
- **Pairing's `pair__steps` is `flex: 1`:** a borrowed body needs its own wrapper.
- **No outer `timeout` around a mutation script:** size groups to fit 10 minutes instead.
- **A guard kept only for TypeScript's narrowing** is a named equivalent in the mutation list.
- **Python `subprocess` with `['cmd', '/c', '... -g "typed code"']`:** inner quotes break. Use `file:line`.
- **`grep -P` fails in this Git Bash**: poll CI through gh's `--json bucket --jq`.
- **A Node-side POST to the web server keys its rate limit on `x-forwarded-for`**, the relay's opens on `cf-connecting-ip`.
- **The TV's relay calls in e2e:** `page.route(REMOTE_RELAY_ORIGIN + '/v1/rooms')` catches the companion worker's POST; `route.continue` with `cf-connecting-ip: <address>` gives it its own open limit; `route.fulfill` 429/503 needs `Access-Control-Allow-Origin: *`.
- **A lazy file's loading screen** shows in e2e only with its first load held. **Text-fit of a screen without lists:** toggle `<html data-large-text="on">`.
- **`ENGLISH` has three parts:** a test that loads only licence.js expects `{...EN, ...EN_LICENCE}`. New remote words on the TV go in `en-remote.ts` and `ar.ts`; the phone page's in `apps/web/src/phone/catalog.ts`.
- **e2e mutants on the TV's dev app need no build** (Vite serves the sources); web mutants via `build:web` take about 30 s each.
- Local `wrangler dev` passes `cf-connecting-ip` through and keys the limits on it: TEST-NET and 2001:db8:: values only. test:relay's opens from 127.0.0.1 are FULL at 10: a new test there sends its own address.
- `pnpm load:relay` runs its own `wrangler dev`; run it alone. A flood in a test must beat its bucket by far.
- Timing bounds: "held for seconds", not tuning (this PC swings 3×).
- **e2e:web starts four servers** (3101, Vite 5393, 3102, `wrangler dev` 8790). A running `pnpm relay:dev` on 8790 fails the whole run: stop it first.
- "The TV away" in e2e: hold `RelayService`'s first retry timer.
- Mutation: a Read of the source during a run shows a mutant; judge only after DONE; rerun the whole group after fixing a survivor.

**Legs 251 and earlier, still true:**
- Phone browsers keep the relay's close codes. Chromium's Local Network Access: a socket to 127.0.0.1 from a non-loopback page fails with 1006.
- A room id in tests is a real 16-byte base64url (`'R'.repeat(21) + 'A'`); T is 43 characters.
- An unresolved-promise mutant costs 30 s per test: use race helpers.
- **Tests and lists:**
  - `test/rights-names.test.ts` scans tracked files only (run it after `git add`).
  - A new schema module stays out of protocol's index.
  - Build constants in unit tests: `vi.stubGlobal`, then `vi.unstubAllGlobals()`.
  - A new relay event field reaches the hello pins in `test/*.relay.test.ts`, `test/relay-worker-bundle.test.ts` and `apps/tv/src/vectors/relay-check.ts`.
  - `e2e:web` specs are listed in both Playwright configs (and `changes.mjs` with a `ci-changes` case).
- **Mutation:** a comment-only control per group; check that each kill failed the intended test (grep `> NNN |` and `FAIL` in the outputs).
- **Patch scripts:** write them into `$CLAUDE_JOB_DIR/tmp` with the Write tool. Write turns backslash-u escapes into raw characters.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, `new URLSearchParams`; no CSS `min()`/`max()` in main.js. Probe new TV files: `pnpm exec tsx artifacts/babel-polys69d.ts <files>`.
- **Background work:** CI pollers and mutation groups can get reaped, so use bounded foreground loops and foreground chunks where you can. The unit suite: `pnpm exec vitest run --maxWorkers=3` (about 2.5–4 minutes); `pnpm test:web` separately when web routes change.

**CI and GitHub:**
- **Visibility:** the repo is PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Make it private right after the merge, then wait ~20 s before the next git call. A branch push alone triggers no CI.
- **10 checks**; a run takes ~17–28 min (this leg 18 min).
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`; the `tv-data-engine-extras` setBusy race; text-fit's resumed-player Back, its live-preview step, and text-fit at XX:59; an artifact upload's ECONNRESET; the media job's font install and its ffmpeg install. Locally, `remote-file.test.ts`'s "loads the app's remote.js by default" timed out once under a parallel run (passes alone).

**The shell on this PC:**
- Heavy work one at a time; `--workers=1` for the remote and tv projects; a Bash call is capped at 10 minutes. Check free memory before a heavy run (about 3.7 GB free this leg).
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
- **Leg 259's calls** (RELAY 78c's "Refined/Built in leg 259"; ADR-017's "A phone's text"; reversible until 78 ships):
  - the TV's field is the focused `TextField` whether or not its edit is open, so the phone types with no OK first;
  - each `field` is numbered (`f`), so a text can't land in a field the phone didn't mean;
  - a password's value never goes to the phone; its box starts empty and replaces the password;
  - the phone's text closes the TV's keyboard (as Back does, the text kept) and goes in whole, as the keyboard types; `done` moves the focus DOWN;
  - the box sits above the pad, always there, with the hint under it.
- **For 78d to decide (not Omar's):** the phone's search UI and its place beside the pad and the box, kinds, page size and loading, what OK on a hit does on the TV, locked items, RTL, and whether 78d splits.
- **Leg 258's calls:** ping as each socket opens, then 30 s after each pong; a missing pong after 10 s drops and reconnects (the session kept); a late timer pings again; the `lost` 4404 rule kept; the room-B bound 2.5 s; the latency harness gates at a 1 s median.
- **Leg 257's calls:** a phone's key goes where the remote's would; no synthetic key events; Home left out; the pad left to right in both languages, 23 keys, disabled while the TV is away, no key repeat yet (78h).
- **Leg 256's calls:** T2 and two accepts per open; a new code every 9 minutes; "Allow" first; "Don't allow" opens a new room; Back refuses and closes; a QR's phone is still taken at once.
- **Leg 255's calls:** a `RemoteCode` table of its own; a code lives 10 minutes; limits 20 codes made and 30 reads per 10 min per address; bare `/r` shows the field; **78y3's cap: 50 live rooms per address** (Omar said "generous, more than 20"; he can name another number).
- **Leg 254's calls:** the yellow key opens the phone remote; the Settings row after "Language"; "Done"/Back on an untaken room closes it; a taken phone stays for the app's life.
- **Legs 253–245's calls** (ADR-017) and earlier legs' calls stand. **Omar's decisions 10–13** are steps 78w, 78x, 78y1–78y3 and step 34's cost guard.
- **Gates waiting on Omar, later:** 78w1's provider pick; 78x1's question about TVs whose platform gives no ID; step 34 (accounts and keys, every deploy and production migration).
- **The store tickets** (`docs/store/payments-questions.md`) are unanswered: Samsung's has 7 questions (Q7: may our server make the CheckValue?); both have Q3 ("a licence bought elsewhere"), which gates 78w4's QR.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done. Steps left open for their remaining sub-steps: 69 (69g), 75 (75b), 76 (76b), 78 (78d–78j, 78w, 78x, 78y).
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`).
   - Samsung's ends with Q7; both Q3s decide whether the website QR (78w4) may show on that store.
   - Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?".
   - **The Samsung Partner application was due 1 Dec.**
2. **78c, the phone's keyboard (desktop):**
   1. Quickest: `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts -g keyboard --headed --workers=1` (stop `pnpm relay:dev` first; about 1 min for both languages), or the screenshots `artifacts/screenshots/phone-remote-<en|ar>-typed.png` (the phone) and `-typed-tv.png` (the TV) and `remote-type-*.png` (the page alone: no field, a field, a password, a refusal, at 412 and 320 px).
   2. By hand: runbook web.md, "Try the TV's side by hand", step 10, after steps 1–3.
   3. A native read of the box's Arabic in `apps/web/src/phone/catalog.ts`: `remote.type` «اكتب على تلفازك», `remote.typeNone` «اختر خانة نص على تلفازك», `remote.typePassword` «ما تكتبه هنا يحلّ محلّ كلمة المرور», `remote.typeDone` «تم», `remote.typeRefused` «لا يستطيع تلفازك استقبال الكتابة الآن. تحقّق ممّا يعرضه.».
   4. Is it right that the phone never sees a stored password, and that typing in its box replaces the whole password?
3. **78b2, the heartbeat and a key's latency (desktop):**
   1. The latency numbers: `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts -g latency --workers=1` (about 1 min). It prints a `[latency]` line.
   2. Chromium 68 with the heartbeat: `pnpm build:tv`, then `pnpm verify:engines --self-test --engine chrome68` (up to about 13 min). The relay line ends "room B's end NN ms after its exp".
   3. Is pinging every 30 s (and dropping after 10 s without a pong) right for a phone on mobile data?
4. **78b1, the pad (desktop):** `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts -g by.its.QR --headed --workers=1`, or `artifacts/screenshots/phone-remote-<en|ar>-pad.png` and `remote-pad-*.png`; by hand: runbook web.md step 9. A native read of the pad's Arabic in `catalog.ts` (`remote.pad`, `remote.key.*`, `remote.chUp`, `remote.chDown`, `remote.keyRefused`). Is a pad without Home, and without a held button repeating (until 78h), right for now?
5. **78a2b, the typed code on the TV (desktop):** `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts -g typed.code --headed --workers=1`, or `artifacts/screenshots/phone-remote-<en|ar>-typed-*.png` and `-allow-*.png`. By hand: runbook web.md steps 7 and 8. A native read of `remote.allowTitle`, `remote.allowBody`, `remote.allow` and `remote.refuse` in `apps/tv/src/i18n/ar.ts`. Is a new code every 9 minutes right, and should an allowed phone be remembered (the 78h idea)?
6. **78a2a, the typed code on `/r` (desktop):** `pnpm exec playwright test -c playwright.web.config.ts --project=remote -g typed.code --headed --workers=1`, or `artifacts/screenshots/remote-code-*.png`; a native read of `remote.badAction`, `remote.codeTitle`, `remote.codeBody` and `remote.codeContinue` in `catalog.ts`. If 50 live rooms per address (78y3) isn't the number you want, say which.
7. **78a1, the TV's "Phone remote":** `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts --headed --workers=1` (about 3 min), or `artifacts/screenshots/phone-remote-*.png`; runbook web.md steps 1–6.
8. **77e, abuse and load (desktop, no UI):** runbook `docs/runbooks/relay.md`, "Abuse and load"; `pnpm load:relay` (about 30 s); `pnpm test:relay` (about 75 s).
9. **77d2, the remote page `/r`:** `pnpm exec playwright test -c playwright.web.config.ts --project=remote --headed --workers=1` after `pnpm build:web` (about 1 min). Is 12 h the right life for a phone's seat key?
10. **77d1–77a:** the unit commands in earlier handovers (`git show 9dd3dde:HANDOVER.md`, "Checks for Omar" 4–7).
11. **76a3–72c:** as listed in `git show 9dd3dde:HANDOVER.md` ("Checks for Omar" 8–13).
12. **Earlier legs' lists:** 72b's keys; 72a–71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
13. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen, "Add a TV", a reinstall keeping the licence;
    - **the phone remote: the yellow key on each remote, the QR scanned by a real phone across the room, the typed code and "Allow", the pad's keys moving the TV (CH +/− and Play/Pause on the player), the phone's typing closing each TV's own keyboard, the companion worker, a key's latency on each TV**;
    - Paymentwall's sandbox on the LG (75b) and Checkout's staging zone on the Samsung (76b);
    - a typed Lablo code's scrypt time on each TV; the relay handshake's time on each TV.
14. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings).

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
    - **a phone's keys and typing go to the TV sealed, and only the TV reads them (78b1, 78c); the TV tells the phone the focused field's label and text, never a stored password's (78c).**
  - Also to cover: ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit (78y2 moves one row to another country).
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **One hundred and thirteen CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidates 88–93** (legs 233–238): `git show 110bee7:HANDOVER.md` (grep "Candidate").
  - **Candidates 94–99** (legs 239–244): `git show 511accf:HANDOVER.md` (grep "Candidate").
  - **Candidates 100–104** (legs 245–250): `git show f045eb8:HANDOVER.md` (grep "Candidate").
  - **Candidates 105–107** (legs 251–253): `git show 9dd3dde:HANDOVER.md` (grep "Candidate").
  - **Candidate 108 (leg 254):** `git show 4c0f952:HANDOVER.md` (grep "Candidate 108").
  - **Candidates 109 and 110 (legs 255, 256):** `git show 66cc02d:HANDOVER.md` (grep "Candidate 109", "Candidate 110").
  - **Candidate 111 (leg 257):** `git show 9abd2f4:HANDOVER.md` (grep "Candidate 111").
  - **Candidate 112 (leg 258):** `git show 223c29d:HANDOVER.md` (grep "Candidate 112": the heartbeat, fakes answering pings, e2e:web rooms of 30 s).
  - **Candidate 113 (leg 259):** CLAUDE.md's relay lines: remote.js finds the TV's field by TextField's classes (`.z-field.is-focused`, `.z-field__input`, `.z-field__label`), so keep them stable (`phone-text.test.ts` pins them from TextField's VNode); every `field` and `text` body carries `f`; a password's value never leaves the TV; the phone page's new rows get a layout check at 412 and 320 px, and `pnpm build:web` runs before e2e:web after any page change.
