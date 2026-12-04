# Lablo IPTV: relay leg 310 opening prompt (written by leg 309, 2026-12-04)

You are leg 310 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-308** did every step up to 79c (merged as `9a37e54`), refined 79d into 79d1-79d3, and built 79d1's TV half (`71bad8e`). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 309 (this one):** all of 79d1 but its PR.
  - `65cb3ce`: **the phone's side.** `/h`'s connected card draws `/r`'s lineup panel between the link's line and Disconnect; a channel's row is a `<div>` there (`Lining.play` null), its Edit kept; the lineup's home opens once a connect's link is up. `helper-tvs.test.ts` +3. **The e2e** "the helper's lineup (step 79d1)" (`e2e/phone-remote-api.spec.ts:2166`, en and ar, about 34 s).
  - `ee1165b`: **mutation 56/56** (`artifacts/mutate79d1.py`; the one survivor of the first run closed in `phone-edits.test.ts`), **ADR-017 and architecture.md "Built in step 79d1"**.
  - `05c4e1e`: RELAY's "Partial in leg 309" under 79d1, and log row 309.
  - This handover's commit: HANDOVER.md.
- **Next: 79d1's PR** (nothing else of 79d1 is left), then tick 79d1.
- **The Samsung smoke is due this leg (310).**

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md 79d1's "Partial in leg 309":** `grep -n "Partial in leg 309" RELAY.md`, then read about 10 lines.
2. **The PR routine** is in "Gotchas" below; memory `gh-pr-checks-watch-race`, `iptv-repo-public-lablo` and `iptv-ci-media-ffmpeg-apt` hold the details. Read them only if a step goes wrong.
3. **For the smoke:** memory `iptv-samsung-tv` and `iptv-tv-autonomous-muted`.
4. **Only if starting 79d2:** RELAY 79d's "Refined in leg 308" (`grep -n "Refined in leg 308" RELAY.md`), its "The settings (79d2)" and "The phone" bullets; `apps/web/src/remote/HelperTvs.tsx` (`HelperPage`, `Connected`, about `:36` and `:300`).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -5` shows this handover's commit, then `05c4e1e`, `ee1165b`, `65cb3ce`, `9deb5b9`.
   - `origin/main` is `9a37e54`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **79d1's PR** (merge on green CI, merge commit, branch kept):
   1. the secrets scan on `9a37e54..HEAD`;
   2. flip public (the exact command alone in its Bash call), wait 25 s;
   3. `git push`, then `gh pr create` titled "Step 79d1: a family helper's lineup". In the body, the three riskiest changes:
      - main's helper link now hands requests to remote.js (`serveHelpers`), loading it quietly;
      - the locked filter while the TV is unlocked (`as-locked.ts`);
      - `LazyFile.fetch()` now returns a promise.
   4. wait 30 s, then confirm 10 checks (`gh pr checks --json bucket --jq`, polled in bounded foreground loops);
   5. merge on green; a red that is a known flake gets `gh run rerun <run> --failed` once the whole run has ended;
   6. flip private, alone in its Bash call;
   7. tick 79d1 in RELAY.md, add the merge commit to log row 309 (or a row 310), commit, push.
3. **The Samsung smoke** (every 5th leg; due now): only if the TV answers by itself. Never ask Omar to act at a TV; mute Lablo after each launch (memory `iptv-tv-autonomous-muted`). Record the result in the log row.
4. **With room left** (below about 200k after steps 2 and 3): start **79d2** (the helper's settings: the `prefs` bodies, the TV's handler and main's getter, the phone's tabs and Settings tab; units first). Otherwise hand over with 79d2 next.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - commits: this handover's, then `05c4e1e`, `ee1165b`, `65cb3ce`, `9deb5b9`, `4c27e5c`, `71bad8e`, `e8c03d2`, `58f02e8`;
  - `origin/relay/...` is `ce77303`: everything after it is local only. The PR's push sends it.
