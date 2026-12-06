# Lablo IPTV: relay leg 367 opening prompt (written by leg 366, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America. **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-365:** every step up to 82b.
- **Leg 366 (this one): 82c refined and split in three; 82c1 done. PR #376 merged as `b9c93a1`.**
  - `37a84a2`: 82c's refinement in RELAY.md (lines 4359-4377), with 82c1, 82c2 and 82c3 under it.
    - **Density** is the live channel list's only. Two values in `player.options.density`: Normal (absent: today's two-line rows, 9 in view, 7 with Larger text) and Compact (one line per channel, 52 px rows: 15 in view, 12 with Larger text).
    - **"Logo size"** means logos in the live list's rows, which draw none today. `player.options.logos`: Off (absent, the default), Small (72 px box), Large (128 px), loaded with a `PosterLoader` of the live screen's own.
    - No question for Omar: each value can be renamed or dropped later.
  - `43c6697` (**82c1**): Settings' English as a lazy part.
    - The 453 English words that only `apps/tv/src/settings/` reads moved from en.ts to `apps/tv/src/i18n/en-settings.ts` (`EN_SETTINGS`, `SettingsKey`). It is a lazy file of its own, `en-settings.js`.
    - main.tsx:1100-1108's Settings loader asks for both files with `Promise.all`, then calls `addEnglish(EN_SETTINGS)`, then `loadSettings`. One loading screen covers both, and a missing en-settings.js fails the load.
    - **main.js went from 497.7 to 473.2 KB** (Tizen; webOS 461.1). en-settings.js is 24.7 KB, and settings.js is unchanged at 192.7.
    - Tests:
      - en-licence.test.ts has a describe for the part: the split is checked both ways, and Arabic has every key.
      - lazy-files.test.ts covers the new file.
      - tv-bundle.spec.ts:213 takes en-settings.js away too.
      - 22 e2e specs now read Settings' words through `ENGLISH`.
    - Mutation: unit 7/7, e2e 2/2 (`artifacts/mutate82c1.py`).
    - ADR-014 and architecture.md §4 item 11 describe the new file.
  - `34f81fc`: tick 82c1, log row 366.
  - The Samsung smoke isn't due (next at 370).
- **81h stays unticked** (`[needs TV]`, option C: the TV checks wait until the build-out is done).
- **Next: 82c2, list density.**

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md lines 4356-4395: 82c's refinement, then 82c2 and 82c3 with their `Done when`.
2. `apps/tv/src/live/live-state.ts`:
   - lines 73-115: `LIVE`, `LIVE_BODY` = 892, `CHANNELS_VISIBLE` = 9;
   - line 439: the channels zone's spec. **Find where it is built and rebuilt**: density changes `visible`, so the spec must be made again when Settings closes;
   - line 815: the now/next window, which uses `CHANNELS_VISIBLE` and must use the zone's `visible`.
3. `apps/tv/src/live/LiveApp.tsx`:
   - lines 95-120: `ChannelRow`;
   - lines 438-446: the channels `VirtualList`, which needs `itemSize` and a `live__channels--compact` class.
