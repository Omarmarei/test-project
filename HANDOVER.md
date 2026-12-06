# Lablo IPTV: relay leg 356 opening prompt (written by leg 355, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-354** did every step up to 81d2b's build. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 355 (this one):**
  - **81d2b done:** docs (`35cc888`), PR #370 green on the first run (8 passed, 2 skipped), merged as **`780b1e8`**. 81d2 and 81d ticked. The repo is PRIVATE again.
  - **81e refined against the code and split** (RELAY lines 4175-4193):
    - Search, adult-always-locked and leaving-by-PIN were already done by 81b2 (lock-view.ts) and the picker (who.ts:154). They need only e2e proof.
    - Left: Settings' doors (81e2) and the worker's refusals (81e1).
  - **81e1 built and committed (`b1f1a70`), NOT merged yet.** It goes out in 81e2's PR.
    - **Refusals:** `editProfile` answers `false` to a kids viewer's edits, except its own kinds (`KIDS_EDITS`: favourite, progress, episode, player, reminder, follow, notice). So `setPin` is refused too.
    - **`LockState.kids`** (optional; the worker always sets it).
    - **Lists:** `profile()` serves a kids viewer only the lists that `kids.lists` names (so the rail's chips and the star's panel show only those), and a list the kids viewer makes joins its allow-list (`allowNewLists`, viewers.ts).
    - **Tests:** query-kids 23 (+7); the full unit suite 15,386; typecheck, lint, `build:tv`, rights-names.
    - **Mutation:** 27/27 (`artifacts/mutate81e1.py`).
    - **Sizes:** query worker 140.4 → **141.6 KB** (8.4 left). main.js **496.7 unchanged (3.3 KB left)**, sync 144.6, startup.js 26.6.
  - **Samsung smoke skipped:** the PC is on home Wi-Fi and the TV is silent (`000`).
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked. The next Samsung smoke is due at leg 360.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4175-4193:** 81e's refinement, 81e1 as built, and **81e2's plan and Done when**.
2. **apps/tv/src/live/live-state.ts:**
   - lines 440-462: the header's indices; `HEADER_SETTINGS` = 5 and `HEADER_WHO` = 6;
   - ~line 1465: `viewerSwitch` and `headerZone`'s count;
   - ~line 1490: OK on the header;
   - ~line 632: its `lockState()` read.
3. **apps/tv/src/live/LiveApp.tsx lines 390-396:** the header's buttons.
4. **apps/tv/src/main.tsx:**
   - 629-670: `createLive` options, `switchViewer`;
   - ~789: the guide's `map`, "Guide channel";
   - ~839 and ~845: the licence lock card's `settings`, `hasPin`;
   - ~1093: `openSettings`;
   - ~1115: the no-PIN dialog's `check`;
   - ~1196: the info bar's `editChannel`.
