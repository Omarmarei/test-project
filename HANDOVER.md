# Lablo IPTV: relay leg 402 opening prompt (written by leg 401, 2026-12-08)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-401:** every step up to 85 is merged and ticked (84h waits on Omar's native reviewers). **86a and 86b are ticked.** 86c is the last build step.
- **Leg 401 did 86b ("Start-up with everything in"): PR #403, merge `6a13914`, ticked in `ce993e8` (pushed).**
  - **New spec `e2e/start-throttled.spec.ts`** (Playwright project `throttled`):
    - boots the store webOS build (`dist/tv/webos`) from file://, onboarded by keys, a channel played;
    - then 5 cold starts per profile, in turn, at 4x CPU throttle: "bare" against "everything" (prayer alerts, the Hijri date, reminders, "Remind me of all", a favourites list, a theme).
  - **New User Timing mark `lablo:start-paint`:** the start's first frame, the first `afterPaint` in `main.tsx`'s `startWith`. `pnpm tv marks` lists it on a TV too.
  - **What the spec checks:**
    - only the query worker starts before that frame;
    - no API (127.0.0.1:3100) or relay (8790) request before it;
    - with everything in, the start takes at most 1.25x + 50 ms of the bare start.
  - **Mutants killed:**
    - the extras worker started before the paint;
    - 300 ms of start-path work with prayer times set (773 ms against 627.5).
  - **Numbers:**
    - This PC (6.2-6.8x measured): first frame 462-477 ms bare, 428-459 ms everything; the resume 452-475 / 402-456 ms.
    - CI (4.2x measured): 467 / 472 and 452 / 457 ms.
  - **CI fix:** the `e2e throttled` job now runs `pnpm build:tv` (`db11c26`). The first PR run failed there with "dist/tv/webos is missing".
  - **New flake candidate:** `e2e/config-blocklist-play.spec.ts:161` (Arabic, `player-refused` not found). It failed once in e2e 1/3 and passed 9/9 locally. The second run was 11/11 green.
  - **Step 41 got a TV check** (RELAY.md line 478): the extras scan, the helpers' listener and the licence worker start while the resumed stream waits for the catalog reads. Time the Samsung's first frame with and without "Remind me of all".
