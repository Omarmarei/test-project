# Lablo IPTV: relay leg 365 opening prompt (written by leg 364, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America. **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-363:** every step up to 82a2.
- **Leg 364 (this one): 82a3 and 82a done. PR #374 (82a1-82a3) merged as `a228548`.**
  - `749f734` (**82a3**):
    - e2e/themes.spec.ts has a second test. It walks 16 screens in light, contrast and black (en-US, about 66 s) and writes 48 screenshots to `artifacts/screenshots/themes/`:
      - an alert, the guide, its menu, a programme;
      - movies, a movie, series, a show, home;
      - search, the own keyboard, the PIN pad;
      - Sources, Player, "Who's watching?", Viewers.
    - It routes `/images/channel-N.png` to a white-art SVG logo: the mock's images are transparent 1x1 PNGs.
    - **Fixed by eye:** in light, a white logo vanished on the white tile, and a posterless caption sat on a pale gradient.
      - New theme colour `--color-plate` (29 now), dark in every theme: light's is #1d2733, as dark's; contrast and black use their raised surface.
      - `.z-tile`, `.movie__poster` and `.show__poster` draw on it, with `color: var(--color-on-scrim)`.
    - ui-tokens.test.ts +4 (the plate per theme). architecture.md has a "Themes" bullet in its UI section.
    - Mutation: unit 4/4, e2e 4/4.
  - `f340e03`: tick 82a3 and 82a, log row 364.
  - **Omar raised the relay cap to 500** (the watcher was restarted; memory relay-stale-report-kills-leg has the safe way).
