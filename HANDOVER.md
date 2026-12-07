# Lablo IPTV: relay leg 396 opening prompt (written by leg 395, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-395:** every step up to 84g is merged and ticked (84h waits on Omar's native reviewers).
  - 84g (store listings in fr-CA/es-US, the Canada listing, the report's four languages) went in as **PR #397, merge `6229d4a`**. CI run 47880203026: 11/11 after one `rerun --failed` of `media`. 84g is ticked (`ce695c3`).
- **Omar's LG install request is DONE** (leg 395, about 19:20). The store build of `e385b69` is installed on his LG (192.168.1.x) over the existing `com.lablo.iptv`, launched and muted. **Don't reinstall unless he asks** (RELAY.md's bullet at line 28, "DONE in leg 395"). The LG check at each leg's start is no longer needed.
- **Omar's answers in leg 395's tab** (both written into RELAY.md):
  1. "Add source from phone says couldn't get code": expected until step 34 (the TV build asks 127.0.0.1). His answer: **1, he types sources on the TV until step 34.** Don't build a PC-hosted pairing route unless he asks again.
  2. "Recent legs took long per leg. Why?" Legs 393-395 ran 64-88 min: CI waits of 22-47 min per merge, the `media` job's slow apt ffmpeg install (17.7 min on PR #397, then a rerun), and heavy local e2e in the fr/es steps. His answer: **1, add step 84ci (the media job's ffmpeg without the apt download) before 85a.**
- **The repo is PRIVATE** (checked after the flip back at leg 395's end).
- **Samsung smoke:** leg 395's was skipped (PC on home Wi-Fi 192.168.1.x; the LAN scan found only the LG). Next due at **leg 400**.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md step 84ci:** grep `84ci\.` (about line 4812): the why, the two options and the "Done when".
2. **For 84ci:**
   - `.github/workflows/ci.yml` lines ~400-445: the `media` job ("Install ffmpeg" at ~421, then "Cache the generated media", the Playwright install, `pnpm verify:media`, the benchmark, the Docker probe);
   - memory **iptv-ci-media-ffmpeg-apt** (the flake's history, step times, caps);
   - grep `Install ffmpeg` and `ffmpeg` in `test/ci-changes.test.ts`, `.github/changes.mjs` (or wherever changes.mjs lives: `git ls-files | grep changes.mjs`), `docs/runbooks/`;
   - which media assets depend on the ffmpeg build: grep the asset cache key in ci.yml and the media script that hashes "ffmpeg arguments".
3. **Then 85a** (while 84ci's CI runs, memory iptv-relay-overlap-ci): grep `85a\.` in RELAY.md (about line 4822); `packages/protocol/src/legal-en.ts` (the shape), `legal-common.ts`, `legal.test.ts` (the 620-character page bound; French is near it); PLAN-2 §2's decisions 1-4 (6-week trial from day 1, 5 TVs, transferable, 14-day refund, a 1-year pass and lifetime, vouchers); omar-checklist §3.
4. **Memory:** gh-pr-checks-watch-race (11 checks), iptv-repo-public-lablo, iptv-legal-and-web-test-gotchas, iptv-crypto-gotchas only if 85a touches the phone page.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows this handover's commit, then `ce695c3` (84g's tick and 84ci), then `6229d4a` (the merge);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **84ci, the media job's ffmpeg** (Omar's word, first):
   1. Pick (a) cached `.deb` files or (b) a pinned static ffmpeg build cached by `actions/cache`. Keep libx264, libx265, drawtext with the DejaVu font, and ffprobe. Option (a) keeps Ubuntu's exact ffmpeg, so the generated-media cache stays valid.
   2. `actions/cache` saves only when the job succeeds, and a PR's cache is scoped to its branch. Plan two runs: the PR's first run (a miss that fills the cache) and a rerun (the hit). Read the step times with `gh run view <run> --json jobs --jq '.jobs[] | select(.name=="media") | .steps[]'`.
   3. Done when: media green twice, the ffmpeg step under 2 min on a hit, `verify:media` unchanged, ci-changes test and runbooks updated if they name the step, memory iptv-ci-media-ffmpeg-apt updated.
3. **85a, legal for a paid app** (3-leg step 85; build it while 84ci's CI runs):
   - The terms (the licence, the trial, the 14-day refund, 5 TVs, transfers) and the privacy text (the licence record, the household, sync, the relay, the email opt-in, funnel telemetry), in **all four languages** since 84e3 (legal-en/-ar/-fr/-es.ts; fr/es stay drafts for counsel).
   - It stays `LEGAL_DRAFT` until counsel's text. `legal.test.ts`, and the consent wording on the TV and the phone.
   - If 85a's lines need a fact only Omar or counsel can give (a refund rule, a transfer limit), write it into RELAY.md and omar-checklist §3 and end as needs-you with a numbered question.
4. **Mutation** for each code change: write the list before any run (template `artifacts/mutate84g.py` for protocol/TV/web-diag mutants; `mutate84e3.py` for legal and e2e groups).
5. **PR routine:**
   1. `scan.sh` (a `192.168.1.x` hit from a RELAY/handover line is a home-LAN address: fine);
   2. push while private;
   3. flip public, alone in its call;
   4. wait about 20 s (a bounded `for` loop that reads the visibility), then `gh pr create`;
   5. run `poll.sh <PR>` with `run_in_background` (threshold 11) and **build the next step meanwhile**;
   6. if `media` fails, read its step times first: an ffmpeg install near the cap is the flake, `gh run rerun <run> --failed` once the run is done;
   7. merge on green with `--merge`, alone in its call;
   8. check that no run is in progress or queued;
   9. flip private, alone in its call;
   10. fetch and fast-forward;
   11. tick the step with the PR and CI numbers, plus a progress-log row.

   poll.sh and scan.sh are in `C:/Users/Omarm/.claude/jobs/539445b2/tmp/` (also in `.../jobs/8680664e/tmp/`). Copy them to your job tmp.
6. End as `handover` at a natural stop, or as a mid-step stop at the context check.

## What leg 395 changed (all merged in `6229d4a`, ticked in `ce695c3`)
- **Listings:**
  - `docs/store/listing-fr.md` (Quebec French, the Canada listing) and `listing-es.md` (US Spanish), line for line with listing-en, in the TV's words. Neither says "free", because the app is paid: 85b adds the price, the trial and the 5 TVs to all four.
  - French typography is OQLF: U+00A0 inside « » and before a colon. It was written as `<NBSP>` markers and replaced with `chr(0xA0)` by a python script (the Write tool can't type it).
  - listing-en/-ar: the short description, the language paragraph and "What's new" name the four languages. Their "free" stays for 85b.
- **Store docs:**
  - README: a row for the new listings.
  - `screenshots.md`: four sets.
  - `lg-submission.md`: countries US, **CA**, the GCC; listing languages per country; the first-run choice of four languages; the UI-language row.
  - `samsung-submission.md`: Spanish on the US page; Canada and the GCC after the Partner contract.
- **omar-checklist:**
  - §2's 84h entry: the listings' doubtful words.
  - §3 (counsel): does Quebec want a French store name, and is the French disclaimer right.
- **The report's languages:**
  - `DIAG_LOCALES` (en, ar, fr, es) and `DiagLocale` in the schema-free `packages/protocol/src/telemetry-buckets.ts`, re-exported by diag.ts and index.ts.
  - `diagReportSchema.locale = z.enum(DIAG_LOCALES)`; the worker's `DiagParts.locale: DiagLocale`.
  - The TV's new `reportLocale(lang)` in `apps/tv/src/telemetry/telemetry-events.ts`: the first subtag if it's in the list, else English.
  - Telemetry's events carry no language at all, so the report was the only list. Other two-language lists stay on purpose: the city picker (GeoNames names in en/ar only), tools/engines' walk languages, the track-preference examples.
- **Tests:**
  - diag.test: the four are taken; 'de', 'fr-CA' and 'ES' are refused.
  - protocol.test: the module's pinned export list.
  - telemetry-events.test: 19 tags.
  - `apps/web/test/diag.web.test.ts`: `POST /v1/diag` keeps fr/es/ar reports and refuses 'de' and 'fr-CA' with 400.
- **Docs:** architecture.md §33d2's `diagParts` line.
- **RELAY.md:**
  - the LG bullet (line 28): DONE, plus Omar's answer on adding sources from the phone;
  - 84g's notes and tick;
  - **new step 84ci**;
  - 85b's line now names all four listings.
- **Gitignored:** `artifacts/mutate84g.py` (16 entries: 14 mutants, 2 controls).

## Verified vs not
- **Verified in leg 395:**
  - typecheck, lint;
  - the full unit suite (535 files);
  - `test:web` on apps/web/test/diag.web (12 tests);
  - `build:tv` for both platforms (main.js 480.9 KB Tizen, 468.8 KB webOS, of 500);
  - rights-names 6/6;
  - mutation 14/14 killed, 2 controls survived, each kill by its own check;
  - PR #397's CI, 11/11 (media green on the rerun: ffmpeg 4.5 min, verify:media 10.7 min);
  - the LG: the store build installed and started (screenshot: the player on the last channel, "Connecting..." because the PC's mock is off).
- **Not verified:**
  - the fr/es listings by a native reader (84h);
  - which listing languages LG Seller Lounge and Samsung Seller Office offer per country (check at step 47);
  - Omar's own use of the LG app (he's testing now).
- **Migrations and deploys:** none. DoD stages 3 and 4 are N/A until step 34.

## Gotchas (new ones are in memory too)
- **New in leg 395:**
  - `ares-install.CMD --device tv "<path with spaces>.ipk"` dies in cmd ("'D:\Claude' is not recognized"). Use `pnpm --dir "<wt>" -s device install webos tv`; it installs dist/packages' ipk from the last `build:tv --platform webos --target app` (memory iptv-lg-tv-devmode).
  - `pnpm tv eval --webos …` prints only "fetch failed" until `pnpm tv inspect --webos tv` holds port 9998 (start it in the background, wait for `curl 127.0.0.1:9998/json`). After TaskStop, kill the `ares-inspect` node on 9998 (find it with `netstat -ano | grep :9998`).
  - A new export from `telemetry-buckets.ts` (or `backup-limits.ts`) fails `protocol.test.ts`' "the limits" test, which pins the whole export list (memory iptv-zod-protocol-gotchas).
  - The `media` flake: "Install ffmpeg" (apt) took 17.7 min, so the 30-min cap cut `verify:media`. Read the step times before calling it a flake; 84ci fixes it.
  - **Don't sit idle through CI:** leg 395 waited about 45 min. Build the next step uncommitted meanwhile (memory iptv-relay-overlap-ci, relay-speed-without-cuts).
  - Omar wrote in this leg's tab while it ran in the background: numbered lists worked (AskUserQuestion would be cancelled by the watcher). His answers went into RELAY.md at once.
- **Still true:**
  - Never end a reply on a status line without a tool call (memory relay-leg-never-end-on-status). Waiting for a background command's notice is fine. A leading `sleep N; cmd` in one Bash call is blocked; a bounded `for … sleep 5; done` loop is fine.
  - The `web` CI job takes 18-20 min of its 25-min cap: don't add e2e:web tests without raising the cap.
  - e2e:web specs: run by `-g` regex with no spaces or quotes; `--project=remote` for `/r`. Each web mutant: `build:web`, then one test.
  - Web unit tests: strip React's `<!-- -->` before `test/markup.ts` reads text. Plain `apps/web/test/*.test.ts` files run under the ROOT vitest config; `*.web.test.ts` files under `pnpm test:web <path substring>`.
  - Never use the code's own helper as a test's oracle.
  - ares commands: `tools/tv/node_modules/.bin/ares-*.CMD`; bare `pnpm exec ares-device` fails.
  - Never run prettier. Never `cd` in a Bash call. Patch scripts go in files (Write) and run with `python -I`; commit messages go through `git commit -F`.
  - ESLint refuses a raw U+00A0 in a template literal (use `${NB}`). Never type a backslash-u.
  - Publish-safe: TEST-NET addresses, example.com, no rights-holder names. Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Never stage files while a mutation run has a mutant applied.
  - The full unit suite takes about 90 s. Run it before each commit.
- **Known CI flakes:** media's apt ffmpeg (until 84ci); phone-remote-api.spec.ts:260 and :2194; relay load counts; XX:59 text-fit and reminders; player-media.spec.ts:937; live-preview.spec.ts:235. Wait for the run to end, then `gh run rerun <run> --failed`.

## Working rules
- **Git:**
  - Never call EnterWorktree.
  - Use `git -C "<wt>"` and absolute paths. The session's own folder is the main checkout: don't touch it. Its `.wrangler/` is not ours.
  - Scoped `git add`, then `git diff --cached --name-only`, then rights-names (`pnpm exec vitest run test/rights-names`).
  - The merge and each visibility flip run alone in their Bash call.
  - **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
- **Production:** nothing before step 34.
- **TV:**
  - Mute Lablo after every launch.
  - Never ask Omar to act at a TV.
  - Don't reinstall on his LG unless he asks.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md):
- §1's no-ID question;
- §2's calls;
- §3's counsel, with the fr/es legal drafts and now the Canada listing's name and French disclaimer;
- §4's "Remain Session" (needed for his LG install to last);
- §5's 50 live rooms;
- §6's step-34 migrations and the mail provider;
- 84h's native reviewers, now with the fr/es listings' words.

## Carry-forward reminders for Omar
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **His LG app:**
  - keep Developer Mode's "Remain Session" on;
  - the old test source ("Lablo Test 1 SMPTE", the PC's mock) can be deleted in Settings › Sources;
  - adding from the phone, the phone remote, backup, reports and buying wait for step 34.
- **TV checks still open:**
  - the Samsung halves of 66g, 67e, 68g, 69g, 78j, 81h and 80i;
  - 79f after step 34;
  - step 21's Samsung half, the LG's 2 h soak, 41 and 42.
  - They come after 86 (Omar's order, leg 387).
- **Remaining build, about 6.5 legs:**
  - 84ci (under half a leg);
  - 85a/b/c (3 legs);
  - 86a/b/c (3 legs).
  - Then the TV checks, then Omar's gates (84h, 34, 46, 47). The cap is 500.
- **No secret to rotate.**
