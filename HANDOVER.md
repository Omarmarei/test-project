# Lablo IPTV: relay leg 353 opening prompt (written by leg 352, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-351** did every step up to 81c3, and 81d1's first part. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 352 (this one): 81d1 done**, PR #368 merged as `5fa7b2c` (9 checks passed on the first run, `relay` skipped).
  - **Settings › "Viewers"** (startup.js) adds, renames, recolours and removes viewers. Back starts the app again when the count crossed one ↔ several.
  - **Fixed this leg:** the page's focus root (`main.settings` with `data-screen`/`zone`/`index`), and who.css's two-class override of `.groups__row`.
  - **e2e** `viewers-page.spec.ts`. **Mutation 76/76** (`artifacts/mutate81d1.py`). Docs: ADR-014, architecture §4 item 10.
  - **Sizes on Tizen:** main.js **496.6 KB (3.4 KB left)**, startup.js 20.6, settings.js 191.3 (8.7 left), query worker 140.4, sync worker 144.6 (5.4 left).
- **Next: 81d2**, the kids switch and its allow-list. Not started.
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked.
- **The next Samsung smoke is due at leg 355**, only if the TV answers by itself.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4130-4161**: 81d's refinement (where the page lives, the edit's rules), 81d1's summary, and **81d2 with "Leg 352's notes for it"**.
2. `apps/tv/src/startup/viewers-page.ts`: `ViewersOptions` (~line 61), `select` and its `actions` (~line 252), `openName`/`openColours`/`openRemove` (how a dialog is pushed). About 320 lines.
3. `apps/tv/src/startup/ViewersPage.tsx`: `ViewerMenuView` (~line 85) and `dialogOf` (~line 220).
4. `apps/tv/src/parental/parental.ts` lines 96-106: main's `ask(done)` and `choose(done)`.
5. `apps/tv/src/lazy/startup-file.ts`: `createViewersHost` (what main passes to the page), and `main.tsx` lines 871 and 933.
6. `apps/tv/src/settings/parental-page.ts` lines 120-130 and 205-225: how parental's lock page lists each source's groups (`storedSources`, `engine.categories`, `LOCK_KINDS`). Copy it; never import it.
7. Only if needed: `packages/data/src/viewers.ts` `applyViewerChange` (~line 237: the `kind` and `kids` ops are built and tested) and `kidsOf` (~line 129).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -3` shows this handover's commit, then `cde3be8` (the tick), then `5fa7b2c` (PR #368's merge).
   - `origin/main` is `5fa7b2c`. `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - `dist/` matches `5fa7b2c`.
2. **Refine 81d2 against the code** and write the refinement under it in RELAY. If it won't fit one leg, split it, as 81d was split. The likely shape:
   - **The menu's "Kids" / "Adult" action:** for viewers 2 to 5, never for the one watching.
     - Making a viewer kids while no PIN is set asks for a new PIN first, through main's `parental.choose(done)`, handed to `createViewersHost` as Add source gets `setPin` (`main.tsx:933`). Then the edit `{ op: 'kind', id, kind: 'kids' }`.
     - Decide whether making a kids viewer an adult asks the PIN (`parental.ask`). The worker doesn't require it, but the page should: an adult in the room is who changes it.
   - **The allow-list page:** for a kids viewer, its own favourites lists and the groups (live, movies, series) of each source, each toggled.
     - It writes the whole list with `{ op: 'kids', id, kids }`.
     - The groups come from `engine.categories` (already on the engine: main.js grows by no method).
   - **Parental's "Remove PIN" while a kids viewer exists:** refuse it, or ask. Settle it and write the decision in RELAY. If it has real trade-offs, end needs-you with a numbered question.
