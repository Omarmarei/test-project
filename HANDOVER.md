# Lablo IPTV: relay leg 337 opening prompt (written by leg 336, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-335** did every step up to 80f1 (the sync worker, its schedule, the household's floor, the sync snapshot, `sync.off`). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 336 (this one): 80f2 is done** (main's apply of a sync).
  - Merged as **PR #355, `976a2db`**. CI passed on the first run: 9 checks passed and 1 skipped as expected.
  - What it built:
    - **`DataEngine.syncNow`** reloads the query worker before it answers when the run's commits changed a section.
    - **`applySync`** (`apps/tv/src/sync/sync-apply.ts`), subscribed to `sync.last` in `showLive` just before `sync.start()`. It acts on any answer whose `changed.sections` isn't empty:
      - removed sources: `removeSource` one after another under main's `quiet`. The hold's end restarts the refresh schedule, and its first check loads any added source;
      - added sources (none removed): the refresh schedule's new `refreshNow(true)`, a whole check now;
      - guides alone: `refreshNow()`;
      - then `sourceAdded()` and `backup.changed()`; on a `settings` change, also `prayer.load` and "My teams"' reminders.
  - Its checks:
    - mutation 23/23 (`artifacts/mut-80f2.md`);
    - the full suite (517 files, 15,070 tests), repo-wide typecheck and lint;
    - `verify:engines` 13/13 on Chromium 68;
    - `build:tv`: main.js 499.5 KB.
  - RELAY ticks 80f2, with a log row and an 80f3 note (`b11fe62`, pushed, no PR).
- **main.js is 499.5 of 500 KB (Tizen).** Only **0.5 KB** is left for 80f3's part in main.
- **The Samsung smoke** is next due at leg 340.
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.
- **Next: 80f3, the UI** (Settings › Licence › Your TVs). It closes step 80f.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3973-3981:** step 80f, 80f1 and 80f2 as done, and the 80f3 line with leg 336's note.
2. **ADR-018 lines 199-218:** "Apply (step 80f)", "Settled in step 80f1" and "Settled in step 80f2".
3. **For 80f3's code, read only these:**
   - `apps/tv/src/licence/screens/seats.ts`: the header (lines 1-61) and the Your TVs state (`LICENCE_TVS_SCREEN`, `TvsState`);
   - `apps/tv/src/licence/screens/household.ts:47`: `HouseholdHost`, the `household` options licence.js gets from main (`licence.ts:80` hands them to `createLicencePage`);
   - `apps/tv/src/lazy/licence-file.ts:41-50`: the host forwards only `{nav, licence, settings, rootBack, leave, household, platform}` to licence.js;
   - `apps/tv/src/main.tsx:825`: `createLicenceFileHost({... household: {...}})`;
   - `apps/tv/src/settings/backup-state.ts:326`: how a Settings state reads a schedule's `last`;
   - `apps/tv/src/sync/sync-schedule.ts:61-74`: `SyncSchedule` (`last`, `keep`).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `log --oneline -4` shows this handover's commit, then `b11fe62`, `976a2db` (the merge of #355), `957e68b`;
   - `origin/main` is `976a2db`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **80f3, the UI** (licence.js, Settings › Licence › Your TVs):
   - **What it shows:**
     - "Synced just now" / "Synced N minutes ago" from `last`;
     - "Keep this TV in sync" (on by default);
     - "Update Lablo to keep this TV in sync" when `newer` isn't empty.
   - **The switch** calls `sync.keep(on)`. Its state reads `last` (`{state:'off'}` while off).
   - **Before the first answer** (10 s after the start) `last` is `null`, so the row needs a state for that.
   - **Reaching the schedule:** put `sync` inside the `household` options in main.tsx. `household` is already forwarded, so `lazy/licence-file.ts` needs no change. This costs main.js a few bytes; everything else goes in licence.js (61.1 of 200 KB). Measure with `pnpm build:tv`'s `ok main.js (tizen): … own code` line.
   - **Done when:**
     - en and ar;
     - text-fit (every screen in en/ar × Larger text);
     - e2e;
     - mutation (write the list first);
     - the standard done, then the PR routine below.
   - **After the merge:** tick 80f3 and 80f.
3. **Then 80g** (RELAY line 3982): a wiped TV restores from its backup, then pulls.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Pushed and clean. Commits, newest first:
  - this handover's commit;
  - `b11fe62`: the RELAY tick, log row and 80f3 note;
  - `976a2db`: PR #355's merge;
  - `957e68b`: step 80f2.
- **origin/main** is `976a2db`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:**
  - Docker's `lablo-web-postgres-1` is up;
  - both local databases have every migration;
  - **nothing is in production.**
- **Gitignored but present:**
  - `dist/`, built at `957e68b`'s sources;
  - `artifacts/mut-80f2.md`, `artifacts/mutate80f2.py` and `artifacts/mutate80f2-out/`.
- **Nothing is running.**

## Verified vs not
- **Verified at `957e68b`, merged as `976a2db`:**
  - CI: 9 passed, 1 skipped;
  - mutation 23/23, each kill on its intended test;
  - the full suite, repo-wide typecheck and lint;
  - `verify:engines` 13/13 on Chromium 68;
  - `build:tv`'s budgets;
  - rights-names;
  - the secrets scan.
