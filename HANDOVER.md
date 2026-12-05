# Lablo IPTV: relay leg 326 opening prompt (written by leg 325, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-324** did every step up to 80d2. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 325 (this one): split 80d3 into 80d3a (pure) and 80d3b (the writers), and did 80d3a.** PR #347, merged as `7797a12` (10/10 on the first run).
- **What 80d3a added** (all in `packages/data/src`, still imported by nothing):
  - `sync-state.ts` (373 lines):
    - the records: `syncSectionKey(section)` = `sync.<section>` holding `SectionState {base: SyncDoc | null, changes: SyncChanges}` (the changes are a partial document: changed items with fields and `t`, tombstones, changed registers); `SYNC_IDS_KEY` = `sync.ids` holding `SyncIdsRecord {ids, offset}` (household time less this TV's clock); `NO_CHANGES`; `SYNC_STATE_SECTIONS` (`sources` first);
    - validators `syncDocOf(value, section)`, `sectionStateOf(value, section)`, `syncIdsRecordOf(value)`: a malformed record reads as `null` (none: the next sync is a first sync);
    - `localDoc(base, changes)`: the merge's `local`, from kv alone;
    - `firstSyncDoc(section, values)`: items stamped with their own `added`/`updated`/`started` (else 0), registers at the empty profile's value left out, rev 0;
    - `stampSections(states, profile, ids, now)`: each section's values (with its base) against base + changes. A change is stamped `stampAfter(now, the entry it replaces)`; a value back at the base drops its change; a removal is a tombstone only where the base has the item live and `representable` (ids from BEFORE the write); recent never tombstones; a register the base lacks reads as its default; a section with no state or `base: null` is returned as is; an unchanged section comes back as the SAME object;
    - the cascade: a write that tombstones `s:<sid>` also tombstones, in every section, the live entries that name it, that this TV could hold and that the profile no longer has (in practice recent's channels);
    - `idsIn(ids, profile)`: the ids pruned to the profile's sources, lists and guides (`ids` itself when nothing goes).
  - `sync-test-support.ts` (248 lines): the seven-section fast-check profile (`profileArb`, `otherArb`, `profileFor`), `IDS`, `OTHER`, `SECTIONS`, `sent`, and the helpers `fav`, `profile`, `docOf`, `item`, `channel`, `edit`, `MAKKAH`, moved out of `sync-sections.test.ts` (no test changed there).
  - ADR-018 §G "Settled in step 80d3a" (line 135); omar-checklist §2 two reversible calls.
- **Tests:** `sync-state.test.ts` 30 (three properties: a write that changes nothing stamps nothing; base + changes holds the values wherever this TV can hold them, each stamp after the entry it replaces, and a second stamp changes nothing; a removed source leaves no live item naming it). Soaked once at 10,000 runs. Mutation 40/40 (`artifacts/mut-80d3a.md`, `artifacts/mutate80d3a.py`).
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.
- **Next: step 80d3b** (every profile writer stamps, in its own transaction over `profile` and `kv`).

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3859-3880:** 80d3's text, the split, 80d3a's tick with its **"For 80d3b"** notes (the write's order, measuring, restores, ids), and 80d3b's text. The shared 80d rules are at 3810-3834 if you need them.
2. **`packages/data/src/sync-state.ts`:** the header (lines 1-40) and the exports (grep `^export`). Don't re-read the internals unless a test fails.
3. **ADR-018** `docs/adr/ADR-018-sync-across-tvs.md` lines 135-142 ("Settled in step 80d3a") only.
4. **The writers** (read only the write sites):
   - `packages/data/src/profile.ts`: `loadProfile`'s migration write (~1030-1046), `saveProfile` 1057, `writeCurrent` 1078, `updateProfile` 1098, `putProfileIfNone` 1141, `putProfileFromCode` 1171, `putProfileOver` 1189, `restoreSnapshot` 1307. All run `transact(db, STORE.profile, …)` today: they must widen to `[STORE.profile, STORE.kv]`.
   - callers: `query-service.ts` `editProfile` (~1285), `ingest-service.ts` 121, `ingest.ts` ~561, `backup-service.ts` 416-500 (the three restores already open `[profile, kv]`), `check-backup.ts` 192 and 240.
   - `packages/data/src/idb.ts`: `transact`'s signature (a store name or an array).
5. **`test/query-worker-bundle.test.ts`:** the query worker's budget (117.8 of 150 KB before this step).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files;
   - `log --oneline -4` shows this handover's commit (`docs: leg 325 handover…`), then `f704edd` (the tick) and `a002b38` (the work), all pushed;
   - `origin/main` is `7797a12`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Measure first:** build the query worker with `sync-state` imported (it pulls `sync-sections`, `sync-sources`, `sync-refs` and core's `sync-merge`) and read `test/query-worker-bundle.test.ts`'s number. If it doesn't fit 150 KB, decide where the stamping runs (record the choice in ADR §G and RELAY).
3. **Consider splitting 80d3b** if it looks over ~150k tokens of work: e.g. 80d3b1 = a `stampWrite(tx, before, after)` helper in profile.ts plus `updateProfile`/`saveProfile`/`writeCurrent` (with their callers' tests); 80d3b2 = the restores, `restoreSnapshot`, the migration write, and the restore decision below. Write the split into RELAY.md before building.
4. **The write's order** (RELAY's "For 80d3b"): read P0, `sync.ids` and each `sync.<section>` in the same transaction; no `sync.ids` record = the TV isn't syncing: stamp nothing. `ids = idsIn(record.ids, P0)`; P1 = the update; `stampSections(states, P1, ids, Date.now() + record.offset)`; put each state that isn't the same object; put `{ids: idsIn(ids, P1), offset}` when it differs. Read records with `sectionStateOf`/`syncIdsRecordOf`.
5. **Decide in 80d3b:** whether a backup restore over the profile on a joined TV stamps like an edit (it then tombstones what other TVs added since the backup) or resets the sync state to a first sync (base `null`, a union). `restoreSnapshot` should stamp (a rollback after a sync removal is why 80f keeps snapshots). Record it in ADR §G, and in omar-checklist §2 if user-visible.
6. **A test per writer** (the Done-when): fake-indexeddb, a `sync.ids` record and section states seeded in `kv`, then the write, then the stored state's changes. Plus one where there is no `sync.ids` (nothing written to kv).
7. Tests and gates as usual: mutation list first; the full suite, typecheck, lint, rights-names; `build:tv` and `verify:engines` if a TV bundle starts importing the sync modules (the query worker does). Then the PR routine. Tick and log as usual.
8. Hand over after one sub-step unless it was small.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `f704edd` (the tick) on `a002b38` (the work), all pushed.
  - The branch lacks main's merge commits; that is harmless. **Don't rebase.**
- **origin/main** is `7797a12` (PR #347). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` may be up; the development database `lablo` has the `SyncSlot` migration. **Nothing is in production.**
- **Gitignored but present:**
  - `apps/web/.next`: built at `9eb9296`'s sources;
  - `dist/`: built at `0984256` (no TV source changed since);
  - `artifacts/`: `mut-80d3a.md`, `mutate80d3a.py`, `mutate80d3a-out/`, plus 80d2b's, 80d2a's, 80d1's, 80c's and 80b2's files.
- **Nothing is running.**

## Verified vs not
- **Verified at `a002b38`:**
  - the full suite (511 files, 14,923 tests), typecheck, lint (repo-wide), rights-names;
  - mutation 40/40, each kill checked against its intended test;
  - the three properties soaked once at 10,000 runs each;
  - CI 10/10 on PR #347 (9 passed, `relay` skipped by its path filter).
- **Not run this leg:** `build:tv`, `verify:engines`, `test:web`, `e2e:web` (no TV or web code changed; CI ran its jobs).
- **Migrations and deploys:** none this leg. `20261205090000_sync_slot` is still on the development database only. Definition of Done items 3-4 are N/A until step 34.
- **The Samsung smoke (due at leg 325) was skipped:** the PC is on home Wi-Fi (192.168.1.x), and the TV's last address (10.50.231.x, the hotspot) didn't answer. The next one is due at leg 330, only if the TV answers by itself.

## Gotchas and lessons
**This leg (325)** (also in memory `iptv-data-layer-test-gotchas`, leg 325):
- **The seven-section fast-check profile lives in `sync-test-support.ts`:** import it, never copy it.
- **`nextSourceId` is one past the highest id LEFT,** so a removed `s3` comes back as a new source's id: a stored id map must be pruned to the profile (`idsIn`) before a stamp and after it.
- **A register the base lacks reads as its default;** otherwise a default stamped "now" beats a real edit made earlier on another TV.
- **The source cascade skips what the profile still holds** (a show of s2 whose episode is s1's): tombstoning it makes the next write revive it.
- **A property over two random profiles must keep the first's sources present in the second** (`keepSources` in `sync-state.test.ts`), or a removal's cascade breaks "base plus changes equals the values".
- **The poll script must stay under 600 s:** `poll.sh 347 560` overran the Bash cap (45 s waits plus gh latency) and went to the background; 480 fits. Write it again in the job tmp: loop while the output is `*pending*`, empty or an error line; stop on `*=*`.

**Still true from earlier legs** (full lists: `git show 8c933ac:HANDOVER.md`, `git show 55079c1:HANDOVER.md`):
- **Worker-friendly code in the sync modules:** no `.split(`, `Map`, `Set`, `new RegExp` or `parseContentKey`; cut keys with `indexOf` and `slice`; own-property reads (`own`, `put`, `table()`); object spread is fine, object REST isn't (Babel helper).
- **For 80e:** a 401 means the seat is gone; `conflict` with `rev` 0 means the slot was swept; 413 refuses the whole push; `clampStamps` before the merge, `pruneTombstones` before the push; check `v` before `mergeSection`. After a push while edits kept coming, keep the changes made after the pushed `local` (a `rebase` helper) and apply `localDoc(merged, those changes)`, not `merged`, so a concurrent edit isn't overwritten. Run `syncIds` and then `stampSections` again with the new ids (new sources' items appear then).
- **For 80f:** apply `sources`, then `fav`, then `recent`; an apply re-reads the profile in its own transaction; it removes catalogs of sources the `sources` apply dropped.
- **fast-check takes a new seed every run:** soak new properties once (copy the test file, Edit `numRuns: 300` with `replace_all`, run `-t properties --testTimeout=580000`, delete the copy).
- **`noUncheckedIndexedAccess`:** write `for…of` and own-property lookups; run `npx tsc --noEmit -p packages/data/tsconfig.json` right after the first green test run.
- **Never import `playwright.web.config.ts` in a unit test.** Never edit `apps/relay/wrangler.e2e.json`, TV sources or web sources while an e2e runs.
- **Test credentials live in the mock fixture only** (CLAUDE.md). Test hosts: `*.test` names or TEST-NET addresses.
- **A new table with a FK to `Household`:** every web test file that wipes `Household` must delete its rows first.
- **`.github/scripts/changes.mjs` is SHARED:** a PR that touches it runs every CI job.
- **The next API-only e2e front block is 10.238.x.**
- **Mutation:** write the list first, with a passing control per page; pages of about 15 in the foreground (about 2 s a mutant); check each kill's test (`artifacts/mutate*-out/*.txt`); a reaped run leaves its mutant in place (check with `grep -c "A control"` and a green run).
- **Editing:** Edit and Write only (never a heredoc or inline script to change a file; a line-range move goes in a Python script file run with `-I -X utf8`); commit messages through `git commit -F` (a job-tmp file or `- <<'EOF'`); absolute paths; foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **CI:** caps web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each; a data-only PR still runs all 10 checks (about 20-30 minutes); `rerun --failed` works only after the whole run ends.
- **The secrets scan's only hit** is 192.168.1.x, in an old handover's note, already on main (`git log origin/main -S"<value>"`): no new exposure.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, check `git diff --cached --name-only`, run the rights-names test after `git add`.
- **PR routine:**
  1. the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`);
  2. flip public with the exact command alone in its Bash call, then wait 25 s;
  3. push, then `gh pr create`;
  4. wait 30 s, confirm 10 checks (6 for docs only; `skipping` counts);
  5. merge on green (merge commit, branch kept);
  6. flip private, alone in its Bash call.
- **Publish-safe repo:** no secrets; no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks; no personal data; no rights-holder names (invented samples: Cedar, Falcon, Lumen, Oasis); no vendor SDKs or their test keys. Never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **TVs:** 79f and 80i wait (option C). The next Samsung smoke is at leg 330, only if the TV answers by itself; never ask Omar to act at a TV.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added two reversible calls to §2's "80" list:
- removing a source on one TV also clears, on every TV, what was saved for it (favourites, places, recently watched channels…); adding the same account again later starts fresh;
- a TV that changes a setting and changes it back before it next syncs sends nothing (the other TVs keep what they have).

Still waiting:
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
