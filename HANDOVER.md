# Lablo IPTV: relay leg 400 opening prompt (written by leg 399, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-399:** every step up to 85 is merged and ticked (84h waits on Omar's native reviewers). **Step 85 is ticked whole.**
- **Leg 399 did 85d: PR #401, merge `dcce68b`, ticked in `059bb39` (pushed).**
  - CI run 47926016784: 7 passed and 4 skipped by the path filter (engines, media, relay, web), green on the first run. Main's `ffmpeg packages` push run 47926766134: success.
  - **Samsung's description field is 4,000 characters per language.** That comes from Seller Office's guide "Entering application information": "up to 4000 characters". LG's public guide gives no number.
    - Leg 399 first wrote a paragraph per feature, which reached 6,627 characters in French.
    - So it rewrote all four long descriptions tighter: v1's paragraphs merged, and phase 2's features as bullet lines under "Live TV, movies and series".
    - Now en 2,979, ar 2,766, fr 3,671, es 3,503 (the lock's paragraphs and "Important" included).
  - **"Your TVs in sync"** is a paragraph right before the paid one, and the two go in or out together. The Lablo code lives in Settings › Licence, which the app hides where the lock is off (`licenceListed`).
  - **`test/store-listings.test.ts`** has 25 tests. Each listing has a paragraph or bullet for each of English's, ends with the sync paragraph then the paid one, and is at most 4,000 characters.
  - **The reviewers' docs:**
    - Samsung slides 15-22, plus slide 9's phase 2 rows;
    - `samsung-tester-notes.md`'s "What to try" has a line per feature;
    - LG's UX scenario has steps 14-22;
    - `listing-en.md` has a new section, "Phase 2's features and the length": what must be live before submission (the relay, the speed file, the licence server), and to paste without the `**` marks.
- **The repo is PRIVATE** (checked after the flip back).
- **Samsung smoke: due now (leg 400)**, if the TV answers by itself (memory iptv-tv-autonomous-muted, iptv-samsung-tv).
- Omar's LG install (leg 395) is done: don't reinstall unless he asks.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4892-4904:** step 86 (86a, 86b, 86c). Then lines 4905-4911, "Then, in order", for what follows 86.
2. **For 86a:**
   - `package.json` scripts: `verify` (lint, typecheck, test, build:tv, e2e), `verify:engines`, `verify:media`, `verify:web`, `e2e:web`.
   - Memory:
     - iptv-tv-bundle-polyfills: the budgets, main 500 / lazy 200 / workers 150 KB (sync 160);
     - iptv-old-engine-walk: verify:engines never rebuilds, so `pnpm build:tv` first;
     - iptv-text-fit-check;
     - mutation-script-windows;
     - bg-watcher-memory-reap: heavy checks one at a time;
     - iptv-ci-media-ffmpeg-apt: CI flakes and job caps;
     - timing-budgets-calibrated.
3. **For the smoke:** memory iptv-samsung-tv and iptv-tv-autonomous-muted.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows this handover's commit, then `059bb39` (the tick), then `dcce68b` (the merge);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **Samsung smoke (leg 400)**, only if the TV answers by itself. Rescan `:8001` on the hotspot, `pnpm tv`, launch, mute Lablo, record the result in the progress row. If it doesn't answer, note that and go on. Never ask Omar to act at a TV.
3. **86a, "Everything":**
   - `pnpm verify`;
   - every e2e spec (`e2e`, `e2e:media` with `LABLO_E2E_MEDIA=1`, `e2e:web`);
   - `pnpm build:tv` then `verify:engines` on Chromium 68;
   - text fit in four languages;
   - a mutation sample over phase 2's logic;
   - the budget table (bundle sizes against the budgets) in the progress row.

   It is 3 legs for all of 86: plan 86a to split across a leg boundary (commit green parts, mid-step stop at the context check). Run heavy checks one at a time, in the foreground in bounded chunks or in the background with a completion notice. A failure that's a known flake gets one rerun; a real failure is fixed in its own commit with a regression test.
4. **86c's note:** its line says "`release:check` fails only on counsel's text, the domain and the test server". Since 85b the test server's values are form-only placeholders that never fail. The expected failures are now:
   - counsel's text (9 lines);
   - the fr/es catalog drafts (6, 84h);
   - `<official domain>` in three listings;
   - the fixture hits in RELAY.md and release-check.test.ts (22 problems in all on `--no-build`).

   Update 86c's line when you get there.
5. **The PR routine:**
   1. `scan.sh`;
   2. push while private;
   3. flip public, alone in its call;
   4. a bounded loop reading the visibility;
   5. `gh pr create`;
   6. a bounded for-loop until `gh pr checks` lists the jobs;
   7. `poll.sh <PR> <count>` with `run_in_background`;
   8. merge on green with `--merge`, alone in its call;
   9. wait for main's `ffmpeg packages` push run **by its run id** (`gh run view <id>`; a list-and-grep loop broke early on the previous run's "completed" line in leg 399);
   10. flip private, alone in its call;
   11. fetch and `merge --ff-only origin/main`;
   12. tick, plus a progress-log row.

   scan.sh, poll.sh, steps.sh, and tick85d.py (a template) are in `C:/Users/Omarm/.claude/jobs/a8b43335/tmp/`. Copy them to your job tmp.
