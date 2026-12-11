# Lablo IPTV: relay leg 476 opening prompt (written 2026-12-11 by leg 475)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#14 is the latest, merged**; none open).

## What leg 475 did (don't redo)
- **90c2 still partial, commit `b5b1876b`** (pushed while private, scan clean). The e2e and a fix:
  - `packages/data/src/licence-service.test.ts`: the start's `product` is sent last (three products); five bad ones throw, nothing sent.
  - The fakes sell the upgrade:
    - `e2e/fake-samsung-billing.ts`: `FAKE_SAMSUNG_ITEMS.upgrade` = `LABLO_HOME_UPGRADE` / "Lablo One to Home", prices US 12, SA 45;
    - `e2e/fake-pwsmart.ts`: `FAKE_PAYMENTWALL_PRICES.LABLO_HOME_UPGRADE` = 12 USD.
  - **A fix in `apps/tv/src/licence/screens/buy.ts` `upgradeGone`:** when the check after a refused upgrade finds the TV covered by a Home (`!buyable`), the Buy screen closes (`options.done(false, screen, false)`). Before, it re-read the shelf and offered Home to a TV a Home covers. Unit test: "the upgrade refused because the code holds a Home now" in buy.test.ts.
  - e2e, each run green on its own:
    - `licence-samsung.spec.ts` (stand-in), a new test: uncovered (upgrade + One, focus on the upgrade with 2 TVs); covered after a check ("Upgrade to Home", the upgrade alone); bought (`buyItem` with `LABLO_HOME_UPGRADE`, posted as `upgrade`, Home).
    - `licence-two-tvs-api.spec.ts`: a new fake-store test (B buys a One, then the upgrade; B and A Home; no Buy button). The 90b3 test now also asserts the upgrade row.
    - `licence-paymentwall-api.spec.ts`, +2 (en-US):
      - the upgrade: start `product: 'upgrade'` (204), form `LABLO_HOME_UPGRADE`, the TV waits past its own One, then the pingback ends the wait;
      - the real 409 when the code holds a Home by then: no form, the Licence page says Home.
    - `licence-phone-api.spec.ts`, +1: a covered TV's QR stays until the upgrade's pingback.
    - `text-fit.spec.ts`, all 8 green (en/ar/fr/es x 2 sizes): three new looks (`settings-licence-upgrade`, `licence-buy-home` drawn in, `licence-buy-changed`). The walk's `licence-buy` look now shows the upgrade, because its code holds a One.
  - `docs/architecture.md`: the 90c2 note under decision 20 (after the 90c1 note).
  - Gate green: lint, typecheck, `pnpm test` 21104 + 14 skipped. Screenshots looked at.
  - **Not run yet:** `pnpm build:tv`, `pnpm verify`, `verify:web`, mutants.
- RELAY.md: a "Partial (leg 475)" note under 90c2 lists what is done and what is left, and leg 475's progress row is appended at the end (in this handover's commit).

