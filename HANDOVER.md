# Lablo IPTV: relay leg 369 opening prompt (written by leg 368, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America. **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-367:** every step up to 82c1, and 82c2 built.
- **Leg 368 (this one):**
  - **82c2 (list density) is done and ticked.** Text-fit mutants 2/2, full suite 15,535. **PR #377 merged as `d980089`** after four CI runs:
    - **Run 1:** `verify (e2e 2/2)` was cancelled at its 25-minute cap with all 185 tests green. Text-fit's four runs take about 3 minutes each, and the shard took 20 minutes at PR #376. Fix: **ci.yml's e2e shards' cap is now 35** (`a3d9e28`).
    - **Runs 2-3:** tv-bundle.spec.ts:213 (82c1's test) counted en-settings.js's third miss as 2 on CI. Fixed in `6ddb82e`, which waits for the failed phase before each "Try again", and `15f9e8a`, which stops counting that third miss. Run 2 also hit the extras unit flake and the XX:59 text-fit trap.
    - **Run 4:** media's player-media.spec.ts:937 failed once and was green on `rerun --failed`.
  - **82c3 (channel logos): built and committed as `50823a7`, then a mid-step stop at the context check. Not in a PR yet.**
    - Settings › Appearance gets a 4th row, "Channel logos" (Off, Small, Large), kept in `player.options.logos`.
    - Each live row gets a box after the number: 72 or 128 px wide, the row's inside less 8 px tall, on `--color-plate`. The logos load after the window rests, the focused row first, held while a key is down, failures remembered.
    - **Two changes found against the code:**
      - **With logos on, badges may take all but 64 px of the name's part** (live.css `.live__channels--logos .z-row__badges`). Beside the preview, Arabic's "Catch-up" at Larger text needs 207 of the 296 px left, and text-fit cut it.
      - **Compact boxes are narrower: 48 and 88 px.**
    - `03ef6ed` holds RELAY.md: the 82c2 tick, the 82c3 note and log row 368.
- **81h stays unticked** (`[needs TV]`, option C: the TV checks wait until the build-out is done).

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md lines **4403-4411**: 82c3's `Done when`, leg 368's note and its "Left, in order" list.
2. Memory:
   - **iptv-css-pipeline-gotchas**: leg 368's line, the badges-half rule with a box.
   - **iptv-ci-media-ffmpeg-apt**: leg 368's three lines (the 35-minute cap, tv-bundle's console count, the flakes).
   - **iptv-player-settings-rows**: leg 368's line, the pins a 5th Appearance row moves.
   - **gh-pr-checks-watch-race** and **iptv-repo-public-lablo**, for the PR routine.
   - **mutation-script-windows**.
3. Don't reread the code. Read it only if a check or a mutant fails.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -4` shows the leg-368 handover commit, then `03ef6ed`, `50823a7`, `d980089`.
   - `origin/main` is `d980089`, and the relay branch is pushed.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Run 82c3's mutation:**
   - First `python -I -X utf8 "<wt>/artifacts/mutate82c3-list.py"`, which rebuilds `artifacts/mutate82c3.py` with text-fit's current test line (134). Then `python -I -X utf8 "<wt>/artifacts/mutate82c3.py" patterns`, which should report 30 with none bad.
   - Run it in groups, in the background or the foreground (600000 ms):
     - `run control-u u` (17 unit, about 2 minutes);
     - `run control-e e` (10 e2e on the dev server, about 4 minutes);
     - `run control-t t` (3 text-fit, about 8 minutes).
   - Out files are in `artifacts/mutate82c3-out/`. Check that each kill fails its own assertion. A mutant left in a source after a crash shows in `git status`: restore it with `git checkout -- <file>`.
   - Possible survivors to look at:
     - u14/set-no-bump: LiveApp reads `live.logos.value`, so the bump may be redundant.
     - e09/box-not-at-start: `afterNumber` should catch it.
   - Fix a test, or note an equivalent mutant in the plan.
3. **PR routine** (below). The title is something like `feat(live): "Channel logos" Off, Small and Large (step 82c3)`. Expect e2e 2/2 to take about 24-26 minutes (the cap is 35). Merge on green CI.
4. **Tick 82c3** in RELAY.md (82c is done when 82c3 is) and add a log row. Then **82d (a channel grid view, as a lazy file)**: refine it first against the code.
   - settings.js has about 6.7 KB left.
   - Any new row part must fit the badges sum above.
5. After that: 82e (guide density), 82f (engines for every theme and density).

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
- Commits: the leg-368 handover commit, then `03ef6ed`, `50823a7`, `d980089` (= origin/main), `15f9e8a`, `6ddb82e`, `a3d9e28`.
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing is running. Nothing is in production.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched (its `.wrangler/` is untracked and not ours).
- Gitignored but present:
  - `dist/`, built at 82c3's code;
  - `artifacts/mutate82c3-list.py`, `artifacts/mutate82c3.py`, and the 82c2 scripts and outputs;
  - text-fit's screenshots `artifacts/screenshots/text-fit/*logos*`.

