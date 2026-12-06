# Lablo IPTV: relay leg 346 opening prompt (written by leg 345, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-344** did every step up to 81a. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 345 (this one):**
  - **81b was refined and split** (RELAY lines 4076-4091): **81b1** (who's watching and the projection) and **81b2** (kids in `LockView`).
  - **81b1 is done:** PR #363 merged as `2b75a8b` (the first run 9 passed, `relay` skipped); RELAY note and log row 345 in `81049af`. **81b stays unticked until 81b2.**
    - **Who's watching** is a per-TV `kv` record (`VIEWER_KEY = 'viewer'` in viewers.ts), never synced or backed up. The query worker reads it once (`storedViewer()`); `setViewer({ id })` keeps it (`false` for an id `viewersOf` doesn't read); `viewer()` answers it. A stored id that is no viewer any more reads as `main`.
    - **`profile()` serves the watching viewer's view** (`asViewer`). Main shows that viewer's data with no change in main.
    - **`editProfile`:** `fromViewer(applyProfileEdit(asViewer(doc, id), edit, viewerCaps(id)), id)` in one transaction. `null` from the edit writes nothing. A viewer gone since edits the main viewer's.
    - **Caps:** `PROFILE_CAPS` (main) and `VIEWER_CAPS` (viewers 2-5) via `viewerCaps(id)`. `applyProfileEdit(doc, edit, caps)` and `applyFavouriteChange(…, caps)` take them.
    - **The favourites search boost** follows the viewer: at load (`readFavouriteKeys(db, viewer)`), at `setViewer`, at an edit.
    - **`eachViewer(doc, change)`** (viewers.ts) changes viewers 2-5's `data` and `kids` over their stored entries. Ingest re-matches every viewer's favourites and lists (`everyFavourite` feeds the matcher). Source removal clears every viewer's data and a kids viewer's groups (`dataWithout`). `sourceFavouriteCount` sums every viewer's, stored or viewed.
  - **The Samsung smoke was due and skipped:** the PC is on home Wi-Fi (192.168.1.x), and the TV at its last address timed out (`000`, exit 28). The next is due at leg 350.
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked.
- **Next: 81b2, kids in `LockView`.**

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4051-4056** (the kids rules in step 81's refinement) and **lines 4076-4092** (81b's split, 81b1's build notes, and 81b2's line).
2. **`packages/data/src/lock-view.ts`** (129 lines, the whole file), and `packages/data/src/parental.ts` lines 20-56 (`LockRef`, `ParentalState`).
3. **`packages/data/src/viewers.ts`**: `KidsAllow` and `Viewer` (lines 58-72), `viewersOf` (about line 150).
4. **`packages/data/src/query-service.ts`.** Read only:
   - `channelView()`, `locks()`, `gate()` and `setUnlocked` (lines 742-763);
   - `checkPin` (line 778) and `lockState` (line 803);
   - `viewer()` and `setViewer` (lines 1315-1350);
   - the gate's users: `search` (1393), `categories` (1420), `chunk` (1435), `items` (1450), `itemsByKey` (1154), and the gates at lines 954, 1160 and 1244 (a line or two each).
