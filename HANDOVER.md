# Lablo IPTV: relay leg 329 opening prompt (written by leg 328, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-327** did every step up to 80d (all ticked). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 328 (this one): measured and split 80e, then did part of 80e1a. A mid-step stop at the context check.**
  - **Measured:** a sync worker's imports come to 124.9 of 150 KB on Tizen. With `@lablo/protocol/sync`'s zod schemas they come to 154.7, over budget. So the worker checks the server's answers by hand.
  - **Split** 80e into 80e1a (the wire and the run's pure parts), 80e1b (the service, its commit transaction, the worker) and 80e2 (main's schedule). The split is in RELAY 80e, lines 3900-3950.
  - **Design point** (RELAY line 3901): a push moves a section's base, so the profile must take the merged sections in that same transaction. So 80e1b applies the sections itself, and 80f keeps the snapshot, the catalogs, the query worker and the UI.
  - **Committed** `6c5b691` (pushed): `packages/data/src/sync-api.ts` and `sync-api.test.ts`, 20 tests, green. Plus RELAY's split, 80e1a's partial notes and log row 328.
  - **Built but NOT committed** (one property red): `packages/data/src/sync-run.ts` (284 lines) and `sync-run.test.ts` (342 lines, 20 tests, 19 green: rerun at the handover).
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.
- **Next: finish 80e1a** (its "Left, in order" list), then the PR.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3897-3950:** 80e, the measurement, the split, 80e1a with **"Partial in leg 328"** and its **"Left, in order"** (line 3920), then 80e1b and 80e2.
2. **`packages/data/src/sync-run.ts`** (uncommitted, 284 lines): the header, then `settle` and its helpers (`knownIds`, `withNew`) at the end.
3. **`packages/data/src/sync-run.test.ts`:** the `run` helper (line 51), and the red property "keeps the edits made during a run" (line 305).
4. **For the fix:** `packages/data/src/sync-sections.ts` `applyRecent` (line 498) and `recentValues` (line 459).
5. **ADR-018 §G** (`docs/adr/ADR-018-sync-across-tvs.md`, lines 90-160): only where you add "Settled in step 80e1a".

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` shows exactly two untracked files: `packages/data/src/sync-run.ts` and `sync-run.test.ts`. They are this leg's, deliberately uncommitted (one property red). Accept them;
   - `log --oneline -3` shows this handover's commit (`docs: leg 328 handover…`), then `6c5b691`, then `d8fafec`, all pushed;
   - `origin/main` is `679014a`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Fix the red property.** A recent channel played from a list created during the run loses its `list` at the apply. The run didn't map that list, and recent's apply takes the household's entry, which has no list.
   - Leg 328 leans to fixing `applyRecent`: keep this TV's `list` when the household's entry has none and the local list has no household id.
   - Check it doesn't break `sync-sections.test.ts`'s apply properties.
   - Otherwise restrict the property and record the gap in ADR §G.
   - Run `sync-run.test.ts` three times (fast-check takes a new seed each run).
3. **Lint:** three `prefer-const` errors in `sync-run.test.ts` (lines 257, 269, 310).
4. **Update `sync-run.ts`'s header** for `haveOf`, `remoteOf`, `planRun`, `knownIds`/`withNew` and the commit's final stamp.
5. **The mutation list first** (`artifacts/mut-80e1a.md`), then mutation (pages of 15-26, a control per page).
   - Cover both files. In `sync-api.ts`: each answer check, each status mapping, the cap, the time limit.
   - Soak the new properties once at 10,000 runs.
6. **ADR-018 §G "Settled in step 80e1a":** the four points under 80e1a's "What leg 328 settled".
7. **Gates and PR:**
   - the full suite, typecheck, lint, rights-names;
   - `build:tv`: no worker imports these files yet, so sizes stay unchanged;
   - then the PR routine; tick 80e1a and log it.
8. **Then 80e1b**, if the leg is still light. Otherwise hand over.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `6c5b691` on `d8fafec`, all pushed.
  - Untracked: `packages/data/src/sync-run.ts` and `sync-run.test.ts`, deliberately uncommitted. **Don't rebase.**
- **origin/main** is `679014a` (PR #349). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` may be up; the development database `lablo` has the `SyncSlot` migration. **Nothing is in production.**
- **Gitignored but present:** `apps/web/.next` (built at `9eb9296`'s sources), `dist/` (built at `dfe535f`), `artifacts/` (the earlier steps' mutation files).
- **Nothing is running.** The temp probes (`zz-sync-*.worker.ts`, `zz-sync-probe.test.ts`, `zz-debug.test.ts`) are deleted.

