# Lablo IPTV: relay leg 466 opening prompt (written 2026-12-11 by leg 465)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#11 is the latest, merged**; none open).

## What leg 465 did (don't redo)
- **Step 92d finished and merged: PR #11, merge `edf3a313`**, deployed (Vercel success, `https://lablo.net/v1/health` 200), ticked in RELAY.md (`9672d191`). The reaped e2e of leg 464 turned out to be a memory crash of Playwright's workers (`exited unexpectedly`, code 3221225794): every test after it had failed for that reason. All parts rerun alone and green: the 2 failures, the 7 spec files after text-fit (37), text-fit ×8, throttled (10), `phone-remote-api`'s phone-keyboard test (en/ar, web config); `pnpm verify:engines --self-test` green (44 runs, 31 seeded failures caught). CI: 15 checks green.
- **Step 92e part A, commit `2b9699b7` (pushed):**
  - Core: `SearchOptions.categories` (`SearchCategory = { src, kind, catIdx }`, exported from `@lablo/core`), `SearchSegment.catIdxOf(i)`. Unit tests + a property test in `packages/core/src/search.test.ts` ("within categories"); old property tests unchanged.
  - Data: `SearchRequest.categories` passed through `QueryService.search` (test in `query-service.test.ts`).
  - State: `apps/tv/src/search/search-state.ts`: `open(from?: SearchFrom)` with `SearchFrom = { kind, category?: SearchCategoryOnShow }` (`{ name, parts: {src, catIdx}[] }`); `scope` signal; zone `SEARCH_SCOPE` ('scope', one button, 0 without a category) between the field and the results; `widen()` ("All", no category, focus to the field); another filter drops the category; `SEARCH.scopeHeight` 64 + `scopeGap` 16; `gridRowsShown(kind, scoped)` (channels 3 rows under the line, posters 2). 6 tests in "the search screen opened from a screen (step 92e)".
  - Gate: `pnpm test` 21226, root tsc, every package's typecheck, eslint on the touched files.

