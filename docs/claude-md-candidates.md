# CLAUDE.md gap candidates: decide once (step 78hd)

Over relay legs up to 269, each handover proposed lines for the project's CLAUDE.md. 123 were waiting for Omar's word, and every handover repeated them. Step 78hd (decision 14, 2026-12-03) collected them here from the handovers that first wrote them, compared each one with today's CLAUDE.md and the code, grouped them, and gave each a recommendation. Omar decides them in one sitting. Then the keep lines go into CLAUDE.md, and the handovers stop carrying the list.

**Decided (Omar, 2026-12-03, leg 274's tab): "Add all 18 lines", and K15 "Leave it to CI".** K1-K18 went into CLAUDE.md as proposed below, with K15 in its first form (the self-test runs locally after build, polyfill or row-CSS changes; CI's `engines` job covers worker and boot changes). The other 85 are dropped for good. Handovers no longer carry this list.

**How to answer** (one character): apply every recommendation as written (K1-K18 added, the rest dropped); or the same with K15's other way; or name the numbers to flip; or drop them all. K15 is the one real choice: CLAUDE.md says to run `verify:engines --self-test` locally after worker or boot changes, but legs leave that to CI's `engines` job. The recommendation is to write down what legs do: CI's job gates every merge, and a local run takes about 10 minutes under Docker.

"Drop: detail" means a runbook, ADR, architecture.md or the project memory already holds it. "Drop: obsolete" means it names something gone (Chromium 53, the old name Zoma). CLAUDE.md is loaded into every session, so a line has to earn its place.

**38 keep (merged into 16 proposed lines), 85 drop (5 covered, 75 detail, 5 obsolete), 0 not found.**

Sources: 1-28 `d05d5fd`; 29-47 `5fffb27`; 48-51 fuller text in `851de62` (leg 90), 52-54 `081c1ee`; 55 `e85772d`; 56 `6235456`; 57 `b54b260`; 58 fuller text in `1a35554`, 59-60 `53419b9`, 61-71 fuller text in `10aa7f2` (leg 191), 72-74 `a55c0c7`; 75-78 `a0867b9`; 79 `8a1bed6`; 80-87 `bc8df27`; 88-93 `110bee7`; 94-99 `511accf`; 100-104 `f045eb8`; 105-107 `9dd3dde`; 108 `4c0f952`; 109-110 `66cc02d`; 111 `9abd2f4`; 112 `223c29d`; 113 `8d7543c`; 114 `d446d56`; 115 `14e1382`; 116 `9ad53a3`; 117 `2607420`; 118 `161fa00`; 119-122 `8a1bed6`; 123 `25fa661` (leg 269, fuller text).

How I judged them: CLAUDE.md gets project quality rules, legal and security rules, the commands a fresh session runs, and fixes to lines that are now wrong. Feature detail that a runbook, ADR or architecture.md already holds is dropped. So are agent-tooling gotchas (gh polling, reaped watchers, Windows scripts) that the project memory already holds. "K#" points to the proposed line at the end.

## 1. Commands-table rows for the TV, mock and lab (legs 51-86)
Recommendation: drop them all. Each one is feature detail that a runbook or architecture.md now holds; three are already covered.

