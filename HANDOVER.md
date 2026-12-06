# Lablo IPTV: relay leg 371 opening prompt (written by leg 370, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America. **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-369:** every step up to 82c, and 82d part 1.
- **Leg 370 (this one): 82d (channel grid view) is done and merged.** PR #379 merged as `ad46b3b`; 82d ticked in `1b500fe`. It carried:
  - **e2e/grid-view.spec.ts** (new; en, ar). It checks Settings › Appearance's 5th row "Channel view" (List, Grid) and what it stores, and 4 x 5 tiles of 264 x 148 from the inline start. Each tile has its number plate, name, programme on now and logo; the logo stays clear of the plate and the caption, also with Larger text. It also checks the keys (RIGHT/LEFT/DOWN/CH_DOWN/CH_UP, the first column to the rail and back), that OK plays the focused tile, a restart, 2 columns beside the preview, and List again. **text-fit** checks the grid beside the preview and at full width.
  - **Found and fixed:**
    - text-fit flagged the tiles' programme line, because provider text must carry `translate="no"`. `Tile` (packages/ui) got an opt-in `providerSubtitle`.
    - Mutation found that a wide (5:1) logo ran under the number plate. The logo box now leaves the plate's room: `calc(4 * var(--space-2) + 4ch)` with the plate's font on the img. The spec now has wide logos.
  - **Mutation 30/30** (unit 16, e2e 13, text-fit 1), list written first (`artifacts/mutate82d-list.py`).
  - **The extras unit flake is fixed** (test/tv-data-engine-extras.test.ts: `vi.waitFor` per busy call, 200 ms idle).
  - CI: e2e 1/2 failed once on **config-blocklist-play.spec.ts:161** (Arabic; its 2nd sighting). It passed on `rerun --failed`. A suspected race and a one-line fix are below.
  - RELAY.md: 69c, 69e and 81c ticked (every part of them was already done).
  - Samsung smoke skipped: the PC is on home Wi-Fi (192.168.1.x) and the TV is silent. Next due at leg 375.
