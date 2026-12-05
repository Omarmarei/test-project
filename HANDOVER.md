# Lablo IPTV: relay leg 331 opening prompt (written by leg 330, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-329** did every step up to 80d, plus most of 80e1a. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 330 (this one): 80e1a is done and merged** (PR #350 as `835cfc7`, CI 10/10). The tick and log row are `0d4f3a4`.
  - The background leg lost its network again at 14:59 and stopped without a report. The PC did not reboot (it has been up since 00:03); Omar said "continue" in the tab.
  - The five new properties were soaked once at 10,000 runs: all green.
  - ADR-018 §G "Settled in step 80e1a" (`0fc39b4`).
  - Gates: the full suite (514 files, 15,007 tests), typecheck, lint, rights-names and `build:tv` (sizes unchanged).
  - The Samsung smoke was skipped: the PC is on the home network and the TV at its hotspot address didn't answer.
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.
- **Next: 80e1b**, the sync service and the sync worker.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3897-3951:** 80e, the split and what 80e takes from 80f (line 3901), 80e1a's notes (3902-3928, skim), then **80e1b (line 3929)** and 80e2 (line 3948).
2. **`docs/adr/ADR-018-sync-across-tvs.md` lines 150-166:** the 80d3b2 and 80e1a "Settled" blocks, then "The loop (step 80e)" (line 165).
3. **`packages/data/src/sync-run.ts`:** the header (lines 1-38), then the exports `haveOf` (133), `remoteOf` (144), `RunPlan`/`planRun` (154/167), `SectionRun`/`Settled`/`settle` (189/201/235).
4. **`packages/data/src/sync-api.ts`:** `SyncProof` (33), `SyncAnswer`/`SyncFailure` (51/54), `PushSlot` (57), `SyncApi` (164).
5. **The models:** `packages/data/src/backup-service.ts` and `backup.worker.ts` (handlers, `openDb`, transport, clock), and `backup-service.test.ts` (the fake API).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean, apart from this handover's commit already in;
   - `log --oneline -3` shows `docs: leg 330 handover…`, then `0d4f3a4`, then `0fc39b4`. All pushed;
   - `origin/main` is `835cfc7`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **80e1b** as RELAY line 3929 describes it:
   - `sync-service.ts` (`syncHandlers({openDb, transport, clock})` serving `run({base})`);
   - `sync.worker.ts`, added to the TV build's worker list within the 150 KB budget;
   - the Node tests listed there (two TVs' first syncs make a union, an edit reaches the other TV, an edit during a run is kept, conflicts, a swept slot, a 401, an unreadable slot, a higher `v`).
   - The step is large: if the context check comes, make a mid-step stop (memory relay-leg-context-budget).
3. **Mutation**, then the gates: the full suite, typecheck, lint, rights-names after `git add`, `build:tv` (the new worker's size), `verify:engines` (a new worker runs on Chromium 68).
4. **The PR routine** (below); on green, merge, tick 80e1b, add a log row, commit, hand over (80e2 is next).

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `0d4f3a4` on `0fc39b4` on `202284b`. All pushed. Clean.
- **origin/main** is `835cfc7` (PR #350). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` may be up; the development database `lablo` has the `SyncSlot` migration. **Nothing is in production.**
- **Gitignored but present:**
  - `apps/web/.next` (built at `9eb9296`'s sources);
  - `dist/` (built at `0fc39b4` by this leg's `build:tv`);
  - `artifacts/` (`mut-80e1a.md`, `mutate80e1a.py` (a model for 80e1b's mutation script), and earlier steps' files).
- **Nothing is running.**

## Verified vs not
- **Verified at `0fc39b4`:**
  - the full suite (514 files, 15,007 tests, 14 skipped);
  - typecheck (repo-wide) and lint;
  - rights-names 6/6;
  - `build:tv`: main.js 496.9 of 500 KB (Tizen), settings.js 190.7 of 200; workers: query 132.8, backup 127.1, relay 126.5, ingest 121.7, licence 120.4 of 150;
  - CI on PR #350: 10/10 (9 passed, `relay` skipped).
- **Not run:** `verify:engines` (no TV bundle changed).
- **Migrations and deploys:** none. `20261205090000_sync_slot` is still on the development database only. Definition of Done items 3-4 are N/A until step 34.
- **The Samsung smoke:** next due at leg 335, only if the TV answers by itself. Never ask Omar to act at a TV.

## Gotchas and lessons
**This leg (330):**
- **A network drop stops a background leg with no report** (legs 329 and 330, memory `relay-network-drop`). Omar called it a reboot; check `LastBootUpTime` before saying so. The dropped leg can leave files in the worktree (leg 330 left two soak copies).
- **The 10,000-run soak takes about 60 s** for `sync-run`'s four properties (6.8 s, 14.5 s, 27.3 s, 11.4 s); the API's verdict property takes under a second.

**For 80e1b, from the design so far:**
- `planRun(profile, states, ids, remotes, make, now)`:
  - `remotes` comes from `remoteOf` per slot; `ids` is `{sources:{},lists:{},guides:{}}` at a first sync;
  - the pull's `have` comes from `haveOf(states, keys.slots)`.
- **The push:** seal `merged.push` with `sealDoc` (`null` means too large). A `stored` slot's run is `{local, doc: push, joined}`; a section with no push is `{local, doc: merged.doc, joined}`. A conflict pulls again: 3 tries.
- **The commit:** `settle(profileAtCommit, runs, plan.ids, makers, now)` runs inside the commit transaction, on the profile read there. Put its profile, its states, and `{ids, offset}`.
- **The proof:**
  - `licenceKeys(master)` (`packages/crypto/src/licence.ts:34`): the master comes from kv `licence.master`. `readKeptMaster` is private in `licence-service.ts:381`: move it to a small module like `household-record.ts`;
  - `householdKeys(hk)` (`packages/crypto/src/household.ts:66`): kv `licence.household`, `readHousehold` (`household-record.ts:30`).
- **`expectAfterBase`** (in `sync-run.test.ts`) checks that each change is stamped after the base entry it replaces. Use it in the service tests.
- **Two-TV simulations** need a TV whose clock is behind the household's entry, a register edit and a pruned tombstone, and an edit during a run equal to the household's (leg 329's notes in memory `iptv-data-layer-test-gotchas`).
- **80f's known gap:** this TV and the household adding the same source in one run. The apply matches by identity (r40's test shows one id per household id); 80f's catalog load should still be checked for it.

**For 80e, from earlier legs** (RELAY's "For 80e" notes):
- a 401 means the seat is gone (forget the state); `conflict` with `rev` 0 means the slot was swept; 413 refuses the whole push;
- `clampStamps` before the merge, `pruneTombstones` before the push (both in `localOf` and `mergeOne`); check `v` before `mergeSection` (`openSlot`'s `newer`);
- a wiped TV has no `sync.ids`, so its restore stamps nothing and its first sync is a first sync (80g);
- `restoreSnapshot` has no app caller yet: a rollback wired into the page later would pull the sync modules into main.js.

**Still true from earlier legs** (full lists: `git show d8fafec:HANDOVER.md`, `git show 124fa57:HANDOVER.md`):
- **No zod in the sync worker** (124.9 → 154.7 of 150 KB). `sync-api.ts` mirrors the wire by hand.
- **`profileArb` breaks the profile's rule** (favourites no list holds, channels naming a missing list). Normalise before comparing values across an apply: move `favourites`, `favouriteLists` and `channels` together, pass through `sent()`, keep only favourites a list holds.
- **Replay a counterexample:** cut the `Counterexample:` JSON to a job-tmp file and read it from a temp `zz-debug.test.ts` through an env var. Delete it after.
- **The import cycle:** profile.ts → `sync-write` → `sync-state` / `sync-sources` → profile.
  - Only functions may cross it at load time. Caps a sync module reads at load go in `profile-caps.ts`.
  - `sync-run.ts` and `sync-api.ts` aren't in the cycle.
- **Worker-friendly code in the sync modules:**
  - no `.split(`, `Map` or `Set`; no `new RegExp` (regex literals are fine);
  - own-property reads (`own`, `put`);
  - object spread is fine; object rest isn't.
- **A new worker:** probe its polyfills (memory `iptv-tv-bundle-polyfills`); it joins the TV build's worker list; `verify:engines` needs `pnpm build:tv` first (memory `iptv-old-engine-walk`).
- **The seven-section fast-check profile lives in `sync-test-support.ts`:** import it, never copy it.
- **A test's `SyncIds` must match the profile's lists and guides,** or `idsIn` prunes them.
- **Soak new properties once:**
  - copy the test file;
  - Edit `numRuns: 300` to `10000` with `replace_all`;
  - run it with `-t "a property" --testTimeout=3000000`;
  - delete the copy.
- **`noUncheckedIndexedAccess`:** run `npx tsc --noEmit -p packages/data/tsconfig.json` right after the first green test run.
- **Never import `playwright.web.config.ts` in a unit test.** Test credentials live in the mock fixture only. Test hosts: `*.test` names or TEST-NET addresses.
- **`.github/scripts/changes.mjs` is SHARED:** a PR that touches it runs every CI job.
- **Mutation:**
  - write the list first, with a passing control per page;
  - check each kill's test;
  - a reaped run leaves its mutant in place.
- **Editing:**
  - Edit and Write only;
  - commit messages through `git commit -F` with a job-tmp file;
  - absolute paths;
  - foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **CI:**
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each;
  - a data PR runs all 10 checks (PR #350 took about 20 minutes);
  - poll with `$CLAUDE_JOB_DIR/tmp/poll.sh <pr> 560` (write it again with Write: loop while the output is `*pending*`, empty or an error line; stop on `*=*`; keep each call under 600 s);
  - `rerun --failed` works only after the whole run ends.
- **The secrets scan's only hit** on PR #350 was the base64url alphabet in a test: not a secret.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, check `git diff --cached --name-only`, run the rights-names test after `git add`.
- **PR routine:**
  1. the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`);
  2. flip public with the exact command alone in its Bash call, then wait 25 s;
  3. push, then `gh pr create`;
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
- **TVs:** 79f and 80i wait (option C). The Samsung smoke is next due at leg 335, only if the TV answers by itself; never ask Omar to act at a TV.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md); this leg added none. Still waiting:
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
- **The network dropped twice today** (13:38 and 14:59), each time stopping a background leg. If it keeps happening, the relay loses about 5 minutes and a restart each time.
- **No secret to rotate** is pending from this run.
