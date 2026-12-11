# Lablo IPTV: relay leg 473 opening prompt (written 2026-12-11 by leg 472)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#14 is the latest, merged**; none open).

## What leg 472 did (don't redo)
- **90b5 is done and ticked: PR #14 merged as `10a9baf2`.**
  - Vercel deployed it; `/v1/health` 200. Live `/terms` names One and Home (8 each), `/privacy` names One; neither names reminders, lifetime or a pass; both dated 2026-12-11.
  - The done-when grep left only history. The listings were already One and Home. TV e2e `about.spec.ts` 5/5 (every legal section fits).
  - CI: e2e 3/3 failed only on text-fit at 12:59 UTC (the XX:59 flake) and was green on `rerun --failed`.
- **Omar's decision (2026-12-11, in leg 472's tab), written above 90c0 in RELAY.md (~line 5929):**
  - **One PR per feature:** one PR for 90c0+90c1+90c2, then 90e alone (his migration), then 88 alone.
  - Each step still runs the full local gate (lint, typecheck, `pnpm test`) plus its own e2e and mutants before its commit. Only the PR, CI, merge and live check are shared.
  - A step built inside a group is ticked "built (leg N), merges with the 90c PR"; the group's last leg opens the PR.
  - **New step 90c0: fix the XX:59 flake.** Not chosen: rebalancing the e2e shards, or one PR for everything.
- **90c1 partial, committed as `99ce69cb`** (green: lint, typecheck, whole `pnpm test` 21065 + 14 skipped, the touched web tests on Postgres, rights-names). RELAY.md's 90c1 block has the full "Progress (leg 472" list. In short:
  - protocol: `paymentStartRequestSchema` takes an optional `product`;
  - server: `upgradable(client, householdId)` in `licence.ts`, and `startPayment` answers 409 for an upgrade without a One (or with a Home);
  - `sale.ts`:
    - `OrderRequest` is a union: only a QR may ask for `upgrade`;
    - `saleOffers(..., upgrade)` gives the QR `QR_UPGRADE_ORDER` (upgrade then One, no Home) when the entry prices the upgrade;
    - `createOrder` answers 409 for a household that may not upgrade;
    - `SALE_PRODUCT_NAMES.upgrade` exists in four languages, and `qrUpgradable(db, h)` serves the page;
  - the page: `page.tsx`, the BuyPage types, the `buy-offer-upgrade` card (`buy.upgrade` / `buy.upgradeLine` in four languages);
  - Samsung: a paid upgrade with no One is kept and counts for nothing (test);
  - the admin CLI: `upgradesAlone` (in `admin/licence-admin.ts`); the household, licence and receipt lookups end such an upgrade's line with "no One beside it, so it counts for nothing: pnpm licence refund --licence N".
- Memory index (`MEMORY.md`) trimmed from 19.5 to 17.6 KB (19 long lines shortened; the detail stays in the topic files). Claude Code loads only the first 200 lines or 25 KB of it.

## Your steps, in order (all in the one 90c PR, opened by the leg that finishes 90c2)
1. `git -C "<wt>" status`: clean apart from gitignored `artifacts/`. `log --oneline -4` shows this handover's commit, `42e6bbfe`, `99ce69cb`, then `10a9baf2` (= origin/main).
2. Read RELAY.md lines ~5929-5945 only: Omar's decision, **90c0**, **90c1** with its progress and "Left" list, and 90c2's line.
3. **90c0, the XX:59 flake:**
   - **Cause:** in the minute before a guide slot ends, text-fit's guide step sets "Remind me" on a programme that starts inside the alert minute, so the alert card takes the OK and every walk fails.
   - **Where:** `e2e/text-fit.spec.ts` ~:202, with the same trap in `e2e/reminders.spec.ts:90` and `e2e/reminders-page.spec.ts:90`. Background: memories `iptv-text-fit-check` and `iptv-e2e-tv-clock` (`e2e/tv-clock.ts`).
   - **Fix:** wait out XX:59 before that step, or pin the walk's start. Never loosen a check.
   - **Done when:** each spec passes when started at XX:59:30, and failed there before the fix.
