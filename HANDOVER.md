# Lablo IPTV: relay leg 404 opening prompt (written 2026-12-08 by leg 403)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-402:** the build-out is done (every step to 86 merged and ticked). **Decision 16** (2026-12-08, a buyer's optional email) added **step 87** (phase 20, 13-14 legs), before step 34. Omar set the TV checks aside until he says a TV is on.
- **Leg 403 did 87a1** (PR #405, merge `89eba00`, ticked in `7ee0aac`):
  - migration `20261208120000_buyer_mail` with `BuyerMail` and `BuyerReminder`;
  - `apps/web/src/server/seal.ts` and `apps/web/src/server/mail-token.ts`;
  - `BUYER_STOP_TOKEN` in `apps/web/src/remind/flow.ts`;
  - `stackedLicence`, `licenceAt` and `ownerLicence` in `licence.ts`;
  - the guard changes.
  - What the code changed from the plan is written under 87a1 in RELAY.md ("Refined by the code"). **Read it: later sub-steps use those names.**
- CI 8/8 on the first run; main's ffmpeg run green. **The repo is PRIVATE.** Nothing deployed; no production migration.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md step 87:** `grep -n "### Phase 20" RELAY.md`. Read:
   - the "Design" bullets your sub-step needs. For 87a2: "Stop", "Retention"'s last sentence, "Mail words", "No mail provider until step 34";
   - 87a1's "Refined by the code" block;
   - 87a2's own line.
2. **For 87a2, the code:**
   - `apps/web/src/server/mail.ts` 16-100 (`MemoryMailSender` at 35, `createMailSetup`, `mailSetup`);
   - `apps/web/src/server/dev-mail.ts` (whole, short);
   - `apps/web/src/server/subscribe.ts` 160-200 (links, `List-Unsubscribe`) and 279-310 (`postStop`, `subscribeRoute`);
   - `apps/web/src/app/v1/subscribe/stop/route.ts`, `apps/web/src/app/subscribe/stop/page.tsx`, `apps/web/src/subscribe/link-route.tsx`, `apps/web/src/subscribe/flow.ts`;
   - `apps/web/src/server/mail-token.ts` (whole, 60 lines);
   - `apps/web/next.config.ts`' `pageHeaders`;
   - `apps/web/test/remote-origin.test.ts:98`;
   - `apps/web/test/phone-catalog.test.ts` 320-370 (`headersWith`, the subscribe pages);
   - `apps/web/test/subscribe.web.test.ts`, for the route-test pattern (grep `postStop`).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -4` shows this handover's commit (`docs: leg 404 handover…`, or a fixup of it), then `7ee0aac` (the tick), then `89eba00` (the merge);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
   - The web DB containers (`lablo-web-postgres-1` and the rest) were up; `pnpm web:db` if not.
2. **87a2, the fake's refuse switch and the stop:**
   - **The refuse switch:** `MemoryMailSender` gets one; `POST /dev/mail?refuse=` sets it (404 on Vercel, like the rest of dev-mail).
   - **The stop route:** `POST /v1/buyer/stop?t=` plus the RFC 8058 one-click (body ignored). It checks the token with `signedIdOf(BUYER_STOP, …)`, then deletes **every `BuyerMail` row with that row's address**, and the `BuyerReminder` claims with `recipientHash(email, secret)`. 404 for a token that isn't live; 503 while `mailSetup()` throws (Vercel until step 34).
   - **The page `/remind/stop`** (en/ar/fr/es):
     - a button, never on load;
     - it warns that "Lost your code?" ends for that address;
     - `no-referrer`;
     - its CSP in `pageHeaders`.
   - **Breaks on purpose:** `remote-origin.test.ts:98` and `phone-catalog.test.ts`' header lists.
   - **Tests and mutation:**
     - tests first;
     - a mutation list written first (the token check, the delete's address filter, the claims' delete, the refuse switch, the Vercel 404);
     - `artifacts/mutate87a1.py` is a runner to copy (groups by test file, a comment-only control per group).
3. **The PR routine:**
   1. `scan.sh`;
   2. push while private;
   3. flip public, alone in its call;
   4. a bounded loop reading the visibility;
   5. `gh pr create`;
   6. wait for the run by id: `wait-runs.sh <run id>` in the background;
   7. a known flake gets `gh run rerun <id> --failed` once, after the whole run ends;
   8. merge on green with `--merge`, alone in its call;
   9. **main's `ffmpeg packages` run starts on every merge to main:** wait for it by id while the repo is public (about 1 minute);
   10. flip private, alone in its call;
   11. fetch and `merge --ff-only origin/main`;
   12. tick, plus a progress-log row.

   The scripts (scan.sh, poll.sh, steps.sh, wait-runs.sh) are in `C:/Users/Omarm/.claude/jobs/f4b00036/tmp/`: copy them to your job tmp. A web-only PR runs the web jobs only (media, engines and relay are skipped by path).
4. **Then 87b1, 87b2, … in order**, one per leg. End as `handover` at a natural stop, or make a mid-step stop at the context check.

## Verified vs not
- **Verified (leg 403):**
  - test:web 20 files and unit 536 files green; typecheck green;
  - 87a1's mutation 33/33 killed;
  - the HKDF key and a fixed-nonce seal match WebCrypto computed apart;
  - 83c's stop token is byte for byte the pre-87a1 one (pinned);
  - PR #405's CI green.
- **Not verified:**
  - Vercel cron on the plan step 34 picks (87c checks Vercel's own page);
  - Next 16's `after()` under `next start` (87b1; it sits behind `deps.later`);
  - whether Paymentwall accepts the widget with and without `email` (never call their API);
  - every `[needs TV]` check (set aside).
- **Migrations and deploys:** `20261208120000_buyer_mail` ran only on the local and CI test databases. Production gets it at step 34, with Omar's word. DoD stages 3 and 4 are N/A until step 34.

## Gotchas
- **From leg 403:**
  - **Raw `pg` writes a JS `Date` in this PC's zone (UTC+2)** into `timestamp(3)` columns, while Prisma reads UTC. In database.web tests, pass UTC strings (`'2027-12-08 10:00:00'`) or use Prisma.
  - **A web test that makes `BuyerMail` household rows must delete them in its own `afterAll`.** The household FK is RESTRICT, and other files wipe `Household`.
  - **`signedId` throws a RangeError for an id of the wrong shape** (`s…` vs `b…`). Make buyer ids with `b` + 32 lowercase hex; `newBuyerMailId` doesn't exist yet (87b adds it).
  - **A label + shape token:** a "skip the shape" mutant survives cross-purpose tests unless a test hand-makes a right-label signature with the other prefix (memory iptv-web-backend-gotchas, leg 403).
- **For step 87 (from the plan review):**
  - Forbidden column words include `email` (now allowed for `Subscriber` and `BuyerMail` only), `pass`, `address`, `user`. A column containing `code`/`token` must end in `Hash` (only `DiagReport.code` and `BuyerMail.sealedCode` are named exceptions).
  - The reissue must erase `sealedCode` and use up `lostTokenHash` inside its own transaction; the CLI refund (`licence-admin.ts:135-152`) must delete the buyer row too.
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
- §6's step-34 migrations (now including `buyer_mail`) and the mail provider (now needed for purchases too);
- 84h's native reviewers;
- the two store tickets in `docs/store/payments-questions.md` (no answers yet).

## Carry-forward reminders for Omar
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including a mail provider for purchases.
- **His LG app:** keep Developer Mode's "Remain Session" on.
- **Remaining:** step 87 (87a2 to 87h, about 12-13 legs), then step 34 (his), then the TV checks when he says a TV is on, then 46 and 47. The cap is 500.
- **No secret to rotate.**
