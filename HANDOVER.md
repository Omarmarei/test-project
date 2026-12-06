# Lablo IPTV: relay leg 372 opening prompt (written by leg 371, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America. **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-370:** every step up to 82d (merged, PR #379 = `ad46b3b`).
- **Leg 371 (this one): 82e (guide density) refined, built and committed (`3373207`), mid-step stop at the context check.** Not in a PR yet.
  - **The setting:** Settings › Appearance's **6th row "Guide density": Normal, Compact**, kept in `player.options.guideDensity` (separate from the list's `density`). The guide reads it at each open.
  - **Compact** = `GUIDE_COMPACT` (packages/ui guide-layout.ts): rows of 52 px, 4 px apart, 7 px a minute, a 460 px channel column. That gives **14 rows and 3 hours** in the same 1,728 x 862 px box. Normal is unchanged: 9 rows of 80 px and 2 hours.
  - **Found and fixed:** "No information" was cut in Compact's 206 px 30-minute cells at Larger text (en and ar). Compact's placeholder cells now say **"No info" / "لا معلومات"** (`guide.noInfoShort`). text-fit never sees placeholders: its mock has no guide-less channel in the guide's view.
  - **Checked:**
    - units;
    - full suite (15,610, then the engines pin fixed);
    - typecheck (all packages), lint;
    - **e2e/guide-density.spec.ts** (new; en, ar);
    - text-fit's 4 runs with the new compact-guide step;
    - channel-logos, grid-view, list-density, themes, guide, guide-gallery (20/20);
    - `build:tv`: main.js **477.9** of 500, settings.js **194.0** of 200, en-settings.js 25.4;
    - seen by eye (artifacts/screenshots/guide-compact-*.png).
  - **The blocklist ride-along was NOT made.** The `configIdle()` wait proposed by leg 370 cannot help. The analysis and the new plan are in RELAY.md under 82e.
