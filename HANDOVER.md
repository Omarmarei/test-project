# Lablo IPTV: relay leg 398 opening prompt (written by leg 397, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-397:** every step up to 85a is merged and ticked (84h waits on Omar's native reviewers).
- **Leg 397 did 85a1 and 85a2 in one PR: #399, merge `3e8c854`, ticked in `104f37f` (pushed).**
  - CI run 47909589832: 11/11 on the first run (e2e 3/3 24 min, web 18.6 min).
  - **85a1:** terms 6 -> 10 sections, privacy 8 -> 13, all four languages. "free of charge" is gone.
    - New terms: the free trial, buying a licence, your TVs and moving a licence, refunds.
    - New privacy: sync, the phone remote, setup steps, the licence record, purchases.
    - The numbers are facts in `legal-common.ts` (`RETENTION_DAYS.sync`, `LICENCE_TERMS`, `RELAY_ROOM_LIMITS`), each pinned in legal.test.ts to its constant.
    - Still the draft (`LEGAL_DRAFT` true); `LEGAL_UPDATED` 2026-12-07.
  - **85a2:** the TV's `onboarding.consentBody` names the licence ID and `onboarding.telemetryNote` names "a few setup steps" (en/ar/fr/es). The phone's privacy lines were checked and left unchanged.
  - Counsel's open points went into omar-checklist §3.
- **Main's ffmpeg cache is filled** (`ffmpeg-debs-0fcacf43f53c4f04` on `refs/heads/main`), and refilled by the merge's push run.
  - The old incident run 47900720955 still sits `queued`; it can't be cancelled. Ignore it.
- **The repo is PRIVATE** (checked after the flip back).
- **Samsung smoke:** due at **leg 400**.
- Omar's LG install (leg 395) is done: don't reinstall unless he asks.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4867-4875:** step 85b (the store pack) and 85c (the plans).
2. **For 85b:**
   - `docs/store/listing-en.md`, `listing-ar.md`, `listing-fr.md`, `listing-es.md`: grep "free" and the description blocks first;
   - `samsung-submission.md`, `samsung-tester-notes.md`, `lg-submission.md`, `beta.md`, `screenshots.md`: grep for purchase/licence/voucher/paid.
3. **The facts the listings may quote** come from the merged legal text (`packages/protocol/src/legal-en.ts`, terms sections 2-5): a 42-day trial per TV, a 1-year pass or lifetime (one-time, no renewal), up to 5 TVs on a Lablo code, refunds within 14 days through the store. Quote them; never invent prices.
4. **`release:check`** must know any new placeholder: memory iptv-release-check, and `tools/` grep `release-check`.
5. **Memory:** iptv-release-check, iptv-rights-names-rule, iptv-legal-and-web-test-gotchas (leg 397 lines), gh-pr-checks-watch-race, iptv-repo-public-lablo, iptv-ci-media-ffmpeg-apt.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows this handover's commit, then `104f37f` (the tick), then `3e8c854` (the merge);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **85b, the store pack:**
   - the listings' paid lines in all four languages (a paid app, the trial, 5 TVs);
   - the Samsung submission's purchase slide, test card, vouchers and tester notes;
   - the LG form's paid-content fields;
   - the beta kit's licence voucher;
   - the screenshot plan for the new features.
   - **Done when:** `release:check` knows the new placeholders.
   - Docs-only steps still run the unit suite (docs tests exist: grep `test/` for `listing`) and rights-names.
