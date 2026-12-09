# Lablo IPTV: relay leg 418 opening prompt (written 2026-12-09 by leg 417)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-402:** the build-out is done (every step to 86 merged and ticked). **Decision 16** (a buyer's optional email) added **step 87** before step 34. Legs 403-416 did 87a1 to 87g1 and most of 87g2.
- **Leg 417 (2026-12-09):**
  - **87g2 done:** PR #416 merged as `8a8545c` (11/11 checks on the first run). The mutation run (`artifacts/mutate87g2.py`, local) found a bug, fixed in `9943d39`: the mail screen's buttons didn't follow the phase under another screen. Tick `6bb4ab5`.
  - **87h part 1** (`fc8d09e`, RELAY note `6585a25`). Changed: the TV's `licence.about` now says "with no account" (x4); the store listings (x4) and the two store docs mention the optional email; omar-checklist §1, §3 and §6 have the buyer-email items.
  - **Pushed to `relay/iptv-20261101-214120` while private. No PR is open;** one PR for all of 87h at the end.
- **The repo is PRIVATE.** **Nothing is deployed and no production migration has run.** DoD stages 3 and 4 stay N/A until step 34.

## Read first (narrow: memory relay-leg-context-budget)
- **RELAY.md under 87h:** grep `Leg 417 (2026-12-09): part 1 done` and read that block (about 9 lines: what is done, then "Left, in order"), plus the 87h list just above it (from `- [ ] 87h.`, about 8 lines). Read nothing else of RELAY.md.
- **For part 2 (the legal texts):**
  - `packages/protocol/src/legal-en.ts` (222 lines): "Buying a licence" at ~47, "In short" at ~104, "Your purchases" at ~174, "Your rights, contact" at ~188-191.
  - Its twins `legal-ar.ts`, `legal-fr.ts`, `legal-es.ts` (222-229 lines each), the same sections only.
  - `packages/protocol/src/legal-common.ts`: `LEGAL_FACTS` at line 72, and its type.
  - The tests that break on purpose: `packages/protocol/src/legal.test.ts` (counts, indexes, phrases, facts), `apps/tv/src/settings/about-page.test.ts` (privacy 13 → 14), `apps/web/test/legal-page.test.ts`, `tools/build/src/legal-gate.test.ts` (the release gate's placeholders).
  - The server constants that `LEGAL_FACTS.buyerMail` must match:
    - `BUYER_UNUSED_KEPT_MS` (365 d) in `apps/web/src/server/buyer-mail.ts:281`;
    - `BUYER_ENDED_KEPT_MS` (30 d) in `apps/web/src/server/reminders.ts:46`;
    - the lost-code link's 60 minutes (grep `lost-code.ts`);
    - the 7 days of code-mail tries (`buyer-mail.ts:287`).
- **Memory:** iptv-legal-and-web-test-gotchas (sections pinned by position, terms 10 and privacy 13; legal-common and the release gate), iptv-text-fit-check, iptv-css-pipeline-gotchas (French NBSP), iptv-web-backend-gotchas.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty.
   - `log --oneline -5` shows this handover's commit (`docs: leg 418 handover…`), then `6585a25`, `fc8d09e`, `6bb4ab5` and `8a8545c` (PR #416's merge).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **87h part 2, legal x4:**
   - Privacy gets a new section, "Emails about your purchase", after "Your purchases" (13 → 14). Update "In short" ("no name or card; an email only if you give one"). "Your rights" no longer says "no readable data": say how to delete an address (a stop link in every mail).
   - Add `LEGAL_FACTS.buyerMail`: `remindDays` [30, 7], `keptAfterEndDays` 30, `lostLinkMinutes` 60, `codeRetryDays` 7, `unusedKeptDays` 365. Pin them against the server constants in a web test if packages allow it.
   - Terms' "Buying a licence" names the optional email and the gift tick.
   - Fix the tests that break on purpose. Run text fit for the web legal pages and the TV About pages, x4.
   - Use the retention facts as written in omar-checklist §3's new "A buyer's optional email" item: they were checked against the code in leg 417.
3. **87h part 3, the docs:**
   - ADR-019 amends ADR-016 (lines 32, 269-273, 335-354).
   - PLAN-2 §2 and §6.13.
   - architecture.md's "Built in step 87x".
   - runbooks `web.md`: the cron, `CRON_SECRET`, and never rotate `LABLO_MAIL_SECRET` (it signs every stop link and seals the kept codes).
   - runbooks `licence.md`: the self-service lost code, `forget-email`, case 6's deletion.
   - "Press these keys", only if those docs want it: Settings › Licence › RIGHT ×3 › OK, on a TV with a pass on a code.
