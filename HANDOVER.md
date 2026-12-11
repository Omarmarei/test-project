# Lablo IPTV: relay leg 456 opening prompt (written 2026-12-11 by leg 455)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#7 is the latest, merged**).

## What leg 455 did (don't redo)
- **Step 90b3b finished, merged and live: PR #7, merge `869897a5`** (15 CI checks green on the first run; Vercel success; `https://lablo.net/v1/health` 200). **Step 90b3 is ticked** (90b3a was PR #6).
  - Samsung's `restore` now answers `{ receipts, owned }` (`StoreRestored` in platform-api). `owned` = our products the household's purchase list holds applied and not cancelled.
  - The Buy screen leaves a held One off (`shelfFor` in `buy.ts`) and shows "This Samsung account has bought a One licence already." (`licence.oneOwned`, 4 languages; fr/es drafts), with the focus on Home. The fake store takes `?store-owned=one|home`.
  - Verified: unit +15 (21110 green); `licence-samsung.spec.ts` new test; `licence-samsung-api.spec.ts` (en and ar on the real API); text-fit in 4 languages × 2 sizes with screenshots looked at; fake-server licence e2e 32 green, real-server 6 green; `build:tv` green; 11 of 11 mutants killed.
- **Step 92 is planned:** RELAY.md now splits it into **92a–92e, a PR each**, with files, line numbers and a "Done when" for each. The plan came from a code survey at `39863a0b`.
- Commits: `39863a0b` (90b3b), `869897a5` (main's merge of #7), `b4c84831` (RELAY: 90b3 ticked, 92 split, leg 455's row). All pushed.

## Your step: 92a (time left under the player's bar), its own PR
1. Read **RELAY.md lines 5927–5946** (step 92: Omar's words, what exists, his answers, and leg 455's plan). Your part is **line 5941 (`92a`)**; line 5940 has the rules for every part and the engineering choices.
2. Read the code it names, and only that:
   - `apps/tv/src/player/PlayerScreen.tsx` lines 79–117 (`SeekBar`: `player__elapsed`, `ProgressBar`, `player__length`; the live branch `player__aired`) and 225–243 (the VOD branch of `InfoBar`: the clock at 236, `SeekBar` at 239).
   - `apps/tv/src/player/player-state.ts` around 205 and 528 (`position` ticks every `POSITION_MS` = 1000) and 334–342 (`PlayingMovie.lengthMs`).
   - `packages/ui/src/i18n/format.ts` 179 (`formatTime`) and 193 (`formatDuration`), exposed as `i18n.time` and `i18n.duration`.
   - `apps/tv/src/player/player.css` 455–490.
   - Memory `iptv-bidi-old-engines` (`isolateText` for times inside an Arabic sentence).
3. Build it: the line "{left} left · Ends at {end}" under the bar for a movie or an episode with a known length; none without a length; the live branch unchanged.
4. Test it:
   - A unit test on the view: left, the end at a pinned clock, nothing without a length, Arabic isolates.
   - The e2e: `movie-resume.spec.ts` or `continue-watching.spec.ts` reads the line moving on. `clock-guide-key.spec.ts` stays green.
   - Text-fit: the player VOD look in 4 languages at both sizes. Grep `e2e/text-fit.spec.ts` for `player` to find where the VOD player is looked at.
   - Mutants, listed first.
   - The whole `pnpm test` and typecheck.
