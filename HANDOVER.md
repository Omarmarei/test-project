# Lablo IPTV: relay leg 354 opening prompt (written by leg 353, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-352** did every step up to 81d1. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 353 (this one):**
  - **81d2 refined and split** into 81d2a and 81d2b.
  - **81d2a done:** PR #369 merged as `00afb6d` (10 checks passed on the first run).
    - The Viewers menu of viewers 2 to 5 (never the one watching) has "Set as kids" or "Set as adult" before "Remove".
    - Kids: no question while a PIN is set; a new PIN first (main's `pad.choose`) while none is. Adult: the PIN first (`pad.ask`); at once while no PIN is set.
    - Mutation 17/17 (`artifacts/mutate81d2a.py`). Docs: ADR-014, architecture §4 item 10.
  - **Settled:** parental has no "Remove PIN" (`ParentalChange` is `pin`/`adult`/`group` only), so there is nothing to refuse.
  - **Omar's GitHub Actions notice (in this leg's tab):**
    - The runs cost no minutes (the repo is public during CI).
    - But every run uploaded screenshots, builds and reports with `always()`, kept 14-30 days: **1,492 artifacts, 28.7 GB**, billed as storage on the private repo.
    - `ci.yml` now uploads only on `failure()`, kept 3 days (in PR #369; its own run uploaded only `bench`).
    - The old artifacts were deleted at Omar's word by peer session iptv-a8 (Claude's own delete was refused by the classifier).
  - **Sizes on Tizen:** main.js **496.7 KB (3.3 KB left)**, startup.js 21.5, settings.js 191.3 (8.7 left), query worker 140.4, sync worker 144.6 (5.4 left).
- **Next: 81d2b**, the allow-list page. Not started.
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked.
- **The next Samsung smoke is due at leg 355**, only if the TV answers by itself.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4155-4169**: 81d2, leg 353's refinement (who asks the PIN), 81d2a (done) and **81d2b**.
2. `apps/tv/src/startup/viewers-page.ts`:
   - `read` (~line 151): reads the viewers and whether a PIN is set;
   - `toPage` (~172) and `run` (~185): `run` pops every dialog, so the allow-list page needs a variant that stays open;
   - `setKind` (~267): how the pad is asked;
   - `select` (~283): the menu's actions.
3. `apps/tv/src/startup/ViewersPage.tsx`: `ViewerMenuView` (~line 85) and `dialogOf` (~line 220).
4. `apps/tv/src/settings/parental-page.ts`:
   - `LOCK_KINDS` (line 47) and `lockRows` (lines 125-145): the group rows' order;
   - `readGroups` (lines 211-235): each source's groups by `engine.categories`.
   - Copy them; never import from `settings/`. `storedSources` comes from `../onboarding/engine-loader` (main's), which startup.js may import.
5. `packages/data/src/lock-view.ts` lines 37-60: `kidsLocksOf`, how a kids viewer's allowed lists are read (its `data.favouriteLists` by id).
6. Only if needed: `packages/data/src/viewers.ts` `kidsOf` (~line 132) and the `kids` op in `applyViewerChange`.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -3` shows this handover's commit, then `4a559f5` (the tick), then `00afb6d` (PR #369's merge).
   - `origin/main` is `00afb6d`. `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - `dist/` matches `8139f34` (the same code as `00afb6d`).
2. **Build 81d2b** as RELAY says:
   - **The menu:** "Allowed" for a kids viewer, after the PIN (`pad.ask`; at once while no PIN is set, as `setKind`).
   - **The page:**
     - First the kids viewer's own favourites lists (`target.data.favouriteLists`; `name: null` is the catalog's "Favourites").
     - Then each source's groups: live, then movies, then series, as `lockRows` orders them.
     - Leave out adult groups (`CategoryInfo.adult`; check how `lockOf` tests adult names too), since kids never see them.
   - **A toggle** writes the whole list (`{ op: 'kids', id, kids: { lists, groups } }`), then reads again. The page stays open.
   - **Words:** in `en-viewers.ts` and `ar.ts`.
3. **Tests before the commit:**
   - unit (viewers-page.test.ts);
   - e2e: allow a group and a list, switch to the kids viewer, and see only them on the live screen (81b2's `LockView`; the who-switch spec shows how to switch);
   - text-fit en/ar at both sizes.
4. **Mutation** from a list written first (copy `artifacts/mutate81d2a.py`), **docs** (ADR-014, architecture §4 item 10), **the PR routine**, then tick 81d2b and 81d2, and add a log row.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
  - Newest first: this handover's commit, `4a559f5` (tick 81d2a, log row 353), `00afb6d` (PR #369's merge), `8139f34` (ci), `cac31b9` (81d2a), `a44e66f`.
  - Nothing uncommitted.
