# Lablo IPTV: relay leg 472 opening prompt (written 2026-12-11 by leg 471)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#13 is the latest, merged**; none open).

## What leg 471 did (don't redo)
- **90b4 is done and ticked: PR #13 merged as `8cb6084e`.**
  - Vercel deployed it. Live: `/v1/health` 200, `/remind` and `/remind/confirm` 404, `/buy` 404 (no `LABLO_WEB_PRICES`), `/remind/stop` 200 (for mails already sent), and the home page names no pass, lifetime or reminder.
  - Checks:
    - build:tv: Tizen main.js 491.9/500 KB.
    - TV e2e: `licence-phone-api` 2, `licence`/`licence-buy`/`licence-phone` 10, `text-fit` 8.
    - verify:web: test:web 601, e2e:web 240 + 3. Two of the three were `licence-samsung-api`'s `openBuy`, which still counted the removed "Get reminders by email" button; fixed in `ed48347e`. The third, `phone-remote-api:2500`, was a load flake: it passed alone.
    - CI: e2e 3/3 failed only on text-fit at 11:59 UTC (the XX:59 flake) and was green on `gh run rerun --failed`.
- **90b5 written and committed in `a26f61f9`, not yet in a PR.** RELAY.md's 90b5 block has a full "Progress (leg 471" line. In short:
  - Constants: `LICENCE_TERMS.oneTvs` (1, pinned to `LICENCE_KINDS.one.tvs`; a guard asks for a rewording if it changes). `BUYER_MAIL_FACTS` lost `remindDays` and `keptAfterEndDays`. `LEGAL_UPDATED` is `2026-12-11`.
  - The terms and privacy texts in four languages name One and Home:
    - who takes a One when its TV leaves the code;
    - a refunded One ends its upgrade;
    - an email comes only with a website code: no reminders, no address from a TV, no confirmation;
    - the gift tick is no longer named.
    - Every section is under 620 characters.
  - Tests in `legal.test.ts`:
    - new: no pass or lifetime wording in any language, and the One/Home names;
    - updated: the buyer-mail pins.
  - Docs:
    - dated decision-20 notes in PLAN-2 §2, §4 and §6.1, in PLAN.md's phase-2 note and in architecture.md's licence design;
    - ADR-016 gained "Amendment: One and Home";
    - web.md: reminder mails taken out;
    - store docs: beta.md (the Home voucher and the email), lg-/samsung-submission, samsung-tester-notes, screenshots.md;
    - also site-redesign.md, and release-check's placeholder `<home voucher>` (was `<lifetime voucher>`).
  - Lablo-docs `e553a74` (pushed): the lawyer item, the price item's notes (90d's per-country floors were dropped), and payments-questions' decision-20 line.
  - Gate green: lint, typecheck, `pnpm test` 21063 (+14 skipped); rights-names and release-check green after `git add`.
- RELAY.md: 90b4 ticked, 90b5's progress, the 471 row: `6f7e8ba8`. Pushed while private; the repo is **PRIVATE**.

## Your step: finish 90b5 (check, PR, merge)
1. `git -C "<wt>" status`: clean apart from gitignored `artifacts/`. `log --oneline -4` should show this handover's commit, then `6f7e8ba8`, `a26f61f9`, `8cb6084e`.
2. Read only RELAY.md's 90b5 block: grep `Progress (leg 471` (one long line). Its "Left, in order" is your list.
3. The done-when grep: `grep -rn -i "lifetime\|1-year pass" docs packages/protocol/src`. What remains should be history:
   - ADR-019's body;
   - architecture.md's "Built in step N" notes (a decision-20 note now heads its licence design, line ~2330);
   - PLAN.md's competitor table;
   - PLAN-2's original lines, each with a dated note;
   - protocol's negative tests and samples;
   - `runbooks/config.md`'s "cache lifetime".

   Fix anything that still states the pass or lifetime as current.
