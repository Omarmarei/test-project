# Lablo IPTV: relay leg 446 opening prompt (written 2026-12-10 ~21:05 Cairo by leg 445)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1` since the 2026-12-10 rewrite): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it. The private docs (`research/`, `store/payments-questions.md`) live there too; pull before editing, commit with the no-reply address, push its `main` directly.
- **Commit IDs and PR numbers written before 2026-12-10 are the archive's:** map one with `grep ^<old id> "D:/Claude Code PlayGround/Lablo-docs/rewrite/commit-map.txt"`. PR numbers here restart at #1 (#4 is the latest, merged).

## Your step: RELAY step 90a, plan "One and Home" (decision 20)
Read RELAY.md lines 5769–5788 (Phase 23: decision 20, Omar's six answers, the study's suggestions that are NOT his decisions, the evidence paths) and 5789–5824 (step 90 and its sub-steps 90a–90e), and nothing else of the plan.
- **90a (1 leg):** check each item of the study's build list against the code: `LICENCE_SEATS_MAX` and `LICENCE_PRODUCTS` in `packages/protocol/src/licence.ts`; `LABLO_PASS_1Y` / `LABLO_LIFETIME` in `apps/web/src/server/stores/products.ts`; the CHECK constraints on Licence and WebOrder (Prisma schema); the price floors; the "5 TVs" strings in `apps/tv/src/i18n/*-licence.ts` and `apps/web/src/phone/catalog.ts`; `LICENCE_TERMS`. The study's code map: `D:/Claude Code PlayGround/Lablo-docs/research/pricing-2026-12/sources/00-licence-code-map.md` (read that before grepping widely); the proposal's §4.14, §4.6, §4.12 in `research/pricing-2026-12/proposal.md`.
- Split 90b–90e into leg-sized steps in RELAY, each with a runnable "Done when". Mark what needs Omar's word: the Neon production migration of the CHECK constraints, and his questions on the study's suggestions (the pass as a voucher kind only, the trial-ended screen's focus rule, the beta testers' voucher kind, Samsung's product setup). Ask those as a numbered list in a needs-you stop when a sub-step depends on one; don't decide them.
- Also to change with it (90a lists them as items): PLAN-2 §2 and §6.1, ADR-016 where it names the products, the site's buy pages (step 89), the pass reminders (30 and 7 days).
- **Step 91's last check rides on your first PR:** it ticks once one more CI run passes with no rerun of `config-blocklist-play` or `reminders` (RELAY lines 5757–5768, its "Left" bullet). A docs-only 90a PR whose CI skips the e2e shards doesn't count; the first PR that runs the e2e shards does. If either spec fails there, step 91 reopens: read the trace before any rerun.
- **Plan check before you present 90b–90e** (global rule): the migration touches production data, so run the `plan-reviewer` agent on the split and fix what it finds.

## What leg 445 did (step 91)
- **The flake was an app bug.** The failing CI trace (run 48585041597 attempt 2, artifact `playwright-report-1`) put the stream's request 64 ms *before* the OK press: the live list's preview (600 ms after the focus rests) had started the channel while the query worker held the old blocklist. A config answer re-checked only the *open* player's stream (`player-state.ts` `blocklist` subscription), so the preview kept a now-blocked server and OK took it over (step 67c, no new `c.play`) with no card.
- **Fix** (`apps/tv/src/player/player-state.ts` ~2149): `(open.value || previewOpened)`: the box's stream (preview, or kept by Back) is asked again too. A blocked preview fails, OK plays afresh through `PlayerController.play`, and the card shows.
- **Tests:** the Arabic e2e now waits for the preview (`live-preview` `data-previews` 1, the stage holding its stream) before the refresh, then sees it fail and stop, then OK and the card. Old code: 3/3 failures, and CI's exact line-85 failure 2/2. Unit test "asks again about the live list's box's stream too…" fails on the old code. Spec x20 with 4 workers: 60/60.
- **`reminders.spec.ts:90`:** the CI run hit 15:59 and the mock's epoch-aligned EPG put "the next programme" at 16:00, inside the reminder's one-minute lead. The fix is `startTime`, which starts `page.clock` just past that slot start when it's under 3 minutes away (a simulated 15:59: the old line failed in en and ar, the fix passed).
- **PR #4** (`085477d`): CI 15/15 on the first run, merged as `87f8e15` (Omar's standing rule), Vercel success, lablo.net 200 (TV-only change; no site page changed). RELAY notes and the progress row: `ec71dfd`.
- **Two of Omar's decisions** (2026-12-10 ~20:30, relayed by leg 444's tab; the first checked in memory): no more secrets reminders, ever; the fields' line (1.63:1) stays as is ("keep"), written under step 89h. **Cap raised to 700** (state.json checked).
- Green before the commit: eslint on the touched files, `pnpm typecheck`, `pnpm test` (555 files), the touched e2e (config-blocklist-play, reminders, live-preview x2) and the config/blocklist e2e (32 tests).

