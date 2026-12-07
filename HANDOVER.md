# Lablo IPTV: relay leg 381 opening prompt (written by leg 380, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in Arabic (RTL) and English, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-379:** every step up to 84a1 is merged (PR #386 = `1382d03`).
- **Leg 380 (this one): 84a2 built, partial** (stopped at the context check).
  - Code commit `b7a80af`, plan note `913ca54`, both pushed to `relay/iptv-20261101-214120`. **No PR yet.**
  - Unit mutation 32/32 done. **Left:** the e2e mutants (14), the PR routine, the tick.
- **Your step: finish 84a2** (RELAY.md **4622-4643**: the step, then "Partial in leg 380" and "Left, in order"). Then, if the leg is still light, 84b (RELAY.md 4644 on).
- **81h stays unticked** (`[needs TV]`, option C).
- **The Samsung smoke** is next due at leg 385. Leg 380 skipped it: the PC was on home Wi-Fi (192.168.1.x) and the TV was silent.

## What 84a2 built (so you don't re-derive it)
- **Titles:** `CHOOSE_LANGUAGE` in `apps/tv/src/i18n/index.ts` (en, ar, fr, es), beside `LANGUAGE_NAMES`.
  - `titleLanguages(tv, offered)` in onboarding-state.ts orders them: the TV's language first when it is offered.
  - Every title has `translate="no"`; e2e's en-XA "untranslated" check needs it.
  - `onboarding.chooseLanguage` left en.ts and ar.ts.
  - `LanguageView` (OnboardingApp.tsx) is the hook-free screen; `LanguageScreen` wraps it.
- **`createOnboarding`** takes:
  - `offered` (default `LANGUAGES`); `Onboarding.offered` exposes it;
  - `catalogs` (a `Languages`): a pick whose file isn't in waits for `load` before the disclaimer. A `picks` counter, `nav.top === home` and `disposed` drop a stale pick.
  - main passes `CATALOGS = { has: hasLanguage, load: loadLanguage }` (main.tsx, next to `lookingUp`).
- **OnboardingApp `begin`** loads the TV's language and a saved pick (`Promise.all`), then `start`. `tv` (a `Language` signal) replaces `device`.
- **Backup:**
  - `createBackupStart` takes `catalogs`; `welcomeOr` waits for `load(shown)` when the file isn't in.
  - BackupStartApp's `keep` loads the TV's language.
  - main: `startRestored` preloads the profile's language (`backupStart`'s 4th argument, `ready`), and `backupStart` passes `{ ...options, catalogs: CATALOGS }`.
- **Settings:** `current()` is `offeredLanguage(normalizeLang(document.documentElement.lang))`.
- **Gallery:** `stepLanguage(from, steps, LANGUAGES)` plus `languageTag`; it loads every offered language. `otherLanguage` and `switchedTag` are gone.
- **Tests:**
  - onboarding-state.test.ts: "the languages as a list (RELAY step 84a2)", with `frenchFile()` and `THREE`;
  - language-view.test.ts (new);
  - backup-start.test.ts: "Welcome back in a language whose file isn't in", with `arabicFile()`;
  - catalogs.test.ts: `stepLanguage` and `CHOOSE_LANGUAGE`;
  - e2e: backup.spec's `ar-on-en` case; backup-settings' screen recorder (`__startScreens` = `['welcome/ar']`); onboarding's titles order, and its relaunch test now uses `go` per screen; tv-bundle's Arabic TV keeps both titles when ar.js is missing.
- **Docs:** ADR-011 "The languages as a list"; architecture.md's gallery note.

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md **4622-4643** only.
2. Memory **iptv-i18n-on-demand**, its leg-380 entry.
3. `artifacts/mutate84a2.py` (gitignored, in the worktree): the e group's lines (`# e: the e2e on the dev server`).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` shows nothing but gitignored files;
   - `log --oneline -3` is `913ca54`, `b7a80af`, `4d1c333`;
   - `origin/main` is `1382d03`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **The e mutants:** `python -I -X utf8 artifacts/mutate84a2.py run control-e e-`.
   - That is 15 runs (with the control), about 40 s each on the dev server. Run them in two foreground calls of about 8.
   - Pipe the output through `sed -E "s/\['FAIL[^]]*\]//"` to keep it short.
   - Check each kill at its own assertion: read `artifacts/mutate84a2-out/<name>.txt`, and grep it for `error TS` (a fake kill).
   - Expected kills:
     - e-i01 and e-o09: onboarding's titles order;
     - e-o07: the ar-SA walk;
     - e-o08: the relaunch;
     - e-m01: language.spec's dialog focus;
     - e-m02 and e-m04: backup-settings' recorder;
     - e-m03 and e-a01: backup.spec `ar-on-en` / ar;
     - e-m05: onboarding's live switch;
     - e-g01 to e-g04: gallery.spec.
   - A survivor is a test gap: close it, or write down why it is equivalent.
