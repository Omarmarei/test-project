# Lablo IPTV: relay leg 410 opening prompt (written 2026-12-08 by leg 409)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-402:** the build-out is done (every step to 86 merged and ticked). **Decision 16** (2026-12-08, a buyer's optional email) added **step 87** (phase 20), before step 34. Omar set the TV checks aside until he says a TV is on.
- **Legs 403-408** did 87a1 to 87d.
- **Leg 409 did all of 87e1 ("Lost your code?" on the server):**
  - `apps/web/src/server/reissue.ts` (the reissue moved from `admin/licence-admin.ts`, which re-exports it; new `reissueLostCode`);
  - `apps/web/src/server/lost-code.ts` and the routes `POST /v1/licence/lost` and `POST /v1/licence/lost/new?t=`;
  - `CODE_MAIL_WORDS.replaced` ×4 (buyer-mail.ts); the CLI's `pnpm licence forget-email [--yes]`.
  - PR #411: commit `2ef1ab8`, merge `277555f`. Ticked in `5f32fd0` (pushed).
  - Mutation 49/49 killed (`artifacts/mutate87e1.py`). CI 8/8 (web-only; 3 skipped). Main's ffmpeg run green.
  - **The repo is PRIVATE.**
- **Nothing deployed; no production migration.** DoD stages 3 and 4 are N/A until step 34.
- **Next: 87e2 (Lost code, the pages).** If the context check comes, make a mid-step stop.

## Read first (narrow: memory relay-leg-context-budget)
- **RELAY.md:**
  - line 5007: the design's **Lost code** paragraph;
  - lines 5108-5130: 87e1's tick and its "Refined by the code (leg 409)" (the routes' answers, the link's shape, the words);
  - line 5131: the 87e2 step itself.
- **Code, only these ranges:**
  - `apps/web/src/server/lost-code.ts` 1-60 (header, `LOST_TOKEN`, `LOST_LINK_MINUTES`) and `postLostCode`/`postLostNew` at its end (the answers the pages read).
  - The stop page, as the pattern for a page with one POST button: `apps/web/src/app/remind/stop/page.tsx` and `apps/web/src/remind/StopPage.tsx`.
  - `apps/web/src/phone/api.ts` 160-235: the subscribe and stop presses (`postPrivately`, `press`), where `lost` and `lostNew` calls join.
  - `apps/web/src/subscribe/flow.ts` 1-20: browser-safe token shapes; `LOST_TOKEN` should move to a browser module like this (lost-code.ts re-exports it).
  - The header lists: `apps/web/next.config.ts` (`pageHeaders`), `apps/web/test/phone-catalog.test.ts` (`headersWith`), `apps/web/test/remote-origin.test.ts` (its page list). grep `remind/stop` in each for the lines.
  - `apps/web/test/remind-pages.test.ts` (the stop page's VNode tests: the pattern for the new pages' unit tests).
  - `apps/web/e2e/remind.spec.ts`: the stop page's e2e (en/ar, widths 412/320) and its `/dev/mail` reads.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -4` shows this handover's commit (`docs: leg 410 handover…`), then `5f32fd0`, `277555f`, `2ef1ab8`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
   - The web DB containers (`lablo-web-postgres-1` and the rest) were up; run `pnpm web:db` if they are not.
   - `.next` was built from the committed 87e1 code (`build:web` ran before the mutation run, which touched only sources it restored; build again before e2e).
