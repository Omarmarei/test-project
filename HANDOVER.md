# Lablo IPTV: relay leg 430 opening prompt (written 2026-12-10 by leg 429)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.
- **All build steps are done, and step 34 (production) is done except what waits for Paymentwall or a TV.** This leg is **LG work**: Omar said "Tv is on." at ~04:30 Cairo on 2026-12-10.

## Status
- **Step 34, item 6 (the live checks): done in leg 429.** Results in RELAY.md lines ~495-520 (grep `Leg 429 (2026-12-10)`). All green:
  - `/p`'s CSP; the cron by hand (200, all 0); the mail settings on Vercel;
  - a sign-up mail to info@lablo.net (Omar: it reached the inbox); the cron listed on Vercel's Cron Jobs page;
  - DKIM, SPF and DMARC; the contract against the real R2 and Upstash (28/28; R2 refuses a PUT of another length);
  - the pairing bucket's CORS;
  - `www.lablo.net` now 308 → `lablo.net` (Omar);
  - the Cache Rule's Browser TTL "Bypass cache" (Omar): `/test/*` answers `no-store`, still `HIT`.
- **Left on step 34:**
  - with Paymentwall: a real code mail, a gift's, a reminder, a lost-code mail, a stop link from a mail app, one mail-tester score, one order's `success_url`;
  - with a TV: the phone→TV M3U, "Get reminders by email". Your step 2 below does the phone→TV part.
