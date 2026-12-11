# Lablo IPTV: relay leg 478 opening prompt (written 2026-12-11 by leg 477)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#15 is the latest, merged**; none open).

## What leg 477 did (don't redo)
- **Planned 90e** (RELAY.md, under `- [ ] 90e.`: "Planned in leg 477" with its engineering choices, then 90e1, 90e2, 90e3 and a "Leg 477 (partial)" note).
- **90e1 done, `0c3600dd`:**
  - `sale.ts`: entries take `lock: true` (boolean; refused on `*`; kept only when true); `codeLock(prices, country)`; `HOUSEHOLD_ONLY_COUNTRIES` (EG) sells codes only when its entry locks; `SaleModel.open.lockedTo`; `createOrder` writes `lockedTo`.
  - Schema `WebOrder.lockedTo String?`; migration `apps/web/prisma/migrations/20261211120000_order_locked_to/` (`migration.sql` + `reverse.sql`), CHECK `WebOrder_lockedTo_country` (letters listed).
  - `licence.ts`: `useVoucher(..., where)` returns `elsewhere` for a locked code on a TV whose licence country (`ruleInputOf(tv, input).country`: the trial's country once its trial began, else the request's) differs, unless that TV already holds its licence; `redeemLicence` answers **403 `other_country`** (new `ApiError`).
  - TV: data's `LicenceFailure` gains `country` (a voucher's 403); `VoucherNotice` `country`; word `licence.voucherCountry` in en/ar/fr/es; focus on the field.
  - Support: `WebOrderFound.lockedTo`; the CLI's order lookup prints `its code works only on TVs in EG`; a reissue keeps the lock (same row).
  - Tests: `sale.test.ts`, `sale.web.test.ts` (describe "a website code locked to its country"), `database.web.test.ts`, `licence-reissue.web.test.ts`, `licence-service.test.ts`, `voucher.test.ts`. Green: lint, typecheck, `pnpm test` 21115, `test:web` 614.