| # | Gist | Recommendation | Reason | Proposed line |
|---|---|---|---|---|
| 2 | Add `pnpm epg:report` and `pnpm fonts` to the commands table. | drop: detail | In runbooks mock-provider.md and tv-build.md. | |
| 3 | Describe the CSS pipeline and its gate in the `build:tv` row. | drop: covered | The build:tv row already names "Chromium 68 CSS gate". | |
| 4 | `pnpm dev` row: onboarding or live screen, `?screen=hello` or `gallery`, `lab.html`. | drop: detail | Covered by runbooks tv-build.md and lab.md. | |
| 5 | `verify:engines` row: gallery checks, CSS seeds, Arabic phase, onboarding walk, focus agreement, lab runs. | drop: detail | Runbook old-engines.md describes each phase. | |
| 7 | `pnpm e2e` row: `RemoteDriver`, `window.__ZOMA_TEST__`, the `throttled` project. | drop: detail | In architecture.md; the hook is `__LABLO_TEST__` now. | |
| 8 | build:tv's lab target, `pnpm device … --lab`, the platform-globals line. | drop: detail | Covered by lab.md and `tools/device/device.ts`'s header. | |
| 9 | A `pnpm lab:scale` row; the mock's `/__lab/source` and `/__lab/guide.xml.gz`. | drop: detail | Covered by lab.md and mock-provider.md. | |
| 12 | A `pnpm lab:media` row; the mock's `/__lab/media`. | drop: detail | Covered by lab.md and mock-provider.md. | |
| 14 | The `pnpm device` row and the `.wgt` note should point at runbook tv-setup.md. | drop: detail | tv-build.md, already linked, links tv-setup.md. | |
| 15 | The webOS Simulator in Docker (`tools/engines/webos-sim/`) and the paired LG (`pnpm device … webos tv`). | drop: detail | In tv-setup.md 2.4; TV work is paused anyway. | |
| 17 | An `e2e:media` row (verify:media now also runs lab:media and e2e:media), `playback.html`, `createEngines`. | drop: detail | In architecture.md; the row's wording is listed under "Also noticed". | |
| 18 | AVPlay engine, redirect probe, `FallbackEngine`, `ZOMA_E2E_MEDIA=1` for one media test. | drop: detail | In architecture.md; the switch is now `LABLO_E2E_MEDIA`. | |
| 19 | The in-app player (stage, `appPlayer`, keys), the query worker's `account` call, `player-media.spec.ts`. | drop: detail | In architecture.md. | |
| 20 | Desktop keys `a`/`c` (audio, subtitles) and the `AUDIO`/`SUBTITLES` intents. | drop: detail | Feature detail in architecture.md. | |
| 21 | The mock's subtitle routes (`?charset=windows-1256`) and the harness's subtitle calls. | drop: detail | Covered by mock-provider.md and architecture.md. | |
| 22 | A relaunch plays the last channel; `zoma:*` timing marks; `createPlatform({ redirects })`. | drop: detail | In architecture.md; the marks are `lablo:*` now. | |
| 23 | The mock's per-account `output_formats`, the HLS-only account, the "Stream info" button. | drop: detail | Covered by architecture.md and ADR-010. | |
| 24 | The "Picture" button (Fit, Zoom, Stretch, 4:3) and the engines' `setFit`/`caps.fits`. | drop: detail | In architecture.md. | |
| 25 | The app refreshes stale catalogs and guides itself (`refresh-scheduler.ts`); `page.clock` in `refresh.spec.ts`. | drop: detail | In architecture.md. | |
| 27 | Settings › "TV guides", and the mock's `/epg/guide.xml` link for adding a guide. | drop: detail | Covered by architecture.md and mock-provider.md. | |
| 28 | `?screen=gallery-guide`, the grid guide's gallery page. | drop: detail | Covered by tv-build.md and architecture.md. | |
| 29 | The `pnpm dev` row should name the live header's "Guide". | drop: detail | UI detail; the header has changed since. | |
| 30 | The `verify:engines` row's self-test description. | drop: covered | The row already describes `--self-test`. | |
| 32 | Commands for running one engine and one throttled spec. | drop: detail | The row shows `--engine chrome68`; old-engines.md has the rest. | |
| 34 | The header now: Guide, Movies, Series, Home, plus Search and Settings icons. | drop: detail | In architecture.md. | |
| 38 | `build:tv` also builds the vectors page (`dist/tv-vectors`), which `verify:engines` runs. | drop: detail | In old-engines.md. | |
| 42 | Add `pnpm sign-config` (keygen, pubkey, sign, verify, block, unblock). | drop: detail | Runbook config.md has its own command table. | |
| 47 | Debug parameters `?api=` and `?check=`, the test hook's config calls, and idle signals for app-started workers. | drop: detail | Covered by config.md and old-engines.md. | |
| 56 | `build:tv` writes the test copy `dist/tv-dev`; e2e and verify:engines use it. | drop: detail | Covered by tv-build.md and old-engines.md. | |
| 60 | Add `pnpm release:check` to the commands table. | drop: detail | Used only at release time; tv-build.md documents it. | |

