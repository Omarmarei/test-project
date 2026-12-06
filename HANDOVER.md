# Lablo IPTV: relay leg 368 opening prompt (written by leg 367, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America. **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-366:** every step up to 82c1 (PR #376 merged as `b9c93a1`).
- **Leg 367 (this one): 82c2 (list density) built and committed, mid-step stop at the context check.** Pushed; no PR yet.
  - `e4d7cab`: the feature and its tests.
    - Settings › Appearance gets a third row, "List density" (Normal, Compact). It is kept in `player.options.density` (nothing stored for Normal) and shows on the live list as soon as Settings closes.
    - **Compact:** one line per channel. Rows are 52 px tall and **4 px apart**, 15 in view; with Larger text, 12 rows of 66 px. Each row shows the number, the name and its badges, then the programme on now (time and title, no progress bar, no next column).
    - **Three changes from the refinement, found against the code:**
      - **4 px gap, not 8.** The storage line (step 39s1) takes the body's spare 36 px, so rows must fit `LIVE_BODY - LIVE.storageLine` = 856 px. 15 rows fit there only at a 4 px gap (836 px).
      - **Beside the preview, a compact row has no programme.** The preview's column shows the focused channel's. In 584 px there's no room for it next to Arabic's "Catch-up" badge at Larger text.
      - **The name's part is never sized by its words.** live.css gives it `flex: 1 1 0` when alone and `flex: 0 0 55%` beside the programme, so the programmes line up in a column. When it was sized by its content, text-fit cut Arabic's "Catch-up" badge by 14-16 px, because badges take at most half of the name's part.
    - **Code:**
      - `Density`, `DENSITIES` and `asDensity` in player/appearance.ts.
      - live-state.ts: `COMPACT_ROW`, `COMPACT_GAP`, `COMPACT_VISIBLE`, `channelRows(density)`, and `channelsZone(count, visible)`. The window is built from the zone's `visible`. `Live.density` and `setDensity` rebuild the zone around the focus, then call `afterChange`.
      - LiveApp.tsx: `itemSize`, `gap`, `live__channels--compact`, and `ChannelRow`'s `compact`.
      - live.css: the one-line rules.
      - player-memory: `density()` and `setDensity()`.
      - player-settings.ts and PlayerSettingsPage.tsx: the row.
      - main.tsx: the start value and `setDensity` (memory plus live).
      - Words in en-settings.ts and ar.ts. The Appearance hint is now "Theme, larger text and list density".
    - **Tests:**
      - live-state.test.ts: the layout numbers and a "List density" describe.
      - player-settings(-view).test.ts, player-memory.test.ts, the six `PlayerValues` fixtures, and parental-view.test.ts:80 (the hint).
      - **e2e/list-density.spec.ts (new)**, en and ar.
      - text-fit.spec.ts: a Compact step, beside the preview and at full width. The `toggle` and `density` helpers are now at test scope.
      - themes.spec.ts: `data-count` '3'.
  - `c8f0b18`: RELAY.md's mid-step note under 82c2 (what's done, what's left) and log row 367.
  - The handover commit (this file).
- **81h stays unticked** (`[needs TV]`, option C: the TV checks wait until the build-out is done).

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md: grep `82c2. \*\*List density` and read that step through its "Left, in order" list (about 12 lines). Then read 82c3's `Done when` just below it.
2. Memory:
   - iptv-player-settings-rows: leg 367's line lists the pins a 4th Appearance row moves.
   - iptv-css-pipeline-gotchas: leg 367's two lines, the storage line and the name's-part sizing.
   - iptv-ui-test-gotchas: leg 367's pending-timer lesson.
   - gh-pr-checks-watch-race and iptv-repo-public-lablo, for the PR routine.
