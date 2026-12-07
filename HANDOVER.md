# Lablo IPTV: relay leg 395 opening prompt (written by leg 394, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-394:** every step up to 84f is merged and ticked.
  - 84f2 (the phone remote page `/r` in French and Spanish) went in as **PR #396, merge `2bb4d4f`**. CI run 47871672667 was green 11/11 on the first run. 84f2 and 84f are ticked (`a2643db`).
- **The repo is PRIVATE** (checked after the flip back at leg 394's end).
- **The `web` CI job is near its cap:** 20m14s of `timeout-minutes: 25` (it was 18.6 before 84f2's 26 tests). Raise the cap or split e2e:web before adding e2e:web tests (memory iptv-ci-media-ffmpeg-apt, leg 394).
- **Omar's LG install request** (2026-12-07, leg 391's tab) is still open. In leg 394 (about 18:05), `ares-device` timed out and `lanscan.py` found no TV. Nothing is installed.
- **Samsung smoke: due THIS leg (395)**, if the Samsung answers by itself (memory iptv-samsung-tv, iptv-tv-autonomous-muted). If it doesn't answer, skip and say so.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md line 28:** the "Omar, 2026-12-07 (in leg 391's tab)" bullet, with the LG install recipe.
2. **RELAY.md step 84g:** grep `84g\.` (about line 4799): "Store copy in fr-CA and es-US, and the Canada listing; the report's and telemetry's locale lists."
3. **For 84g:**
   - `docs/store/listing-en.md` and `listing-ar.md` (the shape to follow), `docs/store/README.md`, `lg-submission.md`, `samsung-submission.md` (where the listing languages and countries are named);
   - the report's locale list: grep `locale` in `packages/protocol/src/diag.ts` and its test; then grep the telemetry's (`git grep -n -i "telemetry" -- packages apps/web/src apps/tv/src | grep -i lang`);
   - the TV's catalogs for the app's own words: `apps/tv/src/i18n/fr.ts`, `es.ts` (drafts until 84h).
