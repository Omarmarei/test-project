# Lablo IPTV: relay leg 388 opening prompt (written by leg 387, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-387:** every step up to 84e1 is merged.
  - 84e1's legal half is PR #392, merged as `38d063d` (code `03e07e2`). CI was 10/10 on the first run.
  - The tick is commit `68f88b3`.
- **Your step: 84e2, the website in four languages** (planned at 2 legs). Split it yourself; see "Next steps".
- **Omar's answer in leg 387 (2026-12-07):** keep the plan's order. The LG checks wait until after step 86. Don't offer "TV first" again unless he asks (RELAY "Then, in order"; memory iptv-tv-autonomous-muted).
- **81h stays unticked** (`[needs TV]`, option C).
- **Samsung smoke:** the last one was leg 385 (skipped, the TV silent). The next is due at **leg 390**, not yours.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md:**
   - 4718-4723: 84e2, the step.
   - 4724-4729: 84e3, legal in French and Spanish. Its "Since 84e1's legal half" note matters for the web's legal pages (gotcha below).
   - 4589-4600: "Choices Omar can change" for step 84, if a word or a style question comes up.
2. **The web's language code:**
   - `apps/web/src/phone/lang.ts`: `LANGS` at :5, `Lang` at :6, `pickLang` at :34.
   - `apps/web/src/phone/catalog.ts` (963 lines): `EN` at :19, `AR` at :464, `CATALOGS` at :902. Read the key list's shape, not all 415 keys.
   - The pages' two-way switches: `apps/web/src/home/HomePage.tsx`, `apps/web/src/legal/LegalPage.tsx:66` (it uses `LEGAL_CHROME[lang].switchTo`), `apps/web/src/remote/RemotePage.tsx`, the buy, phone and subscribe pages (grep `hrefLang`).
   - The rest the step names: `CONFIRM_MAIL_WORDS` (`apps/web/src/server/subscribe.ts:133`), `SALE_LANGUAGES` (`apps/web/src/server/sale.ts:64`), `apps/web/src/buy/format.ts`, `apps/web/src/remote/HelperTvs.tsx`, and the TV's `pageLang` (`apps/tv/src/licence/screens/phone.ts:46`, which returns `'en' | 'ar'`).
3. **The drafting kit for French and Spanish** (gitignored, in the worktree):
   - `artifacts/catalog-kit/` (BRIEF-fr.md, BRIEF-es.md, assemble_fr.py, assemble_es.py);
   - `artifacts/es-draft/` and `artifacts/check-es.ts`.
   - The briefs were written for the TV catalogs: adapt them to the web's keys. The TV's fr.ts / es.ts are the glossary for screen words the web shares (Settings names, "Phone remote", "Lablo", the TV words).
4. **Memory:**
   - **iptv-i18n-on-demand:** legs 383-387, the agent-drafted catalog kit, 'de' as a language not offered, apps/web tests listing app languages by hand.
   - **iptv-web-backend-gotchas** and **iptv-legal-and-web-test-gotchas:** web unit tests have no DOM (`test/markup.ts`), a new page means two header-test lists, web mutants need `build:web`, `next start` builds links on `localhost`.
   - **parallel-review-agents-stall:** run at most 3 background agents beside a live leg, and save drafts early.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty.
   - `log --oneline -3` is `<this handover's commit>`, `68f88b3`, `38d063d`.
   - `origin/main` is `38d063d`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **Start the drafting first, in the background:** French and Spanish web catalogs (~415 keys each) by agents, as 84c and 84d did. Use the kit's briefs, adapted, with fr.ts / es.ts as the glossary. At most 3 agents at once. Split the keys into parts, and forward each finished agent's "unsure" words to the ones still running. Mark each catalog for review, as the TV's are (`CATALOG_DRAFT`, `DRAFTED_CATALOGS`; check whether the web has an equivalent or needs one).
