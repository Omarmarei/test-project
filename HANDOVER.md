# Lablo IPTV: relay leg 401 opening prompt (written by leg 400, 2026-12-08)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-400:** every step up to 85 is merged and ticked (84h waits on Omar's native reviewers). **86a is ticked.**
- **Leg 400 did 86a ("Everything"): PR #402, merge `36682fb`, ticked in `8c25287` (pushed).**
  - **Green on the PC:**
    - lint, typecheck, unit 536 files (20,291 tests);
    - `build:tv` (the budget table is in progress row 400; the tightest are the query worker 146.0/150, sync 153.0/160, main.js 480.9/500 on Tizen);
    - `pnpm e2e` 433/433 in 15.6 min (text-fit en/ar/fr/es x normal/large inside it);
    - `verify:engines --self-test --engine chrome68`: 44 runs as expected, 31 seeded failures caught;
    - `verify:media` (45 + 2 + 35);
    - `test:web` 491, `build:web`.
  - **e2e:web was stopped on the PC for low memory** at 84 of 216 passed and was not restarted. Instead, `gh workflow run ci.yml --ref <branch>`: a dispatch run makes every path flag true, so all 11 jobs ran (run 47936554259, all green after one `--failed` rerun of the XX:59 text-fit flake).
  - **Mutation sample** (`artifacts/mutate86a.py`, 33 mutants over phase 2's logic, about 3 s each in one vitest group): 32/32 killable killed.
    - A weak test fixed in `3f4b6b1`: a distinct-letter viewer name.
    - One equivalent mutant: the prayer guard 90 → 91, shown by a probe.
  - **The pad-key latency flake is fixed** (`ca23351`): `e2e/phone-remote-api.spec.ts:261` failed PR #402's web job twice with the "ack" 36 ms before the send. That "ack" was a frame the previous key brought, landing after the log was cleared. The test now takes the first frame received after the send. Locally 3/3; the PR run after it was green on the first try.
- **The repo is PRIVATE** (checked after the flip back).
- **Samsung smoke (leg 400): skipped.** The PC is on 192.168.1.x and the TV is silent (`000`, exit 28). The next one is due at leg 405.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4892-4940:** step 86, with 86a's notes (ticked), 86b and 86c; then "Then, in order".
2. **For 86b ("Start-up with everything in"):**
   - The line reads: "Cold start to the last channel on the desktop (throttled), against step 41's numbers. Nothing new runs on the start path before the first frame."
   - Step 41 (RELAY.md line 475) is a `[needs TV]` step with no measured numbers yet. Its thresholds come from S6:
     - `docs/PLAN.md:410`: cold start ≤ 3 s on the low-end set;
     - `docs/architecture.md` lines 4097-4135: S6's checks; "Cold start, measured in two parts" at 4127; the desktop-at-scale numbers at 4129.
   - Existing measurements: `e2e/lab-scale.spec.ts` (`pnpm lab:scale`, needs `pnpm fixtures`), `e2e/lab.spec.ts`, `tools/engines/src/lab.ts`, and the throttled specs (`e2e/live-throttled.spec.ts` and the other `*-throttled.spec.ts`; playwright.config.ts's `throttled` project).
   - Grep before building anything new (global rule): one of these may already measure cold start to the last channel.
   - Memory: iptv-lockstate-waits-catalogs (lockState awaits the catalogs: never before the first paint), iptv-throttled-e2e (CDP throttle ends on detach, doesn't slow workers; calibrate on CI), timing-budgets-calibrated, iptv-e2e-tv-clock, iptv-regression-pass.
3. **For 86c:**
   - RELAY.md's 86c lines; `tools/build/release-check.ts`; memory iptv-release-check.
   - Version 1.1.0 lives in `apps/tv/package.json` (one source for both manifests and About; step 45).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows this handover's commit, then `8c25287` (the tick), then `36682fb` (the merge);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **86b:**
   - Find what already measures start-up.
   - Measure cold start to the last channel on the desktop under CPU throttle with every phase 2 feature in.
   - Check that nothing new runs before the first frame (the licence check, sync, the relay, reminders, prayer alerts, the extras worker: each off the start path).
   - Record the numbers in the row.
   - A new test or budget is calibrated (memory timing-budgets-calibrated), never guessed.
3. **86c:**
   - Version 1.1.0 and both packages. The `.wgt` needs `TIZEN_SIGNING_PROFILE=lablo-dev`; the `.ipk` builds by itself.
   - Update 86c's line first. Since 85b the test server's values are form-only placeholders that never fail, so the expected `release:check` failures are now:
     - counsel's text (9 lines);
     - the fr/es catalog drafts (6, 84h);
     - `<official domain>` in three listings;
     - the fixture hits in RELAY.md and release-check.test.ts (22 problems in all on `--no-build`; recount after 86c's changes).
   - List the packages in the row.
4. **The PR routine:**
   1. `scan.sh`;
   2. push while private;
   3. flip public, alone in its call;
   4. a bounded loop reading the visibility;
   5. `gh pr create`;
   6. wait for the run by id: `wait-runs.sh <run ids>` in the background lists every job at the end;
   7. a known flake gets `gh run rerun <id> --failed` once;
   8. merge on green with `--merge`, alone in its call;
   9. main's `ffmpeg packages` push run, by its id;
   10. flip private, alone in its call;
   11. fetch and `merge --ff-only origin/main`;
   12. tick, plus a progress-log row.

   The scripts (scan.sh, poll.sh, steps.sh, wait-runs.sh, tick86a.py as a template) are in `C:/Users/Omarm/.claude/jobs/854dc07f/tmp/`: copy them to your job tmp.

   If a step needs all jobs (not only those its paths pick), `gh workflow run ci.yml -R Omarmarei/Lablo --ref relay/iptv-20261101-214120` while public.
5. End as `handover` at a natural stop, or as a mid-step stop at the context check. 86 is the last build step. After it come the TV checks ("Then, in order" in RELAY.md), then Omar's gates.

## Verified vs not
- **Verified (leg 400):** everything in "Status": every local gate, both CI runs, the mutation sample with each kill's assertion read.
- **Not verified:**
  - LG's description limit and the store forms' field names (step 47);
  - the ar/fr/es listings' wording (84h, step 46);
  - the store tickets' answers (`payments-questions.md`);
  - every `[needs TV]` check (after 86).
- **Migrations and deploys:** none. DoD stages 3 and 4 are N/A until step 34.

## Gotchas (new ones are in memory too)
- **New in leg 400** (memory iptv-regression-pass, iptv-ci-media-ffmpeg-apt):
  - **Playwright's list reporter on Windows prints `ok N` / `x N` rows, not ✓/✘.** A Monitor grepping ✘ misses failures.
  - **Heavy runs one at a time:**
    - e2e first, alone (15.6 min);
    - mutants after it (they edit the sources the dev server serves);
    - engines alone (it builds its variant from source in its first ~2 min).
  - **e2e:web locally:**
    - Run it while memory is fresh, or with `--workers=4`. After the other runs it crashed browsers (0xC0000142) and was reaped.
    - The servers it leaves (3101, 3102, 8790) exited by themselves.
    - One spec runs fine: `pnpm e2e:web --project=tv e2e/<file>:<line> --workers=1` with `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`, after a `build:web`.
  - **A reaped background command is never restarted** (harness rule). Use CI (a dispatch run) instead.
  - **Probe equivalence before writing a test for a surviving mutant.** A test whose comment claims a kill must actually kill it.
- **Still true:**
  - Never end a reply on a status line without a tool call; waiting for a background notice is fine.
  - Never run prettier. Never `cd` (use absolute paths; leg 400 slipped once, harmless).
  - Patch scripts go in files and run with `python -I`; commits go through `git commit -F`.
  - ESLint refuses a raw U+00A0 in a template literal. Never type a backslash-u: build it with `chr()` or `String.fromCharCode`.
  - Publish-safe: TEST-NET addresses, example.com, no rights-holder names. Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Never stage while a mutant is applied.
  - The full unit suite takes about 85 s: run it before each commit.
- **Known CI flakes:**
  - XX:59 text-fit and reminders;
  - relay load counts;
  - player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217.

  Wait for the run to end, then `gh run rerun <run> --failed`. The pad-key latency flake (phone-remote-api :261) is fixed: if it fails again, look for a new cause.

## Working rules
- **Git:**
  - Never call EnterWorktree.
  - Use `git -C "<wt>"` and absolute paths. The main checkout's `.wrangler/` is not ours.
  - Scoped `git add`, then `git diff --cached --name-only`, then rights-names.
  - The merge and each visibility flip run alone in their Bash call.
  - **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
- **Production:** nothing before step 34.
- **TV:** mute Lablo after every launch; never ask Omar to act at a TV; don't reinstall on his LG unless he asks. The next Samsung smoke is at leg 405.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md):
- §1's no-ID question;
- §2's calls;
- §3's counsel;
- §4's "Remain Session";
- §5's 50 live rooms;
- §6's step-34 migrations and the mail provider;
- 84h's native reviewers;
- the two store tickets in `docs/store/payments-questions.md` (no answers yet).

## Carry-forward reminders for Omar
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **His LG app:** keep Developer Mode's "Remain Session" on. Adding from the phone, the phone remote, backup, reports and buying wait for step 34.
- **TV checks still open (after 86):**
  - the Samsung halves of 66g, 67e, 68g, 69g, 78j, 81h and 80i;
  - 79f after step 34;
  - step 21's Samsung half, the LG's 2 h soak, 41 and 42.
- **Remaining build, about 2 legs:** 86b and 86c. Then the TV checks, then Omar's gates (84h, 34, 46, 47). The cap is 500.
- **No secret to rotate.**
