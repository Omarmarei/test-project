# Lablo IPTV: relay leg 429 opening prompt (written 2026-12-10 by leg 428)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.
- **All build steps a leg can do alone are done.** What is open waits on Omar, a TV, or outside answers. Step 34's item 6 is the last item a leg can do now.

## Status (step 34, "Ready" block in RELAY.md, lines ~359-500)
- **Items 1-3 done** (legs 426-427): the migrations on Neon, the code values, the buckets, the media files and the Cache Rule.
- **Item 5, the relay: done in leg 428.**
  - PR #425 merged as `cbaab20`: `wrangler.json`'s custom domain `relay.lablo.net` and `workers_dev: false`.
  - `wrangler deploy` on Workers Free (version `03b43f12`), then the `LABLO_RELAY_ADDRESS_KEY` secret.
  - Checked live. Results in relay.md, "Checked on Cloudflare".
  - Found: the per-minute rate limits are approximate on Cloudflare; the exact 50-room cap is what bounds an address.
- **Item 4, lablo.net on Vercel: done in leg 428's tab (2026-12-10).**
  - DNS: `lablo.net` → 216.198.79.1, 64.29.17.1; `www` a DNS-only CNAME to `fd559a3a43ec189d.vercel-dns-017.com`; Zoho's MX untouched.
  - Vercel first made `www` primary, so the apex answered 308. Omar swapped it.
  - Now `https://lablo.net/v1/health` gives 200 `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
  - `/v1/config` gives 200 with CORS `*`, max-age 300, and a `sig` equal to the repo's (`LhZr6T3…`).
  - `www.lablo.net` also answers 200 itself (not a redirect): harmless.
- **Git:** branch at the handover commit after `b9ba41d`; origin/main `cbaab20`. The branch has docs-only commits ahead of main (they ride the next PR). Repo PRIVATE.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows this handover's commit, then `b9ba41d`, `f9a8a0d`;
   - `origin/main` is `cbaab20`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **Read:**
   - RELAY.md: grep `6. \*\*The live checks` (line ~490) and `Added by step 87` (lines ~382-400: step 87's live checks, decision 17's "Left for step 34");
   - docs/runbooks/web.md 330-388 ("The order"; item 6, the checks) and 1427-1490 ("A buyer's email": routes table, the cron by hand at 1473-1476).
3. **Item 6, the live checks.** Do what needs no payment and no TV. Write each result into RELAY.md under item 6.
   - `curl -sI https://lablo.net/p`: the CSP's `connect-src` names `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`. Mask the account id when you print it.
   - **One cron run by hand:**
     - `curl -s -H "Authorization: Bearer $CRON_SECRET" https://lablo.net/v1/cron/daily`;
     - read `CRON_SECRET` from `D:\My Secrets\Lablo\vercel.env` into a variable inside the command, never printed;
     - expect 200 with zero counts (no orders yet). A 503 means `CRON_SECRET` isn't on Vercel.
   - **Is the mail wiring on?** A buyer-mail route answering 503 means `RESEND_API_KEY` isn't on Vercel. Check one with no side effect: see web.md's routes table at ~1435.
   - **The contract against the real R2 and Upstash** from this PC (web.md 383-388):
     - the `R2_*` and `UPSTASH_*` names from vercel.env, exported in the same command;
     - then `pnpm exec vitest run apps/web/test/contract.test.ts`;
     - its keys go under `contract/<run>/`, which the lifecycle sweeps.
   - **Mail through Resend:**
     - a real code mail needs a test payment (Paymentwall isn't live), so it waits;
     - if a mail can go to info@lablo.net without a payment, send one and ask Omar to confirm it arrived; one mail-tester score;
     - otherwise list what waits for Paymentwall.
   - A phone sending an M3U to a TV needs a TV: leave it.
4. **Then end as needs-you** with what is left for Omar:
   - the mail checks that need a payment or his inbox;
   - optionally `www` → "Redirect to lablo.net" in Vercel;
   - the Cache Rule's Browser TTL → "Bypass cache";
   - else pause.
   - If everything checkable is green and only payment/TV items remain, say step 34 is done except those, and suggest pausing the relay until Paymentwall, the stores or a TV.

## Decisions taken (don't re-argue)
- **Decision 18:**
  - every merge to `main` deploys production; a PR with a migration gets `migrate deploy` first, and migrations stay additive;
  - Workers Free until the first paid sale (relay.md now says so), Vercel Hobby until then too;
  - Frankfurt; Paymentwall alone; no USDT;
  - info@lablo.net is the contact address everywhere.
- **`lablo.net` is the Production domain** (the TV builds' `PRODUCTION_API_BASE` is `https://lablo.net`): never let Vercel redirect the apex.
- The relay is `https://relay.lablo.net` (Worker `lablo-relay`). `wrangler.e2e.json` must never get a route (pinned).
- Decisions 16 (optional buyer email) and 17 (lablo.net, Resend) stand. Never use or mention lablo.stream.
- The TVs: the LG's 8 h soak and the Samsung halves of 41/42 wait until he says a TV is on.

## Gotchas
- **Secret files:**
  - `D:\My Secrets\Lablo\production.env`, `vercel.env` (17 names), `keys\*.seed`: read them only inside commands that print names and shapes;
  - `grep '^NAME=' file | cut -d= -f2- | tr -d '\r\n"'"'"` into a variable or a pipe.
- **wrangler** (memory iptv-wrangler-oauth-scopes):
  - use the repo's 4.163: `pnpm --dir "<wt>/apps/relay" exec wrangler …`;
  - the OAuth login deploys Workers and custom domains, but zones are read-only, so Cache Rules and DNS are Omar's dashboard;
  - the API token is in `%APPDATA%/xdg.config/.wrangler/config/default.toml`, for read-only API calls only, never printed.
- **The live relay** (memory iptv-relay-workerd-gotchas, leg 428):
  - Cloudflare's edge 403s any request carrying `cf-connecting-ip`;
  - the per-minute limits are loose;
  - every check's rooms hold a cap place from Omar's address for 10 min;
  - the script is `artifacts/428-tools/live-relay.mjs` (gitignored).
- **Vercel** (memory iptv-vercel-deploy-check):
  - merge → `gh api repos/Omarmarei/Lablo/commits/<sha>/status`; `cbaab20`'s deploy took 40 s;
  - no Vercel CLI login on this PC (logs need Omar);
  - production is now checkable live at `https://lablo.net`.
- **CI runs on `pull_request` only:** 11 checks plus "Vercel" and "Vercel Preview Comments". A docs push with no PR starts nothing.
- **The leg's Cursor tab doesn't run `!` lines.**
- **A peer session may relay Omar's word:** check it in that session's transcript before a production action.
- **Still true:**
  - Never end a reply on a status line without a tool call. Never run prettier.
  - Commit through `git commit -F` or `-m`; edit with Edit/Write.
  - Keep the repo publish-safe: TEST-NET, example.com, no rights-holder names.
  - Never call Paymentwall for real.
  - Run heavy commands one at a time.
  - `TaskStop` on `pnpm relay:dev` leaves workerd and wrangler's node running: kill wrangler's node parent with `taskkill /T`.
- **Known CI flakes:** XX:59 text-fit and reminders; relay load counts; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161.

## CI and the merge (if a PR is needed)
1. `scan.sh <wt>` (helpers `scan.sh`, `wait-runs.sh` in `C:/Users/Omarm/.claude/jobs/c8f36d92/tmp/`: copy them to your job folder). Accepted:
   - 192.168.1.x;
   - omar@lablo.net, bizdev@paymentwall.com, hello@mail.lablo.net, info@lablo.net, lablo.iptv@gmail.com;
   - the public keys and the config signature.
2. Flip the repo public, alone in its Bash call, and read it back.
3. Push, `gh pr create`, and confirm a run started.
4. `wait-runs.sh <run id>` (background), or bounded foreground waits.
5. `gh pr merge <N> -R Omarmarei/Lablo --merge`, alone in its call. Then Vercel's status on the merge commit.
6. Flip private, alone in its call. Fetch, `merge --ff-only origin/main`, write the row, commit and push while private.

## Working rules
- **Git:**
  - Never call EnterWorktree. Use a scoped `git add`, then check `git diff --cached --name-only`.
  - **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
- **Production:**
  - any migration and any production data write need his word;
  - the live checks of item 6 are reads plus the cron run (which writes only its own counts);
  - DoD 3 and 4 apply.

## Carry-forward reminders for Omar
- **Secrets:** the Lablo secrets from 9 Dec were not rotated; he accepted the risk. Remind him in one line until he says "rotated" or "stop reminding".
- **`lablo-config-1.seed` may now leave the PC** (the USB copies stay).
- **Optional:**
  - the Cache Rule's Browser TTL → "Bypass cache" (the speed file still answers `max-age=14400`);
  - `www.lablo.net` → "Redirect to lablo.net" in Vercel.
- **Waiting on others:** the Samsung and LG ticket answers, and Paymentwall's reply. When they come, he pastes them into a session.
- **His next manual items** (omar-checklist):
  - brief the lawyer;
  - the Samsung Partner application and DPI bank details once the registration number arrives;
  - prices per country;
  - French and Spanish reviewers;
  - beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, and Neon Launch if needed.
- **The config expires on 2027-06-07.**
- The cap is 500 (leg 429 next: 72 left). Every build step is done; the rest waits on him, a TV, or outside answers.