3. Don't reread the code for the steps below. Read it only if a check fails.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -4` shows the leg-367 handover commit, then `c8f0b18`, `e4d7cab`, `11cfe1e`.
   - `origin/main` is `b9c93a1`, and the relay branch is pushed.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Run the text-fit mutants:**
   - Command: `python -I -X utf8 "<wt>/artifacts/mutate82c2.py" run control-t t2`. It takes about 8 minutes (three runs of text-fit's four tests). Use the foreground with a 600000 ms timeout, or the background.
   - control-t must survive. t21 (name's part alone, sized by its words) and t22 (beside the programme, by its words) must each fail the **ar** runs with a `cut` on `z-row__badges`. Check the out files in `artifacts/mutate82c2-out/`.
   - `artifacts/` is gitignored.
   - A mutant left in a source file after a crash shows in `git status`: restore it with `git checkout -- <file>`.
3. **Run the full suite:** `pnpm --dir <wt> exec vitest run`, expecting about 15,550. The last full run came before two small test edits (live-state's pending-timer fix, parental-view's hint). Both files pass on their own.
4. **PR routine** (below). The title is something like `feat(live): "List density" Normal and Compact (step 82c2)`. Merge on green CI.
5. **Tick 82c2** in RELAY.md and add a log row for the merge. Then go on to **82c3 (channel logos)**:
   - `APPEARANCE_ROWS` gets its 4th row, `logos`. The pins are listed in memory iptv-player-settings-rows.
   - `PlayerValues.logos` breaks the 6 fixtures again.
   - settings.js has about 7.0 KB left.
6. After that: 82d (a grid view, as a lazy file), 82e, 82f.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
- Commits: the leg-367 handover commit, then `c8f0b18`, `e4d7cab`, `11cfe1e`, `34f81fc`, and `b9c93a1` (= origin/main).
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing is running. Nothing is in production.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched (its `.wrangler/` is untracked and not ours).
- Gitignored but present:
  - `dist/`, built at `e4d7cab`'s code;
  - `artifacts/mutate82c2.py` and `artifacts/mutate82c2-out/`;
  - text-fit's screenshots in `artifacts/screenshots/text-fit/*compact*`.

## Verified vs not
- **Verified:**
  - Unit tests for every touched file. The full suite passed before the two small test edits (15,534 plus the one fixed pin).
  - Typecheck (root and apps/tv) and lint after the last edit.
  - e2e: list-density.spec.ts (en, ar), text-fit (all four), themes.spec.ts:156 (en, ar).
  - `build:tv`: main.js 474.0 of 500, settings.js 193.0 of 200, en-settings.js 24.9 (Tizen; webOS main.js 461.9).
  - Mutation: unit 12/12 and e2e 8/8, each kill at its own check; controls survived.
  - Rights-names after `git add`.
  - Screenshots checked by eye: one-line rows, programmes in a column, badges whole.
- **Not yet:**
  - The text-fit mutants.
  - The full suite after the two test edits.
  - CI.
  - 82c3.
  - Chromium 68 for density (82f).
  - Real TVs (option C).
  - Migrations and deploys: none (DoD 3-4 are N/A until step 34).

## Gotchas (this leg's are in memory too)
- **A new row size on the live list must fit `LIVE_BODY - LIVE.storageLine`** (856 px), not LIVE_BODY: the storage line takes the spare 36 px.
- **Never size a ListRow part by its words:** `.z-row__badges` is at most half of `.z-row__head`. 82c3's logo box goes before the name's part (fixed width) and mustn't shrink it.
- **A pending FakeClock timer masks a missing call.** Advance the clock and flush before the action under test, note the call count, then assert exactly one new call.
- **e2e mutants on list-density run on the dev server** (no build). Store-copy e2e mutants need `pnpm build:tv &&`.
- **Settings' words go in en-settings.ts**, not en.ts (en-licence.test.ts enforces it). Words the live screen reads stay in en.ts.
- **Slips this leg:**
  - One patch script went through a heredoc instead of Write (its diff was checked and is clean).
  - One Bash call used `cd`, which moved the session's directory to the worktree (harmless).
  - Use Write/Edit, `--dir` and `git -C`.
- **The XX:59 trap:** reminders.spec.ts and text-fit fail at :59 on CI. Fix: `gh run rerun <run> --failed`.
- **e2e mutants by `file:line`.** A quoted `-g` under cmd finds no tests.
- **Sizes:**
  - main.js: 474.0 of 500.
  - settings.js: 193.0 of 200, about 7 KB left for 82c3 and 82d's Settings code.
  - en-settings.js: 24.9.
  - query worker: 146.0 of 150. sync: 153.0 of 160.
- **Still true:**
  - Pictures sit on `--color-plate`. A new theme colour goes in all four palettes.
  - Worker code: no zod, `.split(`, `Map`, `Set`, `new RegExp` or array spread.
  - Never run prettier.
  - Commit messages via `git commit -F` with a job-tmp file.
  - Don't edit TV sources while an e2e runs.
- **The merge and each visibility flip run alone in their Bash call.**

## Working rules
- **Git:**
  - Never call EnterWorktree.
  - Use `git -C "<wt>"` and absolute paths.
  - Use a scoped `git add`, then check `git diff --cached --name-only`.
  - Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR. RELAY.md ticks wait for the tick commit after the merge.
- **PR routine:**
  1. Secrets scan on `origin/main..HEAD`. Copy `C:/Users/Omarm/.claude/jobs/d4f7c7ee/tmp/scan.sh` and `poll.sh` into your job's tmp; `C:/Users/Omarm/.claude/jobs/294750e0/tmp/` has them too. The crypto test vectors' base64 is expected.
  2. Push while the repo is private.
  3. `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`, alone in its Bash call.
  4. Check the visibility says PUBLIC, then `gh pr create`.
  5. Run `poll.sh <n>` in the background, and confirm 10 checks.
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
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none. The 4 px gap and "no programme beside the preview" are layout choices inside the plan; Omar can change either.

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
- **Legs left:** about 50-65 for 82c2-86, plus about 10-15 for the held TV checks. The cap is 500 (leg 367 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
