# Lablo IPTV: relay leg 405 opening prompt (written 2026-12-08 by leg 404)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-402:** the build-out is done (every step to 86 merged and ticked). **Decision 16** (2026-12-08, a buyer's optional email) added **step 87** (phase 20, 13-14 legs), before step 34. Omar set the TV checks aside until he says a TV is on.
- **Leg 403 did 87a1** (PR #405, merge `89eba00`): migration `20261208120000_buyer_mail` (`BuyerMail`, `BuyerReminder`), `seal.ts`, `mail-token.ts`, `ownerLicence`.
- **Leg 404 did 87a2** (PR #406, merge `cbfd19e`, ticked in `6674292`):
  - `POST /v1/buyer/stop?t=` in the new `apps/web/src/server/buyer-mail.ts`;
  - the page `/remind/stop` ×4 (`src/remind/StopPage.tsx`, `src/app/remind/stop/page.tsx`);
  - the memory sender's **per-address** refuse switch (`POST /dev/mail?to=&refuse=1|0`);
  - `forgetBuyerEmail` (for 87e1), the catalog key `lost.name`;
  - e2e `apps/web/e2e/remind.spec.ts`; ci.yml's `web` cap raised 25 → 35 min (`c110664`).
  - What the code changed from the plan is under 87a2 in RELAY.md ("Refined by the code"). **Read it: 87b1 builds on those names.**
- CI 11/11 on the second run (the first was cut at the old 25-min cap); main's ffmpeg run green. **The repo is PRIVATE.** Nothing deployed; no production migration.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md step 87:** `grep -n "### Phase 20" RELAY.md`. Read:
   - the "Design" bullets 87b1 needs: "Data", "Retention", "The code mail", "Paymentwall", "Mail words", "No mail provider until step 34";
   - 87a1's and 87a2's "Refined by the code" blocks;
   - 87b1's own line (its tests and "Breaks on purpose").
2. **For 87b1, the code** (line numbers as of `cbfd19e`):
   - `apps/web/src/server/sale.ts`: `ORDER_UNPAID_KEPT_MS` :47, `ORDER_BODY_MAX_BYTES` :50, `orderRequestSchema` :231, `createOrder` :281-332 (the unpaid sweep :308);
   - `apps/web/src/server/licence.ts`: `paymentwallPingback` :702, `orderPingback` :761 (type 0 pays, type 2 refunds);
   - `apps/web/src/server/stores/paymentwall.ts`: `paymentwallWidgetUrl` :171-197 (its "no email" comment changes);
   - `apps/web/admin/licence-admin.ts`: `reissueRefusal` :98, `reissueOrderCode` ~:105-126 (the `codeHash` update :123), `refundLicences` :135-152;
   - `apps/web/src/server/buyer-mail.ts` (whole, ~100 lines), `seal.ts` (`sealCode`, `openCode`), `mail.ts` (`MemoryMailSender`, `mailSetup`);
   - the tests it breaks on purpose: `sale.test.ts:141,164`, `sale.web.test.ts:211,247`, `paymentwall.test.ts:328-352`.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -4` shows this handover's commit (`docs: leg 405 handover…`), then `6674292` (the tick), then `cbfd19e` (the merge);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
   - The web DB containers (`lablo-web-postgres-1` and the rest) were up; `pnpm web:db` if not.
2. **87b1, the order's email and the code mail (server).** It is large: plan a mid-step stop (memory relay-leg-context-budget) if the context check comes.
   - `orderRequestSchema` takes optional `email` and `gift`; raise `ORDER_BODY_MAX_BYTES` to fit.
   - `createOrder` writes the `BuyerMail` row with `sealedCode` (add `newBuyerMailId`: `b` + 32 hex from 16 random bytes).
   - `deps.later` + `deliverCodeMail(orderId)`: claim by a conditional UPDATE on `mailedAt`, send, release with `mailTries + 1` on failure; the pingback always answers `OK`.
   - `CODE_MAIL_WORDS` ×4, each mail with the stop link (`buyerStopToken`) and `List-Unsubscribe` to `/v1/buyer/stop`.
   - The refund deletes the row (pingback type 2 **and** the CLI's `refundLicences`); the reissue erases `sealedCode` inside its transaction.
   - Paymentwall's widget URL carries `email` when given.
   - **Tests:** a duplicate pingback mails once; a refused send (the sender's `refuse(to, true)`) still answers `OK` and is retried; `sealedCode` null after the mail, a refund and a reissue; no plaintext code in any row or log.
   - **Mutation:** a hand list written first; copy `artifacts/mutate87a2.py` (groups by test file, a comment-only control per group).
3. **The PR routine:**
   1. `scan.sh`;
   2. push while private;
   3. flip public, alone in its call;
   4. a bounded loop reading the visibility;
   5. `gh pr create`;
   6. wait for the run by id: `wait-runs.sh <run id>` in the background;
   7. a known flake gets `gh run rerun <id> --failed` once, after the whole run ends; a cut job: read its step times first (`steps.sh <run> "" "^web$"`);
   8. merge on green with `--merge`, alone in its call;
   9. **main's `ffmpeg packages` run starts on every merge to main:** wait for it by id while the repo is public (about 1 minute);
   10. flip private, alone in its call;
   11. fetch and `merge --ff-only origin/main`;
   12. tick, plus a progress-log row.

   The scripts (scan.sh, poll.sh, steps.sh, wait-runs.sh) are in `C:/Users/Omarm/.claude/jobs/183f5c29/tmp/`: copy them to your job tmp. A web-only PR runs the web jobs only (8 checks); a ci.yml change runs all 11.
4. **Then 87b2, 87c, … in order**, one per leg. End as `handover` at a natural stop, or make a mid-step stop at the context check.

## Verified vs not
- **Verified (leg 404):**
  - typecheck (root and web), lint on the changed files;
  - test:web 20 files (508 tests), unit 537 files (20,324);
  - e2e remind + subscribe + home: 25 passed on a clean build; the four stop pages look right at 412 and 320;
  - mutation 32/32 killed, five controls (`artifacts/mutate87a2.py`, local only: `artifacts/` is gitignored);
  - PR #406's CI 11/11.
- **Not verified:**
  - Vercel cron on the plan step 34 picks (87c checks Vercel's own page);
  - Next 16's `after()` under `next start` (87b1; it sits behind `deps.later`);
  - whether Paymentwall accepts the widget with and without `email` (never call their API);
  - every `[needs TV]` check (set aside).
- **Migrations and deploys:** `20261208120000_buyer_mail` ran only on the local and CI test databases. Production gets it at step 34, with Omar's word. DoD stages 3 and 4 are N/A until step 34.

## Gotchas
- **From leg 404:**
  - **The `web` CI job's cap is 35 min now.** Before adding e2e:web tests, look at the last run's web step times (`steps.sh`): the browser install alone takes 5-12 min.
  - **The refuse switch is per address** (`refuse(to, on)`, `refusing(to)`): e2e:web's `phone` project runs 4 workers on one server, so never add a process-wide switch to the e2e server.
  - **The buyer stop answers 404 for a gone row** (not "stopped" again): the address can't be known any more.
  - **A `WebOrder` with `paidAt` needs `refHash`** (CHECK `WebOrder_ref_when_settled`) when a test makes one.
  - **A web e2e that signs a buyer link** uses `E2E_MAIL_ENV.LABLO_MAIL_SECRET` (test/web-db.ts, now on the main e2e server) with `signedId(BUYER_STOP, …)` or `buyerStopToken`.
  - **"Lost your code?" text comes from `lost.name`** (×4); 87b2's `buy.lostHelp` and 87e2's pages use it.
  - **The link pages' fit check** is `fits()` in `apps/web/e2e/link-pages.ts`.
  - **Playwright CLI:** `--project=phone` (with `=`), then bare spec names (`remind.spec.ts`).
  - **A mutation group on a fresh build** (`pnpm build:web && playwright …`) leaves `.next` built from its last mutant: `pnpm build:web` again before any e2e.
- **From leg 403:**
  - **Raw `pg` writes a JS `Date` in this PC's zone (UTC+2)** into `timestamp(3)` columns, while Prisma reads UTC. In database.web tests, pass UTC strings or use Prisma.
  - **A web test that makes `BuyerMail` household rows must delete them in its own `afterAll`.** The household FK is RESTRICT, and other files wipe `Household`.
  - **`signedId` throws a RangeError for an id of the wrong shape** (`s…` vs `b…`).
- **For step 87 (from the plan review):**
  - Forbidden column words include `email` (allowed for `Subscriber` and `BuyerMail` only), `pass`, `address`, `user`. A column containing `code`/`token` must end in `Hash` (only `DiagReport.code` and `BuyerMail.sealedCode` are named exceptions).
  - The reissue must erase `sealedCode` and use up `lostTokenHash` inside its own transaction; the CLI refund must delete the buyer row too.
  - A new page = `pageHeaders` + `phone-catalog.test.ts`' `headersWith` + `remote-origin.test.ts`' list.
- **Still true:**
  - Never end a reply on a status line without a tool call; waiting for a background notice is fine.
  - Foreground `sleep N; cmd` chains are blocked: use a bounded `for` loop with short sleeps, or `run_in_background`.
  - Never run prettier. Never `cd` (absolute paths, `git -C`, `pnpm --dir`).
  - Patch scripts go in files and run with `python -I`; commits go through `git commit -F`.
  - ESLint refuses a raw U+00A0 in a template literal. Never type a backslash-u: build it with `chr()` or `String.fromCharCode`. French catalogs: U+00A0 before `:` and inside « », U+202F before `?` (a test refuses U+00A0 before `;!?`).
  - Publish-safe: TEST-NET addresses, example.com, no rights-holder names (`test/rights-names.test.ts` after `git add`).
  - Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Heavy runs go one at a time. e2e:web locally only with fresh memory or `--workers=4`.
  - Never restart a reaped background command: use a CI dispatch run.
- **Known CI flakes:** XX:59 text-fit and reminders; relay load counts; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161. Wait for the whole run, then `gh run rerun <run> --failed`.

## Working rules
- **Git:**
  - Never call EnterWorktree.
  - Work in the worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. The main checkout's `.wrangler/` is not ours.
  - Scoped `git add`, then `git diff --cached --name-only`.
  - The merge and each visibility flip run alone in their Bash call.
  - **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
- **Production:** nothing before step 34.
- **TV:** set aside by Omar (2026-12-08). The Samsung smoke due at leg 405 is skipped unless he says a TV is on. Never ask Omar to act at a TV.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md):
- §1's no-ID question;
- §2's calls;
- §3's counsel (87h adds the buyer-email items);
- §4's "Remain Session";
- §5's 50 live rooms;
- §6's step-34 migrations (now including `buyer_mail`) and the mail provider (now needed for purchases too);
- 84h's native reviewers (the new stop-page words in French and Spanish are drafts too);
- the two store tickets in `docs/store/payments-questions.md` (no answers yet).

## Carry-forward reminders for Omar
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including a mail provider for purchases.
- **His LG app:** keep Developer Mode's "Remain Session" on.
- **Remaining:** step 87 (87b1 to 87h, about 11-12 legs), then step 34 (his), then the TV checks when he says a TV is on, then 46 and 47. The cap is 500.
- **No secret to rotate.**
