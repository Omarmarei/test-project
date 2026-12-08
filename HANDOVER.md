# Lablo IPTV: relay leg 407 opening prompt (written 2026-12-08 by leg 406)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-402:** the build-out is done (every step to 86 merged and ticked). **Decision 16** (2026-12-08, a buyer's optional email) added **step 87** (phase 20), before step 34. Omar set the TV checks aside until he says a TV is on.
- **Legs 403-405** did 87a1, 87a2 and 87b1 (PRs #405-#407, all merged; main at `d1517c2` plus the tick `ed0b1ed`).
- **Leg 406 did most of 87b2 (the buy page's email box), then stopped at the context check (a mid-step stop).**
  - Commit `fdbdd74`: the work. Commit `0abbbf9`: the plan's mid-step note and a `partial` progress row. **Neither is pushed; there is no PR yet.**
  - **Green locally:**
    - typecheck (web and root); lint on the changed files;
    - unit `apps/web/test` 42 files plus `test/rights-names`;
    - test:web 21 files;
    - e2e `buy.spec.ts` plus `remind.spec.ts`, 25/25 on a fresh build;
    - the new views' screenshots looked at (en and ar at 320 px).
  - **Not done:**
    - the mutation run (`artifacts/mutate87b2.py`, written before any run, never run);
    - the PR, its CI, the merge;
    - the tick.
- **The repo is PRIVATE.** Nothing deployed; no production migration.

## Read first (narrow: memory relay-leg-context-budget)
- **RELAY.md step 87b2:** `grep -n "87b2. \*\*The buy page" RELAY.md` (about line 5075), then about 30 lines after it. They hold:
  - "Leg 406, mid-step stop": what is done, and what is left in order;
  - "Refined by the code": the names 87c onward build on.
- **`artifacts/mutate87b2.py`** (local only: `artifacts/` is gitignored). Read its docstring only.
- **Nothing else for the rest of 87b2.** Read code only when a mutant survives.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -4` shows this handover's commit (`docs: leg 407 handover…`), then `0abbbf9`, `fdbdd74`, `294404d`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
   - The web DB containers (`lablo-web-postgres-1` and the rest) were up; `pnpm web:db` if not.
   - `.next` was built from the committed code (not a mutant).
2. **The mutation run:** `python -I -X utf8 artifacts/mutate87b2.py run`, from the worktree root, in the background (31 entries):
   - groups u (buy.test.ts), w (subscribe.web), e (buy.spec's email tests, a fresh `build:web` each, about 1 min a mutant), each with a comment-only control;
   - never edit or commit while it runs: it holds mutants in the source files;
   - after it ends: `git status` must be clean, then `pnpm build:web` (group e leaves `.next` built from its last mutant);
   - a survivor gets a test (or a note why it is equivalent), and its group is run again.
3. **The PR routine.** The scripts (`scan.sh`, `poll.sh`, `steps.sh`, `wait-runs.sh`, `pr-body.md`) are in `C:/Users/Omarm/.claude/jobs/74c81022/tmp/`: copy them to your job tmp.
   1. `scan.sh <wt>`. The diff adds addresses at example.com only, plus the existing `LEGAL_CONTACT`.
   2. Push while private.
   3. Flip public, alone in its call.
   4. A bounded loop reading the visibility.
   5. `gh pr create`. A web-only PR runs 8 checks (3 skipped).
   6. Find the run id, then `wait-runs.sh <run id>` in the background.
   7. A known flake gets `gh run rerun <id> --failed` once, after the whole run ends.
   8. Merge on green with `--merge`, alone in its call.
   9. Wait for main's `ffmpeg packages` run by id while public (about 1 minute).
   10. Flip private, alone in its call.
   11. Fetch, then `merge --ff-only origin/main`.
   12. Tick 87b2 (replace the "Leg 406, mid-step stop" block with a "(Leg 406-407: PR #…, merge …)" note) and add a progress-log row.
4. **Then 87c (the daily route)**, only if this leg is still light; otherwise end as `handover`.

## Verified vs not
- **Verified (leg 406):** everything under "Green locally" above.
- **Not verified:**
  - the mutation run;
  - CI on the new e2e tests: the web job ran about 24 of its 35 minutes on PR #407, and the two new tests add about 6 s;
  - Vercel's cron for 87c;
  - Paymentwall with `email` (never call their API);
  - `after()` on Vercel;
  - every `[needs TV]` check (set aside).
- **Migrations and deploys:** `20261208120000_buyer_mail` ran only on local and CI test databases. Production gets it at step 34, with Omar's word. DoD stages 3 and 4 are N/A until step 34.

## Gotchas
- **From leg 406:**
  - **Next bundles a page and a route apart, each with its own copy of a server module.** The buy page's `mailOffered()` now makes the process's mail setup first, so `instanceof MemoryMailSender` in a route missed it (`/dev/mail` answered 404). It is now `isMemorySender` (a `Symbol.for` mark). Never use `instanceof` on `globalThis`-cached setup objects. (Memory: iptv-web-backend-gotchas, leg 406.)
  - **The e2e server can mail**, so `/buy` in e2e always has the box. Left empty, every order is as before (body `{product, lang}`).
  - **Two links in the lost-code paragraph:** `buy-support` now holds the lost link and the mailto, so a locator needs `a[href^="mailto:"]`. `buy-lost-link` points at `/buy/lost?lang=`, which does not exist until 87e2 (a dead link on main until then; nothing is deployed).
  - **`buy.privacy` is now the box's line**; the old line is `buy.privacyNoEmail` (no box). The old `buy.lostHelp` text is `buy.lostWrite`.
  - **Two runs only from the repo root:** web unit tests (`pnpm --dir <wt> exec vitest run apps/web/test/...`), since `apps/web` alone lacks the setup file; and e2e (`pnpm exec playwright test -c playwright.web.config.ts --project=phone <spec>`).
  - **Toolchain:** `toHaveText` compares `textContent`, so a label followed by a block `<span>` reads with no space ("…to:buyer@…"). An email input strips outer spaces itself (HTML value sanitization).
- **From leg 405:**
  - `after()` goes in the route file only (`later: (task) => after(task)`).
  - **87c's daily job** lists the due code mails itself (`sealedCode` set, no live claim, paid within `CODE_MAIL_RETRY_MS`), calls `deliverCodeMail(codeMailDeps, orderId, origin)` on each, then `expireCodeMails(client, now)`.
  - The code mail promises reminders 30 and 7 days before a pass bought for oneself ends: **87d keeps that promise.**
  - `SaleDeps.mail` is required (asked only with an address).
  - A hand-made `Licence` needs one owner, and `store = 'voucher'` iff `voucherHash`.
  - Query one `pg.Client` in sequence.
- **From legs 403-404:**
  - Raw `pg` writes a JS `Date` in this PC's zone: pass UTC strings.
  - A web test making `BuyerMail` household rows deletes them in its `afterAll`.
  - `signedId` throws a RangeError for an id of the wrong shape.
  - The refuse switch is per address (`POST /dev/mail?to=&refuse=1|0`).
  - The buyer stop answers 404 for a gone row.
  - A paid `WebOrder` needs `refHash`.
  - Sign buyer links with `E2E_MAIL_ENV.LABLO_MAIL_SECRET`.
  - `fits()` for link pages is in `apps/web/e2e/link-pages.ts`.
- **For step 87:**
  - Forbidden column words: `email` (allowed for `Subscriber` and `BuyerMail` only), `pass`, `address`, `user`. A `code`/`token` column ends in `Hash`.
  - A new page = `pageHeaders` + `phone-catalog.test.ts`' `headersWith` + `remote-origin.test.ts`' list.
- **Still true:**
  - Never end a reply on a status line without a tool call; waiting for a background notice is fine.
  - Foreground `sleep N; cmd` chains are blocked.
  - Never run prettier. Never `cd` (absolute paths, `git -C`, `pnpm --dir`).
  - Patch scripts go in files written with the Write tool and run with `python -I`; commits go through `git commit -F`.
  - French: U+00A0 before `:` and inside « », U+202F before `?`; build them with `chr()`. ESLint refuses a raw U+00A0 in a template literal.
  - Publish-safe: TEST-NET addresses, example.com, no rights-holder names (`test/rights-names.test.ts` after `git add`).
  - Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Heavy runs go one at a time.
  - Never restart a reaped background command.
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
- **TV:** set aside by Omar (2026-12-08). The Samsung smoke due at leg 410 is skipped unless he says a TV is on. Never ask Omar to act at a TV.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md):
- §1's no-ID question; §2's calls; §3's counsel (87h adds the buyer-email items); §4's "Remain Session"; §5's 50 live rooms;
- §6's step-34 migrations (including `buyer_mail`) and the mail provider (needed for purchases too);
- 84h's native reviewers (the buy page's new French and Spanish words are drafts too: the checklist's website-sale item names them);
- the two store tickets in `docs/store/payments-questions.md` (no answers yet).

## Carry-forward reminders for Omar
- **Most urgent in the checklist:** the Samsung Partner application (1 Dec); the store tickets (3 Dec); the publishing company and counsel (5 Dec); step 34's accounts and keys (10 Dec), including a mail provider for purchases.
- **His LG app:** keep Developer Mode's "Remain Session" on.
- **Remaining:** the end of 87b2, then 87c to 87h (about 9-10 legs), then step 34 (his), then the TV checks when he says a TV is on, then 46 and 47. The cap is 500.
- **No secret to rotate.**
