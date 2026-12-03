# Lablo IPTV: relay leg 272 opening prompt (written by leg 271, 2026-12-03)

You are leg 272 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. RELAY.md's "Phase 2: Omar's decisions" holds his decisions (13); phases 11-19 hold steps 60-86 (plus 78w, 78x and 78y).

## Status
- **Legs 1-270** did steps 1-33, 35-40, 39s1-39s7, 43-45, 48-65, 66a-66f, 67a-67d, 68a-68f, 69a-69h, 70-74, 75a1, 75a2a, 75a2b, 76a1-76a3, 77, 78a-78i, 78w1, 78w2. **78j** (`[needs TV]`) is skipped under option C. Older detail: `docs/relay-archive.md` (grep it, never read it whole).
- **Leg 271 (this one): 78w3 refined and built, e2e green, NOT ticked.** The context check fired at 303k before mutation.
  - **Refined** (RELAY 78w3 "Refined in leg 271"): the plan, the views, the headers, which checks apply (the phone pages' fits, not the TV's text-fit). **New step 78w3b:** `pnpm licence reissue --order <id>` (support replaces a lost, unredeemed code so a refund still closes what the buyer holds).
  - **Built** (`d013e1b`): `apps/web/src/app/buy/page.tsx` (language as `/p`; `saleModel(() => salePrices(), requestCountry(headers))`: `off` → `notFound()`); `apps/web/src/buy/`: `BuyPage.tsx` (views: offers, ordering, leaving, storage, limited, failed, confirming, late, paid, lost, refunded, unknown), `flow.ts` (`startOrder`, `pollOrder` 20 tries 3 s apart, `viewAfterPoll`), `keep.ts` (`sessionStorage` key `lablo.buy.<order>`, read back), `order.ts` (hand schemas; the widget URL must start `https://api.paymentwall.com/api/subscription?`), `format.ts` (`priceText` with `ar-u-nu-latn`, `groupVoucher`), `buy.css`; `createBuyApi` in `phone/api.ts`; `buy.*` words in `phone/catalog.ts` (en and ar); `/buy` in `next.config.ts`'s `pageHeaders` with `phoneCsp(null)`.
  - **Fixed in 78w2's server** (same commit): the success URL is now `<pageOrigin(request)>/buy?order=<id>&lang=<lang>`. `next start` writes `request.url` as `http://localhost:3101` while the page is at `127.0.0.1:3101`, so the buyer came back to another origin, whose storage lacks the code. `sale.ts`'s `pageOrigin`: the browser's `Origin` when it is a bare http(s) origin whose host equals `Host`, else `request.url`'s origin. ADR-016's `success_url` line, `sale.web.test.ts` and `licence.spec.ts` updated.
  - **Verified locally:** typecheck (whole repo) and eslint on the changed files green; units `buy.test.ts`, `sale.test.ts`, `phone-catalog.test.ts`, `remote-origin.test.ts` 430+ passed; `pnpm build:web` green; `pnpm e2e:web apps/web/e2e/buy.spec.ts apps/web/e2e/licence.spec.ts --project=phone` **13/13**. Screenshots `artifacts/screenshots/buy-*.png` (18) looked right (en offers 412, ar paid 320 checked by eye).
  - **Commits:** `d013e1b` (the feature), `2d9f85e` (progress row 271), then this handover's commit. Pushed. No PR open.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md:** `grep -n "78w3\|78w3b\|78w4" RELAY.md`; read 78w3's block (its "Refined in leg 271") and progress row 271. Don't read finished steps' blocks.
2. **The mutation script:** `artifacts/mutate78w3.py` (gitignored; its header is the hand list). Don't re-read the source files whole: the script's patterns name the lines.
3. **Memory:** mutation-script-windows, iptv-web-backend-gotchas (leg 271 line), iptv-repo-public-lablo, gh-pr-checks-watch-race, relay-leg-context-budget.

## Next steps, in order
1. **Check the state:** `git -C "<wt>" status` clean (bar gitignored files); `log --oneline -3` shows this handover's commit, `2d9f85e`, `d013e1b`; `origin/main` is `afb577b`; `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE. Before any pnpm or node tool: `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`. Docker's `lablo-web-postgres-1` should be up. **No TVs** (option C).
2. **Mutation of 78w3** (`python -I -X utf8 artifacts/mutate78w3.py patterns` first: 53, bad []):
   - `unit` group (37 + control) in one foreground call; `web` group (1 + control); `page` group (13 + control): each mutant runs `pnpm build:web` then ONE e2e test of `buy.spec.ts` by line (`:129` English page, `:156` language, `:175` lifetime, `:229` Arabic pass, `:283` late, `:322` storage, `:342` unknown, `:362` sale off). Run the page group 3-4 names per foreground call (`page control-comment p/off-renders ...`). The runner's per-mutant limit is 240 s: a build plus one e2e run took ~2 min here; if a mutant times out, raise `limit` for the page group rather than count a timeout as a kill. Read each kill's failing check (`artifacts/mutate78w3-out/`). **After the page group, `pnpm build:web` again** with the clean source.
   - If `buy.spec.ts` changes, its line numbers in the script change too.
   - A survivor: add a test or say why it's equivalent; record the count in RELAY 78w3 and the progress row.
