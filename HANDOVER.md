# Lablo IPTV: relay leg 177 opening prompt (written by leg 176, 2026-11-28)

You are leg 177 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: **done**).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–175** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–60 and 61a–61c. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 195 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 176 (this one) did step 61d, so step 61 is done.** PR #209 merged as `bd462c4` on green CI (8 pass, media path-skipped as designed). Tick commit `a507f8f`.
  - **The Arabic catalog loads on demand as `ar.js`.** English stays in main.js: it is the source, the fallback and the first start's language.
    - main.js on Tizen 470.6 → **420.8 KB** (79.2 KB free; the done line needed 30). webOS 456.9 → 407.0. ar.js is 50.9 KB of its 200 KB lazy budget. settings.js (153.4) and the workers are unchanged.
  - **Refinement, decided and written into step 61d:** the pairing screen **stays in main.js**.
    - It is only 10.7 KB minified: its 34.9 KB of source is mostly comments.
    - Moving it needs a façade in main and a second loading screen on onboarding's and the live navigators.
    - It is the next lever when main.js comes within 30 KB of its budget. Omar can ask for it as a step of its own.
  - **The runtime** (`apps/tv/src/i18n/index.ts`):
    - `createLanguages` and `loadLanguage` load a language's file once. A second caller waits for the same load. A failure, or a load past `LOAD_LIMIT_MS` (15 s), answers `en`. A failed file is asked for again next time; a file that arrives late is still kept.
    - `appI18n` never paints a language whose catalog isn't in: it gives English in the same region instead (`englishTag`: `ar-SA` → `en-SA`).
    - `hasLanguage` says whether a catalog is in. The registry lives in `loaded.ts`.
    - packages/ui's `Catalogs.ar` is optional, with an English fallback per key.
  - **Every root that sets `<html lang dir>` waits for its catalog**, behind its own spinner:
    - LiveApp: a Settings switch keeps the old language painted until the file is in;
    - OnboardingApp: always loads `ar`, because its first screen has both titles; a language whose catalog failed has its title left off;
    - BackupStartApp: always loads `ar`, because "Welcome back" uses the restored language;
    - GateApp, GalleryApp (both languages) and GuideGalleryApp.
  - **Build:** `APP_LAZY` is now `{ files: [{ file, only }] }`: settings.js (settings/, legal.ts) and ar.js (i18n/ar.ts). `lazyProblems` compares the files as a set and flags a module found in main.js or in another lazy file. So **62a's "APP_LAZY takes more than one file" is done**: `bundle.test.ts` loads two lazy files at once.
  - **Docs:** ADR-011 "Catalogs on demand", ADR-014 "Several lazy files", tv-build.md, architecture.md §4 item 9. Steps 62a and 84a note what 61d did.
- **You do step 62a: the alert host** (its lazy-file part is done). Then 62b (the `extras` worker).

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions"; the "Standard done" block at the top of phase 11; **step 62**, its "Refine first against" list and **62a**; the last progress row (leg 176).
2. **docs/PLAN-2.md:** the features that will use the alert host. Grep "alert".
3. **The code 62 names:**
   - `apps/tv/src/gate/gate-state.ts` and `main.tsx:980-982`: the gate's own root, the pattern for a root over every screen;
   - `apps/tv/src/player/watch-guard.ts`: "Still watching?", a card over the player;
   - `apps/tv/src/live/live-state.ts:1099`: the minute tick;
   - `apps/tv/src/data/workers.ts`;
   - ADR-014.
