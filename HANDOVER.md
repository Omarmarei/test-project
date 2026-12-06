# Lablo IPTV: relay leg 370 opening prompt (written by leg 369, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America. **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-368:** every step up to 82c2, and 82c3 built.
- **Leg 369 (this one):**
  - **82c3 (channel logos) is done; 82c is ticked.** Mutation 30/30 (unit 16, e2e 9, text-fit 2), each kill at its own check. e09 (the logo box moved to the row's end) survived the first run, so channel-logos.spec.ts now also checks `beforeName` (`dafb842`). **PR #378 merged as `e3ab723`**: unit (the extras flake, 3rd time in two legs) and web (the phone-remote latency race) failed once each and were green on one `rerun --failed`.
  - **82d (channel grid view) refined and part 1 built** (`03f73bb`; refinement and notes in `e3c0cc8`):
    - **Not a lazy file** (a plan change, recorded with its reason): 82c1 left main.js room, and the grid zone, `VirtualGrid` and `Tile` are already in main.js.
    - Settings › Appearance's **5th row "Channel view": List, Grid** (`player.options.view`).
    - live-state: `GRID_GAP` 24, `GRID_COLUMNS` 4, `GRID_NARROW_COLUMNS` 2 (beside the preview), `GRID_ROWS` 5; `channelShape(view, density, narrow)`; `channelsZone(count, shape)` gives a `grid` zone; `wanted()` counts rows x columns; `reshape()` is shared by `setDensity`, `setView` and `setPreviews` (grid). The grid's logos load whatever "Channel logos" says.
    - LiveApp: a `VirtualGrid` branch with `ChannelTile` (home's `Tile`, the logo above name + programme on now, number on a scrim plate, test id `row-N`); live.css `.live__tile`, `.live__tile-number`.
    - Checked: 5 new live-state tests, player-memory, player-settings(-view) at 5 rows, fixtures, full suite (15,589), typecheck, lint, e2e channel-logos / list-density / themes (9 passed, `data-count` pins now 5).
- **81h stays unticked** (`[needs TV]`, option C: the TV checks wait until the build-out is done).

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md lines **4413-4428**: 82d's refinement, leg 369's note and its "Left, in order" list.
2. For the e2e: e2e/channel-logos.spec.ts lines **71-116** (`player()` options, the `boxes()` reader) and **117-250** (the en/ar loop, Settings steps) as the template for grid-view.spec.ts.
3. For text-fit: e2e/text-fit.spec.ts line **134** (the test) and **295-335** (the `logos` helper and its steps) as the template for a `view` helper.
4. Memory:
   - **iptv-player-settings-rows**: leg 369's line (what a 6th Appearance row moves).
   - **iptv-old-engine-walk**: leg 369's line (engines-onboarding.test.ts pins live-state's literal `neighbours` text).
   - **iptv-ci-media-ffmpeg-apt**: leg 369's line (the extras flake's suspected cause and fix).
   - **mutation-script-windows**, **gh-pr-checks-watch-race**, **iptv-repo-public-lablo**.