- **origin/main** is `00afb6d`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` may be up. **Nothing is in production.**
- **Gitignored but present:** `dist/` (built at `8139f34`), `apps/web/.next`, `artifacts/` (`mutate81d2a.py` and its `-out/` logs).
- **Nothing is running.**

## Verified vs not
- **Verified:**
  - CI on PR #369: all 10 checks passed (lint, unit, e2e 1/2 and 2/2, throttled, engines chrome68, web, media, relay, changes).
  - Locally: typecheck, lint, 15,334 unit tests, e2e viewers-page (6), who-switch, parental-settings, text-fit, `pnpm build:tv` (every budget ok), rights-names, the secrets scan.
- **Not verified:** nothing on a real TV (option C).
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (353):**
- **Main's PIN pad for a startup.js page:** main builds one `pad` object (`{ ask, choose }`, arrows over `parental`, which is a `const` defined later in main.tsx) and passes it to both Parental control and `createViewersHost`.
  - The pad paints over everything (LiveApp's `PIN_SCREEN` check comes first).
  - It pops before calling `done`, so close the menu (`toPage()`) before asking.
  - In e2e: OK opens `pin/pad/0`; `pad(page).purpose` is `set`, then `again`, or `check`; `typePin` comes from `e2e/parental-steps.ts`.
- **startup.js reads parental through viewers.ts:** `parentalOf` is re-exported by viewers.ts, since startup.js has its own copies of viewers.ts and parental.ts (`LAZY_COPIES`). Don't import `@lablo/data/client` there.
- **The menu's order is now Rename, Colour, kind, Remove:** Remove is `actions/3` for viewers 2 to 5. The unit and e2e tests were updated.
- **GitHub Actions storage:**
  - Artifacts on the private repo are billed storage; the public flip saves minutes only.
  - Keep uploads `failure()`-only (`test/ci-changes.test.ts` accepts `failure() && …`).
  - `gh api .../runs/<id>/timing`'s `billable` reads 0 everywhere, so it can't show what was used.
  - Deleting artifacts needs Omar's word (the classifier refuses it otherwise).
  - Memory `iptv-repo-public-lablo`, leg 353.
- **Peer sessions:** iptv-a8 relayed Omar's answer when this leg's question was lost (the watcher cancels a held AskUserQuestion). Check a peer's claim before acting on it (the artifact count had dropped), then reply to its `from=` address.
- **text-fit en-US large failed once** while four specs ran side by side (the player part: a key didn't reach `live/channels` in 10 s). It passed alone, so it's a load flake.

**Still true from earlier legs** (full lists: `git show a44e66f:HANDOVER.md`, `git show 94e28a4:HANDOVER.md`):
- **Pages under `apps/tv/src/startup/` never import `apps/tv/src/settings/*`:** that makes a shared chunk, which the build refuses. Copy small constants and code instead.
- **The `viewer` edit never goes through `applyProfileEdit`** (the sync worker carries it, 5.4 KB left for 81g). The query worker intercepts it in `editProfile`.
- **main.js has 3.3 KB left, and every engine method grows it** (DataEngine is a class). Pass main's existing functions to the page; add no engine method. `engine.categories` already exists.
- **A page LiveApp paints in place of Settings draws Settings' frame itself** (`main.settings` with `data-screen`). A startup.js CSS rule over a settings.js class needs two classes.
- **Mutation:** a mutant that leaves a load error is a fake kill (read the failed-test count). The e2e mutants run the whole spec each.
- **A new Settings row breaks pins** in guides-state.test.ts and parental-view.test.ts (21 rows now).
- **A kids viewer in a test needs a set PIN in the profile** (`restartWith(page, { parental: pinFields(PIN), viewers }, url)`, from `e2e/profile-edit.ts`).
- **A start-again e2e:** mark `window`, act, then poll until the mark is gone (`startedAgain` in the who-switch and viewers-page specs).
- **Never edit TV sources while an e2e batch or a mutation run is going** (Vite reloads, and the runner edits sources in place).
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread in new code.
- **Never run prettier** (the repo has none).
- **Load flakes:** `test/tv-data-engine-extras.test.ts`, `relay-check.test.ts`. **CI flakes:** `verify (unit)`'s extras, e2e 1/2's `config-blocklist-play`. Wait for the run to end, then `gh run rerun <run> --failed`.
- **CI:** a TV PR shows 10 checks and takes about 20-25 min. Poll with a job-tmp `poll.sh` in the background (60 s rounds; done when 6+ checks and none pending). There's no `jq` or `rev` on this PC.
- **Editing:** Edit and Write only, never a heredoc for source. Commit messages go through `git commit -F` with a job-tmp file. Foreground `sleep` is refused.
- **No real names in tests.** Use invented ones (Quill, Zed, Kid, نجم). Write no home-LAN addresses: say "home Wi-Fi".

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
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added §4's Actions storage line, already ticked: the old artifacts are deleted, and nothing is left for Omar. Still waiting:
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
- **Other repos' Actions** (for his information, in omar-checklist §4): zoom-Picks' watchdog and gold-trading-system's routines run on schedules in private repos, so they use minutes. A Lablo leg doesn't touch them.
- **No secret to rotate** is pending from this run.
