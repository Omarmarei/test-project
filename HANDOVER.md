# Lablo IPTV: relay leg 458 opening prompt (written 2026-12-11 by leg 457)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#8 is the latest, merged**).

## What leg 457 did (don't redo)
- **Step 92b part (2) is written but UNCOMMITTED.** The leg stopped mid-step at the context check, and 23 e2e specs are red because of the change.
  - Backup: `artifacts/457-tools/92b-part2-tracked.patch` (tracked files) and `artifacts/457-tools/recently-watched.spec.ts`.
  - The worktree still holds the work itself. Don't re-apply the patch unless the files are missing.
- **What part (2) does:**
  - "Recently watched" (`RailEntry` kind `recent`) is the live rail's first entry, before "All channels", while the player memory's channels hold one the query worker still gives.
  - It is read again once the live screen is back on top after the player.
  - The full description is in **RELAY.md, step 92b**: grep `Part (2) written, uncommitted`.
- **Verified:**
  - 9 new unit tests in `apps/tv/src/live/live-state.test.ts` (the `"Recently watched" (RELAY step 92b)` describe at the file's end). All 194 in the file are green.
  - `apps/tv` tsc and eslint on the touched source files are green.
- **Not yet run:** the whole `pnpm test`, the root typecheck, the mutants, and the text-fit screenshots.
- `d006b756`: RELAY notes the partial and adds leg 457's row. It is pushed.

## Your step: finish 92b, then its PR
1. Read **RELAY.md, step 92b** (grep `92b. Live "Recently watched"`; one long line around 5942). Its "Left, in order" list is your plan.
2. Run `git -C "<wt>" status`. Expect exactly these changes, and nothing else:
   - Modified: `apps/tv/src/i18n/{ar,en,es,fr}.ts`, `apps/tv/src/live/LiveApp.tsx`, `apps/tv/src/live/live-state.ts`, `apps/tv/src/live/live-state.test.ts`, `apps/tv/src/main.tsx`, `e2e/text-fit.spec.ts`.
   - New: `e2e/recently-watched.spec.ts`.
3. **(a) Fix the 23 red e2e tests.** The whole run (`pnpm build:tv`, then `playwright test`) passed 407 and failed 23. Each failing spec plays a channel and then walks the rail by index (`live/rail/N`, `chip-N`, `data-category`). The new first entry shifts each of those by one.
   - **Failing specs:** each runs in en and ar unless marked otherwise.
     - `channel-edit-screens:125`, `channel-edits:140`
     - `favourites:105`, `favourites:240` (en-XA)
     - `groups:170`, `groups:344` (en-XA)
     - `home:277`: its KIDS walk.
     - `live:138`
     - `parental-settings:104`, `parental:70`
     - `resume:71` (one test)
     - `search:139`
   - **The new spec, `recently-watched.spec.ts` line 103:** after OK from the entry, `remote.go('BACK', 'live/channels/2')` races the refresh. The focus is already on row 0, which is the feature working. Press BACK, then expect `live/channels/0`.
   - **e2e:web:** also read `sync-tvs-api.spec.ts:639` (`chip-1` after a sync that carries channels). It runs only in CI's `web` job.
   - **For each failure:** read the failing step in the log (rerun the one spec), then shift the index or wait for the entry.
   - **Don't change the feature** to make a spec pass, unless the spec shows a real bug.
4. **(b) The commit gate:**
   - the whole `pnpm test` (21124 + 9 at `168d41c1`) and the typecheck;
   - eslint on the touched files, the e2e specs included.
   - Watch for i18n tests that pin key counts or French spacing.
5. **(c) Text-fit:**
   - Run `pnpm exec playwright test e2e/text-fit.spec.ts` (about 4 minutes).
   - Look at `artifacts/screenshots/text-fit/*-live-recent.png` and `*-live-preview-rested.png`, in 4 languages at 2 sizes.
6. **(d) Mutants:** `artifacts/457-tools/mutants92b.py` lists 23, written before the run: 20 unit, 3 e2e.
   - Copy it to `$CLAUDE_JOB_DIR/tmp` and run it with `python -I … u`, then `… e`.
   - No e2e may run at the same time (the mutants edit TV sources).
   - Count a kill only after reading which check failed.
   - The runner's "killer seen" match is rough: read the FAIL lines yourself.
7. **(e) Commit and PR.** Part (1), `168d41c1`, rides with the PR. Run CI as below, merge, check the deploy, then tick 92b. **Next: 92c** ("Watched" for Movies and Series, 2 legs).

## Engineering choices made in 92b(2) (Omar can overrule)
- At the start, without a last channel, the list shows "All channels", not "Recently watched". Every "All channels" fallback skips the entry (`allEntry`, `entryOrAll`).
- **Row numbers:** each row shows the provider's `chno`, else the number the channel played with.
- **A channel played from "Recently watched"** is kept with its own group (`shownCategory(item)`), so the next start shows it in its group.
- **A reread** (catalog swap, list edit, lock change) keeps the channels as last read, so the list never moves under the player. Only the return to the screen reads the memory's newest.
- **What the entry leaves out:** no extra filter for hidden channels or groups. The query worker's `itemsByKey` already leaves out locked channels and the ones a kids viewer may not open, the same rule as Home's "Recent channels".
- **Words** (fr/es drafts):
  - en "Recently watched"
  - ar "شوهدت مؤخرًا"
  - fr "Regardées récemment"
  - es "Vistos recientemente"

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of:
  - `d006b756` (RELAY);
  - `9a836f84` (leg 456's handover doc);
  - `71ff9809`;
  - `168d41c1` (92b part 1);
  - `a1d49c16` (main's merge of #8).
- Pushed. `origin/main` = `a1d49c16`.
- The working tree holds the uncommitted 92b(2) files listed in step 2 above.
- **Gitignored:**
  - `artifacts/457-tools/`: the patch, the spec copy, `mutants92b.py`, `e2e-all.sh`.
  - Older `artifacts/45x-tools/` folders: ignore them.
  - `dist/tv` was built by leg 457 with the 92b(2) code.
- The repo is **PRIVATE**. No PR is open. `core.hooksPath` = `.githooks`. Docker's `lablo-web-*` containers are up.
- **Environment:**
  - Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`.
- **Commands:**
  - One spec: `pnpm --dir "<wt>" exec playwright test e2e/<file> --project=chromium --reporter=line`.
  - The whole e2e takes about 15 minutes after `pnpm build:tv`; `artifacts/457-tools/e2e-all.sh` does both, with logs in the job's tmp.

## CI and the merge (every PR)
**One `gh` visibility or merge call per Bash call, each in its own message, never batched.** Legs 455 and 456 batched them and got HTTP 422 "A previous visibility change is still in progress".
1. **Scan:**
   - Push while private.
   - Run `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (exit 0 = clean).
2. **Open the PR:**
   - Flip public: `gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`.
   - `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`.
   - Wait with a bounded background script: sleep 20, then 60 tries × 60 s; stop at ≥ 11 checks with none pending (`gh pr checks N --json bucket --jq …`).
   - Expect 15 checks (relay `skipping`), about 20 minutes.
3. **A failure:**
   - Read the failed job's log first (`gh run view <run> --log-failed`).
   - A text-fit or reminders failure at XX:59 UTC is the known trap: `gh run rerun <run> --failed`.
4. **Green.** Each of these is its own call:
   - `gh pr merge <N> -R Omarmarei/test-project --merge`.
   - Confirm: `gh api repos/Omarmarei/test-project/pulls/<N> --jq .merged`.
   - Flip private, then check with `gh repo view … --json visibility`.
   - Merges need no word from Omar.
5. **Deploy check:** poll `gh api repos/Omarmarei/test-project/commits/<sha>/status` (Vercel context) 15 s apart until success (about 1 minute). Then `curl https://lablo.net/v1/health` → 200.
6. **Finish:**
   - `git fetch`, then `merge --ff-only origin/main`.
   - Tick the step and commit.
   - Push while private.

## Decisions taken (don't re-argue)
- **2026-12-11, Omar, step 92:** Q1–Q5 all option 1, written in RELAY's step 92. The order is 92 (92b now), then 90b4.
- **Step 92's engineering choices (leg 455; RELAY line 5940):**
  - The 50-channel history holds for every viewer.
  - "Watched" records an item when it starts playing.
  - An episode found by search sits in the Series row.
  - "Recently watched" and "Watched" show only when they hold something.
- **92a (leg 456):** the line is centred under the seek pill. The drafts:
  - es "Quedan {left} · Termina: {end}"
  - fr "Reste {left} · Fin à {end}"
- **2026-12-10, Omar, step 90 (all option 1):**
  - A One covers the TV that paid or typed its code.
  - The pass is a voucher kind only.
  - Beta vouchers are Home.
  - Buy screen: Home first, focus on Home with 2+ TVs, the promise line.
  - One, Home and the upgrade are Samsung Non-consumables.
  - The pass reminders go; the code mail and "Lost your code?" stay.
  - Egypt's price from launch.
- **Omar:**
  - "Always merge without my confirmation."
  - No more secrets reminders.
  - The cap is 700.
  - Production migrations stay his word each time.

## Gotchas
- **New this leg (leg 457; also in memory `iptv-ui-test-gotchas`):**
  - A rail entry that comes after a play shifts every e2e that walks the rail by index. Run the whole suite to find them; don't guess.
  - Text-fit's `fresh()` keeps the profile: once a step plays a live channel, every later `fresh()` starts in the player. So `live-recent` is the last look of the last step.
  - In live-state unit tests, OK on a rail chip moves the focus to the list: press BACK to be on the rail again.
  - The refresh after the player lands within milliseconds. An e2e that expects the old row right after BACK races it.
  - The relay's context check fired at 270k this leg, not 300k. Start a leg by reading narrowly.
- **Earlier legs:**
  - **Mutation runner shape:**
    - `Popen` + `communicate(timeout)`, `taskkill /T /F` on a timeout;
    - the file restored in `finally`;
    - a control run per group;
    - a kill read from its FAIL line.
  - A spec's `text(page, id)` on a missing test id waits out 240 s: put `toBeVisible()` first.
  - A screen pushed over another leaves both in the DOM: scope selectors.
  - The real e2e server answers `exempt`.
  - After removing a catalog key, grep e2e/apps/tools/test for it.
  - French lines hold no-break spaces.
  - The auto-mode classifier refuses `prisma migrate deploy` on production in a background leg: stop as needs-you.
- **Typecheck:**
  - Every package: `pnpm -r --no-bail --workspace-concurrency=4 run typecheck`.
  - The root: `pnpm exec tsc -p tsconfig.json --noEmit`.
  - Send eslint's output to a log and echo `$?`.
- **Shell:**
  - Foreground `sleep` is refused: loops go in scripts.
  - No `jq`: use `gh --jq`.
  - Never run prettier.
  - Commit with `git commit -F`.
  - No `cd X && …` compounds.
  - Never end a reply on a status line without a tool call; waiting on a background run's notice is fine.
- **Before every commit:**
  - The whole `pnpm test` and the typecheck.
  - eslint on the touched files.
  - rights-names after `git add`.
  - `git diff --cached --name-only`.
- **Known flakes:**
  - At XX:59 UTC: text-fit and reminders.
  - `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts:217`.
  - Under load: `phone-remote-api:2203`, `remote-page-api:2449`, `licence-phone-api:107`.
- **TV UI:**
  - Never edit TV sources while e2e runs.
  - Text-fit every changed screen in 4 languages at both sizes.
  - 92b reuses the rail's CSS (no `verify:engines` needed); 92d changes row and grid CSS and will need it.
  - UI steps end with a "press these keys" checklist.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env` go only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Press these keys (92b), in `pnpm dev`, once merged:**
  1. Play three channels from "All channels" (OK, then Back after each).
  2. The rail's first entry is "Recently watched", with the newest first.
  3. Play another: it goes on top.
  4. Play one from "Recently watched": it moves first, and the focus goes with it.
  5. Relaunch: the last channel plays from its own group.
- **Press these keys (92a):** in a movie's player, "9:56 left · Ends at …" under the seek bar. FF then RIGHT drops it by the jump. The "Ends at" time moves on while paused.
- **Press these keys (90b3b):**
  1. Open the app with `?store-owned=one`.
  2. Make a Lablo code.
  3. Buy a licence: Home alone, with the One line.
- **Prices:** setting `LABLO_WEB_PRICES` or the store keys before 90b4 merges opens the sale with draft words.
- **Samsung follow-up** (he posts it on the reopened ticket):
  - Q3: yes or no, with Checkout present.
  - Confirm `sbox-checkoutapi` as DEV.
  - Ask what `buyItem` answers when an account buys a Non-consumable it already owns.
  - Record the answer in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open: it needs a TV that stays awake.
- **Drafts:** step 89's mark stays provisional until he gives a logo. The French and Spanish words are drafts (step 92's too).
- **Waiting on others:** Paymentwall's reply. When it comes, ask whether it covers LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist):
  - Brief the lawyer (One and Home, 90b5).
  - Samsung Partner application and DPI bank details, once the registration number arrives.
  - French and Spanish reviewers.
  - Beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, and Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 458 is next, 243 left.