3. **The full unit suite**, then **the PR routine** (Working rules). Use the PR body draft in `C:/Users/Omarm/.claude/jobs/42fc51aa/tmp/pr-body.md`, if it still exists; otherwise write one from RELAY's partial note.
4. **Tick 84a2:** replace "Partial in leg 380" and "Left" with a "Done in leg 381" note (mutation totals, PR, merge commit), and add the log row.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed. It is `origin/main` (`1382d03`) plus:
  - `7fc6022` (84a1's tick);
  - `4d1c333` (leg 379's handover);
  - `b7a80af` (84a2's code);
  - `913ca54` (the partial note);
  - this leg's handover commit.
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing running. Nothing in production.
- Gitignored but present:
  - `artifacts/mutate84a2.py` and `mutate84a2-out/` (the unit group's 32 outputs);
  - `artifacts/mutate84a1.py`;
  - `dist/tv`: built from `b7a80af`'s code, so the tv-bundle specs can run without a rebuild;
  - `apps/web/.next` (83c2's).
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched. Its `.wrangler/` is untracked and not ours.

## Verified vs not
- **Verified for 84a2:**
  - unit 15,795; typecheck; lint; rights-names;
  - e2e: onboarding, language, gallery, tv-bundle, backup, backup-code, backup-settings, backup-logins, backup-logins-xa, telemetry, settings-loading;
  - `verify:engines` 13/13 on Chromium 68;
  - `build:tv` sizes: main.js 479.8 of 500 KB (Tizen), settings.js 194.9 of 200, ar.js 82.9;
  - unit mutation 32/32, each kill at its own assertion.
- **Not yet:** the e2e mutants, the secrets scan, CI, the merge. No real TV (option C).
- **Migrations and deploys:** none. `PairSession.platform` and `Subscriber` still join step 34's production migrations (Omar's word). DoD stages 3-4 are N/A until step 34.

## Gotchas (the new ones are in memory too)
- **A cross-language pick is asynchronous now.** On an en-US TV, `press('RIGHT', 'OK', 'OK')` ends on the disclaimer, not on consent. Wait per screen with `remote.go`.
- **New onboarding titles must be `translate="no"`**, or the en-XA check flags them.
- **`startPoint` reads only `LANGUAGES`:** a test profile in `fr` reads `null`. Backup tests use `ar` with a fake file.
- **`createLanguages(files, loaded, timers)` in tests:** pass `{ set: () => 0, clear: () => undefined }` as timers, and a fresh `{ en: ENGLISH }` as loaded.
- **Never `cd` in a Bash call:** this leg's `cd` moved the session's cwd into the worktree. Use `--dir` and absolute paths.
- **Still true:**
  - Widening `Language`: always use `pickedLocale` / `languageTag`, never "the other language".
  - French spaces are U+00A0; build them with `String.fromCharCode(0x00a0)`.
  - Fake kills: grep the output for `error TS`. The runner matches names by prefix.
  - `.next` and `dist` keep the last mutant.
  - Worker code has no `.split(`, `Map`, `Set`, `new RegExp` or array spread.
  - Never run prettier.
  - Commit messages via `git commit -F` with a job-tmp file. Python patch scripts go in job tmp.
  - The merge and each visibility flip run alone in their Bash call.
  - poll.sh (10 checks) and scan.sh: copy them from `C:/Users/Omarm/.claude/jobs/63a1eec7/tmp/`.
- **Known CI flakes:** phone-remote-api.spec.ts:260; XX:59 text-fit and reminders; player-media.spec.ts:937. Wait for the run to end, then `gh run rerun <run> --failed`.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, then `git diff --cached --name-only`. Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the branch except a fix for that PR. Preparing the tick uncommitted is fine (memory iptv-relay-overlap-ci).
- **PR routine:**
  1. Run `scan.sh <wt>` on `origin/main..HEAD`.
  2. Push while the repo is private.
  3. `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`, alone in its call.
  4. Check it says PUBLIC (write the PR body meanwhile), then `gh pr create`.
  5. Run `poll.sh <n>` in the background.
  6. On green, `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
  7. Confirm no run is in progress or queued.
  8. Flip private, alone in its call.
  9. Fetch, fast-forward to the merge commit, then make the tick commit.
- **Publish-safe repo:**
  - no secrets or personal data;
  - test addresses on `example.com` / `.example` only;
  - IP addresses only TEST-NET, 2001:db8:: and the e2e's 10.x blocks (next free 10.237);
  - no rights-holder names;
  - never call Paymentwall's, Cloudflare's or a real mail provider's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md).
- Choices inside the plan that Omar can change are written under RELAY 84's refinement (RELAY.md 4590-4596):
  - fr-CA's and es-US's formats on every French or Spanish TV;
  - the titles' table;
  - a language offered only once its catalog exists;
  - help and legal text riding each language's file;
  - formal "vous" / "usted".
- **New this leg:** an English TV's viewer who picks Arabic waits for ar.js before the disclaimer, and an OK pressed meanwhile picks Arabic again. This is ADR-011's consequence; Omar can ask for a spinner.
- **Still waiting on Omar:**
  - §1's no-ID question;
  - §2's calls;
  - §3's privacy line and counsel (now also legal text in French and Spanish, 84e3);
  - §5's 50 live rooms per address;
  - §6's step-34 migrations and the mail provider;
  - 84h's native reviewers.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including a mail provider.
- **Remaining build:**
  - the rest of 84a2;
  - 84's 8 more legs (84b-84g);
  - 85, paid-app texts (3);
  - 86, regression and the release build.

  That is about 41 legs, plus 10-15 for the held TV checks. The cap is 500 (leg 380 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
