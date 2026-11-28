# Lablo IPTV: relay leg 175 opening prompt (written by leg 174, 2026-11-28)

You are leg 175 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, with purchase in the launch build), 14 new features, Samsung 2020 and up, and the build retargeted to Chromium 68 first. **v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–173** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–60. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 175 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 174 (this one) did step 61a: the TV build targets Chromium 68.** PR #206 merged as `ed36567` on 9/9 green CI; tick commit `7f1ed4b`.
  - `TV_TARGETS = { chrome: '68' }` (`tools/build/src/bundle.ts`). Babel no longer transforms async functions, object rest/spread, async generators, the regex `s` flag, named groups, `\p{}`, optional catch binding, JSON strings. core-js drops 39 polyfills (`es.promise`, `es.regexp.*`, `es.string.split/replace/pad*/trim*`, typed-array constructors, `web.url`, `Object.entries`/`values`…).
  - **The syntax gate is ES2019** (`GATE_ECMA_VERSION`, `tools/build/src/syntax-gate.ts`), not ES2018: 68 runs both ES2019 syntax additions (Chromium 66), and the code writes `catch {`. ES2020+ stays refused.
  - **The CSS gate is Chromium 68's:** grid, flow-root, sticky, `:focus-within`, `::placeholder`, `:any-link`, `#rgba`, space-separated colours, unprefixed `user-select`/`clip-path` pass; flex `gap`, `display: contents`, logical properties, `inset`, `mask`/`appearance`/`box-decoration-break` without `-webkit-`, `env()`, `image-set`, `clamp/min/max` and newer stay refused.
  - **Tests:** `test/realm-support.ts` has `CHROMIUM_68_MISSING` (with `globalThis`) and `CHROMIUM_68_MISSING_APIS` (without), replacing the 53 list; 8 worker-bundle tests and the `tools/build` fixtures moved to 68. The "Babel can't transpile it" seed is the regex `d` flag (`tools/build/test/fixtures/match-indices.ts`).
  - **CI's `engines` matrix is `chrome68` only** (the first piece of 61b): 9m19s on PR #206's run.
  - **Sizes (KB own code, before → after):** main.js Tizen 496.6 → **470.6**, webOS 482.9 → 456.9 (−26.0); inlined workers 909.6 → 647.9; settings.js 152.7 → 153.4; ingest 142.4 → 101.7, epg 118.1 → 79.7, telemetry 79.3 → 44.3, backup 136.9 → 103.7, query 149.3 → 108.6, pair 143.2 → 106.9, config 139.3 → 102.1; app.css 117.8. Table in architecture.md §4 item 8.
  - **26.0 KB freed is under 30, so step 61d is due** (catalogs other than English load on demand; the pairing screen goes to a lazy file).