## Your step: 92e, the rest, in order
1. `git -C "<wt>" status` (clean apart from gitignored `artifacts/`) and `log --oneline -4` (top: this handover's commit, `2b9699b7`, `9672d191`, `edf3a313`).
2. Read **only** RELAY.md's 92e block: `grep -n "Part A, leg 465" RELAY.md` and the lines after it to "**Left, in order:**" (about 8 lines). Then read `apps/tv/src/search/search-state.ts`'s new parts only (`grep -n "scope\|SearchFrom\|widen" …`).
3. **(1) The screen's line:** `apps/tv/src/search/SearchScreen.tsx` + `search.css`: under the field while `search.scope.value` is set, a line naming the category ("In {name}", new catalog key in en/ar/fr/es) and one button "Search everything" (zone `scope`, index 0; `data-testid`s), the grid pushed down by 64 + 16 (tokens, not px: memory `iptv-ui-test-gotchas`, leg 464). `search-screen.test.ts` (VNode tests).
4. **(2) Live:** `openSearch` in `live-state.ts` (option at 289) takes a `SearchFrom`. The header's Search (`live-state.ts:1811`) and BLUE (1800) pass `{ kind: 'live', category }` from the rail entry on show (`entry()`, used by `shownCategory` around 1608: a category's `name` and `parts`, each part has `src` and `catIdx`; "All channels", a favourites list and "Recently watched" give the kind alone).
5. **(3) Movies and Series:** both use `MoviesScreen.tsx` / `movies-state.ts` (one screen, two kinds). Its header (`MoviesScreen.tsx:122-144`) has no zone: add one with a "Search" button, and BLUE in `onIntent` (`movies-state.ts:647`), both calling `openSearch({ kind, category })` with the category on show ("Continue watching", "Watched", "Recently added" or a list: the kind alone). Check how `movies-state` names its categories (`src`, `catIdx`, parts?) before wiring.
6. **(4) `main.tsx:672`:** `openSearch: (from) => search.open(from)` for Live, and the same for Movies and Series.
7. **(5) e2e** from each of the three screens with a category on show (a new `e2e/search-from.spec.ts`, or in `search.spec.ts`), the "Search everything" press; check `colour-keys.spec.ts` (BLUE); text-fit gets a "search-scoped" look (en/ar/fr/es × Larger text). Grep `e2e/` for `openSearch`, `search/` and `header` zone indexes on Movies (a new header zone may shift `movies/…` focus ids in other specs: grep `'movies/`).
8. **(6)** `pnpm build:tv` (main.js was 490.1 of 500 KB on Tizen: watch it), `pnpm verify:engines --self-test` if row/grid CSS changes, mutants (write the list first: core's filter (segment skip, item check, `catIdxOf`), the state's scope (request `categories`, zone count, widen's focus, setFilter's drop), the screen's line), then the PR (procedure below), CI, merge, deploy check, tick 92e.
9. Then **90b4** is next in RELAY.md (the order Omar set: 92c, 92d, 92e, then 90b4).

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `2b9699b7` (92e part A), `9672d191` (92d tick), `edf3a313` (main's merge of #11). Pushed. `origin/main` = `edf3a313`.
- The repo is **PRIVATE**. No PR is open. `core.hooksPath` = `.githooks`.
- **Gitignored:** `artifacts/` (screenshots in `artifacts/screenshots/`, text-fit in `artifacts/screenshots/text-fit/`).
- **Environment:**
  - Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`.
- **Scripts** in `C:/Users/Omarm/.claude/jobs/cd980a52/tmp/`: `e2e-some.sh <log> <spec>…` (adds `--project=chromium`), `e2e-throttled.sh <log>`, `e2e-web-one.sh <log> <spec> <title>`, `engines.sh`, `wait-ci.sh <PR>`, `wait-deploy.sh <sha>`, `pr-92d.md` (last PR body, as a model). Leg 464's `gate.sh`, `e2e-all.sh`, `mutants92d.py` (the mutation runner to adapt) are in `C:/Users/Omarm/.claude/jobs/44403b0d/tmp/`. Copy what you use into your own job tmp and change their `T=` with Write (not sed). Run `wait-*.sh` in the background (ending the turn while one runs is fine).

## CI and the merge (every PR)
**One `gh` visibility or merge call per Bash call, each in its own message, never batched** (batched calls gave HTTP 422 "A previous visibility change is still in progress").
1. **Scan** (the branch is pushed; no PR yet, so no run starts): `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (exit 0 = clean).
2. **Open the PR:** flip public (`gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`), then `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`. Then `wait-ci.sh <N>` in the background. Expect 15 checks (media and relay `skipping`), about 25 minutes (e2e 3/3 ~22 min).
3. **A fix to an open PR:** scan the local commits (`node "<wt>/.github/scripts/secrets-scan.mjs" origin/main..HEAD`), flip public, *then* push. Flip private while you work on a fix.
4. **A failure:** read `gh run view -R … --job <job> --log-failed` first. Text-fit or reminders at XX:59 UTC: `gh run rerun <run> --failed`.
5. **Green**, each its own call: `gh pr merge <N> -R Omarmarei/test-project --merge`; `gh api repos/Omarmarei/test-project/pulls/<N> --jq '.merged, .merge_commit_sha'`; flip private, then `gh repo view … --json visibility`. Merges need no word from Omar.
6. **Deploy check:** `wait-deploy.sh <merge sha>` (Vercel status ~90 s, then health → 200).
7. **Finish:** `git fetch`, `merge --ff-only origin/main` (works with a dirty tree), tick the step in RELAY.md with a progress-log row, commit RELAY.md alone, scan, push while private.

## Decisions taken (don't re-argue)
- **2026-12-11, Omar, step 92:** Q1–Q5 all option 1. Order: 92c, 92d (done), 92e (now), then 90b4.
- **92e engineering choices (leg 465; Omar can overrule, put them in the PR body):** the category's line sits between the field and the results (channels' grid shows 3 rows under it, not 4); "Search everything" goes to "All" with no category and puts the focus on the field; choosing another filter drops the category (the same filter keeps it); a category with no part opens with the kind alone.
- **92d engineering choices (merged; Omar can overrule):** filters at the field's end; "All" searches each kind on its own (own best 200, own count); OK on a filter re-searches with the focus kept; UP from the results goes up (now through the scope line) to the field; tiles show the name only; empty rows hidden.
- **Step 92 choices:** the 50-channel history is for every viewer; "Watched" records an item when it starts playing; an episode found by search sits in the Series row; the entries show only when they hold something.
- **2026-12-10, Omar, step 90 (all option 1):** One covers the TV that paid or typed its code; the pass is a voucher kind only; beta vouchers are Home; Buy screen: Home first; One, Home and the upgrade are Samsung Non-consumables; the pass reminders go, the code mail and "Lost your code?" stay; Egypt's price from launch.
- **Omar:** "Always merge without my confirmation." No more secrets reminders. The cap is 700. Production migrations stay his word each time.

## Gotchas
- **New this leg (memory `bg-watcher-memory-reap`, "Leg 465"):** a whole-e2e log with "worker process exited unexpectedly (code=3221225794)" is a memory crash: every test after it fails for that reason. Grep for `exited unexpectedly` and rerun those spec files alone before reading a failure there as real. Foreground chunks fit easily (37 tests 1.5 min, text-fit 3.9 min, throttled 2 min).
- **The navigator skips empty zones in the same direction** (`navigator.ts:378`): that is how the empty `scope` zone is passed. A new zone between two others needs both neighbours pointing at it.
- **Memory pressure (memory `bg-watcher-memory-reap`):** a reaped background run must not be restarted in the background unasked. Run heavy checks one at a time, in the foreground in chunks under 10 minutes. A reaped mutation run can leave a mutant applied: check `git status`.
- **Leg 464's lessons (memory `iptv-ui-test-gotchas`, "Leg 464"):** listeners fire only on a changed position (prove a re-layout guard by scrolling an earlier and a later zone); px offsets drift at Larger text (use tokens, pin in text-fit); the mock's images are 1x1 (route them); throttled timing must not wait on `data-pending` and must count overlapping worker calls once.
- **Arabic shows Western digits** (ADR-011).
- **Known flakes:** at XX:59 UTC text-fit and reminders; `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts` (~245); under load `phone-remote-api:2203`, `remote-page-api:2449`, `licence-phone-api:107`, `licence-household.spec.ts:131`, `backup-settings.spec.ts:290`, `channel-logos.spec.ts:121`, `backup.spec.ts:106` (ar, green alone).
- **The images:** `pending` counts requests + the rest timer + images in flight, so `settled(search)` waits for logos and posters. If a spec hangs on `data-pending`, look at an image URL the mock never answers.
- **TV code imports no values from `@lablo/data`'s root** (types only; `@lablo/data/client` for values). Budget: main 500 (490.1 on Tizen) / lazy 200 / workers 150 KB.
- **Plain `pnpm e2e` never reaches `playing` for a film**; `pnpm e2e` skips the media and `*-api` specs (grep them too). A chromium failure skips the throttled project: rerun failures alone, then `--project=throttled --no-deps`. To read a failed e2e's console, unzip its `trace.zip` right away and grep `"type":"console"`.
- **Mutation runner:** `Popen` + `communicate(timeout)`, `taskkill /T /F` on a timeout, restore in `finally`, a control per group; list first; read each kill's failing check.
- **The context check fires at 270k.** e2e output is heavy: log to files, read with `tail -n`/`grep`.
- **Earlier legs:** text-fit's `fresh()` keeps the profile; `text(page, id)` on a missing id waits 240 s; a pushed screen leaves both in the DOM; French lines hold no-break spaces; the classifier refuses `prisma migrate deploy` on production in a background leg (needs-you).
- **Typecheck:** `pnpm -r --no-bail --workspace-concurrency=4 run typecheck` and `pnpm exec tsc -p tsconfig.json --noEmit`. The TV app's package is `@lablo/app-tv` (`pnpm --dir <wt>/apps/tv run typecheck`). Whole unit suite in the foreground: `pnpm exec vitest run --maxWorkers=3` (~3 min).
- **Shell:** foreground `sleep` refused; no `jq` (use `gh --jq`); `tail` takes one file with `-n N`; `$?` after a pipe is the pipe's last command (write to a log, then `echo $?`); never run prettier; no `cd X && …` compounds; never end a reply on a status line without a tool call (waiting on a background notice is fine).
- **TV UI:** never edit TV sources while e2e or mutants run; UI steps end with a "press these keys" checklist.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env` go only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Press these keys (92d, live now)**, in `pnpm dev`: Live's header "Search" (or BLUE), type a word: Channels, Movies and Series rows with their counts, logos and posters; DOWN walks the rows, the view follows; RIGHT from the field reaches All / Live / Movies / Series, OK on "Movies" shows the movies alone as a grid (the text stays), "All" brings the rows back; OK on a tile plays the channel or opens the details, Back returns to it; Back to the field, Back closes. Try Settings › Appearance › Larger text too: the filters stay level with the field.
- **92d engineering choices to confirm:** filters beside the field, one search per kind, tiles without kind or group. **92e's** (above) go in its PR body.
- **Press these keys (92c, live)**, in `pnpm dev` with a source whose films play: play a film a few seconds, Back twice: "Watched" under "Continue watching"; finish a film: it leaves "Continue watching", stays under "Watched"; an episode's show is under Series' "Watched"; relaunch: Movies opens on "Continue watching" (or "Recently added").
- **Press these keys (92b, live):** play three channels; the rail's first entry is "Recently watched", newest first; LEFT from the list lands on "All channels".
- **Press these keys (92a):** in a movie's player, "9:56 left · Ends at …" under the seek bar.
- **Press these keys (90b3b):** `?store-owned=one`, make a Lablo code, then buy a licence: Home alone, with the One line.
- **"Watched" shows the newest 100** (the profile keeps 200); Omar can ask for all 200.
- **Prices:** setting `LABLO_WEB_PRICES` or the store keys before 90b4 merges opens the sale with draft words.
- **Samsung follow-up** (he posts it on the reopened ticket): Q3 yes or no with Checkout present; confirm `sbox-checkoutapi` as DEV; ask what `buyItem` answers for an owned Non-consumable; record the answer in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open (needs a TV that stays awake).
- **Drafts:** step 89's mark is provisional; French and Spanish words are drafts (step 92's: "Regardées récemment", "Vistos recientemente", "Déjà vus", "Vistos"; 92d's "Tout / En direct / Films / Séries", "Todo / En directo / Películas / Series"); the Arabic "شوهدت" and 92d's "الكل / مباشر / أفلام / مسلسلات" are Claude's words, worth a native look. 92e adds "In {name}" and "Search everything" in four languages.
- **Waiting on others:** Paymentwall's reply (then ask whether it covers LG apps in the US and the Gulf).
- **His next manual items** (omar-checklist): brief the lawyer (One and Home, 90b5); Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, and Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 466 is next, 235 left.
