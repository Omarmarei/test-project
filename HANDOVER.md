# Lablo IPTV: relay leg 451 opening prompt (written 2026-12-10 ~23:55 Cairo by leg 450)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1` since the 2026-12-10 rewrite): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it. Pull before editing, commit with the no-reply address, push its `main` directly.
- **Commit IDs and PR numbers written before 2026-12-10 are the archive's:** map one with `grep ^<old id> "D:/Claude Code PlayGround/Lablo-docs/rewrite/commit-map.txt"`. PR numbers here restart at #1 (#4 is the latest, merged).

## Your step: RELAY step 90b1, continued ("Left in 90b1" item 2a, then 3, then 4)
Read **RELAY.md lines 5826–5861** (90b1: its Done-when, the progress blocks of legs 447–**450**, and "Left in 90b1") and **5862–5864** (90b2, with **Omar's word given ahead and its conditions**). Only if you need the why: 5769–5788 (decision 20) and 5789–5825 (Omar's Q1–Q7). Nothing else of the plan.
- **Done:** leg 447 `f82ca3f` (kinds, `codeCover`, the migration `apps/web/prisma/migrations/20261210120000_one_and_home/`, applied nowhere); leg 448 `83be6ad` (`POST /v1/licence/payment`); leg 449 `2c69df26` (the start's e2e); **leg 450 `ef327509`**: the One/Home rename everywhere (source + ~90 test files, crypto vectors regenerated, docs), a mail throw on an old `pass` order fixed, 90b2 rehearsed on local Docker (all as planned; script `<wt>/artifacts/450-tools/rehearse-90b2.mjs`, gitignored). Checks on it: `pnpm test` 21066 passed, `pnpm typecheck` green, `pnpm test:web` 629 passed, eslint on all 120 changed files, rights-names; fake-server TV e2e 39 + text-fit 8 green.
- **Next, in order:**
  1. **Item 2a, the e2e not run yet** (`pnpm build:web` was run on this tree before the last small source edits in `lost-code.ts`/`buyer-mail.ts`/`stand-in`: **rebuild first**). With `playwright.web.config.ts` (runbook web.md "e2e"): TV `e2e/licence-{buy,mail,paymentwall,phone,reinstall,samsung,two-tvs,voucher,website}-api.spec.ts`, `e2e/sync-tvs-api.spec.ts`; website `apps/web/e2e/{buy,licence,remind,lost-code}.spec.ts`. Then `pnpm build:tv` and `e2e/crypto-vectors.spec.ts` (the vectors changed). Agents wrote these specs and could not run them: expect fixes. Agent D's notes: three `-api` specs now send an extra licence check from Node (`tvId`, `secret`, `platform`, `appVersion`); `licence-mail-api` now redeems a pass voucher (the reminders row shows only for a licence that ends).
  2. **Item 3, the admin CLI** (plan in RELAY's "Left in 90b1" item 3): `LicenceRow`/`LICENCE_FIELDS` + `tvIdHash`, `coveredTvIdHash` (`apps/web/src/server/reissue.ts:19-29`); `licenceLines` prints `covers TV <hash> first` for a `one`; `refundCommand` (`apps/web/admin/licence-cli.ts:378-415`, both paths, dry run too) lists each `upgrade` the refund leaves with no `one` and its `pnpm licence refund --licence N`; "Made 1 one voucher" reads "Made 1 One voucher" (`licence-admin.web.test.ts:194, 201, 215, 218, 223`). Tests in `licence-admin.web.test.ts`; exact-row tests may need the two new fields.
  3. **Item 4:** the PR, CI, 90b2 on production under Omar's conditional word, the merge (below).
- At the context check, make a mid-step stop: commit only green work, update the progress block under 90b1, hand over.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `ef327509` → `0a1b58d6` → `907d08f1` → `2c69df26` …, based on `87f8e15` (main's merge of #4). Pushed. `origin/main` = `87f8e15`. Clean tree.
- Untracked but gitignored: `artifacts/447-tools/mutate-cover.mjs`, `artifacts/448-tools/mutate-start.mjs`, `artifacts/449-tools/rename-wip.patch` (obsolete now), `artifacts/450-tools/rehearse-90b2.mjs`.
- The repo **PRIVATE**; no PR open; `core.hooksPath` = `.githooks`. Docker's `lablo-web-*` containers up (postgres healthy). Local databases `lablo_test_a`/`lablo_test_b` exist from the agents' runs (harmless; dropped by their next run).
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
- **Engineering choices (Omar can overrule):** coverage computed at every token, never stored; the TV records its own payment start; `WEB_PRODUCTS` one/home, the TV's `STORE_PRODUCTS` one/home, floors 3/5/2 US$, draft words until 90b3/90b4; **leg 450:** the migration keeps `pass` in `WebOrder_kind` (as planned, so Omar's word holds), and the mail queries skip a `pass` order instead; a TV's own running pass counts as covered, so the code's One goes to another TV (covers more TVs).

## Gotchas
- **New (leg 450):** `pnpm typecheck` stops at the root tsc's first failure; `pnpm -r --no-bail --workspace-concurrency=4 run typecheck` lists every package's errors.
- **New (leg 450):** `| tail` hides eslint's exit code: read its output, not `$?`.
- **New (leg 450):** `pnpm test:web` takes `LABLO_TEST_DATABASE=lablo_test_<x>` for a second run at once (memory `iptv-web-backend-gotchas.md`, with the migration-rehearsal recipe).
- **New (leg 450):** any new raw SQL read of `WebOrder.kind` must filter `kind IN ('one','home')` (an old `pass` row has no website words).
- The e2e config server's licence stand-in answers only its listed paths: `/v1/licence/payment` falls through, the TV's start fails, and the buy goes on. It gives every TV the household's licence (it doesn't model which TV a One covers) and keeps a Home over a later One.
- The real-API e2e reads `lablo_e2e` through `pg` loaded from `apps/web` (`createRequire(path.join(WEB, 'package.json'))('pg')`), as `licence-paymentwall-api.spec.ts` does. The phone QR's POST order is household 200, payment 204, mail-link 200.
- The TV licence page still heads a One or a Home "Lifetime licence" (`licence.lifetime`, until 90b3); website words are drafts (90b4); `/remind`, the QR reminders box and `reminders.ts`' pass words stay until Q6's step.
- The licence worker's `exchange` counts only 200 and 409 as answers: a 204 comes back as `{ failure: 'status', status: 204 }`.
- A voucher code in a test is 12 Crockford characters (no I, L, O, U). Coverage tests insert licence rows straight into the database; a token carries `codeLicence` for a TV on a code that holds something.
- Never write `rm` on a path built with `..` or a variable; change files with Edit/Write, never a heredoc script.
- Read-only production query: `node "<wt>/artifacts/446-tools/prod-counts.cjs" "D:/My Secrets/Lablo/production.env" "<wt>/apps/web"` (`BEGIN READ ONLY … ROLLBACK`). 0 rows in the licence tables on 2026-12-10.
- Reading a CI trace: `gh api repos/Omarmarei/test-project/actions/artifacts/<id>/zip > a.zip`, unzip, then `trace.zip`; memory `iptv-ui-test-gotchas.md`.
- GitHub outage probe: `POST repos/Omarmarei/Lablo-docs/pulls -f head=no-such-branch-451 …` (500 down, 422 back). Never leave the repo public while waiting.
- Foreground `sleep` is refused; `MSYS_NO_PATHCONV=1` for `/path` args; `pnpm --dir apps/web start` survives TaskStop (`taskkill /T /F`).
- **No `jq`:** `gh … --jq`. Never run prettier; `git commit -F`; no `cd X && …` compounds; never end a reply on a status line without a tool call.
- **Before every commit:** whole `pnpm test` and `pnpm typecheck`, eslint on touched files, rights-names after `git add`, `git diff --cached --name-only`.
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
- **Pricing (step 90):** he enters the prices in Samsung DPI, Paymentwall and production's `LABLO_WEB_PRICES` (checklist item "The prices (decision 20)", updated by leg 450 with the ids `LABLO_ONE`, `LABLO_HOME`, `LABLO_HOME_UPGRADE`, the keys `one`/`home` and the floors). **Until 90b2 is applied, he must not set `LABLO_WEB_PRICES` or store keys.**
- **Step 89:** the mark is provisional until he gives a logo; French and Spanish words are drafts; Vercel skips PR previews (his setting).
- **Waiting on others:** Paymentwall's reply; when it answers, ask whether it covers LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist): brief the lawyer (terms change with One and Home, 90b5); the Samsung Partner application and DPI bank details once the registration number arrives; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 451 is next, 250 left.
