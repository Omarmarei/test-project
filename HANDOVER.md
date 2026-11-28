# Lablo IPTV: relay leg 176 opening prompt (written by leg 175, 2026-11-28)

You are leg 176 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 first.

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–174** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–60 and 61a. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 185 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 175 (this one) did steps 61b and 61c.**
  - **61b, the harness runs Chromium 68 alone.** PR #207 merged as `ca46296` on 9/9 green CI.
    - The `chrome53`/`chrome56` pins are gone (`--engine chrome53` is an unknown id; no `--engine` runs 68). The ES2018 seed is gone (it passed on 68). A new test pins that every seeded variant fails on an engine the harness runs.
    - The Debian 9 image is unchanged (comments only; the apt layer stayed cached). The engine stays headed.
    - Docs and comments say 68. Self-test: all 41 runs as expected, 28 seeded failures caught. CI engines 9m19s → 9m20s.
  - **61c, the rules.** PR #208 merged as `568f544` (docs only).
    - CLAUDE.md's **Chromium 68 cheat sheet**: every line comes from a probe on the 68 snapshot plus a bundle probe (`artifacts/probe61c/`; results in RELAY step 61c and its row).
    - ADR-003 amended: the target, the gates, the harness. `eslint-plugin-compat` never shipped. ADR-012's "Later cleanup" is done; architecture.md's Linting line is fixed. The memories naming 53 are updated.
  - Tick commits: `0de3ccf` (61b), `f47663c` (61c).
- **You do step 61d:** catalogs other than English load on demand, and the pairing screen moves to a lazy file. It is due because 61a freed 26.0 KB of main.js, under 30. Then 62a onward.

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions"; the "Standard done" block at the top of phase 11; **step 61d** (its two items and its done line: main.js has at least 30 KB free on Tizen); **step 62a** (it also asks for "`APP_LAZY` takes more than one file", which 61d needs first); the last two progress rows (leg 175).
2. **ADR-011** (i18n runtime: "with two languages, loading on demand isn't worth it": 61d amends it) and **ADR-014** (settings.js, the lazy-file shape, `checkChunks`).
3. **The code:**
   - `apps/tv/src/i18n/index.ts`: it imports `EN` and `AR` statically. `ar.ts` is 56.0 KB of source and `en.ts` 45.0 KB.
   - `apps/tv/src/pairing/`: about 34.9 KB of non-test source.
   - `tools/build/src/lazy-files.ts`: `APP_LAZY = { files: ['settings.js'], only: [...] }` and `lazyProblems`.
   - `tools/build/src/bundle.ts`: `checkChunks` allows one entry, plus lazy files that need only main.js. The AMD loader lives in `amd-loader.ts`.
   - `apps/tv/src/lazy/`: the loading screen, the 300 ms quiet, "Try again".
   - `main.tsx:768`: settings' `import()`.
   - `tools/build/src/budgets.ts`: each lazy file's budget is 200 KB.
