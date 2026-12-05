# Lablo IPTV: relay leg 325 opening prompt (written by leg 324, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-323** did every step up to 80d2a. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 324 (this one): 80d2b is done, so 80d2 is ticked.** PR #346, merged as `3a1515a` (10/10 on the first run).
- **What 80d2b added** (all in `packages/data/src`, still imported by nothing):
  - `sync-sources.ts` (348 lines):
    - `sourceIdentity(source)`: an Xtream server with its scheme and host lower-cased, a newline, the user; an M3U link; `file` + newline + a file's name; `null` without a login;
    - `syncIds(profile, previous, makers, {household, joined})`: an id a source, guide or list had wins; a new source gets `makers.sourceSid(identity)`, a guide `makers.guideSid(link)`; one without its login takes the ONE live household `s:` entry of the same type, server and name (a guide: the same origin) that no local source has; a list takes the merge's `joined` lid unless another list here has it; new lists get `makers.listId()`. Never one household id twice;
    - the `sources` section: `s:<sid>` (`type`, `name`, `server`, plus `user`/`password` or `url`), `u:<guide sid>` (`origin`, `url`, `offsetMinutes`), `z:<guide ref>` (`minutes`). Logins and links only from a TV whose `backupLogins !== false`. A TV with them off sends the base's login part (or its server alone) and an apply keeps its own login, taking the household's only where it has none. A TV with them on takes the household's, and fills in its own where the entry has none (the one apply that reads as an edit);
    - an apply REMOVES a source or guide this TV maps that the household no longer has (`removeSourceFromProfile`, `applyProfileEdit` guide `remove`) and returns ids pruned to what the profile has.
  - `sync-refs.ts` (115 lines): `SyncIds`, `SectionValues`, `own`, `put`, `table`, `invert`, `swapSource`, `after`, `householdKey`/`localKey`, `householdGuide`/`localGuide`, `liveItems`, moved out of `sync-sections.ts` (now 801 lines). `sync-sections.ts` re-exports all of it plus `sourceIdentity`, `syncIds`, `SyncIdMakers`, `SyncIdsOptions`; `SectionName` has all seven sections.
  - ADR-018 §A and §G "Settled in step 80d2b"; omar-checklist §2 gained two reversible calls.
- **Tests:** `sync-sources.test.ts` 24 examples; `sync-sections.test.ts` 62, whose three properties now run over all seven sections with `sources` FIRST (`profileFor(types)` gives each TV's source of a household id the same type; `filledIn` is the property's one exception). Mutation 69/69 (`artifacts/mut-80d2b.md`, `artifacts/mutate80d2b.py`).
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.
- **Next: step 80d3** (the base and the changes in `kv`, stamped in every profile writer).

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3810-3864:** 80d's shared rules (3810-3834, including "For 80d3" at 3824), 80d2b's tick with its "For 80d3" and "For 80f" notes (3851-3858), 80d3's text (3859-3863).
2. **ADR-018** `docs/adr/ADR-018-sync-across-tvs.md` §E (the document shape) and §G (line ~100 to the end of "Settled in step 80d2b"): what the sync state holds, household time, the first sync's stamps.
3. **`packages/core/src/sync-merge.ts`**: the exports only (`SyncDoc`, `SyncItem`, `stampAfter`, `clampStamps`, `pruneTombstones`, `canonicalJson`); grep `^export`.
4. **The profile writers:** grep `putProfile|saveProfile\(|updateProfile\(|putProfileOver|putProfileFromCode|putProfileIfNone|restoreSnapshot\(` in `packages/data/src/*.ts` (non-test). They live in `profile.ts` (`saveProfile` line 1057, `updateProfile` 1098, `putProfileIfNone` 1141, `putProfileFromCode` 1171, `putProfileOver` 1189, `restoreSnapshot` 1307), `query-service.ts`, `ingest-service.ts`, `ingest.ts`, `backup-service.ts`, `check-backup.ts`. Read only the write sites.
5. `sync-sections.ts` lines 1-140 (header, `SECTION_LAYOUTS`, `representable`, `sectionValues`, `applySection`) if the diff needs them.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files;
   - `log --oneline -4` shows this handover's commit (`docs: leg 324 handover…`), then `ee440e3` (the tick) and `921dfd8` (the work), all pushed;
   - `origin/main` is `3a1515a`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Size 80d3 first, and split it in RELAY.md before building** (80d2 took two legs for less). A likely split:
   - **80d3a, pure:** the sync state's records (one per section, plus one for the ids and the clock), the diff of `sectionValues` against the base and the stamps (`stampAfter`; a removal is a tombstone only where `representable`; a first sync stamps the profile's own times, registers at their default left out; recent never tombstones). Property tests.
   - **80d3b, wiring:** stamping in each profile write's own transaction, every writer listed above, a test per writer. Measure the query worker first (117.8 of 150 KB, `test/query-worker-bundle.test.ts`) with sync-sections, sync-sources, sync-refs and `stampAfter`, to decide where the diff runs.
