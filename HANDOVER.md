# Lablo IPTV: relay leg 413 opening prompt (written 2026-12-08 by leg 412)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-402:** the build-out is done (every step to 86 merged and ticked). **Decision 16** (a buyer's optional email) added **step 87** before step 34. Legs 403-411 did 87a1 to 87e2 (all merged).
- **Leg 411:** 87e2 merged (PR #412, `dca5491`); the LG halves of steps 41 and 42 passed (41 and 42 stay unticked for the Samsung and the 8 h soak).
- **Leg 412 (2026-12-08): 87f1 built and committed, partial.** It stopped at the context check before the full suites, the mutation run and the PR.
  - `6a13ce6` feat: the protocol's mail link, `POST /v1/licence/mail-link`, `POST /v1/buyer/remind`, `POST /v1/buyer/confirm`, the daily sweep of unconfirmed household rows, and `/buy?h=` taking `m`.
  - `61843ef` docs: what is done, what is left, and the names, under 87f1 in RELAY.md, plus a `partial` progress row.
- **The repo is PRIVATE.** **Nothing deployed; no production migration.** DoD stages 3 and 4 are N/A until step 34.

## Read first (narrow: memory relay-leg-context-budget)
- **RELAY.md lines 5147-5161:** 87f1 and leg 412's notes under it ("Left, in order", "Mutation groups to write", "Refined by the code"). That is your whole step.
- **Line 5162:** 87f2 (next after 87f1), only to know what 87f1 leaves to it.
- **Code built in leg 412** (read only what a failing test or a mutant needs):
  - `apps/web/src/server/household-mail.ts` (new);
  - `mailLink` and `MAIL_LINK_MS` in `apps/web/src/server/licence.ts` (just above `pingbackOk`);
  - `BUYER_HOUSEHOLD`, `householdLink` and `householdLinkOf` in `apps/web/src/server/mail-token.ts`;
  - `MAIL_LINK_*` and the `mailLink*Schema`s in `packages/protocol/src/licence.ts`.
- **Tests:** `apps/web/test/household-mail.test.ts` (18) and `household-mail.web.test.ts` (20).
- **For the mutation script:** copy the shape of `artifacts/mutate87e1.py` (two groups, `u` and `w`, with controls) and read its docstring.
- **Memory:** mutation-script-windows, iptv-web-backend-gotchas (its "Leg 412" entry), iptv-zod-protocol-gotchas.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty.
   - `log --oneline -4` shows this handover's commit (`docs: leg 413 handover…`), then `61843ef`, `6a13ce6`, `33a2f13`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **Finish 87f1's standard done** (RELAY 87f1, "Left, in order"):
   1. Run the full web unit suite: `pnpm --dir <wt> exec vitest run apps/web/test`.
   2. Run all the `.web` DB tests: `-c vitest.web.config.ts apps/web/test`. Fix anything the new limit key, the new daily count or the new sweep broke elsewhere.
   3. Run `pnpm typecheck` and `pnpm lint`.
   4. Run the protocol samples on the old engines: `pnpm build:tv`, then `verify:engines` (new samples run on Chromium 68; memory iptv-zod-protocol-gotchas, leg 333).
   5. Write `artifacts/mutate87f1.py` with controls (groups listed under 87f1) and run it in foreground pages of 8.
   6. Run rights-names after `git add`, then the secrets scan.
3. **CI and the merge.** The scripts are in `C:/Users/Omarm/.claude/jobs/0622565a/tmp/` (`scan.sh <wt>`, `wait-runs.sh <run ids>`, `poll.sh`): copy them to your job tmp.
   1. Run the secrets scan. Then flip the repo public, alone in its Bash call, and read the visibility in a bounded loop.
   2. Push, open the PR, wait about 20 s, and confirm 11 checks.
   3. Wait for the run in the background.
   4. Merge with `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call. Then wait for main's `ffmpeg packages` run, found by the merge sha.
   5. Flip the repo private, alone in its call.
   6. `git fetch`, then `git merge origin/main` (not `--ff-only`). Tick 87f1, add a progress row, commit with `git commit -F`, and push while private.
   - **Before you rerun anything, read the run:** a PR run's jobs finish green even after the repo goes private.
4. **Then 87f2** (the `/remind` and `/remind/confirm` pages, and the box on `/buy?h=&m=`), only if the leg is still light. Otherwise hand over.

## Verified vs not
- **Verified in leg 412 (green):**
  - protocol tests (136);
  - `household-mail.test.ts` (18), `household-mail.web.test.ts` (20), `daily.web` (28), `licence.web`;
  - the web typecheck, and eslint on the 19 changed files.
- **Not run yet:** the whole web unit and DB suites, the repo-wide lint, `verify:engines`, mutation, rights-names, the secrets scan, CI.
- **Not verified, as before:**
  - the Samsung halves of 41 and 42; the LG's 8 h soak (after the mock's pacing fix), holding LEFT, a large guide, the TV's own network cut;
  - Vercel's cron and `after()` (step 34); Paymentwall with `email` (never call their API).
- **Migrations:** none in 87f1. `20261208120000_buyer_mail` has run only on local and CI test databases; production gets it at step 34, with Omar's word.

## Decisions taken in leg 412 (written under 87f1; don't re-argue)
- **The household's buy order body stays its three keys.** 87f2's box on `/buy?h=&m=` posts `{email, lang, t: mailLink}` to `/v1/buyer/remind` as its own request. No email goes to Paymentwall for a TV's QR.
- **`/v1/buyer/remind` answers 404 for a dead link** (unsigned, ended, or a household the server lacks), so the page can say "show a new QR on the TV". Otherwise it answers 202, whoever the address belongs to.
- **`mail-link` doesn't check for a licence:** the buy QR asks for one before any purchase. The TV shows the Licence row only for a pass (87g2).
- **The 48-hour sweep** of unconfirmed household rows is in the daily job (`unconfirmedRows`), and the confirm press deletes an expired row.

## Gotchas
- **From leg 412:**
  - **Write turned a `\u00a0` inside a regex into a raw NBSP**, and Edit couldn't match the line afterwards. Check French spaces with `String.fromCharCode(0xa0)` and `indexOf` (memory write-tool-raw-unicode-escapes).
  - **A new `LICENCE_LIMITS` key** breaks licence.web's whole-object pin. **A new `DailyCounts` field** needs its zero in daily.web's `counts()`. Memory iptv-web-backend-gotchas, "Leg 412".
  - A cron run sweeps any unconfirmed household row 48 h old across the whole test DB: tests that count `unconfirmedRows` assume other files cleaned theirs.
- **From leg 411:**
  - The mock's live TS is about 3.2% slow on Windows, so the LG's 9 s stalls are the mock's (memory iptv-tv-soak-method).
  - The LG tools are in `artifacts/411-tools/`.
  - A PR run outlives the private flip.
- **From legs 403-410:**
  - Every site page is `noindex` from the root layout.
  - React's static markup keeps `autoComplete`, `inputMode` and `maxLength` in camelCase.
  - Split a stateless `…Body` from the hook shell for VNode tests.
  - Use `await expect(locator).toHaveAttribute(…)`.
  - `/dev/mail?to=` lists every mail to that address: pick one by its content.
  - A hand-made `Licence` with a `tvIdHash` needs that TV's `Trial` row.
  - Seed `timestamp(3)` columns in e2e as UTC ISO text.
  - Never import a server module that pulls in `db.ts` into an e2e spec (only `mail-token.ts`, which now imports `@lablo/protocol`).
  - remind.spec's cron tests are serial.
  - `after()` goes only in the route file.
  - Never use `instanceof` on objects cached on `globalThis`.
  - **Test commands:**
    - Web unit tests from the repo root: `pnpm --dir <wt> exec vitest run apps/web/test/...`.
    - DB tests: `-c vitest.web.config.ts apps/web/test/<name>.web`.
    - e2e: `pnpm exec playwright test -c playwright.web.config.ts --project=phone <spec>`, after `pnpm build:web`.
    - Mutation e groups leave `.next` built from the last mutant: run `build:web` after.
- **Still true:**
  - Never end a reply on a status line without a tool call.
  - Foreground `sleep` chains are blocked: use bounded loops.
  - Never run prettier.
  - Patch scripts go in Write'd files run with `python -I` (leg 412 slipped once with a heredoc). Commit through `git commit -F`.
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
- 84h's native reviewers: the French and Spanish words of the buy page, the reminder mails, the lost-code mails and pages, and now the household confirmation mail (`REMIND_CONFIRM_WORDS`), are drafts.
- The two store tickets in `docs/store/payments-questions.md` (no answers yet).

## Carry-forward reminders for Omar
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including a mail provider and `CRON_SECRET`.
- **His LG:** Lablo 1.1.0 (`1c59297`) is installed with his data kept. Keep Developer Mode's "Remain Session" on.
- **Remaining:**
  1. 87f1's finish, then 87f2 to 87h (about 5 legs).
  2. Step 34 (his).
  3. The Samsung checks, when he says it's on.
  4. Steps 46 and 47.
  - The cap is 500.
- **No secret to rotate.**
