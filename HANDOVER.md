# Lablo IPTV: relay leg 333 opening prompt (written by leg 332, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-331** did every step up to 80e1b's build. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 332 (this one) finished two steps:**
  - **80e1b** (the sync service and worker): PR #351, merged as `844431c`. ADR-018 §G got "Settled in step 80e1b". The sweep gap became **step 80e3** in RELAY.
  - **80e2** (main's sync schedule): PR #352, merged as `8462699`. It added `apps/tv/src/sync/sync-schedule.ts`, `DataEngine.syncNow` and main's wiring. Mutation 32/32. ADR-018 §G got "Settled in step 80e2".
  - Both PRs passed CI 10/10 on the first run. The repo is private again.
- **main.js is 498.7 of 500 KB (Tizen).** Only **1.3 KB** is left for 80f.
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.
- **Next: 80e3** (revisions across a sweep), design first. Then 80f (apply).

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3959-3964:** step 80e3 (the gap, the two design options, the files it touches, the tests).
2. **ADR-018 (`docs/adr/ADR-018-sync-across-tvs.md`):**
   - §D, lines 57-73: the server, the sweep and revisions;
   - lines 165-174: the "Settled in step 80e1b" block, whose last bullet is the open point.
3. **The code 80e3 changes:**
   - `apps/web/src/server/sync.ts`: the header (lines 1-60), `sweepSync` at line 159, and the push's row creation (grep `rev`);
   - `packages/data/src/sync-run.ts` lines 140-150: `remoteOf`. Line 146 skips a lower revision, which is wrong after a sweep.
4. **If the pull answer grows:** grep `@lablo/protocol/sync`'s pull schema and `sync-api.ts`'s hand check of the pull answer (`readPull` or similar). Read only those functions.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `log --oneline -4` shows this handover's commit, then `be463f2`, `931f6dd`, `96f7340`;
   - `origin/main` is `8462699`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Design 80e3 first.** Write the choice into ADR-018 §D and §G before any code. The two options:
   - **(a) A revision floor.** The household row keeps a floor, a remade slot starts above it, and revisions keep rising across a sweep. The TV's code stays small. This option needs a column, so a migration (local only; add it to omar-checklist §6's step-34 list).
   - **(b) A household epoch.** The pull answer carries an epoch that changes at a sweep. Every section is a first sync on a TV that holds another epoch. This touches the protocol, the hand checks and their zod-parity property.
   - **In both options,** `remoteOf` treats a revision lower than the base as a first sync (a union), never a `skip`.
   - **Rank them** by the TV's bytes (the sync worker is at 140.4 of 150 KB), the migration count, and what a TV that synced before the sweep does.
   - This is design work, not a decision for Omar, unless both options carry real product trade-offs.
3. **Build it, standard done:**
   - failing tests first;
   - server tests in `sync.web.test.ts` (races via `whileHeld`; memory `iptv-web-backend-gotchas`), and `test:web`;
   - TV tests with `sync-service.test.ts`'s `House` fake (sweep between two runs of a TV that synced before, at a higher and at an equal revision);
   - mutation with the list written first;
   - `build:tv`: worker sizes;
   - the full suite, typecheck, lint, rights-names;
   - if the pull answer's schema changes, the `-api` e2e (`e2e/sync-api.spec.ts`) through `e2e:web`.
4. **The PR routine** (below). On green: merge, tick 80e3 (then **80e** itself, since all its sub-steps are done), add a log row, commit, hand over. **80f is next.**

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `be463f2` (the 80e2 tick) on `931f6dd` (80e2) on `96f7340` (the 80e1b tick) on `999d165`. All pushed. Clean.
- **origin/main** is `8462699` (PR #352). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` may be up. **Nothing is in production.**
- **Gitignored but present:**
  - `dist/` (built at 80e2's sources);
  - `artifacts/`: `mut-80e2.md`, `mutate80e2.py`, `mutate80e2-out/`, `mut-80e1b.md`, and earlier steps' files.
- **Nothing is running.**

## Verified vs not
- **Verified at 80e2's sources:**
  - the full suite: 516 files, 15,040 tests (before the mutation's 5 added schedule tests; no source changed after it);
  - repo-wide typecheck and lint at 80e1b, and typecheck plus eslint of the changed files at 80e2;
  - rights-names;
  - `build:tv`: main.js 498.7 (Tizen) / 486.6 (webOS), sync.worker 140.4;
  - `verify:engines`: 13/13 on 68;
  - CI 10/10 on both PRs.
- **Not verified:** the sync's real loop between two TVs (80g's e2e). No e2e TV syncs with a real household yet. The `-api` e2e use the real server, but no spec waits the 10 s for the first pull.
- **Migrations and deploys:** none. `20261205090000_sync_slot` is still on the development database only. Definition of Done items 3-4 are N/A until step 34.
- **The Samsung smoke:** next due at leg 335, only if the TV answers by itself. Never ask Omar to act at a TV.

## Gotchas and lessons
**This leg (332):**
- **main.js has 1.3 KB left** (memory `iptv-tv-bundle-polyfills`, the "Leg 332" entry). A backup-style schedule costs about 1.2 KB of main. 80f's apply must fit, or move code out of main. Its UI goes in licence.js or settings.js (settings.js is 190.7 of 200).
- **The schedule has no `syncNow()` or `dispose()`.** They were dropped to save bytes. 80g adds a run-now when joining starts a first sync, and the test hook can expose it then for the two-TV e2e.
- **The schedule's `last` signal** holds every answer (`synced` with `changed`). 80f subscribes to it to apply: reload the query worker, and load or clear the catalogs for `changed.sources` and `changed.guides`.
- **Until 80f, a sync commit changes the profile under main's screens.** Edits stay safe, because `editProfile` is a read-modify-write in the query worker. But the screens show stale data until reloaded. Nothing ships before step 34.
- **A pull timer is always set while visible,** so the hidden handler clears it. The backup's schedule never needed that.
- **Overlap CI with the next step worked:** 80e2 was built during #351's 20-minute CI (memory `iptv-relay-overlap-ci`).

**From leg 331, still true** (memory `iptv-data-layer-test-gotchas`, the "Leg 331" entry):
- **The fake household** (`House` in `sync-service.test.ts`) keeps slots as the server does. Its hooks:
  - `before(kind, tvId)`: another TV's run, an edit during the run, moving the clock, a sweep;
  - `refuse`, `offline`, `omit`;
  - `pushOver`: another TV's push without a TV.
- **A push answer with zero slots** is refused (`answer`). A test that omits a slot must push two sections.
- **A fresh TV in a household that already holds its data** pushes nothing and commits every section.
- **Assert local list ids**, not only names and keys.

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
  - never name a blob by a revision (memory `iptv-web-backend-gotchas`, leg 320).
- **Soak new properties once** at 10,000 runs.
- **Mutation:**
  - write the list first, with a passing control per file;
  - check each kill's test;
  - a reaped run leaves its mutant in place.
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
  1. the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`; `$CLAUDE_JOB_DIR/tmp/scan.sh` is gone with the job: write it again);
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
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK. A new migration stays local and joins omar-checklist §6.
- **TVs:** 79f and 80i wait (option C). The Samsung smoke is next due at leg 335, only if the TV answers by itself.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md); this leg added none. Still waiting:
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
