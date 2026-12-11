# Lablo IPTV: relay leg 470 opening prompt (written 2026-12-11 by leg 469)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#12 is the latest, merged**; none open).

## What leg 469 did (don't redo)
- **90b4a finished:** the five price-reading `*.web.test.ts` green on Postgres (108 tests); mutants A1-A7 all killed by the named checks. A8 (the buy page's route ignoring `?h=`) is observable only by e2e:web `buy.spec.ts`: run it with this leg's e2e.
- **90b4b, the website's half of Q6: done, green alone, STAGED, NOT COMMITTED** (46 files, +182 −3069). Root `tsc` fails until the TV half lands, so it was not committed. Backup patch: `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/90b4b-web.patch` (`git diff --cached --binary`). Full list in RELAY.md under 90b4, "Progress (leg 469 …)". The short version:
  - Gone: `server/reminders.ts`, `server/household-mail.ts`, pages `/remind` and `/remind/confirm`, routes `/v1/buyer/remind`, `/v1/buyer/confirm` and `/v1/licence/mail-link` (with `licence.ts`' `mailLink` and its `mail` limit, and `mail-token.ts`' household link), `RemindPage`/`RemindForm`/`ConfirmPage`, `RemindApi`, the buy page's reminders box and its `mailLink` prop, `CODE_MAIL_WORDS.*.reminders`, and the catalog keys `buy.remind*`, `remind.ask.*` and `remind.confirm.*`.
  - Reworded: `buy.emailLine`, `buy.gift` ("It's a gift") and `remind.stop.line`, in four languages.
  - Kept: `/remind/stop` (the stop page) and `remind/flow.ts`' stop token.
  - Daily job: `sweepBuyerMails` now deletes any used code's row once mailed (a pass's too). The new `sweepReminderLeftovers` (buyer-mail.ts) deletes every household row and every `BuyerReminder` claim, capped, counted as `reminderRows`; it replaces the counts `reminders`, `endedRows`, `reminderClaims` and `unconfirmedRows`. `DAILY_LIMITS` lost `reminders`.
  - **No migration:** the `BuyerReminder` table and `BuyerMail`'s household columns stay until a later migration (90e's, on Omar's word); the stop link and `forget-email` still delete a claim.
  - `endDate` moved to `lost-code.ts`.
  - Green: web unit tests 2162, `pnpm test:web` 601, the whole `pnpm test` 21153, eslint on the touched files.
- RELAY.md progress committed alone: `66ccf917`.