4. **Memory:** iptv-research-doc-method (if 84g needs facts about the stores' Canada and US listings), iptv-rights-names-rule, iptv-repo-public-lablo, gh-pr-checks-watch-race (11 checks; path-filtered runs show `skipping`).

## Next steps, in order
1. **The LG install, first** (RELAY's bullet):
   1. `timeout 40 "<wt>/tools/tv/node_modules/.bin/ares-device.CMD" --system-info --device tv`.
   2. If that times out: `timeout 120 python -I "<wt>/artifacts/390-tools/lanscan.py"` (prints nothing when it finds nothing).
   3. If a TV turns up: `ares-setup-device.CMD --modify tv --info "{'host':'<ip>','port':'9922'}"`.
   4. If the LG answers: `pnpm build:tv` on the latest green commit; `ares-install --device tv` the store build `dist/packages/com.lablo.iptv_0.1.0_all.ipk`; `ares-launch` it once and check it starts; mute it with `pnpm -s tv eval --webos @"<wt>/artifacts/21L-tools/mute.js"`; write the installed commit under the bullet. In the report tell Omar:
      - **works:** his own playlists and Xtream logins typed with the remote, the guide, the player, favourites, Settings and four languages, with no licence lock;
      - **waits for step 34:** adding a source from the phone, the phone remote, backup, reports and buying;
      - **he must:** keep Developer Mode's "Remain Session" on (omar-checklist §4), or the TV removes the app.
   5. If it doesn't answer, carry on and check again next leg.
2. **The Samsung smoke** (due at 395): only if the TV answers by itself; never ask Omar to act at a TV.
3. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows this handover's commit, then `a2643db` (84f2's tick), then `2bb4d4f` (the merge);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
4. **84g, listings and locale lists:**
   1. Confirm it isn't done already (git log, grep `listing-fr`, `listing-es`).
   2. Store copy in fr-CA and es-US (`docs/store/listing-fr.md`, `listing-es.md` in listing-en's shape, in the TV's words: Quebec French « télé », US Spanish "televisor"), and the Canada listing (which store pages list Canada and which languages; omar-checklist if it needs Omar).
   3. The report's and telemetry's locale lists: every place that lists `en`/`ar` for a report or telemetry gains `fr`/`es`, with tests.
   4. If 84g turns out to need a decision from Omar (a store's country list, a listing claim), write it into RELAY.md and omar-checklist and end as needs-you with a numbered question.
5. **Mutation** for 84g's code changes: write the list before any run (template `artifacts/mutate84f2.py` for web, `artifacts/mutate84f.py` for the TV).
6. **PR routine:**
   1. `scan.sh` (a `192.168.1.x` hit from a handover line is a home-LAN address, already public before: fine);
   2. push while private;
   3. flip public, alone in its call;
   4. wait about 20 s (a bounded `for` loop that reads the visibility), then `gh pr create`;
   5. run `poll.sh <PR>` with `run_in_background` (threshold 11);
   6. merge on green with `--merge`, alone in its call;
   7. check that no run is in progress or queued;
   8. flip private, alone in its call;
   9. fetch and fast-forward;
   10. tick 84g with the PR and CI numbers, plus a progress-log row.

   poll.sh and scan.sh are in `C:/Users/Omarm/.claude/jobs/8680664e/tmp/`. Copy them to your job tmp.
7. **Then 85** (texts for a paid app) if the leg is still light. Otherwise end as `handover`, or as a mid-step stop at the context check.

## What leg 394 changed (all merged in `2bb4d4f`)
- **`e2e/remote-page-api.spec.ts`:**
  - Every flow takes `Lang` (the four). `words = CATALOGS[lang]`; direction checks are `lang === 'ar'`.
  - `NAMES`: the TV's made-up names (news, provider, lists, channels, long names) in the four languages.
  - The box's TV speaks the other of the pair: en ↔ ar, fr ↔ es.
  - `flowAddress(block, lang, offset)` replaces the five address constants: French's and Spanish's room opens sit 0x1000 and 0x2000 above English's and Arabic's /64s (and phone-remote-api's 0x100-0x300 blocks). The sibling spec's comment says so.
  - A `for` over fr-CA/es-US: 13 tests each (the helper, box, search, lineup browse/moves/lists, six edit flows, the typed code's field with routed unknown/limited/network errors and no room). The `remote` project is 59 tests, 2.2 min locally at 2 workers.
  - `tabsFit` forces the wide path by letter-spacing only where no label already takes more than a third, and expects a wide tab only in English (`lang` attribute).
  - `actsFit` expects Save/Cancel side by side when both labels on one line plus the gap fit the row, else the second under the first at the whole width. It measures each label with `white-space: nowrap` (a wrapped label measures narrow).
- **Tab words:** French « Touches / Chercher / Chaînes », Spanish "Control / Buscar / Canales" (`apps/web/src/phone/catalog-fr.ts`, `catalog-es.ts`).
- **`apps/web/src/phone/phone.css`:** `.phone__pair` is a wrapping flex row; children `flex: 1 1 0; min-width: max-content`.
- **omar-checklist §3 (84h):** the tab words for the native reviewers.
- **Gitignored tools:** `artifacts/84f2-tools/tabs.mjs` measures tab labels in Segoe and Verdana; `artifacts/mutate84f2.py` (multi-file mutants, a `wide` flag for the Verdana build).

## Verified vs not
- **Verified in leg 394:**
  - the `remote` project 59/59 on the normal build and on a Verdana build (CI's font stand-in);
  - the whole e2e:web 216/216 (13.0 min at 2 workers);
  - the full unit suite (535 files, 20,253 tests), typecheck, eslint, rights-names 6/6, ci-changes and tools/build tests;
  - mutation 8/8 killed, 2 controls survived, each kill by its own check (the first run's survivor died after the one-line measure);
  - PR #396's CI, 11/11 on the first run.
- **Not verified:** the `/r` page on a real phone in French or Spanish (only Chromium's Pixel 7 emulation; CI's real Linux font only through CI's run).
- **Migrations and deploys:** none. DoD stages 3 and 4 are N/A until step 34.

## Gotchas (new ones are in memory too)
- **Never end a reply on a status line without a tool call** (memory relay-leg-never-end-on-status). Waiting for a background command's notice is fine.
  - A leading `sleep N; cmd` in one Bash call is blocked; a bounded `for … sleep 5; done` loop is fine.
- **AskUserQuestion in a running leg is cancelled by the watcher.** Write Omar's requests into RELAY.md and answer them in the report.
- **New in leg 394:**
  - Measure fr/es words against the box in both fonts BEFORE choosing them: CI's Linux font is about Verdana's width (English on Verdana keeps 1.5 px in the tab row and passes on CI). Run a spec on a Verdana build: set `.phone`'s font-family (phone.css line 23) to `Verdana, Tahoma, sans-serif`, `build:web`, run, then restore and `build:web` again (memory iptv-ui-test-gotchas, leg 394).
  - A Range over words that already wrapped gives the wrapped width: measure with `white-space: nowrap`.
  - e2e:web specs: run by `-g` regex with no spaces or quotes (`-g picker..in.French`); `--project=remote` for `/r`.
  - Each web mutant: `build:web` (about 10 s) then one test (about 20 s); the runner rebuilds at the end.
  - The `web` CI job: 20m14s of 25. Don't add e2e:web tests without raising its cap.
- **Still true:**
  - Web unit tests: strip React's `<!-- -->` before `test/markup.ts` reads text; plain `apps/web/test/*.test.ts` files run under the ROOT vitest config.
  - Never use the code's own helper as a test's oracle.
  - ares commands: `tools/tv/node_modules/.bin/ares-*.CMD`; bare `pnpm exec ares-device` fails.
  - A Playwright `click()` on a missing test id waits 120 s.
  - Never run prettier. Never `cd` in a Bash call.
  - Patch scripts go in files (Write) and run with `python -I`; commit messages go through `git commit -F`.
  - ESLint refuses a raw U+00A0 in a template literal (use `${NB}`); never type a backslash-u.
  - Publish-safe: TEST-NET addresses, example.com, no rights-holder names, never call Paymentwall, Cloudflare or a mail provider, never deploy.
  - Never stage files while a mutation run has a mutant applied.
  - The full unit suite takes about 90 s. Run it before each commit.
- **Known CI flakes:** phone-remote-api.spec.ts:260 and :2194; relay load counts; XX:59 text-fit and reminders; player-media.spec.ts:937; live-preview.spec.ts:235. Wait for the run to end, then `gh run rerun <run> --failed`.

## Working rules
- **Git:**
  - Never call EnterWorktree.
  - Use `git -C "<wt>"` and absolute paths. The session's own folder is the main checkout: don't touch it. Its `.wrangler/` is not ours.
  - Scoped `git add`, then `git diff --cached --name-only`, then rights-names (`pnpm exec vitest run test/rights-names`).
  - The merge and each visibility flip run alone in their Bash call.
  - **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
- **Production:** nothing before step 34.
- **TV:**
  - Mute Lablo after every launch.
  - Never ask Omar to act at a TV, beyond telling him about "Remain Session" for his own use.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md):
- §1's no-ID question;
- §2's calls;
- §3's counsel, with the fr/es legal drafts;
- §4's "Remain Session" (needed for the LG install to last);
- §5's 50 live rooms;
- §6's step-34 migrations and the mail provider;
- 84h's native reviewers, now with leg 393's 38 shortened TV lines and leg 394's phone-remote tab words.

## Carry-forward reminders for Omar
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **The LG install** waits for the TV to be on and on the network.
- **TV checks still open:**
  - the Samsung halves of 66g, 67e, 68g, 69g, 78j, 81h and 80i;
  - 79f after step 34;
  - 41/42's long runs.
- **Remaining build, about 5 legs:** 84g, 85 (3 legs) and 86. Then Omar's gates (84h, 34, 46, 47). The cap is 500.
- **No secret to rotate.**
