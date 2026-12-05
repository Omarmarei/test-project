# Lablo IPTV: relay leg 327 opening prompt (written by leg 326, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-325** did every step up to 80d3a. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 326 (this one): measured, split 80d3b into 80d3b1 (the edit writers) and 80d3b2 (the restores), and did 80d3b1.** PR #348, merged as `c9577f1` (9 passed, `relay` skipped, first run).
- **Measured first:** the query worker with the sync modules was 129.8 of 150 KB, so stamping runs inside the profile writers' own transactions.
- **What 80d3b1 added** (`packages/data/src`):
  - `sync-write.ts` (77 lines): `stampProfileWrite(tx, before, after, now)`.
    - No `sync.ids` record (or a malformed one): nothing else is read or written.
    - Otherwise it reads the states of the sections the write touched (`touchedSections`) and stamps them with `stampSections`, using the ids pruned to the profile before the write and household time (`now + record.offset`).
    - It puts back each state that changed, and puts the ids pruned to the profile after the write when that drops one.
    - `before` and `after` are stored documents of any version, read through `readable()` (`migrateProfile`; a newer or broken document counts as none; no profile before means `emptyProfile()`, so no ids).
  - `profile.ts`:
    - `writeCurrent` calls `stampProfileWrite`, which covers `saveProfile` and `updateProfile` (the query worker's `editProfile`, the ingest worker's writes).
    - `loadProfile`'s migration write calls it too.
    - Those three transactions now open `[STORE.profile, STORE.kv]`.
  - `sync-state.ts`: `touchedSections(before, after)` returns the sections with a profile field (`SECTION_FIELDS`) that is another object after the write. A `sources` field (`sources`, `guides`, `epgOffsets`, `backupLogins`) counts as all seven.
  - `profile-caps.ts`: `MAX_PROGRESS`, `MAX_SHOWS` and `MAX_CHANNELS` moved here (profile.ts re-exports them) to break the TDZ risk in the new import cycle (see Gotchas).
  - `tools/build/src/bundle.ts`: `isProfileSyncCycle(ids)` quiets Rollup's warning for that one cycle.
  - Docs: ADR-018 §G "Settled in step 80d3b1" (line 143), and RELAY 80d3b2's text with leg 326's analysis of the restores.
- **Tests:**
  - `sync-write.test.ts` 12 (a test per edit writer, `editProfile`, the ingest removal path, the no-sync cases);
  - `touchedSections` 3 (one fast-check property, soaked at 10,000);
  - `isProfileSyncCycle` 1.
  - Mutation 41/41 (`artifacts/mut-80d3b1.md`, `artifacts/mutate80d3b1.py`).
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.
- **Next: step 80d3b2** (the restores stamp).

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3878-3892:** 80d3b, the split, 80d3b1's tick with its **"For 80d3b2"** notes, and 80d3b2's text with leg 326's analysis.
2. **`packages/data/src/sync-write.ts`** (77 lines, whole file) and **`sync-write.test.ts`** lines 1-70 (the fixtures: `joined`, `stateOf`, `IDS0`, `putKv`, `changes`).
3. **ADR-018** `docs/adr/ADR-018-sync-across-tvs.md` lines 143-149 ("Settled in step 80d3b1") only.
4. **The restores:**
   - `packages/data/src/profile.ts`: `putProfileIfNone` 1140, `putProfileFromCode` 1170, `putProfileOver` 1188, `restoreSnapshot` 1306 (its transaction is still `STORE.profile` only);
   - `packages/data/src/backup-service.ts` 410-500 (the three callers; their transactions already open `[profile, kv, …]`).
5. `packages/data/src/sync-sources.ts` line 69: `sourceIdentity(source)` (the raw identity string, before the HMAC: use it to tell whether P0 and P1 hold the same source under a local id).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files;
   - `log --oneline -4` shows this handover's commit (`docs: leg 326 handover…`), then `4169126` (the tick) and `24390e5` (the work), all pushed;
   - `origin/main` is `c9577f1`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Settle the restore design** from RELAY 80d3b2. Leg 326's recommendation:
   - **A restore removes nothing elsewhere:** stamp like an edit, then drop the tombstones the write added. An earlier change stays as it was, so what the restore brings back is sent (stamped now) and what other TVs added since stays.
   - **Keep a local id across a restore only where P0 and P1 hold the same thing:** the same `sourceIdentity` for a source, the same name for a list, the same link or origin for a guide. The rest get household ids at the next sync.
   - Record it in ADR §G, and add a §2 call to omar-checklist: "Restoring a backup (or an earlier copy) on one TV brings back what it holds on every TV, but removes nothing from the others."
