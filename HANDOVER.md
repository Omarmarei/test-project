# Lablo IPTV: relay leg 380 opening prompt (written by leg 379, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in Arabic (RTL) and English, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-378:** every step up to 83 is merged (PR #385 = `193b8d3`).
- **Leg 379 (this one):**
  - Refined 84 into 84a1-84f plus 84h: 10 legs, where the estimate was 8.
  - Built and merged **84a1**: PR #386 as `1382d03` (code `c8a1021`), 10/10 checks on the first run. Tick commit `7fc6022`, pushed.
- **Your step: 84a2, the TV's languages as a list** (RELAY.md 4622-4632).
  - Read the refinement first: RELAY.md **4563-4596**, the "What exists" pointers and "Choices Omar can change".
- **81h stays unticked** (`[needs TV]`, option C).
- **The Samsung smoke is due this leg (380)**, under the rules in memory iptv-tv-autonomous-muted and iptv-samsung-tv. Run it only if the TV answers by itself at its last address. Never ask Omar to act. Skip it if the PC is on home Wi-Fi (192.168.1.x), as legs 365 and 375 did.

## What 84a1 built (so you don't re-derive it)
- **core** (`packages/core/src/plural.ts`):
  - `PluralLanguage` is `en | ar | fr | es`, and `pluralLanguage` reads the tag's first subtag, with no regex.
  - fr and es use `one`, `many` and `other`. fr's `one` covers a whole part of 0 or 1; es's is exactly 1. `many` is a whole number of millions.
- **ui** (`packages/ui/src/i18n/format.ts`):
  - `Language` has the same four. `dir` is rtl for Arabic only.
  - French takes fr-CA's formats on every French TV: `1 234,5`, `35 %`, `20 h 05` (U+00A0), h23, `mar. 3 nov.`, `mardi 3 novembre 2026`.
  - Spanish takes es-US's on every Spanish TV: `1,234.5`, `8:05 p.m.`, `mar, 3 de nov`, `martes, 3 de noviembre de 2026`.
  - `SIGNS` holds each language's number signs; `runtime.ts`' `Catalogs` has `fr?` and `es?`.
- **TV** (`apps/tv/src/i18n/index.ts`):
  - `languageTag(language, locale)` and `pickedLocale(tv, picked, country)` serve LiveApp, OnboardingApp's `show` and BackupStartApp's `startLocale`.
  - `switchedTag` and `otherLanguage` are left for the gallery only (`GalleryApp.tsx:94,264`, `catalogs.test.ts:89`).
  - `LanguageFiles` is partial: `loadLanguage('fr')` answers `en` at once.
  - `LOADED` (loaded.ts) has `fr?` and `es?`.
  - `LANGUAGE_NAMES` has `Français` and `Español`.
- **Temporary mappings (fr and es read English):**
  - HelpPage.tsx's `helpTopic` call, until 84e1;
  - helper-prefs.ts' `relayLang`, until 84c widens `RELAY_APP_LANGS`.
- **Tests:**
  - plural.test.ts, format.test.ts and runtime.test.ts;
  - `test/i18n-cldr.test.ts` (fr-CA and es-US against ICU 78.2; `plain()` on both sides);
  - languages.test.ts and helper-prefs.test.ts;
  - e2e `language.spec.ts`' fr-CA test (`fillXtream`, then onboarding's `data-dir`, then `startWatching`).
- **Docs:** ADR-011's "Four languages".

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md **4563-4596** (the refinement), then **4622-4632** (84a2). Don't read the whole file.
2. Memory **iptv-i18n-on-demand**: its leg-379 entry, and the 61d entries on onboarding and backup start.
3. Code for 84a2, by its exports first:
   - `apps/tv/src/onboarding/OnboardingApp.tsx` lines 77-110 (`LanguageScreen`) and 360-390 (`show`/`start`, the `loadLanguage('ar')` calls at 383-384);
   - `apps/tv/src/backup/BackupStartApp.tsx` 110-140;
   - `apps/tv/src/onboarding/onboarding-state.ts:47` (`LANGUAGES`) and 396/427 (focus);
   - `apps/tv/src/settings/LanguageDialog.tsx`;
   - `apps/tv/src/main.tsx:992` (`current()`);
   - `apps/tv/src/gallery/GalleryApp.tsx:94,264`;
   - `e2e/tv-bundle.spec.ts:340-374` (the Arabic TV test that reads `onboarding.chooseLanguage`).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `log --oneline -3` shows the leg-379 handover commit, `7fc6022` and `1382d03`;
   - `origin/main` is `1382d03`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **The Samsung smoke** (due at 380), only if the TV answers by itself.
