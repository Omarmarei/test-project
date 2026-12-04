# Lablo IPTV: relay leg 311 opening prompt (written by leg 310, 2026-12-04)

You are leg 311 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-309** did every step up to 79c and built 79d1. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 310 (this one):**
  - **79d1 merged:** PR #334 as `2cda718` (merge commit, branch kept). The secrets scan was clean. The repo was public for CI and is **PRIVATE** again. `web` failed once at `remote-page-api.spec.ts:1723` (the phone page stuck on `connecting`: the 60-joins-a-minute budget) and passed on `rerun --failed`.
  - **The Samsung smoke was skipped.** The PC is on home Wi-Fi (192.168.1.x) and the TV doesn't answer at its hotspot address. The next smoke is due at leg 315.
  - **79d2's units** (`938506c`, built while CI ran): the `prefs` bodies, data's answer, remote.js's `helper-prefs.ts` and its route, main's getter, and the phone's matcher, state and controller. Tests came first (+16).
  - `f9d38b0`: 79d1 ticked; "Partial in leg 310" under 79d2; log row 310.
  - This handover's commit: HANDOVER.md.
- **Next: 79d2's phone view**, then its e2e, mutation, docs and PR.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md 79d2's "Partial in leg 310":** run `grep -n "Partial in leg 310" RELAY.md`, then read about 25 lines. It lists what is done and the five items left, in order.
2. **79d's plan for the settings and the e2e:** `grep -n "The settings (79d2)" RELAY.md` (about 8 lines), and the "**e2e**" bullet a few lines below it.
3. **The phone code you will change:**
   - `apps/web/src/remote/HelperTvs.tsx`: `HelperPage` (about `:38`), `helperView` (`:71`), `Connected` (`:305-340`);
   - `apps/web/src/remote/RemotePage.tsx`: the helper page's wiring (about `:330-350`: `helperLining`, `helperPage`, the `helperHome` effect), `searching.tab` (about `:293`), and the tab row (about `:440`);
   - `apps/web/test/helper-tvs.test.ts`: how views are rendered and checked (`renderToStaticMarkup`).
