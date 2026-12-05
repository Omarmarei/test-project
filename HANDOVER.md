# Lablo IPTV: relay leg 334 opening prompt (written by leg 333, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-332** did every step up to 80e2. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 333 (this one): step 80e3 is PARTIAL** (a mid-step stop at the context check).
  - **The design is chosen and written:** option (a), the household's floor. ADR-018 §D "Amended in step 80e3", §E's old-copy line, §G "Settled in step 80e3" (why a first sync, the two options not taken).
  - **The code and tests are committed** as `d9086f9` on the relay branch (no PR yet): server, protocol, TV, tests.
  - **The plan:** RELAY's 80e3 now lists what is done and what is left, in order. Log row `partial`, commit `8d59d4d`.
  - omar-checklist §6's step-34 list gained the migration `20261205150000_household_sync_floor`.
- **main.js is 498.7 of 500 KB (Tizen).** 80e3 didn't touch main. Only **1.3 KB** is left for 80f.
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.
- **Next: finish 80e3** (the checks, then the PR). Then 80f (apply).

## What 80e3 built (so you needn't re-read it all)
- **Server** (`apps/web/src/server/sync.ts`):
  - `Household.syncFloor` (CHECK `Household_syncFloor` ≥ 0);
  - the sweep sets the floor to the highest revision it deletes, and does nothing when its rows are gone by the lock;
  - a missing slot is at the floor: the push's pre-check, the store under the lock (`lockHousehold` returns the floor), the conflict's `rev`;
  - the pull answers `{now, floor, slots}`, reading the floor before the slots.
- **Protocol:** `syncPullResponseSchema.floor` (`syncFloor`: 0 to `SYNC_REV_MAX`); the conflict's `rev` uses it too. Samples `sync.pulled-*`.
- **TV** (`packages/data`):
  - `readPullAnswer` checks the floor; `SyncPullAnswer` type; `SyncApi.answer` spreads the checked fields;
  - `remoteOf(section, base, slot, key, floor)`: a missing slot is `{doc: null, rev: floor}`;
  - `first` is set when `base.rev <= floor` (the base predates a sweep) or `slot.rev < base.rev` (an old copy, which used to be `skip`);
  - `planRun` merges a first remote with base `null` (a union), its local still `localOf(state)`, so tombstones take part.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3959-3979:** step 80e3, its "Partial (leg 333)" block and the "Left, in order" list.
2. **`artifacts/mut-80e3.md`:** the mutation list (27 mutants, 3 controls). The script is `artifacts/mutate80e3.py`; read only its `m(...)` lines if a pattern fails.
3. **ADR-018 lines 189-195:** §G "Settled in step 80e3"; its test counts and mutation score go there.
4. Read code only when a check fails. The changed files are listed in `git -C "<wt>" show --stat d9086f9`.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `log --oneline -4` shows this handover's commit, then `8d59d4d`, `d9086f9`, `9b11750`;
   - `origin/main` is `8462699`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool;
   - Docker `lablo-web-postgres-1` must be up for the web tests.
2. **Mutation** (foreground, pages):
   - run `python -I -X utf8 artifacts/mutate80e3.py run control-run t` (TV, ~10 s each), then `run control-pro p`, then `run control-srv s0` and `run control-srv s1` (server, each runs `sync.web.test.ts` against Postgres, ~40 s);
   - check each kill's failing test in `artifacts/mutate80e3-out/`;
   - `patterns` all match at `d9086f9`;
   - predicted: t06 (no-envelope `first`) may survive or die only on its remoteOf line; s09 (floor read after rows) dies only on the pull-swept test's `floor: 0`. Add a test for a real survivor; call one equivalent only with the reason.
3. **`pnpm build:tv`:** sync.worker within 150 KB (140.4 before), main.js unchanged (498.7). Note both sizes.
4. **The full suite** (`pnpm test`), **repo-wide** `pnpm lint`, **rights-names** after `git add`.
5. **`pnpm verify:engines`** after `build:tv`: the samples changed, and they run on Chromium 68.
6. **`e2e:web`'s `e2e/sync-api.spec.ts`** (the pull answer's schema changed):
   - the dev database needs the new migration: `pnpm --dir apps/web exec prisma migrate dev` locally, never deploy;
   - run the spec through `e2e:web` (memory `iptv-web-backend-gotchas`, `iptv-relay-workerd-gotchas`).
