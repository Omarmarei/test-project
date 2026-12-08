# Lablo IPTV: relay leg 409 opening prompt (written 2026-12-08 by leg 408)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-402:** the build-out is done (every step to 86 merged and ticked). **Decision 16** (2026-12-08, a buyer's optional email) added **step 87** (phase 20), before step 34. Omar set the TV checks aside until he says a TV is on.
- **Legs 403-407** did 87a1, 87a2, 87b1, 87b2 and 87c.
- **Leg 408 did all of 87d (the reminders):**
  - `apps/web/src/server/reminders.ts` (new), wired into `dailyJob` (`server/daily.ts`).
  - Mutation 51/53 killed; the 2 survivors are equivalent (see `artifacts/mutate87d.py`'s docstring). The first run's survivors caught a real bug: the ended-rows sweep could delete a row whose code mail was still due. Fixed in `32f4423`.
  - PR #410: commits `f1c47aa` and `32f4423`, merge `0148ea6`. Ticked in `e3d8cae` (pushed).
  - CI 8/8 (web-only; 3 skipped). Main's ffmpeg run green after the merge.
  - **The repo is PRIVATE.**
- **Nothing deployed; no production migration.** DoD stages 3 and 4 are N/A until step 34.
- **Next: 87e1 (Lost code, server).** If the context check comes, make a mid-step stop.

## Read first (narrow: memory relay-leg-context-budget)
- **RELAY.md:**
  - line 5007: the design's **Lost code** paragraph;
  - line 5003: **Retention** (the unused code's year);
  - lines 5094-5107: 87d's "Refined by the code (leg 408)";
  - line 5108: the 87e1 step itself.
- **Code, only these ranges:**
  - `apps/web/admin/licence-admin.ts` 57-130: `WebOrderFound`, `webOrderWhere`, `findWebOrderById`, `reissueRefusal`, `reissueOrderCode`. These move to `apps/web/src/server/reissue.ts`; admin re-exports them.
  - `apps/web/admin/licence-cli.ts`:
    - 1-20 (the header's command list);
    - 50-130 (usage, the `LicenceCommand` union, `COMMANDS`, the flags per command);
    - 210-240 (parsing);
    - 405-440 (`reissueCommand`).
    - `forget-email` joins there.
  - `apps/web/src/server/buyer-mail.ts`:
    - the header (1-40);
    - `CODE_MAIL_WORDS`/`codeMail` (about 60-176): the pattern for the lost-code mail's words;
    - `forgetBuyerEmail` (about 330): the CLI's `forget-email` calls it;
    - `BUYER_MAIL_LIMITS` and `buyerMailRoute`: the pattern for the new limits and routes.
  - `apps/web/src/server/reminders.ts` 1-40: the header, for the style.
  - `apps/web/test/licence-reissue.web.test.ts`:
    - 1-30 (imports: they break on purpose when the functions move);
    - 175-200 (`whileHeld`);
    - 400-440 (its races).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -4` shows this handover's commit (`docs: leg 409 handover…`), then `e3d8cae`, `0148ea6`, `32f4423`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
   - The web DB containers (`lablo-web-postgres-1` and the rest) were up; run `pnpm web:db` if they are not.
   - `.next` was built from the committed 87d code (clean sources after the mutation run).
2. **87e1, lost code (server).** Follow RELAY.md line 5007 and the step:
   - **The move:** `findWebOrderById`, `WebOrderFound`, `reissueRefusal` and `reissueOrderCode` go to `server/reissue.ts`; `admin/licence-admin.ts` re-exports them. The CLI and its tests stay unchanged. `licence-reissue.web.test.ts`' imports break on purpose: point them at the new module.
   - **`POST /v1/licence/lost {email, lang}`:**
     - It always answers 202, and never tells who bought.
     - It looks at each paid, unrefunded order row with that address (at most 5):
       - unused: a one-time link `/buy/lost/new?t=` (32 random bytes, kept as the hash in `lostTokenHash`, 60 minutes, `lostLinkAt`);
       - redeemed (a `Licence` with that `voucherHash`): "a TV used this code on <date>…";
       - closed with no licence: "replaced or refunded".
     - It sends one three-way mail with all of that, plus the stop link and "not yours?".
   - **`POST /v1/licence/lost/new?t=`** uses up `lostTokenHash` by a conditional UPDATE **inside** the reissue transaction, so a double press makes one code. It answers 200 with the new code (shown once, and mailed), 409 when used or refunded, 404 for a dead link.
   - **Limits:** 10 an hour per caller, 3 mails a day per address, 30 presses an hour.
   - **The CLI's `forget-email`** calls `forgetBuyerEmail`.
   - **Tests:** `whileHeld` races against a redeem and a refund; a double press makes one code; the 202 answers are the same whoever asks.
   - **Mutation list** (`artifacts/mutate87e1.py`; copy the runner from `mutate87d.py`): write it before any run. `artifacts/` is gitignored: never `git add` it.
3. **The PR routine.** The scripts (`scan.sh`, `wait-runs.sh`, `steps.sh`, `poll.sh`) are in `C:/Users/Omarm/.claude/jobs/56cf45d4/tmp/`: copy them to your job tmp.
   1. `git fetch`, then `scan.sh <wt>`.
   2. Push while private.
   3. Flip public, alone in its call.
   4. Read the visibility in a bounded loop.
   5. `gh pr create --body-file`.
   6. Find the run id by `gh run list --commit <full sha>` (a short sha finds nothing), then `wait-runs.sh <id>` in the background. A web-only PR runs 8 checks (3 skipped).
   7. Merge with `--merge`, alone in its call.
   8. Find main's `ffmpeg packages` run by the merge sha (`select(.headSha | startswith(...))`), and wait for it.
   9. Flip private, alone in its call.
   10. Fetch, then `merge --ff-only origin/main`.
   11. Tick the step, add a progress row, and commit with `git commit -F <msg> -- RELAY.md`.
4. **Then 87e2** (the lost-code pages), only if this leg is still light; otherwise end as `handover`.

## Verified vs not
- **Verified (leg 408):**
  - typecheck (root, all packages); eslint on the changed files;
  - web unit 43 files (1795 tests), including `reminders.test.ts` (13) and `daily.test.ts` (18);
  - test:web 22 files (554), including `daily.web.test.ts` (28);
  - e2e `remind.spec.ts` 8/8 on a fresh build;
  - mutation u 14/15, w 34/35, e 3/3;
  - CI 8/8 on PR #410.
- **Not verified:**
  - Vercel's cron itself (step 34: Omar's checklist item);
  - Paymentwall with `email` (never call their API);
  - `after()` on Vercel;
  - every `[needs TV]` check (set aside).
- **Migrations:** `20261208120000_buyer_mail` (which holds `BuyerReminder`) has run only on local and CI test databases. Production gets it at step 34, with Omar's word.

## Gotchas
- **From leg 408:**
  - **Any sweep of `BuyerMail` rows keeps a row whose `sealedCode` is still set** (its code mail is due). 87d's first sweep didn't, and only a mutant showed it.
  - **e2e seeds of `timestamp(3)` columns:** pass UTC ISO text cast `$1::timestamp`. Postgres ignores the zone in a `timestamp` literal, so the value stays that UTC time.
  - **Node's ICU here (CLDR 48) gives plain `ar` Latin digits**, so a mutant swapping `ar-u-nu-latn` for `ar` survives as equivalent. `ar-EG` shows Arabic-Indic digits.
  - **Prisma `where: { tvIdHash: null }` means IS NULL:** a null owner given to `ownerLicence` stacks every household licence in the table. A one-household test passes by accident: give such tests two owners.
  - **Never import a server module that pulls in `db.ts` into an e2e spec.** Only `mail-token.ts` is imported there; check words with plain strings or `Intl`.
  - **remind.spec's cron tests sit in `test.describe('the daily job (Vercel’s cron)')`, in serial mode.** Any new cron e2e goes in that group, because a cron call acts on the whole e2e database: it mails every code and reminder due and runs every sweep.
  - **A cron call sweeps a confirmed household `BuyerMail` row with no licence.** An e2e that seeds one (87f) also seeds a licence.
  - **`daily.web.test.ts` has the helpers** for orders, payments, redeems, households and reminders: `made`, `pay(uid, product, type)` (type `'2'` refunds), `redeem(code, tv)`, `newTv`, `refusedAtPayment`, `counts()`, and inside the reminders describe `ownPass`, `joinHousehold`, `householdRow`.
  - **Mutation e group:** `pnpm build:web` is cached by Turbopack (about 20 s a mutant). Read one mutant's output to confirm the kill is real, then `build:web` again after the run.
  - **The `cd` slip:** one `cd` in a Bash call moved this session's working directory to the worktree. Keep using absolute paths and `git -C`.
- **From leg 407:**
  - Vercel cron runs on every plan (Hobby: once a day, within the hour). It sends a GET with the bearer itself, on production deployments only, never retried, and may run twice: every part of the job must be idempotent.
  - Rows paid at the same instant sort by their random id: space payments a minute apart when a test depends on order.
  - A mutant renaming a route's `GET` dies at `next build`'s type check. Read the mutant's output file.
  - `dailyJob`'s `deps.now()` gives the run's start for every cutoff; later calls measure the budget.
  - `git commit -F msg -- RELAY.md` commits only RELAY.md.
- **From legs 403-406:**
  - **Next bundles a page and a route apart,** each with its own copy of a server module: never use `instanceof` on `globalThis`-cached setup objects (`isMemorySender`).
  - **`after()` goes in the route file only.**
  - **A hand-made `Licence`** needs exactly one owner, and `store = 'voucher'` iff `voucherHash`.
  - **Raw `pg`** writes a JS `Date` in this PC's zone: pass UTC strings, or use Prisma.
  - **A paid `WebOrder`** needs `refHash`.
  - **Sign buyer links** with `E2E_MAIL_ENV.LABLO_MAIL_SECRET`.
  - **`buy-lost-link` points at `/buy/lost`,** a dead link until 87e2.
  - **Running tests:** web unit tests from the repo root, `pnpm --dir <wt> exec vitest run apps/web/test/...`; DB tests with `pnpm --dir <wt> exec vitest run -c vitest.web.config.ts apps/web/test/<name>.web`; e2e with `pnpm exec playwright test -c playwright.web.config.ts --project=phone <spec>`, after `pnpm build:web`.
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
- §6's step-34 items: the migrations (including `buyer_mail`), the mail provider (needed for purchases too), and `CRON_SECRET` with the Cron Jobs page check;
- 84h's native reviewers: the buy page's and the reminder mails' French and Spanish words are drafts;
- the two store tickets in `docs/store/payments-questions.md` (no answers yet).

## Carry-forward reminders for Omar
- **Most urgent in the checklist:** the Samsung Partner application (1 Dec); the store tickets (3 Dec); the publishing company and counsel (5 Dec); step 34's accounts and keys (10 Dec), including a mail provider and `CRON_SECRET`.
- **His LG app:** keep Developer Mode's "Remain Session" on.
- **Remaining:** 87e1 to 87h (about 7-8 legs), then step 34 (his), then the TV checks when he says a TV is on, then 46 and 47. The cap is 500.
- **No secret to rotate.**