5. Only if needed: `apps/tv/src/licence/screens/lock-card.ts:27` and ~101 (`LOCK_ACTIONS`); `e2e/viewers-page.spec.ts` for the kids-viewer e2e setup (`restartWith(page, { parental: pinFields(PIN), viewers }, url)`).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -4` shows this handover's commit, `4c61dd4` (the RELAY tick), `b1f1a70` (81e1), then `780b1e8` (PR #370's merge).
   - `origin/main` is `780b1e8`. `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Build 81e2 (the TV)**, as RELAY's 81e2 says:
   - **Reading the flag:** main reads `kids` at the start, from the lock state it already reads. Add no engine method.
   - **The header drops "Settings":** 6 buttons, "Who's watching?" last. `HEADER_WHO`'s place moves. LiveApp.tsx and live-state.test.ts pin it.
   - **The other doors close:**
     - the info bar's pencil goes;
     - the guide details' "Guide channel" goes;
     - check that the no-PIN dialog's "Set a PIN" can't be reached;
     - the licence lock card's "Settings" goes, or leads to "Who's watching?" (decide against licence.js's code).
   - A kids viewer exists only with 2+ viewers, so its "Who's watching?" is always there.
   - **Size:** keep main.js's growth small (3.3 KB left).
   - **Then:** unit tests; e2e en/ar (no Settings button; only the allowed lists' chips; search finds only allowed content; an allowed adult group stays hidden; "Who's watching?" → an adult asks the PIN); text-fit of the six-button header at both sizes; mutation; the full suite; `build:tv`.
3. **Optional: split 81e2 if it's larger than a leg.** Commit the green parts and leave the rest in RELAY.
4. **The PR routine** (below) for 81e1 + 81e2 together. Then tick 81e2 and 81e (PR number, merge commit), and add a progress-log row 356.
5. **After 81e:** 81f (preferences per viewer or per TV), then 81g (sync and backup of viewers). The sync worker has 5.4 KB left for 81g, so measure early.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
  - Newest first: this handover's commit, `4c61dd4`, `b1f1a70`, `780b1e8` (= origin/main), `35cc888`.
  - Nothing uncommitted.
- **origin/main** is `780b1e8`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Gitignored but present:** `dist/` (built at `b1f1a70`'s code); `artifacts/mutate81e1.py` and its `-out/`; the older `artifacts/mutate81d2b*`.
- **Nothing is running.** Nothing is in production.

## Verified vs not
- **Verified locally:**
  - typecheck and lint (after the last test edit);
  - the full unit suite (15,386 passed, 81e1 in);
  - query-kids 23;
  - `build:tv`, every budget ok;
  - rights-names;
  - mutation 27/27.
- **81d2b verified in CI:** PR #370, every check passed.
- **Not yet:**
  - 81e1 in CI (it rides with 81e2's PR);
  - anything on a real TV (option C).
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (355):**
- **`LockState.kids` is optional** on purpose: ~40 TV test fakes build `{ pin, unlocked, kinds }`. Read it as `state.kids === true`. The worker's exact pins carry `kids: false` (query-locks, onboarding-loader-mock, parental-mock, tv-data-engine). Memory `iptv-data-layer-test-gotchas`, leg 355.
- **One valid edit of every `ProfileEdit` kind** is in `packages/data/src/query-kids.test.ts` (`OWN`, `ADULTS`): copy shapes from there.
- **What a kids viewer can still do:**
  - favourites (the star, the red key) on its allowed lists, plus lists it makes, which join its allow-list;
  - its places and progress, player choices, reminders, My teams, notices.
- **The phone remote's edits** with a kids viewer watching hit the same refusals: they go through the TV's `editProfile`.
- **`(await q.profile())!.doc` is loosely typed** in tests: cast `as ProfileDoc`, or typecheck fails while vitest passes.
- **The query worker now carries `eachViewer`** (+1.2 KB). Memory `iptv-tv-bundle-polyfills`, leg 355.
- **Samsung check:** one call does it during the repo flip's wait: `ipconfig | grep -i ipv4; curl -s -m 5 -o /dev/null -w "%{http_code}\n" http://10.50.231.x:8001/api/v2/`.

**Still true from earlier legs** (full lists: `git show 9b6fb21:HANDOVER.md`, `git show 1d62f41:HANDOVER.md`):
- **Pages under `apps/tv/src/startup/` never import `apps/tv/src/settings/*`:** that makes a shared chunk, which the build refuses. Copy small constants and pin them by test.
- **main.js has 3.3 KB left, and every engine method grows it** (DataEngine is a class). Pass main's existing functions; add no engine method.
- **The `viewer` edit and the kids refusals never go through `applyProfileEdit`** (the sync worker carries it). Both are intercepts in query-service's `editProfile`.
- **A page LiveApp paints in place of Settings draws Settings' frame itself** (`main.settings` with `data-screen`).
- **A kids viewer in a test needs a set PIN in the profile.** Main's pad pops before calling `done`, so close a menu (`toPage()`) before asking.
- **Mutation:**
  - a mutant that leaves a load error is a fake kill (read the error: an `AssertionError` in `beforeEach` is a real kill);
  - e2e mutants run the whole spec each;
  - never edit TV sources while an e2e batch or a mutation run is going.
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread in new code.
- **Never run prettier** (the repo has none).
- **Load flakes:** `test/tv-data-engine-extras.test.ts`, `relay-check.test.ts`. **CI flakes:** `verify (unit)`'s extras, e2e 1/2's `config-blocklist-play`. Wait for the run to end, then `gh run rerun <run> --failed`.
- **CI:**
  - A TV PR shows 10 checks and takes about 20 min (#370: e2e about 18 min).
  - Poll with a job-tmp `poll.sh` in the background (60 s rounds; done when 6+ checks and none pending). There's no `jq` or `rev` on this PC.
  - Artifacts upload on failure only, kept 3 days.
- **Editing:** Edit and Write only, never a heredoc for source. Commit messages go through `git commit -F` with a job-tmp file. Foreground `sleep` is refused. Never `cd` in a Bash call (it moves the session's working folder).
- **No real names in tests.** Use invented ones (Quill, Zed, Kid, نجم). Write no home-LAN addresses: say "home Wi-Fi".

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use a scoped `git add`, check `git diff --cached --name-only`, and run rights-names (`npx vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR. Building the next step uncommitted is fine. After the merge, `git merge --ff-only origin/main`.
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
- **TVs:** 79f, 80i and 81h wait (option C). Samsung smoke every 5th leg, only if the TV answers by itself.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none. Two of 81e1's choices are recorded in RELAY rather than asked: a kids viewer keeps its favourites edits, and lists it makes are allowed. Still waiting:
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