6. End as `handover` at a natural stop, or as a mid-step stop at the context check.

## Verified vs not
- **Verified (leg 399):**
  - unit 536 files (20,291 tests), typecheck (root + workspaces), eslint on the test, rights-names;
  - `release:check --no-build`: the 22 expected problems;
  - mutation 7/7, each killed by the right assertion, with a control (`C:/Users/Omarm/.claude/jobs/a8b43335/tmp/mutate85d.py`);
  - CI green on the first run.
- **Not verified:**
  - LG's description limit (step 47);
  - the store forms' field names (step 47);
  - the ar/fr/es listings' new wording (drafts for 84h's native reviewers and step 46's Arabic review);
  - the store tickets' answers (`payments-questions.md`).
- **Migrations and deploys:** none. DoD stages 3 and 4 are N/A until step 34.

## Gotchas (new ones are in memory too)
- **New in leg 399:**
  - **Store copy is limited to 4,000 characters per language** (memory iptv-store-listing-limits). Write against French, which runs about 25% longer than English. Add a line in all four listings, or the parity test fails: it counts bold paragraphs and "- " bullets.
  - **Phase-2 features that depend on step 34's services:** the phone remote's row always shows (the relay base is a build define), and the speed row shows only when the config names `speedTest`. A store reviewer who can't test a feature fails the app, so cut a line whose service isn't live at submission.
  - **The phone page's helper button** is "Keep this phone as a helper" (`apps/web/src/phone/catalog.ts`).
- **Still true:**
  - Never end a reply on a status line without a tool call; waiting for a background notice is fine.
  - Never run prettier. Never `cd` (leg 399 slipped once; harmless, but use absolute paths).
  - Patch scripts go in files and run with `python -I`; commits go through `git commit -F`.
  - ESLint refuses a raw U+00A0 in a template literal. Never type a backslash-u: build it with `chr()` or `String.fromCharCode`.
  - Publish-safe: TEST-NET addresses, example.com, no rights-holder names. Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Never stage while a mutant is applied, and never run mutants while an e2e run is using the dev server.
  - The full unit suite takes about 85 s: run it before each commit.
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
- 84h's native reviewers (they now also read the four listings' rewritten descriptions);
- the two store tickets in `docs/store/payments-questions.md` (no answers yet). They decide where the lock comes on, and so where the sync and paid paragraphs are used.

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
- **Remaining build, about 3 legs:** 86a/b/c. Then the TV checks, then Omar's gates (84h, 34, 46, 47). The cap is 500.
- **No secret to rotate.**
