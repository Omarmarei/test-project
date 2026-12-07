# Lablo IPTV: relay leg 387 opening prompt (written by leg 386, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-386:** every step up to 84d is merged, plus 84e1's help half.
  - 84e1's help half is PR #391, merged as `e923f2b` (code `9d7f2b5`). CI was 10/10 on the first run.
  - RELAY's note is commit `e9e1031`.
- **Your step: 84e1's legal half.** Move legal.ts's en/ar docs and chrome out of settings.js into each language's file, as leg 386 did for help.
  - settings.js is now 187.4 of 200 KB and should drop about 20 KB more.
  - Then tick 84e1. It probably fits one leg.
- **81h stays unticked** (`[needs TV]`, option C).
- **Samsung smoke:** the last one was leg 385 (skipped, the TV silent). The next is due at leg 390.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md:**
   - 4692-4713: 84e1. Read "Help half done in leg 386" and, most of all, **"Left for the legal half"**, items 0-5. Item 0 is a design that leaves the web untouched.
   - 4594: the choice "Help and legal text ride each language's own file".
2. **The help half's code, the pattern to copy:**
   - `apps/tv/src/i18n/language-files.ts`: `withHelp`, the one-line loaders.
   - `apps/tv/src/i18n/loaded.ts`: the `HELP` store, at the end.
   - main.tsx: grep `HELP.en`.
   - `test/vitest-setup.ts`.
   - `git -C <wt> show --stat 9d7f2b5` shows the files that pattern touched.
