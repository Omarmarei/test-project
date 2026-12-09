# Lablo IPTV: relay leg 425 opening prompt (written 2026-12-09 by Omar's guided session)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Step 34 is unblocked.** Omar spent 2026-12-08/09 in a guided session (not a leg) working through his checklist. His answers are **decision 18** (RELAY.md line 97): the company, Paymentwall alone, no USDT, the store accounts and tickets, Frankfurt, Hobby and Workers Free until the first sale, and **every merge to `main` deploys production** (Vercel's Git integration).
- **Done by Omar:** every step-34 account (Vercel, Neon, Upstash, Cloudflare R2), the secrets and the 3 signing keys. Leg 424's question ("accounts and keys ready, or pause?") is answered: ready. Its Cursor tab can be ignored.
- **Vercel already deployed once:** project `lablo`, personal Hobby scope, built from `main` at a `*.vercel.app` address, no domain, Function region `fra1`. **The production database is empty: no migration has ever run on it.**
- **What changed in this commit** (docs only):
  - RELAY.md: decision 18, step 34's header and its new block "Ready (2026-12-09)" at **lines 398-432**, which hold the order to follow;
  - docs/omar-checklist.md §1/§2 ticked;
  - docs/store/payments-questions.md: the tickets as sent.
- The repo is PRIVATE. No PR is open.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows this commit on top of `5fc3e52`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **Read** RELAY.md lines 97-104 (decision 18) and 359-432 (step 34, its "Ready (2026-12-09)" block last), then runbook web.md lines 240-379 ("Deploying"). Narrow reads only (memory relay-leg-context-budget).
3. **A read-only connectivity check** (no writes):
   - `prisma migrate status` against `DATABASE_URL_DIRECT`, read inside the command from `D:\My Secrets\Lablo\production.env` and never printed. It should list every migration as not applied.
   - Note the count.
4. **The code PR** ("Ready" item 2), with tests first where they pin values:
   - `config/keys.json` gets the two config public keys (current first);
   - `config/config.json` `licence.tokenKeys` gets the licence public key;
   - sign with `pnpm sign-config sign --key "D:/My Secrets/Lablo/keys/lablo-config-1.seed"`, then `verify`;
   - `tv-defines.config.ts`: `PRODUCTION_API_BASE = 'https://lablo.net'`, `PRODUCTION_RELAY_BASE = 'https://relay.lablo.net'`. Leave `PAYMENTWALL_PROJECT_KEY` `null` and `SAMSUNG_CHECKOUT` `false`;
   - **info@lablo.net replaces lablo.iptv@gmail.com:** `SUPPORT_EMAIL`, `LEGAL_CONTACT`, their pinned tests and the store docs;
   - **`<official domain>` becomes `lablo.net`** in the three listings.

   Then run the gates: lint, typecheck, full unit, `build:tv`, text-fit for Help/About in en/ar/fr/es, `release:check --no-build` (recount: the domain's 3 findings should go), rights-names.

   **This PR has no migration**, so under decision 18 it merges on green CI. Its merge deploys to Vercel: check the deploy's status on the merge commit afterwards. A store build from it now locks after 42 days when it can't reach the server (78x2): note that in the row.
5. **End the leg as needs-you** at the first gate. Numbered, one character each:
   1. **Run the first production migration now** (every migration; `migrate deploy` over `DATABASE_URL_DIRECT`, then the schema query of DoD 3, the CHECKs listed in omar-checklist §6 included). Then he runs `npx wrangler login` in a terminal, so the next leg can apply the buckets' settings and deploy the relay.
   2. Pause.

   Also tell him: the step-34 order continues with the buckets, the domain lablo.net on Vercel (he adds it in Vercel, plus DNS-only records in Cloudflare), the relay, then the live checks. Each production step waits for his word.

## Decisions taken (don't re-argue)
- **Decision 18 as a whole.** In particular: deploys happen on every merge (the safeguard: a PR carrying a migration gets `migrate deploy` first, with his word, and migrations stay additive); Workers Free until launch; Vercel Hobby until the first paid sale; Frankfurt; Paymentwall alone; no USDT; info@lablo.net is the contact address everywhere.
- **Secrets:** read memory iptv-secrets-note before touching the secret files.
- Decision 16 (optional buyer email) and 17 (lablo.net, Resend) stand. Never use or mention lablo.stream.
- The TVs: the LG's 8 h soak and the Samsung halves of 41/42 wait until he says a TV is on.

## Gotchas
- **Secret files:**
  - `D:\My Secrets\Lablo\production.env` (19 names), `vercel.env` (17), `keys\*.seed` (3) and `SenederApi.txt` are read only inside commands that print names and shapes. Never cat or grep them in a way that prints a value.
  - `DATABASE_URL_DIRECT` and `LABLO_RELAY_ADDRESS_KEY` never go to Vercel.
  - The relay's secret goes to `wrangler secret put` through stdin.
- **Every merge to `main` is now a production deploy:**
  - docs-only PRs deploy too (harmless);
  - a PR with a Prisma migration must stop needs-you for `migrate deploy` before its merge;
  - PRs may carry a Vercel preview status beside CI's 11 checks: it is not a required check, so don't wait on it.
- **Hobby limits:** one function region; the cron runs once a day, up to 59 min late; 1 h of runtime logs. **Workers Free:** if `wrangler deploy` refuses the `ratelimits` binding, stop needs-you (Workers Paid plus spend limits).
- **Not confirmed by Omar:** "Pseudo IPv4" off on lablo.net and a US$10 budget alert. Ask him at the relay-deploy gate.
- **Still true:**
  - Never end a reply on a status line without a tool call. Never run prettier.
  - Commit through `git commit -F`; edit with Edit/Write.
  - Keep the repo publish-safe: TEST-NET, example.com, no rights-holder names.
  - Never call Paymentwall, Resend or ntfy for real before the live-check step; never deploy the relay or run a migration without his word.
  - Run heavy commands one at a time.
- **Known CI flakes:** XX:59 text-fit and reminders; relay load counts; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161.

## CI and the merge
Copy the scripts from the latest leg's job folder (`C:/Users/Omarm/.claude/jobs/*/tmp/`: `scan.sh`, `poll9.sh`, `wait-runs.sh`).
1. Run the scan (the 192.168.x addresses in RELAY.md and results.md are the home LAN's).
2. Flip the repo public, alone in its Bash call, and read the visibility back in a bounded loop.
3. Push, open the PR, wait about 20 s, and confirm `changes` started.
4. Poll until green. On a known flake: wait for the whole run, then `gh run rerun <run> --failed` once.
5. Merge with `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call. Then check the Vercel deploy on the merge commit.
6. Check main's `ffmpeg packages` run.
7. Flip the repo private, alone in its call.
8. Fetch, fast-forward, write the progress row, commit and push while private.

## Working rules
- **Git:**
  - Never call EnterWorktree. Use a scoped `git add`, then check `git diff --cached --name-only`.
  - The merge and each visibility flip run alone in their Bash call. **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch); each merge now deploys (decision 18).
- **Production:** each migration and the relay's deploy wait for his one word. DoD 3 and 4 apply from now on.

## Carry-forward reminders for Omar
- **Waiting on others:** the Samsung and LG ticket answers, and Paymentwall's reply. When they come, he pastes them into a session.
- **His next manual items** (omar-checklist):
  - brief the lawyer (who signs for the company, the Gulf VAT, Paymentwall Crypto and Art. 206);
  - the Samsung Partner application and DPI bank details once the registration number arrives;
  - prices per country;
  - French and Spanish reviewers;
  - beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, and Neon Launch if needed.
- The cap is 500.