3. **Build it,** with tests before the commit: unit (`viewers-page.test.ts`, view tests if any), e2e (extend `e2e/viewers-page.spec.ts` or add a spec), text-fit en/ar at both sizes.
4. **Mutation** from a list written first (copy `artifacts/mutate81d1.py`'s runner), **docs**, then **the PR routine** (below), then tick with a log row.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
  - Newest first: this handover's commit, `cde3be8` (tick 81d1, log row 352, 81d2's notes), `5fa7b2c` (PR #368's merge), `4a5188a`, `1bc390d`, `45e0093`, `94e28a4`, `7aa1cd6`.
  - Nothing uncommitted.
- **origin/main** is `5fa7b2c`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` may be up; both local databases have every migration. **Nothing is in production.**
- **Gitignored but present:** `dist/` (built at `4a5188a`, the same code as `5fa7b2c`), `apps/web/.next`, `artifacts/` (`mutate81d1.py` and its `-out/` logs).
- **Nothing is running.**

## Verified vs not
- **Verified:**
  - CI on PR #368: 9 passed (lint, unit, e2e 1/2 and 2/2, throttled, engines chrome68, web, media; relay skipped);
  - locally: typecheck, lint, 15,321 unit tests, `viewers-page`, `who-switch` and `text-fit` e2e, `pnpm build:tv` with the bundle tests, rights-names, the secrets scan.
- **Not verified:** nothing on a real TV (option C).
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (352):**
- **A page LiveApp paints in place of Settings draws Settings' frame itself:** `<main class="settings" data-screen data-zone data-index …>`. The e2e driver reads `#app > [data-screen]`. A dialog over the page needs nothing more: the root carries whatever screen is on top.
- **CSS across lazy files:** a startup.js rule that overrides a settings.js class needs two classes (`.groups__row.viewers__row`). The dev server adds a file's CSS as it loads, and startup.js loads first once the picker has shown. It showed only after a start again, as `misfits` "spills by 25". Memory `iptv-css-pipeline-gotchas`, leg 352.
- **A box inside a Dialog's children sits in `.z-dialog__actions`' flex row:** it shrinks to its content, so `justify-content` on it does nothing.
- **Never run prettier:** the repo has none. It rewrapped a whole TSX file (+424/−96); `git checkout -- <file>` undid it. Memory `iptv-dev-toolchain`, leg 352.
- **Mutation:**
  - A mutant that deletes an `if` line and leaves a bare `else` is a load error ("Test Files 1 failed" with no failing test): a fake kill. The runner now prints the failed count; read it.
  - A pattern for `query-service.ts` must use only names it imports (`emptyProfile` isn't).
  - The e2e mutants run through the same runner, the whole spec each (~10-30 s; the control took 13 s).
- **The secrets scan flags `192.168.1.x`** in RELAY's log rows. Main already has 40 such home-LAN mentions from earlier legs, so they aren't blockers. Write no new ones: say "home Wi-Fi".
- **The page's dialogs push screens on the live navigator.** `toPage()` pops every viewer screen down to the list, so a dialog opened from another dialog (menu → colours) closes in one go.

**Still true from earlier legs** (full lists: `git show 94e28a4:HANDOVER.md`, `git show 2480a7b:HANDOVER.md`):
- **Pages under `apps/tv/src/startup/` never import `apps/tv/src/settings/*`:** that makes a shared chunk, which the build refuses. Copy small constants and code instead. settings.js has 8.7 KB left, and 81f adds to it.
- **The `viewer` edit never goes through `applyProfileEdit`** (the sync worker carries it, 5.4 KB left for 81g). The query worker intercepts it in `editProfile`.
- **main.js has 3.4 KB left, and every engine method grows it** (DataEngine is a class). Pass main's existing functions to the page; add no engine method.
- **A new English part touches five places** (memory `iptv-i18n-on-demand`). Words only startup.js reads go in `en-viewers.ts`; main's go in `en.ts`.
- **A new Settings row breaks pins** in guides-state.test.ts and parental-view.test.ts (21 rows now).
- **Larger text in an e2e without Settings:** `restartWith(page, { player: { options: { largeText: 'on' } } }, url)`. A kids viewer in a test needs a set PIN in the profile.
- **A start-again e2e:** mark `window`, act, then poll until the mark is gone before reading the new URL or focus (`startedAgain` in the who-switch and viewers-page specs).
- **Never edit TV sources while an e2e batch or a mutation run is going** (Vite reloads, and the runner edits sources in place).
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread in new code.
- **Load flakes:** `test/tv-data-engine-extras.test.ts`, `relay-check.test.ts`. **CI flakes:** `verify (unit)`'s extras, e2e 1/2's `config-blocklist-play`. Wait for the run to end, then `gh run rerun <run> --failed`.
- **CI:** a TV PR shows 10 checks and takes about 20-25 min. Poll with a job-tmp `poll.sh` in the background (60 s rounds, `gh pr checks <pr> -R Omarmarei/Lablo --json name,bucket --jq '.[] | "\(.bucket) \(.name)"'`; done when 6+ checks and none pending). There's no `jq` or `rev` on this PC.
- **Editing:** Edit and Write only, never a heredoc for source. Commit messages go through `git commit -F` with a job-tmp file. Foreground `sleep` is refused.
- **No real names in tests.** Use invented ones (Quill, Zed, Kid, نجم).

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use a scoped `git add`, check `git diff --cached --name-only`, and run rights-names (`npx vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR. After the merge, `git merge --ff-only origin/main`.
- **PR routine:**
  1. Run the secrets scan on `origin/main..HEAD`. Write `$CLAUDE_JOB_DIR/tmp/scan.sh` again. It checks the added lines for:
     - IPv4 addresses outside TEST-NET, 10.x and 127;
     - emails other than the no-reply one;
     - key or token assignments;
     - `sk_live|AKIA|ghp_|-----BEGIN`;
     - quoted base64 of 40 characters or more.
  2. Push while the repo is private.
  3. Flip it public with this exact command alone in its Bash call: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  4. Wait about 25 s, then `gh pr create`.
  5. Confirm 10 checks.
  6. Merge on green: `gh pr merge <n> --merge`.
  7. Confirm no run is in progress or queued, then flip private, alone in its Bash call.
- **Publish-safe repo:**
  - no secrets and no personal data;
  - no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (the next free one is 10.237);
  - no rights-holder names;
  - never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **TVs:** 79f, 80i and 81h wait (option C).

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none. Still waiting:
- §2's calls;
- §3's privacy line and counsel;
- §5's 50 live rooms per address;
- §1's no-ID question;
- §6's step-34 migrations.

81d2 may raise one: parental's "Remove PIN" while a kids viewer exists. Settle it yourself if one answer is clearly safe (refuse while a kids viewer exists). Otherwise ask.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