- **90e2 partial, `0ed797c0`:** `BuyPage` prop `locked` (the country's name); `buy-locked` under the promise, `buy-gift-locked` under the gift tick (only with the address box); `apps/web/src/buy/country-name.ts` (`Intl.DisplayNames`); `app/buy/page.tsx` passes it; words `buy.locked` / `buy.giftLocked` in the phone catalogs (four languages); `buy.test.ts` (buy + phone-catalog 706 green, apps/web tsc and eslint green).
- Progress row `85a9d6f2`. Everything pushed while private.

## Your steps, in order
1. `git -C "<wt>" status`: clean apart from gitignored `artifacts/`. `log --oneline -4`: this handover's commit, `85a9d6f2`, `0ed797c0`, `0c3600dd`.
2. **Finish 90e2.** Grep `Leg 477 (partial)` in RELAY.md and read that line (its "Left for 90e2, in order" list) plus the "Planned in leg 477" block just above it. Read nothing else in RELAY.md. In order:
   - **Legal text** in `packages/protocol/src/legal-{en,ar,fr,es}.ts`: privacy "Your purchases" (`legal-en.ts:177`): an order on our website keeps the country its code is locked to, where its price locks; terms "Buying a licence" (`legal-en.ts:47-52`): a code bought on our website at a country's own price works only on TVs in that country. Sections under 620 chars (`legal.test.ts`). French: no-break space (U+00A0) before `:`.
   - **Runbooks:** `docs/runbooks/web.md` "The website sale" (the `lock` key, its refusals, Egypt's rule) and `docs/runbooks/licence.md` "What support does" (a refused website code: 403 `other_country`; the lookup line; no unlock tool).
   - **e2e:** `E2E_SALE_ENV`'s EG gets `lock: true` (`apps/web/test/web-db.ts:42`), then grep `apps/web/e2e` and `e2e/` for Egypt's code expectations (`buy-none`, `'EG'`, e.g. `apps/web/e2e/buy.spec.ts:904`) and update them. Add: `apps/web/e2e/buy.spec.ts` (phone in EG: `buy-locked` names Egypt, buys a One, pingback, scripted TV redeem with `x-vercel-ip-country: SA` → 403, `EG` → 200; a default-price code from SA → 200); `e2e/licence-website-api.spec.ts` (a TV through the front in SA types an EG code: `licence.voucherCountry` under the field, focus on the field; the front switched to EG, OK again → licensed). Add `setCountry(country: string | null)` to `ApiFront` (`e2e/api-front.ts`: sets `x-vercel-ip-country` on what it forwards; the TV's licence calls come from a worker, so page headers aren't enough).
   - **Checks:** whole `pnpm test`, `test:web`, `pnpm build:web` then `verify:web` (the `-api` specs run under e2e:web's `tv` project), `pnpm build:tv` (sizes: the new word is in licence.js and the language files; Tizen main.js was 492.0/500 KB), the text-fit check for the voucher screen's new line if text-fit covers voucher notices (grep `voucherUsed` in `e2e/text-fit*`).
   - **Mutants:** write the list first (`artifacts/mutate90e.py`, importing `artifacts/mutate87g1.py`'s runner as `mutate90c2.py` does; Postgres groups set `base.ENV['LABLO_TEST_DATABASE']`). Candidates: `lock === true && key === '*'` refusal; `own.lock !== true` in `saleOffers`; `codeLock`'s `=== true`; `lockedTo` in the create; the `order.lockedTo !== where` test; the `given` fallback; 403 vs another status; data's `answer.status === 403`; `voucherNotice`'s `country`; `lockedTo === null` in BuyPage; `household === null ? locked : null`.
   - **The PR** (its own: "one PR per feature"): body like `pr-body.md`; it **names the migration** and says it must reach production before the merge.
3. **90e3 `[needs Omar]`:** with CI green, end the leg as **needs-you**: "Apply migration `20261211120000_order_locked_to` to production (Neon), then merge PR #N? 1: yes / 2: not yet". Do NOT merge before the migration: the merge deploys code that reads `WebOrder.lockedTo` on every voucher redeem (Vercel's build runs no migration). On his yes: `pnpm --filter @lablo/web exec prisma migrate deploy` with the production `DATABASE_URL` (runbook `web.md` around line 374 says how; production values are never in `apps/web/.env`), check with `SELECT column_name FROM information_schema.columns WHERE table_name = 'WebOrder'` and the constraint by name, then merge, live check (`/v1/health` 200; `/buy` stays 404 until `LABLO_WEB_PRICES`), tick 90e.
4. Then **88** (grep `- \[ \] 88.`; its own PR), then **94** (grep `- \[ \] 94.`; spec `docs/design/admin-panel.md`). 94a's code and tests can be built before Omar's setup; its deploy waits for his actions: end that leg as needs-you.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, over `85a9d6f2`, `0ed797c0`, `0c3600dd`, `84be82e6`, `5c06bf13`, `ad204a74` (= origin/main). Pushed while private. No PR is open. `core.hooksPath` = `.githooks`.
- **Environment:**
  - Before any pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`. Web tests on Postgres: `export LABLO_TEST_DATABASE=lablo_test_478` (any `lablo_test_<x>`; 477 used `lablo_test_477`).
  - A single web test file: `pnpm exec vitest run -c vitest.web.config.ts apps/web/test/<file>` (Postgres) or `pnpm exec vitest run apps/web/test/<file>` (unit), from `<wt>` as cwd.
  - The Docker containers `lablo-web-*` are up. **`apps/web/.next` is stale** (BuyPage changed): `pnpm build:web` before any e2e:web.
  - The Prisma client was regenerated for `lockedTo` (`apps/web/src/generated` is gitignored).
- **Scripts** are in `C:/Users/Omarm/.claude/jobs/3f79a614/tmp/`. Copy them into your job tmp, then `sed -i 's#jobs/3f79a614/tmp#jobs/<yours>/tmp#g'`:
  - `gate.sh` (lint, typecheck, test), `verify.sh`, `test-e2e.sh`, `build.sh`;
  - `e2e-some.sh <log> <specs…>` (chromium), `e2e-web-one.sh <log> "<specs> --project=tv" [grep]`;
  - `verify-web.sh`, `build-web.sh`, `wait-ci.sh <PR>`, `wait-deploy.sh <sha>`; `pr-body.md` is PR #15's (a format to copy).
  - `patch_*.py` there are this leg's patch scripts (a pattern: `patch(rel, [(old, new)])` with an exact-count assert).
- Logs carry colour codes: read them through `sed -e 's/\x1b\[[0-9;]*m//g'`.

## CI and the merge (each PR)
**One `gh` visibility or merge call per Bash call, each in its own message.**
1. Push while private, then scan: `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` and `... origin/main..HEAD` (exit 0 = clean).
2. Flip public: `gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`.
3. `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`.
4. Wait with the **Monitor tool** (not a background loop). Print each finished job; exit on `pending == 0` with `gate` present; start with `timeout 40 tail -f /dev/null;`. A 30-minute Monitor expires before CI ends (~33 min): re-arm it.
5. **A failure:** `gh pr checks <N> -R … --json name,link,bucket`; `gh run view <run> -R … --job <job> --log-failed`. A known flake: `gh run rerun <run> -R … --failed` while public. A flake that fails again on the rerun is a race: fix the spec.
6. **Green:** for 90e, flip private and end as needs-you (step 3 above) — the merge waits for the migration. For other PRs: `gh pr merge <N> -R Omarmarei/test-project --merge`; `gh api repos/Omarmarei/test-project/pulls/<N> --jq '"\(.merged) \(.merge_commit_sha)"'`; flip private; `gh repo view … --json visibility`.
7. **After a merge:** `wait-deploy.sh <merge sha>`, a live check, `git fetch`, `merge --ff-only origin/main`, tick with a row at RELAY.md's end, commit, scan, push while private.
- **A fix to an open PR:** push while private is impossible to test in CI; scan, flip public, then push.

## Decisions taken (don't re-argue)
- **Leg 477's engineering choices for 90e (Omar can overrule):** the lock is decided at the sale and kept on the order (a price change never re-locks or frees a sold code); EG still sells no code without `lock: true`; a TV's licence country = `ruleInputOf`'s (no rule locks today, so the request's: a VPN can pass, 94c adds VPN signs); refusal 403 `other_country` before any write; the same TV re-redeeming its own locked code gets its token; the gift note shows only with the address box (on Vercel the box shows only where mail is set up); production migration before the merge.
- **2026-12-11, Omar (side session iptv-8f), decision 21:** the admin panel (step 94) at `joudy.lablo.net`; TV orders signed only on his PC; TV ID only, no MAC addresses; passkey + TOTP + paper recovery codes; latest country, history, VPN signs; sealed codes readable in the panel. Full list in RELAY.md Phase 24 and the spec.
- **2026-12-11, Omar:** one PR per feature (90e, 88 each their own).
- **2026-12-10, Omar, step 90:** Q1-Q7 option 1. One (1 TV, US$12.99), Home (5 TVs, US$24.99); Q7: Egypt's price sells to a TV's QR; with 90e also as codes locked to Egypt.
- Earlier engineering choices: leg 475 (a refused upgrade that finds a Home closes the Buy screen), leg 474 (a covered TV is offered the upgrade alone), leg 476 (the admin spec's password line reworded).
- **Omar:** "Always merge without my confirmation" (but production migrations stay his word each time). No more secrets reminders. Cap 700.

## Gotchas
- **Production migration BEFORE the merge** when the code reads the new column (memory `iptv-web-backend-gotchas`, leg 477 section).
- **`BuyPage`'s `model` has its own type** (`BuyOffer`), not `SaleModel`; `database.web.test.ts` pins every table's columns and each CHECK by name.
- **Test files that compare a whole `WebOrder` row** (`toStrictEqual` of `orderRow`) need `lockedTo: null`: `sale.web.test.ts:228` and `licence-reissue.web.test.ts:239` were fixed; grep for others if a new spec reads the row.
- **A new TV button breaks older `-api` walks** (grep `e2e/*-api.spec.ts` for `'licence-close']` and `i <= 3`). 90e adds no button, only a notice line.
- **Tizen main.js is at 492.0 of 500 KB.** Prefer lazy files.
- **The `-api` specs run only under e2e:web's `tv` project.** `pnpm build:web` first when `.next` is stale (it is now).
- **The phone catalog's `t()` wraps each `{param}` in FSI…PDI:** compare against `t(lang, key, {country})`, not a hand-built string.
- **Samsung purchases can't reach the real server in e2e.** **Every Buy-screen purchase runs a create first.** **`paidFor` vs `paidArrived`.**
- **A Vitest worker crash is not a red test** (`ERR_IPC_CHANNEL_CLOSED`, every test ✓, no `Test Files` total): rerun.
- **Background runs get reaped for memory while the leg is idle.** Check narrowly in the foreground.
- **A new spec that sets a reminder in the guide must use `e2e/reminder-clock.ts`.**
- **Patch scripts:** write them with Write (backslash-u escapes and heredocs get mangled), python with `newline=''`.
- **Known flakes:** `player-media.spec.ts:937`, `live-preview.spec.ts:235/236`, `search-throttled.spec.ts`; under load: `channel-logos.spec.ts:121`, `backup-api.spec.ts:264` (ar), `sync-tvs-api.spec.ts:666`, `phone-remote-api:2203`/`:2500`, `remote-page-api:2449`/`:2509`, `licence-phone-api:107`, `licence-household.spec.ts:131`, `backup-settings.spec.ts:290`, `backup.spec.ts:106` (ar).
- **The context check is at 270k.** Leg 477 hit it after ~2 hours of work (planning ~110k). Log all output to files and read only summaries; never grep `apps/web/src/generated` (one line is the whole schema).
- **Shell:** foreground `sleep` is refused (use `timeout N tail -f /dev/null`); no `jq` (use `gh --jq`); no `cd X && …` compounds; never end a reply on a status line without a tool call, unless a background command or Monitor is running.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.
- Answer Omar in the reply where he asks; a decision goes through AskUserQuestion (in his tab) or a numbered needs-you question.
- A peer session's relayed decision: verify it in that session's transcript, then write it into RELAY.md.

## Carry-forward reminders for Omar
- **90e's migration** (`20261211120000_order_locked_to`: one nullable column + a CHECK) will need his one-word OK before 90e's PR merges.
- **Prices:** `LABLO_WEB_PRICES` can be set now (example in runbook web.md "The website sale"); until then the live `/buy` is 404. With 90e, Egypt's entry needs `"lock": true` to sell codes on the website (without it, Egypt sells only through the TV's QR). Samsung's DPI portal and Paymentwall need a `LABLO_HOME_UPGRADE` item before the TVs can sell the upgrade.
- **Admin panel (step 94):** his setup before 94a's deploy: the Vercel project and env for `apps/admin`; DNS and a Cloudflare Access app for `joudy.lablo.net`; the admin database; the `lablo_admin` password; enrolling his passkeys and authenticator; printing the recovery codes.
- **Lawyer:** the terms changed for One and Home, and 90e adds a country-lock sentence; brief them from lablo.net's `/terms` and `/privacy` (checklist "Counsel"). Step 94 will add privacy lines.
- **Press these keys (92e, live)**, in `pnpm dev`: Live, a group on the rail, then Search (or BLUE): "In <group>"; DOWN goes to "Search everything". Movies: UP to the magnifier.
- **Seen, not fixed:** in Arabic the website's US price reads `$US 24.99` (the RTL button doesn't isolate the price; fix: LRI…PDI around it).
- **Samsung follow-up** (reopened ticket): Q3 yes/no with Checkout present; `sbox-checkoutapi` as DEV; what `buyItem` answers for an owned Non-consumable. Record the answers in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open (it needs a TV that stays awake).
- **Drafts worth a native look:** the French and Spanish words; the Arabic One/Home sentences; the upgrade's words; 90e's lock lines (`buy.locked`, `buy.giftLocked`, `licence.voucherCountry`).
- **Waiting on others:** Paymentwall's reply.
- **His next manual items** (omar-checklist): the lawyer brief; the Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, Neon Launch if needed. **The config expires on 2027-06-07.**
- **Legs:** cap 700; leg 478 is next, 222 left. 90e: 1-2 more legs plus his word on the migration; 88: about 2; step 94: about 27-34.