## 2. Old engines, build and bundle
Recommendation: drop the Chromium 53 items as obsolete. Keep two fixes to lines that are now wrong: the budget list (59), and the self-test rule that legs don't follow (63, 66).

| # | Gist | Recommendation | Reason | Proposed line |
|---|---|---|---|---|
| 16 | Retitle the Chromium 53 cheat sheet; add the webOS ACG check to the build:tv row. | drop: obsolete | The cheat sheet covers Chromium 68 now; ACG is in tv-build.md. | |
| 26 | The Conventions line on profile migrations should name version 4. | drop: obsolete | There is no such line, and the profile is long past v4. | |
| 31 | Cheat sheet: no CSS Grid in a poster grid. | drop: obsolete | A Chromium 53 limit; the sheet lists Grid as available on 68. | |
| 41 | TV code uses `zod/mini`; a new modern dependency goes in `DEPENDENCY_POLYFILLS` or `POLYFILL_FREE_DEPENDENCIES`. | drop: detail | The build enforces it; architecture.md and old-engines.md explain. | |
| 44 | Cheat sheet: no `URL` and no `lastIndexOf` in TV code. | drop: obsolete | A Chromium 53 rule; the sheet lists `URL` as available on 68. | |
| 55 | Cheat sheet: no transfer list on a MessagePort's `postMessage` (53 delivers null). | drop: obsolete | Chromium 53 support ended in step 61b. | |
| 59 | The budget line leaves out lazy files (200 KB each). | keep (K3) | The build:tv row's budget list is incomplete. | K3 |
| 63 | Row or list CSS changes run `verify:engines --self-test` before CI. | keep, merged into K15 | Same line as 66. | K15 |
| 66 | CLAUDE.md says run the self-test locally after worker or boot changes, but legs rely on CI's job. Reconcile. | keep (K15) | The DoD line and real practice disagree. | K15 |
| 68 | After a protocol sample change, run `pnpm build:tv` before a full e2e. | drop: covered | The e2e row says "Needs `pnpm build:tv` first." | |
| 98 | Code only one build or lazy file may hold is chosen by literal build constants; own entry and `APP_LAZY` rule. | drop: detail | Covered by tv-build.md and ADR-014. | |
| 104 | verify:engines notes: its CI job name, its own `wrangler dev`, and it never rebuilds `dist/tv-vectors`. | drop: detail | In old-engines.md. | |

## 3. Package entries and app structure
Recommendation: keep one fix. The Conventions line says every package exports only `src/index.ts`, which is no longer true (6 candidates merge into K9). Drop the rest as architecture detail.

| # | Gist | Recommendation | Reason | Proposed line |
|---|---|---|---|---|
| 1 | Name `@zoma/data`'s extra entries (now `@lablo/data`'s workers and client). | keep (K9) | The Conventions line wrongly says every package exports only index.ts. | K9 |
| 10 | Name the Platform calls from step 15b2: `setScreenSaver`, `screenReader`, `speak`. | drop: detail | In architecture.md. | |
| 11 | `Platform.registerKeys()` returns a `KeyRegistration`. | drop: detail | In architecture.md. | |
| 13 | AVPlay typing, `webosSelectTrack`, new leak markers, `apps/tv/src/lab/fakes.ts`. | drop: detail | Covered by architecture.md and lab.md. | |
| 39 | `crypto`'s second entry, `@lablo/crypto/check-vectors`. | keep, merged into K9 | Same fix as 1. | K9 |
| 40 | `protocol`'s entry `@lablo/protocol/check-samples`. | keep, merged into K9 | Same fix as 1. | K9 |
| 46 | data's `config.worker` entry; build constants in `tv-defines.config.ts`; post-paint worker deps in `optimizeDeps.include`. | keep, merged into K9 | The entry part is merged; the rest is detail in architecture.md. | K9 |
| 48 | Name `apps/tv/src/gate/` (the config gate over every screen); new full-screen states go through it. | drop: detail | Covered by architecture.md and config.md. | |
| 54 | Polyfill names for regex `.test` and `trim()`; entries `@lablo/core/check-qr` and `@lablo/data/pair.worker`. | keep, merged into K9 | The entry part is merged; the polyfill half was for Chromium 53. | K9 |
| 65 | A new overlay root waits while the gate shows, and joins the text-fit walk. | drop: detail | Gate detail in architecture.md. | |
| 67 | A new data worker needs its package export, the eslint allow-list, `WorkerName` and `workers.ts`. | keep, merged into K9 | Same fix as 1; a repeated mistake (memory notes it). | K9 |
| 73 | `pnpm cities` is run by hand; a lazy file's `import()` lives in main, with its own loading-screen id. | drop: detail | Covered by architecture.md and ADR-014. | |