- **You do step 61b: the harness and CI.** Then 61c (the rules: ADR-003, CLAUDE.md, HANDOVER's main-safe list, memories), then 61d, then 62a onward, one sub-step a leg.

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions" (decision 6 is the retarget and his word for 61c's CLAUDE.md change); the "Standard done" block at the top of phase 11; **step 61** (61a's refinement and done line, 61b, 61c, 61d); leg 174's progress row (the last row).
2. `docs/runbooks/old-engines.md` (31 mentions of 53/56) and `docs/runbooks/tv-build.md` lines 11 and 75 (the harness's 53/56/68).
3. **The harness:** `tools/engines/src/engines.ts` (the `ENGINES` list: `chrome53` line 24, `chrome56` 32, `chrome68` 40), `engines.test.ts`, `verify-engines.ts`, `src/variants.ts` (seeds with `minChrome`: the ES2018 seed now passes on every engine left), and every other file `grep -rln "chrome53\|chrome56\|Chromium 53\|Chromium 56" tools/engines` lists (about 20: backup-walk, cdp, code-walk, config, fetch.test, gallery, lab, movies, onboarding, pairing.test, scenario, vectors, the Dockerfile, run-chrome.sh, package.json).
4. `.github/workflows/ci.yml` (the `engines` job: matrix already `chrome68`; its comments and the cache key) and `test/ci-changes.test.ts` (it doesn't pin the matrix).
5. **Memory:** iptv-engines-docker-image (never edit the Dockerfile's apt RUN line: an hour-long rebuild), iptv-old-engine-walk, iptv-old-engine-screen, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git log --oneline -3` shows this handover's commit on top of `7f1ed4b` (tick 61a) and `ed36567` (PR #206's merge).
   - origin/main is `ed36567`, with no open PR; `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **Step 61b, refine first.** Write into the step what dropping 53 and 56 removes:
   - the snapshots (download URLs, cache dirs), each engine-specific branch in the walks (`grep` for `chrome53`, `major < 56`, `minChrome`), the Debian 9 / GTK 2 / GConf reasons in the Dockerfile and `run-chrome.sh` (53/56 had no usable headless mode). **Decide whether the image changes at all:** a Dockerfile change that touches the apt RUN line means an hour-long rebuild (memory iptv-engines-docker-image). Leaving Debian 9 for 68 alone is a valid choice; say why.
   - seeds whose `minChrome` no longer separates any engine (the ES2018 seed, minChrome 60: it now passes everywhere; keep it as the "68 runs ES2018" proof or drop it, and say which).
   - the `low` tier: the harness's 53/56 were the only engines `deviceTier` put in `low`; with 68 alone no engine runs it (only `?tier=low`). Say whether a `?tier=low` run is worth adding.
3. **Step 61b, build:** drop the 53/56 entries and their branches; update `engines.test.ts`; the runbook and tv-build.md lines; the CI comments (the matrix is done). Keep the CI cache key's `hashFiles('tools/engines/src/engines.ts')` working.
4. **Gates** ("Standard done"): lint, tsc, `pnpm test`, mutation of any logic change (write the hand list first); `pnpm build:tv`; `pnpm verify:engines --self-test --engine chrome68` (Docker) before CI, and the same without `--engine` (it must now run 68 alone). The CI job's minutes before/after go in the row: before = 9m19s (PR #206) for 68 alone.
5. **CI and merge:** secrets scan of `ed36567..HEAD`; `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`; wait about 30 s; push; `gh pr create`; wait about 20 s; one background watcher; merge on green (merge commit, branch kept); private again at once. Then fetch, `git merge --ff-only origin/main`, tick 61b, progress row, commit.
6. **Write leg 176's handover** for 61c.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed: origin/main `ed36567`, then `7f1ed4b` (tick 61a), then this handover's commit.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 174 of cap 400.
- **Gitignored but present:** `node_modules`, `apps/web/.env`, `dist/` (leg 174's 68 build), `.cache/fixtures`, `.cache/media`, `.cache/engines` (the snapshots); `artifacts/` (the 21L tools `mute.js`, `probe.js`, `launch.js`, `heap.mjs`, `lg-drive.ts`; LG lab logs; leg 174's engines run in `artifacts/engines/`).
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/` (outside the repo; its scripts hold the TV's address: never copy them in).
- Nothing is running: no mock, inspector, soak or watcher.

## Verified vs not
- **Verified (leg 174):** PR #206's CI 9/9 green on a public run (engines chrome68 9m19s, media 13m29s, e2e 8–11 min); locally lint, tsc, `pnpm test` 9,678 (4 load timeouts passed alone), `build:tv` with the sizes above, `verify:engines --self-test --engine chrome68` (45/45 as expected, 28 seeds caught), mutation 14/15 (the survivor equivalent).
- **Not verified:**
  - the 68-targeted build **on the real TVs** (LG webOS 6 Chromium 79, Samsung Tizen 5.5 Chromium 69): only the Chromium 68 snapshot ran it. It belongs to the TV checks below.
  - a 2026 Samsung's real user agent and platform version; Samsung Checkout needing Partner status; LG's payment coverage in the US and the Gulf; the stores' view of trial-then-lock; every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **Babel and core-js version data is in node_modules:** `@babel/compat-data/data/plugins.json`, `core-js-compat`'s `compat({ targets })`, and `caniuse-lite` (unpack with `dist/unpacker/feature.js`'s default export; a stat like `'y x'` means prefixed). Read from those, not memory (`C:/Users/Omarm/.claude/jobs/c0cac8ec/tmp/compat68.cjs` and `css68.cjs` were the probes; jobs/tmp may be gone).
- **Check polyfills in a bundle by `result.modules`,** not by searching the code for a method name: the call site keeps the name whether or not the polyfill is there. `bundle.test.ts`'s `coreJs()` pulls `es.*`/`web.*` names from the module ids.
- **A mutation script and a background engines run share the source tree:** `verify:engines --self-test` builds its no-polyfills variant from the sources at its start. Start mutation only after the log shows both variant builds done (`staged: artifacts/engines/variants/no-polyfills/webos/`).
- **The full `pnpm test` times out 30 s tests under load** (this leg: `crypto-vectors-bundle`, `pair-worker-bundle`, `tools/fixtures/test/xtream-xmltv-core` twice). Rerun those files alone before blaming a change.
- **Don't `cd` in a Bash call:** it moved the session's working directory into the worktree's `test/` folder. Use absolute paths.
- **No mutation tool in the repo:** a throwaway Python script applies each mutant, runs the named vitest files (`node node_modules/vitest/vitest.mjs run …` with NODE_OPTIONS), restores the file in a `finally`. Write the list first.
- **Python patch scripts:** write them with the Write tool; a heredoc's `\\.` drew a SyntaxWarning (it still worked).

**Driving the TVs:**
- **`performance.memory` on the TVs' Chromium is a coarse bucket.** For the exact heap, use `node artifacts/21L-tools/heap.mjs 9998 --gc`. Only one inspector client at a time.
- **The LG's video is on its own hardware plane:** a screenshot of the player with the overlay hidden is blank.
- **`ares-inspect` drops** after 25 min to 2 h: run `pnpm tv inspect --webos tv` again. The LG goes to standby at night: check `ares-device --system-info --device tv` first.
- **Keys and screenshots on the LG:** `pnpm tv keys --webos DOWN OK BACK 1500 …`, `pnpm tv shot --webos <png>`, `pnpm tv eval --webos @C:/path/file.js`; each command ends by itself.
- **Processes outlive TaskStop:** end `ares-inspect` and `pnpm mock` by pid (`Get-NetTCPConnection -LocalPort 8080,9998`).

**Build and CSS:**
- **Component CSS can blind the old-engine seeds.** After a change to VirtualList, ListRow or row heights, run `pnpm verify:engines --self-test --engine chrome68` before CI.
- **Main-safe code until 61c rewrites the list** (packages/player too). Avoid: `trim`, `.sort(`, `.split(`, regex `.test`, `new RegExp`; a new `for…of`, a `Uint8Array` value, `JSON.stringify`; array spread or destructuring, object spread; fragments, `finally`. Write ES2017, with UI text from the catalogs. Tests, tools and CI are not bound. **At 68 several of these no longer pull a polyfill** (`es.string.split`, `es.regexp.constructor`, the typed-array constructors dropped out); 61c proves each by a probe before removing it. `.sort(` (stable sort, 70) and `JSON.stringify` (well-formed, 72) still do.
- **Budgets now:** Tizen main.js 470.6 of 500 KB (29.4 left), settings.js 153.4 of 200, query worker 108.6 of 150. No longer at the edge; 61d still frees more.
- **e2e and test limits:** e2e can't import a module that imports CSS; the Write tool decodes `\uXXXX` escapes; never set ms budgets from this PC (memory timing-budgets-calibrated).
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until it is listed; a `.github/` change runs every job; `packages/player/src/` runs the media job.

**CI and GitHub:**
- **Visibility:** the repo is PRIVATE except during CI. Flip it public before a push, rerun or PR create, and private right after (memory iptv-repo-public-lablo). Wait about 30 s after the flip before pushing (a push seconds after answered 403 once; 30 s worked this leg).
- **CI waits:** one background watcher `until gh pr checks N > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`; wait about 20 s after `gh pr create`; a 500 on `gh pr create/merge` often still succeeds: check REST. CI is now 9 checks (no engines 53/56). Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`. Use `gh run rerun --failed`.
- **No branch protection on main** (checked this leg): dropping CI jobs can't block a merge.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first (9.3 GB free of 31 GB this leg).
- **Smart App Control:** before every pnpm or node tool command, `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`. `pnpm --dir "<wt>" -s <script>` works; `pnpm --dir "<wt>" exec vitest run <files>` too.
- Python: `newline=""` and `python -X utf8`. No `jq` (use `gh --jq` or node). `rm` on a shell variable is refused; foreground `sleep` is blocked (use `read -t N < /dev/zero`).

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then check `git diff --cached --name-only`; `git commit -F -` with the session's attribution lines; never a bare `git stash`. Commits carry the no-reply email from the repo config: never pass `-c user.email`.
- **Keep the repo publish-safe** (it goes public during CI): no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses.
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red; a red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration and store submission needs his one-word OK.
- **CLAUDE.md:** edits need Omar's direct word. Step 61c's Chromium 68 rewrite has it (decision 6); 61b doesn't touch CLAUDE.md.
- **TVs, autonomous and muted** (memory iptv-tv-autonomous-muted): never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider.

## Open decisions and gates
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76 (the lock rules, the products, the Samsung build flag).
- **The beta route per store** (step 46, `docs/store/beta.md`): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux. Not blocking.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (needs step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); architecture.md §4's "Linting: eslint-plugin-compat with browserslist chrome 53" names a plugin the repo doesn't use (61c).

## Checks for Omar
1. **The Chromium 68 build on the real TVs** (new): install today's main on the LG and the Samsung and open live, the guide, Settings and the player once. A leg does it when a TV answers by itself.
2. **On the LG, after step 59:** the full 2 h soak again, under `live-outages-hls-404` and once with both containers working. Leave the TV on, and turn off auto standby for the evening.
3. **On the Samsung:** 39s7's inflow rule ("Reconnecting…" within about 30 s); step 21's 50 zaps and 2 h soak on today's main; step 58's Larger text and key icons.
4. **Audio Guidance** on an LG that offers it (his OLED55A1PVA doesn't). Part of step 86's TV checks.
5. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md` (Samsung 2020+). The Arabic texts need a native read.
6. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY.md, "Omar's parallel track"; PLAN-2 §8): the Samsung Partner application by 1 Dec; the two store tickets by 3 Dec; the publishing company and counsel by 5 Dec; step 34's accounts and keys by 10 Dec.
- **At the LG TV:** read Dev Mode's "Remain Session", and extend it in the Developer Mode app.
- **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`; a signed `.wgt` needs the Tizen CLI + `TIZEN_SIGNING_PROFILE`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:** the ToS and privacy text for a paid app (`LEGAL_DRAFT` false, placeholders), the refund policy, the DMCA agent, and the store docs' `<official domain>` and test-server placeholders.
- **GitHub billing:** CI on the private repo was refused on 2026-11-27; keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Sixty CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`.
  - 58–60: `pnpm verify` runs in five parts in CI; the budget line omits lazy files (200 KB); `pnpm release:check` is missing from the commands table.
  - Candidates: 61: the repo's visibility rule; 62: the text-fit check as the gate for any new screen or row; 63: row or list CSS changes run `pnpm verify:engines --self-test` before CI.
  - 61c rewrites the cheat sheet itself, under decision 6.
