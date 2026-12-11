# Lablo IPTV: relay leg 477 opening prompt (written 2026-12-11 by leg 476)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#15 is the latest, merged**; none open).

## What leg 476 did (don't redo)
- **90c is merged: PR #15 (90c0 + 90c1 + 90c2), merge `ad204a74`.** The upgrade from One to Home on the website's QR and on the TV.
  - Finished 90c2: runbook `licence.md` "What support does" item 10, `docs/store/screenshots.md` row 14 (`&store-upgrade=`).
  - Checks: `pnpm build:tv` (licence.js 66.9 of 200 KB; **Tizen main.js 492.0 of 500 KB, 98%**), `pnpm verify` in parts, `verify:web`, mutants `artifacts/mutate90c2.py` 19/19 (local only: `artifacts/` is gitignored).
  - verify:web found two stale `-api` walks (`licence-paymentwall-api:156`, `licence-reinstall-api:167`): a One-covered TV's Licence page now has "Upgrade to Home" before "Close", and the focus returns to it after "Done". Fixed in `4518fb5e`.
  - CI's e2e 3/3 failed twice on `parental.spec.ts:71` (ar, then en on the rerun): a race from 92b. The rail's "Recently watched" comes with the asynchronous reread after the PIN, and line 185 read it once. Fixed with a poll (`e9de5fe8`). Third run: 15/15 green.
  - Merged, repo private again, Vercel success, `/v1/health` 200. The live `/buy` is 404 with or without `?h=`: the sale is off until `LABLO_WEB_PRICES` is set (unchanged), so the upgrade's live look waits for Omar's prices.