## Verified vs not
- **Verified at `6c5b691`:** `sync-api.test.ts` 20/20; `tsc --noEmit -p packages/data/tsconfig.json` clean, including the uncommitted `sync-run.ts`; eslint clean on `sync-api.*`; rights-names 6/6.
- **Not run this leg:** the full suite, `build:tv`, `verify:engines`, mutation, CI. No PR was opened.
- **Migrations and deploys:** none. `20261205090000_sync_slot` is still on the development database only. Definition of Done items 3-4 are N/A until step 34.
- **The Samsung smoke** is next due at leg 330, only if the TV answers by itself.

## Gotchas and lessons
**This leg (328)** (also in memory `iptv-data-layer-test-gotchas` leg 328, and `iptv-tv-bundle-polyfills` leg 328):
- **No zod in the sync worker** (124.9 → 154.7 of 150 KB). `sync-api.ts` mirrors the wire by hand, and a property holds it to zod's verdicts.
  - zod's `z.record` silently skips a `__proto__` key; ours refuses the answer. That difference is pinned by an example and kept out of the property.
- **`profileArb` breaks the profile's rule:** favourites no list holds, and channels naming a missing list. Normalise before comparing values across an apply:
  - move `favourites`, `favouriteLists` and `channels` together;
  - pass the result through `sent()`;
  - keep only favourites a list holds.
  - Hand-written examples need a list holding each favourite.
- **Simulate whole runs** (`run` in `sync-run.test.ts`: `planRun` → store the pushes → `settle`). It found the real bug: an id given at the commit to something added during the run made the apply delete it (fixed by `knownIds`/`withNew`).
- **A list order that names no members** (after a first sync's join) gets stamped as the profile shows it, so two TVs take a few rounds to rest. The "comes to rest" property allows under 6 rounds and checks it never runs on forever.
- **Replay a counterexample:** cut the `Counterexample:` JSON to a job-tmp file and read it from a temp `zz-debug.test.ts` through an env var. Delete it after.

**For 80e1b, from the design so far:**
- `planRun` wants the pulled `remotes` for every section (`remoteOf` per slot), the states as read, the stored ids (`{sources:{},lists:{},guides:{}}` at a first sync) and household time.
- Push `merged.push` sealed by `sealDoc` (`null`: too large). A `stored` slot's run is `{local, doc: push, joined}`; a section with no push is `{local, doc: merged.doc, joined}`. A conflict pulls again: 3 tries.
- `settle(profileAtCommit, runs, plan.ids, makers, now)` must run inside the commit transaction, on the profile read there. Put its profile, its states, and `{ids, offset}`.
- The proof: `licenceKeys(master)` (master from kv `licence.master`: `readKeptMaster` is private in `licence-service.ts`; move it to a small module like `household-record.ts`) and `householdKeys(hk)` (kv `licence.household`, `readHousehold`).

**For 80e, from earlier legs** (RELAY's "For 80e" notes):
- a 401 means the seat is gone (forget the state); `conflict` with `rev` 0 means the slot was swept; 413 refuses the whole push;
- `clampStamps` before the merge, `pruneTombstones` before the push (both done in `localOf` and `mergeOne`); check `v` before `mergeSection` (`openSlot`'s `newer`);
- a wiped TV has no `sync.ids`, so its restore stamps nothing and its first sync is a first sync (80g);
- `restoreSnapshot` has no app caller yet: a rollback wired into the page later would pull the sync modules into main.js.

**Still true from earlier legs** (full lists: `git show d8fafec:HANDOVER.md`, `git show 124fa57:HANDOVER.md`):
- **The import cycle:** profile.ts → `sync-write` → `sync-state` / `sync-sources` → profile.
  - Only functions may cross it at load time. Caps a sync module reads at load go in `profile-caps.ts`.
  - `isProfileSyncCycle` quiets only cycles made of `profile.ts` and `sync-*.ts` (`sync-run.ts` and `sync-api.ts` aren't in the cycle).
- **Worker-friendly code in the sync modules:**
  - no `.split(`, `Map`, `Set` or `new RegExp` (regex literals are fine);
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
- **TVs:** 79f and 80i wait (option C). The next Samsung smoke is at leg 330, only if the TV answers by itself; never ask Omar to act at a TV.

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
