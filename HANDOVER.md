# Lablo IPTV: relay leg 332 opening prompt (written by leg 331, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-330** did every step up to 80e1a. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 331 (this one): 80e1b is built, tested and committed, but not in a PR yet.** It stopped at the context check (a mid-step stop).
  - Commits: `5a2a11d` (the service and the worker), `3d973c1` (tests for the mutation survivors), `bb32e3f` and this handover's commit (RELAY notes). All pushed to `origin/relay/iptv-20261101-214120`.
  - **Full suite green at `3d973c1`:** 515 files, 15,030 tests (14 skipped). Data package typecheck and lint of the changed files are clean.
  - Mutation 42/43 (`artifacts/mut-80e1b.md`). The one left (s34) is equivalent.
  - `build:tv`: sync.worker **140.4 of 150 KB** on both platforms. main.js 496.9 → **497.1** (Tizen), so 2.9 KB is left for 80e2.
  - **Found a design gap:** revisions restart at 1 after a sweep. Details are in RELAY line 3953, and it is proposed as a new step 80e3. It is not a decision for Omar; it is design work for a later leg.
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.
- **Next: finish 80e1b** (the gates left, the ADR note, the PR, the tick), then 80e2.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3929-3953:** 80e1b, then its "Partial in leg 331" block (3948-3953). It holds what was built, how it behaves, what is left, and the sweep finding.
2. **`docs/adr/ADR-018-sync-across-tvs.md` lines 157-165:** the 80e1a "Settled" block (the model for 80e1b's) and "The loop (step 80e)".
3. **`packages/data/src/sync-service.ts`:** read only the header (lines 1-35) to write the ADR note.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `log --oneline -5` shows this handover's commit, then `bb32e3f`, `3d973c1`, `5a2a11d`, `2d43d74`;
   - `origin/main` is `835cfc7`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **The gates left:**
   - `pnpm typecheck` (repo-wide) and `pnpm lint`;
   - rights-names after `git add`.
   - The full suite and `build:tv` were already run at `3d973c1`. Rerun them only if code changes.
   - `verify:engines` isn't needed: no page starts the worker until 80e2.
3. **ADR-018 §G: add "Settled in step 80e1b"** after line 164, from RELAY's "As built" bullet and the service header:
   - the reads, and `none`;
   - a broken `sync.ids` makes a first sync;
   - each try commits what settled; a conflicted or unanswered slot pulls again (3 tries);
   - a refused push commits only the sections with nothing to push;
   - a 401 or 404 forgets every `sync.*` record before any commit;
   - the offset comes from the last answer;
   - the answer's `changed` and `newer`;
   - a section too large to seal;
   - `licence-master.ts`;
   - the worker's size;
   - the tests and the mutation result;
   - the sweep gap, as an open point.
4. **Add step 80e3 to RELAY** (before 80f) from the "Found in leg 331" note. Keep it as design-first work: the server keeps revisions rising across a sweep, or adds a household epoch, and `remoteOf` treats a lower revision as a first sync. It touches apps/web (80b2's sweep) and `sync-run.ts`.
5. **The PR routine** (below). On green: merge, tick 80e1b, add a log row, commit, hand over. **80e2 is next.**

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `bb32e3f` on `3d973c1` on `5a2a11d` on `2d43d74`. All pushed. Clean.
- **origin/main** is `835cfc7` (PR #350). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` may be up. **Nothing is in production.**
- **Gitignored but present:**
  - `dist/` (built at `5a2a11d`'s sources);
  - `artifacts/`: `mut-80e1b.md`, `mutate80e1b.py`, `mutate80e1b-out/`, and earlier steps' files.
- **Nothing is running.**

## Verified vs not
- **Verified:**
  - at `3d973c1`: the full suite, `npx tsc --noEmit -p packages/data/tsconfig.json`, eslint on the changed files, rights-names 6/6;
  - at `5a2a11d`'s sources: `build:tv` (sizes above).
- **Not run yet:** repo-wide `pnpm typecheck` and `pnpm lint`, and CI.
- **Migrations and deploys:** none. `20261205090000_sync_slot` is still on the development database only. Definition of Done items 3-4 are N/A until step 34.
- **The Samsung smoke:** next due at leg 335, only if the TV answers by itself. Never ask Omar to act at a TV.

## Gotchas and lessons
**This leg (331)** (also in memory `iptv-data-layer-test-gotchas`, the "Leg 331" entry):
- **The fake household** (`House` in `sync-service.test.ts`) keeps slots as the server does. Its hooks:
  - `before(kind, tvId)`: another TV's real run, an edit during the run, moving the clock, a sweep;
  - `refuse`, `offline`, `omit`;
  - `pushOver`: another TV's push without a TV.
  - Reuse it for 80e2, 80f and 80g.
- **A push answer with zero slots** is refused (`answer`). A test that omits a slot must push two sections.
- **A fresh TV in a household that already holds its data** pushes nothing and commits every section. A test where every section pushes needs an empty household.
- **Assert local list ids**, not only names and keys. A list replaced by a copy under the household's id looks the same otherwise.
- **The sweep gap** (RELAY line 3953) also means 80e1a's `remoteOf` `skip` for a lower revision is wrong after a sweep. Don't build on that rule.

**For 80e2** (main's schedule, `apps/tv/src/sync/`, like `backup-start.ts`):
- The worker is wired as `startSyncWorker` in `engine.ts` and `workers.ts`, but nothing calls it yet.
- 80e2 adds:
  - `DataEngine.syncNow`, one worker per run;
  - a `WorkerName` `sync`, which breaks `engine-worker-error.test.ts`'s `started` record, so add `sync: []` there;
  - the schedule: a pull at the start after the restore window, every 5 min while visible; a push 30 s after the last edit, at most once a minute; a pending push runs at once when hidden.
- Only **2.9 KB** of main.js is left. Run `verify:engines` then.
- **The answer for 80f:** `changed.sections` is computed by value (`changedSections`); `changed.sources` and `changed.guides` are `{added, removed}`. The apply only removes sources: adding the household's sources is 80f's job.

**Still true from earlier legs** (full lists: `git show 2d43d74:HANDOVER.md`):
- **No zod in the sync worker.** Read records through schema-free modules (`licence-master.ts`, `household-record.ts`).
- **The import cycle:** profile.ts → `sync-write` → `sync-state` → profile. Only functions cross it at load time (`readableProfile` now lives in profile.ts).
- **Worker code:**
  - no `.split(`, `Map`, `Set`, `new RegExp` or array spread;
  - own-property reads;
  - avoid property names like `at`. sync-api's `PulledSlot.at` may pull `es.array.at`; it is unmeasured, and could be a saving if the worker grows.
- **Soak new properties once** at 10,000 runs (this leg added none).
- **Mutation:**
  - write the list first, with a passing control per page;
  - check each kill's test;
  - a reaped run leaves its mutant in place.
- **Editing:**
  - Edit and Write only;
  - commit messages through `git commit -F` with a job-tmp file;
  - absolute paths;
  - foreground `sleep` is refused.
- **CI:**
  - a data PR runs all 10 checks (about 20 minutes);
  - poll with `$CLAUDE_JOB_DIR/tmp/poll.sh <pr> 560` (write it again with Write: loop while the output is pending, empty or an error; stop on `*=*`; keep each call under 600 s);
  - `rerun --failed` works only after the whole run ends;
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each.
- **`.github/scripts/changes.mjs` is SHARED.** A PR that touches it runs every CI job.
- **A network drop stops a background leg with no report** (memory `relay-network-drop`). Check `LastBootUpTime` before calling it a reboot.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, check `git diff --cached --name-only`, run rights-names after `git add`.
- **PR routine:**
  1. the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`);
  2. flip public with the exact command alone in its Bash call, then wait 25 s;
  3. `gh pr create`;
  4. wait 30 s, confirm 10 checks (6 for docs only; `skipping` counts);
  5. merge on green (merge commit, branch kept);
  6. confirm no run is in progress, then flip private, alone in its Bash call.
- **Publish-safe repo:**
  - no secrets, no personal data;
  - no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks;
  - no rights-holder names (invented samples: Cedar, Falcon, Lumen, Oasis);
  - never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **TVs:** 79f and 80i wait (option C). The Samsung smoke is next due at leg 335, only if the TV answers by itself.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md); this leg added none (the sweep gap is design work, not a decision). Still waiting:
- §2's calls;
- §3's privacy line and counsel;
- §5's 50 live rooms per address;
- §1's no-ID question;
- §6's step-34 migrations (including `20261205090000_sync_slot`).

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
