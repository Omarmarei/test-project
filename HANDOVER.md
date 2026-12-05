# Lablo IPTV: relay leg 328 opening prompt (written by leg 327, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-326** did every step up to 80d3b1. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 327 (this one): did 80d3b2 (the restores stamp), which ends 80d3b, 80d3 and 80d (all ticked).** PR #349, merged as `679014a` (9 passed, `relay` skipped, first run).
- **What 80d3b2 added** (`packages/data/src`):
  - The four restores call `stampProfileWrite(tx, before, after, now, { restore: true })` beside their put, only once they know they put: `putProfileIfNone`, `putProfileFromCode`, `putProfileOver` (their backup-service transactions already opened kv) and `restoreSnapshot` (now `[STORE.profile, STORE.kv]`). `profile.ts` holds `const RESTORE: StampOptions = { restore: true }`.
  - `sync-state.ts` `withoutNewTombstones(states, stamped)`: a restore is stamped as an edit, then each tombstone it added goes back to the change it replaced, else to the base. A section left as it was comes back as the same object. So a restore removes nothing elsewhere.
  - `sync-sources.ts` `restoredIds(ids, before, after)`: a local id stays only where both profiles hold the same source (`sourceIdentity`), guide (link) or list (name). One without its login or link on either side goes too, for the next sync's `syncIds` to match against the household's document.
  - Docs: ADR-018 §G "Settled in step 80d3b2" (line 150); omar-checklist §2 gained the restore call; RELAY 80d3b2's tick has **"For 80e onwards"** notes.
- **Tests:** `sync-write.test.ts` +8, `withoutNewTombstones` 4 (a property, soaked at 10,000), `restoredIds` 5. Mutation 40/40 (`artifacts/mut-80d3b2.md`, `artifacts/mutate80d3b2.py`).
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.
- **Next: step 80e (the sync worker).**

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3897-3899** (80e), and the **"For 80e onwards"** notes in 80d3b2's tick (lines 3889-3892), and the earlier "For 80e" notes at line 3806 (80b2's) and in 80b2's tick (line 3796).
2. **ADR-018** (`docs/adr/ADR-018-sync-across-tvs.md`): §C 52-56 (a seated TV only), §D 57-73 (the server), §E 74-82 (the documents), §G's loop and apply 157-160, §H 161-165 (backup, joining, leaving).
3. **The wire and the pieces it uses:**
   - `packages/protocol/src/sync.ts` (97 lines: the pull and push schemas; it imports zod: see Gotchas);
   - `packages/crypto/src/sync.ts` (119 lines: slots, section keys, the id key);
   - `packages/core/src/sync-merge.ts`: exports only (`mergeSection` 188, `stampAfter` 427, `clampStamps` 436, `pruneTombstones` 463);
   - `apps/web/src/server/sync.ts` (342 lines): the routes' answers (401, `conflict`, 413) only.
4. **The model to copy:** `apps/tv/src/backup/backup-schedule.ts` (295) and `backup-start.ts` (290) for main's schedule; `packages/data/src/backup.worker.ts` (16) and `backup-service.ts`'s header (lines 1-78) for a worker service.
5. **The TV state it reads and writes:** `packages/data/src/sync-state.ts` (exports: `SYNC_IDS_KEY`, `syncSectionKey`, `sectionStateOf`, `syncIdsRecordOf`, `localDoc`, `firstSyncDoc`, `stampSections`, `idsIn`) and `sync-write.ts` (91 lines).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files;
   - `log --oneline -4` shows this handover's commit (`docs: leg 327 handover…`), then `611309f` (the tick) and `dfe535f` (the work), all pushed;
   - `origin/main` is `679014a`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Measure before building 80e.** Two budgets are tight:
   - **main.js is 496.9 of 500 KB** (Tizen): main's schedule has about 3 KB of room. Keep it to a thin starter like `backup-start.ts`, and put the logic in the worker.
   - **A new `sync.worker.ts` has 150 KB.** It needs crypto (HMAC, the section cipher), the merge, `sync-state`, `sync-sources` (`syncIds`) and the wire. Measure it with a temp `zz-*.worker.ts` and a temp `bundleIife` + `checkBudget` test before wiring it (memory iptv-tv-bundle-polyfills).
3. **Then split 80e**, most likely into:
   - **80e1:** the sync service in the worker. It pulls, merges, pushes and writes the states, and is testable in Node against a fake API.
   - **80e2:** main's schedule and the worker's wiring.
   - Each part needs its own `Done when:` in RELAY. Write the split into RELAY before you start building.
4. **Build the first part.** Follow the rules in 80e's text and in the earlier legs' "For 80e" notes (repeated under Gotchas below).
5. **Gates and PR as usual:**
   - mutation list first;
   - the full suite, typecheck, lint, rights-names;
   - `build:tv` and `verify:engines`;
   - then the PR routine. Tick and log as usual.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `611309f` (the tick) on `dfe535f` (the work), all pushed.
  - The branch lacks main's merge commits; that is harmless. **Don't rebase.**