- **The LG answered at ~04:30 Cairo:** `lanscan.py` found it at 192.168.1.x (9922, 3001). The PC is 192.168.1.x. The Samsung is not on 192.168.1.x.
- **Git:**
  - Branch at the handover commit after `2520ce4`; origin/main `cbaab20` (PR #425).
  - The branch's docs-only commits ride the next PR. The repo is PRIVATE.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows this handover's commit, then `2520ce4`, `be921d1`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
   - Is the LG up? `pnpm --dir "<wt>/tools/device" exec ares-device --system-info --device tv`. If it times out, run `python -I "<wt>/artifacts/390-tools/lanscan.py"`.
   - **If no TV answers:** write that in RELAY.md under the 2026-12-10 note (line ~31) and end the leg as needs-you. Never wait in a loop.
2. **Read:**
   - RELAY.md lines 31-36 (Omar's "Tv is on." and this leg's three tasks) and 36-40 (the 2026-12-07 install rule);
   - step 42 at ~643-653 (the LG's soak history);
   - 79f at ~3950-3953;
   - docs/spikes/results.md 267-300 ("From the LG TV (2026-12-09, leg 424)": the method and scripts);
   - memories iptv-lg-tv-devmode, iptv-tv-soak-method, iptv-step34-store-builds-in-tests, iptv-tv-autonomous-muted.
3. **Install the latest store build in place.**
   - `pnpm build:tv` on this branch (its TV code is `cbaab20`'s), then `pnpm device install webos tv` (data kept, as in legs 411 and 424).
   - Launch it, check it starts and verifies the signed config from `https://lablo.net`, then **mute it**.
   - It is now a **production client**: the 42-day trial counts, and the phone pages and the relay are live. Note the commit you installed in RELAY.md.
4. **Step 34's TV check:**
   - A phone sends an M3U to the LG through production: the TV's "add from phone" QR → `https://lablo.net/p…` → the PUT to R2 → the TV reads the file. Script the phone side from this PC with Playwright on the real page.
   - Then the phone remote over `relay.lablo.net`.
   - Then **79f** (a helper away from home editing the LG). The path goes through Cloudflare whatever network the script is on; say so in results.md.
   - Pairing rows and `pair/` objects are ordinary app use (the lifecycle sweeps them). Run no SQL writes.
5. **42: the LG's 8 h soak** on the fixed mock.
   - Live `101.ts`; `pnpm mock` at 192.168.1.x:8080 with µs stamps, as leg 424 did. Run it in background chunks of an hour or less, each read in the foreground.
   - Log `navigationStart`, the CDP heap (`getHeapUsage` after a forced GC) and the media events.
   - Run it for as long as the TV stays on. When the TV drops, write what ran and stop.
6. **One docs PR** for the results (results.md, RELAY.md ticks or partials, omar-checklist §6), by the CI steps below. Then end the leg:
   - `handover` if LG work is left and the TV still answers;
   - else `needs-you`, with what is left for Paymentwall, the Samsung, or Omar.

## Decisions taken (don't re-argue)
- **"Tv is on" means the LG's open parts now, in a fresh leg.** This is the standing rule since 2026-12-07; never ask Omar to act at a TV.
- **Decision 18:**
  - every merge to `main` deploys production; migrations stay additive and each needs his word;
  - Workers Free, Vercel Hobby and Neon Free until the first paid sale;
  - Frankfurt; Paymentwall alone; no USDT;
  - info@lablo.net is the contact address everywhere.
- **`lablo.net` is the Production domain** (`PRODUCTION_API_BASE`); `www` redirects to it.
- The relay is `https://relay.lablo.net`. `wrangler.e2e.json` must never get a route.
- Decisions 16 (optional buyer email) and 17 (lablo.net, Resend) stand. Never use or mention lablo.stream.

## Gotchas
- **New since today: `lablo.net` resolves.**
  - Leg 425 saw TV builds in tests (`dist/tv`, `dist/tv-dev`) fail fast on it, because it didn't resolve then.
  - No e2e or engines test routes or blocks `lablo.net` (grep found none). So e2e and engines runs of a TV build may now call **production**: the config read is harmless, but a licence or trial call could write rows.
  - **Before the next code PR, check what a store build calls at start**, and block it in the tests if it writes. A docs-only PR is fine.
- **The LG:**
  - It goes to standby by day and at night without warning. In standby it answers ARP only.
  - Claude Code's low-memory reaper killed leg 424's background soak jobs at minute 12: never restart them unasked (memory bg-watcher-memory-reap). Heavy commands one at a time.
  - Mute Lablo after every launch.
  - ares tools: `pnpm --dir "<wt>/tools/device" exec ares-*`.
  - `pnpm tv eval --webos @C:/path/file.js` (no quotes or parentheses inline).
  - Scripts from legs 411 and 424: `artifacts/411-tools/`, `artifacts/424-tools/` (`hold.mjs`, `heaps.mjs`, the recorder, `soak-*`).
- **The live relay:**
  - Cloudflare's edge 403s a request carrying `cf-connecting-ip`.
  - Each room holds one of Omar's address's 50 cap places for 10 min.
- **Secret files:**
  - `D:\My Secrets\Lablo\production.env` and `vercel.env` (17 names): read them only inside commands that print names and shapes.
  - Pull a value with `grep '^NAME=' file | cut -d= -f2- | tr -d '\r\n"'"'"` into a variable.
  - The Resend key is send-only, so its API can't list mails.
- **Vercel:**
  - After a merge: `gh api repos/Omarmarei/Lablo/commits/<sha>/status`.
  - No Vercel CLI login on this PC.
- **CI runs on `pull_request` only:** 11 checks plus "Vercel" and "Vercel Preview Comments".
- **Still true:**
  - Never end a reply on a status line without a tool call. Never run prettier. Edit files with Edit and Write.
  - Commit through `git commit -F` or `-m`; scoped `git add`, then `git diff --cached --name-only`.
  - Keep the repo publish-safe: TEST-NET, example.com, no rights-holder names.
  - Never call Paymentwall for real.
- **Known CI flakes:**
  - XX:59 text-fit and reminders; relay load counts;
  - player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161.

## CI and the merge
1. `scan.sh <wt>` (helpers `scan.sh` and `wait-runs.sh` in `C:/Users/Omarm/.claude/jobs/c8f36d92/tmp/`: copy them to your job folder). Accepted:
   - 192.168.1.x;
   - omar@lablo.net, bizdev@paymentwall.com, hello@mail.lablo.net, info@lablo.net, lablo.iptv@gmail.com;
   - the public keys and the config signature.
2. Flip the repo public, alone in its Bash call, and read it back.
3. Push, `gh pr create`, wait about 20 s, and confirm a run started.
4. `wait-runs.sh <run id>` (background), or bounded foreground waits.
5. `gh pr merge <N> -R Omarmarei/Lablo --merge`, alone in its call. Then Vercel's status on the merge commit.
6. Flip private, alone in its call. Fetch, `merge --ff-only origin/main`, write the row, commit and push while private.

## Working rules
- Never call EnterWorktree. **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
- **Production:** any migration, production data write or SQL write needs his word. App use through the TV and the phone pages is fine. DoD 3 and 4 apply.

## Carry-forward reminders for Omar
- **Secrets:** the Lablo secrets from 9 Dec were not rotated; he accepted the risk. Remind him in one line until he says "rotated" or "stop reminding".
- **`lablo-config-1.seed` may now leave the PC** (the USB copies stay).
- **Waiting on others:** the Samsung and LG ticket answers, and Paymentwall's reply. He pastes them into a session when they come.
- **His next manual items** (omar-checklist):
  - brief the lawyer;
  - the Samsung Partner application and DPI bank details once the registration number arrives;
  - prices per country;
  - French and Spanish reviewers;
  - beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, and Neon Launch if needed.
- **The config expires on 2027-06-07.**
- The cap is 500 (leg 430 next: 71 left).
