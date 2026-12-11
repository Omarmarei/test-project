# Lablo IPTV: relay leg 463 opening prompt (written 2026-12-11 by leg 462)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#10 is the latest, merged**; none open).

## What leg 462 did (don't redo)
- **Step 92c is done and ticked** ("Watched" on the Movies and Series rails): PR #10 merged at `25d9bfd5`, CI green (15 checks), Vercel success, `https://lablo.net/v1/health` 200. Tick commit `786d76a6`, pushed.
- **A real bug the media e2e caught, fixed in `41342a07`:** `WATCHED_MAX` was 200, but the query worker's `itemsByKey` refuses `limit > KEY_ITEMS_MAX` (100), so back from a film neither "Continue watching" nor "Watched" came. The screen now lists the newest 100 the catalogs still hold (the profile keeps 200, so a film gone from the catalog leaves room for an older one). movies-state.test's fake `itemsByKey` now refuses past `KEY_ITEMS_MAX` as the worker does, and a test pins `WATCHED_MAX` to it.
- Runs: the media "Watched" test and the three other movie media tests; `text-fit` (fr and ar large text looked at: the label fits, the screen starts past "Watched"); `backup-api` (e2e:web); the whole `pnpm e2e` (428 green; `backup-settings.spec.ts:290` and `channel-logos.spec.ts:121` failed under load, 5/5 green alone; the 10 throttled tests green with `--no-deps`). Mutants: 14 of 15 killed by their named tests, 1 equivalent (`started`'s `show !== undefined`: an episode's item is `{ ...show }`, always kind `series`).

