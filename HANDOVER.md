# Lablo IPTV: relay leg 423 opening prompt (written 2026-12-09 by leg 422)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Step 88 is done (leg 422, 2026-12-09).** Decision 17's Resend work is merged; nothing is deployed.
  - 88a: PR #419, merged `4042c97`. `ResendMailSender` (resend-sender.ts), chosen on Vercel by `createMailSetup`.
  - 88b: PR #420, merged `4b2f7b1`. `MailMeter` (mail-meter.ts): Resend's quota headers, else the services' limiter by UTC day and month. ntfy pushes at 80 and 100 a day, 2,400 a month, and on a cap refusal, each once, via `NtfyAlert` (ntfy-alert.ts, `https://ntfy.sh/<topic>` only). `DailyCounts.mailsToday`. Runbook web.md "Switching mail provider". Mutation 86/86.
  - Tick commit `9b3c5b1` is pushed on the branch. It holds RELAY.md's ticks and rows 422 and the checklist line. **main does not have it yet**: it rides the next PR.
- **The LG answered at about 13:55** (`ares-device --system-info --device tv`: OLED55A1PVA, webOS 6.6.0, firmware 03.60.96). By the handover rule ("if it answers, do the LG's open parts of 41 and 42 before asking"), that is this leg's work.
- **Step 34 still waits for Omar's word.** The relay's ordered steps are all done up to it: 88 is finished, and 41 and 42 have only TV parts left.
- **The repo is PRIVATE.** No production migration has run. DoD stages 3 and 4 stay N/A until step 34.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty.
   - `log --oneline -3` shows this handover's commit, then `9b3c5b1`, then `4b2f7b1`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE. No PR is open.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **The LG's open parts of 41 and 42, while it answers.** Check first with `pnpm --dir "<wt>/tools/device" exec ares-device --system-info --device tv`. If it doesn't answer, rescan (`artifacts/390-tools/lanscan.py`, memory iptv-lg-tv-devmode); if it's still gone, skip to step 4.
   - Short checks first. The TV may go to standby, as it did at about 23:18 on 2026-11-27.
     - 41: holding LEFT across a day in the guide; a large guide.
     - 42: the TV's own network cut.
   - Then **the 8 h soak on the fixed mock** (main has leg 420's `livePacer` fix, `0dd14f4`), for as long as the TV stays on.
     - Log `performance.timing.navigationStart` (leg 219's page restart).
     - Track the heap with CDP `getHeapUsage` and the media events (memory iptv-tv-soak-method).
     - Long runs go in the background. The watcher waits up to an hour per background command, so split the soak into chunks of an hour or less and record each.
   - Build and install the way leg 411 did (RELAY.md step 41's "The LG half (leg 411)" bullet), on today's main.
   - Find the PC's current IP for the mock's source: it was 192.168.1.x in leg 411 and .7 before.
   - Mute Lablo after every launch. Close Lablo on the TV at the end.
   - Record results under steps 41 and 42 in RELAY.md and in docs/spikes/results.md ("From the LG TV (2026-12-09, leg 423)"). Leave both steps unticked: their Samsung halves stay open.
3. **Get the docs home:** one docs PR carrying `9b3c5b1` and the results. Use CI and the merge as below; path-filtered CI should skip the TV jobs.
4. **End the leg as needs-you** with leg 420's question:
   1. Step 34's accounts and keys are ready (docs/omar-checklist.md §1/§6).
   2. Pause the run.

   Say in one line that step 88 is done and what is now in the checklist's §1 names (`LABLO_ALERT_NTFY_URL`, an ntfy.sh topic only he knows; `LABLO_MAIL_WARN_AT` optional).

## Read first (narrow: memory relay-leg-context-budget)
- RELAY.md: lines 28-29 (the LG rule and leg 411's done list), 508-526 (steps 41 and 42: what the LG has passed and what is open). Grep `Fixed in leg 420` for the mock fix.
- docs/spikes/results.md: grep `From the LG TV (2026-12-08, leg 411)` for the commands and how the results are written down.
- Memory: iptv-lg-tv-devmode, iptv-tv-soak-method, iptv-tv-autonomous-muted, iptv-mock-provider-gotchas (Host-header URLs, `paceClock`), iptv-old-engine-walk only if needed.

## CI and the merge
Scripts in `C:/Users/Omarm/.claude/jobs/b7f44abc/tmp/`: `scan.sh <wt>`; `poll9.sh <pr> <n> 9` (bounded, about 9 min a call, exit 2 while pending); `wait-runs.sh <run ids>`. Copy them to your job's tmp folder.
1. Run the scan. 192.168.x addresses in RELAY.md and results.md are the home LAN's, as before.
2. Flip the repo public, alone in its Bash call. Read the visibility back in a bounded loop.
3. Push, then open the PR. Wait about 20 s, then confirm `changes` started.
4. Poll until green. On a known flake: wait for the whole run, then `gh run rerun <run> --failed` once. Read failures with `gh api repos/Omarmarei/Lablo/actions/jobs/<job>/logs`, which works before the run ends.
5. Merge with `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
6. Check main's `ffmpeg packages` run with `wait-runs.sh`.
7. Flip the repo private, alone in its call.
8. `git -C "<wt>" fetch origin`, then `merge origin/main` (fast-forward), then the row, the commit and a push while private.

## Verified vs not
- **Verified (leg 422):**
  - 88a: CI 11/11.
  - 88b, locally: mail-meter 31, ntfy-alert 28, resend-sender 51, lint-web-outbound 188, daily.web 32, the Postgres web suite 596, full unit 548 files (20,822), typecheck, lint, rights-names, mutation 86/86.
  - 88b on CI: 11/11 after one rerun of the known flake.
- **Never verified, by design until step 34:**
  - Resend: a real call, real quota headers (their format is in no spec; digits only are read), `mail.lablo.net` sending.
  - A real ntfy push.
  - Vercel's cron and `after()`; Paymentwall with `email`; a mail-tester score from production.
- **Still open from before:**
  - The Samsung halves of 41 and 42.
  - The LG's 8 h soak, holding LEFT, a large guide, the TV's own network cut.
  - The buy QR's `&m=` and the reminders screen on a real TV (omar-checklist §6).
- **Migrations:** none since 87a1. `20261208120000_buyer_mail` has run only on local and CI test databases.

## Decisions taken (don't re-argue)
- **Leg 422 (88b):**
  - The count is Resend's headers; a missing one is counted in the services' `RateLimiter`, used as a counter (`limit` 1,000,000) and a cross-instance "once" (`limit` 1). No new Upstash code.
  - The push is awaited inside `send` after Resend took the mail (5 s cap). The meter never throws.
  - A bad `LABLO_MAIL_WARN_AT` or ntfy URL never stops the mail setup: 80, or a log line with no push.
  - `mailsToday` is the count as the daily run's process last saw it.
  - A `ZeptoMailSender` is not built (Omar's choice). It is a short leg when he switches (runbook web.md "Switching mail provider").
- **Leg 421 (88a):** spacing 200 ms; one retry of a rate refusal (up to 5 s); `MAIL_QUOTA` only for the two quota names; Resend's `message` never read; no SDK.
- **Earlier:**
  - Step 34 is skipped until Omar's word. Keep the plan's order, and don't offer TV-first again (Omar 2026-12-07).
  - "Ignore what needs tv" except the LG while it answers (2026-12-08).
  - Never re-argue "no email" (decision 16). Never use or mention lablo.stream.

## Gotchas
- **From leg 422:**
  - `response.bodyUsed` proves a body was read. A `ReadableStream` `pull` flag does not: `pull` runs at construction.
  - Stop a threshold test exactly at the line, or `>=` → `>` survives.
  - `vi.stubGlobal('fetch', …)` before `createMailSetup({ VERCEL: '1', … })` tests the wiring end to end. Afterwards call `resetServices()` and `vi.unstubAllGlobals()`.
  - Foreground `sleep N; cmd` chains are blocked by the harness: call `poll9.sh` directly.
  - The context check fired at 270k, during the second PR's CI wait. Two PRs and a full step fit in one leg only because 88b's code was written while 88a's CI ran (memory iptv-relay-overlap-ci).
- **From leg 421:** a fake `sleep` that records without moving the clock shows the spacing. `new Response(body, { status: 304 })` throws. A test value inside an error's example text breaks "never shows the value" checks.
- **TV:**
  - Never ask Omar to act at a TV. Mute Lablo after every launch.
  - The Samsung stays set aside until Omar says it's on.
  - Never edit TV sources while e2e or a soak runs.
- **Test commands:**
  - Web unit: `pnpm exec vitest run apps/web/test/<file>`.
  - Database tests: `pnpm test:web <name>.web` (Postgres container `lablo-web-postgres-1`).
  - Full unit: `pnpm exec vitest run` (about 100 s).
- **Still true:**
  - Never end a reply on a status line without a tool call. Never run prettier.
  - Commit through `git commit -F`. Edit with Edit/Write.
  - Keep the repo publish-safe: TEST-NET, example.com, no rights-holder names.
  - Never call Paymentwall, Cloudflare, Resend or ntfy for real. Never read or print Omar's key file. Never deploy.
  - Run heavy commands one at a time.
- **Known CI flakes:** XX:59 text-fit and reminders; relay load counts; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161 (hit again on PR #420).

## Working rules
- **Git:**
  - Never call EnterWorktree. Work in the worktree on the relay branch. The main checkout's `.wrangler/` is not ours.
  - Use a scoped `git add`, then check `git diff --cached --name-only`.
  - The merge and each visibility flip run alone in their Bash call. **Never leave the leg with the repo public.**
  - Don't push while a PR from this branch is open.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
- **Production:** nothing before step 34.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md):
- Step 34's accounts and keys (§1/§6): Resend's key and `LABLO_MAIL_FROM`/`LABLO_MAIL_REPLY_TO`, `LABLO_ALERT_NTFY_URL`, `LABLO_MAIL_SECRET`, `LABLO_SITE_ORIGIN`, `CRON_SECRET`, an API base of 51 characters or fewer, the `buyer_mail` migration.
- §2's calls; §3's counsel; §4's "Remain Session"; §5's 50 live rooms.
- 84h's native reviewers.
- The two store tickets in `docs/store/payments-questions.md`.

## Carry-forward reminders for Omar
- Step 88 (Resend, the 80-a-day ntfy warning) is done and merged. Step 34 needs his word next.
- For the warning, he picks an ntfy topic only he knows, subscribes to it in the ntfy app, and puts `https://ntfy.sh/<topic>` in Vercel as `LABLO_ALERT_NTFY_URL` at step 34.
- Most urgent in the checklist: the Samsung Partner application, the store tickets, the publishing company and counsel, step 34's accounts and keys.
- His LG has Lablo 1.1.0 (`1c59297`) installed with his data kept. Keep Developer Mode's "Remain Session" on.
- The cap is 500. **No secret to rotate.**