5. Then the PR and CI (below), and tick 92a. **Next: 92b.**

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `b4c84831` → `869897a5` (main's merge of #7) → `39863a0b` → … Pushed. `origin/main` = `869897a5`. Working tree clean.
- Gitignored leftovers: `artifacts/452-tools/`, `451-`, `450-`, `448-`, `447-`, `446-tools` (old, ignore). Screenshots are in `artifacts/screenshots/` (text-fit's in `artifacts/screenshots/text-fit/`).
- The repo is **PRIVATE**. No PR is open. `core.hooksPath` = `.githooks`. Docker's `lablo-web-*` containers are up.
- Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path). For e2e: `export LABLO_E2E_PORT=5395`.
- One web test file: `pnpm exec vitest run -c vitest.web.config.ts <file>` from `<wt>`.
- Real-server TV specs: `pnpm build:web` first, then `pnpm exec playwright test -c playwright.web.config.ts <file> --project=tv` (the file before the project flag).

## CI and the merge (every PR)
**One `gh repo edit` per Bash call, and never in a parallel batch:** leg 455 sent private→public→merge together and got "A previous visibility change is still in progress" and a refused merge.
1. **Scan:** `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (exit 0 = clean). Run it again after the push.
2. **Open the PR:**
   - Push while the repo is private.
   - Flip it public: `gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`.
   - `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --body-file …`.
   - Wait with a bounded background script: 60 tries × 60 s, stop at ≥ 11 checks with none pending. Expect 15 checks, about 22 minutes.
3. **A failure:** read the failed job's log first (`gh run view <run> --log-failed`). A text-fit or reminders failure at XX:59 UTC is the known trap: `gh run rerun <run> --failed`.
4. **Green**, each step alone in its call:
   - Flip private.
   - Flip public.
   - `gh pr merge <N> -R Omarmarei/test-project --merge`.
   - Confirm with `gh api repos/Omarmarei/test-project/pulls/<N> --jq .merged`.
   - Flip private.
   - Merges need no word from Omar.
5. **Deploy check:** loop `gh api repos/Omarmarei/test-project/commits/<sha>/status` 15 s apart until Vercel is success (about 1 minute), then `curl https://lablo.net/v1/health` → 200.
6. Fetch, `merge --ff-only origin/main`, tick, commit, push while private.

## Decisions taken (don't re-argue)
- **2026-12-11, Omar, step 92 (Q1–Q5 all option 1):** written in RELAY's step 92. The order is 90b3 (done), then 92, then 90b4.
- **Step 92's engineering choices (leg 455; Omar can overrule; RELAY line 5940):**
  - The 50-channel history holds for every viewer.
  - "Watched" records an item when it starts playing.
  - An episode found by search sits in the Series row.
  - "Recently watched" and "Watched" show only when they hold something.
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
  - 90b3b hides only a held One: a Home held changes nothing.
  - A TV with no code shows One, since restore runs only with a code kept.

## Gotchas
- **New this leg (leg 455)**, in memory `iptv-ui-test-gotchas`:
  - A spec's `text(page, id)` on a missing test id waits out the whole 240 s test timeout. Put `await expect(page.getByTestId(id)).toBeVisible()` first.
  - Text-fit for a line that only one store state shows: draw it into the DOM, `look`, then undo it in the next `evaluate`.
  - A screen pushed over another leaves both in the DOM: scope selectors with `[data-testid=<screen>] …`.
- **Mutants:** `$CLAUDE_JOB_DIR/tmp/mutate.cjs` is gone with the job. Its shape: an exact replacement that must occur once, vitest on the named files, the file restored in `finally`, a control run first, and the kill checked by the named test's title. Mutate TV sources only while no e2e runs.
- **Older lessons:**
  - Leg 454: the real e2e server answers `exempt`, never `trial`/`locked` (`asTrial` in `licence-two-tvs-api.spec.ts`).
  - Leg 453: after removing a catalog key, grep e2e/apps/tools/test for it.
  - Leg 452: French lines hold no-break spaces (copy an Edit's `old_string` only up to the character before one). A new field on `LicenceStatus` stays optional.
- The auto-mode classifier refuses `prisma migrate deploy` on production in a background leg: stop as needs-you.
- **Typecheck:**
  - Use `pnpm -r --no-bail --workspace-concurrency=4 run typecheck` for every package, and `pnpm exec tsc -p tsconfig.json --noEmit` for the root.
  - Send eslint's output to a log and echo `$?`.
- **Shell:**
  - Foreground `sleep` is refused: loops go in scripts.
  - No `jq`: use `gh --jq`.
  - Never run prettier.
  - Commit with `git commit -F`.
  - No `cd X && …` compounds.
  - Never end a reply on a status line without a tool call; waiting on a background run's notice is fine.
- **Before every commit:** the whole `pnpm test` (21110 at `39863a0b`) and the typecheck; eslint on the touched files; rights-names after `git add`; `git diff --cached --name-only`.
- **Known flakes:**
  - At XX:59 UTC: text-fit and reminders.
  - `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts:217`.
  - Under load: `phone-remote-api.spec.ts:2203`, `remote-page-api.spec.ts:2449`, `licence-phone-api.spec.ts:107`.
- **TV UI:**
  - Never edit TV sources while e2e runs.
  - Text-fit every changed screen in en/ar/fr/es at both sizes.
  - Row and list CSS changes run `pnpm verify:engines --self-test` (92d will).
  - UI steps end with a "press these keys" checklist for Omar.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env` go only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time (the `lablo_e2e` test database is not production).

## Carry-forward reminders for Omar
- **Press these keys (90b3b), in `pnpm dev`:** open the app with `?store-owned=one`. Make a Lablo code (Settings › Licence › Make a Lablo code), then press Buy a licence: Home alone, "This Samsung account has bought a One licence already." above the promise, the focus on Home. Without the parameter, both offers show.
- **Prices (decision 20):** setting `LABLO_WEB_PRICES` or the store keys before 90b4 merges opens the sale with draft words.
- **Samsung follow-up:** he posts it on the reopened ticket:
  - Q3: yes or no, with Checkout present.
  - Confirm `sbox-checkoutapi` as DEV.
  - Ask what `buyItem` answers when an account buys a Non-consumable it already owns (90b3b assumes a refusal and now hides the One).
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
- **The cap is 700:** leg 456 is next, 245 left.
