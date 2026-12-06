# Lablo IPTV: relay leg 352 opening prompt (written by leg 351, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-350** did every step up to 81c3. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 351 (this one):**
  - **81d refined and split** into 81d1 (the Viewers page) and 81d2 (the kids switch with its allow-list).
  - **81d1 is partial**, committed as `7aa1cd6`: the context check came while its e2e first ran.
  - **Built, green:**
    - The worker's `viewer` edit: `applyViewerChange` in viewers.ts, applied by the query worker's `editProfile` to the stored document.
    - The page in **startup.js**: `viewers-page.ts`, `ViewersPage.tsx` and `openViewers`.
    - Main's `createViewersHost`, LiveApp's paint, and Settings' row "Viewers" after "Parental control".
    - The words, in English and Arabic.
  - **Sizes on Tizen:** main.js **496.6 KB (3.4 KB left)**, startup.js 20.2, settings.js 191.3, query worker 140.4, sync worker unchanged at 144.6.
  - **Left:** the e2e (written, red, uncommitted), mutation, docs, the PR.
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked.
- **The next Samsung smoke is due at leg 355**, only if the TV answers by itself.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4130-4153**: 81d's refinement, 81d1's "Partial in leg 351" and its "Left, in order" (the mutation list is there), and 81d2.
2. `e2e/viewers-page.spec.ts`: the uncommitted spec, about 230 lines.
3. `apps/tv/src/startup/ViewersPage.tsx`: `ViewersView` (its root) and `ViewersPageScreen`.
4. The focus root a page draws:
   - `apps/tv/src/settings/SettingsScreen.tsx` around line 933 (`data-screen={focus.screen}`);
   - one of licence.js's own roots, `apps/tv/src/licence/screens/CodeScreen.tsx` around line 52.
5. Only if needed: `apps/tv/src/startup/viewers-page.ts` (the state, 300 lines) and its test.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` shows only `?? e2e/viewers-page.spec.ts`. It is this leg's, left uncommitted because it is red. Accept it.
   - `log --oneline -3` shows this handover's commit, then `7aa1cd6`, then `2480a7b`.
   - `origin/main` is `706ad6a`. `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - `dist/` was built during this leg, after every source change except `freeColour`'s rewrite and the root's `data-pending`/`data-editing`. Rebuild (`pnpm build:tv`, about 2 min) before tv-bundle or size checks.
2. **Fix the e2e's drawn focus.**
   - **The symptom:** every `remote.go` on the page timed out with engine `viewer-list/rows/0` and drawn `null`.
   - **The cause:** `RemoteDriver.expectFocus` reads `#app > [data-screen]` (`data-screen`, `data-zone`, `data-index`). SettingsScreen's root carries them for Settings' own pages, but LiveApp paints this page itself.
   - **The fix:** give `ViewersView`'s root the focus's three attributes, as licence.js's screens do. Check whether `.settings__page` needs the `.settings` wrapper SettingsScreen gives it for its layout, then screenshot both languages.
   - **Then run the spec:** `npx playwright test e2e/viewers-page.spec.ts --project=chromium`. It has 2 tests × en-US and ar-SA. The second walks every dialog with Larger text, checking `misfits`.
   - Expect more first-run fixes in the spec (it never got past the first `go`). Commit it once green.
3. **Whole unit suite, then repo-wide lint and typecheck.**
   - `settings-rows.ts`' `SETTINGS_ROWS` now includes `viewerList`, and text-fit walks it. Run `e2e/text-fit.spec.ts` and `e2e/who-switch.spec.ts` (the "Who's watching?" row index is `SETTINGS_SHOWN.length`, now one more).
4. **Mutation**, from the list in RELAY 81d1's "Left" item 3. It was written before the tests: about 31 worker mutants, 30 page mutants and 8 e2e mutants, plus a comment-only control per group.
   - Rewrite the Node runner from memory `mutation-script-windows`.
   - Run e2e mutants by Edit, the whole spec each.
5. **Docs:**
   - ADR-014's "The start's screens": startup.js now also holds Settings › "Viewers", behind its own loading screen.
   - architecture.md §4 item 10.
6. **The PR routine** (below), then tick 81d1 with a log row. 81d2 is next.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
  - Newest first: this handover's commit, `7aa1cd6` (81d1's green part, RELAY's refinement and notes, log row 351), `2480a7b`, `1b902f4`, `706ad6a` (PR #367's merge).
  - Uncommitted: `e2e/viewers-page.spec.ts` (red, see step 2).
