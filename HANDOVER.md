# Lablo IPTV: relay leg 373 opening prompt (written by leg 372, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America. **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-371:** every step up to 82d merged; 82e built (`3373207`).
- **Leg 372 (this one): 82e finished, merged and ticked.** PR #380 = merge `87474dc`, CI 9/9 on the first attempt. Tick commit `dd78976`.
  - **Mutation 45/45** (unit 35, e2e 9, text-fit 1), list written first (artifacts/mutate82e-list.py, gitignored).
  - **Found and fixed:**
    - a fixture gave both densities the same value (player-settings-view.test.ts's Arabic page now has a Compact guide);
    - mutant e03 survived on guide-offset (its rows have no placeholders) and was moved to guide-mapping, where it died.
  - **Two CI flakes fixed in the same PR:**
    - config-blocklist-play's Arabic test waits for `live/channels/0` before OK and checks `data-plays` 1 before the card;
    - text-fit's last step ("preview ended by itself") waits for `remote.expectFocus('player/actions/0', 20_000)` after its relaunch. It had failed 2/2 locally at 4 workers.
  - Omar asked mid-leg for a short list of Lablo's features; it was answered in the tab (nothing to carry).
- **81h stays unticked** (`[needs TV]`, option C: the TV checks wait until the build-out is done).

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md:
   - lines **4249-4277** (step 82's head and its rules);
   - lines **4460-4462** (82f and leg 372's notes on it);
   - then 83's first line (4463).
2. docs/PLAN-2.md §6.10 (lines 396-406).
3. tools/engines/src/guide.ts lines 1-60: its own copy of `GUIDE_LAYOUT` (line 30) and `guideWidth` (line 47), normal guide only.
4. The walk's shape: `tools/engines/src/variants.ts` and `engines.ts`, heads only (grep for how a walk seeds a profile or opens a screen). Don't read them whole.
5. Memory:
   - **iptv-old-engine-walk** (verify:engines never rebuilds dist: `pnpm build:tv` first; run it alone);
   - **iptv-engine-zone-pin**;
   - **iptv-text-fit-check** (row CSS changes run `verify:engines --self-test`);
   - **iptv-tools-test-gotchas** (tools never import each other);
   - **mutation-script-windows** (leg 372's line).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `log --oneline -3` shows the leg-372 handover commit, then `dd78976`, `87474dc`;
   - `origin/main` is `87474dc`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Refine 82f against the code**, and write the refinement under 82f in RELAY.md. 82f is "the engines run on Chromium 68 for every theme and density".
   - Decide which of 82a-82e's looks the Chromium 68 walk must draw:
     - the 4 themes;
     - list density Compact;
     - logos Small/Large;
     - the grid view;
     - the compact guide;
     - Larger text where it matters.
   - Decide how a walk sets each one: a profile seed, as e2e's `restartWith`, or keys on the Appearance rows.
   - Decide what each look checks: boxes, colours from tokens, text in its box.
   - A layout choice inside the plan needs no question for Omar; a real trade-off (CI time, scope) does.
3. **Build it.**
   - Tests: tools/engines units, the pins in test/engines-onboarding.test.ts.
   - Run `pnpm build:tv`, then `pnpm verify:engines --engine chrome68` **alone**. Add `--self-test` if row/list CSS moved.
4. **Mutation**, list written first, with a control per group: at least one look's check, one seed or step, and the compact guide's copy of the layout.
5. **PR routine** (below). Merge on green CI.
6. **Tick 82f.**
7. **Then 83: growth links, web** (refine first; RELAY.md line 4463 on).

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
- Commits: the leg-372 handover commit, then `dd78976` (tick 82e), `87474dc` (= origin/main, merge of PR #380), `467f747`, `2c3dd18`, `96a767a`.
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing is running. Nothing is in production.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched (its `.wrangler/` is untracked and not ours).
- Gitignored but present:
  - `dist/` (built at 82e's code, before leg 372's test-only commits);
  - `artifacts/mutate82*.py` and `artifacts/mutate82e-out/`;
  - `artifacts/playwright-results/` (text-fit's control failure trace).

## Verified vs not
- **Verified:**
  - 82e: units; the full suite (15,611); typecheck; lint; e2e (guide-density, text-fit, blocklist 5/5); mutation 45/45; CI 9/9 on PR #380.
- **Not yet:**
  - Chromium 68 for themes, density, logos, grid and the compact guide (82f);
  - real TVs (option C).
- Migrations and deploys: none (DoD 3-4 are N/A until step 34).

## Gotchas (this leg's are in memory too)
- **After a relaunch that resumes the player, wait for `remote.expectFocus(...)` (the engine's focus and the drawn one), never a `focusPath()` poll, before the first key.** A Back sent too early is lost under load.
- **Mutation lessons (leg 372):**
  - Check that a spec's branch actually runs for the mutant (guide-offset's placeholder branch never did).
  - Mutate to a wrong *valid* value, not a missing one, so the kill lands at the check and not in a crashed drawing.
  - Read the fixtures while writing the list.
- **Runner shape:** `artifacts/mutate82e-list.py` builds `mutate82e.py` from `mutate82c3.py`'s runner (head and tail).
  - `python -I -X utf8 artifacts/mutate82e.py patterns | run <prefixes>`.
  - Unit mutants take ~3 s; guide-density e2e ~13 s; text-fit's 4 runs ~2.5 min at 4 workers.
  - Run e2e/text-fit groups in the background and read `run-*.log`.
- **test/engines-onboarding.test.ts:193 pins guide-state.ts's `GUIDE_VISIBLE` line word for word.** It also pins literals in GuideGrid.tsx, e2e/guide-grid.ts and tools/engines' guide.ts. Never refactor those expressions.
- **Sizes after 82e (Tizen):** main.js 477.9 of 500, settings.js 194.0 of 200 (tight), en-settings.js 25.4. Workers are in memory iptv-tv-bundle-polyfills.
- **Known CI flakes:**
  - web's phone-remote-api.spec.ts:260;
  - XX:59 text-fit and reminders;
  - player-media.spec.ts:937;
  - blocklist :161 (should be fixed now);
  - text-fit's preview-ended step (should be fixed now).

  For each: `gh run rerun <run> --failed` after the run ends. Read the failed shard with `gh run view <run> --log-failed > file`, then grep for `✘` and `Error:`.
- **CI times at PR #380:** e2e 1/2 18 min, 2/2 25 min (cap 35), web 16, media 15, engines 11.
- **Python patch scripts** go in job tmp via Write (memory use-write-tool-for-doc-batches). Heredocs are only safe for plain memory text.
- **Still true:**
  - Settings' words go in en-settings.ts (main's in en.ts).
  - Pictures sit on `--color-plate`; text over a picture uses `--color-on-scrim`.
  - Worker code: no zod, `.split(`, `Map`, `Set`, `new RegExp` or array spread.
  - Never run prettier. Commit messages go through `git commit -F` with a job-tmp file.
  - The merge and each visibility flip run alone in their Bash call.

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

Layout choices inside the plan that Omar can change (from 82e):
- "Guide density" is one row with two values;
- Compact is 14 rows of 52 px and 3 hours at 7 px a minute, with a 460 px channel column;
- the same rows at both text sizes;
- Compact's placeholder cells say "No info" / "لا معلومات".

Earlier ones are listed in RELAY.md under 82c-82d.

Still waiting on Omar: §2's calls, §3's privacy line and counsel, §5's 50 live rooms per address, §1's no-ID question, §6's step-34 migrations.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent: the Samsung Partner application (was due 1 Dec); the store tickets (was due 3 Dec); the publishing company and counsel (5 Dec); step 34's accounts and keys (10 Dec).
- **Remaining build:**
  - 82f, the Chromium 68 run;
  - 83, growth links;
  - 84, French and Spanish;
  - 85, paid-app texts;
  - 86, regression and the release build.

  About 48 legs, plus 10-15 for the held TV checks. The cap is 500 (leg 372 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
