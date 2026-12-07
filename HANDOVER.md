# Lablo IPTV: relay leg 397 opening prompt (written by leg 396, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-396:** every step up to 84ci is merged and ticked (84h waits on Omar's native reviewers).
- **84ci** (Omar's word in leg 395: the media job's ffmpeg without the slow apt download) went in as **PR #398, merge `b884c3e`**.
  - CI run 47893748100: 12/12 on attempt 2. Attempt 1's only failure was text-fit's XX:59 trap in e2e 3/3 (both large-text runs ended at 19:00:00 UTC on `guide/grid/0`).
  - Ticked in `508495f`, pushed.
  - Media now: the action took 0.1 min and "Install ffmpeg" 0.2 min on a hit ("Need to get 0 B"). Before, it took 0.2-29 min.
- **Main's copy of the ffmpeg cache is NOT filled yet.** A GitHub Actions incident ("Disruption with GitHub Actions", ~19:26 UTC):
  - the merge's push started no `ffmpeg packages` run;
  - a manual dispatch (run 47900720955) stays `queued` with no job, and both cancel calls were refused;
  - it was left. If it ever runs, it fills main's copy (about 1 private minute).
  - So 85a1's first media run may miss once (a fast mirror: ~15 s; a slow one: ~10 min).
- **85a was split in leg 396** into 85a1 (the terms and privacy, four languages) and 85a2 (the consent wording on the TV and the phone). Every fact the texts need was gathered from the code and written under 85a in RELAY.md. No question for Omar came out of it: open points stay counsel's (omar-checklist §3).
- **The repo is PRIVATE** (checked after the flip back at ~19:45 UTC).
- **Samsung smoke:** next due at **leg 400**.
- Omar's LG install (leg 395) is done: don't reinstall unless he asks.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4844-4864:** step 85a, the 85a1/85a2 split and **"The facts, gathered in leg 396"**. Write only those facts; anything else goes to counsel in omar-checklist §3.
2. **For 85a1:**
   - `packages/protocol/src/legal-en.ts` (160 lines: the shape; `terms()` 6 sections, `privacy()` 8 sections; "free of charge" at line 63);
   - `legal-common.ts` (`LegalFacts`, `LEGAL_FACTS`, `RETENTION_DAYS`, `EMAIL_CONFIRM_HOURS`);
   - `legal.test.ts` lines 47-81 (section counts pinned at :78/:80, ≤3 paragraphs, <620 characters per section, the same paragraph counts in every language), :118 (no line shared between languages), :146-204 (contact, retention, email, the must-says), :213-247 (French OQLF, Spanish quotes);
   - then legal-ar.ts, legal-fr.ts, legal-es.ts only for the sections you change.
3. **Constants to quote, never retype:**
   - `packages/protocol/src/licence.ts`: `LICENCE_SEATS_MAX` 5, `SEAT_REMOVALS_MAX` 5, `SEAT_REMOVALS_DAYS` 30;
   - `sync-limits.ts`: `SYNC_KEEP_DAYS` 180;
   - `relay.ts`: `RELAY_ROOM_TTL_MS`, `RELAY_ROOM_IDLE_MS`;
   - `telemetry-buckets.ts`: `FUNNEL_STEPS`;
   - the trial's 42 days is config (`config/config.json` `licence.trialDays`), not a constant. Write "6 weeks" or add a `LAUNCH_TRIAL_DAYS` fact with a test that it equals the committed config.
   - **Mind the import rule:** legal-common.ts imports NOTHING (legal.test.ts:249). Pass the numbers in from where `LEGAL_FACTS` is built only if that rule allows; otherwise copy them into legal-common.ts and pin each copy to its constant in legal.test.ts.
4. **Memory:** iptv-legal-and-web-test-gotchas, iptv-i18n-on-demand (legal-common/-en/-ar/-fr/-es as functions of the facts; a shared constant import from a TV lazy file = a refused shared chunk), write-tool-raw-unicode-escapes, use-write-tool-for-doc-batches, iptv-text-fit-check (only for 85a2), gh-pr-checks-watch-race, iptv-repo-public-lablo, iptv-ci-media-ffmpeg-apt.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows this handover's commit, then `508495f` (84ci's tick), then `b884c3e` (the merge);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
   - Optional: `gh api repos/Omarmarei/Lablo/actions/caches --jq '.actions_caches[] | "\(.key) \(.ref)"'` shows whether main's ffmpeg copy exists (a key on `refs/heads/main`).
