# Lablo IPTV: relay leg 462 opening prompt (written 2026-12-11 by leg 461)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#9 is the latest, merged**; none open).

## What leg 461 did (don't redo)
- **Step 92c part 2, the code and its unit tests: committed and pushed** (`5c275033`; whole `pnpm test` 21181 green, both typechecks, eslint, rights-names):
  - `apps/tv/src/player/player-state.ts`: option `started(item, show?)`, called once per film at its first `playing` (`filmStarted`, reset in `startFilm`; a retry, an unmade seek or the app's return says nothing again; the next episode does).
  - `apps/tv/src/movies/movie-progress.ts`: `watched(kind)` (the local copy, read from `watchedOf(doc.watched)` at load) and `started(item, show?)` (entry first, one `{ kind: 'watched' }` write; an episode counts its show's key, kind `series`; a playlist's episode, kind `series` with no show, by its own key). `main.tsx` wires `started: (item, showKey) => progress.started(item, showKey)`.
  - `apps/tv/src/movies/movies-state.ts`: entry kind `watched` after "Continue watching" (`WATCHED_MAX` = 200, pinned to `MAX_WATCHED` in the test); `readPersonal` reads both lists (two `itemsByKey`); `applyPersonal` replaced `applyContinued` (both entries come or go, the entry on show and the rail's place move with them via `placeRail`/`remember`, the grid's focus follows its item); `startEntry`: **the screen never starts on "Watched"** (the first focus, a swap whose entry went, "Continue watching" gone from under the focus); the load now `remember`s the rail on the entry on show (a bug the new test caught: LEFT from the grid landed on "Watched").
  - Label `watched.title`: en "Watched", ar "شوهدت", fr "Déjà vus", es "Vistos" (fr/es drafts; the Arabic is Claude's word). `MoviesScreen.tsx` `entryLabel`.
  - Unit tests: movies-state "Watched" describe (6 tests), movie-progress (3), player-state (2).
  - **E2e written, NOT run yet:** `e2e/player-media.spec.ts` last test ("Watched" (step 92c) …: a film left part way is under both entries; finished it leaves "Continue watching" and "Watched" is on show with the focus on it; a show's S1 E1 under the series' "Watched"; the movies' entry lists no show); `e2e/text-fit.spec.ts` writes a film and a show into the profile's `watched` (IndexedDB) at the start of the "movies and a film…" step, so the `movies` and `series` looks show the label; `e2e/backup-api.spec.ts` `placesFor` carries `watched` through the round trip (`opened.watched` length 2, `restored.watched` equal).
- RELAY.md: under 92c, the bullet "Part 2, written and unit-green (leg 461 …)" with the list of what is left; leg 461's progress row.

## Your step: finish 92c part 2 (runs, mutants, PR)
1. Read **RELAY.md** around `grep -n 'Part 2, written and unit-green' RELAY.md` (that one bullet). Nothing else in RELAY.
2. `git -C "<wt>" status` (expect clean apart from gitignored `artifacts/`) and `git -C "<wt>" log --oneline -3` (top: this handover's commit, then `5c275033`).
3. **Runs, one heavy job at a time:**
   - `pnpm build:tv` first (TV sources changed since `dist/tv` was built).
   - The media test: `LABLO_E2E_MEDIA=1 pnpm exec playwright test --project=playback-media e2e/player-media.spec.ts -g "Watched"` (needs `.cache/media`, present). Then the other movie tests there (`-g "plays a movie from its details|resumes a movie|resumes an episode"`). Look at `artifacts/screenshots/watched-movies-en.png` and `watched-series-en.png`.
   - `text-fit.spec.ts` (plain project): look at the `movies` and `series` shots in fr and ar at large text (`artifacts/screenshots/text-fit/*`).
   - `backup-api.spec.ts` via e2e:web: `playwright test -c playwright.web.config.ts e2e/backup-api.spec.ts` (needs a current `apps/web/.next` and the `lablo-web-*` containers).
   - The unit `movies-state` start rule changed the first focus only when "Watched" leads the rail; plain specs never play a film, so no plain rail walk shifts (see Gotchas). Still run the whole `pnpm e2e` once before the PR.
4. **Mutants** (write the list first; template `artifacts/458-tools/mutants92b.py`): `filmStarted` reset in `startFilm` removed; its guard `!filmStarted` dropped; `started`'s kind (`show !== undefined || item.kind === 'series'`); `startEntry` returning 0; `applyPersonal`'s `followed` lookup; `moved()` for a lead entry; the load's `remember(MOVIES_RAIL, pick)`; `WATCHED_MAX`; the label key in `entryLabel`; the `started` wiring in `main.tsx` (killed only by the media e2e). Read each kill's failing check yourself.
5. Commit, then the PR (body: what 92c does, parts 1 and 2 together, mutants line), CI, merge, deploy check, tick 92c, and the "press these keys" checklist below in your handover.
6. At the context check, commit what is green and hand over.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `5c275033` (part 2), `a4eed869`, `ac8f4f29` (part 1), `876d3f4d`, `98460651`, `98e96189` (main's merge of #9). Pushed. `origin/main` = `98e96189`.
- **Gitignored:** `artifacts/458-tools/` (mutation runner `mutants92b.py`), `artifacts/457-tools/`; `dist/tv` is stale (built at `9b0f668e`): rebuild before any e2e; `apps/web/.next` current (no `apps/web` change since `4c6ed296`).
- The repo is **PRIVATE**. No PR is open. `core.hooksPath` = `.githooks`. Docker's `lablo-web-*` containers are up.
- **Environment:**
  - Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`.
- **Scripts** in leg 461's job tmp `C:/Users/Omarm/.claude/jobs/3a5f38fa/tmp/` (copy them into your own job tmp and change `T=`): `gate.sh <files to lint>…` (eslint on those files, root tsc, every package's typecheck, the whole `pnpm test`; logs `gate-*.log`; read each log with its own `tail -n 4`, the script's own last line may report a false failure), `e2e-all.sh [skip-build|build-only]`, `e2e-some.sh <log> <spec>…`, `e2e-web-one.sh <log> <spec> <title>`, `e2e-media-one.sh <log> <spec> <title>`, `wait-ci.sh <PR>`, `wait-run.sh <run>`, `wait-deploy.sh <sha>`.

## CI and the merge (every PR)
**One `gh` visibility or merge call per Bash call, each in its own message, never batched** (batched calls gave HTTP 422 "A previous visibility change is still in progress").
1. **Scan, the first push** (no PR yet, so no run starts): push while private, then `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (exit 0 = clean).
2. **Open the PR:** flip public (`gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`), then `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`. Wait with a bounded background script (sleep 20, then 60 tries × 60 s; stop at ≥ 11 checks with none pending, `gh pr checks N --json bucket --jq …`). Expect 15 checks (relay `skipping`), about 25 minutes.
3. **A fix to an open PR:** scan the local commits (`node "<wt>/.github/scripts/secrets-scan.mjs" origin/main..HEAD`), flip public, *then* push (a push while private ran ~2.5× slow and hit the 35-minute cap; `gh run rerun <run> --failed` fixed it). Flip private while you work on a fix.
4. **A failure:** read `gh run view -R … --job <job> --log-failed` first. Text-fit or reminders at XX:59 UTC: `gh run rerun <run> --failed`.
5. **Green**, each its own call: `gh pr merge <N> -R Omarmarei/test-project --merge`; `gh api repos/Omarmarei/test-project/pulls/<N> --jq .merged`; flip private, then `gh repo view … --json visibility`. Merges need no word from Omar.
6. **Deploy check:** poll `gh api repos/Omarmarei/test-project/commits/<sha>/status` 15 s apart until success, then `curl https://lablo.net/v1/health` → 200.
7. **Finish:** `git fetch`, `merge --ff-only origin/main`, tick, commit, push while private.

## Decisions taken (don't re-argue)
- **2026-12-11, Omar, step 92:** Q1–Q5 all option 1. Order: 92c (finish now), then 92d, 92e, then 90b4.
- **Step 92 choices (RELAY ~5940):** the 50-channel history is for every viewer; "Watched" records an item when it starts playing; an episode found by search sits in the Series row; the entries show only when they hold something.
- **92c engineering choices (Omar can overrule):** `watched` is optional (no profile version bump), synced inside the `watch` section, a key played again moves first with its new time, viewers 2-5 keep 100 (leg 460); "Watched" is never where the Movies/Series screen starts (as 92b's "All channels" start), a playlist's episode counts as a show by its own key, the screen lists up to 200 (leg 461).
- **92b engineering choices:** "All channels" shown at the start without a last channel; every "All channels" fallback skips the entry; rows show the provider's `chno`, else the number played with; a channel played from the entry keeps its own group; a reread keeps the channels as last read.
- **2026-12-10, Omar, step 90 (all option 1):** One covers the TV that paid or typed its code; the pass is a voucher kind only; beta vouchers are Home; Buy screen: Home first; One, Home and the upgrade are Samsung Non-consumables; the pass reminders go, the code mail and "Lost your code?" stay; Egypt's price from launch.
- **Omar:** "Always merge without my confirmation." No more secrets reminders. The cap is 700. Production migrations stay his word each time.

## Gotchas
- **New this leg (memory `iptv-playwright-chromium-media`, "Leg 461"):** plain `pnpm e2e` never reaches `playing` for a film (`mock()` serves `PlaceholderMedia`): only the media specs (`LABLO_E2E_MEDIA=1 --project=playback-media`) play, so an effect keyed on `playing` is tested there, and no plain spec's rail walk shifts from "Watched". Text-fit shows such a state by writing the profile into IndexedDB (`lablo` › `profile` › `current`, keyPath `id`, one readwrite transaction) before its `fresh()`.
- **`expect.any(Number)` in e2e:** no `as number` cast (root tsc TS2352); a plain `expect.any(Number)` inside `toEqual` types fine.
- **`pnpm e2e` is not every TV spec.** `playwright.config.ts:32`'s `testIgnore` skips the media specs and the `*-api` specs. Run one alone: `playwright test -c playwright.web.config.ts <spec> -g <title>`, or `LABLO_E2E_MEDIA=1 playwright test --project=playback-media <spec> -g <title>`.
- **The rail's remembered place (legs 458, 461):** a load or a re-read that moves the entry on show must move the rail's place too (`Screen.remember(zone, index)`), or LEFT from the grid lands on the old index.
- **Mutation runner** `artifacts/458-tools/mutants92b.py`: `Popen` + `communicate(timeout)`, `taskkill /T /F` on a timeout, restore in `finally`, a control per group; read each kill yourself.
- **The context check fires at 270k.** Leg 461 reached it at the first gate run after the code, tests and e2e edits; the next leg's work is runs and the PR: read narrowly.
- **Earlier legs:** text-fit's `fresh()` keeps the profile; `text(page, id)` on a missing id waits 240 s; a pushed screen leaves both in the DOM; the real e2e server answers `exempt`; French lines hold no-break spaces; the classifier refuses `prisma migrate deploy` on production in a background leg (needs-you).
- **Typecheck:** `pnpm -r --no-bail --workspace-concurrency=4 run typecheck` and `pnpm exec tsc -p tsconfig.json --noEmit`.
- **Shell:** foreground `sleep` refused; no `jq` (use `gh --jq`); `tail` takes one file with `-n N` (several files and `-3` fails); `python -I` ignores `PYTHONIOENCODING`; never run prettier; no `cd X && …` compounds; never end a reply on a status line without a tool call (waiting on a background notice is fine).
- **Known flakes:** at XX:59 UTC text-fit and reminders; `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts:217`; under load `phone-remote-api:2203`, `remote-page-api:2449`, `licence-phone-api:107`, `licence-household.spec.ts:131`.
- **TV UI:** never edit TV sources while e2e or mutants run; 92c reuses the Movies rail's CSS (no `verify:engines`); 92d changes row and grid CSS and will need it; UI steps end with a "press these keys" checklist.
- **Memory pressure:** one heavy job at a time (e2e, `pnpm test`, mutants).
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env` go only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Press these keys (92c, once merged)**, in `pnpm dev` with a source whose films play: open Movies, play a film for a few seconds, Back twice: "Watched" sits under "Continue watching" with the film; LEFT lands on the entry on show ("Recently added"); finish a film (FF to the end): it leaves "Continue watching" and stays under "Watched"; play an episode: its show is under Series' "Watched", not under Movies'; relaunch: Movies opens on "Continue watching" (or "Recently added"), never on "Watched".
- **Press these keys (92b, live now)**, in `pnpm dev`: play three channels from "All channels" (OK, then Back after each); the rail's first entry is "Recently watched", newest first; LEFT from the list lands on "All channels"; play another, it goes on top; play one from "Recently watched", it moves first and the focus goes with it; relaunch, the last channel plays from its own group.
- **Press these keys (92a):** in a movie's player, "9:56 left · Ends at …" under the seek bar.
- **Press these keys (90b3b):** `?store-owned=one`, make a Lablo code, then buy a licence: Home alone, with the One line.
- **Prices:** setting `LABLO_WEB_PRICES` or the store keys before 90b4 merges opens the sale with draft words.
- **Samsung follow-up** (he posts it on the reopened ticket): Q3 yes or no with Checkout present; confirm `sbox-checkoutapi` as DEV; ask what `buyItem` answers for an owned Non-consumable; record the answer in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open (needs a TV that stays awake).
- **Drafts:** step 89's mark is provisional; the French and Spanish words are drafts (step 92's: "Regardées récemment", "Vistos recientemente", "Déjà vus", "Vistos"); the Arabic "شوهدت" for "Watched" is Claude's word, worth a native look.
- **Waiting on others:** Paymentwall's reply (then ask whether it covers LG apps in the US and the Gulf).
- **His next manual items** (omar-checklist): brief the lawyer (One and Home, 90b5); Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, and Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 462 is next, 239 left.
