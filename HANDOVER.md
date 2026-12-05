# Lablo IPTV: relay leg 340 opening prompt (written by leg 339, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-338** did every step up to 80g part 1. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 339 (this one): 80g done**, PR #357 merged as `4115186` (merge commit, branch kept), CI 8 passed and 2 skipped on the first run. **80g is ticked** (`c915dd8`, log row 339).
  - `a5fdd8e`: `e2e/licence-household-api.spec.ts` (real API, en and ar) checks the order. From the wiped start, the restore's backup `GET` comes first. Past the schedule's first run, no `/v1/sync/` request goes out (the TV has the code but no key). "Add this TV" is answered, then a `/v1/sync/pull` follows within 15 s, and each sync `POST` gets 200.
  - `2ae8436`: the schedule's 80g test now checks that a pull asked while stopped is gone at the next `start`. ADR-018 §H has its "Settled in step 80g" block.
  - Mutation: 17 of 20 killed and 7 controls survived (`artifacts/mut-80g.md`, `artifacts/mutate80g.py`, both gitignored). The 3 survivors are explained there.
  - Full suite 517 files / 15,117 tests; repo-wide lint and typecheck; `build:tv` (main.js **499.6 of 500 KB** on Tizen, licence.js 63.9); `verify:engines` 13/13 on 68.
