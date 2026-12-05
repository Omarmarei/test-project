# Lablo IPTV: relay leg 336 opening prompt (written by leg 335, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-334** did every step up to 80e (the sync worker, its schedule, the household's floor). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 335 (this one): 80f1 is done** (the sync worker's half of step 80f, "Apply").
  - Merged as **PR #354, `ab4eb98`**. CI passed on the first run: 9 checks passed and 1 skipped as expected.
  - What it built:
    - **A `sync` snapshot:** `settle` returns `snapshot` when its apply removes a source, or more than `SYNC_SNAPSHOT_ITEMS` (20) of the changed sections' items (`sectionValues`, in household ids). Then `putSyncedProfile({doc, snapshot})` keeps the replaced profile in a snapshot slot, in the commit's own transaction.
    - **"Keep this TV in sync":** `sync.off` in `kv` (`SYNC_OFF_KEY` in `sync-state.ts`). The run request's `on` field sets it, so main.js got no new engine method. With it off, a run answers `{state: 'off'}` before any other read.
    - **The schedule** (`apps/tv/src/sync/sync-schedule.ts`) times nothing after an `off` answer. Its new `keep(on)` runs now, or right after the run in progress.
  - Its checks:
    - mutation 20/20 (`artifacts/mut-80f1.md`);
    - the full suite (516 files, 15,058 tests), repo-wide typecheck and lint;
    - `verify:engines` 13/13 on Chromium 68;
    - `build:tv`: sync.worker 141.5 KB, main.js 498.8 KB.
  - The split held against the code, with one change: **no screen lists snapshots by reason**, so the new reason needs no en/ar label.
  - RELAY ticks 80f1, with a log row (`68a5de8`, pushed, no PR).
