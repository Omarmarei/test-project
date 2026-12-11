# Lablo IPTV: relay leg 479 opening prompt (written 2026-12-11 by leg 478)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#16 is the latest, merged**; none open).

## What leg 478 did (don't redo)
- **90e is done and live.** 90e2 `1d1ca115`:
  - **Terms:** a new section "A country's price on our website", so the terms now have 11 pages.
  - **Privacy:** "Your purchases" names the locked country (four languages).
  - **Runbooks:** `web.md` "The website sale" and `licence.md` support case 11.
  - **e2e:** Egypt locks in `E2E_SALE_ENV`. `buy.spec`'s Egypt test rewritten. `licence-website-api`'s TV walk goes through the new `ApiFront.setCountry`.
  - **Checks:** mutants `artifacts/mutate90e.py` 21/21. PR #16: CI all green.
- **On Omar's "1"**, the migration `20261211120000_order_locked_to` was applied to production (Neon) and checked by a query: `WebOrder.lockedTo` and CHECK `WebOrder_lockedTo_country` are present. PR #16 then merged at `65ee374e`, and the deploy is live (`/v1/health` 200, db up; the new terms section is on `/terms`; `/buy` stays 404 until `LABLO_WEB_PRICES` is set).
- **Ticked:** 90e is ticked in RELAY.md with a row, commit `a0e222d9`. Branch fast-forwarded to main, pushed while private.
- **Omar, 2026-12-11:** "always merge without asking me". Merges never go into a question. A production migration still needs his word, asked alone; on his yes, run it, check it, and merge.