3. **Legal:**
   - `packages/protocol/src/legal.ts`: 1-80 for the types and constants. Then the texts: `EN_TERMS` at :82 through `AR_CHROME`, and `LEGAL_DOCS`/`legalDoc` at :350-360.
   - `packages/protocol/package.json:13` (the `./legal` export).
   - `eslint.config.js:386` (protocol's allow-list: `src/legal.ts`).
   - `tools/build/src/legal-gate.ts`, plus its test.
   - `tools/build/src/lazy-files.ts`: `LEGAL_MODULE` and `APP_LAZY`.
   - The TV's readers: `apps/tv/src/settings/AboutPage.tsx:4-5` and `about-page.ts:4-5`.
4. **Memory:**
   - **iptv-i18n-on-demand:** the leg 386 paragraph.
   - **iptv-legal-and-web-test-gotchas:** legal.ts is import-free; `--release` refuses the draft; a new protocol subpath needs exports and the eslint allow-list.
   - **iptv-zod-protocol-gotchas:** new modules stay out of the protocol index.
   - **mutation-script-windows.**

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty.
   - `log --oneline -3` is `<this handover's commit>`, `e9e1031`, `e923f2b`.
   - `origin/main` is `e923f2b`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **Split legal.ts** as RELAY 84e1 item 0 says:
   - `legal-common.ts`: import-free; the types and constants, `LEGAL_DRAFT` included.
   - `legal-en.ts` and `legal-ar.ts`: docs and chrome, type imports only.
   - `legal.ts`: re-exports the common part and assembles `LEGAL_DOCS`, `LEGAL_CHROME` and `legalDoc`, so the web's imports don't change.
   - Add the subpath exports and the eslint allow-list entries.
   - `legal-gate.ts` reads `LEGAL_DRAFT` from wherever it now lives.
3. **On the TV:**
   - A `LEGAL` store beside `HELP`. English legal rides en-settings.js (re-export; main's settings loader sets it). Arabic rides ar.ts, through `withHelp` (rename it if it keeps both).
   - AboutPage reads the page's language, with English for fr and es until 84e3.
   - `APP_LAZY`: legal-en.ts in en-settings.js, legal-ar.ts in ar.js, legal-common.ts wherever its importers put it. Update `LEGAL_MODULE`'s rule and lazy-files.test.
   - The lab's loader stays catalog-only, unless the lab shows legal (check it).
4. **Checks:**
   - `build:tv`: settings.js shrinks; budgets are main 500, lazy 200.
   - The full unit suite, typecheck, lint, rights-names after `git add`.
   - e2e: About (`e2e/about*.spec.ts`; grep it), help, tv-bundle (add a legal line per file, like the help one), language.
   - `pnpm build:web`, then e2e:web's legal, home, buy and subscribe pages. They need the Postgres container `lablo-web-postgres-1`.
5. **Mutation** (copy `artifacts/mutate84e1.py`'s runner), then docs (ADR-011's "Help by language" section grows, omar-checklist §2), then the PR routine, then tick 84e1.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. It is `origin/main` (`e923f2b`) plus:
  - `e9e1031`: RELAY's note, the legal half's plan;
  - this handover's commit.

  Both are pushed by the handover.
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing running. Nothing in production.
- Gitignored but present:
  - `artifacts/mutate84e1.py` and `artifacts/mutate84e1-out/`;
  - `artifacts/help-draft/` (now wired);
  - `artifacts/catalog-kit/` and `artifacts/es-draft/` (the fr/es style briefs and glossaries, for any new fr/es text);
  - `dist/` (built from `9d7f2b5`'s code);
  - `apps/web/.next` (built from 84d: rebuild before e2e:web).
- poll.sh and scan.sh: copy them from `C:/Users/Omarm/.claude/jobs/f27e7b20/tmp/`.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched. Its `.wrangler/` is untracked and not ours.

## Verified vs not
- **84e1's help half, verified and merged:**
  - unit: 533 files, 20,186 passed, 14 skipped; typecheck, lint, rights-names, the scan;
  - e2e: help in en-US, ar-SA, fr-CA, es-US and en-XA (each page's title in its language, every page inside the safe area), plus tv-bundle (each help line in its own file alone) and language: 24/24;
  - mutation: 21/21;
  - CI on PR #391: 10/10 on the first run.
- **Sizes (Tizen):**
  - settings.js: 194.9 → 187.4 of 200 KB;
  - en-settings.js 28.7, ar.js 87.4, fr.js 71.1, es.js 69.5;
  - main.js 480.6 (webOS 468.5); the lab 459.0.
- **Not verified:** fr and es help at Larger text (text-fit walks en and ar only; 84f's job). No real TV (option C).
- **Migrations and deploys:** none. Step 34's production migrations wait on Omar. DoD stages 3-4 are N/A until step 34.

## Gotchas (the new ones are in memory too)
- **A module that two lazy files both import becomes a new shared chunk,** and the build's lazy-files check fails. legal-en.ts and legal-ar.ts may import only types, or modules main already holds.
- **bundle.test reads `LANGUAGE_FILES`' loaders as text:** keep each loader on one line, and put its body in a helper.
- **Rollup drops a dynamic import's unused re-exports.** That is how the lab keeps ar.ts's help out: its loader reads only `file.AR`.
- **ESLint's no-irregular-whitespace refuses a raw U+00A0 inside a template literal.** Plain strings may carry it raw. help-fr.ts uses `${NB}`.
- **Mutation:** a hard-coded word equal to the catalog's ("Sources") beat a check that used real names. Use marker names, and count each mark.
- **The scan flags `192.168.1.x`** from RELAY's Samsung-smoke lines. It already appears 44 times on main (RFC 1918), and earlier scans accepted it.
- **Still true:**
  - All four languages are offered: tests use `'de'` as a language not offered.
  - apps/web's tests list the app languages by hand.
  - es-US groups digits with commas (0 is plural); fr-CA uses U+00A0 (0 is singular).
  - Never type a backslash-u into new text: build such characters with `chr()` or `String.fromCharCode`.
  - The one-file lab inlines every dynamic import.
  - A Playwright `click()` on a missing key waits 120 s.
  - Worker code has no `.split(`, `Map`, `Set`, `new RegExp` or array spread. Settings and help code: no regex, no `.split(`, no spread.
  - Never run prettier. Never `cd` in a Bash call.
  - Patch scripts go in files (Write). Commit messages go through `git commit -F` with a job-tmp file.
  - The merge and each visibility flip run alone in their Bash call.
- **Known CI flakes:** phone-remote-api.spec.ts:260; XX:59 text-fit and reminders; player-media.spec.ts:937; live-preview.spec.ts:235. Wait for the run to end, then `gh run rerun <run> --failed`.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, then `git diff --cached --name-only`. Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the branch except a fix for that PR. Drafting the next step uncommitted is fine (memory iptv-relay-overlap-ci).
- **PR routine:**
  1. Run `scan.sh <wt>`.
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
- **New in leg 386** (§2):
  - the help drafts' doubted words, French and Spanish, under "Native reviewers";
  - 84e1's calls: help rides each language's file; the lab carries no help.
- **Still waiting on Omar:**
  - §1's no-ID question;
  - §2's calls (84c, 84d, 84e1);
  - §3's privacy line and counsel (also the legal text in French and Spanish, 84e3);
  - §5's 50 live rooms per address;
  - §6's step-34 migrations and the mail provider;
  - 84h's native reviewers.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including a mail provider.
- **Remaining build, about 10-12 legs:**
  - 84e1's legal half: 1;
  - 84e2: 2;
  - 84e3-84g: about 2-3;
  - 85: 3;
  - 86: 3.

  After that: the 25 held `[needs TV]` checks, then Omar's gates (84h, 34, 46, 47). The cap is 500 (leg 386 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
