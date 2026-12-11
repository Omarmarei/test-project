# Lablo IPTV: relay leg 460 opening prompt (written 2026-12-11 by leg 459)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#9 is the latest, merged**).

## What leg 459 did (don't redo)
- **Step 92b is done, merged and live.** PR #9 (merge `98e96189`) holds parts 1 (`168d41c1`, 50 channels kept) and 2 (`9b0f668e`, "Recently watched" first on the live rail). The Vercel deploy succeeded and `https://lablo.net/v1/health` answered 200. RELAY ticks 92b with leg 459's row (`98460651`, pushed).
- **The last rail walks after a play now count the entry:**
  - `10a29d7e`: live-preview-scale, live-preview and player. A LEFT to the rail after a play lands on "All channels", `live/rail/1`.
  - `6d293539`: two specs that `pnpm e2e` doesn't run, caught by PR #9's first CI run:
    - `player-media.spec.ts:186` (the media job);
    - `sync-tvs-api.spec.ts` 80h3 (the web job). C played channels, so its chips, its last entry and `lockAgain(tv, lists, recent)` count "Recently watched".
- **Verified green:**
  - the whole e2e, 440/440 (dist/tv from leg 458 was current: no source change since);
  - the whole `pnpm test` (21142), both typechecks, eslint and rights-names;
  - the two outside specs, each run alone;
  - CI green after a `rerun --failed` (below).

## Your step: 92c, Movies and Series "Watched" (2 legs)
1. Read **RELAY.md line 5943** only (`grep -n '92c. Movies and Series' RELAY.md`). It holds the design and the "Done when".
2. Run `git -C "<wt>" status` (expect clean apart from gitignored `artifacts/`) and `git -C "<wt>" log --oneline -5`.
3. Read memory **`iptv-data-layer-test-gotchas`**: its touch list for a new profile field. This is the first part.
4. **Pointers checked by leg 459:**
   - The progress saves are wired at `apps/tv/src/main.tsx:1248` (`progressed:` → `progress.save(…)`; RELAY says 1245). `createMovieProgress` is at `main.tsx:111` (`apps/tv/src/movies/movie-progress.ts`).
   - The model for the new entry, in `apps/tv/src/movies/movies-state.ts`:
     - `RecentEntry` (94);
     - `heldEntry` (123);
     - `held` (397);
     - `readContinued` (404–418).
5. **Split it into two parts that each commit green:**
   - **(1) The data layer:** the `watched` list, its cap, dedupe, viewers, sync and backup. Unit tests plus the profile goldens.
   - **(2) The UI:** the entry in Movies and Series, then the e2e specs, text-fit, mutants and the PR.
   - At the context check, commit what is green and hand over.