## Your step: 92d, Search by kind, as tiles (2 legs)
1. Read **RELAY.md**: `grep -n '92d\. Search by kind' RELAY.md` (that one line is the whole spec; Q-answers for step 92 are around `grep -n 'Q4 Order' RELAY.md`, read only if a choice is unclear). Nothing else in RELAY.
2. `git -C "<wt>" status` (expect clean apart from gitignored `artifacts/`) and `git -C "<wt>" log --oneline -3` (top: this handover's commit, then `786d76a6`, `25d9bfd5`).
3. Check nothing of 92d exists yet: `git -C "<wt>" log --oneline -20 | grep -i search`, grep `kinds` in `apps/tv/src/search/`.
4. Read, narrowly (line numbers checked by leg 462; the plan's older ones drifted):
   - `apps/tv/src/search/search-state.ts` (343 lines): the `find` call at 240 (`engine.find({ query: text, sources: order, limit: SEARCH.limit }, …)`, no `kinds` today), the engine type at 68.
   - `packages/data/src/query-service.ts:141-147` (`SearchRequest.kinds?: ContentKind[]`, already supported by the worker).
   - `apps/tv/src/search/SearchScreen.tsx` (152 lines, rows in a `VirtualList` today).
   - `packages/ui/src/components/Tile.tsx` (65 lines).
   - `apps/tv/src/home/HomeScreen.tsx:110-166` (shelves: `home__shelf`, `home__channel` landscape tiles) as the model for "All"'s rows.
   - `apps/tv/src/movies/MoviesScreen.tsx:175-200` (`VirtualGrid`) as the model for one kind's grid; posters through `PosterLoader` (`apps/tv/src/movies/posters.ts`).
   - `apps/tv/src/main.tsx:749-760` (`openFound`, `createSearch(... select: openFound)`): OK on a tile does what OK on a row does now.
5. Plan the split over two legs (suggested: leg A = state (filter → `kinds`, rows per kind with counts, grid, focus between filter buttons and results, refilter keeps the query) + its unit tests + the screen; leg B = CSS, `search.spec.ts` and `search-throttled.spec.ts` rewritten for tiles, `colour-keys.spec.ts`, `pnpm verify:engines --self-test` (row and grid CSS change: required), text-fit of the four states, mutants, PR). Write the split under 92d in RELAY.md.
6. **Done when** (from RELAY): unit tests (the filter's `kinds`, the rows and grid, focus moves between filters and results, a refilter keeps the query), `search.spec.ts` and `search-throttled.spec.ts` rewritten for tiles and green, `colour-keys.spec.ts` green, `pnpm verify:engines --self-test` green, text-fit of the four states; mutants; PR merged.
7. At the context check, commit what is green and hand over (mid-step stop: what is done with commits, what is left in order, under 92d).

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `786d76a6` (92c tick), `25d9bfd5` (main's merge of #10), `41342a07` (the fix). Pushed. `origin/main` = `25d9bfd5`.
- **Gitignored:** `artifacts/458-tools/` (mutation runner `mutants92b.py`); leg 462's runner is `C:/Users/Omarm/.claude/jobs/0782bc17/tmp/mutants92c.py` (groups with their own commands, media e2e group with `LABLO_E2E_MEDIA=1`; copy it as the template). `dist/tv` is current at `41342a07` (TV sources unchanged since). `apps/web/.next` current.
- The repo is **PRIVATE**. No PR is open. `core.hooksPath` = `.githooks`. Docker's `lablo-web-*` containers are up.
- **Environment:**
  - Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`.
- **Scripts** in leg 462's job tmp `C:/Users/Omarm/.claude/jobs/0782bc17/tmp/` (copy them into your own job tmp; the ones with `T=` need it changed: write fresh copies with Write, don't sed): `gate.sh <files to lint>…` (eslint on those files, root tsc, every package's typecheck, the whole `pnpm test`; logs `gate-*.log`, read each with its own `tail -n 4`), `e2e-all.sh [skip-build|build-only]`, `e2e-some.sh <log> <spec>…`, `e2e-web-one.sh <log> <spec> <title>`, `e2e-media-one.sh <log> <spec> <title>`, `wait-ci.sh <PR>`, `wait-run.sh <run>`, `wait-deploy.sh <sha>`, `pr-92c.md` (last PR body, as a model).

## CI and the merge (every PR)
**One `gh` visibility or merge call per Bash call, each in its own message, never batched** (batched calls gave HTTP 422 "A previous visibility change is still in progress").
1. **Scan, the first push** (no PR yet, so no run starts): push while private, then `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (exit 0 = clean).
2. **Open the PR:** flip public (`gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`), then `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`. Wait with `wait-ci.sh <N>` in the background. Expect 15 checks (relay `skipping`), about 25 minutes (PR #10: 22 tries).
3. **A fix to an open PR:** scan the local commits (`node "<wt>/.github/scripts/secrets-scan.mjs" origin/main..HEAD`), flip public, *then* push. Flip private while you work on a fix.
4. **A failure:** read `gh run view -R … --job <job> --log-failed` first. Text-fit or reminders at XX:59 UTC: `gh run rerun <run> --failed`.
5. **Green**, each its own call: `gh pr merge <N> -R Omarmarei/test-project --merge`; `gh api repos/Omarmarei/test-project/pulls/<N> --jq '.merged, .merge_commit_sha'`; flip private, then `gh repo view … --json visibility`. Merges need no word from Omar.
6. **Deploy check:** `wait-deploy.sh <merge sha>` (Vercel status, then `https://lablo.net/v1/health` → 200).
7. **Finish:** `git fetch`, `merge --ff-only origin/main`, tick, commit, push while private.

## Decisions taken (don't re-argue)
- **2026-12-11, Omar, step 92:** Q1–Q5 all option 1. Order: 92c (done), then 92d, 92e, then 90b4.
- **Step 92 choices (RELAY ~5940):** the 50-channel history is for every viewer; "Watched" records an item when it starts playing; **an episode found by search sits in the Series row** (92d); the entries show only when they hold something.
- **92c engineering choices (Omar can overrule):** `watched` is optional (no profile version bump), synced inside the `watch` section, a key played again moves first with its new time, viewers 2-5 keep 100 (leg 460); "Watched" is never where the Movies/Series screen starts, a playlist's episode counts as a show by its own key (leg 461); **the screen lists the newest 100 still in the catalogs, the profile keeps 200** (leg 462, the worker's one-read cap).
- **92b engineering choices:** "All channels" shown at the start without a last channel; every "All channels" fallback skips the entry; rows show the provider's `chno`, else the number played with; a channel played from the entry keeps its own group; a reread keeps the channels as last read.
- **2026-12-10, Omar, step 90 (all option 1):** One covers the TV that paid or typed its code; the pass is a voucher kind only; beta vouchers are Home; Buy screen: Home first; One, Home and the upgrade are Samsung Non-consumables; the pass reminders go, the code mail and "Lost your code?" stay; Egypt's price from launch.
- **Omar:** "Always merge without my confirmation." No more secrets reminders. The cap is 700. Production migrations stay his word each time.

## Gotchas
- **New this leg (memory `iptv-data-layer-test-gotchas`, "Leg 462"):** a TV fake engine must refuse what the query worker refuses. Before a new list size or a new `find`/`itemsByKey` ask, grep the worker's caps (`*_MAX` in `packages/data/src/query-service.ts`: `KEY_ITEMS_MAX` 100, `RECENT_MAX`, the search limit) and make the fake enforce them. To read a failed e2e's console: unzip its `trace.zip` (Playwright clears `artifacts/playwright-results` on the next run, so do it right away) and grep `"type":"console"` in `*.trace`.
- **New this leg (memory `iptv-throttled-e2e`):** a chromium failure in `pnpm e2e` skips the throttled project ("10 did not run"): rerun the failures alone, then `playwright test --project=throttled --no-deps`. 92d rewrites `search-throttled.spec.ts`, so run it that way.
- **TV code imports no values from `@lablo/data`'s root** (only types; `@lablo/data/client` for values): main.js is at **486.5 of 500 KB on Tizen (97 %)**. 92d adds tiles and rows to Search: check the budget lines in the build log (`grep -n 'ok   main.js'`), and keep new code in the lazy files if it nears the cap.
- **Plain `pnpm e2e` never reaches `playing` for a film** (placeholder media): effects keyed on `playing` are tested in the media specs only (`LABLO_E2E_MEDIA=1 --project=playback-media`).
- **`pnpm e2e` is not every TV spec.** `playwright.config.ts:32`'s `testIgnore` skips the media specs and the `*-api` specs. Grep `e2e/` for `search` and `find(` to see which specs 92d touches, the `-api` ones included.
- **The rail's remembered place (legs 458, 461):** a load or a re-read that moves the entry on show must move the zone's place too (`Screen.remember(zone, index)`), or LEFT lands on the old index. 92d's filter buttons and results are zones: same rule.
- **Mutation runner:** `Popen` + `communicate(timeout)`, `taskkill /T /F` on a timeout, restore in `finally`, a control per group; write the list first; read each kill's failing check yourself.
- **The context check fires at 270k.** 92d is 2 legs: plan the split first, read narrowly.
- **Earlier legs:** text-fit's `fresh()` keeps the profile; `text(page, id)` on a missing id waits 240 s; a pushed screen leaves both in the DOM; the real e2e server answers `exempt`; French lines hold no-break spaces; the classifier refuses `prisma migrate deploy` on production in a background leg (needs-you).
- **Typecheck:** `pnpm -r --no-bail --workspace-concurrency=4 run typecheck` and `pnpm exec tsc -p tsconfig.json --noEmit`.
- **Shell:** foreground `sleep` refused; no `jq` (use `gh --jq`); `tail` takes one file with `-n N`; `python -I` ignores `PYTHONIOENCODING`; never run prettier; no `cd X && …` compounds; never end a reply on a status line without a tool call (waiting on a background notice is fine).
- **Known flakes:** at XX:59 UTC text-fit and reminders; `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts:217`; under load `phone-remote-api:2203`, `remote-page-api:2449`, `licence-phone-api:107`, `licence-household.spec.ts:131`, **`backup-settings.spec.ts:290`, `channel-logos.spec.ts:121`** (leg 462: both green alone).
- **TV UI:** never edit TV sources while e2e or mutants run; 92d changes row and grid CSS, so `pnpm verify:engines --self-test` is required (Docker Desktop must be running; `pnpm build:tv` first); UI steps end with a "press these keys" checklist.
- **Memory pressure:** one heavy job at a time (e2e, `pnpm test`, mutants, engines).
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env` go only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Press these keys (92c, live now)**, in `pnpm dev` with a source whose films play: open Movies, play a film for a few seconds, Back twice: "Watched" sits under "Continue watching" with the film; LEFT lands on the entry on show ("Recently added"); finish a film (FF to the end): it leaves "Continue watching" and stays under "Watched"; play an episode: its show is under Series' "Watched", not under Movies'; relaunch: Movies opens on "Continue watching" (or "Recently added"), never on "Watched".
- **Press these keys (92b, live now)**, in `pnpm dev`: play three channels from "All channels" (OK, then Back after each); the rail's first entry is "Recently watched", newest first; LEFT from the list lands on "All channels"; play another, it goes on top; play one from "Recently watched", it moves first and the focus goes with it; relaunch, the last channel plays from its own group.
- **Press these keys (92a):** in a movie's player, "9:56 left · Ends at …" under the seek bar.
- **Press these keys (90b3b):** `?store-owned=one`, make a Lablo code, then buy a licence: Home alone, with the One line.
- **"Watched" shows the newest 100** (leg 462's engineering choice; the profile keeps 200). Omar can ask for all 200 (it means raising the worker's one-read cap, more chunk reads on old TVs).
- **Prices:** setting `LABLO_WEB_PRICES` or the store keys before 90b4 merges opens the sale with draft words.
- **Samsung follow-up** (he posts it on the reopened ticket): Q3 yes or no with Checkout present; confirm `sbox-checkoutapi` as DEV; ask what `buyItem` answers for an owned Non-consumable; record the answer in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open (needs a TV that stays awake).
- **Drafts:** step 89's mark is provisional; the French and Spanish words are drafts (step 92's: "Regardées récemment", "Vistos recientemente", "Déjà vus", "Vistos"); the Arabic "شوهدت" for "Watched" is Claude's word, worth a native look.
- **Waiting on others:** Paymentwall's reply (then ask whether it covers LG apps in the US and the Gulf).
- **His next manual items** (omar-checklist): brief the lawyer (One and Home, 90b5); Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, and Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 463 is next, 238 left.
