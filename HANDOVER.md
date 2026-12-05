# Lablo IPTV: relay leg 318 opening prompt (written by leg 317, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-316** did every step up to 79e2. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 317 (this one): 79e3 done, PR #339 merged as `b5cea19`** (CI 10/10 on the first run). **79e is ticked**, so step 79 is done except 79f.
  - **Mutation** (`artifacts/mutate79e3.py`): 18 mutants of the approval's guards, each run against the whole `tv-helpers` project in English. 11 were killed at first, each read at its assertion.
  - **The 7 survivors got checks, then 18/18:**
    - a new en-only e2e, "the approval's PIN (step 79e3)" in `e2e/phone-remote-api.spec.ts` (about line 2392): "Allow" on a TV with a PIN opens the pad; its BACK refuses the phone; the PIN keeps it; the question's end refuses it (`page.clock`);
    - 79b3a's test: a hello with Mum's key and another pair's proof, refused;
    - 79d1's Gran: a `text`, refused, and a hide of the locked group, `missing`.
  - **Docs:** ADR-017 and architecture.md "Built in step 79e3" and "Step 79e as a whole"; runbook web.md "The approval's guards, end to end".
  - **omar-checklist §6** now lists 79f under "On the real TVs".
- **79f is `[needs TV]`** (a helper on mobile data editing the LG). Option C applies (RELAY line 543: no TV checks until the build-out is done). It waits in omar-checklist §6. Leave it unticked and go on.
- **Next: step 80, sync across TVs** (Phase 17, PLAN-2 §6.2). Refine it first, then write **80a, ADR-018**.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3769-3803:** step 80, with its "Refine first against" list and 80a-80i.
2. **docs/PLAN-2.md §6.2** (line 245, "The Lablo code and sync across TVs (#6)"). Read that section only.
3. **The refine list:**
   - step 73 in RELAY (grep `- \[x\] 73`; read its head and refined blocks, not every leg's row);
   - `packages/data/src/profile.ts` (version 9, migrations at :368-389);
   - `backup-service.ts` and `logins.ts:123-140`;
   - `packages/protocol/src/backup-limits.ts`;
   - `apps/web/src/server/backup.ts`.
4. **For the ADR's shape:** `docs/adr/ADR-016-licence-trial-token-household.md` (the household key that sync's keys come from), and `docs/adr/README.md` (the index to add ADR-018 to).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, `8ada1cd` (the tick), `de31973` (the work), all pushed.
   - `origin/main` is `b5cea19`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Refine step 80** (a "Refined in leg 318" block under it, as leg 315 did for 79e). Name what exists already (the backup's sealing, the household key, the profile's sections) and what 80a-80i need. Split or merge sub-steps if the 9-leg estimate is off.
   - A real trade-off that only Omar can settle goes into omar-checklist §2 as a default you pick. Only a call that blocks the ADR is a needs-you stop.
3. **80a, ADR-018:**
   - the sections (favourites and lists, channel edits, groups, progress and shows, recents, settings; sources only with "Include logins and links" on);
   - sealed under keys from the household key, with revisions and merge rules per section.
   - Add it to the ADR index and to architecture.md. "Standard done" for a docs-only step means docs, the gates that apply, and the PR routine.
4. **The PR routine** (below), then tick and log as usual.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `8ada1cd` (the tick), `de31973` (the work), all pushed.
  - The branch lacks main's merge commits; that is harmless. **Don't rebase.**
