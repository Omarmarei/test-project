# Lablo IPTV: relay leg 448 opening prompt (written 2026-12-10 ~22:35 Cairo by leg 447)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1` since the 2026-12-10 rewrite): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it. Pull before editing, commit with the no-reply address, push its `main` directly.
- **Commit IDs and PR numbers written before 2026-12-10 are the archive's:** map one with `grep ^<old id> "D:/Claude Code PlayGround/Lablo-docs/rewrite/commit-map.txt"`. PR numbers here restart at #1 (#4 is the latest, merged).

## Your step: RELAY step 90b1, continued ("Left in 90b1", item 1, then item 2 if room)
Read **RELAY.md lines 5769–5788** (decision 20), **5789–5825** (step 90: 90a's findings, the plan's choices, Omar's answers Q1–Q7) only if you need the why, and **5826–5844** (90b1: the Done-when, **leg 447's progress block and "Left in 90b1"**, then 90b2 with **Omar's word given ahead and its conditions**). Nothing else of the plan.
- **Done (leg 447, `f82ca3f`):** the protocol's `LICENCE_KINDS` and the token's optional `codeLicence`; the server's `codeCover` (`apps/web/src/server/licence.ts`, used by `tokenFor` for every seated TV); `/purchase` and the redeem write `Licence.coveredTvIdHash`; the migration `apps/web/prisma/migrations/20261210120000_one_and_home/` (`migration.sql` + `reverse.sql`, applied nowhere); 13 coverage tests in `apps/web/test/licence-cover.web.test.ts` (11 mutants killed: `node <wt>/artifacts/447-tools/mutate-cover.mjs <wt>`).
- **Transitional on purpose until the rename (item 2):** `LICENCE_PRODUCTS` is still `['pass', 'lifetime']`; the token union still has `lifetime`; `holdingOf` treats `lifetime` as Home; `WebOrder_kind` in the migration still lists `lifetime`. Remove all four in item 2.
- **Item 1, the payment start (the plan's choice changed by leg 447, written in RELAY):** there is **no `/v1/licence/payment` route**; LG pays inside Paymentwall's Smart TV SDK on the TV (`packages/platform-webos/src/paymentwall.ts`, header comment lines 1–30: `userId` = the household's 64 hex), so the server hears of it only at the pingback (`paymentwallPingback`, `licence.ts` ~830–875). Build: redefine `paymentStartRequestSchema` (protocol `licence.ts` ~222; its samples `packages/protocol/src/samples.ts:496–505`, `check-samples.ts:95`) as `tvFields + householdFields`; a route `apps/web/src/app/v1/licence/payment/route.ts` (copy `purchase/route.ts`) → a handler that proves the TV and the household's `auth`, checks the TV is seated there, upserts `PaymentStart(householdId, tvIdHash, createdAt)` (model in `apps/web/prisma/schema.prisma`; table already in the migration) and answers 204; the household pingback reads the row if younger than a new `PAYMENT_START_MS` (7 days) into the new row's `coveredTvIdHash`. Server tests first (LG start then pingback → that TV covered; a stale or missing start → the earliest uncovered TV). Then the TV calls it itself (the licence service in `packages/data`, when LG's form opens and when the phone QR shows; `apps/tv/src/licence/screens/phone.ts` ~60); a failed call never blocks a purchase; the QR URL stays as it is (213-byte limit untouched). e2e: `e2e/licence-paymentwall*.spec.ts`, `e2e/licence-phone*.spec.ts`.
- **Item 2, the rename:** the full file list is in RELAY's "Left in 90b1" item 2 (store ids, floors per product, `sale.ts`, the raw-SQL literals in `buyer-mail.ts:302` and `reminders.ts:178, 185, 195`, ~70 files from `git grep -c "lifetime\|LABLO_PASS_1Y\|LABLO_LIFETIME"`, most of them tests). Then item 3 (admin CLI) and item 4 (90b2's database runs, the PR, CI, the production migration, the merge).
- 90b1 is still more than one leg. At the context check, make a mid-step stop: commit only green work, update the progress block under 90b1 in RELAY, hand over.

## What leg 447 did
- Commits: `1124b35` (Omar's 90b2 word recorded), `f82ca3f` (90b1 part 1), `cd6ceeb` (RELAY progress and the rest in order), then this handover's. Pushed; no PR; no deploy; no production change.
- Checks run on `f82ca3f`: `pnpm test` 21030 passed, `pnpm typecheck` green, `pnpm test:web` 609 passed, eslint on the touched files, rights-names after `git add`, secrets scan clean. No e2e run yet (the TV side hasn't changed beyond `licence-state.ts`).
- **Omar, from his phone mid-leg:** first said he was away from the PC (nothing is needed from him there, no password); then **"You have my yes proceed"** for the 90b2 production migration. Recorded at RELAY 5843 with conditions: apply without asking again only if, on the day, the rolled-back dry run shows 0 rows in Licence, Voucher and WebOrder, the pre-flight holds (no `LABLO_WEB_PRICES`, no `LABLO_STORE_*`), and the migration is the planned one; still only after the PR's CI is green and before its merge. Anything else: needs-you with the counts.

## Git state to expect
- `<wt>` clean at this handover's commit, on top of `cd6ceeb` → `f82ca3f` → `1124b35` → `5c4368d` …, based on `87f8e15` (main's merge of #4). Pushed to `origin/relay/iptv-20261101-214120`. `origin/main` = `87f8e15`.
- Untracked but gitignored: `<wt>/artifacts/447-tools/mutate-cover.mjs`. The generated Prisma client (`apps/web/src/generated`, gitignored) was regenerated for the new column and table: after any schema edit run `pnpm --dir "<wt>/apps/web" exec prisma generate`.
- The repo **PRIVATE**; no PR open; `git -C "<wt>" config core.hooksPath` = `.githooks`. Docker's `lablo-web-*` containers were up (postgres healthy).
- Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`. For e2e, `export LABLO_E2E_PORT=5395`. `test:web` needs Docker (`pnpm web:db`, `pnpm web:stand-ins` if they're down); a single web file: `pnpm exec vitest run -c vitest.web.config.ts <file>` from `<wt>`.

## CI and the merge (every PR)
1. **Scan:** `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (no output, exit 0 = clean), after the push too.
2. Push while private; flip public **alone in its Bash call** (`gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`); `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --body-file …`; poll `gh pr checks <N> -R Omarmarei/test-project --json name,bucket --jq …` in a bounded background loop (15 checks). PR #4's took ~22 minutes.
3. **Green:** flip private; then 90b2 on production under Omar's conditional word (dry run with `<wt>/artifacts/446-tools/prod-counts.cjs`, copied and changed; apply; query `pg_constraint` and `information_schema.columns`); then flip public, `gh pr merge <N> -R Omarmarei/test-project --merge` **alone in its call**, confirm `gh api repos/Omarmarei/test-project/pulls/<N> --jq .merged`, flip private alone in its call. **Never merge 90b1 before the migration is applied** (every merge deploys; the code reads the new column).
4. `gh api repos/Omarmarei/test-project/commits/<sha>/status` until Vercel is success (~1 minute); a live check on lablo.net.
5. Fetch, `merge --ff-only origin/main`, tick, commit, push while private.
6. **Step 91's last check rides on this PR:** it ticks when CI passes with no rerun of `config-blocklist-play` or `reminders` (RELAY 5757–5768); a failure there reopens step 91 (read the trace first).

## Decisions taken (don't re-argue)
- **2026-12-10, Omar, step 90's questions (all option 1):** Q1 a One covers the TV that paid or typed its code; Q2 the pass is a voucher kind only; Q3 beta vouchers are Home; Q4 Home first on the trial-ended screen, focus on Home with 2+ TVs; Q5 One, Home and the upgrade as Samsung Non-consumables; Q6 the pass reminder mails, the TV's "Get reminders by email" and `/remind` go (code mail and "Lost your code?" stay); Q7 "Buy on your phone" from Egypt at Egypt's price from launch (QR route only until 90e).
- **2026-12-10, Omar:** the 90b2 migration's word given ahead, with the conditions above; "always merge without my confirmation"; no more secrets reminders; the fields' line stays; the history rewrite into `test-project`; cap 700.
- **Leg 447's engineering choices (Omar can overrule):** coverage is computed at every token, never stored (a One's paying TV gets it back when it rejoins); the TV records its own payment start (no TV in the QR); `coveredTvIdHash` is written for every purchase and redeem, read only for a One; `codeLicence.ones` is capped at 5.
- **Decision 20:** One (1 TV, US$12.99) and Home (5 TVs, US$24.99), paid once; 6-week trial kept; local prices and the upgrade at the difference built from launch.
- **Decision 18:** every merge to `main` deploys production; migrations additive and each needs his word; free tiers until the first paid sale; Frankfurt; Paymentwall alone; info@lablo.net. **Domains:** `lablo.net`, the relay `https://relay.lablo.net`. Never use or mention lablo.stream.

## Gotchas
- **New (leg 447):** a voucher code in a test is 12 Crockford characters (no I, L, O, U): `ONEVOUCHER01` gets a 400 at the schema. Use `NE0000000001`, `PASS00000001`.
- **New (leg 447):** `database.web.test.ts`'s `refusal(...)` really inserts an accepted row: a loop needs a distinct key per row.
- **New (leg 447):** coverage tests insert licence rows straight into the database (`bought` in `licence-cover.web.test.ts`); `/purchase` refuses a kind not in `LICENCE_PRODUCTS` at the schema. A seat's `addedAt` is the deps clock: move it between joins.
- **New (leg 447):** a token now carries `codeLicence` for a TV on a code that holds something: an exact `toStrictEqual` on a token needs it (two web tests changed for it).
- **New (leg 447):** never write `rm` on a path built with `..` or a variable: the safety check refuses it (memory `bash-rm-variable-guard.md`); and change files with Edit/Write, never a heredoc script.
- Read-only production query: `node "<wt>/artifacts/446-tools/prod-counts.cjs" "D:/My Secrets/Lablo/production.env" "<wt>/apps/web"` (`BEGIN READ ONLY … ROLLBACK`; copy and change the queries). 0 rows in the licence tables on 2026-12-10.
- `REVENUE_PAYMENT` is USD and a pingback names no country (`stores/paymentwall.ts:18-21`, :51).
- Samsung: a licence with no end is a Non-consumable; once-per-account not checked (90b3).
- Reading a CI trace: `gh api repos/Omarmarei/test-project/actions/artifacts/<id>/zip > a.zip`, unzip, then `trace.zip`; memory `iptv-ui-test-gotchas.md`.
- The live list previews 600 ms after the focus rests: wait for `live-preview` `data-previews` before changing config or sources in an e2e. Mock EPG slots are epoch-aligned.
- GitHub outage probe: `POST repos/Omarmarei/Lablo-docs/pulls -f head=no-such-branch-448 …` (500 down, 422 back). Never leave the repo public while waiting.
- Foreground `sleep` is refused; `MSYS_NO_PATHCONV=1` for `/path` args; `pnpm --dir apps/web start` survives TaskStop (`taskkill /T /F`).
- **No `jq`:** `gh … --jq`. Never run prettier; `git commit -F`; no `cd X && …` compounds; never end a reply on a status line without a tool call.
- **Before every commit:** whole `pnpm test` and `pnpm typecheck`, eslint on touched files, rights-names after `git add`, `git diff --cached --name-only`. Regenerated crypto vectors: memory `iptv-crypto-gotchas.md`.
- **Known flakes:** XX:59 text-fit; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217; under load phone-remote-api.spec.ts:2203, remote-page-api.spec.ts:2449, licence-phone-api.spec.ts:107.
- **Production has no `LABLO_WEB_PRICES` and no `LABLO_STORE_*`:** `/buy` is a 404 there.
- **The LG:** standby without warning; mute after every launch; ares tools via `pnpm --dir "<wt>/tools/device" exec ares-*`.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`: only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word; 90b2's is given ahead only under the conditions at RELAY 5843.

## Carry-forward reminders for Omar
- **Samsung follow-up:** he posts it on the reopened ticket (Q3 yes/no with Checkout present; confirm `sbox-checkoutapi` as DEV); record the answer in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open: it needs a TV that stays awake.
- **Pricing (step 90):** he enters the prices in Samsung DPI, Paymentwall and production's `LABLO_WEB_PRICES` (checklist item "The prices (decision 20)"); 90b5 adds the upgrade prices and Egypt's QR-only entry. **Until 90b2 is applied, he must not set `LABLO_WEB_PRICES` or store keys** (his word for the migration depends on no rows yet).
- **Step 89:** the mark is provisional until he gives a logo; French and Spanish words are drafts; Vercel skips PR previews (his setting).
- **Waiting on others:** Paymentwall's reply; when it answers, ask whether it covers LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist): brief the lawyer (terms change with One and Home, 90b5); the Samsung Partner application and DPI bank details once the registration number arrives; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 448 is next, 253 left.
