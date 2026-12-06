# Lablo IPTV: relay leg 364 opening prompt (written by leg 363, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America. **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-362:** every step up to 81g (PR #373 merged as `dabab75`).
- **Leg 363 (this one): step 82 refined, 82a split in three, 82a1 and 82a2 done.** They are on the relay branch, pushed, not yet in a PR. Their PR goes with 82a3's.
  - `2e758dd`: the refinement (RELAY.md, "Refined in leg 363" under step 82).
    - All CSS lands in one `app.css`, which has no budget, so palettes cost main.js nothing.
    - The theme is kept per TV in `player.options.theme` (81f's rule for Larger text). No question for Omar.
    - Four themes: dark (the default), light, contrast (high contrast) and black (OLED).
  - `7628eaf` (**82a1**):
    - tokens.css: `html[data-theme='light'|'contrast'|'black']:not([data-player='on'])` blocks, each declaring all 28 theme colours again.
    - Nine picture colours stay the same in every theme: `--color-scrim`, `-scrim-clear`, `-on-scrim`, `-on-scrim-muted`, `-picture`, `-on-picture`, `-caption-yellow`, `-cyan`, `-green`.
    - Tile.css and player.css use those tokens instead of literals.
    - ui-tokens.test.ts went from 8 to 24 tests. Mutation 16/16.
  - `882a2fa` (**82a2**):
    - appearance.ts: `Theme`, `THEMES`, `asTheme`, `setTheme`, `setThemeAttribute`.
    - player-memory.ts: `theme()` and `setTheme()`.
    - main's `startWith` applies the theme (main.tsx, the line after `appearance.setLargeText(memory.largeText())`).
    - New `e2e/themes.spec.ts` (en and ar, about 13 s), which writes 24 screenshots to `artifacts/screenshots/themes/`.
    - Mutation: 7/7 unit, 3/3 e2e.
  - The handover commit: this file, plus RELAY.md's log row 363.
- **81h stays unticked** (`[needs TV]`, option C: the TV checks wait until the build-out is done).
- **Next: 82a3:** check every screen in each theme by eye, fix what's wrong, write the docs, then the PR for 82a1-82a3.

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md lines 4248-4345: step 82's refinement, 82a1 and 82a2's done notes, then 82a3 (line 4327) and 82b-82f.
2. `e2e/themes.spec.ts` (110 lines): the pattern to extend.
3. `packages/ui/src/styles/tokens.css` lines 98-200: the three theme blocks. Read only if a fix needs a palette value.
4. Memory, already updated this leg:
   - iptv-css-pipeline-gotchas, leg 363 section: themes, picture colours, the literal guard.
   - iptv-tv-bundle-polyfills: main.js 497.3.
   - iptv-text-fit-check, iptv-ui-test-gotchas.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -4` shows the leg-363 handover commit, `882a2fa`, `7628eaf`, `2e758dd`.
   - `origin/main` is still `dabab75`, and the relay branch is pushed.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **82a3, by eye.** Today's screenshots cover live, Settings and the player only. Get every other screen in each theme:
   - **Recommended:** extend themes.spec.ts. Seed `player.options.theme` with `restartWith` (as it does), then walk the other screens: guide, home, movies, series and a show's details, search, a dialog, the PIN pad, the Viewers page and the "Who's watching?" picker (seed two viewers, as viewer-prefs.spec.ts does), and the pairing page's QR (black on white by design).
   - Onboarding is always dark: a first start has no profile.
   - The text-fit spec (891 lines) walks every screen, but it runs en/ar × size. Don't add themes there: it would double its time.
   - Look at each light and contrast screenshot. Expect to fix:
     - channel logos made for dark backgrounds (white art on a light tile): a plate token;
     - text shadows outside the player;
     - badges in light: "Catch-up" shows as a plain white pill. It reads fine, but it's a choice;
     - the live preview's surround (`live.css:185`, a box-shadow on `--color-bg`).
   - Any new colour goes into tokens.css in all four palettes. The test then checks its contrast.
3. **Docs:** a short note on the themes and the player's `:not` rule. Grep `ADR-003` under `docs/` for the CSS section, or use architecture.md's UI part.
4. **Mutation** of what 82a3 adds (list written first, into `artifacts/mutate82a.py`, gitignored; the runner is there). Then the full suite, typecheck, lint, `build:tv`.
5. **The PR routine for 82a1-82a3** (below). The new spec runs in the `chromium` project with no config change. Then tick 82a3 and 82a, and add log row 364.
6. **Samsung smoke:** due at leg 365, only if the TV answers by itself (memory iptv-tv-autonomous-muted, iptv-samsung-tv).
7. **Then 82b** (the Appearance page: Theme, then density, logo size, guide density and channel view, in `player.options`). It goes in settings.js (191.3 of 200 KB). Refine it first against `apps/tv/src/settings/player-settings.ts` (the access rows, `PLAYER_ACCESS_ROWS`) and memory iptv-player-settings-rows (which tests pin row counts). Larger text may move there; decide in the refinement. The phone remote's prefs (`apps/tv/src/remote/helper-prefs.ts`) carry Larger text today, so the theme may belong there too.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
- Commits: (the leg-363 handover commit), `882a2fa`, `7628eaf`, `2e758dd`, `519b0db`, `7873154`, `dabab75` (= origin/main). Nothing uncommitted.
- No PR is open. The repo is PRIVATE. Nothing is running. Nothing is in production.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched (its `.wrangler/` is untracked and not ours).
- Gitignored but present:
  - `dist/`, built at `882a2fa`'s code;
  - `artifacts/mutate82a.py` and `artifacts/mutate82a-out/`;
  - `artifacts/screenshots/themes/` (24 PNGs).

## Verified vs not
- **Verified locally:**
  - Full suite: 15,466 passed.
  - Typecheck, lint.
  - `build:tv`: CSS gates pass, and app.css keeps the three theme selectors as written. main.js is 497.3 of 500.
  - themes.spec.ts: 2 passed.
  - Mutation: 16/16, 7/7 and 3/3.
  - Rights-names after each `git add`.
  - By eye: en light live, and ar contrast Settings.
- **Not yet:**
  - CI for 82a1 and 82a2 (no PR yet).
  - The other 22 screenshots and every other screen, by eye.
  - Chromium 68 on the engines (82f).
  - Anything on a real TV (option C).
  - Migrations and deploys: none (DoD 3-4 are N/A until step 34).

## Gotchas (this leg's are in memory too)
- **Themes and the player:** every theme selector ends in `:not([data-player='on'])`. While the player shows (stage.ts sets `data-player`), the whole page is dark, alerts and the PIN pad over it included.
  - With `data-player` or `data-preview` on, the body's background is `transparent`. themes.spec.ts turns the preview off (`options.preview: 'off'`) so the live screen paints the theme's background.
- **Text over a picture** uses `--color-on-scrim` and `--color-on-scrim-muted`, never `--color-text` (in light that is dark text on the dark scrim).
- **The literal guard** (ui-tokens.test.ts): no hex, `rgb(` or `hsl(` in any app or ui CSS file but tokens.css, lab.css, dev-screens.css and gallery.css (developer screens). The gallery's six stand-in starts stay literal.
- **Colour tokens are declared only in tokens.css's `:root` and the theme blocks.** The test strips `/* */` comments first (Badge.css's comment names a token).
- **A new theme colour** goes in all four palettes, and the test counts 28. Bump `toHaveLength(28)` with it. A new picture colour goes in `PICTURE_COLOURS` in the test.
- **The mutation script's summary counts `e-control` as a mutant** by its name ("survived: ['e-control']"). Read it as the control surviving.
- **Sizes:**
  - main.js: 497.3 of 500 (2.7 left).
  - query worker: 146.0 of 150. sync: 153.0 of its own 160.
  - settings.js: 191.3 of 200. startup.js: 27.0.
- **Still true:**
  - Worker code: no zod, `.split(`, `Map`, `Set`, `new RegExp` or array spread.
  - Never run prettier. Never `cd` in Bash (this leg did once, harmlessly; the session's folder is now the worktree).
  - Edit/Write only. Commit messages via `git commit -F` with a job-tmp file.
  - Don't edit TV sources while an e2e runs (Vite reloads).
- **The merge must run alone in its Bash call:** `gh pr merge <n> -R Omarmarei/Lablo --merge`.
- **e2e:web serves the last `pnpm build:web`.** Rebuild it after a change to apps/web, protocol or crypto. 82a touched none of them.

## Working rules
- **Git:**
  - Never call EnterWorktree.
  - Use `git -C "<wt>"` and absolute paths.
  - Use a scoped `git add`, then check `git diff --cached --name-only`.
  - Run rights-names (`npx vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR.
- **PR routine:**
  1. Secrets scan on `origin/main..HEAD`. Copy `C:/Users/Omarm/.claude/jobs/9d2b14c7/tmp/scan.sh` and `poll.sh` into your job's tmp. The crypto test vectors' base64 is expected.
  2. Push while the repo is private.
  3. `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`, alone in its Bash call.
  4. Wait about 25 s, then `gh pr create`.
  5. Confirm 10 checks (6 for a docs-only PR).
  6. On green, `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
  7. Confirm no run is in progress or queued.
  8. Flip private, alone in its call.
  9. Fast-forward the relay branch to the merge commit before the tick commit.
- **Publish-safe repo:**
  - No secrets or personal data.
  - Addresses: only TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (the next free one is 10.237).
  - No rights-holder names.
  - Never call Paymentwall's or Cloudflare's API. Never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none: where the theme is kept followed 81f's rule, and the four themes are only tokens, so Omar can rename or swap them at any time.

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
- **The relay watcher took a stale report at leg 360.** relay.py compares only `seq`, not the report's `session`. The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
