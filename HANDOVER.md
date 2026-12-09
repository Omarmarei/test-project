# Lablo IPTV: relay leg 428 opening prompt (written 2026-12-09 by leg 427)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status (step 34, "Ready" block in RELAY.md)
- **Item 1, the migration: done** (leg 426). All 15 migrations on production Neon; DoD 3 queried.
- **Item 2, the code values: done** (PRs #422, #423; Vercel's production deploy good).
- **Item 3, the buckets: done** (leg 427).
  - `lablo-pair`: lifecycle (`pair/`, `contract/` after a day) and CORS (PUT from https://lablo.net; GET from `*`, `content-length` exposed). `lablo-media`: CORS GET/HEAD from `*`. All read back with `wrangler r2 bucket … list`.
  - `lablo-media/test/`: `speed-25mb.bin` (stored `no-store`), `pattern.m3u8` and `pattern-000…014.ts`, answering 200 with CORS at `https://media.lablo.net/test/`.
  - **The Cache Rule** "media test files" (Omar, in leg 427's tab): GETs give MISS then HIT across different `?t=`.
  - The config signed again with config-1 and both links (`testStream`, `speedTest`), valid to 2027-06-07: PR #424 merged as `8b5ef6e`; Vercel's production deploy succeeded.
  - **One loose end:** the edge sends `cache-control: max-age=14400` on the speed file instead of `no-store` (the Edge TTL override drops it). The fix is Omar's click, the rule's Browser TTL → "Bypass cache". He was told in the tab, as optional.
- **Omar's answers (2026-12-09 ~22:45 Cairo, leg 427's tab):** "Pseudo IPv4" **Off** on lablo.net, and the US$10 budget alert **"set"**.
  - With his earlier "do both" (20:35), **item 5, the relay deploy, goes ahead without asking him.**
  - Stop needs-you only if Workers Free refuses the `ratelimits` binding, or wrangler's login can't make the custom domain.
- **Item 4, lablo.net on Vercel: his, not done.** He adds the domain in Vercel (Production) and its A record for `@` in Cloudflare, DNS only. lablo.net has no A or `www` record today, only Zoho's MX.
- **Git:** nothing pending. The repo is PRIVATE.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows this handover's commit, then `5799430`, `cf3dbba`;
   - `origin/main` is `8b5ef6e`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - `pnpm --dir "<wt>/apps/relay" exec wrangler whoami` says logged in. Mask the email and account id in what you print: `sed -E 's/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/<email>/g; s/[0-9a-f]{32}/<id>/g'`;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **Read:**
   - RELAY.md: grep `Item 5 for the next leg` and read that bullet, plus the `Omar's answers in leg 427's tab` bullet above it;
   - docs/runbooks/relay.md: 21-51 (trying it by hand, the routes) and 184-209 ("Still to check on Cloudflare", "Step 34");
   - `apps/relay/wrangler.json` (25 lines);
   - `apps/relay/src/config.test.ts`, which imports wrangler.json.
3. **The route, as one PR:**
   - `apps/relay/wrangler.json` gets `"routes": [{ "pattern": "relay.lablo.net", "custom_domain": true }]` and `"workers_dev": false`;
   - leave `wrangler.e2e.json` alone;
   - extend config.test.ts if it pins the keys; relay.md: the route is in;
   - Local gates: `pnpm test:relay`, `pnpm exec vitest run apps/relay test/ci-changes`, lint, typecheck;
   - then "CI and the merge" below. The relay, engines, web and code jobs run for this path (test/ci-changes.test.ts:121).
4. **Deploy, from `apps/relay` on the merged tree:**
   - `wrangler deploy`. If it refuses `ratelimits` on Free, or the custom domain: needs-you with the exact error.
   - Then the secret: take `LABLO_RELAY_ADDRESS_KEY` from `D:\My Secrets\Lablo\production.env` (under its "Cloudflare only" comment) and pipe it into `wrangler secret put LABLO_RELAY_ADDRESS_KEY` with no echo. Check its shape first by printing only its length (base64 of 32 bytes is 44 characters).
   - Order: deploy first, then the secret (a `secret put` on a missing Worker asks to create one). Until the secret is in, every open answers 500. No client uses relay.lablo.net yet (no store build is out).
5. **Live checks:**
   - `curl -s https://relay.lablo.net/v1/health` gives 200 `{"ok":true}`;
   - one room end to end (relay.md "Trying it by hand");
   - whatever of "Still to check on Cloudflare" fits in the leg: a client can't set its own `cf-connecting-ip`; the open limit from one address; idle-socket life if time allows. Write the results in RELAY.md and relay.md.
   - Also read the speed file's header again: `curl -s -o /dev/null -D - "https://media.lablo.net/test/speed-25mb.bin?t=<n>"`. If it still has `max-age=14400`, keep the Browser TTL click as a reminder for Omar.
6. **End the leg as needs-you:**
   - (1) item 4: he adds lablo.net in Vercel and the A record in Cloudflare (DNS only). Then a leg checks `/v1/health`, `/v1/config`'s `sig` (= `config/config.signed.json`'s, `LhZr6T3…`), and the runbook's checks (web.md "The order" 6, step 87's mail checks, one cron run);
   - (2) pause.
   - If the leg runs long, hand over after step 4 or 5 instead.

