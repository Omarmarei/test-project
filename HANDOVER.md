# Lablo IPTV: relay leg 475 opening prompt (written 2026-12-11 by leg 474)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#14 is the latest, merged**; none open).

## What leg 474 did (don't redo)
- **90c2 partial, commit `b30c546b`** (pushed while private, scan clean). The TV's upgrade code and its unit tests:
  - `STORE_PRODUCTS` (`packages/platform-api/src/index.ts`) = `one, home, upgrade`. Samsung's `SAMSUNG_PRODUCT_IDS` and Paymentwall's `PAYMENTWALL_PRODUCT_IDS` have `upgrade: 'LABLO_HOME_UPGRADE'`. The desktop fake store (`packages/platform-browser/src/fake-store.ts`) sells it at `US$12.00` by default; `?store-upgrade=` sets or drops it.
  - `apps/tv/src/licence/screens/buy.ts`:
    - `upgradeOffered(view)`: the token's `code.kind === 'one'` (a code holding a One and no Home);
    - `buyable` now also takes it, so a covered TV has a Buy button;
    - `shelfFor(found, owned, view)`: the upgrade in Home's place, then One. A covered TV (`paidFor`: licensed with no end) sees the upgrade alone, or Home alone when the store doesn't sell the upgrade. Any other code never sees the upgrade;
    - `OFFER_ORDER` = `upgrade, home, one`; `focusedOffer` treats the upgrade as Home;
    - `paidArrived(view, before)`: a TV covered before it paid waits for its code's holding to grow (a Home, or one more One). Paymentwall's wait (`awaitLicence(held)`) and the QR's (`phone.open(…, (shown) => paidArrived(shown, held))`) use it;
    - Paymentwall's upgrade calls `startPayment('upgrade')`. A `conflict` answer stops it (`upgradeGone`): notice `changed`, a check, then `load()`. Other failures still open the form. One and Home name no product; the QR names none (the phone picks).
  - data's `paymentStart` request takes `product?: LicenceProduct` and sends `,"product":"…"` (a bad one throws a TypeError). main.tsx, licence-page.ts and household.ts pass it through.
  - The Licence page's Buy button says `licence.upgrade` ("Upgrade to Home") on a covered TV (`LicencePage.tsx`).
  - Words in en-licence, ar, fr and es:
    - `licence.upgrade` and `licence.buyUpgradeLine` are the website's `buy.upgrade` and `buy.upgradeLine`, pinned in `test/buy-words.test.ts`;
    - `licence.upgradeChanged` is the refused start's line.
  - Unit tests: a new describe "the upgrade (decision 20, RELAY step 90c2)" at the end of buy.test.ts (12 tests), plus the store tests, store-products and buy-words.
  - Gate green: lint, typecheck, `pnpm test` 21102 + 14 skipped. **No e2e, build:tv or text-fit was run.**
- RELAY.md: a "Partial (leg 474)" note under 90c2 lists what is left, and a progress row was appended at the end.

