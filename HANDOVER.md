# Lablo IPTV: relay leg 464 opening prompt (written 2026-12-11 by leg 463)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#10 is the latest, merged**; none open).

## What leg 463 did (don't redo)
- **Step 92d part A, committed `7fcacc16`** (unit-green; not built, not looked at, no e2e yet): the Search screen's kind filter and tiles.
  - `apps/tv/src/search/search-state.ts` rewritten: `filter` / `setFilter`, `layout` (the filter the tiles on show were found with), per-kind answers, `rows` (kinds with tiles), `top` ("All"'s first row in view, 2 in view), `listed(kind)`, `matched(kind)`, `zoneOf(kind)`, `item(kind, i)`, `hit(kind, i)`, `image(kind, i)`, `imageLoaded/Failed`, options `tier` and `timers` (main passes `tier`). "All" asks the worker **once per kind** (`kinds: [k]`, one shared cancel; rows come when all three are in); a kind asks alone.
  - Zones: `field` (RIGHT → `filters`, DOWN → first row with tiles), `filters` (4 Chips; LEFT at 0 → field; DOWN → first row), `live`, `movie`, `series` (horizontal rows chained up/down; the navigator skips empty ones; the first row's UP → field), `results` (one kind's grid: 6 channel tiles × 4 rows or 8 posters × 2 rows; UP → field). Back from filters or results → field; on the field it closes. OK on a filter re-searches the typed text in that kind, focus stays on the button.
  - `SearchScreen.tsx`: header, `.search__bar` (field + `.search__filters` at its end, level with the box), "All" as `.search__shelf` sections (title + count, a `VirtualList` each), a kind as a `VirtualGrid`; `SearchTile` (channel: `class="search__channel"`, logo; movie/series: poster, a playlist episode's "S01 E01" as subtitle). `kindText`/`groupText` and the keys `search.live/movie/series/episode` removed; new keys `search.filterAll/Live/Movies/Series`, `search.rowLive/Movies/Series` in en/fr/es/ar (fr/es drafts).
  - `search.css` rewritten (classes `search__bar`, `search__field`, `search__filters`, `search__body` 726 px, `search__shelf(--live)`, `search__shelf-title/-name/-count`, `search__tiles(--live)`, `search__channel`, `search__grid`).
  - Unit tests: `search-state.test.ts` (23), `search-screen.test.ts` (8). Whole `pnpm test` 21210 green, root tsc, packages' typecheck, eslint green.
- **RELAY.md** under 92d: the split, the engineering choices and part B's list (`grep -n "Leg 463's split" RELAY.md`, 3 bullets). Progress-log row 463.

## Your step: 92d part B (finish 92d), in order
1. `git -C "<wt>" status` (clean apart from gitignored `artifacts/`) and `log --oneline -3` (top: this handover's commit, then `7fcacc16`).
2. Read **only** RELAY.md's 92d block: `grep -n '92d\. Search by kind' RELAY.md` and the 3 bullets after it. Read `apps/tv/src/search/SearchScreen.tsx` (~170 lines) and the zone part of `search-state.ts` (`grep -n 'ZONE\|function rowZone\|function gridZone' `).
3. **Build and budget:** `pnpm build:tv` (log to a file), then `grep -n 'ok   main.js\|FAIL\|budget' <log>`. main.js was **486.5 of 500 KB on Tizen** before; part A added code to main.js. If it is over, move what you can (e.g. make `SearchTile` lighter) and report sizes only if near the cap.
4. **Look at it** in `pnpm dev` (port from `LABLO_E2E_PORT` style; the dev URL takes `?locale=ar-SA`): type a word the mock matches in every kind, see "All" (two rows in view, titles with counts, logos and posters), each filter's grid, Arabic mirrored. Fix the CSS (the filter Chips beside the field, the shelf title line, the grid). Screenshots go to `artifacts/` (gitignored); look at each.
5. **e2e** (never edit TV sources while e2e runs): rewrite `e2e/search.spec.ts` and `e2e/search-throttled.spec.ts` for tiles; then every other spec that searches: `grep -ln "search-screen\|result-" e2e/` → `channel-edits.spec.ts` (~288-310: `search/results/0` → `search/live/0`), `groups.spec.ts` (~268-290, same), `kids.spec.ts` (~200-215, its `searchFor` helper reads the rows), `parental.spec.ts` (~84-100: `result-0` → `result-movie-0`, `search/results/0` → `search/movie/0`), `phone-remote-api.spec.ts` (~379, an `-api` spec: run with `playwright test -c playwright.web.config.ts`), `text-fit.spec.ts` (~544-551: `look('search-results')` → the four states All, Live, Movies, Series), `themes.spec.ts` (~385), and `colour-keys.spec.ts`. New selectors: `search-filter-<all|live|movie|series>`, `search-row-<kind>` and `search-row-<kind>-count`, `search-<kind>` (a row's list), `search-results` (the grid), tiles `result-<kind>-<i>` (their text is the name only: no kind or group line any more); `search-screen` has `data-filter`, `data-layout`, `data-rows` ("live movie series"), `data-top`, plus the old `data-status/answered/count/total/pending/zone/index`. Done (keyboard Enter) still goes DOWN: now to the first row with tiles (`search/live/0` for a channel).
6. `pnpm verify:engines --self-test` (row and grid CSS: required; Docker Desktop running; after `pnpm build:tv`).
7. **text-fit** of the four states in en/ar/fr/es at both text sizes; look at the screenshots (the filter Chips' widths in French/Spanish: "En direct", "Películas"; Arabic RTL).
8. **Mutants** (write the list first; template `C:/Users/Omarm/.claude/jobs/0782bc17/tmp/mutants92c.py`): e.g. `kinds: [kind]` dropped, `SEARCH_ROWS_SHOWN` window off by one in `syncTop`, `placing` guard removed, filters' `down` neighbour, `setFilter`'s same-filter guard, `posters.clear()` before `stopRest()` in close, `rest()`'s focused-row-first, the grid's `first: at * across`.
9. The whole `pnpm test` + typecheck + lint (gate script below), the whole `pnpm e2e` (then throttled with `--project=throttled --no-deps`), the `-api` spec(s) touched, then **PR, CI, merge, deploy check, tick 92d** (procedure below). End with a "press these keys" checklist for Omar.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `7fcacc16` (part A), `5da3f928` (leg 462's handover), `786d76a6` (92c tick), `25d9bfd5` (main's merge of #10). Pushed. `origin/main` = `25d9bfd5`.
- The repo is **PRIVATE**. No PR is open. `core.hooksPath` = `.githooks`. Docker's `lablo-web-*` containers were up at leg 462.
- **Gitignored:** `artifacts/`. `dist/tv` is **stale** (built at `41342a07`, before part A): rebuild before e2e or engines.
- **Environment:**
  - Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`.
- **Scripts:** leg 463's `C:/Users/Omarm/.claude/jobs/5e32528a/tmp/gate.sh <files to lint>…` (eslint, root tsc, packages' typecheck, whole `pnpm test`; logs `gate-*.log` beside it; copy it into your job tmp and change `T=` with Write, not sed). Leg 462's in `C:/Users/Omarm/.claude/jobs/0782bc17/tmp/`: `e2e-all.sh [skip-build|build-only]`, `e2e-some.sh <log> <spec>…`, `e2e-web-one.sh <log> <spec> <title>`, `e2e-media-one.sh`, `wait-ci.sh <PR>`, `wait-run.sh <run>`, `wait-deploy.sh <sha>`, `pr-92c.md` (PR body model), `mutants92c.py`. Copy what you use into your own job tmp and fix their `T=`/paths with Write.

## CI and the merge (every PR)
**One `gh` visibility or merge call per Bash call, each in its own message, never batched** (batched calls gave HTTP 422 "A previous visibility change is still in progress").
1. **Scan, the first push** (no PR yet, so no run starts): push while private, then `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (exit 0 = clean).
2. **Open the PR:** flip public (`gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`), then `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`. Wait with `wait-ci.sh <N>` in the background. Expect 15 checks (relay `skipping`), about 25 minutes.
3. **A fix to an open PR:** scan the local commits (`node "<wt>/.github/scripts/secrets-scan.mjs" origin/main..HEAD`), flip public, *then* push. Flip private while you work on a fix.
4. **A failure:** read `gh run view -R … --job <job> --log-failed` first. Text-fit or reminders at XX:59 UTC: `gh run rerun <run> --failed`.
5. **Green**, each its own call: `gh pr merge <N> -R Omarmarei/test-project --merge`; `gh api repos/Omarmarei/test-project/pulls/<N> --jq '.merged, .merge_commit_sha'`; flip private, then `gh repo view … --json visibility`. Merges need no word from Omar.
6. **Deploy check:** `wait-deploy.sh <merge sha>` (Vercel status, then `https://lablo.net/v1/health` → 200).
7. **Finish:** `git fetch`, `merge --ff-only origin/main`, tick 92d, commit, push while private.

## Decisions taken (don't re-argue)
- **2026-12-11, Omar, step 92:** Q1–Q5 all option 1. Order: 92c (done), 92d (now), 92e, then 90b4.
- **92d engineering choices (leg 463; Omar can overrule, list them in the PR and the handover):** the filters at the search field's end (keeps two rows of "All" in view and Done going down to the results); "All" searches each kind on its own (each row its own best 200 and its own count); OK on a filter re-searches, the focus stays on it; UP from the results goes to the field (RIGHT from there to the filters); the tiles show the name only (no kind or group line); empty rows are hidden.
- **Step 92 choices (RELAY ~5940):** the 50-channel history is for every viewer; "Watched" records an item when it starts playing; **an episode found by search sits in the Series row**; the entries show only when they hold something.
- **92c:** `watched` optional (no profile version bump), synced in the `watch` section; the screen lists the newest 100 still in the catalogs, the profile keeps 200.
- **2026-12-10, Omar, step 90 (all option 1):** One covers the TV that paid or typed its code; the pass is a voucher kind only; beta vouchers are Home; Buy screen: Home first; One, Home and the upgrade are Samsung Non-consumables; the pass reminders go, the code mail and "Lost your code?" stay; Egypt's price from launch.
- **Omar:** "Always merge without my confirmation." No more secrets reminders. The cap is 700. Production migrations stay his word each time.

## Gotchas
- **New this leg (memory `iptv-ui-test-gotchas`, "Leg 463"):** a screen that re-lays several zones notifies `nav.subscribe` after each `update`/`reset`; search-state's `placing` flag keeps the listener from asking pages off half-laid-out zones. An inactive zone's remembered item draws `state: 'memory'` (the "All" Chip right after open). A fake `find` must honour `kinds`.
- **The images:** `pending` counts requests + the rest timer + images in flight (`PosterLoader.inFlight`), so the e2e's `settled(search)` now also waits for logos and posters to load or fail (as Home's). If a spec hangs on `data-pending`, look at an image URL the mock never answers.
- **Per-kind asks:** "All" now makes three worker searches per keystroke; `search-throttled.spec.ts`'s timing budget may need recalibrating (memory `timing-budgets-calibrated`, `iptv-throttled-e2e`).
- **TV code imports no values from `@lablo/data`'s root** (types only; `@lablo/data/client` for values). Budget: main 500 / lazy 200 / workers 150 KB.
- **Plain `pnpm e2e` never reaches `playing` for a film**; `pnpm e2e` skips the media and `*-api` specs (grep them too).
- **A chromium failure in `pnpm e2e` skips the throttled project** ("10 did not run"): rerun failures alone, then `playwright test --project=throttled --no-deps`. To read a failed e2e's console, unzip its `trace.zip` right away and grep `"type":"console"`.
- **The rail's remembered place:** a re-read that moves the entry on show must move the zone's place too (`Screen.remember`).
- **Mutation runner:** `Popen` + `communicate(timeout)`, `taskkill /T /F` on a timeout, restore in `finally`, a control per group; list first; read each kill's failing check.
- **The context check fires at 270k.** Part B is heavy on e2e output: log to files, read with `tail -n`/`grep`.
- **Earlier legs:** text-fit's `fresh()` keeps the profile; `text(page, id)` on a missing id waits 240 s; a pushed screen leaves both in the DOM; French lines hold no-break spaces; the classifier refuses `prisma migrate deploy` on production in a background leg (needs-you).
- **Typecheck:** `pnpm -r --no-bail --workspace-concurrency=4 run typecheck` and `pnpm exec tsc -p tsconfig.json --noEmit`.
- **Shell:** foreground `sleep` refused; no `jq` (use `gh --jq`); `tail` takes one file with `-n N`; `python -I` ignores `PYTHONIOENCODING`; never run prettier; no `cd X && …` compounds; never end a reply on a status line without a tool call (waiting on a background notice is fine).
- **Known flakes:** at XX:59 UTC text-fit and reminders; `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts:217`; under load `phone-remote-api:2203`, `remote-page-api:2449`, `licence-phone-api:107`, `licence-household.spec.ts:131`, `backup-settings.spec.ts:290`, `channel-logos.spec.ts:121`.
- **TV UI:** never edit TV sources while e2e or mutants run; UI steps end with a "press these keys" checklist.
- **Memory pressure:** one heavy job at a time (e2e, `pnpm test`, mutants, engines).
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env` go only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Press these keys (92d, once merged)**, in `pnpm dev`: Live's header "Search" (or BLUE), type a word: Channels, Movies and Series rows with their counts, logos and posters; DOWN walks the rows, the view follows; RIGHT from the field reaches All / Live / Movies / Series, OK on "Movies" shows the movies alone as a grid (the text stays), "All" brings the rows back; OK on a tile plays the channel or opens the details, Back returns to it; Back to the field, Back closes.
- **92d engineering choices to confirm** (above): filters beside the field, one search per kind, tiles without kind or group.
- **Press these keys (92c, live)**, in `pnpm dev` with a source whose films play: play a film a few seconds, Back twice: "Watched" under "Continue watching"; finish a film: it leaves "Continue watching", stays under "Watched"; an episode's show is under Series' "Watched"; relaunch: Movies opens on "Continue watching" (or "Recently added").
- **Press these keys (92b, live):** play three channels; the rail's first entry is "Recently watched", newest first; LEFT from the list lands on "All channels".
- **Press these keys (92a):** in a movie's player, "9:56 left · Ends at …" under the seek bar.
- **Press these keys (90b3b):** `?store-owned=one`, make a Lablo code, then buy a licence: Home alone, with the One line.
- **"Watched" shows the newest 100** (the profile keeps 200); Omar can ask for all 200.
- **Prices:** setting `LABLO_WEB_PRICES` or the store keys before 90b4 merges opens the sale with draft words.
- **Samsung follow-up** (he posts it on the reopened ticket): Q3 yes or no with Checkout present; confirm `sbox-checkoutapi` as DEV; ask what `buyItem` answers for an owned Non-consumable; record the answer in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open (needs a TV that stays awake).
- **Drafts:** step 89's mark is provisional; French and Spanish words are drafts (step 92's: "Regardées récemment", "Vistos recientemente", "Déjà vus", "Vistos"; 92d's "Tout / En direct / Films / Séries", "Todo / En directo / Películas / Series"); the Arabic "شوهدت" and 92d's "الكل / مباشر / أفلام / مسلسلات" are Claude's words, worth a native look.
- **Waiting on others:** Paymentwall's reply (then ask whether it covers LG apps in the US and the Gulf).
- **His next manual items** (omar-checklist): brief the lawyer (One and Home, 90b5); Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, and Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 464 is next, 237 left.
