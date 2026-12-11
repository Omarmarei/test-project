# Lablo IPTV: relay leg 471 opening prompt (written 2026-12-11 by leg 470)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#12 is the latest, merged**; none open).

## What leg 470 did (don't redo)
- **90b4b, both halves committed in `b4cc41c6`** (86 files, +274 −4611):
  - The website half: leg 469's.
  - The TV half (Q6):
    - Deleted: `MailScreen.tsx`, `mail.ts`, `mail.test.ts`, `e2e/licence-mail-api.spec.ts`.
    - `LICENCE_ACTIONS` has no `mail`; `licenceActions(view, household, buy)`; `phoneLink(base, household, lang)` has no `&m=`.
    - Also gone: buy.ts' `mailLink`/`qrFits`, the engine's `licenceMailLink`, the licence worker's `mailLink`, data's `LicenceMailLink*` types, protocol's mail-link schemas, `MAIL_LINK_TOKEN`, `MAIL_LINK_MINUTES` and 12 samples, and the TV words `licence.mail*` (7 keys × 4 languages).
    - e2e: text-fit lost its mail walk; `licence-phone-api` now pins the QR as the bare `/buy?h=&lang=` and checks there's no `buy-remind` box; both playwright configs updated.
  - Docs: ADR-019 amended (Q6), architecture.md (step 87 section), runbook web.md "A buyer's email", and licence.md's voucher kinds (`one`/`home`; it still said `lifetime`).
  - New e2e:web test, buy.spec.ts "from Egypt": from EG, `/buy` shows `buy-none` and `/buy?h=` sells at EGP. `E2E_SALE_ENV` (apps/web/test/web-db.ts) gained `EG`.