5. **`packages/data/src/query-service-viewers.test.ts`** (81b1's tests: the helpers `household()` and `service()` to reuse).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -3` shows this handover's commit, `81049af`, `2b75a8b`.
   - `origin/main` is `2b75a8b`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Build 81b2 test-first.** The points to settle (write a short paragraph under 81b2 in RELAY first):
   - **The allow-list:** a kids viewer sees only:
     - the categories its `kids.groups` names (`LockRef`: src, kind, name);
     - live channels only from those groups, and from its own lists (`kids.lists` names its own favourite lists' ids; their keys are in that viewer's `data.favouriteLists`).
   - **What it hides:** the rest is hidden, not shown locked. Decide how `categories()` serves it: leave the categories out, rather than marking them. Check what the TV's rail and the Movies/Series grids do with a missing category, and whether `catIdx` positions must stay stable.
   - **Adult content stays hidden even when allowed:** adult categories (`info.adult` or `adultName`) and channels the user locked. Use `lockOf`'s adult test, never an opened choice.
   - **Search covers the allowed content only** (`searchHide`).
   - **The kids rules hold whether or not the session is unlocked.** The PIN unlocks an adult's locks, never a kids viewer's. So `gate()` can't answer `null` for a kids viewer, and `ChannelView`'s hiding flag (`!this.unlocked`) needs the same thought.
   - **`setViewer` from a kids viewer to an adult needs the PIN** when one is set. Use `checkPin`'s answer, wait included. That means a `pin` argument on `setViewer`; its answer could become `UnlockAnswer`-like. Decide it and write it in RELAY.
   - **A switch rebuilds the locks:** `dropLocks()` and `version += 1` at `setViewer` when the kind or the allow-list changes.
   - **Mutation:** pattern in the gotchas below. Include a comment-only control.
3. **Then the PR routine** (below). After the merge, tick 81b (81b1 + 81b2) with a log row.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
  - Newest first: this handover's commit, `81049af` (81b1's RELAY note and log row 345), `2b75a8b` (PR #363's merge), `3982e57` (the refinement and build notes), `576deeb` (81b1's code).
- **origin/main** is `2b75a8b`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Local:**
  - Docker's `lablo-web-postgres-1` is up, and both local databases have every migration.
  - **Nothing is in production.**
- **Gitignored but present:** `dist/` (built at 81b1's code, `576deeb`), `apps/web/.next`, `artifacts/playwright-web-results/`.
- **Nothing is running.**

## Verified vs not
- **Verified:** 81b1 in CI (PR #363: unit, lint, both e2e shards, throttled, engines, media, web).
  - Locally: typecheck, lint on the changed files, the TV build's budgets, all 15,171 unit tests (one load flake, below), rights-names, the secrets scan.
  - Mutation: 34 of 34 killed, and the control survived.
- **Not started:** 81b2 and 81c-81h.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (345):**
- **The sync worker is at 144.6 of 150 KB** (it was 142.1). No sync file changed: `sync-sources.ts` imports `removeSourceFromProfile`, which now carries `eachViewer`, `dataWithout` and viewers.ts' readers.
  - A worker's size follows every module it imports.
  - Before adding to `source-removal.ts`, `profile.ts` or `viewers.ts`, grep which workers import it.
  - **81g (sync of viewers) has about 5 KB.** Measure early.
- **Other sizes:** query 136.8, ingest 124.5, backup 127.3 of 150 KB; settings.js 190.9 of 200; main.js unchanged at 499.6 of 500.
  - There was no new polyfill. The per-file probe is in memory `iptv-tv-bundle-polyfills` (leg 345).
- **Viewer data handed back by `viewersOf`/`eachViewer` are copies** (`dataOf`). Assert them with `toEqual`.
  - `toBe` holds only for an entry `eachViewer` left alone, and for `viewers` itself when no viewer changed.
- **In tests, read the stored document raw with `storedProfileDoc(db)`.** `svc.profile()` now answers a view.
- **`eachViewer` takes a stored document, never a view.** A view's main data sit in `viewers[0].data`, which it skips.
- **`test/tv-data-engine-extras.test.ts` failed once under the full suite's load,** and passed 3 of 3 alone. It is a load flake, like `relay-check.test.ts`: rerun it alone before chasing it.
- **No real people's names in tests,** not even as viewer ids (`guest`, not a real name).
- **The mutation script pattern:** `$CLAUDE_JOB_DIR/tmp/mut-81b1.mjs` (gone with the job).
  - Mutants are `[label, file, old, new]` with an exact-once replacement each.
  - It runs `npx.cmd vitest run <files> --reporter=json --outputFile="…"` with `shell: true`, reads `assertionResults`, and restores in `finally`.
  - It takes `<from> <to>` for pages of 8, run in the foreground.

**Still true from earlier legs** (full lists: `git show 43f04a7:HANDOVER.md`, `git show 0f42aad:HANDOVER.md`):
- **main.js is 499.6 of 500 KB.** 81c's picker needs a lazy file, or bytes found elsewhere.
- **A version bump that adds a required field** breaks every `toEqual` of a migrated or empty document (memory `iptv-data-layer-test-gotchas`, leg 344).
- **CI's `verify (lint)` runs every package's typecheck.** Run `pnpm typecheck` after the last edit, test files included.
- **Your TVs asks a set parental PIN first** (`seats.ts` `open`). **The rail draws one chip per favourites list.**
- Run e2e:web as `pnpm e2e:web --project=tv e2e/<spec>`. One test alone runs by `file:line`.
- **Never edit TV sources while an e2e runs** (Vite reloads). `packages/*` count as TV sources.
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread in new code.
- **CI flakes:** `verify (unit)`'s extras, and e2e 1/2's `config-blocklist-play`. Wait for the run to end, then `gh run rerun <run> --failed`.
- **CI times:** a TV PR shows 10 checks (~25 min, e2e 2/2 last).
- **Polling CI:** write `$CLAUDE_JOB_DIR/tmp/poll.sh` again: `gh pr checks <pr> -R Omarmarei/Lablo --json name,bucket --jq '.[] | "\(.bucket) \(.name)"'`, 60 s rounds, 9 a call, stopping when nothing is pending. There's no `jq` or `rev` on this PC.
- **Editing:** Edit and Write only. Multi-line patches go in a python script (`newline=""`) of exact-once replacements. Commit messages go through `git commit -F` with a job-tmp file. Foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **Prettier isn't a gate:** untouched files fail `prettier --check` too. Lint is ESLint (`pnpm lint`).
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