- **81h stays unticked** (`[needs TV]`, option C: the TV checks wait until the build-out is done).
- **Next: 82b, the Appearance page.**

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md lines 4249-4280: step 82's refinement. It says where the theme is kept and that 82b goes in settings.js.
2. RELAY.md lines 4343-4351: 82b-82f, one line each. 82b has no refinement yet: write it first.
3. `apps/tv/src/settings/player-settings.ts` (254 lines). `PLAYER_SETTINGS_ROWS` (line 60, 10 rows ending in `access`) and `PLAYER_ACCESS_ROWS` (line 54: captionBg, captionColor, largeText).
4. `apps/tv/src/remote/helper-prefs.ts` (49 lines): the phone remote's prefs, which carry Larger text today.
5. Memory:
   - iptv-player-settings-rows: which tests pin the row counts;
   - iptv-ui-test-gotchas: leg 294, "a new Settings row breaks 4 other test files";
   - iptv-tv-bundle-polyfills: settings.js 191.3 of 200 KB;
   - iptv-css-pipeline-gotchas, legs 363-364.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -5` shows the leg-364 handover commits ("docs: leg 364 handover..."), then `f340e03`, `a228548`, `749f734`.
   - `origin/main` is `a228548`, and the relay branch is pushed.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Samsung smoke (due at leg 365):** only if the TV answers by itself (memory iptv-tv-autonomous-muted, iptv-samsung-tv). If it doesn't answer, note that in the log row and go on.
3. **Refine 82b against the code**, then write the refinement under 82b in RELAY.md and commit it. Decide:
   - **Where the page lives:**
     - a new Settings row "Appearance" (breaks the row-count pins: SETTINGS_ITEMS, settings-rows.ts and the 4 files of leg 294);
     - or a page under Player, like Accessibility (`player-access`).
   - **Which rows 82b builds now.** Theme only works today; density, logo size, guide density and channel view need 82c-82e.
     - Option one: build 82b with Theme alone and add the others in their own steps.
     - Option two: show all five, the later ones disabled.
     - Prefer the first.
   - **Whether Larger text moves there** from Player › Accessibility.
   - **Whether the phone remote's prefs** (helper-prefs.ts) carry the theme too.
   - **Applying a change at once:** `appearance.setTheme` plus `memory.setTheme`. Settings is lazy (settings.js); main's appearance is in main.js, so pass it through what the Accessibility page uses for Larger text.
   - **The budgets:** settings.js has 8.7 KB left. main.js has 2.7 KB left, so add nothing to main.
   - These are design choices inside the plan. Make them yourself unless one has real trade-offs for Omar. 81f's rule (choices per TV) already settles where things are kept.
4. **Build 82b** (unit tests, a Settings e2e that changes the theme and sees `data-theme` change; extend themes.spec.ts or the settings spec). Mutation with the list written first: copy `artifacts/mutate82a.py` to `mutate82b.py`, keeping the runner. Then the full suite, typecheck, lint and `build:tv`, and the PR routine.
5. **Then 82c** (density and logo size through the row scale, with the text-fit matrix).

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
- Commits: the leg-364 handover commits (HANDOVER.md only), `f340e03` (tick), `a228548` (= origin/main, the merge of PR #374), `749f734`, `d61da9f`, `882a2fa`, `7628eaf`.
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing is running. Nothing is in production.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched (its `.wrangler/` is untracked and not ours).
- Gitignored but present:
  - `dist/`, built at `749f734`'s code;
  - `artifacts/mutate82a.py` and `artifacts/mutate82a-out/`;
  - `artifacts/screenshots/themes/` (72 PNGs).

## Verified vs not
- **Verified:**
  - Full suite: 15,470 passed.
  - Typecheck, lint.
  - `build:tv`: app.css has the plate (7 uses) and the 3 theme blocks; main.js unchanged at 497.3.
  - themes.spec.ts: both tests pass.
  - Mutation: 4/4 unit, 4/4 e2e, each kill at its own check.
  - Rights-names after `git add`.
  - PR #374's CI: 10 checks green.
  - By eye: all 48 walk screenshots, and the first test's light, contrast and black screenshots.
- **Not yet:**
  - Chromium 68 on the engines for every theme (82f).
  - Real TVs (option C).
  - Migrations and deploys: none (DoD 3-4 are N/A until step 34).

## Gotchas (this leg's are in memory too)
- **Pictures sit on `--color-plate`.** Anything new that frames a poster or logo uses it, with `--color-on-scrim` text. A new theme colour goes in all four palettes. Bump `toHaveLength(29)` in ui-tokens.test.ts with it.
- **Channel logos show only on home's tiles and the radio card.** The live list and the guide draw none. The mock's logos and posters are transparent 1x1 PNGs: route a real-looking image in to judge them.
- **Contact sheets:** a 2x2 sheet of half-size screenshots (PIL, a job-tmp script) makes a by-eye pass of 48 shots cheap. Crop full-size for details such as an avatar's letter.
- **e2e mutants by `file:line`** (`e2e/themes.spec.ts:179` for the walk; the line moves if the file changes). A quoted `-g` under cmd finds no tests (a fake kill).
- **The e2e kills land at about 12 s** because light is the walk's first theme. Check each kill's assertion in `artifacts/mutate82a-out/`.
- **Themes and the player:** every theme selector ends in `:not([data-player='on'])`. With `data-player` or `data-preview` on, the body is `transparent`. themes.spec.ts turns the preview off.
- **The literal guard** (ui-tokens.test.ts): no hex, `rgb(` or `hsl(` in any app or ui CSS file except tokens.css and the developer screens' CSS.
- **Sizes:**
  - main.js: 497.3 of 500.
  - query worker: 146.0 of 150. sync: 153.0 of 160.
  - settings.js: 191.3 of 200. startup.js: 27.0.
- **Still true:**
  - Worker code: no zod, `.split(`, `Map`, `Set`, `new RegExp` or array spread.
  - Never run prettier. Never `cd` in Bash.
  - Edit/Write only. Commit messages via `git commit -F` with a job-tmp file.
  - Don't edit TV sources while an e2e runs.
- **The merge and each visibility flip run alone in their Bash call.**
- **e2e:web serves the last `pnpm build:web`.** Rebuild it after a change to apps/web, protocol or crypto.

## Working rules
- **Git:**
  - Never call EnterWorktree.
  - Use `git -C "<wt>"` and absolute paths.
  - Use a scoped `git add`, then check `git diff --cached --name-only`.
  - Run rights-names (`npx vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR. RELAY.md ticks wait for the tick commit after the merge.
- **PR routine:**
  1. Secrets scan on `origin/main..HEAD`. Copy `C:/Users/Omarm/.claude/jobs/b7b40f4d/tmp/scan.sh` and `poll.sh` into your job's tmp. The crypto test vectors' base64 is expected.
  2. Push while the repo is private.
  3. `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`, alone in its Bash call.
  4. Wait about 25 s, then `gh pr create`.
  5. Confirm 10 checks (6 for a docs-only PR). `poll.sh <n>` runs in the background.
  6. On green, `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
  7. Confirm no run is in progress or queued.
  8. Flip private, alone in its call.
  9. Fast-forward the relay branch to the merge commit, then the tick commit.
- **Publish-safe repo:**
  - No secrets or personal data.
  - Addresses: only TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (the next free one is 10.237).
  - No rights-holder names.
  - Never call Paymentwall's or Cloudflare's API. Never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.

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
- **Legs left (estimate given to Omar in leg 364):**
  - about 50-65 for 82b-86 at the recent pace (steps 78-81 took 2.4-4.5 times their estimates);
  - plus about 10-15 for the held TV checks.
  - The cap is now 500 (leg 364 of 500).
- **The relay watcher took a stale report at leg 360.** relay.py compares only `seq`, not the report's `session`. The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