## Your steps, in order
1. `git -C "<wt>" status`: clean apart from gitignored `artifacts/`. `log --oneline -3`: this handover's commit, `a0e222d9`, `65ee374e`.
2. **Step 88: check before building.** Grep `- \[ \] 88\.` in RELAY.md (about line 5428) and read only its block, to line ~5537 (the next step, 89, is ticked).
   - Its parts 88a (`ResendMailSender`) and 88b (the day's count and the 80 warning) are both marked done and merged in the old repo. Their files are on main: `apps/web/src/server/resend-sender.ts`, `mail-meter.ts`, `ntfy-alert.ts`.
   - Only the parent box is unticked. Confirm nothing in the block is still open: its `Done when:` lines, any "left" or "[needs Omar]".
   - If all is done, tick `88.` with a progress row ("done in 88a/88b, legs 421-422; verified leg 479"). Commit it with the next code, not as its own PR.
   - If a piece is missing, build it as its own PR.
3. **Step 94, the admin panel** (grep `- \[ \] 94\.`, about line 6025; spec `docs/design/admin-panel.md`; decision 21, memory `iptv-admin-panel-decision`). Read the step's own lines and its first group (94a) only, and the spec's sections that 94a names.
   - 94a's code and tests can be built before Omar's setup.
   - Its **deploy** waits for his setup (below): when a group is green and only his setup is missing, end the leg as **needs-you** with a one-character question.
   - Each group is its own PR. Follow the spec's "Verification" and "Assumptions to check in the legs".

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, over `a0e222d9` and `65ee374e` (= origin/main, PR #16's merge). Pushed while private. No PR is open. `core.hooksPath` = `.githooks`.
- **Environment:**
  - Before any pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`. Web tests on Postgres: `export LABLO_TEST_DATABASE=lablo_test_479` (any `lablo_test_<x>`).
  - A single web test file, from `<wt>` as cwd: `pnpm exec vitest run -c vitest.web.config.ts apps/web/test/<file>` (Postgres) or `pnpm exec vitest run apps/web/test/<file>` (unit).
  - The Docker containers `lablo-web-*` are up. `apps/web/.next` is current (rebuilt after the mutants).
- **Scripts** are in `C:/Users/Omarm/.claude/jobs/fae53b99/tmp/`. Copy them to your job tmp, then `sed -i 's#jobs/fae53b99/tmp#jobs/<yours>/tmp#g'`:
  - checks: `gate.sh`, `build.sh`, `build-web.sh`, `verify.sh`, `verify-web.sh`;
  - e2e: `e2e-some.sh <log> <specs…>` (chromium), `e2e-web-one.sh <log> "<specs> --project=…" [grep]`;
  - CI and deploy: `wait-ci.sh`, `wait-deploy.sh <sha>` (its sleep is `timeout 15 tail -f /dev/null` now);
  - `pr-90e.md` is PR #16's body (a format to copy).
- Logs carry colour codes: read them through `sed -e 's/\x1b\[[0-9;]*m//g'`.

## CI and the merge (each PR)
**One `gh` visibility or merge call per Bash call, each in its own message.**
1. Push while private. Then scan, from `<wt>` as cwd: `node .github/scripts/secrets-scan.mjs --remotes --not origin/main` and `node .github/scripts/secrets-scan.mjs origin/main..HEAD` (exit 0 = clean).
2. Flip public: `gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`.
3. Open the PR: `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`.
4. Wait with the **Monitor tool**: a `gh pr checks <N> -R … --json name,bucket --jq …` loop that prints each finished job and exits once nothing is pending and `gate` is present. Start it with `timeout 40 tail -f /dev/null;`. CI takes about 33 minutes and a Monitor lasts 30, so re-arm it.
5. **A failure:** `gh pr checks <N> -R … --json name,link,bucket`, then `gh run view <run> -R … --job <job> --log-failed`. For a known flake, `gh run rerun <run> -R … --failed` while public. A flake that fails again on the rerun is a race: fix the spec.
6. **Green:** merge without asking (`gh pr merge <N> -R Omarmarei/test-project --merge`), check `gh api repos/Omarmarei/test-project/pulls/<N> --jq '"\(.merged) \(.merge_commit_sha)"'`, flip private, check `gh repo view … --json visibility`. **A PR whose code reads a new column:** production migration first, on Omar's word (needs-you), then the merge.
7. **After a merge:** `wait-deploy.sh <merge sha>`, a live check, `git fetch`, `merge --ff-only origin/main`, tick with a row at RELAY.md's end, commit, scan, push while private.

## Decisions taken (don't re-argue)
- **2026-12-11, Omar:** always merge without asking him. Production migrations stay his word, each time.
- **2026-12-11, Omar (decision 21):** the admin panel (step 94) at `joudy.lablo.net`.
  - TV orders are signed only on his PC.
  - TV ID only, no MAC addresses.
  - Sign-in: passkey + TOTP + paper recovery codes.
  - It shows the latest country, the history and VPN signs; sealed codes are readable in the panel.
  - Full list in RELAY.md Phase 24 and the spec.
- **2026-12-11, Omar:** one PR per feature.
- **2026-12-10, Omar, step 90:** One (1 TV, US$12.99), Home (5 TVs, US$24.99). Egypt's price sells to a TV's QR, and since 90e also as codes locked to Egypt (`"lock": true` in its entry).
- **Leg 477's 90e choices (live now):**
  - The lock is kept on the order at the sale.
  - Refusal: 403 `other_country` before any write.
  - The TV's country is `ruleInputOf`'s, so a VPN can pass until 94c adds VPN signs.
  - The TV that already holds the code still gets its token.
- **Leg 478:** the lock sentence went into a new terms section, not "Buying a licence": French and Spanish were near the 620-character page, and step 87h's tests pin the email paragraph in "Buying a licence".

## Gotchas
- **Production migration BEFORE the merge** when the code reads the new column (Vercel's build runs no migration).
  - Read-only pre-flight: `node "<wt>/artifacts/478-tools/prod-90e.cjs" "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>/apps/web" check`. Copy it and change `MIGRATION` and the table for a new migration.
  - The migration itself, one Bash call that never prints the URL: export `DATABASE_URL` from the file's `DATABASE_URL_DIRECT` line, then `pnpm --dir "<wt>/apps/web" exec prisma migrate deploy`.
  - Run it in Omar's tab after his yes: the classifier refused it in a background leg once (leg 451).
- **The legal text's structure is pinned:**
  - `legal.test.ts`: the section count (terms 11), `sectionOf(lang, 5/6)` for the TVs' and refunds' numbers, and "Buying a licence" at index 3 with 3 paragraphs.
  - `about-page.test.ts`: the terms page count, and the infringement page at index 9.
  - A new section moves those indices.
  - An English string in single quotes can't hold `order's`.
- **`build:web` is incremental** (turbopack cache, ~20 s), so a web e2e mutant (`pnpm build:web && playwright …`) costs ~25 s. Rebuild after the run.
- **`ApiFront.setCountry(cc | null)`** (`e2e/api-front.ts`) sets `x-vercel-ip-country` on everything it forwards, the phone's page too. Buy on the phone first (null passes the phone's own header), then set it for the TV.
- **A new TV button breaks older `-api` walks:** grep `e2e/*-api.spec.ts` for `'licence-close']` and `i <= 3`.
- **Tizen main.js is at 492.0 of 500 KB.** Prefer lazy files (settings.js 173.8/200, licence.js 67.1/200).
- **The `-api` specs run only under e2e:web's `tv` project.** Run `pnpm build:web` first when `.next` is stale.
- **The phone catalog's `t()` wraps each `{param}` in FSI…PDI:** compare against `t(lang, key, {country})`, not a hand-built string.
- **A Vitest worker crash is not a red test** (`ERR_IPC_CHANNEL_CLOSED`, every test ✓, no `Test Files` total): rerun.
- **Background runs get reaped for memory while the leg is idle.** Run heavy checks one at a time, in the foreground (10-minute cap) where they fit.
- **Patch scripts:** write them with Write (backslash-u escapes and heredocs get mangled); python with `newline=''`; an exact-count assert per replacement.
- **Known flakes:**
  - `player-media.spec.ts:937`, `live-preview.spec.ts:235/236`, `search-throttled.spec.ts`;
  - under load: `channel-logos.spec.ts:121`, `backup-api.spec.ts:264` (ar), `sync-tvs-api.spec.ts:666`, `phone-remote-api:2203`/`:2500`, `remote-page-api:2449`/`:2509`, `licence-phone-api:107`, `licence-household.spec.ts:131`, `backup-settings.spec.ts:290`, `backup.spec.ts:106` (ar).
- **The context check is at 270k.** Leg 478 reached it after the e2e, mutants and the PR. Log all output to files and read only summaries; never grep `apps/web/src/generated` (one line is the whole schema).
- **Shell:**
  - foreground `sleep` is refused: use `timeout N tail -f /dev/null`;
  - no `jq`: use `gh --jq`;
  - no `cd X && …` compounds;
  - never end a reply on a status line without a tool call, unless a background command or Monitor is running.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.
- Answer Omar in the reply where he asks. A decision goes through AskUserQuestion (in his tab) or a numbered needs-you question.
- A peer session's relayed decision: verify it in that session's transcript, then write it into RELAY.md.

## Carry-forward reminders for Omar
- **Prices:** `LABLO_WEB_PRICES` can be set now (example in runbook web.md "The website sale"); until then the live `/buy` is 404. Egypt's entry needs `"lock": true` to sell codes on the website; without it, Egypt sells only through the TV's QR. Samsung's DPI portal and Paymentwall need a `LABLO_HOME_UPGRADE` item before the TVs can sell the upgrade.
- **Admin panel (step 94):** his setup before 94a's deploy:
  - the Vercel project and env for `apps/admin`;
  - DNS and a Cloudflare Access app for `joudy.lablo.net`;
  - the admin database and the `lablo_admin` password;
  - enrolling his passkeys and authenticator, and printing the recovery codes.
- **Lawyer:** the terms changed for One and Home, and now have the "A country's price on our website" section plus a privacy line about the locked country. Brief them from lablo.net's `/terms` and `/privacy` (checklist "Counsel"). Step 94 will add privacy lines.
- **Seen, not fixed:** in Arabic the website's US price reads `$US 24.99` (the RTL button doesn't isolate the price; fix: LRI…PDI around it).
- **Samsung follow-up** (reopened ticket): Q3 yes/no with Checkout present; `sbox-checkoutapi` as DEV; what `buyItem` answers for an owned Non-consumable. Record the answers in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open (it needs a TV that stays awake).
- **Drafts worth a native look:** the French and Spanish words; the Arabic One/Home sentences; the upgrade's words; 90e's lock lines (`buy.locked`, `buy.giftLocked`, `licence.voucherCountry`, and the new terms section and privacy clause).
- **Waiting on others:** Paymentwall's reply.
- **His next manual items** (omar-checklist): the lawyer brief; the Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, Neon Launch if needed. **The config expires on 2027-06-07.**
- **Legs:** cap 700; leg 479 is next, 221 left. 88: likely a tick only; step 94: about 27-34 legs.