4. `packages/ui/src/components/ListRow.css` (a name line of 38 px over a now line of 30 px) and `VirtualList.tsx` lines 61-95 (how `room`, `visible` and `size` come from the spec and the row scale).
5. `apps/tv/src/settings/player-settings.ts` lines 60-160: `APPEARANCE_ROWS`, `PlayerValues`, `PlayerSettingsOptions`, `rowAt`. leg 365's `theme` row is the pattern to copy, through PlayerSettingsPage.tsx, player-memory.ts and main.tsx's `player` options.
6. Memory:
   - iptv-player-settings-rows (the Appearance pins);
   - iptv-text-fit-check (the matrix and the XX:59 trap);
   - iptv-i18n-on-demand (leg 366: new Settings words go in en-settings.ts);
   - iptv-tv-bundle-polyfills (the sizes).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -5` shows the leg-366 handover commit, then `34f81fc`, `b9c93a1`, `43c6697`, `37a84a2`.
   - `origin/main` is `b9c93a1`, and the relay branch is pushed.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Build 82c2 (list density), as its refinement says:**
   - **Live screen:**
     - live-state: `COMPACT_ROW` = 52 and `COMPACT_VISIBLE` = `fits(LIVE_BODY, 52, 8)` = 15. The zone's `visible` and the window come from the density.
     - LiveApp: `itemSize` and the class. live.css: the one-line row (the next column hidden, the now line beside the name).
   - **Settings:**
     - an Appearance row `density` after `largeText` (`APPEARANCE_ROWS` gets 3 rows);
     - `PlayerValues.density` and `PlayerSettingsOptions.setDensity`;
     - player-memory `density()`/`setDensity()` (absent is normal);
     - main's `values()` and setter;
     - the words in **en-settings.ts** and ar.ts.
   - **Tests:**
     - unit: live-state, player-settings(-view), player-memory, and the six `PlayerValues` fixtures;
     - text-fit at Compact (en, ar, both text sizes);
     - a new e2e: Compact chosen in Settings › Appearance shows 15 one-line rows (12 with Larger text) on return, and is kept through a restart, en and ar.
   - Mutation with the list written first: copy `artifacts/mutate82c1.py`, keeping the runner.
   - Full suite, typecheck, lint, `build:tv`, then the PR routine.
3. **Then 82c3** (channel logos), 82d (the grid view: a lazy file), 82e, 82f.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
- Commits:
  - the leg-366 handover commit (HANDOVER.md);
  - `34f81fc` (tick);
  - `b9c93a1` (= origin/main, the merge of PR #376);
  - `43c6697`;
  - `37a84a2`.
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing is running. Nothing is in production.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched (its `.wrangler/` is untracked and not ours).
- Gitignored but present:
  - `dist/`, built at `43c6697`'s code (rebuilt after the mutation run);
  - `artifacts/mutate82c1.py` and `artifacts/mutate82c1-out/`.

## Verified vs not
- **Verified:**
  - 84 Settings e2e tests locally (22 changed specs + settings-loading + backup-settings, en and ar).
  - tv-bundle.spec.ts:213 on both platforms.
  - Full suite: 15,512 passed.
  - Typecheck, lint.
  - `build:tv`: main.js 473.2, settings.js 192.7, en-settings.js 24.7.
  - Mutation: 9/9, each e2e kill at its own check.
  - Rights-names after `git add`.
  - PR #376's CI: 10 checks green on the first run, including engines (Chromium 68).
- **Not yet:**
  - Density and logos (82c2, 82c3).
  - Chromium 68 for every theme and density (82f).
  - Real TVs (option C).
  - Migrations and deploys: none (DoD 3-4 are N/A until step 34).

## Gotchas (this leg's are in memory too)
- **Settings' English is now `en-settings.ts`:**
  - Every new word that only `apps/tv/src/settings/` reads goes there. en-licence.test.ts fails if it sits in en.ts, and also fails if a word in the part is read outside `settings/`.
  - Words the live screen reads (82c2's compact CSS needs none; 82c3's logo alt is empty) stay in en.ts.
  - e2e specs read Settings words through `ENGLISH` (english.ts), not `EN`. Root `pnpm typecheck` flags any `EN['settings.x']`.
- **A new `PlayerValues` field breaks 6 fixtures:** guides-state.test.ts, helper-prefs.test.ts, helper-requests.test.ts, player-settings.test.ts, player-settings-view.test.ts (the `page()` fake also needs each new `PlayerSettings` member). `pnpm --dir <wt>/apps/tv exec tsc --noEmit -p tsconfig.json` lists them.
- **A new Appearance row moves these pins:**
  - `data-count` 2 in player-settings-view.test.ts and in themes.spec.ts (`[data-testid=appearance] [role=menu]`);
  - player-settings.test.ts's "Appearance" describe (`count: 2`, `APPEARANCE_ROWS`).
- **The row scale never goes below 1** (`setRowScale` clamps; components.test.ts:674). Compact changes the channels zone's `visible` and `itemSize` instead, and Larger text still applies on top.
- **Store-copy e2e mutants** need `pnpm build:tv &&` in the mutant's command (about 110 s each), and `pnpm build:tv` again after the run: the last mutant's build stays in dist/.
- **Counting missing files in a file:// store copy:** `message.location().url` of a console `ERR_FILE_NOT_FOUND` names the file (tv-bundle.spec.ts's `missed()`).
- **Never `cd` in Bash:** leg 366 did once, and the session's working directory moved to the worktree. Use `--dir` and `git -C`.
- **Edit/Write only, never an inline heredoc script for edits:** leg 366 slipped once. The diff was checked and was clean.
- **The XX:59 trap:** reminders.spec.ts and text-fit fail at :59 on CI. Fix: `gh run rerun <run> --failed`.
- **e2e mutants by `file:line`.** A quoted `-g` under cmd finds no tests.
- **Sizes:**
  - main.js: 473.2 of 500 (26.8 left).
  - settings.js: 192.7 of 200. **The Appearance page's code for 82c2 and 82c3 lands here: about 7 KB left.**
  - en-settings.js: 24.7 of 200.
  - query worker: 146.0 of 150. sync: 153.0 of 160.
- **Still true:**
  - Pictures sit on `--color-plate`. A new theme colour goes in all four palettes.
  - Worker code: no zod, `.split(`, `Map`, `Set`, `new RegExp` or array spread.
  - Never run prettier.
  - Commit messages via `git commit -F` with a job-tmp file.
  - Don't edit TV sources while an e2e runs.
- **The merge and each visibility flip run alone in their Bash call.**
- **e2e:web serves the last `pnpm build:web`.**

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
  5. Run `poll.sh <n>` in the background, and confirm 10 checks (6 for a docs-only PR).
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
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none: 82c's meanings for density and logo size are choices inside the plan, and Omar can rename or drop any value.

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
- **Legs left:** about 50-65 for 82c2-86 at the recent pace, plus about 10-15 for the held TV checks. The cap is 500 (leg 366 of 500).
- **main.js has room again (473.2 of 500)** since 82c1. settings.js is now the tight one (192.7 of 200).
- **The relay watcher took a stale report at leg 360.** relay.py compares only `seq`, not the report's `session`. The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