4. **Memory:** iptv-ui-test-gotchas, iptv-text-fit-check, iptv-tv-bundle-polyfills, iptv-store-build-test-copy, iptv-size-talk-feedback.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git log --oneline -3` shows this handover's commit on top of `a507f8f` (tick 61d) and `bd462c4` (PR #209's merge).
   - origin/main is `bd462c4`, with no open PR.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **Step 62a, refine first** (write it into the step):
   - where the alert root mounts (beside the gate's root, or one root for both?);
   - how it takes keys over any navigator, the player's included (the gate takes every key while it shows);
   - the queue's priorities, and what happens when the gate and an alert both want the screen;
   - the screen reader (how the player's cards and the gate speak today);
   - en/ar text, and the text-fit check for the card at both text sizes.
3. **Build** under "Standard done":
   - write the failing tests first;
   - run mutation by hand, with the list written first;
   - run e2e in en and ar (an alert over live, the guide and the player), plus the text-fit check;
   - run `pnpm build:tv` and record the sizes;
   - run `pnpm verify:engines --self-test` if row or list CSS changes.
4. **CI and merge:**
   - Run a secrets scan of `bd462c4..HEAD`.
   - Make the repo public, wait about 30 s, then push.
   - Run `gh pr create`, wait about 20 s, then start one background watcher.
   - Merge on green (a merge commit, branch kept), and make the repo private again at once.
   - Fetch, run `git merge --ff-only origin/main`, then tick 62a, add the progress row and commit.
5. **Write leg 178's handover** for 62b.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Pushed: origin/main `bd462c4`, then `a507f8f` (tick 61d), then this handover's commit.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 176 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`;
  - `dist/`: leg 176's clean build, with ar.js;
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`: the 21L tools, `artifacts/engines/` (leg 176's run), `artifacts/probe61c/`.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing is running: no mock, inspector, soak or watcher. The `lablo-web-postgres-1` container is the web app's dev database, not a leftover.

## Verified vs not
- **Verified (leg 176):**
  - PR #209's CI on a public run: engines chrome68 9m14s, e2e 9–10 min, unit 3m, lint 1m46s, web 3m18s.
  - Locally:
    - lint and typecheck;
    - `pnpm test`: 9,692 passed, no timeouts;
    - `build:tv`: sizes as above; the `.ipk` lists ar.js;
    - full e2e: 263 passed in 11.8 min, en and ar, text-fit included;
    - the new tv-bundle e2e: an Arabic TV's store build with and without ar.js, on both platforms;
    - `verify:engines --self-test`: all 41 runs as expected on chrome68, 28 seeds caught;
    - mutation: 22/22 killed (19 unit, 3 e2e).
- **Not verified:**
  - ar.js on the real TVs: the LG runs Chromium 79, the Samsung 69; only the 68 snapshot and desktop Chromium ran it;
  - the Tizen `.wgt` holding ar.js: no Tizen CLI build ran (packageTizen packages the folder, as for settings.js);
  - the 68-targeted build on the real TVs;
  - `AbortController`, `ResizeObserver` and `Intl.PluralRules` on the TVs themselves;
  - a 2026 Samsung's user agent;
  - Samsung Checkout's Partner question and LG's payment coverage;
  - the stores' view of trial-then-lock;
  - every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **vitest `setupFiles` share the test file's module instances.** `test/vitest-setup.ts` sets `LOADED.ar = AR`, and every test sees Arabic synchronously. A test that needs it missing does `delete LOADED.ar` and restores it in `afterEach`.
- **The root tsconfig checks `test/` and `e2e/` without JSX.** Any module they import must not import `@lablo/ui`, not even `import type`: it resolves the ui index's `.tsx` files (TS6142). That is why `loaded.ts` imports only the catalogs.
- **A new screen that paints text must `await loadLanguage(lang)` before `appI18n`.** Otherwise it silently shows English to Arabic viewers. Unit tests can't see this (the setup preloads Arabic); the Arabic e2e and text-fit runs can.
- **Measure "is moving X worth it" with esbuild:** bundle the folder through a re-exporting entry inside it (`export * from …`), with everything outside it external, minified, target chrome68. Tree-shaking hides unused exports, so re-export them all. esbuild's output escapes non-ASCII, so measure catalogs in the real build. The script is in leg 176's job tmp (gone): the shape is in the step 61d refinement.
- **e2e can start the store build on an Arabic TV** with `test.describe` + `test.use({ locale: 'ar-SA' })`: the TV adapters read `navigator.language`.
- **Rollup names a lazy file after its entry module** (`import('./ar')` → `ar.js`). The first start always loads ar.js, because onboarding's first screen is bilingual.

**Older, still true:**
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), `flat`/`flatMap` (+3.2 KB), `Object.fromEntries` (+2.3 KB), and `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn` (each a polyfill).
  - **Free:** `trim`, `.split(`, regex `.test`, `new RegExp`, `for…of`, spreads, destructuring, fragments, `finally`, `Object.values`/`entries`, `padStart`, `.sort(`.
  - Write ES2019, with UI text from the catalogs.
- **A bundle probe entry must live under `apps/tv`.** Delete it after the run.
- **Probing the real engine:** use `artifacts/probe61c/run.ts`. Measure layout rather than trust `CSS.supports`: 68 says flex `gap` is supported, and the layout ignores it.
- **Comment-only Dockerfile edits are cheap:** the apt layer stays cached.
- **Overlapping steps works:** build the next step uncommitted while CI runs (memory iptv-relay-overlap-ci).
- **The Write tool decodes `\uXXXX` escapes into raw characters.** Use `String.fromCharCode` in generated pages. Heredocs mangle backslashes: write scripts with the Write tool.
- **`cd` in a Bash call moves the session's directory.** Prefer `git -C` and absolute paths.
- **Version data is in node_modules.** Check polyfills by `result.modules`.
- **A mutation script and an engines run share the source tree.** Mutate only after the engines log shows `staged: …no-polyfills…`. **e2e on the dev server serves `apps/tv/src` live:** never mutate app sources while e2e runs. A store-build mutant needs a `build:tv` before the run and another after it.
- **The full `pnpm test` can time out 30 s tests under load.** Rerun those files alone before blaming a change.
- **No mutation tool in the repo:** a throwaway Python script applies each mutant, runs the named tests, and restores the file in a `finally`.

**Driving the TVs:**
- **`performance.memory` is a coarse bucket on the TVs.** For the exact heap, use `node artifacts/21L-tools/heap.mjs 9998 --gc`. Only one inspector client at a time.
- **The LG's video is on its own hardware plane:** a screenshot of the player with the overlay hidden is blank.
- **`ares-inspect` drops** after 25 min to 2 h: run `pnpm tv inspect --webos tv` again. Check `ares-device --system-info --device tv` first.
- **Keys and screenshots on the LG:** `pnpm tv keys --webos …`, `pnpm tv shot --webos <png>`, `pnpm tv eval --webos @file.js`. Mute Lablo after every launch.
- **Processes outlive TaskStop:** end `ares-inspect` and `pnpm mock` by pid.

**Build and CSS:**
- **Component CSS can blind the old-engine seeds.** After a change to VirtualList, ListRow or row heights, run `pnpm verify:engines --self-test` before CI.
- **Budgets now:**
  - Tizen main.js 420.8 of 500 KB;
  - settings.js 153.4 of 200;
  - ar.js 50.9 of 200;
  - query worker 108.6 of 150.
- **A new lazy file needs its line in `APP_LAZY`:** the file name and the modules only it may hold.
- **e2e and test limits:** e2e can't import a module that imports CSS. Never set ms budgets from this PC.
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until it is listed. A `.github/` change runs every job; `packages/player/src/` runs the media job.

**CI and GitHub:**
- **Visibility:** the repo is PRIVATE except during CI. Make it public before a push, rerun or PR create, wait about 30 s, and make it private right after. CI runs on pull requests only.
- **CI waits:**
  - Use one background watcher: `until gh pr checks N > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`.
  - Wait about 20 s after `gh pr create`.
  - CI has 9 checks; media skips without player changes.
  - Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`. Use `gh run rerun --failed`.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first (8.3 GB free this leg).
- **Smart App Control:** before every pnpm or node tool command, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- **Python:** `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: use `read -t N < /dev/zero`.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then check `git diff --cached --name-only`. Use `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses.
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration and store submission needs his one-word OK.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider.

## Open decisions and gates
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever). It isn't blocking. Omar can ask for it.
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76.
- **The beta route per store** (step 46, `docs/store/beta.md`): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux. Not blocking.
- **Later fixes without a step:**
  - a reference check of Lablo's server on the connection page (needs step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping;
  - back-to-back outages can outlast the ladder (Samsung).

## Checks for Omar
1. **The Chromium 68 build and ar.js on the real TVs:** install today's main on the LG and the Samsung. Open live, the guide, Settings and the player once. Switch to Arabic in Settings. A leg does it when a TV answers by itself.
2. **Press these keys for 61d** (`pnpm dev` or a TV):
   - start with `?locale=ar-SA` on a fresh profile: onboarding is in Arabic, with both titles;
   - in Settings › Language, pick العربية: one switch, no flash of English;
   - relaunch: the live screen opens in Arabic.
3. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
4. **On the Samsung:**
   - 39s7's inflow rule;
   - step 21's 50 zaps and 2 h soak;
   - step 58's Larger text and key icons.
5. **Audio Guidance** on an LG that offers it (part of step 86).
6. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read.
7. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY.md, "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application by 1 Dec;
  - the two store tickets by 3 Dec;
  - the publishing company and counsel by 5 Dec;
  - step 34's accounts and keys by 10 Dec.
- **At the LG TV:** read Dev Mode's "Remain Session", and extend it in the Developer Mode app.
- **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`. A signed `.wgt` needs the Tizen CLI + `TIZEN_SIGNING_PROFILE`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:** the ToS and privacy text for a paid app, the refund policy, the DMCA agent, and the store docs' placeholders.
- **GitHub billing:** CI on the private repo was refused on 2026-11-27; keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Sixty CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`.
  - 58–60: `pnpm verify` runs in five parts in CI; the budget line omits lazy files (200 KB); `pnpm release:check` is missing from the commands table.
  - Candidates: 61, the repo's visibility rule; 62, the text-fit check as the gate for any new screen or row; 63, row or list CSS changes run `pnpm verify:engines --self-test` before CI; 64, a screen that paints text awaits `loadLanguage` first (step 61d).
