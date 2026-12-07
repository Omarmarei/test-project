# Lablo IPTV: relay leg 386 opening prompt (written by leg 385, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-385:** every step up to 84d is merged. 84d (Spanish) is PR #390, merged as `9b6a47b` (code `07ac60d`, tick `bded602`). All four languages are offered now.
- **Your step: 84e1, the TV's help and legal text by language.** It moves help-text.ts's `english`/`arabic` and legal.ts's en/ar text out of settings.js (194.9 of 200 KB) into each language's own file, then wires French and Spanish help.
  - **The French and Spanish help is already drafted.** During 84d's CI, two agents wrote `french(n)` and `spanish(n)` into the gitignored `artifacts/help-draft/` (`help-fr.ts.txt`, `help-es.ts.txt`). Each matches `english(n)`'s shape: 7 topics, 36 blocks, interpolations intact, no straight quotes. The note under 84e1 has the details and the doubted words.
  - **Size it:** 84e1 is probably 2 legs. A sensible split is help first (help-<lang>.ts, the drafts wired, About/Help e2e), then legal (legal-<lang>.ts, subpath exports, the web's imports, `LEGAL_MODULE`). If the context check comes mid-step, commit what's green and write what's left under 84e1.
- **81h stays unticked** (`[needs TV]`, option C).
- **The Samsung smoke ran this leg (385) and was skipped:** the TV was silent. The next one is due at leg 390.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md:**
   - 4595: the choice "Help and legal text ride each language's own file".
   - 4581: settings.js's measured sizes.
   - 4692-4702: 84e1 and its "Drafted in leg 385" note.
   - For the shape of a language-file change, 4679-4691 (84d's tick).
2. **Code:**
   - `apps/tv/src/settings/help-text.ts`: 1-60 for the types, then `helpTopic` at :229.
   - `packages/protocol/src/legal.ts`: `LegalLang` at :17, and grep `LEGAL_DRAFT`.
   - `apps/tv/src/i18n/language-files.ts`, `loaded.ts` (`LOADED`), and `index.ts` (`createLanguages`, `LanguageFiles`).
   - `tools/build/src/lazy-files.ts`: `LEGAL_MODULE` and `APP_LAZY`.
   - `tools/build/src/legal-gate.ts`.
   - Grep for callers of `helpTopic` and the legal docs: HelpPage.tsx, AboutPage.tsx:20, and the web's legal pages.
3. **Memory:**
   - **iptv-i18n-on-demand:** the leg 383-385 paragraphs.
   - **iptv-legal-and-web-test-gotchas:** legal.ts is import-free; `--release` refuses the draft; a new protocol subpath needs exports and the eslint allow-list.
   - **iptv-zod-protocol-gotchas:** new schema modules stay out of the index.
   - **iptv-store-build-test-copy:** lazy files and `APP_LAZY`.
   - **mutation-script-windows:** find e2e targets by title.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty.
   - `log --oneline -3` is `<this handover's commit>`, `bded602` (the 84d tick), `9b6a47b` (the merge).
   - `origin/main` is `9b6a47b`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **Plan 84e1 from the choice at RELAY 4595:**
   - English help and legal go in en-settings.js; ar, fr and es go in ar.js, fr.js and es.js.
   - `loadLanguage` brings them in, and `LOADED` keeps them per language.
   - settings.js should lose about 33 KB; ar.js grows by about 19 KB.
   - Write the plan into RELAY under 84e1 before coding if it differs from the text there.
3. **Help first:**
   - `apps/tv/src/i18n/help-<lang>.ts`.
   - Wire the drafts. French types `<NBSP>` for U+00A0: write it with `chr(0xA0)` in a Write-ed Python script, never a backslash-u.
   - `helpTopic` takes all four languages.
   - Units for fr and es; e2e for en and ar.
4. **Then legal:**
   - Move each language's docs and chrome to `packages/protocol/src/legal-<lang>.ts`, with subpath exports and the eslint allow-list.
   - The web imports all of them; `legal-gate.ts` still reads `LEGAL_DRAFT` from legal.ts.
5. **Checks:**
   - `build:tv`: settings.js shrinks; budgets are main 500, lazy 200.
   - The full unit suite, typecheck, lint, rights-names after `git add`.
   - e2e: About, Help and legal, plus tv-bundle after `build:tv`.
   - e2e:web's legal pages, after `pnpm build:web`; it needs the Postgres container `lablo-web-postgres-1`.
6. **Mutation, docs, the PR routine, then tick.**

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. It is `origin/main` (`9b6a47b`) plus:
  - `bded602`: the 84d tick and 84e1's note;
  - this handover's commit.

  Both are pushed by the handover.
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing running. Nothing in production.
- Gitignored but present:
  - `artifacts/help-draft/` (the two help drafts);
  - `artifacts/es-draft/` and `artifacts/catalog-kit/` (the BRIEF-fr/es style guides and glossaries, useful for any new fr/es text);
  - `artifacts/check-es.ts`, `check-fr.ts` and `probe-es.ts`;
  - `artifacts/mutate84d.py` and its out folder;
  - `dist/` (built from 84d's code);
  - `apps/web/.next` (built from 84d).
- poll.sh and scan.sh: copy them from `C:/Users/Omarm/.claude/jobs/b90ff1a1/tmp/`.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched. Its `.wrangler/` is untracked and not ours.

## Verified vs not
- **84d, verified and merged:**
  - unit: 533 files, 20,180 passed, 14 skipped; typecheck, lint, rights-names, the scan;
  - e2e: language + onboarding + gallery 26/26, tv-bundle + keyboard + text-fit 21/21, phone-remote-api 31/31;
  - mutation 27/27;
  - CI: all 10 checks green on the first run.
- **The help drafts:** only their shape was checked (topics, block counts and kinds, interpolations, quotes). Not yet: tsc, the help tests, text fit.
- **No real TV** (option C).
- **Migrations and deploys:** none. Step 34's production migrations wait on Omar. DoD stages 3-4 are N/A until step 34.

## Gotchas (the new ones are in memory too)
- **All four languages are offered now.** A test that needs "a language not offered" uses `'de'` (cast), or passes a shorter `offered` list.
- **apps/web's tests list the app languages by hand** (`helper-tvs.test.ts` `CHOICES.lang`). Grep apps/web/test when a language list changes. 84c had missed French there.
- **es-US groups digits with commas,** and 0 is plural (`0 canales`). fr-CA uses U+00A0, and 0 is singular.
- **Edit with backslash-u escapes in old_string matched the file's literal escapes this leg** (catalogs.test's bidi regex line). Still: never type a backslash-u into new text. Build such characters with `chr()` or `String.fromCharCode`.
- **Still true:**
  - The gallery's language button names the NEXT language.
  - The one-file lab inlines every dynamic import: a new language file goes in `language-files.ts` only.
  - JS `\b` treats accented letters as boundaries.
  - A Playwright `click()` on a missing key waits 120 s.
  - Worker code has no `.split(`, `Map`, `Set`, `new RegExp` or array spread. Settings and help code: no regex, no `.split(`, no spread.
  - Never run prettier.
  - Never `cd` in a Bash call (leg 385 slipped once; harmless).
  - Patch scripts go in files (Write).
  - Commit messages go through `git commit -F` with a job-tmp file.
  - The merge and each visibility flip run alone in their Bash call.
- **Known CI flakes:** phone-remote-api.spec.ts:260; XX:59 text-fit and reminders; player-media.spec.ts:937; live-preview.spec.ts:235. Wait for the run to end, then `gh run rerun <run> --failed`.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, then `git diff --cached --name-only`. Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the branch except a fix for that PR. Building or drafting the next step uncommitted is fine (memory iptv-relay-overlap-ci).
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
- **New in leg 385** (§2):
  - 84d's calls: "usted"; "televisor"; "diferido"; "Configuración"; “ ”.
  - The Spanish reviewer's doubted words, beside the French ones.
- **The help drafts' doubted words** go to §2 when 84e1 lands. They are in RELAY 84e1's note.
- **Still waiting on Omar:**
  - §1's no-ID question;
  - §2's calls;
  - §3's privacy line and counsel (also legal text in French and Spanish, 84e3);
  - §5's 50 live rooms per address;
  - §6's step-34 migrations and the mail provider;
  - 84h's native reviewers.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including a mail provider.
- **Remaining build, about 11-13 legs:**
  - 84e1: 2;
  - 84e2: 2;
  - 84e3-84g: about 2-3;
  - 85: 3;
  - 86: 3.

  After that: the 25 held `[needs TV]` checks, then Omar's gates (84h, 34, 46, 47). The cap is 500 (leg 385 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
