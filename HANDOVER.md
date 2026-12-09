# Lablo IPTV: relay leg 427 opening prompt (written 2026-12-09 by leg 426)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status (step 34, "Ready" block)
- **Item 1, the migration: done** (leg 426, on Omar's word "2 don't ask me proceed", 19:13 Cairo). All 15 migrations are on production Neon; DoD 3 queried: 16 tables, 18 CHECKs with omar-checklist §6's 12.
- **Item 2, the code values: done.**
  - PR #422 merged as `d775123`. Its Vercel deploy failed: the cached install ran no `postinstall`, so there was no Prisma client.
  - PR #423 fixed that (`build` = `prisma generate && next build`), merged as `9dc8181`. **Its production deploy succeeded.**
  - **Not checked live yet:** every `*.vercel.app` address sits behind Vercel's login until a custom domain is attached. Check `/v1/config`'s `sig` against `config/config.signed.json` and `/v1/health` at item 4.
- **Item 3, the buckets: yours now.** `wrangler login` is done: Omar clicked Allow in leg 426, and `wrangler whoami` shows his account.
- **Omar's answers (2026-12-09 ~20:35 Cairo, RELAY.md step 34):**
  - **"Log in, do both":** you apply the buckets' settings and later deploy the relay without stopping for his word. Stop needs-you only if Workers Free refuses the `ratelimits` binding.
  - **"Pseudo IPv4 off" and the US$10 budget alert: "Not yet".** The relay's `wrangler deploy` waits until he confirms both.
- **Nothing pending in git.** The repo is PRIVATE.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows this handover's commit, then `ec637bb`, `bbab55f`;
   - `origin/main` is `9dc8181`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - `pnpm --dir "<wt>/apps/relay" exec wrangler whoami` says logged in (mask the email and account id in what you print);
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **Read:**
   - RELAY.md: grep `Omar's answers, 2026-12-09` and read that block; also the "The order, adapted" list (~line 421-458);
   - docs/runbooks/web.md 325-372 ("The order": the buckets' settings, the public files, the Cache Rule);
   - docs/runbooks/config.md (signing again with the media links);
   - `apps/web/deploy/r2-bucket.ts` and `r2-config.ts`.
3. **The buckets' settings** (his OK is given):
   - `pnpm web:r2-config --origin https://lablo.net --out artifacts/r2 --bucket lablo-pair --public-bucket lablo-media`;
   - check the three files, run the printed commands, then the printed `list` commands to read back each bucket's lifecycle and CORS. Write what each says in RELAY.md.
   - `R2_BUCKET` in his `vercel.env` should be `lablo-pair`: check the name only, never print values.
4. **The public files:**
   - the 25 MB speed file and the HLS test stream (the runbook's exact `head`/`ffmpeg` lines), put under `lablo-media/test/` with `--remote`;
   - then the Cache Rule on `media.lablo.net/test/*`. wrangler's OAuth scopes may not cover Cache Rules. If not, stop needs-you with click-by-click dashboard steps; check with the runbook's two `curl -sI` calls (`?t=1` then `?t=2` gives `cf-cache-status: HIT`; `access-control-allow-origin: *`).
5. **Sign the config again with the media links** (`speedTest`, `testStream`):
   - `pnpm sign-config sign --key "D:/My Secrets/Lablo/keys/lablo-config-1.seed"`, then `verify`;
   - PR, CI, merge (it deploys);
   - check Vercel's status on the merge commit (a good deploy takes ~66 s).
   - Then tell Omar that `lablo-config-1.seed` may be deleted from the PC (the USB copies stay).
6. **End the leg as needs-you:**
   - (1) he confirms Pseudo IPv4 off and the US$10 alert, so the relay deploys (item 5: `wrangler secret put LABLO_RELAY_ADDRESS_KEY` through stdin, the custom domain `relay.lablo.net`, `wrangler deploy`);
   - (2) item 4: he adds lablo.net in Vercel, plus DNS-only records in Cloudflare;
   - (3) pause.
   - If the leg runs long, hand over after step 5 instead.

## Decisions taken (don't re-argue)
- **Decision 18:**
  - every merge to `main` deploys production; a PR with a migration gets `migrate deploy` first, and migrations stay additive;
  - Workers Free until launch, Vercel Hobby until the first paid sale;
  - Frankfurt; Paymentwall alone; no USDT;
  - info@lablo.net is the contact address everywhere.
- **Store builds trust only the production keys** (since `e9ef200`):
  - the engines walks read the trial chip through `shownCount` / `LiveView.licence` (`TRIAL_DAYS` 42);
  - `config-gate.spec.ts` asserts the store bundle's refusal of a dev-signed doc. The update screen is unit-tested only (gate-state, gate-screen).
- **The dev licence key outside Vercel is allowed** even when the config doesn't list it (leg 425).
- Decision 16 (optional buyer email) and 17 (lablo.net, Resend) stand. Never use or mention lablo.stream.
- The TVs: the LG's 8 h soak and the Samsung halves of 41/42 wait until he says a TV is on.

## Gotchas
- **Secret files:**
  - `D:\My Secrets\Lablo\production.env` (19 names), `vercel.env` (17), `keys\*.seed` (3) and `SenederApi.txt`: read them only inside commands that print names and shapes.
  - Helpers in `C:/Users/Omarm/.claude/jobs/c7c944b8/tmp/` (copy them to your job folder):
    - `prisma-prod.mjs <wt> <prisma args>` and `schema-prod.mjs <wt>` (DoD 3's query) use `DATABASE_URL_DIRECT`;
    - `vercel-build.mjs <wt>` builds the web app with vercel.env's names, masking values;
    - `scan.sh`, `poll9.sh`, `wait-runs.sh`.
  - `DATABASE_URL_DIRECT` and `LABLO_RELAY_ADDRESS_KEY` never go to Vercel; the relay's secret goes to `wrangler secret put` through stdin.
- **Vercel** (memory iptv-vercel-deploy-check):
  - check `gh api repos/Omarmarei/Lablo/commits/<sha>/status` and `.../statuses` for the timestamps;
  - this PC has no Vercel CLI login, so a failed deploy's log needs Omar (he can paste it);
  - a failed deploy leaves the last good one serving.
  - A local build never shows a missing generated client (`apps/web/src/generated` exists here): move it aside to reproduce.
- **CI runs on `pull_request` only:** a docs push with no PR open starts nothing. PR checks: 11 from CI, plus "Vercel" ("Canceled by Ignored Build Step") and "Vercel Preview Comments". A web-only PR skips engines, media and relay (path filter).
- **The leg's Cursor tab doesn't run `!` lines** (memory relay-tab-bang-and-cli-logins). Run a CLI login yourself in the foreground while Omar clicks Allow; wrangler times out at ~2 min.
- **Hobby limits:** one function region; the cron runs once a day, up to 59 min late; 1 h of runtime logs. Builds run in iad1 whatever the function region.
- **A peer session may relay Omar's word:** check it in that session's transcript (`~/.claude/projects/<proj>/<session>.jsonl`) before a production action, and act only on the scope he answered (memory relay-peer-session-decisions).
- **Still true:**
  - Never end a reply on a status line without a tool call. Never run prettier.
  - Commit through `git commit -F`; edit with Edit/Write.
  - Keep the repo publish-safe: TEST-NET, example.com, no rights-holder names (run `test/rights-names.test.ts` after `git add`).
  - Never call Paymentwall, Resend or ntfy for real before the live-check step.
  - Run heavy commands one at a time.
- **Known CI flakes:** XX:59 text-fit and reminders; relay load counts; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161.

## CI and the merge
1. Run `scan.sh <wt>`. Known and accepted:
   - 192.168.1.x;
   - omar@lablo.net, bizdev@paymentwall.com, hello@mail.lablo.net, info@lablo.net, lablo.iptv@gmail.com;
   - the public keys and the config signature.
2. Flip the repo public, alone in its Bash call, and read it back in a bounded loop.
3. Push, `gh pr create`, and confirm a run started (`gh run list -R Omarmarei/Lablo --branch relay/iptv-20261101-214120 --limit 2`).
4. `wait-runs.sh <run id>` in the background. On a known flake: wait for the whole run, then `gh run rerun <run> --failed` once.
5. `gh pr merge <N> -R Omarmarei/Lablo --merge`, alone in its call. Check Vercel's status on the merge commit, then main's `ffmpeg packages` run.
6. Flip the repo private, alone in its call. Fetch, `merge --ff-only origin/main`, write the row, commit and push while private.

## Working rules
- **Git:**
  - Never call EnterWorktree. Use a scoped `git add`, then check `git diff --cached --name-only`.
  - The merge and each visibility flip run alone in their Bash call. **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch); each merge deploys (decision 18).
- **Production:** the buckets go ahead on his "do both". The relay deploy waits for his Pseudo IPv4 / US$10 confirmation. Any migration needs his word. DoD 3 and 4 apply.

## Carry-forward reminders for Omar
- **Secrets:** the Lablo secrets from 9 Dec were not rotated; he accepted the risk. Remind him in one line until he says "rotated" or "stop reminding" (memory iptv-secrets-note).
- **Keep `D:\My Secrets\Lablo\keys\lablo-config-1.seed` on the PC** until the config is signed again with the media links (step 5 above). After that it may go, keeping the USB copies.
- **Cloudflare, not set yet:** "Pseudo IPv4" off on lablo.net and a US$10 budget alert.
- **Waiting on others:** the Samsung and LG ticket answers, and Paymentwall's reply. When they come, he pastes them into a session.
- **His next manual items** (omar-checklist):
  - brief the lawyer (who signs for the company, the Gulf VAT, Paymentwall Crypto and Art. 206);
  - the Samsung Partner application and DPI bank details once the registration number arrives;
  - prices per country;
  - French and Spanish reviewers;
  - beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, and Neon Launch if needed.
- **The config expires on 2027-06-07;** step 5's signing renews it.
- The cap is 500.