2. **85a1, the terms and privacy in all four languages:**
   - **Terms:** new sections for the trial and the licence (two one-time purchases, no auto-renew, 5 TVs on a Lablo code, transfers, at most 5 removals in 30 days, keep the code private) and for refunds (14 days, through the store you bought from or by writing to us). "free of charge" goes.
   - **Privacy:**
     - "In short" no longer says "three optional things";
     - new sections: the licence record (hashes only; no name, email or card; kept while the licence service runs, the period left to counsel), sync across TVs (encrypted with a key from the code, 180 days), the phone remote's relay (end to end, stores nothing, rooms end after 12 h or 10 idle minutes);
     - the funnel steps join the usage reports.
   - **Fitting the counts:** each section has ≤3 paragraphs and fewer than 620 characters. French runs longest: split a section rather than cut facts. Update the pinned counts at legal.test.ts:78/:80, and add one test per new number tied to its constant.
   - **French:** OQLF spacing via `<NBSP>` markers and a python script (`chr(0xA0)`); the Write tool can't type U+00A0. **Spanish:** “ ” quotes and ¿ ¡ pairs.
   - **Keep:** `LEGAL_DRAFT` true; update `LEGAL_UPDATED`.
   - **Check:** the TV's lazy budgets, since settings.js and the language files carry the text: `build:tv` both platforms, settings.js near its limit (memory iptv-tv-bundle-polyfills); then e2e's About pages (grep e2e for `legal`/`about`).
   - **Mutation:** the list first (template `artifacts/mutate84e3.py` for legal groups).
