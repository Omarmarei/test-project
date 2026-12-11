# Lablo IPTV: relay leg 455 opening prompt (written 2026-12-11 by leg 454)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#6 is the latest, merged**).

## What leg 454 did (don't redo)
- **Step 90b3a finished, merged and live: PR #6, merge `5ff3a56d`** (15 CI checks green on the first run; Vercel success; `https://lablo.net/v1/health` 200).
  - Every `licence-*-api` spec was green against the real server (64).
  - A new real-server e2e (second test in `e2e/licence-two-tvs-api.spec.ts`) covers a TV on a code whose One covers another TV: the line on its Licence page, its Buy screen (Home focused) and its lock card.
  - The engines stand-in now sends a `codeLicence` the test gives (`LicenceStandInNext.codeLicence`).
  - Text-fit with the One line was green in en/ar/fr/es at both text sizes, and the screenshots were looked at.
  - Mutants: 5 of 5 killed, each kill read.
- **Omar asked for new features in the tab (2026-12-11), and RELAY now has them as step 92**, with his words, what exists today, and his answers "1 1 1 1 1" (option 1 each):
  - **History:** the Live screen's rail gets "Recently watched" (the last 50 channels). Movies and Series gain "Watched" (everything played) beside "Continue watching".
  - **Time left:** "1:23:45 left · Ends at 22:41" under the player's bar for a movie or an episode.
  - **Search:** a Search button on the Live, Movies and Series screens, preset to the screen's kind and the category on show, one press to widen. All / Live / Movies / Series filters. The results as a grid of posters and logos ("All": a row per kind).
  - **Order: after 90b3, before 90b4.** 90b4's line says it waits for step 92.
