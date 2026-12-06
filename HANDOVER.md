# Lablo IPTV: relay leg 362 opening prompt (written by leg 361, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America. **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-359:** every step up to 81g3 (81f merged as PR #372, `3c4ffb8`; 81g1 `6c83f0a`, 81g2 `6d46958`, 81g3 `bdddbcf` on the relay branch, unmerged).
- **Leg 360:** Omar's budget answer (option 1): **only the sync worker gets 160 KB** (`ba98f96`, budgets.ts + test + ADR-003). It began the `viewers` section and was then **stopped by the watcher** about 10 minutes in: the watcher took leg 359's old report (seq 396, `"session": 359`) as leg 360's (memory `relay-stale-report-kills-leg`).
- **Leg 361 (this one):** took leg 360's uncommitted section from the worktree (checked against its transcript) and finished it:
  - `2dbdf21`: **the `viewers` sync section** (`packages/data/src/sync-viewers.ts`) and **the cascade** (a removed viewer's fav/watch/recent entries become tombstones, in `stampSections`); `viewers` appended to `SYNC_SECTIONS`, crypto vectors regenerated; +16 tests.
  - `a7e65fc`: **unit mutation of 81g1-81g4**: 43 mutants, 42 killed, 1 equivalent; 3 tests added for the first run's survivors.
  - Detail: RELAY.md under 81g4 (grep `- \[ \] 81g4.`), log rows 360-361.
- **81g4 still needs:** the e2e in en and ar with two TVs, an e2e mutation group, and the PR for 81g1-81g4.

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md 81g4's block (grep `- \[ \] 81g4.`, about 10 lines): the e2e's scope, the known limits, "Left, in order".
2. `packages/data/src/sync-viewers.ts` lines 1-30 (the header: the section's rules).
3. For the e2e, grep the helpers first, then read only what you reuse:
   - `e2e/sync-tvs-api.spec.ts` (two TVs syncing, legs 340-341: making two TVs, a front each, the sync switch Off/On to sync now);
   - `e2e/viewers-page.spec.ts` (Settings › Viewers: add, rename, kids allow-list, remove);
   - `e2e/backup-logins.spec.ts` (a backup with "Include logins and links" off).
   - Memory: iptv-web-backend-gotchas (legs 340-342), iptv-ui-test-gotchas (leg 279: a new `-api` spec goes in both playwright lists; leg 294; leg 309: "Allow" asks a set PIN).

## Next steps, in order
1. **Check the state:** `git -C "<wt>" status` clean; `log --oneline -5` shows the handover commit, then `a7e65fc`, `2dbdf21`, `ba98f96`, `12d7ddc`; `origin/main` still `3c4ffb8`; the relay branch pushed; `gh repo view Omarmarei/Lablo --json visibility` PRIVATE. Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **The e2e, en and ar, two TVs** (a new spec such as `e2e/sync-viewers-api.spec.ts`, or added to sync-tvs-api.spec.ts):
   - TV A adds an adult viewer with a favourite in its own list, and a kids viewer whose allow-list holds its own list and a group; A syncs.
   - TV B joins the household and syncs. It shows both viewers (names, colours) in Settings › Viewers or the picker. Switching to the adult shows its favourite; the kids viewer sees only its allowed list.
   - A removes a viewer and both sync: B no longer has it. If B was watching as it, B falls back to the main viewer.
   - A backup with logins off and viewers (81g1): a viewer's played channel has no `url`/`catchup` in the export.
   - Seed one viewer with nothing set (leg 357's lesson).
3. **An e2e group in `artifacts/mutate81g.py`** (gitignored): a few g4 mutants (`g4h/data-lost`, `g4k/main-name-local`, `g4l/no-cascade`, `g4n/no-second-apply`), each running the whole spec by `file:line` (memory mutation-script-windows, legs 282 and 340). Check each kill's assertion.
4. **The PR for 81g1-81g4** under the PR routine below. Then tick 81g4 and 81g (standard done: e2e, green CI, merged).
5. After 81g: **81h is `[needs TV]`** (option C: leave it unticked). Then Phase 18 (grep `### Phase 18`): refine 82a against the files its block lists.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed: (the leg-361 handover commit), `a7e65fc`, `2dbdf21`, `ba98f96`, `12d7ddc`, `10a4b85`, `bdddbcf`, `dcc67d8`, `6d46958`, `6c83f0a`, `5cddf0f`, `4d4853e`, `3c4ffb8` (= origin/main). Nothing uncommitted.
- No PR open. Repo PRIVATE. Nothing running. Nothing in production. Main checkout `D:/Claude Code PlayGround/IPTV` never touched (its `.wrangler/` is untracked and not ours).
- Gitignored but present: `dist/` (built at `2dbdf21`'s code), `artifacts/mutate81g.py`, `artifacts/mutate81g-out/`.

## Verified vs not
- **Verified locally:** full suite 15,446 passed; typecheck; lint on the changed files; rights-names; `build:tv` all ok: **sync 153.0 of 160 KB**, query 146.0, backup 134.1, ingest 129.7 of 150, main.js 496.9 unchanged. Unit mutation 42/43 (g2g equivalent: `VIEWER_CAPS.channels` = `MAX_CHANNELS` = 20).
- **Not yet:** e2e for 81g; CI for 81g1-81g4; anything on a real TV (option C). **The Samsung smoke due at leg 360 was skipped** (leg 360 was cut short); the next one is due at leg 365, only if the TV answers by itself. Migrations and deploys: none (DoD 3-4 N/A until step 34).

## Gotchas
- **The section's design** (sync-viewers.ts header):
  - `v:<vid>` items `{name, colour, kind, kids?}`. A kids allow-list is `{lists: [lid…], groups: [{sid, kind, name}…]}`, sorted. Its lists are the viewer's **own** lists (`ids.lists['<vid>/<local id>']`).
  - Base entries this TV can't map stay in the values (pending). At an apply, this TV's own entries it can't send yet are kept.
  - Registers `main` (`{name, colour}`) and `order`. Cap 4 (`SECTION_LAYOUTS.viewers`).
  - Applied after `sources` and before `fav`, then once more in `settle` after `fav`, so a kids allow-list picks up the lists fav brought.
  - A viewer the household lacks goes from this TV with its data. The one watching then reads as the main viewer at once (81b1's fallback in query-service `viewer()`/`profile()`).
  - The cascade only runs where `viewers` is stamped in the same `stampSections` call.
- **Known limits (accepted, recorded in RELAY 81g4):** if two TVs hold more than 4 viewers between them at a first sync, the oldest are dropped with their data. A removed viewer's fav registers stay in the document.
- **A new sync section's touch list:** memory iptv-data-layer-test-gotchas (leg 361). The `SECTIONS` fixture includes `viewers`; sync-service.test.ts counts slots by `SECTIONS.length`.
- **Sizes:** the query worker is now the tightest at 146.0 of 150. Every writer worker reaches the section through sync-state → sync-sections → sync-viewers.
- **Mutation speed:** about 6 s a mutant with `vitest run packages/data/src/sync packages/core/src/sync-merge`.
- **Relay:** if the worktree has changes this handover doesn't explain, check `watcher.log` and `report.json`'s `session` before stopping (memory relay-stale-report-kills-leg).
- **Still true:**
  - a field added to `ViewerData` must be read in `dataOf`;
  - worker code: no zod, `.split(`, `Map`, `Set`, `new RegExp` or array spread;
  - never run prettier; never `cd` in Bash; Edit/Write only; commit messages via `git commit -F` with a job-tmp file.
  - CI flakes: `sync-tvs-api.spec.ts:511`, text-fit at XX:59, `telemetry.spec.ts:423` (`gh run rerun <run> --failed` once the run has ended).

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use a scoped `git add`, check `git diff --cached --name-only`, and run rights-names (`npx vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR.
- **PR routine:**
  1. Run the secrets scan on `origin/main..HEAD`. Write `$CLAUDE_JOB_DIR/tmp/scan.sh` again (leg 357's copy: `C:/Users/Omarm/.claude/jobs/b498b2ae/tmp/scan.sh`, with `poll.sh` beside it). It checks the added lines for IPv4 outside TEST-NET, 10.x and 127; emails other than the no-reply one; key or token assignments; `sk_live|AKIA|ghp_|-----BEGIN`; quoted base64 of 40 characters or more.
  2. Push while the repo is private.
  3. Flip it public with this exact command alone in its Bash call: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  4. Wait about 25 s, then `gh pr create`.
  5. Confirm 10 checks.
  6. Merge on green: `gh pr merge <n> --merge`.
  7. Confirm no run is in progress or queued, then flip private, alone in its Bash call.
- **Publish-safe repo:** no secrets or personal data; only TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (the next free one is 10.237); no rights-holder names; never call Paymentwall's or Cloudflare's API; never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **TVs:** 79f, 80i and 81h wait (option C). Samsung smoke every 5th leg, only if the TV answers by itself.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none (the budget question is answered: option 1, done in `ba98f96`). Still waiting: §2's calls; §3's privacy line and counsel; §5's 50 live rooms per address; §1's no-ID question; §6's step-34 migrations.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent: the Samsung Partner application (was due 1 Dec); the store tickets (was due 3 Dec); the publishing company and counsel (5 Dec); step 34's accounts and keys (10 Dec).
- **The relay watcher took a stale report** (leg 360 was stopped mid-step): relay.py compares only `seq`, not the report's `session`. The suggested fix is in memory relay-stale-report-kills-leg; Omar's call.
- **No secret to rotate** is pending from this run.