- **Omar answered step 93 with 2 (a web admin panel) and approved its plan** in his side session iptv-8f; a peer message relayed it. Leg 476 checked it in that session's transcript (`69d1ddac`: his dialog answers, "User has approved your plan"). Commit `5c06bf13`:
  - the spec copied to `docs/design/admin-panel.md` (its password-exposure line reworded as a threat, since the repo goes public during CI; the side session's "how this reaches the relay" section dropped);
  - RELAY.md: 93 ticked with its source; **Phase 24: decision 21** (ten points) and **step 94 (94a-94h)**, after the steps 93 waited for. Step 93's "end as needs-you with this question" no longer applies.

## Your steps, in order
1. `git -C "<wt>" status`: clean apart from gitignored `artifacts/`. `log --oneline -3`: this handover's commit, `5c06bf13`, `ad204a74` (= origin/main).
2. **Step 90e** (its own PR): grep `90e. \*\*Website codes locked` in RELAY.md and read that line plus the next one. Read nothing else in RELAY.md. It needs a migration (a nullable column on the order): **production migration only on Omar's word**; local and CI databases are fine. Plan it first (the files: `apps/web/src/server/sale.ts`, the redeem route in `apps/web/src/server/licence.ts`, `apps/web/prisma/schema.prisma`; grep `lock` and `QR_ONLY` or Q7 in sale.ts). 90e's `lock` and the QR-only rule are what step 94e later moves into the price book, so keep them in one place.
3. Then **88** (grep `- \[ \] 88.`; its own PR), then **94** (grep `- \[ \] 94.`; spec `docs/design/admin-panel.md`). 94a's code and tests can be built before Omar's setup; its deploy waits for his actions: end that leg as needs-you.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, over `5c06bf13` (93/94 docs), `ad204a74` (PR #15's merge = origin/main).
- Everything is pushed while private. No PR is open. `core.hooksPath` = `.githooks`.
- **Environment:**
  - Before any pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`. For web tests on Postgres: `export LABLO_TEST_DATABASE=lablo_test_477` (any `lablo_test_<x>`).
  - The Docker containers `lablo-web-*` are up. `apps/web/.next` was built by leg 476's verify:web (current for `apps/web`).
- **Scripts** are in `C:/Users/Omarm/.claude/jobs/e4199ab0/tmp/`. Copy them into your job tmp, then `sed -i 's#jobs/e4199ab0/tmp#jobs/<yours>/tmp#g'`:
  - `gate.sh` (lint, typecheck, test), `verify.sh`, `test-e2e.sh` (test then e2e), `build.sh`;
  - `e2e-some.sh <log> <specs…>` (chromium), `e2e-web-one.sh <log> "<specs> --project=tv" [grep]`;
  - `verify-web.sh`, `build-web.sh`, `wait-ci.sh <PR>`, `wait-deploy.sh <sha>`; `pr-body.md` is PR #15's (a format to copy).
- Logs carry colour codes: read them through `sed -e 's/\x1b\[[0-9;]*m//g'`. Web unit tests (`apps/web/test/*.test.ts`) run under the ROOT vitest config.

## CI and the merge (each PR)
**One `gh` visibility or merge call per Bash call, each in its own message.**
1. Push while private, then scan: `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` and `... origin/main..HEAD` (exit 0 = clean).
2. Flip public: `gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`.
3. `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`.
4. Wait with the **Monitor tool** (not a background loop: those get reaped for memory while idle). Leg 476's command printed each finished job and exited on `pending == 0` with `gate` present; start it with `timeout 40 tail -f /dev/null;` so the new head's checks register first. A 30-minute Monitor expires before CI ends (~33 min): re-arm it.
5. **A failure:** `gh pr checks <N> -R … --json name,link,bucket`; `gh run view <run> -R … --job <job> --log-failed`. A known flake: `gh run rerun <run> -R … --failed` while public. **A flake that fails again on the rerun is a race: fix the spec** (leg 476's parental fix).
6. **Green**, each its own call: `gh pr merge <N> -R Omarmarei/test-project --merge`; `gh api repos/Omarmarei/test-project/pulls/<N> --jq '"\(.merged) \(.merge_commit_sha)"'`; flip private; `gh repo view … --json visibility`. No word from Omar needed.
7. **After:** `wait-deploy.sh <merge sha>`, a live check, `git fetch`, `merge --ff-only origin/main`, tick with a row at RELAY.md's end, commit, scan, push while private.

## Decisions taken (don't re-argue)
- **2026-12-11, Omar (side session iptv-8f), decision 21:** the admin panel (step 94), at `joudy.lablo.net` (not admin.lablo.net). TV orders signed only on his PC (`pnpm sign-config sign --in <file> --days 365`); **TV ID only, no MAC addresses**; passkey + TOTP + paper recovery codes; latest country, country history, VPN signs (no address stored); generated codes sealed to an admin key and readable in the panel; the privacy text may change through the legal gate and counsel. Full list in RELAY.md Phase 24 and the spec.
- **2026-12-11, Omar:** one PR per feature (90c merged; 90e, 88 each their own).
- **2026-12-10, Omar, step 90:** Q1-Q7 option 1. One (1 TV, US$12.99), Home (5 TVs, US$24.99); Q7: Egypt's price sells only to a TV's QR until 90e.
- **Engineering choices (Omar can overrule):**
  - leg 475: a refused upgrade whose check finds a Home closes the Buy screen with no thanks;
  - leg 474: a covered TV is offered the upgrade alone; the start names a product only for the upgrade; a Samsung upgrade gets no pre-check;
  - leg 476: the admin spec's password-exposure line reworded for the repo copy.
- **Omar:** "Always merge without my confirmation." No more secrets reminders. Cap 700. Production migrations stay his word each time.

## Gotchas
- **A new TV button breaks older `-api` walks that new tests never run.** After adding or moving a Licence-page button, grep `e2e/*-api.spec.ts` for `'licence-close']` and `i <= 3`, and run every hit, or verify:web catches it late. A One-covered TV's page: `check, show, tvs, buy, close` (5); a Home TV's: 4. After a purchase's "Done" the focus returns to the button it began from.
- **Tizen main.js is at 492.0 of 500 KB.** A step that adds to main (not a lazy file) must read the budget lines; prefer a lazy file (licence.js has 133 KB of room).
- **The `-api` specs run only under e2e:web's `tv` project**, not plain `pnpm e2e`. `pnpm build:web` first when `.next` is stale or a web mutant ran.
- **Samsung purchases can't reach the real server in e2e** (DPI hosts hard-coded): the Samsung buy flow lives in the stand-in spec.
- **Every Buy-screen purchase runs a create first** (two `/v1/licence/household` POSTs for a TV that made its code earlier).
- **`paidFor` vs `paidArrived`:** a covered TV is `paidFor` at once, so any wait must pass the state from before the purchase.
- **A Vitest worker crash is not a red test:** `Unhandled Rejection … Channel closed` (`ERR_IPC_CHANNEL_CLOSED`) with every listed test `✓` and no `Test Files` total. Rerun `pnpm test`.
- **Background runs get reaped for memory while the leg is idle** (leg 476's gate run was). Don't restart a reaped run; check narrowly in the foreground (eslint on the touched files, root `tsc`, the specs touched).
- **Mutation runner:** `artifacts/mutate87g1.py`'s, imported by each step's script (`mutate90c2.py` is the latest; e2e:web groups need no TV build, Vite serves the TV source). Set `base.ENV['LABLO_TEST_DATABASE']` for Postgres groups.
- **A new spec that sets a reminder in the guide must use `e2e/reminder-clock.ts`**, or it fails at XX:59.
- **French catalogs put a no-break space (U+00A0) before `:`**. Edit/Write turn backslash-u escapes into raw characters. Write patch scripts with Write, never a heredoc.
- **Known flakes:** `player-media.spec.ts:937`, `live-preview.spec.ts:235/236`, `search-throttled.spec.ts`; under load: `channel-logos.spec.ts:121`, `backup-api.spec.ts:264` (ar), `sync-tvs-api.spec.ts:666`, `phone-remote-api:2203`/`:2500`, `remote-page-api:2449`/`:2509`, `licence-phone-api:107`, `licence-household.spec.ts:131`, `backup-settings.spec.ts:290`, `backup.spec.ts:106` (ar).
- **The context check is at 270k.** Leg 476 hit it at the merge. Log all test output to files and read only summaries.
- **Shell:** foreground `sleep` is refused (use `timeout N tail -f /dev/null`); no `jq` (use `gh --jq`); no `rev`; never run prettier; no `cd X && …` compounds; never end a reply on a status line without a tool call, unless a background command or Monitor is running.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.
- Answer Omar in the reply where he asks; a decision goes through AskUserQuestion.
- A peer session's relayed decision: verify it in that session's transcript, then write it into RELAY.md (memory `relay-peer-session-decisions`).

## Carry-forward reminders for Omar
- **Prices:** `LABLO_WEB_PRICES` can be set now (example in runbook web.md "The website sale"); until then the live `/buy` is 404. Its `upgrade` key now sells the upgrade on the QR. Samsung's DPI portal and Paymentwall need a `LABLO_HOME_UPGRADE` item before the TVs can sell it.
- **Admin panel (step 94):** his setup before 94a's deploy: the Vercel project and env for `apps/admin`; DNS and a Cloudflare Access app for `joudy.lablo.net`; the admin database; the `lablo_admin` password; enrolling his passkeys and authenticator; printing the recovery codes.
- **Lawyer:** the terms changed for One and Home; brief them from lablo.net's `/terms` and `/privacy` (checklist "Counsel"). Step 94 will add privacy lines (TV ID, countries, VPN check, blocking, amounts, sealed codes).
- **Press these keys (92e, live)**, in `pnpm dev`: Live, a group on the rail, then Search (or BLUE): "In <group>"; DOWN goes to "Search everything". Movies: UP to the magnifier.
- **90c (merged):** there is no desktop way to make a One code without the API. The e2e screenshots `licence-upgrade-en-{page,buy,paymentwall}` and `text-fit/*-licence-buy*` show it.
- **Seen, not fixed:** in Arabic the website's US price reads `$US 24.99` (the RTL button doesn't isolate the price; fix: LRI…PDI around it).
- **Samsung follow-up** (reopened ticket): Q3 yes/no with Checkout present; `sbox-checkoutapi` as DEV; what `buyItem` answers for an owned Non-consumable. Record the answers in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open (it needs a TV that stays awake).
- **Drafts worth a native look:** the French and Spanish words; the Arabic One/Home sentences; the upgrade's words on the website and the TV.
- **Waiting on others:** Paymentwall's reply.
- **His next manual items** (omar-checklist): the lawyer brief; the Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, Neon Launch if needed. **The config expires on 2027-06-07.**
- **Legs:** cap 700; leg 477 is next, 223 left. 90e: 2-3 legs (with his word on the migration); 88: about 2; step 94: about 27-34.