- **origin/main** is `706ad6a`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` may be up; both local databases have every migration. **Nothing is in production.**
- **Gitignored but present:** `dist/`, `apps/web/.next`, `artifacts/` (the failed run's traces under `artifacts/playwright-results/viewers-page-*`).
- **Nothing is running.**

## Verified vs not
- **Verified:**
  - typecheck (apps/tv, packages/data, then the whole workspace before the last view edits);
  - eslint on every changed file;
  - unit tests: viewers.test.ts (26), query-service-viewers.test.ts (9), viewers-page.test.ts (13), settings, i18n, lazy, live, startup and build (5,585 tests, 3 pins fixed), rights-names;
  - `pnpm build:tv`: the lazy-file rules pass, so startup.js holds the page and main.js only the host.
- **Not verified:** the e2e, the whole unit suite, repo-wide lint, mutation, CI.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (351):**
- **The page lives in startup.js, not settings.js.** settings.js has 8.7 KB left, and 81f adds to it. Pages under `apps/tv/src/startup/` must never import `apps/tv/src/settings/*`: that makes a shared chunk, which the build refuses. Copy small constants instead (`VIEWER_ROW` copies `GROUPS`' 88/8). Memory `iptv-store-build-test-copy`, leg 351.
- **The `viewer` edit never goes through `applyProfileEdit`,** which answers `null` for it. The sync worker carries `applyProfileEdit` and has about 5 KB left for 81g. The query worker intercepts the edit in `editProfile`. Memory `iptv-tv-bundle-polyfills`, leg 351.
- **A page LiveApp paints needs its own focus root** for the e2e driver (step 2 above). Memory `iptv-ui-test-gotchas`, leg 351.
- **The restart:** Back on the page compares the count with main's `several` from the start. When it crossed one ↔ several, `restart()` runs (main's `plainStart`, which parental's restart now shares). Back waits while a change is out.
- **Refused by the worker:** a sixth viewer, an id in use, the main viewer removed or made kids, kids without a PIN, and remove/kind/kids of the viewer watching. The page offers Remove only for viewers 2-5 but the one watching. 81d2 adds the Kids action. The worker's `kind`/`kids` ops are built and tested already.
- **For 81d2:** settle parental's "Remove PIN" while a kids viewer exists (kids could then leave freely).
- **`cd "<wt>" && ...` in one Bash call moved this session's working directory to the worktree** with no prompt. Prefer absolute paths anyway.

**Still true from earlier legs** (full lists: `git show 2480a7b:HANDOVER.md`, `git show b19eba5:HANDOVER.md`):
- **A new English part touches five places** (memory `iptv-i18n-on-demand`, leg 348). Words main shows go in `en.ts`; words only a lazy file reads go in its part (`en-viewers.ts` for startup.js).
- **A new Settings row breaks pins** in guides-state.test.ts and parental-view.test.ts (done for `viewerList`: 21 rows).
- **Larger text in an e2e without Settings:** `restartWith(page, { player: { options: { largeText: 'on' } } }, url)`.
- **main.js grows with every engine method.** DataEngine is a class, so its methods aren't tree-shaken. 81d1 added none: the page uses `profile`, `viewer` and `editProfile`.
- **Main must not import `viewers.ts`'s readers.** startup.js reads them through its copy (`LAZY_COPIES`).
- **A viewer's-data e2e must check something main reads itself.**
- **A start-again e2e:** mark `window`, act, then poll until the mark is gone before reading the new URL or focus (`startedAgain` in who-switch and viewers-page specs).
- **Never edit TV sources while an e2e batch runs** (Vite reloads).
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread in new code.
- **Load flakes:** `test/tv-data-engine-extras.test.ts`, `relay-check.test.ts`. **CI flakes:** `verify (unit)`'s extras, e2e 1/2's `config-blocklist-play`. Wait for the run to end, then `gh run rerun <run> --failed`.
- **CI:** a TV PR shows 10 checks and takes about 20-25 min. Poll with a job-tmp `poll.sh` in the background (60 s rounds, `gh pr checks <pr> -R Omarmarei/Lablo --json name,bucket --jq '.[] | "\(.bucket) \(.name)"'`). There's no `jq` or `rev` on this PC.
- **Editing:** Edit and Write only, never a heredoc for source. Multi-line patches go in a python script written with Write (`newline=""`). Commit messages go through `git commit -F` with a job-tmp file. Foreground `sleep` is refused.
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

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