3. **85c** (small; the same leg if room): PLAN.md's "free" lines are marked as replaced by PLAN-2; architecture.md gets "Built in" notes for phase 2.
4. **PR routine:**
   1. `scan.sh`;
   2. push while private;
   3. flip public, alone in its call;
   4. a bounded wait loop (~25 s) reading the visibility;
   5. `gh pr create`;
   6. `poll.sh <PR> 11` with `run_in_background`;
   7. merge on green with `--merge`, alone in its call;
   8. wait for the `ffmpeg packages` push run on main to finish;
   9. flip private, alone in its call;
   10. fetch and fast-forward;
   11. tick with the PR and CI numbers, plus a progress-log row.

   scan.sh, poll.sh, steps.sh and tick.py (leg 397's, a template) are in `C:/Users/Omarm/.claude/jobs/1edf0017/tmp/`. Copy them to your job tmp.

   If CI on a docs-only PR shows fewer checks (path filters: `skipping` counts), read `gh pr checks` and adjust poll's count.
5. End as `handover` at a natural stop, or as a mid-step stop at the context check.

## Verified vs not
- **Verified (leg 397):**
  - unit 535 files (20,261 tests), typecheck, lint, rights-names;
  - `build:tv` both platforms (settings.js 173.8 KB of 200, ar.js 101.8, fr.js 83.0);
  - e2e about.spec 5/5 (every legal page fits in en-US, ar-SA, fr-CA, es-US, en-XA);
  - text-fit at normal size 4/4 (the onboarding screens);
  - onboarding.spec 11/11;
  - mutation 35/35 with 2 controls (`artifacts/mutate85a1.py`, gitignored);
  - CI 11/11.
- **Not verified:**
  - the About documents at Larger text (no spec covers them; the longest section is 601 characters, below the old longest, 612);
  - the new consent wording on a real TV (TV checks wait until after 86).
- **Migrations and deploys:** none. DoD stages 3 and 4 are N/A until step 34.

## Gotchas (new ones are in memory too)
- **New in leg 397:**
  - **Legal sections are pinned by position.** Terms: trial 2, buying 3, TVs 4, refunds 5, infringement 8, warranty 9 (last, with GeoNames). Privacy: backup 2, sync 3, remote 5, setup steps 7, support report 8. about-page.test.ts and legal.test.ts index them and pin the page counts 10/13.
  - **legal-fr.ts writes the no-break space as `${NB}` in templates**, so Write and Edit work directly; no `<NBSP>` script is needed.
  - **onboarding.spec.ts pins the consent note's text literally** (en, ar): change it with the catalogs.
  - **When main has no ffmpeg copy,** dispatch `gh workflow run ffmpeg-debs.yml -R Omarmarei/Lablo --ref main` right after the public flip (~1 min).
  - **Pushing the next step onto a PR whose CI is running** restarts CI but saves a whole PR round, as in leg 397.
- **Still true:**
  - Never end a reply on a status line without a tool call; waiting for a background notice is fine.
  - The `web` job takes 17-20 min of its 25-min cap.
  - Never run prettier. Never `cd` (leg 397 slipped once: the session's folder moved to the worktree, harmless). Patch scripts go in files and run with `python -I`; commits go through `git commit -F`.
  - ESLint refuses a raw U+00A0 in a template literal. Never type a backslash-u.
  - Publish-safe: TEST-NET addresses, example.com, no rights-holder names. Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Never stage while a mutant is applied, and never run mutants while an e2e run is using the dev server.
  - The full unit suite takes about 90 s: run it before each commit.
- **Known CI flakes:** phone-remote-api.spec.ts:260 and :2194; relay load counts; XX:59 text-fit and reminders; player-media.spec.ts:937; live-preview.spec.ts:235. Wait for the run to end, then `gh run rerun <run> --failed`.

## Working rules
- **Git:**
  - Never call EnterWorktree.
  - Use `git -C "<wt>"` and absolute paths. The main checkout's `.wrangler/` is not ours.
  - Scoped `git add`, then `git diff --cached --name-only`, then rights-names.
  - The merge and each visibility flip run alone in their Bash call.
  - **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
- **Production:** nothing before step 34.
- **TV:** mute Lablo after every launch; never ask Omar to act at a TV; don't reinstall on his LG unless he asks.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md):
- §1's no-ID question;
- §2's calls;
- §3's counsel. New from leg 397:
  - the paid-app ToS/privacy draft's open points (the refund wording, how long the licence record is kept, "we may change, limit or stop" for a paid app, naming the stores, the website order's link to Paymentwall's record);
  - whether the consent title should name the licence;
- §4's "Remain Session";
- §5's 50 live rooms;
- §6's step-34 migrations and the mail provider;
- 84h's native reviewers.

## Carry-forward reminders for Omar
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec; counsel now has the paid-app draft to review);
  - step 34's accounts and keys (10 Dec).
- **His LG app:** keep Developer Mode's "Remain Session" on. Adding from the phone, the phone remote, backup, reports and buying wait for step 34.
- **TV checks still open (after 86):**
  - the Samsung halves of 66g, 67e, 68g, 69g, 78j, 81h and 80i;
  - 79f after step 34;
  - step 21's Samsung half, the LG's 2 h soak, 41 and 42.
- **Remaining build, about 4 legs:** 85b, 85c, then 86a/b/c. Then the TV checks, then Omar's gates (84h, 34, 46, 47). The cap is 500.
- **No secret to rotate.**