## Decisions taken (don't re-argue)
- **Decision 18:**
  - every merge to `main` deploys production; a PR with a migration gets `migrate deploy` first, and migrations stay additive;
  - Workers Free until launch (relay.md still says Paid: decision 18 wins), Vercel Hobby until the first paid sale;
  - Frankfurt; Paymentwall alone; no USDT;
  - info@lablo.net is the contact address everywhere.
- **Store builds trust only the production keys** (since `e9ef200`). The engines walks read the trial chip (`TRIAL_DAYS` 42), and `config-gate.spec.ts` asserts the store bundle's refusal of a dev-signed doc.
- **The speed file is stored `no-store`** (config.md's zero browser lifetime). The rule's Edge TTL ignores that header, and its Browser TTL should be "Bypass cache" (web.md).
- Decisions 16 (optional buyer email) and 17 (lablo.net, Resend) stand. Never use or mention lablo.stream.
- The TVs: the LG's 8 h soak and the Samsung halves of 41/42 wait until he says a TV is on.

## Gotchas
- **Secret files:**
  - `D:\My Secrets\Lablo\production.env` (19 names), `vercel.env` (17), `keys\*.seed` (3) and `SenederApi.txt`: read them only inside commands that print names and shapes.
  - Helpers in `C:/Users/Omarm/.claude/jobs/353f54d4/tmp/` (copy them to your job folder): `scan.sh`, `wait-runs.sh`, `poll9.sh`, `prisma-prod.mjs`, `schema-prod.mjs`, `vercel-build.mjs`.
  - `DATABASE_URL_DIRECT` and `LABLO_RELAY_ADDRESS_KEY` never go to Vercel.
- **wrangler** (memory iptv-wrangler-oauth-scopes):
  - use the repo's 4.163: `pnpm --dir "<wt>/apps/relay" exec wrangler …`. Its cwd is apps/relay, so pass absolute file paths;
  - the OAuth login covers Workers, R2 and `workers_routes`, but zones only for reading: Cache Rules and DNS edits are Omar's dashboard;
  - `--force` skips confirms on R2 set commands.
- **Cloudflare cache checks use GETs:** a HEAD (`curl -sI`) on media.lablo.net always says `DYNAMIC`.
- **Vercel** (memory iptv-vercel-deploy-check):
  - check `gh api repos/Omarmarei/Lablo/commits/<sha>/status` and `/statuses`; #424's deploy took 31 s;
  - every `*.vercel.app` address sits behind Vercel's login, so production is checked live only once lablo.net is attached;
  - no Vercel CLI login on this PC.
- **CI runs on `pull_request` only.** PR checks: 11 from CI, plus "Vercel" and "Vercel Preview Comments". A docs push with no PR starts nothing.
- **The leg's Cursor tab doesn't run `!` lines.** Run any CLI login yourself in the foreground while Omar clicks Allow.
- **A peer session may relay Omar's word:** check it in that session's transcript before a production action (memory relay-peer-session-decisions).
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
- **Production:**
  - the relay deploy goes ahead on his "do both" plus "set";
  - any migration needs his word;
  - DoD 3 and 4 apply.

## Carry-forward reminders for Omar
- **Secrets:** the Lablo secrets from 9 Dec were not rotated; he accepted the risk. Remind him in one line until he says "rotated" or "stop reminding" (memory iptv-secrets-note).
- **`lablo-config-1.seed` may now leave the PC** (told in leg 427; the USB copies stay). It is still there until he deletes it.
- **The Cache Rule's Browser TTL → "Bypass cache"** (optional), if the header still shows `max-age=14400`.
- **Item 4:** lablo.net in Vercel plus the A record in Cloudflare, DNS only.
- **Waiting on others:** the Samsung and LG ticket answers, and Paymentwall's reply. When they come, he pastes them into a session.
- **His next manual items** (omar-checklist):
  - brief the lawyer (who signs for the company, the Gulf VAT, Paymentwall Crypto and Art. 206);
  - the Samsung Partner application and DPI bank details once the registration number arrives;
  - prices per country;
  - French and Spanish reviewers;
  - beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, and Neon Launch if needed.
- **The config expires on 2027-06-07.**
- The cap is 500.