2. **87e2, the lost-code pages.** Follow the step and 87e1's refined notes:
   - `/buy/lost`: an address box and the page's language → `POST /v1/licence/lost` → always the same "if an order has this address, we've mailed it" view (202), 429 "try later", 400 "not an address", 503 unavailable. Never says whether an order exists.
   - `/buy/lost/new?t=&lang=`: a button that POSTs `/v1/licence/lost/new?t=` (never on load: mail scanners open links). 200 → the new code shown once (grouped as the buy page shows it, `groupVoucher`) with the TV's steps (`buy.use` …) and "also mailed"; 409 `reason: used` → "a TV used this code, or this link was used"; 409 `refunded` → "refunded"; 404 → "this link expired or was used: ask again" with a link to `/buy/lost`; 429.
   - `Referrer-Policy: no-referrer` on both (the token is in the URL); `pageHeaders` + `headersWith` + remote-origin's list; the buy page's `buy-lost-link` now leads to a live page.
   - Words ×4 (catalog keys; French U+00A0 before `:`, U+202F before `?`; "courriel", "correo electrónico").
   - e2e en and ar at 412 and 320: ask → read `/dev/mail` → open the link → press → the code shows; the old code is closed; a second press shows the dead-link view. Mind the rate keys on the shared e2e server (each test its own caller address and buyer address).
   - Mutation list `artifacts/mutate87e2.py` (copy the runner from `mutate87e1.py`), written before any run. `artifacts/` is gitignored: never `git add` it.
3. **The PR routine.** The scripts are in `C:/Users/Omarm/.claude/jobs/5095c5e6/tmp/` (`scan.sh`, `wait-runs.sh`, `steps.sh`, `poll.sh`): copy them to your job tmp.
   1. `git fetch`, then `scan.sh <wt>`.
   2. Push while private.
   3. Flip public, alone in its call.
   4. Read the visibility in a bounded loop.
   5. `gh pr create --body-file`.
   6. Find the run id by `gh run list --commit <full sha>`, then `wait-runs.sh <id>` in the background. A web-only PR runs 8 checks (3 skipped).
   7. Merge with `--merge`, alone in its call.
   8. Find main's `ffmpeg packages` run by the merge sha (`select(.headSha | startswith(...))`), and wait for it.
   9. Flip private, alone in its call.
   10. Fetch, then `merge --ff-only origin/main`.
   11. Tick the step, add a progress row, and commit with `git commit -F <msg> -- RELAY.md`.
4. **Then 87f1** only if this leg is still light; otherwise end as `handover`.

## Verified vs not
- **Verified (leg 409):**
  - typecheck (root, all packages); eslint on the changed files; `next build` lists both routes;
  - web unit 44 files (1809 tests), including `lost-code.test.ts` (13) and `licence-cli.test.ts` (28);
  - test:web 23 files (570), including `lost-code.web.test.ts` (17);
  - mutation u 14/14, w 35/35, two controls;
  - CI 8/8 on PR #411.
- **Not verified:**
  - the routes under `next start` (no e2e until 87e2's pages; `after()` itself is proven by 87b1's pingback e2e);
  - Vercel's cron and `after()` on Vercel (step 34);
  - Paymentwall with `email` (never call their API);
  - every `[needs TV]` check (set aside).
- **Migrations:** `20261208120000_buyer_mail` has run only on local and CI test databases. Production gets it at step 34, with Omar's word. 87e1 added no migration.