## Git state to expect
- `<wt>` clean at this handover's commit, on top of `ec71dfd`, on `87f8e15` (main's merge of #4). Pushed to `origin/relay/iptv-20261101-214120`. `origin/main` = `87f8e15`; the branch is 2 commits ahead (docs only).
- The repo **PRIVATE**; no PR open; `git -C "<wt>" config core.hooksPath` = `.githooks`.
- Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`. For e2e, `export LABLO_E2E_PORT=5395` keeps clear of other sessions' dev servers.

## CI and the merge (every PR)
1. **Scan:** `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (no output, exit 0 = clean), after the push too.
2. Push while private; flip public **alone in its Bash call** (`gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`); `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --body-file …`; poll `gh pr checks <N> -R Omarmarei/test-project --json name,bucket --jq …` in a bounded background loop (15 checks; `relay` skips on non-relay changes). PR #4's took ~22 minutes.
3. **Green:** `gh pr merge <N> -R Omarmarei/test-project --merge` **alone in its call, while still public**; confirm `gh api repos/Omarmarei/test-project/pulls/<N> --jq .merged`; then flip private alone in its call. **Omar's rule: every PR merges on green without asking.** Still his word: production migrations, production data writes, destructive DB actions, a production deploy that isn't a merge to `main`.
4. `gh api repos/Omarmarei/test-project/commits/<sha>/status` until Vercel is success (~1 minute); a live check on lablo.net when the merge touched `apps/web`.
5. Fetch, `merge --ff-only origin/main`, tick, commit, push while private.

## Decisions taken (don't re-argue)
- **2026-12-10, Omar:** "always merge without my confirmation"; no more secrets reminders; the fields' line stays ("keep"); the history rewrite into `test-project`; cap 700.
- **Decision 20:** One (1 TV, US$12.99) and Home (5 TVs, US$24.99), paid once, replace the pass and the lifetime; 6-week trial kept; local prices and the upgrade at the difference built from launch. The study's suggestions aren't his decisions.
- **Decision 18:** every merge to `main` deploys production; migrations additive and each needs his word; free tiers until the first paid sale; Frankfurt; Paymentwall alone; info@lablo.net. **Domains:** `lablo.net`, the relay `https://relay.lablo.net`. Never use or mention lablo.stream.

## Gotchas
- **New (leg 445): reading a CI trace.** `gh api repos/Omarmarei/test-project/actions/artifacts/<id>/zip > a.zip`, unzip the whole file (a member pattern didn't match), unzip the test's `trace.zip`; line up `test.trace` steps (ms) with `*-trace.network` (`_monotonicTime` x1000) and `screencast-frame` records (jpegs under `screencast/`). Memory `iptv-ui-test-gotchas.md` (leg 445 bullet).
- **New (leg 445):** the live list previews the focused channel 600 ms after the focus rests, and OK on it takes that stream over without a new play. An e2e that changes config or source state right after the live screen opens races the preview: wait for `live-preview` `data-previews` first.
- **New (leg 445):** the mock's EPG slots are epoch-aligned (30/60/45/90 min, `slotMinutes`): "the next programme" can be seconds away at XX:59, XX:29, XX:44. Start `page.clock` past it (reminders.spec `startTime`).
- A GitHub API outage can look like a flake: probe with `POST repos/Omarmarei/Lablo-docs/pulls -f head=no-such-branch-446 …` (500 = down, 422 = back; it creates nothing). Never leave the repo public while waiting.
- `apps/web` live check without a paired TV: `node "<wt>/artifacts/444-tools/live-shots.mjs" <outdir>`; `python artifacts/444-tools/montage.py <dir> <out.png> <shots…>`.
- Foreground `sleep` in Bash is refused (a `sleep` inside a `run_in_background` loop is fine).
- Git Bash rewrites `/path` arguments for Windows programs: `MSYS_NO_PATHCONV=1`. `python -I` ignores `PYTHONIOENCODING`: `sys.stdout.reconfigure(encoding="utf-8")`.
- `pnpm --dir apps/web start` (port 3100) survives TaskStop: find the listener, `taskkill /T /F`.
- **No `jq` in Git Bash:** `gh … --jq`. Never run prettier; `git commit -F`; no `cd X && …` compounds; never end a reply on a status line without a tool call or a background task running.
- **Before every commit:** the whole `pnpm test` and `pnpm typecheck` (code changes), eslint on the touched files, rights-names after `git add`, `git diff --cached --name-only`.
- **Known flakes:** XX:59 text-fit; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217; under load phone-remote-api.spec.ts:2203, remote-page-api.spec.ts:2449, licence-phone-api.spec.ts:107. (config-blocklist-play:161 and reminders:90 are fixed: a failure there is news, so read the trace before any rerun.)
- **Production has no `LABLO_WEB_PRICES` and no `LABLO_STORE_*`:** `/buy` is a 404 there.
- **The LG:** goes to standby without warning; mute Lablo after every launch; ares tools as `pnpm --dir "<wt>/tools/device" exec ares-*`.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`: read them only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word.

## Carry-forward reminders for Omar
- **Samsung follow-up:** he posts it on the reopened ticket (Q3 yes/no with Checkout present; confirm `sbox-checkoutapi` as DEV); record its answer in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open: it needs a TV that stays awake.
- **Pricing (decision 20) is step 90.** He enters the prices in Samsung DPI, Paymentwall and production's `LABLO_WEB_PRICES` (checklist item "The prices (decision 20)").
- **Step 89:** the mark is provisional until he gives a logo; the French and Spanish words are drafts for the reviewers; Vercel skips PR previews (his setting).
- **"Get reminders by email" on the TV** still needs a Lablo code, which means a Paymentwall purchase.
- **Waiting on others:** Paymentwall's reply; when it answers, ask whether it covers LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist): brief the lawyer; the Samsung Partner application and DPI bank details once the registration number arrives; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 700:** leg 446 is next, 255 left.