- **81h stays unticked** (`[needs TV]`, option C: the TV checks wait until the build-out is done).

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md lines **4436-4439** (82e and 82f, one line each: **82e is not refined yet**).
2. RELAY.md lines **4249-4258** (82's "Refine first against" list). Grep 82's block (lines 4249-4436) for `guide` / `GuideGrid`, and read only those lines.
3. docs/PLAN-2.md lines **396-405** (§6.10: "Density, logo size and guide density through the row scale").
4. Memory:
   - **iptv-player-settings-rows** (what a 6th Appearance row moves: pins, `data-count`, fixtures);
   - **iptv-ui-test-gotchas** and **iptv-text-fit-check** (leg 370's line: provider text, 1x1 PNG logos, `writeBigGuide`);
   - **iptv-css-pipeline-gotchas** (leg 370's line: wide logos);
   - **iptv-ci-media-ffmpeg-apt** (leg 370's line: the blocklist race);
   - **mutation-script-windows**, **gh-pr-checks-watch-race**, **iptv-repo-public-lablo**.
5. The guide's code, only where the refinement needs it: apps/tv/src/guide/GuideScreen.tsx, packages/ui/src/components/GuideGrid.tsx and guide-layout.ts. Grep for row height and time-width constants first.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -3` shows the leg-370 handover commit, then `1b500fe`, `ad46b3b`.
   - `origin/main` is `ad46b3b`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Refine 82e (Guide density) against the code** and write the refinement under 82e in RELAY.md, as legs 363/369 did for 82b-82d. Cover:
   - what "rows per screen and the timeline's width" means for the guide grid at both text sizes;
   - whether it is a 6th Appearance row (Normal/Compact, like the list's density) kept in `player.options`;
   - which pins a 6th row moves;
   - sizes: settings.js is 193.6 of 200, so a row adds about 0.3 KB; main.js 477.2 of 500.

   Only a real trade-off goes to Omar (needs-you). Layout choices inside the plan are the leg's.
3. **Build 82e** with unit tests, an e2e (en, ar) and text-fit steps, then `build:tv`, mutation (list written first: copy `artifacts/mutate82d-list.py`'s shape; it builds its runner from `mutate82c3.py`), and the PR routine.
4. **Ride along in 82e's PR:** the blocklist race fix. End e2e/config-blocklist-play.spec.ts's `serveBlocklist` (line ~63) with `await expect.poll(() => page.evaluate(() => window.__LABLO_TEST__?.configIdle() ?? false)).toBe(true)`. First confirm `config.idle()` (apps/tv/src/test-hook.ts:248) stays false until the query worker has read the new blocklist. Run the spec `--repeat-each=3`.
5. Then 82f (the engines run on Chromium 68 for every theme, density and the grid), and 83 (growth links, web).

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
- Commits: the leg-370 handover commit, then `1b500fe` (82d tick), `ad46b3b` (= origin/main, PR #379's merge), `7758af7`, `3c1b67f`, `1d128c2`.
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing is running. Nothing is in production.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched (its `.wrangler/` is untracked and not ours).
- Gitignored but present: `dist/` (built at 82d's code), `artifacts/mutate82d*.py`, `artifacts/mutate82d-out/`, `artifacts/screenshots/grid-view-*.png`.

## Verified vs not
- **Verified:** 82d merged with 10 green checks (after one rerun). Unit full suite 15,590; typecheck; lint; e2e grid-view, text-fit (4 runs), channel-logos/list-density/themes at 5 rows; mutation 30/30; the grid seen by eye (en/ar, both sizes, full width and beside the preview).
- **Not yet:** Chromium 68 for themes/density/logos/grid (82f). Real TVs (option C). Migrations and deploys: none (DoD 3-4 are N/A until step 34).

## Gotchas (this leg's are in memory too)
- **Provider text needs `translate="no"`**, or text-fit counts its ellipsis as `cut`. `Tile`'s subtitle is the app's words unless you pass `providerSubtitle`.
- **text-fit's mock serves a 1x1 PNG for every logo:** its shots never show logos. For a by-eye look, use a spec that routes `/images/channel-N.png` to an SVG and `shoot()` (e2e/pairing-steps.ts).
- **A big catalog has no guide** unless the spec writes one: `writeBigGuide(catalog, Date.now(), file)` + `mock({ catalog, xmltvFile, now: () => Date.now() })`.
- **A position check next to a corner badge needs a wide test logo** (a 16:9 one hides overlaps). Bound both sides, as leg 369 learned.
- **RemoteDriver** has `focusPath()`, `go()`, `expectFocus()`, `press()` (no `focused()`).
- **engines-onboarding.test.ts:219 pins literals** in live-state.ts, LiveApp.tsx, **GuideGrid.tsx** and e2e/guide-grid.ts: 82e touches GuideGrid, so read that test's pins before refactoring.
- **Larger text scales only vertical lists' visible rows** (packages/ui focus/zones.ts:38). Tiles keep their size, so the grid's logo shrinks to about 24-28 px tall with Larger text.
- **Known CI flakes:**
  - config-blocklist-play.spec.ts:161 (fix above);
  - web's phone-remote-api.spec.ts:260 latency race;
  - XX:59 text-fit and reminders;
  - player-media.spec.ts:937.

  For each: `gh run rerun <run> --failed` after the run ends. Read the failed shard with `gh run view <run> --log-failed > file`, then grep for `✘` and `Error:`.
- **CI times at PR #379:** e2e 1/2 21 min, 2/2 24 min (cap 35). A third shard is due when one nears 35.
- **Context:** this leg reached the context check while waiting on CI. Unit full suite 85 s, text-fit 2.3 min, grid-view 15 s, an e2e mutant 10-30 s, a unit mutant 3 s.
- **Still true:**
  - Settings' words go in en-settings.ts.
  - Pictures sit on `--color-plate`; text over a picture uses `--color-on-scrim`.
  - Worker code: no zod, `.split(`, `Map`, `Set`, `new RegExp` or array spread.
  - Never run prettier. Commit messages go through `git commit -F` with a job-tmp file.
  - Don't edit TV sources while an e2e runs.
  - The merge and each visibility flip run alone in their Bash call.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, then check `git diff --cached --name-only`. Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR. Build the next step uncommitted; RELAY.md ticks wait for the tick commit after the merge.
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
- From 82d:
  - the grid is in main.js;
  - tiles are 264x148, 4 columns (2 beside the preview) x 5 rows, the same size with Larger text (so the logo gets smaller);
  - no catch-up or radio badges on tiles;
  - the grid shows logos whatever "Channel logos" says;
  - the logo sits beside the number's plate, with room for 4 digits.
- From earlier legs:
  - badges may take all but 64 px with logos on;
  - Compact logo boxes 48/88 px;
  - the CI e2e cap is 35 minutes.

Still waiting on Omar: §2's calls, §3's privacy line and counsel, §5's 50 live rooms per address, §1's no-ID question, §6's step-34 migrations.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent: the Samsung Partner application (was due 1 Dec); the store tickets (was due 3 Dec); the publishing company and counsel (5 Dec); step 34's accounts and keys (10 Dec).
- **Remaining build** (Omar asked in leg 370 and got this list):
  - 82e, guide density;
  - 82f, the Chromium 68 run;
  - 83, growth links;
  - 84, French and Spanish;
  - 85, paid-app texts;
  - 86, regression and the release build.

  About 50 legs, plus 10-15 for the held TV checks. The cap is 500 (leg 370 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