## 4. TV app rules (playing, catalogs, text)
Recommendation: keep the single-path rule (49-51 and 116 merge into K10). New ways to play keep being added (phone, reminders, deep links), and the signed config's blocklist must cover each one. Drop the i18n details: lint, tests or ADR-011 already hold them.

| # | Gist | Recommendation | Reason | Proposed line |
|---|---|---|---|---|
| 6 | UI text rules: `appI18n`, `zoma/no-hard-coded-text`, `isolateText`, `TextField`/`createTextEditor`. | drop: detail | Lint `lablo/no-hard-coded-text` enforces it; ADR-011 holds the rest. | |
| 49 | Any new way to add a source or play reads the config's refusal (`refusalFor`); a player with no stream paints its own black. | keep (K10) | The blocklist must cover every new way in. | K10 |
| 50 | Any new catalog read goes through `DataEngine.refresh`/`refreshEpg`; a refresh claims its slot before any `await`. | keep, merged into K10 | Same rule as 49. | K10 |
| 51 | Any new way to play goes through `PlayerController.play` (blocklist and Tizen redirect check). | keep, merged into K10 | Same rule as 49. | K10 |
| 64 | A screen that paints text awaits `loadLanguage` first. | drop: detail | Covered by ADR-011 and memory iptv-i18n-on-demand. | |
| 69 | Arabic catalog strings contain no Latin letters. | drop: detail | `catalogs.test.ts` enforces it. | |
| 90 | English that only a lazy file reads lives in its own part (`en-licence.ts`); tests read it through `ENGLISH`. | drop: detail | Covered by ADR-011 and memory iptv-i18n-on-demand. | |
| 116 | Plays over the open player go through `watchFound`/`playPicked`; phone layouts must fit CI's wider font; typecheck covers e2e. | keep, merged into K10 and K6 | Bullets 1 and 3 are merged; the font bullet is memory detail. | K10, K6 |

## 5. Backend (apps/web)
Recommendation: keep the missing `verify:web` command and DoD line (35, 70), and fix the stale migrations line (37). Drop the rest: runbook web.md, architecture.md and ADR-016 hold it.

| # | Gist | Recommendation | Reason | Proposed line |
|---|---|---|---|---|
| 35 | Add the backend's commands (`web:db`, `web:dev`, `build:web`, `test:web`, `verify:web`…); DoD needs `verify:web` for backend changes. | keep (K4) | CLAUDE.md has no web command or DoD line, but CI has a `web` job. | K4 |
| 36 | The `apps/web` boundary row could name the lint block `NO_OUTBOUND_RULES` (tests exempt). | drop: detail | Lint enforces it with its own message; covered by web.md. | |
| 37 | DoD item 3 says migrations are N/A until step 29; the backend exists, Neon waits for step 34. | keep (K14) | DoD item 3 is out of date. | K14 |
| 52 | Pairing routes answer 503 on Vercel until step 34; the in-memory fakes are development-only. | drop: detail | In web.md. | |
| 53 | `phone/api.ts` is the backend's only `fetch`; add `pnpm e2e:web` to the commands. | drop: detail | Lint enforces the fetch rule; e2e:web is part of K4's row. | |
| 70 | Add `pnpm web:stand-ins` and `LABLO_STAND_INS=1`; `apps/web` may `fetch` only in three files. | keep, merged into K4 | K4 names the stand-ins; lint enforces the fetch half. | K4 |
| 71 | `pnpm web:r2-config`; a Vercel build needs `R2_ACCOUNT_ID`. | drop: detail | Deploy-time only; covered by web.md. | |
| 74 | Secret columns end in `Hash` (`plainSecretColumn`); a hand-written CHECK constraint needs its own test. | drop: detail | Covered by web.md and architecture.md. | |
| 75 | A new settings screen joins `SETTINGS_SCREENS`; a profile field's restore check runs under `e2e:web`. | drop: detail | In architecture.md. | |
| 76 | A new `LicenceDeps` field reaches every licence test's `deps()`; a store's env is read lazily. | drop: detail | In architecture.md. | |
| 77 | A store's env goes through `requiredEnv`; a non-TV route passes `{}` to `licenceRoute` (no CORS). | drop: detail | In architecture.md. | |
| 78 | `pnpm licence` is the support tool; its `--yes` on production needs Omar; ids may start with `-`. | drop: covered | Merge policy: production data writes need Omar's OK. | |
| 87 | When a write gains a filter, refusal reads apply it too; a hidden row answers like an unknown one (404). | drop: detail | Specific to the licence routes; ADR-016 holds their answers. | |
| 89 | `e2e:web` can't show a server-side lock (the bundled config has no lock rule); prove each half separately. | drop: detail | A licence-feature test detail (ADR-016). | |