- **origin/main** is `b5cea19` (PR #339). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker Desktop is running with `lablo-web-postgres-1` up. **Nothing is in production.**
- **Gitignored but present:**
  - `apps/web/.next`: a clean build at `177c50e` (no web source changed since);
  - `dist/`: built at `9bcd7a3`'s sources;
  - `artifacts/`:
    - `mutate79e3.py` and `mutate79e3-out/`;
    - `e2e-web-317-full.log`, `e2e-79e3-1.log`, `e2e-78b2-rerun-317.log`;
    - `test-317.log`, `typecheck-317.log`, `lint-317.log`.
- **Nothing is running.**

## Verified vs not
- **Verified at `de31973`:**
  - CI 10/10 on PR #339;
  - locally, the full `pnpm test` (505 files, 14,726 passed), typecheck, lint, rights-names;
  - `e2e:web --workers=2`: 146 passed and 1 failed, step 78b2's latency test (`ack < sent` by 38 ms, the known flake), which passed on its rerun by `file:line`.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (317):**
- **Guard mutants against all the step-79 e2e at once:** `pnpm exec playwright test -c playwright.web.config.ts --project=tv-helpers --workers=1 --grep-invert=ar-SA`.
  - Keep it unquoted. `--grep=en-US` would drop locale-less titles such as 79b3a's.
  - It takes about 75 s a mutant; run 3 or 4 per foreground call. Each kill names its test and line.
  - Memory: `mutation-script-windows`, leg 317.
- **A TV question's timeout in e2e:**
  - Call `page.clock.install()` before `addXtreamAndWatch`, then `page.clock.fastForward(RELAY_TRUST_ASK_MS + 1_000)` while the alert shows. Main's alert host fires `timeout`; the relay worker and the Node phone keep real time.
  - With a PIN set, "Allow" focuses `pin/pad/0`.
  - Memory: `iptv-ui-test-gotchas`, leg 317.
- **A late kill is still a kill.** The timeout mutant opened the PIN pad instead of refusing, and the phone saw `ended` once the room's 30 s ran out. Read each kill at the assertion that failed.
- **`artifacts/` is gitignored:** a runbook must not point at a mutation script. Give the command instead.

**Still true from earlier legs** (full lists: `git show 4bbac5c:HANDOVER.md`, `git show 4889bbb:HANDOVER.md`):
- **Never import `playwright.web.config.ts` in a unit test:** its `web-db` import throws in CI's unit job.
- **Never edit `apps/relay/wrangler.e2e.json`, TV sources or web sources while an e2e runs.**
- **Relay joins:**
  - a new helper e2e needs "(step 79" in its title;
  - a new spec file must join `tv-helpers`' `testMatch` and `changes.mjs`'s web list and `NOT_TV`.
- **A room lives 30 s in e2e** (`LABLO_RELAY_TTL_MS`).
- **"Allow" asks a set PIN first:** keep the helpers first, then `restartWith(page, { parental: pinFields(PIN) }, ...)`.
- **`toMatchObject({ problems: {} })` matches any object;** use `toEqual`.
- **Test credentials live in the mock fixture only** (CLAUDE.md).
- **Front addresses:** the next spec with a front takes `10.239.x`.
- **Mutation:**
  - write the list first;
  - check each kill's assertion;
  - a quoted `-g` under `cmd /c` finds no tests (a fake kill);
  - a reaped run leaves its mutant in place: `git restore` it.
- **Editing:**
  - use Edit and Write only (no heredoc or inline-script edits, memory files included);
  - commit messages go through `git commit -F - <<'EOF'`;
  - use absolute paths;
  - Python needs `-I -X utf8`;
  - foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **CI:**
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each;
  - poll with `--json bucket --jq` in bounded loops (write a `poll.sh` in the job tmp; leg 317's took the PR number and a limit);
  - `rerun --failed` works only after the whole run ends.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`.
- **PR routine:**
  1. run the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`);
  2. flip public with the exact command alone in its Bash call, then wait 25 s;
  3. push, then `gh pr create`;
  4. wait 30 s, then confirm 10 checks (6 for docs only; `skipping` counts);
  5. merge on green (merge commit, branch kept);
  6. flip private, alone in its Bash call.
- **Publish-safe repo:** no secrets; no addresses except TEST-NET and 2001:db8::; no personal data; no rights-holder names; no vendor SDKs or their test keys. Never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **TVs:** 79f waits (option C). The next Samsung smoke is due in leg 320, only if the TV answers by itself.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md); this leg added none (only 79f in §6's TV list). Still waiting: §2's calls (including the two 79d3 defaults), §3's privacy line and counsel, §5's 50 live rooms per address, §1's no-ID question, and §6's step-34 migrations.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