- **Green:** build:web, eslint, root tsc, `-r typecheck`, the whole `pnpm test` (21062 + 14 skipped), rights-names, and e2e:web `buy`, `licence`, `lost-code`, `remind` (35).
- **Mutant A8** (`app/buy/page.tsx`'s route always `code`) was killed by the "from Egypt" test (the QR showed no offers). Restored and rebuilt.
- **Screenshots** `artifacts/screenshots/leg470-{code,tv}-{en,ar}-{412,1280}.png` (gitignored), looked at: Home first, the promise line, no reminders box, and the TV route asks no address.
  - Seen, not this step's: in Arabic the US price reads `$US 24.99`. `priceText`'s `US$ 24.99` isn't isolated inside the RTL button; SAR's price is fine. Worth a small fix later (an LRI…PDI around the price; the website runs on modern phones, so isolates work there).
- **Step 93 added** (Omar, in this leg's tab: "Remind me at the end of current plan legs of this question"): the leg that ticks the last other relay-buildable step ends as needs-you and asks him about a web admin panel (RELAY.md step 93 has the wording).
- RELAY.md progress and the 470 row: `a34ca959`. Both commits are pushed (scan clean, repo still PRIVATE).

## Your step: finish 90b4 (the TV checks, verify:web, the PR)
1. `git -C "<wt>" status`: clean apart from gitignored `artifacts/`. `log --oneline -3`: this handover's commit, `a34ca959`, `b4cc41c6`.
2. Read only RELAY.md's 90b4 block: grep `Progress (leg 470`, one long line; its "Left, in order" is your list.
3. `pnpm build:tv` (main.js was 492.2/500 KB on Tizen; this change frees some). Then the TV e2e the change touches, logged to files, one at a time:
   - `e2e/licence-phone-api.spec.ts`: web config (`playwright.web.config.ts`, project `tv`); it needs the current web build, which is current now.
   - `e2e/licence.spec.ts`, `e2e/licence-buy.spec.ts` and `e2e/licence-phone.spec.ts`.
   - `e2e/text-fit.spec.ts` alone (long; its licence walk lost the mail part, which sat between the Your TVs walk and the lock card).
4. `pnpm verify:web` (Docker is up: lablo-web postgres, s3, redis).
5. The PR:
   - Body: copy `C:/Users/Omarm/.claude/jobs/5cda2be1/tmp/pr-90b4.md` into your own job tmp and replace its `CHECKS` line with the real checks (the gate above, e2e:web 35, A1-A8 killed, the screenshots, build:tv and its sizes, the TV e2e, verify:web).
   - CI, merge, live check: lablo.net's home words; `/remind` now 404; `/buy` stays 404 while `LABLO_WEB_PRICES` is unset. Then tick 90b4.
6. Then **90b5**: terms and privacy. Remove `BUYER_MAIL_FACTS.remindDays` and `keptAfterEndDays` and the reminder sentences in `packages/protocol/src/legal-*.ts` (`legal.test.ts` pins them), then the listings and docs. After that come **90c1**, **90c2**, **90e** (its migration needs Omar's word; drop `BuyerReminder` and the household columns there), **88**, and **93** (the admin-panel question).

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `a34ca959` and `b4cc41c6`. All pushed while private. No PR open. `core.hooksPath` = `.githooks`.
- **Environment:** before pnpm or node tools, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path). For e2e: `export LABLO_E2E_PORT=5395`.
- **Scripts** in `C:/Users/Omarm/.claude/jobs/5cda2be1/tmp/`:
  - `gate.sh <files>` (build:web first unless `SKIP_BUILD_WEB=1`; logs `gate-*.log`, read each with `tail -n 1`).
  - `e2e-web-one.sh <log> "<specs>" [grep]`.
  - `mutantA8.py`.
  - `dellines.py` / `cutblock.py` / `p1.py` (exact-string patchers).
  - `pr-90b4.md`.
  - Older ones in `C:/Users/Omarm/.claude/jobs/adcdf4d5/tmp/`: `e2e-some.sh`, `build.sh`, `engines.sh`, `wait-ci.sh <PR>`, `wait-deploy.sh <sha>`.
  - To use one, copy it into your own job tmp and change its `T=` with Write.

## CI and the merge (every PR)
**One `gh` visibility or merge call per Bash call, each in its own message.**
1. Scan: `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (exit 0 = clean).
2. Flip public: `gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`.
3. `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`.
4. `wait-ci.sh <N>` in the background (15 checks, about 25 min).
5. A fix to an open PR: scan `origin/main..HEAD`, flip public, then push. Flip private while you work on it.
6. A failure: `gh run view <run> -R … --job <job> --log-failed`. Text-fit failing near XX:59 UTC: flip public, `gh run rerun <run> -R … --failed`.
7. Green, each its own call: `gh pr merge <N> -R Omarmarei/test-project --merge`; `gh api repos/Omarmarei/test-project/pulls/<N> --jq '.merged, .merge_commit_sha'`; flip private; `gh repo view … --json visibility`. No word from Omar needed.
8. `wait-deploy.sh <merge sha>` (Vercel about 60-90 s, then health 200).
9. `git fetch`, `merge --ff-only origin/main`, tick the step with a progress row **appended at RELAY.md's end**, commit RELAY.md alone, scan, push while private.

## Decisions taken (don't re-argue)
- **2026-12-10, Omar, step 90:** Q1-Q7 all option 1. One (1 TV, US$12.99), Home (5 TVs, US$24.99).
  - Q6: the pass reminders go; the code mail and "Lost your code?" stay.
  - Q7: Egypt's price sells only to a TV's QR; there are no Egyptian website codes until 90e.
- **Engineering choices for 90b4's PR body (Omar can overrule; already in `pr-90b4.md`):**
  - Leg 468's: Home first; Egypt without a QR gets "not sold in your country"; the `upgrade` price is accepted now; `buy.refund` was folded into the promise line.
  - Leg 469's: no migration; an old QR's `&m=` is ignored; the stop page keeps `/remind/stop`.
- **Omar, 2026-12-11 (this leg):** ask the admin-panel question again at the end of the plan: step 93.
- **Omar:** "Always merge without my confirmation." No more secrets reminders. Cap 700. Production migrations stay his word each time.

## Gotchas
- **`cutblock.py` cuts up to the stop line:** when the stop marker is a method's signature, its doc comment above goes too. Leg 470 lost `licencePaymentStart`'s comment that way and put it back. Use the next member's comment as the stop, and read `git diff` after.
- **Edit/Write turn `\u00a0` into a raw no-break space** (memory `write-tool-raw-unicode-escapes`): French web catalog lines have one before `:`. Replace a catalog line by key with a regex, and check with python `ascii()`.
- **`git commit -F - -- <path>`** commits only that path.
- **Web e2e mutants need `build:web` with the mutant in it and again after** (`mutantA8.py` does both; about 4 minutes).
- **`BuyerReminder` has a composite primary key, no `id` column:** the capped delete uses `ctid`.
- **The daily route sweeps every household row and claim**, so an e2e that seeds one races it.
- **The TV's French catalog types the straight apostrophe, the website's the curly one** (`’`): `test/buy-words.test.ts` maps it.
- **Context check at 270k:** log e2e and test output to files and read them with `grep`/`tail`. Screenshots cost about 3-5k each: look at 3 or 4.
- **Memory pressure:** "exited unexpectedly (code=3221225794)" is a worker crash: rerun the later specs alone, and run heavy checks one at a time.
- **Plain `pnpm e2e` skips the media and `*-api` specs** (CI's `web` job runs the `-api` ones).
- **Known flakes:**
  - text-fit at XX:59 UTC;
  - `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts` (~245);
  - under load: `phone-remote-api:2203`, `remote-page-api:2449`, `licence-phone-api:107`, `licence-household.spec.ts:131`, `backup-settings.spec.ts:290`, `channel-logos.spec.ts:121`, `backup.spec.ts:106` (ar).
- **Shell:** foreground `sleep` is refused; no `jq` (use `gh --jq`); never run prettier; no `cd X && …` compounds; never end a reply on a status line without a tool call.
- **Answer Omar in the reply where he asks** (memory `answer-omar-in-chat`): leg 468's admin answer sat only in a handover note and he never saw it.
- **Secret files:** use `D:\My Secrets\Lablo\production.env` and `vercel.env` only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Admin panel:** answered in leg 470's tab (admin is the `pnpm licence` CLI; runbook `docs/runbooks/licence.md`). Step 93 asks him again at the end of the plan: 1 keep the CLI, 2 plan a web panel.
- **Press these keys (92e, live now)**, in `pnpm dev`:
  - Live, a group on the rail, then Search (or BLUE): "In <group>". DOWN goes to "Search everything".
  - Movies: UP to the magnifier.
- **Prices:** set `LABLO_WEB_PRICES` only after 90b4 and 90b5 merge (until then the privacy text still names the pass reminders). The example value is in runbook web.md "The website sale".
- **Samsung follow-up** (reopened ticket):
  - Q3 yes/no with Checkout present;
  - `sbox-checkoutapi` as DEV;
  - what `buyItem` answers for an owned Non-consumable.

  Record the answers in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open (it needs a TV that stays awake).
- **Drafts:** the French and Spanish words, and the Arabic One/Home sentences on the website and in the listings, are worth a native look.
- **Waiting on others:** Paymentwall's reply.
- **His next manual items** (omar-checklist): brief the lawyer (One and Home, 90b5); the Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, Neon Launch if needed. **The config expires on 2027-06-07.**
- **Legs:** cap 700; leg 471 is next, 229 left. About 9-11 legs finish the relay-buildable work: 90b4 1, 90b5 1-2, 90c1 1, 90c2 2, 90e 2-3 (with Omar's migration word), 88 about 2, then step 93's question.