3. **Decide inside 80d3a** (and record it in ADR §G, plus omar-checklist §2 if it's a user-visible call): whether a source's tombstone also tombstones the household's items naming its `sid` in every section ("a source added later starts fresh", Omar 2026-11-25). RELAY line ~3854 has the trade-off.
4. Tests and gates as usual: write the mutation list first; soak new properties once at 10,000 runs; the full suite, typecheck, lint, rights-names; `build:tv` and `verify:engines` only if a TV bundle starts importing the sync modules. Then the PR routine. Tick and log as usual.
5. Hand over after one sub-step unless it was small.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `ee440e3` (the tick) on `921dfd8` (the work), all pushed.
  - The branch lacks main's merge commits; that is harmless. **Don't rebase.**
- **origin/main** is `3a1515a` (PR #346). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` may be up; the development database `lablo` has the `SyncSlot` migration. **Nothing is in production.**
- **Gitignored but present:**
  - `apps/web/.next`: built at `9eb9296`'s sources;
  - `dist/`: built at `0984256` (no TV source changed since);
  - `artifacts/`: `mut-80d2b.md`, `mutate80d2b.py`, `mutate80d2b-out/`, plus 80d2a's, 80d1's, 80c's and 80b2's files.
- **Nothing is running.**

## Verified vs not
- **Verified at `921dfd8`:**
  - the full suite (510 files, 14,893 tests), typecheck, lint (repo-wide), rights-names;
  - mutation 69/69, each kill checked against its intended assertion;
  - the three properties soaked once at 10,000 runs each;
  - CI 10/10 on PR #346.
- **Not run this leg:** `build:tv`, `verify:engines`, `test:web`, `e2e:web` (no TV or web code changed; CI ran its jobs).
- **Migrations and deploys:** none this leg. `20261205090000_sync_slot` is still on the development database only. Definition of Done items 3-4 are N/A until step 34.
- **The Samsung smoke is due at leg 325 (you)**, only if the TV answers by itself (memories `iptv-samsung-tv`, `iptv-tv-autonomous-muted`). Never ask Omar to act at a TV; mute after launch.

## Gotchas and lessons
**This leg (324)** (also in memory `iptv-data-layer-test-gotchas`, leg 324):
- **A hand-built `SyncIds` that gives one household id to two local ids maps only the first** (`invert` order). A test that added `s5: SC` while `s3: SC` existed silently skipped s5. Give each test source a fresh sid.
- **The properties' generator must give a source of one household id the same type on both TVs** (`profileFor(types)`), or the third property reports an impossible case.
- **A mutant that leaves an emptied record stale survived the examples**, because `{ ...profile }` already carried the old field. Test the case where every entry goes.
- **`applySection('sources')` removes and prunes ids:** any loop over the sections runs `sources` first, and 80d3 must stamp with the ids from BEFORE a write (a pruned id makes a removed source's entry pending, never tombstoned).
- **A soak copy:** `cp` the test file, Read one line of the copy, Edit `numRuns: 300` with `replace_all`, run `-t properties --testTimeout=580000`, delete the copy.
- **The CI poll** (`poll.sh` in the job tmp; write it again): loop while the output is `*pending*`, empty, or an error line (`*rror*`, `*connecting*`); stop on `*=*`. It ran clean this time.

**Still true from earlier legs** (full lists: `git show 8c933ac:HANDOVER.md`, `git show 55079c1:HANDOVER.md`):
- **Worker-friendly code in the sync modules:** no `.split(`, `Map`, `Set`, `new RegExp` or `parseContentKey`; cut keys with `indexOf` and `slice`; own-property reads (`own`, `put`, `table()`); object spread of the profile is fine.
- **Registers need no `representable`:** a register absent from the values counts as unchanged.
- **For 80f:** apply `sources`, then `fav`, then `recent`; an apply re-reads the profile in its own transaction; it removes catalogs of sources the `sources` apply dropped.
- **fast-check takes a new seed every run:** soak new properties once.
- **`noUncheckedIndexedAccess`:** write `for…of` and own-property lookups; run `npx tsc --noEmit -p packages/data/tsconfig.json` right after the first green test run.
- **For 80e:** a 401 means the seat is gone; `conflict` with `rev` 0 means the slot was swept; 413 refuses the whole push; `clampStamps` before the merge, `pruneTombstones` before the push; check `v` before `mergeSection`.
- **Never import `playwright.web.config.ts` in a unit test.** Never edit `apps/relay/wrangler.e2e.json`, TV sources or web sources while an e2e runs.
- **Test credentials live in the mock fixture only** (CLAUDE.md). Test hosts: `*.test` names or TEST-NET addresses.
- **A new table with a FK to `Household`:** every web test file that wipes `Household` must delete its rows first.
- **`.github/scripts/changes.mjs` is SHARED:** a PR that touches it runs every CI job.
- **The next API-only e2e front block is 10.238.x.**
- **Mutation:** write the list first, with a passing control per page; pages of about 15 in the foreground (about 2 s a mutant); check each kill's assertion (`artifacts/mutate*-out/*.txt`); a reaped run leaves its mutant in place (check with `grep -c "A control"` and a green run).
- **Editing:** Edit and Write only (never a heredoc or inline script to change a file); commit messages through `git commit -F` (a job-tmp file or `- <<'EOF'`); absolute paths; Python needs `-I -X utf8`; foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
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
- **TVs:** 79f and 80i wait (option C). The Samsung smoke is due this leg (325), only if the TV answers by itself.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added two reversible calls to §2's "80" list:
- a TV with "Include logins and links" off keeps its own passwords, and takes another TV's only for a source it has none for;
- a source restored without its login is matched on other TVs by type, server and name only when exactly one source there matches.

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
