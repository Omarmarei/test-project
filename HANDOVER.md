# Lablo IPTV: relay leg 459 opening prompt (written 2026-12-11 by leg 458)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#8 is the latest, merged**).

## What leg 458 did (don't redo)
- **Step 92b part (2) is committed: `9b0f668e`** ("Recently watched" first on the live rail). `e830510c` updates RELAY's 92b note and adds leg 458's row. Both are pushed.
- **The 23 red e2e tests are fixed.** 11 specs walked the rail by index after a play and now count the entry: channel-edit-screens, channel-edits, favourites, groups, home, live, parental, parental-settings, resume, search, plus the new `recently-watched.spec.ts` (BACK, then row 0). `sync-tvs-api.spec.ts:639` needed nothing: its synced viewers hold `channels: []`.
- **One real bug found and fixed.**
  - The problem: when the entry came while the list had the focus, the rail's *remembered* index kept its old number. LEFT from the list and DOWN from the header then landed on "Recently watched" instead of "All channels", and the memory outline sat on it.
  - The fix: a new `Screen.remember(zone, index)` in `packages/ui/src/focus/navigator.ts` moves a zone's place without focusing it, with a navigator test. `applyRecent` in `apps/tv/src/live/live-state.ts` (around line 1730) uses it while the rail isn't active.
  - The checks: a unit check in "is read again once the screen is on top…" and an e2e LEFT check in the new spec.
- **Verified green:**
  - the whole `pnpm test` (21142 passed);
  - both typechecks, and eslint on the touched files;
  - text-fit, 8/8 (`live-recent` looked at in fr and ar at large text);
  - the 11 fixed specs;
  - mutants 26/26, each killed by its named test (21 unit, 1 navigator, 4 e2e). The list and its log are in `artifacts/458-tools/`.
- **NOT verified: the whole e2e suite.**
  - Leg 458's full run (after `pnpm build:tv`, with the `remember` fix) was **stopped by Claude Code for low system memory at 393/440**.
  - It had 5 failures, all from the fix working: a LEFT to the rail after a play expected `live/rail/0` and now lands on "All channels", `live/rail/1`.
  - The 47 tests from text-fit onwards never ran.