- **81h stays unticked** (`[needs TV]`, option C: the TV checks wait until the build-out is done).

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md lines **4436-4453**: 82e's refinement and leg 371's status, with its **"Left, in order"** list at line 4452 (it names the mutants). Then 82f, one line.
2. Memory:
   - **mutation-script-windows**;
   - **iptv-player-settings-rows** (leg 371's line);
   - **iptv-text-fit-check** (leg 371's line: placeholders);
   - **iptv-ci-media-ffmpeg-apt** (leg 371's blocklist line);
   - **gh-pr-checks-watch-race**, **iptv-repo-public-lablo**.
3. The mutation runner's shape: `artifacts/mutate82d-list.py` (gitignored; it builds `mutate82d.py` from `mutate82c3.py`). Read its head and one mutant of each kind (unit, e2e, text-fit), not the whole file.
4. For the blocklist wait: e2e/config-blocklist-play.spec.ts lines 80-96 (`blockedCard`) and 161-174 (the Arabic test).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `log --oneline -3` shows the leg-371 handover commit, then `3373207`, `3929771`;
   - `origin/main` is `ad46b3b`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Mutation for 82e, list written first** (`artifacts/mutate82e-list.py`, from mutate82d-list.py's shape). The mutants are those in RELAY.md line 4452, with a control per group.
   - Unit mutants (guide-grid, guide-state, player-memory, player-settings tests) take ~3 s each.
   - e2e mutants run e2e/guide-density.spec.ts (~14 s for both languages), by `file:line`.
   - The placeholder mutant ("No info" dropped) must die in guide-density's `placeholders()` check, not in text-fit.
   - Check each kill's assertion.
   - Don't edit TV sources while an e2e runs.
3. **The blocklist wait** (its own small commit in the same PR):
   - In the Arabic test (config-blocklist-play.spec.ts:161), add `await remote.expectFocus('live/channels/0')` before `remote.press('OK')`, as the English "at play" test does at line 121.
   - Before `blockedCard`, add `await expect(page.getByTestId('player')).toHaveAttribute('data-plays', '1')`, so a failure shows whether the player opened.
   - Run the spec `--repeat-each=5`.
4. **The PR routine** (below). Merge on green CI.
5. **Tick 82e** (with the merge commit), then log the merge.
6. Then:
   - **82f**: the engines run on Chromium 68 for every theme, density and the grid. tools/engines/src/guide.ts knows only the normal guide; draw the compact layout too.
   - **83**: growth links, web.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
- Commits: the leg-371 handover commit, then `3373207` (82e built), `3929771` (leg-370 handover), `1b500fe`, `ad46b3b` (= origin/main).
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing is running. Nothing is in production.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched (its `.wrangler/` is untracked and not ours).
- Gitignored but present: `dist/` (built at 82e's code), `artifacts/mutate82d*.py`, `artifacts/screenshots/guide-compact-*.png`.

## Verified vs not
- **Verified (locally):** everything under Status' "Checked".
- **Not yet:**
  - mutation for 82e;
  - CI for 82e (no PR);
  - Chromium 68 for themes/density/logos/grid/compact guide (82f);
  - real TVs (option C).
- Migrations and deploys: none (DoD 3-4 are N/A until step 34).

## Gotchas (this leg's are in memory too)
- **test/engines-onboarding.test.ts:193 pins `export const GUIDE_VISIBLE = guideFits(SCREEN.height - 2 * SCREEN.safeY - GUIDE.headerHeight);` word for word** in guide-state.ts. Never factor that expression out. It also pins literals in GuideGrid.tsx, e2e/guide-grid.ts (`export const SPAN = 120;\nexport const ROWS = 9;`) and guide.spec.ts.
- **UP from the live list lands on the header button focused last** ("Settings" after Settings). guide-density's `openGuide` walks back to header 0. Copy it.
- **Normal's guide shows rows 0-8 only.** A check on row 9 (channel 10, guide-less in the big catalog) applies to Compact only.
- **e2e/guide-grid.ts** has `GridShape`, `NORMAL` and `COMPACT`, and `checkGeometry(g, shape)` (slots every 30 minutes of the span).
- **Python patch scripts** go in job tmp via Write (memory use-write-tool-for-doc-batches). They worked cleanly all leg; heredocs are only safe for plain memory text.
- **Known CI flakes:**
  - config-blocklist-play.spec.ts:161 (fix in step 3);
  - web's phone-remote-api.spec.ts:260;
  - XX:59 text-fit and reminders;
  - player-media.spec.ts:937.

  For each: `gh run rerun <run> --failed` after the run ends. Read the failed shard with `gh run view <run> --log-failed > file` (add `--attempt 1` for a rerun's first attempt), then grep for `✘` and `Error:`.
- **CI times at PR #379:** e2e 1/2 21 min, 2/2 24 min (cap 35). guide-density adds ~15 s.
- **Context:** this leg reached the check after refine + build + e2e + text-fit. Unit full suite 85 s, text-fit 2.4 min, the 6 related specs 1.6 min, `build:tv` ~2 min.
- **Still true:**
  - Settings' words go in en-settings.ts (main's guide words in en.ts).
  - Pictures sit on `--color-plate`; text over a picture uses `--color-on-scrim`.
  - Worker code: no zod, `.split(`, `Map`, `Set`, `new RegExp` or array spread.
  - Never run prettier. Commit messages go through `git commit -F` with a job-tmp file.
  - The merge and each visibility flip run alone in their Bash call.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, then check `git diff --cached --name-only`. Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR.
- **PR routine:**
  1. Secrets scan on `origin/main..HEAD`: copy `C:/Users/Omarm/.claude/jobs/b70df73f/tmp/scan.sh` and `poll.sh` into your job's tmp (`C:/Users/Omarm/.claude/jobs/a6656b93/tmp/` has them too). The crypto test vectors' base64 is expected.
  2. Push while the repo is private.
  3. `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`, alone in its Bash call.
  4. Check the visibility says PUBLIC, then `gh pr create`.
  5. Wait ~20 s, run `poll.sh <n>` in the background, and confirm 10 checks (`relay` skipping counts).
  6. On green, `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
  7. Confirm no run is in progress or queued.
  8. Flip private, alone in its call.
  9. Fast-forward the relay branch to the merge commit, then make the tick commit.
- **Publish-safe repo:** no secrets or personal data; addresses only TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (next free 10.237); no rights-holder names; never call Paymentwall's or Cloudflare's API; never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **The Samsung smoke** is next due at leg 375, only if the TV answers by itself (memory iptv-samsung-tv); never ask Omar to act at the TV.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none.

Layout choices inside the plan that Omar can change:
- From 82e:
  - "Guide density" is one row with two values;
  - Compact is 14 rows of 52 px and 3 hours at 7 px a minute, with a 460 px channel column (wider than Normal's 400);
  - the same rows at both text sizes;
  - Compact's placeholder cells say "No info" / "لا معلومات";
  - the Appearance hint is "Theme, larger text, density, logos and channel view".
- From 82d:
  - the grid is in main.js;
  - tiles are 264x148, 4 x 5 (2 columns beside the preview);
  - the grid shows logos whatever "Channel logos" says.
- From earlier legs:
  - badges may take all but 64 px with logos on;
  - Compact logo boxes 48/88 px;
  - the CI e2e cap is 35 minutes.

Still waiting on Omar: §2's calls, §3's privacy line and counsel, §5's 50 live rooms per address, §1's no-ID question, §6's step-34 migrations.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent: the Samsung Partner application (was due 1 Dec); the store tickets (was due 3 Dec); the publishing company and counsel (5 Dec); step 34's accounts and keys (10 Dec).
- **Remaining build:**
  - 82e's mutation and PR;
  - 82f, the Chromium 68 run;
  - 83, growth links;
  - 84, French and Spanish;
  - 85, paid-app texts;
  - 86, regression and the release build.

  About 50 legs, plus 10-15 for the held TV checks. The cap is 500 (leg 371 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
