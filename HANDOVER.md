# Lablo IPTV: relay leg 330 opening prompt (written by leg 329, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-327** did every step up to 80d (all ticked). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 328** measured and split 80e (into 80e1a, 80e1b, 80e2) and committed `sync-api.ts` (`6c5b691`).
- **Leg 329 (this one): 80e1a nearly done, committed as `99a2214` (pushed). No PR yet.**
  - The background leg lost its network at 13:38 (DNS to the API failed) and stopped without a report. The watcher opened its tab, Omar asked for the status there, and chose "commit, hand over".
  - **Fixed the red property** in recent's apply (`sync-sections.ts` `applyRecent`): when the household's entry names no list, the same play (same `started`) keeps this TV's `list` if that list has no household id. A household entry naming a list still wins.
  - **Committed** `sync-run.ts` and `sync-run.test.ts` (26 tests, green three runs), plus the tests mutation asked for in `sync-api.test.ts` and `sync-sections.test.ts`.
  - **Mutation 92/95** (`artifacts/mut-80e1a.md`, `artifacts/mutate80e1a.py`; gitignored). The 3 survivors are judged equivalent (r34, r40, r44: reasons in RELAY 80e1a's "Done in leg 329").
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.
- **Next: finish 80e1a** (three items left), the PR, then 80e1b.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3897-3955:** 80e, the split, 80e1a with "What leg 328 settled" and **"Done in leg 329"** (line 3920) and its **"Left, in order"**, then 80e1b (line 3932) and 80e2 (line 3951).
2. **`docs/adr/ADR-018-sync-across-tvs.md` lines 140-158:** §G, the "Settled in step 80d3b2" block (the model for yours), then "The loop (step 80e)" at line 157.
3. For 80e1b only, after the PR: `packages/data/src/sync-run.ts`'s header and the exports `planRun`, `settle`, `SectionRun`, `Settled`; then `backup-service.ts` / `backup.worker.ts` as the model.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean, apart from this handover's commit already in;
   - `log --oneline -3` shows `docs: leg 329 handover…`, then `99a2214`, then `ce0cc6f`, all pushed;
   - `origin/main` is `679014a`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Soak the new properties once at 10,000.** Method under "Gotchas" below.
   - `sync-run.test.ts`: "records nothing" (line 396), "comes to rest" (411), "keeps the edits made during a run" (438), "opens what it sealed" (120: it has `numRuns: 100`, edit that one by hand);
   - `sync-api.test.ts`: "gives the same verdict" (line 153, `numRuns: 2000`).
3. **ADR-018 §G "Settled in step 80e1a"**, after the 80d3b2 block:
   - the four points under 80e1a's "What leg 328 settled";
   - recent's same-play rule;
   - no zod in the sync worker (124.9 vs 154.7 of 150 KB);
   - the three equivalent mutants.
4. **Gates:** the full suite, typecheck, lint, rights-names after `git add`, `build:tv` (no worker imports these files yet, so sizes are unchanged: confirm).
5. **The PR routine** (below); on green, merge, tick 80e1a, add log row 330, commit.
6. **Then 80e1b** if the leg is still light (RELAY line 3932). Otherwise hand over.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `99a2214` on `ce0cc6f` on `6c5b691`, all pushed. Clean.
- **origin/main** is `679014a` (PR #349). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` may be up; the development database `lablo` has the `SyncSlot` migration. **Nothing is in production.**
- **Gitignored but present:**
  - `apps/web/.next` (built at `9eb9296`'s sources);
  - `dist/` (built at `dfe535f`);
  - `artifacts/` (`mut-80e1a.md`, `mutate80e1a.py`, `mutate80e1a-out/`, and earlier steps' files).
- **Nothing is running.** No mutant is left in place (the script restores each file; `git status` was clean at the commit).

## Verified vs not
- **Verified at `99a2214`:**
  - the six `packages/data/src/sync*` test files: 199 tests;
  - `sync-run.test.ts` green three times (fast-check takes a new seed each run);
  - `tsc --noEmit -p packages/data/tsconfig.json` clean;
  - eslint clean on the changed files;
  - rights-names 6/6.
- **Not run:** the 10,000-run soak, the full suite, `build:tv`, `verify:engines`, CI. No PR was opened.
- **Migrations and deploys:** none. `20261205090000_sync_slot` is still on the development database only. Definition of Done items 3-4 are N/A until step 34.
- **The Samsung smoke** is due at leg 330 (this next leg), only if the TV answers by itself. Never ask Omar to act at a TV.

## Gotchas and lessons
**This leg (329)** (also in memory `iptv-data-layer-test-gotchas`, leg 329):
- **A zod-verdict property must weight valid values 6:1 over near misses** per field (`near()` in `sync-api.test.ts`). With uniform misses, 10 mutants survived 2,000 runs.
- **Keep a base64url example's shape valid.** A length ≡ 1 (mod 4) fails the alphabet regex anyway: the old ct-cap "over" case never tested the cap.
- **Two-TV simulations** (`twoSynced`, `afterEdit`, `renamed` in `sync-run.test.ts`) need:
  - a TV whose clock is behind the household's entry (`overDoc`'s stamp bump);
  - a register edit and a pruned tombstone (a merge without its base takes the household's registers and resurrects pruned items);
  - an edit during a run equal to the household's (`stampSections` keeps such a change; `settle` must drop it).
- **`expectAfterBase`** checks that each change is stamped after the base entry it replaces. Use it in 80e1b's service tests.
- **A network drop stops a background leg with no report.** The watcher opens the tab, and the ntfy ping fails too.

**For 80e1b, from the design so far:**
- `planRun(profile, states, ids, remotes, make, now)`:
  - `remotes` comes from `remoteOf` per slot; `ids` is `{sources:{},lists:{},guides:{}}` at a first sync;
  - the pull's `have` comes from `haveOf(states, keys.slots)`.
- **The push:** seal `merged.push` with `sealDoc` (`null` means too large). A `stored` slot's run is `{local, doc: push, joined}`; a section with no push is `{local, doc: merged.doc, joined}`. A conflict pulls again: 3 tries.
- **The commit:** `settle(profileAtCommit, runs, plan.ids, makers, now)` runs inside the commit transaction, on the profile read there. Put its profile, its states, and `{ids, offset}`.
- **The proof:**
  - `licenceKeys(master)`: master from kv `licence.master`. `readKeptMaster` is private in `licence-service.ts`: move it to a small module like `household-record.ts`;
  - `householdKeys(hk)`: kv `licence.household`, `readHousehold`.
- **80f's known gap:** this TV and the household adding the same source in one run. The apply matches by identity (r40's test shows one id per household id); 80f's catalog load should still be checked for it.

**For 80e, from earlier legs** (RELAY's "For 80e" notes):
- a 401 means the seat is gone (forget the state); `conflict` with `rev` 0 means the slot was swept; 413 refuses the whole push;
- `clampStamps` before the merge, `pruneTombstones` before the push (both in `localOf` and `mergeOne`); check `v` before `mergeSection` (`openSlot`'s `newer`);
- a wiped TV has no `sync.ids`, so its restore stamps nothing and its first sync is a first sync (80g);
- `restoreSnapshot` has no app caller yet: a rollback wired into the page later would pull the sync modules into main.js.

**Still true from earlier legs** (full lists: `git show d8fafec:HANDOVER.md`, `git show 124fa57:HANDOVER.md`):
- **No zod in the sync worker** (124.9 → 154.7 of 150 KB). `sync-api.ts` mirrors the wire by hand; zod's `z.record` skips a `__proto__` key where ours refuses the answer (pinned by an example).
- **`profileArb` breaks the profile's rule** (favourites no list holds, channels naming a missing list). Normalise before comparing values across an apply: move `favourites`, `favouriteLists` and `channels` together, pass through `sent()`, keep only favourites a list holds.
- **Replay a counterexample:** cut the `Counterexample:` JSON to a job-tmp file and read it from a temp `zz-debug.test.ts` through an env var. Delete it after.
- **The import cycle:** profile.ts → `sync-write` → `sync-state` / `sync-sources` → profile.
  - Only functions may cross it at load time. Caps a sync module reads at load go in `profile-caps.ts`.
  - `sync-run.ts` and `sync-api.ts` aren't in the cycle.
- **Worker-friendly code in the sync modules:**
  - no `.split(`, `Map` or `Set`; no `new RegExp` (regex literals are fine);
  - own-property reads (`own`, `put`);
  - object spread is fine; object rest isn't.
- **The seven-section fast-check profile lives in `sync-test-support.ts`:** import it, never copy it.
- **A test's `SyncIds` must match the profile's lists and guides,** or `idsIn` prunes them.
- **Soak new properties once:**
  - copy the test file;
  - Edit `numRuns: 300` to `10000` with `replace_all`;
  - run it with `-t "<name>" --testTimeout=580000`;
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
  - a data PR runs all 10 checks (~25 minutes);
  - poll with `$CLAUDE_JOB_DIR/tmp/poll.sh <pr> 560` (write it again with Write: loop while the output is `*pending*`, empty or an error line; stop on `*=*`; keep each call under 600 s);
  - `rerun --failed` works only after the whole run ends.
- **The secrets scan's only hit** is the Samsung's hotspot address in old handovers, already on main: no new exposure.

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
  - never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **TVs:** 79f and 80i wait (option C). The Samsung smoke is due at leg 330, only if the TV answers by itself; never ask Omar to act at a TV.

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
- **No secret to rotate** is pending from this run.
