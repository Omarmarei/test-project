# Lablo IPTV: project rules for Claude sessions

Lablo IPTV is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It is a paid app (a 42-day trial, then One or Home, paid once; only the first version was free), launches in the GCC and North America, and ships in Arabic (RTL), English, French and Spanish.

- **Plan:** [docs/PLAN.md](docs/PLAN.md) (wins on any conflict). **Design:** [docs/architecture.md](docs/architecture.md). **Decisions:** [docs/adr/](docs/adr/). **Session checklist:** [RELAY.md](RELAY.md).
- **Private docs:** the research (`research/`), Omar's checklist (`omar-checklist.md`) and the store payment tickets (`store/payments-questions.md`) are in the private repo `Omarmarei/Lablo-docs`, cloned at `D:/Claude Code PlayGround/Lablo-docs`. Edit and push them there (no CI); never copy them back here ([docs/runbooks/repo-guards.md](docs/runbooks/repo-guards.md)).
- **History rewritten on 2026-12-10** (Omar): commit IDs and PR numbers written before that day are the old repo's, `Omarmarei/Lablo-archive` (private, read-only). Map an old ID with `Lablo-docs/rewrite/commit-map.txt`; PR numbers here restart at #1. Tag `v1` moved with the rewrite (same code). Never push a clone from before the rewrite.
- Repo: private `Omarmarei/test-project` (Omar renamed it from `Lablo` on 2026-12-10 so the public page doesn't name the product: About "test project", README "# test project"; the old name only redirects, so never create a repo named `Lablo`), default branch `main`. Claude makes it public only while a PR's CI runs (after a secrets scan), then private again right after.
- **lablo.net's pages are closed until Omar says "publish"** (2026-12-16): the public sees only "Lablo, under construction". Never set `SITE_PUBLISHED` without his word; a live page check needs the private preview link ([docs/runbooks/web.md](docs/runbooks/web.md), "Under construction").

## Commands

| Command | What it does |
|---|---|
| `pnpm install` | Install (pnpm 11, Node ≥ 22). Dependency build scripts must be allowed in `pnpm-workspace.yaml` → `allowBuilds`. |
| `pnpm lint` | ESLint flat config, including the package-boundary and platform-global rules. Zero warnings allowed. Locally `pnpm lint:cached` is the same with ESLint's content cache (`.cache/eslint/`); CI runs `pnpm lint` uncached. |
| `pnpm audit:shipped` | Fails for a known hole in a package that ships (CI's lint part). What to do then: [docs/runbooks/repo-guards.md](docs/runbooks/repo-guards.md), "Known holes". CI's actions are named by commit, never by tag. |
| `pnpm typecheck` | Root `tsc` (configs, `test/`, `e2e/`) plus `tsc --noEmit` in every package via `pnpm -r`. |
| `pnpm test` | Vitest, run once from the root (`vitest.config.ts` lists the test globs). |
| `pnpm dev` | Vite desktop loop for `apps/tv` with the browser adapter (keyboard = remote). URL overrides: `?tier=low&locale=ar-SA&country=SA`. |
| `pnpm build:tv` | Both TV builds (`dist/tv/{tizen,webos}`): Rollup IIFE + Babel chrome 68 + core-js, inline Blob workers, ES2019 syntax gate and the CSS gate (Chromium 66 since step 101a, Android's), budgets (each worker ≤ 150 KB; main ≤ 500 KB of its own code, not counting the workers inlined into it; each lazy file such as `settings.js`, `licence.js` or `remote.js` ≤ 200 KB), platform-isolation check, webOS `.ipk` in `dist/packages`. `.wgt` only with the Tizen CLI + `TIZEN_SIGNING_PROFILE`. The two platforms build side by side, one child process each. See [docs/runbooks/tv-build.md](docs/runbooks/tv-build.md). |
| `pnpm build:android` | Android's builds (RELAY step 101a; `dist/tv/android`, `dist/tv-dev/android`, `dist/tv-lab/android`): the TV pipeline for Chromium 66 (Android 9's WebView) with a 1920-wide page, then Gradle in `platforms/android` (the release `.aab`/`.apk`, the test copy's and the lab's debug `.apk`) when `JAVA_HOME` and `ANDROID_SDK_ROOT` are set (`artifacts/672-android/env.sh` on Omar's PC); `--skip-package` for the pages only. The release key signs only on Omar's PC, from four `LABLO_ANDROID_*` variables, never in CI or a repository. See [docs/runbooks/android-build.md](docs/runbooks/android-build.md). |
| `pnpm e2e` | Playwright (Chromium, 1920x1080): the dev app by keyboard, and both built TV bundles from `file://`. Needs `pnpm build:tv` first. |
| `pnpm device <devices|install|launch|inspect> <webos|tizen> [device]` | ares-* / tizen / sdb wrappers (`tools/device`). |
| `pnpm android:dns serve` / `pnpm android:dns check <serial>` | Keeps an Android emulator off production ([ADR-020](docs/adr/ADR-020-android-shell.md)): `serve` answers NXDOMAIN for lablo.net's names on `127.0.0.1:53`; start it before the emulator, which takes `-dns-server 127.0.0.1`. `check` fails if a production name resolves on the device. |
| `pnpm build:android:test` / `pnpm android:walk <serial> <test apk>` | The test copy alone (`lablo-android-<v>-test.apk`), and the emulator walk (RELAY step 101b, `tools/engines/android-walk.ts`): installs it, clears its data, opens it, drives its WebView 66 over DevTools (Playwright needs 105+) by the remote's keys through setup against `pnpm mock` to the live screen; report, screenshots and logcat in `artifacts/android`. CI's `android-emulator` job runs it on the API 28 TV image and the API 36 phone image (step 101h) behind the DNS guard; `android` builds, runs the Kotlin tests and Android lint (its baseline `platforms/android/app/lint-baseline.xml` only shrinks). See [docs/runbooks/android-build.md](docs/runbooks/android-build.md). |
| `pnpm android:ffmpeg [--check]` | The Android app's AC3, E-AC3 and MP2 decoders (RELAY step 101g): FFmpeg 7.1.6's audio decoders as shared libraries and Media3's JNI wrapper, for the four ABIs with 16 KB pages, built in Docker (`platforms/android/ffmpeg/native`, the NDK and FFmpeg pinned by hash) and written to `platforms/android/ffmpeg/src/main/jniLibs` with `libs.sha256`, all committed: the app's build needs no NDK. `pnpm test` checks the committed files (`tools/build/src/android-ffmpeg.ts`); `--check` (CI job `ffmpeg`) builds again and fails unless every byte matches. Needs Docker. |
| `pnpm mock [--port 8080] [--scenario <name>] [--catalog <json>] [--xmltv <file>]` | Mock Xtream/M3U/XMLTV/catch-up provider on `0.0.0.0:8080` (`apps/mock-provider`). It has test accounts in every `user_info` state, YAML fault scenarios plus `?mock_fault=` per request, and the LAN log collector (`POST /__lab/logs/<session>` → `artifacts/lab-logs/`). It serves the ffmpeg media from `.cache/media` when generated, placeholder bytes otherwise. Tests build it in-process with `buildServer()`. See [docs/runbooks/mock-provider.md](docs/runbooks/mock-provider.md). |
| `pnpm mock:media` | Generates the legal media set with ffmpeg (needs ffmpeg on PATH) into `.cache/media`, cached by hash:<br>- live test channels: 60 s loops placed on the epoch timeline, with the name and clock burned in;<br>- multi-audio ara/eng/spa + AC3/E-AC3 5.1;<br>- 4K HEVC;<br>- SRT in MKV, mov_text in MP4. |
| `pnpm mock:open-movies` | Opt-in: fetches the four Blender films (about 1.2 GB, pinned SHA-256). Never run in CI. Credits are at `GET /attribution`. |
| `pnpm fixtures` | Deterministic scale fixtures in `.cache/fixtures`: a 200k catalog (M3U, Xtream JSON, mock `catalog.json`) and 50/150/300 MB XMLTV (+ gz). Fails if they take over 2 minutes. |
| `pnpm bench [case…]` | Throughput and peak-memory benchmarks over the fixtures (`tools/bench`). Steps 5–9 add their parsers to `tools/bench/src/suites.ts`. |
| `pnpm verify` | lint + typecheck + test + build:tv + e2e. In CI it runs as parallel `verify` parts (lint, unit, the chromium e2e in six parts of about equal test time, the throttled e2e). The parts' file lists, e2e:web's two included, are in `.github/scripts/e2e-parts.mjs`: a new spec goes into the part with the least time, or `test/ci-e2e-parts.test.ts` fails. Each CI job runs only for the paths it covers (`.github/scripts/changes.mjs`): the e2e parts, `engines`, `media`, `web`, `relay`, `admin`, `android` and `android-emulator`; lint and unit always run. |
| `pnpm test:media` / `pnpm verify:media` | `test:media`: the ffprobe tests (`*.media.test.ts`, kept out of `pnpm test`). They check every live channel, HLS, catch-up and VOD file the mock serves, and that the mock serves the scale catalog. `verify:media` runs `pnpm fixtures`, `pnpm mock:media` (quick when `.cache/media` is current; on a cold cache the media tests would race it), `test:media`, then the Playwright runs `lab:media` and `e2e:media`. Needs ffmpeg. CI runs it as the separate `media` job, which also runs the benchmarks and builds and probes the mock's Docker image (`apps/mock-provider/Dockerfile`). |
| `pnpm verify:engines [--self-test] [--engine chrome68]` | The built TV apps (needs `pnpm build:tv`) in a real Chromium 68 snapshot under Docker: boot with no errors, Blob worker + IndexedDB in it, the walks by remote keys. `--self-test` also proves seeded ES2020 syntax, a no-polyfill build and seeded breakages are caught. Needs Docker (start Docker Desktop on Windows). **Not part of `pnpm verify`** (Docker + a 105 MB download); CI runs it as the separate `engines` job, which must be green too. See [docs/runbooks/old-engines.md](docs/runbooks/old-engines.md). |
| `pnpm verify:web` | `test:web`, `build:web` and `e2e:web` for `apps/web` (CI job `web`). Needs Docker: `pnpm web:db` and `pnpm web:stand-ins` first. The other web commands: [docs/runbooks/web.md](docs/runbooks/web.md). |
| `pnpm verify:admin` | `test:admin` (Postgres), `build:admin` and `e2e:admin` (the walk behind a stand-in Access team) for `apps/admin`, the admin panel (CI job `admin`). Needs `pnpm web:db` and `apps/admin/.env`; never beside another `test:admin` on the same server. `pnpm admin:setup` prints a setup token; `pnpm admin:seal-key --out <file>` makes the admin seal's key pair (the secret to a file outside every repository). See [docs/runbooks/admin.md](docs/runbooks/admin.md). |
| `pnpm test:relay` / `pnpm load:relay` | The relay's tests and its load test (`apps/relay` on workerd; CI job `relay`). `pnpm relay:dev` serves it locally. See [docs/runbooks/relay.md](docs/runbooks/relay.md). |

## Conventions

- **TypeScript everywhere**, `strict` plus `noUncheckedIndexedAccess`, `verbatimModuleSyntax` (use `import type` for types) and `moduleResolution: Bundler`. Shared options live in `tsconfig.base.json`.
- **Packages are consumed as TypeScript source.** Each `@lablo/*` package points `main`, `types` and `exports` at `./src/index.ts`; there is no per-package build step. Import other packages only through `@lablo/<name>` (the entry point); deep imports are a lint error. A subpath entry (data's workers, the `check-*` pages, a few protocol and crypto modules) needs the package's `exports` and the eslint entry-point allow-list; a new data worker also needs `WorkerName` and `apps/tv/src/data/workers.ts`.
- **Declare workspace dependencies** (`"@lablo/core": "workspace:*"`) for every allowed import. The root `tsconfig.json` maps `@lablo/*` to every package only so that the boundary lint can resolve (and reject) forbidden imports.
- **`core` is pure:** `lib: ["ES2017"]`, no DOM, no `fetch`, no platform globals. It must run unchanged in Node, in workers and on the TV. Its typecheck reads its shipped files a second time without Node's types (`tsconfig.src.json`); tests may use them.
- **Platform globals** (`tizen`, `webapis`, `webOS`, `PalmSystem`, `LabloShell`) are lint errors outside their adapter: `tizen`/`webapis` only in `platform-tizen`, `webOS`/`PalmSystem` only in `platform-webos`, the Android shell's bridge `LabloShell` only in `platform-android` (ADR-020).
- **Tests:** Vitest. Tests sit next to the code (`src/**/*.test.ts`) or in a package `test/` folder. No placeholder tests: every test must be able to fail. Before every commit, the whole `pnpm test` and `pnpm typecheck` (which covers `e2e/`) pass, not only the touched files.
- **e2e covers the wiring:** check each new effect end to end, including its follow-on states after a later change. Unit tests on each side still pass when the wire between them is cut.
- **CI retries a failed e2e test once** (Omar, 2026-12-11, decision 3; RELAY step 95b). A test that passes only on the retry is listed in its job's summary (`e2e/retry-summary-reporter.ts`) and becomes a RELAY item to fix; the same test flaky twice is fixed before the next feature PR. Local runs never retry.
- **Mutation:** write the mutant list before the run (each mutant observable by a named test, none that can loop forever), and count a kill only after reading which check failed.
- **Line endings:** LF everywhere (`.gitattributes` has `* text=auto eol=lf`; the Windows checkout has `core.autocrlf` on).
- **Shell:** the Bash tool is Git Bash on Windows. Use POSIX syntax there, never PowerShell syntax.
- **Windows Smart App Control is on** (Omar's choice, 2026-11-02). It blocks unsigned native binaries that are too new to have reputation, which shows as "Resolve error"s in lint or "An Application Control policy has blocked this file". `unrs-resolver` (ESLint's import resolver) is pinned to 1.12.2 in `pnpm-workspace.yaml` for that reason, and its WASM build is no fallback on Windows. For the next blocked module, pin an older version or use a pure-JS fallback. Never turn SAC off, and never weaken lint to get around it.
- **Workers:** import them as `import X from './x.worker?worker'` and start them with `new X()`. Vite serves them in dev; the TV build inlines them as Blob-URL IIFEs (no `type: 'module'`, no worker files on disk).
- **Platform choice:** `apps/tv/src/platform.ts` branches on the `__PLATFORM__` define (`tizen`, `webos`, `android`, `browser`). Keep platform-specific code behind those branches or inside the adapters, so the other adapters are tree-shaken out; `pnpm build:tv` fails if one leaks.
- **Nothing important in localStorage** (webOS wipes it on app updates; see architecture.md §1.3).
- **ContentKeys are stored data** ([ADR-009](docs/adr/ADR-009-m3u-content-keys.md)): `normalizeName`, `hash53` and the key layout in `packages/core` are frozen, and golden tests pin their output. Changing them needs a profile migration, so never "fix" a golden key value to make a test pass.
- **Property tests:** `fast-check` (devDependency of `core`) for parsers and normalization: chunk-split invariance, never-throw on arbitrary input, round trips.
- **One path in:** every new way to add a source, read a catalog or play goes through `refusalFor`, `DataEngine.refresh`/`refreshEpg`, or main's `playPicked`/`watchFound` (into `PlayerController.play`), so the signed config's blocklist applies to it.
- **Vendors:** no session or test calls a vendor's live API, even with its published test keys. Tests fake the vendor's exact address, and block and count every other request.
- **Vendor research:** pin the facts that decide eligibility (the seller's country) before ranking, and rank by evidence that a vendor takes businesses like ours (what competitors use), not by a policy's silence.
- **Repo guards** ([docs/runbooks/repo-guards.md](docs/runbooks/repo-guards.md)): the pre-push hook (`git config core.hooksPath .githooks`, once per clone) and CI's `secrets` job refuse commits that add a secret, an IP address outside TEST-NET, a personal email or a non-no-reply author. Never push with `--no-verify`: fix the commit (a LAN address as `192.168.1.x`), or list a value that is public on purpose in `.github/secrets-scan-allow.txt`.

## Chromium 68 cheat sheet (the oldest engine: 2020 LG webOS 5; Samsung Tizen 5.5 runs 69)

The TV build targets Chromium 68 ([ADR-012](docs/adr/ADR-012-lg-minimum-webos5.md), [ADR-015](docs/adr/ADR-015-samsung-minimum-tizen55.md); RELAY step 61). Production code is transpiled by Babel `preset-env {chrome: 68}` with core-js `usage` polyfills and must pass an acorn ES2019 syntax gate and a Chromium 68 CSS gate, but some gaps are APIs that Babel cannot fix. Every line here was probed on the harness's Chromium 68 snapshot (RELAY step 61c).

**Missing in Chromium 68: avoid, or rely on the listed polyfill.**

| Feature | Rule |
|---|---|
| `Array.prototype.at`, `String.prototype.at` | No polyfill since step 96u (a field named `at` pulled it in): never call `.at()`. The `lib` (ES2017) refuses it. |
| `Object.fromEntries`, `Array.prototype.flat` / `flatMap`, `String.prototype.replaceAll` / `matchAll`, `Promise.allSettled`, `Object.hasOwn` | core-js polyfill (usage-based). Each adds 2–5 KB to main.js the first time it is used there: prefer a loop. |
| `globalThis`, `queueMicrotask` | core-js polyfill (`queueMicrotask`'s is in main.js already). |
| Stable `Array.prototype.sort`, well-formed `JSON.stringify` | Not native (V8 6.8): core-js replaces both. The sort polyfill is in main.js already (Preact uses it); `JSON.stringify` adds about 5 KB there, and so does a `Uint8Array` value (core-js's typed-array `set` and `sort`). |
| `structuredClone` | Avoid; copy explicitly. |
| `Blob.prototype.text()` / `arrayBuffer()` | Missing. Use `FileReader`. |
| `DecompressionStream` | Chromium 80+ only. Use fflate. |
| `ReadableStream` async iteration (`for await` over a stream) | Missing. Loop over `reader.read()`. |
| Flex `gap`, logical properties (`margin-inline-*`, `inset`), `clamp()`/`min()`/`max()`, `aspect-ratio` | Missing; the CSS gate refuses them. Use flexbox with margins and physical properties; `postcss-rtlcss` generates the RTL variants. `CSS.supports('gap', …)` answers true on 68 (grid's gap), but a flex layout ignores it. The gate also refuses `display: contents`: 68 computes it, but caniuse marks it partial up to Chromium 88. |
| `loading="lazy"` on images | Missing. Use IntersectionObserver. |
| ES modules in pages and workers | The TV build is classic-script IIFEs; workers are inlined as Blob URLs (68 throws on `new Worker(url, { type: 'module' })`). |

**Android (step 101a) is older: Chromium 66**, Android 9's WebView. The same rules hold, and also: no `BigInt` (67); the CSS gate stands for 66 for every platform (also refused: two-value `overflow`, unprefixed `cursor: grab`, `resolution` in `dppx`); Android keeps WebView 66's own `Promise` and `URL` (core-js would replace both, [docs/runbooks/android-build.md](docs/runbooks/android-build.md)).

**Syntax:** ES2019 runs natively on 68 (async functions and generators, object rest/spread, the regex `s` flag, named groups, lookbehind and `\p{…}`, optional catch binding). `?.`, `??`, class fields and other ES2020+ syntax are fine in source because Babel transpiles them; the syntax gate catches anything that slips through.

**Available in Chromium 68:** `AbortController` with `fetch` (an aborted fetch rejects with `AbortError`), `Object.values`/`entries`, `padStart`/`padEnd`, `Promise.prototype.finally`, `URL`/`URLSearchParams`, `BigInt`, `ResizeObserver`, `Intl.PluralRules` (Arabic's six forms; `core` keeps its own plural rules, [ADR-011](docs/adr/ADR-011-i18n-runtime-and-digits.md)), `requestIdleCallback`, `fetch` with `response.body` streams, `TextDecoder`/`TextEncoder`, IntersectionObserver, IndexedDB `getAll`, WebSocket, EventSource, Web Workers; CSS Grid, `position: sticky`, CSS custom properties.

**IndexedDB in a Blob worker on `file://`** works only with file-URL access granted (the TV runtimes grant it to packaged apps; desktop Chromium denies it). The old-engine harness models the TV with `--allow-file-access-from-files`; spike S1 confirms it on the TVs (architecture.md §5).

## Package boundaries

Enforced by `eslint-plugin-boundaries` (`boundaries/element-types`, `boundaries/entry-point`) in `eslint.config.js`, and proven by `test/lint-boundaries.test.ts`.

| Package | May import (internal) | Never |
|---|---|---|
| `core` | nothing | DOM, platform globals, `fetch` |
| `protocol`, `crypto` | nothing internal (external libraries only) | anything internal |
| `data` | `core`, `protocol`, `crypto` | `ui`, `player`, `platform-*` |
| `player` | `core` | `platform-api` (ADR-008), concrete platforms, `ui`, `data` |
| `platform-api` | `core`; `player` **types only** (`import type`) | `ui`, `data`, concrete platforms |
| `ui` | `core`, `player`, `data` (client only), `platform-api` | concrete platforms |
| `platform-tizen`, `platform-webos`, `platform-android`, `platform-browser` | `platform-api`, `player`, `core` | `ui`, `data`, each other |
| `apps/tv` | every package | other apps, tools |
| `apps/web` | `protocol`, `crypto` | `core`, `data`, and outbound `fetch` to user-supplied URLs |
| `apps/relay` | `protocol`, `crypto` | everything else, and any outbound request (it only forwards sealed frames, ADR-017) |
| `apps/admin` | `@lablo/web/admin` (apps/web's one entry for it), `protocol`, `crypto` | everything else, and any outbound request of its own but the Access team's keys (`src/server/access-keys.ts`, decision 21); mail (Resend) and the sync blobs (R2) go only through apps/web's senders via the entry (RELAY 94b) |
| `apps/mock-provider` | nothing internal (it is an independent oracle for the parsers) | — |
| `tools/*` | `core`, `protocol`, `crypto` | — |

Deliberate change from architecture.md §1.1: `player` does **not** import `platform-api`; `platform-api` imports `player` types instead. See [ADR-008](docs/adr/ADR-008-player-platform-api-direction.md).

## Legal guardrails (non-negotiable; see ADR-005 and ADR-007)

- **Our servers never fetch provider URLs and never relay, proxy or transcode streams.** The backend handles only ciphertext, signed config, telemetry, diagnostics, licences and orders, and the email addresses and notices people choose to send. No image proxy, no server-side EPG processing of user sources.
- **No bundled, default or suggested playlists**, no provider affiliations, no reseller panels. Store screenshots use only our own legal demo content.
- **Stalker/MAG portals are dropped permanently.** Don't add them, don't stub them.
- **No residential-proxy, bandwidth-monetization or similar SDKs**, ever.
- **No hard-coded credentials** anywhere in the code (LG certification rule too). Test credentials for the mock provider live in its fixtures only.
- Telemetry never collects URLs, hostnames, channel or VOD names, credentials or IP addresses.
- **No real team, league or broadcaster names** in code, tests, samples or store copy: invent them. `test/rights-names.test.ts` scans tracked files only, so run it after `git add`.

## Definition of done

A step or phase is done only when, in this order:
1. **Tests and build:**
   - `pnpm verify` is green: lint (incl. boundaries), typecheck, tests, both TV builds with the ES2019 syntax gate, the CSS gate and bundle budgets, and the Playwright smoke tests. **Locally** (Omar, 2026-12-11, decision 2): lint, typecheck, the whole `pnpm test`, `pnpm build:tv`, and only the e2e specs the change touches (TV and web); CI's `gate` proves the whole `pnpm e2e` and `e2e:web`.
   - `pnpm verify:engines --self-test` is green (CI job `engines`). Run it locally after changes to the build, polyfills, or row and list CSS; for worker and boot changes, CI's `engines` job is enough (Omar, 2026-12-03).
   - `pnpm verify:media` is green (CI job `media`). Run it locally after changes to the mock's media, streams or fixtures.
   - `pnpm verify:web` is green after changes to `apps/web` or the packages it imports (CI job `web`).
   - `pnpm verify:admin` is green after changes to `apps/admin` or what it imports from `apps/web` (CI job `admin`).
   - `pnpm test:relay` and `pnpm load:relay` are green after changes to `apps/relay`, `packages/data/src/relay-*` or `apps/web/src/remote/` (CI job `relay`).
   - After changes to `platforms/android`: its Kotlin tests and Android lint (`.\gradlew.bat :app:testDebugUnitTest :app:lintDebug :app:lintRelease` from that folder, CI job `android`); after changes to the shell or the walk, `pnpm android:walk` on the API 28 emulator (CI job `android-emulator`; the runbook's "On the emulator").
2. **PR and CI:** a PR to `main` with green CI, merged with a merge commit (not squash).
   - **Before the PR:** run the e2e specs the change touches (grep `e2e/`, the e2e:web specs included), look at every new screenshot, and pin a colour that carries meaning with a computed-style check.
   - **The PR** (Omar, 2026-12-11, decision 1): the secrets scan, the flip to public (its own `gh` call), `gh pr create`, then arm it and go on; the leg never waits for CI:
     `python "C:/Users/Omarm/.claude/skills/relay/relay.py" pr --run <run> --number <N> --feature "<what it ships>" --min-checks <checks> --private-after --deploy-status --health-url https://lablo.net/v1/health`
     (`<checks>`: 24 when every CI job runs (20 before step 101b's two Android jobs, 22 before step 101g's `ffmpeg`, 23 before step 101h made `android-emulator` a matrix of two devices). Each CI job reports one check, a skipped one too, so a new job adds one; but a matrix job that `changes` skips lists once, so a PR whose paths skip `engines` or `web` lists one fewer for each, and a docs-only PR (no `verify`) lists 15. Add 3 when the PR changes `.github/workflows/ffmpeg-debs.yml`. Vercel builds only `main` since PR C, so a PR lists no Vercel checks. Once `changes` has finished, `gh pr checks <N>` shows the count.) The watcher reads the checks once a minute; on green it merges with a merge commit, makes the repo private, and waits for Vercel's status on the merge commit and the health address. The leg that gets the "merged" notice brings the worktree up to date and does the feature's live check. On a failure the watcher makes the repo private again and tells the leg: it reads the failed job's log, fixes it (or re-runs a timing failure), scans, flips public, pushes, and arms the PR again. Until the PR merges, later work stays uncommitted and nothing else is pushed.
3. **Migrations:** none in production until RELAY step 34 (local and CI databases only). Since 2026-12-11 (Omar: "even production migration don't ask, proceed auto") a Neon production migration needs no word from him: once CI is green, run the read-only pre-flight, `prisma migrate deploy` on production (before the merge when the code reads the new schema), check the schema with a query, and say in the handover what ran. A migration that drops or narrows a column or table still needs his word (a destructive DB action, "Merge policy").
4. **Deploy:** every production deploy needs no word from Omar since 2026-12-12 (see "Merge policy"): a merge to `main` (Vercel), the relay worker by wrangler, R2, config publishes, and TV store submissions once his seller accounts allow them. Each ends with its live check. Before a store submission, check the change on a real TV once the test TVs exist.
5. **Handover** last.

UI steps also end with a short "press these keys" checklist Omar can run in the desktop browser (`pnpm dev`) or on a TV.

## Merge policy

- **Standing approval from Omar (2026-11-01):** relay PRs are merged once CI is green, with a merge commit (never squash, so the long-lived `relay/<run>` branch stays mergeable). Since 2026-12-11 the relay's watcher merges them (`relay.py pr`, "Definition of done" item 2), not the leg. The leg's handover lists the 3 riskiest changes that went in.
- **No exceptions since 2026-12-10** (Omar, on PR #3: "always merge without my confirmation"): every PR merges on green CI without asking him, including the ones whose merge deploys lablo.net. Check the deploy live after the merge.
- **`main`'s ruleset** (Omar, 2026-12-10; enforced only while the repo is public): pull requests only, merge commits only, no force-push or deletion, and CI's `gate` job must pass. So the merge happens while the repo is still public for CI, then it goes private (the watcher's `--private-after` does both). A new CI job goes into `gate`'s `needs`.
- **Production migrations need no word since 2026-12-11** (Omar: "even production migration don't ask, proceed auto"): see "Definition of done" item 3.
- **Production data writes and every production deploy need no word since 2026-12-12** (Omar: "I authorize all writes to production data and production deploys in this project without needing me. The only thing that you should need me for is destructive database actions."): inserts, updates, repairs, seeding; Vercel, the relay worker by wrangler, R2, config publishes, and TV store submissions once his seller accounts allow them.
  - **Guard rails (doing, not asking):** before a production data write, a read-only pre-flight (the SQL and the affected row counts) and a copy of the rows it will change, so it can be undone; afterwards a query that checks the result. The handover records the SQL, the counts and where the copy is. Every deploy ends with its live check.
  - **Tool blocks:** if the auto-mode classifier refuses a migration, a write or a deploy in a background leg, it is a tool block, not a question: park it (named in the handover and in `Lablo-docs/omar-checklist.md` §2), carry on with other work, and it runs in his tab.
- **Still needs Omar's one-word OK every time: destructive database actions.** DROP or TRUNCATE, a `reverse.sql`, a migration that drops or narrows a column or table, a DELETE of rows, or an UPDATE that overwrites data with no way back. Park it (RELAY.md "Never idle on a decision") and keep working.

## Commits

- Scoped `git add` (never `git add -A` in a shared checkout). Check `git status` for changes that aren't yours first.
- Message format: `type(scope): summary` (`feat`, `fix`, `docs`, `test`, `chore`, `ci`, `refactor`, `build`). Write it with a Git Bash heredoc:

  ```bash
  git commit -F - <<'EOF'
  feat(core): streaming M3U parser

  Why it was needed, in a line or two.

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  EOF
  ```
- End every commit message with the `Co-Authored-By` line above (plus any session attribution line the harness asks for).
