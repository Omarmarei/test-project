# Lablo IPTV: relay leg 384 opening prompt (written by leg 383, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in Arabic (RTL) and English, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-382:** every step up to 84b is merged (PR #388 = `7a27e3f`).
- **Leg 383 (this one): 84c is partial.** It is built, green and committed as `efea11c`, but not yet mutated, not fully e2e-checked and not in a PR. The context check fired at 301k.
- **Your step: finish 84c.** Read RELAY.md **4666-4689**: the step, then "Partial, leg 383" with its "Left, in order" list. Read nothing else of step 84 unless a pointer below sends you there.
- **81h stays unticked** (`[needs TV]`, option C).
- **The Samsung smoke** is due at leg 385: the next leg after you, if it answers by itself.

## What 84c built (so you don't re-derive it)
- **`apps/tv/src/i18n/fr.ts`:** 1,089 keys in Quebec French: formal "vous", courriel, NIP, jumeler, téléverser, and the TV is "télé" (feminine) everywhere.
  - OQLF typography: « » with U+00A0 inside, U+00A0 before `:` and `%`, no space before `; ! ?`.
  - Plurals give `one`/`many`/`other`, and `many` uses "de".
  - `export const CATALOG_DRAFT = true;` is the review mark.
  - The file is ordered as en.ts, then en-settings, then licence + remote + viewers, with a comment before each part.
- **Loaders:** `apps/tv/src/i18n/language-files.ts` (`LANGUAGE_FILES`: ar, fr). `index.ts` now calls `createLanguages(LANGUAGE_FILES, LOADED)`.
- **Lablo Lab:** `language-files.lab.ts` (Arabic alone) replaces it in the lab build through `LAB_SWAPS` (`tools/build/src/bundle.ts`; build-tv passes `swaps: target === 'lab' ? STORE_SWAPS.concat(LAB_SWAPS) : STORE_SWAPS`).
  - **Why:** the lab is one file, and fr.js inlined took it to 526.1 of 500 KB. Now it is 459.0.
- **The release gate:** `tools/build/src/catalog-gate.ts` (`DRAFTED_CATALOGS = ['apps/tv/src/i18n/fr.ts']`, `catalogReleaseProblems`, `checkCatalogRelease`), called by `build-tv.ts --release` and `release-check.ts`. 84d adds es.ts to the list.
- **Offered:**
  - `LANGUAGES = ['en','ar','fr']` (`onboarding-state.ts:52`);
  - `RELAY_APP_LANGS` gains fr (`relay-frames.ts:127`);
  - `relayLang` keeps fr (`helper-prefs.ts:26`);
  - `APP_LAZY` has `fr.js`;
  - the Buy screen's "payment screens are in English" line shows for every language but English (`BuyScreens.tsx:126`).