- **origin/main** is `679014a` (PR #349). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` may be up; the development database `lablo` has the `SyncSlot` migration. **Nothing is in production.**
- **Gitignored but present:**
  - `apps/web/.next`: built at `9eb9296`'s sources;
  - `dist/`: built at `dfe535f` (this leg's `build:tv`);
  - `artifacts/`: `mut-80d3b2.md`, `mutate80d3b2.py`, `mutate80d3b2-out/`, plus the earlier steps' files.
- **Nothing is running.**

## Verified vs not
- **Verified at `dfe535f`:**
  - the full suite (512 files, 14,956 tests), typecheck (repo-wide), lint, rights-names;
  - `build:tv`: workers backup 127.1, query 132.8, relay 126.5, ingest 121.7 of 150; main.js 496.9 unchanged;
  - `verify:engines`: all 13 runs as expected on Chromium 68 (the backup and code restores pass through the new stamp);
  - mutation 40/40, each kill checked against its intended test;
  - the restore property soaked once at 10,000 runs;
  - CI on PR #349: 9 passed, `relay` skipped by its path filter.
- **Not run this leg:** `test:web`, `e2e:web` (no web code changed; CI ran its jobs).
- **Migrations and deploys:** none this leg. `20261205090000_sync_slot` is still on the development database only. Definition of Done items 3-4 are N/A until step 34.
- **The Samsung smoke** is next due at leg 330, only if the TV answers by itself.

## Gotchas and lessons
**This leg (327)** (also in memory `iptv-data-layer-test-gotchas` leg 327, and `iptv-tv-bundle-polyfills` leg 327):
- **A function that gains a kv stamp breaks callers that open profile-only transactions:** tests among them (`tx.objectStore(STORE.kv)` throws NotFoundError). Grep the tests for the function first.
- **"Stamp only once it knows it puts":** pin that order with a refusal test that dumps kv before and after. Success-path tests miss a stamp moved above the check.
- **Vitest's `toEqual` ignores `undefined` properties:** a mutant that puts `undefined` into a record is caught only by `toBe` or a key count.
- **A worker's growth can't be estimated from another worker's:** the backup worker grew 21 KB (leg 326 guessed ~12) because it had none of the shared sync modules. Measure.
- **Writing the mutation list can expose redundant code:** fix the code rather than listing an equivalent mutant.

**For 80e, from earlier legs** (RELAY's "For 80e" notes):
- a 401 means the seat is gone (forget the state); `conflict` with `rev` 0 means the slot was swept; 413 refuses the whole push;
- `clampStamps` before the merge, `pruneTombstones` before the push; check `v` before `mergeSection`;
- after a push while edits kept coming, keep the changes made after the pushed `local` and apply `localDoc(merged, those changes)`;
- run `syncIds`, then stamp again with the new ids (new sources' items appear then; this also sends what a restore brought back for the ids `restoredIds` dropped);
- the sync worker writes the states itself: it needs no `stampProfileWrite`, but an apply (80f) goes through a profile writer and so stamps;
- a wiped TV has no `sync.ids`, so its restore stamps nothing and its first sync is a first sync (80g);
- `restoreSnapshot` has no app caller yet: a rollback wired into the page later would pull the sync modules into main.js.

**Still true from earlier legs** (full lists: `git show 124fa57:HANDOVER.md`, `git show 52ef390:HANDOVER.md`, `git show 8c933ac:HANDOVER.md`):
- **The import cycle:** profile.ts → `sync-write` → `sync-state` / `sync-sources` → profile.
  - Only functions may cross it at load time. Caps a sync module reads at load go in `profile-caps.ts`.
  - `isProfileSyncCycle` (tools/build/src/bundle.ts) quiets only cycles made of `profile.ts` and `sync-*.ts`; a new module in the cycle warns.
- **zod:** the protocol index pulls zod into a worker. Use schema-free subpaths where you can; zod/mini needs DEPENDENCY_POLYFILLS (memory `iptv-zod-protocol-gotchas`). zod's own cycle prints warnings in `build:tv` (pre-existing, harmless).
- **Worker-friendly code in the sync modules:**
  - no `.split(`, `Map`, `Set`, `new RegExp` or `parseContentKey`; cut keys with `indexOf` and `slice`;
  - own-property reads (`own`, `put`, `table()`);
  - object spread is fine; object REST isn't (Babel helper).
- **The seven-section fast-check profile lives in `sync-test-support.ts`:** import it, never copy it.
- **A test's `SyncIds` must match the profile's lists and guides,** or `idsIn` prunes them (`IDS0` in `sync-write.test.ts`).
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
  - pages of about 15-26 in the foreground (~2 s a mutant);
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
  - poll with `$CLAUDE_JOB_DIR/tmp/poll.sh <pr> 560` (write it again with Write: loop while the output is `*pending*`, empty or an error line; stop on `*=*`; keep each call under 600 s);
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
All in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added one call to §2 (a restore brings back what it holds on every TV but removes nothing from the others). Still waiting:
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