5. Read live-state.ts / LiveApp.tsx only where a test or a mutant needs it (`git -C <wt> show 03f73bb` shows the whole part 1).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -4` shows the leg-369 handover commit, then `e3c0cc8`, `03f73bb`, `e3ab723`.
   - `origin/main` is `e3ab723`; the relay branch is pushed.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Write e2e/grid-view.spec.ts** (en, ar), as the plan's Tests line says: Settings › Appearance › "Channel view" → Grid (5 DOWNs to row 4, OK); tiles 264x148 in 4 columns with the preview off and 2 beside it; the first tile at the inline start (right in Arabic); RIGHT/LEFT/DOWN/CH_DOWN; LEFT at column 0 to the rail; OK plays the focused channel; kept through a restart (`player({ view: 'grid' })` start options); a white-art SVG logo on the plate as channel-logos does. Add it to both playwright lists if the config lists specs (memory iptv-ui-test-gotchas).
3. **Look at the grid by eye**: screenshots at both text sizes and in Arabic, beside the preview and full width. Check the number plate doesn't cover the logo and the two-line caption isn't cut.
4. **text-fit's grid steps** (a `view` helper like `logos`): the grid beside the preview and at full width; the run covers en/ar x both sizes. Find the test line first (`grep -n "test(\`every screen" e2e/text-fit.spec.ts`).
5. **`pnpm build:tv`**: main.js (475.5 before 82d), settings.js (193.3 of 200).
6. **Mutation**, list written first: `artifacts/mutate82d-list.py` from `artifacts/mutate82c3-list.py`'s shape (unit, e2e on the dev server, text-fit; a comment-only control per group). Candidates: `GRID_GAP`, the narrow columns, `wanted()`'s multiply, `reshape` in `setPreviews`, `scheduleLogos`' grid clause, `setLogos`' clear guard, `setView`'s clear, `asView`, the 5th row's `move`, main's `setView`, the tile's subtitle/badge/image, the grid branch's class.
7. **PR routine** (below). Title like `feat(live): "Channel view" List or Grid (step 82d)`. Merge on green CI; then tick 82d and log it.
8. After that: 82e (guide density), 82f (engines for every theme and density).

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
- Commits: the leg-369 handover commit, then `e3c0cc8` (RELAY.md tick and notes), `03f73bb` (82d part 1), `e3ab723` (= origin/main, PR #378's merge), `dafb842`.
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing is running. Nothing is in production.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched (its `.wrangler/` is untracked and not ours).
- Gitignored but present: `dist/` (built at 82c3's code, not 82d's), `artifacts/mutate82c3*.py` and `artifacts/mutate82c3-out/`.

## Verified vs not
- **Verified:** 82c3 merged with 10 green checks (after one rerun). 82d part 1: unit, full suite 15,589, typecheck, lint, rights-names, the three Appearance e2e specs.
- **Not yet:** 82d's own e2e, text-fit with the grid, the grid seen by eye, build sizes, mutation, PR and CI. Chromium 68 for themes/density/logos/grid (82f). Real TVs (option C). Migrations and deploys: none (DoD 3-4 are N/A until step 34).

## Gotchas (this leg's are in memory too)
- **engines-onboarding.test.ts:219 pins live-state's literal `neighbours: { start: 'rail', up: 'header' }`.** Hoisting it into a `const` failed the full suite; it is written out in both branches of `channelsZone`. The same test pins literals in LiveApp.tsx, GuideGrid.tsx and e2e/guide-grid.ts.
- **Larger text scales only vertical lists' visible rows** (packages/ui focus/zones.ts:38), so the grid keeps 5 rows; tiles have no Larger-text size (`--tile-width/height` fixed).
- **An e2e position check must bound both sides**: `afterNumber` alone let a box at the row's end pass (e09). Give the grid's checks the same care (first tile at the inline start *and* the second tile next to it).
- **The extras unit flake** (tv-data-engine-extras.test.ts :159/:175/:195) hit 3 times in two legs. Suspected cause: one `setTimeout 0` tick vs the fake worker's delivery on a loaded runner, plus `idleMs: 20` racing exact-list checks. A small fix (`vi.waitFor` on the first busy call, `toContain` not `toEqual`) could ride in 82d's PR. A failed job's log while the run is still going: `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` (`--log-failed` is empty until the run ends).
- **Known CI flakes**: the extras unit test; web's phone-remote-api.spec.ts:260 latency race; XX:59 text-fit and reminders; player-media.spec.ts:937. For each: `gh run rerun <run> --failed` after the run ends.
- **CI e2e 2/2 took 19 min at PR #378** (cap 35). Add a third shard when it nears 35 (memory iptv-ci-media-ffmpeg-apt, leg 368's line).
- **Slips this leg:** one `cd` into the mutation out folder (harmless) and one `python -c` literal replace in live-state.ts (checked clean in the diff). Use Write/Edit, `--dir` and `git -C`.
- **Sizes:** main.js 475.5 of 500 before 82d (82d adds about 1 KB); settings.js 193.3 of 200 (82d's row adds a little); en-settings.js 25.1; query worker 146.0 of 150; sync 153.0 of 160.
- **Still true:** Settings' words go in en-settings.ts. Pictures sit on `--color-plate`; text over a picture uses `--color-on-scrim` on `--color-scrim`. Worker code: no zod, `.split(`, `Map`, `Set`, `new RegExp` or array spread. Never run prettier. Commit messages via `git commit -F` with a job-tmp file. Don't edit TV sources while an e2e runs. The merge and each visibility flip run alone in their Bash call.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, then check `git diff --cached --name-only`. Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR. Build the next step uncommitted; RELAY.md ticks wait for the tick commit after the merge.
- **PR routine:**
  1. Secrets scan on `origin/main..HEAD`: copy `C:/Users/Omarm/.claude/jobs/3b2863f6/tmp/scan.sh` and `poll.sh` into your job's tmp (`C:/Users/Omarm/.claude/jobs/a6656b93/tmp/` has them too). The crypto test vectors' base64 is expected.
  2. Push while the repo is private.
  3. `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`, alone in its Bash call.
  4. Check the visibility says PUBLIC, then `gh pr create`.
  5. Run `poll.sh <n>` in the background, and confirm 10 checks (`relay` skipping counts).
  6. On green, `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
  7. Confirm no run is in progress or queued.
  8. Flip private, alone in its call.
  9. Fast-forward the relay branch to the merge commit, then make the tick commit.
- **Publish-safe repo:** no secrets or personal data; addresses only TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (next free 10.237); no rights-holder names; never call Paymentwall's or Cloudflare's API; never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **The Samsung smoke is due this leg (370)**, only if the TV answers by itself (memory iptv-samsung-tv, iptv-tv-autonomous-muted); never ask Omar to act at the TV.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none.

Layout choices inside the plan that Omar can change: 82d's grid is in main.js, not a lazy file; tiles are 264x148, 4 columns (2 beside the preview) x 5 rows; grid tiles show no catch-up/radio badges; the grid shows logos whatever "Channel logos" says. From earlier legs: badges may take all but 64 px with logos on; Compact logo boxes 48/88 px; the CI e2e cap is 35 minutes.

Still waiting on Omar: §2's calls, §3's privacy line and counsel, §5's 50 live rooms per address, §1's no-ID question, §6's step-34 migrations.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent: the Samsung Partner application (was due 1 Dec); the store tickets (was due 3 Dec); the publishing company and counsel (5 Dec); step 34's accounts and keys (10 Dec).
- **Legs left:** about 50-60 for 82d-86, plus about 10-15 for the held TV checks. The cap is 500 (leg 369 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
