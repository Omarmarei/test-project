# Lablo IPTV: relay leg 357 opening prompt (written by leg 356, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-355** did every step up to 81e1. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 356 (this one): 81e2 built and committed (`fb6d943`), NOT merged.** The context check came right after the mutation run, so the PR routine is left. 81e1 (`b1f1a70`) is also unmerged and rides in the same PR.
  - **A kids viewer's TV has no door to Settings:**
    - the header has six buttons, no "Settings", "Who's watching?" last (`whoAt(kids)`), drawn at the seven-button spacing;
    - the info bar has no pencil;
    - the guide's details have no "Guide channel";
    - a restore's Sources and guides don't open;
    - the licence lock card's fourth button is "Who's watching?" (`who`), and its "what stays open" line is gone.
  - **Changed from the plan:** main learns `kids` from the worker's `profile()` (`LoadedProfile.kids: true`), not from `lockState()`. `lockState()` awaits `ensureLoaded` (every catalog), so it would freeze the picker for seconds. Memory: `iptv-lockstate-waits-catalogs`.
  - **Verified locally:**
    - unit tests in 6 files; the full suite 15,394 passed (+1 licence-file test after it);
    - typecheck and lint after the last test edit; `build:tv` with every budget ok (main.js **496.9 KB, 3.1 left**; query worker 141.7; licence.js 64.1); rights-names;
    - the new **e2e/kids.spec.ts**, 2 passed (en, ar);
    - mutation 31/32 (`artifacts/mutate81e2.py`; pl06 is equivalent), both controls survived.
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked. The next Samsung smoke is due at leg 360.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md, grep `Built in leg 356`** (about 10 lines under 81e2): what was built, and what is left.
2. Nothing else is needed for the PR routine. For 81f after it: grep RELAY for `81f. **Preferences`.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from this handover's commit.
   - `log --oneline -5` shows the handover commit, `68b8f08` (the RELAY notes), `fb6d943` (81e2), `375e0da`, `4c61dd4`, `b1f1a70` (81e1).
   - `origin/main` is `780b1e8`. The relay branch is pushed. `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **The PR routine (below) for 81e1 + 81e2 together.** Title it something like "Kids viewers: what they may change, and no door to Settings (steps 81e1, 81e2)". The new spec is `e2e/kids.spec.ts`; if CI fails there, read its annotation first.
3. **Then:** tick 81e2 and 81e in RELAY with the PR number and merge commit, add log row 357, commit, push, then `git merge --ff-only origin/main`.
4. **Next step: 81f** (preferences per viewer or per TV). Refine it against the code first, then 81g (sync and backup of viewers; the sync worker has 5.4 KB left, so measure early).

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
  - Newest first: the handover commit, `68b8f08`, `fb6d943`, `375e0da`, `4c61dd4`, `b1f1a70`, `780b1e8` (= origin/main).
  - Nothing uncommitted.
- **origin/main** is `780b1e8`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Gitignored but present:** `dist/` (built at `fb6d943`'s code); `artifacts/mutate81e2.py` and its `-out/`; screenshots `artifacts/screenshots/kids-header-*.png`.
- **Nothing is running.** Nothing is in production.

## Verified vs not
- **Verified locally:** everything listed under Status.
- **Not yet:**
  - 81e1 and 81e2 in CI;
  - anything on a real TV (option C).
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (356):**
- **`lockState()` waits for every catalog.** Never read it before the first paint. `profile()` is cheap and carries `kids`. Memory `iptv-lockstate-waits-catalogs`.
- **e2e** (memory `iptv-ui-test-gotchas`, leg 356):
  - UP from the live list lands on the header button focused last, not on 0;
  - a channel played in a test resumes at the next start (the player opens over live), so put player steps last;
  - an in-app restart needs `mark(page)` + `startedAgain`;
  - the guide's details: press forward, poll `data-time`, then OK. `programme-map` is "Guide channel".
- **The Arabic "قناة واحدة" (one channel) meta line** was cut 25 px with Larger text at the plain six-button spacing, so the kids header uses the seven's spacing. A one-viewer TV (plain spacing) on a one-channel group may hit the same cut. It's noted in RELAY as "Seen, not fixed".
- **Not covered by tests, named in the mutation script:**
  - LockScreen's `who={lock.who}`;
  - main's `who:` and the restore guard (no e2e locks or restores with a kids viewer picked).
- **Don't `cd` in Bash:** it moved this session's folder (harmless here, since it was the worktree).

**Still true from earlier legs** (full lists: `git show 9b6fb21:HANDOVER.md`, `git show 1d62f41:HANDOVER.md`):
- **`LockState.kids` is optional:** read it as `state.kids === true`. The same goes for `LoadedProfile.kids`.
- **Pages under `apps/tv/src/startup/` never import `apps/tv/src/settings/*`.**
- **main.js has 3.1 KB left, and every engine method grows it.** Pass flags on existing options.
- **Mutation:**
  - check each kill's assertion;
  - e2e mutants run the whole spec;
  - never edit TV sources while e2e or mutation runs.
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread in new code.
- **Never run prettier.**
- **Load flakes:** `test/tv-data-engine-extras.test.ts`, `relay-check.test.ts`. **CI flakes:** `verify (unit)`'s extras, e2e 1/2's `config-blocklist-play`. Wait for the run to end, then `gh run rerun <run> --failed`.
- **CI:**
  - A TV PR shows 10 checks and takes about 20 min.
  - Poll with a job-tmp `poll.sh` in the background (60 s rounds; done when 6+ checks and none pending). There's no `jq` or `rev` on this PC.
  - Artifacts upload on failure only, kept 3 days.
- **Editing:** Edit and Write only. Commit messages go through `git commit -F` with a job-tmp file. Foreground `sleep` is refused.
- **No real names in tests** (Quill, Zed, Kid, نجم). Write no home-LAN addresses.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use a scoped `git add`, check `git diff --cached --name-only`, and run rights-names (`npx vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR.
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
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none. It made one choice and recorded it in RELAY rather than asking: for a kids viewer, the lock card's "Settings" became "Who's watching?". Still waiting:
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