3. **PR routine:**
   1. `scan.sh` (a `192.168.1.x` hit from a RELAY/handover line is the home LAN: fine);
   2. push while private;
   3. flip public, alone in its call;
   4. wait about 20 s with a bounded loop that reads the visibility;
   5. optionally `gh workflow run ffmpeg-debs.yml -R Omarmarei/Lablo --ref main` (fills main's copy, if step 1 showed none);
   6. `gh pr create`;
   7. `poll.sh <PR> 11` with `run_in_background`; the PR shows 11 checks, 12 only if it touches `.github/actions/ffmpeg-debs` or `ffmpeg-debs.yml`;
   8. build 85a2 meanwhile;
   9. merge on green with `--merge`, alone in its call;
   10. **wait for the `ffmpeg packages` push run on main to finish** (about 1 min; it fills main's cache), and check that no run is in progress or queued;
   11. flip private, alone in its call;
   12. fetch and fast-forward;
   13. tick with the PR and CI numbers, plus a progress-log row.

   poll.sh (now takes the check count as `$2`, default 11), scan.sh and steps.sh (`steps.sh <run> [attempt] [job regex]`: step minutes) are in `C:/Users/Omarm/.claude/jobs/f853765f/tmp/`. Copy them to your job tmp.
4. **85a2** (the next leg, or this one if 85a1 merged early): the TV's `onboarding.consentBody` (the device ID also makes the licence ID since step 72a), `consentTrial`, `telemetryNote` (the setup steps) in en/ar/fr/es; the phone's `buy.privacy`, `home.privacy*`, `sub.privacy` (`apps/web/src/phone/catalog*.ts`). Text-fit e2e for the changed onboarding screens.
5. End as `handover` at a natural stop, or as a mid-step stop at the context check.

## What leg 396 changed (merged in `b884c3e`; ticked in `508495f`)
- **`.github/actions/ffmpeg-debs/action.yml`** (composite):
  1. `apt-get update`;
  2. `--print-uris` plan → `$RUNNER_TEMP/ffmpeg-debs.txt` (filename, size, checksum, sorted) → key `ffmpeg-debs-<sha256 16 hex>`;
  3. `actions/cache/restore@v6` (restore-keys `ffmpeg-debs-`) into `~/.cache/ffmpeg-debs`;
  4. the cached files go into `/var/cache/apt/archives`, and `--download-only` fetches what's missing;
  5. the folder keeps exactly the planned files;
  6. `actions/cache/save@v6` at once on any miss (a duplicate key's save is a notice, not a failure).
- **ci.yml's media job:** the action, then "Install ffmpeg" with no update.
- **`.github/workflows/ffmpeg-debs.yml`** ("ffmpeg packages"): push to main (every merge), a PR touching it, and by hand. A PR's cache is scoped to `refs/pull/N/merge`; PRs can read main's only.
- **`test/ci-changes.test.ts`:** a new describe "the media job's ffmpeg (step 84ci)", 3 tests.
- **The mock's runbook** "Validation": how the cache works; "Need to get 0 B" = a hit.
- **RELAY.md:** 84ci's notes and tick; 85a's split and facts; the progress row.
- **Gitignored:** `artifacts/mutate84ci.py` (9 mutants, 1 control).

## Verified vs not
- **Verified:**
  - an ubuntu:24.04 container ran the action's own run blocks: a miss cached 198 files, then the install needed 0 B; a fresh container got a hit, 0 B, same key;
  - mutation 9/9 killed, the control survived;
  - unit 535 files, typecheck, lint, rights-names;
  - CI 12/12. The media hit: 87 files, 0 B, ffmpeg 6.1.1-3ubuntu5, `verify:media` 9.1 min. The ffmpeg-debs job's hit: 0.8 min, 48 s of it `apt-get update`.
- **Not verified:**
  - main's cache fill (the incident);
  - a PR restoring main's copy (the first PR after main has one shows it).
- **Migrations and deploys:** none. DoD stages 3 and 4 are N/A until step 34.

## Gotchas (new ones are in memory too)
- **New in leg 396:**
  - **Cache scope:** a `pull_request` run's cache is readable only by that PR; PRs read main's. CI runs on PRs only, so main's copy comes from `ffmpeg-debs.yml` on push.
  - **During an Actions incident:** a push may start no run, and a dispatch can sit `queued` with no job. `gh run cancel` then says "completed" and `force-cancel` gives 409 "has not been queued yet": it can't be cleared. Check `curl -s https://www.githubstatus.com/api/v2/incidents/unresolved.json`, note it, and flip private anyway.
  - **Never use `printf '...'` in ci.yml:** ci-changes.test.ts collects every `printf '` and expects exactly two.
  - **A poll can stall** on one network blip (it read 0 checks as the run ended). If a poll seems stuck, read `gh pr checks` yourself and TaskStop the old poll.
  - **Text-fit's XX:59 trap hit at 19:00 UTC.** A full `gh run rerun <run>` (not `--failed`) also reruns media, which is how 84ci got its hit run.
- **Still true:**
  - Never end a reply on a status line without a tool call (memory relay-leg-never-end-on-status). Waiting for a background command's notice is fine. A leading `sleep N; cmd` in one Bash call is blocked; a bounded `for … sleep 5; done` loop is fine.
  - The `web` CI job takes 17-20 min of its 25-min cap: don't add e2e:web tests without raising it.
  - Web unit tests: strip React's `<!-- -->` before `test/markup.ts` reads text. `*.web.test.ts` runs under `pnpm test:web <path substring>`. Never use the code's own helper as a test's oracle.
  - Never run prettier. Never `cd` in a Bash call (leg 396 slipped once: harmless, but use `git -C`/`--dir`). Patch scripts go in files (Write) and run with `python -I`; commit messages go through `git commit -F`.
  - ESLint refuses a raw U+00A0 in a template literal (use `${NB}`). Never type a backslash-u.
  - Publish-safe: TEST-NET addresses, example.com, no rights-holder names. Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Never stage while a mutant is applied. The full unit suite takes about 90 s: run it before each commit.
- **Known CI flakes:** phone-remote-api.spec.ts:260 and :2194; relay load counts; XX:59 text-fit and reminders; player-media.spec.ts:937; live-preview.spec.ts:235. Wait for the run to end, then `gh run rerun <run> --failed`. The media apt crawl should be gone; if media is slow again, read the "Need to get" lines first.

## Working rules
- **Git:**
  - Never call EnterWorktree.
  - Use `git -C "<wt>"` and absolute paths. The session's own folder is the main checkout: don't touch it. Its `.wrangler/` is not ours.
  - Scoped `git add`, then `git diff --cached --name-only`, then rights-names (`pnpm exec vitest run test/rights-names`).
  - The merge and each visibility flip run alone in their Bash call.
  - **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
- **Production:** nothing before step 34.
- **TV:** mute Lablo after every launch; never ask Omar to act at a TV; don't reinstall on his LG unless he asks.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md):
- §1's no-ID question;
- §2's calls;
- §3's counsel: ToS and privacy for a paid app, the refund policy, a household's data deletion, the consent line, the fr/es drafts, the Canada listing's name;
- §4's "Remain Session";
- §5's 50 live rooms;
- §6's step-34 migrations and the mail provider;
- 84h's native reviewers.

## Carry-forward reminders for Omar
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **His LG app:**
  - keep Developer Mode's "Remain Session" on;
  - adding from the phone, the phone remote, backup, reports and buying wait for step 34. He types sources on the TV until then (his answer, leg 395).
- **TV checks still open (after 86):**
  - the Samsung halves of 66g, 67e, 68g, 69g, 78j, 81h and 80i;
  - 79f after step 34;
  - step 21's Samsung half, the LG's 2 h soak, 41 and 42.
- **Remaining build, about 6 legs:**
  - 85a1, 85a2, 85b, 85c;
  - 86a/b/c.
  - Then the TV checks, then Omar's gates (84h, 34, 46, 47). The cap is 500.
- **No secret to rotate.**
