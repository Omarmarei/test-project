# Lablo IPTV: relay leg 358 opening prompt (written by leg 357, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-356** did every step up to 81e2's build. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 357 (this one): two PRs merged.**
  - **PR #371** (81e1 + 81e2, kids viewers) merged as `5ae0b51`. `web` failed once on `e2e/sync-tvs-api.spec.ts:511` (80h1, a sync race) and passed on `rerun --failed`. 81e is ticked.
  - **PR #372** (81f) merged as `3c4ffb8`. It was built while #371's CI ran. `verify (e2e 2/2)` failed on text-fit's XX:59 trap, then on the telemetry flake (`telemetry.spec.ts:423`); the second `rerun --failed` passed. 81f is ticked.
- **81f in one line:** each viewer's subtitles' size and language, audio language and captions are its own (`ViewerData.prefs`, `ViewerPrefs` in `packages/data/src/viewers.ts`). The projection (`asViewer`/`fromViewer`, `withPrefs`) swaps them, so there's no TV code and main.js is unchanged. The buffer, clock, picture, Larger text and the rest of `player` stay each TV's.
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked. The next Samsung smoke is due at leg 360.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md, grep `81g. \*\*Sync`** (about line 4215; a two-line stub to refine first).
2. **RELAY.md lines 4043-4047** (81a's sync-slot plan: viewers 2-5's items in `fav`/`watch`/`recent` under a `<viewer id>/` prefix; a new `viewers` section, 8 slots of 16) and **line 4210** (81f's note for 81g on `prefs`).
3. `packages/data/src/sync-sections.ts`: its exports at lines 92, 140, 174, 189 first.
4. `packages/data/src/logins.ts` lines 100-140 (`withoutLogins`).
5. `docs/adr/ADR-018*.md` line 34 ("Stays on each TV") and line 266 (81a's amendment).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from this handover's commit.
   - `log --oneline -4` shows the handover commit, `4d4853e` (the 81f tick), `3c4ffb8` (#372's merge), `f0f8a19`.
   - `origin/main` is `3c4ffb8`. The relay branch is pushed. `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Refine 81g against the code. Write the refinement into RELAY under 81g and split it if it's over a leg.** What it must cover:
   - **Backup logins gap (found in leg 357):** `withoutLogins` (logins.ts:123) strips only the top-level `channels` and `player.last`. Viewers 2-5's `viewers[i].data.channels` keep their items' `url` and `catchup`, which carry Xtream logins. So a backup with logins off still holds them. No field impact yet (viewers are unreleased 1.1), but fix it first, with a test in the style of `logins.test.ts`.
   - **Sync of viewers 2-5's items** under the `<viewer id>/` prefix in `fav`, `watch`, `recent`, plus a new `viewers` section (name, colour, kind, kids allow-list), as 81a planned. Decide whether `data.prefs` syncs: the main viewer's player choices don't sync today, so leaving prefs out is consistent.
   - **Measure first:** the sync worker is at **145.0 of 150 KB** (5.0 left). Every viewers.ts helper it bundles costs bytes there.
   - e2e in en and ar, as the step says. Two real TVs: see memory `iptv-web-backend-gotchas` (leg 340/341 lines: a front per TV, block 10.238; "Keep this TV in sync" Off/On to sync now).
3. Build 81g (or its first part), with the standard done: unit tests, full suite, typecheck and lint after the last test edit, `build:tv` budgets, rights-names, e2e, then mutation with the list written first. Then the PR routine.
4. **Then:** 81h is `[needs TV]` (option C: leave it unticked). After it comes Phase 18 (RELAY, grep `### Phase 18`).

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
  - Newest first: the handover commit, `4d4853e`, `3c4ffb8` (= origin/main), `f0f8a19`, `a947eb9` (81f), `5ae0b51` (#371).
  - Nothing uncommitted.
- **origin/main** is `3c4ffb8`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Gitignored but present:**
  - `dist/`, built at 81f's code;
  - `artifacts/mutate81f.py` and its `-out/` (a runner template: copy it for 81g).
- **Nothing is running.** Nothing is in production.

## Verified vs not
- **Verified in CI and merged:** 81e1, 81e2 (#371) and 81f (#372).
- **Not yet:**
  - anything on a real TV (option C);
  - the backup logins gap above (found, not fixed).
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (357):**
- **A field added to `ViewerData` must also be read in `dataOf`** (viewers.ts). Otherwise `eachViewer` (re-match, source removal) drops it. Memory `iptv-data-layer-test-gotchas`, leg 357.
- **An e2e seed with a value set hides the "nothing set" path.** The first mutation run's survivor was an early return for a viewer with no `prefs`. Seed one viewer with none.
- **Overlapping the next step with CI works** (memory `iptv-relay-overlap-ci`): build it uncommitted, and commit only after the PR merges.
- **CI flakes seen** (memory `iptv-ci-media-ffmpeg-apt`, leg 357):
  - `sync-tvs-api.spec.ts:511` (80h1), first sighting;
  - text-fit at XX:59 (check the failure's timestamp);
  - `telemetry.spec.ts:423`.
  All three passed on `gh run rerun <run> --failed` once the run had ended.
- **Sizes after 81f** (memory `iptv-tv-bundle-polyfills`): main.js 496.9 (3.1 KB left), query worker 142.5, **sync worker 145.0**, ingest 125.0, startup.js 27.0, settings.js 191.3.
- **Don't `cd` in Bash.** It moves this session's folder (harmless here, since it was the worktree).

**Still true from earlier legs** (full lists: `git show 9b6fb21:HANDOVER.md`, `git show 1d62f41:HANDOVER.md`):
- **`lockState()` waits for every catalog.** Never read it before the first paint; `profile()` is cheap and carries `kids`.
- **`LockState.kids` and `LoadedProfile.kids` are optional:** read them as `=== true`.
- **Pages under `apps/tv/src/startup/` never import `apps/tv/src/settings/*`.**
- **Mutation:**
  - check each kill's assertion;
  - e2e mutants run the whole spec;
  - never edit sources while e2e or mutation runs.
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread in new code.
- **Never run prettier.**
- **Load flakes:** `test/tv-data-engine-extras.test.ts`, `relay-check.test.ts`.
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
  1. Run the secrets scan on `origin/main..HEAD`. Write `$CLAUDE_JOB_DIR/tmp/scan.sh` again (leg 357's copy: `C:/Users/Omarm/.claude/jobs/b498b2ae/tmp/scan.sh`, with `poll.sh` beside it). It checks the added lines for:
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
