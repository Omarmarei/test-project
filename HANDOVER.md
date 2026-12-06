# Lablo IPTV: relay leg 345 opening prompt (written by leg 344, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-343** did every step up to 80h. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 344 (this one):**
  - **Step 81 was refined against the code** (`d8e3a97`, RELAY lines 4033-4057). The decisions:
    - Viewer profiles are **profile version 10** (`PROFILE_VERSION` was 9; step 80 added none).
    - **The main viewer** (`viewers[0]`, id `main`) keeps the profile's own `favourites`, `favouriteLists`, `progress`, `shows` and `channels`. Viewers 2-5 keep the same five in `data`. The main viewer is always an adult and is never removed.
    - **Sync:** every viewer shares the existing slots. Viewers 2-5's items go under a `<viewer id>/` key prefix in `fav`, `watch` and `recent`, plus one new `viewers` section (8 slots of 16). No server change, and no question for Omar. ADR-018's "Consequences" bullet is amended.
    - Shared vs per-TV fields and the kids allow-list semantics are written there.
  - **81a is done and ticked:** PR #362 merged as `0e0b900` (the second run 9 passed, `relay` skipped); tick `6962616`, log row 344.
    - **`packages/data/src/viewers.ts`:** `viewersOf` (a checked read), `asViewer` and `fromViewer`, and `VIEWER_CAPS`.
    - `asViewer` **swaps** the viewer's data to the top and keeps the main viewer's in `viewers[0].data`. `fromViewer` swaps back, and throws on a document that isn't a view. The main viewer's view is the document itself (the same reference).
    - **`VIEWER_CAPS`:** viewers 2-5 keep 500 favourites, 10 lists of 300, 250 places, 100 shows and 20 recents. Measured: five viewers at the main viewer's caps back up at 452 KB, over the ciphertext's 383 KB. At `VIEWER_CAPS` it is about 294 KB.
    - **`profile.ts`:** `ProfileV10`, the 9 → 10 migration (`viewers: [mainViewer()]`), and `emptyProfile`.
    - **Tests:** 17 in viewers.test.ts (a round-trip property, and the size fixture `largeHousehold`); pins in 9 files and in `e2e/episode-resume.spec.ts`. Mutation: 22 of 22 killed, and the control survived.
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked.
- **Next: 81b, the query worker per viewer, and the kids allow-list in `LockView`.**

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4025-4080:** step 81, its refinement, 81a's build notes, and 81b's line.
2. **`packages/data/src/viewers.ts`:** the whole file (~240 lines). It is the API 81b builds on.
3. **`packages/data/src/query-service.ts`** (1420 lines). Read only:
   - `lockView` (line 495), `locks()` (lines 731-738), and the lock state (line 789);
   - the profile read at line 617 (`readFavouriteKeys`);
   - the edit path at lines 1285-1305 (`updateProfile` → `applyProfileEdit`, then `setFavouriteKeys`).