- **main.js is 498.8 of 500 KB (Tizen).** Only **1.2 KB** is left for 80f2 and 80f3.
- **The Samsung smoke (due at 335) was skipped:** the PC was on home Wi-Fi and the TV didn't answer. The next one is due at leg 340.
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.
- **Next: 80f2, main's apply.**

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3973-3980:** step 80f, 80f1 as done, and the notes for 80f2 and 80f3.
2. **ADR-018 lines 199-208:** "Apply (step 80f)" and "Settled in step 80f1".
3. **For 80f2's code, read only these:**
   - `apps/tv/src/main.tsx`:
     - line 234: `const sync = createSyncSchedule(...)`;
     - line 558: the refresh schedule's `onCatalog`, which tells every screen;
     - line 811: `sourceAdded`;
     - line 1028: `refreshSource`, Settings' forced refresh of one source;
   - `apps/tv/src/data/engine.ts:613`: `removeSource(src)`;
   - `apps/tv/src/settings/backup-state.ts:326`: how a Settings state reads a schedule's `last`;
   - `packages/data/src/sync-service.ts`, lines 74-104: the answer's types (`SyncChanged`, `SyncRunDone`, `SyncRunResult` with `off`).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `log --oneline -4` shows this handover's commit, then `68a5de8`, `ab4eb98` (the merge of #354), `9ff3ca0`;
   - `origin/main` is `ab4eb98`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **80f2, main's apply.** Subscribe to `sync.last` in main and act on a `synced` (or `too-large`/`failed`) answer whose `changed` isn't empty:
   - **Sections changed:** the query worker reloads and the screens are told, as `onCatalog` and `sourceAdded` do.
   - **Sources removed** (`changed.sources.removed`): reuse `DataEngine.removeSource(src)`. Its ingest call deletes the catalog. The profile already lacks the source, so it answers `false` and then reloads the query worker. No new worker code is needed.
   - **Sources added:**
     - refresh them in the background, never a file source and never one without its login;
     - **check first** whether the refresh schedule (`refreshes?.refreshNow()`) already picks up a profile source with no catalog: if it does, the apply is a reload plus that call;
     - otherwise `dataEngine().refresh({src, source})` with the source from the profile, held by `quiet`/`holdRefreshes` like `refreshSource`.
   - **Guides** go the same way.
   - **The budget:** main.js has **1.2 KB** left.
     - Measure with `pnpm build:tv`'s `ok main.js (tizen): … own code` line.
     - If the apply doesn't fit, move it into a lazy file or the engine (memory `iptv-tv-bundle-polyfills`).
   - **Tests** in `apps/tv/src/sync/`: a fake engine, as `sync-schedule.test.ts` does. Write the mutation list first.
   - Then the standard done, and the PR routine below.
3. **Then 80f3** (the UI in licence.js, Settings › Licence › Your TVs). See RELAY's 80f3 line:
   - the switch calls `sync.keep(on)`;
   - its state reads `last` (`{state:'off'}` while off), but `last` is `null` before the first answer (10 s after the start);
   - en and ar, text-fit, e2e;
   - licence.js is 61.1 of 200 KB.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Pushed and clean. Commits, newest first:
  - this handover's commit;
  - `68a5de8`: the RELAY tick and log row;
  - `ab4eb98`: PR #354's merge;
  - `9ff3ca0`: step 80f1.
- **origin/main** is `ab4eb98`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:**
  - Docker's `lablo-web-postgres-1` is up;
  - both local databases have every migration;
  - **nothing is in production.**
- **Gitignored but present:**
  - `dist/`, built at `9ff3ca0`'s sources;
  - `artifacts/mut-80f1.md`, `artifacts/mutate80f1.py` and `artifacts/mutate80f1-out/`.
- **Nothing is running.**

## Verified vs not
- **Verified at `9ff3ca0`, merged as `ab4eb98`:**
  - CI: 9 passed, 1 skipped;
  - mutation 20/20, each kill on its intended test;
  - the full suite, repo-wide typecheck and lint;
  - `verify:engines` 13/13 on Chromium 68;
  - `build:tv`'s budgets;
  - rights-names;
  - the secrets scan.
- **Not verified:**
  - **The apply in main (80f2):** nothing reloads the screens or catalogs after a sync commit yet. Nothing ships before step 34.
  - **The switch's UI (80f3).**
  - **The sync on a real TV:** on-TV checks wait (option C).
- **Migrations and deploys:** none this leg. The two sync migrations stay local and are listed in omar-checklist §6 for step 34. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (335):**
- **A favourite outside every list never reaches another TV:** `applyFav` keeps only what a list holds.
  - Sync tests use `withFav(key)` (list "Kids").
  - A favourite in a list counts as 2 sync items (`f:` and its `m:`); a channel edit counts as 1, so use edits for exact counts.
  - (Memory `iptv-data-layer-test-gotchas`, "Leg 335".)
- **`updateProfile` takes a daily snapshot** the first time on a TV, so filter `listSnapshots` by `reason`.
- **An equivalent mutant can show up while writing the list.**
  - An `on: false` early return was equivalent: the read that followed answered `off` anyway.
  - Drop the redundant code instead of keeping an unkillable mutant.
- **The sync worker grew 1.0 KB** for small code (Babel), and is at 141.5 of 150 KB. Measure before adding to it.
- **The Samsung smoke check is two commands:**
  - `ipconfig | grep -i ipv4`;
  - `curl -s -m 5 -o /dev/null -w "%{http_code}" http://10.50.231.x:8001/api/v2/`;
  - a PC on 192.168.1.x means skip it.

**From leg 334, still true:**
- **`verify (unit)`'s extras flake** (`test/tv-data-engine-extras.test.ts:195`): wait for the whole run to end, then `gh run rerun <run> --failed`.
- **Server mutants on one web test file take ~5 s each.**
- **For `e2e:web` after a new migration:** run `prisma migrate deploy` on the dev database first (local only), then `pnpm build:web`.

**From leg 332, for 80f:**
- **The schedule's `last` signal holds every answer.** 80f2 subscribes to it.
- **80g adds a run-now** for when joining starts a first sync. (`keep(true)` already runs at once; a plain run-now doesn't exist yet.)

**Still true from earlier legs** (full lists: `git show 2d43d74:HANDOVER.md`):
- **No zod in the sync worker.** Read records through schema-free modules.
- **The import cycle:** profile.ts → `sync-write` → `sync-state` → profile. Only functions cross it at load time.
- **Worker code:**
  - no `.split(`, `Map`, `Set`, `new RegExp` or array spread;
  - own-property reads only.
- **A new Settings row breaks 4 other test files** (memory `iptv-ui-test-gotchas`, leg 294).
- **Mutation:**
  - write the list first, with a passing control per file;
  - check each kill's test;
  - a reaped run leaves its mutant in place: check `git status`.
- **Editing:**
  - Edit and Write only, never a heredoc;
  - commit messages through `git commit -F` with a job-tmp file;
  - absolute paths;
  - foreground `sleep` is refused (use `timeout N tail -f /dev/null`).
- **CI:**
  - a code PR runs all 10 checks (about 20 minutes);
  - poll in bounded foreground loops (write `$CLAUDE_JOB_DIR/tmp/poll.sh` again);
  - `rerun --failed` works only after the whole run ends.
- **`.github/scripts/changes.mjs` is SHARED.** A PR that touches it runs every CI job.
- **A network drop stops a background leg with no report** (memory `relay-network-drop`).

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, check `git diff --cached --name-only`, run rights-names after `git add`.
- **While a PR's CI runs:** work on the next step uncommitted. After the merge, `git merge --ff-only origin/main`, then commit (memory `iptv-relay-overlap-ci`).
- **PR routine:**
  1. the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`; write `$CLAUDE_JOB_DIR/tmp/scan.sh` again);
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