4. **Memory:** iptv-tv-bundle-polyfills (leg 175's numbers), iptv-store-build-test-copy (APP_LAZY, settings.js), iptv-text-fit-check, iptv-ui-test-gotchas, iptv-pairing-test-gotchas, iptv-size-talk-feedback.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git log --oneline -3` shows this handover's commit on top of `f47663c` (tick 61c) and `568f544` (PR #208's merge).
   - origin/main is `568f544`, with no open PR.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **Step 61d, refine first** (write it into the step). Settle these:
   - **The Arabic catalog before the first paint.** When does the app know the language? It knows from the stored profile (the query worker reads it behind a spinner) or from the engine's locale at first start. So `ar.js` must load before the first Arabic screen paints, or the screen paints in English and then switches. Find where the language is first known (`main.tsx`, onboarding's language screen, the live language switch in Settings and the gallery), and say what shows while `ar.js` loads and what a failed load shows (ADR-014's "Try again").
   - **English stays in main.js** (the fallback and the first start). Decide: does `ar.js` hold only `AR` (and pseudo, if any), or every non-English catalog as phase 2 adds languages (step 80s)?
   - **The pairing screen as a lazy file:** who opens it? Onboarding's "Use your phone", Settings' sources, and the backup code's "phone" paths. Does it share modules with main.js (QR, the pair worker string, `@lablo/core/check-qr`)? The worker string must stay where its starter is.
   - **Several lazy files:** `APP_LAZY.files` and `checkChunks` must take more than one (62a lists this; do it here and note in 62a that it's done). Check the AMD loader's one-file assumptions and `lazyProblems`' order rule.
   - **Size:** measure main.js after each move. The done line is at least 30 KB free on Tizen (now 470.6 of 500, so main.js must reach 470 KB or less). Measure `ar.js` and the pairing file against the 200 KB lazy budget.
   - **Tests the moves touch:** `catalogs.test.ts`, the text-fit e2e in Arabic, the pairing e2e and the harness's pairing walk (`tools/engines/src/pairing.ts`), the old-engine Arabic gallery switch (`SWITCH_KEYS`), `e2e/tv-bundle.spec.ts` (lazy files from `file://`), and the webOS `.ipk` and Tizen package listing (each lazy file must be packaged).
3. **Build** under "Standard done":
   - write the failing tests first;
   - run mutation by hand, with the list written first;
   - run e2e in en and ar, and the text-fit check;
   - run `pnpm build:tv` and record the sizes;
   - run `pnpm verify:engines --self-test` (68) before CI: the pairing and code walks and the Arabic gallery all cross the new lazy files.
4. **CI and merge:**
   - Run a secrets scan of `568f544..HEAD`.
   - Make the repo public, wait about 30 s, then push.
   - Run `gh pr create`, wait about 20 s, then start one background watcher.
   - Merge on green (a merge commit, branch kept), and make the repo private again at once.
   - Fetch, run `git merge --ff-only origin/main`, then tick 61d, add the progress row and commit.
5. **Write leg 177's handover** for 62a, or for 62b if 61d already did all of 62a's lazy-file part.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Pushed: origin/main `568f544`, then `f47663c` (tick 61c), then this handover's commit.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 175 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`;
  - `dist/` (leg 175's 68 build);
  - `.cache/fixtures`, `.cache/media`, `.cache/engines` (the 68 zip, plus the old 53/56 zips, which no code downloads now);
  - `artifacts/`: the 21L tools; leg 175's engines run in `artifacts/engines/`; the 61c probes in `artifacts/probe61c/` (`run.ts`, `probe61c.html`, `bundle-probe*.ts`, `main-polyfills.ts`, and their `.txt` results).
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing is running: no mock, inspector, soak or watcher. The `lablo-web-postgres-1` container is the web app's dev database, not a leftover.

## Verified vs not
- **Verified (leg 175):**
  - PR #207's CI 9/9 green on a public run: engines chrome68 9m20s, media 10m40s, e2e 8–10 min.
  - Locally: lint, tsc, `pnpm test` (9,678 passed, no timeouts), `build:tv` (sizes unchanged: Tizen main.js 470.6, webOS 456.9, settings.js 153.4), `verify:engines --self-test` with no `--engine` (41/41 as expected on chrome68, 28 seeds caught), mutation 11/11.
  - PR #208 (docs): `changes` green, the rest path-skipped as designed.
  - The cheat sheet's lines: probed on the Chromium 68 snapshot.
- **Not verified:**
  - the 68-targeted build **on the real TVs** (LG webOS 6 runs Chromium 79; the Samsung, Tizen 5.5, runs 69): only the Chromium 68 snapshot ran it;
  - `AbortController`, `ResizeObserver` and `Intl.PluralRules` on the TVs themselves: the probe was desktop Chromium 68;
  - a 2026 Samsung's real user agent and platform version;
  - whether Samsung Checkout needs Partner status;
  - LG's payment coverage in the US and the Gulf;
  - the stores' view of trial-then-lock;
  - every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **Main-safe code at Chromium 68** (main.js and settings.js; packages/player too). This replaces the old list, and comes from leg 175's bundle probe.
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB: core-js's typed-array `set`/`sort`), `flat`/`flatMap` (+3.2 KB), `Object.fromEntries` (+2.3 KB), and `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn` (each a polyfill).
  - **Free now:** `trim`, `.split(`, regex `.test`, `new RegExp`, `for…of`, array and object spread, destructuring, fragments, `finally`, `Object.values`/`entries`, `padStart`, `.sort(` (+21 B: the polyfill is in main.js through Preact).
  - Write ES2019, with UI text from the catalogs. Tests, tools and CI are not bound.
- **A bundle probe entry must live under `apps/tv`** (e.g. `apps/tv/zz-probe/`): outside it, `preact/jsx-runtime` doesn't resolve. Delete it after the run. main.js's own core-js today: `es.array.push`, `reduce`, `sort`, `es.regexp.flags`, `es.symbol.dispose`, `web.queue-microtask`. settings.js has `es.array.at` and `es.string.at-alternative`.
- **Probing the real engine:** `artifacts/probe61c/run.ts` runs an ES5 page in the harness's Chromium 68 container (memory iptv-old-engine-walk). Measure layout rather than trust `CSS.supports`: 68 says flex `gap` is supported, and the layout ignores it.
- **Comment-only Dockerfile edits are cheap.** The apt layer stays cached; check with a throwaway tag (memory iptv-engines-docker-image).
- **Overlapping steps works:** 61c's probes and docs were built uncommitted while PR #207's CI ran (memory iptv-relay-overlap-ci). A docs-only PR runs only `changes` and merges in about a minute.
- **The Write tool decoded `\u180E`, `\uFEFF` and `\u0628` in an HTML probe into raw characters** (`\uD800` survived). Use `String.fromCharCode` in generated pages.
- **`cd` in a Bash call still moves the session's directory** (it happened three times this leg, harmlessly). Prefer `git -C` and absolute paths.

**Older, still true:**
- **Version data is in node_modules:** `@babel/compat-data/data/plugins.json`, `core-js-compat`'s `compat({ targets })`, `caniuse-lite`. **Check polyfills by `result.modules`**, never by grepping for a method name.
- **A mutation script and a background engines run share the source tree:** `verify:engines --self-test` builds its no-polyfills variant at the start. Start mutation only after the log shows `staged: artifacts/engines/variants/no-polyfills/webos/`.
- **The full `pnpm test` can time out 30 s tests under load** (`crypto-vectors-bundle`, `pair-worker-bundle`, `xtream-xmltv-core`). Rerun those files alone before blaming a change.
- **No mutation tool in the repo:** a throwaway Python script applies each mutant, runs the named vitest files (`node node_modules/vitest/vitest.mjs run …` with NODE_OPTIONS), restores in a `finally`, and normalises CRLF (the checkout has `core.autocrlf` on). Write the list first.
- **Python patch scripts:** write them with the Write tool. A `"];"` inside a case string broke a slice by `index("];")`: anchor on `"\n];\n"`.

**Driving the TVs:**
- **`performance.memory` is a coarse bucket on the TVs.** For the exact heap, use `node artifacts/21L-tools/heap.mjs 9998 --gc`. Only one inspector client at a time.
- **The LG's video is on its own hardware plane:** a screenshot of the player with the overlay hidden is blank.
- **`ares-inspect` drops** after 25 min to 2 h: run `pnpm tv inspect --webos tv` again. The LG goes to standby at night, so check `ares-device --system-info --device tv` first.
- **Keys and screenshots on the LG:** `pnpm tv keys --webos DOWN OK BACK 1500 …`, `pnpm tv shot --webos <png>`, `pnpm tv eval --webos @C:/path/file.js`.
- **Processes outlive TaskStop:** end `ares-inspect` and `pnpm mock` by pid.

**Build and CSS:**
- **Component CSS can blind the old-engine seeds.** After a change to VirtualList, ListRow or row heights, run `pnpm verify:engines --self-test` before CI.
- **Budgets now:** Tizen main.js 470.6 of 500 KB (61d must get it to 470 or less), settings.js 153.4 of 200, query worker 108.6 of 150.
- **e2e and test limits:** e2e can't import a module that imports CSS; never set ms budgets from this PC (memory timing-budgets-calibrated).
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until it is listed. A `.github/` change runs every job, and `packages/player/src/` runs the media job.

**CI and GitHub:**
- **Visibility:** the repo is PRIVATE except during CI. Make it public before a push, rerun or PR create, wait about 30 s, and make it private right after (memory iptv-repo-public-lablo). CI runs on pull requests only, so pushing tick or handover commits while private starts nothing.
- **CI waits:**
  - Use one background watcher: `until gh pr checks N > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`.
  - Wait about 20 s after `gh pr create`.
  - CI has 9 checks.
  - Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`. Use `gh run rerun --failed`.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first (8.9 GB free of 31 GB this leg).
- **Smart App Control:** before every pnpm or node tool command, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Python: `newline=""` and `python -X utf8`. No `jq` (use `gh --jq` or node). `rm` on a shell variable is refused. Foreground `sleep` is blocked: use `read -t N < /dev/zero`.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then check `git diff --cached --name-only`. Use `git commit -F -` with the session's attribution lines. Never a bare `git stash`. Never pass `-c user.email`.
- **Keep the repo publish-safe** (it goes public during CI): no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses.
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration and store submission needs his one-word OK.
- **CLAUDE.md:** edits need Omar's direct word. Decision 6 covered 61c's rewrite. 61d's ADR-011 amendment is an ADR, not CLAUDE.md. Any cheat-sheet line 61d changes needs his word.
- **TVs, autonomous and muted** (memory iptv-tv-autonomous-muted): never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider.

## Open decisions and gates
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76 (the lock rules, the products, the Samsung build flag).
- **The beta route per store** (step 46, `docs/store/beta.md`): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux. Not blocking.
- **Later fixes without a step:**
  - a reference check of Lablo's server on the connection page (needs step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping;
  - back-to-back outages can outlast the ladder (Samsung).

## Checks for Omar
1. **The Chromium 68 build on the real TVs:** install today's main on the LG and the Samsung, then open live, the guide, Settings and the player once. A leg does it when a TV answers by itself.
2. **On the LG, after step 59:** the full 2 h soak again, under `live-outages-hls-404` and once with both containers working. Leave the TV on, and turn off auto standby for the evening.
3. **On the Samsung:** 39s7's inflow rule ("Reconnecting…" within about 30 s); step 21's 50 zaps and 2 h soak on today's main; step 58's Larger text and key icons.
4. **Audio Guidance** on an LG that offers it (his OLED55A1PVA doesn't). Part of step 86's TV checks.
5. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md` (Samsung 2020+). The Arabic texts need a native read.
6. **Release:** `pnpm release:check --no-build`.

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
- **Counsel:** the ToS and privacy text for a paid app (`LEGAL_DRAFT` false, placeholders), the refund policy, the DMCA agent, and the store docs' `<official domain>` and test-server placeholders.
- **GitHub billing:** CI on the private repo was refused on 2026-11-27; keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Sixty CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`.
  - 58–60: `pnpm verify` runs in five parts in CI; the budget line omits lazy files (200 KB); `pnpm release:check` is missing from the commands table.
  - Candidates: 61: the repo's visibility rule; 62: the text-fit check as the gate for any new screen or row; 63: row or list CSS changes run `pnpm verify:engines --self-test` before CI.
  - (61c rewrote the cheat sheet under decision 6; these sixty are separate.)