4. `docs/store/listing-*.md`: the paid paragraph has said One and Home since 90b4a. Check once (`test/store-listings.test.ts` is green).
5. Optional, if cheap: e2e of the TV's "About Lablo" legal page (grep `e2e/` for `legal`) and `e2e:web`'s `legal.spec.ts` (web build first). The legal text changed; the unit tests pin the content.
6. The PR. 90b5 is docs, legal text and tests, so the full `pnpm verify` isn't needed beyond CI. Then:
   - body: the changes above and the checks (gate, rights-names, the section lengths);
   - CI, merge, and a live check that `https://lablo.net/terms` and `/privacy` name One and Home with no reminders (curl and grep `One` / `Home` / `reminder`);
   - tick 90b5 with a row appended at RELAY.md's end.
7. Next after 90b5: **90c1** (the upgrade's purchase paths, 1 leg), **90c2** (the upgrade on the TV, 2 legs), **90e** (its migration needs Omar's word; drop `BuyerReminder` and the household columns there), **88**, then **93** (the admin-panel question: the leg that ticks the last other relay-buildable step ends as needs-you with it).

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `6f7e8ba8`, `a26f61f9` and `8cb6084e` (= origin/main). Everything is pushed while private. No PR open. `core.hooksPath` = `.githooks`.
- **Environment:** before pnpm or node tools, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path). For e2e: `export LABLO_E2E_PORT=5395`.
- **Scripts** in `C:/Users/Omarm/.claude/jobs/1ed2804a/tmp/`. To use one, copy it into your own job tmp and change its `T=` with Write:
  - `gate.sh` (lint, typecheck, `pnpm test`, logged to `gate-*.log`), `build.sh`, `verify-web.sh`;
  - `e2e-some.sh <log> <specs>` (chromium) and `e2e-web-one.sh <log> "<specs> --project=tv" [grep]`;
  - `wait-ci.sh <PR>` and `wait-deploy.sh <sha>`;
  - `lens.ts`: every legal section's length. Run it with `node <wt>/node_modules/.pnpm/tsx@4.23.15/node_modules/tsx/dist/cli.mjs lens.ts`.
  - The patchers `legal90b5*.py`, `docs90b5.py` and `relay471.py`: exact strings, each must match once; write nothing on a miss.

## CI and the merge (every PR)
**One `gh` visibility or merge call per Bash call, each in its own message.**
1. Scan: `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` and `... origin/main..HEAD` (exit 0 = clean).
2. Flip public: `gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`.
3. `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`.
4. `wait-ci.sh <N>` in the background (15 checks with `gate`, about 25-30 min).
5. A fix to an open PR: scan `origin/main..HEAD`, flip public, then push. Flip private while you work on it.
6. A failure: get the job's link with `gh pr checks <N> -R … --json name,link`, then `gh run view <run> -R … --job <job> --log-failed`.
   - Text-fit failing at XX:59 UTC (all its walks fail at once): `gh run rerun <run> -R … --failed` while still public.
7. Green, each its own call:
   - `gh pr merge <N> -R Omarmarei/test-project --merge`;
   - `gh api repos/Omarmarei/test-project/pulls/<N> --jq '.merged, .merge_commit_sha'`;
   - flip private;
   - `gh repo view … --json visibility`.

   No word from Omar needed.
8. `wait-deploy.sh <merge sha>` (Vercel about 60 s, then health 200).
9. `git fetch`, `merge --ff-only origin/main`, tick the step with a progress row **appended at RELAY.md's end**, commit RELAY.md alone (`git commit -F - -- RELAY.md`), scan, push while private.

## Decisions taken (don't re-argue)
- **2026-12-10, Omar, step 90:** Q1-Q7 all option 1. One (1 TV, US$12.99), Home (5 TVs, US$24.99).
  - Q1: a One covers the TV that paid or typed the code; if that TV leaves, the earliest-added uncovered TV takes it.
  - Q2: the pass is a support voucher only.
  - Q3: the beta voucher is Home.
  - Q6: the pass reminders go; the code mail and "Lost your code?" stay.
  - Q7: Egypt's price sells only to a TV's QR until 90e.
