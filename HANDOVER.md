# Lablo IPTV: relay leg 338 opening prompt (written by leg 337, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-336** did every step up to 80f2 (main's apply of a sync, PR #355 as `976a2db`). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 337 (this one): 80f3 is partial** (a mid-step stop at the context check).
  - **Built and committed** (`1036c82`, pushed, no PR yet): Settings › Licence › Your TVs' "Keep this TV in sync" row.
    - `apps/tv/src/licence/screens/seats.ts`: `syncLine`, `syncMinutes`, `SYNC_TICK_MS` (30 s redraws while the list is open), a `sync` zone between `rows` and `actions`, `turnSync` with `skip` (one answer passed over when a run is in progress), `TvsScreen.sync`.
    - `SeatsScreens.tsx` + `licence.css`: the switch row (testids `licence-sync`, `licence-sync-value`, `licence-sync-line`; `data-line`, `aria-checked`).
    - Words `licence.sync*` in en-licence.ts and ar.ts; On/Off reuse `backup.on`/`backup.off`.
    - `sync-schedule.ts`: `at` (when the last answer came, set before `last`).
    - `household.ts`: `HouseholdSync`, `HouseholdHost.sync`; main.tsx passes `sync` in `household`. licence-page.ts forwards `now`/`timers`.
    - e2e: the moves past the new row (`two-tvs.ts`'s `moveTo`, licence-add-tv, licence-household), text-fit's new looks `licence-tvs-sync-failed` and `licence-tvs-sync-off`.
    - ADR-018 §G "Settled in step 80f3" (its mutation count still to fill).
  - **Green so far:** unit tests (licence/sync/i18n, 4,504), repo-wide typecheck, eslint of the changed files, `build:tv`, e2e `licence-seats`/`licence-add-tv`/`licence-household`/`licence-two-tvs` 9/9, `text-fit` 4/4, rights-names.
  - `5d87384`: RELAY's 80f3 "Built in leg 337" and "Left, in order" notes and a `partial` log row.
- **main.js is 499.6 of 500 KB (Tizen): 0.4 KB left.** licence.js 63.8 of 200.
- **The Samsung smoke** is next due at leg 340.
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md:** grep `80f3, the UI` (about line 3981) and read that line and the two notes under it.
2. **ADR-018** `docs/adr/ADR-018-sync-across-tvs.md`: grep `Settled in step 80f3` (the block under it).
3. Only if a check fails: `apps/tv/src/licence/screens/seats.ts` (grep `Keep this TV in sync`, `turnSync`, `tick`), `e2e/licence-seats-api.spec.ts` (grep `step 80f3`).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status`: only these two uncommitted, deliberately (not run yet, see step 2):
     - `e2e/licence-seats-api.spec.ts`: a new step after "Make a Lablo code, then Your TVs": the row is On (`data-line` `waiting` or `synced`, depending on whether the app's first pull came before the code was made); OK turns it off (line `licence.syncOff`, `aria-checked` false); OK again syncs with the real API at once: `data-line` `synced`, "Synced just now." / "تمت المزامنة للتو.", exactly one more POST `/v1/sync/pull`, every `/v1/sync/*` POST 200, at least 2 in all; then UP to `licence-tvs/rows/0`;
     - `e2e/licence-add-tv-api.spec.ts`: `DOWN` to `licence-tvs/sync/0` before `DOWN` to `licence-tvs/actions/0`.
   - `log --oneline -4`: this handover's commit, `5d87384`, `1036c82`, `7ff56f9`. `origin/main` is `976a2db`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **`e2e:web` for the two -api specs:** `pnpm --dir "<wt>" e2e:web e2e/licence-seats-api.spec.ts e2e/licence-add-tv-api.spec.ts` (Docker's `lablo-web-postgres-1` up; `pnpm build:web` first if the web build is missing; apps/web is unchanged since leg 334's e2e:web run). This is the first time the TV's own sync worker meets the real API in e2e. If the row says `failed` or `gone`, check that `e2e/api-front.ts` forwards `/v1/sync/*` (and its preflight) and read the front's `forwarded` statuses. Commit both specs once green.
3. **Mutation:** `python -I -X utf8 artifacts/mutate80f3.py patterns` (expect `patterns: 43, bad: []`), then `run` in foreground pages of about 8 by name prefix (`run control-seats m01 m02 …`; 44 entries in all: 40 mutants, 4 controls; each about 10 s). The list is `artifacts/mut-80f3.md`. Check each kill is on its intended test (outputs in `artifacts/mutate80f3-out/`). After a reaped run, check `git status` for a mutant left in place. Then put the count in ADR-018 §G's 80f3 block (replace "the run is the next leg's").
4. **The rest of the standard done:** the full suite, repo-wide lint, `verify:engines` on Chromium 68 (`pnpm build:tv` first; main.js must stay ≤ 500 KB).
5. **The PR routine** (below). After the merge: `git merge --ff-only origin/main`, tick 80f3 **and** 80f in RELAY with a log row.
6. **Then 80g** (grep RELAY for `80g. **With the backup.**`): a wiped TV restores from its backup, then pulls. Test that order. 80g also adds a run-now when joining starts a first sync (`keep(true)` already runs at once).

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed. Commits, newest first: this handover's, `5d87384` (RELAY note), `1036c82` (80f3 part 1), `7ff56f9` (leg 336's handover), `b11fe62`, `976a2db` (PR #355's merge).
- **Uncommitted, deliberately:** the two -api specs above (not run yet).
- **origin/main** is `976a2db`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` up; both local databases have every migration; **nothing is in production.**
- **Gitignored but present:** `dist/` (built at `1036c82`'s sources), `artifacts/mut-80f3.md`, `artifacts/mutate80f3.py`, `artifacts/screenshots/text-fit/*-licence-tvs-sync-*.png`.
- **Nothing is running.**

## Verified vs not
- **Verified at `1036c82`:** the unit tests above, typecheck, lint of the changed files, `build:tv`, e2e 9/9 and text-fit 4/4 (five TVs plus the row with its longest line, `failed`, in en/ar × Larger text), rights-names.
- **Not verified:** the two -api specs (e2e:web), mutation, the full suite, repo-wide lint, `verify:engines`, CI. main.tsx's `sync,` has no unit test: the real-API e2e is what sees it.
- **Migrations and deploys:** none this leg. The two sync migrations stay local, in omar-checklist §6 for step 34. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (337):**
- **A signal fake that reuses one answer object notifies once** (`Object.is`). Real worker answers are fresh objects, so `fakeSync().answer` in seats.test.ts copies each one (memory `iptv-ui-test-gotchas`, leg 337).
- **`page.route` intercepts a dedicated worker's fetch.** text-fit forces the row's `failed` line by fulfilling `**/v1/sync/pull` with 503; a worker's failed request never reaches `trackErrors`.
- **Before the first answer the switch reads On** (the default), by design (ADR-018 §G 80f3). A TV whose switch is off shows On for those ~10 s.
- **The row is only on the kept code's list:** a typed code's list (the "See the TVs" path) has no sync zone, so DOWN from its last TV still goes straight to the buttons.
- **On the kept list, DOWN from the last TV lands on `licence-tvs/sync/0`**, then `licence-tvs/actions/0`. Any new e2e move to the buttons needs that extra step (`moveTo` in `e2e/two-tvs.ts` knows it).
- **Never edit TV sources while an e2e runs** (Vite reloads): this leg waited for text-fit before a one-line change.

**From leg 336, still true:**
- **`refreshNow()` reads only the guides;** `refreshNow(true)` is a whole check.
- **A synced change calls `backup.changed()`, never `sync.changed()`.**
- **A scheduler test that resolves a held pass must `await settle()` first.**
- **The sync worker is 141.5 of 150 KB.** Measure before adding to it.
- **The Samsung smoke check is two commands:** `ipconfig | grep -i ipv4`, then `curl -s -m 5 -o /dev/null -w "%{http_code}" http://10.50.231.x:8001/api/v2/`. A PC on 192.168.1.x means skip it.

**Still true from earlier legs** (full lists: `git show 2d43d74:HANDOVER.md`):
- **`verify (unit)`'s extras flake** (`test/tv-data-engine-extras.test.ts:195`): wait for the whole run to end, then `gh run rerun <run> --failed`.
- **For `e2e:web` after a new migration:** `prisma migrate deploy` on the dev database first (local only), then `pnpm build:web`.
- **A new licence.js option must be forwarded by its host:** that is why `sync` rides inside `household`.
- **A new Settings row breaks 4 other test files** (memory `iptv-ui-test-gotchas`, leg 294).
- **Buttons carry `data-state`; `licence-tvs` is shared with the list:** pick the list by `[data-count]`.
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread; own-property reads only.
- **Mutation:** a passing control per file; check each kill's test; never a loop-making mutant; a reaped run leaves its mutant in place.
- **Editing:** Edit and Write only, never a heredoc; commit messages through `git commit -F` with a job-tmp file; absolute paths; foreground `sleep` is refused (use `timeout N tail -f /dev/null`).
- **CI:** a code PR runs all 10 checks (~25 min); poll in bounded foreground loops (write `$CLAUDE_JOB_DIR/tmp/poll.sh` again); `rerun --failed` only after the whole run ends.
- **`.github/scripts/changes.mjs` is SHARED.** A PR that touches it runs every CI job.
- **A network drop stops a background leg with no report** (memory `relay-network-drop`).

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, check `git diff --cached --name-only`, run rights-names after `git add`.
- **While a PR's CI runs:** work on the next step uncommitted. After the merge, `git merge --ff-only origin/main`, then commit (memory `iptv-relay-overlap-ci`).
- **PR routine:**
  1. the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`; write `$CLAUDE_JOB_DIR/tmp/scan.sh` again). A hit already on `origin/main` (`git log origin/main -S"<value>"`) is no new exposure;
  2. push the branch while private (no PR, no CI);
  3. flip public with the exact command alone in its Bash call;
  4. wait ~25 s, then `gh pr create`;
  5. confirm 10 checks (6 for docs only; `skipping` counts);
  6. merge on green (merge commit, branch kept);
  7. confirm no run is in progress, then flip private, alone in its Bash call.
- **Publish-safe repo:** no secrets, no personal data; no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks; no rights-holder names (invented samples: Cedar, Falcon, Lumen, Oasis); never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK. A new migration stays local and joins omar-checklist §6.
- **TVs:** 79f and 80i wait (option C); the next Samsung smoke is at leg 340, only if the TV answers by itself; never ask Omar to act at a TV.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added no decision. Still waiting: §2's calls; §3's privacy line and counsel; §5's 50 live rooms per address; §1's no-ID question; §6's step-34 migrations (both sync migrations among them).

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent: the Samsung Partner application (was due 1 Dec); the store tickets (was due 3 Dec); the publishing company and counsel (5 Dec); step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