4. **Finish 90c1** (its "Left" list):
   - (1) e2e:web `apps/web/e2e/buy.spec.ts`: a QR whose household holds a One shows `buy-offer-upgrade` then One, with no Home (en and ar), and the widget names `LABLO_HOME_UPGRADE`. The e2e's `LABLO_WEB_PRICES` needs an `upgrade` key: grep where `apps/web/e2e` and the web Playwright config set it. Take screenshots at 412 px and desktop.
   - (2) Mutants, with the list written first (it is in the block).
   - (3) Docs: runbook web.md "The website sale", runbook licence.md (the lookup's mark), architecture.md (a 90c1 note), ADR-016's amendment (the start's `product`).
   - (4) `pnpm verify:web`.
   - Then tick 90c1 as "built (leg N), merges with the 90c PR".
5. **90c2** (2 legs): the upgrade on the TV.
   - The offer on every TV of a code holding a One and no Home (`codeLicence`), its price from the store, the words in four languages, both stores' fakes.
   - The TV's start for LG and the QR must now send `product: 'upgrade'` (`packages/data/src/licence-service.ts:606` posts `/v1/licence/payment`).
   - The leg that finishes 90c2 opens the one PR for 90c0+90c1+90c2: CI, merge, live check.
6. Then **90e** (its own PR; the migration needs Omar's word; drop `BuyerReminder` and the household columns there), **88** (its own PR), then **93** (the admin-panel question: the leg that ticks the last other relay-buildable step ends as needs-you with it).

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `42e6bbfe` (RELAY.md), `99ce69cb` (90c1) and `10a9baf2` (= origin/main). Everything is pushed while private. No PR open. `core.hooksPath` = `.githooks`.
- **Environment:** before pnpm or node tools, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path). For e2e: `export LABLO_E2E_PORT=5395`. For web tests on Postgres: `export LABLO_TEST_DATABASE=lablo_test_472` (any `lablo_test_<x>`). The Docker containers `lablo-web-*` are up.
- **Scripts** are in `C:/Users/Omarm/.claude/jobs/ec869757/tmp/` (older ones in `jobs/1ed2804a/tmp/`). To use one, copy it into your own job tmp and change its `T=` with Write:
  - `gate.sh`, `e2e-some.sh <log> <specs>`, `wait-ci.sh <PR>`, `wait-deploy.sh <sha>`;
  - from 1ed2804a: `verify-web.sh`, `e2e-web-one.sh <log> "<specs> --project=tv" [grep]`, `build.sh`.
- Web unit tests (`apps/web/test/*.test.ts`) run under the ROOT vitest config. `-c vitest.web.config.ts` takes only `*.web.test.ts`.

## CI and the merge (for the group PR)
**One `gh` visibility or merge call per Bash call, each in its own message.**
1. Scan: `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` and `... origin/main..HEAD` (exit 0 = clean).
2. Flip public: `gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`.
3. `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`.
4. `wait-ci.sh <N>` in the background (15 checks with `gate`, about 25-30 min). Build the next step uncommitted meanwhile, and commit it only after the merge's fast-forward.
5. A failure: get the job's link with `gh pr checks <N> -R … --json name,link`, then `gh run view <run> -R … --job <job> --log-failed`. Text-fit failing at XX:59 UTC: `gh run rerun <run> -R … --failed` while still public (until 90c0 lands).
6. Green, each its own call: `gh pr merge <N> -R Omarmarei/test-project --merge`; `gh api repos/Omarmarei/test-project/pulls/<N> --jq '.merged, .merge_commit_sha'`; flip private; `gh repo view … --json visibility`. No word from Omar needed.
7. `wait-deploy.sh <merge sha>`, then `git fetch`, `merge --ff-only origin/main`, tick with a row **appended at RELAY.md's end**, `git commit -F - -- RELAY.md`, scan, push while private.

## Decisions taken (don't re-argue)
- **2026-12-11, Omar (leg 472's tab):** one PR per feature (90c0+90c1+90c2, 90e, 88); fix the XX:59 flake (90c0).
- **2026-12-10, Omar, step 90:** Q1-Q7 all option 1. One (1 TV, US$12.99), Home (5 TVs, US$24.99).
  - Q1: a One covers the TV that paid or typed the code; if that TV leaves, the earliest-added uncovered TV takes it.
  - Q2: the pass is a support voucher only.
  - Q3: the beta voucher is Home.
  - Q6: the reminders went.
  - Q7: Egypt's price sells only to a TV's QR until 90e.
- **Leg 472's engineering choices (Omar can overrule):**
  - The QR page shows the upgrade in Home's place, since it covers the same TVs for less.
  - The order route still sells Home to such a household; only the page leaves it out.
  - The start's `product` is optional, because the QR's start doesn't know it.
  - A Samsung upgrade with no One is kept, as the plan says: a refused one would be posted again at each restore.
- **Leg 471's:** the terms mention the upgrade "where it is offered" (no new legal text for 90c); no pass voucher or gift tick in the terms.
- **Omar:** "Always merge without my confirmation." No more secrets reminders. Cap 700. Production migrations stay his word each time. Ask the admin-panel question at the plan's end (step 93).

## Gotchas
- **Removing or adding a TV button breaks the `-api` specs that count buttons:** grep `e2e/*-api.spec.ts`. Plain `pnpm e2e` skips them; verify:web or CI's `web` job runs them.
- **The buy page reads the database now** (`qrUpgradable` on `/buy?h=`). A database failure offers no upgrade and logs `sale: the buy page could not read the household's licences (<kind>)`.
- **`OrderRequest` is a union:** destructuring narrows `product` to `WebProduct` once `household === null`.
- **Legal sections stay under 620 characters,** with the same paragraph count in every language.
- **Edit/Write turn backslash-u escapes into raw characters** (memory `write-tool-raw-unicode-escapes`). Use `NB` constants or `String.fromCharCode`.
- **Write every patch script with Write** (not a heredoc). Each replacement must match exactly once and write nothing on a miss.
- **`git commit -F - -- <path>`** commits only that path.
- **Context check at 270k:** log test and e2e output to files and read them with `grep`/`tail`.
- **Memory pressure:** "exited unexpectedly (code=3221225794)" means rerun the later specs alone; run heavy checks one at a time.
- **Known flakes:**
  - text-fit at XX:59 UTC (until 90c0);
  - `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts` (~245);
  - under load: `phone-remote-api:2203` and `:2500`, `remote-page-api:2449`, `licence-phone-api:107`, `licence-household.spec.ts:131`, `backup-settings.spec.ts:290`, `channel-logos.spec.ts:121`, `backup.spec.ts:106` (ar).
- **Shell:** foreground `sleep` is refused; no `jq` (use `gh --jq`); never run prettier; no `cd X && …` compounds; never end a reply on a status line without a tool call (waiting on a background job's notice is fine).
- **Answer Omar in the reply where he asks** (memory `answer-omar-in-chat`). A decision goes through AskUserQuestion.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Prices:** `LABLO_WEB_PRICES` can be set now that 90b5 is live. The example value is in runbook web.md "The website sale"; the `upgrade` key starts selling on the QR when the 90c PR merges.
- **Lawyer:** the terms changed for One and Home. Brief from lablo.net's `/terms` and `/privacy`, now live (checklist "Counsel").
- **Admin panel:** step 93 asks him at the end of the plan: 1 keep the `pnpm licence` CLI, 2 plan a web panel.
- **Press these keys (92e, live)**, in `pnpm dev`:
  - Live, a group on the rail, then Search (or BLUE): "In <group>". DOWN goes to "Search everything".
  - Movies: UP to the magnifier.
- **Seen, not fixed:** in Arabic the website's US price reads `$US 24.99` (the price isn't isolated in the RTL button). Worth a small fix (an LRI…PDI around the price).
- **Samsung follow-up** (reopened ticket): Q3 yes/no with Checkout present; `sbox-checkoutapi` as DEV; what `buyItem` answers for an owned Non-consumable. Record the answers in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open (it needs a TV that stays awake).
- **Drafts worth a native look:** the French and Spanish words; the Arabic One/Home sentences (website, listings, terms, privacy) and now the upgrade card's words.
- **Waiting on others:** Paymentwall's reply.
- **His next manual items** (omar-checklist): the lawyer brief; the Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, Neon Launch if needed. **The config expires on 2027-06-07.**
- **Legs:** cap 700; leg 473 is next, 227 left. About 7-9 legs finish the relay-buildable work: 90c0 + rest of 90c1 about 1, 90c2 2 (then the group PR), 90e 2-3 (with Omar's migration word), 88 about 2, then step 93's question.
