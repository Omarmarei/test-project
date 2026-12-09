# Lablo IPTV: relay leg 419 opening prompt (written 2026-12-09 by leg 418)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-402:** the build-out is done (every step to 86 merged and ticked). **Decision 16** (a buyer's optional email) added **step 87** before step 34. Legs 403-417 did 87a1 to 87g2 and 87h part 1.
- **Leg 418 (2026-12-09), 87h parts 2 and 3a, stopped at the context check:**
  - **Part 2** (`1d8c0e6`): the legal texts x4. Privacy has **two** new sections after "Your purchases" (13 → **15**): "Emails about your purchase" (index 11) and "How long we keep an email" (12). "In short" and "Your purchases" now say "no name or card, and an email only if you give one". "Your rights" says the stop link deletes an address. The terms' "Buying a licence" has a third paragraph (the optional email, the gift tick). New `BUYER_MAIL_FACTS` = `LEGAL_FACTS.buyerMail`, pinned to the server's constants in `apps/web/test/legal-page.test.ts`. `LEGAL_UPDATED` is 2026-12-09.
  - **Part 3a** (`fcc6c68`): the new `docs/adr/ADR-019-buyer-email.md`, ADR-016's five amended spots, and the ADR index.
  - The RELAY note and progress row are in `b785309`. Everything is **pushed to `relay/iptv-20261101-214120` while private. No PR is open;** all of 87h goes in one PR at the end.
- **The repo is PRIVATE.** **Nothing is deployed and no production migration has run.** DoD stages 3 and 4 stay N/A until step 34.

## Read first (narrow: memory relay-leg-context-budget)
- **RELAY.md under 87h:** grep `Leg 418 (2026-12-09): part 2 done` and read that block (about 7 lines, ending "Left, in order"). Also read 87h's "Done when" bullet: grep `the whole flow on local servers` (1 line). Read nothing else of RELAY.md.
- **`docs/adr/ADR-019-buyer-email.md`** (about 110 lines): every fact part 3b copies, with the file names.
- **For part 3b, only these spots:**
  - **`docs/PLAN-2.md`:**
    - §2 decision 7 at lines ~44-48: the "Superseded for email" bullet says "Step 87h rewrites this section".
    - §6.13 at ~424-432.
  - **`docs/architecture.md`:**
    - "Built in step 83c1"/"83c2" at ~2932-2945: the new "Built in step 87" block goes after them.
    - §3.2's retention line at ~2328.
  - **`docs/runbooks/web.md` and `docs/runbooks/licence.md`:** grep `email`, `mail`, `Reissues`, `case 6`, `Subscriber`.
- **Memory:**
  - iptv-legal-and-web-test-gotchas, its "Leg 418" block;
  - iptv-web-backend-gotchas (the e2e:web servers, `/dev/mail`);
  - gh-pr-checks-watch-race;
  - iptv-repo-public-lablo.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty.
   - `log --oneline -5` shows this handover's commit (`docs: leg 419 handover…`), then `b785309`, `fcc6c68`, `1d8c0e6` and `5c358ee`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **87h part 3b, the docs.** Copy the facts from ADR-019 and link it; don't restate them all.
   - **PLAN-2 §2 decision 7:** rewrite it as decision 16 says: still a Lablo code and no account, plus a buyer's optional email for mails about a purchase. Link ADR-019. Drop "Step 87h rewrites this section".
   - **PLAN-2 §6.13:** add the buyer's email beside the opt-in.
     - `Subscriber` is no longer the only email table: `BuyerMail` is the other.
     - The guard test allows exactly those two.
   - **architecture.md:**
     - Add "Built in step 87: a buyer's email" after 83c2, about 8 bullets that point to ADR-019.
     - Add the buyer rows' retention to §3.2's line.
   - **runbooks `web.md`:**
     - the cron `GET /v1/cron/daily` at 06:00 UTC (`apps/web/vercel.json`) and `CRON_SECRET`;
     - `LABLO_MAIL_SECRET`: **never rotate it**, because it signs every stop and confirm link and seals the codes waiting for their mail;
     - `LABLO_SITE_ORIGIN`;
     - 503 until step 34.
   - **runbooks `licence.md`:**
     - the self-service "Lost your code?" (fewer reissues);
     - `pnpm licence forget-email [--yes]` (the address is asked at a prompt and never printed);
     - case 6's deletion.
   - "Press these keys" only if those docs want it: Settings › Licence › RIGHT ×3 › OK, on a TV with a pass on a code.
   - Run rights-names after `git add`, then commit.