## Your step: finish 90b4b, then the PR
1. `git -C "<wt>" status`: expect 46 staged changes under `apps/web/` (the list above), nothing else apart from gitignored `artifacts/`. `log --oneline -3`: this handover's commit, `66ccf917`, `77725d06`. If the staged work is missing: `git -C "<wt>" apply --index "C:/Users/Omarm/.claude/relay/iptv-20261101-214120/90b4b-web.patch"`.
2. Read **only** RELAY.md's 90b4 block (grep `Progress (leg 469`, about 8 lines, plus the 90b4b line above it).
3. **The TV half** (Q6: the TV's "Get reminders by email" screen):
   - Remove `apps/tv/src/licence/screens/MailScreen.tsx`, `mail.ts` and `mail.test.ts`, and their entries in `LicencePage.tsx`, `LicenceScreens.tsx`, `licence-page.ts`, `buy.ts`, `household.ts` and `phone.ts`.
   - Remove the buy QR's `&m=` and its mail-link fetch (`packages/data/src/licence-service.ts`; grep `mailLink`/`mail-link`).
   - Remove the TV catalog words (`en-licence.ts`, `ar.ts`, `fr.ts`, `es.ts`).
   - Remove protocol's `mailLinkRequestSchema`, `MailLinkResponse`, `MAIL_LINK_TOKEN` and `MAIL_LINK_MINUTES` (`packages/protocol/src/licence.ts`, and `samples.ts` if it has them) once nothing imports them.
   - **Programme reminders** (`apps/tv/src/reminders/`, guide, settings `RemindersPage`, `packages/data/src/reminders.ts`) are a different feature: keep them.
   - e2e: delete `e2e/licence-mail-api.spec.ts`; in `e2e/licence-phone-api.spec.ts`, cut lines :160-210 (the QR's mail link `&m=`, `posts('/v1/licence/mail-link')`, the `buy-remind` box) and its header :36-38.
   - Also grep `e2e/` for `mail-link`, `buy-remind`, `remind.ask`, `remind.confirm`, `MailScreen` and `licence-mail`: test-hook, text-fit walks, `lablo-test.d.ts`.
   - Budget: main.js was 492.2/500 KB on Tizen; this frees some.
4. `pnpm build:web` (regenerates `apps/web/.next/types/validator.ts`, which still names the deleted pages and breaks `pnpm -r typecheck`). Then the gate script on the touched files, and `test/rights-names.test.ts` after `git add`. Commit both halves together: `feat(web,tv): the pass reminders go (Q6, step 90b4b)`.
5. e2e:web `buy`, `licence`, `lost-code` and `remind`, and root `e2e/licence-*-api` specs:
   - Home is now first, and `buy-promise` replaces the body and refund lines.
   - Run mutant A8 (the route from `h=` dropped in `app/buy/page.tsx`) against `buy.spec.ts`.
   - Take screenshots at 412 px and desktop, in en and ar, and look at them.
   - `pnpm verify:web` green. The TV build (`pnpm build:tv`) plus the touched TV e2e specs.
6. PR (body: leg 468's engineering choices below, plus "no migration: `BuyerReminder` stays, swept daily"), CI, merge, live check (lablo.net home words; `/remind` now 404; `/buy` stays 404 while `LABLO_WEB_PRICES` is unset). Tick 90b4.
7. Then **90b5** (terms and privacy: remove `BUYER_MAIL_FACTS.remindDays` and `keptAfterEndDays` and the reminder sentences in `packages/protocol/src/legal-*.ts`; `legal.test.ts` pins them; listings, docs), **90c1**, **90c2**, **90e** (its migration needs Omar's word; drop `BuyerReminder` and the household columns there), **88**.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `66ccf917`, `77725d06`, `0901eac9`. Pushed? **No:** leg 469 did not push (the top pushed commit is `77725d06`). Push the commits while private after a scan (`secrets-scan.mjs --remotes --not origin/main`). The repo is **PRIVATE**. No PR is open. `core.hooksPath` = `.githooks`.
- **Environment:** before pnpm or node tools, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path). For e2e: `export LABLO_E2E_PORT=5395`. Docker is up (lablo-web postgres, s3, redis).
- **Scripts** in `C:/Users/Omarm/.claude/jobs/927ab1b0/tmp/`:
  - `gate.sh <files>`: eslint, root tsc, `-r typecheck`, whole vitest; logs to `gate-*.log`. Read them one at a time with `tail -n 1`: `tail -1` with several files errors out.
  - `webtest.sh <log> <web.test files>`.
  - `e2e-web-one.sh <log> <spec> [grep]`.
  - `mutants90b4a.py` (A1-A7; add A8 for `buy.spec.ts`).
  - Older ones are in `C:/Users/Omarm/.claude/jobs/adcdf4d5/tmp/`: `e2e-some.sh`, `build.sh`, `engines.sh`, `wait-ci.sh <PR>`, `wait-deploy.sh <sha>`, `pr-92e.md`.
  - To use one, copy it into your own job tmp and change `T=` with Write.

## CI and the merge (every PR)
**One `gh` visibility or merge call per Bash call, each in its own message.**
1. Scan (pushed while private, no PR yet): `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (exit 0 = clean).
2. Flip public (`gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`), then `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`. Run `wait-ci.sh <N>` in the background (15 checks, about 25 min).
3. A fix to an open PR: scan `origin/main..HEAD`, flip public, then push. Flip private while you work on it.
4. A failure: `gh run view <run> -R … --job <job> --log-failed`. Text-fit failing near XX:59 UTC: flip public, `gh run rerun <run> -R … --failed`.
5. Green, each its own call: `gh pr merge <N> -R Omarmarei/test-project --merge`; `gh api repos/Omarmarei/test-project/pulls/<N> --jq '.merged, .merge_commit_sha'`; flip private; `gh repo view … --json visibility`. No word from Omar needed.
6. `wait-deploy.sh <merge sha>` (Vercel about 60-90 s, then health 200).
7. `git fetch`, `merge --ff-only origin/main`, tick the step with a progress row **appended at RELAY.md's end**, commit RELAY.md alone, scan, push while private.

## Decisions taken (don't re-argue)
- **2026-12-10, Omar, step 90:** Q1-Q7 all option 1. One (1 TV, US$12.99), Home (5 TVs, US$24.99).
  - Q6: the pass reminders go (the 30- and 7-day mails, the TV's email screen, `/remind`); the code mail and "Lost your code?" stay.
  - Q7: "Buy on your phone" from an Egyptian TV sells at Egypt's price from launch; no Egyptian website codes until 90e.
- **Leg 468's engineering choices** (put them in 90b4's PR body; Omar can overrule): `/buy` shows Home first; an Egyptian without a TV's QR sees "not sold in your country" (no US$ code fallback); the `upgrade` price is accepted now; `buy.refund` folded into Q4's promise line; the receipt names keep "for 1 TV" / "for up to 5 TVs".
- **Leg 469's choices** (PR body too): no migration in 90b4 (`BuyerReminder` and the household columns stay, swept empty daily; 90e's migration drops them); an old QR's `&m=` is ignored; the stop page keeps its `/remind/stop` path (links in mails already sent).
- **Omar:** "Always merge without my confirmation." No more secrets reminders. Cap 700. Production migrations stay his word each time.

## Gotchas
- **Edit/Write turn `\u00a0` into a raw no-break space** (memory `write-tool-raw-unicode-escapes`). French web catalog lines have one before `:`, so exact-string patches miss them. Replace a catalog line by key with a regex (as leg 469's `p6.py` did), and check with python `ascii()`.
- **`git commit -F - -- <path>` commits only that path** and leaves other staged work staged. That is how RELAY.md went in alone.
- **`BuyerReminder` has a composite primary key, no `id` column:** the capped delete uses `ctid`.
- **The daily route sweeps every household row and claim:** an e2e that seeds one races it. `apps/web/e2e/remind.spec.ts`' seed now uses order rows only.
- **The TV's French catalog types the straight apostrophe, the website's the curly one** (`’`): `test/buy-words.test.ts` maps it.
- **Home words come from the listings** (`apps/web/test/home-words.test.ts`).
- **Context check at 270k:** log e2e and test output to files and read them with `grep`/`tail`.
- **Memory pressure:** "exited unexpectedly (code=3221225794)" is a worker crash: rerun the later specs alone, and run heavy checks one at a time.
- **Plain `pnpm e2e` skips the media and `*-api` specs** (CI's `web` job runs the `-api` ones).
- **Known flakes:**
  - text-fit at XX:59 UTC;
  - `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts` (~245);
  - under load: `phone-remote-api:2203`, `remote-page-api:2449`, `licence-phone-api:107`, `licence-household.spec.ts:131`, `backup-settings.spec.ts:290`, `channel-logos.spec.ts:121`, `backup.spec.ts:106` (ar).
- **Mutation runner:** `Popen` + `communicate(timeout)`, `taskkill /T /F` on a timeout, restore in `finally`, a control per group; web e2e mutants need `build:web`.
- **Shell:** foreground `sleep` is refused; no `jq` (use `gh --jq`); never run prettier; no `cd X && …` compounds; never end a reply on a status line without a tool call.
- **Secret files:** use `D:\My Secrets\Lablo\production.env` and `vercel.env` only in commands that print names and shapes. Production values never go in `apps/web/.env`.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Admin panel (asked in leg 468):** there is no web admin panel; admin is the `pnpm licence` CLI (runbook `docs/runbooks/licence.md`). A web panel would be a new step to plan.
- **Press these keys (92e, live now)**, in `pnpm dev`: Live, a group on the rail, Search (or BLUE): "In <group>", DOWN to "Search everything". Movies: UP to the magnifier.
- **Prices:** set `LABLO_WEB_PRICES` only after 90b4 and 90b5 merge (until then the privacy text still names the pass reminders). The example value is in runbook web.md "The website sale".
- **Samsung follow-up** (reopened ticket): Q3 yes/no with Checkout present; `sbox-checkoutapi` as DEV; what `buyItem` answers for an owned Non-consumable. Record the answers in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open (it needs a TV that stays awake).
- **Drafts:** the French and Spanish words, and the Arabic One/Home sentences on the website and in the listings, are worth a native look.
- **Waiting on others:** Paymentwall's reply.
- **His next manual items** (omar-checklist): brief the lawyer (One and Home, 90b5); the Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, Neon Launch if needed. **The config expires on 2027-06-07.**
- **Legs:** cap 700; leg 470 is next, 230 left. About 12-15 legs finish the relay-buildable work: 90b4 about 1-2 more, 90b5 1-2, 90c1 1, 90c2 2, 90e 2-3 (with Omar's migration word), 88 about 2.
