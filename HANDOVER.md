# Lablo IPTV: relay leg 457 opening prompt (written 2026-12-11 by leg 456)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#8 is the latest, merged**).

## What leg 456 did (don't redo)
- **Step 92a finished, merged and live: PR #8, merge `a1d49c16`** (`20bf6708`; 15 CI checks green on the first run; Vercel success; `https://lablo.net/v1/health` 200). **92a is ticked.**
  - Under a movie's or an episode's seek bar: "1:23:45 left · Ends at 10:41 PM" (`player.timeLeft`, 4 languages; fr/es drafts). `TimeLeftView` (exported) and `TimeLeft` in `apps/tv/src/player/PlayerScreen.tsx`; CSS `.player__left` in `player.css`.
  - Verified: unit `time-left.test.ts` (6); `movie-resume.spec.ts` (en, ar) reads 9:56, the end moving on while it waits, 4:26 and 4:16; text-fit's new look `player-movie` in 4 languages × 2 sizes, screenshots looked at; 9 of 9 mutants killed.
- **Step 92b part (1) committed: `168d41c1`.**
  - `MAX_CHANNELS`, `VIEWER_CAPS.channels` and `RECENT_CHANNELS` are now 50 (were 20), and the sync layout follows.
  - A large household's backup at 50 each is 296.5 KB of 383 KB (77%; the test allows 85%).
  - Whole `pnpm test` 21124 green, typecheck green. Not yet in a PR: it rides with 92b's PR.
- `71ff9809`: RELAY ticks 92a, notes 92b part (1), adds leg 456's row. All pushed.

## Your step: 92b part (2), the Live screen's "Recently watched", then 92b's PR
1. Read **RELAY.md line 5942** (92b: part (1) done, the plan for (2)). Line 5940 has the rules for every part of step 92 and the engineering choices.
2. Read the code it names, and only that:
   - `apps/tv/src/live/live-state.ts`:
     - the `RailEntry` union at 171;
     - `railEntries()` 570-618;
     - a favourites list filled through `readKeys`/`itemsByKey` at 871-897;
     - the BLUE key and header Search near 1607/1618, for context only.
   - `apps/tv/src/main.tsx`:
     - 794, where the memory goes to Home only;
     - 1207, where `tuned` writes the memory.
   - `apps/tv/src/movies/movies-state.ts` 514-571 (`refreshContinued`/`applyContinued`), the pattern for re-reading when the screen is on top again.
   - `apps/tv/src/live/LiveApp.tsx` `entryLabel` 229-235.
   - `apps/tv/src/player/player-memory.ts`: `recent()` (line 55 is its type) and `RECENT_CHANNELS` (127).
3. Build it:
   - A `RailEntry` kind `recent` at the top of the rail, labelled `live.recent` "Recently watched" (4 languages).
   - It holds the memory's channels, newest first, and shows only when it holds something.
   - Locked groups and a kids profile hide their channels, as everywhere else.
   - It is re-read when the Live screen is on top again after the player, never while its own list is browsed.
4. Test it (the "Done when" at line 5942):
   - Unit tests: the entry first, newest first, hidden when empty, the re-read, locked channels left out.
   - An e2e (`groups.spec.ts` or a new spec): play three channels, find them newest first under "Recently watched", then a fourth on top.
   - `home.spec.ts` stays green (Home still shows 20).
   - Text-fit of the rail in 4 languages at both sizes.
   - Mutants, listed first.
   - The whole `pnpm test` and typecheck.
