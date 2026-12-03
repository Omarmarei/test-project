# Lablo IPTV: relay leg 270 opening prompt (written by leg 269, 2026-12-03)

You are leg 270 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. RELAY.md's "Phase 2: Omar's decisions" holds his decisions (**13**); phases 11–19 hold steps 60–86 (plus 78w, 78x and 78y).

## Status
- **Legs 1–268** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3, 77, 78a–78i (the phone companion; 78i merged as `1033212`, PR #303), and **78w1** (leg 268: Omar picked **Paymentwall for the website too**; four questions for Paymentwall in RELAY 78w1). **78j** (`[needs TV]`) is skipped under option C. Older detail: `docs/relay-archive.md` (grep it, never read it whole).
- **Leg 269 (this one): 78w2 refined and about 40% built; NOT ticked.** Commit `a9aae4b` (plus this handover's commit). No PR, CI, deploy or production migration.
  - **Refined:** RELAY 78w2's "Refined in leg 269" holds the whole design. Read it first; it is the spec.
  - **Built and green:**
    - the `WebOrder` table: `schema.prisma` and migration `20261203120000_web_orders` (two hand CHECKs, `WebOrder_kind` and `WebOrder_ref_when_settled`). `database.web.test.ts` passes 32/32 with the drift check. The local dev database `lablo` is migrated (test-only);
    - `apps/web/src/server/stores/paymentwall.ts`: `paymentwallWidgetUrl`, `widgetSignature`, `pingbackOrderId`, `PAYMENTWALL_WIDGET_URL`, `PAYMENTWALL_WEB_WIDGET` (`pw`), and the `WidgetOrder` type. `paymentwall.test.ts` passes 37/37, with vectors from Python's hashlib.
  - **Written first, not built (the branch is red on purpose):** `apps/web/test/sale.test.ts` (unit, in `pnpm test`) and `apps/web/test/sale.web.test.ts` (Postgres, in `pnpm test:web`). They import `src/server/sale.ts` and the two order routes, which don't exist yet. **These two files are the exact spec of the code to write**: names, log lines, status codes.
- **Why it stopped:** the relay's context check fired at 310k. The refinement read too much (memory `relay-leg-context-budget`).

## Read first (keep it narrow: see memory relay-leg-context-budget)
1. **RELAY.md:** grep for `78w2`. Read its block (the "Refined in leg 269" list) and the 78w block's "Already built" and "Store rules" lines. Read the last progress rows (268, 269) and the "Standard done" block (phase 11, `grep -n "Standard done" RELAY.md`). Don't read 71 or 75a's blocks: what they hold is below.
2. **`apps/web/test/sale.test.ts` and `sale.web.test.ts` in full:** they are the spec.
3. **The code they meet** (exports first, then only what you change): `apps/web/src/server/licence.ts` (`paymentwallPingback`, about line 598; `voucherHash`; `licenceRoute`; `LicenceDeps`), `stores/paymentwall.ts`, `remote-code.ts` (the pattern for a deps object, `limited`, the P2002 retry and a `...Route` wrapper), `http.ts` (`readBody`, `json`, `apiError`, `clientIp`), `config.ts`'s `requestCountry` (header `x-vercel-ip-country`), `admin/licence-cli.ts` (`newVoucherCode`, line 112; `lookupCommand`, line 401), `admin/licence-admin.ts` (`revokeVoucher`).
4. **Memory:** iptv-web-backend-gotchas (it has a leg 269 line), relay-leg-context-budget, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, use-write-tool-for-doc-batches, iptv-zod-protocol-gotchas.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `log --oneline -4` shows this handover's commit, then `a9aae4b`, `8a1bed6` (leg 268's handover) and `3d2a448`;
   - `origin/main` is still `1033212`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Before any pnpm or node tool, set `NODE_OPTIONS="--require \"<wt>/.cache/rollup-wasm/hook.cjs\""`. Docker's `lablo-web-postgres-1` should be up.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Write `apps/web/src/server/sale.ts`** to make `sale.test.ts` and `sale.web.test.ts` pass. What the tests require:
   - **Exports:**
     - `SALE_PRICES_ENV` (`'LABLO_WEB_PRICES'`), `SalePrices`, `salePricesFrom(env)`, `salePrices(env = process.env)`, `resetSalePrices()`, `saleOffers(prices, country)`;
     - `orderRequestSchema` (a hand-written `BodySchema`: exactly `{product: 'pass' | 'lifetime', lang: 'en' | 'ar'}`; no zod import in apps/web);
     - `newOrderId(random)`: `'o'` + 16 bytes in hex;
     - `SALE_PRODUCT_NAMES` (en "Lablo: 1-year pass" / "Lablo: Lifetime licence"; ar «لابلو: ترخيص لمدة سنة» / «لابلو: ترخيص مدى الحياة»: copy the Arabic from `apps/tv/src/i18n/ar.ts` lines 125, 520 and 521, never as `\u` escapes);
     - `SALE_PAGE_PATH` (`'/buy'`), `ORDER_UNPAID_KEPT_MS` (30 days), `SALE_LIMITS` (`order`: scope `sale-order`, 30 an hour; `state`: scope `sale-state`, 120 in 10 minutes);
     - `SaleDeps` (`db: () => PrismaClient`, `limiter`, `rateSecret`, `now`, `random: (n) => Uint8Array`, `prices: () => SalePrices | null`, `paymentwall: () => PaymentwallSetup`), `saleDeps()`, `saleRoute(name, op, deps = saleDeps)`;
     - `createOrder(deps, request)` and `orderState(deps, request, id)`.
   - **`salePricesFrom`:**
     - unset or `''` → `null` (the sale is off);
     - else JSON, an object whose keys are `*` or two capital letters;
     - each value has exactly a `currency` (3 capitals) and at least one of `pass` and `lifetime` (`^\d{1,6}\.\d{2}$`, above zero), and no other key;
     - anything else throws `LicenceSetupError` whose message names `LABLO_WEB_PRICES` and never the value.
   - **`salePrices`** keeps the first reading per process, `null` included; a malformed value throws on every call. **`saleOffers`** gives the country's entry, else `*`, in the order `pass`, `lifetime`, as `{product, amount, currency}`; with `null` prices, `[]`.
   - **`createOrder`, in this order:**
     1. the limit `order` (429 with `retry-after`, no CORS);
     2. `readBody` with a cap of 256 bytes (the test's 400-character pad must be 413) and no CORS headers;
     3. `deps.prices()` (null → 404);
     4. the offer for `requestCountry` (none → 404);
     5. `deps.paymentwall()`;
     6. the sweep: `deleteMany` where `paidAt` null, `refundedAt` null and `createdAt` **lt** now − 30 days;
     7. up to 3 tries: `random(16)` for the id, then `random(12)` for the code (`newVoucherCode`). Create the row `{id, kind, codeHash: voucherHash(code), createdAt: now}`; on P2002, try again;
     8. 201 `{order, code, amount, currency, widget}`, with `success_url` = `new URL(request.url).origin + '/buy?order=' + id`.
   - **`orderState`:** the limit `state` first; then the id checked by `pingbackOrderId` **before calling `deps.db()`** (the test's `db` throws); unknown → 404; else `{state}`:
     - `refundedAt` set → `refunded`;
     - `paidAt` set → `paid`;
     - else `pending`.
   - **`saleRoute`:** like `licenceRoute` but with no headers. It logs `sale: <name> failed (<LicenceSetupError: message> | errorKind)` and answers 503.
4. **`licence.ts`:**
   - move `newVoucherCode` (and its alphabet and length) from `admin/licence-cli.ts` into it. The CLI imports it from there; change `licence-cli.test.ts`'s import, or re-export it from the CLI.
   - In `paymentwallPingback`, after the type filter: `const orderId = pingbackOrderId(uid)`, and if it isn't null, branch to an order path before the household's.
   - **The order path:**
     - **unknown:** a product that is unknown or not the order's kind → reason `product`; no such order → `order`. Live answers 404 (`warn: licence: paymentwall refused (<why>)`); `is_test=1` answers `OK` (`info: licence: paymentwall test pingback changed nothing (<why>)`);
     - **the floor:** a type 0 must pass the price floor (`REVENUE_PAYMENT`), as the household path does;
     - **type 0:** one statement: `WITH paid AS (UPDATE "WebOrder" SET "refHash"=…, "paidAt"=… WHERE "id"=… AND "refHash" IS NULL RETURNING "codeHash","kind") INSERT INTO "Voucher" (…, "maxUses" 1, "uses" 0, "createdAt") SELECT … FROM paid`. With no row: if the order's `refHash` isn't this `ref`'s, log `warn: licence: paymentwall order paid twice (refund the second payment in Paymentwall)`;
     - **type 2:** an interactive `$transaction` of three statements:
       1. update the order: `refHash = COALESCE(refHash, h)`, `refundedAt = COALESCE(refundedAt, at)`, where `refHash IS NULL OR refHash = h`, returning `codeHash`. With no row, log `info: licence: paymentwall order refund of another payment changed nothing`;
       2. `UPDATE "Voucher" SET "uses" = "maxUses"`;
       3. refund the licences with `voucherHash = codeHash AND refundedAt IS NULL`.

       Keep them three separate statements: under READ COMMITTED, the third then sees a redeem that committed while the second waited. The test runs 8 races.
     - Use `::timestamp(3)` for dates in raw SQL, as the existing code does.
5. **The routes:**
   - `src/app/v1/licence/order/route.ts`: `export const dynamic = 'force-dynamic'` and `POST`;
   - `src/app/v1/licence/order/[id]/route.ts`: `GET(request, {params: Promise<{id}>})`, like `v1/remote/[code]/route.ts`.
   - **The test's no-plaintext block calls them with env stubs.** Add `resetSalePrices()`, `resetPaymentwallSetup()` and `resetServices()` around it (the reset pattern is in `licence-paymentwall.web.test.ts` lines 479–489). Fix the test where needed; it was written without running.
6. **The CLI:** `lookup --store paymentwall --ref <ref>` also finds a `WebOrder` by `refHash`: its state, kind and dates, and the voucher's uses and licences (licence-admin.ts gets a `findWebOrder`). Add tests in `licence-cli.test.ts` and `licence-admin.web.test.ts`.
7. **Tests:**
   - `pnpm exec vitest run apps/web/test/sale.test.ts apps/web/test/paymentwall.test.ts`, then `pnpm test:web` (whole);
   - **`e2e:web`:** a test in `apps/web/e2e/licence.spec.ts` (`phone` project, API only): order → signed type 0 pingback (the e2e's made-up keys: `E2E_PAYMENTWALL_ENV` in `apps/web/test/web-db.ts`) → a TV redeems the code → lifetime → type 2 → the TV's next check not licensed. Add `LABLO_WEB_PRICES` to `playwright.web.config.ts`'s first web server env. Run `pnpm build:web` first.
8. **Mutation:** `artifacts/mutate78w2.py`, the hand list written before the run. Follow memory mutation-script-windows: unit and web groups in the foreground, no loop-making mutants, a comment-only control, read each kill's failing check.
9. **Docs:**
   - ADR-016 §F (the two routes in the table, "Built in step 78w2") and §G (the order's `uid`, the widget URL, no outbound call);
   - architecture.md "Built in step 78w2";
   - runbook web.md: the routes, and `LABLO_WEB_PRICES` in the Vercel table and "Deploying";
   - runbook licence.md: support's lookup by `ref`, a lost code is 78w3's;
   - `.env.example` and step 34's env list: `LABLO_WEB_PRICES`, prices Omar's to choose;
   - counsel's list: the order id links Paymentwall's record (with the buyer's email) to the code.
10. **Gates, CI and merge:**
    - **Gates:**
      - `pnpm -s lint`;
      - `pnpm -s typecheck` after the last e2e edit;
      - the full unit suite (`pnpm exec vitest run --maxWorkers=3`);
      - `pnpm test:web`;
      - a scan of the added lines for secrets;
      - `vitest run test/rights-names.test.ts` after `git add`.
    - **The PR:** public flip, wait 30 s (`timeout 35 tail -f /dev/null`), push, `gh pr create --body-file`. The PR carries leg 268's five docs commits and leg 269's.
    - **CI:** confirm 10 checks after ~25 s, then poll in bounded loops under 10 minutes.
    - **Merge:** on green, `gh pr merge N --merge`, then private at once. After the merge: `git fetch`, `merge --ff-only origin/main`, tick 78w2, add a progress row, commit.
    - **The DB tick:** the local dev migration is done. Production waits for step 34, with Omar's word.
11. **Never call Paymentwall's API with keys** (its published test keys included). The widget URL is only built, never fetched.
12. **After 78w2:** 78w3, the buy page in `apps/web`, en and ar. It shows the code after payment, polls the state, and adds a "lost your code?" support line; a CLI `reissue` may belong there. 78x1, 78x2 and 78y1–78y3 don't depend on Paymentwall. **78y3 must merge before step 34's relay deploy.**

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's (`HANDOVER.md`), `a9aae4b` (78w2 part 1), `8a1bed6` (leg 268's handover), `3d2a448`, `ed93780`, `164c045`, `db92f8a` (leg 268's docs), `ac19b2a`, `c61cfed`, then `1033212` (= origin/main).
  - The handover commit is pushed to `origin/relay/iptv-20261101-214120`. No PR is open.
- **The branch is red on purpose:** `sale.test.ts` and `sale.web.test.ts` import modules that don't exist yet. `pnpm test`, `pnpm test:web` and typecheck fail until step 3–5 above.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is untouched. Its `.wrangler/` is untracked and not ours.
- **The local dev database** (`lablo`) is at `20261203120000_web_orders`; `lablo_test` is remade on each `test:web` run. **Nothing in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma` (regenerated with `WebOrder` in leg 269), `.cache/*`;
  - `apps/web/.next`, built in leg 267: run `pnpm build:web` before any e2e:web;
  - `dist/`;
  - `artifacts/`: the mutation scripts `mutate78i.py` … `mutate78d.py`, `babel-polys69d.ts`, and others.
- **Scratch (the job dir, may be gone):** `C:/Users/Omarm/.claude/jobs/833dd223/tmp/`: `vectors78w2.py` (the widget's Python vectors) and the patch scripts `p_*.py`.
- **Nothing running.**

## Verified vs not
- **Verified (leg 269):**
  - the `WebOrder` table: its columns, uniques, the two CHECKs refused by Postgres by name, and no drift (`database.web.test.ts`, 32/32);
  - the widget URL: its fields, no `email`, the v3 signature equal to Python's hashlib for en/USD and ar/SAR, whole seconds (`paymentwall.test.ts`, 37/37);
  - lint on the three changed files.
- **Not verified:**
  - **everything in sale.ts, the order branch, the routes and the CLI** (not written);
  - the full unit suite and typecheck: red on purpose;
  - **Paymentwall's four questions** (RELAY 78w1): does it sign an Egyptian company; its fees; does the widget ask the email itself when we send none; may one project serve the LG and the website. New with 78w2: **is the widget code `pw` right for that project**, and does it take `history[registration_date]` as the order's time;
  - **tax:** counsel (doc 05 §6, §10).
  - Earlier legs' list stands: `git show 8a1bed6:HANDOVER.md`, "Verified vs not".
- **Migrations and deploys:** none in production. Definition of Done items 3–4 are N/A until step 34. `20261202120000_remote_codes` and `20261203120000_web_orders` join the first production `prisma migrate deploy` there, with Omar's word.

## Gotchas and lessons
**This leg (269; memory iptv-web-backend-gotchas leg 269 line, relay-leg-context-budget):**
- **An empty migration folder** breaks `test:web`'s global setup (P3015). Write the folder and its `migration.sql` together. Run `prisma generate` after a schema edit before the web tests.
- **A new table touches `database.web.test.ts`** in three places: the table list, the column floor, and the guards. `pass`, `user`, `email` and `url` are forbidden column words; a column named for a `code`, `key` or `voucher` must end in `Hash`.
- **The widget's signature is the pingback's rule over every parameter sent** (`sign` added last). `history[registration_date]` sorts as one flat name, the same as PHP's nested sort here.
- **Context:** grep RELAY's finished steps; read exports first. Leg 269 spent 250k reading.
- **The refund's three statements** (above) follow the CLI's `revokeVoucher` reasoning: close first, then refund in a later statement.

**Still true from earlier legs** (full lists: `git show 8a1bed6:HANDOVER.md`, "Gotchas and lessons"):
- **Repo visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Make it private right after the merge, then wait ~20 s before the next git call.
- **CI:** 10 checks, ~17–28 minutes. Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, an artifact upload's ECONNRESET, and the media job's installs.
- **No CI suite after 2–3 minutes:** read githubstatus, close and reopen the PR once, then poll.
- **A foreground `sleep` is refused.** Wait with `timeout 35 tail -f /dev/null`.
- **Mutation:** read each kill's failing check. Rebuild clean before a no-build mutant in a mixed group. Never list a loop-making mutant. `patterns` count 0 after a reaped run.
- **Run the whole unit suite before each commit** that changes a shared shape.
- **The shell:**
  - heavy work one at a time; `--workers=1` for the remote and tv projects; a Bash call is capped at 10 minutes;
  - Docker paths need `MSYS_NO_PATHCONV=1`; Python needs `newline=""` and `-X utf8`;
  - no `jq`, `rev` or `grep -P`;
  - write patch scripts with the Write tool, or a bash heredoc with `'PYEOF'` (no backslash escapes inside).
- **e2e:web:**
  - it starts four servers: stop `pnpm relay:dev` first;
  - a Node-side POST keys its rate limit on `x-forwarded-for`;
  - run `pnpm build:web` again after any page change.
- **A grep over `apps/` hits wrangler's map files.** Use `git grep -- apps e2e`.

## Working rules
- **Git:**
  - never call EnterWorktree; use `git -C "<wt>"` and absolute paths;
  - commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines;
  - never a bare `git stash`.
- **Publish-safe repo:**
  - no secrets, addresses (test ones are TEST-NET and 2001:db8:: only) or personal data;
  - no team, league or broadcaster names;
  - no vendor SDKs or their test keys;
  - Samsung's DPI key never in the app or the repo.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each of these needs Omar's one-word OK: a deploy, a production migration, a store submission, a Cloudflare account action or `wrangler deploy`, a production data write. A local dev migration is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. **TVs: none until the build-out steps are done (option C).**

## Open decisions and gates
- **Leg 269's calls** (RELAY 78w2's "Refined in leg 269"; reversible until step 34):
  - **orders:** an order per sale with its own `uid` shape; one pingback route; the code made at order time, shown by the page, its voucher written only on payment;
  - **the switch and prices:** `LABLO_WEB_PRICES` is both, per country with a `*` default;
  - **retention:** unpaid orders swept after 30 days;
  - **the widget:** no `email`; `history[registration_date]` = the order's time; `ts` set (60 minutes);
  - **a second payment of one order** is logged for support to refund in Paymentwall, and the code stays.
  - **A known limit:** someone can make an order and send its widget link to another person who pays. That is a payment-link scam, possible with any provider; `ts` bounds it to 60 minutes. It goes in ADR-016.
- **Leg 268's record:** Paymentwall for the website, through the LG's account; the fallback is PayPal Egypt. The Egyptian company files the Gulf VAT.
- **Earlier legs' calls stand:** `git show 8a1bed6:HANDOVER.md`, "Open decisions and gates".
- **Gates waiting on Omar, later:**
  - Paymentwall's answers (78w1's four questions, plus `pw` and `history[registration_date]`);
  - **the website's prices** (`LABLO_WEB_PRICES`, per country);
  - 78x1's question about TVs whose platform gives no ID;
  - step 34 (accounts, keys, every deploy and production migration);
  - the store tickets (Q3 gates 78w4's QR).

## Checks for Omar
1. **78w2 so far (reading, ~5 min):** RELAY 78w2's "Refined in leg 269".
   - Is it right that **one env value, `LABLO_WEB_PRICES`, both switches the website sale on and sets its prices per country** (JSON, `*` the default)? Which prices do you want: the pass and lifetime, per country?
   - Is it right that **a buyer's unpaid order is deleted after 30 days**?
2. **Paymentwall:** add to the four questions in RELAY 78w1: "Is the widget `pw` right for one project serving both the Smart TV SDK and the web widget?" and "Is `history[registration_date]` required when the user is a single order?".
3. **Leg 268's checks 1–21 stand** (`git show 8a1bed6:HANDOVER.md`, "Checks for Omar"):
   - the payment research doc 05 §2, §10, §10.1;
   - the store tickets (due 3 Dec);
   - 78i's and 78h's runs;
   - the phone companion's screenshots and native reads;
   - the real-TV list after the build-out.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets (due 3 Dec; Samsung's has Q7; both Q3s gate the website QR);
  - the publishing company (Egyptian) and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - **Vercel:** confirm the plan on Vercel's own pricing and terms pages first (likely Pro, ~US$20 a month);
    - **the Vercel names:** `DATABASE_URL`, the `R2_*` four, the `UPSTASH_*` two, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, the `SAMSUNG_*` three, `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`, `LABLO_RELAY_ORIGIN`, **and now `LABLO_WEB_PRICES`** (the website sale; leave it unset to keep the sale off);
    - **Cloudflare:** Workers Paid with a US$15 spending limit; "Pseudo IPv4" off; 78y3 merged before the first deploy; a custom domain; unique rate-limit ids; `wrangler deploy` with his word; then `PRODUCTION_RELAY_BASE` and `LABLO_RELAY_ORIGIN`;
    - **Paymentwall's setup:** the pingback URL `https://<domain>/v1/licence/paymentwall`, version 3, the products `LABLO_PASS_1Y` and `LABLO_LIFETIME`, `REVENUE_PAYMENT`, Evaluation Mode, the project key in `tv-defines.config.ts`;
    - the production config's `licence.tokenKeys`.
    - He puts the values in Vercel and in a file outside the repo himself (never `apps/web/.env`).
  - When Samsung answers Q1: `SAMSUNG_CHECKOUT` turns on.
- **At the LG TV:** Dev Mode's "Remain Session". **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:**
  - the ToS and privacy text for a paid app, the refund policy, the DMCA agent;
  - a household's deletion;
  - the consent line (decision 11);
  - the website sale's terms and paid codes;
  - **the Gulf VAT** (SA 15%, OM 5%, BH 10%, AE 5% from the first consumer sale; whether the LG's in-app sales already create the duty; Egyptian VAT on sales abroad);
  - the privacy text's list (`git show 8a1bed6:HANDOVER.md`), **plus: a website order keeps no buyer detail, but its id links Paymentwall's record (which holds the buyer's email) to the code's hash and the licence it gave.**
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends.
- **One hundred and twenty-two CLAUDE.md gaps wait for his word:** candidates 1–122 as listed in `git show 8a1bed6:HANDOVER.md` ("Carry-forward reminders").
  - **New candidate 123 (leg 269):** a relay leg's refinement reads only what its step changes. Grep RELAY's finished steps and read exports first; leg 269 spent 250k of context reading and stopped mid-build.