- **Leg 471's wording choices (Omar can overrule):**
  - The terms mention the upgrade "where it is offered" now, so 90c needs no new legal text.
  - The terms no longer mention the support's pass voucher or the gift tick: the sections must fit a TV page, and the gift tick now only changes the code mail's greeting.
- **Omar, 2026-12-11:** ask the admin-panel question again at the end of the plan (step 93).
- **Omar:** "Always merge without my confirmation." No more secrets reminders. Cap 700. Production migrations stay his word each time.

## Gotchas
- **Legal sections:** each must stay under 620 characters (paragraphs joined; a TV page) and hold 1-3 paragraphs, with the same count in every language as English. French and Spanish run about 15% longer than English. Measure with `lens.ts` (memory `iptv-legal-and-web-test-gotchas`). In legal-fr, `${NB}` needs a backtick string.
- **Removing a TV button breaks the `-api` specs that count buttons** (`licence/actions/N`). Plain `pnpm e2e` skips them, and only verify:web or CI's `web` job runs them: grep `e2e/*-api.spec.ts` for the counts.
- **`cutblock.py` cuts up to the stop line:** a method's doc comment above the stop goes with it. Read `git diff` after.
- **Edit/Write turn `\u00a0` into a raw no-break space** (memory `write-tool-raw-unicode-escapes`): use the files' `NB` constants.
- **`git commit -F - -- <path>`** commits only that path.
- **Web e2e mutants need `build:web` with the mutant in it, and again after.**
- **`BuyerReminder` has a composite primary key**, no `id`. The daily route sweeps every household row and claim.
- **Context check at 270k:** log e2e and test output to files and read them with `grep`/`tail`.
- **Memory pressure:** "exited unexpectedly (code=3221225794)" is a worker crash: rerun the later specs alone, and run heavy checks one at a time.
- **Known flakes:**
  - text-fit at XX:59 UTC;
  - `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts` (~245);
  - under load: `phone-remote-api:2203` and `:2500`, `remote-page-api:2449`, `licence-phone-api:107`, `licence-household.spec.ts:131`, `backup-settings.spec.ts:290`, `channel-logos.spec.ts:121`, `backup.spec.ts:106` (ar).
- **Shell:** foreground `sleep` is refused; no `jq` (use `gh --jq`); never run prettier; no `cd X && …` compounds; never end a reply on a status line without a tool call.
- **Answer Omar in the reply where he asks** (memory `answer-omar-in-chat`).
- **Secret files:** use `D:\My Secrets\Lablo\production.env` and `vercel.env` only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Prices:** set `LABLO_WEB_PRICES` only after 90b5 merges (the checklist's price item says so). The example value is in runbook web.md "The website sale".
- **Lawyer:** the terms changed for One and Home. Brief from lablo.net's `/terms` and `/privacy` once 90b5 is live (checklist "Counsel").
- **Admin panel:** step 93 asks him at the end of the plan: 1 keep the `pnpm licence` CLI, 2 plan a web panel.
- **Press these keys (92e, live)**, in `pnpm dev`:
  - Live, a group on the rail, then Search (or BLUE): "In <group>". DOWN goes to "Search everything".
  - Movies: UP to the magnifier.
- **Seen, not fixed:** in Arabic the website's US price reads `$US 24.99` (the price isn't isolated in the RTL button; SAR's is fine). Worth a small fix (an LRI…PDI around the price).
- **Samsung follow-up** (reopened ticket):
  - Q3 yes/no with Checkout present;
  - `sbox-checkoutapi` as DEV;
  - what `buyItem` answers for an owned Non-consumable.

  Record the answers in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open (it needs a TV that stays awake).
- **Drafts:** the French and Spanish words, the Arabic One/Home sentences (website, listings, and now the terms and privacy text) are worth a native look.
- **Waiting on others:** Paymentwall's reply.
- **His next manual items** (omar-checklist): the lawyer brief; the Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, Neon Launch if needed. **The config expires on 2027-06-07.**
- **Legs:** cap 700; leg 472 is next, 228 left. About 8-10 legs finish the relay-buildable work: 90b5 1, 90c1 1, 90c2 2, 90e 2-3 (with Omar's migration word), 88 about 2, then step 93's question.
