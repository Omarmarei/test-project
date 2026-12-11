# Lablo IPTV: relay leg 469 opening prompt (written 2026-12-11 by leg 468)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#12 is the latest, merged**; none open).

## What leg 468 did (don't redo)
- **Step 90b4a, partial (context check), committed `0901eac9`, green:** eslint on the touched files, root tsc, `pnpm -r typecheck`, whole `pnpm test` (21259 passed), `test/rights-names.test.ts`. Not pushed yet (push it while private, after the scan).
  - `apps/web/src/server/sale.ts`: `LABLO_WEB_PRICES` entries take `upgrade` (checked, offered nowhere until 90c1); `SALE_OFFER_ORDER = ['home','one']` (Home first, Q4); `SaleRoute = 'code' | 'household'`; `HOUSEHOLD_ONLY_COUNTRIES = {'EG'}` (Q7): `saleOffers(prices, country, route)` gives an EG entry's prices to the household route only, and nothing (no `*` fallback) to an Egyptian code; without an EG entry Egypt gets `*` on both routes. `saleModel(prices, country, route)`; `createOrder` passes the route. `SALE_PRODUCT_NAMES` final ("Lablo: One licence, for 1 TV" / "Lablo: Home licence, for up to 5 TVs", ar/fr/es alike).
  - `app/buy/page.tsx`: the route from `?h=`. `BuyPage.tsx`: `buy-promise` (`buy.promise` = the TV's `licence.buyPromise`) above the offers on both routes; `buy.body` and `buy.refund` gone.
  - Words (en/ar/fr/es): `buy.promise`, `buy.one` "One licence", `buy.oneLine` "One TV: the one you type the code on.", `buy.home` "Home licence", `buy.homeLine` "All your TVs, up to 5.", `buy.tvOneLine` "This TV: the one that showed this QR code."; `home.licence.tvs`, `home.faq.moreA` ("A Home licence covers up to {tvs} of your TVs, …"), `home.faq.afterA` ("… a One licence for one TV or a Home licence for all your TVs, each paid once."), and the same two sentences in `docs/store/listing-{en,ar,fr,es}.md`'s paid paragraph (home-words.test.ts takes every home sentence from the listing).
  - Tests: `sale.test.ts` (routes, Home first, upgrade, Egypt), `sale.web.test.ts` (**edited, not run**: Egypt's two routes, the upgrade key taken, 503 messages now "one, home and upgrade", widget names), `buy.test.ts` (Home-first model, the promise before the offers, one line naming "14"), `lost-code.test.ts` (names), new root `test/buy-words.test.ts` (web `buy.promise/one/home/homeLine` = TV's `licence.buyPromise/one/home/buyHomeLine`, four languages).
  - Runbook `docs/runbooks/web.md` "The website sale": the upgrade key, Home first, Egypt's rule, an example value.

## Your step: finish 90b4a, then 90b4b
1. `git -C "<wt>" status` (clean apart from gitignored `artifacts/`) and `log --oneline -3` (top: this handover's commit, `0901eac9`, `3cb92f35`). `origin/main` = `6d4dcd80`.
2. Read **only** RELAY.md lines **5911-5918** (90b4, leg 468's plan and progress, 90b4b). Grep for more only if needed.
3. **90b4a's leftovers:** Docker up, `pnpm web:db` (runbook web.md "Commands"); run `apps/web/test/sale.web.test.ts`, `buyer-code-mail.web.test.ts`, `lost-code.web.test.ts`, `daily.web.test.ts`, `licence-reissue.web.test.ts` (vitest on the files; they read the prices). Fix what fails. Then mutants, **listed first** (each observable by a named test): EG route check dropped (`route === 'code'` removed), EG falls back to `*`, offers One first, `upgrade` out of `ENTRY_KEYS`, the page's route ignores `h=` (only e2e:web sees that one: `buy.spec.ts`), the promise line removed. Read each kill's failing check.
4. **90b4b (Q6):** remove the reminders job (`reminders.ts`, `daily.ts`'s call, its tests), the TV's "Get reminders by email" screen, `/remind` + `/v1/buyer/remind` (+ confirm/stop if only reminders use them: check `household-mail.ts`, `buyer-stop`), the buy page's reminders box (`remindBox`, `buy.remind*`), `CODE_MAIL_WORDS.*.reminders`, and the reminder words in `buy.emailLine` ("and remind you before a pass ends") and `buy.gift` ("It's a gift: no reminders" → the gift only changes the code mail's opening). Grep `remind` across `apps/web`, `apps/tv`, `packages`, `e2e`. The code mail and "Lost your code?" stay.
5. e2e:web specs `buy`, `licence`, `lost-code`, `remind` (and `e2e/licence-website-api.spec.ts`): Home is now first and `buy-promise` replaces the body/refund lines; screenshots at 412 px and desktop, en and ar, looked at. `pnpm verify:web` green. Then PR, CI, merge, live check (lablo.net home words; `/buy` stays 404 while `LABLO_WEB_PRICES` is unset). Expect this to take this leg and the next.
6. Then **90b5** (terms, listings, docs), **90c1**, **90c2**, **90e** (its migration needs Omar's word), **88**.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `0901eac9`, `3cb92f35`, `7395bd0c`, `6d4dcd80`. **Not pushed** since `3cb92f35`: scan (`node "<wt>/.github/scripts/secrets-scan.mjs" origin/main..HEAD`) then push while private. Repo **PRIVATE**. No PR open. `core.hooksPath` = `.githooks`.
- **Environment:** before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path). For e2e: `export LABLO_E2E_PORT=5395`.
- **Scripts:** `C:/Users/Omarm/.claude/jobs/0d2d5458/tmp/gate.sh <touched files>` (eslint, root tsc, typecheck, whole vitest; logs `gate-*.log` there). Older ones in `C:/Users/Omarm/.claude/jobs/adcdf4d5/tmp/` (`e2e-some.sh`, `build.sh`, `engines.sh`, `wait-ci.sh <PR>`, `wait-deploy.sh <sha>`, `mutants92e.py`, `pr-92e.md` a PR body model). Web: `C:/Users/Omarm/.claude/jobs/cd980a52/tmp/e2e-web-one.sh <log> <spec> <title>`. Copy into your own job tmp and change `T=` with Write.

## CI and the merge (every PR)
**One `gh` visibility or merge call per Bash call, each in its own message.**
1. Scan (pushed while private, no PR yet): `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (exit 0 = clean).
2. Flip public (`gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`), then `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`; `wait-ci.sh <N>` in the background (15 checks, ~25 min).
3. A fix to an open PR: scan `origin/main..HEAD`, flip public, then push; flip private while you work on it.
4. A failure: `gh run view <run> -R … --job <job> --log-failed`; text-fit or reminders failing near XX:59 UTC: flip public, `gh run rerun <run> -R … --failed`.
5. Green, each its own call: `gh pr merge <N> -R Omarmarei/test-project --merge`; `gh api repos/Omarmarei/test-project/pulls/<N> --jq '.merged, .merge_commit_sha'`; flip private; `gh repo view … --json visibility`. No word from Omar needed.
6. `wait-deploy.sh <merge sha>` (Vercel ~60-90 s, then health 200). 7. `git fetch`, `merge --ff-only origin/main`, tick the step with a progress row **appended at RELAY.md's end**, commit RELAY.md alone, scan, push while private.

## Decisions taken (don't re-argue)
- **2026-12-10, Omar, step 90:** Q1-Q7 all option 1. One (1 TV, US$12.99), Home (5 TVs, US$24.99). Q6: the pass reminders go (30/7-day mails, the TV's email screen, `/remind`); the code mail and "Lost your code?" stay. Q7: "Buy on your phone" from an Egyptian TV sells at Egypt's price from launch, no Egyptian website codes until 90e (RELAY.md 5815-5816).
- **Leg 468's engineering choices** (put them in 90b4's PR body; Omar can overrule): `/buy` shows Home first (the TV's Q4 order, the study's anchor); an Egyptian without a TV's QR sees "not sold in your country" (no US$ code fallback); the `upgrade` price is accepted now so Omar sets the value once; `buy.refund` folded into Q4's promise line; the receipt names keep "for 1 TV" / "for up to 5 TVs".
- **Omar:** "Always merge without my confirmation." No more secrets reminders. Cap 700. Production migrations stay his word each time.

## Gotchas
- **Edit/Write turn `\u00a0` into a raw no-break space** (memory `write-tool-raw-unicode-escapes`): French web catalog lines need one before `:` and between a number and its unit ("14\u00a0jours"); check with python `ascii()`.
- **The TV's French catalog types the straight apostrophe, the website's the curly one** (`’`): `test/buy-words.test.ts` maps it.
- **Home words come from the listings** (`apps/web/test/home-words.test.ts`): any `home.*` sentence change needs the same sentence in `docs/store/listing-<lang>.md` (Arabic: substring match, a leading و is fine).
- **Context check at 270k**: e2e and test output is heavy, log to files and read with `grep`/`tail`.
- **Memory pressure:** "exited unexpectedly (code=3221225794)" = a worker crash: rerun later specs alone; heavy checks one at a time.
- **Budget:** main.js 492.2/500 KB on Tizen (the TV's email-screen removal frees some).
- **Plain `pnpm e2e` skips the media and `*-api` specs** (CI's `web` job runs the `-api` ones).
- **Known flakes:** text-fit and reminders at XX:59 UTC; `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts` (~245); under load `phone-remote-api:2203`, `remote-page-api:2449`, `licence-phone-api:107`, `licence-household.spec.ts:131`, `backup-settings.spec.ts:290`, `channel-logos.spec.ts:121`, `backup.spec.ts:106` (ar).
- **Mutation runner:** `Popen` + `communicate(timeout)`, `taskkill /T /F` on a timeout, restore in `finally`, a control per group; web mutants need `build:web`.
- **Shell:** foreground `sleep` refused; no `jq` (use `gh --jq`); never run prettier; no `cd X && …` compounds; never end a reply on a status line without a tool call.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env` only in commands that print names and shapes. Production values never in `apps/web/.env`.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Omar asked (leg 468): "Did we build admin panel?"** Answer given: no web admin panel; admin is the `pnpm licence` CLI (runbook `docs/runbooks/licence.md`): codes (`voucher`), refunds, lost-code reissue, seat removals, lookups, `forget-email`. It prints; it generates voucher codes. If he wants a web panel, that is a new step to plan.
- **Press these keys (92e, live now)**, in `pnpm dev`: Live, a group on the rail, Search (or BLUE): "In <group>", DOWN to "Search everything". Movies: UP to the magnifier. Earlier steps' keys in RELAY.md's 92 block.
- **Prices:** setting `LABLO_WEB_PRICES` before 90b4 merges opens the sale with the old pass reminders still on the page. Example value now in runbook web.md "The website sale".
- **Samsung follow-up** (reopened ticket): Q3 yes/no with Checkout present; `sbox-checkoutapi` as DEV; what `buyItem` answers for an owned Non-consumable; record in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open (needs a TV that stays awake).
- **Drafts:** French and Spanish words are drafts; the Arabic One/Home sentences on the website and listings ("يغطي الترخيص لكل أجهزة التلفاز حتى 5 …", "ترخيصاً لتلفاز واحد أو ترخيصاً لكل أجهزة التلفاز لديك") are Claude's, worth a native look.
- **Waiting on others:** Paymentwall's reply (then ask whether it covers LG apps in the US and the Gulf).
- **His next manual items** (omar-checklist): brief the lawyer (One and Home, 90b5); Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, Neon Launch if needed. **The config expires on 2027-06-07.**
- **Legs:** cap 700; leg 469 is next, 231 left. About 12-15 legs finish the relay-buildable work (90b4 ~2 more, 90b5 1-2, 90c1 1, 90c2 2, 90e 2-3 with Omar's migration word, 88 ~2); the rest waits on Omar or the TVs.
