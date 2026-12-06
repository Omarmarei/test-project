# Lablo IPTV: relay leg 344 opening prompt (written by leg 343, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-342** did every step up to 80h3. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 343 (this one):**
  - **80h4 is done, so 80h (two TVs in e2e) is done.** PR #361 merged as `0e46b06` (merge commit, branch kept). The first run: 9 passed, `relay` skipped, `web` among the passes. **80h4 and 80h are ticked** (`38e97a7`, log row 343).
  - **The fix** (`packages/core/src/sync-merge.ts`): `joinGroups` now runs at every sync, not only at a first sync.
    - After a first sync, it joins only a live default list (`name: null`) that the household doesn't know. It does so only on a TV whose base held no live default list (`holdsDefault`).
    - The joined list's registers take the household's (`theirs`, read in `mergeSection`'s register loop).
    - So does the lists' order, while this TV's only change to it is the list that joined (`onlyJoined`). Another change to that order meets the household's by `t`.
    - Named lists made apart still stay two (step 80c; the test at line 257 is unchanged).
    - The data layer needed no change: `syncIds` reads `joined` at any sync.
  - **Tests:**
    - 4 merge examples, a property (2-3 TVs each make a default list apart and end with one), and a fake-household service test. Each was red on the old merge for the right reason.
    - e2e: test 3 of `e2e/sync-tvs-api.spec.ts` drops 80h3's workaround (B stars before its run).
    - Mutation: 11 of 11 killed, plus the e2e. The control survived.
  - **A pre-existing flake was fixed:** the joining-one-by-one property failed about once in 100,000 cases (all TVs empty, so the household stayed `null`).
  - ADR-018 §G is amended, and "Settled in step 80h" (80h1-80h4) was added.
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked.
- **Next: step 81, viewer profiles and a kids profile** (8 legs, PLAN-2 §6.9). It starts with "Refine first against", then 81a.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4025-4060:** step 81, its "Refine first against" list and 81a-81h.
2. **`docs/PLAN-2.md` lines 383-395:** §6.9's design and risks.
3. **ADR-018** (`docs/adr/ADR-018-sync-across-tvs.md`): the last "Consequences" bullet ("Step 81 … adds slots for each viewer's sections; the 16-slot cap leaves room for 8 more"). Grep for `16-slot`.
4. **The files step 81 names:** read the line ranges you need, not whole files.
   - `packages/data/src/profile.ts`: `PROFILE_MIGRATIONS` at line 411, `PROFILE_VERSION` at line 432 (1395 lines).
   - `packages/data/src/parental.ts` (164 lines).
   - `packages/data/src/lock-view.ts`; `query-service.ts` has `lockView` at line 495 and `locks()` at line 731.
   - `packages/core/src/adult.ts` (44 lines).
   - `apps/tv/src/player/player-memory.ts`.
   - `packages/data/src/profile.test.ts`: it pins every version's shape.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -3` shows this handover's commit, `38e97a7`, `0e46b06`.
   - `origin/main` is `0e46b06`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - **Samsung smoke:** due at leg 345, not this one, and only if the TV answers by itself.
2. **Refine step 81 against the code**, and write the result into RELAY's step 81:
   - **The profile version:** RELAY says viewer profiles are **version 10**, because step 80 added none. PLAN-2 §6.9 still says v11, and so does 81a's title. Confirm `PROFILE_VERSION` today, and correct 81a.
   - **Per viewer vs shared:** decide where each part of the profile goes (favourites, lists, recents, progress, player preferences; shared: sources, guides, channel edits, parental), against the profile's real fields.
   - **The sync slot arithmetic:** 7 slots are used of 16. Five viewers, each with their own fav, watch and recent, don't fit one slot per viewer per section, so check the ADR's "8 more". If the fix is a real trade-off (for example all viewers in one slot per section, or fewer synced viewers), it is a needs-you question for Omar, with options.
   - **The backup's cap:** `packages/protocol/src/backup-limits.ts`.
   - **The kids allow-list in `LockView`**, and adult content always locked (`adult.ts`).
   - Split 81a further if one leg can't hold it. A sub-step is about 120-150k tokens of work.
3. **Then build 81a** (the profile migration, everything existing going to viewer 1, a large fixture under the backup's cap), test first. A new profile field touches many places: memory `iptv-data-layer-test-gotchas` has the touch list. Then the PR routine.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
  - Newest first: this handover's commit, `38e97a7` (the tick), `0e46b06` (PR #361's merge), `d837b2c` (the fix), `448abf5`, `7e4d136`, `0447a1a`.
- **origin/main** is `0e46b06`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Local:**
  - Docker's `lablo-web-postgres-1` is up, and both local databases have every migration.
  - **Nothing is in production.**
- **Gitignored but present:** `dist/` (built at `d837b2c`'s sources), `apps/web/.next`, `artifacts/playwright-web-results/`.
- **Nothing is running.**

## Verified vs not
- **Verified:** 80h1-80h4, end to end and in CI. PR #361's `web` job ran every e2e:web spec. Locally: the whole sync spec (3 tests, 2.9 min), lint, typecheck, and all 15,125 unit tests.
- **Not started:** step 81.
- **Migrations and deploys:** none. Both sync migrations stay local, listed in omar-checklist §6 for step 34. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (343):**
- **A fast-check property that fails under a mutant which can't reach it is a harness flake, not a kill.** Check the mutant can reach that property. If it can't, rerun the property at high `numRuns` on the fixed code (a temporary Edit, then revert). Memory `mutation-script-windows`.
- **A join at any sync takes one more round before the TVs come to rest**, as a first-sync join does: the renamed list's order is a change after the apply. A test of "nothing more pushed" needs one more B-then-A round first.
- **sync.worker is now 142.0 of 150 KB** (8 KB left); main.js is still 499.6 of 500 KB. `sync-merge.ts` is only in the sync worker's bundle.
- **The mutation script pattern:** `$CLAUDE_JOB_DIR/tmp/mut-80h4.mjs` (gone with the job). It applies one exact-once replacement and runs vitest with `--reporter=json --outputFile`, reads `assertionResults` for the failed names, and restores in `finally`. Write it again when needed.

**Still true from earlier legs** (full lists: `git show 448abf5:HANDOVER.md`, `git show 412abf1:HANDOVER.md`):
- **Your TVs asks a set parental PIN first** (`seats.ts` `open`): `liveToTvs(tv, n, pin)` once a PIN has synced.
- **The rail draws one chip per favourites list:** count chips once a TV has favourites.
- **The trace and `error-context.md` cover only the default context's page.** For B or C, log `contextC.on('requestfinished')`.
- A trial TV turns `exempt` as soon as it makes a Lablo code on e2e:web. License the household with `license()`; `household()` does it.
- Run e2e:web as `pnpm e2e:web --project=tv e2e/<spec>`. One test alone runs by `file:line`.
- **Never edit TV sources while an e2e runs** (Vite reloads). `packages/*` count as TV sources.
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread.
- **A new profile field** breaks several test files (version pins, `SettingsScreen` fakes): memory `iptv-data-layer-test-gotchas` and `iptv-ui-test-gotchas`.
- **CI flakes:** `verify (unit)`'s extras, and e2e 1/2's `config-blocklist-play`. Wait for the run to end, then `gh run rerun <run> --failed`.
- **CI times:** a TV PR shows 10 checks (~22 min). A PR touching `changes.mjs` or `ci.yml` runs every job (~35 min).
- **Polling CI:** write `$CLAUDE_JOB_DIR/tmp/poll.sh` again: `gh pr checks <pr> -R Omarmarei/Lablo --json name,bucket --jq '.[] | "\(.bucket) \(.name)"'`, 60 s rounds, 9 a call, stopping when nothing is pending. There's no `jq` or `rev` on this PC.
- **Editing:** Edit and Write only. Commit messages go through `git commit -F` with a job-tmp file. Foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **A network drop stops a background leg with no report** (memory `relay-network-drop`).

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use a scoped `git add`, check `git diff --cached --name-only`, and run rights-names (`npx vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch until the merge, then `git merge --ff-only origin/main`.
- **PR routine:**
  1. Run the secrets scan on `origin/main..HEAD`. Write `$CLAUDE_JOB_DIR/tmp/scan.sh` again. It checks the added lines for:
     - IPv4 addresses outside TEST-NET, 10.x and 127;
     - emails other than the no-reply one;
     - key or token assignments;
     - `sk_live|AKIA|ghp_|-----BEGIN`;
     - quoted base64 of 40 characters or more.
  2. Push while the repo is private.
  3. Flip it public with this exact command alone in its Bash call: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  4. Wait ~25 s, then `gh pr create`.
  5. Confirm 10 checks.
  6. Merge on green: `gh pr merge <n> --merge`.
  7. Confirm no run is in progress or queued, then flip private, alone in its Bash call.
- **Publish-safe repo:**
  - no secrets and no personal data;
  - no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (10.238 is the sync spec's; the next free one is 10.237);
  - no rights-holder names (invented samples: Cedar, Falcon, Lumen, Oasis);
  - never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK. A new migration stays local and joins omar-checklist §6.
- **TVs:** 79f, 80i and 81h wait (option C). The next Samsung smoke is at leg 345, only if the TV answers by itself. Never ask Omar to act at a TV.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none. Step 81's refinement may raise one (the sync slots per viewer); if it does, ask it as a needs-you question with options. Still waiting:
- §2's calls;
- §3's privacy line and counsel;
- §5's 50 live rooms per address;
- §1's no-ID question;
- §6's step-34 migrations (both sync migrations among them).

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
