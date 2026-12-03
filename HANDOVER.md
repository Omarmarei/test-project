# Lablo IPTV: relay leg 273 opening prompt (written by leg 272, 2026-12-03)

You are leg 273 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. RELAY.md's "Phase 2: Omar's decisions" holds his decisions (now 15); phases 11-19 hold steps 60-86 (plus 78w, 78x, 78y and the new 78ci, 78hd).

## Status
- **Legs 1-271** did steps 1-33, 35-40, 39s1-39s7, 43-45, 48-65, 66a-66f, 67a-67d, 68a-68f, 69a-69h, 70-74, 75a1, 75a2a, 75a2b, 76a1-76a3, 77, 78a-78i, 78w1, 78w2. **78j** (`[needs TV]`) is skipped under option C. Older detail: `docs/relay-archive.md` (grep it, never read it whole).
- **Leg 272 (this one): 78w3 done.** PR #305 merged as `077be5e` (CI green: 7 passed; `engines`, `media`, `relay` skipped as a web-only change). Mutation 50/50 (`artifacts/mutate78w3.py`: unit 36, web 1, page 13); one test case added (an order id `o` + upper-case hex); docs: architecture.md "Built in step 78w3", runbook web.md "The buy page, `/buy` (step 78w3)", ADR-016 §F "Built in step 78w3". Gates: lint, typecheck, units 13,990, `test:web` 350, `build:web`, `e2e:web` (see the workers gotcha below).
- **Omar's decisions 14 and 15 written into RELAY** (relayed from leg 271's tab; memory omar-rule-review-2026-12-03):
  - **14:** step **78w3c** (the buy page keeps the code in `localStorage` up to 30 days, "I've saved it" removes it, an "Email this code to myself" `mailto:` link); step **78ci** (CI's `verify` e2e shards and throttled part skip on changes that touch no TV file; the `changes` job already skips engines/media/web/relay); step **78hd** (handover diet: the standing lists into `docs/omar-checklist.md`, then the 123 CLAUDE.md candidates grouped with keep/drop, that leg ends needs-you); **a Samsung smoke check every 5th leg** (275, 280, ...; Standard done's TV line "Loosened").
  - **15:** no email still (decision 7 stands); step **78x3** (a sticky lock against country hopping: refine so Omar's own per-country switch-off still works, e.g. evaluate today's rule with the trial's own country); step **78x4** (cap seat removals per household, about 5 in 30 days, a support reset).
  - **Declined (don't re-propose):** dropping the repo's public flip around CI; narrowing mutation.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md:** `grep -n "78w3c\|78ci\|78hd\|78w3b\|78x3\|78x4\|Loosened" RELAY.md`; read 78w3c's block only (about 4 lines) and decision 14. Don't read finished steps' blocks.
2. **The buy page's sources** by exports first: `apps/web/src/buy/keep.ts` (`keepOrder`, `keptOrder`, `BUY_KEY_PREFIX`, `StorageOf`), `flow.ts` (`startOrder`, `viewAfterPoll`), `BuyPage.tsx` (the `paid` and `lost` views; `sessionStore`), `phone/catalog.ts`'s `buy.*` words; `apps/web/e2e/buy.spec.ts` (tests at :129 :156 :175 :229 :283 :322 :342 :362).
3. **Memory:** mutation-script-windows (leg 272 line), iptv-web-backend-gotchas, iptv-repo-public-lablo (leg 272 line), iptv-relay-workerd-gotchas (leg 272 line), gh-pr-checks-watch-race, relay-leg-context-budget.

## Next steps, in order
1. **Check the state:** `git -C "<wt>" status` clean (bar gitignored files); `log --oneline -3` shows this handover's commit, `79e9645` (78w3 ticked), `077be5e` (the merge) = `origin/main`; `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE. Before any pnpm or node tool: `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`. Docker's `lablo-web-postgres-1` should be up. **No TV work in leg 273** (the Samsung smoke is legs divisible by 5: next is 275).
2. **78w3c** (RELAY 78w3c): refine in a few lines in RELAY, tests first, build, e2e, mutation (a `mutate78w3c.py`; reuse `mutate78w3.py`'s runner shape), docs (ADR-016 §F, runbook web.md "The buy page"), gates, PR, CI, merge. Points to settle while refining:
   - `keep.ts` stores `{code, product, expires}` in `localStorage` under `lablo.buy.<order>` (30 days from the order; `ORDER_UNPAID_KEPT_MS` in `sale.ts` is 30 days too); the page purges expired `lablo.buy.` keys on load (only those keys); "I've saved it" on the paid view removes the entry and shows a "saved" view (what it says: the code no longer shown here).
   - The `mailto:` link: no address (the buyer picks it), subject and body in the page's language, `encodeURIComponent` (Arabic), the code grouped and the TV's path (Settings › Licence › Buy a licence › I have a voucher). Nothing reaches our server; check the page's requests in e2e stay the order's POST and the state's GETs.
   - Tests to change: `buy.test.ts`'s keep units (expiry, purge, removal, a write read back), `buy.spec.ts`'s :229 lost test (a fresh context still has no code), a new return in a second tab of the same context (the code shows), "I've saved it". Line numbers in the mutation script follow `buy.spec.ts`.
   - Words: new `buy.*` en and ar entries (catalog parity test), fits at 412 and 320 px (the spec's `misfits` and `smallTaps`).
3. **Then 78ci** (CI's TV e2e parts skip on web-only changes; a skipped part must still report), **78hd** (ends needs-you on the 123 candidates), **78w3b** (`pnpm licence reissue --order <id>`), 78w4 (the TV's QR path; the store tickets' Q3 gates it), 78w5, 78x1, 78x2, 78x3, 78x4, 78y1-78y3. **78y3 must merge before step 34's relay deploy.**
4. **PR routine** (memory iptv-repo-public-lablo): secrets scan of the commits not yet public; then the flip as **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences` (allow-listed); wait ~30 s (`timeout 32 tail -f /dev/null`); push; `gh pr create --body-file`; confirm 10 checks after ~25 s; poll in bounded loops under 10 minutes; merge on green (`gh pr merge N --merge`); the private flip at once (exact command alone); wait ~20 s; `git fetch`; `merge --ff-only origin/main`; tick, progress row, commit, push. **Only a refusal of the bare command means needs-you.**
5. **Never call Paymentwall's API with keys** (its published test keys included). The widget URL is only built, never fetched; the e2e stands in for its host with `page.route`.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed: this handover's commit on `79e9645` on `077be5e` (= origin/main). No PR open. Repo PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: untouched by the relay; its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` at `20261203120000_web_orders` (test-only). **Nothing in production.**
- **Gitignored but present:** `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`, `apps/web/.next` (built clean after the mutation run, from `10de075`'s source = what merged), `dist/`, `artifacts/` (`mutate78w3.py` and its `-out`, `screenshots/buy-*.png`, `playwright-web-results/`, `relay-e2e-state`).
- **Nothing running.**

## Verified vs not
- **Verified (leg 272):** 78w3's mutation 50/50; lint, typecheck, units 13,990 passed, `test:web` 350, `build:web`; `e2e:web`: 111 passed at 8 workers plus the two relay specs 44/44 at 2 workers; CI green on PR #305; merged; repo private again.
- **Not verified, from earlier legs:**
  - **Paymentwall's questions** (RELAY 78w1): does it sign an Egyptian company; its fees; does the widget ask the email itself when we send none; may one project serve the LG and the website (is the widget code `pw` right); is `history[registration_date]` needed; is `REVENUE_PAYMENT` in USD for a SAR purchase (the floor check assumes USD).
  - **The success URL's origin on Vercel:** `pageOrigin` prefers the browser's `Origin`; check one order's `success_url` on the first deploy (step 34).
  - **Tax:** counsel (doc 05 §6, §10). Earlier legs' list: `git show 8a1bed6:HANDOVER.md`, "Verified vs not".
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34. `20261202120000_remote_codes` and `20261203120000_web_orders` join the first production `prisma migrate deploy` there, with Omar's word.

## Gotchas and lessons
**This leg (272; saved in memory):**
- **The repo flip must be the exact allow-listed command, alone in its Bash call.** A compound call (a Python step plus `gh repo edit ... && echo`) matched no exact allow rule, so the classifier judged it and refused ("Undermining Oversight"); the bare command then passed at once (memory iptv-repo-public-lablo).
- **A whole local `pnpm e2e:web` fails relay specs at 8 workers** (16 cores; `fullyParallel`; CI runs 2): their room opens outrun the relay's `OPEN_LIMIT` of 10 a minute (the TV's socket `readyState` 3, "the TV's hello 1"); an immediate rerun fails more. Run them as CI does: `pnpm e2e:web e2e/remote-page-api.spec.ts e2e/phone-remote-api.spec.ts --workers=2` after a 60 s pause (memory iptv-relay-workerd-gotchas).
- **A locale mutant can be equivalent on Node's ICU:** `'ar-u-nu-latn'` → `'ar'` survives on ICU 78 / CLDR 48 (`ar` already gives Latin digits); mutate to `'ar-SA'`. A test list's `ORDER.toUpperCase()` didn't kill an `[0-9a-fA-F]` mutant because the upper-case `O` failed first: change one thing per case (memory mutation-script-windows).
- **Page mutants** (`build:web` + one `buy.spec.ts` test by `file:line`) took 30-60 s each; 10 fit one foreground call. Rebuild with clean source after.
- **A `gh` poll can die with `TLS handshake timeout`:** don't read an empty count as done; rerun the loop (memory gh-pr-checks-watch-race).
- **Peer messages from leg 271's tab carried Omar's decisions** (14, 15): verified against memory omar-rule-review-2026-12-03 and the code before writing them in (memory relay-peer-session-decisions). Decision 3 switches the lock per store **and country**, which 78x3 must keep working.

**Still true from earlier legs** (full lists: `git show 8a1bed6:HANDOVER.md` and `git show 25fa661:HANDOVER.md`, "Gotchas and lessons"): `next start`'s `request.url` says `localhost` (build our absolute URLs with `pageOrigin`); Playwright can't read a response body after navigating away (`route.fetch` then `route.fulfill`); `Intl.NumberFormat` puts a no-break space after a currency code (build it with `String.fromCharCode(0xa0)`); CI is 10 checks, ~15-28 minutes, with known flakes (`auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, artifact-upload ECONNRESET, the media job's installs); no CI suite after 2-3 minutes = githubstatus, reopen once; foreground `sleep` is refused (`timeout 35 tail -f /dev/null`); mutation: read each kill's failing check, never list loop-making mutants, a control per group; full unit suite before a commit that changes a shared shape; heavy work one at a time; Docker paths need `MSYS_NO_PATHCONV=1`; Python `newline=""` and `-X utf8`; write patch scripts holding curly quotes or Arabic with the Write tool; no `jq`, `rev` or `grep -P`; e2e:web starts four servers (stop `pnpm relay:dev` first), a Node-side POST keys its rate limit on `x-forwarded-for`; `git grep -- apps e2e`; an empty migration folder breaks `test:web` (P3015); NODE_OPTIONS needs the D:/ path; a `cd` inside a Bash call moves the shell's cwd for later calls: use absolute paths.

## Working rules
- **Git:** never call EnterWorktree; `git -C "<wt>"` and absolute paths; scoped `git add`, check `git diff --cached --name-only`, `git commit -F -` with the session's attribution lines; never a bare `git stash`.
- **Publish-safe repo:** no secrets, addresses (test ones TEST-NET and 2001:db8:: only) or personal data; no team, league or broadcaster names; no vendor SDKs or their test keys; Samsung's DPI key never in the app or the repo.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each needs Omar's one-word OK: a deploy, a production migration, a store submission, a Cloudflare account action or `wrangler deploy`, a production data write. A local dev migration is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. **TVs:** only the Samsung smoke every 5th leg (275, 280, ...), when it answers by itself; never ask Omar to act at a TV; mute Lablo after launch; the LG and the `[needs TV]` items wait for the end of the build-out.

## Open decisions and gates
- **78w3's calls** (RELAY 78w3 "Refined in leg 271"; reversible until step 34): the success URL's origin rule and its `lang`; `/buy` a 404 while the sale is off; the page `noindex` until Omar launches the sale; a lost code goes to support, who needs 78w3b's `reissue`. (The code kept only in the tab's `sessionStorage` is superseded by decision 14: 78w3c.)
- **78w2's calls** stand (RELAY 78w2 "Refined in leg 269"). Earlier legs' calls: `git show 8a1bed6:HANDOVER.md`, "Open decisions and gates".
- **Gates waiting on Omar, later:** Paymentwall's answers (above); **the website's prices** (`LABLO_WEB_PRICES`, per country, each above the floors: pass US$5, lifetime US$15); 78x1's question about TVs whose platform gives no ID; 78hd's 123 CLAUDE.md candidates (that leg asks him); step 34 (accounts, keys, every deploy and production migration); the store tickets (Q3 gates 78w4's QR).

## Checks for Omar
1. **78w3 (looking, ~5 min):** `artifacts/screenshots/buy-offers-en-412.png`, `buy-paid-ar-320.png`, `buy-lost-ar-412.png` in the worktree. Are the words right? Especially: "Lablo asks nothing about you here: no name, no email. Paymentwall takes the payment, under its own terms." (counsel words it), and "Write it down now: Lablo can't show it again." (78w3c will change this line, since the code stays until "I've saved it".)
2. **78w2 (reading, ~5 min):** runbook web.md "The website sale" and ADR-016 §F "Built in step 78w2". Is one env value, `LABLO_WEB_PRICES`, the right switch and price list? Which prices do you want? Is deleting an unpaid order after 30 days right?
3. **Paymentwall:** add to RELAY 78w1's questions: is `pw` right for one project serving the Smart TV SDK and the web widget; is `history[registration_date]` required; is `REVENUE_PAYMENT` in USD for a purchase in another currency.
4. **Leg 268's checks 1-21 stand** (`git show 8a1bed6:HANDOVER.md`, "Checks for Omar"). Step 78hd will move these lists into one file.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8): the Samsung Partner application (due 1 Dec); the two store tickets (due 3 Dec; Samsung's has Q7; both Q3s gate the website QR); the publishing company (Egyptian) and counsel by 5 Dec; **step 34's accounts and keys by 10 Dec:**
  - **Vercel:** confirm the plan on Vercel's own pricing and terms pages first (likely Pro, ~US$20 a month);
  - **the Vercel names:** `DATABASE_URL`, the `R2_*` four, the `UPSTASH_*` two, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, the `SAMSUNG_*` three, `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`, `LABLO_RELAY_ORIGIN`, `LABLO_WEB_PRICES` (unset keeps the website sale off and `/buy` a 404);
  - **Cloudflare:** Workers Paid with a US$15 spending limit; "Pseudo IPv4" off; 78y3 merged before the first deploy; a custom domain; unique rate-limit ids; `wrangler deploy` with his word; then `PRODUCTION_RELAY_BASE` and `LABLO_RELAY_ORIGIN`;
  - **Paymentwall's setup:** the pingback URL `https://<domain>/v1/licence/paymentwall`, version 3, the products `LABLO_PASS_1Y` and `LABLO_LIFETIME`, `REVENUE_PAYMENT`, Evaluation Mode, the project key in `tv-defines.config.ts`;
  - the production config's `licence.tokenKeys`. He puts the values in Vercel and in a file outside the repo himself (never `apps/web/.env`).
  - When Samsung answers Q1: `SAMSUNG_CHECKOUT` turns on.
- **At the LG TV:** Dev Mode's "Remain Session". **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:** the ToS and privacy text for a paid app, the refund policy, the DMCA agent; a household's deletion; the consent line (decision 11); the website sale's terms and paid codes, and the buy page's privacy line; **the Gulf VAT** (SA 15%, OM 5%, BH 10%, AE 5% from the first consumer sale; whether the LG's in-app sales already create the duty; Egyptian VAT on sales abroad); the privacy text's list (`git show 8a1bed6:HANDOVER.md`), plus: a website order keeps no buyer detail, but its id links Paymentwall's record (which holds the buyer's email) to the code's hash and the licence it gave; 78w3c's 30 days of the code in the buyer's own browser.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends (keep the two repo-flip rules if he wants the CI routine to stay automatic).
- **One hundred and twenty-three CLAUDE.md gaps wait for his word:** candidates 1-122 in `git show 8a1bed6:HANDOVER.md` ("Carry-forward reminders"), and 123 (leg 269): a relay leg's refinement reads only what its step changes. Step 78hd brings them to him in one sitting.
- **No secret to rotate** is pending from this run.
