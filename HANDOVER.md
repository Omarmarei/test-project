# Lablo IPTV: relay leg 414 opening prompt (written 2026-12-09 by leg 413)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-402:** the build-out is done (every step to 86 merged and ticked). **Decision 16** (a buyer's optional email) added **step 87** before step 34. Legs 403-411 did 87a1 to 87e2 (all merged).
- **Leg 413 (2026-12-09):**
  - **87f1 finished and merged:** PR #413 (11/11 green on the first run), merge `79c6fc0`; main's ffmpeg run green; the repo is private again. 87f1 is ticked.
  - **87f2 part 1 committed (`90f6e04`), partial** at the context check: the `/remind` and `/remind/confirm` pages, `RemindForm`, `createRemindApi`, the flow helpers, words x4, the header lists, `apps/web/test/remind-ask.test.ts` (47).
  - Docs: `d351c23` (87f1 ticked, 87f2's done and left lists, two progress rows), then this handover's commit.
- **The repo is PRIVATE.** **Nothing deployed; no production migration.** DoD stages 3 and 4 are N/A until step 34.

## Read first (narrow: memory relay-leg-context-budget)
- **RELAY.md lines 5163-5175:** 87f2, leg 413's "Done" and "Left, in order". That is your whole step.
- **For the box (left item 1):** `apps/web/src/buy/BuyPage.tsx` around `mailLink` (line 59), and how 87b2's order email box behaves when the page has `h`. Grep first; read only those ranges.
- **The parts built in leg 413** (read only what the box or a test needs):
  - `apps/web/src/remind/RemindForm.tsx`: `RemindForm` (props `lang`, `link`, `prefix`, `api?`) and the stateless `RemindFormBody`.
  - `apps/web/src/remind/flow.ts`: `mailLinkFits`, `RemindNote`, `firstRemindNote`, `remindFormShown`, `firstConfirmView`.
  - `RemindApi` / `createRemindApi` in `apps/web/src/phone/api.ts`.
- **For the e2e (left item 2):** `apps/web/e2e/remind.spec.ts` (the stop page's spec; it is NOT under the root `e2e/`). Also find how an existing phone-project spec seats a TV in a household: grep `licence/household` in `apps/web/e2e`.
- **For the mutation script:** copy the shape of `artifacts/mutate87f1.py` (local only: `artifacts/` is gitignored; groups p, u, w with controls) and read its docstring.
- **Memory:** iptv-ui-test-gotchas, iptv-text-fit-check, iptv-web-backend-gotchas (entries "Leg 412" and "Leg 413"), mutation-script-windows.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty.
   - `log --oneline -3` shows this handover's commit (`docs: leg 414 handover…`), then `d351c23`, then `bab4373` (the merge of origin/main).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **Finish 87f2** (RELAY "Left, in order"):
   1. **The box on `/buy?h=&m=`:** `<RemindForm prefix="buy-remind" link={mailLink} …/>` under its own heading (new words x4), only when `mailLink` is non-null. The household's order body keeps its three keys. Add a markup test.
   2. **e2e** in `apps/web/e2e/remind.spec.ts`, after `pnpm build:web`:
      - a TV seated in a household gets its link (`POST /v1/licence/mail-link`); the phone opens `/remind?t=&lang=`, sends an address, finds the confirmation mail at `/dev/mail?to=` and presses on `/remind/confirm`;
      - a dead link;
      - `/buy?h=&m=` shows the box;
      - en and ar at 412 and 320;
      - text fit en/ar/fr/es x Larger text.
   3. **`artifacts/mutate87f2.py`** with controls; run it in foreground pages.
   4. **Standard done:** full web unit and DB suites, `pnpm typecheck`, `pnpm lint`, rights-names after `git add`, then the secrets scan.
3. **CI and the merge.** The scripts are in `C:/Users/Omarm/.claude/jobs/60876781/tmp/` (`scan.sh <wt>`, `wait-runs.sh <run ids>`, `poll.sh`): copy them to your job tmp.
   1. Run the secrets scan. Then flip the repo public, alone in its Bash call, and read the visibility in a bounded loop.
   2. Push, open the PR, wait about 20 s, and confirm 11 checks.
   3. Wait for the run in the background.
   4. Merge with `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call. Then wait for main's `ffmpeg packages` run, found by the merge sha.
   5. Flip the repo private, alone in its call.
   6. `git fetch`, then `git merge origin/main` (not `--ff-only`). Tick 87f2, add a progress row, commit with `git commit -F`, and push while private.
4. **Then 87g1** (TV: the link), only if the leg is still light. Otherwise hand over.

## Verified vs not
- **Verified in leg 413 (green):**
  - 87f1 in full: web unit 1906, web DB 592, `pnpm typecheck`, `pnpm lint`, `verify:engines` 13/13, mutation, and CI 11/11.
  - 87f2 part 1: web unit 1965 (with `remind-ask.test.ts`), the web typecheck, eslint on the changed files, rights-names.
- **Not run on 87f2 yet:**
  - the repo-wide lint and typecheck;
  - the web DB suite (nothing server-side changed);
  - `build:web` and any e2e: **the two new pages were never loaded in a browser**;
  - mutation and CI.
- **Not verified, as before:**
  - the Samsung halves of 41 and 42; the LG's 8 h soak (after the mock's pacing fix), holding LEFT, a large guide, the TV's own network cut;
  - Vercel's cron and `after()` (step 34); Paymentwall with `email` (never call their API).
- **Migrations:** none in 87f. `20261208120000_buyer_mail` has run only on local and CI test databases; production gets it at step 34, with Omar's word.

## Decisions taken (don't re-argue)
- **Leg 412:**
  - **The household's buy order body stays its three keys.** The box posts `{email, lang, t: mailLink}` to `/v1/buyer/remind` as its own request.
  - **`/v1/buyer/remind` answers 404 for a dead link,** else 202 whoever the address belongs to.
  - **`mail-link` doesn't check for a licence.**
  - **The 48 h sweep** of unconfirmed household rows is in the daily job.
- **Leg 413:**
  - **`/remind` has no form where the server can't mail** (`mailOffered`); it shows `sub.pressUnavailable`.
  - **A link of the wrong shape is `dead` at once, with no request.** The page doesn't check the link's end against the phone's clock: the server decides.
  - **`remind.confirm.dead` names no hour count.** It says to show the QR on the TV again.
  - **The pages import `MAIL_LINK_TOKEN` from `@lablo/protocol`** (no copy), as `api.ts` already does for the pairing schemas.

## Gotchas
- **From leg 413:**
  - **The confirmation link is on `deps.mail.origin`** (`https://lablo.example` in the DB tests), not the request's origin. `confirmTokenIn` now checks that.
  - **Races:** `racing()` in household-mail.web.test.ts wraps `client` in a plain object, so another request runs between the look and the write. Prisma 7 raises P2002 and P2025 there (memory iptv-web-backend-gotchas, "Leg 413").
  - **Website orders' `BuyerMail` rows have `confirmedAt` NULL too.** Household sweeps must say `"householdId" IS NOT NULL`.
  - **`.web` files run one at a time** (`fileParallelism: false`).
  - **React static markup keeps `autoComplete` in camelCase:** use `getAttribute('autoComplete')`.
  - **`artifacts/` is gitignored.** Mutation scripts stay local and are never committed.
  - **The secrets scan flags `192.168.1.x`** in leg 411's docs. It is a home-LAN address, and main already has 15 such (accepted).
  - Patch scripts go in Write'd files (leg 413 slipped once with a heredoc: harmless, but keep to the rule).
- **From leg 412:**
  - **Write can turn a `\u00a0` into a raw NBSP.** Build French spaces with `chr(0xA0)` in a Python patch (leg 413's `patch_words.py` did).
  - **A new `LICENCE_LIMITS` key** breaks licence.web's whole-object pin. **A new `DailyCounts` field** needs its zero in daily.web's `counts()`.
- **From legs 403-411:**
  - Every site page is `noindex` from the root layout.
  - Split a stateless `…Body` from the hook shell for VNode tests.
  - Use `await expect(locator).toHaveAttribute(…)`.
  - `/dev/mail?to=` lists every mail to that address: pick one by its content.
  - Seed `timestamp(3)` columns in e2e as UTC ISO text.
  - Never import a server module that pulls in `db.ts` into an e2e spec.
  - remind.spec's cron tests are serial.
  - Mutation e groups leave `.next` built from the last mutant: run `build:web` after.
  - A PR run outlives the private flip.
  - **Test commands:**
    - Web unit tests from the repo root: `pnpm --dir <wt> exec vitest run apps/web/test/...`.
    - DB tests: `pnpm test:web <name>.web`.
    - e2e: `pnpm exec playwright test -c playwright.web.config.ts --project=phone <spec>`, after `pnpm build:web`.
- **Still true:**
  - Never end a reply on a status line without a tool call.
  - Foreground `sleep` chains are blocked: use bounded loops.
  - Never run prettier.
  - Commit through `git commit -F`.
  - French: U+00A0 before `:`, U+202F before `?`.
  - Keep the repo publish-safe: TEST-NET addresses, example.com, no rights-holder names.
  - Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Run heavy commands one at a time. Never edit sources while a mutation or e2e run is going.
- **Known CI flakes:**
  - XX:59 text-fit and reminders; relay load counts.
  - player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161.
  - Wait for the whole run, then `gh run rerun <run> --failed` once.

## Working rules
- **Git:**
  - Never call EnterWorktree. Work in the worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, on branch `relay/iptv-20261101-214120`.
  - The main checkout's `.wrangler/` is not ours.
  - Use a scoped `git add`, then `git diff --cached --name-only`.
  - The merge and each visibility flip run alone in their Bash call. **Never leave the leg with the repo public.**
  - Don't push a new commit while a PR from this branch is open: it restarts that PR's CI. Commit locally and push after the merge.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
- **Production:** nothing before step 34.
- **TVs:**
  - The LG only while it answers (Omar's word of 2026-12-08), muted after every launch.
  - The Samsung stays set aside until he says it's on.
  - Never ask Omar to act at a TV.

## Open decisions and gates
All of these are in [docs/omar-checklist.md](docs/omar-checklist.md):
- §1's no-ID question; §2's calls; §3's counsel (87h adds the buyer-email items); §4's "Remain Session"; §5's 50 live rooms.
- §6's step-34 items: the migrations (including `buyer_mail`), the mail provider (needed for purchases too), and `CRON_SECRET` with the Cron Jobs page check.
- 84h's native reviewers: the French and Spanish drafts now also cover the new `remind.ask.*` and `remind.confirm.*` words (besides the buy page, the reminder mails, the lost-code mails and pages, and `REMIND_CONFIRM_WORDS`).
- The two store tickets in `docs/store/payments-questions.md` (no answers yet).

## Carry-forward reminders for Omar
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including a mail provider and `CRON_SECRET`.
- **His LG:** Lablo 1.1.0 (`1c59297`) is installed with his data kept. Keep Developer Mode's "Remain Session" on.
- **Remaining:**
  1. 87f2's finish, then 87g1, 87g2 and 87h (about 4 legs).
  2. Step 34 (his).
  3. The Samsung checks, when he says it's on.
  4. Steps 46 and 47.
  - The cap is 500.
- **No secret to rotate.**
