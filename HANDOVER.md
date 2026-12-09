# Lablo IPTV: relay leg 422 opening prompt (written 2026-12-09 by leg 421)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Decision 17 (Omar, 2026-12-09):** the domain is lablo.net; mail goes through Resend's free plan from `mail.lablo.net` (account, domain and key set up by Omar); he switches to ZeptoMail by hand near 80 a day. **Step 88** (RELAY.md phase 21) comes before step 34: 88a the sender, 88b the day's count and the 80-a-day warning. Step 34 still waits for Omar's word.
- **Leg 421 (2026-12-09): 88a's code is done and committed, not yet in a PR.** It stopped mid-step at the context check (272k).
  - `aa005e5` feat(web): `apps/web/src/server/resend-sender.ts` (`ResendMailSender`, `MailRefusal`, `resendSetupFrom`), `mail.ts`' `createMailSetup` on Vercel (`MAIL_ENV`), `daily.ts`' `watchQuota`, `service-request.ts`' `'RESEND'`, `eslint.config.js` (the file in `FETCH_ALLOWED_RULES`; `resend` in `OUTBOUND_LIBRARIES`), tests, runbook web.md, architecture.md "Built in step 88a".
  - `b4d963d` docs: RELAY.md 88a's "Leg 421" block (done / left) and progress row 421 (`partial`).
  - Verified locally: resend-sender 34, daily.web 31, subscribe.web 40 (Postgres), lint-web-outbound 175, full unit 546 files (20,733), typecheck, lint, rights-names. Mutation 59/59 (`artifacts/mutate88a.py`, log `artifacts/mutate88a-run1.log`), controls survived.
- **Legs 1-420:** everything to step 87 is merged and ticked; step 42's mock fix merged (PR #418, `add183c`). Step 42's TV parts and 41's wait for the LG.
- **The repo is PRIVATE.** Nothing is deployed and no production migration has run. DoD stages 3 and 4 stay N/A until step 34.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty; `log --oneline -4` shows this handover's commit, then `b4d963d`, `aa005e5`, `a0bac96`.
   - main lacks `79a22d0`, `a0bac96`, `aa005e5`, `b4d963d` and this handover's commit: they all ride 88a's PR.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE. No PR is open.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **Finish 88a: the PR**, as in "CI and the merge" below. The body is drafted at `artifacts/pr-body-88a.md` (gitignored; keep its last two lines). Title: `feat(web): the Resend sender (step 88a)`.
