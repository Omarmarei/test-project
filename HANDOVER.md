# Lablo IPTV: relay leg 335 opening prompt (written by leg 334, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-333** did every step up to 80e2, and built 80e3. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 334 (this one): 80e3 is done, and so is 80e.**
  - 80e3 (the household's sync floor: revisions keep rising across the 180-day sweep) merged as **PR #353, `fb48664`**. CI was 10/10 after one `rerun --failed` of the known extras flake.
  - Its checks: mutation 26/26, the full suite (516 files, 15,051 tests), repo-wide lint, `verify:engines` 13/13 on Chromium 68, `e2e:web`'s `sync-api.spec.ts` 2/2. Sizes: sync.worker 140.5 KB, main.js unchanged.
  - RELAY ticks 80e3 and 80e, with a log row (`2eb6b34`, pushed, no PR).
  - **80f now has a proposed split under it** (80f1 the worker's half, 80f2 main's apply, 80f3 the UI). It came from a narrow read while CI ran.
- **main.js is 498.7 of 500 KB (Tizen).** Only **1.3 KB** is left for 80f.
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.
- **Next: 80f1.** Check the proposed split against the code first.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3973-3979:** step 80f and its proposed split.
2. **ADR-018 lines 199-200:** "Apply (step 80f)" and "The lock doesn't stop sync".
3. **For 80f1's code, read only these:**
   - `packages/data/src/profile.ts`: lines 434-452 (`SNAPSHOT_SLOTS`, `SnapshotReason`), `snapshotSlot` near 992, `writeCurrent` near 1080, `putSyncedProfile` near 1245;
   - `packages/data/src/sync-service.ts`: lines 60-102 (the answer's types: `SyncChanged`, `SyncRunDone`), then `commit` near line 337;
   - grep where Settings labels a snapshot's `reason` (`'restore'`, `'daily'`): the new reason needs its en and ar label there.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `log --oneline -4` shows this handover's commit, then `2eb6b34`, `fb48664` (the merge of #353), `773e0ac`;
   - `origin/main` is `fb48664`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool;
   - Docker `lablo-web-postgres-1` must be up for web tests.
2. **The Samsung smoke is due this leg (335), but only if the TV answers by itself.**
   - Rescan the hotspot on :8001; memory `iptv-samsung-tv` and `iptv-tv-autonomous-muted` have the steps.
   - Never ask Omar to act at a TV.
   - If it doesn't answer, note that in the log row and go on.
3. **80f1, the worker's half.** First check the proposed split against the code. Then:
   - **The snapshot:** take one when a sync commit's apply removes a source, or more than 20 items. It is written in the same transaction as the commit. It needs a new `SnapshotReason`, labelled in en and ar.
   - **"Keep this TV in sync":** a per-TV `kv` value, on by default. Never put it in the profile, or it would sync itself.
     - With it off, the worker answers without pulling or pushing.
     - 80e2's schedule reads it too (`apps/tv/src/sync/sync-schedule.ts`).
   - **Tests:**
     - write the mutation list first;
     - the snapshot at exactly 20 and at 21 removed items, and for a removed source;
     - the switch turned off.
   - Then the standard done, and the PR routine below.
   - **If the split doesn't hold,** rewrite it under 80f with the reason before building.
4. **Then 80f2** (main's apply; main.js has 1.3 KB left, so measure first) **and 80f3** (the UI in licence.js), each in its own leg or PR as it fits.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Pushed and clean. Commits, newest first:
  - this handover's commit;
  - `2eb6b34`: the RELAY tick and log row, and 80f's split;
  - `fb48664`: PR #353's merge;
  - `773e0ac`: ADR-018 §G's 80e3 counts.
- **origin/main** is `fb48664`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:**
  - Docker's `lablo-web-postgres-1` is up;
  - both the test database and the dev database have every migration, including `20261205150000_household_sync_floor`;
  - **nothing is in production.**
- **Gitignored but present:**
  - `dist/`, built at `773e0ac`'s sources;
  - `apps/web/.next`, built at the same commit;
  - `artifacts/mut-80e3.md`, `artifacts/mutate80e3.py` and `artifacts/mutate80e3-out/`.
- **Nothing is running.**

## Verified vs not
- **Verified at `773e0ac`, merged as `fb48664`:**
  - CI 10/10;
  - mutation 26/26;
  - the full suite, repo-wide lint and typecheck;
  - `verify:engines` 13/13 on Chromium 68;
  - `e2e:web`'s `sync-api` spec;
  - `build:tv`'s budgets;
  - rights-names.
- **Not verified:**
  - **80f's proposed split.** It came from a narrow read; the next leg checks it against the code.
  - **The sync on a real TV:** nothing applies until 80f, and on-TV checks wait (option C).
- **Migrations and deploys:** none. The two sync migrations (`20261205090000_sync_slot`, `20261205150000_household_sync_floor`) are local only and listed in omar-checklist §6 for step 34. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (334):**
- **`verify (unit)`'s extras flake came back** at `test/tv-data-engine-extras.test.ts:195` (`expected [ 'scan' ] to include 'setBusy:true'`). This is the third time.
  - Read the failing test first.
  - If it's this one, wait for the whole run to end, then `gh run rerun <run> --failed`.
  - (Memory `iptv-ci-media-ffmpeg-apt`, "Leg 334".)
- **Server mutants on one web test file take ~5 s each**, not 40 s. A page of 11 fits one foreground call. (Memory `mutation-script-windows`.)
- **For `e2e:web` after a new migration:**
  - migrate the dev database locally with `pnpm --dir apps/web exec prisma migrate deploy` (127.0.0.1:54329; local only);
  - run `pnpm build:web`;
  - then run `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef pnpm e2e:web --project=tv e2e/sync-api.spec.ts --workers=1`.
- **Budget lines come from `pnpm build:tv`'s output** (`ok main.js (tizen): … own code`), not from file sizes: main.js inlines its workers.

**From leg 333, still true:**
- **A three-way merge is right only when the household's document descends from the TV's base.** After a server loss (the sweep, an old copy), the TV merges as a union. ADR-018 §G has the reasoning.
- **A new `Household` column breaks two exact tests:** `licence-household.web.test.ts` and `database.web.test.ts`. Run `prisma generate` after a schema edit.
- **`pnpm run test:web -- <file>` runs the WHOLE web suite.** For one file: `pnpm exec vitest run -c vitest.web.config.ts apps/web/test/<file>`.
- **The fake `House` in `sync-service.test.ts`** has `floor` and `sweep()`. Use `house.sweep()`, never `house.rows = {}`.

**From leg 332, for 80f:**
- **main.js has 1.3 KB left** (memory `iptv-tv-bundle-polyfills`).
  - 80f's apply must fit there, or move out of main.
  - Its UI goes in licence.js (61.1 of 200 KB) or settings.js (190.7 of 200).
- **The schedule has no `syncNow()` or `dispose()`.** 80g adds a run-now when joining starts a first sync.
- **The schedule's `last` signal holds every answer** (`synced` with `changed`). 80f subscribes to it to apply:
  - reload the query worker;
  - load or clear the catalogs for `changed.sources` and `changed.guides`.
- **Until 80f, a sync commit changes the profile under main's screens** (stale until reloaded). Nothing ships before step 34.

**Still true from earlier legs** (full lists: `git show 2d43d74:HANDOVER.md`):
- **No zod in the sync worker.** Read records through schema-free modules (`licence-master.ts`, `household-record.ts`).
- **The import cycle:** profile.ts → `sync-write` → `sync-state` → profile. Only functions cross it at load time.
- **Worker code:**
  - no `.split(`, `Map`, `Set`, `new RegExp` or array spread;
  - own-property reads only;
  - avoid property names like `at`.
- **A new Settings row breaks 4 other test files** (memory `iptv-ui-test-gotchas`, leg 294).
- **Mutation:**
  - write the list first, with a passing control per file;
  - check each kill's test;
  - a reaped run leaves its mutant in place: check `git status`.
- **Editing:**
  - Edit and Write only;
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
  - the Samsung smoke is due at leg 335 (this one), only if the TV answers by itself.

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