## Your step: finish 92b, then its PR
1. Read **RELAY.md, step 92b** (grep `92b. Live "Recently watched"`, one long line around 5942). Its "**Left, in order (leg 459):**" part is your plan.
2. Run `git -C "<wt>" status`. Expect it clean apart from gitignored `artifacts/`.
3. **(a) Fix the 5 e2e walks.** Shift each expectation to `live/rail/1`, and shift any chip or category index after it to match:
   - `e2e/live-preview-scale.spec.ts:155` (en and ar);
   - `e2e/live-preview.spec.ts:209` (en and ar);
   - `e2e/player.spec.ts:150`.

   Read each failing line first, then rerun the three specs (one spec: `pnpm --dir "<wt>" exec playwright test e2e/<file> --project=chromium --reporter=line`).
   - Then grep `e2e/` for other walks to the rail after a play: LEFT/RIGHT from the list, or DOWN from the header (`leaveHeader` goes to the rail's remembered place).
   - Don't change the feature to make a spec pass.
4. **The whole e2e again:** `pnpm build:tv`, then `playwright test`; about 17 minutes in all.
   - Use the script: copy `artifacts/457-tools/e2e-all.sh` and point its `T=` at your job tmp.
   - Run one heavy job at a time: nothing else meanwhile.
   - If it's reaped again for memory, don't restart it unasked. Run the remaining specs by file (text-fit onwards: `text-fit`, then every spec after `t` alphabetically), or rely on CI's two e2e shards and say so in the handover.
5. **Commit gate:** the whole `pnpm test`, the typecheck, eslint on the touched e2e files, and rights-names after `git add`.
6. **PR** (parts 1 `168d41c1` and 2 `9b0f668e` ride together):
   - Body draft: `artifacts/458-tools/pr-body.md`. Replace `MUTANTS_LINE` with "listed before the run, 26/26 killed by their named tests".
   - Run CI as below, merge, check the deploy, tick 92b with a progress row.
   - **Next: 92c** ("Watched" for Movies and Series, 2 legs).

## Engineering choices made in 92b (Omar can overrule)
- At the start, without a last channel, the list shows "All channels". Every "All channels" fallback skips the entry (`allEntry`, `entryOrAll`).
- Each row shows the provider's `chno`, else the number the channel played with.
- A channel played from "Recently watched" is kept with its own group (`shownCategory(item)`).
- A reread (catalog swap, list edit, lock change) keeps the channels as last read. Only the return to the screen reads the memory's newest.
- No extra filter for hidden channels or groups. The worker's `itemsByKey` leaves out locked and kids-forbidden channels, as Home's shelf does.
- **Known and left, the same as before 92b:**
  - A panel that renumbers every stream gives the played channels new keys, so the entry goes. Home's shelf does the same; favourites.spec pins it.
  - `reread()` doesn't move the rail's remembered place when entries above it come or go.
- Words (fr and es are drafts): en "Recently watched", ar "شوهدت مؤخرًا", fr "Regardées récemment", es "Vistos recientemente".

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of:
  - `e830510c` (RELAY);
  - `9b0f668e` (92b part 2);
  - `7b0eb1f6` (leg 457's handover doc);
  - `d006b756`;
  - `9a836f84`;
  - `71ff9809`;
  - `168d41c1` (92b part 1);
  - `a1d49c16` (main's merge of #8).
- Pushed. `origin/main` = `a1d49c16`.
- **Gitignored:**
  - `artifacts/458-tools/`: `mutants92b.py` (26 mutants, with full logs per mutant when run from a folder), `mutants2.log`, `pr-body.md`, `fails-all.txt`;
  - `artifacts/457-tools/`;
  - `dist/tv`, built by leg 458 with the final code.
- The repo is **PRIVATE**. No PR is open. `core.hooksPath` = `.githooks`. Docker's `lablo-web-*` containers are up.
- **Environment:**
  - Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`.

## CI and the merge (every PR)
**One `gh` visibility or merge call per Bash call, each in its own message, never batched** (batched calls gave HTTP 422 "A previous visibility change is still in progress").
1. **Scan:** push while private, then run `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (exit 0 = clean).
2. **Open the PR:**
   - Flip public: `gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`.
   - `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`.
   - Wait with a bounded background script: sleep 20, then 60 tries × 60 s; stop at ≥ 11 checks with none pending (`gh pr checks N --json bucket --jq …`).
   - Expect 15 checks (relay `skipping`), about 20 minutes.
3. **A failure:**
   - Read `gh run view <run> --log-failed` first.
   - A text-fit or reminders failure at XX:59 UTC is the known trap: `gh run rerun <run> --failed`.
4. **Green.** Each of these is its own call:
   - `gh pr merge <N> -R Omarmarei/test-project --merge`;
   - `gh api repos/Omarmarei/test-project/pulls/<N> --jq .merged`;
   - flip private, then check with `gh repo view … --json visibility`.
   - Merges need no word from Omar.
5. **Deploy check:** poll `gh api repos/Omarmarei/test-project/commits/<sha>/status` (Vercel) 15 s apart until success. Then `curl https://lablo.net/v1/health` → 200.
6. **Finish:** `git fetch`, then `merge --ff-only origin/main`. Tick, commit, push while private.

## Decisions taken (don't re-argue)
- **2026-12-11, Omar, step 92:** Q1–Q5 all option 1 (RELAY step 92). Order: 92 (92b now, then 92c, 92d), then 90b4.
- **Step 92 choices (leg 455, RELAY ~5940):**
  - The 50-channel history is for every viewer.
  - "Watched" records an item when it starts playing.
  - An episode found by search sits in the Series row.
  - The entries show only when they hold something.
- **92a:** the line is centred under the seek pill. The es and fr words are drafts.
- **2026-12-10, Omar, step 90 (all option 1):**
  - One covers the TV that paid or typed its code.
  - The pass is a voucher kind only.
  - Beta vouchers are Home.
  - Buy screen: Home first.
  - One, Home and the upgrade are Samsung Non-consumables.
  - The pass reminders go; the code mail and "Lost your code?" stay.
  - Egypt's price from launch.
- **Omar:**
  - "Always merge without my confirmation."
  - No more secrets reminders.
  - The cap is 700.
  - Production migrations stay his word each time.

## Gotchas
- **New this leg (also in memory `iptv-ui-test-gotchas`, "Leg 458"):**
  - **The rail's remembered place.** BACK from the list focuses the rail on `category` (an `onIntent`). LEFT from the list and DOWN from the header use the rail's *remembered* index (`home.position('rail')`). An entry before it needs `home.remember('rail', …)` or the focus lands on the wrong entry.
  - **UP on rail/1 moves to rail/0, not to the header.** groups.spec's `toSettingsButton` walks up from `remote.focusPath()`.
  - **`data-state="memory"` on a chip** is the focus memory, not "Recently watched".
  - **The mutation runner.** Its old "killer seen" match counted skipped titles that hold "failed". The copy in `artifacts/458-tools/` strips ANSI codes, keeps each mutant's whole output, and prints only `FAIL`/`×`/`AssertionError` lines. Still read the kills yourself.
  - **The relay's context check fired at 270k.** Read narrowly: grep RELAY, read only the failing lines.
- **Earlier legs:**
  - Text-fit's `fresh()` keeps the profile: a look after a played channel goes last.
  - The refresh after the player lands within milliseconds: an e2e that expects the old row right after BACK races it.
  - The mutation runner's shape: `Popen` + `communicate(timeout)`; `taskkill /T /F` on a timeout; restore the file in `finally`; a control run per group.
  - A spec's `text(page, id)` on a missing test id waits out 240 s.
  - A screen pushed over another leaves both in the DOM.
  - The real e2e server answers `exempt`.
  - French lines hold no-break spaces.
  - The auto-mode classifier refuses `prisma migrate deploy` on production in a background leg: stop as needs-you.
- **Typecheck:**
  - Every package: `pnpm -r --no-bail --workspace-concurrency=4 run typecheck`.
  - The root: `pnpm exec tsc -p tsconfig.json --noEmit`.
- **Shell:**
  - Foreground `sleep` is refused.
  - No `jq`: use `gh --jq`.
  - `python -I` ignores `PYTHONIOENCODING`: write output files with `encoding='utf-8'`, or call `sys.stdout.reconfigure`.
  - Never run prettier.
  - No `cd X && …` compounds.
  - Never end a reply on a status line without a tool call; waiting on a background run's notice is fine.
- **Known flakes:**
  - At XX:59 UTC: text-fit and reminders.
  - `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts:217`.
  - Under load: `phone-remote-api:2203`, `remote-page-api:2449`, `licence-phone-api:107`.
- **TV UI:**
  - Never edit TV sources while e2e or mutants run.
  - 92b reuses the rail's CSS (no `verify:engines`); 92d changes row and grid CSS and will need it.
  - UI steps end with a "press these keys" checklist.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env` go only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Press these keys (92b), in `pnpm dev`, once merged:**
  1. Play three channels from "All channels" (OK, then Back after each).
  2. The rail's first entry is "Recently watched", newest first.
  3. LEFT from the list lands on "All channels".
  4. Play another: it goes on top.
  5. Play one from "Recently watched": it moves first, and the focus goes with it.
  6. Relaunch: the last channel plays from its own group.
- **Press these keys (92a):** in a movie's player, "9:56 left · Ends at …" under the seek bar.
- **Press these keys (90b3b):** `?store-owned=one`, make a Lablo code, then buy a licence: Home alone, with the One line.
- **Prices:** setting `LABLO_WEB_PRICES` or the store keys before 90b4 merges opens the sale with draft words.
- **Samsung follow-up** (he posts it on the reopened ticket):
  - Q3: yes or no, with Checkout present.
  - Confirm `sbox-checkoutapi` as DEV.
  - Ask what `buyItem` answers for an owned Non-consumable.
  - Record the answer in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open: it needs a TV that stays awake.
- **Drafts:** step 89's mark is provisional. The French and Spanish words are drafts (step 92's too).
- **Waiting on others:** Paymentwall's reply. When it comes, ask whether it covers LG apps in the US and the Gulf.
- **His next manual items** (omar-checklist):
  - Brief the lawyer (One and Home, 90b5).
  - Samsung Partner application and DPI bank details.
  - French and Spanish reviewers.
  - Beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, and Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 459 is next, 242 left.
