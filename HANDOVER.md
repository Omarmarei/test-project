# Lablo IPTV: relay leg 424 opening prompt (written 2026-12-09 by leg 423)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Omar switched the LG on (2026-12-09 14:42, leg 423's tab: "i opened lg tv").** It answered at 14:42: OLED55A1PVA, webOS 6.6.0, firmware 03.60.96, at **192.168.1.x**; the PC is **192.168.1.x**. His word is in RELAY.md line 30. **This leg's job is the LG's open parts of steps 41 and 42, now, while it answers.** Get onto the TV first: it went quiet between 13:55 and 14:39 today.
- **Every ordered step up to 34 is done.** Step 88 (Resend sender, PR #419 `4042c97`; mail meter and ntfy alert, PR #420 `4b2f7b1`) is merged. Step 34 waits for Omar's word: leg 423 asked "accounts and keys ready, or pause?" and he hasn't answered that yet.
- **Nothing deployed; no production migration ever run.** The repo is PRIVATE. No PR is open. DoD stages 3 and 4 stay N/A until step 34.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty.
   - `log --oneline -5` shows this handover's commit, then `30c53e1` (Omar's LG word), `e0054c9` (leg 423's row), `873972f`, `9b3c5b1`. All but this handover are pushed; **main has none of these docs commits**: they ride this leg's docs PR.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE. No PR open.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **The LG.** Check `pnpm --dir "<wt>/tools/device" exec ares-device --system-info --device tv`. If it times out, `python "<wt>/artifacts/390-tools/lanscan.py"` (prints `ip [ports]`; no output = no TV); if it moved, `tools/tv/node_modules/.bin/ares-setup-device.CMD --modify tv --info "{'host':'<ip>','port':'9922'}"`. If it's gone, record that and go to step 3.
   - **Build and install on today's main** the way leg 411 did (RELAY.md step 41's "The LG half (leg 411)" bullet; memory iptv-lg-tv-devmode leg 395/411): `pnpm build:tv --platform webos --target app`, then `pnpm --dir <wt> -s device install webos tv` (update in place, his data kept). The TV has 1.1.0 of `1c59297`; main has newer TV code (87g1/87g2: the licence mail link and "Get reminders by email").
   - Start `pnpm mock` with the PC's address (192.168.1.x now; re-check `ipconfig`). Start `pnpm tv inspect --webos tv` in the background and wait for `curl 127.0.0.1:9998/json`.
   - **Mute Lablo after every launch** (`pnpm -s tv eval --webos @"<wt>/artifacts/21L-tools/mute.js"`, check it says "muted").
   - **Short checks first:**
     - 41: holding LEFT across a day in the guide (time each frame: `artifacts/411-tools/presstime.js` + `pressread.js`); a large guide with catch-up channels (the mock's default catalog has 4 channels: give it a bigger fixture), two past days within the tier's memory.
     - 42: the TV's own network cut. Dev Mode can't change settings and the PC can't cut the TV's Wi-Fi: if there's still no way (e.g. a firewall rule on the PC blocking the TV's address only cuts the provider, which 411 already did), record it as not doable unattended.
   - **Then the 8 h soak on the fixed mock** (main has leg 420's `livePacer`, `0dd14f4`), live `101.ts`, for as long as the TV stays on:
     - Log `performance.timing.navigationStart` before and after (leg 219's page restart).
     - The heap with CDP `getHeapUsage` after `collectGarbage` (`artifacts/21L-tools/heap.mjs`; the inspector takes one client at a time).
     - The media events (`artifacts/21L-tools/evrec.js` / `evdump.js`), the mock log timestamped (memory iptv-tv-soak-method).
     - Chunks of an hour or less in the background (the watcher waits up to an hour per background command); record each chunk's stalls, heap and `navigationStart`. The fixed mock should give no 9 s stalls every ~5 min now.
   - **Close Lablo on the TV at the end** (`ares-launch --device tv --close com.lablo.iptv`), and stop the mock, ares-inspect (port 9998) and any node left on 8080.
   - Record results under steps 41 and 42 in RELAY.md (lines 509-527) and in docs/spikes/results.md as "From the LG TV (2026-12-09, leg 424)" after line 246's leg 411 section. Leave both steps unticked: their Samsung halves stay open.
3. **Get the docs home:** one docs PR carrying `9b3c5b1`, `873972f`, `e0054c9`, `30c53e1`, this handover and the results. CI and the merge as below; path-filtered CI should skip the TV jobs.
4. **End the leg as needs-you** with leg 420's question (Omar hasn't answered it):
   1. Step 34's accounts and keys are ready (docs/omar-checklist.md §1/§6).
   2. Pause the run.

   Add one line: step 88 is done; the checklist's §1 now names `LABLO_ALERT_NTFY_URL` (an ntfy.sh topic only he knows) and the optional `LABLO_MAIL_WARN_AT`.

## Read first (narrow: memory relay-leg-context-budget)
- RELAY.md: lines 28-30 (the LG rule, leg 411's done list, Omar's word today), 509-527 (steps 41 and 42: what the LG has passed and what is open).
- docs/spikes/results.md from line 246 ("From the LG TV (2026-12-08, leg 411)"): the commands and how results are written down.
- Memory: iptv-lg-tv-devmode (leg 168/169/171/395/411 parts), iptv-tv-soak-method, iptv-tv-autonomous-muted, iptv-mock-provider-gotchas (Host-header URLs, `paceClock`).

## CI and the merge
Scripts in `C:/Users/Omarm/.claude/jobs/b7f44abc/tmp/`: `scan.sh <wt>`; `poll9.sh <pr> <n> 9` (bounded, about 9 min a call, exit 2 while pending); `wait-runs.sh <run ids>`. Copy them to your job's tmp folder.
1. Run the scan. 192.168.x addresses in RELAY.md and results.md are the home LAN's, as before.
2. Flip the repo public, alone in its Bash call. Read the visibility back in a bounded loop.
3. Push, then open the PR. Wait about 20 s, then confirm `changes` started.
4. Poll until green. On a known flake: wait for the whole run, then `gh run rerun <run> --failed` once. Read failures with `gh api repos/Omarmarei/Lablo/actions/jobs/<job>/logs`.
5. Merge with `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
6. Check main's `ffmpeg packages` run with `wait-runs.sh`.
7. Flip the repo private, alone in its call.
8. `git -C "<wt>" fetch origin`, then `merge origin/main` (fast-forward), then the row, the commit and a push while private.

## Verified vs not
- **Verified (leg 422):** 88a and 88b, locally (full unit 20,822, the Postgres web suite 596, typecheck, lint, rights-names, mutation 86/86) and on CI 11/11.
- **Verified (leg 423):** only that the LG answered at 14:42 (after being gone at 14:39). No code changed.
- **Never verified, by design until step 34:** a real Resend call and its quota headers, `mail.lablo.net` sending, a real ntfy push, Vercel's cron and `after()`, Paymentwall with `email`, a mail-tester score from production.
- **Still open:** the Samsung halves of 41 and 42; the LG's 8 h soak, holding LEFT, a large guide, the TV's own network cut; the buy QR's `&m=` and the reminders screen on a real TV (omar-checklist §6).
- **Migrations:** none since 87a1. `20261208120000_buyer_mail` has run only on local and CI test databases.

## Decisions taken (don't re-argue)
- **Omar 2026-12-09 14:42:** the LG is on: do its open parts of 41 and 42 now, then back to step 34's question.
- Step 34 is skipped until Omar's word. Keep the plan's order, and don't offer TV-first again (Omar 2026-12-07).
- The Samsung stays set aside until Omar says it's on.
- A `ZeptoMailSender` is not built (Omar's choice); it's a short leg when he switches (runbook web.md "Switching mail provider").
- Never re-argue "no email" (decision 16). Never use or mention lablo.stream.

## Gotchas
- **From leg 423:** the LG answers by day and drops off without warning (gone 13:55-14:39 today): TV work first, in one go. `lanscan.py` prints nothing when no TV is found. The shell's `date` prints EST but the clock is Cairo's.
- **TV:**
  - Never ask Omar to act at a TV. Mute Lablo after every launch.
  - `pnpm tv eval --webos '<expr>'` with quotes or parentheses dies in cmd: use `@C:/path/file.js`.
  - `ares-install.CMD` with a path with spaces dies in cmd: use `pnpm --dir <wt> -s device install webos tv`.
  - TaskStop leaves the mock and ares-inspect running: stop the PIDs on 8080 and 9998 yourself.
  - `ares-inspect` drops on its own after about 25 min: start it again (it survives an app relaunch).
  - Never edit TV sources while e2e or a soak runs.
- **Test commands:** web unit `pnpm exec vitest run apps/web/test/<file>`; DB tests `pnpm test:web <name>.web` (container `lablo-web-postgres-1`); full unit `pnpm exec vitest run` (about 100 s).
- **Still true:**
  - Never end a reply on a status line without a tool call. Never run prettier.
  - Commit through `git commit -F`. Edit with Edit/Write.
  - Keep the repo publish-safe: TEST-NET, example.com, no rights-holder names.
  - Never call Paymentwall, Cloudflare, Resend or ntfy for real. Never read or print Omar's key file. Never deploy.
  - Run heavy commands one at a time.
- **Known CI flakes:** XX:59 text-fit and reminders; relay load counts; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161.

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
- His LG keeps his data on each update in place. Keep Developer Mode's "Remain Session" on.
- The cap is 500. **No secret to rotate.**