4. **The phone's words:** `apps/web/src/phone/catalog.ts`. Grep `helper.tvs.` for the existing keys' shape, in en and ar.
5. **Only for the e2e:** 79d1's test at `e2e/phone-remote-api.spec.ts:2166`. Memory: `iptv-ui-test-gotchas` (leg 309's PIN order), `iptv-relay-workerd-gotchas` (joins), and `iptv-ci-media-ffmpeg-apt` (leg 310: count joins before the PR).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -4` shows this handover's commit, then `f9d38b0`, `938506c`, `dcaddbc`.
   - `origin/main` is `2cda718`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **79d2 item 1, the phone's view** (units first in `helper-tvs.test.ts`):
   - **Tabs:** "Lineup" and "Settings" on `Connected`. The selected tab is `view.tab === 'settings' ? 'settings' : 'lineup'` (a connect starts at `pad`).
   - **The Settings panel,** passed in by props like `HelperPage.lineup`, because HelperTvs can't import RemotePage. It has six controls. Each change sends `remote.prefs({ one })`.
   - **When controls are disabled:** while `busy`, while the link isn't up, and before the first answer.
   - **Lines:** "Reading the TV's settings…" before the first answer. Notes for `refused` and `failed`, with Try again (a read).
   - **The first read:** when the tab opens with `values === null` and `!busy`.
   - **Words:** `helper.*` keys in en and ar.
3. **Item 2, the e2e** (en and ar, at most four connects a locale):
   - Larger text and a caption colour set from `/h` show on the TV.
   - The language switches both ways while a channel plays on.
   - `fits()` at 412 and 320 px.
   - Then count the busiest minute of relay joins.
4. **Items 3-5:** mutation (`artifacts/mutate79d2.py`), ADR-017 and architecture.md "Built in step 79d2", `pnpm build:tv` sizes, then the PR routine. Stop at the context check as usual: the next leg finishes.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - commits: this handover's, `f9d38b0`, `938506c`, `dcaddbc` (79d1's PR head), `05c4e1e`, …;
  - `origin/relay/...` is `f9d38b0` (this handover's commit is local until the next push).
  - **The branch does not contain main's merge commit `2cda718`.** That is harmless: the next PR's merge-base is `dcaddbc`, so it shows only the new commits. **Don't rebase** the pushed commits (that would need a force push).
- **origin/main** is `2cda718` (PR #334). No PR is open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`;
  - `apps/web/.next`: built from `ee1165b`'s sources (79d1). **Rebuild it (`pnpm build:web`) before any e2e:web run**, since the web sources changed in `938506c`;
  - `dist/`: from `71bad8e` (79d1's TV half). TV sources changed in `938506c`: run `pnpm build:tv` before engine checks or sizes;
  - `artifacts/`: `test-310a.log` (the full test on `938506c`'s sources), plus earlier legs' files.
- **Nothing is running.**

## Verified vs not
- **Verified:**
  - 79d1 on CI: all 10 checks green on PR #334 after one `web` rerun.
  - 79d2's units: full `pnpm test` 503 files (14,647 passed, 14 skipped), typecheck, lint on the changed files, rights-names 6/6.
- **Not run yet for 79d2:** `pnpm build:tv` (main.js gains one line; it was 496.8 KB of 500), e2e, mutation, CI.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (310):**
- **The e2e:web join budget is near its edge.** `web` failed once at `remote-page-api.spec.ts:1723`, right after a minute of 79c2's and 79d1's `/h` tests (browser joins from 127.0.0.1 can't take another address).
  - Before 79d2's PR, count the busiest minute (leg 301's `address()` log method).
  - Merge connects where it nears 60: one connect for several checks.
  - Memory `iptv-ci-media-ffmpeg-apt`, leg 310.
- **`SettingsOptions.language` and `.player` are optional:** `helperPrefs` answers null (refused) without both.
- **The TV's `<html lang>` follows a language switch only on LiveApp's effect:** `language.current()` right after `set()` still reads the old language. The answer reports the language it switched to.
- **The TV's Settings › Player page reads its values at each opening.** A helper's change while that page is open shows only when the page opens again. A press there moves from the shown value and stays consistent. Say this in the ADR.
- **The phone's `answers()` now matches an answer to a request of its own kind** (`answer.k === k`). Any future answer kind must be its request's kind, or get a branch of its own.
- **Committing the next step locally while CI runs is fine** as long as nothing is pushed until the merge (memory `iptv-relay-overlap-ci`, leg 310).

**Still true from earlier legs** (full lists: `git show dcaddbc:HANDOVER.md`, `git show 58f02e8:HANDOVER.md`):
- **main.js (Tizen) is 496.8 of 500 KB** before 79d2's one line. Keep main wiring to a line; handlers go in remote.js (memory `iptv-tv-bundle-polyfills`).
- **On a TV with a parental PIN, "Allow" asks the PIN first.** An e2e keeps its helpers first, then writes the PIN (`e2e/parental-steps.ts`).
- **The phone's helper page reuses `/r`'s pieces by props, not imports** (a cycle otherwise).
- **Editing:** use Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages use `git commit -F - <<'EOF'`. A `\u` escape typed in Write or Edit becomes the raw character. A `cd` in a Bash call can move the session's folder, so use absolute paths.
- **e2e:web:**
  - never edit sources while e2e runs;
  - run relay specs with `--workers=2`, by `file:line`, after `pnpm build:web`;
  - Chromium logs each 4xx and each abort as a console error.
- **Mutation:**
  - write the list first, with a comment-only control per group;
  - never start an e2e, a build or a full `pnpm test` while a run edits sources;
  - check each kill's assertion;
  - after web mutants, run `pnpm build:web`;
  - run the full `pnpm test` before each commit.
- **CI:**
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each;
  - completed jobs' logs come from `gh api repos/Omarmarei/Lablo/actions/jobs/<job>/logs` while the run still goes;
  - `rerun --failed` works only after the whole run ends;
  - the XX:59 trap.
- **Shell:**
  - foreground `sleep` is refused: use `timeout N tail -f /dev/null`;
  - Python needs `newline=""` and `-X utf8`;
  - there is no `jq` (`gh --jq` works);
  - never run a bare `git stash`.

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
