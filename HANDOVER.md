# Lablo IPTV: relay leg 406 opening prompt (written 2026-12-08 by leg 405)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-402:** the build-out is done (every step to 86 merged and ticked). **Decision 16** (2026-12-08, a buyer's optional email) added **step 87** (phase 20), before step 34. Omar set the TV checks aside until he says a TV is on.
- **Leg 403 did 87a1** (PR #405, merge `89eba00`): migration `20261208120000_buyer_mail` (`BuyerMail`, `BuyerReminder`), `seal.ts`, `mail-token.ts`, `ownerLicence`.
- **Leg 404 did 87a2** (PR #406, merge `cbfd19e`): `POST /v1/buyer/stop`, the page `/remind/stop` ×4, the memory sender's per-address refuse switch, `forgetBuyerEmail`, `lost.name`.
- **Leg 405 did 87b1** (PR #407, merge `d1517c2`, ticked in `ed0b1ed`):
  - `POST /v1/licence/order` takes an optional `email` and `gift`. The `BuyerMail` row is written in the order's create, with its code sealed. Paymentwall's signed widget URL carries `email`. Without a mail setup, such an order answers 503.
  - `deliverCodeMail` in `buyer-mail.ts`: a claim on `mailedAt` with a 10-minute lease, then the mail, then `sealedCode` erased. A refused send is released with `mailTries + 1`. `expireCodeMails` erases the codes still unsent after 7 days.
  - The pingback route runs it through `after()`; `LicenceDeps` gains `mail?` and `later?`.
  - Refunds delete the row: pingback type 2, and the CLI's `--voucher` and `--licence`. The CLI's reissue erases `sealedCode` and `lostTokenHash`.
  - `CODE_MAIL_WORDS` ×4. Its subject, product name, code line and TV steps reuse the buy page's `buy.*` keys.
  - **What the code fixed beyond the plan is in RELAY.md under 87b1 ("Refined by the code"). Read it: 87b2 and 87c build on those names.**
- CI 8/8 (a web-only PR); main's ffmpeg run green. **The repo is PRIVATE.** Nothing deployed; no production migration.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md step 87:** `grep -n "### Phase 20" RELAY.md` (line 4988). Read:
   - the "Design" bullets 87b2 needs: "The code mail", "Mail words", "No mail provider until step 34";
   - 87b1's "Refined by the code" block (about lines 5041-5074);
   - 87b2's own line (about 5075: the box, the gift tick, the address shown back, "Email this code to myself" only when no code was mailed, `buy.privacy`, `buy.lostHelp` ×4; e2e en and ar at 412 and 320; **breaks on purpose:** `buy.test.ts`, catalog parity, `buy.spec.ts:168,617`).
2. **For 87b2, the code** (line numbers as of `d1517c2`):
   - `apps/web/src/buy/BuyPage.tsx` (394 lines): the "Email this code to myself" link :290, `buy.keep` :294;
   - `flow.ts`, `keep.ts` (what the browser keeps: the kept order may need the address and whether one was given), `order.ts`, `format.ts`;
   - `apps/web/src/phone/api.ts` :139-145 (`order(product, lang)`, which gains the address and the gift);
   - the catalogs `apps/web/src/phone/catalog.ts` (`buy.*` around :362-403 en, :818-855 ar), `catalog-fr.ts` and `catalog-es.ts` (`buy.*` around :358-395);
   - the buy page's server page (`apps/web/src/app/buy/page.tsx`) and `saleModel` (`sale.ts` :191).
   - **The page must hide the box when mail is unavailable** (on Vercel `mailSetup()` throws until step 34): give the page model a flag from the server (e.g. `mailSetup()` in a try in the server page). Never let the box show where the order would 503.
   - `apps/web/e2e/buy.spec.ts` (691 lines; grep the tests by name). The code mail is read from `/dev/mail?to=` (see `remind.spec.ts`' code-mail test at :148 for the order, pingback and outbox flow).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -4` shows this handover's commit (`docs: leg 406 handover…`), then `ed0b1ed` (the tick), `d1517c2` (the merge), `204d13d`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
   - The web DB containers (`lablo-web-postgres-1` and the rest) were up; `pnpm web:db` if not.
   - **`.next` was last built from a mutant** (`e-no-after`, the route without `after()`): run `pnpm build:web` before any e2e:web.
2. **87b2, the buy page.** Plan a mid-step stop (memory relay-leg-context-budget) if the context check comes.
   - UI work: exercise the flow in e2e at 412 and 320 (en and ar) with the text-fit check (memory iptv-text-fit-check, iptv-ui-test-gotchas).
   - New French and Spanish words are drafts for the native reviewer (84h). French: U+00A0 before `:` and inside « », U+202F before `?`; build them with `chr()` in a patch script.
   - **Mutation:** a hand list written first; copy `artifacts/mutate87b1.py` (groups by test command, a comment-only control per group; a fresh-build group last).
3. **The PR routine:**
   1. `scan.sh`;
   2. push while private;
   3. flip public, alone in its call;
   4. a bounded loop reading the visibility;
   5. `gh pr create`;
   6. find the run id, then `wait-runs.sh <run id>` in the background;
   7. a known flake gets `gh run rerun <id> --failed` once, after the whole run ends; a cut job: read its step times first (`steps.sh <run> "" "^web$"`);
   8. merge on green with `--merge`, alone in its call;
   9. **main's `ffmpeg packages` run starts on every merge to main:** wait for it by id while the repo is public (about 1 minute);
   10. flip private, alone in its call;
   11. fetch and `merge --ff-only origin/main`;
   12. tick, plus a progress-log row.

   The scripts (scan.sh, poll.sh, steps.sh, wait-runs.sh) are in `C:/Users/Omarm/.claude/jobs/d718bf97/tmp/`: copy them to your job tmp. A web-only PR runs the web jobs only (8 checks pass, 3 skipped); a ci.yml change runs all 11.
4. **Then 87c, 87d, … in order**, one per leg. End as `handover` at a natural stop, or make a mid-step stop at the context check.

## Verified vs not
- **Verified (leg 405):**
  - typecheck (root and web); lint on the changed files;
  - unit `apps/web/test` 42 files (1,744 tests) plus `test/rights-names`;
  - test:web 21 files, all green;
  - e2e `remind.spec.ts` 7/7 on a clean build, including the code mail's: `after()` runs under `next start` (the server log shows the refused try after the answer);
  - mutation 50/50 killed, four controls (`artifacts/mutate87b1.py`, local only: `artifacts/` is gitignored);
  - PR #407's CI 8/8.
- **Not verified:**
  - Vercel cron on the plan step 34 picks (87c checks Vercel's own page);
  - whether Paymentwall accepts the widget with and without `email` (never call their API);
  - `after()` on Vercel itself (no deploy before step 34);
  - every `[needs TV]` check (set aside).
- **Migrations and deploys:** `20261208120000_buyer_mail` ran only on the local and CI test databases. Production gets it at step 34, with Omar's word. DoD stages 3 and 4 are N/A until step 34.

## Gotchas
- **From leg 405:**
  - **`after()` goes in the route file only** (`later: (task) => after(task)` spread into the deps). It throws outside a request scope, so a server module that calls it breaks the vitest calls. Tests push tasks to a `pending` list and `settle()` them after the answer (`buyer-code-mail.web.test.ts`).
  - **87c's daily job** must list the due code mails itself: `sealedCode` set, no live claim (`mailedAt` null or older than `CODE_MAIL_CLAIM_MS`), paid within `CODE_MAIL_RETRY_MS`. Call `deliverCodeMail(codeMailDeps, orderId, origin)` on each, then `expireCodeMails(client, now)`. The code mail promises reminders "30 days and 7 days before the pass ends" for a pass bought for oneself: **87d keeps that promise.**
  - **`SaleDeps.mail` is required** (asked only with an address). A test factory without mail gives `mail: noMail` (throws), which proves no address asks no setup.
  - **A hand-made `Licence`** needs exactly one owner, and `store = 'voucher'` iff `voucherHash`. For a control licence, `makeVouchers` plus a TV's redeem is simpler.
  - **Concurrent `raw.query` on one `pg.Client`** prints a pg@9 deprecation warning: query in sequence.
  - **A mutation group with `pnpm build:web`** took ~20 s a mutant here (Next's build cache), but it still leaves `.next` built from the last mutant.
- **From leg 404:**
  - The `web` CI job's cap is 35 min: before adding e2e:web tests, look at the last run's web step times (`steps.sh`).
  - The refuse switch is per address (`refuse(to, on)`; `POST /dev/mail?to=&refuse=1|0`): never add a process-wide switch to the e2e server (the `phone` project runs 4 workers on one server).
  - The buyer stop answers 404 for a gone row.
  - A `WebOrder` with `paidAt` needs `refHash` (CHECK `WebOrder_ref_when_settled`).
  - A web e2e that signs a buyer link uses `E2E_MAIL_ENV.LABLO_MAIL_SECRET` with `signedId(BUYER_STOP, …)` or `buyerStopToken`.
  - "Lost your code?" text comes from `lost.name` (×4): 87b2's `buy.lostHelp` uses it for the link text.
  - The link pages' fit check is `fits()` in `apps/web/e2e/link-pages.ts`.
  - Playwright CLI: `--project=phone` (with `=`), then bare spec names.
- **From leg 403:**
  - Raw `pg` writes a JS `Date` in this PC's zone (UTC+2): in database.web tests pass UTC strings or use Prisma. (Prisma's `$queryRaw` sends UTC; cast with `::timestamp(3)` as `licence.ts` does.)
  - A web test that makes `BuyerMail` household rows must delete them in its own `afterAll` (the household FK is RESTRICT).
  - `signedId` throws a RangeError for an id of the wrong shape (`s…` vs `b…`).
- **For step 87 (from the plan review):**
  - Forbidden column words include `email` (allowed for `Subscriber` and `BuyerMail` only), `pass`, `address`, `user`. A column containing `code`/`token` must end in `Hash` (only `DiagReport.code` and `BuyerMail.sealedCode` are named exceptions).
  - A new page = `pageHeaders` + `phone-catalog.test.ts`' `headersWith` + `remote-origin.test.ts`' list.
- **Still true:**
  - Never end a reply on a status line without a tool call; waiting for a background notice is fine.
  - Foreground `sleep N; cmd` chains are blocked: use a bounded `for` loop with short sleeps, or `run_in_background`.
  - Never run prettier. Never `cd` (absolute paths, `git -C`, `pnpm --dir`).
  - Patch scripts go in files written with the Write tool and run with `python -I`; commits go through `git commit -F`.
  - ESLint refuses a raw U+00A0 in a template literal. Never type a backslash-u: build it with `chr()` or `String.fromCharCode`.
  - Publish-safe: TEST-NET addresses, example.com, no rights-holder names (`test/rights-names.test.ts` after `git add`).
  - Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Heavy runs go one at a time; never edit or commit a file while a mutation run may hold a mutant in it.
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
- **TV:** set aside by Omar (2026-12-08). The Samsung smoke due every 5th leg (405 was skipped, 410 next) is skipped unless he says a TV is on. Never ask Omar to act at a TV.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md):
- §1's no-ID question;
- §2's calls;
- §3's counsel (87h adds the buyer-email items);
- §4's "Remain Session";
- §5's 50 live rooms;
- §6's step-34 migrations (now including `buyer_mail`) and the mail provider (now needed for purchases too);
- 84h's native reviewers (the code mail's and the stop page's French and Spanish words are drafts too);
- the two store tickets in `docs/store/payments-questions.md` (no answers yet).

## Carry-forward reminders for Omar
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including a mail provider for purchases.
- **His LG app:** keep Developer Mode's "Remain Session" on.
- **Remaining:** step 87 (87b2 to 87h, about 10-11 legs), then step 34 (his), then the TV checks when he says a TV is on, then 46 and 47. The cap is 500.
- **No secret to rotate.**
