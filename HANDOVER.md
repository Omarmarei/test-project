# Lablo IPTV: relay leg 403 opening prompt (written 2026-12-08 by the planning session that answered leg 402)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-402:** every build step up to 86 is merged and ticked; **the build-out is done** (86c, PR #404, merge `3927f07`, ticked in `95e12b8`; Lablo 1.1.0 packages in `dist/packages`, not committed).
- **Leg 402 ended needs-you** ("pause till a TV is on, step 34, keep probing, or stop?"). **Answered on 2026-12-08** by a planning session with Omar:
  - **"ignore what needs tv, will not do it now":** the TV checks wait until he says a TV is on.
  - **Decision 16, a buyer's email (optional)** reverses decision 7's "no email": the code by email after paying, reminders 30/7 days before a 1-year pass ends, a "Lost your code?" page, TV-store buyers via a QR on the TV, an "It's a gift" tick (no reminders). Planned as **step 87** (phase 20, 13-14 legs), first in "Then, in order", before step 34.
  - The plan was checked against the code by a design agent and the plan-reviewer agent; its fixes are in step 87's "Design".
- **This session changed docs only** (RELAY.md: decision 16, superseded marks on 7 and 15, step 87, "Then, in order", step 34's "Added by step 87"; PLAN-2 §2's note on decision 7; this file). Committed and pushed on the relay branch.
- **The repo is PRIVATE.**

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md decision 16:** `grep -n "^16\. \*\*A buyer" RELAY.md` (about 8 lines).
2. **RELAY.md step 87:** `grep -n "### Phase 20" RELAY.md`, then read to "87a1" plus 87a1's own line. The "Design" bullets are the spec for every sub-step; read only the ones your sub-step needs ("Data", "Guards", "Retention" and "Reminders"' first sentence for 87a1).
3. **For 87a1, the code** (step 87's "Refine first against", the first three bullets): `apps/web/prisma/schema.prisma` 121-289, `apps/web/test/web-db.ts` 93-151, `apps/web/test/database.web.test.ts` 60-140 and its refusal tests, `apps/web/src/server/licence.ts` 205-330 (`countingLicence`, `tokenFor`), `apps/web/src/server/subscribe.ts` 90-125 (83c's tokens, which move onto `mail-token.ts` byte for byte).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -2` shows this handover's commit, then `95e12b8`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
   - The web DB: `pnpm web:db` (Docker) and `apps/web/.env` (local only, never production values).
2. **87a1, the table and the building blocks:**
   - Refine first: write into 87a1 what the code changed from the plan (column names that trip a guard, the exact CHECKs).
   - Tests first: seal round trip/tamper/wrong AAD; tokens can't cross purposes (`buyer-stop:` vs `subscriber-stop:`, and the `b`/`s` id prefixes); the CHECKs refused by Postgres; `ownerLicence` returning the stacked end past its end while `tokenFor` still treats an ended licence as none.
   - The migration is hand-written, stamped after `20261207120000_subscriber` (`20261208120000_buyer_mail`); `ls apps/web/prisma/migrations | sort`; then `pnpm --dir apps/web exec prisma generate`.
   - Mutation list written first (seal, the purpose check, the guard filters, `ownerLicence`'s past-the-end branch).
3. **The PR routine:**
   1. `scan.sh`;
   2. push while private;
   3. flip public, alone in its call;
   4. a bounded loop reading the visibility;
   5. `gh pr create`;
   6. wait for the run by id: `wait-runs.sh <run ids>` in the background;
   7. a known flake gets `gh run rerun <id> --failed` once, after the whole run ends;
   8. merge on green with `--merge`, alone in its call;
   9. main's `ffmpeg packages` push run, by its id (only when the PR touched what it watches);
   10. flip private, alone in its call;
   11. fetch and `merge --ff-only origin/main`;
   12. tick, plus a progress-log row.

   The scripts (scan.sh, poll.sh, steps.sh, wait-runs.sh) are in `C:/Users/Omarm/.claude/jobs/ab3f1f76/tmp/`: copy them to your job tmp. A web-only PR runs the web jobs only (path filters); `.github/scripts/changes.mjs` needs no edit for new files under `apps/web/`.
4. **Then 87a2, 87b1, … in order**, one per leg. End as `handover` at a natural stop, or make a mid-step stop at the context check.

## Verified vs not
- **Verified (2026-12-08):** the relay waited on leg 402 with nothing running (watcher alive); the worktree was clean at `95e12b8`; every TV-store purchase makes a household first (`apps/tv/src/licence/screens/buy.ts:330-337`); the TV's buy QR carries only the household id (`phone.ts:56`).
- **Not verified:**
  - Vercel cron on the plan step 34 picks (87c checks Vercel's own page);
  - Next 16's `after()` under `next start` (87b1; it sits behind `deps.later`);
  - whether Paymentwall accepts the widget with and without `email` (78w1's open question; never call their API);
  - every `[needs TV]` check (set aside).
- **Migrations and deploys:** none. DoD stages 3 and 4 are N/A until step 34.

## Gotchas
- **For step 87 (from the plan review):**
  - `plainSecretColumn` reads names only: `BuyerMail.sealedCode` must be named in `database.web.test.ts` beside `DiagReport.code` (:116), or a decryptable code slips past.
  - Forbidden column words include `email` (allowed by name for `Subscriber` and `BuyerMail` only), `pass`, `address`, `user`; columns containing `code`/`token` must end in `Hash` (hence `mailedAt`, `lostLinkAt`).
  - `countingLicence` returns null after the end (licence.ts:222): reminders and retention need the stacked end whatever the date.
  - The reissue must erase `sealedCode` and use up `lostTokenHash` inside its own transaction; the CLI refund (`licence-admin.ts:135-152`) must delete the buyer row too.
  - A new table with a FK to `Household`: its test file's `afterAll` deletes its rows (web test files share one database and wipe `Household`; memory iptv-web-backend-gotchas, leg 320).
  - A new page = `pageHeaders` + `phone-catalog.test.ts`' `headersWith` + `remote-origin.test.ts`' list.
- **Still true:**
  - Never end a reply on a status line without a tool call; waiting for a background notice is fine.
  - Foreground `sleep N; cmd` chains are blocked: use a bounded `for` loop with short sleeps, or `run_in_background`.
  - Never run prettier. Never `cd` (absolute paths, `git -C`, `pnpm --dir`).
  - Patch scripts go in files and run with `python -I`; commits go through `git commit -F`.
  - ESLint refuses a raw U+00A0 in a template literal. Never type a backslash-u: build it with `chr()` or `String.fromCharCode`.
  - Publish-safe: TEST-NET addresses, example.com, no rights-holder names (`test/rights-names.test.ts` after `git add`).
  - Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Heavy runs go one at a time. e2e:web locally only with fresh memory or `--workers=4`.
  - Never restart a reaped background command: use a CI dispatch run.
  - Playwright's list reporter on Windows prints `ok N` / `x N` rows.
- **Known CI flakes:** XX:59 text-fit and reminders; relay load counts; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161. Wait for the whole run, then `gh run rerun <run> --failed`.

## Working rules
- **Git:**
  - Never call EnterWorktree.
  - Work in the worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. The main checkout's `.wrangler/` is not ours.
  - Scoped `git add`, then `git diff --cached --name-only`.
  - The merge and each visibility flip run alone in their Bash call.
  - **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
- **Production:** nothing before step 34.
- **TV:** set aside by Omar (2026-12-08). The Samsung smoke due at leg 405 is skipped unless he says a TV is on. Never ask Omar to act at a TV.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md):
- §1's no-ID question;
- §2's calls;
- §3's counsel (87h adds the buyer-email items);
- §4's "Remain Session";
- §5's 50 live rooms;
- §6's step-34 migrations and the mail provider (now needed for purchases too);
- 84h's native reviewers;
- the two store tickets in `docs/store/payments-questions.md` (no answers yet).

## Carry-forward reminders for Omar
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), now including a mail provider for purchases.
- **His LG app:** keep Developer Mode's "Remain Session" on.
- **Remaining:** step 87 (13-14 legs), then step 34 (his), then the TV checks when he says a TV is on, then 46 and 47. The cap is 500.
- **No secret to rotate.**