## 6. Relay and phone companion (legs 245-263)
Recommendation: keep the relay's commands, DoD line and boundaries row (100, 102, 105 and 107 merge into K5): CLAUDE.md never mentions `apps/relay`. Drop the rest: ADR-017 and runbook relay.md hold it. Several of these point at CLAUDE.md "relay lines" that were never added.

| # | Gist | Recommendation | Reason | Proposed line |
|---|---|---|---|---|
| 100 | Add `apps/relay`: boundaries (`protocol`, `crypto`, no outbound), `relay:dev`/`build:relay`/`test:relay`, DoD `test:relay`. | keep (K5) | No relay row, command or DoD line, but CI has a `relay` job. | K5 |
| 102 | Run `test:relay` after changes to `packages/data/src/relay-*` too; a new relay test counts its room opens. | keep, merged into K5 | The path is merged; room counting is detail in relay.md. | K5 |
| 103 | Add `relay.worker.ts` to the data-worker list and `__RELAY_BASE__` to `TvDefines`; test:relay's 10 opens are used up. | drop: detail | CLAUDE.md has neither list; covered by ADR-017 and relay.md. | |
| 105 | Name `apps/web/src/remote/`; run test:relay after changes there; opens are 10 of 10. | keep, merged into K5 | The path is merged; the rest is detail in relay.md. | K5 |
| 106 | `/r` page modules; `socket.ts` is the only WebSocket file; `LABLO_RELAY_ORIGIN`; e2e:web runs wrangler dev on 8790. | drop: detail | Covered by relay.md, web.md and ADR-017. | |
| 107 | DoD for `apps/relay/`: `test:relay` and `load:relay`; relay tests use TEST-NET addresses. | keep, merged into K5 | `load:relay` is merged; the address rule is in relay.md. | K5 |
| 108 | remote.js is a lazy file; the yellow key opens the phone remote; e2e:web's tv project runs phone-remote-api. | drop: detail | Covered by ADR-017 and architecture.md. | |
| 109 | `/v1/remote` routes, the `RemoteCode` table, bare `/r`; space-free Playwright filters in mutation scripts. | drop: detail | Covered by web.md, ADR-017 and memory mutation-script-windows. | |
| 110 | The TV room's two keys, `hello.via`, the "Allow" prompt, the hello pins, TEST-NET blocks all taken. | drop: detail | Covered by ADR-017 and relay.md. | |
| 111 | Phone keys routed like the remote's, never a synthetic KeyboardEvent; `@lablo/app-tv`; vitest filters match path substrings. | drop: detail | ADR-017 has the routing; memory has the vitest and `file:line` gotchas. | |
| 112 | The heartbeat (`RELAY_PING`…); fake sockets must answer pings; e2e:web rooms last 30 s. | drop: detail | Covered by relay.md and ADR-017. | |
| 113 | remote.js finds fields by TextField's classes; passwords never leave the TV; phone-page layout checks. | drop: detail | ADR-017 states the password rule; verify:web builds before e2e. | |
| 114 | The phone's search is the TV's own (`openFound`); max rows pinned; routers in remote.js; no check suite means check githubstatus. | drop: detail | ADR-017; memory gh-pr-checks-watch-race has the githubstatus step. | |
| 115 | The phone's lineup uses main's rail helpers; `play` tries search, then lineup; lazy files import only main's or their own modules. | drop: detail | Covered by ADR-017 and ADR-014. | |
| 117 | Phone edits go only through `ProfileEdit`; a phone never locks or unlocks, and the PIN stays on the TV. | drop: detail | ADR-017 states both, including "The PIN stays on the TV". | |