- **"The first frame" in 86b was read as the start's first frame** (`afterPaint`), as config, extras, the licence and the helpers already use it. The last channel's first frame is the TVs' (step 41). If Omar meant the stream's first frame, the fix is sketched in step 41's note: those three wait for the resumed channel's first frame, with a cap.
- **The repo is PRIVATE** (checked after the flip back).
- **Samsung smoke:** the next one is due at leg 405 (leg 400 skipped it: the TV was silent).

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4948-4958:** 86c, then "Then, in order".
2. **For 86c ("The release build"):**
   - The line reads:
     - Version 1.1.0 (Omar's decision 9: v1 is the tag; this build is Lablo 1.1) and both packages.
     - `release:check` fails only on counsel's text, the domain and the test server.
     - Done when: the packages are built and listed in the row.
   - The version lives in `apps/tv/package.json` (now `"version": "0.1.0"`, line 3). It is the one source for both manifests and About (step 45). Grep tests and docs for `0.1.0` before changing it: manifest, About and release-check tests may pin it.
   - `tools/build/release-check.ts` and `tools/build/src/release-check.ts`; runbook `docs/runbooks/tv-build.md`, "The release checklist"; memory iptv-release-check.
   - The `.wgt` needs `TIZEN_SIGNING_PROFILE=lablo-dev` (the Tizen CLI under C:\tizen-studio). The `.ipk` builds by itself.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows this handover's commit, then `ce993e8` (the tick), then `6a13914` (the merge);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **86c:**
   - Update 86c's line first. Since 85b the test server's values are form-only placeholders that never fail, so the expected `release:check` failures are now:
     - counsel's text (9 lines);
     - the fr/es catalog drafts (6, 84h);
     - `<official domain>` in three listings;
     - the fixture hits in RELAY.md and release-check.test.ts.

     That came to 22 problems on `--no-build` at leg 400; recount after 86c's changes.
   - Set version 1.1.0, then build both packages and list them (names, sizes, SHA-256) in the row.
   - Run the gates before the commit: lint, typecheck, unit (about 85 s), `build:tv`.
3. **The PR routine:**
   1. `scan.sh`;
   2. push while private;
   3. flip public, alone in its call;
   4. a bounded loop reading the visibility;
   5. `gh pr create`;
   6. wait for the run by id: `wait-runs.sh <run ids>` in the background;
   7. a known flake gets `gh run rerun <id> --failed` once, after the whole run ends;
   8. merge on green with `--merge`, alone in its call;
   9. main's `ffmpeg packages` push run, by its id;
   10. flip private, alone in its call;
   11. fetch and `merge --ff-only origin/main`;
   12. tick, plus a progress-log row.

   The scripts (scan.sh, poll.sh, steps.sh, wait-runs.sh) are in `C:/Users/Omarm/.claude/jobs/ab3f1f76/tmp/`: copy them to your job tmp. scan.sh flags 192.168.1.x from leg 400's row; main's RELAY.md already holds 48 such LAN addresses, so that one is fine.

   A change to `ci.yml` runs all 11 jobs. Otherwise the paths pick them; for every job, `gh workflow run ci.yml -R Omarmarei/Lablo --ref relay/iptv-20261101-214120` while public.
4. **After 86 is ticked**, the build is done. Next, in order:
   1. the TV checks ("Then, in order" in RELAY.md): step 21's Samsung half, the LG's 2 h soak, 41, 42, and each feature's `[needs TV]` sub-step;
   2. then Omar's gates: 34, 46, 47 (and 84h).

   **Omar 2026-12-07: keep this order; don't offer TV-first again.** Memory iptv-tv-autonomous-muted says "no TV checks until the build-out is done": once 86c merges it is done, so the TV checks are next. Never ask Omar to act at a TV.
5. End as `handover` at a natural stop, or make a mid-step stop at the context check.

## Verified vs not
- **Verified (leg 401):** everything in "Status": the spec 3 clean runs, both mutants, lint, typecheck, unit 536 files (20,291), build:tv (budgets unchanged: main.js 480.9/500 on Tizen), e2e resume/tv-bundle/extras 17/17, CI 11/11 on the second run, main's ffmpeg run green.
- **Not verified:**
  - the full local `pnpm e2e` (CI's three shards ran it);
  - LG's description limit and the store forms' field names (step 47);
  - the ar/fr/es listings' wording (84h, step 46);
  - the store tickets' answers (`payments-questions.md`);
  - every `[needs TV]` check.
- **Migrations and deploys:** none. DoD stages 3 and 4 are N/A until step 34.

## Gotchas (new ones are in memory too)
- **New in leg 401** (memory iptv-throttled-e2e, iptv-ci-media-ffmpeg-apt):
  - **Time a start on the store build from file://, never the Vite dev server** (unbundled modules). Throttle via CDP before `goto`.
  - **Write a profile for the store build from the test copy's gallery** (`dist/tv-dev/webos/index.html?screen=gallery`, the same file:// storage).
  - **The dark theme sets no `data-theme` attribute.**
  - **Size a relative budget against a mutant.** 1.5x + 100 ms let a 300 ms block through; 1.25x + 50 ms caught it.
  - **Start-path mutants:** Edit, `build:tv` (about 105 s), the spec (about 40 s). Grep `MUTANT` before staging.
  - **The `e2e throttled` CI job had no `dist/`** until `db11c26`.
- **Still true:**
  - Never end a reply on a status line without a tool call; waiting for a background notice is fine.
  - Foreground `sleep N; cmd` chains are blocked: use a bounded `for` loop with short sleeps, or `run_in_background`.
  - Never run prettier. Never `cd` (absolute paths, `git -C`, `pnpm --dir`).
  - Patch scripts go in files and run with `python -I`; commits go through `git commit -F`.
  - ESLint refuses a raw U+00A0 in a template literal. Never type a backslash-u: build it with `chr()` or `String.fromCharCode`.
  - Publish-safe: TEST-NET addresses, example.com, no rights-holder names (`test/rights-names.test.ts` after `git add`).
  - Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Heavy runs go one at a time. e2e:web locally only with fresh memory or `--workers=4`.
  - Never restart a reaped background command: use a CI dispatch run.
  - Playwright's list reporter on Windows prints `ok N` / `x N` rows.
- **Known CI flakes:**
  - XX:59 text-fit and reminders;
  - relay load counts;
  - player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217;
  - new: config-blocklist-play.spec.ts:161.

  Wait for the whole run, then `gh run rerun <run> --failed`.

## Working rules
- **Git:**
  - Never call EnterWorktree.
  - Work in the worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. The main checkout's `.wrangler/` is not ours.
  - Scoped `git add`, then `git diff --cached --name-only`.
  - The merge and each visibility flip run alone in their Bash call.
  - **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
- **Production:** nothing before step 34.
- **TV:** mute Lablo after every launch; never ask Omar to act at a TV; don't reinstall on his LG unless he asks.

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
- **His LG app:** keep Developer Mode's "Remain Session" on.
- **Remaining build: 86c (about 1 leg).** Then the TV checks, then Omar's gates. The cap is 500.
- **No secret to rotate.**
