# Lablo IPTV: relay leg 377 opening prompt (written by leg 376, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America. **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-375:** every step up to 83a merged (PR #382 = `0ac72d9`).
- **Leg 376 (this one): 83b built, green and committed, but PARTIAL.** It stopped at the context check (302k) partway through the mutation run, before the PR.
  - **Committed `eeba3c6`** (the code), then `c56efd8` (RELAY's partial note and log row 376). Pushed. **No PR is open yet.**
  - **What it does:**
    - Protocol: `pairStatusRequestSchema` and the progress's `done` take an optional `platform`, with samples.
    - The TV: the pair worker's hand-built body adds `,"platform":"<p>"`. `DataEngine.pairing(platform)` passes the platform on. main.tsx's `PAIR_PLATFORM` is the build's (`null` in the desktop dev app).
    - The server: a nullable `PairSession.platform`, from migration `20261207090000_pair_platform`, tested locally only. The status POST writes it; the progress returns it when it is set.
    - The phone: on `ok` and `joined` only, "Share with family" (the share sheet, else the clipboard and "Link copied", else a selected link to copy) and "Rate Lablo" (that platform's store page from `storePages()`, passed by `/p`).
  - **Green:** full unit suite 15,688; `test:web` 438; typecheck; lint; rights-names; e2e phone.spec.ts + home.spec.ts 21/21. Budgets: Tizen main.js 478.0 of 500, pair worker 109.3 of 150. Screenshots checked by eye in en and ar at 412 and 320.
  - **Mutation 29/29 so far** (`artifacts/mutate83b.py`; the list was written before the first run). Groups p, t, w, u and k, plus m01, were each killed at their own assertion. Controls survived.
- **81h stays unticked** (`[needs TV]`, option C: the TV checks wait until the build-out is done).

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md lines **4506-4519** (83b, with leg 376's "partial" block at the end: what is done, what is left). Don't read the whole file.
2. `artifacts/mutate83b.py`: the docstring only (top 20 lines). Its groups and commands are set; don't re-derive them.
3. Memory: **iptv-legal-and-web-test-gotchas** (the sections for legs 375 and 376), **iptv-repo-public-lablo**, **gh-pr-checks-watch-race**, **iptv-ci-media-ffmpeg-apt** (flakes).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -4` shows the leg-376 handover commit, `c56efd8`, `eeba3c6`, `453ea26`.
   - `origin/main` is `0ac72d9`. `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool. The runner sets it for its own children.
2. **Finish the mutation run** (each command is a foreground call):
   1. `python -I -X utf8 artifacts/mutate83b.py run m02 m03`: ~100 s each (`build:tv` plus `check-pair-platform.mjs`). Then `pnpm build:tv` again, because dist keeps the last mutant.
   2. The e group, in foreground pages of about 6 (~70 s each: `build:web` plus all of phone.spec.ts):
      - `run control-e e01 e02 e03 e04 e05`
      - `run e06 e07 e08 e09 e10 e11`
      - `run e12 e13`

      Each run that holds an e mutant also runs control-e first ONLY if you name it. Name it in the first page alone.
   3. Then `pnpm build:web` again, because `.next` keeps the last mutant.
   4. For each kill, check its output in `artifacts/mutate83b-out/` names the assertion you expected. Predicted: all killed (e10 by the `role="status"` check in the Arabic LG test).
3. **The PR routine** (Working rules below). TV code changed, so all 10 checks run (e2e 1/2 ~15 min, 2/2 ~25, engines ~14). Merge on green, flip private, fast-forward, then tick 83b. Rewrite its "partial" block as "Done in legs 376-377", and add the log row with PR and merge commit.
4. **Then 83c, the email opt-in** (RELAY 4520-4533; it may split into 83c1 server and 83c2 pages). Start it only if this leg is still light after 83b's merge.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed. It is origin/main plus `453ea26` (leg-375 handover), `eeba3c6` (83b code), `c56efd8` (plan) and the leg-376 handover commit.
- Nothing uncommitted. No PR open. Repo PRIVATE. Nothing running. Nothing in production.
- Gitignored but present:
  - `artifacts/mutate83b.py`, `artifacts/check-pair-platform.mjs`, `artifacts/mutate83b-out/`;
  - `artifacts/screenshots/phone-done-*.png`;
  - `dist/tv` (a clean build of `eeba3c6`; mutant m01's run rebuilt it unmutated after, but m02/m03 will leave a mutant);
  - `apps/web/.next` (a clean build of `eeba3c6`).
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched (its `.wrangler/` is untracked and not ours).

## Verified vs not
- **Verified:** everything in "Green" above. The built Tizen and webOS main.js pass `"tizen"` and `"webos"` to both `.pairing(...)` calls (`node artifacts/check-pair-platform.mjs`).
- **Not yet:** mutants m02, m03 and the e group (14); CI; the merge. Real TVs (option C). No store has a page for Lablo, so production "Rate Lablo" shows nowhere until step 34 sets `LABLO_STORE_TIZEN` and `LABLO_STORE_WEBOS`.
- **Migrations and deploys:** none in production. 83b's `PairSession.platform` migration joins step 34's production migrations, which need Omar's word. DoD stages 3-4 are N/A until step 34.

## Gotchas (this leg's are in memory too)
- **e2e for share:** desktop Chromium has `navigator.share` on Windows only. phone.spec.ts' `browser()` stubs the sheet and the clipboard on `Navigator.prototype` for every share test. Never let a real sheet open.
- **`locator.boundingBox()` waits for a missing element** until the test times out: `count()` first.
- **The mutation runner matches names by prefix:** `run e` takes e01-e13 but not control-e, so name the control yourself. Never pass `-g` under the runner's `cmd` shell (leg 282: "No tests found" = a fake kill).
- **`.next` and dist keep the last mutant:** rebuild both after the runs, before any other e2e or the PR.
- **e2e:web locally:** after a plain `pnpm build:web`, run without `LABLO_E2E_R2_ACCOUNT_ID` (the runner pops it).
- **Known CI flakes:** web's phone-remote-api.spec.ts:260; XX:59 text-fit and reminders; player-media.spec.ts:937. Wait for the run to end, then `gh run rerun <run> --failed`.
- **A state.ts view-type change breaks every `toEqual` of that view:** `null` is not ignored the way `undefined` is.
- **Still true:**
  - apps/web unit tests have no DOM (home.test.ts' tree reader);
  - a new page in `pageHeaders` needs both header-test lists;
  - worker code has no `.split(`, `Map`, `Set`, `new RegExp` or array spread (the pair worker does use zod);
  - never run prettier;
  - commit messages via `git commit -F` with a job-tmp file;
  - Python patch scripts go in job tmp via Write;
  - the merge and each visibility flip run alone in their Bash call.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, then check `git diff --cached --name-only`. Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR.
- **PR routine:**
  1. Secrets scan on `origin/main..HEAD`: copy `C:/Users/Omarm/.claude/jobs/366ad7e9/tmp/scan.sh` and `poll.sh` into your job's tmp (also in `C:/Users/Omarm/.claude/jobs/445afbe0/tmp/`). The crypto vectors' base64 and test URLs on `store.example` are expected.
  2. Push while the repo is private.
  3. `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`, alone in its Bash call.
  4. Check it says PUBLIC (wait ~20-30 s), then `gh pr create`.
  5. Wait ~20 s, run `poll.sh <n>` in the background, and confirm 10 checks (skipped ones count).
  6. On green, `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
  7. Confirm no run is in progress or queued.
  8. Flip private, alone in its call.
  9. Fast-forward the relay branch to the merge commit, then make the tick commit.
- **Publish-safe repo:**
  - no secrets or personal data;
  - addresses only TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (next free 10.237);
  - no rights-holder names;
  - never call Paymentwall's, Cloudflare's or a real email provider's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action (a deploy, or a migration such as 83b's `PairSession.platform` and 83c's `Subscriber`) needs Omar's one-word OK.
- **The Samsung smoke** is next due at leg 380 (memory iptv-tv-autonomous-muted).

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added nothing to it.

Choices inside the plan that Omar can change (RELAY 4494), as built:
- 83b's platform rides the TV's status POST;
- share sends the landing page's address, with `home.tagline` as its text;
- with no store page, there is no Rate button.

Still waiting on Omar: §2's calls, §3's privacy line and counsel, §5's 50 live rooms per address, §1's no-ID question, and §6's step-34 migrations (now including `PairSession.platform`).

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **Remaining build:**
  - 83b's finish (mutants, PR, tick: about half a leg);
  - 83c (2 legs);
  - 84, French and Spanish (8);
  - 85, paid-app texts;
  - 86, regression and the release build.

  That is about 43 legs, plus 10-15 for the held TV checks. The cap is 500 (leg 376 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