3. **Build it:**
   - a restore mode for `stampProfileWrite` (an options argument), with the two pure pieces in `sync-state.ts` (a tombstone filter, an ids filter) so mutation can reach them;
   - call it beside each of the four puts;
   - widen `restoreSnapshot` to `[STORE.profile, STORE.kv]`.
   - The backup puts reach kv through `store.transaction`.
4. **Tests:**
   - one per restore (four);
   - a restore makes no tombstone;
   - a changed source under the same id isn't stamped over the household's entry;
   - `readable`'s `null` (a broken document under `putProfileOver`) and "no profile before" (`putProfileIfNone` with a `sync.ids` record): leg 326's mutation list hands these to you.
   - Consider a property: after a restore, no tombstone is newer than the write.
5. **Gates and PR as usual:**
   - mutation list first;
   - the full suite, typecheck, lint, rights-names;
   - `build:tv` (the backup worker will gain ~12 KB: expect ~118 of 150) and `verify:engines`;
   - then the PR routine. Tick and log as usual.
6. **Hand over after 80d3b2:** it ends 80d3 (tick 80d3 and 80d once both parts are done). 80e (the sync worker) follows.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `4169126` (the tick) on `24390e5` (the work), all pushed.
  - The branch lacks main's merge commits; that is harmless. **Don't rebase.**
