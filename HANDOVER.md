# Lablo IPTV: relay leg 465 opening prompt (written 2026-12-11 by leg 464)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#10 is the latest, merged**; none open).

## What leg 464 did (don't redo)
- **Step 92d part B, mostly done, commit `878a2251`** (plan note `a0a38ff1`, both pushed):
  - `pnpm build:tv` green: main.js **490.1 of 500 KB on Tizen** (478.0 webOS).
  - Looked at the screen (en/ar, "All", each kind, logos and posters): fine.
  - `e2e/search.spec.ts` rewritten (en and ar: the filters level with the field's box, rows with counts, logos/posters drawn, the channels' row window following the focus, DOWN/UP between rows with `data-top`, each filter's grid, the old journeys: play Mire, show details, Sintel, nothing found). The mock's images are 1x1, so the spec routes `**/images/*.png` to SVGs (400x100 logo, 300x450 poster) and pins `naturalWidth`. Green.
  - `e2e/search-throttled.spec.ts`: waits for every tile's name (not `data-pending`, which holds the 150 ms image rest timer) and counts the worker's part as the union of its calls' spans (three asks per change overlap). Green: max estimate 179 ms of 300.
  - Moved to the new zones and green: channel-edits, groups (`search/live/0`), kids (`searchFor` reads `.search__shelf .z-tile__title`, first row from `data-rows`), parental (`result-movie-0`, `search/movie/0`, `data-rows` = `movie`), phone-remote-api (`search/live/0`, **not run yet**: an `-api` spec), themes, colour-keys, relay-no-plaintext (18 passed).
  - `e2e/text-fit.spec.ts`: after `search-results`, the looks `search-live`, `search-movie`, `search-series`, plus two new checks. Larger text showed two faults, fixed in `apps/tv/src/search/search.css`: the filters sat 8 px above the field's box (offset now `calc(var(--line-height-label) + var(--space-2))`) and a kind's grid touched the field's note (grid `margin-top: var(--space-4)`). Pinned: chips' centres level with the box (`expect(level)`), grid ≥ 16 px under the note. All 8 text-fit runs green before the fixes; en-US large green after (the mutant control).
  - Mutants 15/15 killed by their named checks (`C:/Users/Omarm/.claude/jobs/44403b0d/tmp/mutants92d.py`, logs `mut-*.out` there). M3 (the `placing` guard) first survived: new unit test "reads the new text’s first pages alone, never the pages around where the last text’s rows stood" (two rows scrolled, then new text; mutant reads `[320, 340, 300]` vs `[300]`).
  - Gate green: `pnpm test` 21211, root tsc, packages' typecheck, eslint, rights-names.
- **The whole `pnpm e2e` was reaped for low memory at 393/440** (Claude Code stopped the background shell; 4 GB free physical after). Two failures in its log, both apparently unrelated and under load: `e2e/backup.spec.ts:106` (ar: `#stage video` count 1, expected 0, after the restore) and `e2e/channel-logos.spec.ts:121` (ar: a logo asked while a key was held: a known load flake). Not restarted (rule: never restart a reaped run unasked in the background).

## Your step: finish 92d, in order
1. `git -C "<wt>" status` (clean apart from gitignored `artifacts/`) and `log --oneline -3` (top: this handover's commit, then `a0a38ff1`, `878a2251`).
2. Read **only** RELAY.md's 92d block: `grep -n "Part B, leg 464" RELAY.md` and the "Left, in order" bullet after it. You don't need to read the search sources unless something fails.
3. Check free memory first (`powershell -NoProfile -Command "(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB"`). Heavy jobs one at a time, **in the foreground** where they fit in 10 minutes (Claude Code reaps only idle background shells).
4. Rerun alone: `e2e/backup.spec.ts:106` and `e2e/channel-logos.spec.ts:121` (`e2e-some.sh <log> <spec>:<line>`). If backup:106 fails again alone, read its trace (unzip `trace.zip`, grep `"type":"console"`): search changes shouldn't touch it.
5. The tests the reaped run never reached: the spec files sorted after `text-fit.spec.ts` (`ls e2e/*.spec.ts | sort`, take those after text-fit, skipping `*-api` and media specs, which `chromium` ignores anyway), with `--project=chromium`; then `pnpm exec playwright test --project=throttled --no-deps`. `dist/tv` was built at `878a2251` (current).
6. `phone-remote-api.spec.ts` (Done → `search/live/0`): `e2e-web-one.sh <log> e2e/phone-remote-api.spec.ts "<title>"` with `-c playwright.web.config.ts` (needs a current `apps/web/.next`: `pnpm build:web` first if stale; Docker's `lablo-web-*` containers up). Grep the title around line 425.
7. `pnpm verify:engines --self-test` (Docker Desktop is running; row and grid CSS changed). Long: run it in the foreground if it fits, else background with nothing else running.
8. **PR, CI, merge, deploy check, tick 92d** (procedure below). PR title e.g. `feat(search): filter by kind and show the results as tiles (step 92d)`; body drafted in `C:/Users/Omarm/.claude/jobs/44403b0d/tmp/pr-92d.md` (copy it to your job tmp; update the checks line with what you ran: the whole e2e in two parts, engines, the -api spec). End the leg with the "press these keys" checklist below.
9. Then 92e (Search from a screen and its category) is next in RELAY.md, for a fresh leg.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `a0a38ff1` (92d part B's plan note), `878a2251` (part B's tests and CSS), `9cd96e5b` (leg 463's handover), `7fcacc16` (part A), `25d9bfd5` (main's merge of #10). Pushed. `origin/main` = `25d9bfd5`.
- The repo is **PRIVATE**. No PR is open. `core.hooksPath` = `.githooks`.
- **Gitignored:** `artifacts/` (screenshots in `artifacts/screenshots/`, text-fit in `artifacts/screenshots/text-fit/`).
- **Environment:**
  - Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`.
- **Scripts** in `C:/Users/Omarm/.claude/jobs/44403b0d/tmp/`: `gate.sh <files to lint>…`, `e2e-all.sh [skip-build|build-only]`, `e2e-some.sh <log> <spec>…` (adds `--project=chromium`), `e2e-web-one.sh <log> <spec> <title>`, `wait-ci.sh <PR>`, `wait-run.sh <run>`, `wait-deploy.sh <sha>`, `mutants92d.py`, `pr-92d.md`. Copy what you use into your own job tmp and change their `T=` with Write (not sed). The `wait-*.sh` scripts loop with `sleep`: run them in the background, or use leg 14's Monitor pattern (memory `bg-watcher-memory-reap`) if one gets reaped.

## CI and the merge (every PR)
**One `gh` visibility or merge call per Bash call, each in its own message, never batched** (batched calls gave HTTP 422 "A previous visibility change is still in progress").
1. **Scan** (the branch is pushed; no PR yet, so no run starts): `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (exit 0 = clean).
2. **Open the PR:** flip public (`gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`), then `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`. Wait ~20 s, then wait for checks. Expect 15 checks (relay `skipping`), about 25 minutes.
3. **A fix to an open PR:** scan the local commits (`node "<wt>/.github/scripts/secrets-scan.mjs" origin/main..HEAD`), flip public, *then* push. Flip private while you work on a fix.
4. **A failure:** read `gh run view -R … --job <job> --log-failed` first. Text-fit or reminders at XX:59 UTC: `gh run rerun <run> --failed`.
5. **Green**, each its own call: `gh pr merge <N> -R Omarmarei/test-project --merge`; `gh api repos/Omarmarei/test-project/pulls/<N> --jq '.merged, .merge_commit_sha'`; flip private, then `gh repo view … --json visibility`. Merges need no word from Omar.
6. **Deploy check:** `wait-deploy.sh <merge sha>` (Vercel status, then `https://lablo.net/v1/health` → 200).
7. **Finish:** `git fetch`, `merge --ff-only origin/main`, tick 92d in RELAY.md with a progress-log row, commit, push while private.

## Decisions taken (don't re-argue)
- **2026-12-11, Omar, step 92:** Q1–Q5 all option 1. Order: 92c (done), 92d (now), 92e, then 90b4.
- **92d engineering choices (leg 463; Omar can overrule, they're in the PR body and the handover):** the filters at the search field's end (keeps two rows of "All" in view and Done going down to the results); "All" searches each kind on its own (each row its own best 200 and its own count); OK on a filter re-searches, the focus stays on it; UP from the results goes to the field (RIGHT from there to the filters); the tiles show the name only (no kind or group line); empty rows are hidden.
- **Step 92 choices (RELAY ~5940):** the 50-channel history is for every viewer; "Watched" records an item when it starts playing; an episode found by search sits in the Series row; the entries show only when they hold something.
- **92c:** `watched` optional (no profile version bump), synced in the `watch` section; the screen lists the newest 100 still in the catalogs, the profile keeps 200.
- **2026-12-10, Omar, step 90 (all option 1):** One covers the TV that paid or typed its code; the pass is a voucher kind only; beta vouchers are Home; Buy screen: Home first; One, Home and the upgrade are Samsung Non-consumables; the pass reminders go, the code mail and "Lost your code?" stay; Egypt's price from launch.
- **Omar:** "Always merge without my confirmation." No more secrets reminders. The cap is 700. Production migrations stay his word each time.

## Gotchas
- **New this leg (memory `iptv-ui-test-gotchas`, "Leg 464"):** the navigator tells listeners only when a position changes, so prove a re-layout guard by scrolling an earlier and a later zone; px offsets written for normal text drift at Larger text (label 40, caption 37: TextField 165 px, not 150): use tokens and pin it in text-fit; the mock's images are 1x1 (route them); throttled timing must not wait on `data-pending` (image rest timer) and must count overlapping worker calls once.
- **Arabic shows Western digits** (ADR-011): the row count reads `8` in ar too.
- **Memory pressure (memory `bg-watcher-memory-reap`):** a reaped background run must not be restarted in the background unasked. Run heavy checks one at a time, in the foreground in chunks under 10 minutes. A reaped mutation run can leave a mutant applied: check `git status`.
- **Known flakes:** at XX:59 UTC text-fit and reminders; `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts:217` (the old line; it's now around 245); under load `phone-remote-api:2203`, `remote-page-api:2449`, `licence-phone-api:107`, `licence-household.spec.ts:131`, `backup-settings.spec.ts:290`, `channel-logos.spec.ts:121`.
- **The images:** `pending` counts requests + the rest timer + images in flight (`PosterLoader.inFlight`), so `settled(search)` waits for logos and posters to load or fail. If a spec hangs on `data-pending`, look at an image URL the mock never answers.
- **TV code imports no values from `@lablo/data`'s root** (types only; `@lablo/data/client` for values). Budget: main 500 (now 490.1 on Tizen) / lazy 200 / workers 150 KB.
- **Plain `pnpm e2e` never reaches `playing` for a film**; `pnpm e2e` skips the media and `*-api` specs (grep them too).
- **A chromium failure in `pnpm e2e` skips the throttled project** ("10 did not run"): rerun failures alone, then `--project=throttled --no-deps`. To read a failed e2e's console, unzip its `trace.zip` right away and grep `"type":"console"`.
- **Mutation runner:** `Popen` + `communicate(timeout)`, `taskkill /T /F` on a timeout, restore in `finally`, a control per group; list first; read each kill's failing check.
- **The context check fires at 270k.** e2e output is heavy: log to files, read with `tail -n`/`grep`.
- **Earlier legs:** text-fit's `fresh()` keeps the profile; `text(page, id)` on a missing id waits 240 s; a pushed screen leaves both in the DOM; French lines hold no-break spaces; the classifier refuses `prisma migrate deploy` on production in a background leg (needs-you).
- **Typecheck:** `pnpm -r --no-bail --workspace-concurrency=4 run typecheck` and `pnpm exec tsc -p tsconfig.json --noEmit`.
- **Shell:** foreground `sleep` refused; no `jq` (use `gh --jq`); `tail` takes one file with `-n N`; `python -I` ignores `PYTHONIOENCODING`; never run prettier; no `cd X && …` compounds; never end a reply on a status line without a tool call (waiting on a background notice is fine).
- **TV UI:** never edit TV sources while e2e or mutants run; UI steps end with a "press these keys" checklist.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env` go only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Press these keys (92d, once merged)**, in `pnpm dev`: Live's header "Search" (or BLUE), type a word: Channels, Movies and Series rows with their counts, logos and posters; DOWN walks the rows, the view follows; RIGHT from the field reaches All / Live / Movies / Series, OK on "Movies" shows the movies alone as a grid (the text stays), "All" brings the rows back; OK on a tile plays the channel or opens the details, Back returns to it; Back to the field, Back closes. Try Settings › Appearance › Larger text too: the filters stay level with the field.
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
- **The cap is 700:** leg 465 is next, 236 left.
