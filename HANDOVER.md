# Lablo IPTV: relay leg 412 opening prompt (written 2026-12-08 by leg 411)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-402:** the build-out is done (every step to 86 merged and ticked). **Decision 16** (a buyer's optional email) added **step 87** before step 34. Legs 403-410 did 87a1 to 87e2.
- **Leg 411 (2026-12-08):**
  - **87e2 merged:** PR #412 as `dca5491` (CI run 48152837010 had finished green while private: no rerun). Main's `ffmpeg packages` run green. Ticked in RELAY.md.
  - **The LG halves of steps 41 and 42 passed** (Omar's word of 2026-12-08: "lg tv is on when the relay want to finish its steps"). Results are under each step in RELAY.md, under RELAY line 28's bullet ("Done in leg 411"), and in docs/spikes/results.md "From the LG TV (2026-12-08, leg 411)". 41 and 42 stay **unticked**: the Samsung halves and the 8 h soak are open.
  - **Found:** the mock's live TS runs 3.2% slow on this PC, which caused every 9 s stall in the LG soak. The fix is written under step 42 ("Found by the soak"), to do before the next soak. It isn't a Lablo fault and doesn't block 87f1.
- **The repo is PRIVATE.** **Nothing deployed; no production migration.** DoD stages 3 and 4 are N/A until step 34.

## Read first (narrow: memory relay-leg-context-budget)
- **RELAY.md:**
  - lines 5000-5026: step 87's "Refine first against" and "Design". Line 5019 is the TV-store buyers' `mail-link`; line 5024 is "No mail provider until step 34".
  - line 5116: "For 87f".
  - lines 5147-5149: 87f1, 87f2 and 87g1.
  - Grep `87e1` and `87e2` for the "Refined by the code" names you build on: `server/mail-token.ts`, `lost-code.ts`, `reissue.ts`, `BUYER_MAIL_LIMITS`, `after()` in the route file.
- **Code:** `packages/protocol/src/licence.ts` (`tvFields`, `householdFields`, the household requests' schemas); `apps/web/src/server/licence.ts` (the household `auth` check the seat routes use); `apps/web/src/server/sale.ts` (`/buy?h=`); `apps/web/src/server/subscribe.ts` (83c's confirm-token pattern).
- **Memory:** iptv-web-backend-gotchas, iptv-legal-and-web-test-gotchas, iptv-zod-protocol-gotchas, iptv-buyer-email-decision.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty.
   - `log --oneline -5` shows this handover's commit (`docs: leg 412 handover…`), then `a98eb1d` (the LG soak), `0ec4ee7` (87e2 tick, the LG halves), `d873a21` (merge of origin/main), `dca5491` (PR #412's merge).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **87f1: household links (server and protocol).** `mailLinkRequestSchema` and its samples; `POST /v1/licence/mail-link` (the household's `auth` checked as the seat routes do; 503 without a mail provider, as 83c's); `POST /v1/buyer/remind` and `/v1/buyer/confirm`; `/buy?h=` takes `m`. Done when: standard done (unit and `.web` tests, typecheck, lint, the mutation script `artifacts/mutate87f1.py` with controls, rights-names, the secrets scan, PR, CI green, merge, tick).
