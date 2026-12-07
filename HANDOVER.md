# Lablo IPTV: relay leg 399 opening prompt (written by leg 398, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-398:** every step up to 85c is merged and ticked (84h waits on Omar's native reviewers).
- **Leg 398 did 85b and 85c in one PR: #400, merge `5f1c8f1`, ticked in `9d5f62b` (pushed).**
  - CI run 47918091146: 8 passed and 3 skipped by the path filter (media, relay, web). It went green after one `rerun --failed`: `e2e throttled` failed once on `e2e/search-throttled.spec.ts:217` (359 ms of a 300 ms budget, a timing flake; the PR has no TV code).
  - **85b, the store pack:**
    - The four listings no longer call Lablo free. Each has a paid paragraph: "Six weeks to try it all" in English, with twins in ar/fr/es. It gives 6 weeks per TV, a 1-year pass or lifetime paid once, up to 5 TVs on a Lablo code, and refunds within 14 days.
    - The paid paragraph goes in **only where the signed config locks Lablo**, and **no listing names a price**. The rules are in `listing-en.md`, section "The paid paragraph".
    - `test/store-listings.test.ts` pins those numbers to `LICENCE_TERMS` and refuses "free" and prices in the store copy.
    - Samsung: slide 14 (the Buy screen at the sandbox's price), the DPI products `LABLO_PASS_1Y` and `LABLO_LIFETIME`, the vouchers and test buyer, and two self-check rows.
    - The tester notes walk the licence: the lock voucher, then the lifetime voucher, then a sandbox purchase. They also warn that the consent's "Not now" means no trial, so the TV locks at once.
    - LG: UX scenario step 13, and §3 with the paid-content fields.
    - The beta kit gives each tester a lifetime voucher. Screenshots: shots 7-14 for phase 2's features.
  - **`release:check`:**
    - `STORE_PLACEHOLDERS` is only `<official domain>`.
    - The new `FORM_ONLY_PLACEHOLDERS` (ten in samsung-tester-notes.md: the test server's accounts, `<lock voucher>`, `<lifetime voucher>`, Samsung's test buyer and card) must **stay** placeholders.
    - A voucher-shaped code (12 Crockford characters) anywhere in `docs/store/` is refused.
    - Before this, release:check demanded the test server's account in the repo, while `test-server.md` says form-only.
  - **85c:**
    - PLAN.md's ten "free" places are marked as replaced by PLAN-2.
    - architecture.md: the Key decisions note Chromium 68 (step 61a); a "Phase 2" bullet maps each feature to its steps and section; §7 says which post-launch rows phase 2 built.
  - **New step 85d** (added by leg 398, RELAY.md lines 4882-4886): the listings describe v1's features only.
- **The repo is PRIVATE** (checked after the flip back). Main's ffmpeg cache was refilled by the merge's push run (47922514935, success).
- **Samsung smoke:** due at **leg 400** (the leg after this one), if the TV answers by itself.
- Omar's LG install (leg 395) is done: don't reinstall unless he asks.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4882-4886:** step 85d. Then lines 4887-4900 (step 86) only if 85d is done.
2. **For 85d:**
   - `docs/store/listing-en.md` lines 15-50 (the long description, the paid paragraph at 46, "Important" at 48);
   - the same block in `listing-ar.md` 15-50, `listing-fr.md` 19-54 and `listing-es.md` 19-54.
3. **The app's own words** for each feature, in its catalogs. Grep by key prefix, never read whole files:
   - `apps/tv/src/i18n/en.ts`, `en-settings.ts`, `en-viewers.ts`, `en-remote.ts`, and their `ar.ts`, `fr.ts`, `es.ts` twins.
   - Keys: `viewers.*`, `player.startOver`, `connection.speed*`, `licence.sync*`, prayer and reminders keys (grep `prayer\.` and `remind`), and themes (grep `theme`).
4. **PLAN-2 §6.3-§6.12** (`docs/PLAN-2.md` lines 268-433) for what each feature is. Grep for the subsection, don't read all of it.
5. **Memory:** iptv-rights-names-rule, iptv-release-check, gh-pr-checks-watch-race, iptv-repo-public-lablo, iptv-ci-media-ffmpeg-apt (leg 398's flake line).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows this handover's commit, then `9d5f62b` (the tick), then `5f1c8f1` (the merge);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **85d, the listings' phase 2 features.** In `listing-en.md`'s long description, add a line or a short paragraph for each of these:
   - the phone remote;
   - viewer profiles and the kids profile;
   - start over and pause/rewind on live (where the provider has catch-up);
   - the live preview;
   - reminders and Follow my team (**no team, league or broadcaster name**);
   - the prayer times and Ramadan pack;
   - themes and the light theme;
   - sync across TVs on a Lablo code;
   - the connection speed check.

   Then:
   - Write the same lines in ar, fr (OQLF: a U+00A0 before a colon, inside « », and between a number and its unit, written with a `python -I` script using `chr(0xA0)`, as leg 398's `fr_para.py`) and es, in each catalog's own words.
   - Add a slide or a step per feature a reviewer should see to `samsung-submission.md`'s outline and `lg-submission.md`'s UX scenario. The phone remote needs step 34's relay: say so.
   - Keep the paid paragraph last before "Important". `test/store-listings.test.ts` finds it by its bold title and the store copy by the headings.
   - **Done when:** merged; store-listings and rights-names green (run them after `git add`).
   - Docs-only: CI's changes job skips `.md` and `docs/`, so expect a docs-only check set (the `changes` job and skips). Read `gh pr checks` and give poll.sh the count it shows.
3. **86a** (3 legs total for 86), if this leg has room after 85d: RELAY.md 4888-4893.
4. **PR routine:**
   1. `scan.sh`;
   2. push while private;
   3. flip public, alone in its call;
   4. a bounded loop reading the visibility;
   5. `gh pr create`;
   6. a bounded for-loop until `gh pr checks` lists the jobs (a bare `sleep N; cmd` is refused);
   7. `poll.sh <PR> <count>` with `run_in_background`;
   8. merge on green with `--merge`, alone in its call;
   9. wait for main's `ffmpeg packages` push run (`gh run list --branch main --event push`);
   10. flip private, alone in its call;
   11. fetch and `merge --ff-only origin/main`;
   12. tick with the PR and CI numbers, plus a progress-log row.

   scan.sh, poll.sh, steps.sh and tick.py (leg 398's, a template) are in `C:/Users/Omarm/.claude/jobs/4698c531/tmp/`. Copy them to your job tmp.
5. End as `handover` at a natural stop, or as a mid-step stop at the context check.

## Verified vs not
- **Verified (leg 398):**
  - unit 536 files (20,279 tests), typecheck (root + workspaces), lint, rights-names;
  - `release:check --no-build`: 22 problems, all expected. They are counsel's text, the fr/es catalog drafts, `<official domain>` in three listings, and the pre-existing fixture hits in RELAY.md and release-check.test.ts. No voucher-shape false positive; no form-only placeholder missing.
  - mutation 12/12 with a control (`C:/Users/Omarm/.claude/jobs/4698c531/tmp/mutate85b.py`);
  - CI green after one rerun.
- **Not verified:**
  - the store forms' field names (recheck at step 47);
  - the Arabic, French and Spanish paid paragraphs (drafts for 84h's native reviewers);
  - whether Samsung's sandbox needs exactly "a test buyer and a test card" (ticket questions in `payments-questions.md`, no answers yet).
- **Migrations and deploys:** none. DoD stages 3 and 4 are N/A until step 34.

## Gotchas (new ones are in memory too)
- **New in leg 398:**
  - **Store values that are secrets are form-only placeholders.** A new one goes in `FORM_ONLY_PLACEHOLDERS`, never `STORE_PLACEHOLDERS` (memory iptv-release-check). Never write a voucher, test card or test-server login into the repo: it goes public during CI.
  - **The paid paragraph is conditional.** It goes only where the config's `licence.rules` has `lock: true` for that store and country. Today every rule list is empty (lock off everywhere) until the stores answer the tickets.
  - **The app's own "Free trial" label** (`licence.trial`) never goes in a listing; the listings test refuses "free" in the store copy.
  - **`e2e/search-throttled.spec.ts:217`** is a new timing flake (first sighting).
- **Still true:**
  - Never end a reply on a status line without a tool call; waiting for a background notice is fine.
  - Never run prettier. Never `cd`. Patch scripts go in files and run with `python -I`; commits go through `git commit -F`.
  - ESLint refuses a raw U+00A0 in a template literal. Never type a backslash-u (build it with `chr()` or `String.fromCharCode`).
  - Publish-safe: TEST-NET addresses, example.com, no rights-holder names. Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Never stage while a mutant is applied, and never run mutants while an e2e run is using the dev server.
  - The full unit suite takes about 90 s: run it before each commit.
- **Known CI flakes:**
  - phone-remote-api.spec.ts:260 and :2194;
  - relay load counts;
  - XX:59 text-fit and reminders;
  - player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217.

  Wait for the run to end, then `gh run rerun <run> --failed`.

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
- §3's counsel (the paid-app ToS/privacy draft's open points, and whether the consent title should name the licence);
- §4's "Remain Session";
- §5's 50 live rooms;
- §6's step-34 migrations and the mail provider;
- 84h's native reviewers (they now also read the four listings' paid paragraphs);
- the two store tickets in `docs/store/payments-questions.md` (no answers yet). They decide where the lock comes on, and so where the paid paragraph is used.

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
- **Remaining build, about 4 legs:** 85d, then 86a/b/c. Then the TV checks, then Omar's gates (84h, 34, 46, 47). The cap is 500.
- **No secret to rotate.**
