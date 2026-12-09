# Lablo IPTV: relay leg 420 opening prompt (written 2026-12-09 by leg 419)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Planning session, 2026-12-09 afternoon: read this before leg 420's line.**
  - Omar made **decision 17** (RELAY.md): the domain is lablo.net, and mail goes through Resend's free plan from `mail.lablo.net`. He set up the account and the domain himself; its records are verified live.
  - A new **step 88** (RELAY.md phase 21) is now item 2 of "Then, in order", before step 34: the Resend sender (88a), then the day's count and the warning at 80 (88b). It is code only.
  - **The next leg starts 88a.** Leg 420's needs-you is answered by this: build step 88 first, then ask about step 34's accounts.
- **Leg 420 (2026-12-09):** item (a) below is done: step 42's mock fix is merged (`0dd14f4`, PR #418, merge `add183c`; RELAY.md step 42's "Fixed in leg 420"). The LG didn't answer at 05:02 (no TV on 192.168.1.0/24), so the leg ended as **needs-you**: step 34's accounts and keys, or pause the run. The rest of this file is leg 419's handover; item (b) still waits for the LG.
- **Legs 1-402:** the build-out is done (every step to 86 merged and ticked).
- **Legs 403-419: step 87 (decision 16, a buyer's optional email) is done and ticked.** Its last PR, #417 (all of 87h), merged as `6dfcb2b` on 11/11 green checks at the first run. main's `ffmpeg packages` run is green.
- **Leg 419 (2026-12-09):**
  - **87h part 3b** (`2357c27`):
    - PLAN-2 §2 decision 7 and §6.13;
    - architecture.md's "Built in step 87" and §3.2's retention;
    - runbooks web.md (the mail env, never rotate `LABLO_MAIL_SECRET`, `CRON_SECRET`, a new "A buyer's email" section) and licence.md (`forget-email`, the self-service lost code, support cases 8 and 9);
    - omar-checklist §6's real-TV line ("Get reminders by email": Settings › Licence › RIGHT ×3 › OK).
  - **The reminder e2e** (`apps/web/e2e/remind.spec.ts:218`) now covers 87h's Done-when on local servers. It runs on a TV in a household with its own confirmed rows (the same address: one mail; another address: its own), plus a gift ending the same day (no mail).
  - **Ticks** (`c2e9029`): 87h and step 87, with the progress row.
  - **The plan's next order** (`c07108a`): RELAY.md "Then, in order", item 2's leg-419 note.
- **The branch** `relay/iptv-20261101-214120` holds `c2e9029`, `c07108a` and this handover's commit, which main doesn't have yet. They are pushed while private and ride the next PR. **No PR is open.**
- **The repo is PRIVATE.** **Nothing is deployed and no production migration has run.** DoD stages 3 and 4 stay N/A until step 34.

## What this leg does
**Step 34 still waits for Omar's word** that the accounts and keys are ready, so legs skip it. RELAY.md's "Then, in order" (grep `Leg 419 (2026-12-09): step 34 still waits`) lists the work a leg can do alone meanwhile:
1. **(a) Step 42's mock fix** (code only, no TV, one PR):
   - Pace `FileMedia.liveTs` from the clock: each tick sends the chunks due since the stream's start, so late Windows timers no longer slow the stream. The code is at `apps/mock-provider/src/file-media.ts:128-170`, with its `now` option at :89 and :102.
   - Do the same for `PlaceholderMedia`'s live loop (`apps/mock-provider/src/media.ts:70-110`, `liveIntervalMs`).
   - Add a unit test whose fake ticks come late, in `apps/mock-provider/test/file-media.test.ts`. Its existing live tests are at :106 and :116; also check `lab-media.test.ts`.
   - **Why:** leg 411 measured 120.06 s of wall time bringing 122.2 s of video where 126 s was due. That is the mock's live TS running 3.2% slow, which makes the TV rebuffer about 9 s every ~5 min. It is not a Lablo fault.
   - Read RELAY.md step 42's LG block: grep `Found by the soak: the mock's live TS runs 3.2% slow` (1 long line).
2. **(b) The LG's open parts of 41 and 42**, only while the LG answers (Omar 2026-12-08 22:25: "lg tv is on when the relay want to finish its steps"):
   - holding LEFT;
   - a large guide;
   - then the 8 h soak on the fixed mock.
   - Check the LG first: `pnpm --dir "<wt>/tools/device" exec ares-device --system-info --device tv` (memory iptv-lg-tv-devmode; rescan if it times out). The TV's own network cut can't be done from the PC, so it stays open.
3. **When neither is left, or the LG doesn't answer after (a):** end the leg as **needs-you**. Ask: 1. step 34's accounts and keys are ready (docs/omar-checklist.md §1/§6), or 2. pause the run. The Samsung stays set aside until Omar says it's on.

## Read first (narrow: memory relay-leg-context-budget)
- **RELAY.md**, only:
  - the leg-419 note above (grep `step 34 still waits`);
  - step 42's lines (grep `^- \[ \] 42\.` and read about 10 lines).
- **For (a):** the two source files' live parts and `file-media.test.ts` (179 lines).
- **Memory:**
  - iptv-mock-provider-gotchas;
  - mutation-script-windows (if you run a mutation);
  - gh-pr-checks-watch-race;
  - iptv-repo-public-lablo;
  - for (b): iptv-lg-tv-devmode, iptv-tv-soak-method, iptv-tv-autonomous-muted.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty.
   - `log --oneline -4` shows this handover's commit (`docs: leg 420 handover…`), then `c07108a`, `c2e9029` and `6dfcb2b`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **(a)** Write the test first and confirm it fails on today's code for the right reason (late ticks lose video). Then make the fix. Then run:
   - the mock's unit tests;
   - the full unit suite;
   - `pnpm typecheck`, `pnpm lint`, and rights-names (after `git add`).
3. **The PR, as in "CI and the merge" below:** merge it, then `git merge origin/main`. Write the result under step 42 (dated), add a progress row, and commit with `git commit -F`.
4. **(b)** if the LG answers, else go to item 3 of "What this leg does".

## CI and the merge
The scripts are in `C:/Users/Omarm/.claude/jobs/cd986062/tmp/`: `scan.sh <wt>`, `poll9.sh <pr> 11 9` (bounded, about 9 min a call, exit 2 while pending) and `wait-runs.sh <run ids>`. Copy them to your job's tmp folder.
1. Run the scan. 216.127.71.12 is Paymentwall's public pingback range; existing tests use it too.
2. Flip the repo public, alone in its Bash call, then read the visibility in a bounded loop.
3. Push, open the PR, wait about 20 s, and confirm 11 checks. CI is path-filtered: a mock-provider-only change may list fewer, so count what `changes` starts.
4. Poll with `poll9.sh` until green (PR #417: web 21 min, e2e 3/3 23 min).
5. Merge with `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
6. Check main's `ffmpeg packages` run with `wait-runs.sh`.
7. Flip the repo private, alone in its call.
8. Fetch and merge origin/main. Then tick, add the row, commit, and push while private.

## Verified vs not
- **Verified in leg 419:**
  - e2e:web after `pnpm build:web`: remind.spec 15/15; buy.spec and lost-code.spec 21/21; the `tv` project's licence-mail-api and licence-website-api 4/4;
  - full unit (545 files, 20,678 tests), typecheck, lint, rights-names, the scan;
  - PR #417 CI 11/11.
- **87h's Done-when, bullet by bullet:**
  - Buy with an email → the code mail: `buy.spec.ts:448`, `remind.spec.ts:165`.
  - A gift and the cron's one 30-day mail: `remind.spec.ts:218`.
  - Lost code: `lost-code.spec.ts:47`; no stale mail: `buyer-code-mail.web.test.ts:401`.
  - The TV's QR → confirm: `e2e/licence-mail-api.spec.ts:103`, `remind.spec.ts:366`.
  - Stop: `remind.spec.ts:86`, `:218`, `:300`.
- **Not verified, as before:**
  - the Samsung halves of 41 and 42; the LG's 8 h soak; holding LEFT; a large guide; the TV's own network cut;
  - Vercel's cron and `after()` (step 34); Paymentwall with `email` (never call their API);
  - the buy QR's `&m=` and the reminders screen on a real TV (now in omar-checklist §6).
- **Migrations:** none since 87a1. `20261208120000_buyer_mail` has run only on local and CI test databases. Production gets it at step 34, with Omar's word.

## Decisions taken (don't re-argue)
- **Leg 419:**
  - Step 87 is done; step 34 is skipped until Omar's word. Before any needs-you, the leg does the mock fix, then the LG's parts while it answers.
  - 87h's Done-when is met by e2e:web specs plus one extended test, not by a hand walk.
  - The runbooks link ADR-019 for the design and numbers instead of copying them.
  - Support case 9 is "Delete my email": the stop link first, then `forget-email`.
- **Leg 418:**
  - Privacy has two new sections (13 → 15).
  - The terms' third paragraph is short.
  - The privacy text names Paymentwall.
  - The pins live in apps/web's `legal-page.test.ts`.
- **Leg 417:**
  - TV wording "with no account" ×4.
  - Listings: "joined with a Lablo code, no account needed".
- **Omar 2026-12-07:** keep the plan's order, and don't offer TV-first again.
- **Omar 2026-12-08:** "ignore what needs tv", except the LG while it answers (22:25).

## Gotchas
- **From leg 419:**
  - **Never `cd` inside a Bash call:** a `cd` that succeeds moves the session's working folder. Use `git -C` and `pnpm --dir`. For playwright and vitest runs from the worktree root, `cd "<wt>" && …` in the same call is fine.
  - **Seeding a household reminder by SQL:** a `Seat` row (it needs the TV's `Trial` row), and a `Licence` with `householdId` set and `tvIdHash` NULL. The claim's owner is then the household. An order's row and a household's row with one address send one mail, in the **newer** row's language (memory iptv-web-backend-gotchas, "Leg 419").
  - The RELAY context check came at about 270k in leg 418. This leg stopped before starting (a) to stay clear of it.
- **From legs 403-418:**
  - The 620-character legal-section bound is per section. French runs about 20% over English.
  - A screen's `show()` updates its zones whenever it is open.
  - `page.route` answers worker fetches.
  - Root e2e specs run under `-c playwright.web.config.ts --project=tv` and need a fresh `pnpm build:web`.
  - `/dev/mail?to=` lists the mails sent to an address; `POST /dev/mail?to=&refuse=1` makes the sender refuse it.
  - Never import a server module that pulls in `db.ts` into an e2e spec.
  - remind.spec's cron tests are serial, and it is the only spec that calls the cron.
  - A PR run outlives the private flip.
  - `artifacts/` is gitignored.
- **Test commands:**
  - TV unit: `pnpm --dir <wt> exec vitest run apps/tv/src/...`; web unit: `… vitest run apps/web/test/...`; mock: `… vitest run apps/mock-provider/test/...`.
  - DB: `pnpm test:web <name>.web`.
  - TV e2e: `pnpm exec playwright test --project=chromium e2e/<spec>`.
  - Web e2e: `pnpm exec playwright test -c playwright.web.config.ts <spec>`.
- **Still true:**
  - Never end a reply on a status line without a tool call.
  - Foreground `sleep` chains are blocked.
  - Never run prettier.
  - Commit through `git commit -F`.
  - Edit with the Edit or Write tools.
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
- Step 34's accounts and keys (§1/§6): a mail provider, `LABLO_MAIL_SECRET`, `LABLO_SITE_ORIGIN`, `CRON_SECRET`, an API base of 51 characters or fewer, and the `buyer_mail` migration with its CHECKs.
- §2's calls.
- §3's counsel, including "A buyer's optional email".
- §4's "Remain Session". §5's 50 live rooms.
- 84h's native reviewers: the French and Spanish drafts, and the privacy text's two new sections and the terms' new paragraph.
- The two store tickets in `docs/store/payments-questions.md`.

## Carry-forward reminders for Omar
- **Step 87 (the buyer's email) is built and merged.** It goes live only with step 34's accounts and keys.
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **His LG:** Lablo 1.1.0 (`1c59297`) is installed with his data kept. Keep Developer Mode's "Remain Session" on.
- **Remaining:**
  1. The mock's pacing fix and the LG's leftovers (relay, about 1-2 legs).
  2. Step 34 (his).
  3. The Samsung checks, when he says it's on.
  4. Steps 46 and 47.
  - The cap is 500.
- **No secret to rotate.**
