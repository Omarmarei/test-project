# Lablo IPTV: relay leg 453 opening prompt (written 2026-12-11 ~03:00 Cairo by leg 452)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#5 is the latest, merged**).

## What leg 452 did (don't redo)
- **Planned step 90b3** in RELAY.md (the sub-block "Leg 452's plan (2026-12-11)" under 90b3): the states × screens table, every word, Q4's order and focus, and the split into **90b3a** (TV screens and words) and **90b3b** (Samsung's once-per-account rule, Q5). Committed `8bfff404`, pushed.
- **Wrote 90b3a's source, UNCOMMITTED** (it is not green yet): 19 files modified in `<wt>` (listed below). Backup: `<wt>/artifacts/452-tools/90b3a-wip.patch` (gitignored; `git apply` it only if the tree lost the changes).

## Your step: finish 90b3a (RELAY step 90b3)
Read **RELAY.md: grep `Leg 452's plan`** and read from there to the line `**90b3b (next leg):**` (about 25 lines: the plan, then "Progress (leg 452)" with what is done and the ordered "Left" list). Nothing else of the plan.

**The uncommitted files (expected in `git status`, all leg 452's):** `packages/data/src/{licence-state.ts, licence-state.test.ts, licence-service.test.ts, client.ts, index.ts}`; `apps/tv/src/licence/licence-schedule.ts`; `apps/tv/src/i18n/{en-licence.ts, ar.ts, fr.ts, es.ts}`; `apps/tv/src/licence/screens/{LicencePage.tsx, LockCard.tsx, lock-card.ts, licence.ts, buy.ts, BuyScreens.tsx, licence-page.test.ts, lock-card.test.ts}`. Anything else in `git status`: stop as needs-you.

**What the source does now:**
- `LicenceStatus` gains optional `kind` (`one`/`home`/`pass`, set only while licensed) and `code` (the token's `codeLicence`, while the token holds), set only when present so old `toEqual` literals stay valid; `LicenceView` carries both (optional); `onesElsewhere(view)` = the code's Ones when this TV is in trial or locked on a One code, else 0.
- `elsewhereText(i18n, view)` (exported from `LicencePage.tsx`): `licence.oneElsewhere` / `licence.onesElsewhere`; drawn as `licence-elsewhere` (Licence page, between the line and the seats), `licence-lock-elsewhere` (lock card, under the reason; `lock-card.ts` takes a `view` option, `licence.ts` passes it), `licence-buy-elsewhere` (Buy screen, above `licence-buy-promise`; `licence-buy-body` and `licence-buy-refund` are gone).
- Headings: a One "One licence" / `licence.oneLine`, a Home "Home licence" / `licence.homeLine`, a pass "1-year pass" (a pass past its end: `licence.passOver`). `licence.lifetime` and `licence.forever` are removed; `licence.over` and `lock.over` say "Your free trial has ended"; `licence.seats` "TVs on your Lablo code: {n} of {max}"; `licence.about` "… Up to 5 TVs can share one code."
- Buy screen: `homeFirst(shelf)` (Home, then One, then anything else as listed), focus `focusedOffer(offers, view)`: Home when `view.seats >= HOME_FOCUS_TVS` (2), else One, else index 0. Offer lines "All your TVs, up to 5." / "This TV."; the promise "Paid once. Moves to your next TV. Refund within 14 days."

**Next, in order** (the RELAY "Left" list):
1. `apps/tv/src/licence/screens/buy.test.ts` (~10 failures: rows now Home first; the focus starts on One below 2 TVs; its "as drawn" tests read `licence-buy-body`/`-refund`). Add tests: `homeFirst` (store order one/home and home/one, an unknown product kept after), `focusedOffer` (seats 0, 1, 2, 5; a shelf missing the wanted offer → 0), the elsewhere and promise lines drawn. Then `household.test.ts` and the seats tests ("TVs on this licence", `licence.about`), and a `onesElsewhere` test in `licence-schedule.test.ts`. Run `pnpm exec vitest run apps/tv/src/licence apps/tv/src/i18n packages/data/src/licence test/licence-worker-bundle.test.ts`, then the whole `pnpm test` and `pnpm typecheck`. **Commit then** (the first green point).
2. The e2e: root tsc lists every spec that names `licence.lifetime`, `licence.forever`, `licence.buyBody`/`buyRefund`. `remote.go(key, path)` presses once, then expects the focus: the Buy screen now opens on `licence-buy/offers/1` (One) below 2 TVs and `offers/0` (Home) from 2, so every `go('OK', 'licence-buy/offers/0')` and the Home/One choices that follow change (`grep -rn "licence-buy/offers/" e2e/`: buy, buy-api, lock, paymentwall(-api), phone(-api), reinstall(-api), reviewer, samsung(-api), website-api, text-fit :926-982). The heading after a purchase is `licence.home` or `licence.one` per the product bought (check each spec's `product` assertion). `licence-household.spec.ts:150` has the seats words. The fake-server stand-in gives every TV the household's licence; coverage is real only in the `*-api` specs.
3. A new e2e of the uncovered TV (a `*-api` spec, `playwright.web.config.ts`, needs `pnpm build:web` and `pnpm web:db`): TV A buys a One; TV B joins the code: `licence-elsewhere` on its Licence page, the Buy screen focused on Home, and after its trial ends the lock card's `licence-lock-elsewhere`.
4. Text-fit of the Licence page, lock card and Buy screen in en/ar/fr/es at Larger text; look at the screenshots; the mutants listed first (e.g. `homeFirst` keeping store order, `HOME_FOCUS_TVS` 3, `onesElsewhere` for licensed, `withCode` dropped, the `ones === 1` choice), each kill read.
5. Then 90b3b (Samsung Q5), then the PR with CI (below).
- At the context check: commit only green work, update the progress block under 90b3, hand over.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `8bfff404` (90b3's plan) → `582a9b83` → `413280b7` → `5ee686af` (main's merge of #5). Pushed. `origin/main` = `5ee686af`. The 19 uncommitted files above.
- Gitignored tools: `artifacts/452-tools/90b3a-wip.patch`; `artifacts/451-tools/` (CLI mutants, the production dry run), older `446-`/`447-`/`448-`/`450-tools`.
- The repo **PRIVATE**; no PR open; `core.hooksPath` = `.githooks`. Docker's `lablo-web-*` containers up.
- Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`. For e2e, `export LABLO_E2E_PORT=5395`. A single web test file: `pnpm exec vitest run -c vitest.web.config.ts <file>` from `<wt>`.

## CI and the merge (every PR)
1. **Scan:** `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (exit 0 = clean), after the push too.
2. Push while private; flip public **alone in its Bash call** (`gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`); `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --body-file …`; wait with a bounded background loop (write a script: 60 tries × 60 s, break when ≥ 11 checks and none pending). 15 checks, about 22 minutes.
3. **A failure:** read the failed job's log (`gh run view <run> --log-failed`) first. A text-fit or reminders failure at XX:59 UTC is the known trap: `gh run rerun <run> --failed`.
4. **Green:** flip private; flip public, `gh pr merge <N> -R Omarmarei/test-project --merge` **alone in its call**, confirm `gh api repos/Omarmarei/test-project/pulls/<N> --jq .merged`, flip private alone in its call. Merges need no word from Omar.
5. `gh api repos/Omarmarei/test-project/commits/<sha>/status` until Vercel is success (~1 minute); a live check on lablo.net.
6. Fetch, `merge --ff-only origin/main`, tick, commit, push while private.

## Decisions taken (don't re-argue)
- **2026-12-10, Omar, step 90's questions (all option 1):** Q1 a One covers the TV that paid or typed its code; Q2 the pass is a voucher kind only; Q3 beta vouchers are Home; Q4 Home first on the trial-ended screen, focus on Home with 2+ TVs, the promise line; Q5 One, Home and the upgrade as Samsung Non-consumables; Q6 the pass reminders go (code mail and "Lost your code?" stay); Q7 "Buy on your phone" from Egypt at Egypt's price from launch.
- **Omar:** "always merge without my confirmation"; no more secrets reminders; cap 700. Production migrations stay his word each time.
- **Leg 452's engineering choices (Omar can overrule):** a TV locked `over` is always past its own trial (a pass runs 365 days, past the 42-day trial; a refund or a move leaves the TV its own trial), so the lock says "Your free trial has ended"; the One-elsewhere line has two keys (one One / several) instead of an ICU plural, so Arabic needs no count forms; the upgrade offer stays in 90c2; 90b3b hides One on Samsung for an account whose list holds an applied One (Samsung's guide: a Non-consumable is bought "only once"; `buyItem`'s answer for a second purchase is undocumented).
- Earlier: coverage computed at every token, never stored; `WEB_PRODUCTS` one/home; the TV's `STORE_PRODUCTS` one/home (the upgrade joins in 90c2); a TV's own running pass counts as covered.

## Gotchas
- **New (leg 452):** the step's context runs out early: planning + reading + the source for 3 screens and 4 catalogs reached the 270k check. Do the tests in the order above and commit at the first green point.
- **New (leg 452):** `Edit` on French catalog lines: they hold no-break spaces (`14\u00a0jours`, `Lablo\u00a0:`); copy `old_string` only up to the character before one, or check with `cat -A`.
- **New (leg 452):** a new field on `LicenceStatus` breaks every `toEqual` literal of a status; the fields are optional and set only when present for that reason (a key set to `undefined` is ignored by `toEqual`, not by `toStrictEqual`).
- The auto-mode classifier refuses `prisma migrate deploy` on production in a background leg even with Omar's word given ahead: stop as needs-you, run it in his tab.
- `pnpm typecheck` stops at the root tsc's first failure; `pnpm -r --no-bail --workspace-concurrency=4 run typecheck` lists every package's errors; root: `pnpm exec tsc -p tsconfig.json --noEmit`. `| tail` hides eslint's exit code.
- The e2e config server's licence stand-in answers only its listed paths, gives every TV the household's licence and keeps a Home over a later One. The licence worker's `exchange` counts only 200 and 409 as answers.
- A voucher code in a test is 12 Crockford characters (no I, L, O, U).
- Never write `rm` on a path built with `..` or a variable; change files with Edit/Write, never a heredoc script.
- Read-only production query: `node "<wt>/artifacts/446-tools/prod-counts.cjs" "D:/My Secrets/Lablo/production.env" "<wt>/apps/web"`.
- Foreground `sleep` is refused; `MSYS_NO_PATHCONV=1` for `/path` args; `pnpm --dir apps/web start` survives TaskStop (`taskkill /T /F`). **No `jq`:** `gh … --jq`. Never run prettier; `git commit -F`; no `cd X && …` compounds; never end a reply on a status line without a tool call.
- **Before every commit:** whole `pnpm test` and `pnpm typecheck`, eslint on touched files, rights-names after `git add`, `git diff --cached --name-only`.
- **Known flakes:** XX:59 text-fit and reminders; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217; under load phone-remote-api.spec.ts:2203, remote-page-api.spec.ts:2449, licence-phone-api.spec.ts:107.
- **TV UI:** never edit TV sources while e2e runs; text-fit every changed screen in en/ar/fr/es with Larger text; row and list CSS changes run `pnpm verify:engines --self-test` locally (Docker). UI steps end with a "press these keys" checklist for Omar (`pnpm dev`).
- **The LG:** standby without warning; mute after every launch.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`: only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Prices (decision 20):** the migration no longer blocks `LABLO_WEB_PRICES` or the store keys, but the TV's and the website's words are drafts until 90b3 and 90b4 merge: setting prices earlier opens the sale with the drafts.
- **Samsung follow-up:** he posts it on the reopened ticket (Q3 yes/no with Checkout present; confirm `sbox-checkoutapi` as DEV); record the answer in `Lablo-docs/store/payments-questions.md`. Worth adding: what `buyItem` answers when an account buys a Non-consumable it already owns.
- **Step 42's 8 h LG soak** stays open: it needs a TV that stays awake.
- **Step 89:** the mark is provisional until he gives a logo; French and Spanish words are drafts (90b3's new French, Spanish and Arabic lines too).
- **Waiting on others:** Paymentwall's reply; when it answers, ask whether it covers LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist): brief the lawyer (terms change with One and Home, 90b5); the Samsung Partner application and DPI bank details once the registration number arrives; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 453 is next, 248 left.
