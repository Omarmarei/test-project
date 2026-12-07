# Lablo IPTV: relay leg 389 opening prompt (written by leg 388, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-387:** every step up to 84e1 is merged (84e1 = PR #392, `38d063d`).
- **Leg 388: 84e2 part 1, a mid-step stop at the context check.** Commit `2f8f5b6` (code and unit tests, green) and `76613fa` (the plan's notes). Not pushed as a PR yet.
- **Your step: finish 84e2** (the website in four languages): e2e:web, mutation, docs, PR, tick. The list "Left, in order" under 84e2 in RELAY.md is the plan.
- **81h stays unticked** (`[needs TV]`, option C). Omar's word in leg 387 stands: keep the plan's order; the LG checks wait until after step 86.
- **Samsung smoke:** due at **leg 390**, not yours.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md:** grep `84e2. \*\*The web in four languages` (about line 4718) and read to the `84e3` line below it: the step, "Part 1 done in leg 388" and **"Left, in order"** (items 1-5 plus the drafters' notes for the reviewer).
2. **The new code** (all in `apps/web/src/`):
   - `phone/lang.ts`: `LANGS`, `LANG_NAMES`, `LOCALES`, `otherLangs`;
   - `phone/LangSwitch.tsx`: `LangLinks` / `LangButtons`;
   - `legal/legal-lang.ts`: `legalLangOf`;
   - `legal/LegalPage.tsx`: lang/dir follow the text, `data-lang` the page, `data-text-lang` the text.
3. **The e2e specs to update:**
   - `apps/web/e2e/home.spec.ts` (:19, :112, :119, :130);
   - `phone.spec.ts` (:292, :306);
   - `buy.spec.ts` (:158, :170, :487, :518, :563);
   - `subscribe.spec.ts` (:22);
   - `legal.spec.ts` is already done and is a model for the switch test.
   - `support.ts` has `fits` and `shot`.
4. **Memory:**
   - **iptv-legal-and-web-test-gotchas:** the leg-388 section, then 375/378's e2e:web lessons.
   - **iptv-web-backend-gotchas:** e2e:web's four servers.
   - **mutation-script-windows**, **iptv-i18n-on-demand:** the leg-388 section, the web kit.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty.
   - `log --oneline -3` is `<this handover's commit>`, `76613fa`, `2f8f5b6`.
   - `origin/main` is `38d063d`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **e2e:web** (Left item 1):
   - Update the four specs for the three-link switch (ids `<group>-<lang>`) and for Accept-Language `fr-*`/`es-*` now giving fr/es.
   - Add fr and es runs with `fits` at 412 and 320 for home, buy (incl. the `?h=` tvLink view), legal, phone and subscribe.
   - `pnpm build:web` first. It needs the Postgres container `lablo-web-postgres-1`.
   - The remote page has no web e2e; its unit tests and the root e2e cover it.
   - Fix what doesn't fit. The likely tight spot is the phone and remote header at 320 px (brand plus three buttons, `.phone__langs` has no CSS yet: give it `display:flex; flex-wrap:wrap; gap`), and `.home__langs`, `.buy__langs`, `.legal__langs` likewise. **None of the four `__langs` classes has CSS yet.**
3. **Then the rest of "Left, in order":**
   - item 2: French and Spanish confirmation mails in subscribe.web.test.ts (`linksOf` picks the language by subject);
   - item 3: the full root unit suite once;
   - item 4: mutation (copy `artifacts/mutate84e1b.py`'s runner; web mutants need `pnpm -s build:web`);
   - item 5: docs (ADR-011, omar-checklist §2 with the drafters' notes), the PR routine, then tick 84e2.
4. **If it runs long:** commit green work, write the rest under the step, end as `handover` (relay skill "Mid-step stop").

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. It is `origin/main` (`38d063d`) plus:
  - `68f88b3`: 84e1's tick;
  - `4c95b1d`: leg 387's handover;
  - `2f8f5b6`: 84e2 part 1;
  - `76613fa`: the plan's notes;
  - this handover's commit.

  All are pushed by the handover.
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing running. Nothing in production.
- Gitignored but present:
  - `artifacts/web-kit/`: `BRIEF-web.md`, `en-web.txt`, `check-web.ts`, `assemble-web.ts`, and `drafts/web-fr`, `drafts/web-es` (the agents' part files).
  - Re-running `assemble-web.ts <fr|es> artifacts/web-kit/drafts/web-<lang>` rewrites the catalog from the drafts. Its `MINE` holds `lang.switch`. The fr draft's `buy.mailSubject`/`mailIntro` were edited to « code de licence », and its `home.meta.description` to the four languages.
  - Also: `artifacts/mutate84e1b.py`, `artifacts/catalog-kit/`, `dist/` (from `03e07e2`), and `apps/web/.next` (from `03e07e2`: **stale, rebuild before e2e:web**).
- poll.sh and scan.sh: copy them from `C:/Users/Omarm/.claude/jobs/f27e7b20/tmp/`.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched. Its `.wrangler/` is untracked and not ours.

## Verified vs not
- **Verified in leg 388** (code at `2f8f5b6`):
  - web typecheck and full `pnpm typecheck`, lint;
  - `test:web` 470 passed;
  - `vitest run apps/web/test` + the TV's phone.test + catalog-gate: 1,683 passed;
  - packages/protocol, apps/tv settings/i18n/licence, tools/build: 10,297 passed (after the buy.test `pageLang` fix);
  - rights-names.
- **Not verified:**
  - any e2e (web or TV);
  - the full root unit suite;
  - mutation;
  - the look at 412/320 px (the `__langs` groups have no CSS yet);
  - `build:tv` sizes. TV code changed only in `pageLang`, the legal chrome type and legal-text.ts: expect no real size change, but settings.js/en-settings.js/ar.js each lose two chrome strings.
- **Migrations and deploys:** none. Only `schema.prisma`'s `///` comment on `Subscriber.lang` changed: no migration (comments don't change SQL). DoD stages 3-4 are N/A until step 34.

## Gotchas (the new ones are in memory too)
- **Never end a reply on a status line without a tool call** (memory relay-leg-never-end-on-status).
- **Leg 388's design, in short:**
  - `LANGS = ['en','ar','fr','es']`. The switch shows `otherLangs(lang)` in `LANGS` order, each in its own name (`LANG_NAMES`) with its own `lang`/`dir`/`hreflang`.
  - `'lang.other'` is gone; `'lang.switch'` names the group ("Language", "اللغة", "Langue", "Idioma").
  - `LegalChrome` lost `switchTo`/`switchLabel`.
  - French and Spanish legal pages show English's text with `lang="en"` on the page root (`data-lang` keeps fr/es). Home and buy mark their English legal parts `lang="en"`.
- **`legalLangOf` must stay in `legal-lang.ts`:** importing `LegalPage.tsx` pulls `legal.css` into the importing page.
- **'de' is the site's unknown language in tests** ('fr' was, before). The TV's `pageLang` returns `PageLang` (four); `PAGE_LANGS` and the web's `LANGS` are both pinned to `RELAY_APP_LANGS` by tests.
- **`test:web` runs only `*.web.test.ts`.** The plain apps/web tests run under the root vitest (`pnpm exec vitest run apps/web/test`).
- **fr-CA prices** look like `19,99 $ US` / `1 234,50 $` (U+00A0); es-US like `$1,234.50`. `LOCALES` drives `priceText` and `dayOf`.
- **The web catalogs** (`catalog-fr.ts`, `catalog-es.ts`) carry `CATALOG_DRAFT = true` and sit in `DRAFTED_CATALOGS`, so `build:tv --release` and `release:check` refuse them until 84h's reviewer. `CONFIRM_MAIL_WORDS` fr/es and `SALE_PRODUCT_NAMES` fr/es are drafts with no flag: name them in omar-checklist §2.
- **Every web page now ships all four catalogs** in its client script (`CATALOGS`): about +2×35 KB raw. No web budget exists; mention it in ADR-011 if nothing else.
- **Still true:**
  - A Playwright `click()` on a missing test id waits 120 s.
  - Never run prettier. Never `cd` in a Bash call.
  - Patch scripts go in files (Write); commit messages go through `git commit -F` with a scratch file.
  - The merge and each visibility flip run alone in their Bash call.
  - ESLint refuses a raw U+00A0 in a template literal (`${NB}`); never type a backslash-u.
  - The scan flags `192.168.1.x` (HANDOVER's own line) and `lablo.iptv@gmail.com`: both are known and accepted.
- **Known CI flakes:** phone-remote-api.spec.ts:260; XX:59 text-fit and reminders; player-media.spec.ts:937; live-preview.spec.ts:235. Wait for the run to end, then `gh run rerun <run> --failed`.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, then `git diff --cached --name-only`. Run rights-names after `git add`.
- **While a PR's CI runs:** commit nothing new on the branch except a fix for that PR.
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
All are in [docs/omar-checklist.md](docs/omar-checklist.md). Nothing new to ask from leg 388.

Still waiting on Omar:
- §1's no-ID question;
- §2's calls (84c, 84d, 84e1; 84e2's line comes with this step's docs);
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
  - 84e2: 1 more;
  - 84e3-84g: about 2-3;
  - 85: 3;
  - 86: 3.

  After that: the ~25 held `[needs TV]` checks (the LG ones included), then Omar's gates (84h, 34, 46, 47). The cap is 500 (leg 388 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