3. **The Done-when flow on local servers**, as in 87h's last bullet:
   - buy with an email → pingback → the code mail holds the page's code;
   - a gift → no reminder;
   - the cron 23 days before a redeemed pass ends → one 30-day mail;
   - lost code on an unused code → one new code, the old one closed;
   - the TV QR → confirm → a reminder;
   - the stop link deletes every row of that address.

   Most of these already exist as e2e:web specs (buy.spec, remind.spec, lost specs, licence-website-api). Run those against a fresh `pnpm build:web`, and say which bullet each covers. Then run the full unit suite, `pnpm typecheck`, `pnpm lint`, and rights-names.
4. **The PR for all of 87h** (see "CI and the merge" below), then the merge, then `git merge origin/main`, the tick of 87h **and of step 87 itself**, and a progress row. After 87: step 34 is Omar's (the checklist), and steps 46 and 47 follow.
5. **CI and the merge.** The scripts are in `C:/Users/Omarm/.claude/jobs/59e72ef9/tmp/`: `scan.sh <wt>`, `poll9.sh <pr> 11 9` (bounded, about 9 min a call, exit 2 while pending) and `wait-runs.sh`. Copy them to your job's tmp folder.
   1. Run the scan. 216.127.71.12 is Paymentwall's public pingback range; existing tests use it too.
   2. Flip the repo public, alone in its Bash call, then read the visibility in a bounded loop.
   3. Push, open the PR, and confirm 11 checks.
   4. Poll with `poll9.sh` until green. CI took about 21 min in leg 417.
   5. Merge with `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
   6. Check main's `ffmpeg packages` run.
   7. Flip the repo private, alone in its call.
   8. Fetch and merge origin/main. Then tick, add the row, commit with `git commit -F`, and push while private.

## Verified vs not
- **Verified in leg 418 (part 2):**
  - unit: legal (21), about-page, legal-page (with the new pin tests), legal-gate, home;
  - `build:tv` budgets, Tizen: main.js 481.2 of 500 KB (webOS 469.1), en-settings.js 39.7, ar.js 104.9, fr.js 85.6, es.js 83.2, settings.js 173.9 of 200, query worker 146.0 of 150, sync worker 153.0 of 160;
  - e2e `about.spec.ts` 5/5: every page of both documents is inside the safe area in en, ar, en-XA, fr and es;
  - e2e:web `legal.spec.ts` 13/13 after `build:web`;
  - `pnpm typecheck`, `pnpm lint`, rights-names.
- **Not run in leg 418:** the full unit suite (leg 417's last run: 545 files, 20,675 tests); CI.
- **Not verified, as before:**
  - the Samsung halves of 41 and 42; the LG's 8 h soak; holding LEFT; a large guide; the TV's own network cut;
  - Vercel's cron and `after()` (step 34); Paymentwall with `email` (never call their API);
  - the buy QR's `&m=` and the reminders screen on a real TV: TV checks wait until the build-out is done.
- **Migrations:** none in 87h. `20261208120000_buyer_mail` has run only on local and CI test databases. Production gets it at step 34, with Omar's word.

## Decisions taken (don't re-argue)
- **Leg 418:**
  - **Privacy has two new sections, not one.** One section with every fact ran 700 characters in French, over the 620 bound. Section 11 says what is kept and why; section 12 says how long, the stop link and the lost-code link.
  - **The terms' third paragraph is short:** "On our website an email is optional: it gets your code, and a reminder before a pass ends unless you tick "It's a gift"." The privacy text has the rest.
  - **The privacy text tells Paymentwall:** an address given when buying goes to Paymentwall for its own receipt. It also says the code is kept encrypted only until its mail goes.
  - **The pins live in apps/web's test,** not packages/protocol, because legal-common.ts imports nothing. Web unit tests may import server modules.
  - **French quotes "Lost your code?" as the site does:** «${NB}Code perdu${NNB}?${NB}», with `NNB` (U+202F) and `LOST` as constants in legal-fr.ts.
- **Leg 417:**
  - TV wording: "with no account" ×4.
  - Listings: "joined with a Lablo code, no account needed".
  - 87h goes as one PR.
  - The mail screen updates its buttons whenever it is open.
- **Legs 412-416:** see RELAY.md 87f/87g.

## Gotchas
- **From leg 418:**
  - The 620-character section bound is per section, all paragraphs joined. French runs about 20% over English and Spanish about 15%. To measure, a tsx script must be an `.mts` file (as `.ts`, top-level await fails). Leg 418's script is `C:/Users/Omarm/.claude/jobs/9254a772/tmp/lens.mts <legal.ts path> [min]`.
  - Adding a privacy section shifts these: about-page.test.ts's page count (`10 : 15`) and its Next/Previous walk (`n <= 14`, then 14 and 13); legal.test.ts' `sections[14]` for "Your rights". Terms still have 10 sections.
  - The "writes from facts" test feeds stand-in numbers. buyerMail's are 47, 53, 59, 61, 67 and 71. A new fact needs a number that no text holds by itself.
  - The RELAY context check came at about 270k this leg: the threshold is lower than the old 300k.
- **From leg 417:**
  - A screen's `show()` must update its zones whenever it is open.
  - `licence-lock.ts`' `cover` pops screens with `nav.pop()`, so `stop()` doesn't run.
  - `LABLO_MAIL_SECRET`, `LABLO_SITE_ORIGIN` and `CRON_SECRET` are the only mail env names the web app reads.
- **From legs 403-416:**
  - Buttons cap at 640 px.
  - `page.route` answers worker fetches.
  - A pass on a code without the phone: "Make a Lablo code", then a Paymentwall pingback with `uid` set to the household id's hex.
  - Root e2e specs run under `-c playwright.web.config.ts --project=tv` and need a fresh `pnpm build:web`.
  - `/dev/mail?to=` lists the mails sent to that address.
  - Never import a server module that pulls in `db.ts` into an e2e spec.
  - `artifacts/` is gitignored.
  - remind.spec's cron tests are serial.
  - A PR run outlives the private flip.
  - **Test commands:**
    - TV unit: `pnpm --dir <wt> exec vitest run apps/tv/src/...`.
    - Web unit: `… vitest run apps/web/test/...`.
    - DB: `pnpm test:web <name>.web`.
    - TV e2e: `pnpm exec playwright test --project=chromium e2e/<spec>`.
    - Web e2e: `-c playwright.web.config.ts <spec>`.
- **Still true:**
  - Never end a reply on a status line without a tool call.
  - Foreground `sleep` chains are blocked.
  - Never run prettier.
  - Commit through `git commit -F`.
  - Edit with the Edit or Write tools. In legal-fr.ts, write French NBSP as `${NB}`; a raw one is refused.
  - French: U+00A0 before `:`, U+202F before `?`.
  - Keep the repo publish-safe: TEST-NET addresses, example.com, no rights-holder names.
  - Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Run heavy commands one at a time. Never edit sources while e2e or a full unit run is going.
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
- §1's no-ID question and step 34's accounts and keys: the mail names and the 51-character domain.
- §2's calls.
- §3's counsel: "A buyer's optional email" (transactional or not, the address to Paymentwall, the gift tick, retention). The privacy draft now says all of it.
- §4's "Remain Session". §5's 50 live rooms.
- §6's step-34 items: `buyer_mail` with its CHECKs, the mail provider, `CRON_SECRET` and the Cron Jobs check, the 51-character base, the buyer's mails from a real mail app.
- 84h's native reviewers: the French and Spanish drafts, `licence.about`'s new wording, the listings' new line, and now the privacy text's two new sections and the terms' new paragraph.
- The two store tickets in `docs/store/payments-questions.md`.

## Carry-forward reminders for Omar
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec): a mail provider, `LABLO_MAIL_SECRET`, `CRON_SECRET` and a short API domain.
- **His LG:** Lablo 1.1.0 (`1c59297`) is installed with his data kept. Keep Developer Mode's "Remain Session" on.
- **Remaining:**
  1. 87h part 3b, the local flow and the PR (about 1 leg).
  2. Step 34 (his).
  3. The Samsung checks, when he says it's on.
  4. Steps 46 and 47.
  - The cap is 500.
- **No secret to rotate.**
