# Lablo IPTV: relay leg 385 opening prompt (written by leg 384, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL) and now French, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-384:** every step up to 84c is merged. 84c (French) is PR #389, merged as `39bc753`.
- **Your step: 84d, the es-US catalog.** Its text is already drafted: leg 384 had three agents write all 1,089 keys during 84c's CI, and every part passed the checker with 0 errors. It is gitignored and not wired. Your job is to wire it, test it, run mutation, write the docs and open the PR, the way 84c did.
- **Read RELAY.md 4679-4686** (84d and its "Drafted in leg 384" note). For the shape of the work, also read **4666-4678** (84c's tick).
- **81h stays unticked** (`[needs TV]`, option C).
- **The Samsung smoke is due this leg (385),** if the TV answers by itself (memory iptv-samsung-tv, iptv-tv-autonomous-muted). If it doesn't answer, skip it and say so.

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md 4666-4686.
2. Memory:
   - **iptv-i18n-on-demand:** the leg-383 and leg-384 paragraphs. They cover which tests move when a language is added, and the drafting kit.
   - **mutation-script-windows:** its leg-384 line: find e2e targets by title, and a `release:check` test.
   - **iptv-repo-public-lablo** and **gh-pr-checks-watch-race:** the PR routine.
3. To see what to touch, use 84c's code commit as the map: `git -C <wt> show --stat efea11c` lists the 30 files. Then `git show efea11c -- <file>` for the ones you change.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty.
   - `log --oneline -3` is `<this handover's commit>`, `27038db` (the 84c tick), `39bc753` (the merge).
   - `origin/main` is `39bc753`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **Put the catalog in:**
   - Copy `artifacts/es-draft/es.ts` to `apps/tv/src/i18n/es.ts`. It exports `CATALOG_DRAFT = true` and `ES: Readonly<Record<MessageKey, string>>`, in en's key order.
   - Then run `pnpm typecheck`: tsc checks every key.
   - To re-check a part: `pnpm --dir <wt> exec tsx artifacts/check-es.ts <en|settings|tail> "<wt>/artifacts/es-draft" <p1|p2|p3>`.
   - To rebuild the file: `python -I -X utf8 artifacts/catalog-kit/assemble_es.py <out>`.
3. **Wire it (84c's list):**
   - `language-files.ts`: add `es: () => import('./es').then((file) => file.ES)`. **Never add it to `language-files.lab.ts`:** the lab stays Arabic alone.
   - `tools/build/src/lazy-files.ts:64`: add `{ file: 'es.js', only: ['apps/tv/src/i18n/es.ts'] }`.
   - `onboarding-state.ts` `LANGUAGES`: add `'es'`.
   - `relay-frames.ts` `RELAY_APP_LANGS`: add `'es'`.
   - `helper-prefs.ts` `relayLang`: keep es.
   - `catalog-gate.ts:15`: add `'apps/tv/src/i18n/es.ts'` to `DRAFTED_CATALOGS`.
   - `CHOOSE_LANGUAGE` and `LANGUAGE_NAMES` already have es.
4. **Tests:**
   - catalogs.test: add a Spanish block modelled on the French one (`catalogs.test.ts:76`). Check keys, arguments, one/many/other plurals, es-US placeholders, typography (¿ ¡ paired, no ASCII `"`, no U+00A0) and words (no tú forms, no "email"). Add counts: `1 canal`, `0 canales`, `1.000.000 de canales`? **Check es-US number grouping on Node's ICU first:** es-US groups with commas.
   - catalog-gate.test, languages.test (es.js loads), and bundle.test's loader pin (`['ar=ar', 'es=es', 'fr=fr']` or the file's order).
   - **Move every three-language expectation to four.** The list is in memory iptv-i18n-on-demand:
     - language, onboarding, gallery and tv-bundle specs;
     - `e2e/onboard.ts`' `toSourceTypes`;
     - the Settings line "English · العربية · Français · Español";
     - the RTL dialog walk;
     - the gallery's button cycle, which becomes en → ar → fr → es.
   - Add an e2e: an `es-US` TV starts in Spanish (like `language.spec.ts:252`).
5. **Before the PR, run locally:**
   - e2e: language, onboarding, gallery, tv-bundle (after `pnpm build:tv`), keyboard, text-fit, and phone-remote-api (`pnpm build:web` first; e2e:web needs the Postgres container `lablo-web-postgres-1`).
   - The full unit suite, typecheck, lint, rights-names after `git add`, and `build:tv`.
   - Watch the sizes: es.js under 200 KB (fr.js is 67.0), main.js under 500 (480.4 on Tizen), the lab 459.0.
6. **Mutation:**
   - Copy `artifacts/mutate84c.py` to `mutate84d.py` and point it at es. Its e2e target uses `line_of(spec, title)`.
   - Keep the text mutants (a missing key, a plural without `many`, `¿` dropped, a space before `?`, a tú form, a renamed argument), the wiring mutants and the build mutant (`b-…`, then `pnpm build:tv` again).
   - Check each kill at its own assertion.
7. **Docs:**
   - ADR-011: a "Spanish" section beside "French" (around its line 104).
   - architecture.md §4 item 12: es.js.
   - omar-checklist §2: 84d's calls (usted, "televisor", "diferido", "Configuración", “ ”) and the doubted words. Both lists are in RELAY 84d's note.
8. **The PR routine** (Working rules), then tick 84d with its log row.
- If the context check comes first, stop at a clean point and write what is left under 84d.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed. It is `origin/main` (`39bc753`) plus:
  - `27038db`: 84c's tick and 84d's note;
  - this handover's commit.
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing running. Nothing in production.
- Gitignored but present:
  - `artifacts/es-draft/`: parts `p1-01..05`, `p2-01..06`, `p3-01..02`, and the assembled `es.ts`;
  - `artifacts/catalog-kit/`: BRIEF-es.md (style and glossary), BRIEF-fr.md, assemble_es.py, assemble_fr.py;
  - `artifacts/check-es.ts` and `check-fr.ts`;
  - `artifacts/mutate84c.py` and its out folder;
  - `dist/` (built from 84c's code);
  - `apps/web/.next` (built from 84c).
- poll.sh and scan.sh: copy them from `C:/Users/Omarm/.claude/jobs/841eec81/tmp/` (or `c6a3373c/tmp/`).
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched. Its `.wrangler/` is untracked and not ours.

## Verified vs not
- **84c, verified and merged:**
  - unit: 533 files, 17,996 passed, 14 skipped; typecheck, lint, rights-names, the scan;
  - e2e: tv-bundle 14/14, keyboard, text-fit 4/4, phone-remote-api 31/31, language + onboarding 15/15, gallery and live-preview 15/15;
  - mutation 32/32;
  - CI: all 10 checks green on the second run.
- **84d's draft, verified:** each part 0 errors in check-es.ts, and terms consistent across parts (100 × "televisor", no "la TV", "informe", "código de copia de seguridad").
- **84d's draft, not verified:** tsc on the assembled file, catalogs.test, and any e2e.
- **No real TV** (option C).
- **Migrations and deploys:** none. Step 34's production migrations wait on Omar. DoD stages 3-4 are N/A until step 34.

## Gotchas (the new ones are in memory too)
- **The gallery's language button names the NEXT language** (`stepLanguage`). Adding a language changes:
  - `e2e/gallery.spec.ts` (dev server);
  - `e2e/tv-bundle.spec.ts` (both bundles);
  - the store build's first-screen titles.
  Leg 383 missed gallery.spec, and CI caught it.
- **A mutation list's `file:line` goes stale** (leg 383's `:251` was a comment by the time it ran, which would be a fake kill). Find e2e targets by title (`line_of`).
- **A release script's wiring needs a test that runs it.** `release:check --no-build` takes about 1 s; catalog-gate.test spawns it.
- **The one-file lab inlines every dynamic import.** A new catalog goes in `language-files.ts` only.
- **JS `\b` treats accented letters as boundaries.** Use `(^|[^\p{L}])…(?![\p{L}])` with the `u` (and `i`) flags.
- **A new CI flake candidate:** `live-preview.spec.ts:235` (en-XA) focus wait. If it repeats, read its trace.
- **Still true:**
  - A Playwright `click()` on a missing key waits 120 s: assert visibility first.
  - Build U+00A0 and other escapes with `chr()` / `String.fromCharCode`, never a backslash-u in Write/Edit.
  - Worker code has no `.split(`, `Map`, `Set`, `new RegExp` or array spread.
  - Never run prettier.
  - Never `cd` in a Bash call (leg 384 slipped once; harmless).
  - Patch scripts go in files (Write), not heredocs.
  - Commit messages go through `git commit -F` with a job-tmp file.
  - The merge and each visibility flip run alone in their Bash call.
- **Known CI flakes:** phone-remote-api.spec.ts:260; XX:59 text-fit and reminders; player-media.spec.ts:937; now live-preview.spec.ts:235. Wait for the run to end, then `gh run rerun <run> --failed`.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, then `git diff --cached --name-only`. Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the branch except a fix for that PR. Building the next step uncommitted is fine (memory iptv-relay-overlap-ci).
- **PR routine:**
  1. Run `scan.sh <wt>` on `origin/main..HEAD`.
  2. Push while the repo is private.
  3. `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`, alone in its call.
  4. Check it says PUBLIC, then `gh pr create`.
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
- **New in leg 384** (§2):
  - the native-review item for French, with the words the agents doubted;
  - 84c's calls: "télé"; the lab carries Arabic alone; Buy's English-payment line.
- **84d's calls** (in RELAY 84d's note; add them to §2 when 84d lands): "usted", "televisor" (masculine), "diferido" for catch-up, "Configuración", “ ”.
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
- **Remaining build, about 12-14 legs:**
  - 84d: 1-2 legs, since its text is drafted;
  - 84e1-84g: about 5-6;
  - 85: 3;
  - 86: 3.

  After that: the 25 held `[needs TV]` checks, then Omar's gates (84h, 34, 46, 47). The cap is 500 (leg 384 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