6. **Before the PR:**
   - Grep **every** e2e spec for walks the new entry moves. That includes the specs `pnpm e2e` skips: the media specs and the `*-api` specs (see Gotchas).
   - Then run the whole e2e, plus the affected outside specs alone.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of:
  - `98460651` (RELAY tick);
  - `98e96189` (main's merge of #9);
  - `6d293539`;
  - `10a29d7e`.
- Pushed. `origin/main` = `98e96189`.
- **Gitignored:**
  - `artifacts/458-tools/` (the 92b mutation runner `mutants92b.py`, the best template for 92c's mutants) and `artifacts/457-tools/`;
  - `dist/tv`, built at `9b0f668e` and still current for the TV sources;
  - `apps/web/.next`, built 2026-12-11 02:51, current: no `apps/web` change since 4c6ed296.
- The repo is **PRIVATE**. No PR is open. `core.hooksPath` = `.githooks`. Docker's `lablo-web-*` containers are up.
- **Environment:**
  - Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`.
- **Leg 459's scripts** (in its job tmp `C:/Users/Omarm/.claude/jobs/08fcb728/tmp/`; copy them into your own job tmp and change `T=`):
  - `e2e-all.sh [skip-build|build-only]`;
  - `e2e-some.sh <log> <spec>…`;
  - `e2e-web-one.sh <log> <spec> <title>`;
  - `e2e-media-one.sh <log> <spec> <title>`;
  - `gate.sh` (eslint on named files, root tsc, package typecheck, `pnpm test`);
  - `wait-ci.sh <PR>`, `wait-run.sh <run>`, `wait-deploy.sh <sha>`.

## CI and the merge (every PR)
**One `gh` visibility or merge call per Bash call, each in its own message, never batched** (batched calls gave HTTP 422 "A previous visibility change is still in progress").
1. **Scan, the first push** (no PR yet, so no run starts): push while private, then `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (exit 0 = clean).
2. **Open the PR:**
   - Flip public: `gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`.
   - `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`.
   - Wait with a bounded background script: sleep 20, then 60 tries × 60 s; stop at ≥ 11 checks with none pending (`gh pr checks N --json bucket --jq …`).
   - Expect 15 checks (relay `skipping`), about 25 minutes.
3. **A fix to an open PR (new, leg 459):** a push to the PR starts CI.
   - Do it in this order: scan the local commits with `node "<wt>/.github/scripts/secrets-scan.mjs" origin/main..HEAD`, flip public, *then* push.
   - Leg 459 pushed while private. The run sat queued, then ran about 2.5× slow after the flip: `web` and `e2e 3/3` were cancelled at the 35-minute cap. `gh run rerun <run> --failed` fixed it.
   - Flip private while you work on a fix.
4. **A failure:**
   - Read `gh run view -R … --job <job> --log-failed` first.
   - A text-fit or reminders failure at XX:59 UTC is the known trap: `gh run rerun <run> --failed`.
   - `licence-household.spec.ts:131` made its code twice (503, 200, 503, 200) on that slow run only.
5. **Green.** Each of these is its own call:
   - `gh pr merge <N> -R Omarmarei/test-project --merge`;
   - `gh api repos/Omarmarei/test-project/pulls/<N> --jq .merged`;
   - flip private, then check with `gh repo view … --json visibility`.
   - Merges need no word from Omar.
6. **Deploy check:** poll `gh api repos/Omarmarei/test-project/commits/<sha>/status` (Vercel) 15 s apart until success. Then `curl https://lablo.net/v1/health` → 200.
7. **Finish:** `git fetch`, then `merge --ff-only origin/main`. Tick, commit, push while private.

## Decisions taken (don't re-argue)
- **2026-12-11, Omar, step 92:** Q1–Q5 all option 1 (RELAY step 92). Order: 92 (92c now, then 92d, 92e), then 90b4.
- **Step 92 choices (leg 455, RELAY ~5940):**
  - The 50-channel history is for every viewer.
  - "Watched" records an item when it starts playing.
  - An episode found by search sits in the Series row.
  - The entries show only when they hold something.
- **92a:** the line is centred under the seek pill. The es and fr words are drafts.
- **92b engineering choices (Omar can overrule):**
  - "All channels" is shown at the start without a last channel; every "All channels" fallback skips the entry.
  - Each row shows the provider's `chno`, else the number the channel played with.
  - A channel played from the entry is kept with its own group.
  - A reread keeps the channels as last read: only the return to the screen reads the newest.
  - No extra filter beyond the worker's (locked and kids-forbidden channels already left out).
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
- **New this leg (in memory `iptv-ui-test-gotchas`, "Leg 459", and `iptv-repo-public-lablo`, "Leg 459"):**
  - **`pnpm e2e` is not every TV spec.** The `chromium` project's `testIgnore` (`playwright.config.ts:32`) skips two sets:
    - the media specs (`player-media`, `playback-media`, `prayer-media`), run by `verify:media`;
    - the `*-api` specs (`sync-tvs-api`, `licence-*-api`, `phone-remote-api`, …), run by `e2e:web`'s `tv` project.

    How to run one alone:
    - `playwright test -c playwright.web.config.ts <spec> -g <title>` (needs a current `apps/web/.next`);
    - `LABLO_E2E_MEDIA=1 playwright test --project=playback-media <spec> -g <title>`. Write `--project=x`: `--project x <file>` takes the file for a second project.
  - **A fix to an open PR:** scan, flip, then push (above).
- **The rail's remembered place (leg 458):**
  - BACK from the list focuses the rail on `category`. LEFT from the list and DOWN from the header use the *remembered* index (`home.position('rail')`). An entry before it needs `home.remember('rail', …)`.
  - UP on rail/1 moves to rail/0, not the header.
  - `data-state="memory"` on a chip is the focus memory.
  - 92c puts "Watched" after "Continue watching" on the Movies and Series rails (RELAY). Check where those entries sit (not verified by leg 459), and which index LEFT and DOWN land on after a play.
- **The mutation runner:** `artifacts/458-tools/mutants92b.py` strips ANSI codes, keeps each mutant's whole output, and prints only `FAIL`/`×`/`AssertionError` lines. Still read each kill yourself.
  - Its shape: `Popen` + `communicate(timeout)`; `taskkill /T /F` on a timeout; restore the file in `finally`; a control run per group.
- **The relay's context check fires at 270–300k.** Read narrowly: grep RELAY, read only the failing lines.
- **Earlier legs:**
  - Text-fit's `fresh()` keeps the profile: a look after a played item goes last.
  - The refresh after the player lands within milliseconds: an e2e that expects the old row right after BACK races it.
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
  - No `cd X && …` compounds: leg 459's one `cd` moved the session's cwd into `<wt>/e2e`.
  - Never end a reply on a status line without a tool call; waiting on a background run's notice is fine.
- **Known flakes:**
  - At XX:59 UTC: text-fit and reminders.
  - `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts:217`.
  - Under load: `phone-remote-api:2203`, `remote-page-api:2449`, `licence-phone-api:107`, `licence-household.spec.ts:131`.
- **TV UI:**
  - Never edit TV sources while e2e or mutants run.
  - 92c reuses the Movies rail's CSS (no `verify:engines`). 92d changes row and grid CSS and will need it.
  - UI steps end with a "press these keys" checklist.
- **Memory pressure:** run one heavy job at a time (e2e, `pnpm test`, mutants). Leg 458's whole e2e was reaped at 393/440; leg 459's ran fine alone.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env` go only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Press these keys (92b, live now), in `pnpm dev`:**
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
- **Drafts:** step 89's mark is provisional. The French and Spanish words are drafts (step 92's too: "Regardées récemment", "Vistos recientemente").
- **Waiting on others:** Paymentwall's reply. When it comes, ask whether it covers LG apps in the US and the Gulf.
- **His next manual items** (omar-checklist):
  - Brief the lawyer (One and Home, 90b5).
  - Samsung Partner application and DPI bank details.
  - French and Spanish reviewers.
  - Beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, and Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 460 is next, 241 left.
