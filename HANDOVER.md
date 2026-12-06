# Lablo IPTV: relay leg 350 opening prompt (written by leg 349, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-348** did every step up to 81c2's code. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 349 (this one): 81c2 done.** PR #366, merged as `3e6ad5d` (9 passed on the first run, `relay` skipped). Ticked in RELAY, log row 349, `5e4c136`.
  - **Mutation:** 40 of 40 killed (30 unit, 10 e2e). Both controls survived.
  - **Two test gaps closed before the run:**
    - `who.test.ts`: the pad's wait now checks that digits do nothing while it waits.
    - `who.spec.ts`: after picking Zed, Home's "Recent channels" must be Zed's. `go(picked)` → `go(profile)` had survived the favourites check, because the worker serves the favourites. Main's own player memory reads the profile it is handed.
    - `who.spec.ts` also checks that a profile with viewers and no source goes to onboarding with nothing asked.
  - **Docs:** ADR-014 "The start's screens" (the picker, and why startup.js has its own copies) and architecture.md §4 item 10.
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked.
- **Next: 81c3**, switching viewer from Settings and from the live header.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md line 4113** (the plan: "A switch starts the app again") and **lines 4125-4126** (81c3's "Done when", plus leg 349's notes with file pointers).
2. `apps/tv/src/data/params.ts` lines 150-166 (`restartUrl`) and its tests in `params.test.ts` (grep `restartUrl`).
3. main.tsx's two restarts: backup's at ~914 (`restartUrl`) and parental's at ~1098 (a plain `location.reload()`).
4. `apps/tv/src/settings/settings-items.ts:16` (`SETTINGS_ITEMS`). Grep `licence` in `settings-state.ts` to see how a conditional row is shown.
5. The live header in `apps/tv/src/live/LiveApp.tsx`: grep `live-home` and the icon buttons ("Search", "Settings").
6. Memory `iptv-ui-test-gotchas`, the lines for "Leg 294" and the conditional `licence` row. Grep them; don't read the file whole.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -3` shows this handover's commit, `5e4c136`, `3e6ad5d`.
   - `origin/main` is `3e6ad5d`. `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - `dist/` was built at `b190f4c`'s code. The source hasn't changed since, only tests and docs. Rebuild (`pnpm build:tv`, ~2 min) after any source change, and before tv-bundle or size checks.
2. **The Samsung smoke is due at this leg (350)**, only if the TV answers by itself (memory `iptv-samsung-tv`, `iptv-tv-autonomous-muted`). Leg 345 skipped it because the PC was on home Wi-Fi and the TV was silent. If it's silent again, skip it and say so in the log row. Never ask Omar to act at a TV.
3. **81c3:**
   - **A helper beside `restartUrl`:** the address without `restored=1` and without a fragment, with tests.
   - **Switching restarts the app:** Settings' new row "Who's watching?" and the header's new icon button both restart through main: `restarting = true`, `gated?.stop()`, then `location.replace(<plain address>)`. The start then asks (81c2's picker).
   - **Check parental's restart:** after a restore, `location.reload()` keeps `?restored=1`, so it would show "Welcome back" again. If that's true, route it through the new helper and add a test.
   - **The Settings row** shows only when there is more than one viewer. A conditional row goes last, after `licence` or beside it, so no other row's index moves.
     - A new row breaks 4 test files: `guides-state.test.ts`, `parental-view.test.ts`, and the SettingsScreen fakes in `channel-edit-screen.test.ts` and `unmatched-screen.test.ts`.
     - Also grep e2e for `settingsRow('<the rows on both sides>')` and `SETTINGS_SHOWN` (e2e/settings-rows.ts).
   - **The header button:** an icon button last in the live header, shown only with more than one viewer. Add its words to the English part and to Arabic. Run the header's text-fit at both sizes.
   - **e2e** for both entries: a switch restarts the app, the picker asks, and the start goes on as the viewer picked.
   - **Measure early:** main.js has **4.8 KB** left and settings.js is 190.9 of 200 KB.
   - Mutation with the list written first (memory `mutation-script-windows`, leg 349's Node runner), docs, the PR routine, then tick.
4. **81d** (manage viewers) only if this leg is still light.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
  - Newest first: this handover's commit, `5e4c136` (the tick, log row 349, 81c3's notes), `3e6ad5d` (PR #366's merge), `97bd633` (the mutation's test gaps and the docs), `cb09260`, `b190f4c`.
- **origin/main** is `3e6ad5d`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` is up, and both local databases have every migration. **Nothing is in production.**
- **Gitignored but present:** `dist/` (built at `b190f4c`'s code), `apps/web/.next`, `artifacts/` (who-*.png screenshots).
- **Nothing is running.**

## Verified vs not
- **Verified:** 81c2 is merged with green CI (lint, unit, e2e 1/2 and 2/2, throttled, engines on Chromium 68 walking startup.js, web, media). Mutation 40/40. Locally: typecheck, lint, the who tests and who.spec, rights-names, the secrets scan.
- **Not started:** 81c3, 81d-81h.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (349):**
- **A viewer's-data e2e must check something main reads itself**, not only something the worker serves. Example: Home's "Recent channels" from player memory's `channels`. How to seed them and reach Home is in memory `iptv-ui-test-gotchas`, leg 349.
- **Two screens share `data-testid="onboarding"`:** the start's spinner and the picker's spinner. Assert onboarding by focus path (`/^(language|disclaimer|consent|source)\//`).
- **The Node mutation runner** (memory `mutation-script-windows`, leg 349):
  - `[label, file, [[old, new], ...], kind, tests]`, with a `dry` mode that checks each pattern occurs once.
  - It spawns through `cmd.exe /d /s /c` and kills a mutant that runs over time with `taskkill /T /F`.
  - Unit mutants take ~3 s each and who.spec's e2e mutants 11-37 s, so a whole list fits in one foreground call.
  - The script went with this leg's job folder: write it again.
- **Parental's restart is a plain `location.reload()`**, which keeps `?restored=1` (see step 3 above).

**Still true from earlier legs** (full lists: `git show cb09260:HANDOVER.md`, `git show 43f04a7:HANDOVER.md`):
- **A data module in a second lazy file is a shared chunk** and the build refuses it. Fix it with a package subpath plus `LAZY_COPIES` (memory `iptv-store-build-test-copy`, leg 348).
- **A new English part touches five places** (memory `iptv-i18n-on-demand`, leg 348).
- **Larger text in an e2e without Settings:** `restartWith(page, { player: { options: { largeText: 'on' } } }, url)`.
- **main.js grows with every engine method.** DataEngine is a class, so its methods aren't tree-shaken. 81c2 cost 0.5 KB.
- **Main must not import `viewers.ts`'s readers.** Main reads only the raw `doc.viewers` length.
- **The last channel (`player.last`) belongs to the TV, not a viewer.**
- **A lazy file's fallback is tested in the dev server** with `page.route(/\/src\/startup\/startup\.ts(\?.*)?$/, (r) => r.abort())`, filtering "Failed to load resource" out of `trackErrors`. Call `page.unrouteAll()` before a later step.
- **Worker sizes:** the query worker is 139.4 of 150 KB, and the sync worker has about 5 KB left for 81g. Before adding to `source-removal.ts`, `profile.ts` or `viewers.ts`, grep which workers import it.
- **CI's `verify (lint)` runs every package's typecheck.** Run `pnpm typecheck` after the last edit (it covers `e2e/` and `test/`).
- **Preact's `translate` is a boolean.** Use `import type` for a value used only as `typeof`. A single-quoted test title can't hold `'s`.
- **No real names in tests.** Use invented ones such as "Quill", "Zed", "Kid", نجم.
- Run e2e:web as `pnpm e2e:web --project=tv e2e/<spec>`. Run TV e2e as `npx playwright test e2e/<spec> --project=chromium`. One test alone runs by `file:line`.
- **Never edit TV sources while an e2e runs** (Vite reloads). `packages/*` count as TV sources.
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread in new code.
- **Load flakes:** `test/tv-data-engine-extras.test.ts` and `relay-check.test.ts` have each failed once under the full suite. Rerun one alone before chasing it.
- **CI flakes:** `verify (unit)`'s extras, and e2e 1/2's `config-blocklist-play`. Wait for the run to end, then `gh run rerun <run> --failed`.
- **CI:** a TV PR shows 10 checks and takes ~20-25 min. Poll with a job-tmp `poll.sh` (`gh pr checks <pr> -R Omarmarei/Lablo --json name,bucket --jq '.[] | "\(.bucket) \(.name)"'`, 60 s rounds, 9 a call) run in the background. There's no `jq` or `rev` on this PC.
- **Editing:** Edit and Write only, never a heredoc. Multi-line patches go in a python script written with Write (`newline=""`). Commit messages go through `git commit -F` with a job-tmp file. Foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **A network drop stops a background leg with no report** (memory `relay-network-drop`).

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use a scoped `git add`, check `git diff --cached --name-only`, and run rights-names (`npx vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR. After the merge, `git merge --ff-only origin/main`.
- **PR routine:**
  1. Run the secrets scan on `origin/main..HEAD`. Write `$CLAUDE_JOB_DIR/tmp/scan.sh` again. It checks the added lines for:
     - IPv4 addresses outside TEST-NET, 10.x and 127;
     - emails other than the no-reply one;
     - key or token assignments;
     - `sk_live|AKIA|ghp_|-----BEGIN`;
     - quoted base64 of 40 characters or more.
  2. Push while the repo is private.
  3. Flip it public with this exact command alone in its Bash call: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  4. Wait ~25 s, then `gh pr create`.
  5. Confirm 10 checks.
  6. Merge on green: `gh pr merge <n> --merge`.
  7. Confirm no run is in progress or queued, then flip private, alone in its Bash call.
- **Publish-safe repo:**
  - no secrets and no personal data;
  - no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (10.238 is the sync spec's; the next free one is 10.237);
  - no rights-holder names;
  - never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK. A new migration stays local and joins omar-checklist §6.
- **TVs:** 79f, 80i and 81h wait (option C). The Samsung smoke is due now (leg 350): run it only if the TV answers by itself.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none. Still waiting:
- §2's calls;
- §3's privacy line and counsel;
- §5's 50 live rooms per address;
- §1's no-ID question;
- §6's step-34 migrations (both sync migrations among them).

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