## 7. Product, legal and security rules
Recommendation: keep the rights-holder names rule (72, 101 as K13) and one vendor-safety line (94, 95, 99 as K11). Drop the others: config.md and ADR-016 already state them.

| # | Gist | Recommendation | Reason | Proposed line |
|---|---|---|---|---|
| 43 | Legal guardrails: no production config-signing seed in the repo, a chat or CI. | drop: detail | config.md: production seeds never enter the repo, a chat or CI. | |
| 72 | No team, league or broadcaster names in code, tests or store copy; `test/rights-names.test.ts` enforces it. | keep (K13) | A legal rule missing from the Legal guardrails. | K13 |
| 94 | Never sign live vendor calls with keys from its SDK docs; answer vendor questions from public docs. | keep, merged into K11 | The classifier refused it once; this is a safety rule. | K11 |
| 95 | Tests never load a vendor's script: fake its exact address and assert nothing else was fetched. | keep (K11) | Stops tests from reaching real vendors (payments). | K11 |
| 96 | The pingback e2e plays the vendor's server with exactly what the TV gave its form, signed the vendor's way. | drop: detail | Specific to Paymentwall; ADR-016. | |
| 97 | A vendor's signing key (Samsung's DPI key) stays on our server; the TV never holds it. | drop: detail | ADR-016: "The DPI key stays on the server." | |
| 99 | A test server holding vendor credentials is separate; no request reaches the vendor's real host; tests recompute signatures. | keep, merged into K11 | Same rule as 95. | K11 |
| 101 | Run `vitest run test/rights-names.test.ts` after `git add`, because it scans tracked files only. | keep, merged into K13 | This is how K13's rule actually gets enforced. | K13 |

## 8. Testing rules
Recommendation: keep three rules that apply in most legs. First, the whole suite and typecheck before each commit (88 and 120 as K6). Second, e2e that covers the wiring (84 and 86 as K7). Third (80, under group 10), run the e2e specs that touch a change before the PR. Drop the narrower ones.

| # | Gist | Recommendation | Reason | Proposed line |
|---|---|---|---|---|
| 45 | CI runs Node 22, this PC Node 24: tests that use Node as an oracle must not depend on Node 24. | drop: detail | Still true but rare; architecture.md records the IDNA case. | |
| 57 | e2e specs address a settings row by its id through `e2e/settings-rows.ts`. | drop: detail | Covered by architecture.md and memory iptv-ui-test-gotchas. | |
| 62 | The text-fit check gates every new screen or row. | drop: detail | Listed in RELAY.md's "Standard done". | |
| 79 | Pin timeouts, caps, intervals and storage keys by value; a new `ConfigPolicy` field reaches every literal policy. | drop: detail | Test-style detail; mutation runs catch unpinned constants. | |
| 81 | A test that something never happens first proves its recorder catches it happening. | drop: covered | Conventions: "every test must be able to fail". | |
| 82 | A test that pins time moves every clock the code reads (main and workers) and shows each one moved. | drop: detail | Covered by memory iptv-e2e-tv-clock and `e2e/tv-clock.ts`. | |
| 84 | Check a status line that depends on a past action again after a later change; e2e follows on past the happy path. | keep, merged into K7 | Same lesson as 86. | K7 |
| 86 | Wiring passed through two layers needs one e2e check of its effect: unit tests pass with the wire cut. | keep (K7) | A miss that keeps coming back in UI steps. | K7 |
| 88 | After the last source change, run the full typecheck and every test pinning a list the change extends. | keep, merged into K6 | Same rule as 120. | K6 |
| 92 | e2e tests sharing a stand-in reset its request log and answers in `afterEach`. | drop: detail | Spec-level detail (memory iptv-pairing-test-gotchas). | |
| 120 | Run the whole unit suite before each commit, not only the touched tests. | keep (K6) | "Tests pass before every commit" is being read as only the touched tests. | K6 |

