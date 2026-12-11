# Lablo IPTV: relay leg 474 opening prompt (written 2026-12-11 by leg 473)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#14 is the latest, merged**; none open).

## What leg 473 did (don't redo)
- **90c0 built and ticked ("merges with the 90c PR"), commit `efa47136`: the XX:59 flake is fixed in the specs.**
  - New `e2e/reminder-clock.ts`:
    - `startTime(channel)`: step 91's helper, moved from reminders.spec.ts. reminders-page.spec.ts now starts its `page.clock` with it too.
    - `toRemindable(page, remote, forward)`: text-fit's two reminders (the guide step, and Settings' "Reminders") go to the first programme that starts at least 3 minutes ahead.
  - Proven with temporary clock patches (not committed):
    - before the fix, at XX:59:10, text-fit failed exactly as CI did and reminders-page failed in en and ar;
    - after the fix, at the same clock, the whole en-US walk and reminders-page passed.
  - On the real clock: 6/6.
- **90c1 built and ticked ("merges with the 90c PR"), commit `a7c6fde9`** (on top of leg 472's `99ce69cb`):
  - e2e:web `apps/web/e2e/buy.spec.ts`:
    - a new English test: a QR on a code holding a One shows the upgrade, then One, with no Home. The upgrade card has Home's accent (a computed-style check). The `LABLO_HOME_UPGRADE` widget asks $12.00, both TVs are licensed once it is paid, and then the page offers Home and One again;
    - the Arabic QR test goes on to the upgrade at 45.00 SAR, in Latin digits;
    - shots at 412, 320 and 1280 px, looked at.
  - The e2e prices (`E2E_SALE_ENV` in `apps/web/test/web-db.ts`) now have an `upgrade` key in each entry, and `orderPingback` takes `LABLO_HOME_UPGRADE`.
  - Mutants: `artifacts/mutate90c1.py` (gitignored), 22/22 plus one equivalent. The survivor `a-tv-one-ignored` exposed a gap: no test had a TV's own upgrade beside its own One. licence-admin.web's 90c1 test now covers it.
  - Docs updated:
    - runbook web.md: the QR's upgrade, the start's `product`, the 409s;
    - runbook licence.md: the lookups' mark;
    - architecture.md: a 90c1 note under decision 20;
    - ADR-016: the route table, and "Who may buy the upgrade".
  - Checks:
    - gate green: lint, typecheck, `pnpm test` 21065 + 14 skipped;
    - `pnpm verify:web` 243/244. The failure was `remote-page-api.spec.ts:2509` (French lineup), a load flake that passed 12/12 alone.
- Pushed while private (the scan was clean). No PR yet: the 90c PR opens when 90c2 is done.

## Your steps, in order
1. `git -C "<wt>" status`: clean apart from gitignored `artifacts/`. `log --oneline -4`: this handover's commit, `a7c6fde9`, `efa47136`, `a9da74dd`. `origin/main` is `10a9baf2`.
2. Read RELAY.md line 5943-5945 (90c2 and its "Done when") and line 5873 (step 90's list for the Buy screen: "an uncovered TV on a code with a One (its own trial, the upgrade from 90c2)"). Read nothing else in RELAY.md.
3. **90c2 (2 legs): the upgrade on the TV.**
   - **Who sees the offer:** every TV of a code holding a One and no Home, covered and uncovered alike. The token's `codeLicence` says so (`{kind: 'one', ones}`). A Home code's TVs never see it.
   - **What the TV needs:**
     - the price from the store;
     - the words in four languages;
     - both stores' fakes: `e2e/fake-samsung-billing.ts` and platform-browser's;
     - `STORE_PRODUCTS` in `packages/platform-api/src/index.ts:202` is `['one', 'home']`. The upgrade joins it here, and `test/store-products.test.ts` pins the TV's ids to the server's `STORE_PRODUCT_IDS` (`LABLO_HOME_UPGRADE`).
   - **The start:** the TV's payment start for LG and the QR must send `product: 'upgrade'` when the upgrade is picked (`packages/data/src/licence-service.ts` ~:606 posts `/v1/licence/payment`). The server answers 409 for a code that may not upgrade, and the TV must handle that.
   - **The QR:** the TV's phone QR (`/buy?h=`) already shows the upgrade by itself (90c1).
   - **Done when:**
     - `pnpm verify` is green;
     - e2e on the LG (phone QR) and Samsung paths: a covered and an uncovered TV on a One code see the upgrade, and a Home code's TVs don't;
     - after paying, every TV on the code is covered;
     - text-fit passes in four languages.
   - **Before you build:** grep the Buy screen (`apps/tv/src/licence/screens/buy.ts`) and its tests. Adding a TV button breaks the `-api` specs that count buttons: grep `e2e/*-api.spec.ts`.
4. **The leg that finishes 90c2 opens the one 90c PR** (90c0+90c1+90c2): CI, merge, live check ("CI and the merge" below). Live check: a QR page `/buy?h=` for a code with no One still shows Home and One, and `/v1/health` answers 200.
5. Then **90e** (line 5946; its own PR; the migration needs Omar's word; drop `BuyerReminder` and the household columns there), **88** (line 5428; its own PR), then **93** (the admin-panel question: the leg that ticks the last other relay-buildable step ends as needs-you with it).

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, over `a7c6fde9` (90c1's finish), `efa47136` (90c0), `a9da74dd`, `42e6bbfe`, `99ce69cb` (90c1's start) and `10a9baf2` (= origin/main). Everything is pushed while private. No PR open. `core.hooksPath` = `.githooks`.
- **Environment:**
  - Before any pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`.
  - For web tests on Postgres: `export LABLO_TEST_DATABASE=lablo_test_473` (any `lablo_test_<x>` works).
  - The Docker containers `lablo-web-*` are up.
  - `apps/web/.next` holds a current build (from verify:web).
- **Scripts:** in `C:/Users/Omarm/.claude/jobs/e4b9ed2b/tmp/`. To use one, copy it into your own job tmp and change its `T=` with Write:
  - `gate.sh`: lint, typecheck, `pnpm test`, each logged;
  - `e2e-some.sh <log> <specs> [-g …]`;
  - `e2e-web-one.sh <log> "<specs> --project=phone|tv|remote" [grep]`;
  - `verify-web.sh`, `build-web.sh`;
  - `build.sh` (build:tv; its `T=` still points at 1ed2804a: rewrite it);
  - `wait-ci.sh <PR>`, `wait-deploy.sh <sha>`.
- Web unit tests (`apps/web/test/*.test.ts`) run under the ROOT vitest config. `-c vitest.web.config.ts` takes only `*.web.test.ts`.

## CI and the merge (for the group PR)
**One `gh` visibility or merge call per Bash call, each in its own message.**
1. Scan: `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` and `... origin/main..HEAD` (exit 0 = clean).
2. Flip public: `gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`.
3. `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`. The body names all three steps.
4. Run `wait-ci.sh <N>` in the background (15 checks with `gate`, about 25-30 min).
5. **A failure:**
   - get the job's link with `gh pr checks <N> -R … --json name,link`, then `gh run view <run> -R … --job <job> --log-failed`;
   - a known flake: `gh run rerun <run> -R … --failed` while still public;
   - text-fit at XX:59 should no longer fail. If it does, read why: that means a new trap.
6. **Green**, each its own call:
   - `gh pr merge <N> -R Omarmarei/test-project --merge`;
   - `gh api repos/Omarmarei/test-project/pulls/<N> --jq '.merged, .merge_commit_sha'`;
   - flip private;
   - `gh repo view … --json visibility`.
   - No word from Omar needed.
7. **After the merge:**
   - `wait-deploy.sh <merge sha>`;
   - `git fetch`, then `merge --ff-only origin/main`;
   - tick, with a row **appended at RELAY.md's end**, then `git commit -F - -- RELAY.md`;
   - scan, then push while private.

## Decisions taken (don't re-argue)
- **2026-12-11, Omar (leg 472's tab):** one PR per feature (90c0+90c1+90c2, 90e, 88); fix the XX:59 flake (90c0, done).
- **2026-12-10, Omar, step 90:** Q1-Q7 all option 1. One (1 TV, US$12.99), Home (5 TVs, US$24.99).
  - Q1: a One covers the TV that paid or typed the code; if that TV leaves, the earliest-added uncovered TV takes it.
  - Q2: the pass is a support voucher only.
  - Q3: the beta voucher is Home.
  - Q6: the reminders went.
  - Q7: Egypt's price sells only to a TV's QR until 90e.
- **Leg 472's engineering choices (Omar can overrule):**
  - The QR page shows the upgrade in Home's place, since it covers the same TVs for less.
  - The order route still sells Home to such a household; only the page leaves it out.
  - The start's `product` is optional.
  - A Samsung upgrade with no One is kept.
- **Leg 473's:**
  - The XX:59 fix picks the programme after the next instead of waiting out the minute, or uses `startTime` where `page.clock` is installed.
  - The e2e prices' upgrade: $12.00, 45.00 SAR, EGP 200.00. These are test values only.
- **Leg 471's:** the terms mention the upgrade "where it is offered" (no new legal text for 90c).
- **Omar:** "Always merge without my confirmation." No more secrets reminders. Cap 700. Production migrations stay his word each time. Ask the admin-panel question at the plan's end (step 93).

## Gotchas
- **A new spec that sets a reminder in the guide must use `e2e/reminder-clock.ts`** (`startTime` with `page.clock`, `toRemindable` on the real clock), or it fails at XX:59.
- **To reproduce a clock trap without waiting for the hour**, patch temporarily:
  - `page.clock.install({ time: <slot end> - 50_000 })` before the step's `fresh()`;
  - or `setSystemTime` when the clock is already installed;
  - guard the walk's later `page.clock.install()`;
  - take the slot from `slotMinutes(ordered[0])`.
- **Web e2e mutants leave the mutant built in `apps/web/.next`:** run `pnpm build:web` before any other e2e:web run (verify:web builds first).
- **Mutation runner:** `artifacts/mutate87g1.py`'s, imported by each step's script. Copy `artifacts/mutate90c1.py` for the list format, and set `base.ENV['LABLO_TEST_DATABASE']` for the Postgres groups.
- **Removing or adding a TV button breaks the `-api` specs that count buttons:** grep `e2e/*-api.spec.ts`. Plain `pnpm e2e` skips them; verify:web or CI's `web` job runs them.
- **The buy page reads the database** (`qrUpgradable` on `/buy?h=`).
- **Legal sections stay under 620 characters,** with the same paragraph count in every language.
- **Edit/Write turn backslash-u escapes into raw characters** (memory `write-tool-raw-unicode-escapes`).
- **`git commit -F - -- <path>`** commits only that path.
- **The context check is at 270k.** Log test and e2e output to files and read them with `grep`/`tail`. This leg reached the check after two steps; 90c2 alone is planned as 2 legs.
- **Memory pressure:** "exited unexpectedly (code=3221225794)" means rerun the later specs alone. Run heavy checks one at a time.
- **Known flakes:**
  - `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts` (~245);
  - under load: `phone-remote-api:2203` and `:2500`, `remote-page-api:2449` and `:2509` (fr lineup, leg 473), `licence-phone-api:107`, `licence-household.spec.ts:131`, `backup-settings.spec.ts:290`, `channel-logos.spec.ts:121`, `backup.spec.ts:106` (ar).
- **Shell:** foreground `sleep` is refused; no `jq` (use `gh --jq`); never run prettier; no `cd X && …` compounds; never end a reply on a status line without a tool call (waiting on a background job's notice is fine).
- **Answer Omar in the reply where he asks** (memory `answer-omar-in-chat`). A decision goes through AskUserQuestion.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Prices:** `LABLO_WEB_PRICES` can be set now. The example value is in runbook web.md "The website sale". The `upgrade` key starts selling on the QR when the 90c PR merges.
- **Lawyer:** the terms changed for One and Home. Brief them from lablo.net's `/terms` and `/privacy` (checklist "Counsel").
- **Admin panel:** step 93 asks him at the end of the plan: 1 keep the `pnpm licence` CLI, 2 plan a web panel.
- **Press these keys (92e, live)**, in `pnpm dev`:
  - Live, a group on the rail, then Search (or BLUE): "In <group>". DOWN goes to "Search everything".
  - Movies: UP to the magnifier.
- **Seen, not fixed:** in Arabic the website's US price reads `$US 24.99` (the price isn't isolated in the RTL button). Worth a small fix (an LRI…PDI around the price).
- **Samsung follow-up** (reopened ticket): Q3 yes/no with Checkout present; `sbox-checkoutapi` as DEV; what `buyItem` answers for an owned Non-consumable. Record the answers in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open (it needs a TV that stays awake).
- **Drafts worth a native look:** the French and Spanish words; the Arabic One/Home sentences (website, listings, terms, privacy) and the upgrade card's words.
- **Waiting on others:** Paymentwall's reply.
- **His next manual items** (omar-checklist): the lawyer brief; the Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, Neon Launch if needed. **The config expires on 2027-06-07.**
- **Legs:** cap 700; leg 474 is next, 226 left. About 6-8 legs finish the relay-buildable work:
  - 90c2: 2 legs, then the group PR;
  - 90e: 2-3 legs, with Omar's word on the migration;
  - 88: about 2;
  - then step 93's question.