7. **ADR-018 §G "Settled in step 80e3":** add the tests (server 5 new + 2 changed, database 1, TV remoteOf/planRun 3, service 4 new + 1 changed, the hand check's floor and property) and the mutation score.
8. **The PR routine** (below). On green:
   - merge;
   - tick 80e3 (note its PR and merge commit), then tick **80e** itself, since all its sub-steps are done;
   - add a log row, commit, hand over.
   - **80f is next.**

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Pushed to origin (no PR) and clean. Commits, newest first:
  - this handover's commit;
  - `8d59d4d`: RELAY 80e3 partial, log row, checklist;
  - `d9086f9`: 80e3's code;
  - `9b11750`: leg 332's handover.
- **origin/main** is `8462699` (PR #352). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:**
  - Docker's `lablo-web-postgres-1` is up;
  - the test database ran the new migration (through `test:web`'s setup). The development database probably hasn't (step 6).
  - **Nothing is in production.**
- **Gitignored but present:**
  - `artifacts/mut-80e3.md` and `artifacts/mutate80e3.py`;
  - `dist/` (built at 80e2's sources: rebuild);
  - the Prisma client, regenerated at the new schema.
- **Nothing is running.**

## Verified vs not
- **Verified at `d9086f9`:**
  - `test:web`: 17 files, 436 tests;
  - the data and protocol sync tests: 12 files, 202 tests;
  - repo-wide typecheck;
  - eslint of the 12 changed source and test files;
  - rights-names;
  - the new TV tests failed on the old code for the right reasons: no floor in the answer; a sweep leaving runs `failed`; an old copy skipped.
- **Not verified yet:**
  - the mutation run;
  - `build:tv` sizes;
  - the full suite;
  - repo-wide lint;
  - `verify:engines`;
  - `e2e:web`;
  - CI;
  - that each new SERVER test fails on the old server code (the mutation run's s-group shows it).
- **Migrations and deploys:** none. `20261205090000_sync_slot` and `20261205150000_household_sync_floor` are local only. Definition of Done items 3-4 are N/A until step 34.
- **The Samsung smoke:** next due at leg 335, only if the TV answers by itself. Never ask Omar to act at a TV.

## Gotchas and lessons
**This leg (333):**
- **A three-way merge is right only when the household's document descends from the TV's base.** After a server loss (the sweep, an old copy), a union is the safe merge. The floor tells a TV its base predates a sweep. ADR-018 §G has the reasoning.
- **A new `Household` column breaks two exact tests**: `licence-household.web.test.ts`'s `findMany` row and `database.web.test.ts`'s column list. Run `prisma generate` after a schema edit. (Memory `iptv-web-backend-gotchas`, "Leg 333".)
- **`pnpm run test:web -- <file>` runs the WHOLE web suite.** For one file: `pnpm exec vitest run -c vitest.web.config.ts apps/web/test/<file>`.
- **The fake `House`:**
  - it has `floor` and `sweep()`: use `house.sweep()`, never `house.rows = {}`;
  - a sweep between a pull and a push stores a section made on the latest revision above the floor; the rest go at the next run.
  - (Memory `iptv-data-layer-test-gotchas`, "Leg 333".)
- **A new required field in a response schema:** every sample of that schema needs it, plus the hand check and its property. (Memory `iptv-zod-protocol-gotchas`, "Leg 333".)

**From leg 332, still true:**
- **main.js has 1.3 KB left** (memory `iptv-tv-bundle-polyfills`). 80f's apply must fit, or move code out of main. Its UI goes in licence.js or settings.js (settings.js is 190.7 of 200).
- **The schedule has no `syncNow()` or `dispose()`.** 80g adds a run-now when joining starts a first sync.
- **The schedule's `last` signal** holds every answer (`synced` with `changed`). 80f subscribes to it to apply: reload the query worker, and load or clear the catalogs for `changed.sources` and `changed.guides`.
- **Until 80f, a sync commit changes the profile under main's screens** (stale until reloaded). Nothing ships before step 34.

**Still true from earlier legs** (full lists: `git show 2d43d74:HANDOVER.md`):
- **No zod in the sync worker.** Read records through schema-free modules (`licence-master.ts`, `household-record.ts`).
- **The import cycle:** profile.ts → `sync-write` → `sync-state` → profile. Only functions cross it at load time.
- **Worker code:**
  - no `.split(`, `Map`, `Set`, `new RegExp` or array spread;
  - own-property reads;
  - avoid property names like `at`.
- **Server tests:**
  - races hold rows from a second pg client (`whileHeld`);
  - caps under concurrency need the household's `FOR UPDATE`;
  - never name a blob by a revision.
- **Mutation:**
  - write the list first, with a passing control per file;
  - check each kill's test;
  - a reaped run leaves its mutant in place: check `git status`.
- **Editing:**
  - Edit and Write only;
  - commit messages through `git commit -F` with a job-tmp file;
  - absolute paths;
  - foreground `sleep` is refused.
- **CI:**
  - a code PR runs all 10 checks (about 20 minutes);
  - poll with `$CLAUDE_JOB_DIR/tmp/poll.sh <pr> 560` (write it again with Write: loop while the output is pending, empty or an error; stop on `*=*`; keep each call under 600 s);
  - `rerun --failed` works only after the whole run ends.
- **`.github/scripts/changes.mjs` is SHARED.** A PR that touches it runs every CI job.
- **A network drop stops a background leg with no report** (memory `relay-network-drop`).

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, check `git diff --cached --name-only`, run rights-names after `git add`.
- **PR routine:**
  1. the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`; write `$CLAUDE_JOB_DIR/tmp/scan.sh` again);
  2. push the branch while private (no PR, no CI);
  3. flip public with the exact command alone in its Bash call;
  4. `gh pr create`;
  5. confirm 10 checks (6 for docs only; `skipping` counts);
  6. merge on green (merge commit, branch kept);
  7. confirm no run is in progress, then flip private, alone in its Bash call.
- **Publish-safe repo:**
  - no secrets, no personal data;
  - no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks;
  - no rights-holder names (invented samples: Cedar, Falcon, Lumen, Oasis);
  - never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK. A new migration stays local and joins omar-checklist §6 (done for 80e3's).
- **TVs:** 79f and 80i wait (option C). The Samsung smoke is next due at leg 335, only if the TV answers by itself.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added no decision; its only addition is §6's new migration. Still waiting:
- §2's calls;
- §3's privacy line and counsel;
- §5's 50 live rooms per address;
- §1's no-ID question;
- §6's step-34 migrations (now including `20261205150000_household_sync_floor`).

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
