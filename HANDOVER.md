# Lablo IPTV: relay leg 447 opening prompt (written 2026-12-10 ~21:40 Cairo by leg 446)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1` since the 2026-12-10 rewrite): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it. The private docs (`research/`, `store/payments-questions.md`) live there too; pull before editing, commit with the no-reply address, push its `main` directly.
- **Commit IDs and PR numbers written before 2026-12-10 are the archive's:** map one with `grep ^<old id> "D:/Claude Code PlayGround/Lablo-docs/rewrite/commit-map.txt"`. PR numbers here restart at #1 (#4 is the latest, merged).

## Your step: RELAY step 90b1, "Kinds and covered TVs, server and protocol" (2-3 legs; this leg starts it)
Read RELAY.md lines 5769–5788 (decision 20) and 5789–5832 (step 90: 90a's checked findings with file:line, "The plan's choices", **Omar's answers to Q1–Q7**, then 90b1 and 90b2), and nothing else of the plan. Don't re-read the pricing study: 90a already mapped it to the code.
- **The design in one paragraph** (all in RELAY): every Lablo code keeps its 5 seats (the trial, sync and joining as built; sync needs a seat). Licences *cover* TVs: Home, an `upgrade` (only while a One counts on the same owner) or a `pass` voucher cover every TV on the code; each One covers **the TV that paid for it or typed its code** (Q1); when that TV leaves the code, the earliest-added TV no licence covers takes it. Uncovered TVs keep their own trial, then lock. The token gains `codeLicence` (what the code holds). Kinds `one`, `home` (`lifetime` renamed while production holds no row), `upgrade`, `pass` (voucher only, Q2); beta vouchers are Home (Q3). Store ids `LABLO_ONE`, `LABLO_HOME`, `LABLO_HOME_UPGRADE`. Floors: one per product in US dollars, under Egypt's prices with room (the pingback names no country; `REVENUE_PAYMENT` is USD).
- **The paying TV on each route:** Samsung's `/purchase` and the redeem already know it. LG's payment start names the TV (`paymentStartRequestSchema` has `tvFields`, `packages/protocol/src/licence.ts:200`) but writes nothing, and the pingback carries only the household (`uid`); the phone QR's household order (`apps/web/src/server/sale.ts` `createOrder` ~343) has no TV at all. So 90b1 adds a payment-start record (new table, in 90b2's migration) written at LG's payment start and at the QR order (the QR URL must then carry the TV: check `apps/tv/src/licence/screens/phone.ts` ~60 and the QR's 213-byte limit, memory `iptv-ui-test-gotchas.md`), read by the household pingback; and the covered TV on the licence row (nullable column).
- **Kinds written as text in raw SQL** (typecheck can't see them): `apps/web/src/server/licence.ts:416` (a voucher's `until`: a `one`/`home` voucher must get none), `buyer-mail.ts:302`, `reminders.ts:178, 185, 195`.
- **The same PR must also touch** (or the e2e `*-api` specs, which run the TV against the real server, go red): `STORE_PRODUCTS` (`packages/platform-api/src/index.ts:201`), `samsung-checkout.ts:31`, `packages/platform-webos/src/paymentwall.ts:39`, `packages/data/src/licence-state.ts:100`, the fakes (`e2e/fake-*`, the `platform-browser` fake store), `tools/engines/src/licence-stand-in.ts` (:134, 173, 317, 393), `packages/crypto/test/make-vectors.ts:228` + regenerate `vectors.json`, `packages/protocol/src/samples.ts:455-539`, the e2e posting `product: 'lifetime'` (`e2e/licence-buy-api.spec.ts:24-28, 206`, other `licence-*` specs), `apps/web/test/database.web.test.ts` (:165-328), the admin CLI (`apps/web/admin/licence-cli.ts:335, 361, 591`, voucher kinds). The TV's words wait for 90b3; keep the TV compiling and its e2e green with the new ids.
- **Tests (90b1's "Done when"):** each asserts every TV's token state and the token's licence kind, and fails with its check removed. Asserting only `licensed` passes on today's code (it licenses every TV on a code), and a test sent through `/purchase` with a new kind fails at the schema (400), not at the rule. The pass-voucher stacking test is a guard only.
- **90b2, the migration [needs Omar]** ships in 90b1's PR: drop `Licence_until_by_kind`, rename `lifetime` → `home` (Licence, Voucher, WebOrder), add it back as `("kind" = 'pass') = ("until" IS NOT NULL)`; `WebOrder_kind IN ('pass', 'one', 'home')`; the column and table above. Test it on a fresh DB and on one at `20261208120000_buyer_mail` with a row of each old kind; write the reverse SQL. **Then, with the PR's CI green:** a rolled-back dry run on production, the rows per kind and the pre-flight (production has no `LABLO_WEB_PRICES`, no store keys) shown to Omar, end the leg as **needs-you** asking his word to apply it; apply, query `pg_constraint` and `information_schema.columns`, and only then merge. Never merge 90b1 before the migration is applied (every merge deploys, and the new code needs the new column).
- **Step 91's last check rides on 90b1's PR:** it ticks when that PR's CI passes with no rerun of `config-blocklist-play` or `reminders` (RELAY lines 5757–5768). If either fails there, step 91 reopens: read the trace before any rerun.
- 90b1 is bigger than one leg. At the context check, make a mid-step stop: commit only green work, write what is done and what is left under 90b1 in RELAY, hand over.

## What leg 446 did (step 90a)
- Checked the study's build list against the code: the findings with file:line are RELAY's 90a block. **Production read-only query** (`<wt>/artifacts/446-tools/prod-counts.cjs`, memory `iptv-web-backend-gotchas.md`): 0 rows in Licence, Voucher, WebOrder, Household, Seat, BuyerMail; migrations applied up to `20261208120000_buyer_mail`; the six CHECKs present.
- Split step 90 into 90b1–90b5, 90c1–90c2, 90e (each with a runnable "Done when"; every merge also needs Vercel success and a live check). The `plan-reviewer` agent found 12 gaps in the first split (a One's TV unknown on LG and the QR; a seat cap per One would stop sync; tests that passed on the old code; files the PR must touch; raw-SQL literals; the migration's order, dry run and reverse; the upgrade's refund hole; per-country floors impossible): all folded in, **90d dropped** (floors per product move into 90b1).
- Omar answered the seven questions **"1 1 1 1 1 1 1"** (option 1 each), written dated in RELAY step 90. Commits `315277c` (the plan), `f4a7a31` (his answers), then this handover's. No PR, no code change, no deploy.

## Git state to expect
- `<wt>` clean at this handover's commit, on top of `f4a7a31`, on `87f8e15` (main's merge of #4). Pushed to `origin/relay/iptv-20261101-214120`. `origin/main` = `87f8e15`; the branch is 5 commits ahead (docs only).
- The repo **PRIVATE**; no PR open; `git -C "<wt>" config core.hooksPath` = `.githooks`.
- Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`. For e2e, `export LABLO_E2E_PORT=5395` keeps clear of other sessions' dev servers. `test:web` needs Docker: `pnpm web:db` and `pnpm web:stand-ins` first.

## CI and the merge (every PR)
1. **Scan:** `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (no output, exit 0 = clean), after the push too.
2. Push while private; flip public **alone in its Bash call** (`gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`); `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --body-file …`; poll `gh pr checks <N> -R Omarmarei/test-project --json name,bucket --jq …` in a bounded background loop (15 checks; `relay` skips on non-relay changes). PR #4's took ~22 minutes.
3. **Green:** flip private while you wait for Omar's migration word (90b2); after it is applied and checked, flip public, then `gh pr merge <N> -R Omarmarei/test-project --merge` **alone in its call**; confirm `gh api repos/Omarmarei/test-project/pulls/<N> --jq .merged`; flip private alone in its call. **Omar's rule: every PR merges on green without asking**, except that this one waits for its migration.
4. `gh api repos/Omarmarei/test-project/commits/<sha>/status` until Vercel is success (~1 minute); a live check on lablo.net (the licence routes answer as the tests say).
5. Fetch, `merge --ff-only origin/main`, tick, commit, push while private.

## Decisions taken (don't re-argue)
- **2026-12-10, Omar, step 90's questions (all option 1):** Q1 a One covers the TV that paid or typed its code; Q2 the pass is a voucher kind only; Q3 beta vouchers are Home; Q4 Home first on the trial-ended screen, the focus on Home with 2+ TVs on the code; Q5 One, Home and the upgrade as Samsung Non-consumables; Q6 the pass reminder mails, the TV's "Get reminders by email" and `/remind` go (the code mail and "Lost your code?" stay); Q7 "Buy on your phone" from Egypt at Egypt's price from launch (QR route only until 90e).
- **2026-12-10, Omar:** "always merge without my confirmation"; no more secrets reminders; the fields' line stays ("keep"); the history rewrite into `test-project`; cap 700.
- **Decision 20:** One (1 TV, US$12.99) and Home (5 TVs, US$24.99), paid once, replace the pass and the lifetime; 6-week trial kept; local prices and the upgrade at the difference built from launch.
- **Decision 18:** every merge to `main` deploys production; migrations additive and each needs his word; free tiers until the first paid sale; Frankfurt; Paymentwall alone; info@lablo.net. **Domains:** `lablo.net`, the relay `https://relay.lablo.net`. Never use or mention lablo.stream.

## Gotchas
- **New (leg 446): a read-only production query** without printing secrets: `node "<wt>/artifacts/446-tools/prod-counts.cjs" "D:/My Secrets/Lablo/production.env" "<wt>/apps/web"` (copy it and change the queries; `BEGIN READ ONLY … ROLLBACK`). Use it for 90b2's dry run counts, and re-check the 0-row figure on the day you apply.
- **New (leg 446):** `REVENUE_PAYMENT` is "End-user payment in USD" and a Paymentwall pingback names no country (`apps/web/src/server/stores/paymentwall.ts:18-21`, :51).
- **New (leg 446):** Samsung's ticket answer 4: a licence with no end is a Non-consumable. Not checked: whether Samsung sells a Non-consumable once per Samsung account (90b3 checks its guide).
- Reading a CI trace (leg 445): `gh api repos/Omarmarei/test-project/actions/artifacts/<id>/zip > a.zip`, unzip it whole, then the test's `trace.zip`; memory `iptv-ui-test-gotchas.md`.
- The live list previews the focused channel 600 ms after the focus rests; an e2e that changes config or source state right after the live screen opens must wait for `live-preview` `data-previews` first. The mock's EPG slots are epoch-aligned: start `page.clock` past a slot start (reminders.spec `startTime`).
- A GitHub API outage can look like a flake: probe with `POST repos/Omarmarei/Lablo-docs/pulls -f head=no-such-branch-447 …` (500 = down, 422 = back; it creates nothing). Never leave the repo public while waiting.
- `apps/web` live check without a paired TV: `node "<wt>/artifacts/444-tools/live-shots.mjs" <outdir>`.
- Foreground `sleep` in Bash is refused (a `sleep` inside a `run_in_background` loop is fine). Git Bash rewrites `/path` arguments: `MSYS_NO_PATHCONV=1`. `pnpm --dir apps/web start` (port 3100) survives TaskStop: `taskkill /T /F` its listener.
- **No `jq` in Git Bash:** `gh … --jq`. Never run prettier; `git commit -F`; no `cd X && …` compounds; never end a reply on a status line without a tool call or a background task running.
- **Before every commit:** the whole `pnpm test` and `pnpm typecheck` (code changes), eslint on the touched files, rights-names after `git add`, `git diff --cached --name-only`. Regenerated crypto vectors: memory `iptv-crypto-gotchas.md`.
- **Known flakes:** XX:59 text-fit; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217; under load phone-remote-api.spec.ts:2203, remote-page-api.spec.ts:2449, licence-phone-api.spec.ts:107. (config-blocklist-play:161 and reminders:90 are fixed: a failure there is news.)
- **Production has no `LABLO_WEB_PRICES` and no `LABLO_STORE_*`:** `/buy` is a 404 there, and nothing can be sold yet.
- **The LG:** goes to standby without warning; mute Lablo after every launch; ares tools as `pnpm --dir "<wt>/tools/device" exec ares-*`.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`: read them only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word (90b2 is one).

## Carry-forward reminders for Omar
- **Samsung follow-up:** he posts it on the reopened ticket (Q3 yes/no with Checkout present; confirm `sbox-checkoutapi` as DEV); record its answer in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open: it needs a TV that stays awake.
- **Pricing (step 90):** he enters the prices in Samsung DPI, Paymentwall and production's `LABLO_WEB_PRICES` (checklist item "The prices (decision 20)"); 90b5 adds the upgrade prices and Egypt's QR-only entry (Q7) to that item. The 90b2 migration needs his word.
- **Step 89:** the mark is provisional until he gives a logo; the French and Spanish words are drafts for the reviewers; Vercel skips PR previews (his setting).
- **Waiting on others:** Paymentwall's reply; when it answers, ask whether it covers LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist): brief the lawyer (the terms change with One and Home, 90b5); the Samsung Partner application and DPI bank details once the registration number arrives; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 447 is next, 254 left.