- **origin/main** is `c9577f1` (PR #348). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` may be up; the development database `lablo` has the `SyncSlot` migration. **Nothing is in production.**
- **Gitignored but present:**
  - `apps/web/.next`: built at `9eb9296`'s sources;
  - `dist/`: built at `24390e5` (this leg's `build:tv`);
  - `artifacts/`: `mut-80d3b1.md`, `mutate80d3b1.py`, `mutate80d3b1-out/`, plus 80d3a's, 80d2b's, 80d2a's, 80d1's, 80c's and 80b2's files.
- **Nothing is running.**

## Verified vs not
- **Verified at `24390e5`:**
  - the full suite twice (512 files, 14,939 tests), typecheck, lint (repo-wide), rights-names;
  - `build:tv`: workers query 131.2, ingest 120.1, relay 126.5, backup 105.9 of 150; main.js 496.9 unchanged; no profile/sync cycle warning;
  - `verify:engines`: all 13 runs as expected on Chromium 68;
  - mutation 41/41, each kill checked against its intended test;
  - the `touchedSections` property soaked once at 10,000 runs;
  - CI on PR #348: 9 passed, `relay` skipped by its path filter.
- **Not run this leg:** `test:web`, `e2e:web` (no web code changed; CI ran its jobs).
- **Migrations and deploys:** none this leg. `20261205090000_sync_slot` is still on the development database only. Definition of Done items 3-4 are N/A until step 34.
- **The Samsung smoke** is next due at leg 330, only if the TV answers by itself.

## Gotchas and lessons
**This leg (326)** (also in memory `iptv-data-layer-test-gotchas` leg 326, and `iptv-tv-bundle-polyfills` leg 326):
- **The import cycle:** profile.ts → `sync-write` → `sync-state` → `sync-sections` (and `sync-sources`) → profile.
  - Only functions may cross it at load time. A top-level const in a sync module that reads a profile.ts binding is a TDZ error (in Rollup and in vitest).
  - Caps a sync module reads at load go in `profile-caps.ts`.
  - Don't add another module to the cycle without extending `isProfileSyncCycle` on purpose.
- **`touchedSections` compares fields by object identity:**
  - Edits spread the document, so their untouched fields keep their objects.
  - A writer handed a whole document (`saveProfile`, a migration, every restore) stamps all seven sections. That is expected.
- **A test's `SyncIds` must match the profile's lists and guides,** or `idsIn` prunes them (`IDS0` in `sync-write.test.ts`).
- **A "nothing in kv changes" test must change a register too:** a mutant that stamps with an empty id map changes no item.
- **A property whose random edit can hit a short-circuit** (a `sources` field touches every section) tests little in the rare cases. Pin the short-circuit with a unit test and keep it out of the property (t08 survived until that fix).
- **Measure a worker before wiring a module into it:**
  - a temp `packages/data/src/zz-*.worker.ts` that imports the worker and assigns the new exports to `self`;
  - a temp test that calls `bundleIife` + `checkBudget` on it;
  - delete both afterwards.
- **The mutation script** takes a test command per mutant (`m(name, pairs, src, test)`), with a control per tested file. Reuse `artifacts/mutate80d3b1.py`'s shape.

**Still true from earlier legs** (full lists: `git show 8c933ac:HANDOVER.md`, `git show 55079c1:HANDOVER.md`, `git show 52ef390:HANDOVER.md`):
- **Worker-friendly code in the sync modules:**
  - no `.split(`, `Map`, `Set`, `new RegExp` or `parseContentKey`; cut keys with `indexOf` and `slice`;
  - own-property reads (`own`, `put`, `table()`);
  - object spread is fine; object REST isn't (Babel helper).
- **The seven-section fast-check profile lives in `sync-test-support.ts`:** import it, never copy it.
- **`nextSourceId` is one past the highest id LEFT:** a stored id map must be pruned to the profile (`idsIn`).
- **For 80e:**
  - a 401 means the seat is gone; `conflict` with `rev` 0 means the slot was swept; 413 refuses the whole push;
  - `clampStamps` before the merge, `pruneTombstones` before the push; check `v` before `mergeSection`;
  - after a push while edits kept coming, keep the changes made after the pushed `local` and apply `localDoc(merged, those changes)`;
  - run `syncIds`, then stamp again with the new ids (new sources' items appear then). The sync worker writes the states itself: it needs no `stampProfileWrite`, but an apply (80f) goes through a profile writer and so stamps.
- **For 80f:** apply `sources`, then `fav`, then `recent`; an apply re-reads the profile in its own transaction and removes catalogs of sources the `sources` apply dropped.
- **fast-check takes a new seed every run:** soak new properties once:
  - copy the test file;
  - Edit `numRuns: 300` to `10000` with `replace_all`;
  - run it with `-t "<name>" --testTimeout=580000`;
  - delete the copy.
- **`noUncheckedIndexedAccess`:** write `for…of` and own-property lookups; run `npx tsc --noEmit -p packages/data/tsconfig.json` right after the first green test run.
- **Never import `playwright.web.config.ts` in a unit test.** Never edit `apps/relay/wrangler.e2e.json`, TV sources or web sources while an e2e runs.
- **Test credentials live in the mock fixture only** (CLAUDE.md). Test hosts: `*.test` names or TEST-NET addresses.
- **`.github/scripts/changes.mjs` is SHARED:** a PR that touches it runs every CI job.
- **The next API-only e2e front block is 10.238.x.**
- **Mutation:**
  - write the list first, with a passing control per page;
  - pages of about 15–20 in the foreground (~2 s a mutant);
  - check each kill's test (`artifacts/mutate*-out/*.txt`);
  - a reaped run leaves its mutant in place.
- **Editing:**
  - Edit and Write only (never a heredoc or inline script to change a file, not even to write a patch script);
  - commit messages through `git commit -F` with a job-tmp file;
  - absolute paths;
  - foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **CI:**
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each;
  - a data PR runs all 10 checks (~25 minutes);
  - poll with `$CLAUDE_JOB_DIR/tmp/poll.sh <pr> 480` (write it again with Write: loop while the output is `*pending*`, empty or an error line; stop on `*=*`; keep each call under 600 s);
  - `rerun --failed` works only after the whole run ends.
- **The secrets scan's only hit** is the Samsung's hotspot address in old handovers, already on main (`git log origin/main -S"<value>"`): no new exposure.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, check `git diff --cached --name-only`, run the rights-names test after `git add`.
- **PR routine:**
  1. the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`);
  2. flip public with the exact command alone in its Bash call, then wait 25 s;
  3. push, then `gh pr create`;
  4. wait 30 s, confirm 10 checks (6 for docs only; `skipping` counts);
  5. merge on green (merge commit, branch kept);
  6. flip private, alone in its Bash call.
- **Publish-safe repo:**
  - no secrets, no personal data;
  - no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks;
  - no rights-holder names (invented samples: Cedar, Falcon, Lumen, Oasis);
  - no vendor SDKs or their test keys;
  - never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **TVs:** 79f and 80i wait (option C). The next Samsung smoke is at leg 330, only if the TV answers by itself; never ask Omar to act at a TV.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added no call (80d3b2 will add the restore call to §2). Still waiting:
- §2's calls (including the two 79d3 defaults and the "80" defaults);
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
