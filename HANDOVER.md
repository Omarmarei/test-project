# Lablo IPTV: relay leg 283 opening prompt (written by leg 282, 2026-12-03)

You are leg 283 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-281** did every step up to 78x1a (PR #316 merged as `58393fd`). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 282 (this one): 78x1b built and green locally, a mid-step stop at the context check.** Commits `d7fa341` (the work), `fdb53f5` (RELAY's note) and this handover's, pushed on the relay branch (CI runs only on pull requests). **No PR open.**
  - **Built:**
    - main passes `declined: declinedOf(consent)` (`apps/tv/src/backup/backup-request.ts`: `true` only for `false`; not asked yet keeps a trial); the schedule passes it on only when `true`;
    - the reason `no-trial` (`packages/data/src/licence-state.ts`): the server's `locked` token or the TV's own 0-day count; a trial's or pass's end stays `over`, a token past its hold `unchecked`;
    - the hint reads it; `env.d.ts` and `e2e/lablo-test.d.ts` have it;
    - the card's line `lock.noTrial` (on Buy) and the page's `licence.noTrial` (en-licence.ts, ar.ts);
    - the consent note `onboarding.consentTrial` after `consentNo` in one `<p data-testid="consent-no">` (en.ts, ar.ts). All three are counsel's drafts (comments in the catalogs; omar-checklist §3 updated).
  - **Found and fixed:** the e2e licence stand-in (`tools/engines/src/licence-stand-in.ts`) checked exact key lists, so it answered 400 to `"trial":false`. Its four token routes now use `appKeysOf`, with a unit test.
  - **Docs done:** ADR-016 §A and §E "Built in step 78x1b", architecture.md "Built in step 78x1b" (its mutation line says the consent-note mutant is still to run: update it).

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3274-3279** (78x1b, its partial note, and "Left, in order"). The refinement is 3261-3269 if needed.
2. **`e2e/licence-no-trial-api.spec.ts`** (165 lines; tests at 106 and 141): written and typechecked, **never run**.
3. **`artifacts/mutate78x1b.py`** (gitignored): the docstring's hand list. Read only the `e2e` group's lines.
4. **Memory:** iptv-ui-test-gotchas ("Leg 282"), iptv-web-backend-gotchas (e2e:web's servers), iptv-repo-public-lablo, gh-pr-checks-watch-race, mutation-script-windows (leg 282).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -4` shows this handover's commit, then `fdb53f5`, `d7fa341`, `96b7dcc`. origin/main is still `58393fd`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - Docker's `lablo-web-postgres-1` is up.
2. **Run the e2e:web spec:** `pnpm --dir "<wt>" exec playwright test -c playwright.web.config.ts --project=tv e2e/licence-no-trial-api.spec.ts`. It starts the web servers itself (see playwright.web.config.ts).
   - "Not now": with the check aborted, the card from the first start (`no-trial`); then unrouted, "Check now" (RIGHT twice from Buy, OK); the real server's `exempt` lifts the card. The `Trial` row is `{noTrial: true, lockFrom: null}`, found by `tokenHash(tvId)` from the check's body in `front.received`.
   - "Allow" (a `device=` ID): the trial's 42 days, then exempt; row `{noTrial: false, lockFrom: null}`.
   - If it fails, fix the spec (or the code if it's a real bug), and keep the rest of the step's gates green.
3. **The last mutant:** `python -I -X utf8 artifacts/mutate78x1b.py e2e e/consent-note` (now `e2e/onboarding.spec.ts:169`). Check the output has a real failure at the `consent-no` text, not "No tests found". Then update architecture.md's mutation line (search "the consent note's mutant still to run").
4. **Gates before the PR:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (14,119 passed in leg 282), the rights-names test after `git add`. No server code changed, so `test:web` isn't needed. CSS didn't change, so no `verify:engines`. `build:tv` passed: main.js Tizen 492.8 KB.
5. **The PR routine** (memory iptv-repo-public-lablo):
   - Run the secrets scan on `git diff 58393fd..HEAD`.
   - Flip public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
   - Wait about 25 s, push, then `gh pr create --body-file`; about 20 s later, confirm all 10 checks.
   - Poll in bounded loops of up to 9 minutes. Merge on green with `gh pr merge N --merge`.
   - Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
6. **Tick 78x1b and its parent 78x1** with "Done in leg 283: PR #N merged as `<sha>`", plus a progress-log row.
7. **Afterwards:** 78x2 (RELAY line 3280), then the 78y block (78x3, 78x4, 78y1, 78y2, 78y3). **78y3 must merge before step 34's relay deploy.**
8. **The Samsung smoke** is due in leg 285 (every 5th leg), only if the TV answers by itself.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - This handover's commit on `fdb53f5` on `d7fa341` on `96b7dcc` on `9a32c7e` on `58393fd` (= origin/main).
  - Pushed (the branch on origin matches). **No PR is open**, and the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261203190043_trial_no_trial` (test-only). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*`, `apps/web/src/generated/prisma`;
  - `dist/`, built in leg 282 from the 78x1b sources;
  - `artifacts/`: `mutate78x1b.py` and its `-out/`, `mutate78x1b-{data,tv,stand,e2e}.log`, `build78x1b.log`, `e2e78x1b-a.log`, `textfit78x1b.log`, `unit78x1b.log`, `lint78x1b.log`; screenshots `artifacts/screenshots/licence-no-trial-{en,ar}.png` and `text-fit/*onboarding-consent*`, `*licence-lock-no-trial*`.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 282:**
  - lint (whole repo); the root and package typechecks; `pnpm test` 14,119; the rights-names test; `build:tv`;
  - e2e: `licence-no-trial.spec.ts` 3/3, `onboarding.spec.ts`, `licence-lock.spec.ts`, `text-fit.spec.ts` 4/4;
  - mutation: data 6/6, tv 7/7, stand 4/4, e2e 1/1 real (main never passing `declined`). Every kill was read at its intended test, and every control survived.
- **Not run:**
  - `e2e/licence-no-trial-api.spec.ts`;
  - the `e/consent-note` mutant (its first run found no tests);
  - CI.
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34, which must apply `20261203190043_trial_no_trial` with the rest.

## Gotchas and lessons
**This leg (282), saved in memory:**
- **Never edit a TV source while `pnpm e2e` runs:** Vite reloads the page, and the walk fails with "Execution context was destroyed" at an unrelated line.
- **`--project chromium <spec>` reads the spec as a project:** write `--project=chromium`.
- **A quoted Playwright `-g` inside `cmd /c` finds no tests:** exit 1 counts as a fake kill. Use `file:line`, and grep kills for "No tests found".
- **The licence stand-in checks exact key lists:** a new optional `appFields` field needs `appKeysOf` there (iptv-tools-test-gotchas).
- **The lock from the first start:** `addXtreamAndWatch` waits for `live/channels/0`, which the card can take first. Use `fillXtream(..., 'not-now')`, then `toStartButton`, then poll the focus. `toSourceTypes` and `fillXtream` take a `Consent`, and `toSourceTypes` an `atConsent` hook.
- **Front block `10.241.x.y` is now used** (`licence-no-trial-api`): the next `-api` spec takes `10.240.x.y`.
- **main.js (Tizen) is 492.8 of 500 KB**, and settings.js 186.7 of 200: keep new screens in lazy files.

**Not in memory (this step only):**
- **The real server's bundled config has no locking rule,** so e2e:web can't show its `locked` for a no-trial row. That stays the Postgres tests' (78x1a), and the api spec checks the row's `noTrial` instead.
- **`declinedOf` exists** so the "not asked yet keeps a trial" rule can be unit-tested. Its mutant can't be reached in e2e, because onboarding always answers the consent.

**Still true from earlier legs** (full lists: `git show 01a862c:HANDOVER.md` and `git show 8a1bed6:HANDOVER.md`, "Gotchas and lessons"):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages still use `git commit -F - <<'EOF'`.
- **A `cd` in a Bash call moves the shell's cwd:** use absolute paths, `git -C` and `pnpm --dir`.
- **Two lazy files can't import one module** (a shared chunk): use `LAZY_COPIES`.
- **`|` in a vitest `-t` filter inside `cmd /c`** skips every test.
- **A new `-api` spec goes in both playwright lists** (done for this one).
- **The text-fit walk fails at XX:59:** rerun after the hour.
- **CI:**
  - Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the extras setBusy race, artifact-upload ECONNRESET, the media installs, and the phone-remote latency race.
  - e2e 2/2's 25-min cap after a slow install: `gh run rerun <run> --failed`.
- **Shell:**
  - Foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
  - Docker paths need `MSYS_NO_PATHCONV=1`.
  - Python needs `newline=""` and `-X utf8`.
  - No `jq` binary (`gh --jq` works); never a bare `git stash`.

## Working rules
- **Git:**
  - Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
  - Stage with a scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`.
  - Commit with the session's attribution lines.
- **Publish-safe repo:**
  - No secrets, addresses (only TEST-NET and 2001:db8::) or personal data.
  - No team, league or broadcaster names; no vendor SDKs or their test keys.
  - **Never call Paymentwall's API with keys.**
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:**
  - Only the Samsung smoke every 5th leg (next: 285), when the TV answers by itself.
  - Never ask Omar to act at a TV; mute Lablo after launch.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md):
- §2: the answers waiting, including **78x1's no-ID question** (a platform that gives no ID: treat it like "Not now"?). The build keeps such a TV's trial until he answers.
- §1: the parallel track.
- §3: counsel. The consent line's item now names the drafts in the app.

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. Nothing new this leg.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (due 1 Dec);
  - the store tickets (due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
