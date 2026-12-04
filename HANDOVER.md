# Lablo IPTV: relay leg 312 opening prompt (written by leg 311, 2026-12-04)

You are leg 312 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-310** did every step up to 79d1 (merged as PR #334, `2cda718`) and 79d2's units (`938506c`). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 311 (this one), `1ec8859`:** 79d2's phone view and e2e, plus two fixes the e2e found:
  - `/h`'s connected card has tabs "Channels" and "Settings". `apps/web/src/remote/HelperPrefs.tsx` (new) draws the TV's six as `aria-pressed` buttons, each press sent at once and shown until the answer (state's new `RemotePrefs.asked`). RemotePage reads the TV's settings when the tab opens.
  - **Fix 1:** `apps/tv/src/lazy/remote-file.ts`'s `createRemoteFileHost` never forwarded leg 310's `settings` to remote.js, so every helper `prefs` was `refused`.
  - **Fix 2:** the helper's mark kept its old language after a switch. `HelperMark.tsx`'s new `watchLang` (a MutationObserver on `<html lang>`) paints it again. Only remote.js changed; main.js didn't.
  - **The e2e passes in en and ar** (`e2e/phone-remote-api.spec.ts:2391`, 33 s, two joins a locale). The language switch keeps the channel playing, so **no hold is needed**.
  - **79b3b's, 79c2's and 79d1's e2e pass.** 79c2's and 79d1's "no tabs" lines now check the helper's two tabs.
  - **Gates:** full `pnpm test` 503 files (14,684 passed, 14 skipped), typecheck, lint, rights-names.
- **Next:** 79d2's join count, mutation, docs and PR. Then 79d3.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md 79d2's "Partial in leg 311"** (`RELAY.md:3715`, about 20 lines). It lists what is done and the four items left, in order. Leg 310's partial just above it (`:3702-3714`) has the units' detail; read it only if the mutation list needs it.
2. **For the mutation:** `artifacts/mutate79d1.py` (the script's shape, the control per group). The files to mutate:
   - `apps/tv/src/remote/helper-prefs.ts`;
   - `helper-requests.ts:84-97` (the `prefs` branch);
   - `apps/tv/src/lazy/remote-file.ts:131-133`;
   - `apps/tv/src/remote/HelperMark.tsx` (`watchLang`);
   - `apps/web/src/remote/state.ts`'s `prefsAfter`;
   - `apps/web/src/remote/remote.ts:377-396` (the controller's `prefs`);
   - `apps/web/src/remote/HelperPrefs.tsx`;
   - the companion's `prefs` refusal (grep `prefs` in `apps/tv/src/remote/companion.ts`), data's `fitPage` skip (grep `prefs` in `packages/data`), and `phone-relay.ts`'s `answers()`.
3. **For the docs:** ADR-017's "Built in step 79d1" (grep it in `docs/adr/`) and architecture.md's (grep "Built in step 79d1"), as the pattern for 79d2's sections.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, then `1ec8859` and `f962f18`.
   - `origin/main` is `2cda718`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Count the joins** (memory iptv-relay-workerd-gotchas, leg 301). This run is also the e2e:web gate.
   1. Add a temporary `console.log('LABLO-KEYED', Date.now(), key, new URL(request.url).pathname)` in `apps/relay/src/http.ts`'s `address()` (`:61`; give the key a variable first).
   2. Run `pnpm build:web`, then the full `pnpm e2e:web --workers=2` in the background (~7 min; `--reporter=line` to a log in `artifacts/`).
   3. Run `python -X utf8 artifacts/joins.py artifacts/relay-e2e-wrangler.log`. It prints the busiest 60 s per key, opens left out, and lists the window's paths at 45 or more.
   4. **Remove the log line** and check `git status`.
   5. If the busiest minute nears 60, merge connects (one connect for several checks).
3. **Mutation** (`artifacts/mutate79d2.py`):
   - Write the list first, with a comment-only control per group. It covers the files under "Read first" 2, plus RemotePage's first-read effect, which the e2e covers.
   - Web mutants need `pnpm build:web` afterwards. Never start an e2e, a build or a full test while the run edits sources.
4. **Docs:**
   - ADR-017 and architecture.md: "Built in step 79d2". Include both fixes, `asked`, buttons rather than radios (the 48 px rule), and that the language switch needs no hold.
   - Run `pnpm build:tv` and record the sizes: main.js gains `938506c`'s one line (it was 496.8 of 500 KB), and remote.js gains `watchLang`. Probe the new file per memory iptv-tv-bundle-polyfills.
5. **Gates and the PR routine** (below), then tick 79d2 and log row 312. Stop at the context check as usual: the next leg finishes.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - commits: this handover's, `1ec8859`, `f962f18`, `6773369`, `f9d38b0`, `938506c`, `dcaddbc` (79d1's PR head), …;
  - pushed to `origin/relay/...`, this handover's commit included.
  - **The branch lacks main's merge commit `2cda718`.** That is harmless: the PR's merge-base is `dcaddbc`. **Don't rebase.**
- **origin/main** is `2cda718`. No PR is open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`;
  - `apps/web/.next`: built from `1ec8859`'s web sources (current);
  - `dist/`: from `71bad8e` (79d1). TV sources changed in `938506c` and `1ec8859`: run `pnpm build:tv` before sizes or engine checks;
  - `artifacts/`: `test-311a.log`, `e2e-311a..f.log`, `joins.py`, screenshots `helper-prefs-*`.
- **Nothing is running.**

## Verified vs not
- **Verified:**
  - 79d2's e2e (en and ar) and the 79b3b, 79c2 and 79d1 e2e, on `1ec8859`'s sources.
  - The full `pnpm test`, typecheck, lint and rights-names.
  - I looked at the screenshots: the phone's Settings tab at 320 px in Arabic, and the TV in Arabic with the player open.
- **Not yet:**
  - the full `e2e:web` and the join count;
  - mutation;
  - `pnpm build:tv` sizes;
  - CI.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (311):**
- **A new remote.js option must also be forwarded by `createRemoteFileHost`** (`apps/tv/src/lazy/remote-file.ts:131-133`: the destructure and the `load({...})` call). remote-file.test.ts's `base` pins the list. Leg 310's units passed without it; only the e2e found it. Memory `iptv-ui-test-gotchas`, leg 311.
- **`phoneFits` wants every button and input inside `remote` to be 48 px**, so radios and checkboxes fail it. Use buttons with `aria-pressed` (`.phone__option`).
- **The TV's `<html lang>` keeps the region** after a switch (`ar-US`, `en-SA`). Match with `^ar-`, and check `dir`.
- **The caption overlay draws only with a cue**, which the e2e streams don't have. Check the caption options in the profile instead (`playerOptions(page)` in the spec, next to the 79d2 test).
- **Line numbers in the spec move** as tests are edited. Find a test with `grep -n "step 79d2" e2e/phone-remote-api.spec.ts` before running it by `file:line` (a stale line gives "No tests found").
- **Mutation must keep `asked`:** a refusal or a failure drops `asked`, so the TV's values show again.

**Still true from earlier legs** (full lists: `git show f962f18:HANDOVER.md`, `git show dcaddbc:HANDOVER.md`):
- **The e2e:web join budget is near its edge** (leg 310: `web` failed once at `remote-page-api.spec.ts:1723`). Count before the PR (step 2 above).
- **`SettingsOptions.language` and `.player` are optional.** `helperPrefs` answers null (refused) without both.
- **The phone's `answers()` matches an answer to a request of its own kind.**
- **main.js (Tizen) is 496.8 of 500 KB** before `938506c`'s line. Keep main wiring to a line (memory `iptv-tv-bundle-polyfills`).
- **On a TV with a parental PIN, "Allow" asks the PIN first.** Keep the helpers first, then write the PIN.
- **Editing:** use Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages use `git commit -F - <<'EOF'`. A `cd` in a Bash call can move the session's folder, so use absolute paths.
- **e2e:web:**
  - never edit sources while e2e runs;
  - run relay specs with `--workers=2`, by `file:line`, after `pnpm build:web`;
  - Chromium logs each 4xx and each abort as a console error.
- **Mutation:** write the list first; check each kill's assertion; after web mutants, run `pnpm build:web`; run the full `pnpm test` before each commit.
- **CI:**
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each;
  - completed jobs' logs come from `gh api repos/Omarmarei/Lablo/actions/jobs/<job>/logs`;
  - `rerun --failed` works only after the whole run ends;
  - the XX:59 trap.
- **Shell:** foreground `sleep` is refused (`timeout N tail -f /dev/null`); Python needs `newline=""` and `-X utf8`; there is no `jq` (`gh --jq` works); never run a bare `git stash`.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`. Commit with the session's attribution lines.
- **PR routine:**
  1. run the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`);
  2. flip public with the exact command alone in its Bash call, then wait 25 s;
  3. push, then `gh pr create`;
  4. wait 30 s, then confirm 10 checks;
  5. merge on green (merge commit, branch kept);
  6. flip private, alone in its Bash call.
- **Publish-safe repo:** no secrets; no addresses except TEST-NET and 2001:db8::; no personal data; no team, league or broadcaster names; no vendor SDKs or their test keys. Never call Paymentwall's or Cloudflare's API, and never deploy anything.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** the Samsung smoke runs every 5th leg (next: 315), only when the TV answers by itself. 79f is `[needs TV]`.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). Nothing new this leg. Still waiting:
- §2: the "79d" calls (four, built on their defaults), the 79c, 79b and 79a calls, and the calls from 78y3, 78y1, 78x4, 78x3 and 78x2;
- §3: the privacy line for 79b, and counsel;
- §5: 50 live rooms per address;
- §1: 78x1's no-ID question and the parallel track;
- §6: step 34's migrations.

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. Nothing new this leg.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including the relay's address key.
- **No secret to rotate** is pending from this run.