3. **Build 84a2** as RELAY 4622-4632 says.
   - Onboarding's titles come from a main table like `LANGUAGE_NAMES` (each language's own "Choose your language"), the TV's language first, and no catalog loads for that screen. `onboarding.chooseLanguage` leaves the catalogs.
   - A pick awaits `loadLanguage(picked)` before the next screen.
   - OnboardingApp and BackupStartApp load the TV's language (and "Welcome back" the backup's) instead of always `ar`.
   - `main.tsx:992` reads the page's language among `LANGUAGES`; the gallery steps through `LANGUAGES`.
   - Unit tests with a fake `fr` file and a test list of three languages; e2e in en and ar unchanged; mutation.
4. **The PR routine** (Working rules), then the tick and the log row.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed: `origin/main` (`1382d03`) plus `7fc6022` (the tick) and the leg-379 handover commit.
- Nothing uncommitted, no PR open, the repo PRIVATE, nothing running, nothing in production.
- Gitignored but present:
  - `artifacts/mutate84a1.py` (the newest runner) and `mutate84a1-out/`;
  - `dist/tv` (built from 84a1's code before a comment-only plural change; rebuild before tv-bundle specs);
  - `apps/web/.next` (83c2's).
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched (its `.wrangler/` is untracked and not ours).

## Verified vs not
- **Verified for 84a1:**
  - unit suite 15,782; typecheck; lint; rights-names; the secrets scan;
  - e2e: language, onboarding, backup and tv-bundle;
  - mutation 47/47 (44 unit, 3 e2e; each kill at its own assertion);
  - `build:tv`: main.js 479.3 of 500 (Tizen), settings.js 194.9 of 200, ar.js 83.0;
  - CI 10/10; merged.
- **Not yet:** any real TV (option C); fr and es catalogs (84c and 84d).
- **Migrations and deploys:** none. `PairSession.platform` and `Subscriber` still join step 34's production migrations (Omar's word). DoD stages 3-4 are N/A until step 34.

## Gotchas (the new ones are in memory too)
- **Widening `Language` hides a trap tsc can't see:** "picked === tv.language ? tv : the other language". Always use `pickedLocale` / `languageTag`.
- **French spaces are U+00A0.** The CLDR test applies `plain()` to both sides; format.test.ts pins U+00A0. Build them with `String.fromCharCode(0x00a0)` (memory write-tool-raw-unicode-escapes).
- **fr-CA names differ from bare fr's** (`juill.`): compare with `fr-CA` and `es-US` tags.
- **`addXtreamAndWatch` can't see onboarding's language:** to assert it, use `fillXtream`, check, then `startWatching`.
- **e2e on the dev server** (language.spec, onboarding.spec) needs no rebuild; mutants run in about 16 s with the specs in parallel.
- **TV files import only types from relay-frames:** helper-prefs maps the language itself.
- **Still true:**
  - fake kills: grep the output for `error TS`; the runner matches names by prefix; `.next` and `dist` keep the last mutant;
  - worker code has no `.split(`, `Map`, `Set`, `new RegExp` or array spread;
  - never run prettier;
  - commit messages via `git commit -F` with a job-tmp file;
  - Python patch scripts in job tmp (a heredoc with only ASCII worked this leg, but Write is the rule);
  - the merge and each visibility flip run alone in their Bash call;
  - poll.sh (10 checks): copy it from `C:/Users/Omarm/.claude/jobs/63a1eec7/tmp/`, with scan.sh.
- **Known CI flakes:** phone-remote-api.spec.ts:260; XX:59 text-fit and reminders; player-media.spec.ts:937. Wait for the run to end, then `gh run rerun <run> --failed`.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, then `git diff --cached --name-only`. Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the branch except a fix for that PR. Preparing the tick uncommitted is fine (memory iptv-relay-overlap-ci).
- **PR routine:**
  1. Run `scan.sh` on `origin/main..HEAD`.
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

New in leg 379: choices inside the plan that Omar can change, written under RELAY 84's refinement.
- One set of formats per new language (fr-CA's, es-US's), whatever the TV's region.
- fr-CA times follow CLDR (`20 h 05`; `20:05` if 84f finds the guide too narrow).
- Onboarding's language screen loads no catalog (its titles come from a table).
- A language is offered only once its catalog exists.
- Help and legal text ride each language's file.
- French and Spanish viewers read English for the config's kill message, the city labels and the country names.
- Formal "vous" / "usted"; a review mark that the release build refuses.

Still waiting on Omar:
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
  - 84's 9 legs (84a2-84g);
  - 85, paid-app texts (3);
  - 86, regression and the release build.

  That is about 42 legs, plus 10-15 for the held TV checks. The cap is 500 (leg 379 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