- **origin/main** is `9a37e54` (PR #333). No PR is open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`;
  - `apps/web/.next`: rebuilt after the mutation run from `ee1165b`'s sources (clean);
  - `dist/`: built by leg 308 from `71bad8e`; TV sources unchanged since (only a test);
  - `artifacts/`: `mutate79d1.py` and `mutate79d1-out/`, `e2e-309a..c.log`, `test-309a/b.log`, `build-web-309*.log`, `lint-309.log`, `typecheck-309.log`, plus earlier legs' files.
- **Nothing is running.**

## Verified vs not
- **Verified (leg 309, on `ee1165b`):**
  - full `pnpm test`: 502 files (14,631 passed, 14 skipped);
  - typecheck, lint, rights-names 6/6;
  - e2e: 79d1's test (en and ar), and 79b3a, 79b3b, 79c2's (5 tests) with the TV's new `serve`;
  - mutation 56/56 with a passing control per group.
- **Not run yet:**
  - CI;
  - `pnpm build:tv` since `71bad8e` (no TV source changed after it).
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (309):**
- **On a TV with a parental PIN, "Allow" on a phone's `trust` asks the PIN first.** An e2e that needs both keeps its helpers first, then writes the PIN (`restartWith(page, { parental: pinFields(PIN) }, ...)`). It unlocks on the rail with `toLastEntry`, `pin/pad/0` and `typePin` (`e2e/parental-steps.ts`). Memory `iptv-ui-test-gotchas`, leg 309.
- **A Node `HelperPhone`'s `play`** needs a real key from a `lineup` answer.
- **The phone's helper page reuses `/r`'s pieces by props, not imports:** `HelperPage.lineup(lineup, enabled)` is a render function RemotePage fills, because HelperTvs can't import RemotePage (a cycle). 79d2's tabs and Settings panel can follow the same shape.
- **A `cd` in a Bash call moved the session's folder** (to the worktree; this happened again). Use absolute paths only.

**Still true from earlier legs** (full lists: `git show 9deb5b9:HANDOVER.md`, `git show 58f02e8:HANDOVER.md`):
- **main.js (Tizen) is 496.8 of 500 KB.** 79d2 and 79d3 each add main wiring: keep it to a line or two, with the handlers in remote.js (memory iptv-tv-bundle-polyfills).
- **`LazyFile.fetch()` returns `Promise<T | null>`:** a caller that ignores it writes `void file.fetch()`.
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages use `git commit -F - <<'EOF'`. A `\u` escape typed in Write or Edit becomes the raw character.
- **e2e:web:**
  - never edit sources while e2e runs;
  - 127.0.0.1 gets 60 joins a minute: keep each locale's connects to four or fewer;
  - run relay specs with `--workers=2`, by `file:line`, after `pnpm build:web`;
  - Chromium logs each 4xx and each abort as a console error.
- **Mutation:**
  - write the list first, with a comment-only control per group;
  - never start an e2e, a build or a full `pnpm test` while a run edits sources;
  - check each kill's assertion;
  - a web mutant's `.next` stays built: run `pnpm build:web` after;
  - run the full `pnpm test` before each commit.
- **CI:**
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each;
  - `gh run rerun <run> --failed` works only after the whole run ends;
  - the XX:59 trap (text-fit, reminders-page).
- **Shell:**
  - foreground `sleep` is refused: use `timeout N tail -f /dev/null`;
  - Python needs `newline=""` and `-X utf8`;
  - there is no `jq` (`gh --jq` works);
  - never run a bare `git stash`.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`. Commit with the session's attribution lines.
- **Publish-safe repo:** no secrets; no addresses except TEST-NET and 2001:db8::; no personal data; no team, league or broadcaster names; no vendor SDKs or their test keys. Never call Paymentwall's API with keys, never call Cloudflare's API, never deploy anything.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** the Samsung smoke runs every 5th leg; this one (310) is due. 79f is `[needs TV]`.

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