- **The Samsung smoke is due at this leg (340)**, only if the TV answers by itself (below).
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked; 80i is the same.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3989-3995** (80h: two TVs in e2e, six bullets).
2. **`e2e/two-tvs.ts`** (158 lines, exports `tvOn`, `secondContext`, `makeCode`, `openTvs`, `moveTo`, `typeIn`) and the head comment of **`e2e/licence-two-tvs-api.spec.ts`** (295 lines: two TVs on one code against the real API, the pattern to extend).
3. **ADR-018** `docs/adr/ADR-018-sync-across-tvs.md`: grep `### G.` and `### H.`, and read only the bullets 80h tests (apply, tombstones, the first sync's union, the PIN).

## Next steps, in order
1. **Check the state:** `git -C "<wt>" status` is clean (except this handover's commit, if any is left uncommitted); `log --oneline -3` shows this handover's commit, `c915dd8`, `4115186`; `origin/main` is `4115186`; `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE. Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **The Samsung smoke (leg 340):** `ipconfig | grep -i ipv4`. If the PC is on 192.168.1.x, skip it and say so. Otherwise run `curl -s -m 5 -o /dev/null -w "%{http_code}" http://10.50.231.x:8001/api/v2/`; only if it answers, run the smoke as memory `iptv-samsung-tv` says, and mute Lablo after launch. Never ask Omar to act at the TV.
3. **Split 80h before you build it.** It is several legs of e2e on the real API (e2e:web). A split that fits: **80h1**, an edit on one TV shows on the other, and a removal stays removed; **80h2**, offline edits on both merge, and no plaintext crosses the server (`e2e/no-plaintext.ts` `leaks`); **80h3**, a third TV joins (the union, the household's PIN stands) and a removed TV stops syncing (`gone`). Write the split into RELAY.md under 80h, each part with a `Done when:`, and commit it.
4. **Then 80h1.** Two browser contexts on one code, as `licence-two-tvs-api.spec.ts` does. **Making a sync happen now:** a join or a make pulls at once (80g). Turning "Keep this TV in sync" off and on again runs a sync at once (`keep(on)`; the row is `licence-tvs/sync/0` on the kept code's list). Otherwise the schedule pushes 30 s after an edit (`SYNC_EDIT_MS`), never sooner than 60 s after the last run began (`SYNC_GAP_MS`), and pulls every 5 minutes. A `__LABLO_TEST__` hook to sync now would cost main.js bytes (0.4 KB left), unless the store build strips `test-hook.ts`. Check that before adding one (`installTestHook` is imported in `apps/tv/src/main.tsx:100`).

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed. Newest first: this handover's commit, `c915dd8` (the 80g tick), `4115186` (PR #357's merge), `2ae8436`, `a5fdd8e`.
- **origin/main** is `4115186`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` up; both local databases have every migration; **nothing is in production.**
- **Gitignored but present:** `dist/` (built at `2ae8436`'s sources), `apps/web/.next` (apps/web unchanged since its build), `artifacts/mutate80g.py`, `artifacts/mut-80g.md`, `artifacts/mutate80g-out/`.
- **Nothing is running.**

## Verified vs not
- **Verified:** 80g end to end and in CI (merged).
- **Not started:** 80h.
- **Migrations and deploys:** none. The two sync migrations stay local, in omar-checklist §6 for step 34. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (339):**
- **"Add this TV" with a kept code POSTs `/v1/licence/household` again** (the create route with that code). `/v1/licence/seat` is only a typed code's join (memory `iptv-web-backend-gotchas`).
- **`front.forwarded` is in answer order.** For a wiped TV's own requests, set the mark after `wipe()` and before the `goto`.
- **There is no `jq` on this PC:** use `gh ... --json ... --jq '...'` (memory `gh-pr-checks-watch-race`).
- **A mutant in code that every TV runs** (e.g. `firstSyncDoc`) moves them all alike and survives a multi-TV scenario. Kill it with the function's own tests, and write the scenario-shaped form for the scenario test (memory `mutation-script-windows`).

**Still true from earlier legs** (full lists: `git show 2d43d74:HANDOVER.md`):
- **A pull at once after making a code makes pull counts racy in e2e:** wait for the row's `synced` before counting `/v1/sync/pull`s.
- **`page.route` intercepts a dedicated worker's fetch;** a worker's failed request never reaches `trackErrors`.
- **Before the first answer the sync switch reads On.** The sync row is only on the kept code's list; DOWN from the last TV lands on `licence-tvs/sync/0`, then `licence-tvs/actions/0` (`moveTo` knows it).
- **A signal fake that reuses one answer object notifies once** (`Object.is`): copy each answer.
- **Never edit TV sources while an e2e runs** (Vite reloads; e2e:web's TV runs from source).
- **`refreshNow()` reads only the guides;** `refreshNow(true)` is a whole check. **A synced change calls `backup.changed()`, never `sync.changed()`.**
- **The sync worker is 141.5 of 150 KB.** Measure before adding to it.
- **`verify (unit)`'s extras flake** (`test/tv-data-engine-extras.test.ts:195`) and **e2e 1/2's `config-blocklist-play` Arabic card**: wait for the whole run to end, then `gh run rerun <run> --failed`.
- **For `e2e:web` after a new migration:** `prisma migrate deploy` on the dev database first (local only), then `pnpm build:web`.
- **A new licence.js option must be forwarded by its host:** that is why `sync` rides inside `household`.
- **A new Settings row breaks 4 other test files** (memory `iptv-ui-test-gotchas`, leg 294).
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread; own-property reads only.
- **Mutation:** a passing control per file; check each kill's test; never a loop-making mutant; a reaped run leaves its mutant in place (check `git status`).
- **Editing:** Edit and Write only, never a heredoc; commit messages through `git commit -F` with a job-tmp file; absolute paths; foreground `sleep` is refused (use `timeout N tail -f /dev/null`).
- **CI:** a code PR runs all 10 checks (~22-35 min); poll in bounded foreground loops (write `$CLAUDE_JOB_DIR/tmp/poll.sh` again: `gh pr checks <pr> -R Omarmarei/Lablo --json name,bucket --jq ...`, 60 s rounds, 8 rounds a call, stop when nothing is pending); `rerun --failed` only after the whole run ends.
- **`.github/scripts/changes.mjs` is SHARED.** A PR that touches it runs every CI job.
- **A network drop stops a background leg with no report** (memory `relay-network-drop`).

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, check `git diff --cached --name-only`, run rights-names after `git add`.
- **While a PR's CI runs:** work on the next step uncommitted. The PR's head is the relay branch: commit nothing new until the merge, then `git merge --ff-only origin/main`, then commit (memory `iptv-relay-overlap-ci`).
- **PR routine:**
  1. the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`; write `$CLAUDE_JOB_DIR/tmp/scan.sh` again: added lines, then IPv4 outside TEST-NET/10.x/127, emails but the no-reply one, key/token assignments, `sk_live|AKIA|ghp_|-----BEGIN`, 40+ character quoted base64). A hit already on `origin/main` (`git log origin/main -S"<value>"`) is no new exposure;
  2. push the branch while private (no PR, no CI);
  3. flip public with the exact command alone in its Bash call: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`;
  4. wait ~25 s, then `gh pr create`;
  5. confirm 10 checks (6 for docs only; `skipping` counts);
  6. merge on green (`gh pr merge <n> --merge`, branch kept);
  7. confirm no run is in progress, then flip private, alone in its Bash call.
- **Publish-safe repo:** no secrets, no personal data; no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks; no rights-holder names (invented samples: Cedar, Falcon, Lumen, Oasis); never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK. A new migration stays local and joins omar-checklist §6.
- **TVs:** 79f and 80i wait (option C); the Samsung smoke is this leg's (340), only if the TV answers by itself; never ask Omar to act at a TV.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added no decision. Still waiting: §2's calls; §3's privacy line and counsel; §5's 50 live rooms per address; §1's no-ID question; §6's step-34 migrations (both sync migrations among them).

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent: the Samsung Partner application (was due 1 Dec); the store tickets (was due 3 Dec); the publishing company and counsel (5 Dec); step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
