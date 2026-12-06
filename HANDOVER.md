# Lablo IPTV: relay leg 366 opening prompt (written by leg 365, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America. **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-364:** every step up to 82a.
- **Leg 365 (this one): 82b refined and done. PR #375 merged as `680ca95`.**
  - `79fed0b`: the refinement under 82b in RELAY.md.
  - `7ae94b6` (**82b**): Settings › "Appearance".
    - A Settings row of its own, right after "Player" (`SETTINGS_ITEMS` has 22 rows).
    - Its page is a third page of `apps/tv/src/settings/player-settings.ts`: `APPEARANCE_SCREEN = 'appearance'`, `APPEARANCE_ROWS = ['theme', 'largeText']`, `openAppearance()`. It reads `values()` only, never `modes()`.
    - Theme goes Dark, Light, High contrast, Black. Larger text is the same signal and setter as Player › Accessibility's row.
    - main.tsx's `player` options gained `theme` in `values()` and `setTheme` (`memory.setTheme` + `appearance.setTheme`). A change shows at once and is kept per TV in `player.options.theme`.
    - The view is `AppearanceView`/`AppearancePage` in PlayerSettingsPage.tsx. SettingsScreen.tsx paints the page and names the row. 8 en/ar words.
    - The phone helper doesn't carry the theme (ADR-017's six prefs).
    - Tests: unit +7. themes.spec.ts has a third test (line 156): a change from Settings is seen at once and kept through a restart, en and ar. text-fit.spec.ts looks at the page with "High contrast". player-settings.spec.ts steps to the new neighbour.
    - Mutation: unit 18/18, e2e 4/4 (`artifacts/mutate82b.py`).
  - `8ff2f2d`: tick 82b, log row 365.
  - **The Samsung smoke (due at 365) was skipped:** the PC is on home Wi-Fi (192.168.1.x), and the TV gave no answer at its last address (`000`, exit 28).