- Commits: `061178d6` (step 92), `8264427b` (tests), `476455da` (RELAY: 90b3a merged; 90b3b's plan). All pushed.

## Your step: 90b3b (Samsung Q5), its own PR; then step 92
Read **RELAY.md: grep `Leg 454's plan for it`** (one paragraph under the `**90b3b (next leg):**` line, about line 5909). It gives the files and line numbers:
- `StoreShop.restore` → `{ receipts, owned }` (`packages/platform-api/src/index.ts:265`);
- `samsung-checkout.ts:214-238` and its `buy` fallback at :300;
- `platform-browser/src/fake-store.ts:72` (a `?store-owned=one` param);
- `apps/tv/src/licence/screens/buy.ts:249-275` (`restored`): One left off the shelf, plus the new line `licence.oneOwned` "This Samsung account has bought a One licence already." in four languages, drawn in `BuyScreens.tsx:~98`;
- the tests, `licence-samsung.spec.ts`, text-fit, mutants listed first.

Then the PR and CI (below), then tick 90b3.

**After 90b3 is merged: step 92.** Its first leg plans it: grep `- [ ] 92.` in RELAY.md and read that block (about 20 lines). Split it into 92a… with a "Done when" each.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, on top of `476455da` → `5ff3a56d` (main's merge of #6) → `8264427b` → `061178d6` → … Pushed. `origin/main` = `5ff3a56d`. Working tree clean.
- Gitignored leftovers: `artifacts/452-tools/` (old patch, ignore), `artifacts/451-tools/`, older `446-`/`447-`/`448-`/`450-tools`; screenshots in `artifacts/screenshots/`.
- The repo is **PRIVATE**. No PR is open. `core.hooksPath` = `.githooks`.
- Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path). For e2e: `export LABLO_E2E_PORT=5395`. One web test file: `pnpm exec vitest run -c vitest.web.config.ts <file>` from `<wt>`.
- Real-server TV specs: `pnpm build:web` first (Docker's `lablo-web-*` containers are up), then `pnpm exec playwright test -c playwright.web.config.ts <file> --grep "…" --project=tv`. The file filter goes **before** the project flag, or `--project=tv`: `--project tv <file>` swallows the file.

## CI and the merge (every PR)
1. **Scan:** `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (exit 0 = clean), after the push too.
2. **Open the PR:**
   - Push while the repo is private.
   - Flip it public **alone in its Bash call**: `gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`.
   - `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --body-file …`.
   - Wait with a bounded background script: 60 tries × 60 s, stop at ≥ 11 checks with none pending. Expect 15 checks, about 22 minutes.
3. **A failure:** read the failed job's log first (`gh run view <run> --log-failed`). A text-fit or reminders failure at XX:59 UTC is the known trap: `gh run rerun <run> --failed`.
4. **Green:**
   - Flip private, then public again.
   - `gh pr merge <N> -R Omarmarei/test-project --merge` **alone in its call**.
   - Confirm with `gh api repos/Omarmarei/test-project/pulls/<N> --jq .merged`.
   - Flip private, alone in its call.
   - Merges need no word from Omar.
5. **Deploy check:** `gh api repos/Omarmarei/test-project/commits/<sha>/status` until Vercel is success (about 1 minute; a loop script, 15 s apart), then `curl https://lablo.net/v1/health` → 200.
6. Fetch, `merge --ff-only origin/main`, tick, commit, push while private.

## Decisions taken (don't re-argue)
- **2026-12-11, Omar, step 92 (Q1–Q5 all option 1):** written in RELAY's step 92; the order is 90b3, then 92, then 90b4.
- **2026-12-10, Omar, step 90's questions (all option 1):**
  - Q1: a One covers the TV that paid or typed its code.
  - Q2: the pass is a voucher kind only.
  - Q3: beta vouchers are Home.
  - Q4: Home first on the Buy screen, focus on Home with 2+ TVs, the promise line.
  - Q5: One, Home and the upgrade are Samsung Non-consumables.
  - Q6: the pass reminders go; the code mail and "Lost your code?" stay.
  - Q7: "Buy on your phone" from Egypt at Egypt's price from launch.
- **Omar:** "always merge without my confirmation"; no more secrets reminders; cap 700. Production migrations stay his word each time.
- **Engineering choices (Omar can overrule):**
  - A lock `over` always says "Your free trial has ended".
  - The One-elsewhere line has two keys (one One / several), not an ICU plural.
  - The upgrade offer is in 90c2.
  - 90b3b hides One on Samsung when the account's list for the household holds an applied One.
  - Leg 454 merged 90b3a alone (PR #6) instead of one PR with 90b3b.

## Gotchas
- **New (leg 454), in memory `iptv-ui-test-gotchas`:**
  - The real e2e server's config locks no TV, so an unlicensed TV is always `exempt` there. To test a trial or lock screen with real data, re-sign the check's answer: see `asTrial` in `licence-two-tvs-api.spec.ts`.
  - On the fake server, `config.licence.next` takes `codeLicence`.
  - The lock card shows only once Settings is left: BACK to the settings row, then BACK.
  - The Licence page's buttons for a seated TV in a trial: check, show, tvs, buy, close.
- **Mutants:** `$CLAUDE_JOB_DIR/tmp/mutate.cjs` is gone with the job. Its shape: an exact replacement that must occur once, vitest on the named files, the file restored in `finally`, and a control run first. Mutate TV sources only while no e2e runs.
- **Leg 453:** after removing a catalog key, grep e2e/apps/tools/test for it too (loosely typed `words` escape tsc).
- **Leg 452:**
  - French catalog lines hold no-break spaces: copy an Edit's `old_string` only up to the character before one.
  - A new field on `LicenceStatus` stays optional.
- The auto-mode classifier refuses `prisma migrate deploy` on production in a background leg: stop as needs-you.
- **Typecheck:**
  - `pnpm typecheck` stops at the root tsc's first failure.
  - Use `pnpm -r --no-bail --workspace-concurrency=4 run typecheck` for every package, and `pnpm exec tsc -p tsconfig.json --noEmit` for the root.
  - Send eslint's output to a log and echo `$?`.
- **Shell:**
  - Foreground `sleep` is refused: loops go in scripts.
  - `MSYS_NO_PATHCONV=1` for `/path` args.
  - No `jq`: use `gh --jq`.
  - Never run prettier.
  - Commit with `git commit -F`.
  - No `cd X && …` compounds.
  - Never end a reply on a status line without a tool call; waiting on a background run's notice is fine.
- **Before every commit:** the whole `pnpm test` (21095 at `8264427b`) and `pnpm typecheck`, eslint on the touched files, rights-names after `git add`, and `git diff --cached --name-only`.
- **Known flakes:**
  - At XX:59 UTC: text-fit and reminders.
  - `player-media.spec.ts:937`, `live-preview.spec.ts:235`, `search-throttled.spec.ts:217`.
  - Under load: `phone-remote-api.spec.ts:2203`, `remote-page-api.spec.ts:2449`, `licence-phone-api.spec.ts:107`.
- **TV UI:**
  - Never edit TV sources while e2e runs.
  - Text-fit every changed screen in en/ar/fr/es with Larger text.
  - Row and list CSS changes run `pnpm verify:engines --self-test`.
  - UI steps end with a "press these keys" checklist for Omar.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`, only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word each time (the `lablo_e2e` test database is not production).

## Carry-forward reminders for Omar
- **Prices (decision 20):** setting `LABLO_WEB_PRICES` or the store keys before 90b3 and 90b4 merge opens the sale with draft words.
- **Samsung follow-up:**
  - He posts it on the reopened ticket: Q3 yes/no with Checkout present, and confirm `sbox-checkoutapi` as DEV.
  - Record the answer in `Lablo-docs/store/payments-questions.md`.
  - Worth adding: what `buyItem` answers when an account buys a Non-consumable it already owns. 90b3b assumes a refusal.
- **Step 42's 8 h LG soak** stays open: it needs a TV that stays awake.
- **Step 89:** the mark is provisional until he gives a logo. French and Spanish words are drafts, and so are 90b3's new lines.
- **Waiting on others:** Paymentwall's reply. When it comes, ask whether it covers LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist): brief the lawyer (One and Home, 90b5), the Samsung Partner application and DPI bank details once the registration number arrives, French and Spanish reviewers, beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, and Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 455 is next, 246 left.