## Your steps, in order
1. `git -C "<wt>" status`: clean apart from gitignored `artifacts/`. `log --oneline -3`: this handover's commit, `b5b1876b`, `450ba7b6`. `origin/main` is `10a9baf2`.
2. Read RELAY.md's 90c2 block only: grep `90c2. \*\*The upgrade on the TV` and read that line plus the next 6. Read nothing else in RELAY.md.
3. **Finish 90c2**, in this order:
   1. Docs:
      - `docs/runbooks/licence.md` "What support does" (line ~220): a short item on the TV's upgrade offer. Every TV of a One code sees it; the start names `upgrade`; a 409 means the code changed.
      - `docs/store/screenshots.md` row 14: add `&store-upgrade=<price>` (the desktop fake store's query, `packages/platform-browser/src/fake-store.ts`).
   2. `pnpm build:tv` (`build.sh`; budget: licence.js is a lazy file ≤ 200 KB), then `pnpm verify`. Then `verify:web` (`verify-web.sh`). It runs every `-api` spec together, including leg 475's four new tests, which so far ran only one by one.
   3. Mutants. Write the list first, in the format of `artifacts/mutate90c1.py` (copy it). Each mutant and the test that should kill it:
      - `upgradeOffered` always false: buy.test "is offered on every TV…", e2e two-tvs;
      - `shelfFor` keeps Home beside the upgrade: buy.test "shelfFor…";
      - `paidArrived` ignores `before`: buy.test "paidArrived…" and "a covered TV paid for the upgrade waits…";
      - `startPayment` goes on after a conflict: buy.test "the upgrade's start names it; refused…";
      - no product sent: licence-service.test's new case, and buy.test;
      - `upgradeGone` always calls `load()`: buy.test "…holds a Home now";
      - `LicencePage` always says `licence.buy`: buy.test "the page's Buy button says…".
      Count a kill only after reading which check failed.
   4. Tick 90c2, with your row appended at RELAY.md's end. Then **open the one 90c PR** (90c0+90c1+90c2) and follow "CI and the merge" below.
4. Then **90e** (grep `90e.`; its own PR; the migration needs Omar's word; it drops `BuyerReminder` and the household columns), then **88** (grep `- \[ \] 88.`; its own PR), then **93** (the admin-panel question: the leg that ticks the last other relay-buildable step ends as needs-you with it).

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, over:
  - `b5b1876b` (90c2 e2e + fix);
  - `450ba7b6` (leg 475's opening handover);
  - `b30c546b` (90c2's TV code);
  - `7491b3f7`;
  - `a7c6fde9` (90c1);
  - `efa47136` (90c0);
  - `a9da74dd`, `42e6bbfe`, `99ce69cb`;
  - `10a9baf2` (= origin/main).
- Everything is pushed while private. No PR is open. `core.hooksPath` = `.githooks`.
- **Environment:**
  - Before any pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`.
  - For web tests on Postgres: `export LABLO_TEST_DATABASE=lablo_test_475` (any `lablo_test_<x>` works).
  - The Docker containers `lablo-web-*` are up. `apps/web/.next` was built at 15:58 and is current: no `apps/web` change since.
- **Scripts** are in `C:/Users/Omarm/.claude/jobs/c72343c9/tmp/`, with their `T=` pointing there. Copy them into your own job tmp, then fix the `T=` with `sed -i 's#jobs/c72343c9/tmp#jobs/<yours>/tmp#g'`:
  - `gate.sh`;
  - `e2e-some.sh <log> <specs> [-g …]` (chromium);
  - `e2e-web-one.sh <log> "<specs> --project=tv" [grep]`;
  - `verify-web.sh`, `build-web.sh`, `build.sh`;
  - `wait-ci.sh <PR>`, `wait-deploy.sh <sha>`.
- Logs carry colour codes: read them through `sed -e 's/\x1b\[[0-9;]*m//g'`.
- Web unit tests (`apps/web/test/*.test.ts`) run under the ROOT vitest config.

## CI and the merge (for the group PR)
**One `gh` visibility or merge call per Bash call, each in its own message.**
1. Scan: `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` and `... origin/main..HEAD` (exit 0 = clean).
2. Flip public: `gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`.
3. `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`. The body names 90c0, 90c1 and 90c2, and the `upgradeGone` fix.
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
- **Leg 475's engineering choice (Omar can overrule):** a refused upgrade whose check finds a Home closes the Buy screen with no thanks. The Licence page then says Home, so the "changed" line is never seen in that case; it still shows when the code lost its One.
- **Leg 474's:**
  - A covered TV is offered the upgrade alone (a One bought there would cover another TV under "This TV").
  - The start names a product only for the upgrade; the QR's names none.
  - A Samsung upgrade gets no pre-check.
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
- **Samsung purchases can't reach the real server in e2e**: its DPI hosts are hard-coded. The Samsung buy flow lives in the stand-in spec. The stand-in sends `codeLicence` only as the test sets it.
- **Every Buy-screen purchase runs a create first**, so a TV that made its code earlier shows two `/v1/licence/household` POSTs.
- **Covering a TV by a voucher on the real API:** see `coveredByOne` in `licence-paymentwall-api.spec.ts`. It reads the create's body from `front.received`, POSTs `/redeem`, then `unroute(CHECK)` and `checkNow`.
- **`paidFor` vs `paidArrived`:** a covered TV is `paidFor` at once, so any wait must pass the state from before the purchase. `licence-page.ts` builds the Buy host itself: a new host member must be forwarded there too.
- **The `-api` specs run only under e2e:web's `tv` project**, not plain `pnpm e2e`. Use `pnpm build:web` first when `.next` is stale or a web mutant ran.
- **A new spec that sets a reminder in the guide must use `e2e/reminder-clock.ts`**, or it fails at XX:59.
- **Removing or adding a TV button breaks the `-api` specs that count buttons:** grep `e2e/*-api.spec.ts`. A covered One TV's Licence page has 5 buttons (`check, show, tvs, buy, close`); a Home TV's has 4.
- **Mutation runner:** `artifacts/mutate87g1.py`'s, imported by each step's script. Set `base.ENV['LABLO_TEST_DATABASE']` for the Postgres groups.
- **French catalogs put a no-break space (U+00A0) before `:`**. Edit/Write turn backslash-u escapes into raw characters.
- **Write patch scripts with Write, never a heredoc.** `git commit -F - -- <path>` commits only that path.
- **The context check is at 270k.** Leg 475 hit it after the e2e, with the build, verify and mutants left. Log all test output to files.
- **Memory pressure:** "exited unexpectedly (code=3221225794)" means rerun the later specs alone. Run heavy checks one at a time (text-fit takes 3.7 min).
- **Known flakes:**
  - `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts`;
  - under load: `phone-remote-api:2203` and `:2500`, `remote-page-api:2449` and `:2509`, `licence-phone-api:107`, `licence-household.spec.ts:131`, `backup-settings.spec.ts:290`, `channel-logos.spec.ts:121`, `backup.spec.ts:106` (ar).
- **Shell:** foreground `sleep` is refused; no `jq` (use `gh --jq`); never run prettier; no `cd X && …` compounds; never end a reply on a status line without a tool call (with a background command running, ending the turn is fine: its notice resumes the leg).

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
- **Press these keys (90c2, after its PR)**, in `pnpm dev`: there is no desktop way to make a One code without the API. The e2e screenshots `licence-upgrade-en-{page,buy,paymentwall}` and `text-fit/*-licence-buy*` show it.
- **Seen, not fixed:** in Arabic the website's US price reads `$US 24.99`, because the RTL button doesn't isolate the price (fix: LRI…PDI around it). The TV's Arabic Buy screen reads `US$12.00` correctly.
- **Samsung follow-up** (reopened ticket):
  - Q3 yes/no with Checkout present;
  - `sbox-checkoutapi` as DEV;
  - what `buyItem` answers for an owned Non-consumable.
  - Record the answers in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open (it needs a TV that stays awake).
- **Drafts worth a native look:**
  - the French and Spanish words;
  - the Arabic One/Home sentences (website, listings, terms, privacy);
  - the upgrade's words, on the website and on the TV.
- **Waiting on others:** Paymentwall's reply.
- **His next manual items** (omar-checklist): the lawyer brief; the Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, Neon Launch if needed. **The config expires on 2027-06-07.**
- **Legs:** cap 700; leg 476 is next, 224 left. About 6-8 legs finish the relay-buildable work:
  - 90c2: 1 more, then the group PR;
  - 90e: 2-3, with Omar's word on the migration;
  - 88: about 2;
  - then step 93's question.
