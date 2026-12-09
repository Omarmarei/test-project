# Lablo IPTV: relay leg 426 opening prompt (written 2026-12-09 by leg 425)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Step 34 ("Ready" item 2, the code values) is partly done.** Leg 425 made the code PR, but CI is red on two jobs, and the leg stopped mid-step at that point.
- **PR #422 is open** on this branch: `e9ef200` (the code) and `d1a9859` (the RELAY row).
  - CI run 48350074109: 9 of 11 checks green;
  - **engines (chrome68)** and **verify (e2e 1/3)** red.
- **Nothing merged, deployed or migrated.**
  - The production DB is reachable: `prisma migrate status` lists 15 migrations, none applied.
  - Vercel's project `lablo` (Hobby, `fra1`) still serves the first deploy from `main`.
- **The repo is PRIVATE.**

### What `e9ef200` holds
- **The keys:** `config/keys.json` has production = config-1, then config-2. `licence.tokenKeys` lists licence-1 alone.
- **The config:** `config.signed.json` is signed with config-1, valid until 2027-06-07, and `verify` passes.
- **The TV:** `PRODUCTION_API_BASE` `https://lablo.net`, `PRODUCTION_RELAY_BASE` `https://relay.lablo.net`.
- **The contact address:** info@lablo.net in `SUPPORT_EMAIL`, `LEGAL_CONTACT`, the listings, beta.md and the tester notes. The listings' links now name lablo.net.
- **The server** (`apps/web/src/server/licence-setup.ts`, `licenceSetupFrom`): outside Vercel, the dev licence key skips the `tokenKeys` check. Without it, every licence route of the dev and e2e servers answered 503 under the production config.
- **The runbooks:** config.md and web.md.

