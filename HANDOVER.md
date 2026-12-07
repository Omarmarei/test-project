# Lablo IPTV: relay leg 374 opening prompt (written by leg 373, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America. **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-372:** every step up to 82e merged (PR #380 = `87474dc`).
- **Leg 373 (this one): 82f refined and built in the harness. Mid-step stop at the context check.** Commit `41f73af`, pushed. Not in a PR. **Never run on Chromium 68 yet.**
  - **Refinement** (RELAY.md under 82f): four seeded relaunches at the end of the onboarding walk, one per theme, each seeding `player.options` from the blank page (as e2e's `restartWith`), preview off:
    1. Dark + Channel view Grid + Larger text: tiles 264x148, 24 apart, 4 columns, 5 rows.
    2. Light + List density Compact + Channel logos Large + Larger text: 12 rows of 66 px, 4 apart; logo boxes 88 wide, row−16 tall, between number and name, on `--color-plate`.
    3. High contrast + Channel logos Small: 9 rows of 88 px, 8 apart; logo boxes 72x72.
    4. Black + Guide density Compact + Larger text: 7 rows of 115 px; then UP, OK on "Guide": the grid at `GUIDE_COMPACT` (14 rows, 180 min, "No info"), Back.
    - Every look checks `<html data-theme>`, `data-large-text`, the body's background/text and `--color-surface`.
    - A self-test seed `seed-css-no-themes` (app.css without `[data-theme=` rules).
  - **Built:**
    - `tools/engines/src/looks.ts` (new): `LOOKS`, the constants, the ES5 `LOOK_VIEW_FUNCTION`, `seedExpression`/`SEED_RESULT`, `lookFailures`.
    - `looks-drawn.ts` (new, test support): `drawnLook`, `PLATES`.
    - guide.ts: `GUIDE_COMPACT`, `GuideShape`, `GUIDE_NORMAL`/`GUIDE_COMPACT_SHAPE`, `guideWidth(span, layout)`, shape-aware `gridFailures`/`scheduleFailures`, `GUIDE_TEXT.noInfoShort`. guide-drawn.ts draws a shape.
    - onboarding.ts: `WalkStep.seed/look/compactGuide/guideEntry`, `WalkState.look`, `lookSteps`, `seedProfile`, `guideFailures` by shape and entry, `evaluateWalk` → `lookFailures`.
    - variants.ts: `seed-css-no-themes`.
  - **Checked:** tools/engines units 500/500, test/engines-onboarding.test.ts 26/26, typecheck (all packages), eslint on tools/engines, rights-names.
- **81h stays unticked** (`[needs TV]`, option C: the TV checks wait until the build-out is done).

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md lines **4460-4478** (82f: leg 372's notes, the refinement, leg 373's notes with "Left, in order"). Then 83's first line (4479).
2. `tools/engines/src/looks.ts` whole (about 370 lines: it is what you pin and run).
3. `git -C "<wt>" show 41f73af --stat`, and the diff of `tools/engines/src/onboarding.ts` only (`lookSteps`, `seedProfile`, the run loop's seed).
4. For the pins: `test/engines-onboarding.test.ts` lines 1-70 (its imports and `read` helper) and 189-202 (the guide pins' shape).
5. Memory:
   - **iptv-old-engine-walk** (leg 373's line; verify:engines never rebuilds dist: `pnpm build:tv` first; run it alone);
   - **iptv-engine-zone-pin**;
   - **iptv-tools-test-gotchas** (tools never import each other);
   - **mutation-script-windows**.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` clean; `log --oneline -3` shows the leg-373 handover commit, then `41f73af`, `57b8764`;
   - `origin/main` is `87474dc`; `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **The pins: `test/engines-looks.test.ts` (new).** The full list is RELAY.md 82f's "Left (1)":
   - `THEME_COLOURS` and `PLATES` against tokens.css's `:root` and `html[data-theme=…]` blocks (parse the hex, compare as `rgb(…)`);
   - the option words against appearance.ts's lists and player-memory's keys (`theme`, `density`, `logos`, `view`, `guideDensity`, `largeText`, `preview`);
   - the row shapes from live-state `channelRows` with packages/ui `setRowScale(LARGE_TEXT_ROWS)`/`shownRows`/`shownRowSize` (reset the scale after);
   - `LOGO_WIDTH`/`LOGO_INSET` from ListRow.css and live.css;
   - `GRID_LOOK` from live-state's `GRID_*` and `LAYOUT`;
   - `GUIDE_COMPACT`/`_SPAN`/`_ROWS` from packages/ui and guide-state;
   - the probe's selectors in the app's sources.
3. **A few onboarding.test.ts cases** (Left (2)): `lookSteps`' seeds and expectations; evaluateWalk naming a look's step when its colours or rows fail; a failed seed ("its seed: …").
4. **The Chromium 68 run:** `pnpm build:tv`, then `pnpm verify:engines --engine chrome68 --self-test` **alone** (background; nothing else running). Look at the new shots: `artifacts/engines/onboarding-chrome68-*-look-*.png` and `*-guide-compact.png`. Unknowns to settle (RELAY.md Left (3)): the grid view's `data-top` and focus path, `data-large-text` before the first draw, the logo box's computed background, the relaunch landing on "All channels" row 0. `seed-css-no-themes` must fail on 68.
5. **Mutation**, list written first (`artifacts/mutate82f-list.py`), a control per group: a look's check (colours, rows, logos, tiles), a seed (an option dropped), the compact guide's copy, the CSS seed's selector.
6. **PR routine** (below). Merge on green CI. **Tick 82f.**
7. **Then 83: growth links, web** (refine first; RELAY.md line 4479 on).

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
- Commits: the leg-373 handover commit, `41f73af` (82f part 1), `57b8764` (leg-372 handover), `dd78976`, `87474dc` (= origin/main).
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing is running. Nothing is in production.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched (its `.wrangler/` is untracked and not ours).
- Gitignored but present: `dist/` (built at 82e's code: fine for 82f, which changes only tools/engines, but rebuild anyway before the run); `artifacts/engines/` (82e-era shots); `artifacts/mutate82*.py`.

## Verified vs not
- **Verified:** 82f's harness units (500), the engines pins (26), typecheck, lint.
- **Not yet:** any run on Chromium 68 (the looks, the seed, the compact guide, `seed-css-no-themes`); the new pins test; mutation; CI. Real TVs (option C).
- Migrations and deploys: none (DoD 3-4 are N/A until step 34).

## Gotchas (this leg's are in memory too)
- **The walk's looks (leg 373):**
  - A look is set by a profile seed from `blank.html`, not by keys; every look seeds `preview: 'off'` (with the preview on, `html[data-preview='on']` makes the body transparent).
  - New walk steps break onboarding.test.ts's clean-walk fixtures: its `landed()` must draw each new state field (`look`, a compact `drawnGrid` via `shape`), and its keys/layouts/shots lists grow.
  - No colon in a step label (failures are split at the first `:`).
  - Normal and compact guides are both 1,728 px wide: only the span and the rows tell them apart.
  - The grid-cells seed (`stacked`) now also fails the compact guide step: expected, and pinned.
- **After a relaunch that resumes the player, wait for `remote.expectFocus(...)`** before the first key (e2e).
- **Mutation lessons (leg 372):** check that the mutant's branch runs; mutate to a wrong *valid* value; read the fixtures while writing the list. Runner shape: `artifacts/mutate82e-list.py` builds `mutate82e.py` from `mutate82c3.py`'s head and tail (`python -I -X utf8 artifacts/mutate82e.py patterns | run <prefixes>`).
- **test/engines-onboarding.test.ts:193 pins guide-state.ts's `GUIDE_VISIBLE` line word for word**, and literals in GuideGrid.tsx, e2e/guide-grid.ts, LiveApp.tsx, live-state.ts. Never refactor those expressions.
- **Sizes after 82e (Tizen):** main.js 477.9 of 500, settings.js 194.0 of 200 (tight), en-settings.js 25.4. 82f changes no bundle.
- **Known CI flakes:** web's phone-remote-api.spec.ts:260; XX:59 text-fit and reminders; player-media.spec.ts:937. For each: `gh run rerun <run> --failed` after the run ends; read the failed shard with `gh run view <run> --log-failed > file`, grep `✘` and `Error:`.
- **CI times at PR #380:** e2e 1/2 18 min, 2/2 25 min (cap 35), web 16, media 15, engines 11 (82f adds the looks and one seeded walk).
- **Python patch scripts** go in job tmp via Write. Heredocs only for plain memory text.
- **Still true:** Settings' words in en-settings.ts; pictures on `--color-plate`, text over a picture `--color-on-scrim`; worker code has no zod, `.split(`, `Map`, `Set`, `new RegExp` or array spread; never run prettier; commit messages via `git commit -F` with a job-tmp file; the merge and each visibility flip run alone in their Bash call.
- **The memory index MEMORY.md is 19.6 KB** (limit 24.4 KB): the hook asks to compact it under 17.1 KB. Move the longest lines' details (iptv-web-backend-gotchas, iptv-ui-test-gotchas, iptv-tv-bundle-polyfills, iptv-data-layer-test-gotchas) into their topic files and shorten the lines. Leg 373 ran out of room for it.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, then check `git diff --cached --name-only`. Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR.
- **PR routine:**
  1. Secrets scan on `origin/main..HEAD`: copy `C:/Users/Omarm/.claude/jobs/e06b3132/tmp/scan.sh` and `poll.sh` into your job's tmp (`C:/Users/Omarm/.claude/jobs/b70df73f/tmp/` has them too). The crypto test vectors' base64 is expected.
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

Choices inside the plan that Omar can change (from 82f): the looks are seeded, not keyed through the Appearance rows; four looks with the layouts spread over the themes; one extra self-test seed (about a walk's time more in CI's engines job). Earlier ones (82c-82e) are in RELAY.md.

Still waiting on Omar: §2's calls, §3's privacy line and counsel, §5's 50 live rooms per address, §1's no-ID question, §6's step-34 migrations.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent: the Samsung Partner application (was due 1 Dec); the store tickets (was due 3 Dec); the publishing company and counsel (5 Dec); step 34's accounts and keys (10 Dec).
- **Remaining build:** 82f (pins, the Chromium 68 run, mutation, PR); 83, growth links; 84, French and Spanish; 85, paid-app texts; 86, regression and the release build. About 47 legs, plus 10-15 for the held TV checks. The cap is 500 (leg 373 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
