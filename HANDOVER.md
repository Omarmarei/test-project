# Lablo IPTV: relay leg 355 opening prompt (written by leg 354, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-353** did every step up to 81d2a. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 354 (this one): 81d2b partial** (the context check came during the mutation run). Everything built is committed and green; only docs and the PR are left.
  - **Built:** a kids viewer's menu (viewers 2 to 5, not the one watching) is Rename, Colour, "Set as adult", **"What they can watch"**, Remove.
    - It asks the PIN first (main's `pad.ask`), and opens at once while no PIN is set.
    - The page lists the viewer's own favourites lists, then each source's groups: live, then movies, then series, as parental's "Locked groups" orders them.
    - It **leaves out adult groups and groups the user locked**: a kids viewer never sees either (lock-view.ts `lockOf`). RELAY said adult only; locked was added for the same reason. Say so in the ADR.
    - OK on a row writes the whole allow-list (`{ op: 'kids' }`): that row flipped, the rest as stored, including entries the page doesn't show. Then it reads the viewers again. The page stays open, and closes if the viewer is gone or is no longer kids.
  - **Tests:**
    - viewers-page.test.ts: 32, of which 15 are new.
    - New viewers-view.test.ts: 3, hook-free view tests.
    - e2e viewers-page.spec.ts: 8 passed, twice.
    - The full unit suite (15,376), typecheck, lint, rights-names, `build:tv`.
  - **Mutation** (`artifacts/mutate81d2b.py`, list written first): 74 of 75 killed, and the 3 controls survived. The survivor was dead code and is removed.
  - **Sizes on Tizen:** main.js **496.7 KB, unchanged (3.3 KB left)**; startup.js 21.5 → **26.6**; settings.js 191.3; query worker 140.4; sync worker 144.6 (5.4 left).
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked.
- **The Samsung smoke is due at this leg (355)**, only if the TV answers by itself (memory `iptv-samsung-tv`, `iptv-tv-autonomous-muted`). Never ask Omar to act at the TV.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4168-4174**: 81d2b, and under it "Partial in leg 354": what was built and the "Left, in order" list.
2. **docs/adr/ADR-014-settings-loaded-on-first-open.md, line 44 on**: the "Settings › Viewers is in startup.js too" bullet that 81d1 and 81d2a amended. Add 81d2b's allow-list to it.
3. **docs/architecture.md, around line 3837**: §4 item 10, "The start's screens on demand". Add a sentence for the allow-list.
4. Only if needed: `git -C "<wt>" show eecca27 --stat`, and `apps/tv/src/startup/viewers-page.ts`'s doc comment (top, ~lines 11-50).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -3` shows this handover's commit, then `ef4fade` (RELAY progress and the dead line removed), then `eecca27` (81d2b).
   - `origin/main` is `00afb6d`. `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Docs:** ADR-014 and architecture.md §4 item 10, as above. Commit (`docs: …`).
3. **Optional Samsung smoke** (leg 355), only if the TV answers by itself.
4. **The PR routine** (below), then tick 81d2b and 81d2 in RELAY (with the PR number and merge commit), and add a progress-log row 355.
5. **Next step after 81d2: 81e (Kids).**
   - Its refinement: only the allowed lists and groups (hide the chips of lists that `kids.lists` doesn't name; 81b2 left that to 81e); no Settings; search covers allowed content only; leaving kids needs the PIN; adult content is always locked.
   - Also left to 81e by 81b2: the worker refusing a kids viewer's parental or channel-lock edits.
   - Refine 81e against the code before building, and split it if it's larger than a leg.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
  - Newest first: this handover's commit, `ef4fade`, `eecca27`, `1d62f41` (leg 353's handover), `4a559f5`, `00afb6d` (PR #369's merge).
  - Nothing uncommitted.
- **origin/main** is `00afb6d`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Gitignored but present:**
  - `dist/` (built at `eecca27`, which is the same code as `ef4fade` but for one dead line);
  - `artifacts/mutate81d2b.py` and its `-out/` logs;
  - `artifacts/screenshots/viewers-allow-*.png`.
- **Nothing is running.** Nothing is in production.

## Verified vs not
- **Verified locally:**
  - typecheck and lint;
  - the full unit suite (15,376 passed) before the view test was added; after it, the startup tests (53) and i18n (4,293);
  - e2e viewers-page (8, en-US and ar-SA);
  - `build:tv`, every budget ok;
  - rights-names;
  - mutation 74/75, the survivor removed.
- **Not yet:**
  - CI (no PR yet);
  - the secrets scan, which runs in the PR routine;
  - the text-fit spec (no new Settings row, so it should be unaffected);
  - anything on a real TV (option C).
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (354):**
- **The kids viewer's menu is now Rename, Colour, Set as adult, What they can watch, Remove.** Remove is `actions/4` for a kids viewer and still `actions/3` for an adult. The unit tests were updated.
- **The groups read is not counted in `pending`.** Counted, it blocked Back and the viewers' OK while groups loaded. The e2e waits on `viewer-allow`'s `data-status="ready"`, `data-pending="0"` and `data-count` (`allowSettled`). Memory `iptv-ui-test-gotchas`, leg 354.
- **`allowRows` is `[]` until the read is `ready`.** The gate lives in the page, so unit tests reach it.
- **Words:**
  - New keys in en-viewers.ts and ar.ts: `viewers.allowList`, `viewers.allowTitle`, `viewers.allowIntro`, `viewers.allowed`, `viewers.notAllowed`, `viewers.ownList`, `viewers.allowReadFailed`.
  - Main's keys reused: `parental.noGroups`, `live.noGroup`, `category.favourites`, `guides.from` and the kind titles. The en-licence test allows reusing main keys from startup files.
- **startup.js imports main's modules** (`__labloDefine("startup",["exports","./main"]…)`). `storedSources` from onboarding/engine-loader isn't copied. To check, grep `dist/tv/tizen/startup.js` for a string only that module has. Memory `iptv-tv-bundle-polyfills`, leg 354.
- **What a kids viewer sees until 81e:**
  - only the allowed groups' chips;
  - "All channels" holds only those groups' channels;
  - all its list chips show;
  - an allowed list's item from a group that isn't allowed shows only inside the list chip.
- **The mock catalog's groups on the allow-list:**
  - 5 live: "Test News", "اختبار - أخبار", "Kids Test | أطفال", "Sports Test", "Radio Test". The adult "18+ Test (lock check)" is left out.
  - 2 movies, 1 series.

**Still true from earlier legs** (full lists: `git show 1d62f41:HANDOVER.md`, `git show a44e66f:HANDOVER.md`):
- **Pages under `apps/tv/src/startup/` never import `apps/tv/src/settings/*`:** that makes a shared chunk, which the build refuses. Copy small constants (as `ALLOW_KINDS` and `ALLOW_ROWS`, pinned by test). Tests may import from settings.
- **main.js has 3.3 KB left, and every engine method grows it** (DataEngine is a class). Pass main's existing functions; add no engine method.
- **The `viewer` edit never goes through `applyProfileEdit`** (the sync worker carries that, with 5.4 KB left for 81g). The query worker intercepts it in `editProfile`.
- **A page LiveApp paints in place of Settings draws Settings' frame itself** (`main.settings` with `data-screen`). A startup.js CSS rule over a settings.js class needs two classes.
- **A kids viewer in a test needs a set PIN in the profile** (`restartWith(page, { parental: pinFields(PIN), viewers }, url)`). Without one, the allow-list opens at once.
- **Main's pad pops before calling `done`,** so close the menu (`toPage()`) before asking.
- **Mutation:** a mutant that leaves a load error is a fake kill (read the failed-test count). The e2e mutants run the whole spec each.
- **Never edit TV sources while an e2e batch or a mutation run is going** (Vite reloads, and the runner edits sources in place).
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread in new code.
- **Never run prettier** (the repo has none).
- **Load flakes:** `test/tv-data-engine-extras.test.ts`, `relay-check.test.ts`. **CI flakes:** `verify (unit)`'s extras, e2e 1/2's `config-blocklist-play`. Wait for the run to end, then `gh run rerun <run> --failed`.
- **CI:**
  - A TV PR shows 10 checks and takes about 20-25 min.
  - Poll with a job-tmp `poll.sh` in the background (60 s rounds; done when 6+ checks and none pending). There's no `jq` or `rev` on this PC.
  - Artifacts upload on `failure()` only, kept 3 days (billed storage on the private repo). Deleting artifacts needs Omar's word.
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