### Local gates (leg 425, all green)
- lint, typecheck;
- `pnpm test` 20,823, `test:web` 596, e2e:web 238/238;
- `build:tv` (main.js 481.3 of 500 KB, Tizen);
- text-fit + help + about 18/18;
- `release:check --no-build`: 15 findings (counsel's 9 and the fr/es drafts' 6). The 3 domain findings are gone.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows `d1a9859`, `e9ef200`, `75fd0b5`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - `gh pr view 422 -R Omarmarei/Lablo --json state` says OPEN;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **Read:**
   - RELAY.md lines 427-437 (the "Leg 425, partial" block: what is done and what is left) and 398-426 (step 34's "Ready" block);
   - memory iptv-step34-store-builds-in-tests;
   - `apps/tv/src/live/LiveApp.tsx` 396-425 (the header's slot);
   - `tools/engines/src/onboarding.ts` 200-290 (the state reader);
   - `tools/engines/src/live.ts` 277-310 (`railFailures`, the header checks);
   - `tools/engines/src/backup-walk.ts` 300-325;
   - `e2e/config-gate.spec.ts` 244-280.
3. **Why the two jobs fail.** Both TV builds in tests (`dist/tv` and its test copy `dist/tv-dev`) take `tvDefines('package')`, so they now trust only the production keys and count the never-online trial (78x2). The trial's licence chip takes the live header's meta slot.
   - **engines:** 4 unexpected results: app onboarding (tizen, webos), app backup (webos), app code (tizen). Each says `the header names "", expected "All channels"` and `the header counts no channels, expected 2400`. The walks read `[data-testid="live-meta"] [data-n]` and the header's name.
     - **The fix:** when the countdown shows, read the group and its count from the rail's chip, and check that the chip is the licence's trial.
     - Unit tests first (`tools/engines/src/*.test.ts`: `liveState`, `restoredFailures`, the `live.test.ts` header cases).
   - **e2e 1/3:** `config-gate.spec.ts:247` (en-US and ar-SA), "the webOS bundle below its minVersion asks for an update". The store bundle refuses the `devSignedAnswer`, so no gate appears.
     - Pick one: assert the refusal on the store bundle (as the engines hello walk does through `trustsDevKey`), or give the test a build that trusts the dev key.
     - Write the choice and why in RELAY.md's block.
4. **Run locally before pushing**, one at a time:
   - the changed unit tests, then `pnpm test`, lint, typecheck;
   - `pnpm build:tv`;
   - `pnpm verify:engines --self-test --engine chrome68` (about 19 min, Docker; the `seed-*` FAILs are intended);
   - `pnpm exec playwright test e2e/config-gate.spec.ts`.
5. **CI and the merge** (below). PR #422 merges on green CI (it has no migration; decision 18). The merge deploys to Vercel: check the deploy's status on the merge commit. Then tick "Leg 425, partial"'s item 1 and item 2 in RELAY.md, and write the row: a store build from this locks after 42 days when it never reaches lablo.net (78x2).
6. **End the leg as needs-you.** Numbered, one character each:
   1. **Run the first production migration now:** every migration, `migrate deploy` over `DATABASE_URL_DIRECT`, then the schema query of DoD 3 with the CHECKs in omar-checklist §6. Then he runs `npx wrangler login` in a terminal, so the next leg can set the buckets and deploy the relay.
   2. Pause.

   Also tell him:
   - step 34 then continues with the buckets, lablo.net on Vercel (he adds the domain in Vercel and DNS-only records in Cloudflare), the relay, and the live checks, each production step on his word;
   - **keep `D:\My Secrets\Lablo\keys\lablo-config-1.seed` on this PC** until the config is signed again with the media links (the buckets step); after that he may delete it, keeping the USB copies.

## Decisions taken (don't re-argue)
- **Decision 18 as a whole:**
  - every merge to `main` deploys production; a PR with a migration gets `migrate deploy` first, on his word, and migrations stay additive;
  - Workers Free until launch, Vercel Hobby until the first paid sale;
  - Frankfurt; Paymentwall alone; no USDT;
  - info@lablo.net is the contact address everywhere.
- **The code PR before the migration:** it has no migration and the database is empty either way (leg 425 followed its handover). The "Ready" block's order puts the migration first.
- **The dev licence key outside Vercel is allowed** even when the config doesn't list it (leg 425). On Vercel the dev key is refused, and a real key the list doesn't name is still refused everywhere.
- Decision 16 (optional buyer email) and 17 (lablo.net, Resend) stand. Never use or mention lablo.stream.
- The TVs: the LG's 8 h soak and the Samsung halves of 41/42 wait until he says a TV is on.

## Gotchas
- **Secret files:**
  - `D:\My Secrets\Lablo\production.env` (19 names), `vercel.env` (17), `keys\*.seed` (3) and `SenederApi.txt` are read only inside commands that print names and shapes. Never cat or grep them in a way that prints a value.
  - Leg 425's helpers are in `C:/Users/Omarm/.claude/jobs/112e3900/tmp/`:
    - `prisma-prod.mjs <wt> <prisma args>` runs Prisma over `DATABASE_URL_DIRECT` and masks the URL and host;
    - `licence-pub.mjs` prints only the licence key's public half.

    Copy them to your own job folder.
  - `DATABASE_URL_DIRECT` and `LABLO_RELAY_ADDRESS_KEY` never go to Vercel. The relay's secret goes to `wrangler secret put` through stdin.
- **Every merge to `main` deploys production.** PRs show a "Vercel" check ("Canceled by Ignored Build Step") and "Vercel Preview Comments": `poll9.sh`'s total is 13 with them, so pass `13`, or wait on the run id with `wait-runs.sh`.
- lablo.net and relay.lablo.net don't resolve yet (2026-12-09), so a store build's fetches fail fast.
- **Hobby limits:** one function region; the cron runs once a day, up to 59 min late; 1 h of runtime logs.
- **Workers Free:** if `wrangler deploy` refuses the `ratelimits` binding, stop needs-you (Workers Paid plus spend limits).
- **Not confirmed by Omar:** "Pseudo IPv4" off on lablo.net and a US$10 budget alert. Ask him at the relay-deploy gate.
- **Still true:**
  - Never end a reply on a status line without a tool call. Never run prettier.
  - Commit through `git commit -F`; edit with Edit/Write.
  - Keep the repo publish-safe: TEST-NET, example.com, no rights-holder names.
  - Never call Paymentwall, Resend or ntfy for real before the live-check step; never deploy the relay or run a migration without his word.
  - Run heavy commands one at a time.
- **Known CI flakes:** XX:59 text-fit and reminders; relay load counts; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161.

## CI and the merge
Copy `scan.sh`, `poll9.sh` and `wait-runs.sh` from `C:/Users/Omarm/.claude/jobs/112e3900/tmp/`.
1. Run the scan. These are known and accepted:
   - 192.168.1.x (the home LAN);
   - omar@lablo.net, bizdev@paymentwall.com and hello@mail.lablo.net (from the guided session's docs);
   - the public keys and the config signature.
2. Flip the repo public, alone in its Bash call, and read the visibility back in a bounded loop.
3. Push and confirm a new run started (`gh run list -R Omarmarei/Lablo --branch relay/iptv-20261101-214120 --limit 2`).
4. Wait with `wait-runs.sh <run id>` in the background. On a known flake: wait for the whole run, then `gh run rerun <run> --failed` once.
5. Merge with `gh pr merge 422 -R Omarmarei/Lablo --merge`, alone in its call. Then check the Vercel deploy on the merge commit.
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
- **Secrets:** the Lablo secrets from 9 Dec were not rotated; he accepted the risk. Remind him in one line until he says "rotated" or "stop reminding" (memory iptv-secrets-note).
- **Waiting on others:** the Samsung and LG ticket answers, and Paymentwall's reply. When they come, he pastes them into a session.
- **His next manual items** (omar-checklist):
  - brief the lawyer (who signs for the company, the Gulf VAT, Paymentwall Crypto and Art. 206);
  - the Samsung Partner application and DPI bank details once the registration number arrives;
  - prices per country;
  - French and Spanish reviewers;
  - beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, and Neon Launch if needed.
- **The config expires on 2027-06-07:** it must be signed again before then (step 34's buckets step signs it again anyway).
- The cap is 500.
