# Lablo IPTV: relay leg 408 opening prompt (written 2026-12-08 by leg 407)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-402:** the build-out is done (every step to 86 merged and ticked). **Decision 16** (2026-12-08, a buyer's optional email) added **step 87** (phase 20), before step 34. Omar set the TV checks aside until he says a TV is on.
- **Legs 403-406** did 87a1, 87a2, 87b1 and most of 87b2.
- **Leg 407 finished 87b2 and did all of 87c:**
  - **87b2 (the buy page's email box):** mutation 28/28 killed, PR #408, merge `de4d0c1`, ticked in `0d27638`.
  - **87c (the daily cron route):** `GET /v1/cron/daily` behind `CRON_SECRET`, `vercel.json` (06:00 UTC), `dailyJob` in `apps/web/src/server/daily.ts`. Mutation 41/41 killed. PR #409, merge `b7fb138`, ticked in `376f859`.
  - Main's ffmpeg runs green after both merges.
  - **The repo is PRIVATE.**
- **Nothing deployed; no production migration.** DoD stages 3 and 4 are N/A until step 34.
- **Next: 87d (reminders).** It is the largest step left in 87; if the context check comes, make a mid-step stop.

## Read first (narrow: memory relay-leg-context-budget)
- **RELAY.md:**
  - lines 5003 and 5006: the design's **Retention** and **Reminders** paragraphs;
  - lines 5087-5094: 87c's "Refined by the code (leg 407)" (what 87d adds to `dailyJob`), then the 87d step itself.
- **Code, only these ranges:**
  - `apps/web/src/server/daily.ts`: the whole file (about 140 lines). `dailyJob` is where the reminders go.
  - `apps/web/src/server/buyer-mail.ts`:
    - the header (1-40);
    - `CODE_MAIL_WORDS` and `codeMail` (about 60-176): the pattern for `REMINDER_WORDS` and the reminder mail;
    - `forgetBuyerEmail` (about 330): how `BuyerReminder` rows are keyed (`recipientHash`).
  - `apps/web/src/server/licence.ts` about 230-260: `stackedLicence`, `countingLicence`, `ownerLicence(client, owners)`.
  - `apps/web/prisma/schema.prisma`: `model BuyerReminder` (owner, recipientHash, endsAt, stage; the key is all four).
  - `apps/web/test/daily.web.test.ts` 1-150: the helpers to copy (`made`, `pay`, `redeem`, `refusedAtPayment`, `counts`).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -4` shows this handover's commit (`docs: leg 408 handover…`), then `376f859`, `b7fb138`, `912c68d`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
   - The web DB containers (`lablo-web-postgres-1` and the rest) were up; run `pnpm web:db` if they are not.
   - `.next` was built from the committed 87c code (`b7fb138`'s tree), not a mutant.
2. **87d, reminders.** Follow RELAY.md's step and its design line 5006:
   - **Candidates:** paid, not-refunded order rows with no gift and a pass. Follow the owner each run (`WebOrder.codeHash` → `Licence.voucherHash` → `householdId ?? tvIdHash`), then take `ownerLicence([owner])`'s stacked end.
   - **Stages:** 8-30 days left → the 30-day mail; 7 days or fewer → the 7-day mail.
   - **The claim:** an insert into `BuyerReminder` (owner, `recipientHash`, `endsAt`, stage), made before the send, so two rows about one owner send one mail. A failed send deletes the claim.
   - **Words:** `REMINDER_WORDS` ×4, plain text. Each Arabic paragraph starts with an Arabic letter. The stop link and "not yours? delete it" go in every mail. Dates follow ADR-011's digit rule.
   - **Sweeps 87c left to 87d:** a used pass bought for oneself, 30 days after its stacked end; `BuyerReminder` rows past their end.
   - **Caps:** keep the job's 40 s budget across code mails and reminders, and give reminders their own count in `DailyCounts`.
   - **Tests:** the step's DB list, plus `daily.web.test.ts`'s `counts()` grown with the new fields.
   - **e2e:** in `remind.spec.ts` only, serial with the code mail test (see Gotchas).
   - **Mutation list** (`artifacts/mutate87d.py`, copy the runner from `mutate87c.py`): write it before any run.
3. **The PR routine.** The scripts (`scan.sh`, `wait-runs.sh`, `steps.sh`, `poll.sh`) are in `C:/Users/Omarm/.claude/jobs/a6d81ba1/tmp/`: copy them to your job tmp.
   1. `scan.sh <wt>`.
   2. Push while private.
   3. Flip public, alone in its call.
   4. Read the visibility in a bounded loop.
   5. `gh pr create --body-file`.
   6. Find the run id by `--commit <sha>`, then `wait-runs.sh <id>` in the background. A web-only PR runs 8 checks (3 skipped).
   7. Merge with `--merge`, alone in its call.
   8. Find main's `ffmpeg packages` run by the merge sha (`select(.headSha | startswith(...))`), and wait for it.
   9. Flip private, alone in its call.
   10. Fetch, then `merge --ff-only origin/main`.
   11. Tick the step, add a progress row, and commit with `git commit -F <msg> -- RELAY.md`.
4. **Then 87e1**, only if this leg is still light; otherwise end as `handover`.

## Verified vs not
- **Verified (leg 407):**
  - 87b2: mutation 28/28; CI 8/8 on PR #408.
  - 87c, local: typecheck (root and web); lint on the changed files; unit 44 files (1804 tests); test:web 22 files (542); e2e `remind.spec.ts` 7/7 on a fresh build; mutation 41/41.
  - 87c, CI: 8/8 on PR #409 (the web job took 20 min of its 35).
- **Not verified:**
  - Vercel's cron itself (step 34: Omar's checklist item);
  - Paymentwall with `email` (never call their API);
  - `after()` on Vercel;
  - every `[needs TV]` check (set aside).
- **Migrations:** `20261208120000_buyer_mail` has run only on local and CI test databases. Production gets it at step 34, with Omar's word.

## Gotchas
- **From leg 407:**
  - **A cron call in e2e acts on the whole e2e database.** It mails every code still due and runs every sweep, so it can take another spec's refused row mid-test. Only `remind.spec.ts`'s code mail test calls it (`E2E_CRON_ENV.CRON_SECRET`). 87d's cron e2e goes in the same file, serially: `test.describe.configure({ mode: 'serial' })` around both, or one test. (Memory: iptv-web-backend-gotchas, leg 407.)
  - **Vercel cron:** runs on every plan (Hobby: once a day, within the hour); a GET with the bearer, which Vercel sends itself; production deployments only; never retried; may run twice. Every part of the job must be idempotent.
  - **Rows paid at the same instant sort by their random id** (`ORDER BY paidAt, id`). Space payments a minute apart when a test depends on order.
  - **A mutant renaming the route's `GET` dies at `next build`'s type check** (the tests import the route module), with no e2e failure to show. Read the mutant's output file in `artifacts/mutate87c-out/`.
  - **`dailyJob`'s `deps.now()`** gives the run's start for every cutoff; later calls measure the budget. A test moves the budget by a sender that advances the clock.
  - **The existing sweeps take `Pick<…, 'db'>`.** `sweepRemoteCodes` takes `{ db: PrismaClient }`; the others take `{ db: () => PrismaClient }`.
  - **`sweepUnpaidOrders` keeps the old semantics:** strictly `createdAt <` the cutoff, so it is kept at exactly 30 days.
  - **`git commit -F msg -- RELAY.md`** commits only RELAY.md while other files stay staged.
- **From leg 406:**
  - Next bundles a page and a route apart, each with its own copy of a server module: never use `instanceof` on `globalThis`-cached setup objects (`isMemorySender`).
  - The e2e server can mail, so `/buy` in e2e always shows the box.
  - `buy-lost-link` points at `/buy/lost`, a dead link until 87e2.
  - `toHaveText` compares `textContent`.
  - Run web unit tests from the repo root: `pnpm --dir <wt> exec vitest run apps/web/test/...`, and DB tests with `pnpm --dir <wt> exec vitest run -c vitest.web.config.ts apps/web/test/<name>.web`. Run e2e with `pnpm exec playwright test -c playwright.web.config.ts --project=phone <spec>`, after `pnpm build:web`.
- **From leg 405:**
  - `after()` goes in the route file only.
  - The code mail promises reminders 30 and 7 days before a pass bought for oneself ends: **87d keeps that promise.**
  - A hand-made `Licence` needs one owner, and `store = 'voucher'` iff `voucherHash`.
  - Query one `pg.Client` in sequence.
- **From legs 403-404:**
  - Raw `pg` writes a JS `Date` in this PC's zone: pass UTC strings, or use Prisma.
  - A web test that makes `BuyerMail` household rows deletes them in its `afterAll`.
  - A paid `WebOrder` needs `refHash`.
  - Sign buyer links with `E2E_MAIL_ENV.LABLO_MAIL_SECRET`.
- **For step 87:**
  - Forbidden column words: `email` (allowed for `Subscriber` and `BuyerMail` only), `pass`, `address`, `user`. A `code`/`token` column ends in `Hash`.
  - A new page = `pageHeaders` + `phone-catalog.test.ts`' `headersWith` + `remote-origin.test.ts`' list.
- **Still true:**
  - Never end a reply on a status line without a tool call; waiting for a background notice is fine.
  - Foreground `sleep N; cmd` chains are blocked; bounded loops with a short `sleep` inside work.
  - Never run prettier. Never `cd`: use absolute paths, `git -C`, `pnpm --dir`.
  - Patch scripts go in files written with the Write tool and run with `python -I`; never write them through a heredoc. Commits go through `git commit -F`.
  - French: U+00A0 before `:` and inside « », U+202F before `?`; build them with `chr()`/`String.fromCharCode`.
  - Publish-safe: TEST-NET addresses, example.com, no rights-holder names (run `test/rights-names.test.ts` after `git add`).
  - Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Heavy runs go one at a time. Never edit sources while a mutation run or an e2e run is going. Never restart a reaped background command.
- **Known CI flakes:** XX:59 text-fit and reminders; relay load counts; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161. Wait for the whole run, then `gh run rerun <run> --failed` once.

## Working rules
- **Git:**
  - Never call EnterWorktree.
  - Work in the worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. The main checkout's `.wrangler/` is not ours.
  - Scoped `git add`, then `git diff --cached --name-only`.
  - The merge and each visibility flip run alone in their Bash call.
  - **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
- **Production:** nothing before step 34.
- **TV:** set aside by Omar (2026-12-08). The Samsung smoke due at leg 410 is skipped unless he says a TV is on. Never ask Omar to act at a TV.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md):
- §1's no-ID question; §2's calls; §3's counsel (87h adds the buyer-email items); §4's "Remain Session"; §5's 50 live rooms;
- §6's step-34 items: the migrations (including `buyer_mail`), the mail provider (needed for purchases too), and since leg 407 `CRON_SECRET` with the Cron Jobs page check;
- 84h's native reviewers (the buy page's French and Spanish words are drafts);
- the two store tickets in `docs/store/payments-questions.md` (no answers yet).

## Carry-forward reminders for Omar
- **Most urgent in the checklist:** the Samsung Partner application (1 Dec); the store tickets (3 Dec); the publishing company and counsel (5 Dec); step 34's accounts and keys (10 Dec), including a mail provider and now `CRON_SECRET`.
- **His LG app:** keep Developer Mode's "Remain Session" on.
- **Remaining:** 87d to 87h (about 8-9 legs), then step 34 (his), then the TV checks when he says a TV is on, then 46 and 47. The cap is 500.
- **No secret to rotate.**
