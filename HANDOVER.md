# Lablo IPTV: relay leg 274 opening prompt (written by leg 273, 2026-12-03)

You are leg 274 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships in Arabic (RTL) and English and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial counted from each TV's install, then a lock; purchase in the launch build), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. RELAY.md's "Phase 2: Omar's decisions" holds his decisions (15 so far). Phases 11-19 hold steps 60-86, plus 78w, 78x, 78y, 78ci and 78hd.

## Status
- **Legs 1-272** did steps 1-33, 35-40, 39s1-39s7, 43-45, 48-65, 66a-66f, 67a-67d, 68a-68f, 69a-69h, 70-74, 75a1, 75a2a, 75a2b, 76a1-76a3, 77, 78a-78i, 78w1-78w3. **78j** (`[needs TV]`) is skipped under option C. Older detail is in `docs/relay-archive.md` (grep it, never read it whole).
- **Leg 273 (this one) finished 78w3c.** PR #306 merged as `4627c46`. CI was green: 7 passed, while `engines`, `media` and `relay` were skipped for a web-only change.
  - **What the buy page does now:** the code is kept in `localStorage` as `{code, product, expires}` for 30 days (`KEPT_FOR_MS` equals the server's `ORDER_UNPAID_KEPT_MS`). Each load purges only `lablo.buy.` entries. "I've saved it" removes the entry and opens a `saved` view with a "Show the code again" undo, which lasts while the page stays open. "Email this code to myself" is a `mailto:` link with no address.
  - **Mutation:** 40/40 (`artifacts/mutate78w3c.py`: unit 27, page 13).
  - **Docs:** ADR-016 §F "Built in step 78w3c", architecture.md, runbook web.md "The buy page".
  - **Gates:** lint, typecheck, units 14,013, `test:web` 350, `build:web`, `e2e:web` 100 passed, plus the two relay specs 44/44 at 2 workers.
- **Next: 78ci** (decision 14, "right after 78w3c, so later PRs benefit").

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md:** `grep -n "78ci\|78hd\|78w3b" RELAY.md`. Read only 78ci's block (one paragraph, at about line 3180). Don't read the blocks of finished steps.
2. **CI:** `.github/scripts/changes.mjs` (84 lines: `SHARED`, `ENGINES`, `MEDIA`, `WEB`, `RELAY`, `jobsFor` returning `code/engines/media/web/relay`); `test/ci-changes.test.ts` (recorded PRs' file lists); `.github/workflows/ci.yml` (431 lines). In `ci.yml`, read the `changes` job's outputs and the `verify` job's matrix (`lint`, `unit`, `e2e 1/2`, `e2e 2/2`, `e2e throttled`) and its `if:` conditions; grep before reading whole.
3. **Memory:** gh-pr-checks-watch-race (the 10-check count; update it if 78ci changes the count), iptv-repo-public-lablo (leg 272 line), mutation-script-windows (leg 273 line), relay-leg-context-budget.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, then `966aeae` (78w3c ticked), then `4627c46` (the merge, = `origin/main`).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Before any pnpm or node tool, set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
   - Docker's `lablo-web-postgres-1` should be up.
   - **No TV work in leg 274.** **Leg 275 runs the Samsung smoke check** (memory iptv-tv-autonomous-muted and iptv-samsung-tv; RELAY "Loosened"): only if the TV answers by itself at its last address; about 20 minutes at most; mute Lablo after launch; never ask Omar.
2. **78ci** (RELAY 78ci). Refine it in a few lines in RELAY, against `ci.yml`, then follow this order:
   - **Design.** Add a TV-side output to `changes` (for example `tv=`: true when any non-test source outside `apps/web/`, `apps/relay/` and the docs changes, or when `SHARED` matches). `verify`'s e2e shards and its throttled part then skip when `tv` is false, while `lint`, `typecheck` and `unit` always run. Settle which paths count: `apps/tv/`, `packages/*/src/`, `e2e/`, `tools/`, the root configs. Don't copy that list blindly; check what the TV e2e actually runs.
   - **A skipped part must still report a status.** Branch protection and "confirm 10 checks" depend on it: a required check that never reports blocks the merge. A matrix part skipped at job level reports nothing, so use a step-level `if:` (the job runs and passes quickly) or a single job with conditional steps. Check how `engines`, `media` and `relay` report "skipping" today and match that.
   - **Tests first** in `test/ci-changes.test.ts`: a web-only PR gives `tv=false`, a TV PR gives `true`, `SHARED` gives everything, docs give nothing. Then do the mutation of `changes.mjs`'s new rule, the docs (runbook ci or the architecture CI section; grep "40ci" and "step 54"), and the gates.
   - **The PR itself touches `.github/`, so `SHARED` runs every job** (engines and media included, ~28 min). The first web-only PR after it is the live check: note it for the next leg.
3. **Then:** 78hd (the handover diet: `docs/omar-checklist.md`, then the 123 CLAUDE.md candidates grouped with keep or drop; **that leg ends needs-you**), then 78w3b (`pnpm licence reissue --order <id>`), 78w4 (the TV's QR path; the store tickets' Q3 gates it), 78w5, 78x1, 78x2, 78x3, 78x4, 78y1-78y3. **78y3 must merge before step 34's relay deploy.**
4. **PR routine** (memory iptv-repo-public-lablo):
   - Run the secrets scan on the commits not yet public (`git diff <last public merge>..HEAD`, grepping for keys, IPs, emails, names).
   - Flip the repo public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
   - Wait about 30 s (`timeout 32 tail -f /dev/null`), push, then `gh pr create --body-file`. After about 25 s, confirm the checks (10 today).
   - Poll in bounded loops of up to 9 minutes each (`gh pr checks N --json name,bucket --jq ...`). Merge on green with `gh pr merge N --merge`.
   - Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`. Tick the step, add the progress row, commit, push.
   - **Only a refusal of the bare command means needs-you.**
5. **Never call Paymentwall's API with keys** (its published test keys included). The widget URL is only ever built, never fetched; the e2e stands in for its host with `page.route`.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed: this handover's commit sits on `966aeae`, which sits on `4627c46` (= origin/main). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and isn't ours.
- **Local dev database** `lablo` is at `20261203120000_web_orders` (test-only). **Nothing is in production.**
- **Gitignored but present:** `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`, `dist/`. Also `apps/web/.next`: the last build came from a mutant, then `e2e:web` rebuilt it clean from `1273c91`'s source (= what merged). And `artifacts/`: `mutate78w3c.py` and its `-out`, `e2eweb78w3c.log`, `e2erelay78w3c.log`, `build78w3c.log`, `screenshots/buy-*.png` (new: `buy-saved-en-*.png`).
- **Nothing is running.**

## Verified vs not
- **Verified in leg 273:** 78w3c's mutation 40/40, each kill at its intended assertion; lint, typecheck, 14,013 units passed, `test:web` 350, `build:web`; `e2e:web` 100 passed, with 18 relay-spec failures at 8 workers (the known `OPEN_LIMIT` effect), then the two relay specs 44/44 at 2 workers; the shots of the paid view (en 412, ar 320) and the saved view (en 412) checked by eye; CI green on PR #306; merged; the repo private again.
- **Not verified:**
  - **A real mail app opening the `mailto:` link.** The unit test decodes it in both languages and pins it under 2,000 characters, but no phone's mail app has opened it. That's worth one look on Omar's phone at step 34's first deploy.
  - **Earlier legs' unknowns still stand:**
    - Paymentwall's questions (RELAY 78w1, plus leg 272's three: `pw` for one project, `history[registration_date]`, `REVENUE_PAYMENT`'s currency).
    - The success URL's origin on Vercel (check one order's `success_url` at step 34).
    - Tax (counsel).
    - The full older list: `git show 8a1bed6:HANDOVER.md`, "Verified vs not".
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34. `20261202120000_remote_codes` and `20261203120000_web_orders` join the first production `prisma migrate deploy` there, with Omar's word.

## Gotchas and lessons
**This leg (273), saved in memory:**
- **A Python heredoc patch whose new TS held a doubled-backslash CRLF wrote a real line break** into the template literal. Build control characters with `String.fromCharCode(13, 10)` or write the line with Edit (memory use-write-tool-for-doc-batches).
- **An `encodeURIComponent` → `encodeURI` mutant needs a check for bare reserved characters** (`:`; a space/plus check misses it). **A purge must read with the storage's own `getItem`:** a helper that swallows throws would empty the store when reads throw. That mutant is listed and killed (memory mutation-script-windows).
- **Confirmed again:** a whole local `e2e:web` at 8 workers fails the relay specs. Rerun `pnpm e2e:web e2e/remote-page-api.spec.ts e2e/phone-remote-api.spec.ts --workers=2` after a 60 s pause (`timeout 62 tail -f /dev/null`).
- **The flip routine went through cleanly** with the bare commands. PR #306's CI took ~17 minutes; the `e2e` shards and `web` were the long pole, which is exactly what 78ci targets.
- **A `cd` inside a Bash call moves the shell's cwd for later calls.** Keep using absolute paths and `git -C`.

**Still true from earlier legs** (full lists: `git show 8a1bed6:HANDOVER.md` and `git show 25fa661:HANDOVER.md`, "Gotchas and lessons"):
- **Page mutants:** `build:web` plus one e2e test by `file:line`, 30-60 s each, 7-10 per foreground call; rebuild clean afterwards. A locale mutant can be equivalent on Node's ICU (use `'ar-SA'`).
- **Web server:** `next start`'s `request.url` says `localhost`, so build absolute URLs with `pageOrigin`. Playwright can't read a response body after navigating away (use `route.fetch`, then `route.fulfill`).
- **`Intl.NumberFormat`** puts a no-break space after a currency code.
- **CI:** 10 checks, ~15-28 minutes. Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, artifact-upload ECONNRESET, the media job's installs. No CI suite after 2-3 minutes means check githubstatus, then reopen once. A `gh` poll can die with a TLS handshake timeout: don't read an empty count as done.
- **Shell:** foreground `sleep` is refused (use `timeout N tail -f /dev/null`). Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `-X utf8`. Write patch scripts holding curly quotes or Arabic with the Write tool. No `jq`, `rev` or `grep -P`.
- **Mutation:** read each kill's failing check; never list loop-making mutants; one control per group.
- **Testing discipline:** run the full unit suite before a commit that changes a shared shape. Run heavy work one job at a time.
- **e2e:web** starts four servers (stop `pnpm relay:dev` first). A Node-side POST keys its rate limit on `x-forwarded-for`.
- **Misc:** use `git grep -- apps e2e`. An empty migration folder breaks `test:web` (P3015). NODE_OPTIONS needs the D:/ path.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Stage with a scoped `git add`, check `git diff --cached --name-only`, commit with `git commit -F -` and the session's attribution lines. Never a bare `git stash`.
- **Publish-safe repo:** no secrets, addresses (test ones only: TEST-NET and 2001:db8::) or personal data; no team, league or broadcaster names; no vendor SDKs or their test keys. Samsung's DPI key never goes in the app or the repo.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each of these needs Omar's one-word OK: a deploy, a production migration, a store submission, a Cloudflare account action or `wrangler deploy`, a production data write. A local dev migration is test-only.
- **Omar's word:** CLAUDE.md edits need it directly. **TVs:** only the Samsung smoke check every 5th leg (275, 280, ...), when the TV answers by itself. Never ask Omar to act at a TV, and mute Lablo after launch. The LG and the `[needs TV]` items wait for the end of the build-out.

## Open decisions and gates
- **78w3c's calls** (RELAY 78w3c "Refined in leg 273"; reversible until step 34):
  - "I've saved it" has an undo ("Show the code again") while the page stays open.
  - A refunded or unknown order's entry stays in the browser until its 30 days end.
  - The mail subject holds no code.
  - The wording: `buy.keep`, `buy.saved*`, `buy.mail*`, `buy.lost`.
- **78w3's calls stand** (RELAY 78w3 "Refined in leg 271"), except the tab-only `sessionStorage` rule, which 78w3c replaced. **78w2's calls stand** (RELAY 78w2 "Refined in leg 269").
- **Gates waiting on Omar, later:**
  - Paymentwall's answers.
  - The website's prices (`LABLO_WEB_PRICES`, per country; floors: pass US$5, lifetime US$15).
  - 78x1's question about TVs whose platform gives no ID.
  - 78hd's 123 CLAUDE.md candidates (that leg asks him).
  - Step 34: accounts, keys, every deploy and every production migration.
  - The store tickets (Q3 gates 78w4's QR).

## Checks for Omar
1. **78w3c (looking, ~3 min):** in the worktree, open `artifacts/screenshots/buy-paid-en-412.png`, `buy-paid-ar-320.png` and `buy-saved-en-412.png`. Are these words right? "Save it now: write it down, or email it to yourself. Only this browser keeps it, for 30 days at most, or until you tap “I’ve saved it”." and "Your code was removed from this browser / Once you leave this page, it can’t show the code again." (Arabic: «لقد حفظته», «أرسل هذا الرمز إلى بريدي»).
2. **78w3 (from leg 272):** the buy page's privacy line ("Lablo asks nothing about you here: no name, no email. Paymentwall takes the payment, under its own terms."), which counsel words.
3. **78w2 (reading, ~5 min):** runbook web.md "The website sale" and ADR-016 §F "Built in step 78w2". Is `LABLO_WEB_PRICES` the right switch and price list? Which prices do you want? Is deleting an unpaid order after 30 days right?
4. **Paymentwall:** add these to RELAY 78w1's questions: is `pw` right for one project serving the Smart TV SDK and the web widget? Is `history[registration_date]` required? Is `REVENUE_PAYMENT` in USD for a purchase in another currency?
5. **Leg 268's checks 1-21 stand** (`git show 8a1bed6:HANDOVER.md`, "Checks for Omar"). Step 78hd will move these lists into one file.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - The Samsung Partner application (due 1 Dec).
  - The two store tickets (due 3 Dec; Samsung's has Q7; both Q3s gate the website QR).
  - The publishing company (Egyptian) and counsel, by 5 Dec.
  - **Step 34's accounts and keys, by 10 Dec:**
    - **Vercel:** confirm the plan on Vercel's own pricing and terms pages first (likely Pro, ~US$20 a month).
    - **The Vercel names:** `DATABASE_URL`, the four `R2_*`, the two `UPSTASH_*`, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, the three `SAMSUNG_*`, `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`, `LABLO_RELAY_ORIGIN`, `LABLO_WEB_PRICES` (left unset, the website sale stays off and `/buy` is a 404).
    - **Cloudflare:** Workers Paid with a US$15 spending limit; "Pseudo IPv4" off; 78y3 merged before the first deploy; a custom domain; unique rate-limit ids; `wrangler deploy` with his word; then `PRODUCTION_RELAY_BASE` and `LABLO_RELAY_ORIGIN`.
    - **Paymentwall's setup:** the pingback URL `https://<domain>/v1/licence/paymentwall`, version 3; the products `LABLO_PASS_1Y` and `LABLO_LIFETIME`; `REVENUE_PAYMENT`; Evaluation Mode; the project key in `tv-defines.config.ts`.
    - **The production config's `licence.tokenKeys`.**
    - He puts the values in Vercel and in a file outside the repo himself, never in `apps/web/.env`.
  - When Samsung answers Q1, `SAMSUNG_CHECKOUT` turns on.
- **At the LG TV:** turn on Dev Mode's "Remain Session". **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`.
- **Trademark clearance** (US, CA, AE, SA) and the domains for "Lablo".
- **Counsel:**
  - The ToS and privacy text for a paid app, the refund policy, the DMCA agent.
  - A household's deletion; the consent line (decision 11).
  - The website sale's terms and paid codes, and the buy page's privacy line.
  - **The Gulf VAT:** SA 15%, OM 5%, BH 10%, AE 5% from the first consumer sale; whether the LG's in-app sales already create the duty; Egyptian VAT on sales abroad.
  - The privacy text's list (`git show 8a1bed6:HANDOVER.md`), plus two points. A website order keeps no buyer detail, but its id links Paymentwall's record (which holds the buyer's email) to the code's hash and the licence it gave. And the code now stays up to 30 days in the buyer's own browser (`localStorage`, step 78w3c), until "I've saved it".
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends (keep the two repo-flip rules if he wants the CI routine to stay automatic).
- **One hundred and twenty-three CLAUDE.md gaps wait for his word:** candidates 1-122 are in `git show 8a1bed6:HANDOVER.md` ("Carry-forward reminders"), and 123 (leg 269) says a relay leg's refinement reads only what its step changes. Step 78hd brings them to him in one sitting.
- **No secret to rotate** is pending from this run.
