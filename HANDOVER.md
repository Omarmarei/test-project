# Lablo IPTV: relay leg 449 opening prompt (written 2026-12-10 ~22:45 Cairo by leg 448)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1` since the 2026-12-10 rewrite): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it. Pull before editing, commit with the no-reply address, push its `main` directly.
- **Commit IDs and PR numbers written before 2026-12-10 are the archive's:** map one with `grep ^<old id> "D:/Claude Code PlayGround/Lablo-docs/rewrite/commit-map.txt"`. PR numbers here restart at #1 (#4 is the latest, merged).

## Your step: RELAY step 90b1, continued ("Left in 90b1", item 1, then item 2)
Read **RELAY.md lines 5826–5848** (90b1: its Done-when, leg 447's and **leg 448's progress blocks**, and "Left in 90b1") and **5849–5851** (90b2, with **Omar's word given ahead and its conditions**). Only if you need the why: 5769–5788 (decision 20) and 5789–5825 (step 90's findings, choices, Omar's Q1–Q7). Nothing else of the plan.
- **Done:** leg 447 `f82ca3f` (kinds, `codeCover`, `codeLicence`, the migration `apps/web/prisma/migrations/20261210120000_one_and_home/`, applied nowhere); **leg 448 `83be6ad`**: `POST /v1/licence/payment` (`startPayment` in `apps/web/src/server/licence.ts`, route `apps/web/src/app/v1/licence/payment/route.ts`; the TV seated there, 204, one row a household, the purchase rate limit), `PAYMENT_START_MS` 7 days, the household pingback writes the start's TV as `coveredTvIdHash`; the TV side (`LicenceService.paymentStart` in `packages/data/src/licence-service.ts`, the worker handler, `engine.licencePaymentStart`, `HouseholdHost.paymentStart`, main.tsx, licence-page.ts, and `buy.ts`'s `startPayment`, awaited after the create and the id, before LG's form and before the phone QR; a failure never blocks). `paymentStartRequestSchema` = `tvFields + householdFields`; the old response schema is gone.
- **Item 1 (small), the payment start's e2e:**
  1. `<wt>/e2e/licence-paymentwall-api.spec.ts` is **modified and uncommitted on purpose** (written, never run): it asserts the POSTs `household` 200 then `payment` 204 before the form, the `PaymentStart` row naming this TV (`tokenHash` of the create body's `tvId`), and `coveredTvIdHash` on the pingback's licence row. Run it: `pnpm --dir "<wt>" exec playwright test -c playwright.web.config.ts e2e/licence-paymentwall-api.spec.ts` (the config's `webServer` starts `next start`; it may need `pnpm build:web` first; runbook `docs/runbooks/web.md`). Fix if red, then commit.
  2. Add the same to `e2e/licence-phone-api.spec.ts` (its one test at :107: the POST `payment` 204 after the household id, before the QR; the pingback's row covers this TV).
  3. `e2e/licence-paymentwall.spec.ts` and `e2e/licence-phone.spec.ts` run against fake servers: check a POST to `/v1/licence/payment` they don't answer doesn't block or break their assertions on the request list (grep `forwarded`/`requests` there). Run both (`LABLO_E2E_PORT=5395 pnpm --dir "<wt>" exec playwright test e2e/licence-paymentwall.spec.ts e2e/licence-phone.spec.ts`).
- **Item 2, the rename** (the big one; its file list is RELAY's "Left in 90b1" item 2): `LICENCE_PRODUCTS = ['one', 'home', 'upgrade']`, drop `lifetime` everywhere, store ids `LABLO_ONE`/`LABLO_HOME`/`LABLO_HOME_UPGRADE`, floors per product, `sale.ts`, the raw-SQL literals, the migration's `WebOrder_kind` without `lifetime`, ~70 files from `git grep -c "lifetime\|LABLO_PASS_1Y\|LABLO_LIFETIME"`. **Also convert leg 448's `apps/web/test/licence-payment-start.web.test.ts`:** its `paid()` sells `LABLO_LIFETIME` and asserts only the row's `coveredTvIdHash`; make it sell a One and assert every TV's token state too (the 90b1 Done-when). Then item 3 (admin CLI) and item 4 (90b2's database runs, the PR, CI, the production migration, the merge).
- At the context check, make a mid-step stop: commit only green work, update the progress block under 90b1, hand over.

## What leg 448 did
- Commit `83be6ad` (pushed; no PR; no deploy; no production change), then this handover's commit (RELAY progress block + log row, HANDOVER.md).
- Checks on `83be6ad`: `pnpm test` 21040 passed, `pnpm typecheck` green, `pnpm test:web` 622 passed, eslint on every touched file, rights-names after `git add`, secrets scan clean. **No e2e run** (see item 1).
- Mutation: `node "<wt>/artifacts/448-tools/mutate-start.mjs" "<wt>"` (gitignored; control first, restores the file): 11 mutants of `startPayment`/`paymentStartAt`/the pingback, each killed by the assertion meant for it.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `83be6ad` → `48d0cce` → `cd6ceeb` → `f82ca3f` …, based on `87f8e15` (main's merge of #4). Pushed. `origin/main` = `87f8e15`.
- **One uncommitted file, on purpose:** `e2e/licence-paymentwall-api.spec.ts` (item 1.1). Nothing else modified.
- Untracked but gitignored: `artifacts/447-tools/mutate-cover.mjs`, `artifacts/448-tools/mutate-start.mjs`. The generated Prisma client (`apps/web/src/generated`) is current; after any schema edit run `pnpm --dir "<wt>/apps/web" exec prisma generate`.
- The repo **PRIVATE**; no PR open; `core.hooksPath` = `.githooks`. Docker's `lablo-web-*` containers were up (postgres healthy).
- Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`. For e2e, `export LABLO_E2E_PORT=5395`. A single web test file: `pnpm exec vitest run -c vitest.web.config.ts <file>` from `<wt>`.

## CI and the merge (every PR)
1. **Scan:** `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (no output, exit 0 = clean), after the push too.
2. Push while private; flip public **alone in its Bash call** (`gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`); `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --body-file …`; poll `gh pr checks <N> -R Omarmarei/test-project --json name,bucket --jq …` in a bounded background loop (15 checks). PR #4's took ~22 minutes.
3. **Green:** flip private; then 90b2 on production under Omar's conditional word (dry run with `<wt>/artifacts/446-tools/prod-counts.cjs`, copied and changed; apply; query `pg_constraint` and `information_schema.columns`); then flip public, `gh pr merge <N> -R Omarmarei/test-project --merge` **alone in its call**, confirm `gh api repos/Omarmarei/test-project/pulls/<N> --jq .merged`, flip private alone in its call. **Never merge 90b1 before the migration is applied** (every merge deploys; the code reads the new column and the new table).
4. `gh api repos/Omarmarei/test-project/commits/<sha>/status` until Vercel is success (~1 minute); a live check on lablo.net (and `POST https://lablo.net/v1/licence/payment` with a bad body answering 400, not 404).
5. Fetch, `merge --ff-only origin/main`, tick, commit, push while private.
6. **Step 91's last check rides on this PR:** it ticks when CI passes with no rerun of `config-blocklist-play` or `reminders` (RELAY 5757–5768); a failure there reopens step 91 (read the trace first).

## Decisions taken (don't re-argue)
- **2026-12-10, Omar, step 90's questions (all option 1):** Q1 a One covers the TV that paid or typed its code; Q2 the pass is a voucher kind only; Q3 beta vouchers are Home; Q4 Home first on the trial-ended screen, focus on Home with 2+ TVs; Q5 One, Home and the upgrade as Samsung Non-consumables; Q6 the pass reminder mails, the TV's "Get reminders by email" and `/remind` go (code mail and "Lost your code?" stay); Q7 "Buy on your phone" from Egypt at Egypt's price from launch (QR route only until 90e).
- **2026-12-10, Omar:** the 90b2 migration's word given ahead, with conditions (RELAY 90b2: 0 rows in Licence, Voucher and WebOrder on the day's rolled-back dry run, no `LABLO_WEB_PRICES`, no `LABLO_STORE_*`, the migration as planned; after CI green, before the merge; anything else is needs-you with the counts); "always merge without my confirmation"; no more secrets reminders; the history rewrite into `test-project`; cap 700.
- **Engineering choices (Omar can overrule):** coverage computed at every token, never stored; the TV records its own payment start (no TV in the QR, the 213-byte limit untouched); a start is kept as one row per household (the latest) and read, not consumed, by the pingback while under 7 days old; `coveredTvIdHash` written for every purchase, redeem and pingback, read only for a One; `codeLicence.ones` capped at 5.
- **Decision 20:** One (1 TV, US$12.99) and Home (5 TVs, US$24.99), paid once; 6-week trial kept; local prices and the upgrade at the difference built from launch.
- **Decision 18:** every merge to `main` deploys production; migrations additive and each needs his word; free tiers until the first paid sale; Frankfurt; Paymentwall alone; info@lablo.net. **Domains:** `lablo.net`, the relay `https://relay.lablo.net`. Never use or mention lablo.stream.

## Gotchas
- **New (leg 448):** the licence worker's `exchange` counts only 200 and 409 as answers: a 204 comes back as `{ failure: 'status', status: 204 }`, and `answer.status` doesn't typecheck before narrowing on `failure` (memory `iptv-data-layer-test-gotchas.md`). A new worker method's touch list is there too.
- **New (leg 448):** `licence.ts` repeats guard lines (`if (!sameHash(home.authHash, tokenHash(auth)!)) …` is in both `purchaseLicence` and `startPayment`): a mutant anchor needs the neighbouring lines to be unique (the script prints NOT APPLIED otherwise).
- **New (leg 448):** the payment start's web tests sell `LABLO_LIFETIME` (the pingback knows only pass and lifetime until the rename): item 2 must switch them to a One.
- A voucher code in a test is 12 Crockford characters (no I, L, O, U): `NE0000000001`, `PASS00000001`. `database.web.test.ts`'s `refusal(...)` inserts an accepted row: a loop needs a distinct key per row.
- Coverage tests insert licence rows straight into the database (`bought` in `licence-cover.web.test.ts`); `/purchase` refuses a kind not in `LICENCE_PRODUCTS` at the schema. A seat's `addedAt` is the deps clock: move it between joins. A token carries `codeLicence` for a TV on a code that holds something: an exact `toStrictEqual` on a token needs it.
- Never write `rm` on a path built with `..` or a variable (memory `bash-rm-variable-guard.md`); change files with Edit/Write, never a heredoc script.
- Read-only production query: `node "<wt>/artifacts/446-tools/prod-counts.cjs" "D:/My Secrets/Lablo/production.env" "<wt>/apps/web"` (`BEGIN READ ONLY … ROLLBACK`; copy and change the queries). 0 rows in the licence tables on 2026-12-10.
- `REVENUE_PAYMENT` is USD and a pingback names no country (`stores/paymentwall.ts:18-21`, :51). Samsung: a licence with no end is a Non-consumable; once-per-account not checked (90b3).
- Reading a CI trace: `gh api repos/Omarmarei/test-project/actions/artifacts/<id>/zip > a.zip`, unzip, then `trace.zip`; memory `iptv-ui-test-gotchas.md`.
- The live list previews 600 ms after the focus rests: wait for `live-preview` `data-previews` before changing config or sources in an e2e. Mock EPG slots are epoch-aligned.
- GitHub outage probe: `POST repos/Omarmarei/Lablo-docs/pulls -f head=no-such-branch-449 …` (500 down, 422 back). Never leave the repo public while waiting.
- Foreground `sleep` is refused; `MSYS_NO_PATHCONV=1` for `/path` args; `pnpm --dir apps/web start` survives TaskStop (`taskkill /T /F`).
- **No `jq`:** `gh … --jq`. Never run prettier; `git commit -F`; no `cd X && …` compounds; never end a reply on a status line without a tool call.
- **Before every commit:** whole `pnpm test` and `pnpm typecheck`, eslint on touched files, rights-names after `git add`, `git diff --cached --name-only`. Regenerated crypto vectors: memory `iptv-crypto-gotchas.md`.
- **Known flakes:** XX:59 text-fit; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217; under load phone-remote-api.spec.ts:2203, remote-page-api.spec.ts:2449, licence-phone-api.spec.ts:107.
- **Production has no `LABLO_WEB_PRICES` and no `LABLO_STORE_*`:** `/buy` is a 404 there.
- **The LG:** standby without warning; mute after every launch; ares tools via `pnpm --dir "<wt>/tools/device" exec ares-*`.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`: only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word; 90b2's is given ahead only under the conditions in RELAY's 90b2.

## Carry-forward reminders for Omar
- **Samsung follow-up:** he posts it on the reopened ticket (Q3 yes/no with Checkout present; confirm `sbox-checkoutapi` as DEV); record the answer in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open: it needs a TV that stays awake.
- **Pricing (step 90):** he enters the prices in Samsung DPI, Paymentwall and production's `LABLO_WEB_PRICES` (checklist item "The prices (decision 20)"); 90b5 adds the upgrade prices and Egypt's QR-only entry. **Until 90b2 is applied, he must not set `LABLO_WEB_PRICES` or store keys** (his word for the migration depends on no rows yet).
- **Step 89:** the mark is provisional until he gives a logo; French and Spanish words are drafts; Vercel skips PR previews (his setting).
- **Waiting on others:** Paymentwall's reply; when it answers, ask whether it covers LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist): brief the lawyer (terms change with One and Home, 90b5); the Samsung Partner application and DPI bank details once the registration number arrives; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 449 is next, 252 left.
