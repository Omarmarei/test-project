# Lablo IPTV: relay leg 454 opening prompt (written 2026-12-11 ~04:30 Cairo by leg 453)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#5 is the latest, merged**).

## What leg 453 did (don't redo)
- **Committed 90b3a's source with its unit tests green** (`ef10f3ef`): leg 452's source plus `buy.test.ts` (Home-first shelves `SHOWN`/`PW_SHOWN`; tests of `OFFER_ORDER`, `HOME_FOCUS_TVS`, `homeFirst`, `focusedOffer`; the focus by seats 1/2/5 with either store order; `page.buy.view`; the elsewhere line above the promise in en and ar), `household.test.ts`, `seats.test.ts`, `licence-schedule.test.ts` (`onesElsewhere`, `licenceViewOf` carrying `kind`/`code`). `LabloLicenceView` (`apps/tv/src/env.d.ts`, `e2e/lablo-test.d.ts`) has optional `kind` and `code`. The whole `pnpm test` (21094), `pnpm typecheck`, eslint and rights-names were green.
- **Edited every licence e2e** for the new Buy screen and headings (same commit). The rule: no code or 1 TV → the Buy screen opens on `licence-buy/offers/1` (One); Home is `UP` to `offers/0`; "I have a voucher" is `DOWN` to `actions/0` straight from One; headings `licence.one`/`licence.home` per the product (`kind` in `toMatchObject` where useful). `text-fit.spec.ts:926` needed no change (its TV's code holds 5 TVs there, so the focus is on Home as before).
- **The 11 fake-server licence specs ran green** (38 tests, 1.6 min): `licence-buy, -lock, -paymentwall, -phone, -reinstall, -reviewer, -samsung, -seats, -two-tvs, -household, licence.spec`.
- RELAY.md: progress block "Progress (leg 453 …)" under 90b3 and the log row; commits `67e2b7aa`, `791c9d16`. All pushed.

## Your step: finish 90b3a (RELAY step 90b3), then 90b3b if room
Read **RELAY.md: grep `Progress (leg 453`** and read from there to the line `**90b3b (next leg):**` (about 6 lines: what's done and the ordered "Left" list (a)–(f)). For the words and the screens table, grep `Leg 452's plan` (about 15 lines above it) only if you need them.

**Next, in order:**
1. **(a) The `*-api` e2e** (`playwright.web.config.ts`; `pnpm build:web` first; Docker's `lablo-web-*` containers up, else `pnpm web:db` and `pnpm web:stand-ins`): `licence-{buy,paymentwall,phone,reinstall,samsung,voucher,website,two-tvs}-api.spec.ts`. Run them in the background, one run. Fix what fails (the edits follow the rule above; the real server gives a One's TV `kind: 'one'`).
2. **(b) The new `*-api` e2e of the uncovered TV** (design in RELAY's "Left" (b)): the page is TV B (en-US), front serving `lockingLicence(42, Date.now() - DAY)`, checks aborted then unrouted (copy `licence-two-tvs-api.spec.ts:166-200`); B makes a code (`makeCode`, `e2e/two-tvs.ts`); the test plays TV A (`licenceKeys(random)`, `POST /v1/licence/seat`, then `POST /v1/licence/redeem` with a `--kind one` voucher: a seated TV's voucher licenses the household, covering A); B's `checkNow` → trial, seats 2, `code: { kind: 'one', ones: 1 }`; `licence-elsewhere` on the Licence page; the Buy screen on `offers/0` with `licence-buy-elsewhere`; then end B's trial on `lablo_e2e` only (`UPDATE "Trial" SET "firstSeen"`/`"lockFrom"` back 43 days; trial = lockFrom + 42 days, `apps/web/src/server/licence.ts:398-410, 456`) → the lock card's `licence-lock-elsewhere`. Look at its screenshots.
3. **(c) Text-fit** of the Licence page, lock card and Buy screen with the elsewhere line in en/ar/fr/es at Larger text (`text-fit.spec.ts` ~:732-1010 has no One code: write the longest line in with `page.evaluate`, as it does for other lines).
4. **(d) Mutants, listed before the run:** `homeFirst` keeping the store's order; `HOME_FOCUS_TVS` = 3; `onesElsewhere` counting a licensed TV; `withCode` dropped; `ones === 1` choosing the plural; each kill read (which assertion failed).
5. **(e) 90b3b** (Samsung Q5, RELAY's 90b3b line), **(f)** the PR with CI (below). At the context check: commit only green work, update the progress block under 90b3, hand over.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `791c9d16` → `67e2b7aa` → `ef10f3ef` → `41a9462f` → `8bfff404` → … → `5ee686af` (main's merge of #5). Pushed. `origin/main` = `5ee686af`. Working tree clean.
- Gitignored tools: `artifacts/452-tools/90b3a-wip.patch` (now committed work; ignore it), `artifacts/451-tools/`, older `446-`/`447-`/`448-`/`450-tools`.
- The repo **PRIVATE**; no PR open; `core.hooksPath` = `.githooks`.
- Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path: `$PWD` gives `/d/…`, which Node can't load). For e2e, `export LABLO_E2E_PORT=5395`. A single web test file: `pnpm exec vitest run -c vitest.web.config.ts <file>` from `<wt>`.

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
- **Leg 452's engineering choices (Omar can overrule):** a TV locked `over` is always past its own trial, so the lock says "Your free trial has ended"; the One-elsewhere line has two keys (one One / several) instead of an ICU plural; the upgrade offer stays in 90c2; 90b3b hides One on Samsung for an account whose list holds an applied One.
- Earlier: coverage computed at every token, never stored; `WEB_PRODUCTS` one/home; the TV's `STORE_PRODUCTS` one/home (the upgrade joins in 90c2); a TV's own running pass counts as covered.

## Gotchas
- **New (leg 453):** after removing a catalog key, tsc misses specs whose `words` is typed loosely (`a.words` in `two-tvs.ts`, `CATALOG[tag]`): also `grep -rn "<key>" e2e apps tools test`, and grep the old sentence (`'TVs on this licence'`) for literal oracles. Saved to memory (iptv-ui-test-gotchas).
- **New (leg 453):** the licence stand-in counts the household's seats unless `next` names `seats` (`tools/engines/src/licence-stand-in.ts:447-457`): a spec's seat count at a later screen is every `config.licence.seat()` before it. In VNode tests, rows carry `testId`, plain elements `data-testid`.
- **Leg 452:** the step's context runs out early; commit at each green point. `Edit` on French catalog lines: they hold no-break spaces (`14\u00a0jours`), so copy `old_string` only up to the character before one. A new field on `LicenceStatus` stays optional and set only when present (old `toEqual` literals).
- The auto-mode classifier refuses `prisma migrate deploy` on production in a background leg even with Omar's word given ahead: stop as needs-you, run it in his tab.
- `pnpm typecheck` stops at the root tsc's first failure; `pnpm -r --no-bail --workspace-concurrency=4 run typecheck` lists every package's errors; root: `pnpm exec tsc -p tsconfig.json --noEmit`. `| tail` hides eslint's exit code: send output to a log in `$CLAUDE_JOB_DIR/tmp` and echo `$?`.
- The e2e config server's licence stand-in answers only its listed paths, gives every TV the household's licence, keeps a Home over a later One and never sends `codeLicence`: the elsewhere line is real only in the `*-api` specs. The licence worker's `exchange` counts only 200 and 409 as answers.
- A voucher code in a test is 12 Crockford characters (no I, L, O, U).
- Never write `rm` on a path built with `..` or a variable; change files with Edit/Write, never a heredoc script.
- Read-only production query: `node "<wt>/artifacts/446-tools/prod-counts.cjs" "D:/My Secrets/Lablo/production.env" "<wt>/apps/web"`.
- Foreground `sleep` is refused; `MSYS_NO_PATHCONV=1` for `/path` args; `pnpm --dir apps/web start` survives TaskStop (`taskkill /T /F`). **No `jq`:** `gh … --jq`. Never run prettier; `git commit -F`; no `cd X && …` compounds; never end a reply on a status line without a tool call (waiting on a background run's notice is fine).
- **Before every commit:** whole `pnpm test` and `pnpm typecheck`, eslint on touched files, rights-names after `git add`, `git diff --cached --name-only`.
- **Known flakes:** XX:59 text-fit and reminders; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217; under load phone-remote-api.spec.ts:2203, remote-page-api.spec.ts:2449, licence-phone-api.spec.ts:107.
- **TV UI:** never edit TV sources while e2e runs (e2e specs and RELAY.md are fine); text-fit every changed screen in en/ar/fr/es with Larger text; row and list CSS changes run `pnpm verify:engines --self-test` locally (Docker). UI steps end with a "press these keys" checklist for Omar (`pnpm dev`).
- **The LG:** standby without warning; mute after every launch.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`: only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time (the `lablo_e2e` test database is not production).

## Carry-forward reminders for Omar
- **Prices (decision 20):** the migration no longer blocks `LABLO_WEB_PRICES` or the store keys, but the TV's and the website's words are drafts until 90b3 and 90b4 merge: setting prices earlier opens the sale with the drafts.
- **Samsung follow-up:** he posts it on the reopened ticket (Q3 yes/no with Checkout present; confirm `sbox-checkoutapi` as DEV); record the answer in `Lablo-docs/store/payments-questions.md`. Worth adding: what `buyItem` answers when an account buys a Non-consumable it already owns.
- **Step 42's 8 h LG soak** stays open: it needs a TV that stays awake.
- **Step 89:** the mark is provisional until he gives a logo; French and Spanish words are drafts (90b3's new French, Spanish and Arabic lines too).
- **Waiting on others:** Paymentwall's reply; when it answers, ask whether it covers LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist): brief the lawyer (terms change with One and Home, 90b5); the Samsung Partner application and DPI bank details once the registration number arrives; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 454 is next, 247 left.