3. **CI and the merge** (scripts in `C:/Users/Omarm/.claude/jobs/0622565a/tmp/`: `scan.sh <wt>`, `wait-runs.sh <run ids>`, `poll.sh`; copy them to your job tmp):
   1. Run the secrets scan. Then flip public, alone in its Bash call, and read the visibility in a bounded loop.
   2. Push, open the PR, wait about 20 s, confirm 11 checks.
   3. Wait for the run in the background.
   4. Merge with `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call. Then wait for main's `ffmpeg packages` run, found by the merge sha.
   5. Flip private, alone in its call.
   6. `git fetch`, then `git merge origin/main` (not `--ff-only`), tick, add a progress row, `git commit -F`, then push while private.
   - **Before you rerun anything, read the run:** a PR run's jobs finish green even after the repo goes private (leg 411).
4. **The LG** stays on Omar's word while it answers (`pnpm --dir "<wt>/tools/device" exec ares-device --system-info --device tv`). Its open items all need something first:
   - the 8 h soak needs the mock's pacing fix;
   - holding LEFT, and a large guide (a bigger source);
   - the TV's own network cut needs a person.
   None of these comes before 87f1. Don't reinstall Omar's app: leg 411 installed `1c59297`'s store build 1.1.0, and Lablo is closed on the TV.

## Verified vs not
- **Verified (leg 411):**
  - 87e2 merged on green CI (8 passed, 3 skipped by the path filter); main's `ffmpeg packages` green; rights-names passes; the secrets scan is clean.
  - **On the LG:**
    - **Update in place:** `e385b69` → `1c59297`, data kept (the profile's hash the same).
    - **Cold start:** resume-frame median 2.30 s (2.06-2.46), start-paint 906 ms.
    - **The guide two days back:** 58 presses, median 13 ms, max 53.
    - **Catch-up:** "Aired at" right after FF and RIGHT; the end card from a real archive.
    - **Network drop:** a 34 s provider drop recovered 0.2 s after the mock came back.
    - **Soak (60 min):** no page restart; heap after GC 2.22 → 2.25 MB.
    - The mock's 3.2% pacing deficit, measured on a second mock (port 8081).
- **Not verified:**
  - the Samsung halves of 41 and 42 (Samsung not seen today);
  - the LG's 8 h soak, holding LEFT, a large guide, the TV's own network cut;
  - Vercel's cron and `after()` (step 34); Paymentwall with `email` (never call their API).
- **Migrations:** `20261208120000_buyer_mail` has run only on local and CI test databases. Production gets it at step 34, with Omar's word.

## Gotchas
- **From leg 411:**
  - **The mock's live TS is ~3.2% slow on Windows.** `FileMedia.liveTs` and `PlaceholderMedia` push one chunk per `setInterval` tick with no clock correction. On the LG that gives a 9.2-9.6 s `waiting`→`playing` every ~5 min. Don't call that an app stall (memory iptv-tv-soak-method).
  - **LG tools are in `artifacts/411-tools/`:** `data.js` (a stored-data fingerprint), `cold.sh`, `presstime.js` and `pressread.js` (key → first changed frame). Memory iptv-lg-tv-devmode, "Leg 411".
  - **A PR run outlives the private flip:** read `gh run view` before flipping public to rerun.
  - **Two slips this leg:** a `cd /d` inside a Bash call (the cwd reset), and an inline heredoc python patch. Keep patch scripts in Write'd files, absolute paths, `git -C`, `pnpm --dir`.
- **From leg 410:**
  - **Every site page is `noindex, nofollow` from the root layout** (`app/layout.tsx`); only `/` opts in.
  - **React's static markup keeps `autoComplete`, `inputMode`, `maxLength` in camelCase:** read them with `input.attrs` + `toMatchObject`.
  - **A view after a click can't be drawn in VNode tests:** split a stateless `…Body` from the hook shell, or check it in e2e.
  - **`expect(await locator.getAttribute())` on a missing element waits the whole 30 s:** use `await expect(locator).toHaveAttribute(…)`.
  - **e2e mails:** `/dev/mail?to=` lists every mail to the address: pick one by its content, not by index.
- **From leg 409:**
  - A hand-made `Licence` with a `tvIdHash` needs that TV's `Trial` row (FK).
  - A double-press test holds the order row (`SELECT … FOR UPDATE` on a second pg client) and waits for two lock waiters.
- **From legs 403-408:**
  - Any sweep of `BuyerMail` rows keeps a row whose `sealedCode` is still set.
  - e2e seeds of `timestamp(3)` columns: UTC ISO text cast `$1::timestamp`.
  - Never import a server module that pulls in `db.ts` into an e2e spec (only `mail-token.ts`).
  - remind.spec's cron tests are serial (a cron call acts on the whole e2e database).
  - `after()` goes in the route file only.
  - Never `instanceof` on `globalThis`-cached objects across a page and a route.
  - **Running tests:**
    - Web unit tests from the repo root: `pnpm --dir <wt> exec vitest run apps/web/test/...`.
    - DB tests: `-c vitest.web.config.ts apps/web/test/<name>.web`.
    - e2e: `pnpm exec playwright test -c playwright.web.config.ts --project=phone <spec>` after `pnpm build:web`.
    - Mutation e groups leave `.next` from the last mutant: run `build:web` after.
- **Still true:**
  - Never end a reply on a status line without a tool call; waiting for a background notice is fine.
  - Foreground `sleep N; cmd` chains are blocked; bounded loops with a short `sleep` inside work.
  - Never run prettier.
  - Patch scripts go in Write'd files run with `python -I`; commits go through `git commit -F`.
  - French: U+00A0 before `:`, U+202F before `?`; build them with `chr()`/`String.fromCharCode`.
  - Publish-safe: TEST-NET addresses, example.com, no rights-holder names (run `test/rights-names.test.ts` after `git add`).
  - Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Heavy runs one at a time; never edit sources while a mutation or e2e run is going; never restart a reaped background command.
- **Known CI flakes:**
  - XX:59 text-fit and reminders; relay load counts;
  - player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161.
  - Wait for the whole run, then `gh run rerun <run> --failed` once.

## Working rules
- **Git:**
  - Never call EnterWorktree. Work in the worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - The main checkout's `.wrangler/` is not ours.
  - Scoped `git add`, then `git diff --cached --name-only`.
  - The merge and each visibility flip run alone in their Bash call. **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
- **Production:** nothing before step 34.
- **TV:**
  - The LG while it answers (Omar 2026-12-08), muted after every launch.
  - The Samsung stays set aside until he says it's on.
  - Never ask Omar to act at a TV.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md):
- §1's no-ID question; §2's calls; §3's counsel (87h adds the buyer-email items); §4's "Remain Session"; §5's 50 live rooms.
- §6's step-34 items: the migrations (including `buyer_mail`), the mail provider (needed for purchases too), `CRON_SECRET` with the Cron Jobs page check. §6's LG line now reads: the 8 h soak after the pacing fix, and the TV's own network cut.
- 84h's native reviewers: the French and Spanish words of the buy page, the reminder mails, the lost-code mails and the lost-code pages are drafts.
- The two store tickets in `docs/store/payments-questions.md` (no answers yet).

## Carry-forward reminders for Omar
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including a mail provider and `CRON_SECRET`.
- **His LG:** Lablo 1.1.0 (`1c59297`) is installed with his data kept. Keep Developer Mode's "Remain Session" on.
- **Remaining:**
  1. 87f1 to 87h (about 5 legs).
  2. Step 34 (his).
  3. The Samsung checks, when he says it's on.
  4. Steps 46 and 47.
  - The cap is 500.
- **No secret to rotate.**
