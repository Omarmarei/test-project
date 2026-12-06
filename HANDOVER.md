# Lablo IPTV: relay leg 351 opening prompt (written by leg 350, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-349** did every step up to 81c2. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 350 (this one): 81c3 done.** PR #367, merged as `706ad6a` (9 passed on the first run, `relay` skipped). Ticked in RELAY, log row 350, `1b902f4`.
  - **What it does:** with more than one viewer, Settings' last row and the live header's last button, both "Who's watching?", start the app again on the plain address. The start then asks (81c2's picker).
  - **Parental's restart was a real bug, now fixed:** its `location.reload()` kept `?restored=1` after a restore and showed "Welcome back" again. It now goes to the plain address too, with an e2e.
  - **The header's fit:** the seventh button cut the meta line by 41 px in Arabic with Larger text. `.live__end--seven` tightens the spacing, so the seven buttons now measure narrower than the six.
  - **Mutation:** 37 of 37 killed (22 unit, 15 e2e). Both controls survived.
  - **Sizes:** main.js 495.9 KB on Tizen (**4.1 KB left**), settings.js 191.1 of 200 KB.
  - **The Samsung smoke (due at 350) was skipped:** the PC was on home Wi-Fi (192.168.1.x) and the TV silent at its last address. Next due at leg 355.
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked.
- **Next: 81d**, managing viewers (add, rename, colour, remove, the kids switch with its lists and groups).

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4025-4060** (step 81's refinement: the `Viewer` shape, the `viewers` sync section, "making a kids viewer asks to set a PIN first (81d)", the split). Then **lines 4129-4131** (81c3's note "For 81d" and 81d itself).
2. `packages/data/src/viewers.ts`: `viewersOf` (line 155), `eachViewer` (186), `VIEWER_CAPS`, `mainViewer`. Grep which workers import it before adding code (the sync worker has about 5 KB left, the query worker 10.6 KB).
3. The engine's `viewer()` and `setViewer()` in `apps/tv/src/data/engine.ts` (grep `setViewer`), to see how a viewer call reaches the query worker.
4. A Settings page with a list and a row menu, to copy its pattern: `apps/tv/src/settings/helpers-page.ts` and `HelpersPage.tsx`.
5. main.tsx's `startAgain` and `switchViewer` (grep `startAgain`) and `SettingsOptions.viewers` in `settings-state.ts` (grep `viewers`).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -3` shows this handover's commit, `1b902f4`, `706ad6a`.
   - `origin/main` is `706ad6a`. `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - `dist/` was built during this leg, before two small CSS and class edits. Rebuild (`pnpm build:tv`, ~2 min) before tv-bundle or size checks.
2. **81d. Manage viewers.** Size it first: it may need splitting (a Settings page plus its worker edits plus kids lists and groups is likely more than one leg).
   - **Where the page lives:** settings.js is 191.1 of 200 KB. A full viewers page may not fit. Measure early, and consider a lazy file of its own, as remote.js and licence.js are.
   - **The edits:** add (up to 5), rename, colour (8 colours, `--color-viewer-0..7`), remove, kind. Making a kids viewer asks to set a PIN first when none is set.
   - **The switch is decided at the start** (`several` in main.tsx's `startWith`). When an edit crosses one ↔ two viewers, the header button and the Settings row must follow: start again (`startAgain(plainUrl(location.href))`), or make the count a signal.
   - Every migrated profile has a one-entry `viewers` list (the 9 → 10 migration adds the main viewer), so "one viewer" usually means a list of one, not a missing list.
   - Mutation with the list written first, docs, the PR routine, then tick.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
  - Newest first: this handover's commit, `1b902f4` (the tick, log row 350, 81d's note), `706ad6a` (PR #367's merge), `f5a3104` (81c3), `5e4c136`, `3e6ad5d`.
- **origin/main** is `706ad6a`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` is up, and both local databases have every migration. **Nothing is in production.**
- **Gitignored but present:** `dist/`, `apps/web/.next`, `artifacts/` (who-header-*.png and who-settings-*.png screenshots).
- **Nothing is running.**

## Verified vs not
- **Verified:** 81c3 is merged with green CI (lint, unit, e2e 1/2 and 2/2, throttled, engines on Chromium 68, web, media). Mutation 37/37. Locally: typecheck, lint, 15,224 unit tests, 50 e2e (who, who-switch, parental, parental-settings, the licence row specs, backup, resume, text-fit, settings-loading), rights-names, the secrets scan.
- **Not started:** 81d-81h.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (350):**
- **A seventh live-header button** fit in English but cut the meta line in Arabic with Larger text. Guide's green key dot sits 6-18 px in from its side, so Guide keeps a 24 px side there. Details: memory `iptv-ui-test-gotchas`, leg 350.
- **`SETTINGS_ROWS` and `SETTINGS_SHOWN`** (`e2e/settings-rows.ts`) now leave out `viewers`, the last row after `licence`. text-fit walks `SETTINGS_ROWS`. With two viewers and Licence hidden, the row is at `settings/items/${SETTINGS_SHOWN.length}`.
- **Picking the viewer already stored writes nothing:** the `kv` `viewer` record stays `null` for the main one.
- **A start-again e2e:** mark `window`, act, then poll until the mark is gone (catching errors as "still marked") before reading the new page's URL or focus. The old page's focus can still answer for a moment.
- **I edited `live.css` while an e2e batch ran.** Don't: Vite reloads (memory `iptv-ui-test-gotchas`, leg 282). Nothing broke this time.
- **The Node mutation runner** (memory `mutation-script-windows`, leg 349) worked again: 22 unit mutants in ~1 minute, 15 e2e mutants in ~5 minutes on one spec. Rewrite it from the memory's description; it went with this leg's job folder.

**Still true from earlier legs** (full lists: `git show b19eba5:HANDOVER.md`, `git show cb09260:HANDOVER.md`):
- **A data module in a second lazy file is a shared chunk** and the build refuses it. Fix it with a package subpath plus `LAZY_COPIES` (memory `iptv-store-build-test-copy`, leg 348).
- **A new English part touches five places** (memory `iptv-i18n-on-demand`, leg 348). Words main shows go in `en.ts`; words only a lazy file reads go in its own part.
- **A new Settings row or page breaks 4 test files** (memory `iptv-ui-test-gotchas`, leg 294): `guides-state.test.ts`, `parental-view.test.ts`, and the SettingsScreen fakes in `channel-edit-screen.test.ts` and `unmatched-screen.test.ts` (a new page on `Settings`).
- **Larger text in an e2e without Settings:** `restartWith(page, { player: { options: { largeText: 'on' } } }, url)`. `player` is per TV, not per viewer.
- **main.js grows with every engine method.** DataEngine is a class, so its methods aren't tree-shaken.
- **Main must not import `viewers.ts`'s readers.** Main reads only the raw `doc.viewers` length.
- **The last channel (`player.last`) belongs to the TV, not a viewer.**
- **A viewer's-data e2e must check something main reads itself** (Home's "Recent channels"), not only what the worker serves.
- **Two screens share `data-testid="onboarding"`:** assert onboarding by focus path.
- **Worker sizes:** the query worker is 139.4 of 150 KB, the sync worker 144.6. Before adding to `source-removal.ts`, `profile.ts` or `viewers.ts`, grep which workers import it.
- **CI's `verify (lint)` runs every package's typecheck.** Run `pnpm typecheck` after the last edit.
- **Preact's `translate` is a boolean.** A single-quoted test title can't hold `'s` (use ’).
- **No real names in tests.** Use invented ones such as "Quill", "Zed", "Kid", نجم.
- Run TV e2e as `npx playwright test e2e/<spec> --project=chromium`; one test alone by `file:line`. e2e:web as `pnpm e2e:web --project=tv e2e/<spec>`.
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread in new code.
- **Load flakes:** `test/tv-data-engine-extras.test.ts` and `relay-check.test.ts`. Rerun one alone before chasing it.
- **CI flakes:** `verify (unit)`'s extras, and e2e 1/2's `config-blocklist-play`. Wait for the run to end, then `gh run rerun <run> --failed`.
- **CI:** a TV PR shows 10 checks and takes ~20-25 min (19 rounds this leg). Poll with a job-tmp `poll.sh` (60 s rounds, `gh pr checks <pr> -R Omarmarei/Lablo --json name,bucket --jq '.[] | "\(.bucket) \(.name)"'`) run in the background. There's no `jq` or `rev` on this PC.
- **Editing:** Edit and Write only, never a heredoc. Multi-line patches go in a python script written with Write (`newline=""`). Commit messages go through `git commit -F` with a job-tmp file. Foreground `sleep` is refused: use `timeout N tail -f /dev/null`. Never feed `python -` an empty heredoc: it opens the interactive prompt and hangs.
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
- **TVs:** 79f, 80i and 81h wait (option C). The next Samsung smoke is due at leg 355, only if the TV answers by itself.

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