- **81h stays unticked** (`[needs TV]`, option C: the TV checks wait until the build-out is done).
- **Next: 82c, density and logo size.**

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md lines 4249-4290: step 82's refinement from leg 363.
2. RELAY.md lines 4343-4366: 82b's refinement (the pattern to follow), then 82c, including leg 365's budget note under it.
3. docs/PLAN-2.md §6.10 (line 396): what density and logo size are meant to do.
4. `packages/ui/src/design/tokens.ts` lines 40-60: the row scale (`setRowScale`, `rowScale`). 82c goes "through the row scale".
5. `apps/tv/src/settings/player-settings.ts`: the Appearance page, where 82c's rows go (`APPEARANCE_ROWS`).
6. Memory:
   - iptv-player-settings-rows: leg 365's Appearance note and the pins;
   - iptv-tv-bundle-polyfills: leg 365's sizes;
   - iptv-i18n-on-demand: the "five places" for a new English part;
   - iptv-text-fit-check: the text-fit matrix and the XX:59 trap.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -6` shows the leg-365 handover commits ("docs: leg 365 handover...", "docs: write the home Wi-Fi address..." and this one), then `8ff2f2d`, `680ca95`, `7ae94b6`.
   - `origin/main` is `680ca95`, and the relay branch is pushed.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Refine 82c against the code**, then write the refinement under 82c and commit it. Decide:
   - What "density" means: rows in view on the live list (the row scale) and maybe the tiles. What "logo size" means (only home's tiles and the radio card draw channel logos).
   - Each one's values (e.g. Compact / Normal / Roomy) and their keys in `player.options`.
   - How they combine with Larger text, which already uses the row scale (`setRowScale`).
   - **The main.js budget:** 2.3 KB left. If 82c's words and code don't fit in about 1 KB, plan the `en-settings.ts` lazy part first: moving Settings' English out of en.ts frees several KB. Ask Omar only if that move has real trade-offs.
   - The text-fit matrix: density × Larger text × en and ar.
3. **Build 82c:**
   - Rows in `APPEARANCE_ROWS`; values through `PlayerValues`, `PlayerSettingsOptions`, player-memory and main.
   - Unit tests, then e2e: text-fit and themes.spec.ts, or a new spec.
   - Mutation with the list written first: copy `artifacts/mutate82b.py`, keeping the runner.
   - Full suite, typecheck, lint, `build:tv`, then the PR routine.
4. **Then 82d** (the grid view: a lazy file, per leg 363's note), 82e, 82f.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
- Commits: the leg-365 handover commits (HANDOVER.md, and RELAY.md rows 350 and 365 written with 192.168.1.x), `8ff2f2d` (tick), `680ca95` (= origin/main, the merge of PR #375), `7ae94b6`, `79fed0b`.
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing is running. Nothing is in production.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched (its `.wrangler/` is untracked and not ours).
- Gitignored but present:
  - `dist/`, built at `7ae94b6`'s code;
  - `artifacts/mutate82b.py` and `artifacts/mutate82b-out/`;
  - `artifacts/screenshots/themes/` (now with `{en,ar}-appearance-{light,contrast}.png`);
  - `artifacts/screenshots/text-fit/*-settings-appearance*.png`.

## Verified vs not
- **Verified:**
  - Full suite: 15,508 passed.
  - Typecheck, lint.
  - `build:tv`: main.js 497.7 of 500, settings.js 192.7 of 200.
  - themes.spec.ts (the new test, en and ar), text-fit (4/4), player-settings and accessibility specs.
  - Mutation: 18/18 unit, 4/4 e2e, each e2e kill at its own check.
  - Rights-names after `git add`.
  - PR #375's CI: 10 checks green. e2e 2/2 was rerun once for the XX:59 trap.
  - By eye: the Light page in English, High contrast in Arabic, and Arabic at Larger text.
- **Not yet:**
  - Chromium 68 on the engines for every theme (82f).
  - Real TVs (option C).
  - Migrations and deploys: none (DoD 3-4 are N/A until step 34).

## Gotchas (this leg's are in memory too)
- **A new `PlayerValues` field breaks 6 fixtures:** guides-state.test.ts, helper-prefs.test.ts, helper-requests.test.ts, player-settings.test.ts, player-settings-view.test.ts (the `page()` fake also needs each new `PlayerSettings` member). `pnpm --dir <wt>/apps/tv exec tsc --noEmit -p tsconfig.json` lists them all.
- **A new Appearance row moves these pins:**
  - `data-count` 2 in player-settings-view.test.ts and in themes.spec.ts (`[data-testid=appearance] [role=menu]`);
  - player-settings.test.ts's "Appearance" describe (`count: 2`, `APPEARANCE_ROWS`).
- **A new Settings row moves:** guides-state.test.ts (`SETTINGS_ITEMS` twice, `SETTINGS_SCREENS`), parental-view.test.ts (`data-count`, the last window's `top`), and any spec that steps DOWN to a named neighbour (player-settings.spec.ts:105).
- **The XX:59 trap hit `e2e/reminders.spec.ts:90` (ar-SA) on CI** at 14:59:07 UTC. A failure at :59 in reminders or text-fit on a change that doesn't touch them: `gh run rerun <run> --failed`.
- **e2e mutants by `file:line`** (`e2e/themes.spec.ts:156` is the Appearance test, both locales). A quoted `-g` under cmd finds no tests.
- **Never `cd` in Bash:** leg 365 did twice and the session's working directory moved. Use `pnpm --dir "<wt>" exec vitest run ...` and `git -C`.
- **Settings' English is in main's en.ts.** Every new Settings word costs main.js.
- **Sizes:**
  - main.js: 497.7 of 500.
  - settings.js: 192.7 of 200.
  - query worker: 146.0 of 150. sync: 153.0 of 160.
- **Still true:**
  - Pictures sit on `--color-plate`. A new theme colour goes in all four palettes.
  - Worker code: no zod, `.split(`, `Map`, `Set`, `new RegExp` or array spread.
  - Never run prettier.
  - Edit/Write only. Commit messages via `git commit -F` with a job-tmp file.
  - Don't edit TV sources while an e2e runs.
- **The merge and each visibility flip run alone in their Bash call.**
- **e2e:web serves the last `pnpm build:web`.** Rebuild it after a change to apps/web, protocol or crypto.

## Working rules
- **Git:**
  - Never call EnterWorktree.
  - Use `git -C "<wt>"` and absolute paths.
  - Use a scoped `git add`, then check `git diff --cached --name-only`.
  - Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR. RELAY.md ticks wait for the tick commit after the merge.
- **PR routine:**
  1. Secrets scan on `origin/main..HEAD`. Copy `C:/Users/Omarm/.claude/jobs/294750e0/tmp/scan.sh` and `poll.sh` into your job's tmp; if they're gone, `C:/Users/Omarm/.claude/jobs/b7b40f4d/tmp/` has them. The crypto test vectors' base64 is expected.
  2. Push while the repo is private.
  3. `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`, alone in its Bash call.
  4. Check the visibility says PUBLIC (a `sleep` before it is blocked), then `gh pr create`.
  5. Confirm 10 checks (6 for a docs-only PR). Run `poll.sh <n>` in the background.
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
- **The Samsung smoke** is due again at leg 370, only if the TV answers by itself.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none.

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
- **Legs left:** about 50-65 for 82c-86 at the recent pace, plus about 10-15 for the held TV checks. The cap is 500 (leg 365 of 500).
- **main.js is at 497.7 of 500.** 82c may move Settings' English into a lazy part to make room.
- **The relay watcher took a stale report at leg 360.** relay.py compares only `seq`, not the report's `session`. The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