## 9. Mutation testing
Recommendation: keep one line (K8). Nearly every leg runs mutation testing, and CLAUDE.md doesn't mention it; RELAY's Standard done only says "hand list written before the run". The Windows tooling gotchas stay in memory.

| # | Gist | Recommendation | Reason | Proposed line |
|---|---|---|---|---|
| 83 | Before a run, check each mutant changes something a named test can observe. | keep (K8) | Otherwise mutants are counted that no test could ever catch. | K8 |
| 118 | No mutant that can loop forever; run groups in the foreground in chunks; check `patterns` after a reaped run. | keep, merged into K8 | The loop rule is merged; chunking is in memory mutation-script-windows. | K8 |
| 121 | A kill counts only after reading which check failed; rebuild clean before a mutant that doesn't rebuild. | keep, merged into K8 | A leftover built mutant gave a false kill. | K8 |

## 10. CI, PR and repo routine
Recommendation: keep the repo's visibility flip (K1), the corrected CI line (K2), and the before-PR checks (K16). Drop the gh and watcher gotchas: they are tooling, and memory holds them.

| # | Gist | Recommendation | Reason | Proposed line |
|---|---|---|---|---|
| 33 | The "Repo: private `Omarmarei/Lablo`" line (it was public from 2026-11-05). | keep, merged into K1 | The line is right again but leaves out the CI flip. | K1 |
| 58 | The verify row says CI's `verify` job runs exactly `pnpm verify`; it runs in parallel parts. | keep (K2) | Out of date; step 78ci also limits each job to its paths. | K2 |
| 61 | Repo visibility: private, public only while Claude's CI runs. | keep (K1) | Every PR leg does it; a miss leaves the repo public. | K1 |
| 80 | Before a PR, grep all of `e2e/` (the e2e:web specs too) for what the change touches. | keep (K16) | No full local e2e runs, so this saves a CI round. | K16 |
| 91 | Before trusting a "no check pending" loop, confirm the PR lists all its checks. | drop: detail | A tooling gotcha; memory gh-pr-checks-watch-race holds it. | |
| 93 | Don't restart a reaped background watcher in the background; use bounded foreground loops and run heavy checks one at a time. | drop: detail | A tooling gotcha; memory bg-watcher-memory-reap holds it. | |
| 119 | Look at every new screenshot before the PR; pin colours that carry meaning with computed style; modifier classes go after base rules. | keep (K16) | A wrong colour passed every test and showed only in a screenshot. | K16 |

## 11. Relay-leg process and research
Recommendation: keep the vendor-research rule (K12), which Omar's own pushback confirmed. Drop the relay-leg process rules from CLAUDE.md: they belong in RELAY.md's Standard done, and memory already holds them.