## Gotchas
- **From leg 409:**
  - **A hand-made `Licence` with a `tvIdHash` needs that TV's `Trial` row** (FK). Run `checkLicence` first and read the hash from `Trial` (`trialOf` in `lost-code.web.test.ts`).
  - **A double-press test** holds the order row (`SELECT … FOR UPDATE` on a second pg client) and waits for **two** lock waiters (`untilWaiting(watcher, 2)`) before committing.
  - **"Never tells who asked":** answer before any DB read and do the work in `deps.later` (`after()` in the route file). Tests prove it with `pending` holding the tasks and no row changed before `settle()`.
  - **A defaulted test parameter called with an explicit `undefined` takes the default:** use `null` for "unset".
  - **`/v1/licence/lost/new` answers 409 `used` for a double press's second press AND for a code a TV used**, and a `used` answer spends the link (the next press is 404). The page can't tell those two apart: one message covers both.
  - **The link's language is the asker's** (`&lang=` of the page that asked); the new code's mail is in the **row's** language (the order's page).
  - **The `cd` slip** happened again (a `cd "$WT"` in one Bash call moved this session's cwd). Keep absolute paths and `git -C`.
- **From leg 408:**
  - Any sweep of `BuyerMail` rows keeps a row whose `sealedCode` is still set.
  - e2e seeds of `timestamp(3)` columns: pass UTC ISO text cast `$1::timestamp`.
  - Node's ICU here gives plain `ar` Latin digits (`ar-u-nu-latn` and `ar` format alike).
  - Prisma `where: { tvIdHash: null }` means IS NULL: give owner tests two owners.
  - Never import a server module that pulls in `db.ts` into an e2e spec (only `mail-token.ts`).
  - remind.spec's cron tests sit in `test.describe('the daily job (Vercel’s cron)')`, serial: a cron call acts on the whole e2e database. Any new cron e2e goes there.
  - A cron call sweeps a confirmed household `BuyerMail` row with no licence: an e2e that seeds one (87f) also seeds a licence.
  - `daily.web.test.ts` has helpers for orders, payments, redeems, households and reminders.
  - Mutation e group: `pnpm build:web` per mutant (~20 s); read one mutant's output; `build:web` again after the run.
- **From legs 403-407:**
  - Vercel cron: every plan, GET with the bearer, production only, never retried, may run twice: idempotent everything.
  - Rows paid at the same instant sort by their random id: space payments a minute apart.
  - A mutant renaming a route's handler dies at `next build`'s type check: read the output.
  - Next bundles a page and a route apart: never `instanceof` on `globalThis`-cached objects (`isMemorySender`).
  - `after()` goes in the route file only.
  - A hand-made `Licence` needs exactly one owner, and `store = 'voucher'` iff `voucherHash`.
  - Raw `pg` writes a JS `Date` in this PC's zone: pass UTC strings, or use Prisma.
  - A paid `WebOrder` needs `refHash`. Sign buyer links with `E2E_MAIL_ENV.LABLO_MAIL_SECRET`.
  - **Running tests:** web unit tests from the repo root, `pnpm --dir <wt> exec vitest run apps/web/test/...`; DB tests with `pnpm --dir <wt> exec vitest run -c vitest.web.config.ts apps/web/test/<name>.web`; e2e with `pnpm exec playwright test -c playwright.web.config.ts --project=phone <spec>`, after `pnpm build:web`.
- **For step 87:**
  - Forbidden column words: `email` (allowed for `Subscriber` and `BuyerMail` only), `pass`, `address`, `user`. A `code`/`token` column ends in `Hash`.
  - A new page = `pageHeaders` + `phone-catalog.test.ts`' `headersWith` + `remote-origin.test.ts`' list.
- **Still true:**
  - Never end a reply on a status line without a tool call; waiting for a background notice is fine.
  - Foreground `sleep N; cmd` chains are blocked; bounded loops with a short `sleep` inside work.
  - Never run prettier. Never `cd`: use absolute paths, `git -C`, `pnpm --dir`.
  - Patch scripts go in files written with the Write tool and run with `python -I`; never through a heredoc. Commits go through `git commit -F`.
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
- 84h's native reviewers: the buy page's, the reminder mails' and now the lost-code mails' French and Spanish words are drafts;
- the two store tickets in `docs/store/payments-questions.md` (no answers yet).

## Carry-forward reminders for Omar
- **Most urgent in the checklist:** the Samsung Partner application (1 Dec); the store tickets (3 Dec); the publishing company and counsel (5 Dec); step 34's accounts and keys (10 Dec), including a mail provider and `CRON_SECRET`.
- **His LG app:** keep Developer Mode's "Remain Session" on.
- **Remaining:** 87e2 to 87h (about 6-7 legs), then step 34 (his), then the TV checks when he says a TV is on, then 46 and 47. The cap is 500.
- **No secret to rotate.**
