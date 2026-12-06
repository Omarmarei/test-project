# Lablo IPTV: relay leg 347 opening prompt (written by leg 346, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-345** did every step up to 81b1. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 346 (this one): 81b2 done, so 81b is ticked.** PR #364 merged as `65dc70e` (the first run 9 passed, `relay` skipped). The tick and log row 346 are in `03032c9`.
  - **A kids viewer sees only its allow-list** (`lock-view.ts`):
    - the categories its groups name that are neither adult (`info.adult` or `adultName`, whatever "Lock adult groups" or an opened choice says) nor locked by the user's choice;
    - its allowed lists' items (any kind) from any category the catalog lists that is neither adult nor locked.
    - A channel the user locked never shows.
    - Everything else is **left out** of every read: `categories()` (left out, not marked), chunks `[]`, `items` `null`, key lookups, search, "Recently added", the guide matches and the channels without a guide.
  - **`KidsLocks` and `kidsLocksOf(doc, id)`** take a stored document, never a view. Each catalog has `open` (its groups) and `listable` (where its lists' items may come from). Both are positive sets: a category the catalog doesn't list is never open.
  - **New `keyLocked(src, kind, catIdx, key)`** replaces `categoryLocked || channelLocked` in `itemsByKey` and `programmeMatches`.
  - **Whatever the session:**
    - `gate()` answers the kids locks even while unlocked, and `ChannelView` hides locked channels for a kids viewer.
    - Switching to a kids viewer locks the session again.
    - A kids viewer's `lockState().kinds` is `[]`, so its rails have no "Locked" chip.
  - **`setViewer(id, pin?)` now answers `ViewerAnswer`** (`ok`, `no-viewer`, `pin`, `wrong`, `wait`). It is exported by index.ts and client.ts, and the handler takes `{ id, pin? }`.
    - Leaving a kids viewer for an adult while a PIN is set needs it: `pin` when none is given (no try counted), else `checkPin`'s tries and wait.
    - Kids to kids is free, and so is any switch with no PIN set.
    - **No TV code calls `setViewer` yet:** that is 81c.
  - **The locks are rebuilt** (`setKids` with an edit number, `dropLocks`, `version += 1`) at a switch, at the kid's own favourites edit, and at each load (a viewer other than main).
  - **Left to 81e** (written in RELAY under 81b2):
    - the worker doesn't refuse a kids viewer's parental or channel-lock edits yet;
    - the rail still draws chips for a kid's lists that `kids.lists` doesn't name.
  - **Also:** the secrets scan caught leg 345's home Wi-Fi address in HANDOVER.md and RELAY row 345. It is now `192.168.1.x` (`3e3e5a6`).
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked.
- **Next: 81c, "Who's watching?"** (RELAY line 4104): asked at start, off when there is one viewer; switching from Settings and from the live header.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4025-4060** (step 81's refinement: viewers, kids, the split) and **lines 4076-4115** (81b's notes, including 81b2's settled and built blocks, and the 81c-81e lines).
2. **`docs/PLAN-2.md` lines 383-393** (§6.9).
3. **The query API 81c calls:** `packages/data/src/query-service.ts`, `ViewerAnswer` (about line 411), and `viewer()`/`setViewer()` (grep `async setViewer`). Also `packages/data/src/viewers.ts` `viewersOf` (about line 155) and `Viewer` (lines 58-72).
4. **The TV side:**
   - `apps/tv/src/data/engine.ts`: `unlock`, `checkPin` and `lockState` (lines 1339-1360). `viewer`/`setViewer` wrappers go beside them.
   - `apps/tv/src/main.tsx` lines 825-890 (`parental.ask`, `hasPin`).
   - `apps/tv/src/lazy/remote-file.ts` (a lazy file's shape) and `tools/build/src/lazy-files.ts` (`APP_LAZY`).
5. **Memory to read for UI work:** `iptv-store-build-test-copy` (lazy files, loading-screen ids), `iptv-i18n-on-demand` (lazy catalogs' English), `iptv-ui-test-gotchas` (a new Settings row breaks 4 test files), `iptv-tv-question-alert-host` (ask from the alert host, the PIN pad).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -3` shows this handover's commit, `03032c9`, `65dc70e`.
   - `origin/main` is `65dc70e`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Refine 81c against the code first** (a short block under 81c in RELAY). Settle these:
   - **Where the picker lives.** main.js is 499.6 of 500 KB, so the picker goes in a lazy file (with its loading-screen id and its English in a lazy catalog), or bytes must be found first.
   - **When it is asked.** At start with more than one viewer, before Home; how it sits with onboarding, the licence lock and the resume of the last channel (main.tsx line ~591's `resumeCheck`).
   - **Leaving kids at the picker.** The worker answers `pin`: show the PIN pad (`parental.ask`), then call `setViewer(id, pin)`, and handle `wrong` and `wait`.
   - **After a switch, every screen reloads its view:** the profile (rails, lists, Home's rows, resume) and the locks (`lockState`).
   - **The two entries:** Settings (a new row: memory `iptv-ui-test-gotchas`, leg 294) and the live header.
   - **Size it.** If it is more than one leg, split it (as 81b was).
3. **Then build test-first**, with the e2e and text-fit looks for each new screen (en and ar, at both sizes), and run the PR routine below.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
  - Newest first: this handover's commit, `03032c9` (tick and row 346), `65dc70e` (PR #364's merge), `3e3e5a6` (the address redaction), `5ed5d2d` (81b2's code).
- **origin/main** is `65dc70e`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Local:**
  - Docker's `lablo-web-postgres-1` is up, and both local databases have every migration.
  - **Nothing is in production.**
- **Gitignored but present:** `dist/` (built at 81b2's code, before one small simplification in `editProfile`), `apps/web/.next`, `artifacts/playwright-web-results/`.
- **Nothing is running.**

## Verified vs not
- **Verified:** 81b2 in CI (PR #364: unit, lint, both e2e shards, throttled, engines, media, web).
  - Locally: typecheck (exit 0), lint on the changed files, the TV build's budgets, all 15,174 unit tests, rights-names, the secrets scan.
  - Mutation: 50 of 50 killed, and the control survived.
- **Not started:** 81c-81h.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (346):**
- **The query worker is 139.4 of 150 KB** (it was 136.8). The kids code cost 2.6 KB with no new polyfill (per-file probe).
  - Property names don't minify, so long field names cost bytes.
  - **Other sizes:** sync 144.6, ingest 124.5, backup 127.3 of 150 KB; settings.js 190.9 of 200; main.js unchanged at 499.6 of 500.
- **A fresh `QueryService` hasn't loaded until a read calls `ensureLoaded`.** `setViewer` and `editProfile` don't load. So a test that changes the stored profile "before a reload" must make one read first, or the first read's load sees the change.
- **Search ranks by its own order:** "Sport One" came before "News One" for `one`. Run the test once and copy the order rather than guessing it.
- **`q.handlers()` gives the RPC map** (`setViewer: ({ id, pin })`). Test a new argument through it, or a mutant that drops it survives.
- **The per-file polyfill probe in an ESM tsx run needs `createRequire(import.meta.url)`** for `require.resolve`. Delete the probe after use.
- **Secrets scan:** never write the home Wi-Fi address in a tracked file. Write `192.168.1.x` (memory `iptv-repo-public-lablo`, leg 346).
- **The mutation script pattern** (`$CLAUDE_JOB_DIR/tmp/mut-81b2.mjs`, gone with the job):
  - Mutants are `[label, file, old, new]` with an exact-once check, and `orig.replace(old, () => new)` (no `$` patterns).
  - It runs `npx.cmd vitest run <files> --reporter=json --outputFile=…` with `shell: true` and no timeout, reads `assertionResults`, and restores in `finally`.
  - Pages of 8 run in the foreground (about 45 s a page for 4 query test files).

**Still true from earlier legs** (full lists: `git show 43f04a7:HANDOVER.md`, `git show 0f42aad:HANDOVER.md`):
- **main.js is 499.6 of 500 KB.** 81c's picker needs a lazy file, or bytes found elsewhere.
- **The sync worker has about 5 KB left for 81g.** Measure early.
- **A worker's size follows every module it imports.** Before adding to `source-removal.ts`, `profile.ts` or `viewers.ts`, grep which workers import it.
- **Viewer data from `viewersOf`/`eachViewer` are copies:** assert them with `toEqual`. In tests, read the stored document raw with `storedProfileDoc(db)`, since `svc.profile()` answers a view.
- **A version bump that adds a required field** breaks every `toEqual` of a migrated or empty document (memory `iptv-data-layer-test-gotchas`, leg 344).
- **CI's `verify (lint)` runs every package's typecheck.** Run `pnpm typecheck` after the last edit, test files included.
- **Your TVs asks a set parental PIN first** (`seats.ts` `open`). **The rail draws one chip per favourites list.**
- Run e2e:web as `pnpm e2e:web --project=tv e2e/<spec>`. One test alone runs by `file:line`.
- **Never edit TV sources while an e2e runs** (Vite reloads). `packages/*` count as TV sources.
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread in new code.
- **Load flakes:** `test/tv-data-engine-extras.test.ts` and `relay-check.test.ts` have each failed once under the full suite's load. Rerun one alone before chasing it.
- **CI flakes:** `verify (unit)`'s extras, and e2e 1/2's `config-blocklist-play`. Wait for the run to end, then `gh run rerun <run> --failed`.
- **CI times:** a TV PR shows 10 checks (~25 min, e2e 2/2 last).
- **Polling CI:** write `$CLAUDE_JOB_DIR/tmp/poll.sh` again: `gh pr checks <pr> -R Omarmarei/Lablo --json name,bucket --jq '.[] | "\(.bucket) \(.name)"'`, 60 s rounds, 9 a call, stopping when nothing is pending. There's no `jq` or `rev` on this PC.
- **Editing:** Edit and Write only. Multi-line patches go in a python script written with Write (`newline=""`) of exact-once replacements. Commit messages go through `git commit -F` with a job-tmp file. Foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **No real people's names in tests,** not even as viewer ids.
- **Prettier isn't a gate.** Lint is ESLint (`pnpm lint`).
- **A network drop stops a background leg with no report** (memory `relay-network-drop`).

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use a scoped `git add`, check `git diff --cached --name-only`, and run rights-names (`npx vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR. After the merge, `git merge --ff-only origin/main`.
- **PR routine:**
  1. Run the secrets scan on `origin/main..HEAD`. Write `$CLAUDE_JOB_DIR/tmp/scan.sh` again. It checks the added lines for:
     - IPv4 addresses outside TEST-NET, 10.x and 127;
     - emails other than the no-reply one;
     - key or token assignments;
     - `sk_live|AKIA|ghp_|-----BEGIN`;
     - quoted base64 of 40 characters or more.
  2. Push while the repo is private.
  3. Flip it public with this exact command alone in its Bash call: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  4. Wait ~25 s, then `gh pr create`.
  5. Confirm 10 checks.
  6. Merge on green: `gh pr merge <n> --merge`.
  7. Confirm no run is in progress or queued, then flip private, alone in its Bash call.
- **Publish-safe repo:**
  - no secrets and no personal data;
  - no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (10.238 is the sync spec's; the next free one is 10.237);
  - no rights-holder names;
  - never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK. A new migration stays local and joins omar-checklist §6.
- **TVs:** 79f, 80i and 81h wait (option C). The next Samsung smoke is due at leg 350, only if the TV answers by itself. Never ask Omar to act at a TV.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none. Still waiting:
- §2's calls;
- §3's privacy line and counsel;
- §5's 50 live rooms per address;
- §1's no-ID question;
- §6's step-34 migrations (both sync migrations among them).

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