## Verified vs not
- **Verified:**
  - 82c2 is merged with 10 green checks.
  - For 82c3:
    - unit tests (live-state's 6 logo tests, player-settings(-view), player-memory, ListRow's box, the fixtures, parental-view's hint);
    - full suite 15,565; typecheck, lint, rights-names;
    - e2e: channel-logos.spec.ts (new; en, ar), text-fit's four (with Compact and two-line rows carrying Large logos beside the preview), list-density, themes, tv-bundle:213;
    - `build:tv`: main.js 475.5 of 500, settings.js 193.3 of 200, en-settings.js 25.1 (Tizen; webOS main.js 463.5);
    - `ar-large-live-compact-logos` checked by eye: badges whole, names cut, boxes after the numbers.
- **Not yet:**
  - 82c3's mutation, PR and CI.
  - Chromium 68 for logos and density (82f).
  - Real TVs (option C).
  - Migrations and deploys: none (DoD 3-4 are N/A until step 34).

## Gotchas (this leg's are in memory too)
- **Text-fit's test line moved to 134.** Run e2e by `file:line`, and find the line first with `grep -n "test(\`every screen" e2e/text-fit.spec.ts`. A stale line runs nothing, and that is no failure.
- **Any box before a ListRow's name breaks "badges at most half" beside the preview.** A new row part has to leave the name's part at least 438 px, or relax the badges, as `.live__channels--logos` does.
- **CI e2e 2/2 is near 25 minutes now.** Add a third shard when it nears 35:
  - `--shard=N/3`;
  - test/ci-changes.test.ts:323 pins the part names;
  - the check count becomes 11.
  - Before rerunning a cancelled shard, read its log for "all green but out of time".
- **Never count a third miss of one file from `ERR_FILE_NOT_FOUND` console messages.** CI doesn't always log it. A lazy screen's retry in e2e waits for `data-phase=failed` before the next OK.
- **Known CI flakes:**
  - the extras unit test (tv-data-engine-extras.test.ts:159);
  - XX:59 text-fit and reminders;
  - player-media.spec.ts:937;
  - for each: `gh run rerun <run> --failed`.
- **Logos aren't counted in live's `pending`** (pictures, not data). Off clears the loader. `logo(url)` is just `loader.src(url)`.
- **Slips this leg:**
  - one Bash call used `cd` (the session's cwd is the worktree now; harmless);
  - one small patch went through a heredoc and one through `python -c` (both checked clean).
  - Use Write/Edit, `--dir` and `git -C`.
- **Sizes:**
  - main.js: 475.5 of 500.
  - settings.js: 193.3 of 200, about 6.7 KB left.
  - en-settings.js: 25.1.
  - query worker: 146.0 of 150. sync: 153.0 of 160.
- **Still true:**
  - Settings' words go in en-settings.ts.
  - Pictures sit on `--color-plate`.
  - Worker code: no zod, `.split(`, `Map`, `Set`, `new RegExp` or array spread.
  - Never run prettier.
  - Commit messages via `git commit -F` with a job-tmp file.
  - Don't edit TV sources while an e2e runs.
  - The merge and each visibility flip run alone in their Bash call.

## Working rules
- **Git:**
  - Never call EnterWorktree.
  - Use `git -C "<wt>"` and absolute paths.
  - Use a scoped `git add`, then check `git diff --cached --name-only`.
  - Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR. Build the next step uncommitted; RELAY.md ticks wait for the tick commit after the merge.
- **PR routine:**
  1. Secrets scan on `origin/main..HEAD`. Copy `C:/Users/Omarm/.claude/jobs/a6656b93/tmp/scan.sh` and `poll.sh` into your job's tmp; `C:/Users/Omarm/.claude/jobs/d4f7c7ee/tmp/` has them too. The crypto test vectors' base64 is expected.
  2. Push while the repo is private.
  3. `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`, alone in its Bash call.
  4. Check the visibility says PUBLIC, then `gh pr create`.
  5. After about 25 s, run `poll.sh <n>` in the background, and confirm 10 checks.
  6. On green, `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
  7. Confirm no run is in progress or queued.
  8. Flip private, alone in its call.
  9. Fast-forward the relay branch to the merge commit, then make the tick commit.
- **Publish-safe repo:**
  - No secrets or personal data.
  - Addresses: only TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (the next free one is 10.237).
  - No rights-holder names.
  - Never call Paymentwall's or Cloudflare's API. Never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **The Samsung smoke** is due at leg 370, only if the TV answers by itself.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none.

The layout choices are inside the plan, and Omar can change any of them:
- badges may take all but 64 px with logos on;
- Compact boxes are 48 and 88 px;
- the CI cap is 35 minutes.

Still waiting:
- §2's calls.
- §3's privacy line and counsel.
- §5's 50 live rooms per address.
- §1's no-ID question.
- §6's step-34 migrations.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **Legs left:** about 50-60 for 82c3-86, plus about 10-15 for the held TV checks. The cap is 500 (leg 368 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