3. **Tick 88a** in RELAY.md (grep `Leg 421 (2026-12-09), a mid-step stop`: change "Left, in order" into the PR's result), add progress row 422, commit with `git commit -F`, push while private.
4. **88b** (RELAY.md: grep `88b. \*\*The day's count`, about 35 lines) if the leg still has room; otherwise hand over. Refine it first:
   - **Use Resend's own count:** `x-resend-daily-quota` (free plan only) and `x-resend-monthly-quota` hold the **used** count (docs, 2026-12-09); the format isn't in the OpenAPI file, so parse digits only and fall back to the Upstash `INCR` the step names when a header is missing. Resend's day is a **UTC calendar day** (say so in the runbook).
   - The 2xx branch of `ResendMailSender.call` (`resend-sender.ts`, `if (response.ok)`) is where the headers are read; the warning must never fail a mail.
   - ntfy's origin is pinned like Resend's (`serviceRequest` needs a new `ServiceName`, and the ntfy file joins `FETCH_ALLOWED_RULES` and `lint-web-outbound.test.ts` like resend-sender did: see leg 421's describe block there).
5. **When 88 is done:** end the leg as **needs-you** with leg 420's question: 1. step 34's accounts and keys are ready (docs/omar-checklist.md §1/§6), or 2. pause the run. Check the LG first (`pnpm --dir "<wt>/tools/device" exec ares-device --system-info --device tv`); if it answers, do the LG's open parts of 41 and 42 before asking.

## Read first (narrow: memory relay-leg-context-budget)
- RELAY.md: only 88a's Leg 421 block and 88b's lines (greps above).
- For 88b: `apps/web/src/server/resend-sender.ts` (the `call` method and the head comment), `daily.ts`' `DailyCounts`, `upstash-rate-limiter.ts` if the fallback counter is needed.
- Memory: iptv-mail-provider-resend ("API facts read 2026-12-09"), gh-pr-checks-watch-race, iptv-repo-public-lablo, mutation-script-windows (for 88b's mutation; reuse `artifacts/mutate88a.py`'s shape, runner `mutate87g1.py`).

## CI and the merge
Scripts in `C:/Users/Omarm/.claude/jobs/1e066b20/tmp/` (`scan.sh <wt>`, `poll9.sh <pr> 11 9`: bounded, about 9 min a call, exit 2 while pending; `wait-runs.sh <run ids>`). Copy them to your job's tmp folder.
1. Run the scan. Expected hits, all fakes: the test keys `re_FAKE_key_for_the_tests_88a` and `sk_FAKE_key_for_the_tests` under "key assignments"; example.com / lablo.example addresses; `info@lablo.net` and `hello@mail.lablo.net` in the runbook (public support inbox and the planned sender). 216.127.71.x is Paymentwall's public range, used by existing tests.
2. Flip the repo public, alone in its Bash call, then read the visibility in a bounded loop.
3. Push, open the PR, wait about 20 s, confirm the checks `changes` starts (11 when the TV jobs run; this PR touches apps/web, eslint.config.js and test/, so expect the full set).
4. Poll with `poll9.sh` until green (PR #417: web 21 min, e2e 3/3 23 min).
5. Merge with `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
6. Check main's `ffmpeg packages` run with `wait-runs.sh`.
7. Flip the repo private, alone in its call.
8. `git -C "<wt>" fetch origin` and `git merge origin/main`, then tick, row, commit, push while private.

## Verified vs not
- **Verified (leg 421, locally):** the list in Status. **Not yet:** CI on 88a's PR.
- **Never verified, by design until step 34:** a real Resend call (the key, `mail.lablo.net` sending, the `User-Agent` rule, real error bodies), Vercel's cron and `after()`, Paymentwall with `email`, a mail-tester score.
- **Still open from before:** the Samsung halves of 41 and 42; the LG's 8 h soak; holding LEFT; a large guide; the TV's own network cut; the buy QR's `&m=` and the reminders screen on a real TV (omar-checklist §6).
- **Migrations:** none since 87a1. `20261208120000_buyer_mail` has run only on local and CI test databases.

## Decisions taken (don't re-argue)
- **Leg 421 (88a):**
  - Spacing 200 ms a process (5/s, half the account's 10). A 429 rate refusal is retried once after `retry-after` up to 5 s (1 s when unreadable); a longer one is `MAIL_RATE` at once.
  - `MAIL_QUOTA` only for 429 `daily_quota_exceeded` / `monthly_quota_exceeded`; any other 429 is `MAIL_RATE`; other 4xx `MAIL_REFUSED`; everything else `MAIL_DOWN`.
  - The sender logs one line (status + Resend's error name, checked against `^[a-z_]{1,64}$`); Resend's `message` is never read (it can quote the address).
  - No `Idempotency-Key`: only a rate refusal is retried, and it never sent.
  - The daily job's quota stop wraps the run's sender (`watchQuota`); `deliverCodeMail` and `sendReminder` are unchanged. The quota-refused mail counts as failed, the rest as left.
  - `LABLO_SITE_ORIGIN` must be https on Vercel. `LABLO_MAIL_FROM` is plain ASCII (`Name <addr>` or `addr`, no quotes). The `resend` SDK is refused by the lint everywhere.
- **Earlier:** step 34 is skipped until Omar's word; keep the plan's order and don't offer TV-first again (Omar 2026-12-07); "ignore what needs tv" except the LG while it answers (2026-12-08); never re-argue "no email" (decision 16); never use or mention lablo.stream.

## Gotchas
- **From leg 421:**
  - The context check fired at 272k (threshold 270k), right after the mutation run. Reading Resend's docs through one web-fetch agent and its follow-up cost little; the mutation list (62) and its runner output were the big items. Start the PR early in the next leg.
  - `new Response(body, { status: 304 })` throws (null-body status): use 302 for a "non-2xx, non-4xx" case.
  - A fake `sleep` that records its ms without moving the clock shows the spacing cleanly: three concurrent sends at one instant give `[200, 400]`, since each `send` reserves its start synchronously.
  - `expect(fn).toThrow(new Error(msg))` matches the whole message: no regex escapes needed (the Write tool mangles some backslash escapes).
  - A test value that also appears in an error's example text (e.g. `Lablo`) fails a "never shows the value" check: pick values the hint can't contain.
- **From leg 419 and before:**
  - Never `cd` inside a Bash call except `cd "<wt>" && …` for vitest/playwright runs from the worktree root.
  - Seeding a household reminder by SQL: memory iptv-web-backend-gotchas, "Leg 419".
  - `/dev/mail?to=` lists sent mails; `POST /dev/mail?to=&refuse=1` makes the memory sender refuse.
  - Root e2e specs run under `-c playwright.web.config.ts --project=tv` and need a fresh `pnpm build:web`. remind.spec's cron tests are serial.
  - A PR run outlives the private flip. `artifacts/` is gitignored.
- **Test commands:** web unit `pnpm exec vitest run apps/web/test/<file>`; DB `pnpm test:web <name>.web` (Postgres container `lablo-web-postgres-1` is up); lint test `pnpm exec vitest run test/lint-web-outbound.test.ts`; full unit `pnpm exec vitest run` (about 100 s).
- **Still true:** never end a reply on a status line without a tool call; foreground `sleep` chains are blocked; never run prettier; commit through `git commit -F`; edit with Edit/Write; keep the repo publish-safe (TEST-NET, example.com, no rights-holder names); never call Paymentwall, Cloudflare, Resend or ntfy for real; never read or print Omar's key file; never deploy; run heavy commands one at a time and never edit sources while a mutation, e2e or full unit run is going.
- **Known CI flakes:** XX:59 text-fit and reminders; relay load counts; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161. Wait for the whole run, then `gh run rerun <run> --failed` once.

## Working rules
- **Git:** never call EnterWorktree; work in the worktree on the relay branch; the main checkout's `.wrangler/` is not ours; scoped `git add`, then `git diff --cached --name-only`; the merge and each visibility flip run alone in their Bash call; **never leave the leg with the repo public**; don't push while a PR from this branch is open.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
- **Production:** nothing before step 34.
- **TVs:** the LG only while it answers, muted after every launch; the Samsung stays set aside until Omar says it's on; never ask Omar to act at a TV.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md): step 34's accounts and keys (§1/§6: Resend's key into Vercel with `LABLO_MAIL_FROM`/`LABLO_MAIL_REPLY_TO`, `LABLO_MAIL_SECRET`, `LABLO_SITE_ORIGIN`, `CRON_SECRET`, the ntfy URL from 88b, an API base of 51 characters or fewer, the `buyer_mail` migration); §2's calls; §3's counsel; §4's "Remain Session"; §5's 50 live rooms; 84h's native reviewers; the two store tickets in `docs/store/payments-questions.md`.

## Carry-forward reminders for Omar
- Step 88 (Resend) is being built: 88a's code is done, its PR next; 88b after. Step 34 needs his word after that.
- Most urgent in the checklist: the Samsung Partner application, the store tickets, the publishing company and counsel, step 34's accounts and keys.
- His LG: Lablo 1.1.0 (`1c59297`) installed with his data kept; keep Developer Mode's "Remain Session" on.
- The cap is 500. **No secret to rotate.**