## Your steps, in order
1. `git -C "<wt>" status`: clean apart from gitignored `artifacts/`. `log --oneline -3`: this handover's commit, `b30c546b`, `7491b3f7`. `origin/main` is `10a9baf2`.
2. Read RELAY.md lines 5943-5948 (90c2, its "Done when" and leg 474's partial note). Read nothing else in RELAY.md.
3. **Finish 90c2**, in this order:
   1. `packages/data/src/licence-service.test.ts`: add a `paymentStart` case. `product` is sent in the body, none when absent, and a bad one throws. Grep the existing `paymentStart` tests for the fake fetch's body capture.
   2. `e2e/fake-samsung-billing.ts`: add the upgrade item, `FAKE_SAMSUNG_ITEMS.upgrade` = `LABLO_HOME_UPGRADE` / "Lablo One to Home". Its price goes in `SamsungFakePrice` (US 12.00, SA 45) and in `getProductsList`'s list. Then grep `e2e/` for `FAKE_SAMSUNG_ITEMS`/`data-count` users: the Samsung shelf counts in `licence-samsung-api.spec.ts:195,229` stay the same only on codes with no One.
   3. e2e, all `-api` specs (they run under e2e:web's `tv` project: use `e2e-web-one.sh`):
      - **The fake store**, in `e2e/licence-two-tvs-api.spec.ts`, as a new test beside the 90b3 one at :327. Copy its setup: B makes a code, and the test's TV A joins and redeems a One voucher. Then:
        - B (a trial via `asTrial`) sees upgrade + One, focused on the upgrade;
        - B buys a One with the fake store;
        - B, now covered, sees "Upgrade to Home" on the Licence page and the upgrade alone on the Buy screen;
        - B buys the upgrade: B's token and A's `checkAs` are `licensed` `home`, `codeLicence` `home`, and B's Licence page has no Buy button.
        - Also re-run the 90b3 test: B's Buy screen now shows the upgrade, and the focus is still `offers/0`.
      - **Samsung** (`e2e/licence-samsung-api.spec.ts`): a TV on a One code buys `LABLO_HOME_UPGRADE`. The server's DPI stand-in must verify the invoice's item as `upgrade` (`productOfStoreId`).
      - **LG Paymentwall** (`e2e/licence-paymentwall-api.spec.ts`):
        - the start's body has `product: 'upgrade'`;
        - the pingback with goodsid `LABLO_HOME_UPGRADE` ends the wait once the code is Home;
        - a 409 start shows `licence-buy-notice` `changed`.
      - **The QR** (`e2e/licence-phone-api.spec.ts`): a covered TV's QR waits until the code's Home.
      - **A Home code's TVs:** no Buy button.
      - Look at every new screenshot.
   4. `e2e/text-fit.spec.ts`: the Buy screen with the upgrade row and the notice, and the Licence page's "Upgrade to Home", in en, ar, fr and es. Its reminders already use `e2e/reminder-clock.ts`.
   5. `pnpm build:tv` (budgets: licence.js is a lazy file ≤ 200 KB), then `pnpm verify`. Then `verify:web`, because the `-api` specs and the web job need it.
   6. Mutants: write the list first (e.g. `upgradeOffered` always false, `shelfFor` keeps Home beside the upgrade, `paidArrived` ignoring `before`, `startPayment` going on after a conflict, no product sent). Copy `artifacts/mutate90c1.py`.
   7. Docs:
      - an architecture.md note under decision 20;
      - runbook licence.md (the TV's upgrade offer and the start's product);
      - the fake store's `?store-upgrade=` in the runbook that lists the desktop store's query.
   8. Tick 90c2, then **open the one 90c PR** (90c0+90c1+90c2) and follow "CI and the merge" below.
4. Then **90e** (line ~5950; its own PR; the migration needs Omar's word; drop `BuyerReminder` and the household columns there), **88** (line 5428; its own PR), then **93** (the admin-panel question: the leg that ticks the last other relay-buildable step ends as needs-you with it).

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, over:
  - `b30c546b` (90c2 partial);
  - `7491b3f7` (leg 474's opening handover);
  - `a7c6fde9` (90c1);
  - `efa47136` (90c0);
  - `a9da74dd`, `42e6bbfe`, `99ce69cb`;
  - `10a9baf2` (= origin/main).
- Everything is pushed while private. No PR is open. `core.hooksPath` = `.githooks`.
- **Environment:**
  - Before any pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`.
  - For web tests on Postgres: `export LABLO_TEST_DATABASE=lablo_test_474` (any `lablo_test_<x>` works).
  - The Docker containers `lablo-web-*` are up.
- **Scripts** are in `C:/Users/Omarm/.claude/jobs/f4ae9ad1/tmp/`, with their `T=` pointing there. Copy them into your own job tmp and fix the `T=` with sed or Write:
  - `gate.sh`;
  - `e2e-some.sh <log> <specs> [-g …]`;
  - `e2e-web-one.sh <log> "<specs> --project=phone|tv|remote" [grep]`;
  - `verify-web.sh`, `build-web.sh`, `build.sh`;
  - `wait-ci.sh <PR>`, `wait-deploy.sh <sha>`.
- Web unit tests (`apps/web/test/*.test.ts`) run under the ROOT vitest config.

## CI and the merge (for the group PR)
**One `gh` visibility or merge call per Bash call, each in its own message.**
1. Scan: `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` and `... origin/main..HEAD` (exit 0 = clean).
2. Flip public: `gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`.
3. `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`. The body names 90c0, 90c1 and 90c2.
4. Wait ~20 s, then run `wait-ci.sh <N>` in the background (15 checks with `gate`, ~25-30 min).
5. **A failure:**
   - `gh pr checks <N> -R … --json name,link`;
   - `gh run view <run> -R … --job <job> --log-failed`;
   - a known flake: `gh run rerun <run> -R … --failed` while still public.
6. **Green**, each its own call:
   - `gh pr merge <N> -R Omarmarei/test-project --merge`;
   - `gh api repos/Omarmarei/test-project/pulls/<N> --jq '.merged, .merge_commit_sha'`;
   - flip private;
   - `gh repo view … --json visibility`.
   - No word from Omar needed.
7. **After the merge:**
   - `wait-deploy.sh <merge sha>`;
   - live check: a QR page `/buy?h=` for a code with no One still shows Home and One, and `/v1/health` answers 200;
   - `git fetch`, then `merge --ff-only origin/main`;
   - tick, with a row appended at RELAY.md's end, then `git commit -F - -- RELAY.md`;
   - scan, then push while private.

## Decisions taken (don't re-argue)
- **2026-12-11, Omar:** one PR per feature (90c0+90c1+90c2, 90e, 88); the XX:59 flake fixed (90c0, done).
- **2026-12-10, Omar, step 90:** Q1-Q7 all option 1. One (1 TV, US$12.99), Home (5 TVs, US$24.99).
  - Q1: a One covers the TV that paid or typed the code; if that TV leaves, the earliest-added uncovered TV takes it.
  - Q2: the pass is a support voucher only.
  - Q3: the beta voucher is Home.
  - Q6: the reminders went.
  - Q7: Egypt's price sells only to a TV's QR until 90e.
- **Leg 474's engineering choices (Omar can overrule):**
  - A covered TV is offered the upgrade alone (a One bought there would cover another TV under "This TV").
  - The start names a product only for the upgrade.
  - A Samsung upgrade gets no pre-check: the payment start is Paymentwall's, and the server keeps a Samsung upgrade bought with no One (leg 472's choice).
  - A store account that holds the upgrade gets Home instead.
- **Leg 472's:**
  - The QR page shows the upgrade in Home's place.
  - The order route still sells Home to such a household.
  - The start's `product` is optional.
- **Leg 473's:**
  - The e2e prices' upgrade: $12.00, 45.00 SAR, EGP 200.00 (test values).
  - The XX:59 fix picks a later programme.
- **Leg 471's:** the terms mention the upgrade "where it is offered".
- **Omar:** "Always merge without my confirmation." No more secrets reminders. Cap 700. Production migrations stay his word each time. Ask the admin-panel question at the plan's end (step 93).

## Gotchas
- **`paidFor` vs `paidArrived`:**
  - a covered TV is `paidFor` at once, so any new wait (a store's or the QR's) must pass the state from before the purchase, or it ends immediately;
  - `licence-page.ts` builds the Buy host itself: a new host member must be forwarded there too (as `paymentStart`'s product is).
- **The `-api` specs run only under e2e:web's `tv` project**, not plain `pnpm e2e`. Use `e2e-web-one.sh`, and `pnpm build:web` first when `.next` is stale or a web mutant ran.
- **A new spec that sets a reminder in the guide must use `e2e/reminder-clock.ts`**, or it fails at XX:59.
- **Removing or adding a TV button breaks the `-api` specs that count buttons:** grep `e2e/*-api.spec.ts`. A covered One TV's Licence page now has 5 buttons (`check, show, tvs, buy, close`).
- **The buy page reads the database** (`qrUpgradable` on `/buy?h=`).
- **Mutation runner:** `artifacts/mutate87g1.py`'s, imported by each step's script. Copy `artifacts/mutate90c1.py` for the list format, and set `base.ENV['LABLO_TEST_DATABASE']` for the Postgres groups.
- **French catalogs put a no-break space (U+00A0) before `:`** (`licence.makeConflict`). Edit/Write turn backslash-u escapes into raw characters: build them with `String.fromCharCode`, or avoid the colon (leg 474 did).
- **Write patch scripts with Write, never a heredoc** (memory `use-write-tool-for-doc-batches`).
- **`git commit -F - -- <path>`** commits only that path.
- **The context check is at 270k.** This leg spent ~170k reading before the first edit. Read only the lines named above, and log test and e2e output to files.
- **Memory pressure:** "exited unexpectedly (code=3221225794)" means rerun the later specs alone. Run heavy checks one at a time.
- **Known flakes:**
  - `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts`;
  - under load: `phone-remote-api:2203` and `:2500`, `remote-page-api:2449` and `:2509`, `licence-phone-api:107`, `licence-household.spec.ts:131`, `backup-settings.spec.ts:290`, `channel-logos.spec.ts:121`, `backup.spec.ts:106` (ar).
- **Shell:** foreground `sleep` is refused; no `jq` (use `gh --jq`); never run prettier; no `cd X && …` compounds; never end a reply on a status line without a tool call.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.
- Answer Omar in the reply where he asks; a decision goes through AskUserQuestion.

## Carry-forward reminders for Omar
- **Prices:** `LABLO_WEB_PRICES` can be set now (example in runbook web.md "The website sale"). The `upgrade` key starts selling on the QR when the 90c PR merges. Samsung's DPI portal and Paymentwall need a `LABLO_HOME_UPGRADE` item before the TVs can sell it.
- **Lawyer:** the terms changed for One and Home. Brief them from lablo.net's `/terms` and `/privacy` (checklist "Counsel").
- **Admin panel:** step 93 asks him at the end of the plan: 1 keep the `pnpm licence` CLI, 2 plan a web panel.
- **Press these keys (92e, live)**, in `pnpm dev`:
  - Live, a group on the rail, then Search (or BLUE): "In <group>". DOWN goes to "Search everything".
  - Movies: UP to the magnifier.
- **Seen, not fixed:** in Arabic the website's US price reads `$US 24.99`, because the RTL button doesn't isolate the price (fix: LRI…PDI around it).
- **Samsung follow-up** (reopened ticket):
  - Q3 yes/no with Checkout present;
  - `sbox-checkoutapi` as DEV;
  - what `buyItem` answers for an owned Non-consumable.
  - Record the answers in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open (it needs a TV that stays awake).
- **Drafts worth a native look:**
  - the French and Spanish words;
  - the Arabic One/Home sentences (website, listings, terms, privacy);
  - the upgrade's words, on the website and now on the TV.
- **Waiting on others:** Paymentwall's reply.
- **His next manual items** (omar-checklist): the lawyer brief; the Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, Neon Launch if needed. **The config expires on 2027-06-07.**
- **Legs:** cap 700; leg 475 is next, 225 left. About 6-8 legs finish the relay-buildable work:
  - 90c2: 1-2 more, then the group PR;
  - 90e: 2-3, with Omar's word on the migration;
  - 88: about 2;
  - then step 93's question.
