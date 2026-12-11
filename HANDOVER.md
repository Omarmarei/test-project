# Lablo IPTV: relay leg 461 opening prompt (written 2026-12-11 by leg 460)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#9 is the latest, merged**; none open).

## What leg 460 did (don't redo)
- **Step 92c part 1, the data layer, is committed and pushed** (`ac8f4f29`, green: whole `pnpm test` 21162, both typechecks, eslint, rights-names):
  - `packages/data/src/watched.ts`: `WatchedEntry { key, kind: 'movie' | 'series', updated }`, `isWatchedEntry`, `watchedOf(stored)` (reads a stored field: valid entries, each key once, copies), `withWatched(list, entry, cap)` (entry first, its key's old entry out, `null` when it already leads unchanged).
  - `MAX_WATCHED` = 200 (`profile-caps.ts`), `VIEWER_CAPS.watched` = 100.
  - The optional field `ProfileDoc.watched` / `ViewerData.watched` (no version bump; no field when empty), the edit `{ kind: 'watched', entry }` (in `KIDS_EDITS`), source removal, sync (`w:<key>` items `{ kind, updated }` in the `watch` section, applied newest first by `updated`), `SECTION_FIELDS.watch`, the backup check's marker.
  - Exports: `@lablo/data/client` has `WatchedEntry`, `WatchedKind`, `watchedOf`; the index has those plus `isWatchedEntry`, `withWatched`, `MAX_WATCHED`.
  - Also fixed a pre-existing bug: source removal rebuilt viewers 2-5's data without `prefs`, wiping their player choices.
- RELAY.md: notes under 92c (part 1 done, part 2 left in order) and leg 460's progress row.

## Your step: 92c part 2, the write and the UI
1. Read **RELAY.md** around `grep -n '92c. Movies and Series' RELAY.md` (the step line and the two sub-bullets after it: "Part 1 … done", "Part 2, left, in order"). Nothing else in RELAY.
2. Run `git -C "<wt>" status` (expect clean apart from gitignored `artifacts/`) and `git -C "<wt>" log --oneline -5` (top: this handover's commit, then `ac8f4f29`).
3. **The write** (part 2, item 1):
   - `apps/tv/src/player/player-state.ts`: a new option (e.g. `started?: (item, show?: ContentKey) => void`) called once per film when `onStatus` (line ~904) first sees `playing` for `movie.value`; reset the flag in `startFilm` (a new film; the next episode too), not in `playFilm` (a retry of the same film). `progressed` (line 441, called from `keepFilm` at 1199) is the model for the arguments: `shown.episode === null ? item : episode.show.key`.
   - `apps/tv/src/main.tsx` near line 1248 (`progressed: … progress.save(…)`): write `{ kind: 'watched', entry: { key, kind, updated: Date.now() } }` through `dataEngine().editProfile`, and keep a local copy for the screens the way `apps/tv/src/movies/movie-progress.ts` does (load `watchedOf(profile.doc.watched)` at the start, prepend on each write, bump a `version` signal). Putting it in `movie-progress.ts` (one more method and a `watched()` reader) keeps one owner of these reads.
   - Omar's choices (don't re-ask): an item counts **when it starts playing**; an episode counts its show; "an episode found by search sits in the Series row" (its show's key when it has one; check what a playlist (M3U) episode carries).
4. **The entry** (item 2): `apps/tv/src/movies/movies-state.ts`, a "Watched" entry right after "Continue watching" on the Movies and Series rails. Model: `RecentEntry` (94), `heldEntry` (123), `held` (397), `readContinued` (404-418). Movies shows kind `movie`, Series kind `series`; hidden when empty; re-read on return to the screen. Label `watched.title` "Watched" in the en/ar/fr/es catalogs (fr/es are drafts).
5. **Tests and PR** (item 3): unit tests (state: the entry, order, hidden when empty, re-read), the e2e (finish a movie: it leaves "Continue watching" and is under "Watched"; the same for a show). **Grep every e2e spec** for Movies/Series rail walks the new entry shifts, including the specs `pnpm e2e` skips (media and `*-api`). Check `e2e/backup-api.spec.ts`'s `placesFor` and needles (they may list profile fields). Text-fit, mutants (template `artifacts/458-tools/mutants92b.py`), the whole e2e, then the PR.
6. At the context check, commit what is green and hand over.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `ac8f4f29` (part 1), `876d3f4d`, `98460651`, `98e96189` (main's merge of #9). Pushed. `origin/main` = `98e96189`.
- **Gitignored:** `artifacts/458-tools/` (mutation runner `mutants92b.py`), `artifacts/457-tools/`; `dist/tv` built at `9b0f668e` (no TV source change since, but part 2 changes TV sources: rebuild before e2e); `apps/web/.next` current (no `apps/web` change since `4c6ed296`).
- The repo is **PRIVATE**. No PR is open. `core.hooksPath` = `.githooks`. Docker's `lablo-web-*` containers are up.
- **Environment:**
  - Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`.
- **Scripts** in leg 460's job tmp `C:/Users/Omarm/.claude/jobs/e1e10782/tmp/` (copy them into your own job tmp and change `T=`):
  - `gate.sh <files to lint>…` (eslint on the files named, root tsc, every package's typecheck, the whole `pnpm test`; logs `gate-*.log`);
  - `e2e-all.sh [skip-build|build-only]`, `e2e-some.sh <log> <spec>…`, `e2e-web-one.sh <log> <spec> <title>`, `e2e-media-one.sh <log> <spec> <title>`;
  - `wait-ci.sh <PR>`, `wait-run.sh <run>`, `wait-deploy.sh <sha>` (still `08fcb728` paths inside: fix `T=` if they write logs).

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
- **2026-12-11, Omar, step 92:** Q1–Q5 all option 1. Order: 92c (part 2 now), then 92d, 92e, then 90b4.
- **Step 92 choices (RELAY ~5940):** the 50-channel history is for every viewer; "Watched" records an item when it starts playing; an episode found by search sits in the Series row; the entries show only when they hold something.
- **92c engineering choices by leg 460 (Omar can overrule):** `watched` is optional (no profile version bump); it syncs inside the existing `watch` section (no new sync section, no crypto vectors); a key played again moves first with its new time; viewers 2-5 keep 100.
- **92b engineering choices:** "All channels" shown at the start without a last channel; every "All channels" fallback skips the entry; rows show the provider's `chno`, else the number played with; a channel played from the entry keeps its own group; a reread keeps the channels as last read; no extra filter beyond the worker's.
- **2026-12-10, Omar, step 90 (all option 1):** One covers the TV that paid or typed its code; the pass is a voucher kind only; beta vouchers are Home; Buy screen: Home first; One, Home and the upgrade are Samsung Non-consumables; the pass reminders go, the code mail and "Lost your code?" stay; Egypt's price from launch.
- **Omar:** "Always merge without my confirmation." No more secrets reminders. The cap is 700. Production migrations stay his word each time.

## Gotchas
- **New this leg (memory `iptv-data-layer-test-gotchas`, "Leg 460"):** the touch list for a per-viewer optional list in an existing sync section, the cap pins (viewers.test, query-service-viewers.test, sync-sections.test's `SECTION_LAYOUTS`), and the sync generators (`profileFor`, `viewerData` in sync-test-support.ts) now carry `watched`. The largest backup at every cap is 314,099 bytes (the test's 85 % room is 333,580): little room left for the next big field.
- **`pnpm e2e` is not every TV spec.** `playwright.config.ts:32`'s `testIgnore` skips the media specs (`verify:media`) and the `*-api` specs (`e2e:web`'s `tv` project). Run one alone: `playwright test -c playwright.web.config.ts <spec> -g <title>` (needs a current `apps/web/.next`), or `LABLO_E2E_MEDIA=1 playwright test --project=playback-media <spec> -g <title>` (write `--project=x`).
- **The rail's remembered place (leg 458):** BACK from the list focuses the rail on `category`; LEFT from the list and DOWN from the header use `home.position('rail')`; an entry before it needs `home.remember('rail', …)`. UP on rail/1 moves to rail/0. `data-state="memory"` is the focus memory. Check where "Continue watching" sits on the Movies and Series rails and which index LEFT and DOWN land on after a play.
- **Mutation runner** `artifacts/458-tools/mutants92b.py`: `Popen` + `communicate(timeout)`, `taskkill /T /F` on a timeout, restore in `finally`, a control per group; read each kill yourself.
- **The context check fires at 270k.** This leg spent ~200k reading the data layer before its first edit; part 2 should read narrowly (the line ranges above).
- **Earlier legs:** text-fit's `fresh()` keeps the profile (a look after a played item goes last); the refresh after the player lands within milliseconds; `text(page, id)` on a missing id waits 240 s; a pushed screen leaves both in the DOM; the real e2e server answers `exempt`; French lines hold no-break spaces; the classifier refuses `prisma migrate deploy` on production in a background leg (needs-you).
- **Typecheck:** `pnpm -r --no-bail --workspace-concurrency=4 run typecheck` and `pnpm exec tsc -p tsconfig.json --noEmit`.
- **Shell:** foreground `sleep` refused; no `jq` (use `gh --jq`); `python -I` ignores `PYTHONIOENCODING`; never run prettier; no `cd X && …` compounds; never end a reply on a status line without a tool call (waiting on a background notice is fine).
- **Known flakes:** at XX:59 UTC text-fit and reminders; `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts:217`; under load `phone-remote-api:2203`, `remote-page-api:2449`, `licence-phone-api:107`, `licence-household.spec.ts:131`.
- **TV UI:** never edit TV sources while e2e or mutants run; 92c reuses the Movies rail's CSS (no `verify:engines`); 92d changes row and grid CSS and will need it; UI steps end with a "press these keys" checklist.
- **Memory pressure:** one heavy job at a time (e2e, `pnpm test`, mutants).
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env` go only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time.

## Carry-forward reminders for Omar
- **Press these keys (92b, live now)**, in `pnpm dev`: play three channels from "All channels" (OK, then Back after each); the rail's first entry is "Recently watched", newest first; LEFT from the list lands on "All channels"; play another, it goes on top; play one from "Recently watched", it moves first and the focus goes with it; relaunch, the last channel plays from its own group.
- **Press these keys (92a):** in a movie's player, "9:56 left · Ends at …" under the seek bar.
- **Press these keys (90b3b):** `?store-owned=one`, make a Lablo code, then buy a licence: Home alone, with the One line.
- **Prices:** setting `LABLO_WEB_PRICES` or the store keys before 90b4 merges opens the sale with draft words.
- **Samsung follow-up** (he posts it on the reopened ticket): Q3 yes or no with Checkout present; confirm `sbox-checkoutapi` as DEV; ask what `buyItem` answers for an owned Non-consumable; record the answer in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open (needs a TV that stays awake).
- **Drafts:** step 89's mark is provisional; the French and Spanish words are drafts (step 92's too: "Regardées récemment", "Vistos recientemente"; 92c will add "Watched").
- **Waiting on others:** Paymentwall's reply (then ask whether it covers LG apps in the US and the Gulf).
- **His next manual items** (omar-checklist): brief the lawyer (One and Home, 90b5); Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, and Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 461 is next, 240 left.