3. **The code while they run:**
   - `LANGS` gains fr and es; `pickLang` and Accept-Language follow.
   - Each page's two-way switch becomes the other three languages, each a link in its own name.
   - `CONFIRM_MAIL_WORDS`, `SALE_LANGUAGES`, `buy/format.ts` (fr-CA uses U+00A0 and a comma decimal; es-US groups with commas), `HelperTvs.tsx`, and the TV's `pageLang`.
4. **A natural split if it runs long:** leg 388 does the code and wires the drafts; leg 389 does e2e:web fit at 412 and 320 px in fr and es, plus the mutation. Commit only green work. A mid-step stop follows the relay skill.
5. **Checks:**
   - unit (root), `pnpm test:web`, typecheck, lint, rights-names after `git add`;
   - `pnpm build:web`, then e2e:web for every page in fr and es (home, buy, legal, phone, remote, subscribe), fitting at 412 and 320 px. e2e:web needs the Postgres container `lablo-web-postgres-1` (it was up).
6. **Then:** mutation (copy `artifacts/mutate84e1b.py`'s runner; web mutants need `pnpm -s build:web` in the command), docs (ADR-011, omar-checklist §2's 84e2 line and §2's "Native reviewers" list for the web drafts), the PR routine, then tick 84e2.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. It is `origin/main` (`38d063d`) plus:
  - `68f88b3`: the tick, and Omar's "keep the order" note;
  - this handover's commit.

  Both are pushed by the handover.
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing running. Nothing in production.
- Gitignored but present:
  - `artifacts/mutate84e1b.py` and `artifacts/mutate84e1b-out/` (the legal half's mutation: 27/27);
  - `artifacts/legal-cmp/` (the old-vs-new comparison);
  - `artifacts/mutate84e1.py`, `artifacts/help-draft/`, `artifacts/catalog-kit/`, `artifacts/es-draft/`;
  - `dist/` (built from `03e07e2`'s code);
  - `apps/web/.next` (built from `03e07e2`: rebuild after any web change, before e2e:web).
- poll.sh and scan.sh: copy them from `C:/Users/Omarm/.claude/jobs/f27e7b20/tmp/`.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched. Its `.wrangler/` is untracked and not ours.

## Verified vs not
- **84e1 done, verified and merged** (help in #391, legal in #392):
  - unit: 533 files, 20,194 passed, 14 skipped; web unit 470 passed; typecheck, lint, rights-names, the scan;
  - e2e: about in en-US, ar-SA, en-XA and fr-CA (new: English legal text inside French Settings), help, tv-bundle (each language's legal line in its own file alone) and language: 28/28;
  - e2e:web after `build:web`: legal, home, buy, subscribe: 34/34;
  - the assembled legal text was compared field by field with the old legal.ts: identical;
  - mutation: 27/27 (24 unit, 1 e2e, 2 build);
  - CI on PR #392: 10/10 on the first run (e2e 2/2 took 26 minutes).
- **Sizes (Tizen):**
  - settings.js: 194.9 → 173.6 of 200 KB over the whole step (legal half 187.4 → 173.6: 21.3 KB in all, not the 33 estimated from source bytes);
  - en-settings.js 34.6, ar.js 96.1, fr.js 71.1, es.js 69.5;
  - main.js 480.7 (webOS 468.6); the lab 459.0.
- **Not verified:** fr and es at Larger text (84f's job). No real TV (option C, kept).
- **Migrations and deploys:** none. Step 34's production migrations wait on Omar. DoD stages 3-4 are N/A until step 34.

## Gotchas (the new ones are in memory too)
- **Never end a reply on a status line without a tool call.** Leg 387 answered a progress-update request with text alone. That ended the turn, the leg sat stopped, and Omar had to type "Try again" (memory relay-leg-never-end-on-status).
- **The legal text is now in parts** (ADR-011 "Help and legal text by language"):
  - `packages/protocol/src/legal-common.ts`: import-free. Types, `LEGAL_DRAFT`, `LEGAL_DRAFT_MARK`, the facts (`LEGAL_FACTS`).
  - `legal-en.ts` / `legal-ar.ts`: `englishLegal(k)` / `arabicLegal(k)`, functions of the facts, type imports only.
  - `legal.ts`: assembles them, and the web imports it unchanged. It is **no longer import-free**.
  - The language files can't import a value from legal-common.ts: settings.js, en-settings.js and ar.js would then share it, and the build refuses a shared chunk ("a lazy file may import only main.js").
- **For 84e2's legal pages:** `/terms` and `/privacy` have only en and ar text until 84e3. A French or Spanish legal page should show English's text, as the TV does (`legalText`'s fallback), with the three-language switch. `LegalPage.tsx:66` reads `LEGAL_CHROME[lang].switchTo` / `switchLabel`, the en↔ar words, which won't fit a three-way switch. `LegalLang` stays `'en' | 'ar'` until 84e3, so map the page's `Lang` to a `LegalLang` explicitly.
- **On a French or Spanish TV, About's document pages show English buttons** ("Previous", "Next", "Close"): they are the legal text's own words. e2e/about.spec.ts's fr-CA run pins it until 84e3.
- **The release gate reads every `legal*.ts`** in packages/protocol/src except the tests, with the flag in legal-common.ts. 84e3's legal-fr.ts / legal-es.ts are covered with no gate change.
- **A facts type written as `typeof RETENTION_DAYS` pins the literal numbers** (180), so tests can't pass other facts. Map the keys to `number`.
- **Prove a mechanical move identical first:** copy the old file into the gitignored `artifacts/` and compare its exports with the new ones in a tsx script (relative imports from there work; an absolute `D:/` path doesn't).
- **The scan flags `192.168.1.x`** from HANDOVER.md's own line about the scan, and **`lablo.iptv@gmail.com`**, the app's public contact. Both are known and accepted.
- **Still true:**
  - A module that two lazy files both import becomes a new shared chunk, and the build fails.
  - bundle.test reads `LANGUAGE_FILES`' loaders as text: one line each (`withTexts(...)` now).
  - All four languages are offered: tests use `'de'` as a language not offered. apps/web's tests list the app languages by hand (grep apps/web/test for `lang: ['en'`).
  - es-US groups digits with commas (0 is plural); fr-CA uses U+00A0 (0 is singular).
  - ESLint refuses a raw U+00A0 in a template literal: use `${NB}`. Never type a backslash-u into new text: build such characters with `chr()` or `String.fromCharCode`.
  - A client component must not import legal.ts (the whole text lands in the page's script): the server page passes what it needs as props.
  - A Playwright `click()` on a missing key waits 120 s.
  - Never run prettier. Never `cd` in a Bash call.
  - Patch scripts go in files (Write), never heredocs. Commit messages go through `git commit -F` with a scratch file.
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
- **Updated in leg 387** (§2): 84e1's line now covers the legal text. A French or Spanish TV reads it in English, buttons included, until counsel's French and Spanish text (84e3).
- **Decided in leg 387:** keep the plan's order; the LG checks come after step 86. Nothing to ask.
- **Still waiting on Omar:**
  - §1's no-ID question;
  - §2's calls (84c, 84d, 84e1);
  - §3's privacy line and counsel (also the legal text in French and Spanish, 84e3);
  - §4's "Remain Session" on the LG (Dev Mode);
  - §5's 50 live rooms per address;
  - §6's step-34 migrations and the mail provider;
  - 84h's native reviewers.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including a mail provider.
- **Remaining build, about 10 legs:**
  - 84e2: 2;
  - 84e3-84g: about 2-3;
  - 85: 3;
  - 86: 3.

  After that: the ~25 held `[needs TV]` checks (the LG ones included, in this order at Omar's word), then Omar's gates (84h, 34, 46, 47). The cap is 500 (leg 387 of 500).
- **For LG Dev Mode use** (Omar asked in leg 387): the player already runs there. "Finished" means the build-out, then the LG checks, then step 34's servers for the online features (phone remote, backup, sync, purchases).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