- **Not verified:**
  - **The apply's wiring in main** has no unit test (main.tsx). The two-TV e2e (80h) covers it end to end.
  - **The switch's UI (80f3).**
  - **The sync on a real TV:** on-TV checks wait (option C).
- **Migrations and deploys:** none this leg. The two sync migrations stay local and are listed in omar-checklist §6 for step 34. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (336):**
- **`refreshNow()` reads only the guides.** A source with no catalog loads only at a whole check:
  - `refreshNow(true)` (new);
  - or the schedule's first check after a start, which `quiet`'s release triggers 15 s on.
- **Not handled, by design** (written in ADR-018):
  - a source whose link or login changed in place keeps its catalog until its next refresh;
  - a prayer edit still on its way during a sync's apply can show the old value until the next start.
- **A synced change calls `backup.changed()`, never `sync.changed()`.** `sync.changed()` would start a run 30 s later with nothing to push.
- **A `Signal.subscribe` callback runs untracked** (`@preact/signals-core` 1.14.5), but synchronously inside the schedule's `run()`. Keep it async or cheap: `applySync` is an async function, so it never throws into `run()`.
- **A scheduler test that resolves a held pass must `await settle()` first.** The pass starts async (profile, then tier, then the guides).

**From leg 335, still true:**
- **A favourite outside every list never reaches another TV:** `applyFav` keeps only what a list holds.
  - Sync tests use `withFav(key)` (list "Kids").
  - A favourite in a list counts as 2 sync items; a channel edit counts as 1.
  - (Memory `iptv-data-layer-test-gotchas`, "Leg 335".)
- **`updateProfile` takes a daily snapshot** the first time on a TV, so filter `listSnapshots` by `reason`.
- **The sync worker is 141.5 of 150 KB.** Measure before adding to it.
- **The Samsung smoke check is two commands:**
  - `ipconfig | grep -i ipv4`;
  - `curl -s -m 5 -o /dev/null -w "%{http_code}" http://10.50.231.x:8001/api/v2/`;
  - a PC on 192.168.1.x means skip it.

**Still true from earlier legs** (full lists: `git show 2d43d74:HANDOVER.md`):
- **`verify (unit)`'s extras flake** (`test/tv-data-engine-extras.test.ts:195`): wait for the whole run to end, then `gh run rerun <run> --failed`.
- **For `e2e:web` after a new migration:** run `prisma migrate deploy` on the dev database first (local only), then `pnpm build:web`.
- **80g adds a run-now** for when joining starts a first sync. (`keep(true)` already runs at once.)
- **A new licence.js option must be forwarded by its host** (memory `iptv-ui-test-gotchas`, leg 311, for remote.js). That is why `sync` goes inside `household`.
- **A new Settings row breaks 4 other test files** (memory `iptv-ui-test-gotchas`, leg 294).
- **Buttons carry `data-state`, and `licence-tvs` is shared with the list:** pick the list by `[data-count]` (memory `iptv-ui-test-gotchas`, leg 287).
- **No zod in the sync worker.** Read records through schema-free modules.
- **Worker code:**
  - no `.split(`, `Map`, `Set`, `new RegExp` or array spread;
  - own-property reads only.
- **Mutation:**
  - write the list first, with a passing control per file;
  - check each kill's test;
  - never a loop-making mutant;
  - a reaped run leaves its mutant in place: check `git status`.
- **Editing:**
  - Edit and Write only, never a heredoc;
  - commit messages through `git commit -F` with a job-tmp file;
  - absolute paths;
  - foreground `sleep` is refused (use `timeout N tail -f /dev/null`).
- **CI:**
  - a code PR runs all 10 checks (about 25 minutes this leg);
  - poll in bounded foreground loops (write `$CLAUDE_JOB_DIR/tmp/poll.sh` again);
  - `rerun --failed` works only after the whole run ends.
- **`.github/scripts/changes.mjs` is SHARED.** A PR that touches it runs every CI job.
- **A network drop stops a background leg with no report** (memory `relay-network-drop`).

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, check `git diff --cached --name-only`, run rights-names after `git add`.
- **While a PR's CI runs:** work on the next step uncommitted. After the merge, `git merge --ff-only origin/main`, then commit (memory `iptv-relay-overlap-ci`).
- **PR routine:**
  1. the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`; write `$CLAUDE_JOB_DIR/tmp/scan.sh` again). A hit already on `origin/main` (`git log origin/main -S"<value>"`) is no new exposure;
  2. push the branch while private (no PR, no CI);
  3. flip public with the exact command alone in its Bash call;
  4. wait ~25 s, then `gh pr create`;
  5. confirm 10 checks (6 for docs only; `skipping` counts);
  6. merge on green (merge commit, branch kept);
  7. confirm no run is in progress, then flip private, alone in its Bash call.
- **Publish-safe repo:**
  - no secrets, no personal data;
  - no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks;
  - no rights-holder names (invented samples: Cedar, Falcon, Lumen, Oasis);
  - never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK. A new migration stays local and joins omar-checklist §6.
- **TVs:**
  - 79f and 80i wait (option C);
  - the next Samsung smoke is at leg 340, only if the TV answers by itself;
  - never ask Omar to act at a TV.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added no decision. Still waiting:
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
