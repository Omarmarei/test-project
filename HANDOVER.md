# Lablo IPTV: relay leg 271 opening prompt (written by leg 270, 2026-12-03)

You are leg 271 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. RELAY.md's "Phase 2: Omar's decisions" holds his decisions (13); phases 11-19 hold steps 60-86 (plus 78w, 78x and 78y).

## Status
- **Legs 1-269** did steps 1-33, 35-40, 39s1-39s7, 43-45, 48-65, 66a-66f, 67a-67d, 68a-68f, 69a-69h, 70-74, 75a1, 75a2a, 75a2b, 76a1-76a3, 77, 78a-78i, 78w1. **78j** (`[needs TV]`) is skipped under option C. Older detail: `docs/relay-archive.md` (grep it, never read it whole).
- **Leg 270 (this one): 78w2 done and merged** (PR #304 as `afb577b`, CI 10/10; RELAY progress row 270; architecture.md "Built in step 78w2"; ADR-016 §F/§G "Built in step 78w2"; runbook web.md "The website sale").
  - `apps/web/src/server/sale.ts`: `LABLO_WEB_PRICES` (unset = sale off; JSON prices per country, `*` default), `POST /v1/licence/order` (order id `o`+32 hex = Paymentwall's `uid`; a 12-character code answered once, kept as its hash; price for the geo country; server-signed widget URL, never fetched; no email) and `GET /v1/licence/order/<id>` (`pending`/`paid`/`refunded`). Same origin, no CORS.
  - `licence.ts`: `newVoucherCode` moved in from the CLI; `orderPingback` (type 0 writes the code's `Voucher` row in one statement; type 2 closes the voucher, then refunds its licences, in three statements of one transaction).
  - The CLI: `pnpm licence lookup --store paymentwall --ref <ref>` also finds a website order (`findWebOrder`).
  - Tests: `sale.test.ts` 14, `sale.web.test.ts` 23, CLI tests, e2e `apps/web/e2e/licence.spec.ts` (5/5). Mutation 66/66 (`artifacts/mutate78w2.py`). Full unit 13,870 passed; `test:web` 350 passed.
- **Next: 78w3**, the website's buy page.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md:** `grep -n "78w3\|78w4\|78x1\|78y1" RELAY.md`. Read 78w3's block and the 78w block's "Store rules" line; the "Standard done" block (`grep -n "Standard done" RELAY.md`, phase 11); the last progress rows (269, 270). Don't read finished steps' blocks.
2. **What 78w3 meets** (exports first): `apps/web/src/server/sale.ts` (`saleOffers`, `SALE_PAGE_PATH` = `/buy`, `orderRequestSchema`, `SALE_PRODUCT_NAMES`), runbook web.md "The website sale", the existing pages in `apps/web/src/app/` (`/p`, `/r`, `/privacy`, `/terms`: how they do en/ar, RTL, CSP, `force-dynamic`) and their e2e (`apps/web/e2e/`).
3. **Memory:** iptv-web-backend-gotchas (leg 270 line), iptv-repo-public-lablo (leg 270 lines), relay-leg-context-budget, mutation-script-windows, gh-pr-checks-watch-race, use-write-tool-for-doc-batches, iptv-legal-and-web-test-gotchas, iptv-ui-test-gotchas.

## Next steps, in order
1. **Check the state:** `git -C "<wt>" status` clean; `log --oneline -3` shows `8f6c677` (78w2 tick), `afb577b` (merge of #304), `dd81eb5`; `origin/main` is `afb577b`; `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE. Before any pnpm or node tool: `NODE_OPTIONS="--require \"<wt>/.cache/rollup-wasm/hook.cjs\""` (a D:/ path, not /d/). Docker's `lablo-web-postgres-1` should be up.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **78w3, refine first** (write "Refined in leg 271" into RELAY 78w3; reversible until step 34), against the files above. Questions to settle in the refine, from RELAY 78w2's notes:
   - the page `/buy` in en and ar (the language from the URL or the browser; RTL for ar), the offers from `saleOffers` for the geo country (a server component can call it), buttons that `POST /v1/licence/order` and open the widget URL;
   - **where the code shows:** the order's answer holds the code once; the page must keep it in the browser (sessionStorage or in memory while the tab is open) and show it only once `GET /v1/licence/order/<id>` says `paid` (polling, a bounded number of tries, then "check again"); `/buy?order=<id>` is where Paymentwall sends the buyer back (the code must still be there: say what happens if the buyer opened the widget in another tab or lost it);
   - the "lost your code?" support line (the server keeps only its hash; a CLI `reissue` may belong here: refine whether);
   - nothing about the buyer kept by us; the page's CSP must allow opening `api.paymentwall.com` (a navigation, not a fetch);
   - the text-fit and en/ar e2e per Standard done (it's a web page, not a TV screen: say which checks apply).
4. **Build it tests first**, then mutation (hand list written first), docs (architecture.md, runbook web.md, ADR-016 if it changes), the gates (`pnpm -s lint`; `pnpm -s typecheck`; the full unit suite `pnpm exec vitest run --maxWorkers=3`; `pnpm test:web`; `pnpm build:web` then the e2e; a secrets scan of added lines; `vitest run test/rights-names.test.ts` after `git add`).
5. **PR and CI** (memory iptv-repo-public-lablo): secrets scan of the commits not yet public, then `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`, wait 30 s (`timeout 35 tail -f /dev/null`), push, `gh pr create --body-file`. Confirm 10 checks after ~25 s; poll in bounded loops under 10 minutes. Merge on green (`gh pr merge N --merge`), then `--visibility private` at once, wait ~20 s, `git fetch`, `merge --ff-only origin/main`, tick, progress row, commit, push. **If the auto-mode classifier refuses the flip again:** don't retry or work around it; end needs-you (Omar says "go" in the tab, or adds an `autoMode.allow` note himself).
6. **After 78w3:** 78w4 (the TV's QR path; Q3 of the store tickets gates it), 78w5, 78x1, 78x2, 78y1-78y3. **78y3 must merge before step 34's relay deploy.**
7. **Never call Paymentwall's API with keys** (its published test keys included). The widget URL is only built, never fetched.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed: `8f6c677` (this handover's commit follows it), on `afb577b` (= origin/main). No PR open. Repo PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: untouched code; its `.wrangler/` is untracked and not ours. Its `.claude/settings.local.json` gained two exact allow rules this leg (the repo's public and private flips; Omar's "make it automated").
- **Local dev database** `lablo` at `20261203120000_web_orders` (test-only). **Nothing in production.**
- **Gitignored but present:** `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`, `apps/web/.next` (built in leg 270 with 78w2: rebuild after any page change), `dist/`, `artifacts/` (`mutate78w2.py` and its `-out`, older scripts).
- **Nothing running.**

## Verified vs not
- **Verified (leg 270):** everything in 78w2 above, locally and on CI (PR #304: 7 passed, 3 skipped); the private flip after the merge.
- **Not verified:**
  - **Paymentwall's questions** (RELAY 78w1): does it sign an Egyptian company; its fees; does the widget ask the email itself when we send none; may one project serve the LG and the website; is the widget code `pw` right; is `history[registration_date]` needed. Also: is `REVENUE_PAYMENT` in USD for a SAR purchase (the floor check assumes USD).
  - **Tax:** counsel (doc 05 §6, §10).
  - Earlier legs' list stands: `git show 8a1bed6:HANDOVER.md`, "Verified vs not".
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34. `20261202120000_remote_codes` and `20261203120000_web_orders` join the first production `prisma migrate deploy` there, with Omar's word.

## Gotchas and lessons
**This leg (270; memory iptv-web-backend-gotchas leg 270 line, iptv-repo-public-lablo leg 270 lines):**
- **A race test with `Promise.all` missed the window** (8 rounds; both statement-order mutants survived). Hold the row from a second `pg.Client` (`BEGIN`, the competing writes, no commit), start the operation un-awaited, poll a third client's `pg_stat_activity` for `wait_event_type = 'Lock'`, then `COMMIT` and assert (`sale.web.test.ts`, "holds the voucher's row").
- **The auto-mode classifier refused the repo's public flip** (leg 270, "Undermining Oversight") though earlier legs ran it. Omar's "go" in the tab let it through; exact allow rules are now in settings.local.json; the classifier refused Claude editing its own `autoMode` rules.
- **The CLI prints a curly apostrophe** (’) in user text; tests compare exactly.
- **A Python patch's `'\\n'` in a `"""` string wrote a real newline** into a TS line: write such lines with Edit. A bash heredoc holding curly quotes broke ("unexpected EOF"): write patch scripts with the Write tool.
- **NODE_OPTIONS needs the D:/ path:** `$PWD` in Git Bash is `/d/...`, which Node can't `--require`.
- **Context:** the context check fired at 302k mid-gates; the step still finished. Refine narrowly.

**Still true from earlier legs** (full lists: `git show 8a1bed6:HANDOVER.md` and `git show 25fa661:HANDOVER.md`, "Gotchas and lessons"): CI is 10 checks, ~17-28 minutes, with known flakes (`auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, artifact-upload ECONNRESET, the media job's installs); no CI suite after 2-3 minutes = githubstatus, reopen once; foreground `sleep` is refused (`timeout 35 tail -f /dev/null`); mutation: read each kill's failing check, never list loop-making mutants; full unit suite before a commit that changes a shared shape; heavy work one at a time; Docker paths need `MSYS_NO_PATHCONV=1`; Python `newline=""` and `-X utf8`; no `jq`, `rev` or `grep -P`; e2e:web starts four servers (stop `pnpm relay:dev` first), a Node-side POST keys its rate limit on `x-forwarded-for`; `git grep -- apps e2e` (a plain grep over `apps/` hits wrangler's map files); an empty migration folder breaks `test:web` (P3015).

## Working rules
- **Git:** never call EnterWorktree; `git -C "<wt>"` and absolute paths; scoped `git add`, check `git diff --cached --name-only`, `git commit -F -` with the session's attribution lines; never a bare `git stash`.
- **Publish-safe repo:** no secrets, addresses (test ones TEST-NET and 2001:db8:: only) or personal data; no team, league or broadcaster names; no vendor SDKs or their test keys; Samsung's DPI key never in the app or the repo.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each needs Omar's one-word OK: a deploy, a production migration, a store submission, a Cloudflare account action or `wrangler deploy`, a production data write. A local dev migration is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. **TVs: none until the build-out steps are done (option C).**

## Open decisions and gates
- **78w2's calls** (RELAY 78w2 "Refined in leg 269"; reversible until step 34): an order per sale; `LABLO_WEB_PRICES` as switch and prices; unpaid orders swept after 30 days; no `email`; a second payment of one order logged for support; the payment-link scam bounded by `ts` (60 minutes), in ADR-016.
- **Earlier legs' calls stand:** `git show 8a1bed6:HANDOVER.md`, "Open decisions and gates".
- **Gates waiting on Omar, later:** Paymentwall's answers (above); **the website's prices** (`LABLO_WEB_PRICES`, per country, each above the floors: pass US$5, lifetime US$15); 78x1's question about TVs whose platform gives no ID; step 34 (accounts, keys, every deploy and production migration); the store tickets (Q3 gates 78w4's QR).

## Checks for Omar
1. **78w2 (reading, ~5 min):** runbook web.md "The website sale" and ADR-016 §F "Built in step 78w2". Is it right that one env value, `LABLO_WEB_PRICES`, switches the website sale on and sets its prices per country? Which prices do you want? Is deleting an unpaid order after 30 days right?
2. **Optional:** add an `autoMode.allow` note in `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` saying the Lablo repo's visibility flips around CI are your standing instruction, if the classifier refuses the flip again.
3. **Paymentwall:** add to RELAY 78w1's questions: is `pw` right for one project serving the Smart TV SDK and the web widget; is `history[registration_date]` required; is `REVENUE_PAYMENT` in USD for a purchase in another currency.
4. **Leg 268's checks 1-21 stand** (`git show 8a1bed6:HANDOVER.md`, "Checks for Omar").

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8): the Samsung Partner application (due 1 Dec); the two store tickets (due 3 Dec; Samsung's has Q7; both Q3s gate the website QR); the publishing company (Egyptian) and counsel by 5 Dec; **step 34's accounts and keys by 10 Dec:**
  - **Vercel:** confirm the plan on Vercel's own pricing and terms pages first (likely Pro, ~US$20 a month);
  - **the Vercel names:** `DATABASE_URL`, the `R2_*` four, the `UPSTASH_*` two, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, the `SAMSUNG_*` three, `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`, `LABLO_RELAY_ORIGIN`, `LABLO_WEB_PRICES` (unset keeps the website sale off);
  - **Cloudflare:** Workers Paid with a US$15 spending limit; "Pseudo IPv4" off; 78y3 merged before the first deploy; a custom domain; unique rate-limit ids; `wrangler deploy` with his word; then `PRODUCTION_RELAY_BASE` and `LABLO_RELAY_ORIGIN`;
  - **Paymentwall's setup:** the pingback URL `https://<domain>/v1/licence/paymentwall`, version 3, the products `LABLO_PASS_1Y` and `LABLO_LIFETIME`, `REVENUE_PAYMENT`, Evaluation Mode, the project key in `tv-defines.config.ts`;
  - the production config's `licence.tokenKeys`. He puts the values in Vercel and in a file outside the repo himself (never `apps/web/.env`).
  - When Samsung answers Q1: `SAMSUNG_CHECKOUT` turns on.
- **At the LG TV:** Dev Mode's "Remain Session". **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:** the ToS and privacy text for a paid app, the refund policy, the DMCA agent; a household's deletion; the consent line (decision 11); the website sale's terms and paid codes; **the Gulf VAT** (SA 15%, OM 5%, BH 10%, AE 5% from the first consumer sale; whether the LG's in-app sales already create the duty; Egyptian VAT on sales abroad); the privacy text's list (`git show 8a1bed6:HANDOVER.md`), plus: a website order keeps no buyer detail, but its id links Paymentwall's record (which holds the buyer's email) to the code's hash and the licence it gave.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends (keep the two repo-flip rules if he wants the CI routine to stay automatic).
- **One hundred and twenty-three CLAUDE.md gaps wait for his word:** candidates 1-122 in `git show 8a1bed6:HANDOVER.md` ("Carry-forward reminders"), and 123 (leg 269): a relay leg's refinement reads only what its step changes.