| # | Gist | Recommendation | Reason | Proposed line |
|---|---|---|---|---|
| 85 | When the context check stops a leg mid-step: commit what passes, write the remaining gates, leave the step unticked. | drop: detail | Relay process; memory relay-leg-context-budget holds it. | |
| 122 | Vendor research: pin eligibility facts (the seller's country) first; rank by evidence of acceptance, not a policy's silence. | keep (K12) | Omar caught a wrong ranking (2Monetize); this applies to every vendor choice. | K12 |
| 123 | A relay leg's refinement reads only what its step changes; grep finished steps and read exports first. | drop: detail | Relay process: RELAY.md "Before building" and memory relay-leg-context-budget. | |

## Proposed CLAUDE.md additions

**Header (line 6, replaces it)**
- K1 (33, 61): `- Repo: private \`Omarmarei/Lablo\`, default branch \`main\`. Claude makes it public only while a PR's CI runs (secrets scan first), then private again right after.`

**Commands**
- K2 (58), in the `pnpm verify` row, replacing "CI job `verify` runs exactly this (…)": `In CI it runs as parallel \`verify\` parts; each CI job (verify's e2e parts, \`engines\`, \`media\`, \`web\`, \`relay\`) runs only for the paths it covers (\`.github/scripts/changes.mjs\`).`
- K3 (59), in the `pnpm build:tv` row's budgets: `each lazy file (settings.js, licence.js, remote.js…) ≤ 200 KB` next to the main and worker budgets.
- K4 (35, 70), new row: `| \`pnpm verify:web\` | \`test:web\`, \`build:web\` and \`e2e:web\` for \`apps/web\` (CI job \`web\`). Needs Docker: \`pnpm web:db\` and \`pnpm web:stand-ins\` first. Other web commands: runbook web.md. |`
- K5a (100, 102, 105, 107), new row: `| \`pnpm test:relay\` / \`pnpm load:relay\` | The relay's tests and load test (\`apps/relay\` on workerd; CI job \`relay\`). \`pnpm relay:dev\` serves it locally. See runbook relay.md. |`

**Conventions**
- K6 (88, 120, 116), replacing "Tests pass before every commit.": `Before every commit, the whole \`pnpm test\` and \`pnpm typecheck\` (which covers \`e2e/\`) pass, not only the touched files.`
- K7 (84, 86): `- **e2e covers the wiring:** check each new effect end to end, including its follow-on states after a later change. Each layer's unit tests still pass with the wire cut.`
- K8 (83, 118, 121): `- **Mutation:** write the mutant list before the run (each observable by a named test, none that can loop forever); count a kill only after reading which check failed.`
- K9 (1, 39, 40, 46, 54, 67), added to the "Packages are consumed as TypeScript source" bullet: `A subpath entry (data's workers, the \`check-*\` pages, a few protocol and crypto modules) needs the package's \`exports\` and the eslint entry-point allow-list; a new data worker also \`WorkerName\` and \`workers.ts\`.`
- K10 (49, 50, 51, 116): `- **One path in:** every new way to add a source, read a catalog or play goes through \`refusalFor\`, \`DataEngine.refresh\`/\`refreshEpg\` or main's \`playPicked\`/\`watchFound\` (into \`PlayerController.play\`), so the config's blocklist applies.`
- K11 (94, 95, 99): `- **Vendors:** no session or test calls a vendor's live API, even with its published test keys; tests fake its exact address and block and count other requests.`
- K12 (122): `- **Vendor research:** pin eligibility facts (the seller's country) before ranking, and rank by evidence a vendor takes businesses like ours (what competitors use), not by a policy's silence.`

**Package boundaries**
- K5b (100), new row: `| \`apps/relay\` | \`protocol\`, \`crypto\` | everything else; any outbound request (it only forwards sealed frames, ADR-017) |`

**Legal guardrails**
- K13 (72, 101): `- **No real team, league or broadcaster names** in code, tests, samples or store copy; invent them. \`test/rights-names.test.ts\` scans tracked files only, so run it after \`git add\`.`

**Definition of done**
- K5c (100, 102, 105, 107), new item-1 bullet: `\`pnpm test:relay\` and \`pnpm load:relay\` are green after changes to \`apps/relay\`, \`packages/data/src/relay-*\` or \`apps/web/src/remote/\` (CI job \`relay\`).`
- K4b (35), new item-1 bullet: `\`pnpm verify:web\` is green after changes to \`apps/web\` or the packages it imports (CI job \`web\`).`
- K15 (63, 66), replacing the second sentence of the `verify:engines` bullet: `Run it locally before CI after changes to the build, polyfills, or row and list CSS; worker and boot changes may rely on CI's \`engines\` job.` (The other way to settle it: keep the current line and actually run the self-test locally after worker and boot changes. Omar picks one.)
- K14 (37), replacing item 3: `3. **Migrations:** none in production until RELAY step 34 (local and CI databases only). After that, each Neon production migration needs Omar's word and a schema query afterwards.`
- K16 (80, 119), new item-2 bullet: `**Before a PR:** run the e2e specs the change touches (grep \`e2e/\`, e2e:web specs too), look at every new screenshot, and pin meaningful colours with a computed-style check.`

## Also noticed: two stale CLAUDE.md lines no candidate covers (proposed as fixes)
- K17: the `verify:engines` row still says "(53 and 56 until RELAY step 61b)". Only Chromium 68 runs now, so drop the parenthesis.
- K18: the `verify:media` row says it runs `fixtures`, then `test:media`. The script also runs `lab:media` and `e2e:media` (Playwright), so name them.