- **Tests:**
  - catalogs.test's French block: keys, arguments, plurals, fr-CA placeholders, typography, no tu/e-mail/PIN, counts.
  - catalog-gate.test.
  - languages.test: fr.js loads; Spanish still answers `en`.
  - bundle.test pins `LAB_SWAPS` and both loader lists, read as text.
  - Two-language expectations moved to three everywhere.
  - e2e:
    - `language.spec.ts:251`: a fr-CA TV starts in French, survives a restart, and goes to English and back.
    - `switchFrom` walks the dialog button by button.
    - `e2e/onboard.ts`' `toSourceTypes` expects focus `languages/2` on a `locale=fr` start.
    - onboarding.spec's titles are three.

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md **4666-4689** (84c and its partial note).
2. `artifacts/mutate84c.py` (gitignored, 170 lines): the list, lines 44-75.
3. Memory: **iptv-i18n-on-demand** (its leg-383 paragraph), **mutation-script-windows**, **iptv-text-fit-check**, **iptv-repo-public-lablo**, **gh-pr-checks-watch-race**.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` shows nothing but gitignored files.
   - `log --oneline -3` is `<this handover's commit>`, `efea11c`, `199a102`.
   - `origin/main` is `7a27e3f`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **e2e not yet run** (`dist/tv` was built from `efea11c`'s code, so tv-bundle can run without a rebuild):
   - `e2e/tv-bundle.spec.ts` (the store copy, with fr.js present);
   - `e2e/keyboard.spec.ts`;
   - `e2e/text-fit.spec.ts`: Settings' language line is now "English · العربية · Français"; check it at Larger text in en and ar;
   - `e2e/phone-remote-api.spec.ts`.
   Fix what breaks.
3. **Fix the mutation list before running it** (`artifacts/mutate84c.py`):
   - **Both controls' pattern is gone:** `' * The app\'s: ar.js and fr.js'` no longer exists, because index.ts's comment is now `/** The app's: ar.js and fr.js (./language-files.ts; the lab's has Arabic alone). */`. Point both controls at a comment in `language-files.ts`.
   - **`u-i01`, `u-i02`, `e-i01` target `FILE_LINE` in index.ts, but the loaders moved.** Retarget them to `language-files.ts`' `  fr: () => import('./fr').then((file) => file.FR),` line (delete it; make it `import('./ar')…file.AR`).
   - **Add fr.ts text mutants:**
     - a missing key: delete one line;
     - `gallery.channelCount` without its `many {# de chaînes} ` branch;
     - one `«` + U+00A0 made `« ` (build U+00A0 as `NB = chr(0xA0)`, already defined);
     - a space before a `?`;
     - "vous" made "tu";
     - an argument renamed (`{name}` → `{nom}` in one line).
   - **Add a `LAB_SWAPS` mutant** (an empty list: bundle.test kills it) and a `language-files.lab.ts` one (add fr: bundle.test's loader pin).
   - Then run `python -I -X utf8 artifacts/mutate84c.py patterns`, then `run` in foreground pages of about 8 (memory mutation-script-windows). The u group takes about 40 s a mutant, the e group about 60 s.
   - Check each kill at its own assertion.
4. **Docs:**
   - ADR-011: French offered, fr.js, the gate, `LAB_SWAPS`.
   - `docs/architecture.md`'s lazy-files lines.
   - `docs/omar-checklist.md` 84h: the French review, plus the words the agents doubted:
     - coupon (voucher), "téléphone de confiance" (helper), "points de reprise", "Grand Nord", soutien (support), DIRECT (badge), `S{season} É{episode}`;
     - "Désactivée(s)" for Off, Ramadan capitalized, "Hanafite" and the schools' spellings.
5. **Gates:** full unit suite, typecheck, lint, rights-names after `git add`, `scan.sh`, `pnpm build:tv` sizes (fr.js 67.0 of 200 KB, main.js 480.4 of 500 Tizen, lab 459.0).
6. **The PR routine** (Working rules) for `efea11c` plus your commits, then tick 84c with its log row.
- If the context check comes before the PR, stop at a clean point again and write what is left under 84c.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed. It is `origin/main` (`7a27e3f`) plus:
  - `1b63497` (the 84b tick);
  - `199a102` (leg 382's handover);
  - `efea11c` (84c's code);
  - this leg's handover commit (the progress row and this file).
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing running. Nothing in production.
- Gitignored but present:
  - `artifacts/mutate84c.py` (needs the fixes above);
  - `artifacts/check-fr.ts`: the per-part checker. Usage: `pnpm --dir <wt> exec tsx artifacts/check-fr.ts <en|settings|tail> <dir> <prefix>`. Reuse it for es: copy it to `check-es.ts`, with es's plural branches `one many other` and its own style checks;
  - `artifacts/mutate84b.py` and earlier;
  - `dist/tv` (built from `efea11c`'s code);
  - `apps/web/.next`.
- **The drafting kit for 84d** is in leg 383's job tmp: `C:/Users/Omarm/.claude/jobs/34def309/tmp/fr/BRIEF.md` (the brief and glossary) and `assemble_fr.py` (the assembly).
  - The job's tmp may be cleaned when its job is deleted. If it is gone, the brief's content is summarized in memory iptv-i18n-on-demand.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched. Its `.wrangler/` is untracked and not ours.

## Verified vs not
- **84c, verified:**
  - full unit suite (18,008 passed, 14 skipped; run before the lab swap; the i18n and tools/build tests were run again after it);
  - typecheck; lint; rights-names;
  - e2e:
    - language + onboarding 15/15;
    - backup, backup-code, backup-settings, config-gate, telemetry, licence-paymentwall 37/37;
  - build:tv: every budget ok, the lab included.
- **84c, not verified yet:**
  - e2e: tv-bundle, keyboard, text-fit, phone-remote-api;
  - mutation; the scan; CI.
- **No real TV** (option C).
- **Migrations and deploys:** none. `PairSession.platform` and `Subscriber` still join step 34's production migrations (Omar's word). DoD stages 3-4 are N/A until step 34.

## Gotchas (the new ones are in memory too)
- **The one-file lab inlines every dynamic import.** A new lazy catalog belongs in `language-files.ts` only, and the lab's stand-in keeps Arabic alone.
- **JS `\b` counts accented letters as boundaries,** so `\btes\b` matches inside "êtes". catalogs.test uses `(^|[^\p{L}])…(?![\p{L}])` with the `u` flag.
- **A third language changes keyboard paths:**
  - In the RTL dialog, LEFT from Arabic now reaches French.
  - An e2e that pressed LEFT at the end of the list now moves.
  - `toSourceTypes` picks the start focus by the locale.
- **Agents drifted on terminology,** "télé" vs "téléviseur" with gender errors. For es, put the device's word and its gender in the glossary.
- **Still true:**
  - Check each kill at its own test and assertion.
  - A Playwright `click()` on a missing key waits 120 s: assert visibility first.
  - A preload's mutant survives on the dev server unless the file comes late.
  - French spaces are U+00A0: build them with `String.fromCharCode(0x00a0)` / `chr(0xA0)`, never a backslash-u escape in Write/Edit.
  - Worker code has no `.split(`, `Map`, `Set`, `new RegExp` or array spread.
  - Never run prettier.
  - Never `cd` in a Bash call: use `--dir` and absolute paths. (Leg 383 slipped twice; the shell's directory moved.)
  - Patch scripts go in files (Write), not heredocs.
  - Commit messages via `git commit -F` with a job-tmp file.
  - The merge and each visibility flip run alone in their Bash call.
  - poll.sh (10 checks) and scan.sh: copy them from `C:/Users/Omarm/.claude/jobs/c6a3373c/tmp/` (or `f332ca84/tmp/`).
- **Known CI flakes:** phone-remote-api.spec.ts:260; XX:59 text-fit and reminders; player-media.spec.ts:937. Wait for the run to end, then `gh run rerun <run> --failed`.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, then `git diff --cached --name-only`. Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the branch except a fix for that PR. Building the next step uncommitted is fine (memory iptv-relay-overlap-ci).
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
- **From leg 383 (calls, reversible):**
  - The TV is "télé" in French (shorter than "téléviseur").
  - Lablo Lab carries Arabic alone (`LAB_SWAPS`), not every catalog.
  - The payment-English line shows for every non-English language (Paymentwall's screens are English only).
- **Choices inside the plan that Omar can change** are written under RELAY 84's refinement (RELAY.md 4589-4597): formats, the titles' table, languages offered only with their catalog, help and legal text per language, formal "vous"/"usted".
- **Earlier calls:**
  - Leg 382: the accents page sits behind an "àé" key.
  - Leg 381: the audio fallback keeps Arabic last.
  - Leg 380: a cross-language pick waits for its file.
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
  - the rest of 84c (one leg);
  - 84d-84g (about 6 legs; 84d may take two);
  - 85, paid-app texts (3);
  - 86, regression and the release build.

  That is about 40 legs, plus 10-15 for the held TV checks. The cap is 500 (leg 383 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