5. Then 92b's PR (part (1) rides with it) and CI as below, and tick 92b. **Next: 92c.**

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of:
  - `71ff9809` (RELAY);
  - `168d41c1` (92b part 1);
  - `a1d49c16` (main's merge of #8);
  - `20bf6708`.
- Pushed. `origin/main` = `a1d49c16`. Working tree clean.
- Gitignored leftovers:
  - `artifacts/456-tools/92b-part1.patch`: already committed, ignore it.
  - `artifacts/452-tools/`, `451-`, `450-`, `448-`, `447-`, `446-tools`: old, ignore them.
  - Screenshots are in `artifacts/screenshots/` (text-fit's in `artifacts/screenshots/text-fit/`).
- The repo is **PRIVATE**. No PR is open. `core.hooksPath` = `.githooks`. Docker's `lablo-web-*` containers are up.
- Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path). For e2e: `export LABLO_E2E_PORT=5395`.
- e2e command: `pnpm --dir "<wt>" exec playwright test e2e/<file> --project=chromium --reporter=line`.
- One web test file: `pnpm exec vitest run -c vitest.web.config.ts <file>` from `<wt>`.

## CI and the merge (every PR)
**One `gh` visibility or merge call per Bash call, each in its own message, never batched.** Legs 455 and 456 batched them and got HTTP 422 "A previous visibility change is still in progress". Leg 455's merge was refused; leg 456's merge passed only by luck.
1. **Scan:**
   - Push while private.
   - Run `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (exit 0 = clean).
2. **Open the PR:**
   - Flip public: `gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`.
   - `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`.
   - Wait with a bounded background script (leg 456's shape: sleep 20, then 60 tries × 60 s; stop at ≥ 11 checks with none pending; `gh pr checks N --json bucket --jq …`). Expect 15 checks (relay `skipping`), about 20 minutes.
3. **A failure:** read the failed job's log first (`gh run view <run> --log-failed`). A text-fit or reminders failure at XX:59 UTC is the known trap: `gh run rerun <run> --failed`.
4. **Green.** The repo is still public, so each of these is its own call:
   - `gh pr merge <N> -R Omarmarei/test-project --merge`.
   - Confirm: `gh api repos/Omarmarei/test-project/pulls/<N> --jq .merged`.
   - Flip private, then check with `gh repo view … --json visibility`.
   - Merges need no word from Omar.
5. **Deploy check:** poll `gh api repos/Omarmarei/test-project/commits/<sha>/status` (Vercel context) 15 s apart until success (about 1 minute). Then `curl https://lablo.net/v1/health` → 200.
6. Finish:
   - `git fetch`, then `merge --ff-only origin/main`.
   - Tick the step and commit.
   - Push while private.
7. **Overlap:** next-step work done while CI runs stays uncommitted until the merge (a push adds it to the open PR). Save it as a patch in `artifacts/<leg>-tools/`.

## Decisions taken (don't re-argue)
- **2026-12-11, Omar, step 92 (Q1–Q5 all option 1):** written in RELAY's step 92 (line 5927 on). The order is 92 (92b next), then 90b4.
- **Step 92's engineering choices (leg 455; Omar can overrule; RELAY line 5940):**
  - The 50-channel history holds for every viewer. Leg 456 measured it: the backup fits.
  - "Watched" records an item when it starts playing.
  - An episode found by search sits in the Series row.
  - "Recently watched" and "Watched" show only when they hold something.
- **92a's choices (leg 456):**
  - The line is centred under the seek pill, in muted label type.
  - The time left is the difference of the bar's two ends in whole seconds, so the numbers add up.
  - Spanish draft: "Quedan {left} · Termina: {end}" (avoids "a las 1").
  - French draft: "Reste {left} · Fin à {end}".
  - Arabic: "المتبقي {left} · ينتهي في {end}".
- **2026-12-10, Omar, step 90's questions (all option 1):**
  - Q1: a One covers the TV that paid or typed its code.
  - Q2: the pass is a voucher kind only.
  - Q3: beta vouchers are Home.
  - Q4: Home first, focus on Home with 2+ TVs, the promise line.
  - Q5: One, Home and the upgrade are Samsung Non-consumables.
  - Q6: the pass reminders go; the code mail and "Lost your code?" stay.
  - Q7: "Buy on your phone" from Egypt at Egypt's price from launch.
- **Omar:** "always merge without my confirmation"; no more secrets reminders; cap 700. Production migrations stay his word each time.
- **Earlier engineering choices (Omar can overrule):**
  - A lock `over` always says "Your free trial has ended".
  - The One-elsewhere line has two keys, not an ICU plural.
  - The upgrade offer is in 90c2.
  - 90b3b hides only a held One; a Home held changes nothing.
  - A TV with no code shows One, since restore runs only with a code kept.

## Gotchas
- **New this leg (leg 456):**
  - The synthetic-media e2e keeps the player "Connecting…", but a movie's `position` still ticks every second while the player is open. So a value drawn from `Date.now()` redraws, and an e2e can poll a `data-*` attribute to see it move.
  - Movie streams can be held in a spec with `page.route('**/movie/**', async (route) => { await route.fetch().catch(() => undefined); })` (text-fit's `player-movie` look does this, then `page.unroute`).
  - ar-SA's default digits are Latin (`1:23:45`).
  - fr/es catalogs read English in unit tests until `await loadLanguage('fr')`.
  - A `console.log` probe in a test, run with `-t`, measured the backup size. Take it out after.
- **Mutants:**
  - Leg 456's runner was `$CLAUDE_JOB_DIR/tmp/mutate92a.py` (gone with the job). Its shape:
    - each mutant is an exact replacement that must occur once;
    - `Popen` + `communicate(timeout)`, with `taskkill /T /F` on a timeout;
    - the file is restored in `finally`;
    - a control run per group (`u` vitest, `e` playwright `--grep en-US`);
    - a unit kill must show `FAIL … > <title>`, an e2e kill its assertion's regex, plus "N failed".
  - Mutate TV sources only while no e2e runs.
- **Older lessons:**
  - Leg 455:
    - A spec's `text(page, id)` on a missing test id waits out the whole 240 s. Put `await expect(page.getByTestId(id)).toBeVisible()` first.
    - Text-fit for a line that only one store state shows: draw it into the DOM, `look`, undo it.
    - A screen pushed over another leaves both in the DOM: scope selectors.
  - Leg 454: the real e2e server answers `exempt`, never `trial`/`locked`.
  - Leg 453: after removing a catalog key, grep e2e/apps/tools/test for it.
  - Leg 452: French lines hold no-break spaces. A new field on `LicenceStatus` stays optional.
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
  - The whole `pnpm test` (21124 at `168d41c1`) and the typecheck.
  - eslint on the touched files.
  - rights-names after `git add`.
  - `git diff --cached --name-only`.
- **Known flakes:**
  - At XX:59 UTC: text-fit and reminders.
  - `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts:217`.
  - Under load: `phone-remote-api.spec.ts:2203`, `remote-page-api.spec.ts:2449`, `licence-phone-api.spec.ts:107`.
- **TV UI:**
  - Never edit TV sources while e2e runs.
  - Text-fit every changed screen in en/ar/fr/es at both sizes (`pnpm exec playwright test e2e/text-fit.spec.ts`, about 4 minutes).
  - Row and list CSS changes run `pnpm verify:engines --self-test`: 92b's rail entry reuses the rail's CSS, so run it only if you change that CSS. 92d will.
  - UI steps end with a "press these keys" checklist for Omar.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env` go only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time (the `lablo_e2e` test database is not production).

## Carry-forward reminders for Omar
- **Press these keys (92a), in `pnpm dev`:**
  1. From the header, open Movies.
  2. Pick a film and press OK, then Play.
  3. Under the seek bar: "9:56 left · Ends at …" (the clock plus the time left).
  4. FF, then RIGHT: the time left drops by the jump.
  5. While paused, or while it connects, the "Ends at" time moves on with the clock.
  6. An episode of a show shows the same line. The live bar is unchanged.
- **Press these keys (90b3b), in `pnpm dev`:**
  1. Open the app with `?store-owned=one`.
  2. Make a Lablo code (Settings › Licence › Make a Lablo code).
  3. Press Buy a licence: Home alone, with "This Samsung account has bought a One licence already." and the focus on Home.
- **Prices (decision 20):** setting `LABLO_WEB_PRICES` or the store keys before 90b4 merges opens the sale with draft words.
- **Samsung follow-up:** he posts it on the reopened ticket:
  - Q3: yes or no, with Checkout present.
  - Confirm `sbox-checkoutapi` as DEV.
  - Ask what `buyItem` answers when an account buys a Non-consumable it already owns.
  - Record the answer in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open: it needs a TV that stays awake.
- **Drafts:** step 89's mark stays provisional until he gives a logo. The French and Spanish words are drafts (90b3's and step 92's too).
- **Waiting on others:** Paymentwall's reply. When it comes, ask whether it covers LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist):
  - Brief the lawyer (One and Home, 90b5).
  - The Samsung Partner application and DPI bank details, once the registration number arrives.
  - French and Spanish reviewers.
  - Beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, and Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 457 is next, 244 left.
