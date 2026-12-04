# Lablo IPTV: relay leg 302 opening prompt (written by leg 301, 2026-12-04)

You are leg 302 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-300** did every step up to 79b3a's code. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 301 (this one):**
  - **79b3a merged:** PR #330 as `1e2f560` (merge commit, branch kept); ticked in `de1b7da`. The repo is PRIVATE again.
    - Mutation `artifacts/mutate79b3a.py` 59/59: link 36, engine 16, tv 3, and main's wiring through the e2e 4, with a passing control per group and each kill read at its test. Writing the list added a test, "starts each listener afresh", and a case for a change with nothing listening (`622c637`).
    - Docs: ADR-017 and architecture.md "Built in step 79b3a", and engine.ts's worker list.
    - **CI found a real e2e problem.** `web` failed twice on `remote-page-api.spec.ts:2152`/`:2157`: the relay's 60 joins a minute for 127.0.0.1 were spent, because a TV now sits at its door after each "Allow". `9d1955c` makes the Node sockets join from addresses of their own (the busiest minute went from 72 to 51). Then CI went 10/10.
  - **79b3b refined, not started** (RELAY 79b3b "Refined in leg 301"): a quiet `fetch()` for remote.js, the mark's root before the alerts', Settings' "Connected now".
- **Next: 79b3b** (RELAY.md line 3567 and its refinement, lines 3568-3575).

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3567-3575:** 79b3b and "Refined in leg 301". Lines 3559-3564 hold 79b3's leg-300 refinement, if you need the why.
2. **Code:**
   - `apps/tv/src/lazy/lazy-file.ts`: the header (lines 1-26), the interface (37-57) and `createLazyFile` (66 to its end). It gains `fetch()`.
   - `apps/tv/src/remote/remote.ts` (whole, ~35 lines): `RemoteFile` gains `Mark`.
   - `apps/tv/src/lazy/remote-file.ts` lines 112-138 (the host).
   - main.tsx: grep `alertRoot`, `const remotePage`, `helperLink`.
   - `apps/tv/src/lazy/helper-link.ts`: `connected` and `linkedHelpers`, lines 33-56 and 145-155.
   - `apps/tv/src/settings/helpers-page.ts` lines 25-60 and `HelpersPage.tsx` (the row).
   - `apps/tv/src/i18n/en-remote.ts` (the words' shape).
   - `apps/tv/src/alerts/alerts.css` (z 25).
3. **Memory:** `iptv-ui-test-gotchas` (Settings rows, Arabic strings, lazy screens), `iptv-text-fit-check`, `iptv-css-pipeline-gotchas` (physical CSS only, rtlcss, no flex gap), `iptv-i18n-on-demand` (en-remote.ts, ar.js), `iptv-store-build-test-copy`, `iptv-relay-workerd-gotchas` (leg 301's join budget), `iptv-tv-bundle-polyfills` (main 495.4 of 500 KB).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -5` shows this handover's commit, `de1b7da`, `1e2f560`, `9d1955c`, `622c637`.
   - origin/main is `1e2f560`, and `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Build 79b3b, tests first:**
   - lazy-file's `fetch()` and its units.
   - `HelperMark.tsx` and its CSS in remote/, with its words in en-remote.ts and ar.ts.
   - `RemoteFile.Mark`.
   - main's root before the alerts' (a module-level signal for `showLive`'s remote host), and the `effect` that calls `fetch()`.
   - `HelpersEngine.connected` through `linkedHelpers`, the row's "Connected now" (en.ts, ar.ts), and every `HelpersEngine` fake (grep `forgetHelper:` in tests).
3. **e2e en and ar** in `phone-remote-api.spec.ts`, beside "the helper listener (step 79b3a)":
   - the mark on a knock;
   - a second helper: two lines;
   - removing one ends its line, the other stays, and the removed phone's next knock is refused;
   - "Connected now" follows.
   - Every Node socket uses `socketAt` with its own address (the join budget: 51 of 60).
   - Then text-fit for the mark and the row at both sizes, with the longest name.
4. **Gates:** full `pnpm test`, typecheck, lint, rights-names, `pnpm build:tv` sizes (main.js 495.4 of 500; settings.js 190.6 of 200; remote.js), and the full `pnpm e2e:web --workers=2` once before the PR (it reproduced CI's failure locally in ~7 min).
5. **Then:** mutation (`artifacts/mutate79b3b.py`, from `mutate79b3a.py`, plus `mutate79b3a-read.py`), the docs, and the PR routine (memory iptv-repo-public-lablo). A step this size likely spans two legs: build plus e2e here, then mutation, docs and the PR (memory relay-leg-context-budget).

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, `de1b7da` (79b3a tick, 79b3b refined), `1e2f560` (origin/main, PR #330's merge), `9d1955c` (the e2e join fix), `622c637` (mutation case and docs);
  - `origin/relay/iptv-20261101-214120` is at `9d1955c`; no PR is open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`, `apps/web/.next` (leg 298; no web change since);
  - `dist/`: built in leg 300 before `remoteLang` moved (run `pnpm build:tv` before any dist-based check);
  - `artifacts/`: `mutate79b3a.py`, `mutate79b3a-read.py`, `mutate79b3a-out/`, `mutate79b3a-e2e.log`, `pr-79b3a.md`, `test-301.log`, `typecheck-301*.log`, `lint-301*.log`, `repro-301-{1,2}.log`, `e2e-web-301-full{,2}.log`, `relay-e2e-wrangler.log` (the last run's, with the temporary join log), and older legs' files.
- **Nothing is running.** `apps/relay/src/http.ts` is back to the original (the temporary `LABLO-KEYED` log was removed before the commit).

## Verified vs not
- **Verified in leg 301:**
  - full `pnpm test` 496 files (14,452 passed, 14 skipped), typecheck, lint, rights-names 6/6;
  - mutation 59/59;
  - the full `pnpm e2e:web --workers=2` 134/134 locally after the join fix;
  - CI 10/10 on PR #330 (`verify:engines` included), merged.
- **Not verified:** nothing from 79b3a is pending. 79b3b is not started.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (301):**
- **The e2e:web relay's 60 joins a minute for 127.0.0.1** are shared by every socket without `cf-connecting-ip`: TV pages, phone pages, and Node sockets made with a plain `new WebSocket`. A new e2e that adds sockets can spend them and break a later, unrelated test (rooms refused, the phone page stuck on "connecting").
  - **Measure it:** add a temporary `console.log('LABLO-KEYED ' + Date.now() + ...)` in `apps/relay/src/http.ts`'s `address()`. It reaches `artifacts/relay-e2e-wrangler.log` through the inspector messages. Run the full `pnpm e2e:web --workers=2`, then count joins per 60 s per key. Remove the log after.
  - **Fix:** Node sockets call `socketAt(url, address)`. Saved in memory iptv-relay-workerd-gotchas.
- **A CI failure that comes back the same way on a rerun is not a flake.** Rerun once, and if it fails again, reproduce it with the full suite locally.
- **Playwright's `> NNN |` line names a shared helper** (`knocks()`): grep the output for `<spec>.ts:[0-9]+:[0-9]+` to see which step called it (saved in mutation-script-windows).
- **The repo stayed public about 75 minutes this time** (the investigation ran inside the CI window). Next time, flip it private once a fix is decided and public again before the push.

**From leg 300:**
- The TV's `<html lang>` is `en-US` after onboarding: every relay call passes `remoteLang(...)`.
- Code main imports can't live under `apps/tv/src/remote/` (remote.js holds it all): main-side code goes in `apps/tv/src/lazy/`.
- Every TV launch starts a relay worker after the paint (`listen` → `none` → ended within ~1 s).
- The e2e's knocks poll (`expect.poll`, 20 s). The 79b3a test's phone opens rooms from `2001:db8:79b3:<0x100+SEED>::2`; Node phones (`nodePhone`) from `2001:db8:70e0:<SEED>::2`.
- Debug technique: `page.on('console')` plus `page.on('worker', w => w.on('console', ...))` shows worker logs (remove before committing).

**From leg 299:** test:relay's rooms live 8 s, with a room cap of 6 per address; helper tests use 192.0.2.120-127. `stopped` comes alone (no `helperLeft` per session); `helpersChanged()` answers false once nothing listens.

**Still true from earlier legs** (full lists: `git show 7fc9386:HANDOVER.md` and `git show 8e9970c:HANDOVER.md`; legs 286-300: `git show 56a2855:HANDOVER.md`, `3b6c9d1`, `3c00f29`, `36fab6c`, `a6c3f6e`, `0487e7c`, `377a4e9`, `4b3a992`, `d312f02`, `ac3806c`, `7c31a5c`, `da374d4`, `6decfb7`, `f9ff6a1`, `9a72f6f`):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages use `git commit -F - <<'EOF'`. A `\u` escape typed in Write or Edit becomes the raw character.
- **A Bash `cd` moves the leg's cwd** (it happened again this leg). Use absolute paths, `git -C` and `pnpm --dir`.
- **Shared values:** a value the TV and the phone share lives in `@lablo/protocol/relay-frames` (or `/relay`); a TV file imports only types from relay-frames. apps/web's tests may not import packages/data (IndexedDB tests go in root `test/`).
- **e2e:web:**
  - Run `pnpm build:web` first after a web change.
  - Run local relay specs with `--workers=2`, by `file:line`.
  - Every local `wrangler dev` needs `--var LABLO_RELAY_ADDRESS_KEY:lablo-local-relay-address-key-not-secret`.
  - The TV in e2e:web is Vite dev on port 5393 (live sources, no rebuild needed).
- **Never start an e2e, a build or a full `pnpm test` while a mutation run edits sources.** Never edit TV sources while e2e runs. Run the full `pnpm test` before each commit.
- **CI:**
  - Caps: web 15 minutes, e2e throttled 15, e2e 1/2 and 2/2 25 each. A slow `playwright install` caps a shard.
  - `gh run rerun <run> --failed` works only after the whole run finishes.
  - Watch for the XX:59 trap (text-fit, reminders-page).
  - A failed job's log: `gh api repos/Omarmarei/Lablo/actions/jobs/<job>/logs`. Artifacts: `gh api repos/Omarmarei/Lablo/actions/runs/<run>/artifacts` (the `playwright-web-report` zip holds each failure's `error-context.md`).
- **Shell:** foreground `sleep` is refused (use `timeout N tail -f /dev/null`); Python needs `newline=""` and `-X utf8`; there is no `jq` (`gh --jq` works); never run a bare `git stash`.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`. Commit with the session's attribution lines.
- **Publish-safe repo:** no secrets, no addresses except TEST-NET and 2001:db8::, no personal data, no team, league or broadcaster names, and no vendor SDKs or their test keys. Never call Paymentwall's API with keys, never call Cloudflare's API, and never deploy anything.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** the Samsung smoke runs every 5th leg (next: 305), only when the TV answers by itself; mute Lablo after launch. 79f is `[needs TV]`.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). **Nothing new this leg.** Still waiting:
- §2: the 79b calls (a TV with a helper stays connected to the relay while Lablo is open; up to 3 helpers at once; no question on the TV when a helper connects, and "‹name› is connected" shows), the 79a calls, and the calls from 78y3, 78y1, 78x4, 78x3 and 78x2.
- §3: the privacy line for 79b, and counsel.
- §5: 50 live rooms per address.
- §1: 78x1's no-ID question and the parallel track.
- §6: step 34's migrations.

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. Nothing new this leg.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including the relay's address key.
- **No secret to rotate** is pending from this run.