4. **`packages/data/src/lock-view.ts`** (129 lines), and `packages/data/src/parental.ts` lines 21-56 (the types).
5. **The other writers of the per-viewer fields:** check each, reading only the functions that touch these fields:
   - `packages/data/src/ingest.ts` (the favourites re-match after a refresh, `reconcileFavourites`, about line 569);
   - `packages/data/src/source-removal.ts` (a source's items removed).
   - Each must cover every viewer's `data`, not only the top level.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -3` shows this handover's commit, `6962616`, `0e0b900`.
   - `origin/main` is `0e0b900`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - **Samsung smoke: due this leg (345)**, only if the TV answers by itself (memory `iptv-samsung-tv`, `iptv-tv-autonomous-muted`). Never ask Omar to act at a TV. If it doesn't answer, note it and go on.
2. **Refine 81b in RELAY first** (a short paragraph under 81b), then build it test-first. The points to settle:
   - **Who's watching now:** a per-TV choice, never synced (a `kv` record, read by the query worker; main sets it by an RPC). 81c's picker will set it. Until then it is `main`.
   - **Every per-viewer read and edit goes through the projection:** `asViewer(doc, viewer)` before reading, and `fromViewer(applyProfileEdit(asViewer(doc, id), edit), id)` for an edit.
     - Keep "nothing changed" honest: when `applyProfileEdit` answers `null`, write nothing. Calling `fromViewer` on a view always makes a new object.
     - The favourite keys the query worker caches (`setFavouriteKeys`) are the active viewer's.
   - **`VIEWER_CAPS` on edits for viewers 2-5:** past the caps, favourites and lists refuse (the edit answers `false`, as a full list does today); places, shows and recents drop the oldest.
   - **The refresh's favourites re-match (ingest) and source removal cover every viewer's `data`.** Check each, with a test.
   - **The kids allow-list in `LockView`**, as RELAY's refinement says:
     - a kids viewer sees only the categories its `kids.groups` names, and live channels only from those groups and its own lists;
     - the rest is hidden, not shown locked;
     - adult categories (`info.adult` or `adultName`) and channels the user locked stay hidden even when allowed;
     - `searchHide` covers it.
   - Split 81b if one leg can't hold it. A sub-step is about 120-150k tokens. For example 81b1 the active viewer and the projection, 81b2 the kids `LockView`.
3. **Then the PR routine** (below).

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
  - Newest first: this handover's commit, `6962616` (the tick), `0e0b900` (PR #362's merge), `4f5e1cc` (a test's type fix), `887ed38` (81a), `d8e3a97` (the refinement), `0f42aad`.
- **origin/main** is `0e0b900`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Local:**
  - Docker's `lablo-web-postgres-1` is up, and both local databases have every migration.
  - **Nothing is in production.**
- **Gitignored but present:** `dist/` (built at `887ed38`; `4f5e1cc` changed only a test), `apps/web/.next`, `artifacts/playwright-web-results/`.
- **Nothing is running.**

## Verified vs not
- **Verified:** 81a in CI (PR #362: unit, lint, both e2e shards including the episode-resume pin, engines, media, web). Locally: typecheck, lint, the TV build's budgets, and all 15,143 unit tests.
- **Not started:** 81b-81h.
- **Migrations and deploys:** none. Profile v10 is the TV's own IndexedDB migration, not a server one. Both sync migrations stay local, listed in omar-checklist §6 for step 34. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (344):**
- **A version bump that adds a required field** breaks every `toEqual` of a migrated or empty document, in 9 files plus an e2e. The list is in memory `iptv-data-layer-test-gotchas` (leg 344). Run the full suite once, then patch every pin in one script by file:line.
- **CI's `verify (lint)` job runs every package's typecheck.** A test added after the last local `pnpm typecheck` failed it (`record()` answers `unknown`). Run `pnpm typecheck` after the last edit, test files included.
- **main.js is 499.6 of 500 KB, and `profile.ts` isn't in main.** 81c's picker needs a lazy file, or bytes found elsewhere. `viewersOf` would have to reach main through `@lablo/data/client` (`viewers.ts` imports only `parental.ts`, which main already has).
- **The workers barely moved:** sync 142.1, query 132.5, backup 127.1, ingest 121.5 of 150 KB (Tizen).
- **`relay-check.test.ts` "stops at once when room A ends"** failed once under the full suite's load, then passed 3 of 3 alone. It is a load flake: rerun before chasing it.
- **No real people's names in tests:** the repo is public during CI. Use invented ones (Hala, Sara; rights-names' samples Cedar, Falcon, Lumen, Oasis).
- **The size fixture** (`largeHousehold` in viewers.test.ts) asks for at most 85% of the ciphertext. A new big profile field, or a raised cap, must re-run it.
- **The mutation script pattern:** `$CLAUDE_JOB_DIR/tmp/mut-81a.mjs` (gone with the job). It applies an exact-once replacement per mutant, runs `npx.cmd vitest run <files> --reporter=json --outputFile=…` with `shell: true`, reads `assertionResults`, and restores in `finally`. Include a comment-only control.

**Still true from earlier legs** (full lists: `git show 0f42aad:HANDOVER.md`, `git show 448abf5:HANDOVER.md`):
- **Your TVs asks a set parental PIN first** (`seats.ts` `open`). **The rail draws one chip per favourites list.**
- **The trace and `error-context.md` cover only the default context's page.** For B or C, log `contextC.on('requestfinished')`.
- Run e2e:web as `pnpm e2e:web --project=tv e2e/<spec>`. One test alone runs by `file:line`.
- **Never edit TV sources while an e2e runs** (Vite reloads). `packages/*` count as TV sources.
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread.
- **CI flakes:** `verify (unit)`'s extras, and e2e 1/2's `config-blocklist-play`. Wait for the run to end, then `gh run rerun <run> --failed`.
- **CI times:** a TV PR shows 10 checks (~22 min). A PR touching `changes.mjs` or `ci.yml` runs every job (~35 min).
- **Polling CI:** write `$CLAUDE_JOB_DIR/tmp/poll.sh` again: `gh pr checks <pr> -R Omarmarei/Lablo --json name,bucket --jq '.[] | "\(.bucket) \(.name)"'`, 60 s rounds, 9 a call, stopping when nothing is pending. There's no `jq` or `rev` on this PC.
- **Editing:** Edit and Write only. Multi-line patches go in a python script (`newline=""`) run by file:line. Commit messages go through `git commit -F` with a job-tmp file. Foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **A network drop stops a background leg with no report** (memory `relay-network-drop`).

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use a scoped `git add`, check `git diff --cached --name-only`, and run rights-names (`npx vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR. After the merge, `git merge --ff-only origin/main`.
- **PR routine:**
  1. Run the secrets scan on `origin/main..HEAD`. Write `$CLAUDE_JOB_DIR/tmp/scan.sh` again. It checks the added lines for:
     - IPv4 addresses outside TEST-NET, 10.x and 127;
     - emails other than the no-reply one;
     - key or token assignments;
     - `sk_live|AKIA|ghp_|-----BEGIN`;
     - quoted base64 of 40 characters or more. viewers.test.ts's fake parental hash `'aGFzaGhh…'` is a known, harmless hit.
  2. Push while the repo is private.
  3. Flip it public with this exact command alone in its Bash call: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  4. Wait ~25 s, then `gh pr create`.
  5. Confirm 10 checks.
  6. Merge on green: `gh pr merge <n> --merge`.
  7. Confirm no run is in progress or queued, then flip private, alone in its Bash call.
- **Publish-safe repo:**
  - no secrets and no personal data;
  - no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (10.238 is the sync spec's; the next free one is 10.237);
  - no rights-holder names;
  - never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK. A new migration stays local and joins omar-checklist §6.
- **TVs:** 79f, 80i and 81h wait (option C). The Samsung smoke is due at leg 345, only if the TV answers by itself. Never ask Omar to act at a TV.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none: the sync-slot question was settled without a trade-off, as RELAY's refinement explains. Still waiting:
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