4. **The Done-when flow on local servers** (RELAY.md 87h's last bullet: buy with an email → pingback → code mail; gift → no reminder; cron 23 days before → one 30-day mail; lost code; the TV QR → confirm → a reminder; the stop link). Then the full unit suite, `pnpm typecheck`, `pnpm lint`, rights-names after `git add`.
5. **The PR for all of 87h** (see "CI and the merge"), then the merge, then `git merge origin/main`, the tick and a progress row. After 87h: step 34 is Omar's (the checklist), and steps 46 and 47 follow.
6. **CI and the merge.** The scripts are in `C:/Users/Omarm/.claude/jobs/59e72ef9/tmp/`: `scan.sh <wt>`, `poll9.sh <pr> 11 9` (bounded, about 9 min a call, exit 2 while pending) and `wait-runs.sh`. Copy them to your job's tmp folder.
   1. Run the scan. 216.127.71.12 is Paymentwall's public pingback range; existing tests use it too.
   2. Flip the repo public, alone in its Bash call, then read the visibility in a bounded loop.
   3. Push, open the PR, and confirm 11 checks.
   4. Poll with `poll9.sh` until green. CI took about 21 min in leg 417, with e2e 3/3 the longest.
   5. Merge with `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
   6. Check main's `ffmpeg packages` run.
   7. Flip the repo private, alone in its call.
   8. Fetch and merge origin/main. Then tick, add the row, commit with `git commit -F`, and push while private.

## Verified vs not
- **Verified in leg 417:**
  - 87g2: mutation u 59/59 and e 3/3; the full unit suite (545 files, 20,675 tests); typecheck; lint; rights-names; CI 11/11.
  - Budgets (Tizen): main.js 481.2 of 500 KB, licence.js 68.7 of 200.
  - 87h part 1: licence, i18n and lazy unit (9,275 tests); store-listings; e2e licence-household plus text-fit, 10/10.
- **Budgets (Tizen, leg 417):** main.js 481.2 of 500 KB (webOS 469.1), licence.js 68.7 of 200, licence worker 121.2 of 150, query worker 146.0 of 150, sync worker 153.0 of 160, settings.js 173.8 of 200.
- **Not verified, as before:**
  - the Samsung halves of 41 and 42; the LG's 8 h soak; holding LEFT; a large guide; the TV's own network cut;
  - Vercel's cron and `after()` (step 34); Paymentwall with `email` (never call their API);
  - the buy QR's `&m=` and the reminders screen on a real TV: TV checks wait until the build-out is done.
- **Migrations:** none in 87g or 87h so far. `20261208120000_buyer_mail` has run only on local and CI test databases. Production gets it at step 34, with Omar's word (the checklist's §6 now lists it with its seven CHECKs).

## Decisions taken (don't re-argue)
- **Leg 417:**
  - **The mail screen updates its buttons whenever it is open** (under another screen too), as phone.ts does. It has no focus call: every phase change starts on the first button.
  - **TV wording:** "with no account" / « sans créer de compte » / "sin crear una cuenta" / «دون إنشاء حساب».
    - Not «بلا حساب», which in Arabic also reads as "without limit".
  - **Listings:** "joined with a Lablo code, no account needed" (×4). "No ads and no sign-up" stays: an optional email isn't a sign-up.
  - **87h goes as one PR**, after parts 2 and 3.
- **Leg 416:**
  - No typed address beside the reminders QR.
  - The row sits after Your TVs (a seat with the code kept here, `licensed`, `ends !== null`), and needs the host's `mailLink` and `base`.
  - A new link after 100 min.
  - Three trouble lines: `code`, `network`, `unavailable`. "Try again" reuses `loading.retry`.
  - The Spanish button is "Avisos por correo electrónico".
- **Leg 415:** the buy QR asks the mail link at every showing; any failure gives the plain link; a 503 is `status`; step 34's API base must be 51 characters or fewer.
- **Legs 412-414:** see RELAY.md 87f/87g (the buy box before the offers, `/remind` with no form where the server can't mail, dead links 404).

## Gotchas
- **From leg 417:**
  - **A screen's `show()` must update its zones whenever it is open.** The navigator's `update` and `focus` work on any open screen and ignore a closed one: focus only on top.
  - **`licence-lock.ts`' `cover` pops every screen with `nav.pop()`.** That sends no BACK, so a screen's `stop()` doesn't run: late-answer guards need `screen.open`, and unit tests reach them with a bare `nav.pop()`.
  - **The 87g2 mutation runner imports `mutate87g1`.** A three-file TV unit group takes about 2 s a mutant, so the whole group fits one foreground call.
  - **`LABLO_MAIL_SECRET`, `LABLO_SITE_ORIGIN` and `CRON_SECRET`** are the only mail env names the web app reads. The runbooks don't name them yet; part 3 adds them.
- **From leg 416:**
  - Buttons cap at 640 px (measure with `artifacts/84f-tools/measure.mjs` at 35 px bold).
  - `page.route` answers worker fetches in the text-fit walk.
  - **A pass on a code without the phone:**
    1. "Make a Lablo code".
    2. The Paymentwall pingback: `uid` = the household id's hex, `LABLO_PASS_1Y`, `REVENUE_PAYMENT: '19.99'`.
    3. `unroute(CHECK)`, then "Check now".
  - A new Licence row shifts the `licence/actions/N` walks.
  - licence-mail-api uses the front blocks `10.237.x.y`; 238-254 are taken.
- **From leg 415:**
  - A worker fetch the stand-in answers 404 logs no `trackErrors` error.
  - Root e2e specs run against the real API under `-c playwright.web.config.ts --project=tv` and need a fresh `pnpm build:web`. There has been no web change since leg 416's build; part 2's legal pages are a web change.
- **From legs 403-414:**
  - `ref.focus()` right after a `setState` does nothing.
  - In e2e, mail links use the request origin.
  - `/dev/mail?to=` lists every mail to that address.
  - Never import a server module that pulls in `db.ts` into an e2e spec.
  - `artifacts/` is gitignored.
  - Build French NBSP with `chr(0xA0)` in Python patches.
  - remind.spec's cron tests are serial.
  - A PR run outlives the private flip.
  - **Test commands:**
    - TV unit: `pnpm --dir <wt> exec vitest run apps/tv/src/...`.
    - Web unit: `pnpm --dir <wt> exec vitest run apps/web/test/...`.
    - DB: `pnpm test:web <name>.web`.
    - TV e2e (stand-in): `pnpm exec playwright test --project=chromium e2e/<spec>`.
    - Phone e2e: `-c playwright.web.config.ts --project=phone`.
- **Still true:**
  - Never end a reply on a status line without a tool call.
  - Foreground `sleep` chains are blocked (a `sleep` inside a script file is fine).
  - Never run prettier.
  - Commit through `git commit -F`. Patch scripts go in `python -I -X utf8 -` heredocs, with `newline=''`.
  - French: U+00A0 before `:`, U+202F before `?`.
  - Keep the repo publish-safe: TEST-NET addresses, example.com, no rights-holder names.
  - Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Run heavy commands one at a time. Never edit sources while a mutation, e2e or full unit run is going.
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
  - Don't push while a PR from this branch is open.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
- **Production:** nothing before step 34.
- **TVs:**
  - The LG only while it answers, muted after every launch.
  - The Samsung stays set aside until Omar says it's on.
  - Never ask Omar to act at a TV.

## Open decisions and gates
All of these are in [docs/omar-checklist.md](docs/omar-checklist.md):
- §1's no-ID question and step 34's accounts and keys, now with the mail names and the 51-character domain.
- §2's calls.
- §3's counsel, now with "A buyer's optional email": transactional or not, the address to Paymentwall, the gift tick, retention.
- §4's "Remain Session". §5's 50 live rooms.
- §6's step-34 items: `buyer_mail` with its CHECKs, the mail provider, `CRON_SECRET` and the Cron Jobs check, the 51-character base, the buyer's mails from a real mail app.
- 84h's native reviewers: the French and Spanish drafts, now also `licence.about`'s new wording and the listings' new line.
- The two store tickets in `docs/store/payments-questions.md`. Q6 now names the optional email: if Omar already sent the tickets, the sent text is older.

## Carry-forward reminders for Omar
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec): a mail provider, `LABLO_MAIL_SECRET`, `CRON_SECRET` and a short API domain.
- **His LG:** Lablo 1.1.0 (`1c59297`) is installed with his data kept. Keep Developer Mode's "Remain Session" on.
- **Remaining:**
  1. 87h parts 2 and 3, and its PR (about 1.5 legs).
  2. Step 34 (his).
  3. The Samsung checks, when he says it's on.
  4. Steps 46 and 47.
  - The cap is 500.
- **No secret to rotate.**