3. **Docs:** architecture.md "Built in step 78w3" (the page, its files, the `pageOrigin` fix); runbook `docs/runbooks/web.md` "The website sale" (replace "The buy page that calls these routes is step 78w3's" with the page: how to try it by hand, the success URL's origin and `lang`, the e2e, the lost-code line pointing to 78w3b); ADR-016 §F a "Built in step 78w3" note (the code kept in the tab only; no payment when it can't be kept; the success URL's origin rule).
4. **Gates:** `pnpm -s lint`; `pnpm -s typecheck`; the full unit suite `pnpm exec vitest run --maxWorkers=3` (13,870+ before this step); `pnpm test:web`; `pnpm build:web` then `pnpm e2e:web` (all projects: stop any `pnpm relay:dev` first); a secrets scan of the added lines; `vitest run test/rights-names.test.ts` after `git add`.
5. **PR and CI** (memory iptv-repo-public-lablo): secrets scan of the commits not yet public, `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`, wait 30 s (`timeout 35 tail -f /dev/null`), push, `gh pr create --body-file`. Confirm 10 checks after ~25 s; poll in bounded loops under 10 minutes. Merge on green (`gh pr merge N --merge`), then `--visibility private` at once, wait ~20 s, `git fetch`, `merge --ff-only origin/main`, tick 78w3 in RELAY, progress row, commit, push. **If the auto-mode classifier refuses the flip:** don't retry or work around it; end needs-you (Omar says "go" in the tab).
6. **Then 78w3b** (the CLI's `reissue`; RELAY 78w3b), then 78w4 (the TV's QR path; the store tickets' Q3 gates it), 78w5, 78x1, 78x2, 78y1-78y3. **78y3 must merge before step 34's relay deploy.**
7. **Never call Paymentwall's API with keys** (its published test keys included). The widget URL is only built, never fetched; the e2e stands in for its host with `page.route`.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed: this handover's commit on `2d9f85e` on `d013e1b`, on `afb577b` (= origin/main). No PR open. Repo PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: untouched; its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` at `20261203120000_web_orders` (test-only). **Nothing in production.**
- **Gitignored but present:** `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`, `apps/web/.next` (built in leg 271 from `d013e1b`'s source), `dist/`, `artifacts/` (`mutate78w3.py`, `mutate78w2.py` and its `-out`, `screenshots/buy-*.png`, `playwright-web-results/` from the first failing e2e run).
- **Nothing running.**

## Verified vs not
- **Verified (leg 271):** the list under Status above. Not yet: mutation, the full unit suite, `test:web`, the whole `e2e:web`, CI.
- **Not verified, from earlier legs:**
  - **Paymentwall's questions** (RELAY 78w1): does it sign an Egyptian company; its fees; does the widget ask the email itself when we send none; may one project serve the LG and the website; is the widget code `pw` right; is `history[registration_date]` needed; is `REVENUE_PAYMENT` in USD for a SAR purchase (the floor check assumes USD).
  - **Whether Vercel's `request.url` carries the custom domain** is moot now (`pageOrigin` prefers the browser's `Origin`), but check the success URL once on the first deploy (step 34).
  - **Tax:** counsel (doc 05 §6, §10). Earlier legs' list: `git show 8a1bed6:HANDOVER.md`, "Verified vs not".
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34. `20261202120000_remote_codes` and `20261203120000_web_orders` join the first production `prisma migrate deploy` there, with Omar's word.

## Gotchas and lessons
**This leg (271; memory iptv-web-backend-gotchas leg 271 line):**
- **`next start`'s `request.url` says `localhost`** whatever `--hostname`: never build an absolute URL to our pages from it; use `pageOrigin`.
- **Playwright can't read a response body after the page navigates away:** read such an answer with `page.route(..., route.fetch() → json → route.fulfill({response}), {times: 1})` (`buy.spec.ts`'s `buy`).
- **A whole outside host stood in for** with `page.route((url) => url.origin === PAYMENTWALL, ...)`; the `requests` fixture's list is a mutable array: check the outside URLs, then prune them (`forgetStandIn`).
- **`page.clock.install()` and a poll that `fastForward`s 3 s only while the read count is short** drives the 20-read poll in ~3 s (the late test).
- **`Intl.NumberFormat` puts a no-break space** after a currency code (`SAR 185.00`): build it in tests with `String.fromCharCode(0xa0)`.
- **The TV's Arabic writes paths with "›"**; Chromium mirrors it in RTL. The buy page does the same.
- **Python patch scripts:** assert each anchor's count before writing (one wrong anchor here aborted cleanly); write scripts holding curly quotes or Arabic with the Write tool, not a heredoc.
- **Context:** the leg reached 303k at the end of the build; the refine plus build plus e2e of a web page is about one leg. Leave mutation, docs and PR to their own leg when the page is large.

**Still true from earlier legs** (full lists: `git show 8a1bed6:HANDOVER.md` and `git show 25fa661:HANDOVER.md`, "Gotchas and lessons"): CI is 10 checks, ~17-28 minutes, with known flakes (`auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, artifact-upload ECONNRESET, the media job's installs); no CI suite after 2-3 minutes = githubstatus, reopen once; foreground `sleep` is refused (`timeout 35 tail -f /dev/null`); mutation: read each kill's failing check, never list loop-making mutants, a control per group; full unit suite before a commit that changes a shared shape; heavy work one at a time; Docker paths need `MSYS_NO_PATHCONV=1`; Python `newline=""` and `-X utf8`; no `jq`, `rev` or `grep -P`; e2e:web starts four servers (stop `pnpm relay:dev` first), a Node-side POST keys its rate limit on `x-forwarded-for`; `git grep -- apps e2e`; an empty migration folder breaks `test:web` (P3015); the race-test recipe (leg 270); NODE_OPTIONS needs the D:/ path.

## Working rules
- **Git:** never call EnterWorktree; `git -C "<wt>"` and absolute paths; scoped `git add`, check `git diff --cached --name-only`, `git commit -F -` with the session's attribution lines; never a bare `git stash`.
- **Publish-safe repo:** no secrets, addresses (test ones TEST-NET and 2001:db8:: only) or personal data; no team, league or broadcaster names; no vendor SDKs or their test keys; Samsung's DPI key never in the app or the repo.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each needs Omar's one-word OK: a deploy, a production migration, a store submission, a Cloudflare account action or `wrangler deploy`, a production data write. A local dev migration is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. **TVs: none until the build-out steps are done (option C).**

## Open decisions and gates
- **78w3's calls** (RELAY 78w3 "Refined in leg 271"; reversible until step 34): the code kept only in the tab's `sessionStorage`; no payment when the tab can't keep it; the success URL's origin from the browser's `Origin` (host checked against `Host`) and its `lang`; `/buy` a 404 while the sale is off; the page `noindex` until Omar launches the sale; a lost code goes to support, who needs 78w3b's `reissue`.
- **78w2's calls** stand (RELAY 78w2 "Refined in leg 269"). Earlier legs' calls: `git show 8a1bed6:HANDOVER.md`, "Open decisions and gates".
- **Gates waiting on Omar, later:** Paymentwall's answers (above); **the website's prices** (`LABLO_WEB_PRICES`, per country, each above the floors: pass US$5, lifetime US$15); 78x1's question about TVs whose platform gives no ID; step 34 (accounts, keys, every deploy and production migration); the store tickets (Q3 gates 78w4's QR).

## Checks for Omar
1. **78w3 (looking, ~5 min):** `artifacts/screenshots/buy-offers-en-412.png`, `buy-paid-ar-320.png`, `buy-lost-ar-412.png` in the worktree. Are the words right? Especially: "Lablo asks nothing about you here: no name, no email. Paymentwall takes the payment, under its own terms." (counsel words it), and "Write it down now: Lablo can't show it again."
2. **78w2 (reading, ~5 min):** runbook web.md "The website sale" and ADR-016 §F "Built in step 78w2". Is one env value, `LABLO_WEB_PRICES`, the right switch and price list? Which prices do you want? Is deleting an unpaid order after 30 days right?
3. **Optional:** an `autoMode.allow` note in `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` saying the Lablo repo's visibility flips around CI are your standing instruction, if the classifier refuses the flip again.
4. **Paymentwall:** add to RELAY 78w1's questions: is `pw` right for one project serving the Smart TV SDK and the web widget; is `history[registration_date]` required; is `REVENUE_PAYMENT` in USD for a purchase in another currency.
5. **Leg 268's checks 1-21 stand** (`git show 8a1bed6:HANDOVER.md`, "Checks for Omar").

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
- **Counsel:** the ToS and privacy text for a paid app, the refund policy, the DMCA agent; a household's deletion; the consent line (decision 11); the website sale's terms and paid codes, and the buy page's privacy line; **the Gulf VAT** (SA 15%, OM 5%, BH 10%, AE 5% from the first consumer sale; whether the LG's in-app sales already create the duty; Egyptian VAT on sales abroad); the privacy text's list (`git show 8a1bed6:HANDOVER.md`), plus: a website order keeps no buyer detail, but its id links Paymentwall's record (which holds the buyer's email) to the code's hash and the licence it gave.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends (keep the two repo-flip rules if he wants the CI routine to stay automatic).
- **One hundred and twenty-three CLAUDE.md gaps wait for his word:** candidates 1-122 in `git show 8a1bed6:HANDOVER.md` ("Carry-forward reminders"), and 123 (leg 269): a relay leg's refinement reads only what its step changes.
